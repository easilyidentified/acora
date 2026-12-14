// workflow 편집 구조·목록 보기·지도 화면 시험 (11-29 Track I, CDP · headless Edge). 진짜 claude 없음. tests/run.mjs가 띄운 시험 서버 + 시험 창 (dist 서빙)
//   실행: node tests/run.mjs plan_list_ui   (SHOTS=폴더 → 화면 사진)
// I1 화살표 + (마우스 따라감) → [단계] = 사이에 끼움·뒤 노드 밂 · I2 되돌리기·다시 (Ctrl+Z / Ctrl+Shift+Z) · I3 캔버스 Delete = 앞뒤 이어 줌 + 되돌리기
// I4 Space+끌기 = 화면만 이동 (노드 안 움직임·안 골라짐·안 이어짐) · I5 지도 누름 = 그곳으로 · I6 전구 = 단축키 목록 · I7 보기 전환 + 기억 (입력칸·대화 카드)
// I8 목록 ‹ › = 그 줄·아래 줄 바뀜 + Shift+휠 · I9 목록 글 고치기 = 캔버스와 같은 초안 · I10 줄 사이 + (따라감) → 단계 끼우기 · I11 노드 + = 병렬 · I12 있는 노드로 잇기 · I13 끊기 · I14 Delete + 되돌리기
// I15 글자 입력만 묶음 (깃발은 따로 되돌림) · I16 화살표 키 노드 옮기기 = 되돌리기 기록
// I17 Ctrl+→ 여러 번 = 화면이 새 노드를 따라감 · I18 고친 초안은 다시 켜도 남음 (localStorage acora.planDrafts.v1)
// I21 반복 있는 workflow 지도 (12-01 D): 캔버스 지도 = 편집기와 같은 길 (되돌아가는 길만 노드 아래로) · 세로 지도 = 목록 줄 순서, 앞 화살표는 아래로, 되돌아감만 한쪽 옆으로 · 누르면 그 노드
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
const see = (sel) => ev(`document.querySelector(${JSON.stringify(sel)})?.scrollIntoView({ block: 'center' }), true`);
const until = async (js, ms = 6000) => { for (let t = 0; t < ms; t += 200) { const v = await ev(js); if (v) return v; await sleep(200); } return ev(js); };
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return r.json().catch(() => ({})); };
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const fire = (name, detail) => ev(`window.dispatchEvent(new CustomEvent(${JSON.stringify(name)}, { detail: ${JSON.stringify(detail)} })), true`);
const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const s = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(SHOTS, name), Buffer.from(s.result.data, 'base64')); };
const rect = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, cx: b.left + b.width / 2, cy: b.top + b.height / 2 }; })()`);
const mouse = (type, x, y, extra = {}) => call('Input.dispatchMouseEvent', { type, x, y, button: 'left', ...extra });
const tap = async (x, y) => { await mouse('mouseMoved', x, y, { button: 'none' }); await mouse('mousePressed', x, y, { clickCount: 1, buttons: 1 }); await mouse('mouseReleased', x, y, { clickCount: 1 }); await sleep(200); };
const hover = async (x, y) => { await mouse('mouseMoved', x, y, { button: 'none' }); await sleep(150); };
const key = (type, k, code, vk, modifiers = 0, text) => call('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk, modifiers, ...(text ? { text } : {}) });
const dbl2 = async (x, y) => { await mouse('mouseMoved', x, y, { button: 'none' }); for (const c of [1, 2]) { await mouse('mousePressed', x, y, { clickCount: c, buttons: 1 }); await mouse('mouseReleased', x, y, { clickCount: c }); } };
// 설명 창 열기 = 맞춤 → 동그라미 더블클릭
const openNode = async (id) => { await click(`${ed} [data-plan-fit]`); await sleep(400); // 맞춤 최소 0.85 (S2 U4) → 노드가 칸 밖이면 휠로 줄여 봄 (휠 = 확대·축소)
  let c = null; for (let k = 0; k < 5; k++) { c = await rect(`${ed} [data-plan-node="${id}"] [data-k~=pl-circle]`); const g = await rect(`${ed} .react-flow__pane`); if (!c || !g || (c.cx > g.x + 20 && c.cx < g.x + g.w - 20 && c.cy > g.y + 60 && c.cy < g.y + g.h - 20)) break; await wheel(g.cx, g.cy, 300); await sleep(300); }
  if (c) await dbl2(c.cx, c.cy); return until(`!!document.querySelector('${ed} [data-plan-card="${id}"]')`, 2000); };
const press = async (k, code, vk, modifiers = 0) => { await key('rawKeyDown', k, code, vk, modifiers); await key('keyUp', k, code, vk, modifiers); await sleep(300); };
const ctrlZ = (shift = false) => press(shift ? 'Z' : 'z', 'KeyZ', 90, shift ? 10 : 2);
const wheel = async (x, y, dy, modifiers = 0) => { await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: dy, modifiers }); await sleep(300); };
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)
const ME = '@나', r = {};
const cleanup = () => ev(`localStorage.removeItem('acora.planView'), true`); // 다음 시험은 캔버스 보기로
process.on('unhandledRejection', async (e) => { console.log('중단', e?.stack || e); console.log(r); await cleanup(); process.exit(1); });

// 시작 → a → (b1|b2|b3|b4 병렬) → c → q 갈래 (맞음 → d → f, 아님 → e)
const S = (id, name, text) => ({ id, kind: 'step', name, items: [{ type: 'query', text }] });
const PLAN = { nodes: [{ id: 'st', kind: 'start' }, S('a', '자료 모으기', '이번 주 뉴스 모으기'), S('b1', '국내', '국내 기사'), S('b2', '해외', '해외 기사'), S('b3', '논문', '논문 찾기'), S('b4', '커뮤니티', '커뮤니티 글'),
  S('c', '합치기', '네 갈래 합치기'), { id: 'q', kind: 'branch', name: '충분한가', items: [{ type: 'query', text: '자료가 충분한가' }] }, S('d', '보고서', '보고서 쓰기'), S('f', '보내기', '팀에 보내기'), S('e', '더 찾기', '빠진 부분 더 찾기')],
  edges: [['st', 'out', 'a'], ['a', 'out', 'b1'], ['a', 'out', 'b2'], ['a', 'out', 'b3'], ['a', 'out', 'b4'], ['b1', 'out', 'c'], ['b2', 'out', 'c'], ['b3', 'out', 'c'], ['b4', 'out', 'c'], ['c', 'out', 'q'], ['q', 'yes', 'd'], ['d', 'out', 'f'], ['q', 'no', 'e']]
    .map(([a, p, b]) => ({ from: [a, p], to: [b, 'in'] })) };

const conv = (await api('POST', '/api/convs', { as: ME })).conv;
await go(`${BASE}/?mode=agent`);
await ev(`localStorage.clear(); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`);
await go(`${BASE}/?mode=agent`);
await fire('mmp:open-conv', { id: conv.id });
const pane = `[data-pane="conv:${conv.id}"]`, ed = `${pane} [data-plan-editor]`;
await until(`document.querySelector('${pane}')?.style.display === 'flex'`); await sleep(500);
await ev(`(() => { const d = { title: 't', plan: ${JSON.stringify(PLAN)}, handled: false }; document.querySelector('${pane} [data-mode-toggle]').dispatchEvent(new CustomEvent('acora-wf-import', { bubbles: true, detail: d })); return d.handled; })()`);
await until(`document.querySelectorAll('${ed} [data-plan-node]').length === 10`); await sleep(700);
const edgeSel = (id) => `${ed} .react-flow__edge[data-testid="rf__edge-${id}"]`;
const edgeIds = () => ev(`[...document.querySelectorAll('${ed} .react-flow__edge')].map((e) => (e.getAttribute('data-testid') || '').replace('rf__edge-', '')).sort()`);
const nodeIds = () => ev(`[...document.querySelectorAll('${ed} [data-plan-node]')].map((e) => e.dataset.planNode)`);
const edgePt = (id, f) => ev(`(() => { const p = document.querySelector('${edgeSel(id)} path.react-flow__edge-path'); if (!p) return null; const L = p.getTotalLength(), q = p.getPointAtLength(L * ${f}), m = p.getScreenCTM(); return { cx: q.x * m.a + m.e, cy: q.y * m.d + m.f }; })()`);
const nodeX = (id) => ev(`(() => { const t = document.querySelector('${ed} .react-flow__node[data-id="${id}"]')?.style.transform.match(/translate\\(([-\\d.]+)px, ([-\\d.]+)px\\)/); return t && { x: +t[1], y: +t[2] }; })()`);
const vp = () => ev(`(() => { const m = document.querySelector('${ed} .react-flow__viewport')?.style.transform.match(/translate\\(([-\\d.]+)px, ([-\\d.]+)px\\) scale\\(([\\d.]+)\\)/); return m && { x: +m[1], y: +m[2], z: +m[3] }; })()`);
await shot('list_0_canvas.png');

// I1 화살표 + → 단계 = 사이에 끼움 (c → q). 먼저 그 화살표 쪽으로 확대 (Space+휠)
const pz = await edgePt('e-c.out-q', 0.5);
await hover(pz.cx, pz.cy); await key('keyDown', ' ', 'Space', 32, 0, ' '); await wheel(pz.cx, pz.cy, -300); await wheel(pz.cx, pz.cy, -300); await key('keyUp', ' ', 'Space', 32); await sleep(200);
const p30 = await edgePt('e-c.out-q', 0.35), p70 = await edgePt('e-c.out-q', 0.65);
await hover(p30.cx, p30.cy);
const plus1 = await until(`(() => { const b = document.querySelector('${ed} [data-plan-eplus="e-c.out-q"]')?.getBoundingClientRect(); return b && { cx: b.left + b.width / 2, cy: b.top + b.height / 2 }; })()`, 2000);
await hover(p70.cx, p70.cy);
const plus2 = await rect(`${ed} [data-plan-eplus="e-c.out-q"]`);
const follows = !!plus1 && !!plus2 && plus2.cx - plus1.cx > 8 && Math.hypot(plus2.cx - p70.cx, plus2.cy - p70.cy) < 40 && plus2.w >= 20;
const qx0 = await nodeX('q'), dx0 = await nodeX('d');
if (plus2) { await hover(plus2.cx, plus2.cy); await tap(plus2.cx, plus2.cy); }
const menu1 = await until(`!!document.querySelector('${ed} [data-plan-menu]')`, 2000);
await click(`${ed} [data-plan-add="step"]`);
const ins = await until(`document.querySelectorAll('${ed} [data-plan-node]').length === 11`, 3000);
const N1 = (await nodeIds()).find((x) => !PLAN.nodes.some((y) => y.id === x));
const es1 = await edgeIds();
const qx1 = await nodeX('q'), dx1 = await nodeX('d');
r.I1_화살표_더하기_끼움 = follows && !!menu1 && !!ins && es1.includes(`e-c.out-${N1}`) && es1.includes(`e-${N1}.out-q`) && !es1.includes('e-c.out-q') && qx1.x > qx0.x && dx1.x > dx0.x;
if (!r.I1_화살표_더하기_끼움) console.log({ plus1, plus2, p70, follows, menu1, ins, N1, es1, qx0, qx1 });
await shot('list_1_insert.png');

// I2 되돌리기 · 다시
await ctrlZ();
const u1 = await until(`document.querySelectorAll('${ed} [data-plan-node]').length === 10 && !!document.querySelector('${edgeSel('e-c.out-q')}')`, 2000);
const qxU = await nodeX('q');
await ctrlZ(true);
const r1 = await until(`document.querySelectorAll('${ed} [data-plan-node]').length === 11 && !!document.querySelector('${edgeSel(`e-${N1}.out-q`)}')`, 2000);
r.I2_되돌리기_다시 = !!u1 && qxU?.x === qx0.x && !!r1;
if (!r.I2_되돌리기_다시) console.log({ u1, qxU, qx0, r1 });

// I3 캔버스 Delete = 앞뒤 이어 줌 (끼운 노드 지움 → c → q 다시) + 되돌리기
const n1h = await rect(`${ed} [data-plan-node="${N1}"] [data-k~=pl-circle]`);
await tap(n1h.cx, n1h.cy); await sleep(150);
await press('Delete', 'Delete', 46);
const del3 = await until(`document.querySelectorAll('${ed} [data-plan-node]').length === 10 && !!document.querySelector('${edgeSel('e-c.out-q')}')`, 2000);
await ctrlZ();
const und3 = await until(`document.querySelectorAll('${ed} [data-plan-node]').length === 11 && !document.querySelector('${edgeSel('e-c.out-q')}')`, 2000);
r.I3_지우기_이어줌_되돌리기 = !!del3 && !!und3;
if (!r.I3_지우기_이어줌_되돌리기) console.log({ del3, und3, es: await edgeIds() });

// I4 Space+끌기 = 화면만 이동
// 빈 곳 = 고름 풀기. 자리는 화면에서 찾음 (그 점의 맨 위 요소가 캔버스 바탕): 노드 키·배치가 바뀌어도 노드·화살표·지도를 누르지 않음 (v19 E: 발이 생겨 왼쪽 아래 고정 자리에 '논문' 노드가 옴 → 그 노드가 골라져 I4·I8이 깨짐)
const blank4 = await ev(`(() => { const p = document.querySelector('${ed} .react-flow__pane'), g = p.getBoundingClientRect(), free = (x, y) => document.elementFromPoint(x, y) === p; for (let y = g.bottom - 40; y > g.top + 40; y -= 30) for (let x = g.left + 40; x < g.right - 40; x += 30) if (free(x, y) && free(x - 15, y) && free(x + 15, y) && free(x, y - 15) && free(x, y + 15)) return { x, y }; return null; })()`);
await tap(blank4.x, blank4.y);
const ah = await rect(`${ed} [data-plan-node="c"] [data-k~=pl-circle]`), ax0 = await nodeX("c"), v0 = await vp(), e0 = (await edgeIds()).length;
await hover(ah.cx, ah.cy);
await ev(`document.querySelector('${ed}').focus(), true`);
await key('keyDown', ' ', 'Space', 32, 0, ' '); await sleep(120);
const spaceOn = await ev(`!!document.querySelector('${ed}[data-plan-space]')`);
await mouse('mousePressed', ah.cx, ah.cy, { clickCount: 1, buttons: 1 });
for (let i = 1; i <= 8; i++) { await mouse('mouseMoved', ah.cx + i * 15, ah.cy + i * 5, { buttons: 1 }); await sleep(16); }
await mouse('mouseReleased', ah.cx + 120, ah.cy + 40, { clickCount: 1 }); await sleep(150);
await key('keyUp', ' ', 'Space', 32); await sleep(200);
const ax1 = await nodeX("c"), v1 = await vp(), sel4 = await ev(`document.querySelectorAll('${ed} .react-flow__node.selected').length`), e1 = (await edgeIds()).length;
const spaceOff = await ev(`!document.querySelector('${ed}[data-plan-space]')`);
r.I4_Space_화면이동만 = spaceOn && spaceOff && ax1.x === ax0.x && ax1.y === ax0.y && Math.abs(v1.x - v0.x - 120) < 6 && sel4 === 0 && e1 === e0;
if (!r.I4_Space_화면이동만) console.log({ spaceOn, spaceOff, ax0, ax1, v0, v1, sel4, e0, e1 });

// I5 지도 누름 = 그곳으로 (확대해서 일부만 보이게 한 뒤 'e' 노드를 누름)
const mid = await rect(`${ed} .react-flow__pane`);
await hover(mid.cx, mid.cy);
await wheel(mid.cx, mid.cy, -300); await wheel(mid.cx, mid.cy, -300); await sleep(100); // 휠 = 확대 (S2 U4) · 지도는 움직이는 동안만 보임 → 바로 누름
const mapE = await rect(`${ed} [data-plan-map] [data-map-node="e"]`);
const onBefore = await ev(`document.querySelectorAll('${ed} [data-plan-map] [data-map-node][data-on]').length`);
if (mapE) await tap(mapE.cx, mapE.cy);
await sleep(300);
const eBox = await rect(`${ed} [data-plan-node="e"]`), edBox = await rect(ed);
const eOn = await ev(`!!document.querySelector('${ed} [data-plan-map] [data-map-node="e"][data-on]')`), total = await ev(`document.querySelectorAll('${ed} [data-plan-map] [data-map-node]').length`);
r.I5_지도_누름_이동 = !!mapE && !!eBox && Math.abs(eBox.cx - edBox.cx) < 60 && Math.abs(eBox.cy - edBox.cy) < 60 && eOn && onBefore < total;
if (!r.I5_지도_누름_이동) console.log({ mapE, eBox, edBox, eOn, onBefore, total });
await shot('list_2_map.png');

// I6 전구 = 단축키 목록 (S2 U4: 시안 SHORTCUTS 8줄 · 목록 보기엔 전구 없음)
await click(`${ed} [data-plan-keys]`);
const keys6 = await until(`(() => { const p = document.querySelector('${ed} [data-plan-keys-pop]'); return p && [...p.querySelectorAll('kbd')].map((k) => k.textContent).join('|'); })()`, 2000);
await press('Escape', 'Escape', 27);
r.I6_전구_단축키 = keys6 === '빈 곳 두 번 누르기|노드 두 번 누르기|Ctrl+Z|Ctrl+C · V|Ctrl+→|Ctrl+↓|Space+끌기|스크롤' && !!(await until(`!document.querySelector('${ed} [data-plan-keys-pop]')`, 2000));
if (!r.I6_전구_단축키) console.log({ keys6 });

// I7 보기 전환 + 기억
await click(`${ed} [data-plan-view="list"]`);
const L7 = await until(`!!document.querySelector('${ed} [data-plan-list]') && !!document.querySelector('${ed} [data-plan-view="canvas"]') && localStorage.getItem('acora.planView') === 'list'`, 3000);
await click(`${pane} [data-mode-toggle]`); await until(`!document.querySelector('${ed}')`, 3000);
await click(`${pane} [data-mode-toggle]`);
const L7b = await until(`!!document.querySelector('${ed} [data-plan-list]')`, 3000);
const noKeys7 = await ev(`!document.querySelector('${ed} [data-plan-keys]')`); // 목록 보기 = 전구 없음
await fire('acora:test-msg', { convId: conv.id, msg: { id: 'WFL', authorType: 'agent', author: 'AI', text: '', parts: [{ type: 'workflow', title: '카드', plan: PLAN }] } });
const CE = `${pane} [data-msg="WFL"] [data-plan-card-ed]`;
await ev(`document.querySelector('${pane} [data-msg="WFL"]')?.scrollIntoView({ block: 'center' }), true`);
const L7c = await until(`!!document.querySelector('${CE} [data-plan-list]') && document.querySelectorAll('${CE} [data-list-row]').length >= 6`, 5000);
r.I7_보기전환_기억 = !!L7 && !!L7b && !!L7c && noKeys7;
if (!r.I7_보기전환_기억) console.log({ L7, L7b, L7c });
await shot('list_3_card_list.png');

// 목록 줄 (보이는 길)
const rowsNow = () => ev(`[...document.querySelectorAll('${ed} [data-plan-list] [data-list-row]')].map((e) => e.dataset.listRow).join(',')`);
const count = (id) => ev(`document.querySelector('${ed} [data-list-row="${id}"] [data-list-count]')?.textContent || ''`);
// I8 ‹ › = 그 줄·아래 줄이 바뀜 + Shift+휠
const rows0 = await rowsNow(), c0 = await count('b1');
await click(`${ed} [data-list-row="b1"] [data-list-next]`);
const rows1 = await until(`(() => { const r = [...document.querySelectorAll('${ed} [data-plan-list] [data-list-row]')].map((e) => e.dataset.listRow).join(','); return r.includes(',b2,') && r; })()`, 2000);
const c1 = await count('b2');
await see(`${ed} [data-list-row="b2"]`); await sleep(100);
const wb = await rect(`${ed} [data-list-row="b2"] [data-k~=pl-lc]`);
await wheel(wb.cx, wb.cy, 100, 8);
const rows2 = await until(`[...document.querySelectorAll('${ed} [data-plan-list] [data-list-row]')].map((e) => e.dataset.listRow).join(',').includes(',b3,')`, 2000);
await click(`${ed} [data-list-row="d"] [data-list-next]`);
const rows3 = await until(`(() => { const r = [...document.querySelectorAll('${ed} [data-plan-list] [data-list-row]')].map((e) => e.dataset.listRow).join(','); return r.endsWith(',q,e') && r; })()`, 2000);
const port3 = await ev(`document.querySelector('${ed} [data-list-row="e"] [data-list-port]')?.textContent`);
await click(`${ed} [data-list-row="e"] [data-list-prev]`);
const rows4 = await until(`[...document.querySelectorAll('${ed} [data-plan-list] [data-list-row]')].map((e) => e.dataset.listRow).join(',').endsWith(',q,d,f')`, 2000);
r.I8_목록_넘기기 = rows0 === `st,a,b1,c,${N1},q,d,f` && c0 === '1 / 4' && !!rows1 && rows1.endsWith(`c,${N1},q,d,f`) && c1 === '2 / 4' && !!rows2 && !!rows3 && port3 === '아님' && !!rows4;
if (!r.I8_목록_넘기기) console.log({ rows0, c0, rows1, c1, rows2, rows3, port3, rows4 });
await shot('list_4_list.png');

// I9 목록 글 고치기 = 같은 초안 (캔버스에서도 보임)
const T9 = `${ed} [data-list-row="a"] [data-plan-text]`;
await ev(`(() => { const w = document.querySelector(${JSON.stringify(T9)}).cmView; w.dispatch({ changes: { from: 0, to: w.state.doc.length, insert: '이번 주 IT 뉴스 모으기' } }); return true; })()`); // 글 칸 = LiveMd (S2 U8 몸통 = 설명 창과 같은 NodeBody)
await click(`${ed} [data-plan-view="canvas"]`); await until(`!!document.querySelector('${ed} .react-flow__pane')`, 3000); await openNode('a');
const t9 = await until(`document.querySelector('${ed} [data-plan-card="a"] [data-plan-text]')?.value === '이번 주 IT 뉴스 모으기'`, 3000);
await click(`${ed} [data-plan-view="list"]`);
r.I9_목록_글고치기 = !!t9 && !!(await until(`document.querySelector(${JSON.stringify(T9)})?.value === '이번 주 IT 뉴스 모으기'`, 3000));

// I9b (v6 U8) 목록 보기의 칸 태그 = 캔버스와 같은 메뉴 (원본 6줄) → 빈칸(선택) = 같은 초안 (캔버스 태그도 바뀜) → 할 일로 되돌림
const TY = `${ed} [data-list-row="a"] [data-plan-item="0"]`, menuAt = (sel) => ev(`document.querySelector(${JSON.stringify(sel)}).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })), true`); // 칸 종류 = 줄 우클릭 (S2 U1)
await menuAt(TY);
const m9b = await until(`[...document.querySelectorAll('${ed} [data-plan-tag-menu] [data-plan-tag-pick]')].map((b) => b.textContent).join(',')`, 3000);
await click(`${ed} [data-plan-tag-menu] [data-plan-tag-pick="blank?"]`);
const l9b = await until(`document.querySelector(${JSON.stringify(TY)})?.dataset.planType === 'blank?' && !!document.querySelector('${ed} [data-list-row="a"] [data-plan-label]')`, 3000);
await click(`${ed} [data-plan-view="canvas"]`); await until(`!!document.querySelector('${ed} .react-flow__pane')`, 3000); await openNode('a');
const c9b = await until(`document.querySelector('${ed} [data-plan-card="a"] [data-plan-item="0"]')?.dataset.planType`, 3000);
await click(`${ed} [data-plan-view="list"]`);
await until(`!!document.querySelector(${JSON.stringify(TY)})`, 3000);
await menuAt(TY); await until(`!!document.querySelector('${ed} [data-plan-tag-menu]')`, 3000);
await click(`${ed} [data-plan-tag-menu] [data-plan-tag-pick="query"]`);
const b9b = await until(`document.querySelector(${JSON.stringify(TY)})?.dataset.planType === 'query'`, 3000);
r.I9b_목록_태그메뉴 = m9b === '할 일,자료,규칙,결과,빈칸(필수),빈칸(선택)' && !!l9b && c9b === 'blank?' && !!b9b;
if (!r.I9b_목록_태그메뉴) console.log({ m9b, l9b, c9b, b9b });

// I10 줄 사이 + (마우스 따라감) → 단계 = a와 b3 사이에 끼움
const lineSel = `${ed} [data-list-row="a"] [data-list-line]`;
await see(lineSel); await sleep(100);
const ln = await rect(lineSel);
await hover(ln.cx, ln.y + 6);
const lp1 = await until(`(() => { const b = document.querySelector('${lineSel} [data-list-plus]')?.getBoundingClientRect(); return b && b.top + b.height / 2; })()`, 2000);
await hover(ln.cx, ln.y + ln.h - 8);
const lp2 = await ev(`(() => { const b = document.querySelector('${lineSel} [data-list-plus]')?.getBoundingClientRect(); return b && b.top + b.height / 2; })()`);
const lpb = await rect(`${lineSel} [data-list-plus]`);
if (lpb) { await hover(lpb.cx, lpb.cy); await tap(lpb.cx, lpb.cy); }
const lm = await until(`[...document.querySelectorAll('${ed} [data-list-menu] [data-list-act]')].map((b) => b.dataset.listAct).join(',')`, 2000);
await click(`${ed} [data-list-menu] [data-list-act="step"]`);
const rows10 = await until(`(() => { const r = [...document.querySelectorAll('${ed} [data-plan-list] [data-list-row]')].map((e) => e.dataset.listRow); return r.length === 9 && r; })()`, 2000);
const N2 = rows10 && rows10[2];
r.I10_줄사이_더하기 = !!lp1 && !!lp2 && lp2 - lp1 > 10 && lm === 'step,branch,link,cut' && !!rows10 && rows10.slice(0, 2).join() === 'st,a' && rows10[3] === 'b3' && !PLAN.nodes.some((x) => x.id === N2)
  && !!(await ev(`!!document.querySelector('${ed} [data-list-row="${N2}"][data-on]')`));
if (!r.I10_줄사이_더하기) console.log({ ln, lp1, lp2, lm, rows10 });
await shot('list_5_insert.png');

// I11 번호 노드 + = 병렬 하나 더 (b3 옆) → 그 줄이 새 노드, '2 / 2'
await see(`${ed} [data-list-row="b3"]`); await sleep(100);
const b3n = await rect(`${ed} [data-list-row="b3"] [data-list-node]`);
await hover(b3n.cx, b3n.cy);
const parVis = await until(`getComputedStyle(document.querySelector('${ed} [data-list-row="b3"] [data-list-par]')).opacity === '1'`, 2000);
const par = await rect(`${ed} [data-list-row="b3"] [data-list-par]`);
await hover(par.cx, par.cy); await tap(par.cx, par.cy);
const rows11 = await until(`(() => { const r = [...document.querySelectorAll('${ed} [data-plan-list] [data-list-row]')].map((e) => e.dataset.listRow); return r.length === 9 && !r.includes('b3') && r; })()`, 2000);
const N3 = rows11 && rows11[3];
const c11 = N3 && (await count(N3));
r.I11_노드_더하기_병렬 = !!parVis && !!rows11 && !PLAN.nodes.some((x) => x.id === N3) && c11 === '2 / 2' && rows11[4] === 'c';
if (!r.I11_노드_더하기_병렬) console.log({ parVis, rows11, c11 });

// I12 있는 노드로 잇기: 마지막 줄(f) 끝 + → 있는 노드로 → e  ⇒ f 다음 줄 = e
const tailSel = `${ed} [data-list-row="f"] [data-list-line]`;
await see(tailSel); await sleep(100);
const tl = await rect(tailSel);
await hover(tl.cx, tl.cy);
const tpb = await until(`(() => { const b = document.querySelector('${tailSel} [data-list-plus]')?.getBoundingClientRect(); return b && { cx: b.left + b.width / 2, cy: b.top + b.height / 2 }; })()`, 2000);
if (tpb) { await hover(tpb.cx, tpb.cy); await tap(tpb.cx, tpb.cy); }
const tm = await until(`[...document.querySelectorAll('${ed} [data-list-menu] [data-list-act]')].map((b) => b.dataset.listAct).join(',')`, 2000);
await click(`${ed} [data-list-menu] [data-list-act="link"]`);
await until(`!!document.querySelector('${ed} [data-list-menu] [data-list-pick="e"]')`, 2000);
await click(`${ed} [data-list-menu] [data-list-pick="e"]`);
const rows12 = await until(`[...document.querySelectorAll('${ed} [data-plan-list] [data-list-row]')].map((e) => e.dataset.listRow).join(',').endsWith(',d,f,e')`, 2000);
r.I12_있는노드로_잇기 = tm === 'step,branch,link' && !!rows12;
if (!r.I12_있는노드로_잇기) console.log({ tl, tpb, tm, rows: await rowsNow() });

// I13 끊기: f와 e 사이 + → 끊기 ⇒ f가 끝
const cutSel = `${ed} [data-list-row="f"] [data-list-line]`;
await see(cutSel); await sleep(100);
const cl = await rect(cutSel);
await hover(cl.cx, cl.cy);
const cpb = await until(`(() => { const b = document.querySelector('${cutSel} [data-list-plus]')?.getBoundingClientRect(); return b && { cx: b.left + b.width / 2, cy: b.top + b.height / 2 }; })()`, 2000);
if (cpb) { await hover(cpb.cx, cpb.cy); await tap(cpb.cx, cpb.cy); }
await until(`!!document.querySelector('${ed} [data-list-menu] [data-list-act="cut"]')`, 2000);
await click(`${ed} [data-list-menu] [data-list-act="cut"]`);
r.I13_끊기 = !!(await until(`[...document.querySelectorAll('${ed} [data-plan-list] [data-list-row]')].map((e) => e.dataset.listRow).join(',').endsWith(',d,f')`, 2000));
if (!r.I13_끊기) console.log({ rows: await rowsNow() });

// I14 Delete (끼운 N2 지움 → a 다음이 다시 병렬 줄) + 되돌리기
await see(`${ed} [data-list-row="${N2}"]`); await sleep(100);
const n2 = await rect(`${ed} [data-list-row="${N2}"] [data-list-node]`);
await tap(n2.cx, n2.cy);
await press('Delete', 'Delete', 46);
const rows14 = await until(`(() => { const r = [...document.querySelectorAll('${ed} [data-plan-list] [data-list-row]')].map((e) => e.dataset.listRow); return !r.includes('${N2}') && r[1] === 'a' && r; })()`, 2000);
const c14 = rows14 && (await count(rows14[2]));
await ctrlZ();
const und14 = await until(`(() => { const r = [...document.querySelectorAll('${ed} [data-plan-list] [data-list-row]')].map((e) => e.dataset.listRow); return r[2] === '${N2}'; })()`, 2000);
r.I14_목록_지우기_되돌리기 = !!rows14 && /^\d \/ 5$/.test(c14) && !!und14;
if (!r.I14_목록_지우기_되돌리기) console.log({ rows14, c14, und14, rows: await rowsNow() });
await shot('list_6_after.png');

// I15 글자 입력만 묶음: 글 고친 바로 뒤(1.2초 안) 확인 깃발 → 되돌리기 = 깃발만 꺼짐, 글은 그대로
const T15 = `${ed} [data-list-row="d"] [data-plan-text]`, F15 = `${ed} [data-list-row="d"] [data-plan-pause]`;
await see(T15); await sleep(100);
await ev(`(() => { const w = document.querySelector(${JSON.stringify(T15)}).cmView; w.dispatch({ changes: { from: 0, to: w.state.doc.length, insert: '보고서 짧게 쓰기' } }); return true; })()`); // 글 칸 = LiveMd
await click(F15);
const on15 = await until(`document.querySelector(${JSON.stringify(F15)})?.getAttribute('aria-pressed') === 'true'`, 2000);
await ev(`document.querySelector('${ed}').focus(), true`); await ctrlZ();
const u15 = await until(`document.querySelector(${JSON.stringify(F15)})?.getAttribute('aria-pressed') === 'false'`, 2000);
const t15 = await ev(`document.querySelector(${JSON.stringify(T15)})?.value`);
r.I15_글자만_묶음_깃발따로 = !!on15 && !!u15 && t15 === '보고서 짧게 쓰기';
if (!r.I15_글자만_묶음_깃발따로) console.log({ on15, u15, t15 });

// I16 화살표 키로 노드 옮기기 (캔버스) → 되돌리기 = 제자리. 화면 안에 보이는 노드 하나를 누름
await click(`${ed} [data-plan-view="canvas"]`);
await until(`!!document.querySelector('${ed} .react-flow__pane')`, 3000); await sleep(400);
const vis = await ev(`(() => { const g = document.querySelector('${ed} .react-flow__pane').getBoundingClientRect();
  for (const e of document.querySelectorAll('${ed} [data-plan-node]')) { const b = e.querySelector('[data-k~=pl-circle]')?.getBoundingClientRect(); if (b && b.left > g.left + 10 && b.right < g.right - 200 && b.top > g.top + 10 && b.bottom < g.bottom - 120 && document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)?.closest('[data-plan-node]') === e) return { id: e.dataset.planNode, cx: b.left + b.width / 2, cy: b.top + b.height / 2 }; }
  return null; })()`);
if (vis) await tap(vis.cx, vis.cy);
const cx0 = vis && await nodeX(vis.id);
await press('ArrowRight', 'ArrowRight', 39); await press('ArrowRight', 'ArrowRight', 39);
const cx1 = vis && await nodeX(vis.id);
await ev(`document.querySelector('${ed}').focus(), true`); await ctrlZ();
let cx2 = null; for (let t = 0; vis && t < 2000 && cx2?.x !== cx0?.x; t += 200) { await sleep(200); cx2 = await nodeX(vis.id); }
r.I16_화살표키_옮기기_되돌리기 = !!cx0 && !!cx1 && cx1.x > cx0.x && cx2?.x === cx0.x;
if (!r.I16_화살표키_옮기기_되돌리기) console.log({ vis, cx0, cx1, cx2, active: await ev(`document.activeElement?.className`) });

// I17 Ctrl+→ 여러 번 = 새 노드가 화면 밖으로 나가면 화면이 따라감 (확대 비율 그대로)
if (vis) await tap(vis.cx, vis.cy);
const z17 = (await vp())?.z, n17 = (await nodeIds()).length;
for (let i = 0; i < 6; i++) await press('ArrowRight', 'ArrowRight', 39, 2);
await sleep(500);
const in17 = await ev(`(() => { const g = document.querySelector('${ed} .react-flow__pane').getBoundingClientRect(), s = document.querySelector('${ed} .react-flow__node.selected'); if (!s) return null; const b = s.getBoundingClientRect();
  return { inside: b.left >= g.left - 1 && b.right <= g.right + 1 && b.top >= g.top - 1 && b.bottom <= g.bottom + 1 }; })()`);
const n17b = (await nodeIds()).length;
await shot('list_17_ctrl_right.png');
r.I17_CtrlRight_화면따라감 = n17b === n17 + 6 && !!in17?.inside && Math.abs(((await vp())?.z || 0) - z17) < 0.01;
if (!r.I17_CtrlRight_화면따라감) console.log({ n17, n17b, in17, z17, z: (await vp())?.z });

// I18 고친 초안은 앱을 다시 켜도 남음 (이 PC에 저장): 다시 불러오면 같은 노드 수
await sleep(800);
await go(`${BASE}/?mode=agent`);
await fire('mmp:open-conv', { id: conv.id });
await until(`document.querySelector('${pane}')?.style.display === 'flex'`);
if (!(await ev(`!!document.querySelector('${ed}')`))) await click(`${pane} [data-mode-toggle]`);
const n18 = await until(`document.querySelectorAll('${ed} [data-plan-node]').length || 0`);
r.I18_초안_다시켜도_남음 = n18 === n17b;
if (!r.I18_초안_다시켜도_남음) console.log({ n18, n17b, saved: await ev(`Object.keys(JSON.parse(localStorage.getItem('acora.planDrafts.v1') || '{}'))`) });

// I19·I20 (A1) 복사 → 붙여넣기: 노드 둘 고르고 Ctrl+C = workflow 조각(둘 + 그 사이 화살표) → Ctrl+V = 오른쪽에 덧붙임(새 id · 붙인 노드가 골라짐) → Ctrl+Z 한 번에 되돌림 · 글 칸에서는 가로채지 않음
const { clipToPart, partToClip } = await import('../shared/parts.mjs');
const conv2 = (await api('POST', '/api/convs', { as: ME })).conv, pane2 = `[data-pane="conv:${conv2.id}"]`, ed2 = `${pane2} [data-plan-editor]`;
await fire('mmp:open-conv', { id: conv2.id });
await until(`document.querySelector('${pane2}')?.style.display === 'flex'`); await sleep(500);
const SMALL = { nodes: [{ id: 'st', kind: 'start' }, S('x', '모으기', '자료 모으기'), S('y', '정리', '표로 정리'), S('z', '따로', '따로 하는 일')], edges: [['st', 'out', 'x'], ['x', 'out', 'y'], ['st', 'out', 'z']].map(([a, p, b]) => ({ from: [a, p], to: [b, 'in'] })) };
await ev(`(() => { const d = { title: 't', plan: ${JSON.stringify(SMALL)}, handled: false }; document.querySelector('${pane2} [data-mode-toggle]').dispatchEvent(new CustomEvent('acora-wf-import', { bubbles: true, detail: d })); return d.handled; })()`);
await until(`document.querySelectorAll('${ed2} [data-plan-node]').length === 3`); await sleep(700);
const ids2 = () => ev(`[...document.querySelectorAll('${ed2} [data-plan-node]')].map((e) => e.dataset.planNode)`);
const sel2 = () => ev(`[...document.querySelectorAll('${ed2} .react-flow__node.selected [data-plan-node]')].map((e) => e.dataset.planNode).sort()`);
const hx = await rect(`${ed2} [data-plan-node="x"] [data-k~=pl-circle]`), hy = await rect(`${ed2} [data-plan-node="y"] [data-k~=pl-circle]`);
await tap(hy.cx, hy.cy); // y 먼저 (하나 고르면 설명 창이 오른쪽에 열려 오른쪽 노드를 가릴 수 있음)
await key('rawKeyDown', 'Control', 'ControlLeft', 17, 2); await mouse('mousePressed', hx.cx, hx.cy, { clickCount: 1, buttons: 1, modifiers: 2 }); await mouse('mouseReleased', hx.cx, hx.cy, { clickCount: 1, modifiers: 2 }); await key('keyUp', 'Control', 'ControlLeft', 17, 0); await sleep(300); // Ctrl+클릭 = 하나 더 고름
const picked19 = await sel2();
await call('Browser.grantPermissions', { origin: new URL(BASE).origin, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
await call('Page.bringToFront');
await ev(`navigator.clipboard.writeText('비움').catch(() => {}), true`);
await press('c', 'KeyC', 67, 2);
const clip19 = await until(`navigator.clipboard.readText().then((t) => (t.includes('"acora"') ? t : '')).catch((e) => 'ERR ' + e.message)`, 3000);
const part19 = clipToPart(clip19), pn = part19?.plan.nodes || [], pe = part19?.plan.edges || [];
r.I19_CtrlC_고른노드_조각 = picked19.join() === 'x,y' && part19?.type === 'workflow' && pn.filter((n) => n.kind === 'step').map((n) => n.id).sort().join() === 'x,y' && pe.some((e) => e.from[0] === 'x' && e.to[0] === 'y') && !pn.some((n) => n.id === 'z');
if (!r.I19_CtrlC_고른노드_조각) console.log({ picked19, clip19: String(clip19).slice(0, 200) });
// 붙여넣기 = paste 이벤트 (진짜 클립보드가 막힌 창에서도 같게: 클립보드 글을 실은 이벤트를 편집기에 보냄)
const paste = (sel, text) => ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; const dt = new DataTransfer(); dt.setData('text/plain', ${JSON.stringify(text)}); const e = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }); el.dispatchEvent(e); return { stopped: e.defaultPrevented }; })()`);
const text19 = part19 ? partToClip(part19) : '';
const e20 = (await ev(`document.querySelectorAll('${ed2} .react-flow__edge').length`));
const p20 = await paste(ed2, text19);
await until(`document.querySelectorAll('${ed2} [data-plan-node]').length === 5`);
const after20 = await ids2(), new20 = after20.filter((i) => !['x', 'y', 'z'].includes(i)).sort(), picked20 = await sel2(), e20b = await ev(`document.querySelectorAll('${ed2} .react-flow__edge').length`);
const right20 = await ev(`(() => { const L = (id) => document.querySelector('${ed2} [data-plan-node="' + id + '"]').getBoundingClientRect().left; return ${JSON.stringify(new20)}.every((id) => L(id) > Math.max(L('x'), L('y'), L('z'))); })()`);
await shot('list_20_paste.png');
const plain20 = await paste(ed2, '그냥 글'); // 조각이 아닌 글 = 그대로 둠
await ev(`document.querySelector('${ed2} [data-plan-fit]')?.click(), true`); await sleep(400); // 붙인 노드로 화면이 옮겨 가 x가 밖일 수 있음 → 전체 맞춤
let hx20 = null; // 글 칸 = 설명 창 (더블클릭) · 붙인 노드로 화면이 옮겨 가는 중이면 자리를 다시 재고 한 번 더
for (let k = 0; k < 3; k++) { await sleep(300); hx20 = await rect(`${ed2} [data-plan-node="x"] [data-k~=pl-circle]`); await dbl2(hx20.cx, hx20.cy); if (await until(`!!document.querySelector('${ed2} [data-plan-card="x"]')`, 1000)) break; }
const TX20 = `${ed2} [data-plan-card="x"] [data-plan-text] .cm-content`; await until(`!!document.querySelector(${JSON.stringify(TX20)})`, 3000);
const side20 = await ev(`[document.querySelector('${ed2} [data-plan-side]')?.dataset.planSide, document.querySelectorAll('${ed2} [data-plan-card] [data-plan-text]').length, document.elementFromPoint(${hx20.cx}, ${hx20.cy})?.closest('[data-plan-node],[data-plan-side]')?.outerHTML.slice(0, 80)]`);
const typing20 = await paste(TX20, text19); // 글 칸 = 가로채지 않음 (글 칸이 글로 받음, LiveMd)
await sleep(300);
const same20 = (await ids2()).length === 5, took20 = await ev(`(document.querySelector('${ed2} [data-plan-card="x"] [data-plan-text]')?.value || '').includes('acora')`);
await ev(`document.querySelector('${ed2}').focus(), true`);
let undo20 = false; for (let k = 0; k < 3 && !undo20; k++) { await ctrlZ(); undo20 = await until(`document.querySelectorAll('${ed2} [data-plan-node]').length === 3`, 800); } // 글 칸에 붙인 글 → 조각 붙이기 순서로 되돌림
await ctrlZ(true);
const redo20 = await until(`document.querySelectorAll('${ed2} [data-plan-node]').length === 5`);
r.I20_CtrlV_덧붙임_골라짐_되돌리기 = p20?.stopped === true && new20.length === 2 && picked20.join() === new20.join() && e20b === e20 + 1 && right20 === true && plain20?.stopped === false && !!typing20 && took20 && same20 && !!undo20 && !!redo20;
if (!r.I20_CtrlV_덧붙임_골라짐_되돌리기) console.log({ p20, after20, new20, picked20, e20, e20b, right20, plain20, typing20, took20, side20, same20, undo20, redo20 });

