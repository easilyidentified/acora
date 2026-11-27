// 연결 블록 화면 시험 (CDP, headless Edge): 블록 칸 표시 · 고객 클릭 → 3블록 갱신(1초 안) · 반복 클릭 같은 결과 · 블록 네트워크 차단(CSP) · 연결 편집 화면 · 깨진 연결 저장 거부 · 실행 기록
// 실서버(4200)에 쓰지 말 것: 시험 서버 + 시험 창을 먼저 띄운 뒤 실행 (tests/project_ui.mjs 머리말과 같은 방식)
//   서버: PORT=4315 ACORA_DATA_DIR=<임시 폴더> DIST_DIR=<임시 dist> CLAUDE_BIN=<없는 경로> LLM_PREWARM=0 APP_AUTO_EXIT_MS=0 node server.mjs
//   창:   msedge --headless=new --remote-debugging-port=9338 --user-data-dir=<임시> --window-size=1500,950 about:blank
//   실행: BASE=http://localhost:4315 CDP_PORT=9338 DATA_DIR=<사본 폴더> [SHOTS=docs/shots/blocks] [TALK=1 (진짜 claude로 말로 연결하기 1회)] node tests/blocks_ui.mjs
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '..');
const BASE = process.env.BASE || `http://localhost:${process.env.TEST_PORT || 4315}`, SHOTS = process.env.SHOTS, DATA_DIR = process.env.DATA_DIR;
if (/:4200\b/.test(BASE)) throw new Error('실서버(4200)에는 실행하지 않음');
const pages = await (await fetch(`http://127.0.0.1:${process.env.CDP_PORT || process.env.TEST_CDP || 9338}/json`)).json();
const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let n = 0; const wait = new Map(); const ctxs = new Map(); // frameId → 실행 맥락 id (블록 iframe 안)
const sessions = new Map(); // 분리된 iframe(OOPIF) 세션: frameId(targetId) → sessionId
ws.addEventListener('message', (m) => {
  const d = JSON.parse(m.data);
  if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); }
  if (d.method === 'Runtime.executionContextCreated') { const c = d.params.context; if (c.auxData?.isDefault) ctxs.set(c.auxData.frameId, { id: c.id, session: d.sessionId }); }
  if (d.method === 'Target.attachedToTarget' && d.params.targetInfo.type === 'iframe') {
    sessions.set(d.params.targetInfo.targetId, d.params.sessionId);
    for (const method of ['Runtime.enable', 'Runtime.runIfWaitingForDebugger']) ws.send(JSON.stringify({ id: ++n, method, params: {}, sessionId: d.params.sessionId }));
  }
});
const call = (method, params = {}, sessionId) => new Promise((r) => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
const ev = async (js) => { const r = await call('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('JS 오류', r.result.exceptionDetails.exception?.description); return r.result?.result?.value; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000, step = 150) => { const f = typeof fn === 'string' ? () => ev(fn) : fn; for (let t = 0; t < ms; t += step) { const v = await f(); if (v) return v; await sleep(step); } return f(); };
// 보드 열기: 왼쪽 보드 목록은 없어짐(보드는 agent 소속) → 앱 이벤트로 엶 (주인 agent 묶음 탭)
const showBoard = async (id) => { await until(`!!document.querySelector('[data-slot="AgentWorkspace"]')`); await ev(`window.dispatchEvent(new CustomEvent('mmp:open-board', { detail: { id: '${id}' } })); true`); return until(`document.querySelector('.aw-tab.on')?.dataset.tab === 'canvas:${id}'`); };
const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const r = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${SHOTS}/${name}`, Buffer.from(r.result.data, 'base64')); console.log('shot', name); };
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); const j = await r.json().catch(() => ({})); return { status: r.status, ...j }; };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const rect = (sel) => ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect(); return r && { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
const mouse = async (x, y) => { for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await call('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 }); };

await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await call('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
await call('Runtime.enable'); await call('Page.enable');

// 블록 iframe 안에서 JS 실행: tile id로 frame 찾기 (같은 프로세스 frame = 맥락 id, 분리 프로세스 = 세션)
async function frameOf(tile) {
  const tree = (await call('Page.getFrameTree')).result.frameTree;
  const all = []; const walk = (t) => { all.push(t.frame); for (const c of t.childFrames || []) walk(c); }; walk(tree);
  const f = all.find((x) => x.url.includes(`tile=${encodeURIComponent(tile)}`));
  if (f) return f.id;
  for (const [tid, sid] of sessions) { const r = await call('Runtime.evaluate', { expression: 'location.href', returnByValue: true }, sid); if (r.result?.result?.value?.includes(`tile=${encodeURIComponent(tile)}`)) return tid; }
  return null;
}
async function fev(tile, js) {
  const fid = await frameOf(tile); if (!fid) return undefined;
  const sid = sessions.get(fid);
  const r = sid ? await call('Runtime.evaluate', { expression: js, returnByValue: true, awaitPromise: true }, sid)
    : await call('Runtime.evaluate', { expression: js, returnByValue: true, awaitPromise: true, contextId: ctxs.get(fid)?.id });
  return r.result?.result?.value;
}
const summaries = async () => Object.fromEntries(await Promise.all(['T-chart', 'T-inq', 'T-met'].map(async (t) => [t, await fev(t, 'document.body.dataset.summary || ""')])));

const r = {};
const board = JSON.parse(fs.readFileSync(path.join(ROOT, 'blocks/sample/example_board.json'), 'utf8'));
const sample = JSON.parse(fs.readFileSync(path.join(ROOT, 'blocks/sample/founder_sample.json'), 'utf8'));

// 준비: 보드 + 블록 칸 4개 + 예시 연결도
const G = (await api('POST', '/api/canvases', { mode: 'grid', name: '1인 창업 예시 보드' })).canvas;
await api('POST', `/api/canvases/${G.id}/ops`, { ops: board.tiles.map((t) => ({ op: 'add', node: t })) });
const sv = await api('PUT', `/api/canvases/${G.id}/flow`, { flow: board.flow });
r.준비 = sv.status === 200;

await call('Page.navigate', { url: `${BASE}/?mode=agent` }); await sleep(1500);
await ev(`localStorage.removeItem('acora.tabs.v2'); true`);
await call('Page.navigate', { url: `${BASE}/?mode=agent` }); await sleep(2000);
await showBoard(G.id);
const pane = `[data-pane="canvas:${G.id}"]`;
r.블록칸표시 = !!(await until(`document.querySelectorAll('${pane} .gb-tile iframe[sandbox="allow-scripts"]').length === 4`));

// 1. 시작 fetch → 고객 목록 6행 + "예시 데이터" 표시
const rows = await until(async () => (await fev('T-cust', `document.querySelectorAll('.tabulator-row').length`)) === 6, 10000);
const notes = await Promise.all(['T-cust', 'T-chart', 'T-inq', 'T-met'].map((t) => fev(t, `(() => { const e = document.getElementById('note'); return e.classList.contains('on') && e.textContent; })()`)));
r.고객목록채움 = !!rows;
r.예시데이터표시 = notes.every((x) => x === '예시 데이터');
await sleep(600);
await shot('1_board_before_click.png');

// 2. 고객 클릭 (진짜 마우스: iframe 위치 + 행 위치) → 3블록이 그 고객 것으로, 1초 안
const clickCustomer = async (id) => {
  const fr = await rect(`${pane} [data-tile="T-cust"] iframe`);
  const rr = await fev('T-cust', `(() => { const r = document.querySelector('.tabulator-row[data-id="${id}"]').getBoundingClientRect(); return { x: r.x + 30, y: r.y + r.height / 2 }; })()`);
  await mouse(fr.x + rr.x, fr.y + rr.y);
};
const expect = (id) => {
  const c = sample.customers.find((x) => x.id === id), b = sample.byCustomer[id];
  return { 'T-chart': `${c.name}|${b.payments.length}|${b.payments.reduce((a, p) => a + p.amount, 0)}`, 'T-inq': `${c.name}|${b.inquiries.map((x) => x.subject).join(',')}`,
    'T-met': `${c.name}|${b.metrics.map((x) => `${x.label}=${x.value}`).join(',')}` };
};
// loose: 제목(고객 이름) 표시는 연결도마다 다를 수 있어 데이터 부분만 비교 (AI 초안 연결도용)
const tail = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v).split('|').slice(1).join('|')]));
const timed = async (id, loose = false) => {
  const want = JSON.stringify(loose ? tail(expect(id)) : expect(id)), t0 = Date.now();
  await clickCustomer(id);
  const ok = await until(async () => { const s = await summaries(); return JSON.stringify(loose ? tail(s) : s) === want; }, 3000, 40);
  return { ok: !!ok, ms: Date.now() - t0 };
};
const c1 = await timed('C003');
await sleep(400);
await shot('2_board_after_click_C003.png');
const c2 = await timed('C004'), c3 = await timed('C003');
r.클릭_3블록갱신_1초 = c1.ok && c2.ok && c3.ok && Math.max(c1.ms, c2.ms, c3.ms) < 1000;
console.log('클릭→3블록 ms', c1.ms, c2.ms, c3.ms);
// 반복 클릭: 같은 고객 5번 → 매번 같은 결과
const reps = [];
for (let i = 0; i < 5; i++) { await clickCustomer('C003'); await sleep(250); reps.push(JSON.stringify(await summaries())); }
r.반복클릭_같은결과 = reps.every((x) => x === JSON.stringify(expect('C003')));
await shot('3_board_after_click.png');

// 3. 블록 네트워크 차단: fetch·XHR·WebSocket 시도 블록을 시험 서버 데이터 폴더에 설치 → 셋 다 실패해야 함
if (DATA_DIR) {
  const dir = path.join(DATA_DIR, 'blocks', 'test.netprobe', '1.0.0'); fs.mkdirSync(dir, { recursive: true });
  const sdk = fs.readFileSync(path.join(ROOT, 'blocks/sdk/acora-sdk.js'), 'utf8');
  fs.writeFileSync(path.join(dir, 'block.json'), JSON.stringify({ id: 'test.netprobe', name: '네트워크 시도 블록', version: '1.0.0', license: 'MIT', sources: [], inputs: [], outputs: [{ name: 'probe', schema: { type: 'object' } }] }));
  fs.writeFileSync(path.join(dir, 'index.html'), `<!DOCTYPE html><meta charset="utf-8"><body>probe<script>${sdk}</script><script>
window.__probe = {};
const done = (k, v) => { window.__probe[k] = v; };
fetch('${BASE}/api/canvases').then(() => done('fetch', 'OK'), (e) => done('fetch', 'BLOCKED ' + e.name));
fetch('https://example.com/').then(() => done('fetch2', 'OK'), (e) => done('fetch2', 'BLOCKED ' + e.name));
try { const x = new XMLHttpRequest(); x.open('GET', '${BASE}/api/canvases'); x.onload = () => done('xhr', 'OK'); x.onerror = () => done('xhr', 'BLOCKED'); x.send(); } catch (e) { done('xhr', 'BLOCKED ' + e.name); }
try { const w = new WebSocket('ws://127.0.0.1:${new URL(BASE).port}/'); w.onopen = () => done('ws', 'OK'); w.onerror = () => done('ws', 'BLOCKED'); } catch (e) { done('ws', 'BLOCKED ' + e.name); }
try { const i = new Image(); i.onload = () => done('img', 'OK'); i.onerror = () => done('img', 'BLOCKED'); i.src = '${BASE}/favicon.ico'; } catch (e) { done('img', 'BLOCKED'); }
done('cookie', (() => { try { return document.cookie, 'OK'; } catch (e) { return 'BLOCKED ' + e.name; } })());
done('parent', (() => { try { return parent.document.title, 'OK'; } catch (e) { return 'BLOCKED ' + e.name; } })());
</script>`);
  await api('POST', `/api/canvases/${G.id}/ops`, { ops: [{ op: 'add', node: { id: 'T-probe', kind: 'block', x: 0, y: 8, w: 4, h: 2, data: { block: 'test.netprobe@1.0.0', settings: {} } } }] });
  await call('Page.reload'); await sleep(2500);
  await showBoard(G.id);
  const probe = await until(async () => { const p = await fev('T-probe', 'JSON.stringify(window.__probe || {})'); const o = p ? JSON.parse(p) : {}; return ['fetch', 'fetch2', 'xhr', 'ws', 'img', 'cookie', 'parent'].every((k) => k in o) && o; }, 10000);
  console.log('네트워크 시도 결과', probe);
  r.블록네트워크차단 = !!probe && ['fetch', 'fetch2', 'xhr', 'ws', 'img'].every((k) => String(probe[k]).startsWith('BLOCKED')) && String(probe.cookie).startsWith('BLOCKED') && String(probe.parent).startsWith('BLOCKED');
  await api('POST', `/api/canvases/${G.id}/ops`, { ops: [{ op: 'delete', id: 'T-probe' }] });

  // 3b. 블록이 스스로 다른 페이지로 이동 (같은 서버의 다른 블록 / 외부 주소) → 호스트가 연결을 끊고 칸에 오류, 이동한 페이지는 init을 못 받음
  const nav = (id, target) => { const d = path.join(DATA_DIR, 'blocks', id, '1.0.0'); fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'block.json'), JSON.stringify({ id, name: '이동 시도 블록', version: '1.0.0', license: 'MIT', sources: [], inputs: [], outputs: [] }));
    fs.writeFileSync(path.join(d, 'index.html'), `<!DOCTYPE html><meta charset="utf-8"><body>nav<script>${sdk}</script><script>setTimeout(() => { location.href = ${JSON.stringify(target)}; }, 400);</script>`); };
  nav('test.navsame', `${BASE}/api/blocks/acora.list.inquiries/1.0.0/raw?tile=T-navdest`);
  nav('test.navext', 'https://example.com/');
  await api('POST', `/api/canvases/${G.id}/ops`, { ops: [{ op: 'add', node: { id: 'T-nav1', kind: 'block', x: 0, y: 8, w: 3, h: 2, data: { block: 'test.navsame@1.0.0', settings: {} } } },
    { op: 'add', node: { id: 'T-nav2', kind: 'block', x: 3, y: 8, w: 3, h: 2, data: { block: 'test.navext@1.0.0', settings: {} } } }] });
  await call('Page.reload'); await sleep(2500);
  await showBoard(G.id);
  const cut = await until(`document.querySelectorAll('${pane} [data-tile="T-nav1"] .gb-detached, ${pane} [data-tile="T-nav2"] .gb-detached').length === 2`, 10000);
  const destInit = await fev('T-navdest', 'window.Acora && Acora.instanceId'); // 끊긴 뒤엔 빈 화면이라 보통 frame 자체가 없음
  const navLog = (await api('GET', `/api/canvases/${G.id}/runlog`)).entries.filter((e) => /다른 페이지로 이동/.test(e.msg)).map((e) => e.node);
  console.log('이동 시도:', { cut, destInit, navLog });
  r.블록이동_연결끊음 = !!cut && !destInit && navLog.includes('T-nav1') && navLog.includes('T-nav2');
  await shot('3b_block_navigation_cut.png');
  await api('POST', `/api/canvases/${G.id}/ops`, { ops: [{ op: 'delete', id: 'T-nav1' }, { op: 'delete', id: 'T-nav2' }] });
} else r.블록네트워크차단 = false;

// 4. 선언 안 된 출력·스키마 틀린 출력 → 버림 + 실행 기록 (블록 안에서 직접 보냄)
await until(async () => (await fev('T-cust', `document.querySelectorAll('.tabulator-row').length`)) === 6, 8000);
await fev('T-cust', `Acora.emit('hacked', { x: 1 }); Acora.emit('customerSelected', { id: 3 }); true`);
await sleep(900);
await click(`${pane} .gb-logbtn`);
const logText = await until(`document.querySelector('${pane} .gb-log')?.textContent || ''`);
r.잘못된출력버림_기록 = /선언 안 된 출력 'hacked'/.test(logText) && /스키마 불일치로 버림/.test(logText);
const srvLog = await api('GET', `/api/canvases/${G.id}/runlog`);
r.실행기록_서버저장 = srvLog.entries.some((e) => /hacked/.test(e.msg));
await click(`${pane} .gb-logbtn`);

// 5. 연결 편집 화면: 노드 6개(블록 4 + fetch 2)·화살표 5개 표시
await click(`${pane} .gb-link`);
const nodesShown = await until(`document.querySelectorAll('${pane} .fe .react-flow__node').length`);
const edgesShown = await until(`document.querySelectorAll('${pane} .fe .react-flow__edge').length`);
r.연결편집화면 = nodesShown === 6 && edgesShown === 5;
await sleep(500);
await shot('4_flow_editor.png');
// 보드 단계 고르기: '인터넷에서' 없음 (보드는 예시 데이터만) · 보드 노드 칸에 안내 문장·id 없음
await click(`${pane} [data-plus-canvas]`);
r.보드피커_인터넷없음 = !!(await until(`!!document.querySelector('[data-picker] [data-pick="fetch-sample"]')`)) && !(await ev(`!!document.querySelector('[data-picker] [data-pick="fetch-http"]')`));
await ev(`document.querySelector('[data-picker] input')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true`);
await ev(`document.querySelector('${pane} .fe .react-flow__node .fe-fetch, ${pane} .fe [data-node].fe-fetch')?.click(); true`);
await until(`!!document.querySelector('${pane} .fe-side [data-ptab="in"]')`);
await ev(`document.querySelector('${pane} .fe-side [data-ptab="in"]')?.click(); true`);
r.보드칸_문장없음 = await ev(`(() => { const t = document.querySelector('${pane} .fe-side')?.innerText || ''; return !!t && !/아직 실행|마지막 실행에서|식:|노드\.칸/.test(t) && !document.querySelector('${pane} .fe-label-foot') && !document.querySelector('${pane} [data-help]'); })()`);
await ev(`document.querySelector('${pane} .react-flow__pane')?.click(); true`);

// 6. 편집 화면에서 깨진 연결 저장 → 거부 + 이유 표시 (map 노드를 만들어 순환시킴은 화면 조작이 길어, 화살표 map 편집으로 스키마 불일치를 만듦)
const edgeSel = `${pane} .fe .react-flow__edge[data-id*="pick.result-chart.setSeries"] path.react-flow__edge-interaction`;
const er = await rect(edgeSel);
let rejected = false;
if (er) {
  await ev(`(() => { const e = document.querySelector('${edgeSel}'); e.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: ${er.x + er.w / 2}, clientY: ${er.y + er.h / 2} })); return true; })()`);
  await until(`!!document.querySelector('${pane} .fe-text')`);
  await ev(`(() => { const t = document.querySelector('${pane} .fe-text'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, '{ "name": "{{cust.name}}" }'); t.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await click(`${pane} .fe-side .aw-btn`);
  await sleep(200);
  await click(`${pane} .fe-save`);
  const msg = await until(`document.querySelector('${pane} .fe-msg.fe-err')?.textContent || ''`);
  rejected = /저장 안 됨/.test(msg) && /스키마 불일치/.test(msg);
  console.log('편집 화면 거부 메시지:', msg);
  await shot('5_flow_editor_rejected.png');
}
const flowAfter = (await api('GET', '/api/canvases')).canvases.find((c) => c.id === G.id).flow;
r.편집화면_깨진연결거부 = rejected && JSON.stringify(flowAfter.edges) === JSON.stringify(board.flow.edges);

// 7. (선택) 말로 연결하기: 진짜 claude가 필요 → TALK=1 일 때만, 1회
if (process.env.TALK === '1') {
  await ev(`(() => { const t = document.querySelector('${pane} .fe-say'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(t, '고객을 누르면 결제 차트, 문의 내역, 지표가 그 고객 것으로 바뀌게'); t.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await click(`${pane} .fe-talk`);
  const m = await until(`(() => { const t = document.querySelector('${pane} .fe-msg')?.textContent || ''; return /초안을 만들었어요|AI 초안 실패/.test(t) && t; })()`, 200000, 1000);
  console.log('말로 연결하기:', m);
  r.말로연결하기_화면 = /검사 통과/.test(m || '');
  await sleep(600);
  await shot('6_flow_editor_ai_draft.png');
  if (r.말로연결하기_화면) { await click(`${pane} .fe-save`); await until(`/저장했어요/.test(document.querySelector('${pane} .fe-msg')?.textContent || '')`); }
}
await click(`${pane} .fe-close`);

// 8. AI 초안(또는 원래) 연결도로 다시 클릭 → 3블록 갱신
if (process.env.TALK === '1' && r.말로연결하기_화면) {
  await sleep(1500);
  await until(async () => (await fev('T-cust', `document.querySelectorAll('.tabulator-row').length`)) === 6, 8000);
  const t = await timed('C002', true);
  console.log('AI 연결도 클릭', t);
  r.AI연결도_클릭동작 = t.ok;
  await shot('7_board_ai_flow_click.png');
}

// 9. 칸 하나(문의 내역)를 지워도 나머지 연결은 계속 동작 (서버가 연결도에서 그 노드만 걷어냄)
await click(`${pane} .fe-close`).catch?.(() => {});
await api('PUT', `/api/canvases/${G.id}/flow`, { flow: board.flow }).catch(() => {});
await api('POST', `/api/canvases/${G.id}/ops`, { ops: [{ op: 'delete', id: 'T-inq' }] });
await sleep(1500);
await until(async () => (await fev('T-cust', `document.querySelectorAll('.tabulator-row').length`)) === 6, 8000);
{
  const fr = await rect(`${pane} [data-tile="T-cust"] iframe`);
  const rr = await fev('T-cust', `(() => { const r = document.querySelector('.tabulator-row[data-id="C005"]').getBoundingClientRect(); return { x: r.x + 30, y: r.y + r.height / 2 }; })()`);
  await mouse(fr.x + rr.x, fr.y + rr.y);
  const want = expect('C005');
  const ok = await until(async () => (await fev('T-chart', 'document.body.dataset.summary')) === want['T-chart'] && (await fev('T-met', 'document.body.dataset.summary')) === want['T-met'], 3000, 50);
  const fl = (await api('GET', '/api/canvases')).canvases.find((c) => c.id === G.id).flow;
  r.칸삭제후_나머지연결동작 = !!ok && !fl.nodes.some((n) => n.tile === 'T-inq') && !(await ev(`/연결도를 실행하지 못함/.test(document.body.innerText)`));
}

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
