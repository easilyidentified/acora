// 권한 모드 + Workflow AI 단계 승인 시험 (docs/specs/batch-perm.md). 진짜 claude는 부르지 않음: 가짜 claude(tests/fake-claude.mjs)를 node로 실행
//   서버 env: CLAUDE_BIN=<node.exe> + ACORA_TEST_CLAUDE_ARGS=["tests/fake-claude.mjs"] (시험 전용), AGENT_IDLE_MS=3000 (승인 시간 초과 시험), 화면 비밀값 ACORA_UI_SECRET
// P1 기본 인자 --permission-mode manual · P2 설정 변경 403(AI 요청·비밀값 없음)·400 · P3 대화 승인 기록(what·warn·detail) + 사람만 허용
// P18 Bots 화면(via bots) = 짧게·자율 말투만, Mode는 강제하지 않음 (11-26)
// P21 Claude 정보·대화 모델·생각 깊이·첨부 (11-27)
// P19 대화·agent Mode (대화 > agent > 앱) · 넓히기 사람·바탕화면만 · 도는 세션은 set_permission_mode로 바로 · P20 Claude '다시 묻지 않음' 제안 그대로
// P4 설정 auto → 새 세션 auto (쉬는 세션은 끝내고 다음 말부터) · P5 Workflow AI 단계 승인 생성(알림·runAt·node·경고)→허용→계속 (도구 묶음 = 일반 대화)
// P6 거절 → AI 계속 · P7 시간 초과 → 단계 실패 '승인 시간 초과' + 만료 · P8 Workflow 지우기 → 승인 기록도 지움 (허용 404)
// P9 auto → manual: 돌던 Workflow 단계는 멈추지 않고 바로 manual (11-26) · P10 처리된 승인은 detail 없음 · P11 일반 서버 모드(비밀값 없음): auto·승인 403 DESKTOP_ONLY, manual은 됨
// 사용: node tests/perm_api.mjs   (PORT=4315 기본, TEST_DIR로 임시 폴더 지정)
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-perm-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, 'store.json'), JSON.stringify({ version: 1, people: [{ handle: '@나', name: '나' }] }));
const LOG = path.join(DIR, 'fake-claude-argv.txt');
const UI_SECRET = 'ui-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, ms = 8000) => { for (let t = 0; t < ms; t += 150) { const v = await fn(); if (v) return v; await sleep(150); } return fn(); };
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_UI_SECRET: UI_SECRET, LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0', AGENT_IDLE_MS: '3000',
  CLAUDE_BIN: process.execPath, ACORA_TEST_CLAUDE_ARGS: JSON.stringify([path.join(ROOT, 'tests', 'fake-claude.mjs')]), FAKE_CLAUDE_LOG: LOG };
