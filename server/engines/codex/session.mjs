// Codex 번역기 세션: `codex app-server` 프로세스 1개 = 대화 1개 (스레드 1개) ↔ 공통 이벤트 (server/engines/engine.mjs)
// 근거 (refs/codex @7caec30): 알림 목록 app-server-protocol/src/protocol/common.rs:2102-2224 · 항목 v2/item.rs · 승인 요청·답 item.rs:71-129,1692-1795 · MCP 승인 v2/mcp.rs:452-470,935-945 · 질문 item.rs:1986-2055
//   Orca: 서버 요청은 모두 카드가 되거나 안전한 기본 답 (main/codex/structured/prompts/codex-server-request-disposition.ts:27-82)
// 번역 3개는 순수 함수 (시험 engine_codex): translate(알림 → 이벤트) · request(서버 요청 → 이벤트 | 바로 답) · answerOf(공통 답 → Codex 답)
import { EventEmitter } from 'node:events';
import { spawnCodex, killTree, connect, handshake } from './bin.mjs';
import { buildThread, protectionProblem, SKILLS_SUB } from './config.mjs';
import { resolveMode } from '../engine.mjs';
import { appOfResult } from '../../../shared/mcpapp.mjs';
import { mcpHttpOpen } from '../mcp.mjs';
import { mcpIdentity, AGENT_TEXT_MAX, agentText, agentTool, agentResult } from '../tools.mjs';
import { hookDecision } from '../../capabilities.mjs';
import { t } from '../../../shared/i18n/index.mjs';

// 셸 명령 → 공통 도구 이름 (PowerShell로 시작하면 PowerShell, 그 밖은 Bash)
const shellName = (cmd) => (/^\s*"?(?:[^"\s]*[\\/])?(?:powershell|pwsh)(?:\.exe)?"?(?:\s|$)/i.test(String(cmd || '')) ? 'PowerShell' : 'Bash');
const TOOL_ITEMS = ['commandExecution', 'fileChange', 'mcpToolCall', 'webSearch', 'collabAgentToolCall', 'imageView'];
const changesOf = (it) => (Array.isArray(it?.changes) ? it.changes : []).map((c) => ({ path: String(c?.path || ''), kind: String(c?.kind?.type || ''), diff: String(c?.diff || '').slice(0, 4000) }));
const fileTool = (cs) => (cs.length && cs.every((c) => c.kind === 'add') ? 'Write' : 'Edit');
const mcpName = (server, tool) => `mcp__${server}__${tool}`; // 모델이 보는 이름과 같음 (codex-mcp/src/mcp/mod.rs:73,89-92)
// 항목 → tool_use 값 (공통 도구 이름, server/engines/tools.mjs). 도구 항목이 아니면 null
export function toolUse(it) {
  const base = { id: it.id, background: false };
  if (it.type === 'commandExecution') return { ...base, name: shellName(it.command), input: { command: String(it.command || ''), ...(it.cwd ? { cwd: it.cwd } : {}) } };
  if (it.type === 'fileChange') { const cs = changesOf(it); return { ...base, name: fileTool(cs), input: { file_path: cs[0]?.path || '', changes: cs } }; }
  if (it.type === 'mcpToolCall') { const name = mcpName(it.server, it.tool); return { ...base, name, input: it.arguments ?? {}, mcp: mcpIdentity(name, { server: it.server, tool: it.tool }) }; }
  if (it.type === 'webSearch') return { ...base, name: 'WebSearch', input: { query: String(it.query || '') } };
  if (it.type === 'collabAgentToolCall') return { ...base, name: 'Agent', input: { description: String(it.prompt || it.tool || '') } };
  if (it.type === 'imageView') return { ...base, name: 'Read', input: { file_path: String(it.path || '') } };
  return null;
}
// 도구 항목 → 결과 글 (v10 E): 명령 = 출력 · 외부 도구 = 결과 글 조각 또는 오류 · 파일 고침 = 바뀐 부분 · 그 밖 = 없음
const resultOf = (it) => (it.type === 'commandExecution' ? String(it.aggregatedOutput || '')
  : it.type === 'mcpToolCall' ? (it.error ? String(it.error?.message || it.error) : (Array.isArray(it.result?.content) ? it.result.content : []).filter((c) => c?.type === 'text').map((c) => c.text).join('\n'))
  : it.type === 'fileChange' ? changesOf(it).map((c) => c.diff).filter(Boolean).join('\n') : '');
