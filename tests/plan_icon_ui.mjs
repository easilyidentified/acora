// 아이콘 노드 화면 시험 (노드 v2 N2, docs/specs/wf-node-v2-build.md): 아이콘·제목·엔진·깃발·꼬다리 · 설명 창 · 아이콘 고르기 · 시작점 여럿 (CDP, headless Edge, 진짜 claude 없음)
// 실서버(4200)에 쓰지 말 것. tests/run.mjs가 띄운 시험 서버 + 시험 창에서 실행 (dist 서빙)
//   실행: node tests/run.mjs plan_icon_ui   (SHOTS=폴더 → 화면 사진 n2_*.png)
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

// N2 화면 사진: 시작점 둘 + 단계·갈래 + 꼬다리·깃발·아이콘, 고른 노드 설명 창, 아이콘 고르기
const plan = { nodes: [
  { id: 'sa', kind: 'start', items: [], when: { rules: [{ every: 'day', at: '09:00' }] }, pos: { x: 0, y: 0 } },
  { id: 'sb', kind: 'start', items: [], pos: { x: 0, y: 220 } },
  { id: 's1', kind: 'step', name: '문의 정리', icon: 'list', items: [{ type: 'query', text: '슬랙 문의에서 품목·수량·납기를 뽑아 정리' }, { type: 'ref', text: 'notion 품목표' }, { type: 'rule', text: '모르는 값은 비워 두기' }, { type: 'out', text: '표 1개' }], pos: { x: 230, y: 110 } },
  { id: 'br', kind: 'branch', name: '구매 문의?', items: [{ type: 'query', text: '살 생각이 있는 문의인가' }], pos: { x: 460, y: 110 } },
  { id: 'q', kind: 'step', name: '견적 초안', icon: 'doc', pause: true, items: [{ type: 'query', text: '견적 초안을 만들어 줘' }, { type: 'ref', text: '견적 가이드' }, { type: 'rule', text: '할인 10% 넘게 제안 금지' }, { type: 'blank', label: '고객 이름', text: '' }, { type: 'out', text: '견적서 1장' }], pos: { x: 690, y: 20 } },
  { id: 'r', kind: 'step', name: '슬랙 답장', icon: 'send', items: [{ type: 'query', text: '견적 초안을 문의 스레드에 답장' }, { type: 'rule', text: '확인 전 금액 확정 표현 금지' }], pos: { x: 920, y: 20 } },
  { id: 'm', kind: 'step', name: '주간 메모에 추가', icon: 'memo', items: [{ type: 'query', text: '주간 메모 문서에 한 줄 추가' }, { type: 'out', text: '주간 메모에 1줄' }], pos: { x: 690, y: 240 } },
], edges: [
  { from: ['sa', 'out'], to: ['s1', 'in'] }, { from: ['sb', 'out'], to: ['s1', 'in'] }, { from: ['s1', 'out'], to: ['br', 'in'] },
  { from: ['br', 'yes'], to: ['q', 'in'] }, { from: ['br', 'no'], to: ['m', 'in'] }, { from: ['q', 'out'], to: ['r', 'in'] } ] };
