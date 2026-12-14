// 계획(프롬프팅 시각화 C1) 화면 시험 (CDP, headless Edge, docs/specs/prompt-viz.md). 진짜 claude 없음: 시험 서버는 CLAUDE_BIN이 없는 경로라 첫 단계에서 '작업 중 종료' → 계획 중단
// 실서버(4200)에 쓰지 말 것. tests/run.mjs가 띄운 시험 서버 + 시험 창에서 실행 (dist 서빙)
//   실행: node tests/run.mjs plan_ui   (또는 BASE=… CDP_PORT=… UI_SECRET=… [SHOTS=docs/shots/plan] node tests/plan_ui.mjs)
// 항목: [글|단계] 전환 · 시작점(왼쪽 1/3·못 지움·언제 팝오버)·갈래 출구 여러 화살표 (11-28 C2) · 더블클릭 메뉴로 단계 · '+'로 갈래(맞음/아님 출구) · 항목 줄 태그 메뉴(원본 6줄, 빈칸(선택) = blank + optional, 라벨)·더하기·지우기 · 화살표 끌기 · Delete로 지우기 · 보내기 → 저장 · bar 칩 · 단계 카드
import fs from 'node:fs';
import { reduceMotionOn } from './reduce-motion.mjs';
const BASE = process.env.BASE || `http://localhost:${process.env.TEST_PORT || 4315}`, SHOTS = process.env.SHOTS;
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
const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const r = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${SHOTS}/${name}`, Buffer.from(r.result.data, 'base64')); };
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); const j = await r.json().catch(() => ({})); return { status: r.status, ...j }; };
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const setVal = (sel, v) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; if (e.cmView) { e.cmView.dispatch({ changes: { from: 0, to: e.cmView.state.doc.length, insert: ${JSON.stringify(v)} }, selection: { anchor: ${JSON.stringify(String(v).length)} } }); return true; } const P = e instanceof HTMLTextAreaElement ? HTMLTextAreaElement : e instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(P.prototype, 'value').set.call(e, ${JSON.stringify(v)}); e.dispatchEvent(new Event(e instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true })); return true; })()`);
const rect = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, cx: b.left + b.width / 2, cy: b.top + b.height / 2 }; })()`);
const mouse = (type, x, y, extra = {}) => call('Input.dispatchMouseEvent', { type, x, y, button: 'left', ...extra });
const dbl = async (x, y) => { await mouse('mouseMoved', x, y, { button: 'none' }); for (const c of [1, 2]) { await mouse('mousePressed', x, y, { clickCount: c, buttons: 1 }); await mouse('mouseReleased', x, y, { clickCount: c }); } };
const drag = async (a, b) => { await mouse('mouseMoved', a.cx, a.cy, { button: 'none' }); await mouse('mousePressed', a.cx, a.cy, { clickCount: 1, buttons: 1 });
  for (let i = 1; i <= 8; i++) await mouse('mouseMoved', a.cx + ((b.cx - a.cx) * i) / 8, a.cy + ((b.cy - a.cy) * i) / 8, { buttons: 1 }); await mouse('mouseReleased', b.cx, b.cy, { clickCount: 1 }); await sleep(200); };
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
// 빈 자리: 노드(160×160)가 다른 노드·설명 창과 겹치지 않는 그리드 안 첫 점 (앞 시험이 남긴 창 크기와 무관하게)
const freeSpot = () => ev(`(() => { const g = document.querySelector('${ed} .react-flow__pane').getBoundingClientRect();
  const ns = [...document.querySelectorAll('${ed} [data-plan-node], ${ed} [data-plan-start], ${ed} [data-plan-side]')].map((e) => e.getBoundingClientRect());
  for (let y = g.top + 56; y + 160 < g.bottom - 10; y += 30) /* 왼쪽 위 = 단축키 전구 (시안 장면 9) */ for (let x = g.left + 20; x + 160 < g.right - 50; x += 30)
    if (!ns.some((b) => x < b.right + 20 && x + 160 > b.left - 20 && y < b.bottom + 20 && y + 160 > b.top - 20)) return { x, y };
  return null; })()`);
const addAt = async (kind) => { const p = await freeSpot(); if (!p) return false; const n0 = (await nodeIds()).length; await dbl(p.x, p.y);
  if (!(await until(`!!document.querySelector('${ed} [data-plan-menu]')`, 3000))) return false; await click(`${ed} [data-plan-add="${kind}"]`);
  return !!(await until(`document.querySelectorAll('${ed} [data-plan-node]').length === ${n0 + 1}`, 3000)); };
const nodeIds = () => ev(`[...document.querySelectorAll('${ed} [data-plan-node]')].map((e) => e.dataset.planNode)`);

// 1. [글|단계] 전환: 단계 → 그리드(입력칸 자리), 글 → 입력칸
await click(`${pane} [data-mode="plan"]`);
const t1 = await until(`!!document.querySelector('${ed}') && !document.querySelector('${pane} #msg-${conv.id}') && document.querySelector('${pane} [data-mode-toggle]').getAttribute('aria-pressed') === 'true'`); // 11-27: 한 버튼(workflow↔키보드), data-mode = 누르면 갈 쪽
const gridH = (await rect(ed))?.h, noLabel = await ev(`!document.querySelector('${pane} .aw-composer-l')`);
await click(`${pane} [data-mode="text"]`);
const t2 = await until(`!document.querySelector('${ed}') && !!document.querySelector('${pane} #msg-${conv.id}')`);
await click(`${pane} [data-mode="plan"]`); await until(`!!document.querySelector('${ed} .react-flow__pane')`);
r.전환_글_단계 = !!t1 && !!t2 && gridH >= 280 && gridH <= 642 /* 캔버스 = 입력칸 위 남은 자리, 최대 640 (12-14 C1 시안) */ && noLabel;
if (!r.전환_글_단계) console.log({ t1, t2, gridH, noLabel });

// 1b. (11-28 C2) 빈 캔버스에 시작점: 왼쪽 1/3 · 세로 가운데 · Delete로 안 지워짐 · 언제 창 (v3 알람 시계 → 비움)
const g = await rect(`${ed} .react-flow__pane`);
const SD = `${ed} [data-plan-start]`, sd = await until(`(() => { const e = document.querySelector('${ed} [data-plan-start] [data-k~=pl-circle]'); if (!e) return null; const b = e.getBoundingClientRect(); return { cx: b.left + b.width / 2, cy: b.top + b.height / 2 }; })()`);
const at13 = !!sd && Math.abs(sd.cx - (g.x + g.w / 3)) < 30 && Math.abs(sd.cy - (g.y + g.h / 2)) < 30;
await mouse('mousePressed', sd.cx, sd.cy, { clickCount: 1, buttons: 1 }); await mouse('mouseReleased', sd.cx, sd.cy, { clickCount: 1 }); await sleep(200);
await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 }); await sleep(300);
const kept = await ev(`!!document.querySelector('${SD}')`);
await click(`${SD} [data-plan-when]`);
const pop0 = await until(`!!document.querySelector('[data-plan-when-pop]')`, 2000);
// 언제 창 (시안 v3 12-13, 알람 시계): 시각 → 기본 매일 9:00 · 시 칸에 8 → 분 칸으로 · 떠나면 8:00 · + = 다음 시각 · 토·일 끔 = 평일 · 달력 날짜 = 그 날짜 · 간격 2시간 · 직접 = 비움
const WT = `document.querySelector('${SD} [data-plan-when]')?.textContent`;
const add0 = await click(`[data-plan-when-kind="at"]`);
const w0 = await until(`${WT} === '매일 9:00' && 'ok'`, 2000);
await setVal(`[data-plan-when-time="0"] [data-plan-when-h]`, '8'); await sleep(100);
await ev(`(() => { const m = document.activeElement; const ok = m?.matches('[data-plan-when-mi]'); m?.blur(); return ok; })()`);
const w1 = await until(`${WT} === '매일 8:00' && 'ok'`, 2000);
await click(`[data-plan-when-add-time]`);
const w1b = await until(`${WT} === '매일 8:00, 9:00' && 'ok'`, 2000);
await click(`[data-plan-when-day="6"]`); await click(`[data-plan-when-day="7"]`);
const w2 = await until(`${WT}`, 2000);
const today = new Date(), iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
await click(`[data-plan-when-cal]`); await click(`[data-plan-when-date="${iso}"]`);
const w2b = await until(`${WT} === '${today.getMonth() + 1}월 ${today.getDate()}일 8:00, 9:00' && 'ok'`, 2000);
await shot('plan_when_pop.png');
await click(`[data-plan-when-kind="interval"]`);
await setVal(`[data-plan-when-n]`, '2'); await click(`[data-plan-when-unit="h"]`);
const w2c = await until(`${WT} === '2시간마다' && 'ok'`, 2000);
await click(`[data-plan-when-kind="none"]`);
const w3 = await until(`${WT} === '직접 실행' && 'ok'`, 2000); // 언제 없음 = 시작점 제목 '직접 실행' (S2 U2)
await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
const popClosed = await until(`!document.querySelector('[data-plan-when-pop]')`, 2000);
r.시작점_언제 = at13 && kept && pop0 && add0 && w0 === 'ok' && w1 === 'ok' && w1b === 'ok' && w2 === '평일 8:00, 9:00' && w2b === 'ok' && w2c === 'ok' && w3 === 'ok' && !!popClosed;
if (!r.시작점_언제) console.log({ sd, g, at13, kept, pop0, w0, w1, w1b, w2, w2b, w2c, w3, popClosed });

// 2. 빈 곳 더블클릭 → [단계|갈래] 메뉴 → 단계
await dbl(g.x + 70, g.y + 70); // 왼쪽 위 모서리 = 단축키 전구 (시안 장면 9)
const menu = await until(`(() => { const m = document.querySelector('${ed} [data-plan-menu]'); return m && { items: [...m.querySelectorAll('[data-plan-add]')].map((b) => b.dataset.planAdd).join(','), radius: getComputedStyle(m).borderRadius }; })()`);
const hintEmpty = await ev(`!!document.querySelector('${ed} [data-plan-hint]')`); // 빈 화면 안내 글 없음 (S2 U4: 작은 글씨 설명 금지)
await click(`${ed} [data-plan-add="step"]`);
r.빈화면_안내없음 = !hintEmpty;
const ids1 = await until(`(() => { const l = [...document.querySelectorAll('${ed} [data-plan-node]')]; return l.length === 1 && !document.querySelector('${ed} [data-plan-menu]') && l.map((e) => e.dataset.kind + ':' + Math.round(e.querySelector('[data-k~=pl-circle]').getBoundingClientRect().width) + ':' + (document.querySelector('${ed} [data-plan-side]')?.dataset.planSide === e.dataset.planNode ? 'side' : '-')); })()`);
r.더블클릭_메뉴_단계 = menu?.items === 'step,branch,start,el' && menu.radius === '12px' && ids1?.[0] === 'step:60:side'; // 새 노드 = 골라진 채 설명 창
if (!r.더블클릭_메뉴_단계) console.log({ menu, ids1 });
const [A] = await nodeIds();

// 3. 노드 머리·항목 줄: 이름, 태그 메뉴 6줄(v6 U8 원본 ITEM_MENU, 뜻 = 툴팁) → 빈칸(선택) · 라벨, ㄴ+ 더하기, 줄 지우기, 여기서 확인 토글
const NA = `${ed} [data-plan-card="${A}"]`; // 설명 창 카드 (새 노드는 골라진 채)
await setVal(`${NA} [data-plan-name]`, '조사');
await setVal(`${NA} [data-plan-item="0"] [data-plan-text]`, '시장 조사');
await click(`${NA} [data-plan-item-add="blank"]`); // 빈칸 칸의 점선 자리 = 첫 줄 (S2 U1)
await until(`!!document.querySelector('${NA} [data-plan-item="1"][data-plan-type="blank"]')`);
await ev(`document.querySelector('${NA} [data-plan-item="1"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })), true`); // 줄 우클릭 = 칸 종류 메뉴 (실제만, 유지)
const opts = await until(`(() => { const m = document.querySelector('${ed} [data-plan-tag-menu]'); return m && [...m.querySelectorAll('[data-plan-tag-pick]')].map((b) => b.dataset.planTagPick + '=' + b.textContent + (b.getAttribute('aria-description') ? '' : '!') + (b.getAttribute('aria-checked') === 'true' ? '*' : '')).join(','); })()`, 3000);
await click(`${ed} [data-plan-tag-menu] [data-plan-tag-pick="blank?"]`);
const tagT = await until(`!document.querySelector('${ed} [data-plan-tag-menu]') && document.querySelector('${NA} [data-plan-item="1"]')?.dataset.planType`, 3000);
const lab = await until(`!!document.querySelector('${NA} [data-plan-item="1"] [data-plan-label][data-lmd]')`);
await setVal(`${NA} [data-plan-item="1"] [data-plan-label]`, '형식');
await setVal(`${NA} [data-plan-item="1"] [data-plan-text]`, '표');
await click(`${NA} [data-plan-item-add="rule"]`); await until(`document.querySelectorAll('${NA} [data-plan-item]').length === 3`);
await click(`${NA} [data-plan-item="2"] [data-plan-item-del]`);
await click(`${NA} [data-plan-pause]`);
const st3 = await until(`(() => { const n = document.querySelector('${NA}'); return n.querySelectorAll('[data-plan-item]').length === 2 && { num: n.querySelector('[data-k~=pl-num]').textContent, off: n.hasAttribute('data-plan-off'), name: n.querySelector('[data-plan-name]').value, pause: n.querySelector('[data-plan-pause]').getAttribute('aria-pressed') }; })()`);
r.항목줄_태그메뉴 = opts === 'query=할 일,ref=자료,rule=규칙,out=결과,blank=빈칸(필수)*,blank?=빈칸(선택)' && tagT === 'blank?' && !!lab && st3?.num === '' && st3.off && st3.name === '조사' && st3.pause === 'true';
if (!r.항목줄_태그메뉴) console.log({ opts, tagT, lab, st3 });

// 4. '+' → 갈래 (맞음/아님 출구 두 개) · 더블클릭으로 단계 하나 더
const plusMenu = await ev(`!document.querySelector('${ed} [data-plan-plus]')`); // 11-26 오른쪽 위 + 버튼 없앰
const fs1 = await freeSpot(); await mouse("mousePressed", fs1.x, fs1.y, { clickCount: 1, buttons: 1 }); await mouse("mouseReleased", fs1.x, fs1.y, { clickCount: 1 });
const plusClosed = await until(`!document.querySelector('${ed} [data-plan-menu]')`, 3000);
await addAt('branch');
const B = (await nodeIds())[1], NB = `${ed} [data-plan-card="${B}"]`;
await setVal(`${NB} [data-plan-item="0"] [data-plan-text]`, '자료가 충분한가');
const outs = await ev(`[...document.querySelectorAll('${ed} [data-plan-node="${B}"] .react-flow__handle.source')].map((h) => h.dataset.handleid).join(',')`);
await addAt('step');
const C = (await nodeIds())[2], NC = `${ed} [data-plan-card="${C}"]`;
await setVal(`${NC} [data-plan-item="0"] [data-plan-text]`, '보고서 쓰기');
r.갈래_출구_두개 = !!plusMenu && !!plusClosed && outs === 'yes,no' && (await ev(`document.querySelector('${ed} [data-plan-node="${B}"]').dataset.kind`)) === 'branch';
if (!r.갈래_출구_두개) console.log({ outs, plusMenu, plusClosed });

// 5. 화살표 끌기: A.out → B.in, B.yes → C.in (S2 U2: 화살표 위 '맞음·아님' 글 없음, 노드 옆 글만)
const h = (node, id) => rect(`${ed} [data-plan-node="${node}"] .react-flow__handle[data-handleid="${id}"]`);
await drag(await h(A, 'out'), await h(B, 'in'));
await drag(await h(B, 'yes'), await h(C, 'in'));
await drag(await rect(`${SD} .react-flow__handle[data-handleid="out"]`), await h(A, 'in')); // 시작점 → A (11-28 C1: 안 이으면 보낼 때 오류)
const edges = await until(`(() => { const l = document.querySelectorAll('${ed} .react-flow__edge'); return l.length === 3 && 'n' + document.querySelectorAll('${ed} .react-flow__edge-text').length; })()`);
await shot('1_plan_grid.png');
r.화살표_끌기 = edges === 'n0';
if (!r.화살표_끌기) console.log({ edges, n: await ev(`document.querySelectorAll('${ed} .react-flow__edge').length`) });

// 6. Delete로 지우기: 넷째 노드를 넣고 골라 Delete
const added4 = await addAt('step');
const D = (await nodeIds())[3];
await drag(await h(B, 'yes'), await h(D, 'in')); // (11-28 C2) 갈래 출구에 화살표 둘 = 병렬 (앞 화살표 B.yes→C가 남음)
const yes2 = await until(`document.querySelectorAll('${ed} .react-flow__edge').length === 4 && document.querySelectorAll('${ed} .react-flow__edge[data-testid^="rf__edge-e-${B}.yes-"]').length === 2`, 3000);
const dn = await rect(`${ed} [data-plan-node="${D}"] [data-k~=pl-circle]`);
for (let k = 0; k < 4 && !(await ev(`!!document.querySelector('${ed} .react-flow__node.selected [data-plan-node="${D}"]')`)); k++) { await mouse('mouseMoved', dn.cx, dn.cy, { button: 'none' }); await mouse('mousePressed', dn.cx, dn.cy, { clickCount: 1, buttons: 1 }); await sleep(60); await mouse('mouseReleased', dn.cx, dn.cy, { clickCount: 1 }); await sleep(400); } await sleep(150); // 고른 뒤 Delete (전체 시험 중 바쁠 때 고르기가 늦던 문제)
await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 });
await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 });
r.Delete로_지우기 = added4 && !!(await until(`document.querySelectorAll('${ed} [data-plan-node]').length === 3 && !document.querySelector('${ed} [data-plan-node="${D}"]')`));
r.갈래출구_여러화살표 = !!yes2 && !!(await until(`document.querySelectorAll('${ed} .react-flow__edge').length === 3`, 2000));

