// 프롬프트 bar 화면 시험 (11-24 D·E·G, CDP, headless Edge). 진짜 claude 없음: 글·계획은 시험 고리(acora:test-msg · acora:test-conv)로 넣음
// 실서버(4200)에 쓰지 말 것. tests/run.mjs가 띄운 시험 서버 + 시험 창에서 실행 (dist 서빙)
//   실행: node tests/run.mjs plan_bar_ui   (또는 BASE=… CDP_PORT=… UI_SECRET=… [SHOTS=docs/shots/plan] node tests/plan_bar_ui.mjs)
// 항목: 기다리는 중·보충 내용(v5 S2·S6) · 접기(v5 S5 손잡이 탭) · 프롬프트 n/N (글 + 계획) · 위·아래 · 갈래 아님 줄(아래 줄, 위쪽만 비침) · 칩에 올리면 팝오버 · 휠 한 칸 = 한 줄 · 목록 펼침 → 고르면 그 글로 이동 · 가져오기 → 편집기 (열린 편집기도 바뀜)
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

// 시간 순: 글 H1 → 계획 P1(갈래: 맞음 Y·Z / 아님 N) → AI 할 일 C1 → 글 H2
const t0 = Date.now() - 600000, at = (s) => new Date(t0 + s * 1000).toISOString();
const S = (id, name, text, x) => ({ id, kind: 'step', name, items: [{ type: 'query', text }], pos: { x, y: 0 } });
const P1 = { id: 'PLAN-p1', by: 'user', createdAt: at(10),
  nodes: [S('A', '조사', '시장 조사', 0), { id: 'B', kind: 'branch', name: '충분?', items: [{ type: 'query', text: '자료가 충분한가' }], pos: { x: 300, y: 0 } }, S('Y', '정리', '표로 정리', 600), S('N', '더 찾기', '자료 더 찾기', 600), S('Z', '보고', '보고서', 900)],
  edges: [{ from: ['A', 'out'], to: ['B', 'in'] }, { from: ['B', 'yes'], to: ['Y', 'in'] }, { from: ['B', 'no'], to: ['N', 'in'] }, { from: ['Y', 'out'], to: ['Z', 'in'] }] };
const C1 = { id: 'PLAN-c1', by: 'claude', createdAt: at(20), edges: [], nodes: [{ id: 't0', kind: 'step', name: '자료 찾기', items: [], status: 'completed' }, { id: 't1', kind: 'step', name: '정리', items: [], status: 'pending' }] };
const H1 = 'MSG-h1', H2 = 'MSG-h2';
await fire('acora:test-msg', { convId: conv.id, msg: { id: H1, authorType: 'human', author: ME, text: '첫 질문: 경쟁사 다섯 곳의 가격표를 모아서 비교해 줘. 출처도 같이', createdAt: at(0) } });
await fire('acora:test-conv', { convId: conv.id, conv: { plans: [P1, C1], barPlan: 'PLAN-c1' } });
await fire('acora:test-msg', { convId: conv.id, msg: { id: H2, authorType: 'human', author: ME, text: '두 번째 질문 본문입니다', brief: '요약 둘', createdAt: at(30) } });
const B = (js) => `(() => { const b = document.querySelector('${bar}'); return b && (${js}); })()`;
const pos = () => ev(B(`b.querySelector('[data-plan-pos]').textContent`));

// 1. 프롬프트 n/N = 글 + 계획(+ AI 할 일), 기본 = 가장 최근(H2: 요약 + 본문 한 줄)
const s1 = await until(B(`b.querySelector('[data-plan-pos]').textContent === '프롬프트 4/4' && { kind: b.dataset.kind, t: b.querySelector('[data-cur] .pl-bar-t').textContent, p: b.querySelector('[data-cur] .pl-ptext')?.textContent, next: b.querySelector('[data-plan-next]').disabled }`));
r.프롬프트_n_N = s1?.kind === 'text' && s1.t === '요약 둘' && s1.p === '두 번째 질문 본문입니다' && s1.next === true;
if (!r.프롬프트_n_N) console.log({ s1, pos: await pos() });