// I21 반복 있는 workflow 지도: 시작 → a → q 갈래 (아님 → c → q 되돌아감, 맞음 → d). 캔버스 자리는 c가 q 옆, d가 위 (자리가 흐름과 다른 실제 모양)
const conv3 = (await api('POST', '/api/convs', { as: ME })).conv, pane3 = `[data-pane="conv:${conv3.id}"]`, ed3 = `${pane3} [data-plan-editor]`;
await fire('mmp:open-conv', { id: conv3.id });
await until(`document.querySelector('${pane3}')?.style.display === 'flex'`); await sleep(500);
const LOOP = { nodes: [{ id: 'st', kind: 'start', items: [], pos: { x: 0, y: 0 } }, { ...S('a', '모으기', '오늘 자료 모으기'), pos: { x: 345, y: -100 } },
  { id: 'q', kind: 'branch', name: '다 찾았나', items: [{ type: 'query', text: '항목을 다 찾았나' }], pos: { x: 855, y: -2 } }, { ...S('c', '다시 찾기', '빠진 항목 다시 찾기'), pos: { x: 1185, y: -2 } }, { ...S('d', '정리', '표로 정리'), pos: { x: 1183, y: -513 } }],
  edges: [['st', 'out', 'a'], ['a', 'out', 'q'], ['q', 'no', 'c'], ['c', 'out', 'q'], ['q', 'yes', 'd']].map(([a, p, b]) => ({ from: [a, p], to: [b, 'in'] })) };
