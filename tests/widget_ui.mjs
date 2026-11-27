// 채팅 위젯 화면 시험 (CDP, headless Edge): ```widget JSON → 앱 부품 (chart·table·workflow·image) · 오류면 코드 + 한 줄 오류
// · 바깥 주소 이미지는 그리지 않고 이름만 · 코드 보기 · '보드에 올리기'(기존 보드 / 새 보드) → 보드 칸에서 같은 부품으로 그림
// 실서버(4200)에 쓰지 말 것. tests/run.mjs가 띄운 시험 서버(가짜 claude) + 시험 창에서 실행 (dist 서빙: 쓰기 API가 같은 출처여야 함)
//   실행: BASE=http://localhost:4315 CDP_PORT=9338 [SHOTS=docs/shots/widget] node tests/widget_ui.mjs
// 시험 고리: localStorage 'acora.test' === '1' + window 'acora:test-msg' {convId, msg} (AgentWorkspace ConvPane)
import fs from 'node:fs';
const BASE = process.env.BASE || `http://localhost:${process.env.TEST_PORT || 4315}`, SHOTS = process.env.SHOTS;
if (/:4200\b/.test(BASE) || /:4310\b/.test(BASE)) throw new Error('실서버(4200)·앱(4310)에는 실행하지 않음');
const pages = await (await fetch(`http://127.0.0.1:${process.env.CDP_PORT || process.env.TEST_CDP || 9338}/json`)).json();
const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let n = 0; const wait = new Map();
const reqs = []; // 창이 보낸 요청 주소 (바깥 이미지 요청이 없는지)
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } if (d.method === 'Network.requestWillBeSent') reqs.push(d.params.request.url); });
const call = (method, params = {}) => new Promise((r) => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (js) => { const r = await call('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) console.log('JS 오류', r.result.exceptionDetails.exception?.description); return r.result.result?.value; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (js, ms = 8000) => { for (let t = 0; t < ms; t += 200) { const v = await ev(js); if (v) return v; await sleep(200); } return ev(js); };
const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const r = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${SHOTS}/${name}`, Buffer.from(r.result.data, 'base64')); };
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await call('Network.enable');

// 준비: agent · 대화 · Workflow(2단계) · 보드 · 자료 그림 1장
const ME = '@나';
const AG = (await api('POST', '/api/agents', { as: ME, name: '위젯' + Date.now().toString(36).slice(-4), role: '', visibility: 'public' })).agent;
const conv = (await api('POST', '/api/convs', { as: ME, projectId: AG.id })).conv;
const WF = (await api('POST', '/api/workflows', { as: ME, name: '매출 알림', agentId: AG.id, flow: {
  nodes: [{ id: 't1', type: 'trigger.manual', config: {} }, { id: 'n2', type: 'notify', config: { message: '끝' } }], edges: [{ from: ['t1', 'out'], to: ['n2', 'in'] }] } })).workflow;
const BD = (await api('POST', '/api/canvases', { as: ME, name: '위젯 보드', agentId: AG.id })).canvas;
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const up = await api('POST', `/api/projects/${AG.id}/files`, { as: ME, name: 'dot.png', base64: PNG });
r.준비 = !!AG && !!conv && !!WF && !!BD && up.status === 201;
if (!r.준비) { console.log({ AG, conv, WF, BD, up }); process.exit(1); }

const fence = (o) => ['```widget', typeof o === 'string' ? o : JSON.stringify(o, null, 1), '```'].join('\n');
const CHART = { type: 'chart', title: '월별 매출', data: { kind: 'bar', labels: ['1월', '2월', '3월'], series: [{ name: '매출', values: [3, 5, 4] }, { name: '비용', values: [2, 2, 3] }] } };
const TABLE = { type: 'table', title: '거래처', data: { columns: ['이름', '지역', '금액'], rows: [['가나상사', '서울', 1200], ['다라무역', '부산', 900]] } };
const FLOW = { type: 'workflow', data: { id: WF.id } };
const IMG = { type: 'image', title: '자료 그림', data: { src: `/api/projects/${AG.id}/files/dot.png` } };
const EXT = { type: 'image', title: '바깥 그림', data: { src: 'https://example.com/cat.png' } };
const msgs = {
  MW1: ['위젯 넷이에요.', fence(CHART), '', fence(TABLE), '', fence(FLOW), '', fence(IMG)].join('\n'),
  MW2: ['바깥 그림', fence(EXT)].join('\n'),
  MW3: ['틀린 것', fence('{"type":"chart", data: oops}'), '', fence({ type: 'map', data: { x: 1 } }), '', '```json', '{"type":"chart"}', '```'].join('\n'),
};

await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.setItem('acora.test', '1'); true`);
await go(`${BASE}/?mode=agent`);
await ev(`window.dispatchEvent(new CustomEvent('mmp:open-conv', { detail: { id: ${JSON.stringify(conv.id)} } })); true`);
const pane = `[data-pane="conv:${conv.id}"]`;
r.대화탭 = !!(await until(`document.querySelector('${pane}')?.style.display === 'flex'`));
for (const [id, text] of Object.entries(msgs)) await ev(`window.dispatchEvent(new CustomEvent('acora:test-msg', { detail: { convId: ${JSON.stringify(conv.id)}, msg: { id: '${id}', authorType: 'agent', author: 'AI', text: ${JSON.stringify(text)}, steps: [] } } })); true`);
const m1 = `${pane} [data-msg="MW1"]`, m2 = `${pane} [data-msg="MW2"]`, m3 = `${pane} [data-msg="MW3"]`;
r.글표시 = !!(await until(`!!document.querySelector('${m3}')`));

// 1. chart: 앱 Chart.js로 canvas에 그림 (iframe 아님) + 제목
const chart = `${m1} .cm-wg[data-widget="chart"]`;
r.차트 = !!(await until(`(() => { const c = document.querySelector('${chart} canvas[data-drawn="1"]'); return !!c && c.getBoundingClientRect().height > 100; })()`, 10000));
r.차트iframe없음 = await ev(`!document.querySelector('${chart} iframe')`);
r.차트제목 = await ev(`document.querySelector('${chart} .cm-art-title')?.textContent === '월별 매출'`);
// 2. table: 머리 3칸 · 줄 2개 · 숫자 오른쪽 정렬·천 단위
const table = `${m1} .cm-wg[data-widget="table"]`;
r.표 = await ev(`document.querySelectorAll('${table} thead th').length === 3 && document.querySelectorAll('${table} tbody tr').length === 2`);
r.표숫자 = await ev(`(() => { const td = document.querySelector('${table} tbody tr td.n'); return !!td && td.textContent === '1,200'; })()`);
// 3. workflow: 미니 연결도(노드 2 · 화살표 1, 읽기 전용) + 열기 → Workflow 탭
const flow = `${m1} .cm-wg[data-widget="workflow"]`;
r.연결도 = !!(await until(`document.querySelectorAll('${flow} [data-wf-node]').length === 2 && document.querySelectorAll('${flow} .wg-edge').length === 1`));
r.연결도이름 = await ev(`(document.querySelector('${flow} .wg-flow-name')?.textContent || '') === '매출 알림'`);
r.연결도읽기전용 = await ev(`!document.querySelector('${flow} input, ${flow} textarea, ${flow} .react-flow')`);
// 4. image: 앱 안 파일은 그림
const img = `${m1} .cm-wg[data-widget="image"]`;
r.이미지 = !!(await until(`(() => { const i = document.querySelector('${img} img'); return !!i && i.complete && i.naturalWidth === 1 && i.getAttribute('src').startsWith('/api/projects/'); })()`));
await shot('1_widgets.png');
// 5. 바깥 주소 이미지: 그리지 않고 이름만, 요청도 없음
const ext = `${m2} .cm-wg[data-widget="image"]`;
r.바깥이미지막힘 = !!(await until(`!!document.querySelector('${ext} [data-widget-blocked]') && !document.querySelector('${ext} img') && document.querySelector('${ext} [data-widget-blocked]').textContent.includes('cat.png')`));
r.바깥요청없음 = !reqs.some((u) => u.includes('example.com'));
// 6. 오류: JSON 오류·모르는 종류 → 코드 그대로 + 한 줄 오류. 다른 언어 펜스는 그대로 코드
r.오류2개 = await ev(`document.querySelectorAll('${m3} [data-widget-error]').length === 2`);
r.JSON오류 = await ev(`(() => { const e = document.querySelectorAll('${m3} [data-widget-error]')[0]; return !!e && e.querySelector('.cm-art-err').textContent.includes('JSON 형식 오류') && e.querySelector('.cm-art-code').textContent.includes('data: oops'); })()`);
r.종류오류 = await ev(`(() => { const e = document.querySelectorAll('${m3} [data-widget-error]')[1]; return !!e && e.querySelector('.cm-art-err').textContent.includes('모르는 위젯 종류: map') && e.querySelector('.cm-art-code').textContent.includes('"map"'); })()`);
r.json펜스그대로 = await ev(`!!document.querySelector('${m3} .cm-md pre code') && document.querySelectorAll('${m3} .cm-wg').length === 2`);
await shot('2_errors.png');
// 6-1. 테마 전달: ```artifact srcdoc의 <html data-theme> = 앱 테마, 앱 테마를 바꾸면 다시 그림
await ev(`window.dispatchEvent(new CustomEvent('acora:test-msg', { detail: { convId: ${JSON.stringify(conv.id)}, msg: { id: 'MW4', authorType: 'agent', author: 'AI', text: ${JSON.stringify('```artifact title="테마"\n<!DOCTYPE html><html><body>t</body></html>\n```')}, steps: [] } } })); true`);
const art = `${pane} [data-msg="MW4"] .cm-art-frame`;
const theme0 = await ev(`document.documentElement.dataset.theme || ''`);
await ev(`delete document.documentElement.dataset.theme; true`);
r.테마어두움 = !!(await until(`(document.querySelector('${art}')?.getAttribute('srcdoc') || '').includes('data-theme="dark"')`));
await ev(`document.documentElement.dataset.theme = 'light'; true`);
r.테마밝음 = !!(await until(`(document.querySelector('${art}')?.getAttribute('srcdoc') || '').includes('data-theme="light"')`));
await ev(`${theme0 ? `document.documentElement.dataset.theme = '${theme0}'` : 'delete document.documentElement.dataset.theme'}; true`);
// 7. 코드 보기 토글
await click(`${chart} [data-wg-code]`);
r.코드보기 = !!(await until(`(document.querySelector('${chart} .cm-art-code')?.textContent || '').includes('"kind": "bar"') && !document.querySelector('${chart} canvas')`));
await click(`${chart} [data-wg-code]`);
r.코드닫기 = !!(await until(`!!document.querySelector('${chart} canvas[data-drawn="1"]')`, 10000));

// 8. 보드에 올리기: 메뉴에 이 agent의 보드 → 고르면 칸 추가 (chart · workflow → 위젯 보드)
const toBoard = async (card) => {
  await click(`${card} [data-wg-board]`);
  if (!(await until(`!!document.querySelector('${card} .cm-wg-menu [data-board="${BD.id}"]')`))) return false;
  await click(`${card} .cm-wg-menu [data-board="${BD.id}"]`);
  return !!(await until(`!!document.querySelector('${card} [data-wg-added="${BD.id}"]')`));
};
r.차트올림 = await toBoard(chart);
r.연결도올림 = await toBoard(flow);
const bd = (await api('GET', `/api/canvases?agent=${AG.id}&as=${encodeURIComponent(ME)}`)).canvases?.find((c) => c.id === BD.id);
const wnodes = (bd?.nodes || []).filter((x) => x.kind === 'widget');
r.서버저장 = wnodes.length === 2 && wnodes.some((x) => x.data?.widget?.type === 'chart' && x.data.widget.data.series.length === 2) && wnodes.some((x) => x.data?.widget?.type === 'workflow' && x.data.widget.data.id === WF.id);
// 9. 새 보드에 올리기 (table)
const before = (await api('GET', `/api/canvases?agent=${AG.id}&as=${encodeURIComponent(ME)}`)).canvases?.length || 0;
await click(`${table} [data-wg-board]`);
await until(`!!document.querySelector('${table} .cm-wg-menu [data-wg-newboard]')`);
await click(`${table} .cm-wg-menu [data-wg-newboard]`);
r.새보드올림 = !!(await until(`!!document.querySelector('${table} [data-wg-added]')`));
const after = (await api('GET', `/api/canvases?agent=${AG.id}&as=${encodeURIComponent(ME)}`)).canvases || [];
r.새보드생김 = after.length === before + 1 && after.some((c) => c.name === '거래처' && c.agentId === AG.id && c.nodes.some((x) => x.kind === 'widget' && x.data?.widget?.type === 'table'));
await shot('3_added.png');

// 10. 보드에서 같은 부품으로 그림 (열기 → 보드 탭 → 칸 안 차트·연결도)
await click(`${chart} [data-wg-openboard]`);
r.보드탭 = !!(await until(`document.querySelector('.aw-tab.on')?.dataset.tab === 'canvas:${BD.id}'`));
const bp = `[data-pane="canvas:${BD.id}"]`;
r.보드차트 = !!(await until(`(() => { const c = document.querySelector('${bp} .gb-tile .gb-widget[data-widget="chart"] canvas[data-drawn="1"]'); return !!c && c.getBoundingClientRect().height > 60; })()`, 10000));
r.보드연결도 = !!(await until(`document.querySelectorAll('${bp} .gb-tile .gb-widget[data-widget="workflow"] [data-wf-node]').length === 2`));
r.보드칸제목 = await ev(`[...document.querySelectorAll('${bp} .gb-tile .gb-title')].some((e) => e.textContent === '월별 매출')`);
await shot('4_board.png');
// 11. 보드 칸의 연결도 '열기' → Workflow 탭
await click(`${bp} .gb-widget[data-widget="workflow"] [data-wg-openwf]`);
r.보드에서WF열기 = !!(await until(`document.querySelector('.aw-tab.on')?.dataset.tab === 'wf:${WF.id}'`));

console.log(r);
const bad = Object.entries(r).filter(([, v]) => v !== true);
console.log(bad.length ? `실패 ${bad.length}: ${bad.map(([k]) => k).join(', ')}` : '모두 통과');
console.log(`${Object.keys(r).length - bad.length}/${Object.keys(r).length} ${bad.length ? 'FAIL' : 'PASS'}`); // run.mjs가 세는 줄
ws.close();
process.exit(bad.length ? 1 : 0);
