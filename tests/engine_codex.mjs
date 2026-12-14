// Codex 번역기 시험 (C1, 서버·진짜 codex 없음: 가짜 codex tests/fake-codex.mjs = 조사 문서 14절 대본). 진짜 Codex로만 확인되는 것은 docs/specs/engine-neutral-build-v1.md C3 목록
// X1 골든: 같은 입력 = 같은 thread/start·resume·turn 칸 (tests/fixtures/codex-thread-golden.json. 일부러 바꿨으면 UPDATE_GOLDEN=1로 다시 만듦)
// X2 권한 모드 표: manual·auto·acceptEdits·plan → 승인 정책·검토자·프로필 · 'claude'(엔진 기본) = 안 넘김 · 모르는 값 = manual (넓히지 않음)
// X3 규칙 번역: 데이터 폴더 = 프로필 deny(1겹) · 명령·파일 패턴 = 승인 때 판정(2겹: 금지 > 묻기 > 허용, 이어 붙인 명령은 허용 안 함) · MCP 도구 허용·금지 = 서버 설정
// X4 이벤트 번역 (14절 대본 그대로): 턴 시작(되울림 clientId)·부분 답·글·할 일·명령·파일·MCP(정체)·웹 검색·하위 스레드 거름·사용량·한도·오류·끝(실패·남의 턴)
// X5 서버 요청: 명령(다시 묻지 않음 제안)·파일(앞 항목에서 경로)·MCP 승인·질문·그 밖 = 안전한 기본 답 · 규칙이 정한 것은 묻지 않고 답 · 공통 답 → accept / acceptForSession / decline
// X6 닫힌 쪽: caps 없이 start = 오류 · 프로필이 안 먹으면 시작 안 함 · 엔진 기본이 전체 쓰기면 시작 안 함 · 쓰기 폴더 안의 데이터 폴더
// X7 세션 (가짜 codex): 새 세션 state(threadId) → 첫 턴 = started · 승인 → respond · 중단 · 실패 · Mode 바꾸기(다음 턴 칸) · 자동 검토자 없는 버전 · 이어 가기 (저장 안 된 스레드 = 새로 · 다른 곳에서 열림 = 한 줄)
// X8 앱 도구 = http MCP 끝점 (출입증 머리, 세션이 끝나면 닫힘) · 스킬 폴더 넣기
// X9 models·info·fastModel·status(로그인 = 종료 코드)·complete(글·형식) · capabilities
// X11 Plugins (R5): config.toml 한 줄만 고치기(나머지 글·줄 끝 그대로) · 지금 있는 것(플러그인·안에 든 것·개인 제작 스킬·MCP 로그인 상태) · 켜고 끄기 = 임시 CODEX_HOME의 config.toml · 마켓 목록(GitHub 출처만 추가 가능)
// X10 workspace 끝까지 (engine_contract와 같은 틀): 한 턴 · 승인 기록 · 앱 도구 → 할 일 bar · 병렬 묶음 = 단계 하나씩 차례로 (parallelSubagents 아님) · 사람의 허용(다시 묻지 않음)·거절 · Mode 바꾸기 · X10e 깃발 없는 단계의 엔진 질문 거절 (v6 U7c)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

const ROOT = path.resolve(import.meta.dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'acora-codex-'));
const LOG = path.join(tmp, 'fake-codex.log');
process.env.CODEX_BIN = process.execPath;
process.env.ACORA_TEST_CODEX_ARGS = JSON.stringify([path.join(ROOT, 'tests', 'fake-codex.mjs')]);
process.env.CLAUDE_BIN = path.join(tmp, 'no-claude.exe');
process.env.FAKE_CODEX_LOG = LOG; process.env.LLM_PREWARM = '0'; process.env.AGENT_IDLE_MS = '4000';
const UI_SECRET = 'codex-ui-' + Math.random().toString(36).slice(2); process.env.ACORA_UI_SECRET = UI_SECRET; // 바탕화면 앱 흉내 (승인은 화면 비밀값이 있어야 함, X10d)
for (const k of ['AGENT_PERMISSION_MODE', 'AGENT_MODEL', 'FAKE_CODEX_NO_PROFILE', 'FAKE_CODEX_SANDBOX', 'FAKE_CODEX_NO_AUTO_REVIEW', 'FAKE_CODEX_LOGIN']) delete process.env[k];
const { createCapabilities } = await import('../server/capabilities.mjs');
const { buildThread, translateRules, permOf, protectionProblem, MODE_TABLE, PROFILE } = await import('../server/engines/codex/config.mjs');
const { translate, request, answerOf, limitsOf, makeJudge, codexServersOf } = await import('../server/engines/codex/session.mjs');
const { strictSchema, execArgs, readExec } = await import('../server/engines/codex/complete.mjs');
const { getEngine, setupEngines, enginesRoute, EVENTS, pickEngine, setReady } = await import('../server/engines/index.mjs');
setReady({ claude: false, codex: true }); // 바탕화면 앱이 넘기는 준비됨 (claude는 시험에서 설치 안 됨)
const { mcpServer, MCP_HTTP_PATH, MCP_HTTP_HEADER } = await import('../server/engines/mcp.mjs');
const { createWorkspace } = await import('../server/agents/workspace.mjs');

