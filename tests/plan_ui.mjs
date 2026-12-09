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
const setVal = (sel, v) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; const P = e instanceof HTMLTextAreaElement ? HTMLTextAreaElement : e instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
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
// 빈 자리: 노드(270×150)가 다른 노드와 겹치지 않는 그리드 안 첫 점 (앞 시험이 남긴 창 크기와 무관하게)
const freeSpot = () => ev(`(() => { const g = document.querySelector('${ed} .react-flow__pane').getBoundingClientRect();
  const ns = [...document.querySelectorAll('${ed} [data-plan-node], ${ed} [data-plan-start]')].map((e) => e.getBoundingClientRect());
  for (let y = g.top + 20; y + 150 < g.bottom - 10; y += 30) for (let x = g.left + 20; x + 270 < g.right - 50; x += 30)
    if (!ns.some((b) => x < b.right + 20 && x + 270 > b.left - 20 && y < b.bottom + 20 && y + 150 > b.top - 20)) return { x, y };
  return null; })()`);
const addAt = async (kind) => { const p = await freeSpot(); if (!p) return false; const n0 = (await nodeIds()).length; await dbl(p.x, p.y);
  if (!(await until(`!!document.querySelector('${ed} [data-plan-menu]')`, 3000))) return false; await click(`${ed} [data-plan-add="${kind}"]`);
  return !!(await until(`document.querySelectorAll('${ed} [data-plan-node]').length === ${n0 + 1}`, 3000)); };
const nodeIds = () => ev(`[...document.querySelectorAll('${ed} [data-plan-node]')].map((e) => e.dataset.planNode)`);

// 1. [글|단계] 전환: 단계 → 그리드(입력칸 자리), 글 → 입력칸
await click(`${pane} [data-mode="plan"]`);
const t1 = await until(`!!document.querySelector('${ed}') && !document.querySelector('${pane} textarea#msg-${conv.id}') && document.querySelector('${pane} [data-mode-toggle]').getAttribute('aria-pressed') === 'true'`); // 11-27: 한 버튼(workflow↔키보드), data-mode = 누르면 갈 쪽
const gridH = (await rect(ed))?.h, noLabel = await ev(`!document.querySelector('${pane} .aw-composer-l')`);
await click(`${pane} [data-mode="text"]`);
const t2 = await until(`!document.querySelector('${ed}') && !!document.querySelector('${pane} textarea#msg-${conv.id}')`);
await click(`${pane} [data-mode="plan"]`); await until(`!!document.querySelector('${ed} .react-flow__pane')`);
r.전환_글_단계 = !!t1 && !!t2 && gridH >= 280 && gridH <= 562 && noLabel;
if (!r.전환_글_단계) console.log({ t1, t2, gridH, noLabel });

// 1b. (11-28 C2) 빈 캔버스에 시작점: 왼쪽 1/3 · 세로 가운데 · Delete로 안 지워짐 · 언제 팝오버(매일 08:00 → 비움)
const g = await rect(`${ed} .react-flow__pane`);
const SD = `${ed} [data-plan-start]`, sd = await until(`(() => { const e = document.querySelector('${ed} [data-plan-start] .pl-dot'); if (!e) return null; const b = e.getBoundingClientRect(); return { cx: b.left + b.width / 2, cy: b.top + b.height / 2 }; })()`);
const at13 = !!sd && Math.abs(sd.cx - (g.x + g.w / 3)) < 30 && Math.abs(sd.cy - (g.y + g.h / 2)) < 30;
await mouse('mousePressed', sd.cx, sd.cy, { clickCount: 1, buttons: 1 }); await mouse('mouseReleased', sd.cx, sd.cy, { clickCount: 1 }); await sleep(200);
await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 }); await sleep(300);
const kept = await ev(`!!document.querySelector('${SD}')`);
await click(`${SD} [data-plan-when]`);
const pop0 = await until(`!!document.querySelector('${SD} [data-plan-when-pop]')`, 2000);
const add0 = await click(`${SD} [data-plan-when-add]`); // 규칙 더하기 (12-07: 규칙 줄 목록) → 줄 하나
await until(`!!document.querySelector('${SD} [data-plan-when-rule="0"]')`, 2000);
await click(`${SD} [data-plan-when-kind="day"]`);
await until(`!!document.querySelector('${SD} [data-plan-when-at]')`, 2000);
await setVal(`${SD} [data-plan-when-at]`, '08:00');
const w1 = await until(`document.querySelector('${SD} [data-plan-when]')?.textContent === '매일 08:00' && 'ok'`, 2000);
await click(`${SD} [data-plan-when-kind="week"]`); await click(`${SD} [data-plan-when-day="3"]`);
const w2 = await until(`document.querySelector('${SD} [data-plan-when]')?.textContent`, 2000);
await click(`${SD} [data-plan-when-kind="none"]`);
const w3 = await until(`document.querySelector('${SD} [data-plan-when]')?.textContent === '' && 'ok'`, 2000);
await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
const popClosed = await until(`!document.querySelector('${SD} [data-plan-when-pop]')`, 2000);
r.시작점_언제 = at13 && kept && pop0 && add0 && w1 === 'ok' && w2 === '매주 월·수 08:00' && w3 === 'ok' && !!popClosed;
if (!r.시작점_언제) console.log({ sd, g, at13, kept, pop0, w1, w2, w3, popClosed });