// 6b. (12-02 T7 · N2) 설명 창 카드 머리 = [아이콘] [번호] 이름 … [깃발]: 깃발을 켜도 '확인' 글자 없음 · 말풍선은 단계만(카드 발), 늘 보임(기본 = 흐리게) · 갈래엔 없음
//     도구 줄 = [답변 형식 ▾] | [간단히 보기] [맞춤] [목록] [전체 화면] · 메뉴 머리: 안 고름 '노드 기본 답변 형식' / 하나 '이름 · 답변 형식' / 여럿 'n개 단계 · 답변 형식'
const shiftKey = (type) => call('Input.dispatchKeyEvent', { type, key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16, modifiers: type === 'keyUp' ? 0 : 8 });
const selNode = async (id, shift = false) => { if (shift) await shiftKey('keyDown'); const p = await rect(`${ed} [data-plan-node="${id}"] [data-k~=pl-circle]`); await mouse('mouseMoved', p.cx, p.cy, { button: 'none' }); await mouse('mousePressed', p.cx, p.cy, { clickCount: 1, buttons: 1, modifiers: shift ? 8 : 0 }); await sleep(60); await mouse('mouseReleased', p.cx, p.cy, { clickCount: 1, modifiers: shift ? 8 : 0 }); if (shift) await shiftKey('keyUp'); await sleep(300); };
// 설명 창 = 동그라미 더블클릭 (한 번 누름 = 고르기만)
const openNode = async (id, at = ed) => { const p = await rect(`${at} [data-plan-node="${id}"] [data-k~=pl-circle]`); await dbl(p.cx, p.cy); await until(`!!document.querySelector('${at} [data-plan-card="${id}"]')`, 2000); await sleep(200); };
await openNode(A);
const head6 = await ev(`(() => { const n = document.querySelector('${NA}'), h = n.querySelector('[data-k~=pl-node-h]'), kids = [...h.children].map((e) => e.dataset.planAns !== undefined ? 'ans' : e.hasAttribute('data-plan-pause') ? 'flag' : e.hasAttribute('data-plan-name') ? 'name' : e.matches('[data-k~=pl-num]') ? 'num' : e.dataset.k);
  const b = n.querySelector('[data-k~=pl-node-f] [data-plan-ans]'); return { kids: kids.join(','), noText: !h.textContent.includes('확인'), ans: b?.dataset.planAns, name: b?.textContent }; })()`);
