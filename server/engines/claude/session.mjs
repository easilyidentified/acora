// Claude 번역기 세션: Claude Code 대화형 프로세스 1개 (stream-json 파이프, agent-desk에서 검증한 방식) ↔ 공통 이벤트 (server/engines/engine.mjs)
// P3에서 옮겨 옴: server/agents/claude.mjs startSession·topText, workspace onMsg의 Claude 글 읽기 (system init·replay·stream_event·assistant·control_request·result)
import crypto from 'node:crypto';
import os from 'node:os';
import { EventEmitter } from 'node:events';
import osx from '../../../shared/os.cjs';
import { spawnClaude, onLines } from './bin.mjs';
import { buildArgv, alwaysLoad, claudeMcp, optionArgs, mcpArgs, mcpRule } from './args.mjs';
import { resolveMode } from '../engine.mjs';
import { appOfResult } from '../../../shared/mcpapp.mjs';
import { AGENT_TEXT_MAX, agentText, agentTool, agentResult } from '../tools.mjs';
import { mcpTarget } from '../invutil.mjs';
import { t } from '../../../shared/i18n/index.mjs';

// 최상위(하위 agent 아님) assistant 글
const topText = (m) => m.message.content.filter((b) => b.type === 'text' && b.text.trim()).map((b) => b.text).join('\n');

// Claude permission_suggestions → 화면 한 줄 (예 'Bash(npm test:*)', 'Mode acceptEdits', '폴더 C:/x'). 모르는 꼴은 '이런 요청'
export const suggLabel = (sg) => [...new Set(sg.flatMap((u) => u?.type === 'addRules' || u?.type === 'replaceRules' ? (u.rules || []).map((r) => (r.ruleContent ? `${r.toolName}(${r.ruleContent})` : String(r.toolName || ''))) : u?.type === 'setMode' ? [`Mode ${u.mode}`] : u?.type === 'addDirectories' ? (u.directories || []).map((x) => t('claudeSession.suggFolder', { x })) : []))].filter(Boolean).join(', ').slice(0, 200) || t('claudeSession.suggRequest');
// 공통 답 → Claude control_response (can_use_tool). input = 그 요청의 원래 입력. remember = 받은 suggestion.opaque (Claude permission_suggestions 그대로 updatedPermissions)
export const claudeDecision = (d, input) => (d?.behavior === 'allow'
  ? { behavior: 'allow', updatedInput: d.answers ? { ...input, answers: d.answers } : input, ...(d.remember ? { updatedPermissions: d.remember } : {}) }
  : { behavior: 'deny', message: String(d?.message || '거부됨') });

// MCP 상태 (공식 control_request mcp_status, 2.1.333 확인 12-01): 응답 mcpServers[{name, status, error?, config?, tools:[{name, description?}]}] → 공통 mcp_status 칸
//   name = `claude mcp list` 줄 이름 그대로 (도구 이름 머리 mcp__x__ 는 바꾸기 규칙이 공개 안 돼 안 씀) · status 낱말 = inventory와 같게
//   config {url | command, args}가 오면 주소·명령도 (없으면 안 씀 = 앞 결과의 것을 이어 씀, invutil keepKnown) · error = 실패 이유 한 줄
const MCP_ST = { connected: 'ok', 'needs-auth': 'auth', failed: 'failed', pending: 'pending' };
export const mcpServersOf = (list) => (Array.isArray(list) ? list : []).filter((s) => s && typeof s.name === 'string').slice(0, 300).map((s) => ({
  name: s.name, status: MCP_ST[s.status] || 'unknown', ...mcpTarget(s.config), ...(typeof s.error === 'string' && s.error ? { error: s.error.slice(0, 200) } : {}),
  tools: (Array.isArray(s.tools) ? s.tools : []).filter((t) => t && typeof t.name === 'string').slice(0, 500).map((t) => ({ name: t.name, description: typeof t.description === 'string' ? t.description.slice(0, 300) : '' })) }));

