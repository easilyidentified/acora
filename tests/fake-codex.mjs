// 시험 전용 가짜 codex (진짜 codex는 부르지 않음). 서버를 CODEX_BIN=<node.exe> + ACORA_TEST_CODEX_ARGS=["<이 파일>"]로 띄워 씀 (server/engines/codex/bin.mjs)
// 대본 = 조사 문서 codex-integration 14절 (openai/codex @7caec30 app-server 프로토콜을 소스에서 옮긴 것. 진짜 서버로 확인한 것은 아님 → docs/specs/engine-neutral-build-v1.md C3 목록)
// 세 가지로 불림:
//   … app-server       줄 단위 JSON (jsonrpc 칸 없음). initialize → thread/start|resume → turn/start … (아래 '턴 대본')
//   login status       종료 코드 0 = 로그인됨 (FAKE_CODEX_LOGIN=0이면 1). 글은 stderr
//   exec --json … -    한 번 호출: stdin 글 → JSONL (--output-schema가 있으면 가짜 claude와 같은 정해진 JSON, 글에 BRIEFFAIL이면 실패)
// 턴 대본 (글에 든 열쇠말, 가짜 claude와 같은 말):
//   SUBAGENT:<n> = 하위 agent n개 (spawnAgent → 그 스레드의 끝난 항목 → wait 끝. SUBRUN = 마지막은 도는 채로, 12-01 E) · SUBHANG = SUBAGENT:1 SUBRUN (가짜 claude와 같은 말, v5 S2)
//     Codex는 wait로 같은 턴 안에서 하위 agent를 기다림 → 하위 끝 뒤 이어 쓰는 남의 턴(가짜 claude SUBWAIT)은 없음
//   LIMIT:<유닉스 초|none> = 사용량 한도 거절 (v5 S3): 0.3초 뒤 rateLimits(5시간 창 100%, resetsAt = 그 초, none = 없음) → error usageLimitExceeded → 턴 실패
//     같은 낱말은 한 번만 (FAKE_CODEX_LIMITS 파일, 없으면 이 프로세스 안에서만)
//   (없음) = '가짜 답: <끝 60자>' · ECHO: = 받은 글 전체 · FOREIGN: = 남의 턴(tu-f)이 먼저 끝남 · [계획 갈래 = ANSWER:<답> 또는 '맞음'
//   SLOW:<ms> = 웹 검색(환율) 뒤 ms 기다림 (그사이 turn/interrupt면 interrupted) · TODO: = 내장 할 일(turn/plan/updated) 두 번 · BG: = 명령 하나 뒤 답 · HOOK: = '훅 없음' (Codex에는 훅 통로 없음)
//   TOOL:Bash|Write|mcp__slack__send|AskUserQuestion = 승인·질문 요청을 보내고 답을 기다림 → '도구 허용됨[ 규칙 …]' / '도구 거절됨: ' / '질문 답: {…}'
//   MCP:<앱 도구> (MCPID:<id> = 인자 {id}, workflow_start) · ATODO: = 스레드 설정의 mcp_servers.acora.url로 진짜 http 요청 (initialize → tools/list → tools/call) → '앱 도구 결과: …'. 허용(approval_mode approve)이 아닌 도구는 먼저 승인(elicitation)
//   ERR: = error 알림 뒤 턴 실패
// 열쇠 (thread/resume): id에 'lost' = no rollout found · 'busy' = already has an active writer
// 환경: FAKE_CODEX_LOG = 받은 요청을 한 줄 JSON으로 ({argv} · {method, params}, 구조화 출력 exec는 FAKE_CODEX_LOG.schema에 {text}) · FAKE_CODEX_NO_PROFILE=1 = 권한 프로필이 안 먹은 척 (activePermissionProfile 없음)
//       FAKE_CODEX_SANDBOX=danger|workspace = 엔진 기본 격리 (기본 readOnly) · FAKE_CODEX_NO_AUTO_REVIEW=1 = approvalsReviewer auto_review를 모르는 옛 버전
import fs from 'node:fs';
import { TOOLS, MCP_ARGS, MCP_TOOL, todoArgs } from './fake-args.mjs';