// 2. 위 화살표 = 프롬프트 단위 (C1 → P1), AI 할 일에는 가져오기 없음
await click(`${bar} [data-plan-prev]`);
const s2a = await until(B(`b.dataset.plan === 'PLAN-c1' && { pos: b.querySelector('[data-plan-pos]').textContent, imp: !!b.querySelector('[data-cur] [data-plan-import]') }`));
await click(`${bar} [data-plan-prev]`);
const s2b = await until(B(`b.dataset.plan === 'PLAN-p1' && { pos: b.querySelector('[data-plan-pos]').textContent, row: b.querySelector('[data-plan-rows]').dataset.row, imp: !!b.querySelector('[data-cur]:not([data-lane]) [data-plan-import]') }`));
r.위아래_프롬프트단위 = s2a?.pos === '프롬프트 3/4' && !s2a.imp && s2b?.pos === '프롬프트 2/4' && s2b.row === '1' && s2b.imp;
if (!r.위아래_프롬프트단위) console.log({ s2a, s2b });

// 3. 갈래: 맞음 길은 위 줄, 아님 길(N)은 아래 줄 (갈래 칩 뒤에 맞춤), 아래 줄은 위쪽만 비침
await sleep(700);
const s3 = await ev(B(`(() => { const main = b.querySelector('[data-plan-row="1"]:not([data-lane])'), lane = b.querySelector('[data-plan-row="1"][data-lane]'), rows = b.querySelector('[data-plan-rows]');
  if (!main || !lane) return { main: !!main, lane: !!lane };
  const ids = (e) => [...e.querySelectorAll('[data-plan-chip]')].map((c) => c.dataset.planChip).join(',');
  const bx = main.querySelector('[data-plan-chip="B"]').getBoundingClientRect(), nx = lane.querySelector('[data-plan-chip="N"]').getBoundingClientRect(), rb = rows.getBoundingClientRect();
  return { main: ids(main), lane: ids(lane), alignOk: nx.left >= bx.right - 1 && nx.left - bx.right < 18, peek: Math.round(rb.height), laneTop: Math.round(nx.top - rb.top) }; })()`));
await shot('bar_1_lane.png');
r.갈래_아님줄 = s3?.main === 'A,B,Y,Z' && s3.lane === 'N' && s3.alignOk && s3.peek === 46 && s3.laneTop > 36 && s3.laneTop < 46;
if (!r.갈래_아님줄) console.log({ s3 });

// 4. 칩에 마우스를 올리면 (누르지 않아도) 팝오버, 벗어나면 닫힘
const ca = await rect(`${bar} [data-plan-row="1"]:not([data-lane]) [data-plan-chip="A"]`);
await mouse('mouseMoved', ca.cx, ca.cy);
const hov = await until(B(`!!b.querySelector('[data-plan-pop="A"]') && b.querySelector('[data-plan-pop="A"]').textContent`), 2000);
await shot('bar_2_hover.png');
await mouse('mouseMoved', ca.cx, ca.cy + 300);
const hovOff = await until(B(`!b.querySelector('[data-plan-pop]')`), 2000);
r.올리면_팝오버 = /시장 조사/.test(hov || '') && !!hovOff;
if (!r.올리면_팝오버) console.log({ hov, hovOff });

// 5. 휠 한 칸 = 한 줄 (크게 굴려도 한 줄): P1 위 줄 → P1 아님 줄 (n 그대로) → C1 줄 (n 바뀜)
const rw = await rect(`${bar} [data-plan-rows]`);
await mouse('mouseMoved', rw.cx, rw.y + 10);
await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: rw.cx, y: rw.y + 10, deltaX: 0, deltaY: 300 });
const w1 = await until(B(`b.querySelector('[data-plan-rows]').dataset.row === '2' && { pos: b.querySelector('[data-plan-pos]').textContent }`), 2000);
await sleep(500);
await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: rw.cx, y: rw.y + 10, deltaX: 0, deltaY: 100 });
const w2 = await until(B(`b.querySelector('[data-plan-rows]').dataset.row === '3' && { pos: b.querySelector('[data-plan-pos]').textContent, plan: b.dataset.plan }`), 2000);
const w3 = await until(B(`Math.abs(b.querySelector('[data-plan-rows]').scrollTop - 108) < 2`), 2000);
r.휠_한칸_한줄 = w1?.pos === '프롬프트 2/4' && w2?.pos === '프롬프트 3/4' && w2.plan === 'PLAN-c1' && !!w3;
if (!r.휠_한칸_한줄) console.log({ w1, w2, w3, top: await ev(B(`b.querySelector('[data-plan-rows]').scrollTop`)) });

