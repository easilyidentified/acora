// 시험 전용 가짜 claude (진짜 claude는 부르지 않음). 서버를 CLAUDE_BIN=<node.exe> + ACORA_TEST_CLAUDE_ARGS=["<이 파일>"]로 띄워 씀 (server/agents/claude.mjs)
// stream-json 흉내: 시작 때 system init, user 글마다 답 1개(assistant + result)
// 글에 'TOOL:<도구>'(Write·Bash·mcp__slack__send)가 있으면 도구 승인 요청(control_request can_use_tool)을 보내고 답(control_response)을 기다림 → '도구 허용됨' / '도구 거절됨: …'
// 글에 'SLOW:<ms>'가 있으면 WebSearch 도구 쓰는 척(query '환율') 뒤 ms만큼 기다렸다 답함. 그사이 interrupt(control_request)가 오면 바로 끝냄(result error_during_execution)
// 글에 'MCP:<앱 도구>'(update_project·workflow_create)가 있으면 앱 도구를 부르는 척 (mcp_message tools/call) → '앱 도구 결과: …'
// FAKE_CLAUDE_LOG: 실행 인자를 한 줄 JSON으로 덧붙임 (시험이 --permission-mode·도구 묶음 확인)
import fs from 'node:fs';

const argv = process.argv.slice(2);
// 플러그인 화면 CLI 흉내 (server/plugins.mjs): 첫 인자가 'plugin'·'mcp'면 tests/fake-claude-cli.mjs가 답하고 바로 끝냄
if (argv[0] === 'plugin' || argv[0] === 'mcp') (await import('./fake-claude-cli.mjs')).runCli(argv);
const SCHEMA = argv.indexOf('--json-schema') >= 0 ? argv[argv.indexOf('--json-schema') + 1] : ''; // 구조화 출력 호출(server/ai/llm.mjs callModel)이면 JSON 스키마가 옴
if (process.env.FAKE_CLAUDE_LOG && !SCHEMA) fs.appendFileSync(process.env.FAKE_CLAUDE_LOG, JSON.stringify(argv) + '\n');
const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');
const REPLAY = argv.includes('--replay-user-messages'); // 처리 시작한 사람 글을 uuid째 되보냄 (진짜 claude와 같음)
const at = argv.indexOf('--session-id');
out({ type: 'system', subtype: 'init', session_id: at >= 0 ? argv[at + 1] : 'fake' });
// TOOL:AskUserQuestion = 객관식 질문 요청 (허용되면 '질문 답: {답 JSON}'으로 답함, 거절되면 '도구 거절됨: …')
const TOOLS = { Write: { file_path: 'C:/tmp/fake.txt', content: 'x' }, Bash: { command: 'rm -rf build', description: '빌드 폴더 지우기' }, mcp__slack__send: { text: 'hi' },
  AskUserQuestion: { questions: [
    { question: '어떤 모양으로 만들까요?', header: '모양', multiSelect: false, options: [{ label: '표 (권장)', description: '행과 열' }, { label: '카드', description: '칸마다 카드' }] },
    { question: '넣을 항목은?', header: '항목', multiSelect: true, options: [{ label: '날짜', description: '' }, { label: '메모', description: '' }, { label: '금액', description: '' }] }] } };
