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
await call('Emulation.setFocusEmulationEnabled', { enabled: true }); // 창에 초점이 없어도 focus·blur가 실제처럼 (md 글 칸: 칸에서 나가면 고친 값을 씀)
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
const card = await until(`(() => { const c = document.querySelector('${pane} [data-k~=qc][data-question="APV-q1"]'); if (!c) return null;
  const qs = [...c.querySelectorAll('[data-k~=qc-q]')]; return { n: qs.length, opts: qs.map((q) => [...q.querySelectorAll('[data-qc-opt]')].map((b) => b.textContent + (b.dataset.rec === '1' ? '*' : '')).join('|')),
    custom: qs.every((q) => !!q.querySelector('[data-qc-custom-btn]')), send: c.querySelector('[data-qc-send]')?.disabled, radius: getComputedStyle(c).borderRadius, optR: getComputedStyle(c.querySelector('[data-qc-opt]')).borderRadius,
    apv: !!document.querySelector('${pane} [data-k~=apv][data-approval="APV-q1"]') }; })()`);
await shot('1_question_card.png');
r.질문카드_모양 = !!card && card.n === 2 && card.opts[0] === '표 (권장)*|카드' && card.opts[1] === '날짜*|메모|금액' && card.custom && card.send === true && card.radius === '18px' && parseFloat(card.optR) >= 18 && !card.apv; // 12-13 T4: 시안 Ask 카드(rounded-2xl) · 보기 = 알약
if (!r.질문카드_모양) console.log({ card });

// 2. 고르기: 첫 질문만 고르면 아직 막힘 → 둘째(여러 개) 두 개 + 직접 입력 → 켜짐
const q = (i, sel) => `${pane} [data-k~=qc][data-question="APV-q1"] [data-k~=qc-q]:nth-of-type(${i}) ${sel}`;
await click(q(1, '[data-qc-opt]:nth-of-type(2)'));
const half = await ev(`document.querySelector('${pane} [data-qc-send]').disabled`);
await click(q(2, '[data-qc-opt]:nth-of-type(1)')); await click(q(2, '[data-qc-opt]:nth-of-type(3)'));
const multi = await ev(`[...document.querySelectorAll('${pane} [data-k~=qc-q]:nth-of-type(2) [data-qc-opt][aria-pressed="true"]')].map((b) => b.textContent).join(',')`);
await click(q(2, '[data-qc-custom-btn]'));
const hasIn = await until(`!!document.querySelector('${pane} [data-qc-custom]')`);
const ready = await ev(`!document.querySelector('${pane} [data-qc-send]').disabled`);
await shot('2_question_picked.png');
r.고르기_여러개_직접입력 = half === true && multi === '날짜,금액' && !!hasIn && ready === true;
if (!r.고르기_여러개_직접입력) console.log({ half, multi, hasIn, ready });

// 3. 답한 질문: 읽기 전용으로 남음 (보기·보내기 없음, 고른 답 표시)
await fire('acora:test-live', { convId: conv.id, approvals: [{ ...APV, status: 'answered', answers: { [QS[0].question]: '카드', [QS[1].question]: '날짜, 금액' } }] });
const done = await until(`(() => { const c = document.querySelector('${pane} [data-k~=qc][data-qc-done][data-question="APV-q1"]'); return c && { ans: [...c.querySelectorAll('[data-qc-answer]')].map((e) => e.textContent), inputs: c.querySelectorAll('button,input').length }; })()`);
await shot('3_question_done.png');
r.답한_질문_남음 = !!done && done.ans.join('/') === '카드/날짜, 금액' && done.inputs === 0;
if (!r.답한_질문_남음) console.log({ done });

// 4. 앱 도구 ask_user(P2)가 만든 기록 (tool만 다름, 기록 모양은 caps_api A2) = 같은 질문 카드
await fire('acora:test-live', { convId: conv.id, approvals: [{ ...APV, id: 'APV-q2', tool: 'mcp__acora__ask_user' }] });
const card2 = await until(`(() => { const c = document.querySelector('${pane} [data-k~=qc][data-question="APV-q2"]'); if (!c) return null;
  const qs = [...c.querySelectorAll('[data-k~=qc-q]')]; return { n: qs.length, opts: qs.map((q) => [...q.querySelectorAll('[data-qc-opt]')].map((b) => b.textContent + (b.dataset.rec === '1' ? '*' : '')).join('|')),
    send: c.querySelector('[data-qc-send]')?.disabled, apv: !!document.querySelector('${pane} [data-k~=apv][data-approval="APV-q2"]') }; })()`);
