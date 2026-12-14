// 화면 움직임 시험 (next-build-v3 8절 · M1~M3, CDP, headless Edge). 진짜 claude 없음
// 실서버(4200)에 쓰지 말 것. tests/run.mjs가 띄운 시험 서버 + 시험 창 (dist 서빙). run.mjs가 모든 창에 '움직임 줄이기'를 켬 (tests/reduce-motion.mjs)
//   실행: node tests/run.mjs motion_ui
import { reduceMotionOn } from './reduce-motion.mjs';
// 항목: 움직임 줄이기 = 토큰 시간 0 (슬라이더 값 --m이 있어도) · 펼침 목록 바로 사라짐 · 도는 단계 빛 = 꺼진 빛
//       줄이기 끔(새 창 하나만) = 기본 시간 · --m이 모든 시간에 곱해짐 · 닫힌 메뉴는 움직임이 끝난 뒤 지워짐(공통 부품) · 도는 단계 빛이 돎 · --m 0 = 빛 없음
const BASE = process.env.BASE || `http://localhost:${process.env.TEST_PORT || 4315}`, CDP = process.env.CDP_PORT || process.env.TEST_CDP || 9338;
if (/:4200\b/.test(BASE)) throw new Error('실서버(4200)에는 실행하지 않음');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const connect = async (url) => {
  const ws = new WebSocket(url); await new Promise((r) => ws.addEventListener('open', r));
  let n = 0; const wait = new Map();
  ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } });
  const call = (method, params = {}) => new Promise((r) => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (js) => { const r = await call('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) console.log('JS 오류', r.result.exceptionDetails.exception?.description); return r.result.result?.value; };
  const until = async (js, ms = 8000) => { for (let t = 0; t < ms; t += 100) { const v = await ev(js); if (v) return v; await sleep(100); } return ev(js); };
  const go = async (u) => { await call('Page.enable'); await call('Page.navigate', { url: u }); await sleep(2500); };
  const fire = (name, detail) => ev(`window.dispatchEvent(new CustomEvent(${JSON.stringify(name)}, { detail: ${JSON.stringify(detail)} })), true`);
  await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
  return { ws, call, ev, until, go, fire };
};
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); const j = await r.json().catch(() => ({})); return { status: r.status, ...j }; };
const ME = '@나', r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });

