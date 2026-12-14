// 엔진 연결층 공통 약속 시험 (P3, 서버·진짜 claude 없음). 가짜 엔진 번역기 하나를 register()하고 workspace로 대화를 끝까지 돌림
//   = 두 번째 엔진(P5)도 번역기 하나만 쓰면 workspace가 그대로 도는지 (workspace는 공통 이벤트만 봄)
// E1 엔진 고르기 (v19 B1): 후보 = [agent(agent.ai.engine), ...엔진 순서(state.json aiOrder)] → 준비된 첫 엔진 (준비됨 = 바탕화면 앱이 넘긴 것, setReady) · 준비된 것 없음·모름 → 첫 후보 · 등록 안 된 이름은 후보 아님
//   E1b Claude 로그아웃 + Codex 준비 → 새 대화 = codex · 둘 다 모름 → 첫 줄 · E1c 순서 저장·복원 · 옛 state 옮기기
// E10 대화에 고정된 엔진이 설치 안 됨 → 한 줄 오류 · 모르는 엔진 → 오류(다른 엔진으로 안 바꿈) · E11 workspace 뒤에 등록한 엔진도 세션 표(engines\<id>\sessions.json)를 처음 쓸 때 읽음
// E2 start opts (system·mode·addDirs·resume·caps 묶음) · session_start → engines\fake\sessions.json
// E14 작업 폴더 = 세션 cwd (workfolder.mjs workRoot 하나): 기본 비서 HOME\files · agent 기본 agents\<id>\files · 지정 폴더 그대로 · 자료 add-dir 없음 · 지정 폴더가 없으면 띄우지 않고 '작업 폴더를 찾을 수 없어요' (12-02 F1·F2)
// E3 한 턴: 부분 답(CONV_DELTA) · 도구 → 단계·진행 한 줄 · 할 일 → AI 계획 bar · 끝 글·ms·cost
// E4 승인 요청 → 대기 승인 기록(경고) → 엔진이 거둠(request_cancel) = 만료 · 질문 요청 → 질문 카드 · 시간이 지나도 승인 카드는 기다림 (v19 U3) · E16 능력 묶음 지문 (v19 U2)
// E5 남의 턴 끝(foreign) = 따로 글, 지금 턴은 계속 · E6 멈춤 → interrupt → (중단됨)
// E7 Mode 바꾸기 → setMode (true = 바로) · 쉬면 close → 다음 말 = 이어 가기(resume state) · E8 시작 전에 끝남 → 이어 가기 정보 지움 + 작업 중 종료 글
// E9 Automation 전용 대화(workflowId): 질문·승인 요청 = 바로 거절 (respond deny)
// E15 뒤에서 도는 작업 (12-04): 턴이 끝나도 background 목록이 비기 전에는 세션을 끝내지 않음 · 화면 '일하는 중'·'백그라운드 작업 n개' · 다 끝나면 쉬다 끝냄
//     멈춤 = 지금 턴만 (뒤 작업은 계속, v14) · stopTask = 엔진에 그대로 넘김(거절 = false, 세션 없음 = false) · 세션이 끝나면 대화에 한 줄(실패 표시) + 다음 말 앞에 AI에게 [알림] (한 번만)
// E12 모델 고르기 (P4): 앱 기본값·앱 AI·agent 기본값 저장 · 대화 → agent → 앱 순서 (그 엔진 것만) · aiBase · 공통 AI = 앱 AI 설정
// E17 기록 넘기기 (v19 E): 첫 말 뒤에도 엔진 바꿈 → 넘겨받음 지시문 + 기록 파일 + 앞 대화 · 돌아오면 이어 가기 + 못 본 것만 (unseen·handoffText)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';

process.env.CLAUDE_BIN = path.join(os.tmpdir(), 'no-claude-here.exe'); // 공통 AI(제목 요약)가 진짜 claude를 부르지 않게
process.env.LLM_PREWARM = '0'; process.env.AGENT_IDLE_MS = '1500'; process.env.ACORA_UI_SECRET = 'contract-ui'; // 화면 비밀값 (승인 = 사람·바탕화면 앱만, v19 U3 시험이 [허용]을 누름)
delete process.env.AGENT_PERMISSION_MODE; delete process.env.AGENT_MODEL;
const { register, pickEngine, EVENTS, aiOpts, setReady, fullOrder, enginesRoute } = await import('../server/engines/index.mjs');
const { setDefaultAiSource, callModel } = await import('../server/ai/llm.mjs');
const { migrate } = await import('../server/store/migrations.mjs');
const { createWorkspace, unseen, handoffText, HANDOFF_HEAD } = await import('../server/agents/workspace.mjs');