await shot('4_ask_user_card.png');
r.ask_user_같은_카드 = !!card2 && card2.n === 2 && card2.opts[0] === '표 (권장)*|카드' && card2.opts[1] === '날짜*|메모|금액' && card2.send === true && !card2.apv;
if (!r.ask_user_같은_카드) console.log({ card2 });

// 5. (v6 U7a) 양식 질문 (a.form): 머리(단계 이름) · 제목 · 칸(생성형 UI 양식과 같은 칸) · [보내기]. 긴 글 = md 글 칸 (표는 표, 칸을 그 자리에서 고침, + 줄 더하기, 글 조각 = 원문)
const MD0 = ['매출은 연결 기준.', '', '| 회사 | 매출 |', '|---|---|', '| 아모레 |  |'].join('\n');
const FORM = { header: 'ACH ① 경쟁 가설 세우기', title: '채울 표를 붙여 주세요', fields: [
  { key: 'tbl', label: '채울 표와 설명', type: 'long', value: MD0 }, { key: 'memo', label: '메모', type: 'long' },
  { key: 'goal', label: '이 표로 할 일', type: 'text', value: '비교' }, { key: 'kind', label: '종류', type: 'choice', options: ['남성', '여성'] }, { key: 'ok', label: '출처 포함', type: 'check' }] };
const FQ = { id: 'APV-f1', status: 'pending', tool: 'mcp__acora__ask_user', what: FORM.title, form: FORM, convId: conv.id, createdAt: new Date().toISOString() };
await fire('acora:test-live', { convId: conv.id, approvals: [FQ] });
const F = `${pane} [data-k~=qc][data-question="APV-f1"]`;
const fc = await until(`(() => { const c = document.querySelector('${F}'); if (!c || !c.querySelector('[data-md-field] table')) return null;
  return { form: c.hasAttribute('data-qc-form'), head: c.querySelector('[data-k~=qc-hd]')?.textContent, title: c.querySelector('[data-k~=qc-t]')?.textContent, labels: [...c.querySelectorAll('[data-k~=gu-field-l]')].map((e) => e.textContent).join('|'),
    th: [...c.querySelectorAll('[data-md-field] th')].map((e) => e.textContent).join('|'), whole: !!c.querySelectorAll('[data-md-field]')[1]?.querySelector('textarea[data-k~=md-whole]'), apv: !!document.querySelector('${pane} [data-k~=apv][data-approval="APV-f1"]') }; })()`, 12000);
await shot('5_form_question.png');
r.양식질문_모양 = fc?.form && fc.head === FORM.header && fc.title === FORM.title && fc.labels === '채울 표와 설명|메모|이 표로 할 일' && fc.th === '회사|매출' && fc.whole && !fc.apv;
if (!r.양식질문_모양) console.log({ fc });