const failed = (it) => (it.type === 'commandExecution' ? it.status !== 'completed' || (it.exitCode ?? 0) !== 0 : it.type === 'mcpToolCall' ? it.status === 'failed' || it.error != null : ['failed', 'declined'].includes(it.status));

const LIMIT_ERR = 'usageLimitExceeded'; // 사용량 한도 오류 (오류·턴 실패의 codexErrorInfo, v5 S3)
// 한도 창: 분 값으로 구분 (300 = 5시간, 10080 = 주. 자리(primary·secondary)에 기대지 않음). resetsAt = 유닉스 초 → ISO
//   계정 한도만 (limitId 없음 또는 'codex'. 모델별 버킷은 뺌). Orca codex-rate-limit-window-classification.ts:1-3,40-53
export function limitsOf(rl) {
  if (!rl || (rl.limitId != null && rl.limitId !== 'codex')) return null;
  const ws = [rl.primary, rl.secondary].filter((w) => w && typeof w.usedPercent === 'number');
  const pick = (mins) => { const w = ws.find((v) => Math.abs((v.windowDurationMins || 0) - mins) <= 1); return w ? { percent: w.usedPercent, resetsAt: w.resetsAt ? new Date(w.resetsAt * 1000).toISOString() : null } : null; };
  const session = pick(300), weekly = pick(10080);
  return session || weekly ? { session, weekly } : null;
}
// 한도 목록 (C2, 문서만·미확인): account/rateLimits/read 응답 {rateLimits, rateLimitsByLimitId{limitId: 같은 모양}} → 묶음마다 창마다 {kind(session·weekly·'<분>m'), model(모델별 버킷 = limitId, 계정 한도 = ''), percent, resetsAt}
const winKind = (m) => (Math.abs((m || 0) - 300) <= 1 ? 'session' : Math.abs((m || 0) - 10080) <= 1 ? 'weekly' : `${m || 0}m`);
export const limitListOf = (r) => Object.values(r?.rateLimitsByLimitId || (r?.rateLimits ? { codex: r.rateLimits } : {})).slice(0, 20).flatMap((rl) => [rl?.primary, rl?.secondary]
  .filter((w) => w && typeof w.usedPercent === 'number').map((w) => ({ kind: winKind(w.windowDurationMins), model: rl.limitId && rl.limitId !== 'codex' ? String(rl.limitId).slice(0, 60) : '', percent: w.usedPercent, resetsAt: w.resetsAt ? new Date(w.resetsAt * 1000).toISOString() : null })));

// MCP 상태 (12-01 A): 요청 mcpServerStatus/list {threadId, detail:'toolsAndAuthOnly'} → {data:[{name, runtimeStatus, authStatus, tools:{이름: {name, description}}}], nextCursor}
//   근거 = openai/codex main (494c43b) app-server-protocol/src/protocol/common.rs:1369-1373 · v2/mcp.rs:48-122. name = 설정의 서버 이름 = `codex mcp list` 줄 이름. 첫 쪽만 (limit 100)
//   runtimeStatus 없는 옛 판 = 'unknown' (추정 안 함). 그 요청을 모르는 판이면 오류 → 조용히 안 냄
const CODEX_MCP_ST = { connected: 'ok', authenticationRequired: 'auth', failed: 'failed', starting: 'pending', notStarted: 'pending' };
export const codexServersOf = (r) => (Array.isArray(r?.data) ? r.data : []).filter((s) => s && typeof s.name === 'string').slice(0, 300).map((s) => ({
  name: s.name, status: CODEX_MCP_ST[s.runtimeStatus] || 'unknown',
  tools: Object.entries(s.tools && typeof s.tools === 'object' ? s.tools : {}).slice(0, 500).map(([k, t]) => ({ name: String(t?.name || k), description: typeof t?.description === 'string' ? t.description.slice(0, 300) : '' })) }));