const argv = process.argv.slice(2), env = process.env;
const logLine = (o) => { if (env.FAKE_CODEX_LOG) fs.appendFileSync(env.FAKE_CODEX_LOG, JSON.stringify({ pid: process.pid, ...o }) + '\n'); }; // pid = 어느 프로세스(대화 하나)의 줄인지 (tests/engine-view.mjs)
const readAll = () => new Promise((res) => { let s = ''; process.stdin.setEncoding('utf8'); process.stdin.on('data', (d) => { s += d; }); process.stdin.on('end', () => res(s)); });

if (argv[0] === '--version') { console.log('codex-cli 0.167.0'); process.exit(0); }
if (argv[0] === 'login' && argv[1] === 'status') { const on = env.FAKE_CODEX_LOGIN !== '0'; console.error(on ? 'Logged in using ChatGPT' : 'Not logged in'); process.exit(on ? 0 : 1); }
// Plugins 목록 명령 (대본 = tests/fixtures/codex-cli, 진짜 출력 모양은 refs/codex cli/src/plugin_cmd.rs·mcp_cmd.rs에서 옮김). 받은 인자는 FAKE_CODEX_LOG.cli 에 한 줄씩
//   plugin list --json [--available]  켜짐 값 = CODEX_HOME/config.toml의 [plugins."<id>"] enabled (없으면 대본 값. 진짜 Codex도 이 설정을 읽음) · --available 없으면 available = []
//   mcp list --json                   FAKE_CODEX_MCP_MS 만큼 늦게 (로그인 상태를 알아보는 시간 흉내)
if (argv[0] === 'plugin' || argv[0] === 'mcp') {
  if (env.FAKE_CODEX_LOG) fs.appendFileSync(env.FAKE_CODEX_LOG + '.cli', JSON.stringify(argv) + '\n');
  const FX = new URL('./fixtures/codex-cli/', import.meta.url), fx = (n) => JSON.parse(fs.readFileSync(new URL(n, FX), 'utf8'));
  if (argv[0] === 'plugin' && argv[1] === 'list' && argv.includes('--json')) {
    let toml = ''; try { toml = fs.readFileSync(`${env.CODEX_HOME}/config.toml`, 'utf8'); } catch {}
    const on = (id, def) => { const m = toml.split(/\r?\n(?=\s*\[)/).find((t) => t.trimStart().startsWith(`[plugins."${id}"]`))?.match(/^\s*enabled\s*=\s*(true|false)/m); return m ? m[1] === 'true' : def; };
    const j = fx('plugin-list.json');
    console.log(JSON.stringify({ installed: j.installed.map((p) => ({ ...p, enabled: on(p.pluginId, p.enabled) })), available: argv.includes('--available') ? j.available : [] }, null, 2)); process.exit(0);
  }
  if (argv[0] === 'mcp' && argv[1] === 'list' && argv.includes('--json')) { await new Promise((r) => setTimeout(r, +(env.FAKE_CODEX_MCP_MS || 0))); console.log(JSON.stringify(fx('mcp-list.json'), null, 2)); process.exit(0); }
  console.error('fake codex: 모르는 인자 ' + argv.join(' ')); process.exit(2);
}
if (argv[0] === 'exec') {
  const text = await readAll(), line = (o) => process.stdout.write(JSON.stringify(o) + '\n');
  const si = argv.indexOf('--output-schema'), SCHEMA = si >= 0 ? fs.readFileSync(argv[si + 1], 'utf8') : '';
  if (!SCHEMA) logLine({ argv });
  else if (env.FAKE_CODEX_LOG) fs.appendFileSync(env.FAKE_CODEX_LOG + '.schema', JSON.stringify({ text }) + '\n'); // 구조화 출력 호출 기록 (가짜 claude FAKE_CLAUDE_LOG.schema와 같은 모양, 간단히 보기 시험)
  line({ type: 'thread.started', thread_id: 'th-exec' }); line({ type: 'turn.started' });
  if (text.includes('BRIEFFAIL')) { line({ type: 'turn.failed', error: { message: 'fake fail' } }); process.exit(1); }
  let answer = '가짜 답: ' + text.slice(-60);
  if (SCHEMA) { // 가짜 claude와 같은 정해진 답 (AI 요약·제목). 선택 칸(title)은 엄격한 형식이라 null로 옴
    const so = SCHEMA.includes('"items"')
      ? { items: [...text.matchAll(/^\[([^\]]+)\] (.*)$/gm)].map((x) => ({ id: x[1], brief: 'B:' + x[2].slice(0, 8) })) }
      : (() => { const t = text.split('글:\n')[1] || ''; return { brief: 'B:' + t.slice(0, 8), ...(SCHEMA.includes('"title"') ? { title: text.includes('title:') && t.includes('AITITLE') ? 'T:AI' : null } : {}) }; })();
    answer = JSON.stringify(so);
  }
  line({ type: 'item.completed', item: { id: 'item_0', type: 'agent_message', text: answer } });
  line({ type: 'turn.completed', usage: { input_tokens: 1, cached_input_tokens: 0, output_tokens: 1, reasoning_output_tokens: 0 } });
  process.exit(0);
}
if (!argv.includes('app-server')) { console.error('fake codex: 모르는 인자 ' + argv.join(' ')); process.exit(2); }