// 6. md 글 칸: 빈 표 칸 누름 → 그 칸 원문 입력 → 값 = md 표 · [+] = 새 줄 (첫 칸 바로 고침) · 글 조각 누름 → 그 조각 원문 · 빈 칸 = 글 칸
const T = `${F} [data-md-field]`;
const setIn = (sel, v) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; const P = e instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(P.prototype, 'value').set.call(e, ${JSON.stringify(v)}); e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
await click(`${T} td[data-md-col="1"]`);
const cellIn = await until(`document.querySelector('${T} [data-md-cell-in]')?.value === ''`, 3000);
await setIn(`${T} [data-md-cell-in]`, '3조 | 연결');
await ev(`document.querySelector('${T} [data-md-cell-in]').blur(), true`);
await click(`${T} [data-md-addrow]`);
const rowIn = await until(`document.activeElement?.hasAttribute('data-md-cell-in') && document.querySelectorAll('${T} tbody tr').length === 2`, 3000);
await setIn(`${T} [data-md-cell-in]`, 'LG생활건강');
await ev(`document.querySelector('${T} [data-md-cell-in]').blur(), true`);
await click(`${T} p[data-md-s]`);
const blockSrc = await until(`document.querySelector('${T} textarea[data-md-src]')?.value`, 3000);
await setIn(`${T} textarea[data-md-src]`, '매출은 **2025** 연결 기준.');
await ev(`document.querySelector('${T} textarea[data-md-src]').blur(), true`);
await ev(`(() => { const t = [...document.querySelectorAll('${F} [data-md-field]')][1].querySelector('textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, '- 출처는 사업보고서'); t.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const view6 = await until(`(() => { const f = document.querySelectorAll('${F} [data-md-field]')[0]; return f && !f.querySelector('textarea') && { cells: [...f.querySelectorAll('tbody td')].map((e) => e.textContent).join(' / '), strong: f.querySelector('p strong')?.textContent }; })()`, 3000);
await shot('6_md_field.png');
// 고르기·체크 (생성형 UI 칸 그대로) → [보내기]: 답 = {칸 key: 값} (보내는 길은 가로채서 봄)
await ev(`(() => { const b = [...document.querySelectorAll('${F} .a2ui-chip')].find((x) => x.textContent.trim() === '여성'); b?.click(); return !!b; })()`);
await ev(`(() => { const i = document.querySelector('${F} .a2ui-checkbox input'); i?.click(); return !!i; })()`);
await ev(`window.__qcSent = null; if (!window.__qcF0) { window.__qcF0 = window.fetch; window.fetch = (u, o) => { if (String(u).includes('/api/approvals/APV-f1/answer')) { window.__qcSent = JSON.parse(o.body); return Promise.resolve(new Response('{"ok":true}', { status: 200, headers: { 'Content-Type': 'application/json' } })); } return window.__qcF0(u, o); }; } true`);
await sleep(300);
await ev(`(() => { const b = [...document.querySelectorAll('${F} button')].find((x) => x.textContent.trim() === '보내기'); b?.click(); return !!b; })()`);
const sent = await until(`window.__qcSent`, 4000);
const A = sent?.answers || {};
const TBL = ['매출은 **2025** 연결 기준.', '', '| 회사 | 매출 |', '|---|---|', '| 아모레 | 3조 \\| 연결 |', '| LG생활건강 |  |'].join('\n');
r.md칸_표칸고침_줄더하기 = !!cellIn && !!rowIn && blockSrc === '매출은 연결 기준.' && view6?.cells === '아모레 / 3조 | 연결 / LG생활건강 / ' && view6.strong === '2025' && A.tbl === TBL && A.memo === '- 출처는 사업보고서';
if (!r.md칸_표칸고침_줄더하기) console.log({ cellIn, rowIn, blockSrc, view6, tbl: JSON.stringify(A.tbl), want: JSON.stringify(TBL), memo: A.memo });
r.양식_답 = A.goal === '비교' && A.kind === '여성' && A.ok === true && sent?.as === ME;
if (!r.양식_답) console.log({ sent });

// 7. 끝난 양식 질문: 칸 이름 → 값 (읽기 전용, 대화를 다시 열어도 남음)
await fire('acora:test-live', { convId: conv.id, approvals: [{ ...FQ, status: 'answered', answers: A }] });
const fd = await until(`(() => { const c = document.querySelector('${pane} [data-k~=qc][data-qc-done][data-question="APV-f1"]'); return c && { rows: [...c.querySelectorAll('[data-qc-answer]')].map((e) => e.querySelector('b').textContent + '=' + e.querySelector('span').textContent), inputs: c.querySelectorAll('button,input,textarea').length }; })()`);
await shot('7_form_done.png');
r.끝난_양식카드 = !!fd && fd.rows.length === 5 && fd.rows[2] === '이 표로 할 일=비교' && fd.rows[3] === '종류=여성' && fd.rows[4] === '출처 포함=예' && fd.rows[0].startsWith('채울 표와 설명=매출은') && fd.inputs === 0;
if (!r.끝난_양식카드) console.log({ fd });

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