delete env.AGENT_PERMISSION_MODE; delete env.WORKFLOW_AGENT_MOCK; // 가짜 agent가 아니라 진짜 agentTurn(가짜 claude)으로
let srv = null, srvLog = '';
const startSrv = (e) => { srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: e }); srv.stderr.on('data', (d) => { srvLog += d; }); };
const waitSrv = async () => { for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/canvases')).ok) return; } catch {} await sleep(250); } };
const stopSrv = async () => { try { execSync(`taskkill /pid ${srv.pid} /T /F`, { stdio: 'ignore' }); } catch {} for (let i = 0; i < 40; i++) { try { await fetch(BASE + '/api/canvases'); } catch { return; } await sleep(250); } };
startSrv(env);
const api = async (method, p, body, headers = {}) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { text: t }; } return { status: r.status, body: j }; };
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`;
const H = { origin: BASE, 'x-acora-ui': UI_SECRET }; // 사람(바탕화면 앱 화면) 머리
const argvs = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const pm = (a) => a?.[a.indexOf('--permission-mode') + 1];
const modes = () => (fs.existsSync(LOG + '.mode') ? fs.readFileSync(LOG + '.mode', 'utf8').trim().split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l).mode) : []); // 도는 세션에 보낸 set_permission_mode (11-26)
const convMsgs = async (id) => (await api('GET', `/api/convs/${id}/messages?${Q}`)).body;
const agentReply = (id, re) => poll(async () => { const d = await convMsgs(id); return d.messages?.filter((m) => m.authorType === 'agent').find((m) => re.test(m.text)); });
const pendingOf = (wf) => poll(async () => (await api('GET', `/api/approvals?${Q}&workflowId=${wf}`)).body.approvals?.[0]);
const lastRun = (wf) => poll(async () => { const r = (await api('GET', `/api/workflows/${wf}/runs?${Q}`)).body; return !r.running && r.runs?.[0]; }, 12000);

try {
  await waitSrv();

  // P1 기본 (11-25): 설정 claude = 내 Claude Code 설정을 따름 → 새 대화 세션 인자에 --permission-mode 없음 (거부 규칙은 맨 끝 그대로)
  const g0 = await api('GET', '/api/settings/permission');
  const c1 = (await api('POST', '/api/convs', { as: ME })).body.conv;
  await api('POST', `/api/convs/${c1.id}/messages`, { as: ME, text: '안녕' });
  const r1 = await agentReply(c1.id, /가짜 답/);
  const a1 = argvs()[0];
  log('P1 기본 claude: --permission-mode 없음', g0.body.mode === 'claude' && !!r1 && !a1.includes('--permission-mode') && a1.includes('--disallowedTools'), `설정 ${g0.body.mode} 답 ${!!r1} 인자 ${a1.includes('--permission-mode') ? pm(a1) : '없음'}`);

  // P18 (11-26) Bots 화면 = 같은 대화, 보이는 방식만 다름: via bots → 짧게·자율 말투(세션에만, 저장 글엔 없음). Mode는 화면이 정하지 않음 (앱 기본값 그대로, 세션 다시 안 띄움)
  {
    const c = (await api('POST', '/api/convs', { as: ME })).body.conv, n0 = argvs().length;
    await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text: '봇에서 안녕', via: 'bots' });
    const rb = await agentReply(c.id, /먼저 묻는다/);
    const ab = argvs()[n0], d1 = await convMsgs(c.id);
    await sleep(300);
    await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text: '에이전트 화면에서' });
    const ra = await agentReply(c.id, /에이전트 화면에서$/);
    const d2 = await convMsgs(c.id);
    log('P18 Bots 화면 말투만, Mode 강제 없음', !!rb && !!ab && !ab.includes('--permission-mode') && d1.conv.surface === 'bots' && d1.messages.find((m) => m.authorType === 'human')?.text === '봇에서 안녕'
      && !!ra && argvs().length === n0 + 1 && d2.conv.surface === 'agent',
      JSON.stringify({ rb: rb?.text, m1: ab && pm(ab), s1: d1.conv.surface, ra: ra?.text, spawns: argvs().length - n0, s2: d2.conv.surface }));
  }

  // P2 설정 변경은 사람만: AI 도구 머리 · X-Agent-Id · 화면 비밀값 없음 · Origin 없음 → 403, 모르는 모드 400. 바뀌지 않음
  const nAI = await api('PUT', '/api/settings/permission', { as: ME, mode: 'auto' }, { ...H, 'x-origin-id': 'app-tools' });
  const nAg = await api('PUT', '/api/settings/permission', { as: ME, mode: 'auto' }, { ...H, 'x-agent-id': 'AG-x' });
  const nUi = await api('PUT', '/api/settings/permission', { as: ME, mode: 'auto' }, { origin: BASE });
  const nOr = await api('PUT', '/api/settings/permission', { as: ME, mode: 'auto' }, { 'x-acora-ui': UI_SECRET });
  const nMd = await api('PUT', '/api/settings/permission', { as: ME, mode: 'bypassPermissions' }, H);
  const g1 = await api('GET', '/api/settings/permission');
  log('P2 AI 요청으로 설정 변경 403', [nAI, nAg, nUi, nOr].every((r) => r.status === 403 && r.body.error === 'HUMAN_ONLY') && nMd.status === 400 && nMd.body.error === 'INVALID_MODE' && g1.body.mode === 'claude',
    `${[nAI, nAg, nUi, nOr, nMd].map((r) => r.status).join(',')} 지금 ${g1.body.mode}`);

  // P3 대화 승인: 기록 what·warn·detail · AI 머리 허용 403 · 사람 허용 → 도구 허용됨
  await api('POST', `/api/convs/${c1.id}/messages`, { as: ME, text: 'TOOL:Bash 지워 줘' });
  const ca = await poll(async () => (await convMsgs(c1.id)).approvals?.find((x) => x.status === 'pending'));
  const caAI = ca && await api('POST', `/api/approvals/${ca.id}/allow`, { as: ME }, { ...H, 'x-origin-id': 'app-tools' });
  const caOk = ca && await api('POST', `/api/approvals/${ca.id}/allow`, { as: ME }, H);
  const r3 = await agentReply(c1.id, /도구 허용됨/);
  log('P3 대화 승인 what·경고·자세히 + 사람만', ca?.what === 'rm -rf build' && ca.note === '빌드 폴더 지우기' && ca.warn === '파일 삭제·덮어쓰기 가능' && /rm -rf build/.test(ca.detail) && ca.convId === c1.id
    && caAI?.status === 403 && caOk?.status === 200 && caOk.body.approval?.status === 'allowed' && !!r3, `${JSON.stringify(ca)?.slice(0, 160)} AI ${caAI?.status} 허용 ${caOk?.status} 답 ${!!r3}`);

  // P4 설정 auto (사람) → SSE·GET auto → 새 대화 세션 auto. 쉬던 세션(c1)은 끝나고 다음 말부터 auto로 이어감 (--resume)
  const n0 = argvs().length;
  const up = await api('PUT', '/api/settings/permission', { as: ME, mode: 'auto' }, H);
  const g2 = await api('GET', '/api/settings/permission');
  const c2 = (await api('POST', '/api/convs', { as: ME })).body.conv;
  await api('POST', `/api/convs/${c2.id}/messages`, { as: ME, text: '자동 모드 대화' });
  await agentReply(c2.id, /가짜 답: 자동 모드 대화/);
  await api('POST', `/api/convs/${c1.id}/messages`, { as: ME, text: '이어서' });
  await agentReply(c1.id, /가짜 답: .*이어서/);
  const new4 = argvs().slice(n0);
  const resumed = new4.find((a) => a.includes('--resume'));
  log('P4 설정 auto → 새 세션 auto', up.status === 200 && up.body.mode === 'auto' && g2.body.mode === 'auto' && new4.length >= 1 && new4.every((a) => pm(a) === 'auto'),
    `PUT ${up.status} 새 세션 ${new4.map(pm).join(',')} 이어감 ${!!resumed}`);
  await api('PUT', '/api/settings/permission', { as: ME, mode: 'manual' }, H);

  // P5 Workflow AI 단계: 승인 기록(workflowId·runAt·node·경고) + 알림 → 허용 → 단계 계속(답 글 = 출력). 도구 묶음 = 일반 대화(APP_MCP_ARGS, 읽기 전용 아님)
  const ag = (await api('POST', '/api/agents', { as: ME, name: '권한시험' + Date.now().toString(36).slice(-4), role: '시험', visibility: 'public' })).body.agent;
  const flow = (prompt) => ({ nodes: [{ id: 'go', type: 'trigger.manual' }, { id: 'a', type: 'agent', config: { projectId: ag.id, prompt } }], edges: [{ from: ['go', 'out'], to: ['a', 'in'] }] });
  const wf = (await api('POST', '/api/workflows', { as: ME, name: '승인 시험', agentId: ag.id, flow: flow('TOOL:Write 파일 써 줘') })).body.workflow;
  const n5 = argvs().length;
  const run5 = await api('POST', `/api/workflows/${wf.id}/run`, { as: ME });
  const wa = await pendingOf(wf.id);
  const nt = (await api('GET', `/api/workflows/notices?${Q}`)).body.notices || [];
  const ta = argvs()[n5] || [];
  const allowed = (ta[ta.indexOf('--allowedTools') + 1] || '');
  const waOk = wa && await api('POST', `/api/approvals/${wa.id}/allow`, { as: ME }, H);
  const run5r = await lastRun(wf.id);
  const out5 = run5r?.steps?.find((s) => s.node === 'a');
  log('P5 Workflow AI 단계 승인→허용→계속', run5.status === 202 && wa?.workflowId === wf.id && wa.node === 'a' && !!wa.runAt && wa.tool === 'Write' && wa.warn === '파일 수정: C:/tmp/fake.txt' && !wa.convId
    && nt.some((n) => n.workflowId === wf.id && n.level === 'warn' && /승인 대기/.test(n.text)) && pm(ta) === 'manual' && allowed.split(',').includes('mcp__acora__list_org') && !allowed.split(',').some((t) => /image_fetch|memory_write/.test(t)) /* 11-27 규칙 1 */ && ta.includes('--no-session-persistence')
    && waOk?.status === 200 && run5r?.status === 'ok' && /도구 허용됨/.test(out5?.out || ''),
    `run ${run5.status} 승인 ${JSON.stringify(wa)?.slice(0, 140)} 알림 ${nt.length} 인자 ${pm(ta)}/${allowed} 허용 ${waOk?.status} 결과 ${run5r?.status} ${String(out5?.out).slice(0, 60)}`);

  // P6 거절 → 그 도구만 거절, AI는 계속 (단계 성공, 답 글에 거절 사유)
  await api('POST', `/api/workflows/${wf.id}/run`, { as: ME });
  const wb = await pendingOf(wf.id);
  const wbNo = wb && await api('POST', `/api/approvals/${wb.id}/deny`, { as: ME }, H);
  const run6 = await lastRun(wf.id);
  log('P6 Workflow 승인 거절 → AI 계속', wbNo?.status === 200 && wbNo.body.approval?.status === 'denied' && run6?.status === 'ok' && run6.id !== run5r?.id && /도구 거절됨: 주인이 거부했습니다/.test(run6.steps?.find((s) => s.node === 'a')?.out || ''),
    `거절 ${wbNo?.status} 결과 ${run6?.status}`);

  // P7 시간 초과 (AGENT_IDLE_MS 3초): deny + 단계 실패 '승인 시간 초과' + 승인 만료 + 실패 알림(쉬운 말)
  await api('POST', `/api/workflows/${wf.id}/run`, { as: ME });
  const wc = await pendingOf(wf.id);
  const run7 = await lastRun(wf.id);
  const left7 = await poll(async () => { const l = (await api('GET', `/api/approvals?${Q}&workflowId=${wf.id}`)).body.approvals || []; return !l.length && l; }, 3000) || (await api('GET', `/api/approvals?${Q}&workflowId=${wf.id}`)).body.approvals || []; // 만료 기록은 실행 실패 뒤 비동기로 저장됨
  const late = wc && await api('POST', `/api/approvals/${wc.id}/allow`, { as: ME }, H);
  const nt7 = (await api('GET', `/api/workflows/notices?${Q}`)).body.notices || [];
  log('P7 승인 시간 초과 → 단계 실패', !!wc && run7?.status === 'error' && run7.steps?.find((s) => s.node === 'a')?.error === '승인 시간 초과' && !left7.length && late?.status === 409
    && nt7.some((n) => n.level === 'error' && n.workflowId === wf.id && /승인을 제때 받지 못해 멈췄어요/.test(n.text)), `결과 ${run7?.status} ${run7?.steps?.find((s) => s.node === 'a')?.error} 남음 ${left7.length} 늦은 허용 ${late?.status}`);

  // P8 Workflow 지우기 → 그 Workflow의 승인 기록도 지움 (허용하면 404)
  await api('POST', `/api/workflows/${wf.id}/run`, { as: ME });
  const wd = await pendingOf(wf.id);
  const del = await api('DELETE', `/api/workflows/${wf.id}?${Q}`);
  const gone = await poll(async () => !((await api('GET', `/api/approvals?${Q}`)).body.approvals || []).some((x) => x.id === wd?.id));
  const late8 = wd && await api('POST', `/api/approvals/${wd.id}/allow`, { as: ME }, H);
  const kept8 = (JSON.parse(fs.readFileSync(path.join(DIR, 'store.json'), 'utf8')).approvals || []).filter((x) => x.workflowId === wf.id).length;
  log('P8 Workflow 지우기 → 승인 기록도 지움', !!wd && del.status === 200 && gone && late8?.status === 404 && kept8 === 0, `지움 ${del.status} 없어짐 ${gone} 허용 ${late8?.status} 남은 기록 ${kept8}`);

  // P9 (11-26) auto → manual: 돌던 Workflow 단계(승인 대기 중)는 멈추지 않고 그 세션 Mode만 바로 manual (set_permission_mode) → 허용하면 계속
  const wf9 = (await api('POST', '/api/workflows', { as: ME, name: '모드 전환 시험', agentId: ag.id, flow: flow('TOOL:Write 파일 써 줘') })).body.workflow;
  await api('PUT', '/api/settings/permission', { as: ME, mode: 'auto' }, H);
  await api('POST', `/api/workflows/${wf9.id}/run`, { as: ME });
  const w9 = await pendingOf(wf9.id);
  const back9 = await api('PUT', '/api/settings/permission', { as: ME, mode: 'manual' }, H);
  const set9 = await poll(() => modes().includes('manual'), 3000);
  const ok9 = await api('POST', `/api/approvals/${w9?.id}/allow`, { as: ME }, H);
  const run9 = await lastRun(wf9.id);
  log('P9 auto → manual: 돌던 단계 안 멈추고 바로 manual', !!w9 && back9.status === 200 && !!set9 && ok9.status === 200 && run9?.status === 'ok',
    `대기 ${!!w9} 되돌림 ${back9.status} 바로바꿈 ${!!set9} 허용 ${ok9.status} 결과 ${run9?.status}`);

  // P19 (11-26) Mode 3단: agent Mode → 그 agent 새 대화 세션 · 대화 Mode가 agent보다 먼저 · 도는 세션은 바로 · null = 위 단계 · 넓히기는 화면 비밀값 필요 · AI 요청 403
  {
    await api('PUT', '/api/settings/permission', { as: ME, mode: 'claude' }, H);
    const aOk = await api('PUT', `/api/agents/${ag.id}/mode`, { as: ME, mode: 'acceptEdits' }, H);
    const cA = (await api('POST', '/api/convs', { as: ME, projectId: ag.id })).body.conv, n1 = argvs().length;
    await api('POST', `/api/convs/${cA.id}/messages`, { as: ME, text: 'agent 모드 대화' });
    await agentReply(cA.id, /가짜 답: agent 모드 대화/);
    const aArg = argvs()[n1];
    const m0 = modes().length;
    const cOk = await api('PUT', `/api/convs/${cA.id}/mode`, { as: ME, mode: 'plan' }, H);
    const live = await poll(() => modes().slice(m0).includes('plan'), 3000);
    const loosen = await api('PUT', `/api/convs/${cA.id}/mode`, { as: ME, mode: 'auto' }, { origin: BASE }); // 화면 비밀값 없으면 403
    const byAi = await api('PUT', `/api/convs/${cA.id}/mode`, { as: ME, mode: 'manual' }, { ...H, 'x-agent-id': ag.id });
    const bad = await api('PUT', `/api/convs/${cA.id}/mode`, { as: ME, mode: 'bypassPermissions' }, H);
    const back = await api('PUT', `/api/convs/${cA.id}/mode`, { as: ME, mode: null }, H);
    const live2 = await poll(() => modes().slice(m0).includes('acceptEdits'), 3000);
    const dA = await convMsgs(cA.id);
    await api('PUT', `/api/agents/${ag.id}/mode`, { as: ME, mode: null }, H);
    log('P19 Mode 3단 (대화 > agent > 앱)', aOk.status === 200 && pm(aArg) === 'acceptEdits' && cOk.status === 200 && cOk.body.mode === 'plan' && !!live && loosen.status === 403 && byAi.status === 403
      && bad.status === 400 && back.status === 200 && back.body.mode === null && !!live2 && !dA.conv.permMode,
      JSON.stringify({ a: aOk.status, arg: aArg && pm(aArg), c: cOk.status, live: !!live, loosen: loosen.status, ai: byAi.status, bad: bad.status, back: back.status, live2: !!live2 }));
  }

  // P20 (11-26) 승인 카드 '다시 묻지 않음' = Claude Code 제안(permission_suggestions) 그대로: 기록 always 한 줄 · allow {always:true} → updatedPermissions로 돌려줌
  {
    const c = (await api('POST', '/api/convs', { as: ME })).body.conv;
    await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text: 'TOOL:Bash 지워 줘' });
    const a20 = await poll(async () => (await api('GET', `/api/approvals?${Q}`)).body.approvals?.find((x) => x.convId === c.id && x.status === 'pending'));
    const ok20 = await api('POST', `/api/approvals/${a20?.id}/allow`, { as: ME, always: true }, H);
    const r20 = await agentReply(c.id, /도구 허용됨 규칙/);
    log('P20 다시 묻지 않음 = Claude 제안 그대로', a20?.always === 'Bash(npm test:*)' && ok20.status === 200 && /npm test/.test(r20?.text || ''),
      JSON.stringify({ always: a20?.always, ok: ok20.status, r: r20?.text }));
  }

  // P21 (11-27) 입력칸 아래 줄: Claude 정보(모델·생각 깊이·명령·사용량, 이메일 없음) · 대화 모델·생각 깊이 = 새 세션 인자 + 도는 세션 바로 · 첨부 저장
  {
    const info = await api('GET', '/api/claude/info');
    const c = (await api('POST', '/api/convs', { as: ME })).body.conv, n0 = argvs().length;
    const o1 = await api('PUT', `/api/convs/${c.id}/opts`, { as: ME, model: 'sonnet', effort: 'low' }, H);
    await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text: '모델 대화' });
    await agentReply(c.id, /가짜 답: 모델 대화/);
    const a0 = argvs()[n0] || [];
    const m0 = modes().length;
    const o2 = await api('PUT', `/api/convs/${c.id}/opts`, { as: ME, effort: 'high' }, H);
    const live = await poll(() => modes().slice(m0).includes('effort:high'), 3000);
    const bad = await api('PUT', `/api/convs/${c.id}/opts`, { as: ME, effort: 'turbo' }, H);
    const byAi = await api('PUT', `/api/convs/${c.id}/opts`, { as: ME, effort: 'low' }, { ...H, 'x-agent-id': 'x' });
    const f = await api('POST', `/api/convs/${c.id}/files`, { as: ME, name: '../보고서 초안.txt', data: Buffer.from('안녕').toString('base64') }, H);
    const saved = f.body.path && fs.existsSync(f.body.path) && fs.readFileSync(f.body.path, 'utf8') === '안녕' && !f.body.path.includes('..');
    const arg = (k) => a0[a0.indexOf(k) + 1];
    log('P21 모델·생각 깊이·Claude 정보·첨부', info.body.ok === true && info.body.models?.[1]?.value === 'sonnet' && info.body.models[0].efforts.length === 5 && info.body.commands?.[0]?.name === '리뷰분석'
      && info.body.usage?.session?.percent === 13 && info.body.usage.weekly.percent === 57 && !JSON.stringify(info.body).includes('x@y')
      && o1.status === 200 && arg('--model') === 'sonnet' && arg('--effort') === 'low' && o2.body.effort === 'high' && !!live && bad.status === 400 && byAi.status === 403 && f.status === 200 && saved,
      JSON.stringify({ info: info.body.ok, models: info.body.models?.length, usage: info.body.usage, o1: o1.status, m: arg('--model'), e: arg('--effort'), live: !!live, bad: bad.status, ai: byAi.status, f: f.status, name: f.body.name, saved }));
  }

  // P10 처리된 승인 기록은 원래 입력(detail)을 지움 (대기 중인 것만 detail 있음)
  const all10 = JSON.parse(fs.readFileSync(path.join(DIR, 'store.json'), 'utf8')).approvals || [];
  log('P10 처리된 승인은 detail 없음', all10.length > 0 && all10.every((x) => x.status === 'pending' || !('detail' in x)), `기록 ${all10.length} detail 남음 ${all10.filter((x) => x.status !== 'pending' && 'detail' in x).length}`);

  // P12 (11-25) 생성형 UI 설정: 기본 보통·사진 켜기 · 사람만 바꿈 · 잘못된 값 400 · 바꾸면 새 세션 지시문에 반영 (시각화 정도: 많이 · 사진 포함 꺼짐)
  const u0 = await api('GET', '/api/settings/ui');
  const uAI = await api('PUT', '/api/settings/ui', { as: ME, viz: 'more' }, { origin: BASE });
  const uBad = await api('PUT', '/api/settings/ui', { as: ME, viz: 'max' }, H);
  const uOk = await api('PUT', '/api/settings/ui', { as: ME, viz: 'more', photos: false }, H);
  const n12 = argvs().length;
  const c12 = (await api('POST', '/api/convs', { as: ME })).body.conv;
  await api('POST', `/api/convs/${c12.id}/messages`, { as: ME, text: '시각화 시험' });
  await agentReply(c12.id, /가짜 답: 시각화 시험/);
  const sp = (a) => a?.[a.indexOf('--append-system-prompt') + 1] || '';
  const a12 = argvs().slice(n12).find((a) => a.includes('--session-id'));
  log('P12 생성형 UI 설정', u0.body.viz === 'normal' && u0.body.photos === true && uAI.status === 403 && uBad.status === 400 && uOk.body.viz === 'more' && uOk.body.photos === false
    && /시각화 정도: 많이/.test(sp(a12)) && /사진 포함: 꺼짐/.test(sp(a12)), `${JSON.stringify(u0.body)} ${uAI.status} ${uBad.status} ${JSON.stringify(uOk.body)} ${sp(a12).slice(-120)}`);
  await api('PUT', '/api/settings/ui', { as: ME, viz: 'normal', photos: true }, H);

  // P11 일반 서버 모드(화면 비밀값 없음): auto로 바꾸기·승인 처리는 403 DESKTOP_ONLY (Origin 머리는 AI도 흉내 냄), manual로 되돌리기는 됨
  await stopSrv(); const env11 = { ...env }; delete env11.ACORA_UI_SECRET; startSrv(env11); await waitSrv();
  const o = { origin: BASE };
  const pAuto = await api('PUT', '/api/settings/permission', { as: ME, mode: 'auto' }, o);
  const pMan = await api('PUT', '/api/settings/permission', { as: ME, mode: 'manual' }, o);
  const pApv = await api('POST', '/api/approvals/APV-x/allow', { as: ME }, o);
  log('P11 일반 서버 모드: auto·승인 403 DESKTOP_ONLY', pAuto.status === 403 && pAuto.body.error === 'DESKTOP_ONLY' && pMan.status === 200 && pApv.status === 403 && pApv.body.error === 'DESKTOP_ONLY',
    `auto ${pAuto.status} ${pAuto.body.error} manual ${pMan.status} 승인 ${pApv.status} ${pApv.body.error}`);
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  try { execSync(`taskkill /pid ${srv.pid} /T /F`, { stdio: 'ignore' }); } catch {}
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
