// 블록 가져오기 화면 시험 (CDP, headless Edge, 인터넷 필요): 주식 예시 보드 = GitHub 차트 앱(어댑터) + 내 HTML 블록 "내 관심종목"
//   관심종목 클릭 → 차트가 그 종목으로 · 차트 블록은 허용한 unpkg 말고는 인터넷 막힘 · 칸 ⋯ 메뉴(인터넷 허용·연결 가능하게 만들기) · 보드 복제 → 내 블록(종목 메모) 가져와 추가 → 계속 동작
// 서버·창 띄우는 법은 tests/blocks_ui.mjs 머리말과 같음 (실서버 4200 금지)
//   실행: BASE=http://localhost:4315 CDP_PORT=9338 [SHOTS=docs/shots/blocks_import] node tests/blocks_import_ui.mjs
import fs from 'node:fs';
import { buildExample, connectMemo, read, BOARD_NAME } from '../blocks/sample/stock_example/setup.mjs';

const BASE = process.env.BASE || `http://localhost:${process.env.TEST_PORT || 4315}`, SHOTS = process.env.SHOTS;
if (/:4200\b/.test(BASE)) throw new Error('실서버(4200)에는 실행하지 않음');
const pages = await (await fetch(`http://127.0.0.1:${process.env.CDP_PORT || process.env.TEST_CDP || 9338}/json`)).json();
const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let n = 0; const wait = new Map(); const ctxs = new Map(); const sessions = new Map();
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
const setValue = (sel, v, proto = 'HTMLTextAreaElement') => ev(`(() => { const t = document.querySelector(${JSON.stringify(sel)}); if (!t) return false; Object.getOwnPropertyDescriptor(${proto}.prototype, 'value').set.call(t, ${JSON.stringify(v)}); t.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);

await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await call('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
await call('Runtime.enable'); await call('Page.enable');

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
const openBoard = async (id) => {
  await call('Page.navigate', { url: `${BASE}/?mode=agent` }); await sleep(1200);
  // 탭을 비우면 앱이 목록 첫 보드(원본)를 자동으로 열어 같은 칸 id(T-watch 등) iframe이 두 벌 생김 → 이 보드 탭 하나만 남겨 둠
  await ev(`localStorage.setItem('acora.tabs.v2', JSON.stringify({ '@나': { tabs: [{ kind: 'canvas', id: '${id}' }], active: 'canvas:${id}' } })); true`);
  await call('Page.navigate', { url: `${BASE}/?mode=agent` }); await sleep(1800);
  await showBoard(id);
};
const r = {};

// 준비: API로 예시 보드 (GitHub 가져오기 → unpkg 허용 → AI 초안 어댑터 → 내 관심종목 → 연결도)
const ex = await buildExample(api);
const G = ex.board, inName = (await api('GET', '/api/blocks')).blocks.find((b) => b.ref === ex.chart.ref).inputs[0].name;
r.준비_GitHub가져오기_어댑터 = ex.chart.license === 'MIT' && ex.gh.externalOrigins.includes('https://unpkg.com') && !!inName;
await openBoard(G.id);
const pane = (id) => `[data-pane="canvas:${id}"]`;
r.보드표시_2칸 = !!(await until(`document.querySelectorAll('${pane(G.id)} .gb-tile iframe[sandbox="allow-scripts"]').length === 2`));

// 1. 차트 앱이 unpkg 라이브러리로 뜸 (허용 주소) + 예시 앱 자체 데이터 28봉
const chartReady = await until(async () => (await fev('T-chart', `typeof series !== 'undefined' && series.data().length`)) === 28, 15000, 300);
r.차트앱_뜸_unpkg허용 = !!chartReady;
// 허용 안 한 주소는 막힘 (example.com fetch · 이 서버 API)
const probe = await fev('T-chart', `Promise.all([fetch('https://example.com/').then(() => 'OK', () => 'BLOCKED'), fetch('${BASE}/api/canvases').then(() => 'OK', () => 'BLOCKED')])`);
r.허용외_인터넷막힘 = JSON.stringify(probe) === '["BLOCKED","BLOCKED"]';
console.log('차트 블록 네트워크 시도', probe);
await sleep(500);
await shot('1_stock_board_before.png');

// 2. 관심종목 클릭(진짜 마우스) → 차트가 그 종목의 60봉 예시 데이터로, 제목 표시
const clickTicker = async (board, code) => {
  const fr = await rect(`${pane(board)} [data-tile="T-watch"] iframe`);
  const rr = await fev('T-watch', `(() => { const r = document.querySelector('li[data-code="${code}"]').getBoundingClientRect(); return { x: r.x + 40, y: r.y + r.height / 2 }; })()`);
  await mouse(fr.x + rr.x, fr.y + rr.y);
};
const expectClose = (code) => fev('T-watch', `DATA.find((s) => s.code === '${code}').bars.map((b) => b.close).join()`);
const chartState = () => fev('T-chart', `JSON.stringify({ n: series.data().length, closes: series.data().map((b) => b.close).join(), title: (document.getElementById('acoraTitle') || document.getElementById('acora-label') || {}).textContent || '' })`).then((s) => (s ? JSON.parse(s) : {}));
const showTicker = async (board, code) => {
  const want = await expectClose(code), t0 = Date.now();
  await clickTicker(board, code);
  const ok = await until(async () => { const s = await chartState(); return s.n === 60 && s.closes === want && s.title.includes(code); }, 4000, 60);
  return { ok: !!ok, ms: Date.now() - t0 };
};
const k1 = await showTicker(G.id, '000660');
await sleep(400);
await shot('2_stock_board_click_000660.png');
const k2 = await showTicker(G.id, '035420');
console.log('클릭 → 차트 ms', k1, k2);
r.관심종목클릭_차트바뀜 = k1.ok && k2.ok;

// 3. 칸 ⋯ 메뉴: 인터넷 허용 창(unpkg 1곳) · 연결 가능하게 만들기 창(어댑터 불러옴)
await click(`${pane(G.id)} [data-tile="T-chart"] .gb-more`);
await click(`${pane(G.id)} [data-tile="T-chart"] .gb-menu [data-act="net"]`);
const allowText = await until(`document.querySelector('.bi-allow')?.value || ''`);
await sleep(200); await shot('3_network_dialog.png');
r.인터넷허용창 = allowText === 'https://unpkg.com';
await click('.bi-x');
await click(`${pane(G.id)} [data-tile="T-chart"] .gb-more`);
await click(`${pane(G.id)} [data-tile="T-chart"] .gb-menu [data-act="adapter"]`);
const adText = await until(`document.querySelector('.bi-script')?.value || ''`);
await sleep(200); await shot('4_adapter_dialog.png');
r.어댑터창 = adText.includes(`Acora.on('${inName}'`) && !!(await ev(`document.querySelector('.bi-inputs').value.includes('${inName}')`));
await click('.bi-x');

// 4. 보드 복제 (화면 버튼) → "<원본> (내 사본)" 새 보드가 열림
const beforeDup = new Set((await api('GET', '/api/canvases')).canvases.map((c) => c.id)); // 저장소 사본에 같은 이름의 옛 사본이 있을 수 있음 → 새로 생긴 것만
await click(`${pane(G.id)} .gb-dup`);
const copy = await until(async () => (await api('GET', '/api/canvases')).canvases.find((c) => c.name === `${BOARD_NAME} (내 사본)` && !beforeDup.has(c.id)), 5000);
const opened = await until(`document.querySelector('[data-pane="canvas:${copy?.id}"]')?.style.display === 'flex'`, 5000);
r.복제_새보드열림 = !!copy && !!opened && JSON.stringify(copy.flow) === JSON.stringify((await api('GET', '/api/canvases')).canvases.find((c) => c.id === G.id).flow);

// 5. 사본만 열고(같은 칸 id가 두 보드에 있어 화면 시험용으로 탭 정리) 내 블록 "종목 메모"를 화면에서 가져와 추가
await openBoard(copy.id);
await until(`document.querySelectorAll('${pane(copy.id)} .gb-tile iframe').length === 2`);
await click(`${pane(copy.id)} .gb-add`);
await until(`!!document.querySelector('${pane(copy.id)} .gb-import')`);
await click(`${pane(copy.id)} .gb-import`);
await until(`!!document.querySelector('.bi-html')`);
await setValue('.bi-name', '종목 메모', 'HTMLInputElement');
await setValue('.bi-html', read('memo.html'));
await sleep(150); await shot('5_import_dialog_html.png');
await click('.bi-go');
const memoRef = await until(`document.querySelector('[data-import-done]')?.dataset.importDone || ''`, 8000);
await sleep(200); await shot('6_import_done.png');
await click('.bi-add');
await until(`document.querySelectorAll('${pane(copy.id)} .gb-tile iframe').length === 3`, 8000);
const memoTile = await until(async () => (await api('GET', '/api/canvases')).canvases.find((c) => c.id === copy.id).nodes.find((x) => x.data?.block === memoRef)?.id, 5000);
r.내블록_가져와추가 = !!memoRef && !!memoTile;

// 6. 연결(관심종목 → 메모)만 API로 저장 → 사본에서 클릭하면 차트·메모 둘 다 그 종목. 원본 보드엔 메모 없음
const cm = await connectMemo(api, copy.id, memoRef, memoTile);
await sleep(1500);
await until(async () => (await fev('T-chart', `typeof series !== 'undefined' && series.data().length`)) > 0, 15000, 300);
const k3 = await showTicker(copy.id, '035720');
const memoSym = await until(async () => (await fev(memoTile, 'document.body.dataset.symbol')) === '035720', 3000, 60);
await sleep(400); await shot('7_copy_with_memo_click_035720.png');
const k4 = await showTicker(copy.id, '005930');
const memoSym2 = await until(async () => (await fev(memoTile, 'document.body.dataset.symbol')) === '005930', 3000, 60);
const origFlow = (await api('GET', '/api/canvases')).canvases.find((c) => c.id === G.id).flow;
r.사본_내블록연결_동작 = cm.status === 200 && k3.ok && k4.ok && !!memoSym && !!memoSym2 && !origFlow.nodes.some((x) => x.id === 'memo');
console.log('사본 클릭', k3, k4, memoSym, memoSym2);
const fails = (await api('GET', `/api/canvases/${copy.id}/runlog`)).entries.filter((e) => e.level === 'error');
r.실행기록_오류없음 = !fails.length;
if (fails.length) console.log('오류 기록', fails);

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