await ev(`(() => { const d = { title: 't', plan: ${JSON.stringify(LOOP)}, handled: false }; document.querySelector('${pane3} [data-mode-toggle]').dispatchEvent(new CustomEvent('acora-wf-import', { bubbles: true, detail: d })); return d.handled; })()`);
await until(`document.querySelectorAll('${ed3} [data-plan-node], ${ed3} [data-list-row]').length >= 4`); await sleep(700);
// 지도 모양: 노드 가운데 · 화살표 길 위 점들 (지도 svg 안 좌표, 줄인 길의 바꿈 포함)
const mapGeo = () => ev(`(() => { const m = document.querySelector('${ed3} [data-plan-map] svg'); if (!m) return null; const R = m.getBoundingClientRect(), nodes = {}, edges = {};
  for (const n of m.querySelectorAll('[data-map-node]')) { const b = n.getBoundingClientRect(); nodes[n.dataset.mapNode] = { cx: b.left + b.width / 2 - R.left, cy: b.top + b.height / 2 - R.top, bottom: b.bottom - R.top }; }
  for (const p of m.querySelectorAll('[data-map-edge]')) { const L = p.getTotalLength(), M = p.getCTM(), pts = []; for (let i = 0; i <= 40; i++) { const q = p.getPointAtLength((L * i) / 40); pts.push({ x: M.a * q.x + M.c * q.y + M.e, y: M.b * q.x + M.d * q.y + M.f }); } edges[p.dataset.mapEdge] = { back: p.hasAttribute('data-back'), pts }; }
  return { nodes, edges }; })()`);
