// Claude 번역기 시험 (P3, 서버 없음·진짜 claude 없음: 가짜 claude tests/fake-claude.mjs)
// C1 골든: 같은 입력이면 P3 전 인자와 같음 (tests/fixtures/claude-args-golden.json = P3 전 코드 caps.claude()+sessionArgv+옛 spawnProc 순서로 만든 것)
//    비교 = 플래그별 값 목록 (같은 플래그 안 순서 유지). 옛 순서와 다른 곳: --add-dir(대시보드·agent 자료)이 --model·--effort 앞으로 모임 (CLI에는 같은 뜻)
//    바뀐 기대 (P3 진짜 시험 1·1b 뒤): 이행기 --allowedTools·--disallowedTools 뺌 → 골든에서 그 둘을 빼고 비교 (같은 규칙은 --settings 안에 그대로)
//    바뀐 기대 (P3 진짜 시험 5 뒤): 앱 도구가 있는 세션은 --settings deny 끝에 내장 AskUserQuestion·TodoWrite (REPLACED_BUILTINS)
//    바뀐 기대 (12-01 E, 일부러): --include-partial-messages 뒤 --forward-subagent-text (하위 agent 글도 stream으로). 골든 네 경우에 같은 자리로 넣음
//    바뀐 기대 (v18, 일부러): 앱 도구 memory_read 없앰 (agent 메모리 = Claude Code 자체 메모리) → 골든 allow에서 뺌
// C1m 메모리 (v18): memoryDir가 있으면 --settings autoMemoryDirectory (/ 구분), 없으면 칸 없음
// C2c MCP 상태 (12-01 A): 턴 끝(result)마다 mcp_status 묻기 → 그 요청 id의 control_response만 mcp_status {servers:[{name, status, tools}]} · 다른 id·실패 = 조용히 · 세션(가짜 claude)도 냄
// C2 이벤트 번역: stream-json 줄 → 공통 이벤트 (init·replay 내 것/남의 것·부분 답·하위 agent 거름·글·TodoWrite·도구·질문·승인·mcp·취소·사용량·결과)
//    + 도구 결과(tool_result, tool_use id와 짝) · 다시 묻지 않음 제안 {label, opaque} → 공통 답 remember → Claude updatedPermissions (그대로 돌아옴)
// C2q btw (12-01 G5): tests/fixtures/claude-btw.jsonl (진짜 2.1.333 side_question 답 줄, id만 바꿈) → 그 요청 id의 답만 side(id, {text, synthetic}) · 실패·빈 답 = {error} · 진행 줄·모르는 id = 아무것도 안 냄 (메인 이벤트 없음)
// C3q btw 세션 (가짜 claude): 메인 턴이 도는 중 side(질문, 앞 질문) → 턴 끝 전에 답 · 메인 글 이벤트 없음 · 끝난 세션 = {error}
// C2s 하위 agent (12-01 E): tests/fixtures/claude-subagent.jsonl (0단계 진짜 줄 본뜸) → agent_start·agent_update·agent_end·agent_message · 최상위 번역은 그대로
// C3 세션 (가짜 claude): 승인 요청 → respond(공통 답) → 답 · 앱 도구 mcp · setMode('claude') = false · 이어 가기 state(바뀔 때만 session_start)
// C5 닫힌 쪽: caps 없이 start = 오류 · 못 띄우면 error 이벤트 + exit
// C4 models(): initialize models[] → {id,label,desc,efforts} + 캐시 파일 · claude를 못 띄우면 캐시 · capabilities·status
// C7 켜기 칸 (12-02 R9): engineOpts.chrome → --chrome (켜면만, 끄면 없음 = 골든 그대로) · MCP 상태 조회도 같은 인자 만들기(optionArgs) · inventory 조회 = 설정 값 · 검사(모르는 엔진·칸·값 거절)
// C8 마지막 사용량 (12-02 R2): 엔진마다 하나 {session, weekly, at} · 한도 알림 한 칸·조회 결과 둘 다 같은 값에 · info = 바로 그 값 (fresh = 뒤에서 새로, 기다리지 않음) → 오면 onUsage
// C6 MCP 상태 조회 (12-02 C3): control-only 세션(훅 끔·세션 id 없음) → mcp_status = 상태+도구 · pending은 기다렸다가(상한 지나면 그대로) · inventory = '마지막 결과 파일'에 도구까지 · 대화 세션 mcp_status도 같은 파일 (Acora가 넣은 서버 뺌)
// C9 커넥터 도구 바로 부르기 (v15 3단계): 모델 없는 세션 재사용(프로세스 1개) · 요청 id로 답 맞춤 · 오류 코드 · 60초 timeout·5분 쉬면 닫힘(가짜 시계) · 설정이 바뀌면 새 세션 · 서버 이름 → 도구 이름 머리 · 인자(--settings 하나)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
process.env.CLAUDE_BIN = process.execPath;
process.env.ACORA_TEST_CLAUDE_ARGS = JSON.stringify([path.join(ROOT, 'tests', 'fake-claude.mjs')]);
delete process.env.AGENT_PERMISSION_MODE;
const { createCapabilities, rulePath } = await import('../server/capabilities.mjs');
const { buildArgv, REPLACED_BUILTINS, claudeMcp } = await import('../server/engines/claude/args.mjs');
const { translate, claudeDecision, probeMcpStatus, probeArgv } = await import('../server/engines/claude/session.mjs');
const { getEngine, noteMcpStatus, noteUsage, lastUsage, onUsage, cleanEngineOpts } = await import('../server/engines/index.mjs');
const { mcpServer } = await import('../server/engines/mcp.mjs');

