// Claude 번역기: 공통 약속 start(opts) → claude 실행 인자 (1겹 = 규칙·MCP·스킬·훅을 Claude 자체 설정 형식으로). docs/specs/engine-capabilities-p0.md 6절
// P3에서 옮겨 옴: server/capabilities.mjs claude()·claudeSettings·claudeHooks·expandRule, server/agents/claude.mjs sessionArgv·permMode, workspace spawnProc 인자 조립
//   --settings <JSON | DATA\run\settings\<대화>.json>  permissions.allow/ask/deny (+ hooks.json이 있으면 http 훅 → 이 서버 /hook/claude)
//   --mcp-config <JSON | DATA\run\mcp\<대화>.json>  앱 도구(acora, sdk) + 켜진 mcp.json 서버를 한 JSON으로
//   --add-dir DATA\run\skills\<판>  켜진 스킬만 .claude\skills\<이름>\ 로 모은 폴더 (Claude가 --add-dir 폴더의 .claude/skills를 읽음)
//   P2 이행기 --allowedTools · --disallowedTools는 뺌: P3 진짜 시험 1(--settings deny만으로 DATA 쓰기 막힘, 옛 인자와 같은 결과)·1b(--settings allow만으로 manual에서 앱 도구가 묻지 않음) 통과 (docs/specs/storage-engine-v0.md 3-2)
// 사용자 전역 설정(~/.claude, CLAUDE.md)에 쓰지 않음. 대화 세션은 --setting-sources·--strict-mcp-config를 넘기지 않음 (11-24 결정 "agent 대화는 개인 설정 그대로")
import path from 'node:path';
import { resolveMode } from '../engine.mjs';
import { ACORA_MCP, rulePath } from '../../capabilities.mjs';
import { mcpIdentity } from '../tools.mjs';

export const HOOK_PATH = '/hook/claude', HOOK_HEADER = 'x-acora-hook', HOOK_ENV = 'ACORA_HOOK_TOKEN';
export const ACORA_SDK = { type: 'sdk', name: ACORA_MCP, alwaysLoad: true }; // 앱 도구 = 이 프로세스 안 MCP (control_request mcp_message로 오감)
export const SKILLS_SUB = path.join('.claude', 'skills'); // 스킬 묶음 안 배치
// Acora 앱 도구가 대신하는 Claude 내장 도구 (질문 카드 = ask_user, 할 일 = todo_set). 앱 도구가 있는 세션에서는 --settings deny로 끔
//   P3 진짜 시험 5: 내장이 있어도 3/3 앱 도구를 씀, 내장을 끄면 그대로 앱 도구 (docs/specs/storage-engine-v0.md 3-2)
export const REPLACED_BUILTINS = ['AskUserQuestion', 'TodoWrite'];
// 앱 도구를 처음부터 실음 (11-29 G): Claude Code는 MCP 도구 형식을 ToolSearch 뒤로 미룸 → 형식을 못 보고 옛 인자로 추측해 부르던 문제. 서버 설정(ACORA_SDK alwaysLoad) + 도구마다 _meta (둘 중 하나만 먹어도 됨)
//   앱 도구 처리기의 tools/list 답에 붙임 (Z2b: server/agents/apptools.mjs에서 옮김. 도구 설명은 4,096자 제한, terms_check T8)
export const alwaysLoad = (msg, r) => (msg?.method === 'tools/list' && Array.isArray(r?.result?.tools) ? { ...r, result: { ...r.result, tools: r.result.tools.map((t) => ({ ...t, _meta: { ...t._meta, 'anthropic/alwaysLoad': true } })) } } : r);
// 외부 도구(MCP)의 정체 (tools.mjs mcpIdentity) + Claude 쪽 서버 이름 머리 뺌 (claude.ai 커넥터 claude_ai_ · 플러그인 plugin_<이름>_). Z2b: 화면(ApprovalCard)에서 옮김
export const claudeMcp = (name) => { const m = mcpIdentity(name); return m ? { mcp: { server: m.server.replace(/^claude_ai_/, '').replace(/^plugin_[^_]+_/, ''), tool: m.tool } } : {}; };