// 하위 agent (12-01 E, 2.1.333 0단계 확인 · docs/specs/sidebar-automation-build-v1.md 2-1절): 원본 = stream 하나
//   목록·상태 = system task_started(AI가 일하는 작업 AGENT_TASKS: Agent 도구 · Workflow 실행)·task_progress·task_updated·task_notification. Agent tool_use 입력(종류·설명·지시)은 task_started에 같이 옴 → 따로 안 읽음
//   대화 = parent_tool_use_id + agent_id(= task_id)가 붙은 완성 메시지 (--forward-subagent-text로 글도 옴. 부분 답 stream_event는 안 씀). 모르는 하위 agent의 것 = 버림
//   상태 낱말 = running·done·failed·stopped (모르는 낱말 = 안 냄). st.tasks = task_id → {toolUseId}
const AGENT_TASKS = new Set(['local_agent', 'local_workflow', 'remote_agent']); // 12-04: Workflow 실행(local_workflow, 종류 'workflow' · 설명 = workflow 이름)과 원격 agent(remote_agent)도 하위 agent 줄. 백그라운드 명령(local_bash)은 아님
// 뒤에서 도는 작업 전체 (종류 무관) = system background_tasks_changed {tasks} 하나 → background {tasks:[{id, type, description}]}. 세션을 쉬게 둘지·끝낼 때 알릴지의 원본
const bgTasks = (l) => (Array.isArray(l) ? l : []).filter((t) => t && typeof t.task_id === 'string').slice(0, 200).map((t) => ({ id: t.task_id, type: String(t.task_type || ''), description: String(t.description || t.workflow_name || '').slice(0, 200) }));
const TASK_ST = { pending: 'running', running: 'running', completed: 'done', failed: 'failed', killed: 'stopped', stopped: 'stopped' };
const taskUsage = (u) => (u && typeof u === 'object' ? { tokens: +u.total_tokens || 0, tools: +u.tool_uses || 0, ms: +u.duration_ms || 0 } : undefined);
const resultText = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.filter((x) => x?.type === 'text').map((x) => x.text).join('\n') : '');
function agentTask(m, st, emit) {
  const id = typeof m.task_id === 'string' ? m.task_id : '', tasks = (st.tasks ||= new Map()); if (!id) return;
  if (m.subtype === 'task_started') {
    if (!AGENT_TASKS.has(m.task_type)) return; // 백그라운드 명령 등 다른 작업은 하위 agent가 아님
    tasks.set(id, { toolUseId: String(m.tool_use_id || '') });
    emit('agent_start', { id, toolUseId: String(m.tool_use_id || ''), type: String(m.subagent_type || (m.task_type === 'local_workflow' ? 'workflow' : '')), description: String(m.description || m.workflow_name || '').slice(0, 200), prompt: String(m.prompt || '').slice(0, AGENT_TEXT_MAX), background: m.is_backgrounded === true || m.task_type !== 'local_agent' });
    return;
  }
  if (!tasks.has(id)) return;
  if (m.subtype === 'task_progress') emit('agent_update', { id, usage: taskUsage(m.usage), ...(m.last_tool_name ? { lastTool: String(m.last_tool_name) } : {}) });
  else if (m.subtype === 'task_updated') { const s = TASK_ST[m.patch?.status]; if (s) emit('agent_update', { id, status: s }); }
  else if (m.subtype === 'task_notification') emit('agent_end', { id, status: TASK_ST[m.status] || 'done', summary: String(m.summary || '').slice(0, AGENT_TEXT_MAX), usage: taskUsage(m.usage) });
}
function agentMsg(m, st, emit) {
  const tasks = st.tasks || new Map();
  const id = typeof m.agent_id === 'string' && tasks.has(m.agent_id) ? m.agent_id : [...tasks].find(([, t]) => t.toolUseId === m.parent_tool_use_id)?.[0];
  if (!id) return;
  const c = m.message?.content, blocks = [];
  for (const b of typeof c === 'string' ? [{ type: 'text', text: c }] : Array.isArray(c) ? c : []) {
    if (b?.type === 'text' && String(b.text || '').trim()) blocks.push(agentText(b.text));
    else if (b?.type === 'tool_use') blocks.push(agentTool(b.name, b.input));
    else if (b?.type === 'tool_result') blocks.push(agentResult(resultText(b.content), b.is_error));
  }
  if (blocks.length) emit('agent_message', { id, role: m.type, blocks });
}