// 2. 빈 곳 더블클릭 → [단계|갈래] 메뉴 → 단계
await dbl(g.x + 30, g.y + 40);
const menu = await until(`(() => { const m = document.querySelector('${ed} [data-plan-menu]'); return m && { items: [...m.querySelectorAll('[data-plan-add]')].map((b) => b.dataset.planAdd).join(','), radius: getComputedStyle(m).borderRadius }; })()`);
const hintEmpty = await ev(`!!document.querySelector('${ed} [data-plan-hint]')`); // 빈 화면 안내 (11-26)
await click(`${ed} [data-plan-add="step"]`);
const hintGone = await until(`!document.querySelector('${ed} [data-plan-hint]')`, 3000);
r.빈화면_안내 = hintEmpty && !!hintGone;
const ids1 = await until(`(() => { const l = [...document.querySelectorAll('${ed} [data-plan-node]')]; return l.length === 1 && !document.querySelector('${ed} [data-plan-menu]') && l.map((e) => e.dataset.kind + ':' + getComputedStyle(e).borderRadius); })()`);
r.더블클릭_메뉴_단계 = menu?.items === 'step,branch' && menu.radius === '12px' && ids1?.[0] === 'step:12px';
if (!r.더블클릭_메뉴_단계) console.log({ menu, ids1 });
const [A] = await nodeIds();

// 3. 노드 머리·항목 줄: 이름, 태그 메뉴 6줄(v6 U8 원본 ITEM_MENU, 뜻 = 툴팁) → 빈칸(선택) · 라벨, ㄴ+ 더하기, 줄 지우기, 여기서 확인 토글
const NA = `${ed} [data-plan-node="${A}"]`;
await setVal(`${NA} [data-plan-name]`, '조사');
await setVal(`${NA} [data-plan-item="0"] [data-plan-text]`, '시장 조사');
await click(`${NA} [data-plan-item-add]`); await click(`${NA} [data-plan-item-add]`);
await until(`document.querySelectorAll('${NA} [data-plan-item]').length === 3`);
await click(`${NA} [data-plan-item="1"] [data-plan-type]`);
const opts = await until(`(() => { const m = document.querySelector('${ed} [data-plan-tag-menu]'); return m && [...m.querySelectorAll('[data-plan-tag-pick]')].map((b) => b.dataset.planTagPick + '=' + b.textContent + (b.title ? '' : '!') + (b.getAttribute('aria-checked') === 'true' ? '*' : '')).join(','); })()`, 3000);
await click(`${ed} [data-plan-tag-menu] [data-plan-tag-pick="blank?"]`);
const tagT = await until(`!document.querySelector('${ed} [data-plan-tag-menu]') && document.querySelector('${NA} [data-plan-item="1"] [data-plan-type]')?.dataset.planType + ' ' + document.querySelector('${NA} [data-plan-item="1"] [data-plan-type]')?.textContent`, 3000);
const lab = await until(`!!document.querySelector('${NA} [data-plan-item="1"] [data-plan-label]')`);
await setVal(`${NA} [data-plan-item="1"] [data-plan-label]`, '형식');
await setVal(`${NA} [data-plan-item="1"] [data-plan-text]`, '표');
await click(`${NA} [data-plan-item="2"] [data-plan-item-del]`);
await click(`${NA} [data-plan-pause]`);
const st3 = await until(`(() => { const n = document.querySelector('${NA}'); return n.querySelectorAll('[data-plan-item]').length === 2 && { num: n.querySelector('.pl-num').textContent, off: n.hasAttribute('data-plan-off'), name: n.querySelector('[data-plan-name]').value, pause: n.querySelector('[data-plan-pause]').getAttribute('aria-pressed') }; })()`);
r.항목줄_태그메뉴 = opts === 'query=할 일*,ref=자료,rule=규칙,out=결과,blank=빈칸(필수),blank?=빈칸(선택)' && tagT === 'blank? 빈칸(선택)' && !!lab && st3?.num === '' && st3.off && st3.name === '조사' && st3.pause === 'true';
if (!r.항목줄_태그메뉴) console.log({ opts, tagT, lab, st3 });