// ---------- 규칙·훅 → --settings ----------
// 규칙 하나: {DATA}·{HOME} → 절대형(//c/… · //Users/…), 괄호 안이 Windows 경로면 절대형 (경로 표기 원본 = capabilities.mjs rulePath)
export function expandRule(r, { dataDir, home }) {
  return r.replaceAll('{DATA}', rulePath(dataDir)).replaceAll('{HOME}', rulePath(home)).replace(/\(([A-Za-z]:[\\/][^)]*)\)$/, (_, p) => `(${rulePath(p)})`);
}
// hooks.json → Claude 설정 hooks (시점마다 http 훅 하나 → 이 서버. 판정은 서버가 hooks.json대로)
export function claudeHooks(items, url) {
  const out = {};
  for (const ev of [...new Set(items.map((h) => h.event))]) {
    const ms = items.filter((h) => h.event === ev), matcher = ms.some((h) => !h.matcher || h.matcher === '*') ? '*' : [...new Set(ms.map((h) => h.matcher))].join('|');
    out[ev] = [{ matcher, hooks: [{ type: 'http', url, headers: { 'X-Acora-Hook': '$' + HOOK_ENV }, allowedEnvVars: [HOOK_ENV], timeout: 30 }] }];
  }
  return out;
}
// 대화 하나에 넣을 Claude 설정 (--settings)
//   memoryDir = 그 agent 메모리 폴더 → autoMemoryDirectory (v18: 넣는 양·쓰기·정리는 Claude Code. 없으면 bin.mjs spawnClaude가 메모리를 끔)
export function claudeSettings({ rules, hooks = [], hookUrl = '', dataDir, home, memoryDir }) {
  const x = (r) => expandRule(r, { dataDir, home });
  return { permissions: { allow: rules.allow.map(x), ask: rules.ask.map(x), deny: rules.deny.map(x) }, ...(hooks.length && hookUrl ? { hooks: claudeHooks(hooks, hookUrl) } : {}),
    ...(memoryDir ? { autoMemoryDirectory: memoryDir.split(path.sep).join('/') } : {}) };
}
// 훅 답 (Claude http 훅 응답 모양). h = hookDecision 결과 (없으면 {} = 의견 없음)
export const hookAnswer = (h) => (h ? { hookSpecificOutput: { hookEventName: h.event, permissionDecision: h.decision, permissionDecisionReason: h.reason || `Acora 훅 규칙 (${h.decision})` } } : {});

// caps 묶음의 MCP 서버 → { args(--mcp-config), mcpNames }. 대화 세션(capsArgs)과 커넥터 부르기 세션(session.mjs toolArgv)이 이것 하나로 만듦 (같은 MCP를 봄)
export function mcpArgs(c, { appTools }) {
  const servers = { ...(appTools ? { [ACORA_MCP]: ACORA_SDK } : {}), ...c.mcp };
  return { args: Object.keys(servers).length ? ['--mcp-config', c.argFile('mcp', JSON.stringify({ mcpServers: servers }))] : [], mcpNames: Object.keys(servers) };
}
// caps.forSession() 묶음 → { args, env, skillsRoot, mcpNames(Acora가 넣은 MCP 서버 이름) }. appTools = 앱 도구가 있음 (acora sdk 서버를 넣음)
export function capsArgs(c, { appTools, port, memoryDir }) {
  const rules = appTools ? { ...c.rules, deny: [...c.rules.deny, ...REPLACED_BUILTINS] } : c.rules;
  const s = claudeSettings({ rules, hooks: c.hooks, hookUrl: `http://127.0.0.1:${port}${HOOK_PATH}`, dataDir: c.dataDir, home: c.home, memoryDir });
  const m = mcpArgs(c, { appTools }), args = [...m.args];
  args.push('--settings', c.argFile('settings', JSON.stringify(s)));
  const sk = c.skills ? c.skills(SKILLS_SUB) : null; if (sk) args.push('--add-dir', sk);
  return { args, env: s.hooks ? { [HOOK_ENV]: c.hookToken } : {}, skillsRoot: sk, mcpNames: m.mcpNames };
}