const pages = await (await fetch(`http://127.0.0.1:${CDP}/json`)).json();
const A = await connect(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
await reduceMotionOn(A.call); // 다른 화면 시험과 같은 '움직임 줄이기' (tests/reduce-motion.mjs)
const conv = (await api('POST', '/api/convs', { as: ME })).conv;
const cplan = { id: 'PLAN-claude', by: 'claude', turn: 'MSG-m', createdAt: new Date().toISOString(), edges: [],
  nodes: [{ id: 't0', kind: 'step', name: '자료 찾기', items: [], status: 'completed' }, { id: 't1', kind: 'step', name: '표 만들기', items: [], status: 'in_progress' }, { id: 't2', kind: 'step', name: '정리하기', items: [], status: 'pending' }] };
const pane = `[data-pane="conv:${conv.id}"]`;
// 화면 열고 대화 + 도는 단계(AI 할 일 in_progress = .cur) 하나
const open = async (P) => {
  await P.go(`${BASE}/?mode=agent`);
  await P.ev(`localStorage.clear(); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`);
  await P.go(`${BASE}/?mode=agent`);
  await P.fire('mmp:open-conv', { id: conv.id });
  await P.until(`document.querySelector('${pane}')?.style.display === 'flex'`);
  await sleep(400);
  await P.fire('acora:test-conv', { convId: conv.id, conv: { plans: [cplan], run: { status: 'done' } } });
  await P.fire('acora:test-msg', { convId: conv.id, msg: { id: 'MSG-m', authorType: 'human', author: ME, text: '표 만들어 줘', createdAt: cplan.createdAt } }); // AI 할 일 = 그 턴의 글이 보일 때 칩 줄 (S3)
  return P.until(`!!document.querySelector('${pane} [data-plan-bar] [data-strip-node][data-st=cur]')`);
};
const tok = (P) => P.ev(`(() => { const s = getComputedStyle(document.documentElement); return ['--d-fast', '--d-mid', '--d-slow'].map((k) => s.getPropertyValue(k).trim()).join(','); })()`);
const btnDur = (P) => P.ev(`getComputedStyle(document.querySelector('[data-k~=aw-newbtn]')).transitionDuration`);
const glow = (P) => P.ev(`(() => { const c = document.querySelector('${pane} [data-plan-bar] [data-strip-node][data-st=cur]'); if (!c) return null; const s = getComputedStyle(c, '::after'); return { name: s.animationName, dur: s.animationDuration, op: s.opacity, ring: getComputedStyle(c).boxShadow }; })()`);
const setM = (P, m) => P.ev(`document.documentElement.style.setProperty('--m', '${m}'), true`);
const menuDur = (P) => P.ev(`(() => { const m = document.querySelector('[data-k~=aw-new-menu]'); return m ? getComputedStyle(m).animationDuration : null; })()`);

// ---- 1. 움직임 줄이기 (run.mjs가 켠 그대로)
const chipA = await open(A);
r.줄이기_켜짐 = await A.ev(`matchMedia('(prefers-reduced-motion: reduce)').matches`);
r.줄이기_토큰0 = (await tok(A)) === '0s,0s,0s' && (await btnDur(A)) === '0s';
await setM(A, 1.5);
r.줄이기가_슬라이더보다_앞섬 = (await tok(A)) === '0s,0s,0s';
await A.ev(`document.querySelector('[data-new-btn]').click(), true`);
const md = await A.until(`!!document.querySelector('[data-k~=aw-new-menu]') && getComputedStyle(document.querySelector('[data-k~=aw-new-menu]')).animationDuration`);
await A.ev(`document.querySelector('[data-new-btn]').click(), true`);
r.줄이기_메뉴_바로닫힘 = /^0s(, 0s)*$/.test(md || '') && !!(await A.until(`!document.querySelector('[data-k~=aw-new-menu]')`, 300));
const gA = await glow(A);
r.줄이기_도는단계_빛없음 = !!chipA && gA?.name === 'm-orbit' && gA.dur === '0s' && gA.op === '0' && gA.ring !== 'none';
await setM(A, '');
if (!r.줄이기_토큰0 || !r.줄이기_도는단계_빛없음) console.log({ tok: await tok(A), btn: await btnDur(A), md, gA });

// ---- 2. 줄이기 끔: 새 창 하나에서만 (다른 시험 창은 그대로 줄이기)
const { result: { targetId } } = await A.call('Target.createTarget', { url: 'about:blank' });
const tB = await (async () => { for (let i = 0; i < 40; i++) { const t = (await (await fetch(`http://127.0.0.1:${CDP}/json`)).json()).find((p) => p.id === targetId); if (t) return t; await sleep(100); } return null; })();
const B = await connect(tB.webSocketDebuggerUrl);
await B.call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
const chipB = await open(B);
r.끔_기본시간 = !(await B.ev(`matchMedia('(prefers-reduced-motion: reduce)').matches`)) && (await tok(B)) === '0.12s,0.2s,0.28s' && (await btnDur(B)) === '0.25s'; // New 단추 = 움직임 하나 snap (D5)
await setM(B, 1.5);
r.슬라이더_곱해짐 = (await tok(B)) === '0.18s,0.3s,0.42s' && (await btnDur(B)) === '0.375s';
// 닫는 움직임 뒤 지움: New 메뉴 = shadcn(Radix)라 닫히는 동안 data-state=closed로 남았다가 움직임이 끝나면 지움
await B.ev(`document.querySelector('[data-new-btn]').click(), true`);
const mdB = await B.until(`!!document.querySelector('[data-k~=aw-new-menu]') && getComputedStyle(document.querySelector('[data-k~=aw-new-menu]')).animationDuration`);
await sleep(400);
const leaving = await B.ev(`(() => { document.querySelector('[data-new-btn]').click(); return new Promise((ok) => setTimeout(() => { const m = document.querySelector('[data-k~=aw-new-menu]'); ok(!!m && m.getAttribute('data-state') === 'closed'); }, 30)); })()`);
const gone = await B.until(`!document.querySelector('[data-k~=aw-new-menu]')`, 1500);
r.메뉴_열림움직임_토큰 = mdB === '0.375s'; // snap 하나 × --m 1.5
r.메뉴_끝난뒤_지움 = leaving === true && !!gone;
const gB = await glow(B);
r.도는단계_빛돎 = !!chipB && gB?.name === 'm-orbit' && gB.dur === '4.8s' && gB.op === '1';
await setM(B, 0);
const gB0 = await glow(B);
r.움직임0_빛없음_테두리만 = (await tok(B)) === '0s,0s,0s' && gB0?.dur === '0s' && gB0.op === '0' && gB0.ring !== 'none';
if (!r.끔_기본시간 || !r.슬라이더_곱해짐 || !r.메뉴_열림움직임_토큰 || !r.도는단계_빛돎) console.log({ tok: await tok(B), btn: await btnDur(B), mdB, leaving, gB, gB0 });
await A.call('Target.closeTarget', { targetId });
B.ws.close();

// 다른 시험 창은 줄이기 그대로
r.다른창_줄이기_유지 = await A.ev(`matchMedia('(prefers-reduced-motion: reduce)').matches`);

const keys = Object.keys(r), pass = keys.filter((k) => r[k] === true).length;
for (const k of keys) console.log(`${r[k] === true ? 'PASS' : 'FAIL'} ${k}`);
console.log(`\n${pass}/${keys.length} 통과`);
A.ws.close();
process.exit(pass === keys.length ? 0 : 1);