let buf = '', waiting = null, slow = null, mcpWait = null;
const MCP_ARGS = { update_project: { instructions: '주입된 지침' }, workflow_create: { name: '제안 시험', flow: { nodes: [{ id: 'go', type: 'trigger.manual', config: {} }, { id: 'n', type: 'notify', config: { message: 'x' } }], edges: [{ from: ['go', 'out'], to: ['n', 'in'] }] } } };
const reply = (text) => {
  out({ type: 'assistant', message: { content: [{ type: 'text', text }] }, parent_tool_use_id: null });
  out({ type: 'result', subtype: 'success', result: text, duration_ms: 1, total_cost_usd: 0 });
};
function handle(m) {
  if (m.type === 'user') {
    const text = typeof m.message?.content === 'string' ? m.message.content : '';
    // AI 요약·제목 호출(workspace.mjs aiBrief·fillBriefs): 스키마 있으면 결정된 JSON만 답하고 끝냄
    //   한 글 = 'B:' + 글 앞 8자 (+ 'title' 요청이고 글에 AITITLE이 있을 때만 'T:AI' — 다른 시험의 제목 기대를 안 건드리려고) · 여러 글([id] 글 줄들) = items. 글에 'BRIEFFAIL'이 있으면 실패(result 오류)
    if (SCHEMA) {
      if (text.includes('BRIEFFAIL')) { out({ type: 'result', subtype: 'error', is_error: true, result: 'fake fail', total_cost_usd: 0 }); return; }
      const so = SCHEMA.includes('"items"')
        ? { items: [...text.matchAll(/^\[([^\]]+)\] (.*)$/gm)].map((x) => ({ id: x[1], brief: 'B:' + x[2].slice(0, 8) })) }
        : (() => { const t = text.split('글:\n')[1] || ''; return { brief: 'B:' + t.slice(0, 8), ...(SCHEMA.includes('"title"') && text.includes('title:') && t.includes('AITITLE') ? { title: 'T:AI' } : {}) }; })();
      out({ type: 'result', subtype: 'success', is_error: false, result: '', structured_output: so, duration_ms: 1, total_cost_usd: 0 });
      return;
    }
    // 11-25 턴 맞추기: 'FOREIGN:' = 내 글보다 먼저 끼어든 다른 턴(백그라운드 작업 알림 흉내)의 답·결과를 먼저 냄 → 그 뒤 내 글 되보내기(replay) + 보통 답
    if (text.includes('FOREIGN:')) reply('백그라운드 작업 알림 답');
    if (REPLAY && m.uuid) out({ type: 'user', message: { role: 'user', content: text }, uuid: m.uuid, isReplay: true, parent_tool_use_id: null });
    // 계획 갈래 판단 턴: 조건 글에 'ANSWER:<답>'이 있으면 그 답, 없으면 '맞음'
    if (text.includes('[계획 갈래')) { reply((text.match(/ANSWER:(\S+)/) || [, '맞음'])[1]); return; }
    // 'TODO:' = TodoWrite 두 번 (진행 중 → 끝남) 뒤 답 (Claude가 세운 계획 시험)
    if (text.includes('TODO:')) {
      const tw = (st) => out({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'tw' + st.join(''), name: 'TodoWrite', input: { todos: [{ content: '자료 찾기', status: st[0], activeForm: '자료 찾는 중' }, { content: '표 만들기', status: st[1] }, { content: '정리하기', status: st[2] }] } }] }, parent_tool_use_id: null });
      tw(['in_progress', 'pending', 'pending']); setTimeout(() => { tw(['completed', 'in_progress', 'pending']); reply('가짜 답: 할 일 진행'); }, 300); return;
    }
    const sl = text.match(/SLOW:(\d+)/);
    if (sl) {
      out({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'tu0', name: 'WebSearch', input: { query: '환율' } }] }, parent_tool_use_id: null });
      slow = setTimeout(() => { slow = null; reply('가짜 답: ' + text.slice(-60)); }, +sl[1]); return;
    }
    // 'BG:' = 백그라운드 명령을 띄우고(run_in_background) 바로 답을 끝냄 (11-25 계획 단계 멈춤 시험)
    if (text.includes('BG:')) { out({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'tbg', name: 'Bash', input: { command: 'python crawl.py', description: '크롤링', run_in_background: true } }] }, parent_tool_use_id: null }); reply('백그라운드에서 돌리는 중'); return; }
    // 'MCP:<앱 도구>' = 앱 도구(mcp__acora__) 호출 흉내 (11-27 설정 제안 시험): 서버에 mcp_message tools/call → 결과 글로 답함
    const mc = text.match(/MCP:(\w+)/);
    if (mc) {
      const args = MCP_ARGS[mc[1]] || {};
      out({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'tm1', name: 'mcp__acora__' + mc[1], input: args }] }, parent_tool_use_id: null });
      mcpWait = 'mcp_' + Date.now();
      out({ type: 'control_request', request_id: mcpWait, request: { subtype: 'mcp_message', server_name: 'acora', message: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: mc[1], arguments: args } } } });
      return;
    }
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
  } else if (m.type === 'control_request' && m.request?.subtype === 'initialize') { // 11-27: 입력칸 정보 (server/claudeinfo.mjs)
    out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { models: [{ value: 'default', displayName: 'Default (recommended)', description: 'Opus 5.5', supportsEffort: true, supportedEffortLevels: ['low', 'medium', 'high', 'xhigh', 'max'] }, { value: 'sonnet', displayName: 'Sonnet 5.5', description: '빠름', supportsEffort: true, supportedEffortLevels: ['low', 'medium', 'high'] }], commands: [{ name: '리뷰분석', description: '리뷰를 분석한다' }], account: { email: 'x@y', subscriptionType: 'Claude Max' } } } });
  } else if (m.type === 'control_request' && m.request?.subtype === 'get_settings') {
    out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { effective: { effortLevel: 'high' }, applied: { model: 'claude-opus-5-5', effort: 'high' } } } });
  } else if (m.type === 'control_request' && m.request?.subtype === 'get_usage') {
    out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { rate_limits_available: true, rate_limits: { five_hour: { utilization: 13, resets_at: '2026-11-27T18:00:00Z' }, seven_day: { utilization: 57, resets_at: '2026-11-29T18:00:00Z' } } } } });
  } else if (m.type === 'control_request' && m.request?.subtype === 'set_permission_mode') { // 11-26: 도는 세션 Mode 바꾸기 → FAKE_CLAUDE_LOG.mode 에 한 줄
    if (process.env.FAKE_CLAUDE_LOG) fs.appendFileSync(process.env.FAKE_CLAUDE_LOG + '.mode', JSON.stringify({ mode: m.request.mode }) + '\n');
    out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { mode: m.request.mode } } });
  } else if (m.type === 'control_request' && m.request?.subtype === 'interrupt') {
    if (slow) { clearTimeout(slow); slow = null; out({ type: 'result', subtype: 'error_during_execution', result: '', duration_ms: 1, total_cost_usd: 0 }); }
  } else if (m.type === 'control_response' && mcpWait && m.response?.request_id === mcpWait) {
    mcpWait = null;
    const r = m.response.response?.mcp_response?.result;
    reply('앱 도구 결과: ' + (r?.content?.[0]?.text || JSON.stringify(m.response.response)).slice(0, 200));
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