const r = [];
const log = (k, ok, extra = '') => { r.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k}${extra && !ok ? ' — ' + extra : ''}`); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

// ---------- C1 골든 ----------
const gold = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'claude-args-golden.json'), 'utf8')).cases;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'acora-gold-'));
const dataDir = path.join(tmp, 'data'), home = path.join(tmp, 'home');
// 규칙 속 임시 폴더(rulePath = Windows //c/… · Mac //var/…)를 먼저, 그다음 이 PC 표기 임시 폴더
const norm = (v) => JSON.parse(JSON.stringify(v).split(rulePath(tmp)).join('//<TMPPOSIX>').split(JSON.stringify(tmp).slice(1, -1)).join('<TMP>').split(tmp.replace(/\\/g, '/')).join('<TMP>')
  .replace(/run(\\\\|\/)skills(\\\\|\/)[0-9a-f]{12}/g, 'run$1skills$2<VER>'));
// 경로 구분자는 견주지 않음 (골든 = Windows에서 만듦, Mac = /). JSON 칸(--settings 등)은 그대로
const sepOf = (argv) => argv.map((x) => (x.startsWith('{') ? x : x.replaceAll('\\', '/')));
const TF = ['--allowedTools', '--disallowedTools'];
const noTF = (argv) => { const out = []; for (let i = 0; i < argv.length; i++) { if (argv[i] === '--disallowedTools') break; if (argv[i] === '--allowedTools') { i++; continue; } out.push(argv[i]); }
  const si = out.indexOf('--settings'), st = JSON.parse(out[si + 1]); st.permissions.deny.push(...REPLACED_BUILTINS); st.permissions.allow = st.permissions.allow.filter((x) => x !== 'mcp__acora__memory_read'); out[si + 1] = JSON.stringify(st); return out; }; // 골든은 모두 앱 도구 있는 세션
const flags = (argv) => { const out = {}; let k = null; for (const x of argv) { if (/^--?[a-zA-Z]/.test(x) && !x.includes(' ')) { k = x; (out[k] ||= []); } else out[k].push(x); } return out; };
const caps = createCapabilities({ dataDir, home });
const APPTOOLS = () => ({});
const mk = (c) => buildArgv({ system: c.sys, mode: c.mode, model: c.model, effort: c.effort, addDirs: [c.dash, c.ctx].filter(Boolean).map((p) => p.replace('<TMP>', tmp).split('\\').join(path.sep)), appTools: APPTOOLS, caps: caps.forSession({ readOnly: !!c.readOnly, convId: c.convId }) },
  { sid: c.sid, resumed: !!c.resume, port: 4399 });
const res1 = {};
// 점검 G3: system·mcp는 run 파일로 감 (명령줄 길이·토큰 노출) → 골든(P3 전 = 명령줄 글)과 견줄 때만 파일 내용을 펼침
const onCmd = (argv) => argv.includes('--append-system-prompt') || argv.some((x, i) => argv[i - 1] === '--mcp-config' && x.startsWith('{'));
const inl = (r) => { const out = []; for (let i = 0; i < r.argv.length; i++) { const x = r.argv[i]; if (x === '--append-system-prompt-file') { out.push('--append-system-prompt', fs.readFileSync(r.argv[++i], 'utf8')); continue; } if (r.argv[i - 1] === '--mcp-config') { out.push(fs.readFileSync(x, 'utf8')); continue; } out.push(x); } return { ...r, argv: out, onCmd: onCmd(r.argv) }; };
const mk1 = (c) => inl(mk(c));
for (const k of ['A', 'C']) res1[k] = mk1(gold[k].input);
fs.writeFileSync(path.join(caps.dir, 'rules.json'), JSON.stringify({ schema: 1, mode: 'auto', allow: ['Bash(npm test *)'], ask: ['WebFetch', 'Bash(git push *)'], deny: ['Read(C:\\secret\\**)', 'Bash(a,b)'] }));
fs.writeFileSync(path.join(caps.dir, 'mcp.json'), JSON.stringify({ schema: 1, servers: { notes: { type: 'http', url: 'https://mcp.example.com/n', headers: { A: 'b' } }, off: { type: 'http', url: 'https://x.example', enabled: false } } }));
fs.writeFileSync(path.join(caps.dir, 'hooks.json'), JSON.stringify({ schema: 1, items: [{ event: 'PreToolUse', matcher: 'Bash', match: 'git push*', decision: 'deny' }] }));
fs.mkdirSync(path.join(caps.skillsDir, 's1'), { recursive: true }); fs.writeFileSync(path.join(caps.skillsDir, 's1', 'SKILL.md'), '---\nname: s1\ndescription: d\n---\nx');
for (const k of ['B', 'D']) res1[k] = mk1(gold[k].input);
const diffs = Object.entries(res1).filter(([k, x]) => !same(flags(sepOf(norm(x.argv))), flags(sepOf(noTF(gold[k].argv)))) || !same(Object.keys(x.env), gold[k].envKeys)).map(([k, x]) => {
  const a = flags(sepOf(norm(x.argv))), b = flags(sepOf(noTF(gold[k].argv))); return `${k}: ${Object.keys({ ...a, ...b }).filter((f) => !same(a[f], b[f])).join(',')} env ${Object.keys(x.env)}`; });
const fileArgs = Object.values(res1).every((x) => !x.onCmd);
const skillsOk = fs.existsSync(path.join(res1.B.skillsRoot, '.claude', 'skills', 's1', 'SKILL.md'));
const tfGone = Object.values(res1).every((x) => !x.argv.some((a) => TF.includes(a))) && Object.values(gold).every((g) => g.argv.includes('--allowedTools') && g.argv.includes('--disallowedTools'));
log('C1 골든: 같은 입력 = P3 전 인자 (플래그·값·훅 출입증 env, 이행기 플래그만 빠짐) · 스킬 묶음 .claude/skills · 대시보드·agent 없는 대화는 순서까지 같음', !diffs.length && tfGone && skillsOk && fileArgs && same(sepOf(norm(res1.A.argv)), sepOf(noTF(gold.A.argv))) && same(sepOf(norm(res1.C.argv)), sepOf(noTF(gold.C.argv))), diffs.join(' | '));

// C1m 메모리 폴더 → autoMemoryDirectory (v18)
{ const md = path.join(tmp, 'home', 'agents', '가', 'memory'), st = (o) => JSON.parse(o.argv[o.argv.indexOf('--settings') + 1]);
  const withM = buildArgv({ system: 's', appTools: APPTOOLS, caps: caps.forSession({ convId: 'm1' }), memoryDir: md }, { sid: 'm1', resumed: false, port: 4399 }), noM = buildArgv({ system: 's', appTools: APPTOOLS, caps: caps.forSession({ convId: 'm2' }) }, { sid: 'm2', resumed: false, port: 4399 });
  log('C1m 메모리 폴더 = --settings autoMemoryDirectory · 없으면 칸 없음', st(withM).autoMemoryDirectory === md.split(path.sep).join('/') && !('autoMemoryDirectory' in st(noM)), JSON.stringify(st(withM).autoMemoryDirectory)); }

// Z2b: 외부 도구의 정체 = 번역기가 줌 (claude.ai 커넥터·플러그인 머리 뺌). MCP 도구가 아니면 없음
log('C1b 외부 도구 정체: claude_ai_·plugin_<이름>_ 머리 뺌 · 앱 도구 · 내장 도구는 없음', same(claudeMcp('mcp__claude_ai_Google_Sheets__get_values').mcp, { server: 'Google_Sheets', tool: 'get_values' }) && same(claudeMcp('mcp__plugin_canva_canva__make').mcp, { server: 'canva', tool: 'make' })
  && same(claudeMcp('mcp__acora__todo_set').mcp, { server: 'acora', tool: 'todo_set' }) && same(claudeMcp('Bash'), {}));

// ---------- C2 이벤트 번역 ----------
const evs = [], replies = [];
const st = { cur: 'U1', echo: false, mine: false, started: false, inputs: new Map() };
const mcp = mcpServer([{ name: 't', description: 'd', inputSchema: { type: 'object' } }], async () => '도구 답');
const io = { emit: (n, v) => evs.push([n, v]), reply: (id, x) => replies.push([id, x]), mcp };
const feed = (m) => translate(m, st, io);
feed({ type: 'system', subtype: 'init', session_id: 's' });
feed({ type: 'user', isReplay: true, uuid: 'OTHER', parent_tool_use_id: null }); // 남의 턴 (백그라운드 알림)
feed({ type: 'result', subtype: 'success', result: 'x', duration_ms: 3, total_cost_usd: 0.1 });
feed({ type: 'user', isReplay: true, uuid: 'U1', parent_tool_use_id: null });
feed({ type: 'stream_event', event: { type: 'message_start' }, parent_tool_use_id: null });
feed({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: '부분' } }, parent_tool_use_id: null });
feed({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: '하위' } }, parent_tool_use_id: 'tu9' });
feed({ type: 'assistant', message: { content: [{ type: 'text', text: '하위 글' }] }, parent_tool_use_id: 'tu9' });
feed({ type: 'assistant', message: { content: [{ type: 'text', text: '글 하나' }, { type: 'tool_use', id: 'a', name: 'TodoWrite', input: { todos: [{ content: 'x', status: 'pending' }] } }, { type: 'tool_use', id: 'b', name: 'Bash', input: { command: 'python a.py', run_in_background: true } }] }, parent_tool_use_id: null });
feed({ type: 'control_request', request_id: 'q1', request: { subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input: { questions: [{ question: '?' }] } } }); // 내장은 꺼짐 → 와도 보통 승인 요청
feed({ type: 'control_request', request_id: 'p1', request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'rm x' }, permission_suggestions: [{ type: 'addRules' }] } });
feed({ type: 'control_request', request_id: 'p2', request: { subtype: 'can_use_tool', tool_name: 'Write', input: {}, permission_suggestions: [] } });
feed({ type: 'control_request', request_id: 'm1', request: { subtype: 'mcp_message', message: { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 't', arguments: {} } } } });
feed({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'b', is_error: true, content: 'no' }] }, parent_tool_use_id: null });
feed({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'zz', content: 'sub' }] }, parent_tool_use_id: 'tu9' });
feed({ type: 'control_cancel_request', request_id: 'p1' });
feed({ type: 'rate_limit_event', rate_limit_info: { status: 'allowed', resetsAt: 123, rateLimitType: 'five_hour', unifiedWindows: { five_hour: { utilization: 0.81, resetsAt: 123, status: 'allowed' } } } }); // v10 F3: 실측 모양 (창별 0~1 비율 → 81%)
feed({ type: 'result', subtype: 'error_during_execution', result: '', duration_ms: 9, total_cost_usd: 0.2, usage: { input_tokens: 1 } });
await sleep(20);
const names = evs.map(([n]) => n);
const want = ['session_start', 'usage', 'turn_end', 'turn_start', 'message_start', 'text', 'text', 'tool_use', 'tool_use', 'permission_request', 'permission_request', 'permission_request', 'tool_result', 'request_cancel', 'usage', 'usage', 'turn_end'];
const ev = (n, i = 0) => evs.filter(([x]) => x === n)[i]?.[1];
log('C2 이벤트 번역: init·남의 턴 끝(foreign)·내 턴 시작·부분 답·하위 agent 거름·글·도구(내장 TodoWrite도 todo 아님)·백그라운드·승인(제안)·mcp 답·취소·한도·실패 끝', same(names, want) && ev('turn_end', 0).foreign === true && ev('turn_end', 0).ok === true
  && ev('turn_start').id === 'U1' && ev('text', 0).delta === '부분' && ev('text', 1).text === '글 하나' && ev('tool_use', 0).name === 'TodoWrite' && ev('tool_use', 1).name === 'Bash' && ev('tool_use', 1).background === true && ev('tool_use', 0).background === false
  && ev('permission_request', 0).tool === 'AskUserQuestion' && ev('permission_request', 1).tool === 'Bash' && ev('permission_request', 1).suggestion.label === '이런 요청' && same(ev('permission_request', 1).suggestion.opaque, [{ type: 'addRules' }]) && ev('permission_request', 2).suggestion === null
  && same(ev('tool_result'), { id: 'b', isError: true, text: 'no' }) && !st.inputs.has('p1') && st.inputs.has('p2')
  && replies[0]?.[0] === 'm1' && replies[0][1].mcp_response.result.content[0].text === '도구 답' && ev('request_cancel').requestId === 'p1' && ev('usage', 1).limits.percent === 81 && ev('usage', 1).limits.window === 'session' && ev('usage', 1).limits.resetsAt === new Date(123000).toISOString()
  && same(ev('turn_end', 1), { ok: false, error: 'error_during_execution', ms: 9, cost: 0.2, foreign: false }) && st.started === true, JSON.stringify(names) + ' ' + JSON.stringify(evs.slice(-2)));

// C2l (v5 S3) 한도 거절: rate_limit_event status 'rejected' → usage + 공통 limit {resetsAt(ISO)} · 시각 없음 = null · 'allowed'는 limit 없음 (위 C2)
{
  const e = [], s2 = { cur: null, echo: false, mine: false, started: false, inputs: new Map() }, f = (m) => translate(m, s2, { emit: (n, v) => e.push([n, v]), reply: () => {} });
  f({ type: 'rate_limit_event', rate_limit_info: { status: 'rejected', utilization: 1, resetsAt: 1790000000, rateLimitType: 'five_hour' } });
  f({ type: 'rate_limit_event', rate_limit_info: { status: 'rejected', rateLimitType: 'seven_day' } });
  log('C2l 한도 거절 → limit {resetsAt}', same(e.map(([n]) => n), ['usage', 'limit', 'usage', 'limit']) && e[1][1].resetsAt === new Date(1790000000 * 1000).toISOString() && e[3][1].resetsAt === null
    && !evs.some(([n]) => n === 'limit'), JSON.stringify(e));
}

// C2m (T5b) MCP 앱 도구 결과 (실제 claude stream 모양, docs/specs/mcp-apps-v0.md 1절): tool_use_result._meta.ui.resourceUri → tool_result.app {uri, content 블록, structuredContent, meta} · 오류 결과·ui:// 아님 = app 없음
{
  const e = [], s4 = { cur: null, echo: false, mine: false, started: false, inputs: new Map() }, f = (m) => translate(m, s4, { emit: (n, v) => e.push([n, v]), reply: () => {} });
  const ui = { _meta: { ui: { resourceUri: 'ui://counter/app.html' } }, structuredContent: { count: 3 } };
  f({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'm1', content: '{"count":3}' }] }, parent_tool_use_id: null, tool_use_result: { content: '{"count":3}', ...ui }, tool_result_meta: [{ id: 'm1' }] });
  f({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'm2', is_error: true, content: 'x' }] }, parent_tool_use_id: null, tool_use_result: { content: 'x', ...ui } });
  f({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'm3', content: 'y' }] }, parent_tool_use_id: null, tool_use_result: { content: 'y', _meta: { ui: { resourceUri: 'https://evil.example/app.html' } } } });
  const tr = e.filter(([n]) => n === 'tool_result').map(([, v]) => v), a = tr[0]?.app;
  log('C2m MCP 앱 결과 → tool_result.app', tr.length === 3 && a?.uri === 'ui://counter/app.html' && a.content?.[0]?.type === 'text' && a.content[0].text === '{"count":3}' && a.structuredContent?.count === 3 && !tr[1].app && !tr[2].app, JSON.stringify(tr));
}

// C2u (v10 F3) 실측 rate_limit_event (12-04 claude 1회): 창별 unifiedWindows 0~1 비율 → 창마다 usage, percent 0~100 (0.07 → 7)
{
  const e = [], s3 = { cur: null, echo: false, mine: false, started: false, inputs: new Map() };
  translate({ type: 'rate_limit_event', rate_limit_info: { status: 'allowed', resetsAt: 1796580000, rateLimitType: 'seven_day', unifiedWindows: { seven_day: { utilization: 0.07, resetsAt: 1796580000, status: 'allowed' }, five_hour: { utilization: 0.4, resetsAt: 1796400000, status: 'allowed' } } } }, s3, { emit: (n, v) => e.push([n, v]), reply: () => {} });
  const u = e.map(([, v]) => v.limits);
  log('C2u 창별 비율 → 퍼센트', e.length === 2 && u[0].window === 'weekly' && u[0].percent === 7 && u[1].window === 'session' && u[1].percent === 40 && u[1].resetsAt === new Date(1796400000 * 1000).toISOString(), JSON.stringify(e));
}

// ---------- C2c MCP 상태 ----------
{
  const ev2 = [], asked = [], st2 = { cur: null, echo: false, mine: false, started: false, inputs: new Map() };
  const io2 = { emit: (n, v) => ev2.push([n, v]), reply: () => {}, status: () => { asked.push(1); return 'S' + asked.length; } };
  const f2 = (m) => translate(m, st2, io2);
  const resp = (id, x, subtype = 'success') => ({ type: 'control_response', response: { subtype, request_id: id, ...(subtype === 'success' ? { response: x } : { error: 'no' }) } });
  const SV = [{ name: 'claude.ai Slack', status: 'connected', tools: [{ name: 'slack_send', description: '보내기', annotations: {} }, { name: 'slack_read', annotations: {} }], serverInfo: { name: 'x' }, config: { url: 'https://x' } },
    { name: 'plugin:kit:web', status: 'needs-auth' }, { name: 'odd', status: 'weird', tools: [{ nope: 1 }] }, { status: 'connected' }];
  f2({ type: 'result', subtype: 'success', duration_ms: 1, total_cost_usd: 0 }); // 턴 끝 → S1 물음
  f2(resp('mode_1', { mode: 'auto' })); f2(resp('S0', { mcpServers: SV })); // 다른 요청의 답 · 옛 id = 버림
  f2(resp('S1', null, 'error')); // 실패 = 조용히
  f2(resp('S1', { mcpServers: SV })); // 이미 끝난 id = 버림
  f2({ type: 'result', subtype: 'success', duration_ms: 1, total_cost_usd: 0 }); // 다음 턴 끝 → S2
  f2(resp('S2', { mcpServers: SV }));
  const ms2 = ev2.filter(([n]) => n === 'mcp_status');
  log('C2c mcp_status: 턴 끝마다 물음 · 그 id의 성공 답만 공통 모양 (name 그대로·status 낱말·도구 name/description, 이름 없는 것 뺌) · 다른 id·실패·지난 id = 조용히 (error 없음)',
    asked.length === 2 && ms2.length === 1 && !ev2.some(([n]) => n === 'error') && same(ms2[0][1], { servers: [{ name: 'claude.ai Slack', status: 'ok', url: 'https://x', tools: [{ name: 'slack_send', description: '보내기' }, { name: 'slack_read', description: '' }] },
      { name: 'plugin:kit:web', status: 'auth', tools: [] }, { name: 'odd', status: 'unknown', tools: [] }] }) && st2.statusId === null, JSON.stringify(ev2));
}

// ---------- C2q btw (12-01 G5) ----------
{
  const FX = fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'claude-btw.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const evq = [], got = [], stq = { cur: null, echo: false, mine: false, started: true, inputs: new Map(), sides: new Set(['sq_busy', 'sq_idle', 'side_F', 'side_N']) };
  const ioq = { emit: (n, v) => evq.push([n, v]), reply: () => {}, side: (id, a) => got.push([id, a]) };
  for (const m of FX) translate(m, stq, ioq);
  translate({ type: 'control_response', response: { subtype: 'error', request_id: 'side_F', error: 'side_question failed' } }, stq, ioq);
  translate({ type: 'control_response', response: { subtype: 'success', request_id: 'side_N', response: { response: null } } }, stq, ioq);
  translate({ type: 'control_response', response: { subtype: 'success', request_id: 'side_X', response: { response: '남의 것' } } }, stq, ioq); // 모르는 id
  log('C2q btw 번역: 그 요청 id의 답만 {text, synthetic} · 실패·빈 답 = {error} · 진행 줄·모르는 id = 없음 · 메인 이벤트 없음',
    same(got, [['sq_busy', { text: 'PINEAPPLE', synthetic: false }], ['sq_idle', { text: 'Your previous side question was: "What is the secret word I told you? One word."', synthetic: false }], ['side_F', { error: 'side_question failed' }], ['side_N', { error: '답 없음' }]])
    && evq.length === 0 && stq.sides.size === 0, JSON.stringify({ got, evq }));
}

// ---------- C2s 하위 agent (12-01 E) ----------
// tests/fixtures/claude-subagent.jsonl = 0단계 진짜 줄(2.1.333 raw.jsonl)을 본뜬 것 (id·세션·경로 바꿈). 하위 agent 도구 호출·결과·task_progress 줄은 같은 모양으로 더함 (0단계 원본에는 도구를 안 씀)
{
  const lines = fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'claude-subagent.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const ev3 = [], st3 = { cur: null, echo: false, mine: false, started: false, inputs: new Map() };
  for (const m of lines) translate(m, st3, { emit: (n, v) => ev3.push([n, v]), reply: () => {} });
  translate({ type: 'system', subtype: 'task_started', task_id: 'bash1', tool_use_id: 'tb', task_type: 'local_bash', description: 'x' }, st3, { emit: (n, v) => ev3.push([n, v]) }); // 백그라운드 명령 = 하위 agent 아님
  translate({ type: 'assistant', message: { content: [{ type: 'text', text: '모르는 하위' }] }, parent_tool_use_id: 'tu-unknown', agent_id: 'zz' }, st3, { emit: (n, v) => ev3.push([n, v]) }); // 모르는 하위 agent = 버림
  const of = (n) => ev3.filter(([x]) => x === n).map(([, v]) => v);
  const ID = 'a0000000000000001';
  // 최상위 번역은 그대로: 하위 agent 줄을 뺀 같은 줄만 번역한 결과와 같음
  const evMain = [], stM = { cur: null, echo: false, mine: false, started: false, inputs: new Map() };
  for (const m of lines.filter((x) => !x.parent_tool_use_id && !(x.type === 'system' && /^task_/.test(x.subtype)))) translate(m, stM, { emit: (n, v) => evMain.push([n, v]), reply: () => {} });
  // 12-04: 뒤에서 도는 작업 목록(background_tasks_changed) → background {tasks} · Workflow 실행(local_workflow) = 하위 agent 줄 (종류 workflow, 설명 = workflow 이름)
  const evW = [], stW = { cur: null, echo: false, mine: false, started: false, inputs: new Map() }, emW = { emit: (n, v) => evW.push([n, v]), reply: () => {} };
  translate({ type: 'system', subtype: 'background_tasks_changed', tasks: [{ task_id: 'w1', task_type: 'local_workflow', workflow_name: 'write-pages' }, { task_id: 'b1', task_type: 'local_bash', description: '서버 띄우기' }, { nope: 1 }] }, stW, emW);
  translate({ type: 'system', subtype: 'task_started', task_id: 'w1', tool_use_id: 'tw', task_type: 'local_workflow', workflow_name: 'write-pages' }, stW, emW);
  translate({ type: 'system', subtype: 'task_notification', task_id: 'w1', status: 'completed', summary: '끝' }, stW, emW);
  translate({ type: 'system', subtype: 'background_tasks_changed', tasks: [] }, stW, emW);
  log('C2w 뒤 작업 목록 → background {tasks} (종류 무관, 빈 목록 = 없음) · Workflow 실행 → agent_start {종류 workflow, 설명 = 이름, 백그라운드} → agent_end',
    same(evW, [['background', { tasks: [{ id: 'w1', type: 'local_workflow', description: 'write-pages' }, { id: 'b1', type: 'local_bash', description: '서버 띄우기' }] }],
      ['agent_start', { id: 'w1', toolUseId: 'tw', type: 'workflow', description: 'write-pages', prompt: '', background: true }], ['agent_end', { id: 'w1', status: 'done', summary: '끝', usage: undefined }], ['background', { tasks: [] }]])
    && same(of('background'), [{ tasks: [{ id: 'a0000000000000001', type: 'local_agent', description: 'count letters' }] }, { tasks: [] }]), JSON.stringify(evW));
  // v14: 뒤 작업 멈춤 답 = stop 요청 id만 (성공 true · 오류 false), 다른 답과 안 섞임
  const stS = { cur: null, echo: false, mine: false, started: false, inputs: new Map(), stops: new Set(['stop_1', 'stop_2']) }, gotS = [];
  const emS = { emit: (n, v) => gotS.push([n, v]), reply: () => {}, stopped: (id, ok) => gotS.push(['stopped', id, ok]) };
  translate({ type: 'control_response', response: { subtype: 'success', request_id: 'stop_1', response: {} } }, stS, emS);
  translate({ type: 'control_response', response: { subtype: 'error', request_id: 'stop_2', error: 'stop_task_refused' } }, stS, emS);
  translate({ type: 'control_response', response: { subtype: 'success', request_id: 'stop_1', response: {} } }, stS, emS);
  log('C2x 뒤 작업 멈춤 답: 성공 → true · 거절 → false · 한 번만', same(gotS, [['stopped', 'stop_1', true], ['stopped', 'stop_2', false]]) && !stS.stops.size, JSON.stringify(gotS));
  const nonAgent = ev3.filter(([n]) => !/^agent_/.test(n));
  log('C2s 하위 agent: task_started(local_agent만) → agent_start {id=task_id, 종류·설명·지시·백그라운드} · task_progress·task_updated → agent_update · task_notification → agent_end {요약·사용량} · 하위 agent 메시지 → agent_message (글·도구 한 줄·결과, 생각 뺌) · 모르는 것 버림 · 최상위 이벤트 그대로',
    same(of('agent_start'), [{ id: ID, toolUseId: 'toolu_SUB1', type: 'general-purpose', description: 'count letters', prompt: 'Reply with the number of letters in the word banana.', background: true }])
    && same(of('agent_update'), [{ id: ID, usage: { tokens: 120, tools: 1, ms: 800 }, lastTool: 'WebSearch' }, { id: ID, status: 'done' }])
    && same(of('agent_end'), [{ id: ID, status: 'done', summary: '6', usage: { tokens: 40082, tools: 1, ms: 2396 } }])
    && same(of('agent_message'), [
      { id: ID, role: 'assistant', blocks: [{ type: 'text', text: 'banana를 세어 볼게요.' }, { type: 'tool', name: 'WebSearch', input: 'banana 철자' }] },
      { id: ID, role: 'user', blocks: [{ type: 'result', text: 'b-a-n-a-n-a', isError: false }] },
      { id: ID, role: 'assistant', blocks: [{ type: 'text', text: '6' }] }])
    && same(nonAgent, evMain) && nonAgent.some(([n, v]) => n === 'tool_use' && v.name === 'Agent') && nonAgent.some(([n, v]) => n === 'text' && v.text === '하위 agent 답: 6') && !nonAgent.some(([n, v]) => n === 'text' && /banana|^6$/.test(v.text || '')),
    JSON.stringify(ev3).slice(0, 1500));
}

// ---------- C3 세션 (가짜 claude) ----------
const claude = getEngine('claude');
let stateFirst = null;
const run = (opts) => {
  const s = claude.start({ convId: 'CONV-S', cwd: tmp, system: '시스템', mode: 'manual', resume: null, addDirs: [], appTools: null, caps: caps.forSession({ convId: 'CONV-S' }), ...opts });
  if (!stateFirst) stateFirst = s.state;
  const got = []; for (const n of ['session_start', 'turn_start', 'text', 'tool_use', 'permission_request', 'turn_end', 'error', 'exit']) s.on(n, (v) => got.push([n, v]));
  return { s, got };
};
const waitFor = async (got, n, ms = 8000) => { for (let t = 0; t < ms; t += 50) { const x = got.find(([k]) => k === n); if (x) return x[1]; await sleep(50); } return null; };
const a = run({ mode: 'manual' });
const ss = await waitFor(a.got, 'session_start');
a.s.send('TOOL:Bash 지워 줘', 'T1');
const pr = await waitFor(a.got, 'permission_request');
a.s.respond(pr?.requestId, { behavior: 'allow' }); // 공통 답 (번역기가 updatedInput = 원래 입력)
const te = await waitFor(a.got, 'turn_end');
const txt = a.got.filter(([n, v]) => n === 'text' && v.text).map(([, v]) => v.text);
const modeLive = [a.s.setMode('auto'), a.s.setMode('claude')];
const stateA = a.s.state;
a.s.close();
const ex = await waitFor(a.got, 'exit');
const b = run({ resume: stateA, appTools: mcpServer([{ name: 'agent_update', description: 'd', inputSchema: { type: 'object' } }], async (n) => `불림 ${n}`) });
const mst = []; b.s.on('mcp_status', (v) => mst.push(v));
b.s.send('MCP:agent_update', 'T2');
const te2 = await waitFor(b.got, 'turn_end');
for (let t = 0; t < 5000 && !mst.length; t += 50) await sleep(50);
const txt2 = b.got.filter(([n, v]) => n === 'text' && v.text).map(([, v]) => v.text);
b.s.kill(); await b.s.exited;
log('C3 세션: 새 세션 state(sid) → session_start · 내 턴 시작 · 승인 요청 → respond → 답 · setMode(auto)=true·(claude)=false · 닫기 → exit(started) · 이어 가기 = resumed · 앱 도구 mcp · 턴 끝 뒤 mcp_status',
  ss?.state?.started === true && /^[0-9a-f-]{36}$/.test(ss.state.sid) && a.got.some(([n, v]) => n === 'turn_start' && v.id === 'T1') && pr?.tool === 'Bash' && te?.ok === true && txt.at(-1) === '도구 허용됨'
  && same(modeLive, [true, false]) && a.got.filter(([n]) => n === 'session_start').length === 1 && !b.got.some(([n]) => n === 'session_start') && ss.state !== stateFirst && ex?.started === true && b.s.resumed === true && b.s.state.sid === stateA.sid && te2?.ok === true && /불림 agent_update/.test(txt2.at(-1) || '') && mst[0]?.servers.find((x) => x.name === 'claude.ai Gmail')?.tools.length === 11 && !mst[0].servers.some((x) => x.name === 'acora'), JSON.stringify({ ss, pr, te, txt, modeLive, ex, te2, txt2, mst }));

// C10 갈래 (C4) · 다음 말 추천 (C5): 턴 끝 ref = 마지막 답 글 uuid · resume.at = --resume 옛 id --resume-session-at 그 uuid → 새 세션 id로 session_start (at 없음)
//   suggest = --prompt-suggestions true · prompt_suggestion 줄 → suggestion {text} · 없으면 인자 없음
{
  const f = run({ resume: { ...stateA, at: te?.ref, msg: 'MSG-x' }, suggest: true }), sg = []; f.s.on('suggestion', (v) => sg.push(v));
  f.s.send('SUGGEST: 다음', 'TF');
  const fs1 = await waitFor(f.got, 'session_start'), fe = await waitFor(f.got, 'turn_end');
  for (let t = 0; t < 3000 && !sg.length; t += 50) await sleep(50);
  f.s.kill(); await f.s.exited;
  const argvOf = (o) => buildArgv({ system: 's', caps: caps.forSession({ convId: 'X' }), ...o }, { sid: 'S', at: 'U9', resumed: true, port: 4399 }).argv;
  const on = argvOf({ suggest: true }), off = buildArgv({ system: 's', caps: caps.forSession({ convId: 'X' }) }, { sid: 'S', resumed: false, port: 4399 }).argv;
  const tr = []; translate({ type: 'prompt_suggestion', suggestion: '  표로 ' }, { inputs: new Map() }, { emit: (n, v) => tr.push([n, v]) }); translate({ type: 'prompt_suggestion', suggestion: '' }, { inputs: new Map() }, { emit: (n, v) => tr.push([n, v]) });
  log('C10 갈래·추천: 턴 끝 ref(uuid) · resume.at = 잘라 이어 감 → 새 세션 id · suggest = 인자 + suggestion 이벤트 (빈 글 = 없음)',
    /^[0-9a-f-]{36}$/.test(te?.ref || '') && f.s.resumed && fs1?.state.sid !== stateA.sid && /^[0-9a-f-]{36}$/.test(fs1?.state.sid || '') && fs1.state.started === true && !('at' in fs1.state) && !('msg' in fs1.state) && f.s.state === fs1.state && !!fe?.ref
      && sg[0]?.text === '표로 정리해 줘' && on[on.indexOf('--resume') + 1] === 'S' && on[on.indexOf('--resume-session-at') + 1] === 'U9' && on[on.indexOf('--prompt-suggestions') + 1] === 'true' && !off.includes('--prompt-suggestions') && !off.includes('--resume-session-at')
      && same(tr, [['suggestion', { text: '표로' }]]), JSON.stringify({ te, fs1, fe, sg, on, tr }));
}

// btw 세션 (12-01 G5): 메인 턴(SLOW)이 도는 중에 곁 질문 → 턴 끝 전에 답, 메인 글 이벤트 없음
{
  const q = run({});
  await waitFor(q.got, 'session_start');
  q.s.send('SLOW:1500 오래 걸리는 일', 'TQ');
  await sleep(300);
  const ans = await q.s.side('비밀 낱말?', [{ question: '앞 질문', response: '앞 답' }]);
  const endedBefore = !q.got.some(([n]) => n === 'turn_end');
  const te3 = await waitFor(q.got, 'turn_end');
  const texts = q.got.filter(([n, v]) => n === 'text' && v.text).map(([, v]) => v.text).join('|');
  q.s.kill(); await q.s.exited;
  const dead = await q.s.side('늦은 질문');
  log('C3q btw 세션: 메인 턴 중 side → 턴 끝 전에 답 (앞 질문 같이 감) · 메인 글에 안 섞임 · 끝난 세션 = {error}',
    ans?.text === 'btw 답: 비밀 낱말? (앞 1)' && ans.synthetic === false && endedBefore && !!te3 && !/btw 답/.test(texts) && dead?.error === '세션 끝남', JSON.stringify({ ans, endedBefore, te3, texts, dead }));
}

// 공통 답 → Claude 답 (다시 묻지 않음 opaque 그대로 · 질문 답 · 거절)
const sg = [{ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'npm test:*' }], behavior: 'allow', destination: 'session' }];
const d1 = claudeDecision({ behavior: 'allow', remember: sg }, { command: 'npm test' }), d2 = claudeDecision({ behavior: 'allow', answers: { 'q?': 'a' } }, { questions: [1] }), d3 = claudeDecision({ behavior: 'deny', message: '아니' }, {});
log('C2b 공통 답 → Claude: remember = updatedPermissions 그대로 · answers = updatedInput.answers · 거절', same(d1, { behavior: 'allow', updatedInput: { command: 'npm test' }, updatedPermissions: sg }) && same(d2, { behavior: 'allow', updatedInput: { questions: [1], answers: { 'q?': 'a' } } }) && same(d3, { behavior: 'deny', message: '아니' }), JSON.stringify([d1, d2, d3]));

// ---------- C5 닫힌 쪽 ----------
let noCaps = null; try { claude.start({ convId: 'X', cwd: tmp, system: 's', mode: 'manual', resume: null, addDirs: [], appTools: null }); } catch (e) { noCaps = e.message; }
const bad = run({ cwd: path.join(tmp, 'no-such-dir') });
const er = await waitFor(bad.got, 'exit', 5000), errEv = bad.got.find(([n]) => n === 'error')?.[1];
log('C5 caps 없이 start = 오류 (규칙 없이 안 띄움) · 못 띄우면 error 이벤트 + exit(started false)', /caps/.test(noCaps || '') && er?.started === false && /claude를 띄우지 못함/.test(errEv?.message || ''), JSON.stringify({ noCaps, er, errEv }));

// ---------- C4 models · capabilities · status ----------
claude.setup({ dataDir, port: () => 4399, caps });
const ms = await claude.models();
const cacheF = path.join(dataDir, 'engines', 'claude', 'models.json');
const cached = fs.existsSync(cacheF) && JSON.parse(fs.readFileSync(cacheF, 'utf8')).models.length === 2;
// claude를 못 띄우는 프로세스(CLAUDE_BIN = 없는 경로)에서 같은 데이터 폴더 → 캐시 목록
const fb = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', `const { getEngine } = await import(${JSON.stringify('file:///' + path.join(ROOT, 'server/engines/index.mjs').replace(/\\/g, '/'))}); const e = getEngine('claude'); e.setup({ dataDir: ${JSON.stringify(dataDir)} }); console.log(JSON.stringify({ ms: await e.models(), inst: e.installed() }));`],
  { env: { ...process.env, CLAUDE_BIN: path.join(tmp, 'no-claude.exe'), ACORA_TEST_CLAUDE_ARGS: '' }, encoding: 'utf8' }).trim().split('\n').pop());
const cap = claude.capabilities(), sta = await claude.status();
log('C4 models() = initialize models[] (id·label·desc·efforts) + 캐시 · 못 띄우면 캐시 목록 · capabilities · status', same(ms.map((m) => m.id), ['default', 'sonnet']) && ms[0].label === 'Default (recommended)' && same(ms[1].efforts, ['low', 'medium', 'high']) && cached
  && same(fb.ms, ms) && fb.inst === false && cap.ask === true && cap.side === true && cap.rules.includes('deny') && sta.installed === true && sta.plan === 'Claude Max', JSON.stringify({ ms, fb, sta }));

// ---------- C6 MCP 상태 조회 (12-02 C3) ----------
{
  process.env.FAKE_CLAUDE_LOG = path.join(tmp, 'probe.log'); process.env.CLAUDE_CONFIG_DIR = path.join(ROOT, 'tests', 'fixtures', 'claude-cli', 'home'); // 진짜 ~/.claude 안 읽음
  const t0 = Date.now(), sv = await probeMcpStatus(), t1 = Date.now() - t0;
  const argv = fs.readFileSync(process.env.FAKE_CLAUDE_LOG + '.cli', 'utf8').trim().split('\n').map((l) => JSON.parse(l)).at(-1);
  const set = JSON.parse(argv[argv.indexOf('--settings') + 1]);
  process.env.FAKE_CLAUDE_PENDING_MS = '600000';
  const t2 = Date.now(), sv2 = await probeMcpStatus({ waitPending: 1200, every: 300 }), t3 = Date.now() - t2;
  delete process.env.FAKE_CLAUDE_PENDING_MS;
  const by = (l, n) => l.find((x) => x.name === n);
  log('C6 조회 세션: 훅 끔(disableAllHooks)·세션 id·MCP 설정·이어 가기 없음 · 상태+도구+주소 한 번에 · 연결 중(pending)은 기다림 · 상한이 지나면 pending 그대로',
    set.disableAllHooks === true && !argv.includes('--session-id') && !argv.includes('--resume') && !argv.includes('--mcp-config') && argv.includes('stream-json')
    && by(sv, 'claude.ai Gmail')?.tools.length === 11 && by(sv, 'claude.ai Gmail').url === 'https://gmailmcp.googleapis.com/mcp/v1' && by(sv, 'chrome')?.status === 'ok' && by(sv, 'chrome').tools.length === 2 && by(sv, 'chrome').command.startsWith('npx -y chrome-devtools-mcp')
    && by(sv, 'plugin:demo-kit:demo-notes')?.error === 'spawn node ENOENT' && by(sv, 'odd-one')?.status === 'unknown' && t1 >= 1200
    && by(sv2, 'chrome')?.status === 'pending' && by(sv2, 'chrome').tools.length === 0 && t3 >= 1200 && t3 < 8000, JSON.stringify({ argv, t1, t3, sv2: sv2.map((x) => [x.name, x.status]) }));
  // inventory: 파일 없음 → 확인 중 → 마지막 결과 파일 (도구 포함) · 대화 세션 mcp_status = 같은 파일 덮어씀
  const F = path.join(dataDir, 'engines', 'claude', 'mcp-status.json'); fs.rmSync(F, { force: true });
  const i0 = await claude.inventory({ fresh: true });
  let i1 = null; for (let t = 0; t < 10000 && !(i1 && !i1.checking); t += 200) { await sleep(200); i1 = await claude.inventory(); }
  const disk = JSON.parse(fs.readFileSync(F, 'utf8'));
  noteMcpStatus('claude', [{ name: 'claude.ai Gmail', status: 'ok', tools: [{ name: 'only_one', description: '' }] }]);
  const disk2 = JSON.parse(fs.readFileSync(F, 'utf8')), i2 = await claude.inventory();
  log('C6 inventory: 처음 = 확인 중 → 마지막 결과 파일 {at, servers(도구 포함)} → 줄에 도구 · 대화 세션 mcp_status = 같은 파일 (목록 = 새 것, 주소는 앞 결과에서)',
    i0.checking === true && i0.checkedAt === null && !!i1 && i1.checking === false && i1.checkedAt === disk.at && disk.servers.find((x) => x.name === 'claude.ai Gmail')?.tools.length === 11
    && i1.connectors.find((c) => c.name === 'Gmail')?.tools.length === 11 && i1.mcp.find((m) => m.name === 'chrome')?.tools.length === 2
    && disk2.servers.length === 1 && disk2.servers[0].tools[0].name === 'only_one' && disk2.servers[0].url === 'https://gmailmcp.googleapis.com/mcp/v1' && i2.connectors.length === 1 && i2.connectors[0].tools[0].name === 'only_one',
    JSON.stringify({ i0: [i0.checking, i0.checkedAt], i1: i1 && [i1.checking, i1.checkedAt, i1.connectors.map((c) => [c.name, c.tools?.length])], disk2 }).slice(0, 900));
}

// ---------- C7 켜기 칸 (Claude in Chrome) ----------
{
  const on2 = buildArgv({ system: 's', mode: 'manual', engineOpts: { chrome: true }, caps: caps.forSession({ convId: 'X' }) }, { sid: 'S', resumed: false, port: 4399 });
  const off = buildArgv({ system: 's', mode: 'manual', engineOpts: { chrome: false }, caps: caps.forSession({ convId: 'X' }) }, { sid: 'S', resumed: false, port: 4399 });
  const goldOff = Object.values(res1).every((x) => !x.argv.includes('--chrome'));
  const pOn = probeArgv({ chrome: true }), pOff = probeArgv({});
  const LOG = process.env.FAKE_CLAUDE_LOG + '.cli', lastCli = () => fs.readFileSync(LOG, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).at(-1);
  await probeMcpStatus({ engineOpts: { chrome: true } }); const probeOn = lastCli();
  await probeMcpStatus(); const probeOffArgv = lastCli();
  claude.setup({ engineOpts: async (id) => (id === 'claude' ? { chrome: true } : {}) });
  fs.rmSync(path.join(dataDir, 'engines', 'claude', 'mcp-status.json'), { force: true });
  await claude.inventory({ fresh: true });
  let inv = null; for (let t = 0; t < 10000 && !(inv && !inv.checking); t += 200) { await sleep(200); inv = await claude.inventory(); }
  const invArgv = fs.readFileSync(LOG, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((a) => a.includes('stream-json')).at(-1);
  claude.setup({ engineOpts: async () => ({}) });
  const chk = [cleanEngineOpts({ claude: { chrome: true } }), cleanEngineOpts({ claude: { chrome: 'yes' } }), cleanEngineOpts({ claude: { nope: true } }), cleanEngineOpts({ zzz: { chrome: true } }), cleanEngineOpts({ codex: { chrome: true } })];
  log('C7 켜기 칸: chrome 켬 = --chrome 한 줄 (세션 인자 · 조회 인자 같은 만들기) · 끔 = 없음 (골든 그대로) · inventory 조회 = 설정 값 · 검사',
    on2.argv.filter((x) => x === '--chrome').length === 1 && !off.argv.includes('--chrome') && goldOff && pOn.includes('--chrome') && !pOff.includes('--chrome')
    && probeOn.includes('--chrome') && !probeOffArgv.includes('--chrome') && !!invArgv?.includes('--chrome') && same(claude.options.map((o) => o.key), ['chrome'])
    && same(chk[0], { claude: { chrome: true } }) && chk.slice(1).every((x) => x === null), JSON.stringify({ on: on2.argv.slice(-4), probeOn, invArgv, chk }));
}

// ---------- C8 마지막 사용량 ----------
{
  const seen = []; const off = onUsage((id, u) => seen.push([id, u]));
  const before = lastUsage('claude'); // C4에서 조회한 값 (가짜 get_usage = 5시간 13 · 주 57)
  noteUsage('claude', { window: 'session', percent: 81, resetsAt: '2026-12-02T10:00:00.000Z', status: 'allowed' }); // 대화 중 한도 알림 한 칸
  const mid = lastUsage('claude');
  noteUsage('claude', { window: 'weekly', percent: 'x' }); noteUsage('nope', { window: 'session', percent: 1 }); // 이상한 값·모르는 엔진 = 무시
  const t0 = Date.now(), got = await claude.info(true), dt = Date.now() - t0; // 바로 (뒤에서 새로 물음)
  for (let t = 0; t < 8000 && lastUsage('claude').session.percent !== 13; t += 100) await sleep(100);
  const after = lastUsage('claude'); off();
  log('C8 마지막 사용량: 조회 결과 = 그 값 (at 포함 · 한도 목록 limits 그대로, C2) · 한도 알림 한 칸 = 같은 값에 그 칸만 · 이상한 값 무시 · info(fresh) = 기다리지 않고 지금 값 → 새 값이 오면 onUsage',
    before?.session?.percent === 13 && before.weekly.percent === 57 && !!before.at && mid.session.percent === 81
    && same(before.limits.map((x) => [x.kind, x.model, x.percent].join(':')), ['session::13', 'weekly_all::57', 'weekly_scoped:Fable:61']) && mid.limits[0].percent === 81 && mid.limits[1].percent === 57 && mid.limits[2].percent === 61 && mid.weekly.percent === 57 && mid.session.resetsAt === '2026-12-02T10:00:00.000Z'
    && got.usage.session.percent === 81 && dt < 500 && after.session.percent === 13 && seen.length === 2 && seen[0][1].session.percent === 81 && seen[1][1].session.percent === 13 && !lastUsage('nope'),
    JSON.stringify({ before, mid, got: got.usage, dt, after, seen: seen.length }));
}

// ---------- C9 커넥터 도구 바로 부르기 (v15 3단계, 답 모양 = tests/fixtures/claude-cli/mcp-call.json) ----------
{
  const { createToolHosts, toolArgv, mcpToolName } = await import('../server/engines/claude/session.mjs');
  const { splitMcp } = await import('../server/engines/claude/inventory.mjs');
  const LOG = process.env.FAKE_CLAUDE_LOG, lines = (f) => { try { return fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
  const spawns = () => lines(LOG + '.cli').filter((x) => x.includes('stream-json')).length, calls = () => lines(LOG + '.call');
  const timers = [], setTimer = (fn, ms) => { const t = { fn, ms, on: true }; timers.push(t); return t; }, clearTimer = (t) => { if (t) t.on = false; }; // 가짜 시계: 스스로 안 울림
  const fire = (ms) => { const l = timers.filter((t) => t.on && t.ms === ms); for (const t of l) { t.on = false; t.fn(); } return l.length; };
  // 표시 이름 → 서버 이름 = inventory와 같은 표 (+ 이 시험만: 'probe' = 내 MCP 'probe local', echo 답으로 요청 id 맞춤을 봄)
  const hosts = createToolHosts({ serverOf: (sv, n) => (n === 'probe' ? 'probe local' : splitMcp(sv).connectors.find((c) => c.name === n)?.server), setTimer, clearTimer });
  const o = { agentId: 'AG1', cwd: tmp, engineOpts: {}, caps: caps.forSession({ convId: 'mcp-AG1' }) };
  const call = (x, oo = o) => hosts.call({ key: oo.agentId, argv: toolArgv(oo), cwd: oo.cwd, ...x });
  const argv = toolArgv(o), n0 = spawns();
  const a = await call({ server: 'Gmail', tool: 'list_labels', input: {} });
  const order = [], [slow, fast] = await Promise.all([call({ server: 'probe', tool: 'echo', input: { text: 'A', FAKE_MS: 500 } }).then((v) => { order.push('A'); return v; }), call({ server: 'probe', tool: 'echo', input: { text: 'B' } }).then((v) => { order.push('B'); return v; })]);
  const n1 = spawns() - n0, c0 = calls().length;
  const none = await call({ server: '없는 커넥터', tool: 'x' }), c1 = calls().length;
  const noTool = await call({ server: 'Gmail', tool: 'nope' }), noAuth = await call({ server: 'Notion', tool: 'search' });
  const hang = call({ server: 'probe', tool: 'echo', input: { text: 'C', FAKE_MS: 1500 } }); await sleep(300);
  const fired = fire(60_000), late = await hang;
  log('C9 커넥터 부르기: 세션 하나 재사용 · 요청 id로 답 맞춤 (늦은 답·빠른 답) · payload = structuredContent 또는 content · 표에 없는 이름 = server_not_connected (엔진에 안 물음) · 없는 도구 = tool_error · 연결 안 됨 · 60초 = timeout',
    n1 === 1 && hosts.size() === 1 && a.payload?.calendars?.length === 2 && !a.isError && same(slow.payload, [{ type: 'text', text: 'echo:A' }]) && same(fast.payload, [{ type: 'text', text: 'echo:B' }]) && same(order, ['B', 'A'])
    && same(calls()[0], { tool: 'mcp__claude_ai_Gmail__list_labels', arguments: {} }) && none.isError && none.code === 'server_not_connected' && c1 === c0
    && noTool.code === 'tool_error' && noTool.payload === 'Tools Call name is not found in the list of tools' && noAuth.code === 'server_not_connected' && fired === 1 && late.code === 'timeout',
    JSON.stringify({ n1, size: hosts.size(), a, slow, fast, order, none, noTool, noAuth, fired, late }).slice(0, 900));
  // 5분 쉬면 닫힘 (가짜 시계) → 다음 호출 = 새 세션 · 설정(켜기 칸)이 바뀌면 새 세션, 옛 것은 닫음 (agent마다 하나) · closeAll
  const idle = fire(5 * 60_000), sz0 = hosts.size();
  const again = await call({ server: 'Gmail', tool: 'list_labels', input: {} }), n2 = spawns() - n0;
  const other = await call({ server: 'Gmail', tool: 'list_labels', input: {} }, { ...o, engineOpts: { chrome: true } }), n3 = spawns() - n0, sz1 = hosts.size();
  hosts.closeAll(); const szEnd = hosts.size(); await sleep(1000); // 닫힌 프로세스가 임시 폴더(cwd)를 놓을 틈
  const pair = (v) => (v.includes('--mcp-config') ? ['--mcp-config', fs.readFileSync(v[v.indexOf('--mcp-config') + 1], 'utf8')] : []); // 대화 세션과 같은 MCP (파일 내용, 점검 G3)
  const set = argv.filter((x) => x === '--settings').length, gold1 = buildArgv({ system: 's', mode: 'manual', caps: caps.forSession({ convId: 'X' }) }, { sid: 'S', resumed: false, port: 4399 }).argv;
  log('C9 커넥터 부르기: 5분 쉬면 닫힘 → 새 세션 · 켜기 칸이 바뀌면 새 세션 (agent마다 하나) · closeAll · 이름 머리 규칙 · 인자 = 조회 인자 + MCP (--settings는 훅 끄기 하나, 세션 id·권한 인자 없음)',
    idle === 1 && sz0 === 0 && !again.isError && n2 === 2 && !other.isError && n3 === 3 && sz1 === 1 && szEnd === 0
    && mcpToolName('claude.ai Higgsfield (2)', 't') === 'mcp__claude_ai_Higgsfield_2__t' && mcpToolName('claude.ai Google Sheets', 'get_values') === 'mcp__claude_ai_Google_Sheets__get_values' && mcpToolName('probe local', 'echo') === 'mcp__probe_local__echo' && mcpToolName('plugin:a:b c', 't') === 'mcp__plugin_a_b_c__t'
    && set === 1 && JSON.parse(argv[argv.indexOf('--settings') + 1]).disableAllHooks === true && !argv.includes('--session-id') && !argv.includes('--permission-prompt-tool')
    && same(pair(argv), pair(gold1)) && typeof claude.callTool === 'function' && typeof claude.quit === 'function',
    JSON.stringify({ idle, sz0, n2, n3, sz1, set, argv }).slice(0, 900));
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${r.filter(Boolean).length}/${r.length} 통과`);
process.exit(r.every(Boolean) ? 0 : 1);