// btw (12-01 G5, 2.1.333 진짜 확인 · docs/specs/ui-fixes-build-v2.md 6절 G5): Claude Code /btw = SDK control_request side_question {question, history?:[{question, response}]}
//   (headless에서 글 '/btw …'는 "isn't available in this environment"). 답 control_response {response:{response: 글|null, synthetic}} · 실패 = subtype 'error' {error}
//   메인 턴 중에도 따로 돌고 대화 기록·result를 남기지 않음 → 답은 그 요청 id로만 돌아옴 (st.sides = 요청 id 집합)
export const sideAnswer = (r) => (r.subtype === 'success'
  ? (typeof r.response?.response === 'string' && r.response.response.trim() ? { text: r.response.response, synthetic: r.response.synthetic === true } : { error: '답 없음' })
  : { error: String(r.error || '실패').slice(0, 300) });

const RL_WINDOW = { five_hour: 'session', seven_day: 'weekly' }; // Claude 한도 종류 → 공통 칸 (get_usage five_hour·seven_day와 같은 짝, info.mjs)
// stream-json 한 줄 → 공통 이벤트 (순수 번역, 시험 engine_claude). st = 세션 상태 {cur(지금 턴 id), echo, mine, started, inputs(요청 id → 입력), statusId(물어본 mcp_status 요청 id), sides(btw 요청 id)}
//   emit(이름, 값) · reply(request_id, response) = control_response · mcp(msg) = 앱 도구 처리기 · status() = mcp_status를 묻고 요청 id를 돌려줌 (턴 끝마다) · side(요청 id, 답) = btw 답
export function translate(m, st, { emit, reply, mcp, status, side, stopped }) {
  if (m.type === 'system' && m.subtype === 'init') { st.started = true; emit('session_start', { sid: m.session_id }); return; } // sid = 엔진이 쓰는 세션 id (갈래로 잘라 이어 가면 새 id)
  if (m.type === 'system' && /^task_/.test(m.subtype || '')) { agentTask(m, st, emit); return; }
  if (m.type === 'system' && m.subtype === 'background_tasks_changed') { emit('background', { tasks: bgTasks(m.tasks) }); return; }
  if ((m.type === 'assistant' || m.type === 'user') && m.parent_tool_use_id && !m.isReplay) { agentMsg(m, st, emit); return; } // 하위 agent 대화 (최상위 번역은 그대로)
  if (m.type === 'user' && !m.isReplay && !m.parent_tool_use_id && Array.isArray(m.message?.content)) { // 도구 결과 (tool_use id와 짝)
    // MCP 앱 (P0 확인): tool_use_result = 그 줄 도구 결과 원본 {_meta.ui.resourceUri, structuredContent} → 짝 tool_result(tool_result_meta id, 없으면 하나뿐인 것)에 app
    const rs = m.message.content.filter((c) => c?.type === 'tool_result'), app = appOfResult(m.tool_use_result), appId = app && (m.tool_result_meta?.[0]?.id || (rs.length === 1 ? rs[0].tool_use_id : ''));
    for (const c of rs) emit('tool_result', { id: c.tool_use_id, isError: !!c.is_error, text: resultText(c.content), ...(app && c.tool_use_id === appId && !c.is_error ? { app } : {}) });
    return;
  }
  if (m.type === 'user' && m.isReplay && !m.parent_tool_use_id) {
    // 11-25 턴 맞추기: Claude가 내 글(uuid)을 처리하기 시작함. 다른 글(백그라운드 작업 알림 등)로 시작한 턴은 mine=false → 그 결과는 foreign
    st.echo = true;
    if (st.cur && m.uuid === st.cur) { st.mine = true; emit('turn_start', { id: st.cur }); }
    return;
  }
  if (m.type === 'stream_event') {
    const e = m.event; if (m.parent_tool_use_id || !e) return;
    if (e.type === 'message_start') emit('message_start', {});
    else if (e.type === 'content_block_delta' && e.delta?.type === 'text_delta') emit('text', { delta: e.delta.text || '' });
    return;
  }
  if (m.type === 'assistant') {
    if (m.parent_tool_use_id) return;
    if (typeof m.uuid === 'string') st.ref = m.uuid; // 이 턴의 마지막 답 글 id (C4 갈래: --resume-session-at 자리)
    const t = topText(m); if (t) emit('text', { text: t });
    for (const b of m.message.content.filter((x) => x.type === 'tool_use')) {
      emit('tool_use', { id: b.id, name: b.name, input: b.input, background: b.input?.run_in_background === true, ...claudeMcp(b.name) });
    }
    return;
  }
  if (m.type === 'control_request' && m.request?.subtype === 'mcp_message') {
    if (!mcp) return;
    Promise.resolve().then(() => mcp(m.request.message)).then((r) => reply(m.request_id, { mcp_response: alwaysLoad(m.request.message, r) }))
      .catch((e) => reply(m.request_id, { mcp_response: { jsonrpc: '2.0', id: m.request.message?.id, error: { code: -32603, message: e.message } } }));
    return;
  }
  if (m.type === 'control_request' && m.request?.subtype === 'can_use_tool') {
    const r = m.request; // 내장 질문(AskUserQuestion)·할 일(TodoWrite)은 앱 도구 ask_user·todo_set이 대신 (args.mjs REPLACED_BUILTINS, 세션에서 꺼짐) → question·todo 이벤트를 내지 않음
    const sg = Array.isArray(r.permission_suggestions) && r.permission_suggestions.length ? r.permission_suggestions : null;
    st.inputs?.set(m.request_id, r.input);
    emit('permission_request', { requestId: m.request_id, tool: r.tool_name, input: r.input, suggestion: sg ? { label: suggLabel(sg), opaque: sg } : null, ...claudeMcp(r.tool_name) });
    return;
  }
  if (m.type === 'control_response') { // 우리가 보낸 요청의 답: mcp_status·btw·stop_task만 읽음 (그 밖의 답·실패는 조용히 버림)
    const r = m.response; if (!r) return;
    if (st.sides?.has(r.request_id)) { st.sides.delete(r.request_id); side?.(r.request_id, sideAnswer(r)); return; }
    if (st.stops?.has(r.request_id)) { st.stops.delete(r.request_id); stopped?.(r.request_id, r.subtype === 'success'); return; } // 뒤 작업 멈춤 답 (v14): 성공 = true, 오류 = false. 진짜 2.1.336: 멈춤 = task_updated killed → task_notification stopped → background_tasks_changed → 성공 답 · 모르는 id도 성공 답 (12-05)
    if (!st.statusId || r.request_id !== st.statusId) return;
    st.statusId = null;
    if (r.subtype === 'success' && Array.isArray(r.response?.mcpServers)) emit('mcp_status', { servers: mcpServersOf(r.response.mcpServers) });
    return;
  }
  if (m.type === 'control_cancel_request') { st.inputs?.delete(m.request_id); emit('request_cancel', { requestId: m.request_id }); return; }
  if (m.type === 'rate_limit_event') { // 한도 알림 → 창마다 공통 limits {window, percent(0~100), resetsAt(ISO)} (12-02 R2: '마지막 사용량'에 씀. resetsAt = 초 단위 시각)
    // v10 F3 (12-04 실측): 창별 값 = unifiedWindows.<창>.utilization, 0~1 비율 (seven_day 0.07 = 7%) → 여기 한 곳에서 퍼센트로. 창 목록이 없으면 그 칸 하나 (같은 비율)
    const i = m.rate_limit_info || {}, when = (t) => (typeof t === 'number' ? new Date(t * 1000).toISOString() : typeof t === 'string' ? t : null), at = when(i.resetsAt);
    const pct = (u) => (typeof u === 'number' ? Math.round(u * 1000) / 10 : undefined);
    const wins = i.unifiedWindows && typeof i.unifiedWindows === 'object' ? Object.entries(i.unifiedWindows) : [[i.rateLimitType, i]];
    for (const [type, w] of wins) emit('usage', { limits: { window: RL_WINDOW[type] || null, status: w?.status || i.status, percent: pct(w?.utilization), resetsAt: when(w?.resetsAt) || at, type } });
    if (i.status === 'rejected') emit('limit', { resetsAt: at }); // 한도 거절 = 지금 턴이 막힘 → 공통 limit (v5 S3)
    return;
  }
  // 다음 말 추천 (C5, --prompt-suggestions true): 턴 뒤 prompt_suggestion 줄 → 공통 suggestion {text}
  // shortcut: 줄 모양은 진짜로 못 봄 (12-13 한도로 안 옴 · CLI 도움말만 'prompt_suggestion message'), 글 칸 이름은 SDK 문서의 suggestion을 먼저 · 진짜 줄을 보면 한 칸으로 줄임
  if (m.type === 'prompt_suggestion') { const x = [m.suggestion, m.prompt, m.text].find((v) => typeof v === 'string' && v.trim()); if (x) emit('suggestion', { text: x.trim() }); return; }
  if (m.type === 'result') {
    const foreign = st.echo && !st.mine; if (!foreign) st.mine = false;
    const ok = m.subtype === 'success';
    emit('usage', { costUsd: m.total_cost_usd, usage: m.usage });
    emit('turn_end', { ok, error: ok ? '' : String(m.result || m.subtype), ms: m.duration_ms, cost: m.total_cost_usd, foreign, ...(st.ref ? { ref: st.ref } : {}) }); st.ref = null;
    if (status) st.statusId = status(); // 턴이 끝나면 서버가 붙어 있음 (막 시작했을 때는 pending). 앞 질문의 답이 늦게 오면 id가 달라 버림
  }
}

