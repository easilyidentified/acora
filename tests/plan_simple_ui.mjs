// 내용 보기(카드) 화면 시험 (S2 U7, Plan.jsx CardNode·눈 버튼, 시안 Flow.jsx 544-546·944-990, CDP · headless Edge). 간단히 보기(AI 요약)는 폐기 → 서버 부름 없음
//   실행: node tests/run.mjs plan_simple_ui   (SHOTS=폴더 → 화면 사진)
// G1 눈 → 같은 노드·같은 화살표, 노드 = 284 카드 (그 자리 글 칸) · 시작점 = 150×56 알약 · 확대 1 · 설명 창 닫힘 · /api/plan/simplify 안 부름
// G2 카드 자리 = 아이콘 자리 × 2.3 (가로) · G3 내용 보기 = 두 번 누름 메뉴·우클릭·설명 창 없음, 글은 그 자리에서 고침
// G4 카드 끌기 = 아이콘 자리로 되돌려 저장 · 다시 눈 = 아이콘 노드 · G5 목록 보기로 넘기면 끔 (목록 보기엔 눈 없음)
import fs from 'node:fs';
import path from 'node:path';
import { reduceMotionOn } from './reduce-motion.mjs';

const BASE = process.env.BASE || `http://localhost:${process.env.TEST_PORT || 4315}`;
if (/:4200\b/.test(BASE)) throw new Error('실서버(4200)에는 실행하지 않음');
const SHOTS = process.env.SHOTS || '';
const pages = await (await fetch(`http://127.0.0.1:${process.env.CDP_PORT || process.env.TEST_CDP || 9338}/json`)).json();
const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let n = 0; const wait = new Map();
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } });
const call = (method, params = {}) => new Promise((r) => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (js) => { const r = await call('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) console.log('JS 오류', r.result.exceptionDetails.exception?.description); return r.result.result?.value; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (js, ms = 6000) => { for (let t = 0; t < ms; t += 200) { const v = await ev(js); if (v) return v; await sleep(200); } return ev(js); };
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return r.json().catch(() => ({})); };
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const fire = (name, detail) => ev(`window.dispatchEvent(new CustomEvent(${JSON.stringify(name)}, { detail: ${JSON.stringify(detail)} })), true`);
const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const s = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(SHOTS, name), Buffer.from(s.result.data, 'base64')); };
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)
const ME = '@나', r = {};
const cleanup = () => ev(`localStorage.removeItem('acora.planView'), true`);
process.on('unhandledRejection', async (e) => { console.log('중단', e?.stack || e); console.log(r); await cleanup(); process.exit(1); });

// 시작 → a → (b1|b2 병렬) → q 갈래 (맞음 → d, 아님 → a)
const S = (id, name, text) => ({ id, kind: 'step', name, items: [{ type: 'query', text }] });
const PLAN = { nodes: [{ id: 'st', kind: 'start' }, S('a', '자료 모으기', '이번 주 뉴스 모으기'), S('b1', '국내 기사 정리', '국내 기사'), S('b2', '해외 기사 정리', '해외 기사'),
  { id: 'q', kind: 'branch', name: '충분한가', items: [{ type: 'query', text: '자료가 충분한가' }] }, S('d', '보고서 쓰기', '보고서 한 장')],
  edges: [['st', 'out', 'a'], ['a', 'out', 'b1'], ['a', 'out', 'b2'], ['b1', 'out', 'q'], ['b2', 'out', 'q'], ['q', 'yes', 'd'], ['q', 'no', 'a']].map(([a, p, b]) => ({ from: [a, p], to: [b, 'in'] })) };

