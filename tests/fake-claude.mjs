// 시험 전용 가짜 claude (진짜 claude는 부르지 않음). 서버를 CLAUDE_BIN=<node.exe> + ACORA_TEST_CLAUDE_ARGS=["<이 파일>"]로 띄워 씀 (server/engines/claude/bin.mjs)
// stream-json 흉내: 시작 때 system init, user 글마다 답 1개(assistant + result)
// 글에 'TOOL:<도구>'(Write·Bash·mcp__slack__send)가 있으면 도구 승인 요청(control_request can_use_tool)을 보내고 답(control_response)을 기다림 → '도구 허용됨' / '도구 거절됨: …'
// 글에 'SLOW:<ms>'가 있으면 WebSearch 도구 쓰는 척(query '환율') 뒤 ms만큼 기다렸다 답함. 그사이 interrupt(control_request)가 오면 바로 끝냄(result error_during_execution)
// 글에 'ECHO:'가 있으면 받은 글 전체를 답으로 되돌림 (parts_api)
// 글에 'MCPAPP:'이 있으면 외부 MCP 앱 도구(mcp__counter__show_counter) 결과에 ui:// 화면이 붙어 옴 (T5b, tests/fixtures/mcp-app-server.mjs)
// 글에 'MCP:<앱 도구>'(agent_update·automation_create·workflow_resume)가 있으면 앱 도구를 부르는 척 (mcp_message tools/call) → '앱 도구 결과: …'
// 글에 'ATODO:'가 있으면 앱 도구 todo_set을 두 번 (진행 중 → 끝남) 부른 뒤 답 (TODO: = 내장 TodoWrite와 같은 화면인지 보는 짝, P2)
// 글에 'HOOK:'가 있으면 --settings의 PreToolUse http 훅을 진짜 Claude처럼 부름 (출입증 머리 = env ACORA_HOOK_TOKEN, 입력 Bash 'git push') → '훅 결과: {답 JSON}' / '훅 없음'
// control_request stop_task (v14) = 도는 채로 둔 하위 agent(SUBHANG)면 성공 답 + task_notification stopped + background_tasks_changed(남은 것) · 모르는 id = 성공 답만 (진짜 2.1.336과 같음, 12-05 확인)
// control_request side_question (btw, 12-01 G5) = 'btw 답: <질문> (앞 <history 수>)' · 질문에 'BTWFAIL' = 실패 답
// 글에 'SUBAGENT:<n>'이 있으면 하위 agent n개 (tests/fixtures/claude-subagent.jsonl 줄을 id·설명만 바꿔 그대로: 시작·대화·진행·끝). 'SUBRUN'도 있으면 마지막 하나는 끝 줄 없이 도는 채로 (12-01 E)
// 'SUBWAIT:<n>:<ms>' (v5 S2) = 하위 agent n개를 도는 채로 두고 답(턴 끝) → ms 뒤 차례로 끝 줄 + 진짜처럼 남의 턴(내 글 아님)으로 '하위 결과 정리: <n>개 끝' · 'SUBHANG' = 하나를 띄운 채 끝내지 않음
// 글에 'LIMIT:<유닉스 초|none>'이 있으면 사용량 한도 거절 흉내 (v5 S3): rate_limit_event rejected(resetsAt = 그 초, none = 없음) + 'You've hit your limit' 성공 모양 결과
//   같은 낱말(LIMIT:…)은 한 번만 거절 (FAKE_CLAUDE_LIMITS 파일에 적음 = 서버를 다시 띄워도 기억, 없으면 이 프로세스 안에서만) → 다시 보낸 말은 보통 답
// 'SUGGEST:' (C5) = --prompt-suggestions true면 답 뒤 prompt_suggestion '표로 정리해 줘' · 세션 id = --session-id / --resume 그 id / --resume-session-at이면 새 id (C4)
// FAKE_CLAUDE_LOG: 실행 인자를 한 줄 JSON으로 덧붙임 (시험이 --permission-mode·도구 묶음·--settings·--mcp-config·--add-dir 확인)
// control_request mcp_status (12-02 C3) = tests/fixtures/claude-cli/mcp-status.json + --mcp-config로 받은 서버(연결됨, 진짜처럼). FAKE_CLAUDE_MCP_MS 만큼 늦게 답함
//   fixture의 pendingMs = 프로세스 시작 뒤 그 시간 동안 pending·도구 없음 (FAKE_CLAUDE_PENDING_MS가 있으면 그 값)
//   MCP 상태 조회 세션(--settings disableAllHooks, 세션 id 없음)의 인자는 FAKE_CLAUDE_LOG.cli 에 (대화 인자 기록과 섞이지 않게)
// control_request mcp_call (v15 3단계) = tests/fixtures/claude-cli/mcp-call.json (진짜 2.1.337 모양): 같은 도구·인자의 답 → 같은 도구의 성공 답 → 그 서버의 '없는 도구' 오류 → '연결 안 됨' 오류
//   echo 도구는 받은 글로 답함 (echo:<arguments.text>) · arguments.FAKE_MS 만큼 늦게 답함 (요청 id 맞춤·시간 초과 시험) · 받은 요청은 FAKE_CLAUDE_LOG.call 에
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const argv = process.argv.slice(2);
// 대화가 아닌 명령 (Plugins 화면, server/engines/claude/inventory.mjs): 출력 = tests/fixtures/claude-cli/ ({FIX} → tests/fixtures 전체 경로)
//   plugin list --json · plugin list --available --json · plugin marketplace list --json · plugin enable|disable <id> --json -s user
//   켜고 끈 값은 FAKE_CLAUDE_STATE 파일에 (list가 그 값을 반영). 받은 인자는 FAKE_CLAUDE_LOG.cli 에 한 줄씩
if (argv[0] === 'plugin') {
  const FIX = import.meta.dirname.split(path.sep).join('/') + '/fixtures', rd = (n) => fs.readFileSync(FIX + '/claude-cli/' + n, 'utf8').replaceAll('{FIX}', FIX);
  if (process.env.FAKE_CLAUDE_LOG) fs.appendFileSync(process.env.FAKE_CLAUDE_LOG + '.cli', JSON.stringify(argv) + '\n');
  const stf = process.env.FAKE_CLAUDE_STATE, state = (() => { try { return JSON.parse(fs.readFileSync(stf, 'utf8')); } catch { return {}; } })();
  const list = () => JSON.parse(rd('plugin-list.json')).map((p) => (p.id in state ? { ...p, enabled: state[p.id] } : p));
  const cmd = argv.slice(0, 2).join(' ');
  if (cmd === 'plugin list') console.log(argv.includes('--available') ? JSON.stringify({ installed: list(), available: JSON.parse(rd('plugin-available.json')) }) : JSON.stringify(list(), null, 2));
  else if (cmd === 'plugin marketplace') console.log(rd('marketplace-list.json'));
  else if (cmd === 'plugin enable' || cmd === 'plugin disable') {
    const id = argv[2], on = argv[1] === 'enable', ok = list().some((p) => p.id === id) && argv.includes('--json') && argv[argv.indexOf('-s') + 1] === 'user';
    if (ok && stf) fs.writeFileSync(stf, JSON.stringify({ ...state, [id]: on }));
    console.log(JSON.stringify(ok ? { command: argv[1], outcome: 'ok', pluginId: id, scope: 'user', message: `Successfully ${on ? 'enabled' : 'disabled'} plugin` } : { command: argv[1], outcome: 'error', message: 'Plugin not found' }));
  } else { console.error('unknown command'); process.exit(1); }
  process.exit(0);
}
const SCHEMA = argv.indexOf('--json-schema') >= 0 ? argv[argv.indexOf('--json-schema') + 1] : ''; // 구조화 출력 호출(server/ai/llm.mjs callModel)이면 JSON 스키마가 옴
const argOf = (f) => { const i = argv.indexOf(f); if (i < 0) return null; const v = argv[i + 1]; try { return JSON.parse(v.trim().startsWith('{') ? v : fs.readFileSync(v, 'utf8')); } catch { return null; } }; // 글 JSON 또는 파일 경로
const PROBE = !argv.includes('--session-id') && !argv.includes('--resume') && argOf('--settings')?.disableAllHooks === true; // MCP 상태 조회 (server/engines/claude/session.mjs probeMcpStatus)
if (process.env.FAKE_CLAUDE_LOG && !SCHEMA) fs.appendFileSync(process.env.FAKE_CLAUDE_LOG + (PROBE ? '.cli' : ''), JSON.stringify(argv) + '\n');
// v18: Claude Code 자체 메모리 끄기 환경 변수 (세션 줄과 같은 차례, '' = 켜짐 = agent 대화)
if (process.env.FAKE_CLAUDE_LOG && !SCHEMA && !PROBE) fs.appendFileSync(process.env.FAKE_CLAUDE_LOG + '.mem', (process.env.CLAUDE_CODE_DISABLE_AUTO_MEMORY || '') + '\n');
const T0 = Date.now();
const out = (o) => process.stdout.write(JSON.stringify(o.type === 'assistant' && !o.parent_tool_use_id && !o.uuid ? { ...o, uuid: crypto.randomUUID() } : o) + '\n'); // 최상위 답 글 = uuid (진짜처럼, C4 --resume-session-at 자리)
const REPLAY = argv.includes('--replay-user-messages'); // 처리 시작한 사람 글을 uuid째 되보냄 (진짜 claude와 같음)
// 세션 id: 새 = --session-id · 이어 가기 = --resume 그 id · 잘라 이어 가기(--resume-session-at, C4) = 새 id (진짜 12-13 확인과 같음)
const val = (f) => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : null);
out({ type: 'system', subtype: 'init', session_id: argv.includes('--resume-session-at') ? crypto.randomUUID() : val('--resume') || val('--session-id') || 'fake' });
const SUGGEST = val('--prompt-suggestions') === 'true'; // C5: 글에 'SUGGEST:'가 있으면 답 뒤 다음 말 추천 한 줄 (prompt_suggestion, 모양은 shortcut: session.mjs)
// TOOL:AskUserQuestion = 객관식 질문 요청 (허용되면 '질문 답: {답 JSON}'으로 답함, 거절되면 '도구 거절됨: …')
import { TOOLS, MCP_ARGS, MCP_TOOL, todoArgs } from './fake-args.mjs'; // 도구 인자 본보기 (가짜 codex와 같이 씀)
let buf = '', waiting = null, slow = null, mcpWait = null;
let atodo = false, mcpNext = []; // 차례로 부를 앱 도구 [{tool, args}] (앞 호출의 답이 오면 다음)
const mcpCall = (tool, args) => {
  out({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'tm' + Date.now(), name: 'mcp__acora__' + tool, input: args }] }, parent_tool_use_id: null });
  mcpWait = 'mcp_' + Date.now() + Math.random().toString(36).slice(2, 6);
  out({ type: 'control_request', request_id: mcpWait, request: { subtype: 'mcp_message', server_name: 'acora', message: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: args } } } });
};
// --settings (글 JSON 또는 파일 경로) → 객체
const settingsArg = () => argOf('--settings');
let suggestNext = false;
const reply = (text) => {
  out({ type: 'assistant', message: { content: [{ type: 'text', text }] }, parent_tool_use_id: null });
  out({ type: 'result', subtype: 'success', result: text, duration_ms: 1, total_cost_usd: 0 });
  if (suggestNext) { suggestNext = false; out({ type: 'prompt_suggestion', suggestion: '표로 정리해 줘', uuid: crypto.randomUUID() }); }
};
const limitSeen = new Set(); // LIMIT: 낱말 → 이미 거절함 (FAKE_CLAUDE_LIMITS 파일이 있으면 그것)
const limited = (k) => {
  const f = process.env.FAKE_CLAUDE_LIMITS, seen = f ? (() => { try { return fs.readFileSync(f, 'utf8').split('\n'); } catch { return []; } })() : [...limitSeen];
  if (seen.includes(k)) return true;
  if (f) fs.appendFileSync(f, k + '\n'); else limitSeen.add(k);
  return false;
};
let subSeq = 0;
const SUB_FIX = fs.readFileSync(path.join(import.meta.dirname, 'fixtures', 'claude-subagent.jsonl'), 'utf8').split('\n').filter(Boolean).slice(0, -1); // 마지막 줄(최상위 답)은 reply가
const isEnd = (m) => m.type === 'system' && (m.subtype === 'task_updated' || m.subtype === 'task_notification' || (m.subtype === 'background_tasks_changed' && !m.tasks.length));
const hanging = new Map(); // 도는 채로 둔 하위 agent id → 설명 (stop_task로 멈춤)
function subagents(n, run, hold = null, at = null) { // hold = 배열이면 모든 하위 agent의 끝 줄을 여기에 모아 둠 (SUBWAIT) · at = 그 번호의 agent를 같은 id로 다시 (SUBAGAIN, Claude가 멈춘 agent를 이어 돌릴 때 모양)
  for (let i = 1; i <= n; i++) {
    const k = at ?? ++subSeq, last = run && i === n;
    for (const l of SUB_FIX) {
      const m = JSON.parse(l.replaceAll('a0000000000000001', 'a' + String(k).padStart(16, '0')).replaceAll('toolu_SUB1', 'toolu_SUB' + k).replaceAll('count letters', '조사 ' + k));
      if (m.subtype === 'task_started' && last) hanging.set(m.task_id, m.description);
      if (isEnd(m)) { if (hold) hold.push(m); if (last || hold) continue; }
      out(m);
    }
  }
}
function handle(m) {
  if (m.type === 'user') {
    const text = typeof m.message?.content === 'string' ? m.message.content : '';
    // AI 요약·제목 호출(workspace.mjs aiBrief·fillBriefs): 스키마 있으면 결정된 JSON만 답하고 끝냄
    //   한 글 = 'B:' + 글 앞 8자 (+ 'title' 요청이고 글에 AITITLE이 있을 때만 'T:AI' — 다른 시험의 제목 기대를 안 건드리려고) · 여러 글([id] 글 줄들) = items. 글에 'BRIEFFAIL'이 있으면 실패(result 오류)
    if (SCHEMA) {
      if (process.env.FAKE_CLAUDE_LOG) fs.appendFileSync(process.env.FAKE_CLAUDE_LOG + '.schema', JSON.stringify({ text }) + '\n'); // 구조화 출력 호출 기록 (간단히 보기 시험: 같은 판이면 안 부름)
      if (text.includes('BRIEFFAIL')) { out({ type: 'result', subtype: 'error', is_error: true, result: 'fake fail', total_cost_usd: 0 }); return; }
      const so = SCHEMA.includes('"icon"') ? { icon: 'mail' } /* 아이콘 고르기 (server/plansimple.mjs /api/plan/icon) */ : SCHEMA.includes('"items"')
        ? { items: [...text.matchAll(/^\[([^\]]+)\] (.*)$/gm)].map((x) => ({ id: x[1], brief: 'B:' + x[2].slice(0, 8) })) }
        : (() => { const t = text.split('글:\n')[1] || ''; return { brief: 'B:' + t.slice(0, 8), ...(SCHEMA.includes('"title"') && text.includes('title:') && t.includes('AITITLE') ? { title: 'T:AI' } : {}) }; })();
      out({ type: 'result', subtype: 'success', is_error: false, result: '', structured_output: so, duration_ms: 1, total_cost_usd: 0 });
      return;
    }
    // 11-25 턴 맞추기: 'FOREIGN:' = 내 글보다 먼저 끼어든 다른 턴(백그라운드 작업 알림 흉내)의 답·결과를 먼저 냄 → 그 뒤 내 글 되보내기(replay) + 보통 답
    if (text.includes('FOREIGN:')) reply('백그라운드 작업 알림 답');
    suggestNext = SUGGEST && text.includes('SUGGEST:');
    if (REPLAY && m.uuid) out({ type: 'user', message: { role: 'user', content: text }, uuid: m.uuid, isReplay: true, parent_tool_use_id: null });
    // 계획 갈래 판단 턴: 조건 글에 'ANSWER:<답>'이 있으면 그 답, 없으면 '맞음' · 'JUDGEASK'가 있으면 판단 대신 아래 MCP: 도구 호출 (v6 U7c 판단 턴 묻기 거절 시험)
    if (text.includes('[계획 갈래') && !text.includes('JUDGEASK')) { reply((text.match(/ANSWER:(\S+)/) || [, '맞음'])[1]); return; }
    // 'TODO:' = TodoWrite 두 번 (진행 중 → 끝남) 뒤 답 (Claude가 세운 계획 시험)
    if (/(^|[^A])TODO:/.test(text)) { // ATODO:(앱 도구 todo_set)는 아래
      const tw = (st) => out({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'tw' + st.join(''), name: 'TodoWrite', input: { todos: [{ content: '자료 찾기', status: st[0], activeForm: '자료 찾는 중' }, { content: '표 만들기', status: st[1] }, { content: '정리하기', status: st[2] }] } }] }, parent_tool_use_id: null });
      tw(['in_progress', 'pending', 'pending']); setTimeout(() => { tw(['completed', 'in_progress', 'pending']); reply('가짜 답: 할 일 진행'); }, 300); return;
    }
    const sl = text.match(/SLOW:(\d+)/);
    if (sl) {
      out({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'tu0', name: 'WebSearch', input: { query: '환율' } }] }, parent_tool_use_id: null });
      slow = setTimeout(() => { slow = null; reply(text.includes('ECHO:') ? '받은 글:\n' + text : '가짜 답: ' + text.slice(-60)); }, +sl[1]); return; // ECHO:도 있으면 받은 글 전체 (W2 알림 시험)
    }
    // 'BG:' = 백그라운드 명령을 띄우고(run_in_background) 바로 답을 끝냄 (11-25 계획 단계 멈춤 시험)
    if (text.includes('BG:')) { out({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'tbg', name: 'Bash', input: { command: 'python crawl.py', description: '크롤링', run_in_background: true } }] }, parent_tool_use_id: null }); reply('백그라운드에서 돌리는 중'); return; }
    // 'MCP:<앱 도구>' = 앱 도구(mcp__acora__) 호출 흉내 (11-27 설정 제안 시험): 서버에 mcp_message tools/call → 결과 글로 답함
    if (text.includes('ECHO:')) { reply('받은 글:\n' + text); return; }
    if (text.includes('MCPAPP:')) { // MCP 앱 (T5b, P0 진짜 2.1.346 모양): 외부 MCP 도구 호출 + user 줄 tool_use_result {_meta.ui.resourceUri, structuredContent} 뒤 답
      const u = 'ui://counter/app.html', id = 'tapp' + Date.now();
      out({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'mcp__counter__show_counter', input: { start: 3 } }] }, parent_tool_use_id: null, tool_use_meta: [{ id, display_name: 'Show Counter', server_display_name: 'counter', tool_name: 'show_counter' }] });
      out({ type: 'user', message: { role: 'user', content: [{ tool_use_id: id, type: 'tool_result', content: '{"count":3}' }] }, parent_tool_use_id: null, tool_use_result: { content: '{"count":3}', _meta: { ui: { resourceUri: u } }, structuredContent: { count: 3 } }, tool_result_meta: [{ id, permission_decision: { decision: 'accept', source: 'config' } }] });
      reply('카운터를 띄웠어요'); return;
    }
    const sw = text.match(/SUBWAIT:(\d+):(\d+)/);
    if (sw) { const ends = []; subagents(+sw[1], false, ends); reply('하위 agent를 띄움'); setTimeout(() => { ends.forEach(out); reply(`하위 결과 정리: ${sw[1]}개 끝`); }, +sw[2]); return; }
    if (text.includes('SUBHANG')) { subagents(1, true); reply('하위 agent를 띄움'); return; }
    const lm = text.match(/LIMIT:(\d+|none)\S*/); // 뒤에 붙인 표(#1 등) = 다른 낱말
    if (lm && !limited(lm[0])) { // 0.3초 뒤 (그사이 보낸 말은 서버 대기열에)
      setTimeout(() => {
        out({ type: 'rate_limit_event', rate_limit_info: { status: 'rejected', rateLimitType: 'five_hour', unifiedWindows: { five_hour: { utilization: 1, status: 'rejected' } }, ...(lm[1] === 'none' ? {} : { resetsAt: +lm[1] }) } });
        out({ type: 'assistant', message: { content: [{ type: 'text', text: "You've hit your limit" }] }, parent_tool_use_id: null });
        out({ type: 'result', subtype: 'success', is_error: true, result: "You've hit your limit", duration_ms: 1, total_cost_usd: 0 });
      }, 300); return;
    }
    const again = text.match(/SUBAGAIN:(\d+)/);
    if (again) { subagents(1, true, null, +again[1]); reply('이어 돌림'); return; }
    const sa = text.match(/SUBAGENT:(\d+)/);
    if (sa) { subagents(+sa[1], text.includes('SUBRUN')); reply('하위 agent 답'); return; } // 세션에 실제로 들어간 글 전체 (대화 조각 펼침 시험, parts_api)
    if (text.includes('ATODO:')) { atodo = true; mcpNext = [{ tool: 'todo_set', args: todoArgs(['completed', 'in_progress', 'pending']) }]; mcpCall('todo_set', todoArgs(['in_progress', 'pending', 'pending'])); return; }
    if (text.includes('HOOK:')) {
      const h = settingsArg()?.hooks?.PreToolUse?.[0]?.hooks?.[0];
      if (!h) { reply('훅 없음'); return; }
      const headers = Object.fromEntries(Object.entries(h.headers || {}).map(([k, v]) => [k, String(v).replace(/\$(\w+)/g, (_, n) => ((h.allowedEnvVars || []).includes(n) ? process.env[n] || '' : ''))]));
      fetch(h.url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'git push origin main' } }) })
        .then(async (r) => reply(`훅 결과: ${r.status} ${await r.text()}`)).catch((e) => reply('훅 실패: ' + e.message));
      return;
    }
    // W6: 받은 글에 workflow 중단 알림이 있고 주인이 '이어서 해' = 알림이 가리킨 도구를 부름 (진짜 AI가 알림을 읽고 하는 일 흉내)
    const mc = text.match(/MCP:(\w+)/) || (text.includes('이어서 해') && text.match(/\[알림\] 이 대화의 workflow가 중단됨[\s\S]*?(workflow_resume)/)?.slice(0, 2).map((x, i) => (i ? x : 'MCP:' + x)));
    if (mc) { globalThis.__mcpFull = text.includes('MCPFULL'); /* MCPFULL = 도구 결과를 자르지 않고 답 (v19 U1 시험) */ const id = text.match(/MCPID:([\w-]+)/)?.[1]; mcpCall(MCP_TOOL[mc[1]] || mc[1], id ? { ...MCP_ARGS[mc[1]], id } : MCP_ARGS[mc[1]] || {}); return; } // MCPID:<id> = 본보기 인자에 id를 더함 (workflow_start v5 S1 · artifact_declare v15)
    const t = text.match(/TOOL:(\w+)/);
    if (!t) { reply('가짜 답: ' + text.slice(-60)); return; }
    const name = t[1], input = TOOLS[name] || {};
    out({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'tu1', name, input }] }, parent_tool_use_id: null });
    waiting = 'req_' + Date.now();
    const sugg = name === 'Bash' ? [{ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'npm test:*' }], behavior: 'allow', destination: 'localSettings' }] : undefined; // Claude Code '다시 묻지 않음' 제안 흉내 (11-26)
    out({ type: 'control_request', request_id: waiting, request: { subtype: 'can_use_tool', tool_name: name, input, tool_use_id: 'tu1', ...(sugg ? { permission_suggestions: sugg } : {}) } });
  } else if (m.type === 'control_request' && ['set_model', 'apply_flag_settings'].includes(m.request?.subtype)) { // 11-27: 모델·생각 깊이 바로 바꾸기 → .mode 파일에 'model:x' · 'effort:x'
    const v = m.request.subtype === 'set_model' ? 'model:' + m.request.model : 'effort:' + m.request.settings?.effortLevel;
    if (process.env.FAKE_CLAUDE_LOG) fs.appendFileSync(process.env.FAKE_CLAUDE_LOG + '.mode', JSON.stringify({ mode: v }) + '\n');
    out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: {} } });
  } else if (m.type === 'control_request' && m.request?.subtype === 'initialize') { // 11-27: 입력칸 정보 (server/engines/claude/info.mjs)
    out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { models: [{ value: 'default', displayName: 'Default (recommended)', description: 'Opus 5.5', supportsEffort: true, supportedEffortLevels: ['low', 'medium', 'high', 'xhigh', 'max'] }, { value: 'sonnet', displayName: 'Sonnet 5.5', description: '빠름', supportsEffort: true, supportedEffortLevels: ['low', 'medium', 'high'] }], commands: [{ name: '리뷰분석', description: '리뷰를 분석한다' }], account: { email: 'x@y', subscriptionType: 'Claude Max' } } } });
  } else if (m.type === 'control_request' && m.request?.subtype === 'mcp_status') { // 12-02 C3: tests/fixtures/claude-cli/mcp-status.json (진짜 2.1.333 모양) + --mcp-config 서버
    const fix = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'fixtures', 'claude-cli', 'mcp-status.json'), 'utf8')).mcpServers;
    const pendMs = (x) => (process.env.FAKE_CLAUDE_PENDING_MS ? +process.env.FAKE_CLAUDE_PENDING_MS : x);
    const mine = Object.keys(argOf('--mcp-config')?.mcpServers || {}).map((name) => ({ name, status: 'connected', scope: 'dynamic', tools: [{ name: 'acora_tool' }] }));
    const servers = [...fix.map(({ pendingMs, ...x }) => (pendingMs && Date.now() - T0 < pendMs(pendingMs) ? { ...x, status: 'pending', tools: [] } : x)), ...mine];
    setTimeout(() => out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { mcpServers: servers } } }), +(process.env.FAKE_CLAUDE_MCP_MS || 0));
  } else if (m.type === 'control_request' && m.request?.subtype === 'mcp_call') { // v15 3단계: tests/fixtures/claude-cli/mcp-call.json (진짜 2.1.337 모양)
    const fix = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'fixtures', 'claude-cli', 'mcp-call.json'), 'utf8'));
    const tool = String(m.request.tool || ''), { FAKE_MS = 0, ...args } = m.request.arguments || {}, mm = tool.match(/^mcp__(.+?)__(.+)$/);
    if (process.env.FAKE_CLAUDE_LOG) fs.appendFileSync(process.env.FAKE_CLAUDE_LOG + '.call', JSON.stringify({ tool, arguments: args }) + '\n');
    const server = mm && (fix.alias[mm[1]] || mm[1]), name = mm && `mcp__${server}__${fix.alias[mm[2]] || mm[2]}`, same = (x) => JSON.stringify(x.arguments) === JSON.stringify(args);
    const hit = fix.calls.find((x) => x.tool === name && same(x)) || fix.calls.find((x) => x.tool === name && x.response.subtype === 'success');
    const r = !mm ? { subtype: 'error', error: fix.notMcp.replace('{tool}', tool) } : hit ? JSON.parse(JSON.stringify(hit.response).replaceAll('echo:hi', 'echo:' + String(args.text ?? '')))
      : { subtype: 'error', error: fix.unknownTool[server] || fix.notConnected.replace('{server}', mm[1]) };
    setTimeout(() => out({ type: 'control_response', response: { ...r, request_id: m.request_id } }), +FAKE_MS || 0);
  } else if (m.type === 'control_request' && m.request?.subtype === 'get_settings') {
    out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { effective: { effortLevel: 'high' }, applied: { model: 'claude-opus-5-5', effort: 'high' } } } });
  } else if (m.type === 'control_request' && m.request?.subtype === 'get_usage') {
    out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { rate_limits_available: true, rate_limits: { five_hour: { utilization: 13, resets_at: '2026-11-27T18:00:00Z' }, seven_day: { utilization: 57, resets_at: '2026-11-29T18:00:00Z' },
      limits: [{ kind: 'session', group: 'all', percent: 13, resets_at: '2026-11-27T18:00:00Z', is_active: true }, { kind: 'weekly_all', group: 'all', percent: 57, resets_at: '2026-11-29T18:00:00Z', is_active: true },
        { kind: 'weekly_scoped', group: 'model', percent: 61, resets_at: '2026-11-29T18:00:00Z', scope: { model: { display_name: 'Fable' } }, is_active: false }] } } } }); // C2: 한도 목록 (P0 실측 모양)
  } else if (m.type === 'control_request' && m.request?.subtype === 'set_permission_mode') { // 11-26: 도는 세션 Mode 바꾸기 → FAKE_CLAUDE_LOG.mode 에 한 줄
    if (process.env.FAKE_CLAUDE_LOG) fs.appendFileSync(process.env.FAKE_CLAUDE_LOG + '.mode', JSON.stringify({ mode: m.request.mode }) + '\n');
    out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { mode: m.request.mode } } });
  } else if (m.type === 'control_request' && m.request?.subtype === 'side_question') { // 12-01 G5: btw (진짜 2.1.333 모양 {response:{response, synthetic}}). 질문에 'BTWFAIL' = 실패 답. 기록 = FAKE_CLAUDE_LOG.btw
    const q = String(m.request.question || ''), h = Array.isArray(m.request.history) ? m.request.history : [];
    if (process.env.FAKE_CLAUDE_LOG) fs.appendFileSync(process.env.FAKE_CLAUDE_LOG + '.btw', JSON.stringify({ question: q, history: h, busy: !!slow }) + '\n');
    setTimeout(() => out(q.includes('BTWFAIL') ? { type: 'control_response', response: { subtype: 'error', request_id: m.request_id, error: 'side_question failed' } }
      : { type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { response: `btw 답: ${q} (앞 ${h.length})`, synthetic: false } } }), 50);
  } else if (m.type === 'control_request' && m.request?.subtype === 'stop_task') {
    const id = m.request.task_id;
    if (process.env.FAKE_CLAUDE_LOG) fs.appendFileSync(process.env.FAKE_CLAUDE_LOG + '.stop', id + '\n');
    if (!hanging.has(id)) { out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: {} } }); return; }
    hanging.delete(id);
    out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: {} } });
    out({ type: 'system', subtype: 'task_notification', task_id: id, status: 'stopped', summary: '' });
    out({ type: 'system', subtype: 'background_tasks_changed', tasks: [...hanging].map(([task_id, description]) => ({ task_id, task_type: 'local_agent', subagent_type: 'general-purpose', description })) });
  } else if (m.type === 'control_request' && m.request?.subtype === 'interrupt') {
    if (slow) { clearTimeout(slow); slow = null; out({ type: 'result', subtype: 'error_during_execution', result: '', duration_ms: 1, total_cost_usd: 0 }); }
  } else if (m.type === 'control_response' && mcpWait && m.response?.request_id === mcpWait) {
    mcpWait = null;
    if (mcpNext.length) { const n = mcpNext.shift(); setTimeout(() => mcpCall(n.tool, n.args), 300); return; } // ATODO: 두 번째 호출 (첫 상태가 화면에 보일 틈)
    if (atodo) { atodo = false; reply('가짜 답: 할 일 진행'); return; }
    const r = m.response.response?.mcp_response?.result;
    reply('앱 도구 결과: ' + (r?.content?.[0]?.text || JSON.stringify(m.response.response)).slice(0, globalThis.__mcpFull ? 60000 : 600)); // 600: 오류 글의 기대 형식까지 (11-29 G)
  } else if (m.type === 'control_response' && waiting && m.response?.request_id === waiting) {
    waiting = null;
    const r = m.response.response || {};
    reply(r.behavior === 'allow' ? (r.updatedInput?.answers ? '질문 답: ' + JSON.stringify(r.updatedInput.answers) + ' 질문수 ' + (r.updatedInput.questions || []).length : '도구 허용됨' + (r.updatedPermissions ? ' 규칙 ' + JSON.stringify(r.updatedPermissions[0]?.rules || []) : '')) :`도구 거절됨: ${r.message || ''}`);
  }
}
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => {
  buf += d; let i;
  while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); let m; try { m = JSON.parse(line); } catch { continue; } handle(m); }
});
process.stdin.on('end', () => process.exit(0));