// 6. n/N 누르면 목록: 4개, 지금 것 강조, 계획 = 작은 칩, 글 = 본문 → 첫 글 고르면 그 말로 이동·강조
await click(`${bar} [data-plan-pos]`);
const l1 = await until(B(`(() => { const l = b.querySelector('[data-prompt-list]'); if (!l) return null; const it = [...l.querySelectorAll('[data-prompt-item]')];
  return { n: it.length, on: it.findIndex((x) => x.classList.contains('on')), kinds: it.map((x) => x.dataset.kind).join(','), minis: it[1].querySelectorAll('.pl-mini').length, text: it[0].querySelector('.pl-pitem-t')?.textContent || '', r: getComputedStyle(l).borderRadius }; })()`));
await shot('bar_3_list.png');
await click(`${bar} [data-prompt-item="0"]`);
const l2 = await until(B(`!b.querySelector('[data-prompt-list]') && b.querySelector('[data-plan-pos]').textContent === '프롬프트 1/4' && !!document.querySelector('${pane} [data-msg="${H1}"].pl-hit')`), 2000);
r.목록_펼침_이동 = l1?.n === 4 && l1.on === 2 && l1.kinds === 'text,plan,plan,text' && l1.minis === 5 && /경쟁사 다섯 곳/.test(l1.text) && l1.r === '12px' && !!l2;
if (!r.목록_펼침_이동) console.log({ l1, l2 });

// 7. 가져오기: P1 → 단계 편집기(노드 자리·화살표·맞음/아님) + 단계 모드. 편집기가 열린 채로 다른 계획을 가져오면 바뀜
await click(`${bar} [data-plan-next]`);
await until(B(`b.dataset.plan === 'PLAN-p1'`), 2000);
await click(`${bar} [data-cur] [data-plan-import]`);
const i1 = await until(`(() => { const e = document.querySelector('${ed}'); if (!e) return null; const ns = [...e.querySelectorAll('[data-plan-node]')]; if (ns.length !== 5) return null;
  return { mode: document.querySelector('${pane} [data-mode-toggle]').getAttribute('aria-pressed'), ids: ns.map((x) => x.dataset.planNode).sort().join(','), name: e.querySelector('[data-plan-node="A"] [data-plan-name]').value,
    edges: e.querySelectorAll('.react-flow__edge').length, labels: [...e.querySelectorAll('.react-flow__edge-text')].map((t) => t.textContent).sort().join(','), barStatus: document.querySelector('${bar}')?.dataset.plan }; })()`);
await shot('bar_4_import.png');
const P2 = { id: 'PLAN-p2', by: 'user', createdAt: at(40), nodes: [S('Q1', '하나', '첫 일', 0), S('Q2', '둘', '둘째 일', 300)], edges: [{ from: ['Q1', 'out'], to: ['Q2', 'in'] }] };
await fire('acora:test-conv', { convId: conv.id, conv: { plans: [P1, C1, P2], barPlan: 'PLAN-p2' } });
await until(B(`b.dataset.plan === 'PLAN-p2'`), 3000);
await click(`${bar} [data-cur] [data-plan-import]`);
const i2 = await until(`(() => { const e = document.querySelector('${ed}'); const ns = e ? [...e.querySelectorAll('[data-plan-node]')].map((x) => x.dataset.planNode).sort().join(',') : ''; return ns === 'Q1,Q2' && !!e.querySelector('[data-plan-start]') && e.querySelectorAll('.react-flow__edge').length === 2; })()`, 4000);
r.가져오기_편집기 = i1?.mode === 'true' && i1.ids === 'A,B,N,Y,Z' && i1.name === '조사' && i1.edges === 5 && i1.labels === '맞음,아님' && !!i2;
if (!r.가져오기_편집기) console.log({ i1, i2 });