const conv = (await api('POST', '/api/convs', { as: ME })).conv;
await go(`${BASE}/?mode=agent`);
await ev(`localStorage.clear(); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); localStorage.setItem('acora.planDrafts.v1', JSON.stringify({ 'conv:${conv.id}': { plan: ${JSON.stringify(plan)}, at: Date.now() } })); true`);
await go(`${BASE}/?mode=agent`);
await fire('mmp:open-conv', { id: conv.id });
const pane = `[data-pane="conv:${conv.id}"]`, ed = `${pane} [data-plan-editor]`;
await until(`document.querySelector('${pane}')?.style.display === 'flex'`);
await click(`${pane} [data-mode="plan"]`); await until(`document.querySelectorAll('${ed} [data-plan-node]').length === 5`);
await click(`${ed} [data-plan-full]`); await sleep(800);
await click(`[data-plan-fit]`); await sleep(800);
// 1. 아이콘 노드 (S2 U2): 동그라미 60 (갈래 마름모 44 = 겉 62) · 엔진 표시 평소 회색 · 아이콘(고른 것 / 기본 doc / 갈래 branch) · 제목 위 · 엔진 표시 · 깃발 · 꼬다리 = 채운 칸 종류만 (빈칸은 라벨만 있어도)
const nodes1 = await ev(`[...document.querySelectorAll('[data-plan-full-on] [data-plan-node]')].map((n) => { const c = n.querySelector('[data-k~=pl-circle]').getBoundingClientRect(), t = n.querySelector('[data-plan-title]').getBoundingClientRect();
  return n.dataset.planNode + ':' + n.dataset.planIcon + ':' + Math.round(c.width) + ':' + (t.bottom <= c.top + 1 ? 'up' : 'x') + ':' + (n.querySelector('[data-plan-engine]') ? 'e' : '-') + ':' + (n.querySelector('[data-plan-pause-mark]') ? 'f' : '-') + ':' + [...n.querySelectorAll('[data-plan-tail][data-on="1"]')].map((x) => x.dataset.planTail).join('+'); }).join(' ')`);