// 하위 agent (12-01 E): collabAgentToolCall 항목 {tool, receiverThreadIds, prompt, agentsStates{스레드: {status, message}}} (openai/codex main v2/item.rs CollabAgentToolCall)
//   spawnAgent의 받는 스레드 = 하위 agent 하나 (id = 그 스레드 id, 종류 칸 없음 → type ''). 상태 = agentsStates (wait·closeAgent 등 어느 항목에 와도 같은 칸)
//   대화 = 같은 연결로 오는 그 스레드의 끝난 항목 (item/completed: 답 글·도구). 사람 글(= 지시)은 prompt로 이미 있음 → 안 실음. st.kids = 스레드 id 모음
const KID_ST = { pendingInit: 'running', running: 'running', completed: 'done', errored: 'failed', interrupted: 'stopped', shutdown: 'stopped' };
function collab(it, st, emit) {
  const kids = (st.kids ||= new Set()), prompt = String(it.prompt || '');
  if (it.tool === 'spawnAgent') for (const tid of Array.isArray(it.receiverThreadIds) ? it.receiverThreadIds : []) {
    if (typeof tid !== 'string' || !tid || kids.has(tid)) continue;
    kids.add(tid);
    emit('agent_start', { id: tid, toolUseId: String(it.id || ''), type: '', description: prompt.split('\n')[0].slice(0, 200), prompt: prompt.slice(0, AGENT_TEXT_MAX), background: true });
  }
  for (const [tid, x] of Object.entries(it.agentsStates && typeof it.agentsStates === 'object' ? it.agentsStates : {})) {
    const v = KID_ST[x?.status]; if (!kids.has(tid) || !v) continue;
    if (v === 'running') emit('agent_update', { id: tid, status: v });
    else emit('agent_end', { id: tid, status: v, summary: String(x.message || '').slice(0, AGENT_TEXT_MAX) });
  }
}
function kidItem(p, st, emit) {
  const it = p.item || {}, id = p.threadId;
  if (it.type === 'agentMessage') { if (String(it.text || '').trim()) emit('agent_message', { id, role: 'assistant', blocks: [agentText(it.text)] }); return; }
  const u = TOOL_ITEMS.includes(it.type) ? toolUse(it) : null;
  if (u) emit('agent_message', { id, role: 'assistant', blocks: [agentTool(u.name, u.input), agentResult(resultOf(it), failed(it))] }); // 맨 위 항목과 같은 결과 글 (명령·외부 도구·파일 고침)
}

// 보낸 턴이 시작됨: 턴 id를 알게 된 때 한 번 (turn/start 응답 또는 내 글의 되울림 clientId, 먼저 온 쪽)
export function claim(st, turnId, emit) { if (!st.cur || !turnId) return; st.turnId = turnId; if (!st.said) { st.said = true; emit('turn_start', { id: st.cur }); } }

