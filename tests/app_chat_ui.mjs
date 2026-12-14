// 채팅 앱 v1 화면 시험 (CDP, headless Edge, 앱 규격 v0 9절 · apps/built/acora.chat). tests/run.mjs가 띄운 시험 서버(claude 없음 → agent 답은 '작업 중 종료' 같은 글) + 시험 창
//   실행: BASE=http://localhost:4315 CDP_PORT=9338 UI_SECRET=… DATA_DIR=<서버 데이터 폴더> node tests/app_chat_ui.mjs
// 시험 고리로 AppFrame만 띄움: localStorage 'acora.test'='1' + 주소 ?apptest=acora.chat (src/apps/AppTestMount.jsx)
// C1 앱 뜸 + agent 목록(말 걸 수 있는 agent 전부) · 시험 agent 고르기
// C2 보내기(Enter) → 사람 말풍선 + agent 답 말풍선, 진행 표시 사라짐 · 대화 목록에 1개
// C3 한글 조합 중 Enter(isComposing·keyCode 229·compositionstart)는 안 보냄
// C4 새 대화 → 빈 화면 → 보내기 → 대화 목록 2개
// C5 대화 목록에서 앞 대화로 바꾸기 → 그 대화 글만 · 마지막 대화를 앱 저장소에 기억
// C6 호스트 → 앱 visibility 이벤트(창 blur/focus → body[data-focused]) · 멈추기 버튼 #stop 있음(답하는 중 아니면 숨김)
import { reduceMotionOn } from './reduce-motion.mjs';
const BASE = process.env.BASE || `http://localhost:${process.env.TEST_PORT || 4315}`, UI_SECRET = process.env.UI_SECRET || '';
if (/:4200\b/.test(BASE)) throw new Error('실서버(4200)에는 실행하지 않음');
const pages = await (await fetch(`http://127.0.0.1:${process.env.CDP_PORT || process.env.TEST_CDP || 9338}/json`)).json();
const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let n = 0; const wait = new Map(), frames = new Map(); // sessionId → url (격리 iframe이 별도 프로세스면 따로 붙음)
ws.addEventListener('message', (m) => {
  const d = JSON.parse(m.data);
  if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); }
  if (d.method === 'Target.attachedToTarget' && d.params.targetInfo.type === 'iframe') frames.set(d.params.sessionId, { tid: d.params.targetInfo.targetId, url: d.params.targetInfo.url });
  if (d.method === 'Target.detachedFromTarget') frames.delete(d.params.sessionId);
  if (d.method === 'Target.targetInfoChanged') for (const v of frames.values()) if (v.tid === d.params.targetInfo.targetId) v.url = d.params.targetInfo.url;
});
const call = (method, params = {}, sessionId) => new Promise((r) => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
const ev = async (js) => { const r = await call('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('JS 오류', r.result.exceptionDetails.exception?.description); return r.result?.result?.value; };
// 앱 iframe 안에서 실행 (별도 프로세스면 그 세션, 아니면 그 틀의 격리 세계 — DOM·이벤트는 같음)
async function frameEv(js) {
  for (const [s, { url: u }] of frames) if (u.includes('/api/apps/acora.chat/')) { const r = await call('Runtime.evaluate', { expression: js, returnByValue: true }, s); if (r.result?.result) return r.result.result.value; }
  const tree = (await call('Page.getFrameTree')).result?.frameTree;
  const find = (t) => (t?.frame?.url?.includes('/api/apps/acora.chat/') ? t.frame : (t?.childFrames || []).map(find).find(Boolean));
  const f = find(tree); if (!f) return undefined;
  const w = (await call('Page.createIsolatedWorld', { frameId: f.id, worldName: 'acora-test' })).result; if (!w) return undefined;
  return (await call('Runtime.evaluate', { expression: js, contextId: w.executionContextId, returnByValue: true })).result?.result?.value;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 10000) => { for (let t = 0; t < ms; t += 250) { const v = await fn(); if (v) return v; await sleep(250); } return fn(); };
const api = async (method, url, body, headers = {}) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body && JSON.stringify(body) }); const j = await r.json().catch(() => ({})); return { status: r.status, ...j }; };
const rpc = (method, params = {}) => api('POST', `/api/app-rpc/acora.chat/${method}`, { as: ME, params }, { origin: BASE, 'x-acora-ui': UI_SECRET, 'x-acora-app': 'acora.chat' }); // 시험이 호스트 흉내 (결과 읽기용)
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)
await call('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
const ME = '@나', r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });

// 앱 안 동작 (iframe 안 글)
const J = JSON.stringify;
const typeAndEnter = (text) => frameEv(`(() => { const t = document.getElementById('input'); t.focus(); t.value = ${J(text)}; t.dispatchEvent(new Event('input', { bubbles: true }));
  t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true, cancelable: true })); return true; })()`);
const bubbles = () => frameEv(`(() => ({ h: [...document.querySelectorAll('[data-msg="human"]')].map((x) => x.textContent), a: document.querySelectorAll('[data-msg="agent"]').length,
  typing: !!document.querySelector('[data-typing], [data-partial], [data-pending]'), convs: [...document.querySelectorAll('[data-conv]')].map((x) => ({ id: x.dataset.conv, on: x.classList.contains('on') })) }))()`);

const agName = '채팅시험' + Date.now().toString(36).slice(-4);
const ag = (await api('POST', '/api/agents', { as: ME, name: agName, role: '시험', visibility: 'public' }, { origin: BASE, 'x-acora-ui': UI_SECRET })).agent;