const tools6 = await ev(`[...document.querySelector('${ed} [data-k~=pl-tools]').children].map((e) => e.hasAttribute('data-plan-ans-btn') ? 'ans' : e.matches('[data-k~=pl-tsep]') ? '|' : e.hasAttribute('data-plan-cards') ? 'cards' : e.hasAttribute('data-plan-fit') ? 'fit:' + e.getAttribute('aria-label') : e.hasAttribute('data-plan-view') ? 'view' : e.hasAttribute('data-plan-full') ? 'full:' + e.getAttribute('aria-label') : '?').join(',')`);
r.도구줄_맞춤_전체화면 = tools6 === 'cards,fit:맞춤,|,ans,view,full:전체 화면'; // 시안 장면 9 순서 (12-14 T8)
if (!r.도구줄_맞춤_전체화면) console.log({ tools6 });
// ansOf = 단계마다 답변 형식 (말풍선은 설명 창에만 → 이 PC에 남긴 초안에서 읽음)
const ansOf = async () => { await sleep(600); return ev(`(() => { const p = Object.values(JSON.parse(localStorage.getItem('acora.planDrafts.v1') || '{}')).map((x) => x.plan).find((x) => x.nodes.some((n) => n.id === '${A}')); return p && p.nodes.filter((n) => n.kind === 'step').map((n) => n.id + '=' + (n.answer || '')).join(','); })()`); };
const menuHead = () => until(`document.querySelector('${ed} [data-plan-ans-menu] [data-plan-ans-h]')?.textContent`, 2000);
const pickAns = async (v) => { await click(`${ed} [data-plan-ans-menu] [data-plan-ans-pick="${v}"]`); await until(`!document.querySelector('${ed} [data-plan-ans-menu]')`, 2000); await sleep(150); };
// 6c. (v19 E) 카드 발 = [답변 형식] … [모델 칩] (갈래 = 칩만) · 칩 → 입력칸과 같은 모델 메뉴(부품 하나) → 다른 모델 ▸ 고르면 그 노드만 (칩 = 엔진 시그니처 색) · 생각 깊이 ▸ · 대화 설정 따름 = 비움
await fire('acora:test-engines', [{ id: 'claude', label: 'Claude Code', short: 'Claude', color: { text: '#EE9A7D', dot: '#D97757' }, installed: true, models: [{ id: 'default', label: 'Default', desc: 'Opus 5.5', efforts: ['low', 'medium', 'high'] }, { id: 'sonnet', label: 'Sonnet 5.5', desc: '빠름', efforts: ['low', 'medium', 'high'] }] },
  { id: 'codex', label: 'Codex', short: 'Codex', color: { text: '#3FC59D', dot: '#10A37F' }, installed: true, models: [{ id: 'gpt-x', label: 'GPT X', desc: '', efforts: ['low', 'high'] }] }]);