// 4. '+' → 갈래 (맞음/아님 출구 두 개) · 더블클릭으로 단계 하나 더
const plusMenu = await ev(`!document.querySelector('${ed} [data-plan-plus]')`); // 11-26 오른쪽 위 + 버튼 없앰
const fs1 = await freeSpot(); await mouse("mousePressed", fs1.x, fs1.y, { clickCount: 1, buttons: 1 }); await mouse("mouseReleased", fs1.x, fs1.y, { clickCount: 1 });
const plusClosed = await until(`!document.querySelector('${ed} [data-plan-menu]')`, 3000);
await addAt('branch');
const B = (await nodeIds())[1], NB = `${ed} [data-plan-node="${B}"]`;
await setVal(`${NB} [data-plan-item="0"] [data-plan-text]`, '자료가 충분한가');
const outs = await ev(`[...document.querySelectorAll('${NB} .react-flow__handle.source')].map((h) => h.dataset.handleid).join(',')`);
await addAt('step');
const C = (await nodeIds())[2], NC = `${ed} [data-plan-node="${C}"]`;
await setVal(`${NC} [data-plan-item="0"] [data-plan-text]`, '보고서 쓰기');
r.갈래_출구_두개 = !!plusMenu && !!plusClosed && outs === 'yes,no' && (await ev(`document.querySelector('${NB}').dataset.kind`)) === 'branch';
if (!r.갈래_출구_두개) console.log({ outs, plusMenu, plusClosed });

// 5. 화살표 끌기: A.out → B.in, B.yes → C.in (갈래 화살표에 '맞음')
const h = (node, id) => rect(`${ed} [data-plan-node="${node}"] .react-flow__handle[data-handleid="${id}"]`);
await drag(await h(A, 'out'), await h(B, 'in'));
await drag(await h(B, 'yes'), await h(C, 'in'));
await drag(await rect(`${SD} .react-flow__handle[data-handleid="out"]`), await h(A, 'in')); // 시작점 → A (11-28 C1: 안 이으면 보낼 때 오류)
const edges = await until(`(() => { const l = document.querySelectorAll('${ed} .react-flow__edge'); return l.length === 3 && [...document.querySelectorAll('${ed} .react-flow__edge-text')].map((t) => t.textContent).join(','); })()`);
await shot('1_plan_grid.png');
r.화살표_끌기 = edges === '맞음';
if (!r.화살표_끌기) console.log({ edges, n: await ev(`document.querySelectorAll('${ed} .react-flow__edge').length`) });

// 6. Delete로 지우기: 넷째 노드를 넣고 골라 Delete
const added4 = await addAt('step');
const D = (await nodeIds())[3];
await drag(await h(B, 'yes'), await h(D, 'in')); // (11-28 C2) 갈래 출구에 화살표 둘 = 병렬 (앞 화살표 B.yes→C가 남음)
const yes2 = await until(`document.querySelectorAll('${ed} .react-flow__edge').length === 4 && [...document.querySelectorAll('${ed} .react-flow__edge-text')].filter((t) => t.textContent === '맞음').length === 2`, 3000);
const dn = await rect(`${ed} [data-plan-node="${D}"] .pl-num`);
for (let k = 0; k < 4 && !(await ev(`!!document.querySelector('${ed} .react-flow__node.selected [data-plan-node="${D}"]')`)); k++) { await mouse('mouseMoved', dn.cx, dn.cy, { button: 'none' }); await mouse('mousePressed', dn.cx, dn.cy, { clickCount: 1, buttons: 1 }); await sleep(60); await mouse('mouseReleased', dn.cx, dn.cy, { clickCount: 1 }); await sleep(400); } await sleep(150); // 고른 뒤 Delete (전체 시험 중 바쁠 때 고르기가 늦던 문제)
await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 });
await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 });
r.Delete로_지우기 = added4 && !!(await until(`document.querySelectorAll('${ed} [data-plan-node]').length === 3 && !document.querySelector('${ed} [data-plan-node="${D}"]')`));
r.갈래출구_여러화살표 = !!yes2 && !!(await until(`document.querySelectorAll('${ed} .react-flow__edge').length === 3`, 2000));