const r = [];
const log = (k, ok, extra = '') => { r.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k}${extra && !ok ? ' — ' + extra : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const poll = async (fn, ms = 5000) => { for (let t = 0; t < ms; t += 30) { const v = await fn(); if (v) return v; await sleep(30); } return fn(); };

// ---------- 가짜 엔진 번역기 (공통 약속만) ----------
const starts = [], sent = [], responses = [], modes = [], intr = [], stopsAsked = [];
let nextExitEarly = false, live = null, fakeOn = true; // fakeOn = 가짜 엔진 설치됨 (E1에서 잠깐 끔)
const emitters = new Map(); // 대화 → 그 세션의 이벤트 쏘기 (엔진이 먼저 내는 이벤트 흉내)
const fakeAdapter = register({
  id: 'fake', label: 'Fake', installed: () => fakeOn, models: async () => [{ id: 'f1', label: 'F1', desc: '', efforts: [] }], status: async () => ({ installed: true }),
  capabilities: () => ({ rules: [], ask: true, hooks: [], mcp: true, skills: false, live: ['mode'] }), complete: async () => ({ ok: false, error: 'fake' }),
  start(opts) {
    starts.push(opts);
    const ev = new EventEmitter(); const emit = (n, v = {}) => ev.emit(n, v); emitters.set(opts.convId, emit);
    let res; const s = { state: opts.resume?.started ? { ...opts.resume } : { n: starts.length, started: false }, resumed: !!opts.resume?.started, skillsRoot: null, alive: true, exited: new Promise((x) => { res = x; }) };
    const end = (code, started) => { if (!s.alive) return; s.alive = false; emit('exit', { code, stderr: 'fake stderr', started }); res(code); };
    s.on = (n, fn) => { ev.on(n, fn); return s; };
    s.send = (text, id) => {
      sent.push({ text, id });
      if (nextExitEarly) { nextExitEarly = false; setTimeout(() => end(1, false), 10); return; }
      setTimeout(() => {
        if (!s.state.started) { s.state = { ...s.state, started: true }; emit('session_start', { state: s.state }); }
        if (text.includes('FOREIGN')) { emit('text', { text: '백그라운드 알림' }); emit('turn_end', { ok: true, error: '', ms: 1, cost: 0, foreign: true }); }
        emit('turn_start', { id });
        emit('message_start'); emit('text', { delta: '부분 ' }); emit('text', { delta: '답' });
        if (text.includes('ASK')) { emit('tool_use', { id: 't1', name: 'Bash', input: { command: 'rm -rf x', description: '지우기' }, background: false }); emit('permission_request', { requestId: 'R1', tool: 'Bash', input: { command: 'rm -rf x' }, suggestions: null }); return; }
        if (text.includes('Q?')) { emit('question', { requestId: 'Q1', tool: 'AskUserQuestion', questions: [{ question: '색은?', options: ['빨강', '파랑'] }] }); return; }
        if (text.includes('SLOW')) { live = { emit, id }; return; }
        emit('text', { text: '먼저 찾아볼게요' });
        emit('tool_use', { id: 't2', name: 'WebSearch', input: { query: '환율' }, background: false });
        emit('tool_result', { id: 't2', isError: false, text: '1달러 1400원' });
        emit('todo', { todos: [{ content: '찾기', status: 'in_progress' }, { content: '정리', status: 'pending' }] });
        emit('text', { text: '끝 답: ' + text.slice(-20) });
        emit('turn_end', { ok: true, error: '', ms: 5, cost: 0.01, foreign: false });
      }, 10);
    };
    s.respond = (id, d) => { responses.push({ id, d, conv: opts.convId }); setTimeout(() => { emit('text', { text: `답 ${id} ${d.behavior}` }); emit('turn_end', { ok: true, error: '', ms: 1, cost: 0, foreign: false }); }, 10); };
    s.interrupt = () => { intr.push(1); if (live) { const l = live; live = null; setTimeout(() => l.emit('turn_end', { ok: false, error: 'interrupted', ms: 1, cost: 0, foreign: false }), 10); } };
    s.close = () => end(0, s.state.started); s.kill = () => end(-1, s.state.started);
    s.stopTask = async (id) => { stopsAsked.push(id); return id === 'w1'; };
    s.setModel = () => true; s.setEffort = () => true; s.setMode = (m) => { modes.push(m); return m !== 'claude'; };
    return s;
  },
});

const ghostStarts = [];
const ghostBase = { installed: () => false, models: async () => [], status: async () => ({ installed: false }), capabilities: () => ({}), complete: async () => ({ ok: false }), start: (o) => { ghostStarts.push(o); throw new Error('설치 안 됨'); } };

// ---------- workspace (메모리 저장소) ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'acora-engine-'));
let D = { version: 1, people: [{ handle: '@나', name: '나' }], agents: [{ id: 'AG-1', name: '조사원', owner: '@나', ai: { engine: 'claude' } }, { id: 'AG-2', name: '정리원', owner: '@나' }, { id: 'AG-3', name: '유령', owner: '@나', ai: { engine: 'ghost' } }, { id: 'AG-4', name: '가짜', owner: '@나', ai: { engine: 'fake' } }], convs: [], messages: [], approvals: [], aiOrder: [{ engine: 'fake' }] };
const loadDomainStore = async () => structuredClone(D);
let q = Promise.resolve(); // 쓰기는 차례대로 (진짜 저장소 store/repo.mjs와 같음)
const mutateDomain = (fn) => { const run = q.then(async () => { const d = structuredClone(D); const result = await fn(d); d.version = (d.version || 0) + 1; D = d; return { domain: D, result: structuredClone(result) }; }); q = run.catch(() => {}); return run; };
const sse = [];
const store = { agentPaths: (id) => ({ files: path.join(tmp, 'agents', id, 'files') }), assistantDir: () => path.join(tmp, 'assistant'), artifactDir: () => null, agentDir: () => null, readInstructions: () => null };
const forSession = []; const caps = { forSession: (o) => { forSession.push(o); return { rules: { allow: [], ask: [], deny: [] }, hooks: [], mcp: {}, skills: null }; }, useLive: () => {}, dropConv: () => {}, fingerprint: () => capFp }; let capFp = 'f0'; // capFp = 능력 묶음 지문 (v19 U2)
let appMode = 'claude';
const ws = createWorkspace({ loadDomainStore, mutateDomain, broadcastSse: (e) => sse.push(e), sendSseTo: (_f, e) => sse.push(e), dataDir: tmp, store, registry: null, caps, permMode: () => appMode });
const msgs = (c) => D.messages.filter((m) => m.channelId === 'conv:' + c.id);
const agentMsgs = (c) => msgs(c).filter((m) => m.authorType === 'agent');
const sessFile = path.join(tmp, 'engines', 'fake', 'sessions.json');
const sessJson = () => { try { return JSON.parse(fs.readFileSync(sessFile, 'utf8')); } catch { return {}; } };

try {
  // E1
  register({ ...ghostBase, id: 'ghost', label: 'Ghost' }); // 등록됐지만 설치 안 된 엔진
  setReady({ fake: true }); // 바탕화면 앱이 넘긴 준비됨: fake만 (claude·codex·ghost는 준비 안 됨)
  D.aiOrder = [{ engine: 'ghost' }]; const cG = await ws.newConv('@나'); D.aiOrder = [{ engine: 'fake' }];
  const c1 = await ws.newConv('@나'), cA = await ws.newConv('@나', 'AG-1'), cB = await ws.newConv('@나', 'AG-2'), cC = await ws.newConv('@나', 'AG-3'), cF = await ws.newConv('@나', 'AG-4');
  log('E1 엔진 고르기: 순서 첫 줄 fake · agent fake · agent claude·ghost(준비 안 됨)는 건너뜀 → 순서의 준비된 첫 엔진 · 첫 줄이 준비 안 됨 → 다음 준비된 엔진(fake) · 모르는 이름은 후보 아님', c1.engine === 'fake' && cA.engine === 'fake' && cB.engine === 'fake' && cC.engine === 'fake' && cF.engine === 'fake'
    && cG.engine === 'fake' && pickEngine('nope', [{ engine: 'ghost' }]) === 'fake' && pickEngine('ghost') === 'fake' && pickEngine() === 'fake' && EVENTS.includes('permission_request'),
    JSON.stringify([c1.engine, cA.engine, cB.engine, cC.engine, cG.engine]));
  {
  // E1b 준비됨은 받은 것만: Claude 로그아웃 + Codex 준비 → codex · 준비된 것 없음·받은 적 없음 → 첫 후보 (agent 엔진이 맨 앞, 없으면 순서 첫 줄)
  setReady({ claude: false, codex: true }); D.aiOrder = undefined;
  const cX = await ws.newConv('@나'), xA = pickEngine('claude', [{ engine: 'fake' }]), xO = pickEngine(undefined, [{ engine: 'claude' }, { engine: 'fake' }, { engine: 'codex' }]);
  setReady({ claude: false, codex: false }); const z1 = pickEngine(undefined, [{ engine: 'codex' }, { engine: 'claude' }]), z2 = pickEngine('ghost', [{ engine: 'fake' }]), z3 = pickEngine();
  setReady(null); const u1 = pickEngine(undefined, [{ engine: 'fake' }]), u2 = pickEngine('ghost', [{ engine: 'fake' }]), u3 = pickEngine(), u4 = pickEngine('nope', [{ engine: 'nope' }]);
  log('E1b Claude 로그아웃 + Codex 준비 → 새 대화 = codex (agent가 claude여도 · 순서 위에 준비 안 된 엔진이 있어도) · 준비된 것 없음 → 첫 줄 · 받은 적 없음(브라우저) → 첫 줄 · 순서 없음 → 등록 순서 첫 엔진',
    cX.engine === 'codex' && xA === 'codex' && xO === 'codex' && z1 === 'codex' && z2 === 'ghost' && z3 === 'claude' && u1 === 'fake' && u2 === 'ghost' && u3 === 'claude' && u4 === 'claude', JSON.stringify({ cX: cX.engine, xA, xO, z1, z2, z3, u1, u2, u3, u4 }));
  // E1c 순서: 저장된 줄 + 빠진 엔진은 등록 순서로 뒤에 · 모르는 이름·겹친 줄은 뺌 · 옛 state(ai 한 줄) → aiOrder 첫 줄
  const fo = fullOrder([{ engine: 'fake', model: 'f1' }, { engine: 'nope' }, { engine: 'fake', model: 'x' }, null]).map((x) => x.engine + (x.model ? ':' + x.model : '')).join();
  const m3 = migrate('state', { schema: 2, ai: { engine: 'fake', model: 'f1', effort: 'high' }, limitResume: 'stop' }), m3n = migrate('state', { schema: 2 });
  log('E1c 순서 채우기(fullOrder) · 옛 state 옮기기(schema 2 → 3): 옛 기본 엔진이 첫 줄(모델·깊이 그대로), 나머지는 등록 순서 · 옛 값 없음 = 등록 순서', fo === 'fake:f1,claude,codex,ghost'
    && m3.changed && !('ai' in m3.value) && m3.value.limitResume === 'stop' && JSON.stringify(m3.value.aiOrder) === JSON.stringify([{ engine: 'fake', model: 'f1', effort: 'high' }]) && fullOrder(m3.value.aiOrder).map((x) => x.engine).join() === 'fake,claude,codex,ghost'
    && !('aiOrder' in m3n.value) && fullOrder(m3n.value.aiOrder).map((x) => x.engine).join() === 'claude,codex,fake,ghost', JSON.stringify({ fo, m3, m3n }));
  }
  setReady({ fake: true }); D.aiOrder = [{ engine: 'fake' }];

  // E2·E3
  await ws.appSay(c1, '안녕 첫 말', '@나', { id: 'x', source: 'test' });
  const a3 = await poll(() => agentMsgs(c1)[0]);
  const st = starts[0], key = 'default:' + c1.id;
  await poll(() => sessJson()[key]?.started);
  log('E2 start opts: system·mode(앱 기본 claude)·resume 없음·caps 묶음(대화별) · session_start → engines\\fake\\sessions.json', !!st && /기본 비서/.test(st.system) && st.mode === 'claude' && st.resume === null && st.convId === c1.id && Array.isArray(st.addDirs) && st.appTools === null
    && forSession[0]?.convId === c1.id && forSession[0].readOnly === false && sessJson()[key]?.started === true && sent[0].id && typeof sent[0].text === 'string', JSON.stringify({ st: st && { ...st, system: st.system.slice(0, 40), caps: !!st.caps }, sess: sessJson() }));
  const deltas = sse.filter((e) => e.type === 'CONV_DELTA' && e.convId === c1.id).map((e) => e.text);
  const plan3 = (D.convs.find((c) => c.id === c1.id).plans || []).find((p) => p.by === 'claude');
  log('E3 한 턴: 부분 답 CONV_DELTA · 도구 → 단계 · 할 일 → AI 계획 bar · 끝 글·ms·cost', a3?.text === '끝 답: ' + '안녕 첫 말'.slice(-20) && a3.steps?.length === 2 && a3.steps[0].t === 'text' && a3.steps[0].text === '먼저 찾아볼게요' && a3.steps[1].t === 'tool' && a3.steps[1].name === 'WebSearch' && a3.steps[1].summary === '환율' && a3.steps[1].input.includes('"query": "환율"') && a3.steps[1].result === '1달러 1400원' && !a3.steps[1].err /* v10 E2 · 답 글은 단계에서 빠짐 */ && a3.ms === 5 && a3.cost === 0.01 && deltas.some((t) => t.includes('부분'))
    && plan3?.nodes.length === 2 && plan3.nodes[0].status === 'in_progress' && D.convs.find((c) => c.id === c1.id).barPlan === plan3.id, JSON.stringify({ plan3, conv: D.convs.find((c) => c.id === c1.id) }));

  // E4 승인 → 엔진이 거둠 · 질문 카드 · 시간 초과
  const c4 = await ws.newConv('@나');
  await ws.appSay(c4, 'ASK 지워 줘', '@나', { id: 'x', source: 'test' });
  const apv = await poll(() => D.approvals.find((x) => x.convId === c4.id && x.status === 'pending'));
  const working4 = ws.convWorking(c4.id);
  emitters.get(c4.id)('request_cancel', { requestId: 'R1' }); // 엔진이 요청을 거둠
  const can4 = await poll(() => D.approvals.find((x) => x.id === apv?.id && x.status === 'expired'), 1000);
  log('E4a 승인 요청 → 대기 승인 기록 (도구·무엇·경고) · 일하는 중 · 엔진이 거두면(request_cancel) 만료 (답 안 보냄)', apv?.tool === 'Bash' && apv.what === 'rm -rf x' && apv.warn === '파일 삭제·덮어쓰기 가능' && working4 === true
    && !!can4 && !responses.some((x) => x.conv === c4.id), JSON.stringify({ apv, can4 }));
  emitters.get(c4.id)('turn_end', { ok: true, error: '', ms: 1, cost: 0, foreign: false });
  const c4b = await ws.newConv('@나');
  await ws.appSay(c4b, 'ASK 또 지워 줘', '@나', { id: 'x', source: 'test' });
  const apv4b = await poll(() => D.approvals.find((x) => x.convId === c4b.id && x.status === 'pending'));
  await sleep(2200); // 쉼 상한(AGENT_IDLE_MS 1.5초)이 지나도 승인 카드는 기다림 (v19 U3: 시간으로 거절하지 않음)
  const still4 = D.approvals.find((x) => x.id === apv4b?.id)?.status === 'pending' && !responses.some((x) => x.conv === c4b.id) && ws.convWorking(c4b.id);
  let st4 = 0; await ws.route({ method: 'POST', headers: { origin: 'http://t', 'x-acora-ui': 'contract-ui' } }, {}, new URL(`http://t/api/approvals/${apv4b?.id}/allow`), { readJsonBody: async () => ({ as: '@나' }), sendJson: (_r, st) => { st4 = st; } }).catch((e) => { st4 = e.statusCode || 500; });
  const rsp4 = responses.find((x) => x.conv === c4b.id);
  const done4 = await poll(() => agentMsgs(c4b).find((m) => /답 R1 allow/.test(m.text)));
  log('E4b 시간이 지나도 승인 카드는 기다림 (만료·거절 없음, 세션 유지) → 늦게 허용해도 respond allow → 턴 끝 글', still4 === true && st4 === 200 && rsp4?.d.behavior === 'allow' && !!done4 && D.approvals.find((x) => x.id === apv4b?.id)?.status === 'allowed', JSON.stringify({ apv4b, still4, st4, rsp4, m: msgs(c4b) }));
  const cq = await ws.newConv('@나');
  await ws.appSay(cq, 'Q? 색 골라', '@나', { id: 'x', source: 'test' });
  const qa = await poll(() => D.approvals.find((x) => x.convId === cq.id && x.status === 'pending'));
  log('E4c 질문 요청 → 질문 카드 (tool·질문·보기)', qa?.tool === 'AskUserQuestion' && qa.questions?.[0]?.question === '색은?' && qa.questions[0].options.length === 2 && qa.what === '색은?', JSON.stringify(qa));

  // E5 남의 턴
  const c5 = await ws.newConv('@나');
  await ws.appSay(c5, 'FOREIGN 다음', '@나', { id: 'x', source: 'test' });
  const m5 = await poll(() => agentMsgs(c5).length >= 2 && agentMsgs(c5));
  log('E5 남의 턴 끝 = 따로 글 (백그라운드 알림), 지금 턴은 이어서 끝 답', m5?.[0]?.text === '백그라운드 알림' && /^끝 답: /.test(m5?.[1]?.text || ''), JSON.stringify(msgs(c5)));

  // E6 멈춤
  const c6 = await ws.newConv('@나');
  await ws.appSay(c6, 'SLOW 오래', '@나', { id: 'x', source: 'test' });
  await poll(() => live);
  const stopped = ws.stopByConv(c6.id);
  const m6 = await poll(() => agentMsgs(c6)[0]);
  log('E6 멈춤 → interrupt → (중단됨) 글 · stopped 표시', stopped === true && intr.length === 1 && /^\(중단됨\)/.test(m6?.text || '') && m6.stopped === true, JSON.stringify(m6));

  // E7 Mode 바꾸기 → setMode · 쉬면 close → 이어 가기
  appMode = 'auto'; ws.permChanged();
  const modeLive = modes.includes('auto');
  const n7 = starts.length;
  await sleep(1800); // AGENT_IDLE_MS 1.5초 → 쉬는 세션 끝냄
  await ws.appSay(c1, '다시 이어서', '@나', { id: 'x', source: 'test' });
  await poll(() => agentMsgs(c1).length >= 2);
  const st7 = starts.slice(n7).find((o) => o.convId === c1.id);
  log('E7 Mode 바꾸기 → setMode(auto) 바로 · 쉬면 끝냄 → 다음 말 = 이어 가기 (resume state = 저장된 것) · 새 모드로 시작', modeLive && st7?.resume?.started === true && st7.resume.n === 1 && st7.mode === 'auto', JSON.stringify({ modes, st7: st7 && { resume: st7.resume, mode: st7.mode } }));

  // E8 시작 전에 끝남
  const c8 = await ws.newConv('@나');
  nextExitEarly = true;
  await ws.appSay(c8, '곧 죽음', '@나', { id: 'x', source: 'test' });
  const m8 = await poll(() => agentMsgs(c8)[0]);
  await sleep(100);
  log('E8 세션이 시작 전에 끝남 → 이어 가기 정보 지움 · 작업 중 종료 글 (엔진 stderr)', /작업 중 종료됐어요/.test(m8?.text || '') && /fake stderr/.test(m8.text) && m8.failed === true && !sessJson()['default:' + c8.id], JSON.stringify({ m8, s: sessJson() }));

  // E9 Automation 전용 대화
  const c9 = await mutateDomain((d) => { const c = { id: 'CONV-wf', title: 'wf', projectId: null, owner: '@나', engine: 'fake', workflowId: 'WF-1', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }; d.convs.push(c); return c; }).then((x) => x.result);
  const nr = responses.length;
  await ws.appSay(c9, 'ASK 지워', '@나', { id: 'x', source: 'test' });
  const r9 = await poll(() => responses.slice(nr).find((x) => x.conv === 'CONV-wf'));
  const st9 = starts.find((o) => o.convId === 'CONV-wf');
  log('E9 Automation 전용 대화: 승인 요청 = 바로 거절 · caps·앱 도구 읽기 전용', r9?.d.behavior === 'deny' && /Automation 실행 중/.test(r9.d.message) && !D.approvals.some((x) => x.convId === 'CONV-wf') && forSession.find((o) => o.convId === 'CONV-wf')?.readOnly === true
    && /Automation 실행 전용/.test(st9?.system || '') && /질문하지 말고 가장 무난한 가정/.test(st9.system), JSON.stringify({ r9 }));

  // E10 고정된 엔진이 설치 안 됨 · 모르는 엔진
  const mk = (id, engine) => mutateDomain((d) => { const c = { id, title: id, projectId: null, owner: '@나', engine, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }; d.convs.push(c); return c; }).then((x) => x.result);
  const n10 = starts.length, cg = await mk('CONV-ghost', 'ghost'), cu = await mk('CONV-nope', 'nope');
  await ws.appSay(cg, '안녕', '@나', { id: 'x', source: 'test' }); await ws.appSay(cu, '안녕', '@나', { id: 'x', source: 'test' });
  const mg = await poll(() => agentMsgs(cg)[0]), mu = await poll(() => agentMsgs(cu)[0]);
  log('E10 고정된 엔진 설치 안 됨 → "이 대화의 엔진(Ghost)이 설치되어 있지 않아요" · 모르는 엔진 → 오류 한 줄 (claude로 안 바꿈) · 세션 안 띄움', mg?.text === '이 대화의 엔진(Ghost)이 설치되어 있지 않아요.' && mg.failed === true
    && /엔진\(nope\)을 알 수 없어요/.test(mu?.text || '') && mu.failed === true && starts.length === n10 && ghostStarts.length === 0, JSON.stringify({ mg, mu }));

  // E11 workspace를 만든 뒤 등록한 엔진: 세션 표를 처음 쓸 때 읽음
  const lateFile = path.join(tmp, 'engines', 'late', 'sessions.json');
  fs.mkdirSync(path.dirname(lateFile), { recursive: true }); fs.writeFileSync(lateFile, JSON.stringify({ 'default:CONV-late': { n: 99, started: true } }));
  const lateStarts = [];
  register({ ...fakeAdapter, id: 'late', label: 'Late', start: (o) => { lateStarts.push(o); return fakeAdapter.start(o); } });
  const cl = await mk('CONV-late', 'late');
  await ws.appSay(cl, '이어서', '@나', { id: 'x', source: 'test' });
  await poll(() => agentMsgs(cl)[0]);
  log('E11 나중에 등록한 엔진도 세션 표를 읽어 이어 감 (resume = 파일의 state)', lateStarts[0]?.resume?.n === 99, JSON.stringify(lateStarts[0]?.resume));

  // E12 모델 고르기 (P4)
  const call = async (method, p, body) => { let out = null; try { await ws.route({ method, headers: { origin: 'http://t', 'x-acora-ui': 'contract-ui' } }, {}, new URL('http://t' + p), { readJsonBody: async () => body, sendJson: (_r, st, b) => { out = { st, ...b }; } }); } catch (e) { out = { st: e.statusCode, error: e.message }; } return out; };
  D.appAi = { engine: 'fake', model: 'old' }; // 옛 앱 AI 값이 남아 있어도 (불러올 때 migrations가 지움) 응답·저장에 다시 나오지 않음
  const s1 = await call('PUT', '/api/settings/ai', { as: '@나', aiOrder: [{ engine: 'fake', model: 'f1', effort: 'high' }], appAi: { engine: 'fake', model: 'f2' } });
  const bad1 = await call('PUT', '/api/settings/ai', { as: '@나', aiOrder: [{ engine: 'nope' }] }), bad2 = await call('PUT', '/api/settings/ai', { as: '@나', aiOrder: [{ engine: 'fake', effort: 'nope' }] }), bad3 = await call('PUT', '/api/settings/ai', { as: '@나', aiOrder: [{ engine: 'fake', model: 'a b' }] });
  const bad4 = await call('PUT', '/api/settings/ai', { as: '@나', aiOrder: [{ engine: 'fake' }, { engine: 'fake' }] }), bad5 = await call('PUT', '/api/settings/ai', { as: '@나', aiOrder: { engine: 'fake' } }), bad6 = await call('PUT', '/api/settings/ai', { as: '@나', aiOrder: [null] });
  const g1 = await call('GET', '/api/settings/ai');
  // 순서 저장·복원: 순서를 바꿔 저장 (줄의 모델·깊이는 그대로) → 다시 읽으면 그 순서 · 새 대화는 순서에서 준비된 첫 엔진 · 되돌림
  const o1 = await call('PUT', '/api/settings/ai', { as: '@나', aiOrder: [{ engine: 'codex' }, { engine: 'fake', model: 'f1', effort: 'high' }] }), og = await call('GET', '/api/settings/ai');
  const oc1 = await ws.newConv('@나'); setReady({ fake: true, codex: true }); const oc2 = await ws.newConv('@나'); setReady({ fake: true });
  const o2 = await call('PUT', '/api/settings/ai', { as: '@나', aiOrder: [{ engine: 'fake', model: 'f1', effort: 'high' }] });
  const ids = (x) => (x?.aiOrder || []).map((y) => y.engine).join();
  log('E12o 순서 저장·복원: 저장 = 등록된 엔진 전체 · 다시 읽어도 같은 순서 · 새 대화 = 순서에서 준비된 첫 엔진 · 겹친 엔진·배열 아님·빈 줄 400', o1?.st === 200 && ids(o1).startsWith('codex,fake,claude') && ids(og) === ids(o1) && og.aiOrder[1].model === 'f1' && D.aiOrder.length === og.aiOrder.length
    && oc1.engine === 'fake' && oc2.engine === 'codex' && ids(o2).startsWith('fake,claude,codex') && bad4?.st === 400 && bad5?.st === 400 && bad6?.st === 400 && sse.some((e) => e.type === 'SETTINGS_UPDATED' && e.aiOrder?.[0]?.engine === 'codex'), JSON.stringify({ o1, og, oc1: oc1.engine, oc2: oc2.engine, o2, bad4, bad5, bad6 }));
  const ag2 = await call('PUT', '/api/agents/AG-2/ai', { as: '@나', engine: 'fake', model: 'f3' }), ag1 = await call('PUT', '/api/agents/AG-1/ai', { as: '@나', engine: 'claude', model: 'opus', effort: 'max' });
  const notMine = await call('PUT', '/api/agents/AG-2/ai', { as: '@남', engine: 'fake' });
  log('E12a 저장: 앱 기본값·agent 기본값 · appAi는 받지도 돌려주지도 않음 · 잘못된 엔진·모델·깊이 400 · 남의 agent 거절', s1?.st === 200 && D.aiOrder?.[0]?.model === 'f1' && !('ai' in D) && D.appAi?.model === 'old' && !('appAi' in s1) && !('appAi' in g1) && !('ai' in g1) && g1?.aiOrder?.[0]?.effort === 'high'
    && bad1?.st === 400 && bad2?.st === 400 && bad3?.st === 400 && ag2?.ai?.model === 'f3' && D.agents.find((a) => a.id === 'AG-2').ai.engine === 'fake' && ag1?.st === 200 && notMine?.st >= 400, JSON.stringify({ s1, bad1, bad2, bad3, g1, ag2, ag1, notMine }));
  const n12 = starts.length;
  const c12a = await ws.newConv('@나', 'AG-2'), c12b = await ws.newConv('@나'), c12c = await ws.newConv('@나', 'AG-1');
  for (const c of [c12a, c12b, c12c]) await ws.appSay(c, '모델 확인', '@나', { id: 'x', source: 'test' });
  await poll(() => [c12a, c12b, c12c].every((c) => agentMsgs(c)[0]));
  const so = (c) => starts.slice(n12).find((o) => o.convId === c.id) || {};
  const v12 = await call('GET', `/api/convs/${c12a.id}/messages?as=${encodeURIComponent('@나')}`);
  log('E12b 대화 → agent → 앱 순서: agent 모델 f3 + 앱 깊이 high · agent 없음 = 앱 f1 · agent 기본값이 다른 엔진(claude opus) = 건너뛰고 앱 f1 · aiBase', c12a.engine === 'fake' && so(c12a).model === 'f3' && so(c12a).effort === 'high'
    && so(c12b).model === 'f1' && c12c.engine === 'fake' && so(c12c).model === 'f1' && so(c12c).effort === 'high' && v12?.conv?.aiBase?.model === 'f3' && v12.conv.engine === 'fake'
    && JSON.stringify(aiOpts('x', { model: 'm' }, { engine: 'x', model: 'n', effort: 'low' })) === JSON.stringify({ model: 'm', effort: 'low' }), JSON.stringify({ a: so(c12a), b: so(c12b), c: so(c12c), base: v12?.conv?.aiBase }));
  // E12e (S4 C10) agent 엔진 순서: {order} = 목록 저장(등록된 엔진 전체) · 새 대화 = agent 순서에서 준비된 첫 엔진 · 그 엔진 줄의 모델 = aiBase · 겹친 엔진 400 · null = 앱 기본값 따름
  const ao = await call('PUT', '/api/agents/AG-2/ai', { as: '@나', order: [{ engine: 'codex' }, { engine: 'fake', model: 'f2' }] }), aoBad = await call('PUT', '/api/agents/AG-2/ai', { as: '@나', order: [{ engine: 'fake' }, { engine: 'fake' }] });
  setReady({ fake: true, codex: true }); const c12o = await ws.newConv('@나', 'AG-2'); setReady({ fake: true }); const c12p = await ws.newConv('@나', 'AG-2');
  const v12p = await call('GET', `/api/convs/${c12p.id}/messages?as=${encodeURIComponent('@나')}`), aoNull = await call('PUT', '/api/agents/AG-2/ai', { as: '@나', order: null }), aoGone = !('ai' in D.agents.find((a) => a.id === 'AG-2'));
  await call('PUT', '/api/agents/AG-2/ai', { as: '@나', engine: 'fake', model: 'f3' }); // 뒤 시험 그대로
  log('E12e agent 엔진 순서 목록', ao?.st === 200 && Array.isArray(ao.ai) && ao.ai[0].engine === 'codex' && ao.ai[1].model === 'f2' && ao.ai.length === D.aiOrder.length && aoBad?.st === 400
    && c12o.engine === 'codex' && c12p.engine === 'fake' && v12p?.conv?.aiBase?.model === 'f2' && aoNull?.st === 200 && aoNull.ai === null && aoGone, JSON.stringify({ ao, aoBad, o: c12o.engine, p: c12p.engine, base: v12p?.conv?.aiBase, aoNull, aoGone }));
  const c12d = await ws.newConv('@나');
  const ghost = await call('PUT', `/api/convs/${c12d.id}/opts`, { as: '@나', engine: 'ghost' });
  await call('PUT', `/api/convs/${c12d.id}/opts`, { as: '@나', model: 'f1', effort: 'low' });
  const sw = await call('PUT', `/api/convs/${c12d.id}/opts`, { as: '@나', engine: 'late' }), cd = D.convs.find((c) => c.id === c12d.id);
  log('E12c 엔진 바꾸기: 설치 안 된 엔진 400 · 바꾸면 모델·깊이 비움', ghost?.st === 400 && sw?.engine === 'late' && cd.engine === 'late' && !cd.model && !cd.effort, JSON.stringify({ ghost, sw, cd }));
  // E17 (v19 E) 기록 넘기기: 첫 말 뒤에도 엔진을 바꿈 → 새 엔진 세션의 첫 글 앞 = 넘겨받음 지시문 + 기록 파일 경로 + 앞 대화 (도구 줄 포함) · 원래 엔진으로 돌아옴 = 옛 세션 이어 가기 + 자리 비운 사이 것만 · 같은 세션의 다음 글 = 붙이지 않음
  const sayWait = async (c, text) => { const n = agentMsgs(c).length; await ws.appSay(c, text, '@나', { id: 'x', source: 'test' }); await poll(() => agentMsgs(c).length > n); return sent[sent.length - 1].text; };
  const nL = lateStarts.length, to1 = await call('PUT', `/api/convs/${c12a.id}/opts`, { as: '@나', engine: 'late' });
  const t1 = await sayWait(c12a, '둘째 말'), hist = (t1.match(/전체 기록 파일: (.+?history.md)/) || [])[1] || '';
  const st1 = lateStarts.slice(nL).find((o) => o.convId === c12a.id), m1 = agentMsgs(c12a).pop();
  const nF = starts.length, to2 = await call('PUT', `/api/convs/${c12a.id}/opts`, { as: '@나', engine: 'fake' });
  const t2 = await sayWait(c12a, '셋째 말'), st2 = starts.slice(nF).find((o) => o.convId === c12a.id), m2 = agentMsgs(c12a).pop();
  const t3 = await sayWait(c12a, '넷째 말');
  log('E17 기록 넘기기 (규칙 하나): 보낸 대화도 엔진 바꿈 200 · 새 엔진 = 지시문 + 기록 파일 + 앞 대화·도구 줄 + 보낸 글 · 돌아옴 = 이어 가기 + 못 본 것만 · 다음 글 = 그대로 · 답 글에 엔진 표시',
    to1?.st === 200 && to1.engine === 'late' && !!st1 && !st1.resume && t1.startsWith(HANDOFF_HEAD) && t1.includes('- 주인: 모델 확인') && t1.includes('[도구 WebSearch') && t1.endsWith('둘째 말') && !t1.includes('- 주인: 둘째 말')
    && !!hist && fs.existsSync(hist) && fs.readFileSync(hist, 'utf8').includes('1달러 1400원') && m1?.engine === 'late'
    && to2?.st === 200 && st2?.resume?.started === true && t2.startsWith(HANDOFF_HEAD) && t2.includes('- 주인: 둘째 말') && !t2.includes('- 주인: 모델 확인') && t2.endsWith('셋째 말') && m2?.engine === 'fake' && m2.model === 'f3'
    && t3 === '넷째 말', JSON.stringify({ to1, st1: !!st1, t1: t1.slice(0, 400), hist, m1: m1?.engine, to2, r2: st2?.resume, t2: t2.slice(0, 400), t3 }));
  // E17b 넘기는 글 (순수 함수): 한도 안에 드는 최근 글만 (넘친 수는 한 줄, 요약 없음) · 이어 가는 세션이 자리를 비우지 않았으면 없음 · 표시 없는 옛 답은 남의 답으로 세지 않음 · 새 맥락 노드의 답(side)은 못 본 것
  const H = (text) => ({ authorType: 'human', text }), A = (engine, text, x = {}) => ({ authorType: 'agent', text, ...(engine ? { engine } : {}), ...x });
  const hm = [H('q1'), A('a', 'r1'), H('q2'), A('b', 'r2', { model: 'gpt' }), H('q3'), A('b', 'r3'), H('q4')];
  const cut = handoffText([H('가'.repeat(50)), A('a', '나'.repeat(50)), H('끝')], { max: 80 });
  log('E17b unseen·handoffText: 새 세션 = 전부 · 돌아옴 = 남의 주고받기부터 · 자리 안 비움 = 없음 · 옛 답(표시 없음)만 = 없음 · side 답 = 못 본 것 · 한도 넘친 앞 글은 수만',
    unseen(hm, 'a', false).length === 7 && unseen(hm, 'a', true).map((m) => m.text).join() === 'q2,r2,q3,r3,q4' && unseen(hm, 'b', true).length === 0 && unseen([H('q'), A('', 'old'), H('q2')], 'a', true).length === 0
    && unseen([H('q'), A('a', 'r'), A('a', 's', { side: 'NODE-1' })], 'a', true).map((m) => m.text).join() === 's'
    && cut.includes('(앞의 글 1개는 기록 파일에만 있음)') && cut.includes('- 주인: 끝') && !cut.includes('가가') && handoffText(hm.slice(3, 4)).includes('- AI (gpt): r2'), cut);
  const calls = []; fakeAdapter.complete = async (o) => { calls.push(o); return { ok: true, output: 'x' }; }; fakeAdapter.fastModel = 'fq';
  let src = [{ engine: 'fake', model: 'f1', effort: 'high' }]; setDefaultAiSource(async () => src);
  await callModel({ prompt: 'a' }); src = null; await callModel({ prompt: 'b' }); src = [{ engine: 'nope' }]; await callModel({ prompt: 'c' }); await callModel({ prompt: 'd', model: 'm9' });
  const mig = migrate('state', { schema: 1, ai: { engine: 'fake' }, appAi: { engine: 'fake', model: 'f2' } }).value;
  setReady({ codex: true }); const before = calls.length; src = [{ engine: 'fake' }, { engine: 'codex' }]; const viaCodex = await callModel({ prompt: 'e' }).catch((e) => ({ error: String(e) })); setReady({ fake: true }); // 순서 첫 줄(fake)이 준비 안 됨 → 앱 AI도 준비된 codex로 (fake는 안 불림)
  log('E12d 공통 AI = 대화와 같은 순서: 그 엔진의 fastModel(대화용 모델 f1 아님) · 순서 없음·모르는 엔진 = 준비된 첫 엔진 · 부르는 쪽 모델이 먼저 · 첫 줄이 준비 안 됨 → 다음 준비된 엔진 · 옛 appAi·ai는 불러올 때 옮김',
    calls.map((c) => c.model).join() === 'fq,fq,fq,m9' && calls.length === before && !!viaCodex && !('appAi' in mig) && !('ai' in mig) && mig.aiOrder?.[0]?.engine === 'fake', JSON.stringify({ calls, mig, viaCodex }));
  // E13 (R1) Plugins 약속(inventory·catalog·setEnabled)을 안 쓴 엔진 = 그 엔진에서 온 항목 없음 · 켜고 끌 것 없음 (register가 채움, 쓴 엔진 것은 그대로)
  const bare = register({ id: 'bare', label: 'Bare', installed: () => true }), own = async () => 'mine', has = register({ id: 'has', label: 'Has', installed: () => true, inventory: own });
  const inv13 = await bare.inventory({ fresh: true }), cat13 = await bare.catalog(), set13 = await bare.setEnabled('plugin', 'x@y', false).then(() => null, (e) => e);
  log('E13 Plugins 약속 없는 엔진: 빈 목록·빈 마켓·켜고 끄기 400 (규칙 한 곳 = register)', ['plugins', 'mcp', 'skills', 'connectors'].every((k) => Array.isArray(inv13[k]) && !inv13[k].length) && inv13.checkedAt === null && inv13.checking === false
    && cat13.items.length === 0 && cat13.refreshing === false && set13?.statusCode === 400 && set13.message === 'INVALID_TARGET' && has.inventory === own, JSON.stringify({ inv13, cat13, set13: set13?.message }));
  // E14
  const custom = fs.mkdtempSync(path.join(os.tmpdir(), 'acora-work-')), gone = path.join(custom, '없어진 폴더');
  D.agents.push({ id: 'AG-5', name: '지정', owner: '@나', folder: custom, ai: { engine: 'fake' } }, { id: 'AG-6', name: '없음', owner: '@나', folder: gone, ai: { engine: 'fake' } });
  const n0 = starts.length, c14a = await ws.newConv('@나', 'AG-4'), c14b = await ws.newConv('@나', 'AG-5'), c14c = await ws.newConv('@나', 'AG-6');
  await ws.appSay(c14a, '기본 폴더', '@나', { id: 'x', source: 'test' }); await poll(() => agentMsgs(c14a)[0]);
  await ws.appSay(c14b, '지정 폴더', '@나', { id: 'x', source: 'test' }); await poll(() => agentMsgs(c14b)[0]);
  const n1 = starts.length; await ws.appSay(c14c, '없는 폴더', '@나', { id: 'x', source: 'test' }); const m14 = await poll(() => agentMsgs(c14c)[0]);
  const sA = starts.find((x) => x.convId === c14a.id), sB = starts.find((x) => x.convId === c14b.id);
  log('E14 작업 폴더 = cwd: 기본 비서·agent 기본·지정 폴더 · 자료 add-dir 없음 · 없는 폴더 = 띄우지 않고 한 줄 오류', st.cwd === path.join(tmp, 'assistant') && sA?.cwd === path.join(tmp, 'agents', 'AG-4', 'files') && sB?.cwd === path.resolve(custom)
    && starts.slice(n0).every((x) => !x.addDirs.length) && !/자료 폴더/.test(sA?.system || '') && /작업 폴더/.test(sA?.system || '') && n1 === n0 + 2 && starts.length === n1 && m14?.text === '작업 폴더를 찾을 수 없어요' && m14.failed === true,
    JSON.stringify({ c1: st.cwd, a: sA?.cwd, b: sB?.cwd, dirs: starts.slice(n0).map((x) => x.addDirs), m14, n: [n0, n1, starts.length] }));
  fs.rmSync(custom, { recursive: true, force: true });

  // E15 뒤에서 도는 작업
  const c15 = await ws.newConv('@나');
  await ws.appSay(c15, '뒤에서 돌려 줘', '@나', { id: 'x', source: 'test' }); await poll(() => agentMsgs(c15)[0]);
  const em15 = emitters.get(c15.id), n15 = starts.length, upd = () => sse.filter((e) => e.type === 'CONV_UPDATED' && e.convId === c15.id).at(-1);
  em15('background', { tasks: [{ id: 'w1', type: 'local_workflow', description: '글 191개 쓰기' }, { id: 'b1', type: 'local_bash', description: '' }] });
  const u1 = await poll(() => (upd()?.bg?.length ? upd() : null));
  const same15 = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  await sleep(2200); // 쉬는 시간(1.5초)이 지나도
  await ws.appSay(c15, '되고 있나', '@나', { id: 'x', source: 'test' }); await poll(() => agentMsgs(c15).length >= 2);
  const kept = starts.length === n15, saved = D.convs.find((c) => c.id === c15.id).bg?.length;
  const stop15 = ws.stopByConv(c15.id); // 뒤 작업만 남음 → 멈춤 버튼은 아무것도 안 함 (턴 없음)
  const ok15 = await ws.stopTask(c15.id, 'w1'), no15 = await ws.stopTask(c15.id, 'zz'), none15 = await ws.stopTask('CONV-없음', 'w1');
  const alive15 = starts.length === n15 && !!D.convs.find((c) => c.id === c15.id).bg?.length;
  emitters.get(c15.id)('exit', { code: 1, stderr: '', started: true }); // 세션이 끝남 (오류·앱 종료)
  const lost = await poll(() => agentMsgs(c15).find((m) => /뒤에서 돌던 작업 2개/.test(m.text)));
  const cv15 = D.convs.find((c) => c.id === c15.id), u2 = upd();
  await ws.appSay(c15, '어떻게 됐어', '@나', { id: 'x', source: 'test' }); await poll(() => agentMsgs(c15).length >= 4);
  const told = sent.at(-1).text, again = starts.length === n15 + 1;
  await ws.appSay(c15, '한 번 더', '@나', { id: 'x', source: 'test' }); await poll(() => agentMsgs(c15).length >= 5);
  emitters.get(c15.id)('background', { tasks: [{ id: 'w2', type: 'local_agent', description: '짧은 일' }] }); await sleep(100);
  emitters.get(c15.id)('background', { tasks: [] }); const n15b = starts.length;
  await sleep(1900); await ws.appSay(c15, '쉰 뒤', '@나', { id: 'x', source: 'test' }); await poll(() => agentMsgs(c15).length >= 6);
  log('E15 뒤 작업: 턴 끝나도 세션 유지(일하는 중·bg 목록) · 저장 · 멈춤 버튼은 안 끊음 · stopTask = 엔진에 넘김 · 세션 끝 = 대화 한 줄 + 다음 말에 [알림] 한 번 · 다 끝나면 쉬다 끝냄',
    u1?.working === true && u1.bg?.length === 2 && !u1.doing && kept && saved === 2 && stop15 === false && ok15 === true && no15 === false && none15 === false && same15(stopsAsked, ['w1', 'zz']) && alive15 && lost?.failed === true && /글 191개 쓰기/.test(lost.text) && !cv15.bg && u2?.working === false
    && again && /^\[알림\] 앞서 뒤에서 돌리던 작업\(글 191개 쓰기, local_bash\)/.test(told) && told.endsWith('어떻게 됐어') && !/\[알림\]/.test(sent.at(-2)?.text === told ? '' : sent.filter((x) => x.text.includes('한 번 더')).at(-1).text) && !D.convs.find((c) => c.id === c15.id).bgLost
    && starts.length === n15b + 1,
    JSON.stringify({ u1: u1 && { w: u1.working, d: u1.doing, bg: u1.bg?.length }, kept, saved, stop15, ok15, no15, none15, stopsAsked, alive15, lost: lost?.text, bg: cv15.bg, u2w: u2?.working, again, told: told.slice(0, 90), starts: [n15, n15b, starts.length] }));

  // E16 (v19 U2) 능력 묶음 지문: 바뀌면 쉬는 세션은 바로 끝남 → 다음 말이 새 세션(이어 가기) · 일하는 세션은 그 턴이 끝난 뒤 · 안 바뀌면 같은 세션
  const c16 = await ws.newConv('@나');
  await ws.appSay(c16, '처음', '@나', { id: 'x', source: 'test' }); await poll(() => agentMsgs(c16).length >= 1);
  const n16 = starts.length;
  await ws.appSay(c16, '같은 세션', '@나', { id: 'x', source: 'test' }); await poll(() => agentMsgs(c16).length >= 2); const same16 = starts.length === n16;
  capFp = 'f1'; ws.capsChanged();
  await ws.appSay(c16, '새 묶음', '@나', { id: 'x', source: 'test' }); await poll(() => agentMsgs(c16).length >= 3);
  const idle16 = starts.length === n16 + 1 && starts.at(-1).convId === c16.id && starts.at(-1).resume?.started === true;
  await ws.appSay(c16, 'ASK 일하는 중', '@나', { id: 'x', source: 'test' }); const a16 = await poll(() => D.approvals.find((x) => x.convId === c16.id && x.status === 'pending'));
  capFp = 'f2'; ws.capsChanged(); const busy16 = starts.length === n16 + 1 && ws.convWorking(c16.id); // 일하는 중 = 안 끊음
  await ws.route({ method: 'POST', headers: { origin: 'http://t', 'x-acora-ui': 'contract-ui' } }, {}, new URL(`http://t/api/approvals/${a16?.id}/allow`), { readJsonBody: async () => ({ as: '@나' }), sendJson: () => {} }).catch(() => {});
  await poll(() => agentMsgs(c16).length >= 4);
  await ws.appSay(c16, '답 뒤', '@나', { id: 'x', source: 'test' }); await poll(() => agentMsgs(c16).length >= 5);
  log('E16 능력 지문: 같으면 같은 세션 · 바뀌면 쉬는 세션 바로 새로(이어 가기) · 일하는 세션은 답 뒤', same16 && idle16 && busy16 && starts.length === n16 + 2 && starts.at(-1).resume?.started === true, JSON.stringify({ same16, idle16, busy16, n: [n16, starts.length] }));

  // E17 (v19 U5) 모델 목록을 못 받은 엔진 = 그 줄에 error (빈 목록으로 숨기지 않음)
  register({ ...fakeAdapter, id: 'nomodels', label: 'NoModels', models: async () => { throw new Error('인터넷 끊김'); } });
  let list17 = null; await enginesRoute({ method: 'GET', headers: {} }, {}, new URL('http://t/api/engines'), { sendJson: (_r, _st, b) => { list17 = b; } });
  const e17 = list17?.engines.find((e) => e.id === 'nomodels'), f17 = list17?.engines.find((e) => e.id === 'fake');
  log('E17 GET /api/engines: 모델 목록 실패 = 그 엔진 줄 error · 다른 엔진은 그대로', e17?.error === '인터넷 끊김' && e17.models.length === 0 && f17?.models.length === 1 && !('error' in f17), JSON.stringify({ e17, f17 }));

  // E18 (v19 U6) [적용] 실패 = 그 시도의 오류 줄, 제안은 pending 그대로 → 다시 [적용]하면 적용 (applyProposal = 가짜: 첫 번째만 실패)
  let fail18 = true; ws.setTools({ applyProposal: async () => { if (fail18) { fail18 = false; throw new Error('잠깐 실패'); } return '바꿈'; } });
  const c18 = await ws.newConv('@나');
  const pid = await ws.propose({ convId: c18.id, owner: '@나', agentId: 'assistant', kind: 'agent_update', args: {}, title: '지침 바꾸기', lines: ['지침: 새 글'] });
  const apply18 = async () => { let out = null; await ws.route({ method: 'POST', headers: { origin: 'http://t', 'x-acora-ui': 'contract-ui' } }, {}, new URL(`http://t/api/proposals/${pid}/apply`), { readJsonBody: async () => ({ as: '@나' }), sendJson: (_r, st, b) => { out = { st, ...b }; } }).catch((e) => { out = { st: e.statusCode, error: e.message }; }); return out; };
  const a1_18 = await apply18(), p1_18 = { ...D.proposals.find((x) => x.id === pid) }, m1_18 = { ...D.messages.find((x) => x.proposal?.id === pid).proposal };
  const a2_18 = await apply18(), p2_18 = D.proposals.find((x) => x.id === pid), m2_18 = D.messages.find((x) => x.proposal?.id === pid).proposal, a3_18 = await apply18();
  log('E18 [적용] 실패 → 400 + 오류 줄 · 제안 pending 그대로 (카드에도 error) → 다시 [적용] 200 applied (error 지움) · 그 뒤는 409', a1_18?.st === 400 && a1_18.error === 'PROPOSAL_FAILED' && a1_18.reason === '잠깐 실패' && p1_18.status === 'pending' && p1_18.error === '잠깐 실패' && m1_18.status === 'pending' && m1_18.error === '잠깐 실패'
    && a2_18?.st === 200 && p2_18.status === 'applied' && !('error' in p2_18) && m2_18.status === 'applied' && !('error' in m2_18) && a3_18?.st === 409, JSON.stringify({ a1_18, p1_18, m1_18, a2_18, m2_18, a3_18 }));
} finally {
  ws.quit();
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${r.filter(Boolean).length}/${r.length} 통과`);
process.exit(r.every(Boolean) ? 0 : 1);