const chipOf = (N) => ev(`(() => { const b = document.querySelector('${N} [data-plan-model]'); return b ? { model: b.dataset.planModel, effort: b.dataset.planEffort, follow: b.matches('[data-k~=follow]'), name: b.querySelector('[data-mm-chip-model]')?.textContent, eff: b.querySelector('[data-mm-chip-effort]')?.textContent || '', color: getComputedStyle(b.querySelector('[data-mm-chip-model]')).color } : null; })()`);
const foot6 = await until(`(() => { const f = document.querySelector('${NA} [data-k~=pl-node-f]'); return f && f.querySelector('[data-mm-chip-model]')?.textContent && { kids: [...f.children].map((e) => e.dataset.planAns !== undefined ? 'ans' : e.hasAttribute('data-plan-model') ? 'model' : e.dataset.k).join(','), r: getComputedStyle(document.querySelector('${ed} [data-plan-side]')).borderRadius }; })()`, 3000);
const mc0 = await chipOf(NA);
const mmPick = async (sub, sel) => { await click(`${NA} [data-plan-model]`); await until(`!!document.querySelector('${ed} [data-plan-model-menu]')`, 2000); await click(`${ed} [data-plan-model-menu] [${sub}]`); await until(`!!document.querySelector('${ed} [data-plan-model-menu] ${sel}')`, 2000); };
await mmPick('data-mm-more', '[data-mm-model="gpt-x"]');
const menu6 = await ev(`(() => { const m = document.querySelector('${ed} [data-plan-model-menu]'); return { list: [...m.querySelectorAll('[data-mm-model]')].map((b) => b.dataset.mmEngine + ':' + b.dataset.mmModel).join(','), follow: m.querySelector('[data-mm-follow]')?.getAttribute('aria-checked'), w: Math.round(m.getBoundingClientRect().width), r: getComputedStyle(m).borderRadius }; })()`);
await shot('6c_node_model_menu.png');
await click(`${ed} [data-plan-model-menu] [data-mm-model="gpt-x"]`); await until(`document.querySelector('${NA} [data-plan-model]')?.dataset.planModel === 'gpt-x'`, 2000);
const mc1 = await chipOf(NA);
await openNode(C); const others6 = await chipOf(NC); await openNode(A);
await mmPick('data-mm-effort-row', '[data-mm-effort="high"]'); const effs6 = await ev(`[...document.querySelectorAll('${ed} [data-plan-model-menu] [data-mm-effort]')].map((b) => b.dataset.mmEffort).join(',')`);
await click(`${ed} [data-plan-model-menu] [data-mm-effort="high"]`); await until(`document.querySelector('${NA} [data-plan-model]')?.dataset.planEffort === 'high'`, 2000);
const mc2 = await chipOf(NA); await shot('6c_node_model_chip.png');
await mmPick('data-mm-more', '[data-mm-follow]'); await click(`${ed} [data-plan-model-menu] [data-mm-follow]`); await until(`document.querySelector('${NA} [data-plan-model]')?.dataset.planModel === ''`, 2000);
const mc3 = await chipOf(NA);
// 6d. (S2 U1 · 시안 NodeCard·NodeBody) 설명 창: 칸 꽉(위 56·아래 12) · 너비 min(50%−18, 460) · 머리·발 고정, 가운데만 스크롤 · 칸 순서 할 일 → 자료 → 규칙 → 빈칸 → 결과 · 빈 칸 = 점선 자리
//     글 칸 = md 라이브(LiveMd) · 비운 줄 = 그 줄 밖 누르면 사라짐 · 규칙 라벨 메뉴 [스킬·금지·필수·라벨 없음] · 빈칸 형식 아이콘 메뉴(고르기 = 보기 칸) · 발 = 답변 형식 이름 칩
const pane6 = await ev(`(() => { const e = document.querySelector('${ed}').getBoundingClientRect(), p = document.querySelector('${ed} [data-plan-side]').getBoundingClientRect(), n = document.querySelector('${NA}'), body = n.querySelector('[data-k~=pl-card-body]');
  return { top: Math.round(p.top - e.top), bottom: Math.round(e.bottom - p.bottom), w: Math.round(p.width), want: Math.round(Math.min(e.width / 2 - 18, 460)), scroll: getComputedStyle(body).overflowY, headOut: !body.contains(n.querySelector('[data-k~=pl-node-h]')), footOut: !body.contains(n.querySelector('[data-k~=pl-node-f]')),
    parts: [...n.querySelectorAll('[data-plan-part]')].map((x) => x.dataset.planPart).join(','), dash: getComputedStyle(n.querySelector('[data-plan-part="ref"] [data-plan-item-add="ref"]')).borderTopStyle, lmd: n.querySelector('[data-plan-item="0"] [data-plan-text]').hasAttribute('data-lmd') }; })()`);