// 알림 한 줄 → 공통 이벤트. st = {threadId, cur(보낸 턴 열쇠), turnId, said(turn_start 냄), items(Map id → 도구 항목), reqs(Map 요청 열쇠 → 요청), lastError}
export function translate(method, p, st, { emit }) {
  if (p.threadId && st.threadId && p.threadId !== st.threadId) { if (method === 'item/completed' && st.kids?.has(p.threadId)) kidItem(p, st, emit); return; } // 하위 agent 스레드의 알림 (같은 연결로 섞여 옴) = 그 하위 agent 대화로만
  const use = (it) => { if (st.items.has(it.id)) return; const u = toolUse(it); if (!u) return; st.items.set(it.id, it); emit('tool_use', u); };
  if (method === 'item/started') {
    const it = p.item || {};
    if (it.type === 'userMessage') { if (st.cur && it.clientId === st.cur) claim(st, p.turnId, emit); } // 내 글의 되울림 (turn/start 응답보다 먼저 올 수 있음)
    else if (it.type === 'agentMessage') emit('message_start', {}); else if (TOOL_ITEMS.includes(it.type)) use(it);
    if (it.type === 'collabAgentToolCall') collab(it, st, emit);
    return;
  }
  if (method === 'item/agentMessage/delta') { emit('text', { delta: String(p.delta || '') }); return; }
  if (method === 'item/completed') {
    const it = p.item || {};
    if (it.type === 'agentMessage') { if (String(it.text || '').trim()) emit('text', { text: it.text }); return; }
    if (!TOOL_ITEMS.includes(it.type)) return;
    if (it.type === 'collabAgentToolCall') collab(it, st, emit);
    // MCP 앱 (문서만, 미확인): mcpToolCall.mcpAppUi.resourceUri + result {content, structuredContent, _meta} → app
    const ui = it.type === 'mcpToolCall' && !failed(it) && it.mcpAppUi?.resourceUri, app = ui ? appOfResult({ ...it.result, _meta: { ...it.result?._meta, ui: { ...it.result?._meta?.ui, resourceUri: ui } } }) : null;
    use(it); st.items.delete(it.id); emit('tool_result', { id: it.id, isError: failed(it), text: resultOf(it), ...(app ? { app } : {}) }); // 시작 알림 없이 끝만 오는 짧은 항목도 받음
    return;
  }
  if (method === 'turn/plan/updated') { // 내장 할 일 (update_plan) → 앱 도구 todo_set과 같은 bar
    const todos = (Array.isArray(p.plan) ? p.plan : []).map((x) => ({ content: String(x?.step || ''), status: x?.status === 'inProgress' ? 'in_progress' : x?.status === 'completed' ? 'completed' : 'pending' })).filter((t) => t.content);
    if (todos.length) emit('todo', { todos });
    return;
  }
  if (method === 'thread/tokenUsage/updated') {
    const u = p.tokenUsage?.last || {}, t = p.tokenUsage?.total || {};
    emit('usage', { usage: { input_tokens: t.inputTokens, cache_read_input_tokens: t.cachedInputTokens, output_tokens: t.outputTokens, reasoning_output_tokens: t.reasoningOutputTokens, total_tokens: t.totalTokens }, context: { used: u.totalTokens, window: p.tokenUsage?.modelContextWindow ?? null } });
    return;
  }
  if (method === 'account/rateLimits/updated') { const limits = limitsOf(p.rateLimits); if (limits) { st.limits = limits; emit('usage', { limits }); } return; }
  if (method === 'error') { if (!p.willRetry) { st.lastError = String(p.error?.message || 'codex 오류'); if (p.error?.codexErrorInfo === LIMIT_ERR) st.limitHit = true; emit('error', { message: st.lastError }); } return; }
  if (method === 'serverRequest/resolved') { // 서버가 앞 요청을 거둠 (중단·시간 초과). 이미 답한 요청이면 표에 없음
    for (const [key, r] of st.reqs) if (r.id === p.requestId) { st.reqs.delete(key); emit('request_cancel', { requestId: key }); }
    return;
  }
  if (method === 'turn/completed') {
    const t = p.turn || {}, foreign = !st.cur || t.id !== st.turnId; // 보낸 턴이 아닌 것 (하위 작업 알림 등)
    if (!foreign) { st.cur = null; st.turnId = null; st.said = false; }
    const ok = t.status === 'completed', error = ok ? '' : t.status === 'interrupted' ? 'interrupted' : String(t.error?.message || st.lastError || t.status || 'failed');
    st.lastError = '';
    // 한도 거절 (v5 S3) → 공통 limit. 풀리는 시각 = 마지막으로 받은 한도 중 다 쓴(100%) 창의 resetsAt (없으면 null = 모름)
    if (!foreign && !ok && (st.limitHit || t.error?.codexErrorInfo === LIMIT_ERR)) emit('limit', { resetsAt: [st.limits?.session, st.limits?.weekly].filter((w) => w && w.percent >= 100 && w.resetsAt).map((w) => w.resetsAt).sort().at(-1) || null });
    st.limitHit = false;
    emit('turn_end', { ok, error, ms: t.durationMs ?? null, cost: null, foreign }); // 프로토콜에 비용(USD)이 없음
  }
}