// 공통 약속 start(opts) (engine.mjs). ctx = { port } (훅 끝점 주소)
export function startSession(o, ctx) {
  if (!o.caps) throw new Error('Claude 세션에는 caps(규칙 묶음)가 꼭 있어야 함'); // 닫힌 쪽: 규칙 없이(앱 자체 금지 없이) 띄우지 않음
  const resumed = !!o.resume?.started, state = resumed ? { ...o.resume } : { sid: crypto.randomUUID(), started: false };
  const { argv, env, skillsRoot, mcpNames } = buildArgv(o, { sid: state.sid, at: resumed ? state.at : null, resumed, port: ctx.port() });
  const child = spawnClaude(argv, { cwd: o.cwd, env, stdio: ['pipe', 'pipe', 'pipe'], memory: !!o.memoryDir });
  const ev = new EventEmitter();
  const st = { cur: null, echo: false, mine: false, started: false, inputs: new Map(), sides: new Set(), stops: new Set() };
  const sideWait = new Map(); // btw 요청 id → 답을 받을 곳 (끝나면 '세션 끝남')
  const stopWait = new Map(); // 뒤 작업 멈춤 요청 id → 답을 받을 곳 (끝나면 false)
  let stderr = '', exitedRes;
  const s = { state, resumed, skillsRoot, alive: true, exited: new Promise((r) => { exitedRes = r; }), on: (n, fn) => { ev.on(n, fn); return s; } };
  const emit = (n, v) => { try { ev.emit(n, v); } catch (e) { console.error('[claude]', e?.message || e); } }; // 처리 중 오류가 서버를 죽이지 않게
  child.stdin.on('error', () => {}); // 프로그램이 먼저 끝나 쓰기 실패(EPIPE)해도 서버가 죽지 않게. 종료 처리는 exit
  const write = (x) => { if (child.stdin.writable) child.stdin.write(JSON.stringify(x) + '\n'); };
  const control = (p, request) => { const request_id = p + Date.now(); write({ type: 'control_request', request_id, request }); return request_id; };
  const reply = (request_id, response) => write({ type: 'control_response', response: { subtype: 'success', request_id, response } });
  s.send = (text, id) => { st.cur = id || null; st.mine = false; write({ type: 'user', message: { role: 'user', content: text }, parent_tool_use_id: null, ...(id ? { uuid: id } : {}) }); };
  s.respond = (id, d) => { reply(id, claudeDecision(d, st.inputs.get(id))); st.inputs.delete(id); };
  s.interrupt = () => control('int_', { subtype: 'interrupt' });
  // btw: 메인 턴과 따로 (대기열 없음). history = 앞 btw [{question, response}] (Claude처럼 최근 20개, 부르는 쪽이 줌) → Promise<{text, synthetic}|{error}>
  s.side = (question, history = []) => new Promise((res) => {
    if (!s.alive) { res({ error: '세션 끝남' }); return; }
    const id = 'side_' + crypto.randomUUID(); st.sides.add(id); sideWait.set(id, res); // 답보다 먼저 적어 둠
    write({ type: 'control_request', request_id: id, request: { subtype: 'side_question', question, ...(history.length ? { history } : {}) } });
  });
  // 뒤 작업 하나 멈춤 (v14): Claude /tasks의 멈춤과 같은 control_request stop_task → 답을 기다림. 목록은 엔진이 다음 background_tasks_changed로 알림
  s.stopTask = (id) => new Promise((res) => {
    if (!s.alive) { res(false); return; }
    const rid = 'stop_' + crypto.randomUUID(); st.stops.add(rid); stopWait.set(rid, res);
    write({ type: 'control_request', request_id: rid, request: { subtype: 'stop_task', task_id: String(id) } });
  });
  s.setModel = (model) => { control('model_', { subtype: 'set_model', model }); return true; }; // 11-27 (2.1.332 확인)
  s.setEffort = (effortLevel) => { control('effort_', { subtype: 'apply_flag_settings', settings: { effortLevel } }); return true; }; // 11-27 (2.1.332 확인)
  // 도는 세션의 Mode를 바로 바꿈 (2.1.332 확인, 11-26). 'claude'(플래그 없음)로는 못 바꿈 → false (쉬면 다시 띄움)
  s.setMode = (mode) => { const f = resolveMode(mode); if (!f) return false; control('mode_', { subtype: 'set_permission_mode', mode: f }); return true; };
  s.kill = () => osx.killTree(child); // 프로세스 트리째 (shared/os.cjs: Windows = taskkill /T /F)
  s.close = () => { child.stdin.end(); setTimeout(() => s.alive && s.kill(), 5000); };
  onLines(child.stdout, (m) => {
    translate(m, st, { emit: (n, v) => {
      if (n === 'mcp_status') { emit(n, { servers: v.servers.filter((x) => !mcpNames.includes(x.name)) }); return; } // Acora가 넣은 서버(앱 도구·Acora에서 추가한 MCP)는 엔진 것이 아님
      if (n !== 'session_start') { emit(n, v); return; }
      if (s.state.at) { s.state = { sid: typeof v.sid === 'string' && v.sid ? v.sid : s.state.sid, started: true }; emit('session_start', { state: s.state }); } // 갈래 자리에서 잘라 이어 감 = 엔진이 준 새 세션 id (옛 세션은 그대로, 12-13 진짜 확인)
      else if (!s.state.started) { s.state = { ...s.state, started: true }; emit('session_start', { state: s.state }); } // 상태가 바뀔 때만 (이어 간 세션의 init마다 다시 쓰지 않음)
    }, reply, mcp: o.appTools, status: () => control('mcp_status_', { subtype: 'mcp_status' }), side: (id, a) => { sideWait.get(id)?.(a); sideWait.delete(id); }, stopped: (id, ok) => { stopWait.get(id)?.(ok); stopWait.delete(id); } });
  });
  child.stderr.on('data', (d) => { stderr = (stderr + d).slice(-1500); });
  const done = (code) => { if (!s.alive) return; s.alive = false; for (const r of sideWait.values()) r({ error: '세션 끝남' }); sideWait.clear(); for (const r of stopWait.values()) r(false); stopWait.clear(); emit('exit', { code, stderr, started: st.started }); exitedRes(code); };
  child.on('exit', done);
  child.on('error', (e) => { emit('error', { message: `claude를 띄우지 못함: ${e.code || e.message}` }); done(-1); });
  return s;
}

