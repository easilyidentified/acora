// 앱 전환 화면 시험 (CDP, headless Edge): 왼쪽 위 "A Acora v" 드롭다운 · Agent 유지 · 가짜 앱 전환 · 마지막 앱 복원 · App 관리
// 가짜 앱 목록은 시험 고리 localStorage 'acora.test'='1' + 'acora.test-apps' (서버 /api/apps 없이)
// 실서버(4200)에 쓰지 말 것. tests/run.mjs가 띄운 시험 서버 + 시험 창에서 실행
//   실행: BASE=http://localhost:4315 CDP_PORT=9338 node tests/app_shell_ui.mjs
const BASE = process.env.BASE || `http://localhost:${process.env.TEST_PORT || 4315}`;
if (/:4200\b/.test(BASE)) throw new Error('실서버(4200)에는 실행하지 않음');
const pages = await (await fetch(`http://127.0.0.1:${process.env.CDP_PORT || process.env.TEST_CDP || 9338}/json`)).json();
const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let n = 0; const wait = new Map();
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } });
const call = (method, params = {}) => new Promise((r) => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (js) => { const r = await call('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) console.log('JS 오류', r.result.exceptionDetails.exception?.description); return r.result.result?.value; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (js, ms = 8000) => { for (let t = 0; t < ms; t += 200) { const v = await ev(js); if (v) return v; await sleep(200); } return ev(js); };
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const esc = () => ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), true`);
const has = (sel) => ev(`!!document.querySelector(${JSON.stringify(sel)})`);
const hiddenOf = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? e.hidden : null; })()`);
const tabs = () => ev(`[...document.querySelectorAll('.aw-tab')].map((t) => t.textContent.trim()).join('|')`);
const r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });

const FAKE = [{ id: 'fake.app', name: '가짜앱', version: '1.0.0', icon: '', source: 'test', enabled: true }];
const setup = `localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.test-apps', ${JSON.stringify(JSON.stringify(FAKE))});
  Object.keys(localStorage).filter((k) => k.startsWith('acora.app.last.')).forEach((k) => localStorage.removeItem(k)); localStorage.removeItem('acora.tabs.v2'); true`;

// 1. 드롭다운: 열림 · Agent 체크 · 가짜 앱 · App 관리 · Esc·바깥 클릭으로 닫힘
await go(`${BASE}/?mode=agent`);
await ev(setup);
await go(`${BASE}/?mode=agent`);
await until(`!!document.querySelector('.aw-ws [data-app-switch]')`);
const closedAtFirst = !(await has('[data-app-menu]'));
await click('[data-app-switch]');
const m1 = await until(`(() => { const m = document.querySelector('[data-app-menu]'); return m && {
  agentOn: m.querySelector('[data-app-item="agent"]')?.getAttribute('aria-checked') === 'true',
  fake: m.querySelector('[data-app-item="fake.app"]')?.textContent.trim(), fakeOn: m.querySelector('[data-app-item="fake.app"]')?.getAttribute('aria-checked') === 'true',
  manage: !!m.querySelector('[data-app-manage]') }; })()`);
r.열림_Agent체크_앱목록 = closedAtFirst && !!m1 && m1.agentOn && m1.fake?.endsWith('가짜앱') && !m1.fakeOn && m1.manage;
await esc();
r.Esc로_닫힘 = !(await has('[data-app-menu]'));
await click('[data-app-switch]');
await ev(`document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })), true`);
r.바깥클릭으로_닫힘 = !(await has('[data-app-menu]'));

// 2. 가짜 앱으로 전환: Agent 화면 숨김(마운트 유지) · 앱 화면 표시 · 전환 자리 유지
const cv = await (await fetch(`${BASE}/api/convs`, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE }, body: JSON.stringify({ as: '@나' }) })).json(); // 탭 하나 열어 둠 (탭 유지 확인용)
await ev(`window.dispatchEvent(new CustomEvent('mmp:open-conv', { detail: { id: ${JSON.stringify(cv.conv?.id)} } })), true`);
await until(`document.querySelectorAll('.aw-tab').length > 0`);
await until(`[...document.querySelectorAll('.aw-tab')].some((t) => t.textContent.includes('새 대화'))`); // 탭 제목이 불러와진 뒤 (제목이 바뀌는 중이면 비교가 흔들림)
const tabsBefore = await tabs();
await click('[data-app-switch]');
await click('[data-app-item="fake.app"]');
await until(`!!document.querySelector('[data-app-view="fake.app"]')`);
r.앱_전환 = (await hiddenOf('[data-app-view="agent"]')) === true && (await hiddenOf('[data-app-view="fake.app"]')) === false && await has('.appf[data-app="fake.app"]')
  && await has('.app-head [data-app-switch]');
r.Agent_탭_마운트_유지 = (await tabs()) === tabsBefore && tabsBefore.length > 0;

// 3. Agent로 복귀: 같은 탭
await click('[data-app-switch]');
const m2 = await until(`document.querySelector('[data-app-item="fake.app"]')?.getAttribute('aria-checked') === 'true'`);
await click('[data-app-item="agent"]');
await sleep(300);
r.복귀_같은_탭 = !!m2 && (await hiddenOf('[data-app-view="agent"]')) === false && (await tabs()) === tabsBefore && (await hiddenOf('[data-app-view="fake.app"]')) === true;

// 4. 마지막 앱 복원: 앱 선택 후 새로고침 → 그 앱, Agent로 돌려 새로고침 → Agent
await click('[data-app-switch]'); await click('[data-app-item="fake.app"]'); await sleep(300);
await go(`${BASE}/?mode=agent`);
r.새로고침_마지막앱_복원 = !!(await until(`(() => { const e = document.querySelector('[data-app-view="fake.app"]'); return e && !e.hidden; })()`));
await click('[data-app-switch]'); await click('[data-app-item="agent"]'); await sleep(300);
await go(`${BASE}/?mode=agent`);
await until(`!!document.querySelector('[data-app-switch]')`);
r.Agent로_두면_Agent로_복원 = (await hiddenOf('[data-app-view="agent"]')) === false && !(await has('[data-app-view="fake.app"]'));

// 5. 목록에 없는 앱 기록 → Agent로 대체
await ev(`localStorage.setItem('acora.app.last.@나', 'gone.app'); true`);
await go(`${BASE}/?mode=agent`);
await until(`!!document.querySelector('[data-app-switch]')`);
r.없는_앱이면_Agent = (await hiddenOf('[data-app-view="agent"]')) === false;

// 6. App 관리
await click('[data-app-switch]'); await click('[data-app-manage]');
const mg = await until(`document.querySelector('[data-pane="page:apps"] h1')?.textContent.trim()`);
r.App관리_열림 = mg === 'App' && (await hiddenOf('[data-app-view="agent"]')) === false && await has('.aw-tab[data-tab="page:apps"]'); // 11-27: App 관리 = Agent 탭 안의 화면

await ev(`localStorage.removeItem('acora.test'); localStorage.removeItem('acora.test-apps'); true`);
ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