await click(`${NA} [data-plan-item-add="ref"]`); const ref6 = await until(`document.querySelectorAll('${NA} [data-plan-part="ref"] [data-plan-item]').length === 1`, 2000);
await ev(`document.querySelector('${NA} [data-plan-name]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })), true`); const gone6 = await until(`!document.querySelector('${NA} [data-plan-part="ref"] [data-plan-item]')`, 2000);
await click(`${NA} [data-plan-item-add="rule"]`); await until(`!!document.querySelector('${NA} [data-plan-rule-label]')`, 2000); await click(`${NA} [data-plan-rule-label]`);
const rule6 = await until(`[...document.querySelectorAll('${ed} [data-plan-pick-menu="rule"] [data-plan-pick]')].map((b) => b.textContent).join(',')`, 2000);
await click(`${ed} [data-plan-pick-menu="rule"] [data-plan-pick="금지"]`); const rl6 = await until(`document.querySelector('${NA} [data-plan-rule-label]')?.dataset.planRuleLabel`, 2000);
await click(`${NA} [data-plan-item-add="blank"]`); const bi6 = await until(`(() => { const l = [...document.querySelectorAll('${NA} [data-plan-part="blank"] [data-plan-item]')]; return l.length === 2 && l[1].dataset.planItem; })()`, 2000);
await click(`${NA} [data-plan-item="${bi6}"] [data-plan-format]`); const fm6 = await until(`document.querySelectorAll('${ed} [data-plan-pick-menu="format"] [data-plan-pick]').length`, 2000);
await click(`${ed} [data-plan-pick-menu="format"] [data-plan-pick="choice"]`); const opt6 = await until(`document.querySelector('${NA} [data-plan-item="${bi6}"] [data-plan-format]')?.dataset.planFormat === 'choice' && !!document.querySelector('${NA} [data-plan-item="${bi6}"] [data-plan-options]')`, 2000);
await shot('6d_node_card.png');
for (const p of ['blank', 'rule']) { const l = await ev(`[...document.querySelectorAll('${NA} [data-plan-part="${p}"] [data-plan-item]')].map((x) => x.dataset.planItem)`); for (const i of l.slice(p === 'blank' ? 1 : 0).reverse()) await click(`${NA} [data-plan-item="${i}"] [data-plan-item-del]`); }
const left6 = await until(`document.querySelectorAll('${NA} [data-plan-item]').length === 2`, 2000);
r.설명창_시안구조 = pane6.top === 56 && pane6.bottom === 12 && Math.abs(pane6.w - pane6.want) <= 1 && pane6.scroll === 'auto' && pane6.headOut && pane6.footOut && pane6.parts === 'query,ref,rule,blank,out' && pane6.dash === 'dashed' && pane6.lmd
  && !!ref6 && !!gone6 && rule6 === '스킬,금지,필수,라벨 없음' && rl6 === '금지' && fm6 === 10 && !!opt6 && !!left6;
if (!r.설명창_시안구조) console.log({ pane6, ref6, gone6, rule6, rl6, bi6, fm6, opt6, left6 });
await openNode(B);
const br6 = await ev(`(() => { const g = document.querySelector('${NB} [data-k~=pl-node-f]'); return g && { kids: [...g.children].map((e) => e.hasAttribute('data-plan-model') ? 'model' : e.dataset.k).join(','), ans: !!document.querySelector('${NB} [data-plan-ans]'), parts: [...document.querySelectorAll('${NB} [data-plan-part]')].map((x) => x.dataset.planPart).join(',') }; })()`);
r.노드머리_말풍선_확인글자없음 = head6.kids === 'pl-ipick,num,name,flag,ib' && head6.noText && head6.ans === '' && head6.name === '그냥 답변하기' && br6?.ans === false && br6.parts === 'query';
if (!r.노드머리_말풍선_확인글자없음) console.log({ head6, br6 });
r.노드발_모델칩_메뉴 = foot6?.kids === 'ans,pl-f-sp,model' && br6?.kids === 'pl-f-sp,model' && foot6.r === '18px' && mc0?.model === '' && mc0.follow === true && !!mc0.name
  && menu6.list.endsWith('codex:gpt-x') && menu6.list.startsWith('claude:') && menu6.follow === 'true' && menu6.w === 300 && menu6.r === '12px'
  && mc1?.model === 'gpt-x' && mc1.name === 'GPT X' && mc1.follow === false && mc1.color === 'rgb(63, 197, 157)' && others6?.model === '' && effs6 === 'low,high' && mc2?.effort === 'high' && mc2.eff === 'High'
  && mc3?.model === '' && mc3.effort === '' && mc3.follow === true;
if (!r.노드발_모델칩_메뉴) console.log({ foot6, br6, mc0, menu6, mc1, others6, effs6, mc2, mc3 });
// 갈래 출구(맞음·아님) 점 = 마름모 오른쪽 '맞음·아님' 글의 오른쪽 (시안 IconNode), 맞음은 가운데 위·아님은 아래 · 글은 점과 같은 높이
const ports6 = await ev(`(() => { const n = document.querySelector('${ed} [data-plan-node="${B}"]'), c = n.querySelector('[data-k~=pl-circle]').getBoundingClientRect(), mid = (e) => { const b = e.getBoundingClientRect(); return { x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2, top: b.top, bottom: b.bottom, left: b.left, right: b.right }; };
  const dots = [...n.querySelectorAll('.react-flow__handle-right')].map(mid), tx = [...n.querySelectorAll('[data-k~=pl-port]')].map(mid), cy = (c.top + c.bottom) / 2;
  return { n: dots.length, edge: dots.every((d, i) => d.left >= tx[i].right && tx[i].left >= c.right), order: dots[0].y < cy && dots[1].y > cy, apart: dots[1].top - dots[0].bottom >= 4, same: dots.every((d, i) => Math.abs(d.y - tx[i].y) <= 1) }; })()`);
r.갈래출구_동그라미오른쪽 = ports6?.n === 2 && ports6.edge && ports6.order && ports6.apart && ports6.same;
if (!r.갈래출구_동그라미오른쪽) console.log({ ports6 });
const blank6 = await freeSpot(); await mouse('mousePressed', blank6.x, blank6.y, { clickCount: 1, buttons: 1 }); await mouse('mouseReleased', blank6.x, blank6.y, { clickCount: 1 }); await sleep(300); // 아무것도 안 고름
await click(`${ed} [data-plan-ans-btn]`);
const hAll = await menuHead(), items6 = await ev(`[...document.querySelectorAll('${ed} [data-plan-ans-pick]')].map((b) => b.textContent).join(',')`);
await pickAns('short'); const a1 = await ansOf();
await selNode(C); const side1 = await ev(`(document.querySelector('${ed} [data-plan-side]')?.dataset.planSide || '') + ':' + !!document.querySelector('${ed} .react-flow__node.selected [data-plan-node="${C}"]')`); // 한 번 누름 = 고르기만 (열린 창은 그대로 B)
r.한번누름_고르기만_창그대로 = side1 === `${B}:true`;
if (!r.한번누름_고르기만_창그대로) console.log({ side1 });
await click(`${ed} [data-plan-ans-btn]`); const hOne = await menuHead(); await pickAns(''); const a2 = await ansOf();
await selNode(A); await selNode(C, true); await click(`${ed} [data-plan-ans-btn]`); const hTwo = await menuHead(); await pickAns(''); const a3 = await ansOf();
await openNode(A); await click(`${NA} [data-plan-ans]`); const hBub = await menuHead(); await shot('6_answer_menu.png'); await pickAns('short'); const a4 = await ansOf();
const dim4 = await ev(`+getComputedStyle(document.querySelector('${NA} [data-plan-ans]')).opacity === 1`);
r.답변형식_메뉴 = hAll === '노드 기본 답변 형식' && items6 === '그냥 답변하기,짧게 답변하기' && a1 === `${A}=short,${C}=short`
  && /^단계 \d* ?· 답변 형식$/.test(hOne || '') && a2 === `${A}=short,${C}=` && hTwo === '2개 단계 · 답변 형식' && a3 === `${A}=,${C}=` && hBub === '조사 · 답변 형식' && a4 === `${A}=short,${C}=` && dim4;