await go(`${BASE}/?apptest=acora.chat`);
await ev(`localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${J(UI_SECRET)}); true`);
await go(`${BASE}/?apptest=acora.chat`);

// C1 앱 뜸 + agent 목록
const ready = await until(() => frameEv(`document.body.dataset.ready === '1' && document.getElementById('agentName').textContent`), 15000);
const talk = ((await rpc('agent.list')).result?.agents || []).filter((a) => a.talk).map((a) => a.id).sort();
await frameEv(`document.querySelector('[data-agent-btn]').click(), true`);
const opts = await until(() => frameEv(`(() => { const m = document.getElementById('agentMenu'); return !m.hidden && [...m.querySelectorAll('[data-agent-opt]')].map((x) => x.dataset.agentOpt).sort(); })()`));
await frameEv(`document.querySelector('[data-agent-opt=${J(ag?.id || '')}]').click(), true`);
const picked = await until(() => frameEv(`document.getElementById('agentMenu').hidden && document.getElementById('agentName').textContent`));
r.앱_뜸_agent목록 = typeof ready === 'string' && !!ready && !!ag && J(opts) === J(talk) && talk.includes(ag.id) && picked === agName;
if (!r.앱_뜸_agent목록) console.log({ ready, opts, talk, picked });

// C2 보내기 → 사람 + agent 말풍선
await typeAndEnter('채팅 시험 하나');
const b1 = await until(async () => { const b = await bubbles(); return b && b.h.length === 1 && b.a >= 1 && !b.typing && b; }, 20000);
const c1 = b1?.convs?.[0]?.id;
const cv1 = c1 ? (await rpc('conv.messages', { convId: c1 })).result : null;
r.보내기_말풍선 = b1?.h[0] === '채팅 시험 하나' && b1.convs.length === 1 && b1.convs[0].on && cv1?.conv?.agentId === ag?.id
  && cv1.messages.some((m) => m.authorType === 'human' && m.text === '채팅 시험 하나' && m.viaApp === 'acora.chat') && (await frameEv(`document.getElementById('input').value`)) === '';
if (!r.보내기_말풍선) console.log({ b1, cv1 });

// C3 한글 조합 중 Enter는 안 보냄
const comp = await frameEv(`(() => { const t = document.getElementById('input'); t.focus(); t.value = '조합중'; t.dispatchEvent(new Event('input', { bubbles: true }));
  t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, isComposing: true, bubbles: true, cancelable: true }));
  t.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
  t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true, cancelable: true }));
  t.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '중' })); return true; })()`);
await sleep(1500);
const b2 = await bubbles(), left = await frameEv(`document.getElementById('input').value`);
r.조합중_Enter_안보냄 = comp === true && left === '조합중' && b2?.h.length === 1 && !b2.typing;
if (!r.조합중_Enter_안보냄) console.log({ left, b2 });
await frameEv(`(() => { const t = document.getElementById('input'); t.value = ''; t.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);

// C4 새 대화
await frameEv(`document.getElementById('new').click(), true`);
const empty = await until(() => frameEv(`!document.querySelector('[data-msg]') && ![...document.querySelectorAll('[data-conv]')].some((x) => x.classList.contains('on'))`));
await typeAndEnter('두번째 대화');
const b3 = await until(async () => { const b = await bubbles(); return b && b.h.length === 1 && b.h[0] === '두번째 대화' && b.a >= 1 && !b.typing && b.convs.length === 2 && b; }, 20000);
const c2 = b3?.convs?.find((c) => c.on)?.id;
r.새대화 = empty === true && !!b3 && !!c2 && c2 !== c1;
if (!r.새대화) console.log({ empty, b3, c1, c2 });

// C5 대화 목록에서 바꾸기 + 기억
await frameEv(`document.querySelector('[data-conv=${J(c1 || '')}]').click(), true`);
const b4 = await until(async () => { const b = await bubbles(); return b && b.h.length === 1 && b.h[0] === '채팅 시험 하나' && b.convs.find((c) => c.on)?.id === c1 && b; });
await sleep(800); // 저장은 0.2초 모아서
const st = (await rpc('storage.get', { key: 'state' })).result?.value;
r.대화_바꾸기_기억 = !!b4 && st?.convId === c1 && st.agentId === ag?.id;
if (!r.대화_바꾸기_기억) console.log({ b4, st });

// C6 visibility 이벤트 + 멈추기 버튼 (답하는 중 아님 → 숨김, 요소는 있음)
await ev(`window.dispatchEvent(new Event('blur')), true`);
const f0 = await until(() => frameEv(`document.body.dataset.focused === '0'`));
await ev(`window.dispatchEvent(new Event('focus')), true`);
const f1 = await until(() => frameEv(`document.body.dataset.focused === '1'`));
const stopBtn = await frameEv(`(() => { const b = document.getElementById('stop'); return !!b && b.hidden === true && b.title === '멈추기'; })()`);
r.visibility_멈추기버튼 = f0 === true && f1 === true && stopBtn === true;
if (!r.visibility_멈추기버튼) console.log({ f0, f1, stopBtn });

const ok = Object.values(r).filter(Boolean).length, total = Object.keys(r).length;
for (const [k, v] of Object.entries(r)) console.log(`${v ? 'PASS' : 'FAIL'} ${k}`);
console.log(`\n${ok}/${total} 통과`);
ws.close();
process.exit(ok === total ? 0 : 1);
