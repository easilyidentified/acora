// 질문 카드 화면 시험 (CDP, headless Edge, docs/specs/batch-night-2.md [다]). 진짜 claude 없이 시험 고리(acora:test-live approvals)로 질문 기록을 넣음
// 실서버(4200)에 쓰지 말 것. tests/run.mjs가 띄운 시험 서버 + 시험 창에서 실행 (dist 서빙)
//   실행: BASE=http://localhost:4315 CDP_PORT=9338 UI_SECRET=… [SHOTS=docs/shots/question] node tests/question_ui.mjs
// 항목: 대화 화면에 질문 카드(보기 버튼·직접 입력·보내기, 모서리 12) · 고르기 전 보내기 막힘 → 단일 고르기·여러 개 고르기·직접 입력 → 보내기 켜짐 · 권장 보기 표시 · 답한 질문은 읽기 전용으로 남음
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
const fire = (name, detail) => ev(`window.dispatchEvent(new CustomEvent(${JSON.stringify(name)}, { detail: ${JSON.stringify(detail)} })), true`);
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)
const ME = '@나', r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });

const conv = (await api('POST', '/api/convs', { as: ME })).conv;
await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`);
await go(`${BASE}/?mode=agent`);
await fire('mmp:open-conv', { id: conv.id });
const pane = `[data-pane="conv:${conv.id}"]`;
await until(`document.querySelector('${pane}')?.style.display === 'flex'`);
await sleep(800);

const QS = [
  { question: '어떤 모양으로 만들까요?', header: '모양', multiSelect: false, options: [{ label: '표 (권장)', description: '행과 열' }, { label: '카드', description: '칸마다 카드' }] },
  { question: '넣을 항목은?', header: '항목', multiSelect: true, options: [{ label: '날짜', description: '' }, { label: '메모', description: '' }, { label: '금액', description: '' }] }];
const APV = { id: 'APV-q1', status: 'pending', tool: 'AskUserQuestion', what: QS[0].question, questions: QS, convId: conv.id, createdAt: new Date().toISOString() };
await fire('acora:test-live', { convId: conv.id, approvals: [APV] });

// 1. 질문 카드: 질문 2개 · 보기 버튼(+직접 입력) · 보내기(처음엔 막힘) · 권장 보기 표시 · 모서리 12 · 승인 카드 아님
const card = await until(`(() => { const c = document.querySelector('${pane} .qc[data-question="APV-q1"]'); if (!c) return null;
  const qs = [...c.querySelectorAll('.qc-q')]; return { n: qs.length, opts: qs.map((q) => [...q.querySelectorAll('[data-qc-opt]')].map((b) => b.textContent + (b.dataset.rec === '1' ? '*' : '')).join('|')),
    custom: qs.every((q) => !!q.querySelector('[data-qc-custom-btn]')), send: c.querySelector('[data-qc-send]')?.disabled, radius: getComputedStyle(c).borderRadius, optR: getComputedStyle(c.querySelector('[data-qc-opt]')).borderRadius,
    apv: !!document.querySelector('${pane} .apv[data-approval="APV-q1"]') }; })()`);
await shot('1_question_card.png');
r.질문카드_모양 = !!card && card.n === 2 && card.opts[0] === '표 (권장)*|카드' && card.opts[1] === '날짜*|메모|금액' && card.custom && card.send === true && card.radius === '12px' && card.optR === '8px' && !card.apv;
if (!r.질문카드_모양) console.log({ card });

// 2. 고르기: 첫 질문만 고르면 아직 막힘 → 둘째(여러 개) 두 개 + 직접 입력 → 켜짐
const q = (i, sel) => `${pane} .qc[data-question="APV-q1"] .qc-q:nth-of-type(${i}) ${sel}`;
await click(q(1, '[data-qc-opt]:nth-of-type(2)'));
const half = await ev(`document.querySelector('${pane} [data-qc-send]').disabled`);
await click(q(2, '[data-qc-opt]:nth-of-type(1)')); await click(q(2, '[data-qc-opt]:nth-of-type(3)'));
const multi = await ev(`[...document.querySelectorAll('${pane} .qc-q:nth-of-type(2) [data-qc-opt][aria-pressed="true"]')].map((b) => b.textContent).join(',')`);
await click(q(2, '[data-qc-custom-btn]'));
const hasIn = await until(`!!document.querySelector('${pane} [data-qc-custom]')`);
const ready = await ev(`!document.querySelector('${pane} [data-qc-send]').disabled`);
await shot('2_question_picked.png');
r.고르기_여러개_직접입력 = half === true && multi === '날짜,금액' && !!hasIn && ready === true;
if (!r.고르기_여러개_직접입력) console.log({ half, multi, hasIn, ready });

// 3. 답한 질문: 읽기 전용으로 남음 (보기·보내기 없음, 고른 답 표시)
await fire('acora:test-live', { convId: conv.id, approvals: [{ ...APV, status: 'answered', answers: { [QS[0].question]: '카드', [QS[1].question]: '날짜, 금액' } }] });
const done = await until(`(() => { const c = document.querySelector('${pane} .qc[data-qc-done][data-question="APV-q1"]'); return c && { ans: [...c.querySelectorAll('[data-qc-answer]')].map((e) => e.textContent), inputs: c.querySelectorAll('button,input').length }; })()`);
await shot('3_question_done.png');
r.답한_질문_남음 = !!done && done.ans.join('/') === '카드/날짜, 금액' && done.inputs === 0;
if (!r.답한_질문_남음) console.log({ done });

// 4. 앱 도구 ask_user(P2)가 만든 기록 (tool만 다름, 기록 모양은 caps_api A2) = 같은 질문 카드
await fire('acora:test-live', { convId: conv.id, approvals: [{ ...APV, id: 'APV-q2', tool: 'mcp__acora__ask_user' }] });
const card2 = await until(`(() => { const c = document.querySelector('${pane} .qc[data-question="APV-q2"]'); if (!c) return null;
  const qs = [...c.querySelectorAll('.qc-q')]; return { n: qs.length, opts: qs.map((q) => [...q.querySelectorAll('[data-qc-opt]')].map((b) => b.textContent + (b.dataset.rec === '1' ? '*' : '')).join('|')),
    send: c.querySelector('[data-qc-send]')?.disabled, apv: !!document.querySelector('${pane} .apv[data-approval="APV-q2"]') }; })()`);
await shot('4_ask_user_card.png');
r.ask_user_같은_카드 = !!card2 && card2.n === 2 && card2.opts[0] === '표 (권장)*|카드' && card2.opts[1] === '날짜*|메모|금액' && card2.send === true && !card2.apv;
if (!r.ask_user_같은_카드) console.log({ card2 });

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