// ---------- 켜기 칸 (12-02 R9, 번역기 options) ----------
// 앱 설정 engineOpts.claude → claude 인자. 대화 세션(buildArgv)과 MCP 상태 조회(session.mjs probeArgv)가 이것 하나로 만듦 (세션·커넥터 목록이 같은 것을 봄)
//   chrome = Claude in Chrome (--chrome: stream-json 세션에도 claude-in-chrome 커넥터가 붙음, 12-02 진짜 claude 확인. 브라우저 조작 승인은 기존 도구 승인 길 + 확장 프로그램의 사이트 허락)
//   server = 그 칸이 켜지면 붙는 MCP 서버 이름 (mcp_status 이름 그대로): 능력 목록에서 그 서버 줄 대신 이 칸 줄 하나로 보임 (v19 U2, server/pluginlist.mjs)
export const CLAUDE_OPTIONS = [{ key: 'chrome', label: 'Claude in Chrome', server: 'claude-in-chrome' }];
// 서버 이름(mcp_status 이름 그대로) → 그 서버 통째 권한 규칙 이름 = Claude Code 도구 이름 머리 (원본 하나: session.mjs mcpToolName도 이것). 커넥터 끄기 = 이 규칙을 deny에 (v19 U2)
//   3-0 확인: 영문·숫자·_·- 밖 글자는 _ · 계정 커넥터('claude.ai …')는 이어진 _ 를 하나로, 앞뒤 _ 를 뗌 ('claude.ai Higgsfield (2)' → mcp__claude_ai_Higgsfield_2)
export const mcpRule = (server) => { const s = String(server), n = s.replace(/[^A-Za-z0-9_-]/g, '_'); return `mcp__${s.startsWith('claude.ai ') ? n.replace(/_+/g, '_').replace(/^_|_$/g, '') : n}`; };
export const optionArgs = (eo) => (eo?.chrome === true ? ['--chrome'] : []);

// ---------- 세션 실행 인자 ----------
// 기본 + 권한 모드 + 호출자 인자 (허용·묻기·금지 규칙은 모두 --settings 안)
// --replay-user-messages (11-25): Claude가 처리를 시작한 사람 글을 uuid째 다시 보냄 → 어느 결과(result)가 내 글의 답인지 맞춤 (session.mjs turn_start)
// 권한 모드: Acora 'claude' = --permission-mode를 넘기지 않음 → 사용자 Claude Code 설정(defaultMode)을 따름. -p --resume은 저장된 모드를 복원하지 않으므로 띄울 때마다 넘김
export const sessionArgv = (args = [], mode) => ['-p', '--output-format', 'stream-json', '--input-format', 'stream-json', '--verbose', '--replay-user-messages',
  '--permission-prompt-tool', 'stdio', ...(resolveMode(mode) ? ['--permission-mode', resolveMode(mode)] : []), ...args];

// 공통 약속 start(opts) → { argv, env, skillsRoot, mcpNames }. sid = 새 세션 id 또는 이어 갈 id · at = 그 세션의 이 답 글(uuid) 뒤를 잘라 이어 감 (C4 갈래, --resume-session-at: 새 세션 id, 옛 세션은 그대로)
//   suggest = 턴 뒤 다음 말 추천 (C5, --prompt-suggestions true → prompt_suggestion 줄, -p + stream-json에서만)
export function buildArgv(o, { sid, at, resumed, port }) {
  const c = capsArgs(o.caps, { appTools: !!o.appTools, port, memoryDir: o.memoryDir }); // caps 없으면 오류 (닫힌 쪽, session.mjs도 먼저 막음)
  const args = ['--append-system-prompt-file', o.caps.argFile('system', o.system || ''), '--include-partial-messages', '--forward-subagent-text', ...c.args]; // 부분 답(stream_event) → text {delta}
  // --forward-subagent-text (12-01 E, 2.1.333 확인): 하위 agent의 글·생각도 stream으로 (안 켜면 도구 호출·결과만). 채팅 옆 패널 Sub Agent 대화의 원본 = 이 stream 하나
  for (const d of o.addDirs || []) args.push('--add-dir', d);
  if (o.model) args.push('--model', o.model);
  if (o.effort) args.push('--effort', o.effort);
  args.push(...optionArgs(o.engineOpts));
  if (o.suggest) args.push('--prompt-suggestions', 'true');
  args.push(resumed ? '--resume' : '--session-id', sid);
  if (resumed && at) args.push('--resume-session-at', at);
  return { argv: sessionArgv(args, o.mode), env: c.env, skillsRoot: c.skillsRoot, mcpNames: c.mcpNames };
}