// 서버 요청 → 승인·질문 이벤트 (요청 표 st.reqs에 넣음) 또는 바로 답. h = { emit, reply(id, result), fail(id, code, message), judge(tool, input) → 'deny'|'ask'|'allow'|null }
export function request(m, st, h) {
  const p = m.params || {}, key = `q${++st.seq}`;
  const askOr = (kind, tool, input, jin, suggestion, extra = {}) => {
    const v = h.judge?.(tool, jin); // 2겹: 규칙이 정한 것은 묻지 않음
    if (v === 'deny' || v === 'allow') { h.reply(m.id, answerOf({ kind }, { behavior: v })); return; }
    st.reqs.set(key, { id: m.id, kind });
    h.emit('permission_request', { requestId: key, tool, input, suggestion, ...extra });
  };
  if (m.method === 'item/commandExecution/requestApproval') {
    const net = p.networkApprovalContext, command = String(p.command || (net ? `network ${net.protocol || ''} ${net.host || ''}`.trim() : '')), tool = shellName(command);
    const can = !Array.isArray(p.availableDecisions) || p.availableDecisions.some((d) => d === 'acceptForSession'), am = Array.isArray(p.proposedExecpolicyAmendment) && p.proposedExecpolicyAmendment.length ? p.proposedExecpolicyAmendment.map(String) : null;
    askOr('command', tool, { command, ...(p.cwd ? { cwd: p.cwd } : {}), ...(p.reason ? { description: String(p.reason) } : {}) }, { command },
      am ? { label: `${tool}(${am.join(' ')} …)`, opaque: { acceptWithExecpolicyAmendment: { execpolicy_amendment: am } } } : can ? { label: t('codexSession.allow.sameCommand'), opaque: 'acceptForSession' } : null);
    return;
  }
  if (m.method === 'item/fileChange/requestApproval') { // 요청에 경로·내용이 없음 → 앞서 온 item/started fileChange에서 (itemId)
    const cs = changesOf(st.items.get(p.itemId)), tool = fileTool(cs);
    askOr('file', tool, { file_path: cs[0]?.path || String(p.grantRoot || ''), changes: cs, ...(p.reason ? { description: String(p.reason) } : {}) }, { paths: cs.map((c) => c.path) },
      { label: p.grantRoot ? t('codexSession.allow.folder', { grantRoot: p.grantRoot }) : t('codexSession.allow.fileEdit'), opaque: 'acceptForSession' });
    return;
  }
  if (m.method === 'mcpServer/elicitation/request') {
    const meta = p._meta || {}, plain = !p.requestedSchema?.properties || !Object.keys(p.requestedSchema.properties).length;
    if (meta.codex_approval_kind !== 'mcp_tool_call' || !plain) { h.reply(m.id, { action: 'decline', content: null, _meta: null }); return; } // 사람이 채울 폼 = 못 보여 줌
    const name = mcpName(p.serverName, meta.tool_name || 'tool'), persist = [meta.persist].flat().includes('session');
    askOr('mcp', name, meta.tool_params && typeof meta.tool_params === 'object' ? meta.tool_params : {}, null, persist ? { label: t('codexSession.allow.tool'), opaque: { persist: 'session' } } : null, { mcp: mcpIdentity(name, { server: p.serverName, tool: meta.tool_name || 'tool' }) });
    return;
  }
  if (m.method === 'item/tool/requestUserInput') { // 내장 질문 (plan 모드에서만 모델에 보임) → 질문 카드
    const qs = (Array.isArray(p.questions) ? p.questions : []).filter((q) => q?.id && q.question);
    st.reqs.set(key, { id: m.id, kind: 'ask', qs: qs.map((q) => ({ id: q.id, question: String(q.question) })) });
    h.emit('question', { requestId: key, tool: 'AskUserQuestion', questions: qs.map((q) => ({ question: String(q.question), header: String(q.header || ''), multiSelect: false, options: (q.options || []).map((o) => ({ label: String(o?.label || ''), description: String(o?.description || '') })) })) });
    return;
  }
  if (m.method === 'item/permissions/requestApproval') { h.reply(m.id, { permissions: {}, scope: 'turn', strictAutoReview: true }); return; } // 격리 넓히기 요청 = 거절 (넓히기는 Mode로)
  if (m.method === 'item/tool/call') { h.reply(m.id, { contentItems: [], success: false }); return; } // 동적 도구는 안 씀 (앱 도구 = MCP)
  if (m.method === 'execCommandApproval' || m.method === 'applyPatchApproval') { h.reply(m.id, { decision: 'abort' }); return; } // 옛 승인 형식
  h.fail(m.id, m.method === 'account/chatgptAuthTokens/refresh' || m.method === 'attestation/generate' ? -32001 : -32000, `Acora가 처리하지 않는 요청: ${m.method}`); // 답이 없으면 턴이 멈춤 → 꼭 답함
}

// 공통 답 {behavior:'allow'|'deny', answers?, remember?} → Codex 답. req = {kind, qs?}
//   거절 = decline (턴은 계속. cancel은 턴을 끊음) · 거절 사유 글은 전할 칸이 없음 · remember = 받은 suggestion.opaque
export function answerOf(req, d) {
  const ok = d?.behavior === 'allow';
  if (req.kind === 'command') return { decision: ok ? d.remember || 'accept' : 'decline' };
  if (req.kind === 'file') return { decision: ok ? (d.remember ? 'acceptForSession' : 'accept') : 'decline' };
  if (req.kind === 'mcp') return { action: ok ? 'accept' : 'decline', content: null, _meta: ok && d.remember ? { persist: 'session' } : null };
  if (req.kind === 'ask') return { answers: ok ? Object.fromEntries((req.qs || []).filter((q) => d.answers?.[q.question] != null).map((q) => [q.id, { answers: [String(d.answers[q.question])] }])) : {} };
  return {};
}