const eng1 = await ev(`(() => { const e = document.querySelector('[data-plan-full-on] [data-plan-node] [data-plan-engine]'), p = document.createElement('span'); p.style.color = 'var(--a-faint)'; document.body.append(p); const want = getComputedStyle(p).color; p.remove(); return getComputedStyle(e).color === want; })()`);
r.아이콘노드 = eng1 && nodes1 === 's1:list:60:up:e:-:ref+rule+out br:branch:62:up:e:-: q:doc:60:up:e:f:ref+rule+blank+out r:send:60:up:e:-:rule m:memo:60:up:e:-:out';
if (!r.아이콘노드) console.log({ eng1, nodes1 });
// 꼬다리: 가리키기 전 = 채운 것끼리 가운데 기준 · 고르면 넷 자리 (빈 것 점선으로 보임)
const tailX = (id) => ev(`[...document.querySelectorAll('[data-plan-full-on] [data-plan-node="${id}"] [data-plan-tail]')].map((x) => getComputedStyle(x).display === 'none' ? '-' : Math.round(parseFloat(getComputedStyle(x).left))).join(',')`);
const before = await tailX('r');
await shot('n2_1_canvas.png');
const sel = async (id) => { const c = await rect(`[data-plan-full-on] [data-plan-node="${id}"] [data-k~=pl-circle], [data-plan-full-on] [data-plan-start="${id}"] [data-k~=pl-circle]`); await mouse('mousePressed', c.cx, c.cy, { clickCount: 1, buttons: 1 }); await mouse('mouseReleased', c.cx, c.cy, { clickCount: 1 }); await sleep(500); };
await sel('r'); await sleep(300);
const after = await tailX('r');
r.꼬다리_벌어짐 = before === '-,59,-,-' && after === '17,43,75,101';
if (!r.꼬다리_벌어짐) console.log({ before, after });
// 2. 더블클릭 = 설명 창 (그 노드 글 · 고치면 노드 제목이 바뀜) · 한 번 누름은 고르기만 · 닫기 = X
const noSide = !(await ev(`!!document.querySelector('[data-plan-full-on] [data-plan-side]')`));
const qc = await rect(`[data-plan-full-on] [data-plan-node="q"] [data-k~=pl-circle]`); await dbl(qc.cx, qc.cy); await sleep(500);
const side = await ev(`(() => { const s = document.querySelector('[data-plan-full-on] [data-plan-side]'); return s && s.dataset.planSide + ':' + s.querySelector('[data-plan-name]').value + ':' + s.querySelectorAll('[data-plan-item]').length; })()`);
await shot('n2_2_selected.png');
await setVal(`[data-plan-side] [data-plan-name]`, '견적 초안 v2');
const title2 = await until(`document.querySelector('[data-plan-full-on] [data-plan-node="q"] [data-plan-title]')?.textContent === '견적 초안 v2' && 'ok'`, 2000);
// 3. 아이콘 고르기: 찾기 · 고르면 노드 아이콘 · AI가 고르기 (가짜 = list)
await click(`[data-plan-icon-btn]`); await until(`!!document.querySelector('[data-plan-icon-pop]')`, 2000);
const all3 = await ev(`document.querySelectorAll('[data-plan-icon-pick]').length`);
await setVal(`[data-plan-icon-q]`, '메일');
const found3 = await until(`[...document.querySelectorAll('[data-plan-icon-pick]')].map((b) => b.dataset.planIconPick).join(',') === 'mail' && 'ok'`, 2000);
await setVal(`[data-plan-icon-q]`, '');
await shot('n2_3_iconpick.png');
await click(`[data-plan-icon-pick="money"]`);
const pick3 = await until(`!document.querySelector('[data-plan-icon-pop]') && document.querySelector('[data-plan-full-on] [data-plan-node="q"]').dataset.planIcon === 'money' && 'ok'`, 2000);
await click(`[data-plan-icon-btn]`); await until(`!!document.querySelector('[data-plan-icon-pop]')`, 2000); await click(`[data-plan-icon-ai]`);
const ai3 = await until(`document.querySelector('[data-plan-full-on] [data-plan-node="q"]').dataset.planIcon === 'list' && 'ok'`, 4000);
r.아이콘_고르기 = all3 === 19 && !!found3 && !!pick3 && !!ai3;
if (!r.아이콘_고르기) console.log({ all3, found3, pick3, ai3 });
await click(`[data-plan-side-close]`);
const closed = await until(`!document.querySelector('[data-plan-full-on] [data-plan-side]') && 'ok'`, 2000);
r.설명창 = noSide && side === 'q:견적 초안:5' && !!title2 && !!closed;
if (!r.설명창) console.log({ noSide, side, title2, closed });
// 4. 시작점 여럿: 메뉴 '시작점' = 새 시작점 · 시작점이 둘 이상이면 지울 수 있음, 마지막 하나는 못 지움
const starts = () => ev(`document.querySelectorAll('[data-plan-full-on] [data-plan-start]').length`);
const s0 = await starts();
await sel('sb'); await ev(`document.querySelector('[data-plan-full-on]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })), true`); await sleep(300);
const s1 = await starts();
await sel('sa'); await ev(`document.querySelector('[data-plan-full-on]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })), true`); await sleep(300);
const s2 = await starts();
const g4 = await rect(`[data-plan-full-on] .react-flow__pane`); await dbl(g4.x + 240, g4.y + g4.h - 60); // 왼쪽 아래 = 지도 (시안 장면 9) → 그 오른쪽 빈 곳
await until(`!!document.querySelector('[data-plan-full-on] [data-plan-menu] [data-plan-add="start"]')`, 2000); await click(`[data-plan-full-on] [data-plan-add="start"]`);
const s3 = await until(`document.querySelectorAll('[data-plan-full-on] [data-plan-start]').length === 2 && 2`, 2000);
const vpNow = () => ev(`document.querySelector('[data-plan-full-on] .react-flow__viewport')?.style.transform`);
const settle = async () => { for (let i = 0, a = null; i < 10; i++) { await sleep(150); const v = await vpNow(); if (v === a) break; a = v; } };
await settle(); await click('[data-plan-full-on] [data-plan-fit]'); await settle(); // 화면 밖에 생긴 새 시작점으로 화면이 옮겨 감 (seeNew, 200ms) → q가 밖으로 밀릴 수 있음 → 전체 맞춤 뒤 다음 노드 자리를 잼
r.시작점_여럿 = s0 === 2 && s1 === 1 && s2 === 1 && s3 === 2;
if (!r.시작점_여럿) console.log({ s0, s1, s2, s3 });