// 6b. (12-02 T7) 노드 머리 = [번호] 이름 … [답변 형식 말풍선] [깃발]: 깃발을 켜도 '확인' 글자 없음 · 말풍선은 단계만, 늘 보임(기본 = 흐리게) · 갈래엔 없음
//     도구 줄 = [답변 형식 ▾] | [간단히 보기] [맞춤] [목록] [전체 화면] · 메뉴 머리: 안 고름 '노드 기본 답변 형식' / 하나 '이름 · 답변 형식' / 여럿 'n개 단계 · 답변 형식'
const head6 = await ev(`(() => { const n = document.querySelector('${NA}'), h = n.querySelector('.pl-node-h'), kids = [...h.children].map((e) => e.dataset.planAns !== undefined ? 'ans' : e.hasAttribute('data-plan-pause') ? 'flag' : e.hasAttribute('data-plan-name') ? 'name' : e.classList.contains('pl-num') ? 'num' : e.className);
  const b = n.querySelector('[data-plan-ans]'); return { kids: kids.join(','), noText: !h.textContent.includes('확인'), ans: b?.dataset.planAns, dim: b && +getComputedStyle(b).opacity < 1, br: !!document.querySelector('${NB} [data-plan-ans]') }; })()`);
const tools6 = await ev(`[...document.querySelector('${ed} .pl-tools').children].map((e) => e.hasAttribute('data-plan-ans-btn') ? 'ans' : e.classList.contains('pl-tsep') ? '|' : e.hasAttribute('data-plan-simple') ? 'simple' : e.hasAttribute('data-plan-fit') ? 'fit:' + e.title.split(' ')[0] + ':' + !!e.querySelector('circle') : e.hasAttribute('data-plan-view') ? 'view' : e.hasAttribute('data-plan-full') ? 'full:' + e.getAttribute('aria-label') : '?').join(',')`);
r.노드머리_말풍선_확인글자없음 = head6.kids === 'num,name,ans,flag' && head6.noText && head6.ans === '' && head6.dim && !head6.br;
r.도구줄_맞춤_전체화면 = tools6 === 'ans,|,simple,fit:맞춤:true,view,full:전체 화면';
if (!r.노드머리_말풍선_확인글자없음 || !r.도구줄_맞춤_전체화면) console.log({ head6, tools6 });
const ansOf = () => ev(`[...document.querySelectorAll('${ed} [data-plan-node][data-kind="step"]')].map((n) => n.dataset.planNode + '=' + n.querySelector('[data-plan-ans]').dataset.planAns).join(',')`);
const menuHead = () => until(`document.querySelector('${ed} [data-plan-ans-menu] [data-plan-ans-h]')?.textContent`, 2000);
const pickAns = async (v) => { await click(`${ed} [data-plan-ans-menu] [data-plan-ans-pick="${v}"]`); await until(`!document.querySelector('${ed} [data-plan-ans-menu]')`, 2000); await sleep(150); };
const shiftKey = (type) => call('Input.dispatchKeyEvent', { type, key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16, modifiers: type === 'keyUp' ? 0 : 8 });
const selNode = async (id, shift = false) => { if (shift) await shiftKey('keyDown'); const p = await rect(`${ed} [data-plan-node="${id}"] .pl-num`); await mouse('mouseMoved', p.cx, p.cy, { button: 'none' }); await mouse('mousePressed', p.cx, p.cy, { clickCount: 1, buttons: 1, modifiers: shift ? 8 : 0 }); await sleep(60); await mouse('mouseReleased', p.cx, p.cy, { clickCount: 1, modifiers: shift ? 8 : 0 }); if (shift) await shiftKey('keyUp'); await sleep(300); };
const blank6 = await freeSpot(); await mouse('mousePressed', blank6.x, blank6.y, { clickCount: 1, buttons: 1 }); await mouse('mouseReleased', blank6.x, blank6.y, { clickCount: 1 }); await sleep(300); // 아무것도 안 고름
await click(`${ed} [data-plan-ans-btn]`);
const hAll = await menuHead(), items6 = await ev(`[...document.querySelectorAll('${ed} [data-plan-ans-pick]')].map((b) => b.textContent).join(',')`);
await pickAns('short'); const a1 = await ansOf();
await selNode(C); await click(`${ed} [data-plan-ans-btn]`); const hOne = await menuHead(); await pickAns('none'); const a2 = await ansOf();
await selNode(A); await selNode(C, true); await click(`${ed} [data-plan-ans-btn]`); const hTwo = await menuHead(); await pickAns(''); const a3 = await ansOf();
await click(`${NA} [data-plan-ans]`); const hBub = await menuHead(); await shot('6_answer_menu.png'); await pickAns('short'); const a4 = await ansOf();
const dim4 = await ev(`+getComputedStyle(document.querySelector('${NA} [data-plan-ans]')).opacity === 1`);
r.답변형식_메뉴 = hAll === '노드 기본 답변 형식' && items6 === '그냥 답변하기,짧게 답변하기,답변 생략하기' && a1 === `${A}=short,${C}=short`
  && /^단계 \d* ?· 답변 형식$/.test(hOne || '') && a2 === `${A}=short,${C}=none` && hTwo === '2개 단계 · 답변 형식' && a3 === `${A}=,${C}=` && hBub === '조사 · 답변 형식' && a4 === `${A}=short,${C}=` && dim4;
