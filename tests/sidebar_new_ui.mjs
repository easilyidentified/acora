// 사이드바 New 메뉴 시험 (CDP, headless Edge): + 없음 · New(대화·agent) · App·Plugins 줄
// 실서버(4200)에 쓰지 말 것. tests/run.mjs가 띄운 시험 서버 + 시험 창에서 실행
//   실행: BASE=http://localhost:4315 CDP_PORT=9338 node tests/sidebar_new_ui.mjs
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
// 1. New 메뉴: 위 줄에 + 없음(종만) · New 버튼 · 메뉴 = 대화, agent · 그 밑에 App, Plugins 줄
await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); true`);
await go(`${BASE}/?mode=agent`);
await until(`!!document.querySelector('.aw-side .aw-newbtn')`);
r.위줄_종만_플러스없음 = await ev(`!!document.querySelector('.aw-ws [data-nav="back"]') && !!document.querySelector('.aw-ws [data-nav="fwd"]') && !document.querySelector('.aw-ws .aw-wf-bell') && document.querySelectorAll('.aw-ws .aw-plus').length === 0`); // 11-27: 종 자리 = 뒤로·앞으로
r.New_버튼 = (await ev(`document.querySelector('.aw-side .aw-newbtn').textContent.trim()`)) === 'New' && !(await has('.aw-new-menu'));
r.App_Plugins_줄 = await ev(`(() => { const a = document.querySelector('.aw-side [data-side-apps]'), p = document.querySelector('.aw-side [data-side-plugins]'); return !!a && !!p && a.textContent.trim() === 'App' && p.textContent.trim() === 'Plugins' && a.classList.contains('aw-row') && !!a.querySelector('.ic') && !!p.querySelector('.ic'); })()`);
await click('.aw-side .aw-newbtn');
const items = await until(`(() => { const m = document.querySelector('.aw-new-menu'); return m && [...m.querySelectorAll('[role=menuitem]')].map((b) => b.dataset.new + ':' + b.textContent.trim()).join('|'); })()`);
r.New_메뉴_항목 = items === 'conv:대화|agent:agent';
await esc();
r.Esc로_닫힘 = !(await has('.aw-new-menu'));

// 2. 대화 → conv 탭 새로 열림 (메뉴는 닫힘)
const tabsN = () => ev(`document.querySelectorAll('.aw-tab').length`);
const t0 = await tabsN();
await click('.aw-side .aw-newbtn'); await until(`!!document.querySelector('[data-new="conv"]')`);
await click('[data-new="conv"]');
await until(`document.querySelector('.aw-tab.on')?.dataset.tab?.startsWith('conv:')`);
r.대화_탭생성 = (await tabsN()) === t0 + 1 && !(await has('.aw-new-menu'));

// 3. agent → agent 페이지 탭 + 서버에 agent 하나 늘어남
const cntA = async () => ((await (await fetch(`${BASE}/api/org?as=%40나`)).json()).agents || []).length;
const a0 = await cntA();
await click('.aw-side .aw-newbtn'); await until(`!!document.querySelector('[data-new="agent"]')`);
await click('[data-new="agent"]');
await until(`document.querySelector('.aw-tab.on')?.dataset.tab?.startsWith('project:')`);
r.agent_생성 = (await cntA()) === a0 + 1 && !(await has('.aw-new-menu'));

// 4. App 줄 → App 관리 화면 (앱 전환 머리 유지)
await click('.aw-side [data-side-apps]');
const mg = await until(`document.querySelector('[data-pane="page:apps"] h1')?.textContent.trim()`);
r.App줄_관리화면 = mg === 'App' && (await hiddenOf('[data-app-view="agent"]')) === false && await has('.aw-tab[data-tab="page:apps"]'); // 11-27: Agent 탭 안의 화면

// 5. Plugins 줄 → Plugins 화면 (Agent 화면으로 돌아와서 눌러 봄)
await click('[data-app-switch]'); await click('[data-app-item="agent"]');
await until(`document.querySelector('[data-app-view="agent"]')?.hidden === false`);
await click('.aw-side [data-side-plugins]');
const pg = await until(`document.querySelector('[data-pane="page:plugins"] [data-plugins-page] h1')?.textContent.trim()`);
r.Plugins줄_화면 = pg === 'Plugins' && (await hiddenOf('[data-app-view="agent"]')) === false && await has('.aw-tab[data-tab="page:plugins"]') && !(await has('.aw-tab[data-tab="page:apps"]')); // 지금 탭에서 바뀜

await ev(`localStorage.removeItem('acora.tabs.v2'); true`);
ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