const mono = (pts, k) => pts.every((p, i) => !i || p[k] >= pts[i - 1][k] - 0.5);
if (await ev(`!!document.querySelector('${ed3} [data-plan-view="canvas"]')`)) { await click(`${ed3} [data-plan-view="canvas"]`); await until(`!!document.querySelector('${ed3} .react-flow__pane')`, 3000); await sleep(500); }
const g21 = await mapGeo(), es21 = Object.entries(g21?.edges || {});
const back21 = es21.filter(([, e]) => e.back).map(([id]) => id), bk21 = g21?.edges['e-c.out-q'];
r.I21a_캔버스지도_편집기와_같은길 = back21.join() === 'e-c.out-q' && Math.max(...bk21.pts.map((p) => p.y)) > Math.max(g21.nodes.c.bottom, g21.nodes.q.bottom) && es21.filter(([, e]) => !e.back).every(([, e]) => mono(e.pts, 'x'));
if (!r.I21a_캔버스지도_편집기와_같은길) console.log({ back21, nodes: g21?.nodes });
await shot('list_21_loop_canvas.png');
await click(`${ed3} [data-plan-view="list"]`);
await until(`!!document.querySelector('${ed3} [data-plan-list]')`, 3000); await sleep(300);
const listIds = () => ev(`[...document.querySelectorAll('${ed3} [data-plan-list] [data-list-row]')].map((e) => e.dataset.listRow)`);
const down21 = (g, ids) => { const ys = ids.filter((id) => g.nodes[id]).map((id) => g.nodes[id].cy); return ys.length >= 4 && ys.every((y, i) => !i || y > ys[i - 1] + 1); };
const v21 = await mapGeo(), vs21 = Object.entries(v21?.edges || {}), rows21 = await listIds();
const cx21 = Object.values(v21?.nodes || {}).map((n) => n.cx), vbk = v21?.edges['e-c.out-q'];
const left21 = vs21.every(([, e]) => e.pts.every((p) => p.x >= Math.min(...cx21) - 1)); // 어느 길도 노드 줄 왼쪽으로 안 나감
r.I21b_세로지도_목록순서_되돌아감옆 = down21(v21, rows21) && vs21.filter(([, e]) => e.back).map(([id]) => id).join() === 'e-c.out-q' && vs21.filter(([, e]) => !e.back).every(([, e]) => mono(e.pts, 'y'))
  && left21 && Math.max(...vbk.pts.map((p) => p.x)) > Math.max(...cx21) + 2 && v21.nodes.c.cy === v21.nodes.d.cy;