if (!r.답변형식_메뉴) console.log({ hAll, items6, a1, hOne, a2, hTwo, a3, hBub, a4, dim4 });

// 6c. (12-02 T3) 전체 화면 = 같은 편집기 요소를 맨 위 층(popover)으로: 크게(둘레 24px) · 확대 비율 · 지도 · Esc·바탕 누름·[작게]로 닫힘 · 전체 화면에서 고친 것이 그대로 (두 번째 편집기 없음)
await ev(`window.__ed6 = document.querySelector('${ed}'); true`);
const openFull = async () => { await click(`${ed} [data-plan-full]`); return until(`(() => { const e = document.querySelector('[data-plan-full-on]'); if (!e) return null; const b = e.getBoundingClientRect(); return { same: e === window.__ed6, top: e.matches(':popover-open'), x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height), zoom: e.querySelector('[data-plan-zoom]')?.textContent, map: !!e.querySelector('.pl-map-at'), lbl: e.querySelector('[data-plan-full]').getAttribute('aria-label') }; })()`, 3000); };
const closedFull = () => until(`!document.querySelector('[data-plan-full-on]') && !window.__ed6.matches(':popover-open') && window.__ed6.isConnected && 'ok'`, 3000);
const f1 = await openFull(); await sleep(300); await shot('6_fullscreen.png');
await setVal(`[data-plan-full-on] [data-plan-node="${C}"] [data-plan-name]`, '전체에서 고침');
await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
const c1 = await closedFull();
const f2 = await openFull(); await mouse('mousePressed', 6, 6, { clickCount: 1, buttons: 1 }); await mouse('mouseReleased', 6, 6, { clickCount: 1 }); const c2 = await closedFull();
const f3 = await openFull(); await click(`[data-plan-full-on] [data-plan-full]`); const c3 = await closedFull();
const kept6 = await ev(`document.querySelector('${ed}') === window.__ed6 && document.querySelector('${ed} [data-plan-node="${C}"] [data-plan-name]').value`);
r.전체화면_열고닫기_같은편집기 = f1?.same && f1.top && f1.x === 24 && f1.y === 24 && f1.w === 1500 - 48 && f1.h === 950 - 48 && /^\d+%$/.test(f1.zoom || '') && f1.map && f1.lbl === '작게'
  && c1 === 'ok' && f2?.same && c2 === 'ok' && f3?.same && c3 === 'ok' && kept6 === '전체에서 고침';
if (!r.전체화면_열고닫기_같은편집기) console.log({ f1, c1, f2, c2, f3, c3, kept6 });

// 7. 보내기 → 입력칸으로 돌아옴 · 서버 저장 · bar 칩 3개 · 단계 카드
await click(`${ed} [data-plan-send]`);
const back = await until(`!document.querySelector('${ed}') && !!document.querySelector('${pane} textarea#msg-${conv.id}')`);
const saved = (await api('GET', `/api/convs/${conv.id}/messages?as=${encodeURIComponent(ME)}`)).conv;
const sp = saved?.plans?.[0], sn = (sp?.nodes || []).filter((x) => x.kind !== 'start'); // sn = 시작점 뺀 노드
r.보내기_저장 = !!back && sp?.nodes.length === 4 && sp.nodes.filter((x) => x.kind === 'start').length === 1 && !sp.nodes.find((x) => x.kind === 'start').when && sn[0].name === '조사' && sn[0].pause === true && sn[0].answer === 'short' && !('answer' in sn[2]) && sn[2].name === '전체에서 고침' && sn[0].items[1].label === '형식' && sn[0].items[1].type === 'blank' && sn[0].items[1].optional === true && sn[1].kind === 'branch'
  && JSON.stringify(sp.edges.map((e) => e.from[1]).sort()) === '["out","out","yes"]' && saved.run?.planId === sp.id && saved.run.at === A;