if (!r.답변형식_메뉴) console.log({ hAll, items6, a1, hOne, a2, hTwo, a3, hBub, a4, dim4 });

// 6c. (12-02 T3) 전체 화면 = 같은 편집기 요소를 맨 위 층(popover)으로: 크게(둘레 24px) · 확대 비율 · 지도 · Esc·바탕 누름·[작게]로 닫힘 · 전체 화면에서 고친 것이 그대로 (두 번째 편집기 없음)
await ev(`window.__ed6 = document.querySelector('${ed}'); true`);
const openFull = async () => { await click(`${ed} [data-plan-full]`); return until(`(() => { const e = document.querySelector('[data-plan-full-on]'); if (!e) return null; const b = e.getBoundingClientRect(); return { same: e === window.__ed6, top: e.matches(':popover-open'), x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height), zoom: e.querySelector('[data-plan-zoom]')?.textContent, map: !!e.querySelector('[data-k~=pl-map-at]'), lbl: e.querySelector('[data-plan-full]').getAttribute('aria-label') }; })()`, 3000); };
const closedFull = () => until(`!document.querySelector('[data-plan-full-on]') && !window.__ed6.matches(':popover-open') && window.__ed6.isConnected && 'ok'`, 3000);
await click(`${ed} [data-plan-side-close]`); await sleep(300); // 설명 창을 닫고 (창이 오른쪽 노드를 가리지 않게)
const f1 = await openFull(); await sleep(300); await shot('6_fullscreen.png');
await openNode(C, '[data-plan-full-on]');
await setVal(`[data-plan-full-on] [data-plan-card="${C}"] [data-plan-name]`, '전체에서 고침');
const esc6 = () => call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }).then(() => call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }));
await esc6(); // Esc 순서 (S2 U1·U4, 시안 855): 설명 창 → 고름 → 전체 화면
const p1 = await until(`!document.querySelector('[data-plan-full-on] [data-plan-side]') && !!document.querySelector('[data-plan-full-on] .react-flow__node.selected') && 'ok'`, 2000);
await esc6();
const s1 = await until(`!document.querySelector('[data-plan-full-on] .react-flow__node.selected') && !!document.querySelector('[data-plan-full-on]') && 'ok'`, 2000);
await esc6();
const c1 = await closedFull();
const f2 = await openFull(); await mouse('mousePressed', 6, 6, { clickCount: 1, buttons: 1 }); await mouse('mouseReleased', 6, 6, { clickCount: 1 }); const c2 = await closedFull();
const f3 = await openFull(); await click(`[data-plan-full-on] [data-plan-full]`); const c3 = await closedFull();
const kept6 = await ev(`document.querySelector('${ed}') === window.__ed6 && document.querySelector('${ed} [data-plan-node="${C}"] [data-plan-title]').textContent`);
r.전체화면_열고닫기_같은편집기 = f1?.same && f1.top && f1.x === 60 && f1.y === 38 && f1.w === 1500 - 120 && f1.h === 950 - 76 /* 앱 창 안 큰 팝업 4vw·4vh (시안 장면 9) */ && /^\d+%$/.test(f1.zoom || '') && f1.map && f1.lbl === '작게'
  && p1 === 'ok' && s1 === 'ok' && c1 === 'ok' && f2?.same && c2 === 'ok' && f3?.same && c3 === 'ok' && kept6 === '전체에서 고침';
if (!r.전체화면_열고닫기_같은편집기) console.log({ f1, p1, s1, c1, f2, c2, f3, c3, kept6 });

// 7. 보내기 → 입력칸으로 돌아옴 · 서버 저장 · bar 칩 3개 · 단계 카드
await click(`${ed} [data-plan-send]`);
const back = await until(`!document.querySelector('${ed}') && !!document.querySelector('${pane} #msg-${conv.id}')`);
const saved = (await api('GET', `/api/convs/${conv.id}/messages?as=${encodeURIComponent(ME)}`)).conv;
const sp = saved?.plans?.[0], sn = (sp?.nodes || []).filter((x) => x.kind !== 'start'); // sn = 시작점 뺀 노드
r.보내기_저장 = !!back && sp?.nodes.length === 4 && sp.nodes.filter((x) => x.kind === 'start').length === 1 && !sp.nodes.find((x) => x.kind === 'start').when && sn[0].name === '조사' && sn[0].pause === true && sn[0].answer === 'short' && !('answer' in sn[2]) && sn[2].name === '전체에서 고침' && sn[0].items[1].label === '형식' && sn[0].items[1].type === 'blank' && sn[0].items[1].optional === true && sn[1].kind === 'branch'
  && JSON.stringify(sp.edges.map((e) => e.from[1]).sort()) === '["out","out","yes"]' && saved.run?.planId === sp.id && saved.run.at === A;
if (!r.보내기_저장) console.log({ back, sp: JSON.stringify(sp), run: saved?.run });
const strip = (b) => `[...${b}.querySelectorAll('[data-strip-node]')].map((c) => c.dataset.st || '').join(',')`;
await until(`document.querySelector('${pane} [data-plan-bar]')?.dataset.status === 'stopped'`, 6000); // 시험 서버엔 claude가 없어 첫 단계에서 멈춤
const card = await until(`(() => { const c = document.querySelector('${pane} [data-plan-step="${A}"]'); return c && { head: c.querySelector('[data-plan-head="${A}"]')?.textContent, text: c.textContent, flow: !!document.querySelector('${pane} [data-plan-flow]') }; })()`);
await shot('2_plan_bar.png');
const bar2 = await ev(`(() => { const b = document.querySelector('${pane} [data-plan-bar]'); return b && { status: b.dataset.status, chips: ${strip('b')}, stop: !!b.querySelector('[data-plan-stop]'), resume: !!b.querySelector('[data-plan-resume]') }; })()`);
r.bar_칩_단계카드 = card?.head === '조사' && !/1\/2/.test(card.text) && !/시장 조사/.test(card.text) && card.flow
  && bar2?.status === 'stopped' && bar2.chips === 'done,halt,wait,wait' && !bar2.stop && bar2.resume; // 11-29 H: 멈춘 자리가 남음 → 남은 단계 '아직' + [재개] · S3: 단계 글 = 머리 칩만 (항목은 누르면 설명 창)
if (!r.bar_칩_단계카드) console.log({ card, bar2 });