// MCP 상태 조회 (Plugins 커넥터 줄, inventory.mjs): 모델을 안 부르는 control-only 세션 하나 → mcp_status를 물어 상태·도구를 한 번에 (`claude mcp list` 글 대신)
//   사람 글을 보내지 않음 = 모델 호출 없음. 사용자 훅이 돌지 않게 이 프로세스만 disableAllHooks (대화 세션은 그대로)
//   연결 중(pending)인 서버가 있으면 every마다 다시 묻고, 첫 답부터 waitPending이 지나면 그대로 돌려줌. 전체 timeoutMs 안에 답이 없으면 실패
//   engineOpts = 앱 켜기 칸 (12-02 R9): 대화 세션과 같은 인자 만들기(args.mjs optionArgs)로 붙임 → 켜면 목록에도 claude-in-chrome
export const probeArgv = (engineOpts) => ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--settings', JSON.stringify({ disableAllHooks: true }), ...optionArgs(engineOpts)];
export function probeMcpStatus({ waitPending = 20_000, every = 1000, timeoutMs = 90_000, engineOpts = {} } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawnClaude(probeArgv(engineOpts), { cwd: os.tmpdir(), stdio: ['pipe', 'pipe', 'pipe'] });
    let done = false, first = 0, asked = '', stderr = '', again = null;
    const end = (e, v) => { if (done) return; done = true; clearTimeout(t); clearTimeout(again); try { child.stdin.end(); } catch {} osx.killTree(child); e ? reject(e) : resolve(v); };
    const t = setTimeout(() => end(new Error('MCP 상태 조회 시간 초과')), timeoutMs);
    const ask = () => { asked = 'mcp_status_' + crypto.randomUUID(); if (child.stdin.writable) child.stdin.write(JSON.stringify({ type: 'control_request', request_id: asked, request: { subtype: 'mcp_status' } }) + '\n'); };
    child.stdin.on('error', () => {});
    child.stderr.on('data', (d) => { stderr = (stderr + d).slice(-500); });
    child.on('error', (e) => end(new Error(`claude를 띄우지 못함: ${e.code || e.message}`)));
    child.on('exit', (code) => end(new Error(`claude가 끝남 (${code}) ${stderr.trim().split('\n').pop() || ''}`.trim())));
    onLines(child.stdout, (m) => {
      const r = m?.type === 'control_response' ? m.response : null;
      if (!r || r.request_id !== asked) return;
      if (r.subtype !== 'success' || !Array.isArray(r.response?.mcpServers)) { end(new Error(String(r.error || 'MCP 상태를 받지 못함').slice(0, 200))); return; }
      const servers = mcpServersOf(r.response.mcpServers);
      first ||= Date.now();
      if (servers.some((x) => x.status === 'pending') && Date.now() - first < waitPending) { again = setTimeout(ask, every); return; }
      end(null, servers);
    });
    ask();
  });
}