if (!r.보내기_저장) console.log({ back, sp: JSON.stringify(sp), run: saved?.run });
const bar = await until(`(() => { const b = document.querySelector('${pane} [data-plan-bar]'); return b && { t: b.querySelector('.pl-bar-t').textContent, chips: [...b.querySelectorAll('[data-plan-chip]')].map((c) => c.dataset.st) }; })()`);
const card = await until(`(() => { const c = document.querySelector('${pane} [data-plan-step="${A}"]'); return c && { tags: [...c.querySelectorAll('.pl-tag')].map((t) => t.textContent).join(','), text: c.textContent, r: getComputedStyle(c.querySelector('.pl-card')).borderRadius }; })()`);
await until(`document.querySelector('${pane} [data-plan-bar]')?.dataset.status === 'stopped'`, 6000); // 시험 서버엔 claude가 없어 첫 단계에서 멈춤
await shot('2_plan_bar.png');
const bar2 = await ev(`(() => { const b = document.querySelector('${pane} [data-plan-bar]'); return b && { status: b.dataset.status, chips: [...b.querySelectorAll('[data-plan-chip]')].map((c) => c.dataset.st).join(','), stop: !!b.querySelector('[data-plan-stop]'), resume: !!b.querySelector('[data-plan-resume]') }; })()`);
r.bar_칩_단계카드 = bar?.t === '조사' && bar.chips.length === 3 && card?.tags === '할 일,형식' && /1\/2/.test(card.text) && /시장 조사/.test(card.text) && card.r === '12px'
  && bar2?.status === 'stopped' && bar2.chips === 'halt,wait,wait' && !bar2.stop && bar2.resume; // 11-29 H: 멈춘 자리가 남음 → 남은 단계 '아직' + [재개]
if (!r.bar_칩_단계카드) console.log({ bar, card, bar2 });

// 8. (C2 · v6 U7e) 여기서 확인 카드: paused 흉내 (시험 고리 acora:test-conv) → 카드·칩 pause·중단 버튼 · 버튼은 [계속] 하나 (고칠 점 칸·고쳐서 다시 없음, 이 대화는 작업 폴더 없음 = 보충 내용 없음) → 계속 API
const paused = { run: { planId: sp.id, at: sn[2].id, done: [{ nodeId: A }], status: 'paused', paused: A }, barPlan: sp.id };
await ev(`window.__planCalls = []; if (!window.__fetch0) { window.__fetch0 = window.fetch; window.fetch = (u, o) => { if (/\\/plan\\//.test(String(u))) window.__planCalls.push(String(u).replace(/^.*\\/plan\\//, '') + ' ' + (o?.body || '')); return window.__fetch0(u, o); }; } true`);
await fire('acora:test-conv', { convId: conv.id, conv: paused });
const pc = await until(`(() => { const c = document.querySelector('${pane} [data-plan-pause-card="${A}"]'); return c && { note: !c.querySelector('textarea'), btns: [...c.querySelectorAll('button')].map((b) => b.textContent).join(','), r: getComputedStyle(c.querySelector('.pl-pause-card')).borderRadius,
  chip: document.querySelector('${pane} [data-plan-chip="${A}"]')?.dataset.st, stop: !!document.querySelector('${pane} [data-plan-stop]') }; })()`);
await fire('acora:test-live', { convId: conv.id, queue: ['QX'] });
const qb = await until(`document.querySelector('${pane} [data-plan-queued]')?.textContent`, 3000);
await shot('3_plan_pause.png');
await fire('acora:test-live', { convId: conv.id, queue: [] });
if (qb !== '대기 1') { console.log({ qb }); pc && (pc.note = false); }
await click(`${pane} [data-plan-continue]`);
const calls = await until(`window.__planCalls.length >= 1 && window.__planCalls`, 3000);
await sleep(800); // 실패한 요청 뒤 다시 불러오기(load)가 끝난 다음에
r.여기서확인_카드 = pc?.note && pc.btns === '계속' && pc.r === '12px' && pc.chip === 'pause' && pc.stop && calls?.length === 1 && /^continue /.test(calls[0]);
if (!r.여기서확인_카드) console.log({ pc, calls });