// 8. 11-25: 칩 사이 선 · 병렬(한 단계에서 여럿으로) = 같이 '지금' + 두 줄 선 · 병렬 묶음 카드 (단계마다 한 칸)
const E = (a, b) => ({ from: [a, 'out'], to: [b, 'in'] });
const P3 = { id: 'PLAN-p3', by: 'user', createdAt: at(50), nodes: [S('G1', '먼저', '먼저', 0), S('G2', '가', '갈래 가', 300), S('G3', '나', '갈래 나', 300), S('G4', '합침', '합치기', 600)], edges: [E('G1', 'G2'), E('G1', 'G3'), E('G2', 'G4'), E('G3', 'G4')] };
await fire('acora:test-conv', { convId: conv.id, conv: { plans: [P1, C1, P2, P3], barPlan: 'PLAN-p3', run: { planId: 'PLAN-p3', at: 'G2', group: ['G2', 'G3'], done: [{ nodeId: 'G1' }], status: 'running' } } });
await fire('acora:test-msg', { convId: conv.id, msg: { id: 'MSG-g', authorType: 'human', author: ME, text: '[계획 병렬 2/3]', createdAt: at(51),
  planStep: { planId: 'PLAN-p3', nodeId: 'G2', n: 2, N: 3, name: '가 · 나', items: [], group: [{ nodeId: 'G2', name: '가', items: [{ type: 'query', text: '갈래 가' }] }, { nodeId: 'G3', name: '나', items: [{ type: 'query', text: '갈래 나' }] }] } } });
const p8 = await until(B(`(() => { if (b.dataset.plan !== 'PLAN-p3') return null; const row = b.querySelector('[data-cur]:not([data-lane])'); const c = (id) => row.querySelector('[data-plan-chip="' + id + '"]');
  if (!c('G3')) return null; const ln = (e) => getComputedStyle(e, '::before');
  return { st: ['G1', 'G2', 'G3', 'G4'].map((x) => c(x).dataset.st).join(','), par: c('G3').hasAttribute('data-par') && !c('G2').hasAttribute('data-par'), line: ln(c('G2')).width, parH: ln(c('G3')).height, first: ln(c('G1')).content }; })()`));
const card8 = await until(`(() => { const e = document.querySelector('${pane} [data-plan-group="G2 G3"]'); return e && e.querySelector(':scope > .pl-card[data-prompt-body]') && e.querySelectorAll('[data-plan-par]').length; })()`); // (v6 U5) 단계 카드 = 본문 표시
await shot('bar_8_parallel.png');
r.선_병렬 = p8?.st === 'done,cur,cur,wait' && p8.par && p8.line === '14px' && p8.parH === '5px' && p8.first === 'none' && card8 === 2;
if (!r.선_병렬) console.log({ p8, card8 });

// 9. (11-25) 대화 스크롤 따라가기: 화면 가운데 기준으로 위에 있는 프롬프트가 bar의 지금 프롬프트 + 대화 안 그 글에 세로 선 · 맨 아래 = 최근
const conv9 = (await api('POST', '/api/convs', { as: ME })).conv, p9 = `[data-pane="conv:${conv9.id}"]`, b9 = `${p9} [data-plan-bar]`;
await fire('mmp:open-conv', { id: conv9.id });
await until(`document.querySelector('${p9}')?.style.display === 'flex'`); await sleep(500);
const long = Array.from({ length: 60 }, (_, i) => `- 긴 답 줄 ${i + 1}`).join(String.fromCharCode(10));
await fire('acora:test-msg', { convId: conv9.id, msg: { id: 'S-h1', authorType: 'human', author: ME, text: '첫 프롬프트', createdAt: at(100) } });
await fire('acora:test-msg', { convId: conv9.id, msg: { id: 'S-a1', authorType: 'agent', author: 'AI', text: long, createdAt: at(101) } });
await fire('acora:test-msg', { convId: conv9.id, msg: { id: 'S-h2', authorType: 'human', author: ME, text: '둘째 프롬프트', createdAt: at(102) } });
await fire('acora:test-msg', { convId: conv9.id, msg: { id: 'S-a2', authorType: 'agent', author: 'AI', text: long, createdAt: at(103) } });
const pos9 = () => ev(`document.querySelector('${b9} [data-plan-pos]')?.textContent`);
await until(`(document.querySelector('${b9} [data-plan-pos]')?.textContent || '') === '프롬프트 2/2'`);
await ev(`document.querySelector('${p9} .aw-msgs-scroll').scrollTop = 0; true`); await sleep(700);
const top9 = await pos9(), mark9 = await ev(`!!document.querySelector('${p9} [data-msg="S-h1"] > [data-prompt-body].pl-cur-prompt') && !document.querySelector('${p9} [data-msg="S-h2"] .pl-cur-prompt')`);
// (v6 U5) 선 = 본문(첨부+말풍선) 높이 · 줄([data-msg])엔 안 붙음 · 아래 줄(복사·시간)까지 안 내려옴 (단계 카드 본문 표시는 8에서)
const line9 = await ev(`(() => { const m = document.querySelector('${p9} [data-msg="S-h1"]'), b = m.querySelector('.pl-cur-prompt'), a = m.querySelector(':scope > [data-msg-acts]'); if (!b || !a) return null;
  const br = b.getBoundingClientRect(), ar = a.getBoundingClientRect(), af = getComputedStyle(b, '::after');
  return { row: m.classList.contains('pl-cur-prompt'), lineH: parseFloat(af.height), top: parseFloat(af.top), bot: parseFloat(af.bottom), bodyH: br.height, overActs: br.bottom > ar.top + 0.5 }; })()`);