// ---------- app-server ----------
logLine({ argv });
const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');
const N = (method, params) => out({ method, params });
let ready = false, th = null, seq = 0, turn = null, slow = null, mcpReady = false;
const waits = new Map(); // 서버 요청 id → 답 받는 곳
const ask = (method, params) => new Promise((res) => { const id = `srv-${++seq}`; waits.set(id, res); out({ id, method, params }); });
const MODELS = [
  { id: 'gpt-5.5', model: 'gpt-5.5', displayName: 'GPT-5.5', description: '기본 모델', hidden: false, isDefault: true, supportedReasoningEfforts: [{ reasoningEffort: 'low', description: '' }, { reasoningEffort: 'medium', description: '' }, { reasoningEffort: 'high', description: '' }], defaultReasoningEffort: 'medium' },
  { id: 'gpt-5.5-mini', model: 'gpt-5.5-mini', displayName: 'GPT-5.5 mini', description: '빠름', hidden: false, isDefault: false, supportedReasoningEfforts: [{ reasoningEffort: 'minimal', description: '' }, { reasoningEffort: 'low', description: '' }], defaultReasoningEffort: 'low' },
  { id: 'codex-auto-review', model: 'codex-auto-review', displayName: 'Auto review', description: '', hidden: true, isDefault: false, supportedReasoningEfforts: [], defaultReasoningEffort: 'medium' }];
const RATE = { limitId: 'codex', primary: { usedPercent: 12, windowDurationMins: 300, resetsAt: 1790000000 }, secondary: { usedPercent: 3, windowDurationMins: 10080, resetsAt: 1790500000 } };
const rpcErr = (code, message) => Object.assign(new Error(message), { code });