// 9. (C2) 갈래 판단 = 접힌 한 줄 (사람 쪽 판단 요청 글은 숨김)
await fire('acora:test-msg', { convId: conv.id, msg: { id: 'J0', authorType: 'human', author: ME, text: '[계획 갈래 · 확인] 조건: 충분한가', planJudge: { planId: sp.id, nodeId: 'bx', name: '확인' }, createdAt: new Date().toISOString() } });
await fire('acora:test-msg', { convId: conv.id, msg: { id: 'J1', authorType: 'agent', author: 'AI', text: '맞음. 자료가 충분합니다', planJudge: { nodeId: 'bx', name: '확인', choice: 'yes' }, createdAt: new Date().toISOString() } });
const jl = await until(`(() => { const j = document.querySelector('${pane} [data-plan-judge="bx"]'); return j && { sum: j.querySelector('summary').textContent, open: j.querySelector('details').open, choice: j.dataset.choice,
  hidden: ![...document.querySelectorAll('${pane} .aw-bubble')].some((b) => b.textContent.includes('[계획 갈래')) }; })()`);
r.갈래판단_한줄 = jl?.sum === '확인맞음' && jl.open === false && jl.choice === 'yes' && jl.hidden;
if (!r.갈래판단_한줄) console.log({ jl });

// 10. (C2) Claude가 세운 계획 (TodoWrite) → 같은 bar: 칩 = todo 상태, 중단 없음
const cplan = { id: 'PLAN-claude', by: 'claude', createdAt: new Date().toISOString(), edges: [], // 11-29 H6: bar 기본 = 가장 최근 프롬프트 (AI 할 일은 실제로 늘 만든 시각이 있음)
  nodes: [{ id: 't0', kind: 'step', name: '자료 찾기', items: [], status: 'completed' }, { id: 't1', kind: 'step', name: '표 만들기', items: [], status: 'in_progress' }, { id: 't2', kind: 'step', name: '정리하기', items: [], status: 'pending' }] };
await fire('acora:test-conv', { convId: conv.id, conv: { plans: [sp, cplan], barPlan: 'PLAN-claude', run: { ...paused.run, status: 'done' } } });
const cb = await until(`(() => { const b = document.querySelector('${pane} [data-plan-bar][data-by="claude"]'); return b && { t: b.querySelector('[data-cur] .pl-bar-t').textContent, chips: [...b.querySelectorAll('[data-cur] [data-plan-chip]')].map((c) => c.dataset.st).join(','), stop: !!b.querySelector('[data-plan-stop]') }; })()`);
await shot('4_plan_claude.png');
r.Claude계획_bar = cb?.t === 'AI 할 일' && cb.chips === 'done,cur,wait' && !cb.stop;
if (!r.Claude계획_bar) console.log({ cb });

// 11. (C3) 칩 팝오버: 단계 항목 + '결과로 이동'(카드로 스크롤·강조) · 갈래는 조건 + 판단 · Esc로 닫힘
const Bid = sn[1].id;
await fire('acora:test-conv', { convId: conv.id, conv: { plans: [sp], barPlan: sp.id, run: { planId: sp.id, at: null, done: [{ nodeId: A, msgId: 'x' }, { nodeId: Bid, choice: 'no' }], status: 'done' } } });
await until(`!!document.querySelector('${pane} [data-plan-bar][data-plan="${sp.id}"] [data-plan-chip="${A}"]')`);
await click(`${pane} [data-plan-chip="${A}"]`);
const pop = await until(`(() => { const p = document.querySelector('${pane} [data-plan-pop="${A}"]'); return p && { tags: [...p.querySelectorAll('.pl-tag')].map((t) => t.textContent).join(','), jump: !!p.querySelector('[data-plan-jump]'), r: getComputedStyle(p).borderRadius }; })()`);
await shot('5_plan_pop.png');
await click(`${pane} [data-plan-jump]`);
const hit = await until(`!!document.querySelector('${pane} [data-plan-step="${A}"].pl-hit') && !document.querySelector('${pane} [data-plan-pop]')`, 1500);
await click(`${pane} [data-plan-chip="${Bid}"]`);
const popB = await until(`(() => { const p = document.querySelector('${pane} [data-plan-pop="${Bid}"]'); return p && p.textContent; })()`);
await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
const escClosed = await until(`!document.querySelector('${pane} [data-plan-pop]')`, 2000);
r.칩_팝오버_결과로이동 = pop?.tags === '할 일,형식' && pop.jump && pop.r === '12px' && !!hit && /조건자료가 충분한가/.test(popB || '') && /판단아님/.test(popB || '') && !!escClosed;
if (!r.칩_팝오버_결과로이동) console.log({ pop, hit, popB, escClosed });