const line9ok = !!line9 && !line9.row && Math.abs(line9.lineH + line9.top + line9.bot - line9.bodyH) <= 1 && !line9.overActs;
await shot('bar_9_scroll.png');
await ev(`(() => { const s = document.querySelector('${p9} .aw-msgs-scroll'); s.scrollTop = s.scrollHeight; })(), true`); await sleep(700);
const bot9 = await pos9(), mark9b = await ev(`!!document.querySelector('${p9} [data-msg="S-h2"] > [data-prompt-body].pl-cur-prompt')`);
r.스크롤_따라가기 = top9 === '프롬프트 1/2' && mark9 && bot9 === '프롬프트 2/2' && mark9b;
if (!r.스크롤_따라가기) console.log({ top9, mark9, bot9, mark9b });
r.선_본문높이 = line9ok;
if (!r.선_본문높이) console.log({ line9 });

// 9b. (v5 S2) 단계가 남긴 하위 agent를 기다리는 중 = 진행 줄에 '기다리는 중' (run.waiting) · (v5 S6) 짧게·생략 단계 칩 팝오버 [보충 내용] → 파일 미리보기 (작업 폴더 칸과 같은 부품)
//     보충 내용 파일 = <작업 폴더>/.acora/<대화>/workflow/<번호>-<이름>.md · 그냥 답변하기 단계·마지막 단계엔 버튼 없음
const ag9b = (await api('POST', '/api/agents', { as: ME, name: '보충시험' + Date.now().toString(36).slice(-4), role: '시험' })).agent;
const c9b = (await api('POST', '/api/convs', { as: ME, projectId: ag9b.id })).conv, p9b = `[data-pane="conv:${c9b.id}"]`, b9b = `${p9b} [data-plan-bar]`;
const root9b = (await (await fetch(`${BASE}/api/agents/${encodeURIComponent(ag9b.id)}/work?as=${encodeURIComponent(ME)}`)).json()).root?.abs;
fs.mkdirSync(`${root9b}/.acora/${c9b.id}/workflow`, { recursive: true }); fs.writeFileSync(`${root9b}/.acora/${c9b.id}/workflow/1-모으기.md`, '# 보충 표\n\n| 출처 | 가격 |\n|---|---|\n| 가 | 3만원 |\n');
await fire('mmp:open-conv', { id: c9b.id });
await until(`document.querySelector('${p9b}')?.style.display === 'flex'`); await sleep(500);
const P9b = { id: 'PLAN-p9b', by: 'user', createdAt: at(150), nodes: [{ id: 's', kind: 'start', items: [], pos: { x: -120, y: 0 } }, { ...S('A', '모으기', '자료 모으기', 0), answer: 'short' }, S('B', '정리', '정리', 300), { ...S('Z', '보고', '보고', 600), answer: 'none' }],
  edges: [{ from: ['s', 'out'], to: ['A', 'in'] }, { from: ['A', 'out'], to: ['B', 'in'] }, { from: ['B', 'out'], to: ['Z', 'in'] }] };