// 5. (N3) 설명 창 칸 설정: 빈칸 입력 형식·보기 · 규칙 라벨 · 주소가 든 글 = 칩 (글은 그대로 저장)
const saved = () => ev(`JSON.parse(localStorage.getItem('acora.planDrafts.v1') || '{}')['conv:${conv.id}']?.plan || null`);
const q5 = await rect(`[data-plan-full-on] [data-plan-node="q"] [data-k~=pl-circle]`); await dbl(q5.cx, q5.cy); await until(`!!document.querySelector('[data-plan-side="q"]')`, 2000);
const S = '[data-plan-side="q"]';
await click(`${S} [data-plan-item="3"] [data-plan-format]`); await until(`!!document.querySelector('[data-plan-pick-menu="format"]')`, 2000); await click(`[data-plan-pick-menu="format"] [data-plan-pick="choice"]`); // 형식 = 아이콘 메뉴 (S2 U1)
await until(`!!document.querySelector('${S} [data-plan-item="3"] [data-plan-options]')`, 2000);
await setVal(`${S} [data-plan-item="3"] [data-plan-options]`, 'A, B');
await click(`${S} [data-plan-item="2"] [data-plan-rule-label]`); await until(`!!document.querySelector('[data-plan-pick-menu="rule"]')`, 2000); await click(`[data-plan-pick-menu="rule"] [data-plan-pick="금지"]`); // 규칙 라벨 = 메뉴
await setVal(`${S} [data-plan-item="1"] [data-plan-text]`, 'D:\\영업\\단가표.xlsx 참고');
const chip5 = await until(`(() => { const c = document.querySelector('${S} [data-plan-item="1"] [data-plan-text] [data-addr-chip]'); return c && c.dataset.addrChip + ':' + c.textContent; })()`, 2000);
await shot('n3_1_panel.png');
const p5 = await until(`(() => { const p = JSON.parse(localStorage.getItem('acora.planDrafts.v1') || '{}')['conv:${conv.id}']?.plan, q = p?.nodes.find((n) => n.id === 'q'); return q?.items[3].format === 'choice' && q.items[3].options?.join() === 'A,B' && q.items[2].label === '금지' && q.items[1].text.endsWith('단가표.xlsx 참고') && 'ok'; })()`, 3000);
r.칸설정_칩 = chip5 === 'file:단가표.xlsx' && !!p5;
if (!r.칸설정_칩) console.log({ chip5, p5, q: (await saved())?.nodes.find((n) => n.id === 'q')?.items });
await click(`[data-plan-side-close]`);

