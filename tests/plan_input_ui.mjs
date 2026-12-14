// 계획 그리드 입력칸·캔버스 조작 시험 (CDP, headless Edge). 진짜 claude 없음
// 실서버(4200)에 쓰지 말 것. tests/run.mjs가 띄운 시험 서버 + 시험 창에서 실행 (dist 서빙)
//   실행: node tests/run.mjs plan_input_ui   (또는 BASE=… CDP_PORT=… UI_SECRET=… node tests/plan_input_ui.mjs)
// 항목: 가운데 커서 입력(끝으로 안 튐) · 한글 조합(Input.imeSetComposition) · 전환 뒤 값 남음 · 휠/Shift+휠/Space+휠 · 네모 고르기 · 오른쪽 메뉴 삭제(여럿)·복제·화살표 삭제 · 빈 곳 오른쪽 = [단계|갈래] · 시작점 Ctrl+→·못 지움·메뉴 없음 (11-28 C2)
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
const setVal = (sel, v) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; if (e.cmView) { e.cmView.dispatch({ changes: { from: 0, to: e.cmView.state.doc.length, insert: ${JSON.stringify(v)} }, selection: { anchor: ${JSON.stringify(String(v).length)} } }); return true; } const P = e instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(P.prototype, 'value').set.call(e, ${JSON.stringify(v)}); e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const rect = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, cx: b.left + b.width / 2, cy: b.top + b.height / 2 }; })()`);
const mouse = (type, x, y, extra = {}) => call('Input.dispatchMouseEvent', { type, x, y, button: 'left', ...extra });
const dbl = async (x, y) => { await mouse('mouseMoved', x, y, { button: 'none' }); for (const c of [1, 2]) { await mouse('mousePressed', x, y, { clickCount: c, buttons: 1 }); await mouse('mouseReleased', x, y, { clickCount: c }); } };
const drag = async (a, b) => { await mouse('mouseMoved', a.cx, a.cy, { button: 'none' }); await mouse('mousePressed', a.cx, a.cy, { clickCount: 1, buttons: 1 });
  for (let i = 1; i <= 8; i++) await mouse('mouseMoved', a.cx + ((b.cx - a.cx) * i) / 8, a.cy + ((b.cy - a.cy) * i) / 8, { buttons: 1 }); await mouse('mouseReleased', b.cx, b.cy, { clickCount: 1 }); await sleep(250); };
const rclick = async (x, y) => { await mouse('mouseMoved', x, y, { button: 'none' }); await mouse('mousePressed', x, y, { button: 'right', buttons: 2, clickCount: 1 }); await mouse('mouseReleased', x, y, { button: 'right', clickCount: 1 }); await sleep(200); };
const wheel = async (x, y, dy, modifiers = 0) => { await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: dy, modifiers }); await sleep(250); };
const key = async (type, k, code, vk) => call('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk, ...(type === 'keyDown' && k === ' ' ? { text: ' ' } : {}) });
const fire = (name, detail) => ev(`window.dispatchEvent(new CustomEvent(${JSON.stringify(name)}, { detail: ${JSON.stringify(detail)} })), true`);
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
const freeSpot = () => ev(`(() => { const g = document.querySelector('${ed} .react-flow__pane').getBoundingClientRect();
  const ns = [...document.querySelectorAll('${ed} [data-plan-node], ${ed} [data-plan-start], ${ed} [data-plan-side]')].map((e) => e.getBoundingClientRect());
  for (let y = g.top + 56; y + 160 < g.bottom - 10; y += 30) /* 왼쪽 위 = 단축키 전구 (시안 장면 9) */ for (let x = g.left + 20; x + 160 < g.right - 50; x += 30)
    if (!ns.some((b) => x < b.right + 30 && x + 160 > b.left - 30 && y < b.bottom + 30 && y + 160 > b.top - 30)) return { x, y };
  return null; })()`);
const addAt = async (kind) => { const p = await freeSpot(); if (!p) return false; const n0 = (await nodeIds()).length; await dbl(p.x, p.y);
  if (!(await until(`!!document.querySelector('${ed} [data-plan-menu]')`, 3000))) return false; await click(`${ed} [data-plan-add="${kind}"]`);
  return !!(await until(`document.querySelectorAll('${ed} [data-plan-node]').length === ${n0 + 1}`, 3000)); };
const openNode = async (id) => { const p = await rect(`${ed} [data-plan-node="${id}"] [data-k~=pl-circle]`); await dbl(p.cx, p.cy); await sleep(300); }; // 설명 창 = 동그라미 더블클릭
const caret = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}), w = e?.cmView; if (w) { const m = w.state.selection.main; return { v: w.state.doc.toString(), s: m.from, e: m.to }; } return e && { v: e.value, s: e.selectionStart, e: e.selectionEnd }; })()`); // 글 칸 = LiveMd (.cmView)
const focusAt = (sel, pos) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}), w = e.cmView; if (w) { w.focus(); w.dispatch({ selection: { anchor: ${pos} } }); return w.hasFocus; } e.focus(); e.setSelectionRange(${pos}, ${pos}); return document.activeElement === e; })()`);
const type = async (text) => { for (const ch of text) { await call('Input.insertText', { text: ch }); await sleep(60); } };
// 한글 조합: 낱자마다 조합 글을 바꾸고 마지막에 확정 (IME와 같은 순서)
const compose = async (steps) => { for (const syl of steps) { for (const t of syl) { await call('Input.imeSetComposition', { text: t, selectionStart: t.length, selectionEnd: t.length }); await sleep(60); } await call('Input.insertText', { text: syl.at(-1) }); await sleep(80); } };
const vp = () => ev(`(() => { const t = document.querySelector('${ed} .react-flow__viewport').style.transform; const m = t.match(/translate\\(([-\\d.]+)px, ([-\\d.]+)px\\) scale\\(([\\d.]+)\\)/); return m && { x: +m[1], y: +m[2], z: +m[3] }; })()`);

// 1. 가운데 커서에서 입력: 커서가 끝으로 튀지 않음
const added = await addAt('step');
const [A] = await nodeIds(), NA = `${ed} [data-plan-card="${A}"]`, TA = `${NA} [data-plan-item="0"] [data-plan-text]`;
await setVal(TA, 'abcdef'); await sleep(200);
await focusAt(TA, 3);
await type('XY');
const c1 = await caret(TA);
r.가운데커서_입력 = added && c1?.v === 'abcXYdef' && c1.s === 5;
if (!r.가운데커서_입력) console.log({ added, c1 });

// 2. 한글 조합: 가운데(textarea)와 빈 이름칸(input) 모두 '한글'
await compose([['ㅎ', '하', '한'], ['ㄱ', '그', '글']]);
const c2 = await caret(TA);
const NM = `${NA} [data-plan-name]`;
await focusAt(NM, 0);
await compose([['ㅎ', '하', '한'], ['ㄱ', '그', '글']]);
const c3 = await caret(NM);
r.한글_조합 = c2?.v === 'abcXY한글def' && c2.s === 7 && c3?.v === '한글' && c3.s === 2;
if (!r.한글_조합) console.log({ c2, c3 });

// 3. 값이 위로 올라감: 글 → 단계 전환(초안에서 다시 그림) 뒤에도 남음
await ev(`document.activeElement?.blur(); true`);
await click(`${pane} [data-mode="text"]`); await until(`!document.querySelector('${ed}')`);
await click(`${pane} [data-mode="plan"]`); await until(`!!document.querySelector('${ed} [data-plan-node="${A}"]')`); await openNode(A); await until(`!!document.querySelector('${NA}')`, 2000);
const kept = await ev(`(() => ({ t: document.querySelector('${TA}')?.value, n: document.querySelector('${NM}')?.value }))()`);
r.전환뒤_값남음 = kept?.t === 'abcXY한글def' && kept.n === '한글';
if (!r.전환뒤_값남음) console.log({ kept });

// 4. (S2 U4, 시안 680-694) 휠 = 확대·축소 (마우스 자리 기준, 0.3~2) · Shift+휠 = 좌우 이동 (실제만, 유지) · 지도 = 움직이는 동안만 · 맞춤 = 확대 0.85~1
const g = await rect(`${ed} .react-flow__pane`);
const sp0 = await freeSpot(), wx = sp0 ? sp0.x + 100 : g.x + g.w - 60, wy = sp0 ? sp0.y + 60 : g.y + g.h - 60;
const mapOp = () => ev(`getComputedStyle(document.querySelector('${ed} [data-k~=pl-map-at]')).opacity`);
await sleep(1300); const m0 = await mapOp(); const v0 = await vp(); await wheel(wx, wy, 100);
const v1 = await vp(), m1 = await mapOp(); await wheel(wx, wy, 100, 8);
const v2 = await vp();
const gx = (v) => (wx - g.x - v.x) / v.z; // 마우스 자리의 그리드 x (확대해도 그대로)
for (let i = 0; i < 12; i++) await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: wx, y: wy, deltaX: 0, deltaY: 600 }); await sleep(300);
const v3 = await vp();
for (let i = 0; i < 14; i++) await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: wx, y: wy, deltaX: 0, deltaY: -600 }); await sleep(300);
const v4 = await vp(); await sleep(1500); const m2 = await mapOp();
await ev(`document.querySelector('${ed} [data-plan-fit]').click(), true`); await sleep(500); const v5 = await vp();
r.휠_확대_지도_맞춤 = !!(v0 && v1 && v2 && v3 && v4 && v5) && v1.z < v0.z && Math.abs(gx(v1) - gx(v0)) < 1 && m0 === '0' && m1 === '1' && m2 === '0' && v2.x !== v1.x && v2.z === v1.z && v3.z === 0.3 && v4.z === 2 && v5.z >= 0.85 && v5.z <= 1;
if (!r.휠_확대_지도_맞춤) console.log({ v0, v1, v2, v3, v4, v5, m0, m1, m2 });

// 5. 네모 고르기: 빈 곳에서 끌면 안에 든 노드 둘만 골라짐
await addAt('step'); await addAt('step');
const ids = await nodeIds();
const box = await ev(`(() => { const ids = ${JSON.stringify(ids)}, R = Object.fromEntries(ids.map((id) => [id, document.querySelector('${ed} [data-plan-node="' + id + '"]').closest('.react-flow__node').getBoundingClientRect()]));
  for (const [p, q] of [[ids[1], ids[2]], [ids[0], ids[1]], [ids[0], ids[2]]]) {
    const o = ids.find((x) => x !== p && x !== q), b = { l: Math.min(R[p].left, R[q].left) - 12, t: Math.min(R[p].top, R[q].top) - 12, r: Math.max(R[p].right, R[q].right) + 12, b: Math.max(R[p].bottom, R[q].bottom) + 12 };
    const inside = R[o].left >= b.l && R[o].right <= b.r && R[o].top >= b.t && R[o].bottom <= b.b;
    if (inside) continue;
    for (const [ax, ay, zx, zy] of [[b.l, b.t, b.r, b.b], [b.r, b.b, b.l, b.t], [b.r, b.t, b.l, b.b], [b.l, b.b, b.r, b.t]]) // 끌기 시작점 = 빈 곳인 모서리 (캔버스 크기·자리에 따라 다름)
      if (document.elementFromPoint(ax, ay)?.classList.contains('react-flow__pane')) return { pair: [p, q], other: o, a: { cx: ax, cy: ay }, z: { cx: zx, cy: zy } };
  }
  return null; })()`);
if (box) await drag(box.a, box.z);
const picked = await ev(`[...document.querySelectorAll('${ed} .react-flow__node.selected [data-plan-node]')].map((e) => e.dataset.planNode).sort().join(',')`);
r.네모_고르기 = !!box && picked === [...box.pair].sort().join(',');
if (!r.네모_고르기) console.log({ box, picked });

// 6. 오른쪽 메뉴 삭제: 고른 노드 위 오른쪽 누름 → [복제|삭제] → 삭제 = 고른 둘 다 지움
let menu6 = null, del6 = false;
if (box) {
  const h = await rect(`${ed} [data-plan-node="${box.pair[0]}"] [data-k~=pl-circle]`);
  await rclick(h.cx, h.cy);
  menu6 = await until(`(() => { const m = document.querySelector('[data-cv-menu]'); return m && { acts: [...m.querySelectorAll('[data-cv-act]')].map((b) => b.dataset.cvAct).join(','), r: getComputedStyle(m).borderRadius }; })()`, 3000);
  await click('[data-cv-menu] [data-cv-act="del"]');
  del6 = !!(await until(`(() => { const l = [...document.querySelectorAll('${ed} [data-plan-node]')].map((e) => e.dataset.planNode); return l.length === 1 && l[0] === '${box.other}' && !document.querySelector('[data-cv-menu]'); })()`, 3000));
}
r.오른쪽메뉴_여럿삭제 = menu6?.acts === 'dup,del' && menu6.r === '12px' && del6;
if (!r.오른쪽메뉴_여럿삭제) console.log({ menu6, del6, left: await nodeIds() });

// 7. 오른쪽 메뉴 복제 (안 고른 노드 하나) → 화살표 잇고 화살표 오른쪽 누름 → 삭제 · Esc로 닫힘
const [K] = await nodeIds();
await click(`${pane} [data-mode="text"]`); await click(`${pane} [data-mode="plan"]`); await until(`!!document.querySelector('${ed} [data-plan-node="${K}"]')`); // 고름 풀기
const hk = await rect(`${ed} [data-plan-node="${K}"] [data-k~=pl-circle]`);
await rclick(hk.cx, hk.cy);
await until(`!!document.querySelector('[data-cv-menu]')`, 3000);
await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
const escClosed = await until(`!document.querySelector('[data-cv-menu]')`, 2000);
await rclick(hk.cx, hk.cy);
await until(`!!document.querySelector('[data-cv-menu]')`, 3000);
await click('[data-cv-menu] [data-cv-act="dup"]');
const two = await until(`document.querySelectorAll('${ed} [data-plan-node]').length === 2 && [...document.querySelectorAll('${ed} [data-plan-node]')].map((e) => e.dataset.planNode)`, 3000);
const D = two && two.find((x) => x !== K);
const hh = (node, id) => rect(`${ed} [data-plan-node="${node}"] .react-flow__handle[data-handleid="${id}"]`);
let edgeDel = false, edgeMenu = '', dupText = null;
if (D) {
  // 복제본이 원본과 겹치면 화살표를 잇기 어려움 → 빈 곳으로 옮김
  const p = await freeSpot(), hd = await rect(`${ed} [data-plan-node="${D}"] [data-k~=pl-circle]`);
  if (p) await drag(hd, { cx: p.x + 80, cy: p.y + 80 });
  await openNode(D); dupText = await ev(`document.querySelector('${ed} [data-plan-card="${D}"] [data-plan-text]')?.value`); // 글은 설명 창에
  await drag(await hh(K, 'out'), await hh(D, 'in'));
  const e1 = await until(`document.querySelectorAll('${ed} .react-flow__edge').length === 1`, 3000);
  // 화살표 위 점 중 화살표가 맨 위인 곳 (가운데부터, 짧은 화살표는 잇는 점 누름 자리에 가릴 수 있음)
  const er = await ev(`(() => { const p = document.querySelector('${ed} .react-flow__edge path.react-flow__edge-path'); const L = p.getTotalLength(), m = p.getScreenCTM();
    for (const f of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) { const q = p.getPointAtLength(L * f), x = q.x * m.a + m.e, y = q.y * m.d + m.f; if (document.elementFromPoint(x, y)?.closest('.react-flow__edge')) return { cx: x, cy: y }; }
    const q = p.getPointAtLength(L / 2); return { cx: q.x * m.a + m.e, cy: q.y * m.d + m.f }; })()`);
  if (e1 && er) {
    await rclick(er.cx, er.cy);
    edgeMenu = await until(`[...document.querySelectorAll('[data-cv-menu] [data-cv-act]')].map((b) => b.dataset.cvAct).join(',')`, 3000);
    await click('[data-cv-menu] [data-cv-act="del"]');
    edgeDel = !!(await until(`document.querySelectorAll('${ed} .react-flow__edge').length === 0 && document.querySelectorAll('${ed} [data-plan-node]').length === 2`, 3000));
  }
}
r.오른쪽메뉴_복제_화살표삭제 = !!escClosed && dupText === 'abcXY한글def' && edgeMenu === 'del' && edgeDel;
if (!r.오른쪽메뉴_복제_화살표삭제) console.log({ escClosed, two, dupText, edgeMenu, edgeDel });

// 8. 빈 곳 오른쪽 누름 → [단계|갈래] 메뉴 (더블클릭과 같은 메뉴) · Esc로 닫힘
const fp = await freeSpot();
if (fp) await rclick(fp.x + 30, fp.y + 30);
const pm = await until(`[...document.querySelectorAll('${ed} [data-plan-menu] [data-plan-add]')].map((b) => b.dataset.planAdd).join(',')`, 3000);
await click(`${ed} [data-plan-add="el"]`); const sub8 = await until(`[...document.querySelectorAll('${ed} [data-plan-add-sub] [data-plan-add]')].map((b) => b.dataset.planAdd).join(',')`, 2000); // 요소 ▸ = 메모
await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
r.빈곳_오른쪽_메뉴 = pm === 'step,branch,start,el' && sub8 === 'memo' && !!(await until(`!document.querySelector('${ed} [data-plan-menu]')`, 2000));
if (!r.빈곳_오른쪽_메뉴) console.log({ fp, pm, sub8 });

// 9. 단축키 (11-25): 노드 고르고 Ctrl+→ = 이어진 새 단계 · Ctrl+↓ = 병렬 복제(같은 앞 화살표) · 단계 출구에서 여러 곳으로 잇기 · 잇는 점 18px
const ctrl = async (k, code, vk) => { await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk, modifiers: 2 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, modifiers: 2 }); await sleep(300); };
const edgeIds = () => ev(`[...document.querySelectorAll('${ed} .react-flow__edge')].map((e) => (e.getAttribute('data-testid') || '').replace('rf__edge-', ''))`);
const [K9, D9] = await nodeIds();
const hk9 = await rect(`${ed} [data-plan-node="${K9}"] [data-k~=pl-circle]`);
await mouse('mouseMoved', hk9.cx, hk9.cy, { button: 'none' }); await mouse('mousePressed', hk9.cx, hk9.cy, { clickCount: 1, buttons: 1 }); await mouse('mouseReleased', hk9.cx, hk9.cy, { clickCount: 1 }); await sleep(250);
await ctrl('ArrowRight', 'ArrowRight', 39);
const right = await until(`document.querySelectorAll('${ed} [data-plan-node]').length === 3 && document.querySelectorAll('${ed} .react-flow__edge').length === 1`, 3000);
const N1 = (await nodeIds()).find((x) => x !== K9 && x !== D9);
const rightOk = !!right && (await edgeIds()).join() === `e-${K9}.out-${N1}` && (await ev(`!!document.querySelector('${ed} .react-flow__node.selected [data-plan-node="${N1}"]')`));
await ctrl('ArrowDown', 'ArrowDown', 40);
const down = await until(`document.querySelectorAll('${ed} [data-plan-node]').length === 4 && document.querySelectorAll('${ed} .react-flow__edge').length === 2`, 3000);
const es9 = await edgeIds();
const downOk = !!down && es9.every((x) => x.startsWith(`e-${K9}.out-`));
const hsz = await ev(`document.querySelector('${ed} .react-flow__handle').getBoundingClientRect().width`); // 확대 1에서 (전체 보기 전)
await ev(`document.querySelector('${ed} [data-plan-fit]')?.click(), true`); await sleep(500); // 새 노드를 따라 화면이 옮겨졌을 수 있음 (11-30) → 전체 보기 뒤 잇기
await drag(await hh(K9, 'out'), await hh(D9, 'in'));
const fan = await until(`document.querySelectorAll('${ed} .react-flow__edge').length === 3`, 3000);
r.단축키_병렬 = rightOk && downOk && !!fan && hsz === 11; // 출구 점 11px (S2 U2)
if (!r.단축키_병렬) console.log({ right, N1, rightOk, down, es9, fan, hsz });

// 9b. (S2 U4 B6·B11, 시안 782·784) 제목 한 번 누름 = 그 자리 이름 고치기 (Enter 끝, 커서 글 끝) · 꼬다리 두 번 누름 = 설명 창 + 그 칸 새 줄 바로 쓰기
const tt = await rect(`${ed} [data-plan-node="${K9}"] [data-plan-title]`); await mouse('mouseMoved', tt.cx, tt.cy, { button: 'none' }); await mouse('mousePressed', tt.cx, tt.cy, { clickCount: 1, buttons: 1 }); await mouse('mouseReleased', tt.cx, tt.cy, { clickCount: 1 });
const te = await until(`(() => { const t = document.querySelector('${ed} [data-plan-node="${K9}"] [data-plan-title-edit]'); return t && document.activeElement === t && t.selectionStart === t.value.length && 'ok'; })()`, 2000);
await type('새이름'); await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }); await sleep(200);
const tn = await ev(`!document.querySelector('${ed} [data-plan-title-edit]') && document.querySelector('${ed} [data-plan-node="${K9}"] [data-plan-title]').textContent`);
await ev(`document.querySelector('${ed} [data-plan-side-close]')?.click(), true`); await sleep(300);
const tl = await rect(`${ed} [data-plan-node="${K9}"] [data-plan-tail="rule"]`); if (tl) { await mouse('mouseMoved', tl.cx, tl.cy, { button: 'none' }); await sleep(300); const tl2 = await rect(`${ed} [data-plan-node="${K9}"] [data-plan-tail="rule"]`); for (const c of [1, 2]) { await mouse('mousePressed', tl2.cx, tl2.cy, { clickCount: c, buttons: 1 }); await mouse('mouseReleased', tl2.cx, tl2.cy, { clickCount: c }); } }
const tp = await until(`(() => { const c = document.querySelector('${ed} [data-plan-side="${K9}"] [data-plan-part="rule"] [data-plan-item]'); return c && c.contains(document.activeElement) && 'ok'; })()`, 2000);
r.제목고치기_꼬다리열기 = te === 'ok' && typeof tn === 'string' && tn.endsWith('새이름') && tp === 'ok';
if (!r.제목고치기_꼬다리열기) console.log({ te, tn, tl, tp });

// 10. (11-28 C2) 시작점 고르고 Ctrl+→ = 시작점에서 이어진 새 단계 · Ctrl+↓ = 시작점은 복제 안 됨 · 시작점 오른쪽 누름 = 메뉴 없음 · Delete로 안 지워짐
if (await ev(`(() => { const b = document.querySelector('${ed} [data-plan-side-close]'); b?.click(); return !!b; })()`)) await sleep(400); // 설명 창(높이 꽉, S2 U1) 닫고
const sd10 = await rect(`${ed} [data-plan-start] [data-k~=pl-circle]`), n10 = (await nodeIds()).length, e10 = await ev(`document.querySelectorAll('${ed} .react-flow__edge').length`);
await mouse('mouseMoved', sd10.cx, sd10.cy, { button: 'none' }); await mouse('mousePressed', sd10.cx, sd10.cy, { clickCount: 1, buttons: 1 }); await mouse('mouseReleased', sd10.cx, sd10.cy, { clickCount: 1 }); await sleep(250);
await ctrl('ArrowRight', 'ArrowRight', 39);
const r10 = await until(`document.querySelectorAll('${ed} [data-plan-node]').length === ${n10 + 1} && [...document.querySelectorAll('${ed} .react-flow__edge')].some((e) => (e.getAttribute('data-testid') || '').startsWith('rf__edge-e-start.out-'))`, 3000);
const sd10b = await rect(`${ed} [data-plan-start] [data-k~=pl-circle]`); // 새 노드를 따라 화면이 옮겨졌을 수 있음 (11-30)
await mouse('mousePressed', sd10b.cx, sd10b.cy, { clickCount: 1, buttons: 1 }); await mouse('mouseReleased', sd10b.cx, sd10b.cy, { clickCount: 1 }); await sleep(250);
await ctrl('ArrowDown', 'ArrowDown', 40);
await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 });
await rclick(sd10b.cx, sd10b.cy); await sleep(300);
const m10 = await until(`[...document.querySelectorAll('[data-cv-menu] [data-cv-act]')].map((b) => b.dataset.cvAct).join(',')`, 2000); // 시작점 하나 = [고정]만 (복제·지우기 없음, 시안 1031)
await click('[data-cv-menu] [data-cv-act="pin"]');
const pin10 = await until(`!document.querySelector('[data-cv-menu]') && !!document.querySelector('${ed} [data-plan-start] [data-plan-title] [data-plan-pin]') && 'ok'`, 2000);
const one10 = await until(`document.querySelectorAll('${ed} [data-plan-start]').length === 1 && document.querySelectorAll('${ed} [data-plan-node]').length === ${n10 + 1} && document.querySelectorAll('${ed} .react-flow__edge').length === ${e10 + 1}`, 2000);
r.시작점_단축키_못지움 = !!r10 && m10 === 'pin' && pin10 === 'ok' && !!one10;
if (!r.시작점_단축키_못지움) console.log({ r10, m10, pin10, one10, n: await nodeIds(), e: await ev(`document.querySelectorAll('${ed} .react-flow__edge').length`), e10 });

// 11. (A8 · B8 · D5, 시안 490·653-661·1031) 노드 우클릭 = [고정 · 복제 · 삭제] → 제목 앞 Pin · 저장 pinned · 다시 열면 그 노드에 맞춰 시작(가운데) · 다시 우클릭 = 고정 풀기
if (await ev(`(() => { const b = document.querySelector('${ed} [data-plan-side-close]'); b?.click(); return !!b; })()`)) await sleep(400);
const draftPins = `(JSON.parse(localStorage.getItem('acora.planDrafts.v1') || '{}')['conv:${conv.id}']?.plan?.nodes || []).filter((n) => n.pinned).map((n) => n.id).join()`;
const hp11 = await rect(`${ed} [data-plan-node="${K9}"] [data-k~=pl-circle]`);
await rclick(hp11.cx, hp11.cy);
const pm11 = await until(`[...document.querySelectorAll('[data-cv-menu] [data-cv-act]')].map((b) => b.dataset.cvAct + ':' + b.textContent).join(',')`, 3000);
await click('[data-cv-menu] [data-cv-act="pin"]');
const pin11 = await until(`!!document.querySelector('${ed} [data-plan-node="${K9}"] [data-plan-title] [data-plan-pin]') && ${draftPins} === '${K9}' && '${K9}'`, 3000); // 10절에서 고정한 시작점은 풀림 (고정 = 하나)
await click(`${pane} [data-mode="text"]`); await click(`${pane} [data-mode="plan"]`);
const fit11 = await until(`(() => { const n = document.querySelector('${ed} .react-flow__node[data-id="${K9}"]'), g = document.querySelector('${ed} .react-flow'); if (!n || !g) return null; const a = n.getBoundingClientRect(), b = g.getBoundingClientRect(), dx = a.left + a.width / 2 - (b.left + b.width / 2), dy = a.top + a.height / 2 - (b.top + b.height / 2); return Math.abs(dx) < 4 && Math.abs(dy) < 4 && 'ok'; })()`, 3000);
const hp11b = await rect(`${ed} [data-plan-node="${K9}"] [data-k~=pl-circle]`);
await rclick(hp11b.cx, hp11b.cy);
const un11 = await until(`document.querySelector('[data-cv-menu] [data-cv-act="pin"]')?.textContent`, 3000);
await click('[data-cv-menu] [data-cv-act="pin"]');
const off11 = await until(`!document.querySelector('${ed} [data-plan-pin]') && ${draftPins} === '' && 'ok'`, 3000);
r.고정_표시_저장_처음맞춤_풀기 = pm11 === 'pin:고정,dup:복제,del:삭제' && pin11 === K9 && fit11 === 'ok' && un11 === '고정 풀기' && off11 === 'ok';
if (!r.고정_표시_저장_처음맞춤_풀기) console.log({ pm11, pin11, fit11, un11, off11 });

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
