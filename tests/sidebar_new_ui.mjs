// 사이드바 New 메뉴 시험 (CDP, headless Edge): + 없음 · New(대화·agent) · Workflows·Automation·Plugins 줄 (12-01 App·Bots 줄 뺌)
// 실서버(4200)에 쓰지 말 것. tests/run.mjs가 띄운 시험 서버 + 시험 창에서 실행
//   실행: BASE=http://localhost:4315 CDP_PORT=9338 node tests/sidebar_new_ui.mjs
import { reduceMotionOn } from './reduce-motion.mjs';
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
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const esc = () => ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), true`);
const has = (sel) => ev(`!!document.querySelector(${JSON.stringify(sel)})`);
const hiddenOf = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? e.hidden : null; })()`);
const tabs = () => ev(`[...document.querySelectorAll('[data-k~=aw-tab]')].map((t) => t.textContent.trim()).join('|')`);
const r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });
// 1. New 메뉴: 위 줄에 + 없음 · New 버튼 · 메뉴 = 대화, agent · 그 밑에 Workflows, Automation, Plugins 줄 (App·Bots 줄 없음)
await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); true`);
await go(`${BASE}/?mode=agent`);
await until(`!!document.querySelector('[data-k~=aw-side] [data-k~=aw-newbtn]')`);
r.위줄_종만_플러스없음 = await ev(`!document.querySelector('[data-side-head] [data-nav]') && !!document.querySelector('[data-nav-row] [data-nav="back"]') && !!document.querySelector('[data-nav-row] [data-nav="fwd"]') && !document.querySelector('[data-side-head] .aw-wf-bell') && document.querySelectorAll('[data-side-head] [data-k~=aw-plus]').length === 0`); // 11-27: 종 자리 = 뒤로·앞으로 · 12-13 뒤로·앞으로는 상자 머리 줄 (NavRow)
r.New_버튼 = (await ev(`document.querySelector('[data-k~=aw-side] [data-k~=aw-newbtn]').textContent.trim()`)) === '새로 만들기' && !(await has('[data-k~=aw-new-menu]'));
r.줄_Workflows_Automation_Plugins = await ev(`(() => { const rows = [...document.querySelectorAll('[data-k~=aw-side] [data-k~=aw-quick] > [data-k~=aw-row]')]; const a = document.querySelector('[data-k~=aw-side] [data-side-automations]');
  return rows.map((e) => e.textContent.trim()).join('|') === '커뮤니티|자동화|라이브러리|플러그인' && rows.every((e) => !!e.querySelector('[data-k~=ic]')) && a.matches('[data-k~=aw-row]')
    && !document.querySelector('[data-side-apps]') && !document.querySelector('[data-side-bots]'); })()`); // 12-01: App·Bots 줄 뺌 · Workflows 아래 Automation
await click('[data-k~=aw-side] [data-k~=aw-newbtn]');
const items = await until(`(() => { const m = document.querySelector('[data-k~=aw-new-menu]'); return m && [...m.querySelectorAll('[role=menuitem]')].map((b) => b.dataset.new + ':' + b.textContent.trim()).join('|'); })()`);
r.New_메뉴_항목 = items === 'conv:대화|agent:에이전트';
await esc();
r.Esc로_닫힘 = !!(await until(`!document.querySelector('[data-k~=aw-new-menu]')`, 1000)); // shadcn 메뉴는 닫는 움직임(줄이기 = 0초)이 끝난 다음 프레임에 지움

// 2. 대화 → conv 탭 새로 열림 (메뉴는 닫힘)
const tabsN = () => ev(`document.querySelectorAll('[data-k~=aw-tab]').length`);
const t0 = await tabsN();
await click('[data-k~=aw-side] [data-k~=aw-newbtn]'); await until(`!!document.querySelector('[data-new="conv"]')`);
await click('[data-new="conv"]');
await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab?.startsWith('conv:')`);
r.대화_탭생성 = (await tabsN()) === t0 + 1 && !(await has('[data-k~=aw-new-menu]'));

