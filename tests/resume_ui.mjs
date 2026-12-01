// workflow 중단 → 재개 화면 시험 (11-29 Track H, CDP, headless Edge). 진짜 claude 없음: 시험 서버엔 claude가 없어 workflow가 첫 단계에서 멈춤
// 실서버(4200)에 쓰지 말 것. tests/run.mjs가 띄운 시험 서버 + 시험 창에서 실행 (dist 서빙)
//   실행: node tests/run.mjs resume_ui   (또는 BASE=… CDP_PORT=… UI_SECRET=… [SHOTS=폴더] node tests/resume_ui.mjs)
// 항목: 멈춘 workflow = 남은 칩 '아직' + [재개] (중단 없음) · 다른 프롬프트가 보이면 [재개] 없음 · [재개] = POST …/plan/resume (서버가 다시 돌림)
//       도는 workflow가 bar에 안 보이면 '프롬프트 n/N' 빛남 (확인 대기도) · 그 workflow가 보이면 안 빛남 · 기본 = 가장 최근 프롬프트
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
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`, r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });

const conv = (await api('POST', '/api/convs', { as: ME })).conv;
await go(`${BASE}/?mode=agent`);
await ev(`localStorage.clear(); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`);
await go(`${BASE}/?mode=agent`);
await fire('mmp:open-conv', { id: conv.id });
const pane = `[data-pane="conv:${conv.id}"]`, bar = `${pane} [data-plan-bar]`;
await until(`document.querySelector('${pane}')?.style.display === 'flex'`);
await sleep(600);
const B = (js) => `(() => { const b = document.querySelector('${bar}'); return b && (${js}); })()`;
const state = () => ev(B(`({ kind: b.dataset.kind, plan: b.dataset.plan, status: b.dataset.status, pos: b.querySelector('[data-plan-pos]').textContent, glow: b.querySelector('[data-plan-pos]').hasAttribute('data-plan-glow'),
  anim: getComputedStyle(b.querySelector('[data-plan-pos]')).animationName, resume: !!b.querySelector('[data-plan-resume]'), resumeText: b.querySelector('[data-plan-resume]')?.textContent || '', stop: !!b.querySelector('[data-plan-stop]'),
  chips: [...b.querySelectorAll('[data-cur]:not([data-lane]) [data-plan-chip]')].map((c) => c.dataset.st).join(',') })`));

// 1. 3단계 workflow 보내기 → (claude 없음) 첫 단계에서 멈춤: 자리 남음 · 남은 칩 '아직' · [재개] · 중단 없음 · 안 빛남
const S = (id, name, text) => ({ id, kind: 'step', name, items: [{ type: 'query', text }], pos: { x: 0, y: 0 } });
const plan = { nodes: [{ id: 's', kind: 'start' }, S('a', '자료', '자료 모으기'), S('b', '분석', '분석하기'), S('c', '정리', '정리하기')], edges: [{ from: ['s', 'out'], to: ['a', 'in'] }, { from: ['a', 'out'], to: ['b', 'in'] }, { from: ['b', 'out'], to: ['c', 'in'] }] };
const sent = await api('POST', `/api/convs/${conv.id}/plan`, { as: ME, plan });
const PID = sent.plan?.id;
await until(B(`b.dataset.status === 'stopped' && !!b.querySelector('[data-plan-resume]')`), 10000);
const run1 = (await api('GET', `/api/convs/${conv.id}/messages?${Q}`)).conv?.run;
const s1 = await state();
await shot('resume_1_stopped.png');
r.멈춤_자리_재개버튼 = sent.status === 201 && run1?.status === 'stopped' && run1.at === 'a' && s1?.plan === PID && s1.chips === 'halt,wait,wait' && s1.resume && s1.resumeText === '재개' && !s1.stop && !s1.glow;
if (!r.멈춤_자리_재개버튼) console.log({ sent: sent.status, run1, s1 });

// 2. 뒤에 보낸 말 = 가장 최근 프롬프트 (기본): 글 줄, [재개] 없음, (도는 workflow 없음) 안 빛남 → 위 화살표 = workflow 줄에 [재개]
await fire('acora:test-msg', { convId: conv.id, msg: { id: 'MSG-q', authorType: 'human', author: ME, text: '독립 질문: 오늘 환율은?', createdAt: new Date(Date.now() + 1000).toISOString() } });
const s2 = await until(B(`b.dataset.kind === 'text' && b.querySelector('[data-plan-pos]').textContent === '프롬프트 2/2'`)) && await state();
await click(`${bar} [data-plan-prev]`);
const s2b = await until(B(`b.dataset.plan === '${PID}'`)) && await state();
r.다른프롬프트_재개없음 = s2?.kind === 'text' && !s2.resume && !s2.glow && s2b?.resume && s2b.pos === '프롬프트 1/2';
if (!r.다른프롬프트_재개없음) console.log({ s2, s2b });

// 3. [재개] → POST …/plan/resume 200 · 서버가 멈춘 단계부터 다시 돌림 (startedAt 바뀜, 다시 멈춰도 자리 그대로)
await ev(`window.__res = []; if (!window.__fetch0) { window.__fetch0 = window.fetch; window.fetch = async (u, o) => { const x = await window.__fetch0(u, o); if (/\\/plan\\//.test(String(u))) window.__res.push(String(u).replace(/^.*\\/plan\\//, '').replace(/\\?.*$/, '') + ' ' + x.status); return x; }; } true`);
await click(`${bar} [data-plan-resume]`);
const res = await until(`window.__res.length >= 1 && window.__res.join()`, 4000);
const run3 = await (async () => { for (let t = 0; t < 40; t++) { const x = (await api('GET', `/api/convs/${conv.id}/messages?${Q}`)).conv?.run; if (x?.startedAt !== run1.startedAt && x.status === 'stopped') return x; await sleep(200); } return null; })();
r.재개_누르면_API = res === 'resume 200' && run3?.at === 'a' && run3.planId === PID;
if (!r.재개_누르면_API) console.log({ res, run3 });
await sleep(1200); // 다시 멈춘 뒤 다시 불러오기(load)가 끝난 다음에 흉내

// 4. 도는 중 (시험 고리): workflow 줄이 보임 → 안 빛남 · 중단 · [재개] 없음 · 칩 끝남/지금/아직
await fire('acora:test-conv', { convId: conv.id, conv: { run: { planId: PID, at: 'b', done: [{ nodeId: 'a' }], status: 'running', startedAt: new Date().toISOString() } } });
const s4 = await until(B(`b.dataset.status === 'running'`)) && await state();
await shot('resume_2_running_shown.png');
r.도는workflow_보이면_안빛남 = s4?.plan === PID && !s4.glow && s4.stop && !s4.resume && s4.chips === 'done,cur,wait';
if (!r.도는workflow_보이면_안빛남) console.log({ s4 });

// 5. 아래 화살표 = 최근 글 → '프롬프트 n/N' 빛남 (따뜻한 색 애니메이션) · 확인 대기(paused)도 빛남 · 멈추면 안 빛남
await click(`${bar} [data-plan-next]`);
const s5 = await until(B(`b.dataset.kind === 'text'`)) && await state();
await shot('resume_3_glow.png');
await fire('acora:test-conv', { convId: conv.id, conv: { run: { planId: PID, at: 'c', done: [{ nodeId: 'a' }, { nodeId: 'b' }], status: 'paused', paused: 'b' } } });
const s5b = await until(B(`b.querySelector('[data-plan-pos]').hasAttribute('data-plan-glow')`), 2000) && await state();
await fire('acora:test-conv', { convId: conv.id, conv: { run: { planId: PID, at: 'c', done: [{ nodeId: 'a' }, { nodeId: 'b' }], status: 'stopped' } } });
const s5c = await until(B(`!b.querySelector('[data-plan-pos]').hasAttribute('data-plan-glow')`), 2000) && await state();
r.다른프롬프트면_빛남 = s5?.kind === 'text' && s5.glow && s5.anim === 'pl-glow' && s5.pos === '프롬프트 2/2' && s5b?.glow && s5c && !s5c.glow && !s5c.resume;
if (!r.다른프롬프트면_빛남) console.log({ s5, s5b, s5c });

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
