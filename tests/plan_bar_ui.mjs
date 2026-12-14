// 대화 칩 줄 화면 시험 (S3 B-U3·U4 · A-U9~U11, 주인 12-14, CDP, headless Edge). 진짜 claude 없음: 글·계획은 시험 고리(acora:test-msg · acora:test-conv)로 넣음
// 실서버(4200)에 쓰지 말 것. tests/run.mjs가 띄운 시험 서버 + 시험 창에서 실행 (dist 서빙)
//   실행: node tests/run.mjs plan_bar_ui   (또는 BASE=… CDP_PORT=… UI_SECRET=… [SHOTS=docs/shots/plan] node tests/plan_bar_ui.mjs)
// 항목: 칩 줄 자리(머리 줄 아래 왼쪽 위) · 스크롤 따라 바뀜·없으면 없음 · 칩 누름 = 설명 창 · 지도 창 노드 옆 설명 창·Esc 순서 · 실행 메시지(말풍선·머리 칩·판단 한 줄) · AI 할 일 지도 · 병렬 · 다시 돌 차례·기다리는 중·깃발 카드 · 실행 선 · 실행 기록 줄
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
const rect = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, cx: b.left + b.width / 2, cy: b.top + b.height / 2 }; })()`);
const mouse = (type, x, y, extra = {}) => call('Input.dispatchMouseEvent', { type, x, y, button: 'none', ...extra });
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
const pane = `[data-pane="conv:${conv.id}"]`, bar = `${pane} [data-plan-bar]`, ed = `${pane} [data-plan-editor]`;
await until(`document.querySelector('${pane}')?.style.display === 'flex'`);
await sleep(600);

const B = (js) => `(() => { const b = document.querySelector('${bar}'); return b && (${js}); })()`;
const sc = `${pane} [data-k~=aw-msgs-scroll]`;
const scrollTo = async (sel, block = 'start') => { await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (e) e.scrollIntoView({ block: '${block}' }); return !!e; })()`); await sleep(400); };
const esc = async () => { await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); };
const dbl = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); return true; })()`);
const long = Array.from({ length: 60 }, (_, i) => `- 긴 답 줄 ${i + 1}`).join(String.fromCharCode(10));
const t0 = Date.now() - 600000, at = (s) => new Date(t0 + s * 1000).toISOString();
const S = (id, name, text, x) => ({ id, kind: 'step', name, items: [{ type: 'query', text }], pos: { x, y: 0 } });
const msg = (convId, m) => fire('acora:test-msg', { convId, msg: { author: ME, ...m } });
const openConv = async (id) => { await fire('mmp:open-conv', { id }); await until(`document.querySelector('[data-pane="conv:${id}"]')?.style.display === 'flex'`); await sleep(500); };

// 대화 (시간 순): 글 H1 + 긴 답 → workflow P1 (갈래: 맞음 Y·Z / 아님 N) 단계 A 글 + 긴 답 · 판단 글 → 글 H2(= AI 할 일 C1의 턴) + 긴 답
const P1 = { id: 'PLAN-p1', by: 'user', createdAt: at(10),
  nodes: [S('A', '조사', '시장 조사', 0), { id: 'B', kind: 'branch', name: '충분?', items: [{ type: 'query', text: '자료가 충분한가' }], pos: { x: 300, y: 0 } }, S('Y', '정리', '표로 정리', 600), S('N', '더 찾기', '자료 더 찾기', 600), S('Z', '보고', '보고서', 900)],
  edges: [{ from: ['A', 'out'], to: ['B', 'in'] }, { from: ['B', 'yes'], to: ['Y', 'in'] }, { from: ['B', 'no'], to: ['N', 'in'] }, { from: ['Y', 'out'], to: ['Z', 'in'] }] };
const C1 = { id: 'PLAN-c1', by: 'claude', turn: 'MSG-h2', createdAt: at(30), edges: [], nodes: [{ id: 't0', kind: 'step', name: '자료 찾기', items: [], status: 'completed' }, { id: 't1', kind: 'step', name: '정리', items: [], status: 'in_progress' }] };
await fire('acora:test-conv', { convId: conv.id, conv: { plans: [P1, C1] } });
await msg(conv.id, { id: 'MSG-h1', authorType: 'human', text: '첫 질문: 경쟁사 다섯 곳의 가격표를 모아서 비교해 줘', createdAt: at(0) });
await msg(conv.id, { id: 'MSG-a1', authorType: 'agent', author: 'AI', text: long, createdAt: at(1) });
await msg(conv.id, { id: 'ST-A', authorType: 'human', text: '[계획 1/4] 조사', planStep: { planId: P1.id, nodeId: 'A', n: 1, N: 4, name: '조사', items: [{ type: 'query', text: '시장 조사' }] }, createdAt: at(11) });
await msg(conv.id, { id: 'MSG-aA', authorType: 'agent', author: 'AI', text: long, createdAt: at(12) });
await msg(conv.id, { id: 'J0', authorType: 'human', text: '[계획 갈래 · 충분?] 조건: 자료가 충분한가', planJudge: { planId: P1.id, nodeId: 'B', name: '충분?' }, createdAt: at(13) });
await msg(conv.id, { id: 'J1', authorType: 'agent', author: 'AI', text: '맞음' + String.fromCharCode(10) + '자료가 충분합니다', planJudge: { planId: P1.id, nodeId: 'B', name: '충분?', choice: 'yes' }, createdAt: at(14) });
await msg(conv.id, { id: 'MSG-h2', authorType: 'human', text: '두 번째 질문', createdAt: at(30) });
await msg(conv.id, { id: 'MSG-a2', authorType: 'agent', author: 'AI', text: long, createdAt: at(31) });
await until(`!!document.querySelector('${pane} [data-msg="MSG-a2"]')`);

// 1. 칩 줄 = 머리 줄 바로 아래 왼쪽 위 · 화면에 보이는 workflow의 칩 (RunStrip: 갈래 = 지금 길 한 줄 + 다른 길 비침) · 옛 프롬프트 n/N·목록·접기 없음
await scrollTo(`${pane} [data-plan-msg="ST-A"]`);
const s1 = await until(B(`b.dataset.plan === '${P1.id}' && (() => { const nav = document.querySelector('${pane} [data-nav-row]').getBoundingClientRect(), box = document.querySelector('${pane} [data-chat]').getBoundingClientRect(), r = b.getBoundingClientRect();
  return { chips: [...b.querySelectorAll('[data-strip-node]')].map((c) => c.dataset.stripNode).join(','), ghost: b.querySelectorAll('[data-strip-ghost]').length, top: Math.round(r.top - nav.bottom), left: Math.round(r.left - box.left), n: document.querySelectorAll('${pane} [data-plan-bar]').length,
    old: !!document.querySelector('${pane} [data-plan-pos], ${pane} [data-prompt-list], ${pane} [data-plan-fold], ${pane} [data-plan-import], ${pane} [data-plan-stop], ${pane} [data-plan-clock]') }; })()`));
await shot('bar_1_strip.png');
r.칩줄_머리아래_보이는workflow = s1?.chips === 'A,B,Y,Z' && s1.ghost === 1 && s1.top >= -1 && s1.top <= 2 && s1.left >= 8 && s1.left <= 16 && s1.n === 1 && !s1.old;
if (!r.칩줄_머리아래_보이는workflow) console.log({ s1 });

// 2. 스크롤 따라 바뀜: 맨 아래 = AI 할 일(H2 턴)만 · 맨 위(글 H1만) = 칩 줄 없음
await ev(`(() => { const s = document.querySelector('${sc}'); s.scrollTop = s.scrollHeight; })(), true`); await sleep(500);
const s2a = await until(`(() => { const l = [...document.querySelectorAll('${pane} [data-plan-bar]')]; return l.length === 1 && l[0].dataset.by === 'claude' && l[0].dataset.plan; })()`, 3000);
await ev(`document.querySelector('${sc}').scrollTop = 0, true`); await sleep(500);
const s2b = await until(`!document.querySelector('${pane} [data-plan-bar]') && getComputedStyle(document.querySelector('${pane} [data-plan-strip] > div')).opacity === '0'`, 3000);
r.칩줄_스크롤따라_없으면없음 = s2a === C1.id && !!s2b;
if (!r.칩줄_스크롤따라_없으면없음) console.log({ s2a, s2b });

// 3. 칩 누름 = 그 단계 설명 창(보기 전용)이 칩 바로 아래 · 같은 칩 다시 누름 = 닫힘 · Esc = 닫힘 · 결과로 이동·보충 내용 없음
await scrollTo(`${pane} [data-plan-msg="ST-A"]`);
await until(B(`b.dataset.plan === '${P1.id}'`));
await click(`${bar} [data-strip-node="A"]`);
const p3 = await until(`(() => { const p = document.querySelector('[data-plan-pop="A"]'), c = document.querySelector('${bar} [data-strip-node="A"]'); if (!p || !c) return null; const a = p.getBoundingClientRect(), k = c.getBoundingClientRect();
  return { below: a.top >= k.bottom && a.top - k.bottom < 16, left: Math.abs(a.left - k.left) < 2, text: p.textContent, ro: !p.querySelector('[data-plan-item-del], [data-plan-item-add]'), w: Math.round(a.width), exp: c.getAttribute('aria-expanded'), old: !!p.querySelector('[data-plan-jump], [data-plan-supp]') }; })()`, 3000);
await shot('bar_3_pop.png');
await click(`${bar} [data-strip-node="A"]`);
const p3b = await until(`!document.querySelector('[data-plan-pop]')`, 2000);
await click(`${bar} [data-strip-node="B"]`);
const p3c = await until(`document.querySelector('[data-plan-pop="B"]')?.textContent`, 2000);
await esc();
const p3d = await until(`!document.querySelector('[data-plan-pop]')`, 2000);
r.칩누름_설명창_칩아래_보기전용 = !!p3 && p3.below && p3.left && /시장 조사/.test(p3.text) && p3.ro && p3.w === 360 && p3.exp === 'true' && !p3.old && !!p3b && /자료가 충분한가/.test(p3c || '') && !!p3d;
if (!r.칩누름_설명창_칩아래_보기전용) console.log({ p3, p3b, p3c, p3d });

// 4. 지도 창 = 칩 줄 앞 아이콘 → 칩 줄 바로 아래 · 노드 두 번 누름 = 창 바로 옆 설명 창 상자(360, 같은 높이) · Esc = 설명 창 먼저, 다음 창
const W1 = `${pane} [data-plan-win="${P1.id}"]`;
await click(`${bar} [data-plan-win-btn]`);
const w4 = await until(`(() => { const w = document.querySelector('${W1}'), b = document.querySelector('${bar}'); if (!w?.querySelector('[data-plan-node="B"]')) return null; return { below: w.getBoundingClientRect().top >= b.getBoundingClientRect().bottom, exp: b.querySelector('[data-plan-win-btn]').getAttribute('aria-expanded'), ro: w.querySelector('[data-flow]').hasAttribute('data-ro') }; })()`, 4000);
await dbl(`${W1} .react-flow__node[data-id="B"]`);
const n4 = await until(`(() => { const w = document.querySelector('${W1}').getBoundingClientRect(), n = document.querySelector('${pane} [data-plan-win-node="B"]'); if (!n) return null; const r = n.getBoundingClientRect();
  return { side: r.left >= w.right && r.left - w.right <= 16, w: Math.round(r.width), sameH: Math.abs(r.height - w.height) < 1, top: Math.abs(r.top - w.top) < 1, text: n.textContent, inside: !!document.querySelector('${W1} [data-k~=pl-side] [data-plan-card]') }; })()`, 3000);
await shot('bar_4_win_node.png');
await esc(); const e4a = await until(`!document.querySelector('${pane} [data-plan-win-node]') && !!document.querySelector('${W1}') && 'ok'`, 2000);
await esc(); const e4b = await until(`!document.querySelector('${W1}') && 'ok'`, 2000);
r.지도창_노드옆설명창_Esc순서 = !!w4 && w4.below && w4.exp === 'true' && w4.ro && !!n4 && n4.side && n4.w === 360 && n4.sameH && n4.top && /자료가 충분한가/.test(n4.text) && !n4.inside && e4a === 'ok' && e4b === 'ok';
if (!r.지도창_노드옆설명창_Esc순서) console.log({ w4, n4, e4a, e4b });

// 5. 실행 메시지: 첫 글 위 = 보낸 workflow 말풍선 [아이콘 · 이름 + 칩 줄] (누르면 같은 지도 창) · 단계 = 머리 칩 (누르면 바로 아래 설명 창) · 갈래 판단 = 한 줄 (요청 글 숨김) · n/N 없음
const m5 = await ev(`(() => { const row = document.querySelector('${pane} [data-plan-msg="ST-A"]'), f = row?.querySelector('[data-plan-flow]'), h = row?.querySelector('[data-plan-head="A"]'), j = document.querySelector('${pane} [data-plan-judge="B"]');
  return row && { flow: !!f && f.textContent.includes('조사') && f.querySelectorAll('[data-strip-node]').length === 4, right: f && f.getBoundingClientRect().right > row.getBoundingClientRect().right - 2, head: h?.textContent, noN: !/1\\/4/.test(row.textContent), noItems: !row.textContent.includes('시장 조사'),
    judge: j?.querySelector('summary').textContent, jOpen: j?.querySelector('details').open, jHidden: !document.querySelector('${pane} [data-plan-msg="J0"]'), oneFlow: document.querySelectorAll('${pane} [data-plan-flow]').length }; })()`);
await click(`${pane} [data-plan-head="A"]`);
const m5p = await until(`(() => { const p = document.querySelector('[data-plan-pop="A"]'), h = document.querySelector('${pane} [data-plan-head="A"]'); return p && h && { below: p.getBoundingClientRect().top >= h.getBoundingClientRect().bottom, text: p.textContent }; })()`, 2000);
await esc(); await until(`!document.querySelector('[data-plan-pop]')`, 2000);
await click(`${pane} [data-plan-flow]`);
const m5w = await until(`!!document.querySelector('${W1}') && 'ok'`, 3000);
await shot('bar_5_run_msgs.png');
await esc(); await until(`!document.querySelector('${W1}')`, 2000);
r.실행메시지_말풍선_머리칩_판단한줄 = !!m5 && m5.flow && m5.right && m5.head === '조사' && m5.noN && m5.noItems && m5.judge === '충분?맞음· 맞음' && m5.jOpen === false && m5.jHidden && m5.oneFlow === 1 && m5p?.below && /시장 조사/.test(m5p.text) && m5w === 'ok';
if (!r.실행메시지_말풍선_머리칩_판단한줄) console.log({ m5, m5p, m5w });

// 6. AI 할 일 지도 창 = 시작점 AI 표시 + 할 일 상태 · 목록 보기에도 지도(창 너비 따라) · 크기 손잡이 = 목록 위 · Esc = 전체 화면 팝업만 → 다시 Esc = 창
await ev(`(() => { const s = document.querySelector('${sc}'); s.scrollTop = s.scrollHeight; })(), true`); await sleep(500);
const CB = `${pane} [data-plan-bar][data-by="claude"]`, W6 = `${pane} [data-plan-win="${C1.id}"]`;
const c6 = await until(`(() => { const b = document.querySelector('${CB}'); return b && { st: [...b.querySelectorAll('[data-strip-node]')].map((c) => c.dataset.st).join(','), nums: [...b.querySelectorAll('[data-strip-node]')].map((c) => c.textContent).join(','), icon: b.querySelector('[data-plan-win-btn]').getAttribute('aria-label') }; })()`, 3000);
await click(`${CB} [data-plan-win-btn]`);
const w6 = await until(`(() => { const w = document.querySelector('${W6}'); if (!w?.querySelector('[data-plan-node="t1"]')) return null; return { ai: !!w.querySelector('[data-plan-start-ai]'), st: ['t0', 't1'].map((id) => w.querySelector('[data-plan-node="' + id + '"]').dataset.st).join(','), done: !!w.querySelector('[data-plan-node="t0"] [data-plan-done]') }; })()`, 4000);
await click(`${W6} [data-plan-view="list"]`);
const l6 = await until(`(() => { const w = document.querySelector('${W6}'); if (!w?.querySelector('[data-plan-list]')) return null; const m = w.querySelector('[data-plan-map]'), h = w.querySelector('[data-resize="b"]').getBoundingClientRect();
  return { map: m ? Math.round(m.getBoundingClientRect().width) : 0, ed: Math.round(w.querySelector('[data-flow]').getBoundingClientRect().width), top: document.elementFromPoint(h.left + h.width / 2, h.top + h.height / 2)?.dataset.resize }; })()`, 3000);
const h0 = (await rect(W6)).h, hb = await rect(`${W6} [data-resize="b"]`);
await mouse('mouseMoved', hb.cx, hb.cy); await mouse('mousePressed', hb.cx, hb.cy, { button: 'left', buttons: 1, clickCount: 1 });
for (let i = 1; i <= 5; i++) await mouse('mouseMoved', hb.cx, hb.cy + i * 12, { button: 'left', buttons: 1 });
await mouse('mouseReleased', hb.cx, hb.cy + 60, { button: 'left', clickCount: 1 }); await sleep(200);
const h1 = (await rect(W6)).h;
await click(`${W6} [data-plan-view="canvas"]`); await sleep(300);
await click(`${W6} [data-plan-full]`);
const f6 = await until(`!!document.querySelector('${W6} [data-plan-full-on]') && 'ok'`, 3000);
await esc(); const e1 = await until(`!document.querySelector('[data-plan-full-on]') && !!document.querySelector('${W6}') && 'ok'`, 3000);
await esc(); const e2 = await until(`!document.querySelector('${W6}') && 'ok'`, 3000);
r.AI할일_지도창_목록_크기_전체화면 = c6?.st === 'done,cur' && c6.nums === '1,2' && c6.icon === 'AI 할 일' && w6?.ai && w6.st === 'done,cur' && w6.done
  && l6?.map === Math.round(Math.min(200, Math.max(96, l6.ed * 0.24))) && l6.top === 'b' && Math.abs(h1 - h0 - 60) <= 2 && f6 === 'ok' && e1 === 'ok' && e2 === 'ok';
if (!r.AI할일_지도창_목록_크기_전체화면) console.log({ c6, w6, l6, h0, h1, f6, e1, e2 });

// 7. (S2 U2) 실행 중 지도 창: 지금 노드로 들어가는 선 = 진한 흐르는 점선 · 아직 간 적 없는 길 = 흐린 점선 · 아직 노드 = 45%
await fire('acora:test-conv', { convId: conv.id, conv: { plans: [P1, C1], run: { planId: P1.id, at: 'B', done: [{ nodeId: 'A' }], status: 'running' } } });
await scrollTo(`${pane} [data-plan-msg="ST-A"]`);
await until(B(`b.dataset.plan === '${P1.id}' && b.dataset.status === 'running'`));
await click(`${bar} [data-plan-win-btn]`);
const run9 = await until(`(() => { const w = document.querySelector('${W1}'), e = (id) => w?.querySelector('.react-flow__edge[data-testid="rf__edge-' + id + '"] .react-flow__edge-path'); if (!e('e-A.out-B') || !e('e-B.yes-Y')) return null;
  const f = e('e-A.out-B'), d = e('e-B.yes-Y'); return { flow: f.hasAttribute('data-flow-on') && f.classList.contains('edge-flow') && getComputedStyle(f).strokeDasharray.startsWith('6'), dim: d.hasAttribute('data-dim') && getComputedStyle(d).strokeDasharray.startsWith('4'),
    wait: getComputedStyle(w.querySelector('[data-plan-node="Y"]')).opacity, st: w.querySelector('[data-plan-node="B"]').dataset.st }; })()`, 4000);
await esc(); await until(`!document.querySelector('${W1}') && 'ok'`, 3000);
r.지도창_실행선_흐름_흐림 = !!run9 && run9.flow && run9.dim && run9.wait === '0.45' && run9.st === 'cur';
if (!r.지도창_실행선_흐름_흐림) console.log({ run9 });

// 8. (12-07) 실행 기록 줄 → 그 실행 자리: 'mmp:open-conv' {id, planId} = 첫 실행 글로 스크롤 + 잠깐 테
await ev(`document.querySelector('${sc}').scrollTop = 0, true`); await sleep(300);
await fire('mmp:open-conv', { id: conv.id, planId: P1.id });
const j10 = await until(`!!document.querySelector('${pane} [data-plan-msg="ST-A"][data-hit]') && document.querySelector('${sc}').scrollTop > 0`, 3000);
r.실행기록_그자리로 = !!j10;
if (!r.실행기록_그자리로) console.log({ j10, dbg: await ev(`({ row: !!document.querySelector('${pane} [data-plan-msg="ST-A"]'), rows: [...document.querySelectorAll('${pane} [data-plan-id]')].map((e) => e.dataset.planMsg).join(), top: document.querySelector('${sc}').scrollTop, shown: document.querySelector('${pane}').style.display })`) });

// 9. 병렬 (한 단계에서 여럿으로) = 칩 같이 '지금' · 단계 글 = 묶음 태그 + 단계마다 머리 칩
const c7 = (await api('POST', '/api/convs', { as: ME })).conv, p7 = `[data-pane="conv:${c7.id}"]`, b7 = `${p7} [data-plan-bar]`;
await openConv(c7.id);
const E = (a, b) => ({ from: [a, 'out'], to: [b, 'in'] });
const P3 = { id: 'PLAN-p3', by: 'user', createdAt: at(50), nodes: [{ id: 's', kind: 'start', items: [], pos: { x: -120, y: 0 } }, S('G1', '먼저', '먼저', 0), S('G2', '가', '갈래 가', 300), S('G3', '나', '갈래 나', 300), S('G4', '합침', '합치기', 600)], edges: [E('s', 'G1'), E('G1', 'G2'), E('G1', 'G3'), E('G2', 'G4'), E('G3', 'G4')] };
await fire('acora:test-conv', { convId: c7.id, conv: { plans: [P3], run: { planId: 'PLAN-p3', at: 'G2', group: ['G2', 'G3'], done: [{ nodeId: 'G1' }], status: 'running' } } });
await msg(c7.id, { id: 'MSG-g', authorType: 'human', text: '[계획 병렬 2/3]', createdAt: at(51),
  planStep: { planId: 'PLAN-p3', nodeId: 'G2', n: 2, N: 3, name: '가 · 나', items: [], group: [{ nodeId: 'G2', name: '가', items: [{ type: 'query', text: '갈래 가' }] }, { nodeId: 'G3', name: '나', items: [{ type: 'query', text: '갈래 나' }] }] } });
const s7 = await until(`(() => { const b = document.querySelector('${b7}'), g = document.querySelector('${p7} [data-plan-group="G2 G3"]'); if (!b || !g) return null;
  return { st: [...b.querySelectorAll('[data-strip-node]')].map((c) => c.dataset.stripNode + ':' + (c.dataset.st || '')).join(','), heads: [...g.querySelectorAll('[data-plan-par] [data-plan-head]')].map((h) => h.textContent).join(','), spin: !!g.querySelector('[data-plan-head="G2"] .animate-spin') }; })()`);
await shot('bar_7_parallel.png');
r.병렬_칩지금_머리칩둘 = s7?.st === 's:done,G1:done,G2:cur,G4:wait' && s7.heads === '가,나' && s7.spin;
if (!r.병렬_칩지금_머리칩둘) console.log({ s7 });

// 10. (12-02 T6) 갈래 '아님 → 다시': run.again = [C, Q] → 칩 = 다시 돌 차례(again) · F 흐리지 않음(아직) · 기다리는 중(run.waiting) · (v6 U7e) 깃발 카드 = [계속] 하나
const c8 = (await api('POST', '/api/convs', { as: ME })).conv, p8 = `[data-pane="conv:${c8.id}"]`, b8 = `${p8} [data-plan-bar]`;
await openConv(c8.id);
const P10 = { id: 'PLAN-p10', by: 'user', createdAt: at(200), nodes: [{ id: 's', kind: 'start', items: [], pos: { x: -120, y: 0 } }, S('C', '팩트체크', '팩트체크', 0), { id: 'Q', kind: 'branch', name: '빈칸?', items: [{ type: 'query', text: '빈칸 있나' }], pos: { x: 300, y: 0 } }, S('E', '보충', '공백 보충', 600), S('F', '정리', '정리', 600)],
  edges: [{ from: ['s', 'out'], to: ['C', 'in'] }, { from: ['C', 'out'], to: ['Q', 'in'] }, { from: ['Q', 'no'], to: ['E', 'in'] }, { from: ['E', 'out'], to: ['C', 'in'] }, { from: ['Q', 'yes'], to: ['F', 'in'] }] };
await fire('acora:test-conv', { convId: c8.id, conv: { plans: [P10], run: { planId: P10.id, at: 'E', done: [{ nodeId: 'C' }, { nodeId: 'Q', choice: 'no' }], again: ['C', 'Q'], status: 'running', waiting: true } } });
await msg(c8.id, { id: 'ST-C', authorType: 'human', text: '[계획 1/3] 팩트체크', planStep: { planId: P10.id, nodeId: 'C', n: 1, N: 3, name: '팩트체크', items: [{ type: 'query', text: '팩트체크' }] }, createdAt: at(201) });
const s8 = await until(`(() => { const b = document.querySelector('${b8}'), st = (id) => b?.querySelector('[data-strip-node="' + id + '"]')?.dataset.st || ''; return b && st('C') && { C: st('C'), Q: st('Q'), F: st('F'), E: !!b.querySelector('[data-strip-ghost]'), wait: b.querySelector('[data-plan-waiting]')?.textContent, stop: !!document.querySelector('${p8} [data-stop]') }; })()`);
await fire('acora:test-conv', { convId: c8.id, conv: { plans: [P10], run: { planId: P10.id, at: 'Q', done: [{ nodeId: 'C' }], status: 'paused', paused: 'C' } } });
const pc8 = await until(`(() => { const c = document.querySelector('${p8} [data-plan-pause-card="C"]'), b = document.querySelector('${b8} [data-strip-node="C"]'); return c && b && { btns: [...c.querySelectorAll('button')].map((x) => x.textContent).join(','), note: !!c.querySelector('textarea'), chip: b.dataset.st }; })()`);
r.다시돌차례_기다리는중_깃발카드 = s8?.C === 'again' && s8.Q === 'again' && s8.F === '' && s8.wait === '기다리는 중' && pc8?.btns === '계속' && !pc8.note && pc8.chip === 'pause';
if (!r.다시돌차례_기다리는중_깃발카드) console.log({ s8, pc8 });

// 11. (B M13, 시안 Chat 381) 멈춘 답 = 글 아래 '멈춤' 한 줄 (서버 글 앞 '(중단됨)'은 안 보임)
await msg(c8.id, { id: 'MS8', authorType: 'agent', author: 'AI', text: '(중단됨) 부분 답', stopped: true, createdAt: at(202) });
const m11 = await until(`(() => { const m = document.querySelector('${p8} [data-msg="MS8"]'); return m?.querySelector('[data-msg-stopped]') && { line: m.querySelector('[data-msg-stopped]').textContent, mark: m.textContent.includes('(중단됨)'), body: m.textContent.includes('부분 답') }; })()`, 3000);
r.멈춤_한줄 = m11?.line === '멈춤' && !m11.mark && m11.body;
if (!r.멈춤_한줄) console.log({ m11 });

// 12. (S3 주인 Q2) workflow가 기다리는·확인 멈춘 동안도 입력칸 멈춤 단추 (턴 없이도) → 누르면 /plan/stop
const st12 = await ev(`!!document.querySelector('${p8} [data-stop]')`);
await ev(`(() => { window.__calls = []; const f = window.fetch; window.fetch = (u, o) => { window.__calls.push(String(u)); return f(u, o); }; return true; })()`);
await click(`${p8} [data-stop]`);
const call12 = await until(`window.__calls.some((u) => u.endsWith('/plan/stop')) && !window.__calls.some((u) => u.endsWith('/stop') && !u.endsWith('/plan/stop')) && 'ok'`, 3000);
r.기다림_멈춤_입력칸멈춤 = s8?.stop === true && st12 === true && call12 === 'ok';
if (!r.기다림_멈춤_입력칸멈춤) console.log({ s8, st12, call12, calls: await ev('window.__calls') });

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