// thread/start·resume 답. 권한 프로필 = 스레드 설정에 정의된 것만 (없으면 오류) · sandbox와 같이 못 씀
function openThread(p, id) {
  if (p.sandbox && p.permissions) throw rpcErr(-32600, 'permissions cannot be combined with sandbox');
  if (p.approvalsReviewer === 'auto_review' && env.FAKE_CODEX_NO_AUTO_REVIEW === '1') throw rpcErr(-32600, 'unknown variant `auto_review`');
  const def = p.permissions ? p.config?.[`permissions.${p.permissions}`] : null;
  if (p.permissions && !p.permissions.startsWith(':') && !def) throw rpcErr(-32600, `unknown permissions profile ${p.permissions}`);
  const ro = def ? def.extends === ':read-only' : (env.FAKE_CODEX_SANDBOX || 'readOnly') === 'readOnly';
  const sandbox = !def && env.FAKE_CODEX_SANDBOX === 'danger' ? { type: 'dangerFullAccess' } : ro ? { type: 'readOnly', networkAccess: false } : { type: 'workspaceWrite', writableRoots: [], networkAccess: false, excludeTmpdirEnvVar: false, excludeSlashTmp: false };
  th = { id, config: p.config || {}, reviewer: p.approvalsReviewer || 'user', policy: p.approvalPolicy || 'on-request', profile: p.permissions || null, cwd: p.cwd || process.cwd() };
  return { thread: { id, sessionId: 'se-1', preview: '', ephemeral: false, modelProvider: 'openai', model: p.model || 'gpt-5.5', cwd: th.cwd, status: { type: 'idle' }, createdAt: 1, updatedAt: 1, cliVersion: '0.167.0', source: 'appServer', turns: [] },
    model: p.model || 'gpt-5.5', modelProvider: 'openai', cwd: th.cwd, instructionSources: [], approvalPolicy: th.policy, approvalsReviewer: th.reviewer, sandbox,
    activePermissionProfile: p.permissions && env.FAKE_CODEX_NO_PROFILE !== '1' ? { id: p.permissions, extends: def?.extends || null } : null, reasoningEffort: 'medium' };
}