// 2겹 판정 = 규칙(config.mjs translateRules) + 훅 규칙(hooks.json, 도구 전 시점). Codex에는 훅 통로가 없어 승인 요청이 왔을 때만 봄 (limit: 승인 없이 격리 안에서 도는 것에는 닿지 않음)
//   순서: 규칙 금지 → 훅 판정(deny·ask·allow) → 규칙 묻기·허용. jin = 명령 {command} · 파일 {paths[]} · MCP 없음
export const makeJudge = (rules, hooks = []) => (tool, jin) => {
  const v = rules.judge(tool, jin); if (v === 'deny') return v;
  const h = hooks.length ? hookDecision(hooks, { event: 'PreToolUse', tool, input: jin?.paths ? { file_path: jin.paths[0] || '' } : jin || {} }) : null;
  return h ? h.decision : v;
};

const stopErr = (message, keep = false) => Object.assign(new Error(message), { stop: true, keep }); // 시작 안 함 (keep = 이어 가기 정보는 둠)

// 공통 약속 start(opts) (engine.mjs). ctx = { port }
export function startSession(o, ctx) {
  if (!o.caps) throw new Error('Codex 세션에는 caps(규칙 묶음)가 꼭 있어야 함'); // 닫힌 쪽: 규칙 없이(데이터 폴더 보호 없이) 띄우지 않음
  const resumed = !!(o.resume?.started && o.resume.threadId);
  const mcp = o.appTools ? mcpHttpOpen(o.appTools) : null; // 앱 도구 = 이 서버의 http MCP (대화별 출입증)
  const skillsRoot = o.caps.skills ? o.caps.skills(SKILLS_SUB) : null;
  const th = buildThread(o, { port: ctx.port(), mcpToken: mcp?.token, skillsRoot });
  const child = spawnCodex(['app-server'], { cwd: o.cwd, stdio: ['pipe', 'pipe', 'pipe'] });
  const ev = new EventEmitter();
  const st = { threadId: null, cur: null, turnId: null, said: false, items: new Map(), reqs: new Map(), seq: 0, lastError: '', started: false };
  const judge = makeJudge(th.rules, o.caps.hooks || []);
  const now = o.effort ? { effort: o.effort } : {}; // 다음 턴에 실을 값: 도는 중 바뀐 mode·model·effort · 처음 생각 깊이 (스레드 칸에는 자리가 없어 첫 턴에)
  let stderr = '', exitedRes, threadModel = '', wasPlan = !!th.perm?.plan, stop = null;
  const s = { state: resumed ? { ...o.resume } : { threadId: null, started: false }, resumed, skillsRoot, alive: true, exited: new Promise((r) => { exitedRes = r; }), on: (n, fn) => { ev.on(n, fn); return s; } };
  const emit = (n, v) => { try { ev.emit(n, v); } catch (e) { console.error('[codex]', e?.message || e); } }; // 처리 중 오류가 서버를 죽이지 않게
  const setState = (x) => { s.state = { ...s.state, ...x }; emit('session_start', { state: s.state }); }; // 바뀔 때만
  // 턴이 끝나면 MCP 상태를 물음 (mcp_status). 실패·시간 초과 = 조용히 안 냄
  const askStatus = () => { if (st.threadId) rpc.request('mcpServerStatus/list', { threadId: st.threadId, detail: 'toolsAndAuthOnly', limit: 100 }, 30000).then((r) => emit('mcp_status', { servers: codexServersOf(r).filter((x) => !th.mcpNames.includes(x.name)) }), () => {}); }; // Acora가 넣은 서버(앱 도구·Acora에서 추가한 MCP)는 엔진 것이 아님
  const out = (n, v) => { if (n === 'turn_start' && !s.state.started) setState({ started: true }); emit(n, v); if (n === 'turn_end') askStatus(); }; // 스레드는 첫 턴에서야 저장됨 → 그때부터 이어 갈 수 있음
  const rpc = connect(child, {
    notify: (method, p) => translate(method, p, st, { emit: out }),
    request: (m) => request(m, st, { emit: out, reply: rpc.reply, fail: rpc.fail, judge }),
  });
  const open = async () => {
    const tryStart = (params) => rpc.request('thread/start', params).catch((e) => { // 자동 검토자를 모르는 버전이면 사람 검토로 (묻는 쪽)
      if (params.approvalsReviewer !== 'auto_review') throw e;
      return rpc.request('thread/start', { ...params, approvalsReviewer: 'user' });
    });
    if (resumed) {
      try { const r = await rpc.request('thread/resume', th.resume(s.state.threadId)); if (r.thread?.id !== s.state.threadId) throw new Error('다른 스레드가 열림'); return r; } catch (e) {
        if (/already has an active writer/i.test(e.message)) throw stopErr(t('codexSession.err.writerActive'), true);
        if (!/no rollout found/i.test(e.message)) throw e; // 저장 안 된 스레드(첫 턴 전) = 새 스레드로
      }
    }
    return tryStart(th.start);
  };
  const boot = (async () => {
    await handshake(rpc);
    if (th.skillRoots.length) await rpc.request('skills/extraRoots/set', { extraRoots: th.skillRoots }).catch((e) => emit('error', { message: `스킬 폴더를 넣지 못함: ${e.message}` })); // 프로세스 전체 목록을 교체 (프로세스 = 대화 하나)
    const r = await open();
    const bad = protectionProblem(r, { perm: th.perm, dataDir: o.caps.dataDir, cwd: o.cwd }); if (bad) throw stopErr(bad);
    st.threadId = r.thread?.id; threadModel = String(r.model || ''); st.started = true;
    if (!st.threadId) throw new Error('스레드 id 없음');
    if (s.state.threadId !== st.threadId) setState({ threadId: st.threadId, started: false });
  })();
  boot.catch((e) => { stop = e; stderr = String(e?.message || e); if (!e?.stop) emit('error', { message: `codex 세션을 열지 못함: ${stderr}` }); s.kill(); });
  s.send = (text, id) => {
    boot.then(() => {
      st.cur = id || `t${++st.seq}`; st.turnId = null; st.said = false;
      const fields = th.turn({ ...now, threadModel, wasPlan }); for (const k of Object.keys(now)) delete now[k];
      if (fields.collaborationMode) wasPlan = fields.collaborationMode.mode === 'plan';
      if (fields.model) threadModel = fields.model;
      return rpc.request('turn/start', { threadId: st.threadId, ...(id ? { clientUserMessageId: id } : {}), input: [{ type: 'text', text: String(text ?? ''), text_elements: [] }], ...fields })
        .then((r) => claim(st, r.turn?.id, out));
    }).catch((e) => { if (!s.alive || stop) return; st.cur = null; emit('turn_end', { ok: false, error: String(e?.message || e), ms: null, cost: null, foreign: false }); });
  };
  s.respond = (key, d) => { const r = st.reqs.get(key); if (!r) return; st.reqs.delete(key); rpc.reply(r.id, answerOf(r, d)); };
  s.interrupt = () => { if (st.threadId && st.turnId) rpc.request('turn/interrupt', { threadId: st.threadId, turnId: st.turnId }).catch(() => {}); };
  // 모델·생각 깊이·Mode = 다음 턴부터 (turn/start 칸, 이후 턴에도 유지). 'claude'(엔진 기본)로는 못 돌아감 → false (쉬면 다시 띄움)
  s.setModel = (model) => { now.model = model; return true; };
  s.setEffort = (effort) => { now.effort = effort; return true; };
  s.setMode = (mode) => { if (!resolveMode(mode) || !th.perm) return false; now.mode = mode; return true; }; // 엔진 기본으로 띄운 세션은 프로필 확인을 안 했음 → 다시 띄움
  s.kill = () => killTree(child);
  s.close = () => { try { child.stdin.end(); } catch { /* 이미 닫힘 */ } setTimeout(() => s.alive && s.kill(), 1500); }; // 입력을 닫으면 서버가 스스로 정리
  child.stderr.on('data', (d) => { stderr = (stderr + d).slice(-1500); });
  const done = (code) => { if (!s.alive) return; s.alive = false; mcp?.close(); emit('exit', { code, stderr: stop ? String(stop.message) : stderr, started: stop ? !!stop.keep : st.started }); exitedRes(code); };
  child.on('exit', done);
  child.on('error', (e) => { emit('error', { message: `codex를 띄우지 못함: ${e.code || e.message}` }); done(-1); });
  return s;
}