// 12. (C3) 프롬프트 n/N + 위·아래로 오가기 (기본 = barPlan, 11-24 계획 n/N → 프롬프트 n/N)
const cplan2 = { ...cplan, id: 'PLAN-claude2', createdAt: new Date(Date.now() + 60000).toISOString() };
await fire('acora:test-conv', { convId: conv.id, conv: { plans: [sp, cplan2], barPlan: 'PLAN-claude2', run: { planId: sp.id, at: null, done: [{ nodeId: A }], status: 'done' } } });
const nav1 = await until(`(() => { const b = document.querySelector('${pane} [data-plan-bar]'); return b?.dataset.by === 'claude' && { pos: b.querySelector('[data-plan-pos]').textContent, next: b.querySelector('[data-plan-next]').disabled }; })()`);
await click(`${pane} [data-plan-prev]`);
const nav2 = await until(`(() => { const b = document.querySelector('${pane} [data-plan-bar]'); return b?.dataset.by === 'user' && { pos: b.querySelector('[data-plan-pos]').textContent, prev: b.querySelector('[data-plan-prev]').disabled, plan: b.dataset.plan }; })()`);
r.계획_오가기 = nav1?.pos === '프롬프트 2/2' && nav1.next === true && nav2?.pos === '프롬프트 1/2' && nav2.prev === true && nav2.plan === sp.id;
if (!r.계획_오가기) console.log({ nav1, nav2 });

// 13. 오른쪽 계획 목록은 뺌 (bar와 중복, 11-23): 목록 버튼·창 없음
r.계획_목록없음 = await ev(`!document.querySelector('${pane} [data-plan-list-btn]') && !document.querySelector('${pane} [data-plan-list]')`);

// 14. (v6 U7g) 빈칸 카드 = [실행]·workflow_start가 필수 빈칸이 빈 계획을 시작할 때 서버가 올리는 글 (msg.wfStart, 꾸러미 칸 id·시간 없음)
//     필수 = itemOptional 아님 → 이름 옆 빨간 별표 · 선택(값 optional · 옛 라벨 '선택')은 별표 없음 · 필수가 다 차야 [이대로 시작]
const wfPlan = { nodes: [{ id: 's', kind: 'start', items: [], pos: { x: 0, y: 0 } }, { id: 'n1', kind: 'step', name: '가설 세우기', pos: { x: 200, y: 0 }, items: [
  { type: 'blank', label: '검증할 가설', text: '' }, { type: 'blank', label: '정할 것', optional: false, text: '' }, { type: 'blank', label: '범위', optional: true, text: '' }, { type: 'blank', label: '메모 (선택)', text: '' }, { type: 'query', text: '경쟁 가설' }] }],
  edges: [{ from: ['s', 'out'], to: ['n1', 'in'] }] };
await fire('acora:test-msg', { convId: conv.id, msg: { id: 'WFS1', authorType: 'agent', author: 'AI', text: '', wfStart: { title: '가설 검증', plan: wfPlan }, createdAt: new Date(Date.now() + 120000).toISOString() } });
const wfs = await until(`(() => { const c = document.querySelector('${pane} [data-msg="WFS1"] .wfs'); return c && { req: [...c.querySelectorAll('.wfs-field')].map((f) => f.querySelector('[data-wf-req]') ? '*' : '-').join(''), color: getComputedStyle(c.querySelector('[data-wf-req]')).color,
  time: !!c.querySelector('.wfs-time'), go: c.querySelector('[data-wf-go]').disabled }; })()`);
await setVal(`${pane} [data-msg="WFS1"] [data-wf-blank="n1.0"]`, '남성 뷰티 시장은 성장');
const wfsHalf = await until(`document.querySelector('${pane} [data-msg="WFS1"] [data-wf-go]')?.disabled === true`, 2000);
await setVal(`${pane} [data-msg="WFS1"] [data-wf-blank="n1.1"]`, '타겟 고객');
const wfsGo = await until(`document.querySelector('${pane} [data-msg="WFS1"] [data-wf-go]')?.disabled === false`, 2000);
await shot('5_wf_start_blanks.png');
r.빈칸카드_필수별표 = wfs?.req === '**--' && wfs.color === 'rgb(240, 68, 56)' && !wfs.time && wfs.go === true && wfsHalf && wfsGo;
if (!r.빈칸카드_필수별표) console.log({ wfs, wfsHalf, wfsGo });

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