// 3. agent → agent 페이지 탭 + 서버에 agent 하나 늘어남
const cntA = async () => ((await (await fetch(`${BASE}/api/org?as=%40나`)).json()).agents || []).length;
const a0 = await cntA();
await click('[data-k~=aw-side] [data-k~=aw-newbtn]'); await until(`!!document.querySelector('[data-new="agent"]')`);
await click('[data-new="agent"]');
await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab?.startsWith('project:')`);
r.agent_생성 = (await cntA()) === a0 + 1 && !(await has('[data-k~=aw-new-menu]'));

// 4. Automation 줄 → 화면 'automations' 열기 (화면 자체는 빌드 C)
await click('[data-k~=aw-side] [data-side-automations]');
r.Automation줄_화면열기 = !!(await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'page:automations'`)) && (await hiddenOf('[data-app-view="agent"]')) === false;

// 5. Plugins 줄 → Plugins 화면 (지금 탭에서 바뀜)
await click('[data-k~=aw-side] [data-side-plugins]');
const pg = await until(`document.querySelector('[data-pane="page:plugins"] [data-plugins-page] h1')?.textContent.trim()`);
r.Plugins줄_화면 = pg === '플러그인' && (await hiddenOf('[data-app-view="agent"]')) === false && await has('[data-k~=aw-tab][data-tab="page:plugins"]') && !(await has('[data-k~=aw-tab][data-tab="page:automations"]')); // 지금 탭에서 바뀜

// 6. (12-13 T4b 시안 Sidebar) 구역 이름 누름 = 구역 접힘 · agent 꺽쇠 = 오른쪽 · 밑 대화 3개 + '전체 N개'(agent 페이지) · 최근 줄 = 제목만 · 탭 = agent 얼굴
const api = async (m, u, b) => (await fetch(BASE + u, { method: m, headers: { 'Content-Type': 'application/json' }, body: b && JSON.stringify(b) })).json();
const ag = (await api('POST', '/api/agents', { as: '@나', name: '접기시험', role: '', visibility: 'public' })).agent;
for (let i = 0; i < 5; i++) { const c = (await api('POST', '/api/convs', { as: '@나', projectId: ag.id })).conv; await api('PATCH', `/api/convs/${c.id}`, { as: '@나', title: `접기 대화 ${i}` }); }
await go(`${BASE}/?mode=agent`);
const AR = `[data-k~=aw-side] [data-project="${ag.id}"]`;
await until(`!!document.querySelector('${AR} [data-k~=aw-chev]')`);
const chevR = await ev(`(() => { const r = document.querySelector('${AR}').getBoundingClientRect(), c = document.querySelector('${AR} [data-k~=aw-chev]').getBoundingClientRect(), n = document.querySelector('${AR} [data-k~=aw-ellipsis]').getBoundingClientRect(); return c.left > n.left && r.right - c.right < 8; })()`);
await click(`${AR} [data-k~=aw-chev]`);
const sub = await until(`(() => { const l = [...document.querySelectorAll('[data-k~=aw-side] [data-conv-sub]:not([inert] *)')]; const all = document.querySelector('[data-k~=aw-side] [data-conv-all="${ag.id}"]'); return l.length && all && { n: l.length, all: all.textContent.trim() }; })()`);
const recent = await ev(`[...document.querySelectorAll('[data-k~=aw-side] [data-conv]')].some((e) => e.textContent.includes('·'))`);
await click(`[data-k~=aw-side] [data-conv-all="${ag.id}"]`);
const face = await until(`(() => { const t = document.querySelector('[data-k~=aw-tab][data-k~=on]'); return t?.dataset.tab === 'project:${ag.id}' && !!t.querySelector('[data-tab-ic=agent]'); })()`);
r.agent밑_3개_전체N개_얼굴탭 = chevR && sub?.n === 3 && sub.all === '전체 5개' && !recent && !!face;
if (!r.agent밑_3개_전체N개_얼굴탭) console.log({ chevR, sub, recent, face });
const cap = '[data-k~=aw-side] [data-k~=aw-nav] > section:first-child > [data-k~=aw-cap]';
await click(cap);
const shut = await until(`document.querySelector('${cap}').getAttribute('aria-expanded') === 'false' && !!document.querySelector('${AR}').closest('[inert]')`);
await click(cap);
const back = await until(`document.querySelector('${cap}').getAttribute('aria-expanded') === 'true' && !document.querySelector('${AR}').closest('[inert]')`);
r.구역_접기_펼치기 = !!shut && !!back;

await ev(`localStorage.removeItem('acora.tabs.v2'); true`);
ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