await fire('acora:test-conv', { convId: c9b.id, conv: { plans: [P9b], barPlan: P9b.id, run: { planId: P9b.id, at: 'B', done: [{ nodeId: 'A' }], status: 'running', waiting: true, startedAt: at(150) } } });
const w9b = await until(`document.querySelector('${b9b} [data-plan-waiting]')?.textContent`);
await click(`${b9b} [data-plan-chip="B"]`);
const noSuppB = await until(`!!document.querySelector('${b9b} [data-plan-pop="B"]') && !document.querySelector('${b9b} [data-plan-supp]')`, 2000);
await click(`${b9b} [data-plan-chip="B"]`); await sleep(200);
await click(`${b9b} [data-plan-chip="A"]`);
const supp9b = await until(`(() => { const a = document.querySelector('${b9b} [data-plan-pop="A"] .pl-pop-acts'); return a && [...a.children].map((x) => x.hasAttribute('data-plan-supp') ? 'supp' : x.hasAttribute('data-plan-jump') ? 'jump' : '?').join(); })()`, 2000);
await click(`${b9b} [data-plan-supp]`);
const view9b = await until(`(() => { const v = document.querySelector('[data-viewer]'); return v && { kind: v.dataset.viewer, name: v.querySelector('.fv-t b')?.textContent, table: !!v.querySelector('table'), pop: !!document.querySelector('${b9b} [data-plan-pop]') }; })()`, 4000);
await shot('bar_9b_supp.png');
await click('[data-viewer-close]');
const closed9b = await until(`!document.querySelector('[data-viewer]')`, 2000);
await fire('acora:test-conv', { convId: c9b.id, conv: { plans: [P9b], barPlan: P9b.id, run: { planId: P9b.id, at: 'Z', done: [{ nodeId: 'A' }, { nodeId: 'B' }], status: 'running', startedAt: at(150) } } });
const off9b = await until(`!document.querySelector('${b9b} [data-plan-waiting]') && !!document.querySelector('${b9b} [data-plan-chip="Z"]')`, 2000);
r.기다리는중_보충내용 = w9b === '기다리는 중' && !!noSuppB && supp9b?.startsWith('supp') && view9b?.kind === 'md' && view9b.name === '1-모으기.md' && view9b.table && !view9b.pop && !!closed9b && !!off9b;
if (!r.기다리는중_보충내용) console.log({ w9b, noSuppB, supp9b, view9b, closed9b, off9b });

// 9c. (v6 U2) 보충 파일 경로 = 단계 카드에 적힌 것 (회차·실행마다 폴더, shared/planOrder.mjs cardFile) → 같은 [보충 내용]이 그 파일을 엶
const rel9c = `.acora/${c9b.id}/workflow/R1/1-모으기-2.md`;
fs.mkdirSync(`${root9b}/.acora/${c9b.id}/workflow/R1`, { recursive: true }); fs.writeFileSync(`${root9b}/${rel9c}`, ['# 2회차 보충', '', '| H1 | H2 | H3 |', '|---|---|---|', '| 맞음 | 어긋남 |  |', ''].join('\n'));
await fire('acora:test-msg', { convId: c9b.id, msg: { id: 'STEP9c', authorType: 'human', author: ME, text: '[계획 1/3] 모으기', planStep: { planId: P9b.id, nodeId: 'A', n: 1, N: 3, name: '모으기', items: [{ type: 'query', text: '자료 모으기' }], file: rel9c }, createdAt: at(160) } });
await click(`${b9b} [data-plan-chip="A"]`);
await until(`!!document.querySelector('${b9b} [data-plan-pop="A"] [data-plan-supp]')`, 2000);
await click(`${b9b} [data-plan-supp]`);
const view9c = await until(`document.querySelector('[data-viewer] .fv-t b')?.textContent`, 4000);
await click('[data-viewer-close]'); await until(`!document.querySelector('[data-viewer]')`, 2000);
r.보충파일_카드경로 = view9c === '1-모으기-2.md';
if (!r.보충파일_카드경로) console.log({ view9c });