// 8. (C2 · v6 U7e) 여기서 확인 카드: paused 흉내 (시험 고리 acora:test-conv) → 카드·칩 pause·칩 줄에 중단 없음(S3: 중단 = 입력칸 멈춤) · 버튼은 [계속] 하나 (고칠 점 칸·고쳐서 다시 없음, 이 대화는 작업 폴더 없음 = 보충 내용 없음) → 계속 API
const paused = { run: { planId: sp.id, at: sn[2].id, done: [{ nodeId: A }], status: 'paused', paused: A }, barPlan: sp.id };
await ev(`window.__planCalls = []; if (!window.__fetch0) { window.__fetch0 = window.fetch; window.fetch = (u, o) => { if (/\\/plan\\//.test(String(u))) window.__planCalls.push(String(u).replace(/^.*\\/plan\\//, '') + ' ' + (o?.body || '')); return window.__fetch0(u, o); }; } true`);
await fire('acora:test-conv', { convId: conv.id, conv: paused });
const pc = await until(`(() => { const c = document.querySelector('${pane} [data-plan-pause-card="${A}"]'); return c && { note: !c.querySelector('textarea'), btns: [...c.querySelectorAll('button')].map((b) => b.textContent).join(','), r: getComputedStyle(c.querySelector('[data-k~=pl-pause-card]')).borderRadius,
  chip: document.querySelector('${pane} [data-plan-bar] [data-strip-node="${A}"]')?.dataset.st, stop: !!document.querySelector('${pane} [data-plan-stop]') }; })()`);
await fire('acora:test-live', { convId: conv.id, queue: ['QX'] });
const qb = await until(`document.querySelector('${pane} [data-plan-queued]')?.textContent`, 3000);
await shot('3_plan_pause.png');
await fire('acora:test-live', { convId: conv.id, queue: [] });
if (qb !== '대기 1') { console.log({ qb }); pc && (pc.note = false); }
await click(`${pane} [data-plan-continue]`);
const calls = await until(`window.__planCalls.length >= 1 && window.__planCalls`, 3000);
await sleep(800); // 실패한 요청 뒤 다시 불러오기(load)가 끝난 다음에
r.여기서확인_카드 = pc?.note && pc.btns === '계속' && pc.r === '18px' && pc.chip === 'pause' && !pc.stop && calls?.length === 1 && /^continue /.test(calls[0]);
if (!r.여기서확인_카드) console.log({ pc, calls });

// 9. (C2) 갈래 판단 = 접힌 한 줄 (사람 쪽 판단 요청 글은 숨김)
await fire('acora:test-msg', { convId: conv.id, msg: { id: 'J0', authorType: 'human', author: ME, text: '[계획 갈래 · 확인] 조건: 충분한가', planJudge: { planId: sp.id, nodeId: 'bx', name: '확인' }, createdAt: new Date().toISOString() } });
await fire('acora:test-msg', { convId: conv.id, msg: { id: 'J1', authorType: 'agent', author: 'AI', text: '맞음. 자료가 충분합니다', planJudge: { nodeId: 'bx', name: '확인', choice: 'yes' }, createdAt: new Date().toISOString() } });
const jl = await until(`(() => { const j = document.querySelector('${pane} [data-plan-judge="bx"]'); return j && { sum: j.querySelector('summary').textContent, open: j.querySelector('details').open, choice: j.dataset.choice,
  hidden: ![...document.querySelectorAll('${pane} [data-k~=aw-bubble]')].some((b) => b.textContent.includes('[계획 갈래')) }; })()`);
r.갈래판단_한줄 = jl?.sum.startsWith('확인맞음') && jl.open === false && jl.choice === 'yes' && jl.hidden;
if (!r.갈래판단_한줄) console.log({ jl });

// 10. (C2) Claude가 세운 계획 (TodoWrite) → 같은 칩 줄: 칩 = todo 상태, 중단 없음 · 그 턴의 글(turn)이 화면에 있을 때만
await fire('acora:test-msg', { convId: conv.id, msg: { id: 'MSG-ct', authorType: 'human', author: ME, text: '표 만들어 줘', createdAt: new Date().toISOString() } });
const cplan = { id: 'PLAN-claude', by: 'claude', turn: 'MSG-ct', createdAt: new Date().toISOString(), edges: [],
  nodes: [{ id: 't0', kind: 'step', name: '자료 찾기', items: [], status: 'completed' }, { id: 't1', kind: 'step', name: '표 만들기', items: [], status: 'in_progress' }, { id: 't2', kind: 'step', name: '정리하기', items: [], status: 'pending' }] };
await fire('acora:test-conv', { convId: conv.id, conv: { plans: [sp, cplan], run: { ...paused.run, status: 'done' } } });
await until(`!!document.querySelector('${pane} [data-msg="MSG-ct"]')`);
await ev(`document.querySelector('${pane} [data-msg="MSG-ct"]').scrollIntoView({ block: 'center' }), true`);
const cb = await until(`(() => { const b = document.querySelector('${pane} [data-plan-bar][data-by="claude"]'); return b && { t: b.querySelector('[data-plan-win-btn]').getAttribute('aria-label'), chips: ${strip('b')}, stop: !!b.querySelector('[data-plan-stop]') }; })()`);
await shot('4_plan_claude.png');
r.Claude계획_bar = cb?.t === 'AI 할 일' && cb.chips === 'done,cur,wait' && !cb.stop;
if (!r.Claude계획_bar) console.log({ cb });

// 11. (C3 → S3) 칩 누름 = 그 단계 설명 창 (보기 전용, 결과로 이동 없음) · 갈래 = 조건 · Esc로 닫힘
const Bid = sn[1].id;
await fire('acora:test-conv', { convId: conv.id, conv: { plans: [sp], run: { planId: sp.id, at: null, done: [{ nodeId: A, msgId: 'x' }, { nodeId: Bid, choice: 'no' }], status: 'done' } } });
await ev(`document.querySelector('${pane} [data-plan-step="${A}"]').scrollIntoView({ block: 'center' }), true`);
await until(`!!document.querySelector('${pane} [data-plan-bar][data-plan="${sp.id}"] [data-strip-node="${A}"]')`);
await click(`${pane} [data-plan-bar] [data-strip-node="${A}"]`);
const pop = await until(`(() => { const p = document.querySelector('[data-plan-pop="${A}"]'); return p && { tags: [...p.querySelectorAll('[data-k~=pl-tag]')].map((t) => t.textContent).join(','), jump: !!p.querySelector('[data-plan-jump]'), text: p.textContent }; })()`);
await shot('5_plan_pop.png');
await click(`${pane} [data-plan-bar] [data-strip-node="${Bid}"]`);
const popB = await until(`(() => { const p = document.querySelector('[data-plan-pop="${Bid}"]'); return p && p.textContent; })()`);
await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
const escClosed = await until(`!document.querySelector('[data-plan-pop]')`, 2000);
r.칩_팝오버_결과로이동 = !!pop && !pop.jump && /시장 조사/.test(pop.text) && /자료가 충분한가/.test(popB || '') && !!escClosed;
if (!r.칩_팝오버_결과로이동) console.log({ pop, popB, escClosed });

// 12. (주인 12-14) 옛 프롬프트 n/N·위아래 오가기 없음 (지난 workflow = 대화 히스토리)
r.계획_오가기 = await ev(`!document.querySelector('${pane} [data-plan-pos], ${pane} [data-plan-prev], ${pane} [data-plan-next]')`);