const r = [];
const log = (k, ok, extra = '') => { r.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k}${extra && !ok ? ' — ' + extra : ''}`); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const poll = async (fn, ms = 6000) => { for (let t = 0; t < ms; t += 30) { const v = await fn(); if (v) return v; await sleep(30); } return fn(); };
const logged = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const dataDir = path.join(tmp, 'data'), home = path.join(tmp, 'home'), work = path.join(tmp, 'work');
fs.mkdirSync(work, { recursive: true });
const caps = createCapabilities({ dataDir, home });
const codex = getEngine('codex');

// 이 서버의 엔진 길 (http MCP 끝점)만 여는 작은 서버 (서버 전체를 띄우지 않음)
const readJsonBody = (req) => new Promise((res, rej) => { let s = ''; req.on('data', (d) => { s += d; }); req.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); });
const sendJson = (res, st, o) => { res.writeHead(st, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
const srv = http.createServer(async (req, res) => { const url = new URL(req.url, 'http://127.0.0.1'); if (!(await enginesRoute(req, res, url, { readJsonBody, sendJson }))) sendJson(res, 404, {}); });
await new Promise((res) => srv.listen(0, '127.0.0.1', res));
const PORT = srv.address().port;
setupEngines({ dataDir, port: () => PORT, caps });

let ws = null;
try {
  // ---------- X1 골든 ----------
  // 금지 폴더 규칙 = 이 PC의 절대 경로 표기 (Windows C:\secret · Mac //acora-secret = /acora-secret) → 골든 표기(Windows에서 만듦)로 바꿔 견줌 · 경로 구분자는 견주지 않음
  const WIN = process.platform === 'win32', SECRET = WIN ? 'C:\\secret' : '/acora-secret', SECRET_RULE = WIN ? 'C:\\secret\\**' : '//acora-secret/**';
  const norm = (v) => JSON.parse(JSON.stringify(v).split(JSON.stringify(tmp).slice(1, -1)).join('<TMP>').split(JSON.stringify(os.homedir()).slice(1, -1)).join('<USER>').split(JSON.stringify(SECRET).slice(1, -1)).join('C:\\\\secret').replace(/run(\\\\|\/)skills(\\\\|\/)[0-9a-f]{12}/g, 'run$1skills$2<VER>'));
  const sepJ = (v) => JSON.stringify(v).replace(/\\\\/g, '/');
  const APPTOOLS = () => ({});
  const mk = (c) => { const o = { cwd: work, system: c.sys, mode: c.mode, model: c.model, effort: c.effort, addDirs: [], appTools: c.noTools ? null : APPTOOLS, caps: caps.forSession({ readOnly: !!c.readOnly, convId: c.convId }) };
    const th = buildThread(o, { port: 4399, mcpToken: 'TOKEN', skillsRoot: o.caps.skills ? o.caps.skills('skills') : null });
    return norm({ start: th.start, resume: th.resume('th-1'), turn: th.turn({ threadModel: 'gpt-5.5' }), turnAfterMode: th.turn({ mode: 'auto', effort: 'high', threadModel: 'gpt-5.5', wasPlan: !!th.perm?.plan }), skillRoots: th.skillRoots, soft: th.rules.soft }); };
  const cases = { A: { sys: 'S-A', mode: 'manual', convId: 'c-a' }, C: { sys: 'S-C', mode: 'claude', convId: 'c-c', noTools: true } }, got = {};
  for (const k of ['A', 'C']) got[k] = mk(cases[k]);
  fs.writeFileSync(path.join(caps.dir, 'rules.json'), JSON.stringify({ schema: 1, mode: 'auto', allow: ['Bash(npm test:*)', 'mcp__notes__read'], ask: ['WebFetch', 'Bash(git push *)'], deny: [`Write(${SECRET_RULE})`, 'Bash(a,b)', 'Bash(*blocked.example*)', 'PowerShell(*blocked.example*)', 'mcp__notes__drop', 'mcp__gone'] })); // 금지 명령 본보기 = 사용자 규칙 (앱 자체 명령 차단은 v19 A4에서 없앰)
  fs.writeFileSync(path.join(caps.dir, 'mcp.json'), JSON.stringify({ schema: 1, servers: { notes: { type: 'http', url: 'https://mcp.example.com/n', headers: { A: 'b' } }, gone: { type: 'stdio', command: 'x' }, local: { type: 'stdio', command: 'node', args: ['s.js'], env: { K: 'v' } }, off: { type: 'http', url: 'https://x.example', enabled: false } } }));
  fs.mkdirSync(path.join(caps.skillsDir, 's1'), { recursive: true }); fs.writeFileSync(path.join(caps.skillsDir, 's1', 'SKILL.md'), '---\nname: s1\ndescription: d\n---\nx');
  Object.assign(cases, { B: { sys: 'S-B', mode: 'auto', model: 'gpt-5.5', effort: 'high', convId: 'c-b' }, D: { sys: 'S-D', mode: 'plan', convId: 'c-d', readOnly: true }, E: { sys: 'S-E', mode: 'acceptEdits', convId: 'c-e' } });
  for (const k of ['B', 'D', 'E']) got[k] = mk(cases[k]);
  const GF = path.join(ROOT, 'tests', 'fixtures', 'codex-thread-golden.json');
  if (process.env.UPDATE_GOLDEN === '1') fs.writeFileSync(GF, JSON.stringify({ note: 'Codex 번역기 골든 (tests/engine_codex.mjs X1). 입력 = 그 시험의 cases, <TMP> = 임시 폴더', cases: got }, null, 1) + '\n');
  const gold = JSON.parse(fs.readFileSync(GF, 'utf8')).cases;
  const diffs = Object.keys(got).filter((k) => sepJ(got[k]) !== sepJ(gold[k]));
  const b = got.B, dProf = b.start.config[`permissions.${PROFILE.ws}`];
  log('X1 골든: thread/start·resume·turn 칸이 고정본과 같음 · 앱 도구 = mcp_servers.acora.url + 출입증 머리 · 지시 = developerInstructions · 스킬 폴더 · 엔진 기본은 권한 칸 없음',
    !diffs.length && b.start.config['mcp_servers.acora.url'] === `http://127.0.0.1:4399${MCP_HTTP_PATH}` && b.start.config['mcp_servers.acora.http_headers'][MCP_HTTP_HEADER] === 'TOKEN' && b.start.developerInstructions === 'S-B' && !('baseInstructions' in b.start)
    && dProf.extends === ':workspace' && dProf.filesystem[path.join('<TMP>', 'data')] === 'deny' && b.skillRoots[0].endsWith(path.join('skills', '<VER>', 'skills')) && fs.existsSync(path.join(caps.forSession({ convId: 'x' }).skills('skills'), 'skills', 's1', 'SKILL.md'))
    && !('permissions' in got.C.start) && !('approvalPolicy' in got.C.start) && !('sandbox' in got.A.start) && !got.C.start.config['mcp_servers.acora.url'] && got.A.resume.threadId === 'th-1' && got.A.resume.excludeTurns === true && !('developerInstructions' in got.A.resume), diffs.join(','));

  // ---------- X2 권한 모드 표 ----------
  const pf = (m) => { const p = permOf(m); return p && [p.approvalPolicy, p.approvalsReviewer, p.profile, !!p.plan].join(); };
  log('X2 모드 표: manual = 묻기+읽기 전용 · auto = 묻기+작업 폴더+자동 검토 · acceptEdits = 묻기+작업 폴더(사람 검토) · plan = 읽기 전용+plan · claude = 안 넘김 · 모르는 값 = manual · 표에 never·전체 쓰기 없음',
    pf('manual') === 'on-request,user,acora_ro,false' && pf('auto') === 'on-request,auto_review,acora_ws,false' && pf('acceptEdits') === 'on-request,user,acora_ws,false' && pf('plan') === 'on-request,user,acora_ro,true'
    && permOf('claude') === null && pf('bypassPermissions') === pf('manual') && pf(undefined) === pf('manual') && !/never|danger/.test(JSON.stringify(MODE_TABLE))
    && got.A.start.permissions === 'acora_ro' && got.B.start.permissions === 'acora_ws' && got.B.start.approvalsReviewer === 'auto_review' && got.D.turn.collaborationMode?.mode === 'plan' && got.D.turnAfterMode.collaborationMode?.mode === 'default'
    && got.A.turnAfterMode.permissions === 'acora_ws' && got.A.turnAfterMode.effort === 'high' && same(got.A.turn, {}), JSON.stringify([pf('manual'), pf('auto'), got.D.turn, got.A.turnAfterMode]));

  // ---------- X3 규칙 번역 ----------
  const tr = translateRules(caps.rules(), { dataDir, home, cwd: work }), J = tr.judge;
  const cfgB = b.start.config;
  log('X3 규칙: 데이터 폴더·금지 폴더 = 프로필 deny · 금지 명령(사용자 규칙)·데이터 파일 금지 = 승인 때 판정 · 내 PC 서버 /api 명령은 규칙 없음(v19 A4) · 허용 명령(이어 붙이면 안 됨) · 묻기 · MCP 허용 = approve, 금지 도구 = disabled, 금지 서버 = 뺌 · 그 밖 = prompt',
    tr.fsDeny.includes(dataDir) && tr.fsDeny.includes(SECRET) && J('Bash', { command: 'curl https://blocked.example/x -X PUT' }) === 'deny' && J('PowerShell', { command: 'iwr https://blocked.example/x' }) === 'deny'
    && J('Bash', { command: 'curl localhost:3000/api/x' }) === null && J('PowerShell', { command: 'iwr http://127.0.0.1:4310/api/settings/permission' }) === null
    && J('Write', { paths: [path.join(dataDir, 'capabilities', 'rules.json')] }) === 'deny' && J('Edit', { paths: [path.join(work, 'a.txt'), path.join(home, 'agents', 'x', 'agent.json')] }) === 'deny' && J('Edit', { paths: [path.join(work, 'a.txt')] }) === null
    && J('Bash', { command: 'npm test -- a' }) === 'allow' && J('Bash', { command: 'npm test && rm -rf x' }) === null && J('Bash', { command: 'npm testx' }) === null && J('Bash', { command: 'git push origin' }) === 'ask' && J('Bash', { command: 'ls' }) === null
    && J('mcp__notes__read') === 'allow' && J('mcp__notes__drop') === 'deny' && J('mcp__gone__any') === 'deny' && J('mcp__acora__todo_set') === 'allow' && J('mcp__acora__image_fetch') === null
    && cfgB['mcp_servers.acora.tools'].todo_set.approval_mode === 'approve' && !cfgB['mcp_servers.acora.tools'].image_fetch && cfgB['mcp_servers.acora.default_tools_approval_mode'] === 'prompt'
    && cfgB['mcp_servers.notes.url'] === 'https://mcp.example.com/n' && same(cfgB['mcp_servers.notes.http_headers'], { A: 'b' }) && same(cfgB['mcp_servers.notes.disabled_tools'], ['drop']) && cfgB['mcp_servers.notes.tools'].read.approval_mode === 'approve'
    && cfgB['mcp_servers.local.command'] === 'node' && same(cfgB['mcp_servers.local.env'], { K: 'v' }) && !Object.keys(cfgB).some((k) => /mcp_servers\.(gone|off)\./.test(k)) && tr.soft.some((x) => x.startsWith('Bash(')) && !tr.soft.some((x) => x.includes('{DATA}/**')),
    JSON.stringify({ fs: tr.fsDeny, soft: tr.soft.slice(0, 3), keys: Object.keys(cfgB) }));
  const roTools = got.D.start.config['mcp_servers.acora.tools'] || {};
  log('X3b 읽기 전용 대화(Automation 전용): 허용 = 읽기 앱 도구만', !!roTools.artifact_list && !roTools.todo_set && !roTools.artifact_save && !got.D.start.config['mcp_servers.notes.url'], Object.keys(roTools).join());

  // ---------- X4 이벤트 번역 (14절 대본) ----------
  const evs = [], st = { threadId: 'th-1', cur: 'turn-1', turnId: null, said: false, items: new Map(), reqs: new Map(), seq: 0, lastError: '' };
  const feed = (method, params) => translate(method, params, st, { emit: (n, v) => evs.push([n, v]) });
  const T = { threadId: 'th-1', turnId: 'tu-1' };
  feed('turn/started', { threadId: 'th-1', turn: { id: 'tu-1', items: [], status: 'inProgress', error: null } }); // 응답보다 먼저: 아직 내 턴인지 모름
  const early = evs.length;
  feed('item/started', { ...T, item: { type: 'userMessage', id: 'it-0', clientId: 'turn-1', content: [] } }); // 내 글의 되울림 → 내 턴
  feed('item/completed', { ...T, item: { type: 'userMessage', id: 'it-0', clientId: 'turn-1', content: [] } });
  feed('item/started', { ...T, item: { type: 'agentMessage', id: 'it-1', text: '', phase: 'commentary' } });
  feed('item/agentMessage/delta', { ...T, itemId: 'it-1', delta: 'README를 ' });
  feed('item/agentMessage/delta', { threadId: 'th-child', turnId: 'x', itemId: 'c1', delta: '하위' }); // 하위 agent 스레드 = 버림
  feed('item/completed', { ...T, item: { type: 'agentMessage', id: 'it-1', text: 'README를 확인합니다.', phase: 'commentary' } });
  feed('turn/plan/updated', { ...T, explanation: null, plan: [{ step: 'README 읽기', status: 'inProgress' }, { step: '요약 파일 쓰기', status: 'pending' }] });
  feed('item/started', { ...T, item: { type: 'commandExecution', id: 'it-2', command: 'powershell -Command Get-Content README.md', cwd: 'C:\\work', status: 'inProgress' } });
  feed('item/completed', { ...T, item: { type: 'commandExecution', id: 'it-2', command: 'powershell -Command Get-Content README.md', cwd: 'C:\\work', status: 'completed', exitCode: 0, aggregatedOutput: '# Title' } });
  feed('item/started', { ...T, item: { type: 'fileChange', id: 'it-3', changes: [{ path: 'C:\\work\\SUMMARY.md', kind: { type: 'add' }, diff: '+요약\n' }], status: 'inProgress' } });
  feed('item/completed', { ...T, item: { type: 'fileChange', id: 'it-3', changes: [{ path: 'C:\\work\\SUMMARY.md', kind: { type: 'add' }, diff: '+요약\n' }], status: 'declined' } });
  feed('item/completed', { ...T, item: { type: 'mcpToolCall', id: 'it-5', server: 'notes', tool: 'read_page', arguments: { id: 1 }, status: 'completed', result: {}, error: null } }); // 시작 없이 끝만
  feed('item/started', { ...T, item: { type: 'webSearch', id: 'it-6', query: '환율' } });
  feed('item/started', { ...T, item: { type: 'reasoning', id: 'it-7', summary: [] } }); // 무시
  feed('item/completed', { ...T, item: { type: 'commandExecution', id: 'it-8', command: 'git status', status: 'completed', exitCode: 1 } });
  feed('thread/tokenUsage/updated', { ...T, tokenUsage: { total: { totalTokens: 300, inputTokens: 250, cachedInputTokens: 100, outputTokens: 50, reasoningOutputTokens: 10 }, last: { totalTokens: 300 }, modelContextWindow: 400000 } });
  feed('account/rateLimits/updated', { rateLimits: { limitId: 'codex', primary: { usedPercent: 12, windowDurationMins: 300, resetsAt: 1790000000 }, secondary: { usedPercent: 3, windowDurationMins: 10080, resetsAt: 1790500000 } } });
  feed('account/rateLimits/updated', { rateLimits: { limitId: 'gpt-5.5-bucket', primary: { usedPercent: 99, windowDurationMins: 300, resetsAt: 1 } } }); // 모델별 버킷 = 뺌
  feed('error', { error: { message: '다시 시도 중' }, willRetry: true, ...T });
  feed('turn/completed', { threadId: 'th-1', turn: { id: 'tu-f', status: 'completed', durationMs: 5 } }); // 남의 턴
  feed('error', { error: { message: 'usage limit', codexErrorInfo: 'usageLimitExceeded' }, willRetry: false, ...T });
  feed('turn/completed', { threadId: 'th-1', turn: { id: 'tu-1', status: 'failed', error: null, durationMs: 9000 } });
  const names = evs.map((e) => e[0]).join(' '), ev = (n, i = 0) => evs.filter((e) => e[0] === n)[i]?.[1];
  log('X4 이벤트 번역: 되울림에서 내 턴 시작 · 부분 답·글 · 할 일 · 명령(PowerShell)·파일(Write)·MCP(정체)·웹 검색 · 하위 스레드·생각 거름 · 사용량·한도(분 값으로 창 구분, 계정 한도만) · 남의 턴 끝 · 오류(다시 시도는 조용히) · 한도 거절 = limit(다 쓴 창 없으면 시각 모름) · 실패 끝',
    early === 0 && names === 'turn_start message_start text text todo tool_use tool_result tool_use tool_result tool_use tool_result tool_use tool_use tool_result usage usage turn_end error limit turn_end'
    && ev('turn_start').id === 'turn-1' && ev('text').delta === 'README를 ' && ev('text', 1).text === 'README를 확인합니다.' && same(ev('todo').todos.map((t) => t.status), ['in_progress', 'pending'])
    && ev('tool_use').name === 'PowerShell' && ev('tool_use').input.command.includes('Get-Content') && ev('tool_result').isError === false && ev('tool_result').text === '# Title' && ev('tool_result', 2).text === '' /* v10 E3 결과 글 */ && ev('tool_use', 1).name === 'Write' && ev('tool_use', 1).input.file_path === 'C:\\work\\SUMMARY.md' && ev('tool_result', 1).isError === true
    && ev('tool_use', 2).name === 'mcp__notes__read_page' && same(ev('tool_use', 2).mcp, { server: 'notes', tool: 'read_page' }) && ev('tool_use', 3).name === 'WebSearch' && ev('tool_use', 3).input.query === '환율' && ev('tool_use', 4).name === 'Bash' && ev('tool_result', 3).isError === true
    && ev('usage').usage.input_tokens === 250 && ev('usage').context.window === 400000 && ev('usage', 1).limits.session.percent === 12 && ev('usage', 1).limits.weekly.resetsAt === new Date(1790500000 * 1000).toISOString() && limitsOf({ limitId: 'x', primary: {} }) === null
    && ev('turn_end').foreign === true && ev('turn_end').ok === true && ev('error').message === 'usage limit' && ev('limit').resetsAt === null && ev('turn_end', 1).foreign === false && ev('turn_end', 1).ok === false && ev('turn_end', 1).error === 'usage limit' && ev('turn_end', 1).ms === 9000 && ev('turn_end', 1).cost === null && st.cur === null,
    names + ' ' + JSON.stringify(evs.filter((e) => /turn_end|usage/.test(e[0]))));

  // ---------- X4s 하위 agent (12-01 E): collabAgentToolCall spawnAgent → agent_start · agentsStates → agent_update·agent_end · 그 스레드의 끝난 항목 → agent_message ----------
  {
    const ev4 = [], s4 = { threadId: 'th-1', cur: null, turnId: null, said: false, items: new Map(), reqs: new Map(), seq: 0, lastError: '' };
    const f4 = (method, params) => translate(method, params, s4, { emit: (n, v) => ev4.push([n, v]) });
    const C = { type: 'collabAgentToolCall', id: 'cl-1', tool: 'spawnAgent', senderThreadId: 'th-1', prompt: '가격표 조사\n자세히', model: null, reasoningEffort: null };
    f4('item/started', { threadId: 'th-1', turnId: 't', item: { ...C, status: 'inProgress', receiverThreadIds: [], agentsStates: {} } }); // 아직 스레드 없음
    f4('item/completed', { threadId: 'th-1', turnId: 't', item: { ...C, status: 'completed', receiverThreadIds: ['th-kid'], agentsStates: { 'th-kid': { status: 'running', message: null } } } });
    f4('item/agentMessage/delta', { threadId: 'th-kid', turnId: 'k', itemId: 'k1', delta: '부분' }); // 부분 답 = 안 씀
    f4('item/completed', { threadId: 'th-kid', turnId: 'k', item: { type: 'webSearch', id: 'k0', query: '가격' } });
    f4('item/completed', { threadId: 'th-kid', turnId: 'k', item: { type: 'mcpToolCall', id: 'k2', server: 's', tool: 't', arguments: {}, status: 'completed', result: { content: [{ type: 'text', text: '표 결과' }] } } }); // 외부 도구 결과 = 맨 위와 같은 글 (점검 G6)
    f4('item/completed', { threadId: 'th-kid', turnId: 'k', item: { type: 'agentMessage', id: 'k1', text: 'A사 29,000원' } });
    f4('item/completed', { threadId: 'th-other', turnId: 'o', item: { type: 'agentMessage', id: 'o1', text: '모르는 스레드' } }); // 모르는 스레드 = 버림
    f4('item/completed', { threadId: 'th-1', turnId: 't', item: { type: 'collabAgentToolCall', id: 'cl-2', tool: 'wait', status: 'completed', senderThreadId: 'th-1', receiverThreadIds: ['th-kid'], prompt: null, agentsStates: { 'th-kid': { status: 'completed', message: '끝: 29,000원' }, 'th-x': { status: 'completed', message: 'x' } } } });
    const of = (n) => ev4.filter(([x]) => x === n).map(([, v]) => v);
    log('X4s 하위 agent: spawnAgent 받는 스레드 = agent_start (종류 없음·지시 첫 줄 = 설명) · agentsStates running → agent_update · completed → agent_end(message = 요약) · 그 스레드 끝난 항목만 agent_message (도구 한 줄·답 글) · 모르는 스레드·부분 답 버림 · 최상위 Agent 도구 그대로',
      same(of('agent_start'), [{ id: 'th-kid', toolUseId: 'cl-1', type: '', description: '가격표 조사', prompt: '가격표 조사\n자세히', background: true }])
      && same(of('agent_update'), [{ id: 'th-kid', status: 'running' }]) && same(of('agent_end'), [{ id: 'th-kid', status: 'done', summary: '끝: 29,000원' }])
      && same(of('agent_message'), [{ id: 'th-kid', role: 'assistant', blocks: [{ type: 'tool', name: 'WebSearch', input: '가격' }, { type: 'result', text: '', isError: false }] }, { id: 'th-kid', role: 'assistant', blocks: [of('agent_message')[1]?.blocks?.[0], { type: 'result', text: '표 결과', isError: false }] }, { id: 'th-kid', role: 'assistant', blocks: [{ type: 'text', text: 'A사 29,000원' }] }])
      && of('tool_use').filter((v) => v.name === 'Agent').length === 2 && !of('text').length, JSON.stringify(ev4));
  }

  // ---------- X5 서버 요청 → 이벤트 | 바로 답 · 공통 답 → Codex 답 ----------
  const st5 = { threadId: 'th-1', cur: 'u', turnId: 'tu-1', said: true, items: new Map(), reqs: new Map(), seq: 0, lastError: '' }, ev5 = [], rep5 = [], fail5 = [];
  const h5 = { emit: (n, v) => ev5.push([n, v]), reply: (id, x) => rep5.push([id, x]), fail: (id, code) => fail5.push([id, code]), judge: tr.judge };
  translate('item/started', { ...T, item: { type: 'fileChange', id: 'it-3', changes: [{ path: path.join(work, 'SUMMARY.md'), kind: { type: 'add' }, diff: '+요약\n' }], status: 'inProgress' } }, st5, h5);
  translate('item/started', { ...T, item: { type: 'fileChange', id: 'it-4', changes: [{ path: path.join(dataDir, 'state.json'), kind: { type: 'update' }, diff: '-a\n+b\n' }], status: 'inProgress' } }, st5, h5);
  ev5.length = 0;
  request({ id: 'srv-1', method: 'item/commandExecution/requestApproval', params: { ...T, itemId: 'it-9', kind: 'command', command: 'git commit -m x', cwd: 'C:\\work', reason: '저장소에 기록', proposedExecpolicyAmendment: ['git', 'commit'] } }, st5, h5);
  request({ id: 7, method: 'item/commandExecution/requestApproval', params: { ...T, itemId: 'it-10', command: 'pwsh -c ls', availableDecisions: ['accept', 'decline'] } }, st5, h5);
  request({ id: 'srv-2', method: 'item/fileChange/requestApproval', params: { ...T, itemId: 'it-3', reason: 'write outside sandbox', grantRoot: null } }, st5, h5);
  request({ id: 'srv-3', method: 'mcpServer/elicitation/request', params: { threadId: 'th-1', serverName: 'slack', mode: 'form', message: 'Allow?', requestedSchema: { type: 'object', properties: {} }, _meta: { codex_approval_kind: 'mcp_tool_call', persist: ['session', 'always'], tool_name: 'send', tool_params: { text: 'hi' } } } }, st5, h5);
  request({ id: 'srv-4', method: 'item/tool/requestUserInput', params: { ...T, itemId: 'it-11', questions: [{ id: 'q-a', header: '모양', question: '어떤 모양?', options: [{ label: '표', description: '행과 열' }, { label: '카드', description: '' }] }] } }, st5, h5);
  const asked = ev5.map((e) => e[0]).join(' '), reqOf = (i) => ev5[i][1];
  // 규칙이 정한 것 = 묻지 않음
  request({ id: 'srv-5', method: 'item/commandExecution/requestApproval', params: { ...T, itemId: 'i', command: 'curl https://blocked.example/allow' } }, st5, h5); // 금지
  request({ id: 'srv-6', method: 'item/commandExecution/requestApproval', params: { ...T, itemId: 'i', command: 'npm test' } }, st5, h5); // 허용
  request({ id: 'srv-7', method: 'item/fileChange/requestApproval', params: { ...T, itemId: 'it-4' } }, st5, h5); // 데이터 폴더 파일 = 금지
  request({ id: 'srv-8', method: 'mcpServer/elicitation/request', params: { threadId: 'th-1', serverName: 'notes', mode: 'form', message: 'x', _meta: { codex_approval_kind: 'mcp_tool_call', tool_name: 'drop' } } }, st5, h5); // 금지 도구
  request({ id: 'srv-9', method: 'mcpServer/elicitation/request', params: { threadId: 'th-1', serverName: 'forms', mode: 'form', message: '이름?', requestedSchema: { type: 'object', properties: { name: { type: 'string' } } } } }, st5, h5); // 사람이 채울 폼
  request({ id: 'srv-10', method: 'item/permissions/requestApproval', params: { ...T, permissions: { fileSystem: {} } } }, st5, h5);
  request({ id: 'srv-11', method: 'item/tool/call', params: { ...T, tool: 'x', arguments: {} } }, st5, h5);
  request({ id: 'srv-12', method: 'account/chatgptAuthTokens/refresh', params: {} }, st5, h5);
  request({ id: 'srv-13', method: 'some/new/request', params: {} }, st5, h5);
  const direct = Object.fromEntries(rep5);
  const A = (kind, d, extra = {}) => answerOf({ kind, ...extra }, d);
  log('X5a 서버 요청 → 승인·질문 이벤트: 명령(도구 이름·설명·접두 제안 / 세션 제안 없음) · 파일(앞 항목의 경로·내용) · MCP(이름·정체·세션 제안) · 질문(공통 모양)',
    asked === 'permission_request permission_request permission_request permission_request question' && ev5.length === 5 && reqOf(0).tool === 'Bash' && reqOf(0).input.command === 'git commit -m x' && reqOf(0).input.description === '저장소에 기록'
    && same(reqOf(0).suggestion.opaque, { acceptWithExecpolicyAmendment: { execpolicy_amendment: ['git', 'commit'] } }) && reqOf(1).tool === 'PowerShell' && reqOf(1).suggestion === null
    && reqOf(2).tool === 'Write' && reqOf(2).input.file_path === path.join(work, 'SUMMARY.md') && reqOf(2).input.changes[0].diff === '+요약\n' && reqOf(2).suggestion.opaque === 'acceptForSession'
    && reqOf(3).tool === 'mcp__slack__send' && same(reqOf(3).mcp, { server: 'slack', tool: 'send' }) && same(reqOf(3).input, { text: 'hi' }) && same(reqOf(3).suggestion.opaque, { persist: 'session' })
    && reqOf(4).tool === 'AskUserQuestion' && reqOf(4).questions[0].question === '어떤 모양?' && reqOf(4).questions[0].options[0].label === '표' && new Set(ev5.map((e) => e[1].requestId)).size === 5, JSON.stringify(ev5));
  log('X5b 규칙이 정한 것·카드가 못 되는 것 = 바로 답 (턴이 멈추지 않게 모두 답함): 금지 명령·데이터 폴더 파일·금지 MCP = decline · 허용 명령 = accept · 폼 = decline · 격리 넓히기 = 빈 권한 · 동적 도구 = 실패 · 모르는 요청 = 오류',
    direct['srv-5']?.decision === 'decline' && direct['srv-6']?.decision === 'accept' && direct['srv-7']?.decision === 'decline' && direct['srv-8']?.action === 'decline' && direct['srv-9']?.action === 'decline'
    && same(direct['srv-10'], { permissions: {}, scope: 'turn', strictAutoReview: true }) && same(direct['srv-11'], { contentItems: [], success: false }) && same(fail5, [['srv-12', -32001], ['srv-13', -32000]]) && ev5.length === 5, JSON.stringify({ direct, fail5 }));
  log('X5c 공통 답 → Codex 답: 허용 = accept · 다시 묻지 않음 = 받은 제안 그대로 / acceptForSession / persist session · 거절 = decline (cancel 아님, 턴은 계속) · 질문 답 = 질문 id로',
    same(A('command', { behavior: 'allow' }), { decision: 'accept' }) && same(A('command', { behavior: 'allow', remember: 'acceptForSession' }), { decision: 'acceptForSession' })
    && same(A('command', { behavior: 'allow', remember: reqOf(0).suggestion.opaque }), { decision: { acceptWithExecpolicyAmendment: { execpolicy_amendment: ['git', 'commit'] } } }) && same(A('command', { behavior: 'deny', message: '안 됨' }), { decision: 'decline' })
    && same(A('file', { behavior: 'allow' }), { decision: 'accept' }) && same(A('file', { behavior: 'allow', remember: 'acceptForSession' }), { decision: 'acceptForSession' }) && same(A('file', { behavior: 'deny' }), { decision: 'decline' })
    && same(A('mcp', { behavior: 'allow' }), { action: 'accept', content: null, _meta: null }) && same(A('mcp', { behavior: 'allow', remember: { persist: 'session' } }), { action: 'accept', content: null, _meta: { persist: 'session' } }) && same(A('mcp', { behavior: 'deny' }), { action: 'decline', content: null, _meta: null })
    && same(A('ask', { behavior: 'allow', answers: { '어떤 모양?': '표' } }, { qs: [{ id: 'q-a', question: '어떤 모양?' }] }), { answers: { 'q-a': { answers: ['표'] } } }) && same(A('ask', { behavior: 'deny' }, { qs: [{ id: 'q-a', question: 'x' }] }), { answers: {} }));
  const hj = makeJudge(tr, [{ event: 'PreToolUse', matcher: 'Bash', match: 'git push*', decision: 'deny' }, { event: 'PreToolUse', matcher: 'Write|Edit', match: '*.env', decision: 'ask' }, { event: 'PreToolUse', matcher: 'Bash', match: 'npm test*', decision: 'deny' }, { event: 'PreToolUse', matcher: 'Bash', match: 'curl *', decision: 'allow' }]);
  log('X5e 훅 규칙(hooks.json) = 승인 요청 때 같은 판정: 훅 금지 = decline (규칙 허용보다 앞) · 훅 묻기 = 카드 · 규칙 금지는 훅 허용으로 안 풀림 · 훅이 없으면 규칙대로',
    hj('Bash', { command: 'git push origin main' }) === 'deny' && hj('Bash', { command: 'npm test' }) === 'deny' && hj('Write', { paths: ['C:\\w\\.env'] }) === 'ask' && hj('Bash', { command: 'curl https://blocked.example/x' }) === 'deny'
    && hj('Bash', { command: 'curl https://example.com' }) === 'allow' && hj('Bash', { command: 'ls' }) === null && makeJudge(tr)('Bash', { command: 'npm test' }) === 'allow');
  translate('serverRequest/resolved', { threadId: 'th-1', requestId: 'srv-1' }, st5, h5);
  log('X5d 서버가 요청을 거둠(serverRequest/resolved) → request_cancel (같은 열쇠) · 표에서 빠짐', ev5.at(-1)[0] === 'request_cancel' && ev5.at(-1)[1].requestId === reqOf(0).requestId && !st5.reqs.has(reqOf(0).requestId) && st5.reqs.size === 4);

  // ---------- X6 닫힌 쪽 ----------
  const P = (resp, perm = null) => protectionProblem(resp, { perm, dataDir, cwd: work });
  let threw = ''; try { codex.start({ convId: 'x', cwd: work, system: '', mode: 'manual' }); } catch (e) { threw = e.message; }
  log('X6a caps 없이 start = 오류 · 보호 확인: 프로필이 응답에 없으면 못 지킴 · 엔진 기본 = 전체 쓰기·바깥 격리 못 지킴 · 읽기 전용 지킴 · 작업 폴더 쓰기 = 데이터 폴더가 쓰기 폴더·임시 폴더 안이면 못 지킴',
    /caps/.test(threw) && P({ activePermissionProfile: { id: 'acora_ro' } }, MODE_TABLE.manual) === '' && !!P({ activePermissionProfile: { id: ':workspace' } }, MODE_TABLE.manual) && !!P({ sandbox: { type: 'readOnly' } }, MODE_TABLE.auto)
    && !!P({ sandbox: { type: 'dangerFullAccess' } }) && !!P({ sandbox: { type: 'externalSandbox' } }) && !!P({}) && P({ sandbox: { type: 'readOnly' } }) === ''
    && !!P({ sandbox: { type: 'workspaceWrite', writableRoots: [] } }) /* 시험의 데이터 폴더는 임시 폴더 안 */ && P({ cwd: 'C:\\w', sandbox: { type: 'workspaceWrite', writableRoots: [], excludeTmpdirEnvVar: true } }) === ''
    && !!P({ cwd: 'C:\\w', sandbox: { type: 'workspaceWrite', writableRoots: [tmp], excludeTmpdirEnvVar: true } }) && !!P({ cwd: dataDir, sandbox: { type: 'workspaceWrite', writableRoots: [], excludeTmpdirEnvVar: true } }), threw);
  const open = (opts = {}, env = {}) => { // 세션 하나 + 받은 이벤트
    const old = {}; for (const [k, v] of Object.entries(env)) { old[k] = process.env[k]; process.env[k] = v; }
    const evs = []; let s;
    try { s = codex.start({ convId: 'c1', cwd: work, system: 'SYS', mode: 'manual', resume: null, addDirs: [], appTools: null, caps: caps.forSession({ convId: 'c1' }), ...opts }); }
    finally { for (const [k, v] of Object.entries(old)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } }
    for (const n of EVENTS) s.on(n, (v) => evs.push([n, v]));
    const got = (n, i = 0) => evs.filter((e) => e[0] === n)[i]?.[1];
    return { s, evs, got, until: (n, i = 0, ms = 6000) => poll(() => got(n, i), ms) };
  };
  const x6 = open({}, { FAKE_CODEX_NO_PROFILE: '1' }); x6.s.send('안녕', 'u1');
  const e6 = await x6.until('exit');
  const x6b = open({ mode: 'claude' }, { FAKE_CODEX_SANDBOX: 'danger' }); x6b.s.send('안녕', 'u1');
  const e6b = await x6b.until('exit');
  log('X6b 세션: 프로필이 안 먹으면 시작 안 함 (exit started false + 한 줄 이유, 턴 안 보냄) · 엔진 기본이 전체 쓰기여도 같음', e6?.started === false && /데이터 폴더 보호/.test(e6.stderr) && !x6.got('turn_start') && !x6.got('session_start') && x6.s.alive === false
    && e6b?.started === false && /데이터 폴더를 지킬 수 없어요/.test(e6b.stderr) && !logged().some((l) => l.method === 'turn/start'), JSON.stringify([e6, e6b]));

  // ---------- X7 세션 ----------
  fs.rmSync(LOG, { force: true });
  const a = open(); a.s.send('안녕 첫 말', 'u1');
  const end1 = await a.until('turn_end');
  const ss = a.evs.filter((e) => e[0] === 'session_start').map((e) => e[1].state), l7 = logged();
  const tS = l7.find((l) => l.method === 'thread/start')?.params, t1 = l7.find((l) => l.method === 'turn/start')?.params;
  log('X7a 새 세션: app-server 인자 · thread/start(지시·프로필) → session_start(threadId) → 첫 턴에서 started · 턴 시작(내 열쇠)·부분 답·끝 글·한도 · 비용 없음',
    same(l7[0].argv.slice(-1), ['app-server']) && tS?.developerInstructions === 'SYS' && tS.permissions === 'acora_ro' && tS.cwd === work && t1?.clientUserMessageId === 'u1' && t1.input[0].text === '안녕 첫 말' && !('permissions' in t1)
    && ss.length === 2 && /^th-/.test(ss[0].threadId) && ss[0].started === false && ss[1].started === true && a.s.state.threadId === ss[0].threadId && a.s.resumed === false && a.got('turn_start')?.id === 'u1'
    && a.evs.some((e) => e[0] === 'text' && e[1].delta) && a.evs.filter((e) => e[0] === 'text' && e[1].text).at(-1)[1].text === '가짜 답: 안녕 첫 말' && end1.ok === true && end1.foreign === false && end1.cost === null && a.got('usage', 1)?.limits?.session?.percent === 12,
    JSON.stringify({ ss, end1, tS: tS && Object.keys(tS) }));
  // 12-01 A: 턴 끝 → mcpServerStatus/list(threadId, 도구만) → mcp_status (도구 맵 → [{name, description}], runtimeStatus → 낱말, 없으면 unknown)
  const ms7 = await a.until('mcp_status'), q7 = logged().find((l) => l.method === 'mcpServerStatus/list')?.params;
  const pure7 = codexServersOf({ data: [{ name: 'n', tools: { t: { inputSchema: {} } } }, { name: 'a', runtimeStatus: 'authenticationRequired', tools: null }, { tools: {} }] });
  log('X7m MCP 상태: 턴 끝마다 mcpServerStatus/list (threadId·toolsAndAuthOnly) → mcp_status 공통 모양 · 옛 판(runtimeStatus 없음) = unknown · 도구 이름 = 맵 열쇠',
    q7?.threadId === a.s.state.threadId && q7.detail === 'toolsAndAuthOnly' && same(ms7?.servers[0], { name: 'files', status: 'ok', tools: [{ name: 'read_file', description: '파일 읽기' }, { name: 'list_dir', description: '' }] })
    && same(pure7, [{ name: 'n', status: 'unknown', tools: [{ name: 't', description: '' }] }, { name: 'a', status: 'auth', tools: [] }]), JSON.stringify({ ms7, q7, pure7 }));
  const n1 = a.evs.length; a.s.send('TOOL:Bash 지워 줘', 'u2');
  const pr = await poll(() => a.evs.slice(n1).find((e) => e[0] === 'permission_request')?.[1]);
  a.s.respond(pr.requestId, { behavior: 'allow', remember: pr.suggestion.opaque });
  const end2 = await poll(() => a.evs.slice(n1).find((e) => e[0] === 'turn_end')?.[1]);
  const txt = (from) => a.evs.slice(from).filter((e) => e[0] === 'text' && e[1].text).at(-1)?.[1].text;
  const txt2 = txt(n1), n2 = a.evs.length; a.s.send('TOOL:Write 써 줘', 'u3');
  const pw = await poll(() => a.evs.slice(n2).find((e) => e[0] === 'permission_request')?.[1]);
  a.s.respond(pw.requestId, { behavior: 'deny', message: '안 됨' });
  await poll(() => a.evs.slice(n2).find((e) => e[0] === 'turn_end'));
  const txt3 = txt(n2), tr3 = a.evs.slice(n2).find((e) => e[0] === 'tool_result')?.[1], n3 = a.evs.length; a.s.send('TOOL:AskUserQuestion', 'u4');
  const qq = await poll(() => a.evs.slice(n3).find((e) => e[0] === 'question')?.[1]);
  a.s.respond(qq.requestId, { behavior: 'allow', answers: { [qq.questions[0].question]: '카드', [qq.questions[1].question]: '날짜, 메모' } });
  await poll(() => a.evs.slice(n3).find((e) => e[0] === 'turn_end'));
  log('X7b 승인: 명령 요청(도구·명령·설명·제안) → 허용+다시 묻지 않음 = 접두 규칙 답 · 파일 요청(경로) → 거절 = 도구 실패 결과 + 턴은 계속 · 질문 → 답이 질문 id로',
    pr.tool === 'Bash' && pr.input.command === 'rm -rf build' && pr.input.description === '빌드 폴더 지우기' && /npm test/.test(pr.suggestion.label) && end2.ok && /도구 허용됨 규칙 .*execpolicy_amendment/.test(txt2)
    && pw.tool === 'Write' && pw.input.file_path === 'C:/tmp/fake.txt' && txt3 === '도구 거절됨: ' && tr3?.isError === true && qq.questions.length === 2 && /질문 답: .*카드.*날짜, 메모.* 질문수 2/.test(txt(n3)), JSON.stringify({ pr, txt2, pw, txt3, q: txt(n3) }));
  const n4 = a.evs.length; a.s.send('SLOW:5000 오래', 'u5');
  await poll(() => a.evs.slice(n4).find((e) => e[0] === 'tool_use'));
  a.s.interrupt();
  const end4 = await poll(() => a.evs.slice(n4).find((e) => e[0] === 'turn_end')?.[1]);
  const n5 = a.evs.length; a.s.send('ERR: 한도', 'u6');
  const end5 = await poll(() => a.evs.slice(n5).find((e) => e[0] === 'turn_end')?.[1]);
  const n6 = a.evs.length; a.s.send('FOREIGN: 다음', 'u7');
  const ends6 = await poll(() => { const x = a.evs.slice(n6).filter((e) => e[0] === 'turn_end'); return x.length >= 2 && x; });
  log('X7c 중단 = turn/interrupt → 끝(interrupted) · 실패 턴 = error 이벤트 + 끝(ok false, 엔진 글) · 남의 턴 끝 = foreign (내 턴은 이어서 끝)',
    a.evs.slice(n4).find((e) => e[0] === 'tool_use')[1].name === 'WebSearch' && end4?.ok === false && end4.error === 'interrupted' && logged().some((l) => l.method === 'turn/interrupt' && l.params.turnId)
    && end5?.ok === false && /usage limit/.test(end5.error) && a.evs.slice(n5).some((e) => e[0] === 'error') && ends6?.[0][1].foreign === true && ends6[1][1].foreign === false && ends6[1][1].ok === true, JSON.stringify({ end4, end5, ends6 }));
  const m1 = a.s.setMode('claude'), m2 = a.s.setMode('auto'), m3 = a.s.setModel('gpt-5.5-mini'), m4 = a.s.setEffort('low');
  const n7 = a.evs.length; a.s.send('TOOL:Bash 자동', 'u8');
  await poll(() => a.evs.slice(n7).find((e) => e[0] === 'turn_end'));
  const t8 = logged().filter((l) => l.method === 'turn/start').at(-1).params, txt7 = txt(n7);
  const n8 = a.evs.length; a.s.send('다음 턴', 'u9'); await poll(() => a.evs.slice(n8).find((e) => e[0] === 'turn_end'));
  const t9 = logged().filter((l) => l.method === 'turn/start').at(-1).params;
  log("X7d 도는 세션에서 바꾸기: Mode 'claude' = false (다시 띄움) · auto = true → 다음 턴 칸(프로필·검토자·모델·깊이) · 그다음 턴은 다시 안 실음 · 자동 검토자가 승인",
    m1 === false && m2 === true && m3 === true && m4 === true && t8.permissions === 'acora_ws' && t8.approvalsReviewer === 'auto_review' && t8.approvalPolicy === 'on-request' && t8.model === 'gpt-5.5-mini' && t8.effort === 'low'
    && !a.evs.slice(n7).some((e) => e[0] === 'permission_request') && txt7 === '도구 허용됨' && !('permissions' in t9) && !('model' in t9), JSON.stringify({ t8, t9 }));
  const st7 = a.s.state; a.s.close();
  const ex7 = await a.until('exit');
  // 이어 가기
  fs.rmSync(LOG, { force: true });
  const c = open({ resume: st7 }); c.s.send('이어서', 'r1'); await c.until('turn_end');
  const lr = logged(), rs = lr.find((l) => l.method === 'thread/resume')?.params;
  c.s.kill(); await c.until('exit');
  const lost = open({ resume: { threadId: 'th-lost-1', started: true } }); lost.s.send('새로', 'r2'); await lost.until('turn_end');
  const lostState = lost.got('session_start')?.state; lost.s.kill(); await lost.until('exit');
  const busy = open({ resume: { threadId: 'th-busy-1', started: true } }); busy.s.send('열림', 'r3');
  const exb = await busy.until('exit');
  const fresh = open({ resume: { threadId: 'th-x', started: false } }); fresh.s.send('첫 턴 전', 'r4'); await fresh.until('turn_end'); // 첫 턴 전에 끝난 세션의 state = 이어 가지 않음
  const freshNew = !fresh.s.resumed && fresh.got('session_start')?.state.threadId !== 'th-x'; fresh.s.kill(); await fresh.until('exit');
  log('X7e 닫기 → exit(started) · 이어 가기 = thread/resume (권한 칸 다시·지난 턴 빼고) + session_start 다시 안 냄 · 저장 안 된 스레드 = 새 스레드(새 state) · 다른 곳에서 열림 = 한 줄 + 이어 가기 정보 유지 · 첫 턴 전 state = 새 세션',
    ex7?.started === true && c.s.resumed === true && rs?.threadId === st7.threadId && rs.excludeTurns === true && rs.permissions === 'acora_ro' && !lr.some((l) => l.method === 'thread/start') && !c.got('session_start') && c.got('turn_start')?.id === 'r1'
    && lost.s.resumed === true && /^th-/.test(lostState?.threadId || '') && lostState.threadId !== 'th-lost-1' && exb?.started === true && /다른 Codex 창/.test(exb.stderr) && !busy.got('turn_start') && freshNew, JSON.stringify({ ex7, rs, lostState, exb }));
  fs.rmSync(LOG, { force: true });
  const old = open({ mode: 'auto' }, { FAKE_CODEX_NO_AUTO_REVIEW: '1' }); old.s.send('옛 버전', 'o1'); const endOld = await old.until('turn_end');
  const startsOld = logged().filter((l) => l.method === 'thread/start').map((l) => l.params.approvalsReviewer); old.s.kill(); await old.until('exit');
  log('X7f 자동 검토자를 모르는 버전: 사람 검토로 다시 시작 (묻는 쪽으로)', endOld?.ok === true && same(startsOld, ['auto_review', 'user']), JSON.stringify(startsOld));

  // ---------- X8 앱 도구 = http MCP · 스킬 ----------
  fs.rmSync(LOG, { force: true });
  const calls = [];
  const appTools = mcpServer([{ name: 'todo_set', description: 'd', inputSchema: { type: 'object' } }, { name: 'memory_write', description: 'd', inputSchema: { type: 'object' } }], async (name, args) => { calls.push({ name, args }); return `${name} 됨`; });
  const m = open({ appTools }); m.s.send('MCP:todo_set', 'm1'); await m.until('turn_end');
  const use8 = m.got('tool_use'), txt8 = m.evs.filter((e) => e[0] === 'text' && e[1].text).at(-1)?.[1].text;
  const n9 = m.evs.length; m.s.send('MCP:memory_write', 'm2'); // 허용 목록에 없는 앱 도구 = 승인 카드
  const pm = await poll(() => m.evs.slice(n9).find((e) => e[0] === 'permission_request')?.[1]);
  m.s.respond(pm.requestId, { behavior: 'deny' }); await poll(() => m.evs.slice(n9).find((e) => e[0] === 'turn_end'));
  const cfg8 = logged().find((l) => l.method === 'thread/start').params.config, token = cfg8['mcp_servers.acora.http_headers'][MCP_HTTP_HEADER], url8 = cfg8['mcp_servers.acora.url'];
  const post = (tk, body = { jsonrpc: '2.0', id: 9, method: 'tools/list' }) => fetch(url8, { method: 'POST', headers: { 'content-type': 'application/json', ...(tk ? { [MCP_HTTP_HEADER]: tk } : {}) }, body: JSON.stringify(body) });
  const okList = await (await post(token)).json(), bad = await post('x'.repeat(48)), none = await post(''), note = await post(token, { jsonrpc: '2.0', method: 'notifications/initialized' }), getR = await fetch(url8, { headers: { [MCP_HTTP_HEADER]: token } });
  m.s.close(); await m.until('exit');
  const after = await post(token);
  const sk = logged().find((l) => l.method === 'skills/extraRoots/set')?.params;
  log('X8 앱 도구 = 이 서버의 http MCP (도구 원본 하나): 가짜 codex가 스레드 설정의 주소·머리로 불러 실행 · 공통 이름 mcp__acora__* + 정체 · 허용 밖 도구 = 승인 카드 → 거절이면 실행 안 됨 · 출입증 없음·틀림 403 · 알림 202 · GET 405 · 세션이 끝나면 닫힘 · 스킬 폴더 = skills/extraRoots/set',
    use8?.name === 'mcp__acora__todo_set' && same(use8.mcp, { server: 'acora', tool: 'todo_set' }) && txt8 === '앱 도구 결과: todo_set 됨' && calls.length === 1 && calls[0].name === 'todo_set'
    && pm?.tool === 'mcp__acora__memory_write' && url8 === `http://127.0.0.1:${PORT}${MCP_HTTP_PATH}` && okList.result?.tools?.length === 2 && bad.status === 403 && none.status === 403 && note.status === 202 && getR.status === 405 && after.status === 403
    && sk?.extraRoots?.length === 1 && fs.existsSync(path.join(sk.extraRoots[0], 's1', 'SKILL.md')) && cfg8['permissions.acora_ro'].filesystem[path.dirname(sk.extraRoots[0])] === 'read', JSON.stringify({ use8, txt8, calls, pm, st: [bad.status, none.status, note.status, getR.status, after.status], sk }));

  // ---------- X9 models · info · status · complete ----------
  const ms = await codex.models(), info = await codex.info(false), stOn = await codex.status();
  process.env.FAKE_CODEX_LOGIN = '0'; const stOff = await codex.status(); delete process.env.FAKE_CODEX_LOGIN;
  const c1 = await codex.complete({ model: 'gpt-5.5-mini', system: '요약기', prompt: '안녕 글' });
  const sch = { type: 'object', properties: { brief: { type: 'string' }, title: { type: 'string' } }, required: ['brief'] };
  const c2 = await codex.complete({ model: 'gpt-5.5-mini', system: '요약기', prompt: '요약해라. title: 제목\n\n글:\n가나다라마바사아자차', schema: sch }), c3 = await codex.complete({ model: 'x', system: '', prompt: 'BRIEFFAIL', schema: sch });
  const ss9 = strictSchema({ type: 'object', properties: { items: { type: 'array', items: sch } }, required: ['items'] }), ea = execArgs({ model: 'm', schemaFile: 'f.json', effort: 'low', cwd: 'C:\\t' });
  const cap = codex.capabilities();
  log('X9 models = model/list (숨긴 모델 뺌, 깊이는 모델이 준 값) · info(요금제·기본값·한도 5시간/주) · fastModel = 작은 모델 · status = login status 종료 코드 · complete(글 / 형식 = 엄격한 형식으로 바꿔 넘기고 null 칸 뺌 / 실패) · capabilities(병렬 하위 agent 아님·훅 없음)',
    same(ms.map((x) => x.id), ['gpt-5.5', 'gpt-5.5-mini']) && same(ms[1].efforts, ['minimal', 'low']) && ms[0].label === 'GPT-5.5' && info.plan === 'plus' && info.defaults.model === 'gpt-5.5' && info.defaults.effort === 'high' && same(info.commands, [])
    && info.usage.session.percent === 12 && info.usage.weekly.percent === 3 && same(info.usage.limits.map((x) => [x.kind, x.model, x.percent].join(':')), ['session::12', 'weekly::3', 'weekly:gpt-5.5-bucket:40']) && codex.fastModel === 'gpt-5.5-mini' && fs.existsSync(path.join(dataDir, 'engines', 'codex', 'models.json')) && stOn.installed === true && stOn.signedIn === true && stOn.plan === 'plus' && stOff.signedIn === false
    && c1.ok && c1.output === '가짜 답: ' + '<instructions>\n요약기\n</instructions>\n\n안녕 글'.slice(-60) && c1.cost_usd === null && c1.usage.input_tokens === 1 && c2.ok && same(c2.output, { brief: 'B:가나다라마바사아' }) && c3.ok === false && /fake fail/.test(c3.error)
    && ss9.properties.items.items.additionalProperties === false && same(ss9.properties.items.items.required, ['brief', 'title']) && same(ss9.properties.items.items.properties.title.type, ['string', 'null']) && ss9.properties.items.items.properties.brief.type === 'string'
    && same(ea, ['exec', '--json', '--ephemeral', '--skip-git-repo-check', '-s', 'read-only', '-C', 'C:\\t', '-m', 'm', '-c', 'model_reasoning_effort="low"', '--output-schema', 'f.json', '-']) && readExec([{ type: 'turn.started' }]).ok === false
    && cap.parallelSubagents === false && same(cap.hooks, []) && cap.ask === true && codex.label === 'Codex (GPT)' && codex.installed() === true && pickEngine() === 'codex' /* claude는 준비 안 됨 */,
    JSON.stringify({ ms, info, stOn, stOff, c1, c2, c3 }));

  // ---------- X10 workspace 끝까지 (Codex 번역기 + 가짜 codex) ----------
  let D = { version: 1, people: [{ handle: '@나', name: '나' }], agents: [], convs: [], messages: [], approvals: [], aiOrder: [{ engine: 'codex' }] };
  const loadDomainStore = async () => structuredClone(D);
  let q = Promise.resolve();
  const mutateDomain = (fn) => { const run = q.then(async () => { const d = structuredClone(D); const result = await fn(d); d.version = (d.version || 0) + 1; D = d; return { domain: D, result: structuredClone(result) }; }); q = run.catch(() => {}); return run; };
  const sse = [], store = { agentPaths: (id) => ({ files: path.join(home, 'agents', id, 'files') }), assistantDir: () => path.join(home, 'files'), artifactDir: () => null, readInstructions: () => null };
  let appMode = 'manual';
  ws = createWorkspace({ loadDomainStore, mutateDomain, broadcastSse: (e) => sse.push(e), sendSseTo: (_f, e) => sse.push(e), dataDir, store, registry: null, caps, permMode: () => appMode });
  ws.setTools((_agent, sc) => mcpServer([{ name: 'todo_set', description: 'd', inputSchema: { type: 'object' } }], async (_n, args) => { await ws.setTodos({ convId: sc.convId, todos: args.todos }); return '할 일 보임'; }));
  const msgs = (cv) => D.messages.filter((x) => x.channelId === 'conv:' + cv.id), agentMsgs = (cv) => msgs(cv).filter((x) => x.authorType === 'agent');
  fs.rmSync(LOG, { force: true });
  const w1 = await ws.newConv('@나');
  await ws.appSay(w1, '안녕 codex', '@나', { id: 'x', source: 'test' });
  const wa = await poll(() => agentMsgs(w1)[0]);
  const sess = () => { try { return JSON.parse(fs.readFileSync(path.join(dataDir, 'engines', 'codex', 'sessions.json'), 'utf8')); } catch { return {}; } };
  await poll(() => sess()['default:' + w1.id]?.started);
  const sys10 = logged().find((l) => l.method === 'thread/start')?.params.developerInstructions || '';
  log('X10a workspace 한 턴: 대화 엔진 = codex · 답 글 · 세션 상태(threadId)가 engines\\codex\\sessions.json에 · 지시문에 다른 엔진 도구 이름 없음 (뜻으로 쓴 글)',
    w1.engine === 'codex' && wa?.text === '가짜 답: 안녕 codex' && wa.cost === null && /^th-/.test(sess()['default:' + w1.id]?.threadId || '') && /기본 비서/.test(sys10) && /mcp__acora__/.test(sys10)
    && !/AskUserQuestion|TodoWrite|WebSearch|WebFetch|Bash·PowerShell|Claude/.test(sys10) && /엔진에 든 질문·할 일 도구 대신/.test(sys10), JSON.stringify({ wa, sys: sys10.slice(0, 80) }));
  await ws.appSay(w1, 'TOOL:Bash 지워 줘', '@나', { id: 'x', source: 'test' });
  const apv = await poll(() => D.approvals.find((x) => x.convId === w1.id && x.status === 'pending'));
  await ws.appSay(w1, 'ATODO: 할 일', '@나', { id: 'x', source: 'test' }); // 승인 대기 중 보낸 말 = 대기열
  ws.stopByConv(w1.id);
  const stopMsg = await poll(() => agentMsgs(w1).find((x) => x.stopped));
  const w2 = await ws.newConv('@나');
  await ws.appSay(w2, 'ATODO: 할 일', '@나', { id: 'x', source: 'test' });
  const wt = await poll(() => agentMsgs(w2)[0]);
  const plan2 = (D.convs.find((x) => x.id === w2.id).plans || []).find((x) => x.by === 'claude');
  log('X10b 승인 요청 → 대기 승인 기록 (도구·명령·설명·경고·다시 묻지 않음 제안) · 멈춤 = (중단됨) · 앱 도구(http MCP) todo_set → AI 할 일 bar · 단계 줄',
    apv?.tool === 'Bash' && apv.what === 'rm -rf build' && apv.note === '빌드 폴더 지우기' && apv.warn === '파일 삭제·덮어쓰기 가능' && /npm test/.test(apv.always || '') && !!stopMsg
    && wt?.text === '가짜 답: 할 일 진행' && plan2?.nodes.length === 3 && plan2.nodes[0].status === 'completed' && wt.steps?.find((s) => s.t === 'tool')?.name === 'mcp__acora__todo_set' && !wt.steps.some((s) => s.t === 'text' && s.text.includes('가짜 답: 할 일 진행')) /* v10 E2 단계 = 객체 · 답 글은 단계에서 빠짐 */, JSON.stringify({ apv, stopMsg, wt, plan2 }));
  // 병렬 묶음: a → {b, c} → d. Codex는 한 턴에 여러 단계를 동시에 돌리지 않음 → b, c를 하나씩 차례로, d는 둘 다 끝난 뒤
  const w3 = await ws.newConv('@나'), step = (id, name) => ({ id, kind: 'step', name, items: [{ type: 'query', text: name + ' 하기' }] }), E = (f, t) => ({ from: [f, 'out'], to: [t, 'in'] });
  const pr3 = await ws.startPlan(w3.id, '@나', { nodes: [{ id: 's', kind: 'start' }, step('a', '가'), step('b', '나'), step('c', '다'), step('d', '라')], edges: [E('s', 'a'), E('a', 'b'), E('a', 'c'), E('b', 'd'), E('c', 'd')] });
  await poll(() => D.convs.find((x) => x.id === w3.id).run?.status === 'done', 15000);
  const m3s = msgs(w3), cards = m3s.filter((x) => x.planStep), run3 = D.convs.find((x) => x.id === w3.id).run;
  const map3 = logged().filter((l) => l.method === 'turn/start').map((l) => l.params.input[0].text).find((t) => t.includes('<plan steps='));
  log('X10c 병렬 묶음 → 단계 하나씩 차례로 (묶음 카드 없음, 합치는 단계는 둘 뒤, 모두 끝) · 지도 글 = "하나씩 차례로" (하위 agent 지시 없음)',
    !!pr3?.plan && run3?.status === 'done' && same(cards.map((x) => x.planStep.nodeId), ['a', 'b', 'c', 'd']) && !cards.some((x) => x.planStep.group) && same(run3.done.map((x) => x.nodeId), ['a', 'b', 'c', 'd'])
    && agentMsgs(w3).length === 4 && /앱이 하나씩 차례로 보낸다/.test(map3 || '') && !/서브 agent|Agent 도구|run_in_background|하위 agent/.test(map3 || ''), JSON.stringify({ cards: cards.map((x) => x.planStep.nodeId), run3, map: (map3 || '').slice(-200) }));
  // 사람의 답 (화면 API) → session.respond → Codex 답
  const call = async (method, p, body) => { let out = null; try { await ws.route({ method, headers: { origin: 'http://t', 'x-acora-ui': UI_SECRET } }, {}, new URL('http://t' + p), { readJsonBody: async () => body, sendJson: (_r, st, b2) => { out = { st, ...b2 }; } }); } catch (e) { out = { st: e.statusCode, error: e.message }; } return out; };
  const w4 = await ws.newConv('@나');
  await ws.appSay(w4, 'TOOL:Bash 지워 줘', '@나', { id: 'x', source: 'test' });
  const ap4 = await poll(() => D.approvals.find((x) => x.convId === w4.id && x.status === 'pending'));
  const al4 = await call('POST', `/api/approvals/${ap4?.id}/allow`, { as: '@나', always: true });
  const ok4 = await poll(() => agentMsgs(w4).find((x) => /도구 허용됨/.test(x.text)));
  await ws.appSay(w4, 'TOOL:mcp__slack__send 보내', '@나', { id: 'x', source: 'test' });
  const ap5 = await poll(() => D.approvals.find((x) => x.convId === w4.id && x.status === 'pending'));
  const dn5 = await call('POST', `/api/approvals/${ap5?.id}/deny`, { as: '@나' });
  const no5 = await poll(() => agentMsgs(w4).find((x) => /도구 거절됨/.test(x.text)));
  appMode = 'auto'; ws.permChanged();
  await ws.appSay(w4, 'TOOL:Bash 자동으로', '@나', { id: 'x', source: 'test' });
  const ok6 = await poll(() => agentMsgs(w4).filter((x) => /도구 허용됨/.test(x.text))[1]);
  const t6 = logged().filter((l) => l.method === 'turn/start' && /자동으로/.test(l.params.input[0].text)).at(-1)?.params;
  log('X10d 사람의 허용(다시 묻지 않음) → 엔진의 제안 그대로 답 · 외부 도구 승인 기록에 정체(mcp) + 경고 → 거절 = 그 도구만 (턴은 계속) · Mode auto로 바꾸면 도는 세션의 다음 턴부터 (승인 카드 없음)',
    al4?.st === 200 && /도구 허용됨 규칙 .*execpolicy_amendment/.test(ok4?.text || '') && ap5?.tool === 'mcp__slack__send' && same(ap5.mcp, { server: 'slack', tool: 'send' }) && ap5.warn === '외부 서비스 변경 가능' && dn5?.st === 200 && no5?.text === '도구 거절됨:' && !no5.failed
    && ok6?.text === '도구 허용됨' && t6?.permissions === 'acora_ws' && t6.approvalsReviewer === 'auto_review' && !D.approvals.some((x) => x.convId === w4.id && x.status === 'pending'), JSON.stringify({ al4, ok4: ok4?.text, ap5, dn5, no5: no5?.text, ok6: ok6?.text, t6 }));
  // X10e (v6 U7c) 엔진 질문 입구(requestUserInput)도 ask_user와 같은 거절: 깃발 없는 계획 단계 턴 → 승인 기록 없이 거절 → 단계는 이어 끝남
  const w5 = await ws.newConv('@나');
  appMode = 'manual'; ws.permChanged();
  const pr5 = await ws.startPlan(w5.id, '@나', { nodes: [{ id: 's', kind: 'start' }, { id: 'a', kind: 'step', name: '묻기', items: [{ type: 'query', text: 'TOOL:AskUserQuestion 물어봐' }] }], edges: [E('s', 'a')] });
  await poll(() => D.convs.find((x) => x.id === w5.id).run?.status === 'done', 15000);
  const a5 = agentMsgs(w5);
  log('X10e 깃발 없는 단계의 엔진 질문 = 거절 (카드 없음) · 단계 끝남', !!pr5?.plan && D.convs.find((x) => x.id === w5.id).run?.status === 'done' && a5.length === 1 && a5[0].text === '도구 거절됨:'
    && !D.approvals.some((x) => x.convId === w5.id), JSON.stringify({ a5: a5.map((x) => x.text), ap: D.approvals.filter((x) => x.convId === w5.id).length }));

  // X11 Plugins: 임시 CODEX_HOME (대본 tests/fixtures/codex-cli/home의 사본) · 개인 스킬 폴더 ~/.agents/skills도 임시 사용자 폴더로 (진짜 ~/.codex·~/.agents는 안 읽음)
  {
    const { tomlSetPluginEnabled, readMcpList, readCatalog } = await import('../server/engines/codex/inventory.mjs');
    const T = '# 주석\r\nmodel = "x"\r\n\r\n[plugins."a@m"]\r\nenabled = true  # 켬\r\nother = 1\r\n\r\n[features]\r\nenabled = true\r\n';
    const t1 = tomlSetPluginEnabled(T, 'a@m', false), t2 = tomlSetPluginEnabled(T, 'b@m', false), t3 = tomlSetPluginEnabled("[plugins.'a@m']\nx = 1\n[next]\n", 'a@m', false), t4 = tomlSetPluginEnabled('', 'a@m', true);
    const t5 = [tomlSetPluginEnabled('[plugins]\n"a@m".enabled = true\n', 'a@m', false), tomlSetPluginEnabled('plugins = { "a@m" = { enabled = true } }\n', 'a@m', false)];
    log('X11a config.toml: 그 줄만 바뀜(주석·다른 표·줄 끝 그대로) · 표에 값이 없으면 끼움 · 표가 없으면 끝에 더함 · 다른 꼴로 적힌 것은 안 고침(null)',
      t1 === T.replace('enabled = true  # 켬', 'enabled = false  # 켬') && t2 === T + '\r\n[plugins."b@m"]\r\nenabled = false\r\n' && t3 === "[plugins.'a@m']\nenabled = false\nx = 1\n[next]\n" && t4 === '[plugins."a@m"]\nenabled = true\n'
      && t5.every((x) => x === null) && tomlSetPluginEnabled(t1, 'a@m', true) === T, JSON.stringify({ t1, t2, t3, t4, t5 }));

    const CH = path.join(tmp, 'codex-home'), UH = path.join(tmp, 'user-home'), FX = path.join(ROOT, 'tests', 'fixtures', 'codex-cli');
    fs.cpSync(path.join(FX, 'home'), CH, { recursive: true, filter: () => true }); // filter를 줘야 함: 없으면 Node 24의 빠른 복사가 한글 경로에서 프로세스째 죽음 (종료 코드 127)
    fs.mkdirSync(path.join(UH, '.agents', 'skills', 'agent-skill'), { recursive: true }); fs.writeFileSync(path.join(UH, '.agents', 'skills', 'agent-skill', 'SKILL.md'), '---\nname: agent-skill\ndescription: 사용자 폴더의 스킬\n---\n');
    const keep = { CODEX_HOME: process.env.CODEX_HOME, USERPROFILE: process.env.USERPROFILE, HOME: process.env.HOME };
    Object.assign(process.env, { CODEX_HOME: CH, USERPROFILE: UH, HOME: UH, FAKE_CODEX_MCP_MS: '200' });
    try {
      const until = async (fn, ms = 10000) => { for (const end = Date.now() + ms; ;) { const v = await fn(); if (v || Date.now() > end) return v; await sleep(100); } }; // 엔진 명령을 띄우는 일이라 실제 시간으로 기다림
      const i0 = await codex.inventory({ fresh: true });
      const i1 = await until(async () => { const i = await codex.inventory(); return i.checkedAt && !i.checking ? i : null; });
      const P = (id) => i1?.plugins.find((p) => p.id === id), M = (n) => i1?.mcp.find((m) => m.name === n), dk = P('demo-kit@openai-curated');
      log('X11b 지금 있는 것: 플러그인(안에 든 MCP·스킬·엔진 전용 개수 = 받은 폴더) · 꺼진 것 = config.toml · 이상한 id 뺌 · 스킬(사용자 폴더·CODEX_HOME·플러그인) · MCP 처음 = 대화 세션이 남긴 마지막 결과(도구)·확인 중 → 로그인 필요·꺼 둔 서버·플러그인 것 · 도구는 이어 씀·목록에 없는 서버 빠짐 (12-02 C3)',
        i0.checking === true && !!i0.checkedAt && i0.mcp.find((m) => m.name === 'files')?.tools.length === 2 && i0.mcp.find((m) => m.name === 'demo-web')?.status === 'unknown' && i1?.plugins.length === 2 && dk?.enabled === true && dk.version === '1.0.0' && dk.description === '시험용 Codex 플러그인' && dk.source === 'user'
        && same(dk.mcp, [{ name: 'demo-web', url: 'https://example.com/mcp' }]) && same(dk.skills, ['demo-summary']) && same(dk.only, { commands: 1, hooks: 1, agents: 0 }) && P('off-kit@openai-curated')?.enabled === false && P('off-kit@openai-curated').version === ''
        && i1.skills.map((s) => `${s.name}:${s.origin}`).join() === 'agent-skill:personal,codex-notes:personal,demo-summary:plugin:demo-kit@openai-curated,off-skill:plugin:off-kit@openai-curated' && i1.skills[1].path === path.join(CH, 'skills', 'codex-notes')
        && M('docs')?.status === 'auth' && M('docs').url === 'https://docs.example.com/mcp' && M('docs').origin === 'user' && M('files')?.command === 'npx -y files-mcp' && M('files').status === 'unknown' && M('files').tools.length === 2 && !M('gone') && M('old')?.enabled === false
        && M('demo-web')?.origin === 'plugin:demo-kit@openai-curated' && i1.mcp.length === 4 && i1.connectors.length === 0 && !Number.isNaN(Date.parse(i1.checkedAt)), JSON.stringify(i1).slice(0, 1500));

      const before = fs.readFileSync(path.join(CH, 'config.toml'), 'utf8'), E = before.includes('\r\n') ? '\r\n' : '\n'; // 대본 파일의 줄 끝 그대로
      await codex.setEnabled('plugin', 'demo-kit@openai-curated', false); const mid = fs.readFileSync(path.join(CH, 'config.toml'), 'utf8');
      await codex.setEnabled('plugin', 'off-kit@openai-curated', true); const after = fs.readFileSync(path.join(CH, 'config.toml'), 'utf8'), i2 = await codex.inventory();
      const bad = [];
      for (const a of [['plugin', 'nope@x', false], ['mcp', 'docs', false], ['plugin', '../x', false]]) bad.push(await codex.setEnabled(...a).then(() => 0, (e) => e.statusCode));
      log('X11c 켜고 끄기 = config.toml [plugins."id"] enabled 한 줄 (없던 표는 끝에 더함 · 있던 줄은 주석 그대로) · 목록에 반영 · 없는 플러그인 404·다른 종류·이상한 id 400 · 설정 폴더에 다른 파일 안 남김',
        mid === before.replace(/(\r?\n)*$/, '') + `${E}${E}[plugins."demo-kit@openai-curated"]${E}enabled = false${E}` && after === mid.replace('enabled = false  # 꺼 둠', 'enabled = true  # 꺼 둠')
        && i2.plugins.find((p) => p.id === 'demo-kit@openai-curated').enabled === false && i2.plugins.find((p) => p.id === 'off-kit@openai-curated').enabled === true && bad.join() === '404,400,400'
        && fs.readdirSync(CH).sort().join() === 'config.toml,plugins,skills' && after.includes('model = "gpt-5.5"   # 기본 모델'), JSON.stringify({ mid, after, bad }));

      const c0 = await codex.catalog({ fresh: true }), c1 = await until(async () => { const c = await codex.catalog(); return !c.refreshing && c.items.length ? c : null; }), C = (id) => c1?.items.find((x) => x.id === id);
      const ml = readMcpList([{ name: 'a', transport: { type: 'streamable_http', url: 'https://a/mcp' }, auth_status: 'notLoggedIn' }, null, { transport: {} }]), rc = readCatalog([{ pluginId: 'x@m', name: 'x', marketplaceName: 'm', source: { source: 'git', url: 'https://github.com/o/r', ref: '../evil' } }]);
      log('X11d 마켓 목록: 처음엔 빈 목록·받는 중 → 받은 것 (하루 캐시 파일) · 공식 마켓 표시 · GitHub 출처만 주소 글 (안쪽 폴더·커밋) · 내 PC 폴더·GitLab = 추가 못 함 · 못 받는 것(NOT_AVAILABLE) 뺌',
        c0.refreshing === true && c1?.items.length === 4 && C('figma@openai-curated').official === true && C('figma@openai-curated').source === 'https://github.com/openai/figma-plugin/tree/abc1234' && C('figma@openai-curated').rev === '2.1.0' && C('figma@openai-curated').link === 'https://github.com/openai/figma-plugin'
        && C('sheet@acme').source === 'https://github.com/acme/plugins/tree/main/plugins/sheet' && C('sheet@acme').official === false && C('local-one@acme').source === null && C('gitlab-one@acme').source === null && !C('hidden@openai-curated')
        && fs.existsSync(path.join(dataDir, 'engines', 'codex', 'catalog.json')) && same(ml, [{ name: 'a', url: 'https://a/mcp', status: 'auth', enabled: true }]) && rc[0].source === null, JSON.stringify({ c0, c1, ml, rc }).slice(0, 900));
    } finally { for (const [k, v] of Object.entries(keep)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } delete process.env.FAKE_CODEX_MCP_MS; }
  }
} catch (e) {
  log('시험 중 오류', false, e?.stack || String(e));
} finally {
  ws?.quit();
  await sleep(300);
  srv.close();
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* 쓰는 중이면 둠 */ }
}
console.log(`\n${r.filter(Boolean).length}/${r.length} 통과`);
process.exit(r.every(Boolean) ? 0 : 1);