// 9d. (v6 U7e) 깃발 카드 = [보충 내용] [계속] (고칠 점 칸 없음) → 보충 내용 = 같은 보기 창 + 아래 '고칠 점'(아티팩트 창과 같은 입력칸) → 보내면 그 파일이 붙은 말(파일 조각)로 이 대화에
await fire('acora:test-conv', { convId: c9b.id, conv: { plans: [P9b], barPlan: P9b.id, run: { planId: P9b.id, at: 'B', done: [{ nodeId: 'A' }], status: 'paused', paused: 'A', startedAt: at(150) } } });
const pc9d = await until(`(() => { const c = document.querySelector('${p9b} [data-plan-pause-card="A"]'); return c && { btns: [...c.querySelectorAll('button')].map((b) => b.textContent).join(','), note: !!c.querySelector('textarea') }; })()`);
await click(`${p9b} [data-plan-pause-card="A"] [data-plan-supp="A"]`);
const fx9d = await until(`(() => { const v = document.querySelector('[data-viewer]'), f = v?.querySelector('[data-supp-fix]'); return f && { name: v.querySelector('.fv-t b')?.textContent, part: f.querySelector('[data-supp-part]')?.textContent, ph: f.querySelector('textarea')?.placeholder, table: !!v.querySelector('.fv-stage table') }; })()`, 4000);
await shot('bar_9d_pause_supp.png');
await ev(`(() => { const e = document.querySelector('[data-supp-fix] textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(e, 'H3 열을 채워 줘'); e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
await until(`document.querySelector('[data-supp-fix] .aw-send')?.disabled === false`, 2000);
await click('[data-supp-fix] .aw-send');
const gone9d = await until(`!document.querySelector('[data-viewer]')`, 4000);
const sent9d = await (async () => { for (let i = 0; i < 20; i++) { const m = ((await api('GET', `/api/convs/${c9b.id}/messages?as=${encodeURIComponent(ME)}`)).messages || []).find((x) => x.authorType === 'human' && x.text === 'H3 열을 채워 줘'); if (m) return m; await sleep(300); } return null; })();
r.깃발카드_보충내용_고칠점 = pc9d?.btns === '보충 내용,계속' && !pc9d.note && fx9d?.name === '1-모으기-2.md' && fx9d.part === '1-모으기-2.md' && fx9d.ph === '고칠 점' && fx9d.table && !!gone9d
  && sent9d?.parts?.length === 1 && sent9d.parts[0].type === 'file' && sent9d.parts[0].name === '1-모으기-2.md' && sent9d.parts[0].path.replace(/\\/g, '/').endsWith(rel9c);
if (!r.깃발카드_보충내용_고칠점) console.log({ pc9d, fx9d, gone9d, sent9d });

// 10. (12-02 T6) 갈래 '아님 → 다시': 시작 → C → Q(갈래) · 아님 → E(보충) → C · 맞음 → F. 아님 직후 E가 도는 동안 서버 run.again = [C, Q] (planAgain, plan_engine G17)
//     → C·Q 칩은 '끝남'(done)이 아니라 '다시 돌 차례'(again) · F는 흐리지 않음(아직) · 팝오버 글 '다시 돌 차례'
const c10 = (await api('POST', '/api/convs', { as: ME })).conv, p10 = `[data-pane="conv:${c10.id}"]`, b10 = `${p10} [data-plan-bar]`;
await fire('mmp:open-conv', { id: c10.id });
await until(`document.querySelector('${p10}')?.style.display === 'flex'`); await sleep(500);
const P10 = { id: 'PLAN-p10', by: 'user', createdAt: at(200), nodes: [{ id: 's', kind: 'start', items: [], pos: { x: -120, y: 0 } }, S('C', '팩트체크', '팩트체크', 0), { id: 'Q', kind: 'branch', name: '빈칸?', items: [{ type: 'query', text: '빈칸 있나' }], pos: { x: 300, y: 0 } }, S('E', '보충', '공백 보충', 600), S('F', '정리', '정리', 600)],
  edges: [{ from: ['s', 'out'], to: ['C', 'in'] }, { from: ['C', 'out'], to: ['Q', 'in'] }, { from: ['Q', 'no'], to: ['E', 'in'] }, { from: ['E', 'out'], to: ['C', 'in'] }, { from: ['Q', 'yes'], to: ['F', 'in'] }] };
await fire('acora:test-conv', { convId: c10.id, conv: { plans: [P10], barPlan: P10.id, run: { planId: P10.id, at: 'E', done: [{ nodeId: 'C' }, { nodeId: 'Q', choice: 'no' }], again: ['C', 'Q'], status: 'running' } } });
const s10 = await until(`(() => { const b = document.querySelector('${b10}'); const st = (id) => b?.querySelector('[data-plan-chip="' + id + '"]')?.dataset.st; return b && st('C') && { C: st('C'), Q: st('Q'), E: st('E'), F: st('F') }; })()`);
await click(`${b10} [data-plan-chip="C"]`);
const w10 = await until(`document.querySelector('${b10} [data-plan-pop="C"] .pl-pop-st')?.textContent`, 2000);
r.아님_다시_끝남아님 = s10?.C === 'again' && s10.Q === 'again' && s10.E === 'cur' && s10.F === 'wait' && w10 === '다시 돌 차례';
if (!r.아님_다시_끝남아님) console.log({ s10, w10 });

// 11. (v5 S5) 접기: 진행 줄 왼쪽 아래에 매달린 손잡이 탭 → 줄 전체가 사라지고 탭만(⌄·색 바뀜) · 이 PC 기억(다시 열어도 접힘) · 다시 누르면 펼침
const tab11 = `(() => { const w = document.querySelector('${b10}')?.parentElement, b = w?.querySelector('[data-plan-bar]'), f = w?.querySelector(':scope > [data-plan-fold]'); if (!f) return null;
  const br = b.getBoundingClientRect(), fr = f.getBoundingClientRect();
  return { folded: w.hasAttribute('data-folded'), barH: Math.round(br.height), hang: Math.abs(fr.top - br.bottom) <= 1, left: Math.round(fr.left - br.left), tabH: Math.round(fr.height), exp: f.getAttribute('aria-expanded'), title: f.title, color: getComputedStyle(f).color, inert: b.inert }; })()`;
const f0 = await until(tab11, 2000);
await click(`${p10} [data-plan-fold]`);
const f1 = await until(`(() => { const x = ${tab11}; return x?.folded && x.barH <= 1 && x; })()`, 2000);
await shot('bar_11_fold.png');
const saved11 = await ev(`localStorage.getItem('acora.planBar.folded')`);
await go(`${BASE}/?mode=agent`);
await fire('mmp:open-conv', { id: c10.id });
await until(`document.querySelector('${p10}')?.style.display === 'flex'`); await sleep(500);
await fire('acora:test-conv', { convId: c10.id, conv: { plans: [P10], barPlan: P10.id, run: { planId: P10.id, at: 'E', done: [{ nodeId: 'C' }, { nodeId: 'Q', choice: 'no' }], again: ['C', 'Q'], status: 'running' } } });
const f2 = await until(`(() => { const x = ${tab11}; return x?.folded && x.barH <= 1 && x; })()`, 3000);
await click(`${p10} [data-plan-fold]`);
const f3 = await until(`(() => { const x = ${tab11}, b = document.querySelector('${b10}'); return x && !x.folded && x.barH >= 30 && !!b.querySelector('[data-plan-chip="E"]')?.offsetParent && localStorage.getItem('acora.planBar.folded') === '0' && x; })()`, 2000);
// v9 L3: 손잡이 = .ib, 접혀도 색 그대로 (켜짐 색 없음)
r.접기_손잡이탭_줄전체_기억 = !!f0 && !f0.folded && f0.hang && f0.left >= 8 && f0.left <= 20 && f0.tabH >= 12 && f0.exp === 'true' && f0.title === '진행 줄 접기' && !f0.inert
  && !!f1 && f1.hang && f1.tabH === f0.tabH && f1.exp === 'false' && f1.title === '진행 줄 펼치기' && f1.color === f0.color && f1.inert
  && saved11 === '1' && !!f2 && !!f3 && f3.exp === 'true';
if (!r.접기_손잡이탭_줄전체_기억) console.log({ f0, f1, saved11, f2, f3 });

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