// 13. 오른쪽 계획 목록은 뺌 (bar와 중복, 11-23): 목록 버튼·창 없음
r.계획_목록없음 = await ev(`!document.querySelector('${pane} [data-plan-list-btn]') && !document.querySelector('${pane} [data-plan-list]')`);

// 14. (v6 U7g) 빈칸 카드 = [실행]·workflow_start가 필수 빈칸이 빈 계획을 시작할 때 서버가 올리는 글 (msg.wfStart, 꾸러미 칸 id·시간 없음)
//     필수 = itemOptional 아님 → 이름 옆 빨간 별표 · 선택(값 optional · 옛 라벨 '선택')은 별표 없음 · 필수가 다 차야 [이대로 시작]
const wfPlan = { nodes: [{ id: 's', kind: 'start', items: [], pos: { x: 0, y: 0 } }, { id: 'n1', kind: 'step', name: '가설 세우기', pos: { x: 200, y: 0 }, items: [
  { type: 'blank', label: '검증할 가설', text: '' }, { type: 'blank', label: '정할 것', optional: false, text: '' }, { type: 'blank', label: '범위', optional: true, text: '' }, { type: 'blank', label: '메모 (선택)', text: '' }, { type: 'query', text: '경쟁 가설' }] }],
  edges: [{ from: ['s', 'out'], to: ['n1', 'in'] }] };
await fire('acora:test-msg', { convId: conv.id, msg: { id: 'WFS1', authorType: 'agent', author: 'AI', text: '', wfStart: { title: '가설 검증', plan: wfPlan }, createdAt: new Date(Date.now() + 120000).toISOString() } });
const wfs = await until(`(() => { const c = document.querySelector('${pane} [data-msg="WFS1"] [data-k~=wfs]'); return c && { req: [...c.querySelectorAll('[data-k~=wfs-field]')].map((f) => f.querySelector('[data-wf-req]') ? '*' : '-').join(''), color: getComputedStyle(c.querySelector('[data-wf-req]')).color,
  time: !!c.querySelector('[data-k~=wfs-time]'), go: c.querySelector('[data-wf-go]').disabled }; })()`);
await setVal(`${pane} [data-msg="WFS1"] [data-wf-blank="n1.0"]`, '남성 뷰티 시장은 성장');
const wfsHalf = await until(`document.querySelector('${pane} [data-msg="WFS1"] [data-wf-go]')?.disabled === true`, 2000);
await setVal(`${pane} [data-msg="WFS1"] [data-wf-blank="n1.1"]`, '타겟 고객');
const wfsGo = await until(`document.querySelector('${pane} [data-msg="WFS1"] [data-wf-go]')?.disabled === false`, 2000);
await shot('5_wf_start_blanks.png');
r.빈칸카드_필수별표 = wfs?.req === '**--' && wfs.color === 'rgb(240, 68, 56)' && !wfs.time && wfs.go === true && wfsHalf && wfsGo;
if (!r.빈칸카드_필수별표) console.log({ wfs, wfsHalf, wfsGo });

// 15. (v19 E) 단계 카드의 모델 칩 = 그 단계를 보낼 때 쓴 값 (planStep.engine·model·effort): 이름 = 엔진 시그니처 색 + 생각 깊이 · 값 없는 옛 카드 = 칩 없음 · 병렬 묶음 = 줄마다 (값 있는 줄만) · 칩은 카드 안
await fire('acora:test-engines', [{ id: 'claude', label: 'Claude Code', short: 'Claude', color: { text: '#EE9A7D', dot: '#D97757' }, installed: true, models: [{ id: 'default', label: 'Default', desc: 'Opus 5.5', efforts: ['low', 'medium', 'high'] }, { id: 'sonnet', label: 'Sonnet 5.5', desc: '빠름', efforts: ['low', 'medium', 'high'] }] },
  { id: 'codex', label: 'Codex', short: 'Codex', color: { text: '#3FC59D', dot: '#10A37F' }, installed: true, models: [{ id: 'gpt-x', label: 'GPT X', desc: '', efforts: ['low', 'high'] }] }]);
const stepMsg = (id, planStep, k) => fire('acora:test-msg', { convId: conv.id, msg: { id, authorType: 'human', author: ME, text: '', planStep: { planId: 'PLAN-chip', N: 3, ...planStep }, createdAt: new Date(Date.now() + 130000 + k).toISOString() } });
await stepMsg('MC0', { nodeId: 'mc0', n: 1, name: '자료 모으기', items: [{ type: 'query', text: '경쟁사 소식 찾기' }] }, 0);
await stepMsg('MC1', { nodeId: 'mc1', n: 2, name: '가격 정리', engine: 'codex', model: 'gpt-x', effort: 'high', items: [{ type: 'query', text: '가격 변동을 표로 계산' }] }, 1);
await stepMsg('MC2', { nodeId: 'mc2', n: 3, group: [{ nodeId: 'mc2', name: '증거', engine: 'claude', model: 'sonnet', effort: 'low', items: [{ type: 'query', text: '증거 찾기' }] }, { nodeId: 'mc3', name: '반증', items: [{ type: 'query', text: '반증 찾기' }] }] }, 2);
const cardChip = (sel) => `(() => { const c = document.querySelector('${sel}'); if (!c) return null; const k = c.querySelector('[data-plan-model-chip]'); if (!k) return { none: true };
  const a = k.getBoundingClientRect(), b = c.closest('[data-plan-step]').getBoundingClientRect(), h = c.querySelector('[data-plan-head]').getBoundingClientRect();
  return { id: k.dataset.planModelChip, name: k.querySelector('[data-mm-chip-model]').textContent, color: getComputedStyle(k.querySelector('[data-mm-chip-model]')).color, eff: k.querySelector('[data-mm-chip-effort]')?.textContent || '', size: getComputedStyle(k).fontSize,
    inside: a.right <= b.right && a.left >= b.left && a.width > 0, mid: Math.abs((a.top + a.bottom) / 2 - (h.top + h.bottom) / 2) <= 1.5 }; })()`;
const chip0 = await until(cardChip(`${pane} [data-plan-step="mc0"]`), 3000), chip1 = await until(cardChip(`${pane} [data-plan-step="mc1"]`), 3000);
const chipG1 = await until(cardChip(`${pane} [data-plan-par="mc2"]`), 3000), chipG2 = await ev(cardChip(`${pane} [data-plan-par="mc3"]`));
await ev(`document.querySelector('${pane} [data-plan-step="mc1"]').scrollIntoView({ block: 'center' }), true`); await shot('15_step_card_model_chip.png');
r.단계카드_모델칩 = chip0?.none === true && chip1?.id === 'gpt-x' && chip1.name === 'GPT X' && chip1.color === 'rgb(63, 197, 157)' && chip1.eff === 'High' && chip1.size === '11px' && chip1.inside && chip1.mid;
r.병렬카드_줄마다_모델칩 = chipG1?.id === 'sonnet' && chipG1.name === 'Sonnet 5.5' && chipG1.color === 'rgb(238, 154, 125)' && chipG1.eff === 'Low' && chipG1.inside && chipG1.mid && chipG2?.none === true;
if (!r.단계카드_모델칩 || !r.병렬카드_줄마다_모델칩) console.log({ chip0, chip1, chipG1, chipG2 });

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