const conv = (await api('POST', '/api/convs', { as: ME })).conv;
await go(`${BASE}/?mode=agent`);
await ev(`localStorage.clear(); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`);
await go(`${BASE}/?mode=agent`);
await fire('mmp:open-conv', { id: conv.id });
const pane = `[data-pane="conv:${conv.id}"]`, ed = `${pane} [data-plan-editor]`, EYE = `${ed} [data-plan-cards]`;
await until(`document.querySelector('${pane}')?.style.display === 'flex'`); await sleep(500);
await ev(`(() => { const d = { title: 't', plan: ${JSON.stringify(PLAN)}, handled: false }; document.querySelector('${pane} [data-mode-toggle]').dispatchEvent(new CustomEvent('acora-wf-import', { bubbles: true, detail: d })); return d.handled; })()`);
await until(`document.querySelectorAll('${ed} [data-plan-node]').length === 5`); await sleep(700);
const edgeIds = () => ev(`[...document.querySelectorAll('${ed} .react-flow__edge')].map((e) => (e.getAttribute('data-testid') || '').replace('rf__edge-', '')).sort().join(',')`);
const texts = () => ev(`[...document.querySelectorAll('${ed} [data-plan-node] [data-plan-title]')].map((e) => e.textContent).join('|')`); // 원래 보기 = 아이콘 노드 제목
const e0 = await edgeIds(), t0 = await texts();
const rect = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, cx: b.left + b.width / 2, cy: b.top + b.height / 2 }; })()`);
const mouse = (type, x, y, extra = {}) => call('Input.dispatchMouseEvent', { type, x, y, button: 'left', ...extra });
const zoomOf = () => ev(`Number((getComputedStyle(document.querySelector('${ed} .react-flow__viewport')).transform.match(/matrix\\(([^,]+)/) || [])[1])`);
const draft = () => ev(`Object.values(JSON.parse(localStorage.getItem('acora.planDrafts.v1') || '{}')).map((x) => x?.plan).find((p) => p?.nodes?.some((n) => n.id === 'b1'))`);
await ev(`(() => { const f = window.fetch; window.__f = f; window.__simp = 0; window.fetch = (u, o) => { if (String(u).includes('/api/plan/simplify')) window.__simp++; return f(u, o); }; return true; })()`);
const z0 = await zoomOf(), ia = await rect(`${ed} [data-plan-node="a"]`), ib = await rect(`${ed} [data-plan-node="b1"]`);

// G1 눈 → 카드
const eye0 = await ev(`(() => { const b = document.querySelector('${EYE}'); return b && { tip: b.getAttribute('aria-label'), pressed: b.getAttribute('aria-pressed') }; })()`);
await click(EYE);
await sleep(700); // 확대 1로 옮기는 0.25초 뒤에 잼
const g1 = await until(`(() => { const cs = [...document.querySelectorAll('${ed} [data-plan-node][data-plan-cardview]')], st = document.querySelector('${ed} [data-plan-start][data-plan-cardview]'); if (cs.length !== 5 || !st) return false;
  const sb = st.getBoundingClientRect(); return { w: [...new Set(cs.map((c) => Math.round(c.getBoundingClientRect().width)))].join(), start: Math.round(sb.width) + 'x' + Math.round(sb.height), startText: st.textContent,
    text: !!document.querySelector('${ed} [data-plan-node="a"] [data-plan-text] .cm-content[contenteditable=true]'), side: !!document.querySelector('${ed} [data-plan-side]'), pressed: document.querySelector('${EYE}').getAttribute('aria-pressed') }; })()`, 6000);
await sleep(600);
const z1 = await zoomOf(), e1 = await edgeIds(), simp = await ev('window.__simp');
r.G1_눈_카드_알약_확대1 = !!g1 && g1.w === '284' && g1.start === '150x56' && g1.startText === '직접 실행' && g1.text && !g1.side && g1.pressed === 'true' && e1 === e0 && e0.split(',').length === 7 && Math.abs(z1 - 1) < 0.01 && simp === 0
  && eye0?.tip === '내용 보기' && eye0.pressed === 'false';
if (!r.G1_눈_카드_알약_확대1) console.log({ eye0, g1, e0, e1, z1, simp });
await shot('plan_cards_on.png');

// G2 자리 비율 (가로 2.3)
const ca = await rect(`${ed} [data-plan-node="a"]`), cb = await rect(`${ed} [data-plan-node="b1"]`);
const k2 = (cb.x - ca.x) / ((ib.x + ib.w / 2 - ia.x - ia.w / 2) / z0);
r.G2_자리_비율 = Math.abs(k2 - 2.3) < 0.05;
if (!r.G2_자리_비율) console.log({ k2, ia, ib, ca, cb, z0 });

// G3 메뉴·우클릭·설명 창 없음 · 그 자리 글 고치기
await ev(`(() => { const w = document.querySelector('${ed} [data-plan-node="a"] [data-plan-text]').cmView; w.dispatch({ changes: { from: 0, to: w.state.doc.length, insert: '카드에서 고침' } }); return true; })()`);
let txt3 = null; for (let k = 0; k < 15 && !txt3; k++) { await sleep(200); if ((await draft())?.nodes.find((n) => n.id === 'a')?.items[0]?.text === '카드에서 고침') txt3 = 'ok'; }
const sp = await rect(`${ed} [data-k~=pl-f-sp]`);
for (const c of [1, 2]) { await mouse('mousePressed', sp.cx, sp.cy, { clickCount: c, buttons: 1 }); await mouse('mouseReleased', sp.cx, sp.cy, { clickCount: c }); }
const { px, py } = await ev(`(() => { const pane = document.querySelector('${ed} .react-flow__pane'), b = pane.getBoundingClientRect(); for (let y = b.bottom - 40; y > b.top + 60; y -= 30) for (let x = b.left + 40; x < b.right - 200; x += 30) if (document.elementFromPoint(x, y) === pane) return { px: x, py: y }; return {}; })()`); // 빈 곳 (보내기 단추·지도·카드 아님)
for (const c of [1, 2]) { await mouse('mousePressed', px, py, { clickCount: c, buttons: 1 }); await mouse('mouseReleased', px, py, { clickCount: c }); }
await mouse('mousePressed', px, py, { button: 'right', clickCount: 1, buttons: 2 }); await mouse('mouseReleased', px, py, { button: 'right', clickCount: 1 });
await sleep(500);
const no3 = await ev(`!document.querySelector('${ed} [data-plan-side]') && !document.querySelector('${ed} [data-plan-menu]') && !document.querySelector('[data-cv-menu]')`);
r.G3_메뉴없음_그자리고침 = txt3 === 'ok' && no3;
if (!r.G3_메뉴없음_그자리고침) console.log({ txt3, no3 });

// G4 카드 끌기 = 아이콘 자리로 (115px ÷ 2.3 = 50) · 다시 눈 = 원래
const pa = (await draft()).nodes.find((n) => n.id === 'a').pos;
const s4 = await rect(`${ed} [data-plan-node="a"] [data-k~=pl-f-sp]`), c4a = await rect(`${ed} [data-plan-node="a"]`);
await mouse('mouseMoved', s4.cx, s4.cy, { button: 'none' }); await mouse('mousePressed', s4.cx, s4.cy, { clickCount: 1, buttons: 1 });
await mouse('mouseMoved', s4.cx + 1, s4.cy, { buttons: 1 }); // 끌기 시작 (첫 움직임은 시작 문턱으로 쓰임)
for (let i = 1; i <= 5; i++) await mouse('mouseMoved', s4.cx + 1 + 23 * i, s4.cy, { buttons: 1 });
await mouse('mouseReleased', s4.cx + 116, s4.cy, { clickCount: 1 }); await sleep(700);
const c4b = await rect(`${ed} [data-plan-node="a"]`), moved = c4b.x - c4a.x; // 확대 1 = 카드가 옮겨 간 화면 거리
const pb = (await draft()).nodes.find((n) => n.id === 'a').pos;
await click(EYE);
const g4 = await until(`document.querySelectorAll('${ed} [data-plan-cardview]').length === 0 && document.querySelectorAll('${ed} [data-k~=pl-inode][data-plan-node]').length === 5 && document.querySelector('${EYE}').getAttribute('aria-pressed') === 'false' && document.querySelector('${EYE}').getAttribute('aria-label') === '내용 보기'`);
r.G4_끌기_아이콘자리_다시눈 = moved > 60 && Math.abs(pb.x - pa.x - moved / 2.3) <= 1.5 && Math.abs(pb.y - pa.y) <= 2 && !!g4 && (await edgeIds()) === e0;
if (!r.G4_끌기_아이콘자리_다시눈) console.log({ pa, pb, moved, g4 });

// G5 목록 보기로 넘기면 끔
await click(EYE); await until(`document.querySelectorAll('${ed} [data-plan-cardview]').length === 6`);
await click(`${ed} [data-plan-view="list"]`);
const g5a = await until(`!!document.querySelector('${ed} [data-plan-list]') && !document.querySelector('${ed} [data-plan-cards]')`);
await click(`${ed} [data-plan-view="canvas"]`);
const g5b = await until(`document.querySelectorAll('${ed} [data-k~=pl-inode][data-plan-node]').length === 5 && document.querySelectorAll('${ed} [data-plan-cardview]').length === 0`);
r.G5_목록보기_넘기면_끔 = !!g5a && !!g5b;
if (!r.G5_목록보기_넘기면_끔) console.log({ g5a, g5b });
await ev(`window.fetch = window.__f, true`);

await cleanup();
ws.close();
const keys = Object.keys(r), ok = keys.filter((k) => r[k]);
for (const k of keys) console.log(`${r[k] ? 'PASS' : 'FAIL'} ${k}`);
console.log(`\n${ok.length}/${keys.length} 통과`);
process.exit(ok.length === keys.length ? 0 : 1);
