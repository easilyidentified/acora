// 채팅 Workflow 카드 펼침 시험 (CDP, headless Edge): 카드 누름 = 단계 세로 목록(번호·이름·요약) · 다시 누름 = 접힘 · '열기' 유지 · 지워진 Workflow = '없는 Workflow'
// 실서버(4200) 금지. chat_html_ui.mjs와 같은 서버+창 준비 (localStorage 'acora.test' 고리 사용)
//   실행: BASE=http://localhost:4315 CDP_PORT=9338 node tests/wf_card_ui.mjs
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
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });

const ME = '@나';
const AG = (await api('POST', '/api/agents', { as: ME, name: '카드' + Date.now().toString(36).slice(-4), role: '', visibility: 'public' })).agent;
const conv = (await api('POST', '/api/convs', { as: ME, projectId: AG.id })).conv;
const WF = (await api('POST', '/api/workflows', { as: ME, name: '카드 시험', agentId: AG.id })).workflow;
const stepCount = (await api('GET', `/api/workflows/${WF.id}?as=${encodeURIComponent(ME)}`)).workflow?.flow?.nodes?.length || 0;
const TEXT = `[카드 시험](acora:wf/${WF.id}) · [없는 것](acora:wf/wf_nope_000)`;

await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.setItem('acora.test', '1'); true`);
await go(`${BASE}/?mode=agent`);
await ev(`window.dispatchEvent(new CustomEvent('mmp:open-conv', { detail: { id: ${JSON.stringify(conv.id)} } })); true`);
const pane = `[data-pane="conv:${conv.id}"]`;
await until(`document.querySelector('${pane}')?.style.display === 'flex'`);
await ev(`window.dispatchEvent(new CustomEvent('acora:test-msg', { detail: { convId: ${JSON.stringify(conv.id)}, msg: { id: 'WF1', authorType: 'agent', author: 'AI', text: ${JSON.stringify(TEXT)}, steps: [] } } })); true`);
const msg = `${pane} [data-msg="WF1"]`;
const card = (id) => `${msg} [data-wf-card="${id}"]`;
r.카드표시 = !!(await until(`!!document.querySelector('${card(WF.id)}')`));
r.처음접힘 = await ev(`!document.querySelector('${card(WF.id)} [data-wf-steps]')`);

// 펼침: 단계 목록 = 노드 수, 각 줄 번호·이름
await click(`${card(WF.id)} .cm-link`);
r.펼침 = !!(await until(`!!document.querySelector('${card(WF.id)} [data-wf-steps]')`));
r.단계수 = await ev(`document.querySelectorAll('${card(WF.id)} [data-wf-step]').length === ${stepCount}`);
r.번호이름 = await ev(`(() => { const li = document.querySelector('${card(WF.id)} [data-wf-step]'); return !li || (li.querySelector('.cm-wf-no')?.textContent === '1' && !!li.querySelector('.cm-wf-name')?.textContent); })()`);
r.열기유지 = await ev(`!!document.querySelector('${card(WF.id)} .cm-wf-open')`);
r.열기클릭 = await ev(`(() => { const e = document.querySelector('${card(WF.id)} .cm-wf-open'); if (!e) return false; e.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true })); return true; })()`) && // Ctrl+클릭 = 새 탭 (11-27: 기본은 지금 탭) !!(await until(`[...document.querySelectorAll('[data-pane]')].some((p) => p.getAttribute('data-pane').includes('${WF.id}') && p.style.display === 'flex')`));

// 접힘
await click(`[data-tab="conv:${conv.id}"]`); // Workflow를 새 탭으로 연 뒤 대화 탭으로 돌아옴
await until(`[...document.querySelectorAll('[data-pane]')].some((p) => p.querySelector('${card(WF.id)}') && p.style.display === 'flex')`);
await click(`${card(WF.id)} .cm-link`);
r.접힘 = !!(await until(`!document.querySelector('${card(WF.id)} [data-wf-steps]')`));

// 지워진 Workflow
await click(`${card('wf_nope_000')} .cm-link`);
r.없는WF = !!(await until(`document.querySelector('${card('wf_nope_000')} [data-wf-gone]')?.textContent === '없는 Automation'`));

console.log(r);
const bad = Object.entries(r).filter(([, v]) => v !== true).map(([k]) => k);
console.log(bad.length ? `실패 ${bad.length}: ${bad.join(', ')}` : '모두 통과');
console.log(`${Object.keys(r).length - bad.length}/${Object.keys(r).length} ${bad.length ? 'FAIL' : 'PASS'}`); // run.mjs가 세는 줄
ws.close();
process.exit(bad.length ? 1 : 0);