// ---------- 턴 ----------
const itemBase = () => ({ threadId: th.id, turnId: turn.id });
const started = (item) => turn && N('item/started', { ...itemBase(), startedAtMs: Date.now(), item });
const completed = (item) => turn && N('item/completed', { ...itemBase(), completedAtMs: Date.now(), item });
function say(text, phase = 'final_answer') {
  if (!turn) return; // 중단된 턴의 뒤늦은 답
  const id = `it-${++seq}`;
  started({ type: 'agentMessage', id, text: '', phase });
  const half = Math.ceil(text.length / 2);
  for (const delta of [text.slice(0, half), text.slice(half)].filter(Boolean)) N('item/agentMessage/delta', { ...itemBase(), itemId: id, delta });
  completed({ type: 'agentMessage', id, text, phase });
}
function end(status = 'completed', error = null, rateLimits = RATE) {
  const t = turn; turn = null; if (!t) return;
  const u = { totalTokens: 300, inputTokens: 250, cachedInputTokens: 100, cacheWriteInputTokens: 0, outputTokens: 50, reasoningOutputTokens: 10 };
  N('thread/tokenUsage/updated', { threadId: th.id, turnId: t.id, tokenUsage: { total: u, last: u, modelContextWindow: 400000 } });
  N('account/rateLimits/updated', { rateLimits });
  N('turn/completed', { threadId: th.id, turn: { id: t.id, items: [], status, error, startedAt: 1, completedAt: 2, durationMs: 1 } });
}
const done = (text) => { say(text); end(); };
const limitSeen = new Set();
const limited = (k) => {
  const f = env.FAKE_CODEX_LIMITS, seen = f ? (() => { try { return fs.readFileSync(f, 'utf8').split('\n'); } catch { return []; } })() : [...limitSeen];
  if (seen.includes(k)) return true;
  if (f) fs.appendFileSync(f, k + '\n'); else limitSeen.add(k);
  return false;
};
// 앱 도구 = 스레드 설정의 http MCP 서버로 진짜 요청
const acora = () => (th.config['mcp_servers.acora.url'] ? { url: th.config['mcp_servers.acora.url'], headers: th.config['mcp_servers.acora.http_headers'] || {}, tools: th.config['mcp_servers.acora.tools'] || {}, off: th.config['mcp_servers.acora.disabled_tools'] || [] } : null);
async function mcpPost(msg) {
  const a = acora(), r = await fetch(a.url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...a.headers }, body: JSON.stringify({ jsonrpc: '2.0', ...msg }) });
  if (r.status === 202) return null;
  if (!r.ok) throw new Error(`MCP http ${r.status}`);
  return r.json();
}
async function mcpCall(tool, args) {
  const a = acora(); if (!a) return { text: '앱 도구 없음 (mcp_servers.acora 설정이 없음)', failed: true };
  const id = `it-${++seq}`, item = { type: 'mcpToolCall', id, server: 'acora', tool, arguments: args, status: 'inProgress', result: null, error: null };
  started(item);
  try {
    if (!mcpReady) { await mcpPost({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'fake-codex', version: '0' } } }); await mcpPost({ method: 'notifications/initialized' }); mcpReady = true; }
    const list = (await mcpPost({ id: 2, method: 'tools/list', params: {} }))?.result?.tools || [];
    if (!list.some((t) => t.name === tool) || a.off.includes(tool)) throw new Error(`모르는 도구: ${tool}`);
    if (a.tools[tool]?.approval_mode !== 'approve' && th.reviewer !== 'auto_review') { // 허용 목록에 없는 앱 도구 = 승인 (MCP 승인 = elicitation)
      const r = await ask('mcpServer/elicitation/request', { threadId: th.id, turnId: turn.id, serverName: 'acora', mode: 'form', message: `Allow acora to run ${tool}?`, requestedSchema: { type: 'object', properties: {} }, _meta: { codex_approval_kind: 'mcp_tool_call', persist: 'session', tool_name: tool, tool_params: args } });
      if (r?.action !== 'accept') { completed({ ...item, status: 'failed', error: { message: 'user rejected MCP tool call' } }); return { text: '도구 거절됨: ', denied: true }; }
    }
    const r = await mcpPost({ id: 3, method: 'tools/call', params: { name: tool, arguments: args } });
    completed({ ...item, status: r?.result?.isError ? 'failed' : 'completed', result: r?.result || null });
    return { text: r?.result?.content?.[0]?.text || JSON.stringify(r) };
  } catch (e) { completed({ ...item, status: 'failed', error: { message: e.message } }); return { text: `오류: ${e.message}`, failed: true }; }
}
async function runTurn(text) {
  if (text.includes('FOREIGN:')) { // 남의 턴 (하위 작업 알림 흉내)이 먼저 끝남
    const mine = turn; turn = { id: 'tu-f' };
    N('turn/started', { threadId: th.id, turn: { id: 'tu-f', items: [], status: 'inProgress', error: null } }); say('백그라운드 작업 알림 답'); end(); turn = mine;
  }
  if (text.includes('[계획 갈래') && !text.includes('JUDGEASK')) return done( // JUDGEASK = 판단 대신 아래 MCP: 도구 호출 (v6 U7c)
(text.match(/ANSWER:(\S+)/) || [, '맞음'])[1]);
  if (/(^|[^A])TODO:/.test(text)) {
    const plan = (st) => N('turn/plan/updated', { ...itemBase(), explanation: null, plan: [{ step: '자료 찾기', status: st[0] }, { step: '표 만들기', status: st[1] }, { step: '정리하기', status: st[2] }] });
    plan(['inProgress', 'pending', 'pending']); await new Promise((r) => setTimeout(r, 300)); plan(['completed', 'inProgress', 'pending']); return done('가짜 답: 할 일 진행');
  }
  const sl = text.match(/SLOW:(\d+)/);
  if (sl) {
    const id = `it-${++seq}`; started({ type: 'webSearch', id, query: '환율', action: null });
    slow = setTimeout(() => { slow = null; completed({ type: 'webSearch', id, query: '환율', action: { type: 'search' } }); done('가짜 답: ' + text.slice(-60)); }, +sl[1]); return;
  }
  if (text.includes('ERR:')) { N('error', { error: { message: "You've hit your usage limit. try again at 3:05 PM.", codexErrorInfo: 'usageLimitExceeded' }, willRetry: false, threadId: th.id, turnId: turn.id }); return end('failed', { message: "You've hit your usage limit. try again at 3:05 PM.", codexErrorInfo: 'usageLimitExceeded' }); }
  if (text.includes('BG:')) { const id = `it-${++seq}`, c = { type: 'commandExecution', id, command: 'python crawl.py', cwd: th.cwd, source: 'agent', commandActions: [] }; started({ ...c, status: 'inProgress' }); completed({ ...c, status: 'completed', exitCode: 0, aggregatedOutput: '', durationMs: 1 }); return done('백그라운드에서 돌리는 중'); }
  if (text.includes('ECHO:')) return done('받은 글:\n' + text);
  const lm = text.match(/LIMIT:(\d+|none)\S*/); // 뒤에 붙인 표(#1 등) = 다른 낱말
  if (lm && !limited(lm[0])) { // 0.3초 뒤 (그사이 보낸 말은 서버 대기열에). 진짜 순서 = 한도 값 갱신 → 오류 → 턴 실패
    const rl = { limitId: 'codex', primary: { usedPercent: 100, windowDurationMins: 300, resetsAt: lm[1] === 'none' ? null : +lm[1] }, secondary: RATE.secondary }, e = { message: "You've hit your usage limit.", codexErrorInfo: 'usageLimitExceeded' };
    setTimeout(() => { if (!turn) return; N('account/rateLimits/updated', { rateLimits: rl }); N('error', { error: e, willRetry: false, threadId: th.id, turnId: turn.id }); end('failed', e, rl); }, 300); return;
  }
  const sa = text.match(/SUBAGENT:(\d+)/) || (text.includes('SUBHANG') && [, '1']);
  if (sa) {
    for (let i = 1, n = +sa[1]; i <= n; i++) {
      const kid = `th-kid-${++seq}`, last = /SUBRUN|SUBHANG/.test(text) && i === n, id = `it-${++seq}`;
      const c = { type: 'collabAgentToolCall', id, tool: 'spawnAgent', senderThreadId: th.id, prompt: `조사 ${i}\n자세히`, model: null, reasoningEffort: null };
      started({ ...c, status: 'inProgress', receiverThreadIds: [], agentsStates: {} });
      completed({ ...c, status: 'completed', receiverThreadIds: [kid], agentsStates: { [kid]: { status: 'running', message: null } } });
      N('item/completed', { threadId: kid, turnId: 'tk', item: { type: 'webSearch', id: 'k1', query: 'banana 철자', action: { type: 'search' } } });
      N('item/completed', { threadId: kid, turnId: 'tk', item: { type: 'agentMessage', id: 'k2', text: '6', phase: 'final_answer' } });
      if (!last) completed({ type: 'collabAgentToolCall', id: `it-${++seq}`, tool: 'wait', status: 'completed', senderThreadId: th.id, receiverThreadIds: [kid], prompt: null, model: null, reasoningEffort: null, agentsStates: { [kid]: { status: 'completed', message: '6' } } });
    }
    return done('하위 agent 답');
  }
  if (text.includes('ATODO:')) { await mcpCall('todo_set', todoArgs(['in_progress', 'pending', 'pending'])); await new Promise((r) => setTimeout(r, 300)); await mcpCall('todo_set', todoArgs(['completed', 'in_progress', 'pending'])); return done('가짜 답: 할 일 진행'); }
  if (text.includes('HOOK:')) return done('훅 없음');
  const mc = text.match(/MCP:(\w+)/);
  if (mc) { const mid = text.match(/MCPID:([\w-]+)/)?.[1], r = await mcpCall(MCP_TOOL[mc[1]] || mc[1], mid ? { ...MCP_ARGS[mc[1]], id: mid } : MCP_ARGS[mc[1]] || {}); return done(r.denied ? r.text : '앱 도구 결과: ' + r.text.slice(0, text.includes('MCPFULL') ? 60000 : 600)); }
  const t = text.match(/TOOL:(\w+)/);
  if (!t) return done('가짜 답: ' + text.slice(-60));
  const name = t[1], input = TOOLS[name] || {}, id = `it-${++seq}`, auto = th.reviewer === 'auto_review' || th.policy === 'never';
  const verdict = (ok, rule) => done(ok ? '도구 허용됨' + (rule ? ' 규칙 ' + JSON.stringify(rule) : '') : '도구 거절됨: ');
  if (name === 'AskUserQuestion') {
    const qs = input.questions.map((q, i) => ({ id: `q${i + 1}`, header: q.header, question: q.question, isOther: false, isSecret: false, options: q.options }));
    const r = await ask('item/tool/requestUserInput', { ...itemBase(), itemId: id, questions: qs, isBlocking: true, autoResolutionMs: null });
    const ans = Object.fromEntries(qs.filter((q) => r?.answers?.[q.id]).map((q) => [q.question, r.answers[q.id].answers.join(', ')]));
    return done(Object.keys(ans).length ? '질문 답: ' + JSON.stringify(ans) + ' 질문수 ' + qs.length : '도구 거절됨: ');
  }
  if (name === 'Write') {
    const item = { type: 'fileChange', id, changes: [{ path: input.file_path, kind: { type: 'add' }, diff: '+' + input.content + '\n' }] };
    started({ ...item, status: 'inProgress' });
    const r = auto ? { decision: 'accept' } : await ask('item/fileChange/requestApproval', { ...itemBase(), itemId: id, startedAtMs: Date.now(), reason: 'write outside sandbox', grantRoot: null });
    const ok = ['accept', 'acceptForSession'].includes(r?.decision);
    completed({ ...item, status: ok ? 'completed' : 'declined' }); return verdict(ok, r?.decision === 'acceptForSession' ? r.decision : null);
  }
  if (name.startsWith('mcp__')) {
    const [, server, tool] = name.split('__'), item = { type: 'mcpToolCall', id, server, tool, arguments: input, status: 'inProgress', result: null, error: null };
    started(item);
    const r = auto ? { action: 'accept' } : await ask('mcpServer/elicitation/request', { threadId: th.id, turnId: turn.id, serverName: server, mode: 'form', message: `Allow ${server} to run ${tool}?`, requestedSchema: { type: 'object', properties: {} }, _meta: { codex_approval_kind: 'mcp_tool_call', persist: 'session', tool_name: tool, tool_params: input } });
    const ok = r?.action === 'accept';
    completed({ ...item, status: ok ? 'completed' : 'failed', error: ok ? null : { message: 'user rejected MCP tool call' } }); return verdict(ok, r?._meta?.persist ? r._meta : null);
  }
  const item = { type: 'commandExecution', id, command: input.command || name, cwd: th.cwd, source: 'agent', commandActions: [] }; // Bash와 그 밖의 이름 = 명령
  started({ ...item, status: 'inProgress' });
  const r = auto ? { decision: 'accept' } : await ask('item/commandExecution/requestApproval', { ...itemBase(), itemId: id, startedAtMs: Date.now(), kind: 'command', command: item.command, cwd: th.cwd, reason: input.description || 'needs approval', proposedExecpolicyAmendment: ['npm', 'test'] });
  const d = r?.decision, ok = d === 'accept' || d === 'acceptForSession' || !!d?.acceptWithExecpolicyAmendment;
  completed({ ...item, status: ok ? 'completed' : 'declined', exitCode: ok ? 0 : null, aggregatedOutput: '', durationMs: 1 });
  return verdict(ok, ok && d !== 'accept' ? d : null);
}

