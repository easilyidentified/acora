// workflow 편집기 화살표 시험 (Track D, CDP, headless Edge). 진짜 claude 없음
// 실서버(4200)에 쓰지 말 것. tests/run.mjs가 띄운 시험 서버 + 시험 창에서 실행 (dist 서빙)
//   실행: node tests/run.mjs plan_edges_ui   (또는 BASE=… CDP_PORT=… UI_SECRET=… [SHOTS=폴더] node tests/plan_edges_ui.mjs)
// 항목: 잇는 점 근처에 놓아도 이어짐 · 노드 몸통에 놓아도 이어짐 · 선 굵기 2.5px 이상·화살촉 크게 · 되돌아가는 화살표가 노드를 안 지남
//       꺾는 점 끌기 → bend 저장 · 닫았다 열어도 남음 · 두 번 누르면 처음대로 · 꺾는 점 되돌리기(Ctrl+Z 한 번씩) · 보내면 plan.edges[].bend
import fs from 'node:fs';
import path from 'node:path';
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
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); const j = await r.json().catch(() => ({})); return { status: r.status, ...j }; };
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const setVal = (sel, v) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; const P = e instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(P.prototype, 'value').set.call(e, ${JSON.stringify(v)}); e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const rect = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, cx: b.left + b.width / 2, cy: b.top + b.height / 2 }; })()`);
const mouse = (type, x, y, extra = {}) => call('Input.dispatchMouseEvent', { type, x, y, button: 'left', ...extra });
const dbl = async (x, y) => { await mouse('mouseMoved', x, y, { button: 'none' }); for (const c of [1, 2]) { await mouse('mousePressed', x, y, { clickCount: c, buttons: 1 }); await mouse('mouseReleased', x, y, { clickCount: c }); } await sleep(250); };
const tap = async (x, y) => { await mouse('mouseMoved', x, y, { button: 'none' }); await mouse('mousePressed', x, y, { clickCount: 1, buttons: 1 }); await mouse('mouseReleased', x, y, { clickCount: 1 }); await sleep(250); };
const drag = async (a, b) => { await mouse('mouseMoved', a.cx, a.cy, { button: 'none' }); await mouse('mousePressed', a.cx, a.cy, { clickCount: 1, buttons: 1 });
  for (let i = 1; i <= 8; i++) await mouse('mouseMoved', a.cx + ((b.cx - a.cx) * i) / 8, a.cy + ((b.cy - a.cy) * i) / 8, { buttons: 1 }); await mouse('mouseReleased', b.cx, b.cy, { clickCount: 1 }); await sleep(300); };
const key = (type, k, code, vk, modifiers = 0) => call('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk, modifiers });
const ctrlZ = async (shift = false) => { await ev(`document.querySelector('${ed}')?.focus(), true`); await key('rawKeyDown', shift ? 'Z' : 'z', 'KeyZ', 90, shift ? 10 : 2); await key('keyUp', shift ? 'Z' : 'z', 'KeyZ', 90, shift ? 10 : 2); await sleep(300); };
const fire = (name, detail) => ev(`window.dispatchEvent(new CustomEvent(${JSON.stringify(name)}, { detail: ${JSON.stringify(detail)} })), true`);
const SHOTS = process.env.SHOTS;
const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const s = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(SHOTS, name), Buffer.from(s.result.data, 'base64')); };
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)
const ME = '@나', r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });

const conv = (await api('POST', '/api/convs', { as: ME })).conv;
await go(`${BASE}/?mode=agent`);
await ev(`localStorage.clear(); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`);
await go(`${BASE}/?mode=agent`);
await fire('mmp:open-conv', { id: conv.id });
const pane = `[data-pane="conv:${conv.id}"]`, ed = `${pane} [data-plan-editor]`;
await until(`document.querySelector('${pane}')?.style.display === 'flex'`);
await sleep(600);
await click(`${pane} [data-mode="plan"]`); await until(`!!document.querySelector('${ed} .react-flow__pane')`);
const nodeIds = () => ev(`[...document.querySelectorAll('${ed} [data-plan-node]')].map((e) => e.dataset.planNode)`);
// 노드는 한 줄로 (가로 간격 넉넉히): 빈 자리를 왼쪽 위부터 찾음
const freeSpot = () => ev(`(() => { const g = document.querySelector('${ed} .react-flow__pane').getBoundingClientRect();
  const ns = [...document.querySelectorAll('${ed} [data-plan-node]')].map((e) => e.getBoundingClientRect());
  for (let y = g.top + 20; y + 150 < g.bottom - 10; y += 30) for (let x = g.left + 20; x + 270 < g.right - 50; x += 30)
    if (!ns.some((b) => x < b.right + 60 && x + 270 > b.left - 60 && y < b.bottom + 30 && y + 150 > b.top - 30)) return { x, y };
  return null; })()`);
const addAt = async (kind) => { const p = await freeSpot(); if (!p) return false; const n0 = (await nodeIds()).length; await dbl(p.x, p.y);
  if (!(await until(`!!document.querySelector('${ed} [data-plan-menu]')`, 3000))) return false; await click(`${ed} [data-plan-add="${kind}"]`);
  return !!(await until(`document.querySelectorAll('${ed} [data-plan-node]').length === ${n0 + 1}`, 3000)); };
const hh = (node, id) => rect(`${ed} [data-plan-node="${node}"] .react-flow__handle[data-handleid="${id}"]`);
const body = (node) => rect(`${ed} [data-plan-node="${node}"]`);
const edgeSel = (id) => `${ed} .react-flow__edge[data-testid="rf__edge-${id}"]`;
const edgeD = (id) => ev(`document.querySelector('${edgeSel(id)} path.react-flow__edge-path')?.getAttribute('d') || null`);
// 화살표 위 점들 (화면 좌표): 길이 4px마다
const pts = (id) => ev(`(() => { const p = document.querySelector('${edgeSel(id)} path.react-flow__edge-path'); if (!p) return null; const m = p.getScreenCTM(), L = p.getTotalLength(), out = [];
  for (let s = 0; s <= L; s += 4) { const q = new DOMPoint(p.getPointAtLength(s).x, p.getPointAtLength(s).y).matrixTransform(m); out.push({ x: q.x, y: q.y }); } return out; })()`);

const ok3 = (await addAt('step')) && (await addAt('step')) && (await addAt('step'));
const [A, B, C] = await nodeIds();
for (const [id, t] of [[A, '조사'], [B, '정리'], [C, '검토']]) await setVal(`${ed} [data-plan-node="${id}"] [data-plan-item="0"] [data-plan-text]`, t);
await ev(`document.activeElement?.blur(); true`);

// 1. 잇는 점 근처(점 밖 45px)에 놓아도 이어짐
const bin = await hh(B, 'in');
await drag(await hh(A, 'out'), { cx: bin.cx - 12, cy: bin.cy + 42 }); // 점 바깥 (누름 자리도 밖), 노드 몸통도 밖
r.근처에_놓아도_이음 = !!ok3 && !!(await until(`!!document.querySelector('${edgeSel(`e-${A}.out-${B}`)}')`, 3000));
if (!r.근처에_놓아도_이음) console.log({ ok3, A, B, C, bin, n: await ev(`document.querySelectorAll('${ed} .react-flow__edge').length`) });

// 2. 노드 몸통(가운데)에 놓아도 이어짐 (입구 점에서 먼 곳)
const cb = await body(C);
await drag(await hh(B, 'out'), { cx: cb.x + cb.w * 0.6, cy: cb.y + 14 });
r.몸통에_놓아도_이음 = !!(await until(`!!document.querySelector('${edgeSel(`e-${B}.out-${C}`)}')`, 3000));
if (!r.몸통에_놓아도_이음) console.log({ cb, n: await ev(`[...document.querySelectorAll('${ed} .react-flow__edge')].map((e) => e.dataset.testid)`) });

// 3. 굵은 선 · 큰 화살촉 · 글(맞음/아님 자리) 그대로
const look = await ev(`(() => { const p = document.querySelector('${ed} .react-flow__edge path.react-flow__edge-path'), m = document.querySelector('${ed} marker');
  if (!p || !m) return null; const sw = parseFloat(getComputedStyle(p).strokeWidth), u = m.getAttribute('markerUnits'), w = +m.getAttribute('markerWidth');
  return { sw, eff: u === 'userSpaceOnUse' ? w : w * sw, type: p.closest('.react-flow__edge').className.baseVal || p.closest('.react-flow__edge').getAttribute('class') }; })()`);
r.굵은선_큰화살촉 = !!look && look.sw >= 2.5 && look.eff >= 28 && /react-flow__edge-plan/.test(look.type);
if (!r.굵은선_큰화살촉) console.log({ look });

// 4. 되돌아가는 화살표 C → A: 지나는 노드(A·B·C) 안을 가로지르지 않음 (양 끝 10px 빼고)
await drag(await hh(C, 'out'), await body(A));
const BK = `e-${C}.out-${A}`;
const backOn = await until(`!!document.querySelector('${edgeSel(BK)}')`, 3000);
await sleep(300);
const bp = await pts(BK);
const boxes = await ev(`[...document.querySelectorAll('${ed} [data-plan-node]')].map((e) => { const b = e.getBoundingClientRect(); return { l: b.left + 2, t: b.top + 2, r: b.right - 2, b: b.bottom - 2 }; })`);
const ends = bp && [bp[0], bp.at(-1)];
const inside = bp ? bp.filter((p) => !ends.some((e) => Math.hypot(p.x - e.x, p.y - e.y) < 12) && boxes.some((b) => p.x > b.l && p.x < b.r && p.y > b.t && p.y < b.b)).length : -1;
const below = bp && Math.max(...bp.map((p) => p.y)) > Math.max(...boxes.map((b) => b.b));
r.되돌아감_노드_안지남 = !!backOn && inside === 0 && !!below;
if (!r.되돌아감_노드_안지남) console.log({ backOn, inside, below, n: bp?.length });
await shot('edges_1_back.png');

// 5. 화살표 누름 → 꺾는 점 손잡이 → 끌기 = bend 저장 (길이 바뀜)
const d0 = await edgeD(BK);
const mid = bp[Math.floor(bp.length / 2)];
await tap(mid.x, mid.y);
const hd = await until(`(() => { const h = document.querySelector('${ed} [data-plan-bend="${BK}"]'); if (!h) return null; const b = h.getBoundingClientRect(); return { cx: b.left + b.width / 2, cy: b.top + b.height / 2 }; })()`, 3000);
if (hd) await drag(hd, { cx: hd.cx + 40, cy: hd.cy + 60 });
const d1 = await edgeD(BK);
const bent = await ev(`!!document.querySelector('${ed} [data-plan-bend="${BK}"][data-bent]')`);
r.꺾는점_끌기 = !!hd && bent && !!d1 && d1 !== d0;
if (!r.꺾는점_끌기) console.log({ hd, bent, d0, d1, top: hd && (await ev(`(() => { const e = document.elementFromPoint(${hd.cx}, ${hd.cy}); return e && (e.className?.baseVal ?? e.className) + ' ' + e.tagName; })()`)) });
await shot('edges_2_bend.png');

// 6. 닫았다 열어도 남음 (초안)
await click(`${pane} [data-mode="text"]`); await until(`!document.querySelector('${ed}')`);
await click(`${pane} [data-mode="plan"]`); await until(`!!document.querySelector('${edgeSel(BK)}')`);
await sleep(400);
const d2 = await edgeD(BK);
r.닫았다_열어도_남음 = d2 === d1;
if (!r.닫았다_열어도_남음) console.log({ d1, d2 });

// 7. 손잡이 두 번 누르기 = 처음대로 (bend 지움) → 다시 끌어 둠
const bp2 = await pts(BK), mid2 = bp2[Math.floor(bp2.length / 2)];
await tap(mid2.x, mid2.y);
const hd2 = await until(`(() => { const h = document.querySelector('${ed} [data-plan-bend="${BK}"]'); if (!h) return null; const b = h.getBoundingClientRect(); return { cx: b.left + b.width / 2, cy: b.top + b.height / 2 }; })()`, 3000);
if (hd2) await dbl(hd2.cx, hd2.cy);
const reset = await until(`!!document.querySelector('${ed} [data-plan-bend="${BK}"]:not([data-bent])')`, 2000);
const d3 = await edgeD(BK);
r.두번_누르면_처음대로 = !!hd2 && !!reset && d3 === d0;
if (!r.두번_누르면_처음대로) console.log({ hd2, reset, d0, d3 });
// 7b. 되돌리기 = 꺾는 점도 노드 끌기처럼 한 번씩 (두 번 누르기 → 되돌리면 꺾인 길 · 한 번 더 → 처음 길 · 다시 두 번 → 처음대로)
await ctrlZ();
const u7 = await until(`!!document.querySelector('${ed} [data-plan-bend="${BK}"][data-bent]')`, 2000), d7a = await edgeD(BK);
await ctrlZ();
const u7b = await until(`!!document.querySelector('${edgeSel(BK)}') && !document.querySelector('${ed} [data-plan-bend="${BK}"][data-bent]')`, 2000), d7b = await edgeD(BK);
await ctrlZ(true); await ctrlZ(true);
const d7c = await edgeD(BK);
r.꺾는점_되돌리기 = !!u7 && d7a === d1 && !!u7b && d7b === d0 && d7c === d0;
if (!r.꺾는점_되돌리기) console.log({ u7, d7a, d1, u7b, d7b, d7c, d0 });
const bp3 = await pts(BK), mid3 = bp3[Math.floor(bp3.length / 2)];
await tap(mid3.x, mid3.y);
const hd3 = await until(`(() => { const h = document.querySelector('${ed} [data-plan-bend="${BK}"]'); if (!h) return null; const b = h.getBoundingClientRect(); return { cx: b.left + b.width / 2, cy: b.top + b.height / 2 }; })()`, 3000);
if (hd3) await drag(hd3, { cx: hd3.cx - 30, cy: hd3.cy + 50 });

// 8. 보내기 → 서버에 저장된 plan.edges[].bend (11-28 C1: 모든 노드는 시작점에서 닿아야 보내짐 → 시작점 → A를 먼저 이음)
const sOut = await rect(`${ed} [data-plan-start] .react-flow__handle`), aIn = await rect(`${ed} [data-plan-node="${A}"] .react-flow__handle[data-handleid="in"]`);
if (sOut && aIn) await drag(sOut, aIn);
await click(`${ed} [data-plan-send]`);
await until(`!document.querySelector('${ed}')`);
const saved = (await api('GET', `/api/convs/${conv.id}/messages?as=${encodeURIComponent(ME)}`)).conv;
const se = saved?.plans?.[0]?.edges || [];
const sb = se.find((e) => e.from[0] === C && e.to[0] === A)?.bend;
r.보내면_bend_저장 = se.filter((e) => !/^start/.test(e.from[0])).length === 3 && !!sb && Math.abs(sb.dx + 30) <= 3 && Math.abs(sb.dy - 50) <= 3 && se.filter((e) => e.bend).length === 1;
if (!r.보내면_bend_저장) console.log(JSON.stringify(se));

// 9. 읽기 전용 그림(WorkflowMini): 화살촉 있음 · 되돌아가는 길은 상자 아래로
const mini = await ev(`(() => { const s = document.querySelector('${pane} [data-wf-mini]'); if (!s) return 'none'; const es = [...s.querySelectorAll('.wf-mini-e')];
  const rs = [...s.querySelectorAll('.wf-mini-n')].map((x) => ({ y: +x.getAttribute('y'), h: +x.getAttribute('height') }));
  return { marker: es.every((e) => /url\\(#/.test(e.getAttribute('marker-end') || '')), n: es.length, low: Math.max(...es.map((e) => e.getBBox().y + e.getBBox().height)) > Math.max(...rs.map((x) => x.y + x.h)) }; })()`);
if (mini !== 'none') { r.작은그림_화살촉_아래로 = mini.marker && mini.n === 3 && mini.low; if (!r.작은그림_화살촉_아래로) console.log({ mini }); }

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