// 커넥터 도구 바로 부르기 (v15 3단계, 공통 약속 callTool): agent마다 모델 없는 세션 하나(toolHost)를 다시 씀 → control_request mcp_call
//   3-0 진짜 확인 (2.1.337, 12-07 · tests/fixtures/claude-cli/mcp-call.json): 성공 = response {content, structuredContent?} · 실패 = subtype 'error' {error 글} (도구의 isError 결과도 같은 답)
//     권한 요청(can_use_tool)은 오지 않고 --settings 규칙도 안 걸림 → 인자에 규칙을 싣지 않음 (--settings는 훅 끄기 하나: 둘을 주면 뒤 것이 이겨 사용자 훅이 돎). 부르기 전 확인(선언·허용)이 문 (server/agents/projects.mjs) · 사용자의 금지 규칙·훅은 denied(도구 이름)로 받아 부르기 직전에 봄
//   인자 = 조회 세션과 같은 것(probeArgv) + 그 agent의 MCP (args.mjs mcpArgs, 대화 세션과 같은 만들기)
//   payload = structuredContent가 있으면 그것, 없으면 content (글 블록 배열)
export const toolArgv = (o) => [...probeArgv(o.engineOpts), ...mcpArgs(o.caps, { appTools: false }).args];
// 서버 이름 → 도구 이름 (머리 = 커넥터 끄기 규칙과 같은 args.mjs mcpRule 하나)
export const mcpToolName = (server, tool) => `${mcpRule(server)}__${tool}`;
const toolFail = (code, msg) => ({ isError: true, code, payload: String(msg || code).slice(0, 2000) });
// serverOf(mcp_status 서버들, 표시 이름) → 엔진 서버 이름 (inventory.mjs splitMcp의 connectors 표, index.mjs가 넘김) · 시계(setTimer·clearTimer)는 시험이 가짜로 바꿈
//   열쇠 = agent id + (인자·폴더) 해시: 설정이 바뀌면 새 세션, 옛 것은 닫음 · idleMs 쉬면 닫음 · closeAll = 앱 끌 때 · 요청마다 request_id로 답 맞춤, timeoutMs 넘으면 timeout
export function createToolHosts({ serverOf, idleMs = 5 * 60_000, timeoutMs = 60_000, waitPending = 20_000, every = 1000, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  const hosts = new Map(); // agent id → host
  function open(sig, argv, cwd) {
    const child = spawnClaude(argv, { cwd, stdio: ['pipe', 'pipe', 'pipe'] }), wait = new Map();
    const h = { sig, alive: true, idle: null, servers: null };
    const end = () => { if (!h.alive) return; h.alive = false; clearTimer(h.idle); for (const w of wait.values()) w({ subtype: 'error', error: 'claude가 끝남' }); wait.clear(); };
    h.close = () => { end(); try { child.stdin.end(); } catch {} osx.killTree(child); };
    h.ask = (request, ms = timeoutMs) => new Promise((res) => {
      if (!h.alive) { res({ subtype: 'error', error: 'claude가 끝남' }); return; }
      const id = 'tool_' + crypto.randomUUID(), t = setTimer(() => { wait.delete(id); res({ timeout: true }); }, ms);
      wait.set(id, (r) => { clearTimer(t); res(r); });
      if (child.stdin.writable) child.stdin.write(JSON.stringify({ type: 'control_request', request_id: id, request }) + '\n');
    });
    // 서버 목록 (mcp_status): 연결 중(pending)이 있으면 every마다 다시 묻고 waitPending이 지나면 그대로 (probeMcpStatus와 같은 기다림)
    h.status = async () => {
      for (const t0 = Date.now(); ;) {
        const r = await h.ask({ subtype: 'mcp_status' }), list = r.subtype === 'success' ? mcpServersOf(r.response?.mcpServers) : null;
        if (!list) return [];
        if (!list.some((x) => x.status === 'pending') || Date.now() - t0 >= waitPending) return list;
        await new Promise((ok) => setTimeout(ok, every));
      }
    };
    h.touch = () => { clearTimer(h.idle); h.idle = setTimer(() => { if (hosts.get(h.key) === h) hosts.delete(h.key); h.close(); }, idleMs); };
    child.stdin.on('error', () => {});
    child.on('error', end); child.on('exit', end);
    onLines(child.stdout, (m) => { const r = m?.type === 'control_response' ? m.response : null, w = r && wait.get(r.request_id); if (w) { wait.delete(r.request_id); w(r); } });
    return h;
  }
  async function call({ key, argv, cwd, server, tool, input, denied }) {
    const sig = crypto.createHash('sha1').update(JSON.stringify([argv, cwd])).digest('hex');
    let h = hosts.get(key);
    if (!h?.alive || h.sig !== sig) { h?.close(); h = open(sig, argv, cwd); h.key = key; hosts.set(key, h); h.servers = h.status(); }
    h.touch();
    let name = serverOf(await h.servers, server);
    if (!name && h.alive) { h.servers = h.status(); name = serverOf(await h.servers, server); } // 표에 없음 = 그사이 연결했을 수 있음 → 한 번 다시 물음
    if (!name) return toolFail('server_not_connected', `MCP server not connected: ${server}`);
    const full = mcpToolName(name, String(tool));
    if (denied?.(full)) return toolFail('not_granted', `denied by rule: ${full}`); // 사용자의 금지 규칙·훅 (12-07: mcp_call은 엔진이 규칙을 안 보는 길 → 부르는 쪽이 준 판정을 여기서, 엔진 도구 이름으로)
    const r = await h.ask({ subtype: 'mcp_call', tool: full, arguments: input ?? {} });
    if (r.timeout) return toolFail('timeout');
    if (r.subtype !== 'success') return toolFail(/^MCP server not connected/.test(r.error || '') ? 'server_not_connected' : 'tool_error', r.error);
    return { payload: r.response?.structuredContent ?? r.response?.content ?? null };
  }
  return { call, closeAll: () => { for (const h of hosts.values()) h.close(); hosts.clear(); }, size: () => [...hosts.values()].filter((h) => h.alive).length };
}