// 6. (N3 · S2 U6) 배경 메모: 빈 곳 메뉴 요소 ▸ 메모 = 220×96 빈칸, 바로 고치기 · 글 = md 라이브 · 색 = 우클릭 메뉴 점 줄 · 저장 = plan.memos (노드 목록·번호에 안 들어감)
//   고르면 위 줄 [연필 · 화면 맞추기] (평소 글은 안 눌림) · 크기 손잡이 안 보임 · 두 번 누름 = 메모 창 (도구 4개: 글자 ▸ 크기 · 꾸밈 · 목록 · 색) · Esc = 창 닫기
const n6 = (await saved())?.nodes.length;
const g6 = await rect(`[data-plan-full-on] .react-flow__pane`); await dbl(g6.x + g6.w - 200, g6.y + g6.h - 160);
await until(`!!document.querySelector('[data-plan-full-on] [data-plan-menu] [data-plan-add="el"]')`, 2000); await click(`[data-plan-full-on] [data-plan-add="el"]`); // 요소 ▸ 메모 (S2 U5)
await until(`!!document.querySelector('[data-plan-full-on] [data-plan-add-sub] [data-plan-add="memo"]')`, 2000);
const sub6 = await ev(`(() => { const s = document.querySelector('[data-plan-full-on] [data-plan-add-sub]').getBoundingClientRect(), m = document.querySelector('[data-plan-full-on] [data-plan-menu]').getBoundingClientRect(), w = document.querySelector('[data-plan-full-on]').getBoundingClientRect(); return s.right <= w.right && s.bottom <= w.bottom && s.right <= m.left && 'ok'; })()`); // D2: 오른쪽 아래 끝에서 연 옆 목록 = 왼쪽으로 펼침 · 위로 올림 (안 잘림)
await click(`[data-plan-full-on] [data-plan-add="memo"]`);
const memo6 = await until(`document.querySelector('[data-plan-full-on] [data-plan-memo]')?.dataset.planMemo`, 2000);
const new6 = await until(`(() => { const t = document.querySelector('[data-plan-full-on] [data-plan-memo-text]'); return t && t.value === '' && t.querySelector('.cm-content')?.getAttribute('contenteditable') === 'true' && t.contains(document.activeElement) && 'ok'; })()`, 2000); // 새 메모 = 빈칸 · 바로 고치기
await setVal(`[data-plan-full-on] [data-plan-memo-text]`, '이번 주는 할인 없음');
await ev(`document.activeElement?.blur(), true`); await sleep(200);
const ro6 = await until(`document.querySelector('[data-plan-full-on] [data-plan-memo-text] .cm-content')?.getAttribute('contenteditable') === 'false' && 'ok'`, 2000); // 고치기 끝 = 글 안 눌림
await ev(`(() => { const e = document.querySelector('[data-plan-full-on] .react-flow__node[data-id="${memo6}"]'), b = e.getBoundingClientRect(); e.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: b.left + 20, clientY: b.top + 20, button: 2 })); return true; })()`);
const dots6 = await until(`document.querySelectorAll('[data-cv-menu] [data-cv-color]').length`, 2000); await click(`[data-cv-menu] [data-cv-color="pink"]`);
await shot('n3_2_memo.png');
const p6 = await until(`(() => { const p = JSON.parse(localStorage.getItem('acora.planDrafts.v1') || '{}')['conv:${conv.id}']?.plan; return p?.memos?.length === 1 && p.memos[0].text === '이번 주는 할인 없음' && p.memos[0].color === 'pink' && p.memos[0].w === 220 && p.memos[0].h === 96 && p.nodes.length === ${n6} && 'ok'; })()`, 3000);
const m6 = await rect(`[data-plan-full-on] [data-plan-memo]`);
await mouse('mouseMoved', m6.cx, m6.cy, { button: 'none' }); await mouse('mousePressed', m6.cx, m6.cy, { clickCount: 1, buttons: 1 }); await mouse('mouseReleased', m6.cx, m6.cy, { clickCount: 1 }); await sleep(300);
const bar6 = await ev(`(() => { const n = document.querySelector('[data-plan-full-on] [data-plan-memo="${memo6}"]'), h = [...n.parentElement.querySelectorAll('.react-flow__resize-control')]; return !!n.querySelector('[data-plan-memo-edit]') + ':' + !!n.querySelector('[data-plan-memo-focus]') + ':' + (h.length >= 8 && h.every((x) => getComputedStyle(x).backgroundColor === 'rgba(0, 0, 0, 0)' && ['0px', ''].includes(getComputedStyle(x).borderTopWidth) || getComputedStyle(x).borderTopColor === 'rgba(0, 0, 0, 0)')); })()`);
for (const c of [1, 2]) { await mouse('mousePressed', m6.cx, m6.cy, { clickCount: c, buttons: 1 }); await mouse('mouseReleased', m6.cx, m6.cy, { clickCount: c }); }
const card6 = await until(`(() => { const c = document.querySelector('[data-plan-full-on] [data-plan-side="${memo6}"] [data-plan-memo-card]'); return c && [...c.querySelectorAll('[data-plan-memo-tools] > div > span > button[data-plan-memo-tool], [data-plan-memo-tools] > div > button[data-plan-memo-tool]')].map((b) => b.dataset.planMemoTool).join(','); })()`, 2000);
await click(`[data-plan-full-on] [data-plan-memo-tool="text"]`); await until(`!!document.querySelector('[data-plan-full-on] [data-plan-memo-cmd="h1"]')`, 2000);
await click(`[data-plan-full-on] [data-plan-memo-tool="size"]`); await until(`!!document.querySelector('[data-plan-full-on] [data-plan-memo-size="l"]')`, 2000); await click(`[data-plan-full-on] [data-plan-memo-size="l"]`);
const sz6 = await until(`(() => { const p = JSON.parse(localStorage.getItem('acora.planDrafts.v1') || '{}')['conv:${conv.id}']?.plan; return p?.memos?.[0]?.size === 'l' && document.querySelector('[data-plan-full-on] [data-plan-memo="${memo6}"]')?.dataset.size === 'l' && 'ok'; })()`, 3000);
await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
const esc6 = await until(`!document.querySelector('[data-plan-full-on] [data-plan-side]') && 'ok'`, 2000);
r.배경메모 = sub6 === 'ok' && !!memo6 && new6 === 'ok' && ro6 === 'ok' && dots6 === 6 && !!p6 && bar6 === 'true:true:true' && card6 === 'text,style,list,color' && sz6 === 'ok' && esc6 === 'ok';
if (!r.배경메모) console.log({ sub6, memo6, new6, ro6, dots6, p6, bar6, card6, sz6, esc6, memos: (await saved())?.memos });
// 6b. (시안 장면 9 #6) 메모 앞뒤: 메모가 2개 이상이면 우클릭 > 레이어 (맨 앞으로·앞으로·뒤로·맨 뒤로) → 저장 순서 = 쌓인 순서 (맨 앞 메모의 '맨 앞으로'는 막힘)
const g6b = await rect(`[data-plan-full-on] .react-flow__pane`); await dbl(g6b.x + g6b.w - 440, g6b.y + g6b.h - 160);
await until(`!!document.querySelector('[data-plan-full-on] [data-plan-menu] [data-plan-add="el"]')`, 2000); await click(`[data-plan-full-on] [data-plan-add="el"]`); // 요소 ▸ 메모 (S2 U5)
await until(`!!document.querySelector('[data-plan-full-on] [data-plan-add-sub] [data-plan-add="memo"]')`, 2000); await click(`[data-plan-full-on] [data-plan-add="memo"]`);
const memo6b = await until(`[...document.querySelectorAll('[data-plan-full-on] [data-plan-memo]')].map((e) => e.dataset.planMemo).find((id) => id !== ${JSON.stringify(memo6)})`, 2000);
await ev(`(() => { const e = document.querySelector('[data-plan-full-on] .react-flow__node[data-id="${memo6b}"]'), b = e.getBoundingClientRect(); e.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: b.left + 20, clientY: b.top + 20, button: 2 })); return true; })()`);
await until(`!!document.querySelector('[data-cv-menu] [data-cv-act="layer"]')`, 2000); await click(`[data-cv-menu] [data-cv-act="layer"]`);
const sub6b = await until(`(() => { const l = [...document.querySelectorAll('[data-cv-sub] [data-cv-act]')]; return l.length === 4 && l.map((b) => b.dataset.cvAct + (b.disabled ? '-' : '')).join(','); })()`, 2000);
await click(`[data-cv-sub] [data-cv-act="layer-bottom"]`);
const ord6b = await until(`(() => { const p = JSON.parse(localStorage.getItem('acora.planDrafts.v1') || '{}')['conv:${conv.id}']?.plan; return p?.memos?.length === 2 && p.memos.map((m) => m.id).join() === '${memo6b},${memo6}' && 'ok'; })()`, 3000);
r.메모_레이어 = sub6b === 'layer-top-,layer-up-,layer-down,layer-bottom' && ord6b === 'ok';
if (!r.메모_레이어) console.log({ memo6b, sub6b, ord6b });
// 6c. (A8 · B8 · D6, 시안 909·1053) 메모 우클릭 = 색 점 · 복제 · 레이어 ▸ · 고정 · 지우기 → 고정 = 왼쪽 위 Pin · 저장 memos[].pinned · 다른 메모 고정 = 앞 것 풂 (하나만)
const rc6 = (id) => ev(`(() => { const e = document.querySelector('[data-plan-full-on] .react-flow__node[data-id="${id}"]'), b = e.getBoundingClientRect(); e.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: b.left + 20, clientY: b.top + 20, button: 2 })); return true; })()`);
const memoPins = `(JSON.parse(localStorage.getItem('acora.planDrafts.v1') || '{}')['conv:${conv.id}']?.plan?.memos || []).filter((m) => m.pinned).map((m) => m.id).join()`;
await rc6(memo6b);
const acts6c = await until(`[...document.querySelectorAll('[data-cv-menu] [data-cv-act]')].map((b) => b.dataset.cvAct).join(',')`, 2000);
await click(`[data-cv-menu] [data-cv-act="pin"]`);
const p6c = await until(`!!document.querySelector('[data-plan-full-on] [data-plan-memo="${memo6b}"] [data-plan-pin]') && ${memoPins}`, 3000);
await rc6(memo6); await until(`!!document.querySelector('[data-cv-menu] [data-cv-act="pin"]')`, 2000); await click(`[data-cv-menu] [data-cv-act="pin"]`);
const q6c = await until(`document.querySelectorAll('[data-plan-full-on] [data-plan-pin]').length === 1 && !!document.querySelector('[data-plan-full-on] [data-plan-memo="${memo6}"] [data-plan-pin]') && ${memoPins} === '${memo6}' && 'ok'`, 3000);
r.메모_고정 = acts6c === 'dup,layer,pin,del' && p6c === memo6b && q6c === 'ok';
if (!r.메모_고정) console.log({ acts6c, p6c, q6c });