if (!r.I21b_세로지도_목록순서_되돌아감옆) console.log({ rows21, nodes: v21?.nodes, left21 });
// 세로 지도에서 c를 누름 = 그 노드 (캔버스 좌표로 되돌려 nearest) → 목록 = c 길 + 되돌아감 표시, 지도 순서 그대로
const mc = await rect(`${ed3} [data-plan-map] [data-map-node="c"]`);
if (mc) await tap(mc.cx, mc.cy);
const rows21c = await until(`(() => { const r = [...document.querySelectorAll('${ed3} [data-plan-list] [data-list-row]')].map((e) => e.dataset.listRow); return r.includes('c') && r.includes('loop:q') && r; })()`, 2000);
const sel21 = await ev(`document.querySelector('${ed3} [data-list-row="c"]')?.hasAttribute('data-on') || document.querySelector('${ed3} [data-list-row="c"]')?.matches('[data-k~=on]')`);
r.I21c_세로지도_누름_그노드 = !!rows21c && !!sel21 && down21(await mapGeo(), rows21c) && !!(await ev(`!!document.querySelector('${ed3} [data-plan-map] [data-map-node="c"][data-on]')`));
if (!r.I21c_세로지도_누름_그노드) console.log({ mc, rows21c, sel21 });
await shot('list_21_loop_list.png');

await cleanup();
ws.close();
const keys = Object.keys(r), ok = keys.filter((k) => r[k]);
for (const k of keys) console.log(`${r[k] ? 'PASS' : 'FAIL'} ${k}`);
console.log(`\n${ok.length}/${keys.length} 통과`);
process.exit(ok.length === keys.length ? 0 : 1);