async function handle(m) {
  if (m.method === undefined) { const w = waits.get(m.id); if (w) { waits.delete(m.id); N('serverRequest/resolved', { threadId: th?.id, requestId: m.id }); w(m.error ? null : m.result); } return; } // 서버 요청의 답
  if (m.id === undefined) { if (m.method === 'initialized') ready = true; return; }
  const ok = (result) => out({ id: m.id, result }), p = m.params || {};
  if (m.method !== 'initialize') logLine({ method: m.method, params: p });
  try {
    if (m.method === 'initialize') return ok({ userAgent: 'codex/0.167.0', codexHome: 'C:\\Users\\x\\.codex', platformFamily: 'windows', platformOs: 'windows' });
    if (!ready) throw rpcErr(-32600, 'Not initialized');
    if (m.method === 'skills/extraRoots/set') return ok({});
    if (m.method === 'model/list') return ok({ data: MODELS, nextCursor: null });
    if (m.method === 'account/read') return ok({ account: { type: 'chatgpt', email: 'x@y', planType: 'plus' }, requiresOpenaiAuth: true });
    if (m.method === 'account/rateLimits/read') return ok({ rateLimits: RATE, rateLimitsByLimitId: { codex: RATE, 'gpt-5.5-bucket': { limitId: 'gpt-5.5-bucket', primary: { usedPercent: 40, windowDurationMins: 10080, resetsAt: 1790500000 } } } }); // C2: 모델별 버킷 = 목록에
    if (m.method === 'mcpServerStatus/list') return ok({ data: [ // 12-01 A (v2/mcp.rs McpServerStatus 모양). 이름 = tests/fixtures/codex-cli/mcp-list.json
      { name: 'files', runtimeStatus: 'connected', authStatus: 'unsupported', tools: { read_file: { name: 'read_file', description: '파일 읽기', inputSchema: {} }, list_dir: { name: 'list_dir', inputSchema: {} } }, resources: [], resourceTemplates: [] },
      { name: 'gone', runtimeStatus: 'connected', authStatus: 'unsupported', tools: { x: { name: 'x', inputSchema: {} } }, resources: [], resourceTemplates: [] },
    ], nextCursor: null });
    if (m.method === 'config/read') return ok({ config: { model: 'gpt-5.5', model_reasoning_effort: 'high' }, origins: {} });
    if (m.method === 'thread/start') { const r = openThread(p, 'th-' + Math.random().toString(16).slice(2, 10)); ok(r); N('thread/started', { thread: { id: r.thread.id } }); return; }
    if (m.method === 'thread/resume') {
      if (String(p.threadId).includes('lost')) throw rpcErr(-32600, `no rollout found for thread id ${p.threadId}`);
      if (String(p.threadId).includes('busy')) throw rpcErr(-32600, `thread ${p.threadId} already has an active writer`);
      return ok(openThread(p, p.threadId));
    }
    if (m.method === 'turn/start') {
      if (!th || p.threadId !== th.id) throw rpcErr(-32600, 'thread not found');
      if (p.approvalsReviewer) th.reviewer = p.approvalsReviewer; if (p.approvalPolicy) th.policy = p.approvalPolicy; if (p.permissions) th.profile = p.permissions;
      turn = { id: `tu-${++seq}` };
      const t = { id: turn.id, items: [], status: 'inProgress', error: null }, text = (p.input || []).map((x) => x.text || '').join('\n');
      N('turn/started', { threadId: th.id, turn: t }); // 응답보다 먼저 (진짜 서버도 그럴 수 있음)
      ok({ turn: t });
      const um = { type: 'userMessage', id: `it-${++seq}`, clientId: p.clientUserMessageId || null, content: p.input }; started(um); completed(um);
      runTurn(text).catch((e) => { if (!turn) return; say('가짜 codex 오류: ' + e.message); end('failed', { message: e.message }); });
      return;
    }
    if (m.method === 'turn/interrupt') { ok({}); if (slow) { clearTimeout(slow); slow = null; } if (turn) { for (const [id, w] of waits) { waits.delete(id); N('serverRequest/resolved', { threadId: th.id, requestId: id }); w(null); } end('interrupted'); } return; }
    throw rpcErr(-32601, 'method not found');
  } catch (e) { out({ id: m.id, error: { code: e.code || -32603, message: e.message } }); }
}
let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); let m; try { m = JSON.parse(line); } catch { continue; } handle(m); } });
process.stdin.on('end', () => process.exit(0));