// 7. (N3) 시작 카드 빈칸 = 형식마다 입력 (날짜·하나 고르기·여럿 고르기·링크), 값은 글
await click(`[data-plan-full]`); await sleep(500);
const wf7 = { nodes: [{ id: 's', kind: 'start', items: [], pos: { x: 0, y: 0 } }, { id: 'n1', kind: 'step', name: '견적', pos: { x: 200, y: 0 }, items: [
  { type: 'blank', label: '납기', format: 'date', text: '' }, { type: 'blank', label: '할인', format: 'choice', options: ['0%', '5%'], text: '' }, { type: 'blank', label: '채널', format: 'multi', options: ['메일', '슬랙'], optional: true, text: '' }, { type: 'blank', label: '자료', format: 'link', optional: true, text: '' }, { type: 'query', text: '견적' }] }],
  edges: [{ from: ['s', 'out'], to: ['n1', 'in'] }] };
await fire('acora:test-msg', { convId: conv.id, msg: { id: 'WFS7', authorType: 'agent', author: 'AI', text: '', wfStart: { title: '견적', plan: wf7 }, createdAt: new Date(Date.now() + 120000).toISOString() } });
const C = `${pane} [data-msg="WFS7"]`;
const kinds7 = await until(`(() => { const l = [...document.querySelectorAll('${C} [data-blank-field]')]; return l.length === 4 && l.map((e) => e.dataset.blankField + (e.type ? '/' + e.type : '')).join(','); })()`, 5000);
await setVal(`${C} [data-wf-blank="n1.0"]`, '2026-12-31');
await click(`${C} [data-wf-blank="n1.1"] [data-blank-opt="5%"]`);
await click(`${C} [data-wf-blank="n1.2"] [data-blank-opt="메일"]`); await click(`${C} [data-wf-blank="n1.2"] [data-blank-opt="슬랙"]`);
const go7 = await until(`document.querySelector('${C} [data-wf-go]')?.disabled === false && [...document.querySelectorAll('${C} [aria-pressed="true"]')].map((b) => b.dataset.blankOpt).join()`, 2000);
await shot('n3_3_blanks.png');
r.빈칸_형식입력 = kinds7 === 'date/date,choice,multi,link/url' && go7 === '5%,메일,슬랙';
if (!r.빈칸_형식입력) console.log({ kinds7, go7 });

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
