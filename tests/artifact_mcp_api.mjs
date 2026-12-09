// 아티팩트가 그 agent의 커넥터 부르기 서버 시험 (v15 3단계, docs/specs/next-build-v15.md). 진짜 claude 없음: 가짜 claude (mcp_call 답 = tests/fixtures/claude-cli/mcp-call.json, 커넥터 표 = mcp-status.json) + 가짜 codex
// M1 선언 없음 → not_declared · /raw 도우미: 보기 화면(live)만 mcp:true, 읽기 전용·멤버 = 없음
// M2 선언 = AI 도구 artifact_declare (대화 안, 저장본 x.mcp) → 허용 전 not_granted
// M3 허용 = PATCH {grantMcp:true} 사람만 (AI 머리·Origin 없음 403 · 주인 아님 403) → x.mcpGrant {sig, at} (meta.json)
// M4 허용 뒤 → payload (엔진에 간 도구 이름 = mcp__claude_ai_Gmail__list_labels) · 선언 밖 도구·서버 → not_declared · 사람만·주인만
// M5 선언 바꿈 → 다시 not_granted · 이름은 대조 없이 그대로 저장 → 부를 때 없는 도구 = tool_error(엔진 오류 글) · 없는 서버 = server_not_connected
// M6 선언 형식 오류 = 도구 오류 글 · 빈 서버 목록 = 선언 지움
// M7 Codex agent(callTool 없는 엔진): 도우미에 mcp 없음 → use('mcp') null · 직접 POST → ENGINE_NO_MCP
// M8 페이지 도우미 (문서 속 글을 가짜 부모와 돌려 봄): use()는 다음 차례에 풀림 · 모르는 이름 null · callTool {payload} · 실패 reject {code, retryable} · watchTool 캐시 먼저(storedAt)·간격 줄 때만 다시·멈춤 · server(name).<tool>()
// M9 (12-07) host:<이름> = 붙인 MCP 서버 그대로 (mcp__probe_local__echo) · 없는 host = server_not_connected · 허용 = PATCH {grantMcp: 본 선언의 판} · 옛 판 = 409 MCP_CHANGED
// M10 (12-07) 사용자의 금지 규칙(rules.json deny: 서버 전부 · 도구)·훅 deny에 걸림 = not_granted (needsGrant 없음, 엔진에 안 감) · 다른 꼴 규칙(Bash(...))은 안 걸림 · * 꼴은 함수(mcpRuleHit)로 봄 (rules.json 검사가 * 를 안 받음)
// 사용: node tests/artifact_mcp_api.mjs   (PORT=4315 기본, TEST_DIR로 임시 폴더 지정)
import { spawn } from 'node:child_process';
import osx from '../shared/os.cjs';
import { seedStore, artifactDirOf, fakeEngineEnv } from './seed.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { mcpRuleHit } from '../server/capabilities.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-artifact-mcp-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
await seedStore(DIR, ({ version: 1, people: [{ handle: '@나', name: '나' }, { handle: '@동료', name: '동료' }] }));
const CAPS = path.join(DIR, 'capabilities'); fs.mkdirSync(CAPS, { recursive: true });
fs.writeFileSync(path.join(CAPS, 'mcp.json'), JSON.stringify({ schema: 1, servers: { probe_local: { type: 'http', url: 'https://mcp.example.com/probe' } } })); // Acora에 더한 내 MCP (M9 host:probe_local)
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${ok ? '' : detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, ms = 15000) => { for (let t = 0; t < ms; t += 150) { const v = await fn(); if (v) return v; await sleep(150); } return fn(); };
process.env.ENGINES = 'claude,codex'; // 둘 다 설치된 상태 (agent마다 엔진을 고름)
const CALLS = path.join(DIR, 'claude.log');
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: path.join(DIR, 'home'), LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0', FAKE_CLAUDE_LOG: CALLS,
  CLAUDE_CONFIG_DIR: path.join(ROOT, 'tests', 'fixtures', 'claude-cli', 'home'), ...fakeEngineEnv(ROOT) }; // 진짜 ~/.claude 안 읽음
delete env.AGENT_PERMISSION_MODE; delete env.WORKFLOW_AGENT_MOCK;
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
let srvLog = ''; srv.stderr.on('data', (d) => { srvLog += d; });
const H = { origin: BASE }; // 사람(Acora 화면) 요청
const api = async (method, p, body, headers = H) => {
  const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { text: t }; }
  return { status: r.status, body: j, text: t };
};
const ME = '@나', me = encodeURIComponent(ME), mate = encodeURIComponent('@동료');
const HTML = '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><p id="out">-</p></body></html>';
const callsLog = () => { try { return fs.readFileSync(CALLS + '.call', 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
// 문서 속 도우미 글을 가짜 부모 창과 돌림: sent = 부모가 받은 말 · answer(req, 답) = 부모의 답
const helper = (html) => {
  const src = (html.match(/<script>(\/\* Acora data \*\/[\s\S]*?)<\/script>/) || [])[1]; if (!src) return null;
  const sent = []; let on = null;
  const w = { addEventListener: (_t, fn) => { on = fn; }, setTimeout, setInterval, clearInterval, Promise, Proxy, Object, JSON, Error };
  w.window = w; w.parent = { postMessage: (m) => sent.push(m) };
  vm.runInNewContext(src, w);
  return { w, sent, answer: (req, m) => on({ source: w.parent, data: { acoraData: 1, res: req, ...m } }) };
};

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }
  const A = (await api('POST', '/api/agents', { as: ME, name: '커넥터시험', role: '시험' })).body.agent;
  await api('PUT', `/api/projects/${A.id}/share`, { as: ME, members: ['@동료'] });
  const D = (await api('POST', `/api/projects/${A.id}/dashboards`, { as: ME, kind: 'html', title: '라벨', html: HTML })).body.dashboard;
  const mp = `/api/dashboards/${D.id}/mcp`, call = (b, h) => api('POST', mp, { as: ME, server: 'Gmail', tool: 'list_labels', input: {}, ...b }, h);
  const dash = async () => (await api('GET', `/api/dashboards/${D.id}?as=${me}&meta=1`)).body.dashboard;
  const conv = (await api('POST', '/api/convs', { as: ME, projectId: A.id })).body.conv;
  const say = async (text, re) => { await api('POST', `/api/convs/${conv.id}/messages`, { as: ME, text }); return poll(async () => ((await api('GET', `/api/convs/${conv.id}/messages?as=${me}`)).body.messages || []).filter((m) => m.authorType === 'agent').find((m) => re.test(m.text))); };

  // M1 선언 없음 → not_declared · 도우미 설정
  const m1 = await call();
  const rawLive = (await api('GET', `/api/dashboards/${D.id}/raw?as=${me}&data=live`)).text, rawPlain = (await api('GET', `/api/dashboards/${D.id}/raw?as=${me}`)).text, rawMate = (await api('GET', `/api/dashboards/${D.id}/raw?as=${mate}&data=live`)).text;
  log('M1 선언 없음 = not_declared · 도우미: 보기 화면만 mcp:true (읽기 전용·멤버 = 없음)', m1.status === 403 && m1.body.error === 'not_declared' && rawLive.includes('var C={"live":true,"mcp":true}') && !rawPlain.includes('"mcp"') && !rawMate.includes('"mcp"') && !(await dash()).mcp,
    `${m1.status} ${m1.body.error} ${rawLive.slice(rawLive.indexOf('var C='), rawLive.indexOf('var C=') + 40)}`);

  // M2 선언 (AI 도구, 대화 안) → 허용 전 not_granted
  const r2 = await say(`MCP:artifact_declare MCPID:${D.id} 선언해`, /앱 도구 결과: 선언: /);
  const d2 = await dash(), m2 = await call();
  log('M2 artifact_declare = 저장본 x.mcp · 허용 전 = not_granted', !!r2 && /Gmail \(list_labels\)/.test(r2.text) && JSON.stringify(d2.mcp) === JSON.stringify({ servers: [{ server: 'Gmail', tools: ['list_labels'] }] }) && d2.mcpGranted === false
    && m2.status === 403 && m2.body.error === 'not_granted' && m2.body.needsGrant === true && typeof d2.mcpSig === 'string' && !callsLog().length, `${r2?.text} ${JSON.stringify(d2.mcp)} ${m2.status} ${m2.body.error}`);

  // M3 허용 = 사람만 · 주인만
  const gAI = await api('PATCH', `/api/dashboards/${D.id}`, { as: ME, grantMcp: d2.mcpSig }, { ...H, 'x-agent-id': A.id }), gNoOrigin = await api('PATCH', `/api/dashboards/${D.id}`, { as: ME, grantMcp: d2.mcpSig }, {});
  const gMate = await api('PATCH', `/api/dashboards/${D.id}`, { as: '@동료', grantMcp: d2.mcpSig });
  const still = (await dash()).mcpGranted;
  const g3 = await api('PATCH', `/api/dashboards/${D.id}`, { as: ME, grantMcp: d2.mcpSig }), d3 = await dash();
  const meta = await poll(() => { try { const j = JSON.parse(fs.readFileSync(path.join(artifactDirOf(DIR, D.id), 'meta.json'), 'utf8')); return j.mcpGrant ? j : null; } catch { return null; } }, 5000);
  log('M3 허용 = PATCH grantMcp 사람만 (AI 머리·Origin 없음 403) · 주인만 · 저장본 mcpGrant {sig, at}', gAI.status === 403 && gNoOrigin.status === 403 && gMate.status === 403 && still === false && g3.status === 200 && d3.mcpGranted === true
    && typeof d3.mcpGrant?.sig === 'string' && !!d3.mcpGrant.at && meta?.mcp?.servers?.[0]?.server === 'Gmail' && meta.mcpGrant.sig === d3.mcpGrant.sig, `${gAI.status} ${gNoOrigin.status} ${gMate.status} ${g3.status} ${JSON.stringify(d3.mcpGrant)}`);

  // M4 허용 뒤 → payload · 선언 밖 → not_declared · 사람만·주인만
  const ok4 = await call(), ok4b = await call({ input: { q: 1 } }), log4 = callsLog();
  const out4 = await call({ tool: 'send_message' }), out4b = await call({ server: 'Notion', tool: 'list_labels' });
  const ai4 = await call({}, { ...H, 'x-agent-id': A.id }), no4 = await call({}, {}), mate4 = await call({ as: '@동료' });
  log('M4 허용 뒤 = payload (엔진에 간 이름 mcp__claude_ai_Gmail__list_labels) · 선언 밖 도구·서버 = not_declared · 사람만 · 주인만', ok4.status === 200 && ok4.body.payload?.calendars?.length === 2 && ok4b.status === 200
    && log4.length === 2 && log4[0].tool === 'mcp__claude_ai_Gmail__list_labels' && JSON.stringify(log4[1].arguments) === '{"q":1}' && out4.status === 403 && out4.body.error === 'not_declared' && out4b.body.error === 'not_declared'
    && ai4.status === 403 && no4.status === 403 && mate4.status === 403 && callsLog().length === 2, `${ok4.status} ${JSON.stringify(ok4.body).slice(0, 200)} ${JSON.stringify(log4)} ${out4.body.error} ${ai4.status} ${no4.status} ${mate4.status} ${mate4.body.error}`);

  // M5 선언 바꿈 → 다시 not_granted · 이름 대조 없음: 없는 도구·서버도 그대로 저장, 부를 때 엔진 오류
  const r5 = await say(`MCP:artifact_declare_more MCPID:${D.id} 다시 선언해`, /앱 도구 결과: 선언: .*없는 커넥터/);
  const d5 = await dash(), m5 = await call();
  const old5 = await api('PATCH', `/api/dashboards/${D.id}`, { as: ME, grantMcp: d2.mcpSig }), true5 = await api('PATCH', `/api/dashboards/${D.id}`, { as: ME, grantMcp: true }), still5 = (await dash()).mcpGranted; // 옛 선언의 판 = 409, 허용 안 됨
  const new5 = await api('PATCH', `/api/dashboards/${D.id}`, { as: ME, grantMcp: d5.mcpSig });
  const ok5 = await call(), bad5 = await call({ tool: 'nope' }), none5 = await call({ server: '없는 커넥터', tool: 'x' });
  log('M5 선언 바꿈 = 다시 not_granted · 없는 이름도 그대로 선언 → 없는 도구 = tool_error(엔진 글) · 없는 서버 = server_not_connected', !!r5 && d5.mcp.servers.length === 2 && d5.mcp.servers[1].server === '없는 커넥터' && d5.mcpGranted === false && m5.body.error === 'not_granted' && m5.body.needsGrant === true
    && d5.mcpSig !== d2.mcpSig && old5.status === 409 && old5.body.error === 'MCP_CHANGED' && true5.status === 409 && still5 === false && new5.status === 200 && ok5.status === 200 && bad5.status === 502 && bad5.body.error === 'tool_error' && bad5.body.reason === 'Tools Call name is not found in the list of tools' && none5.status === 409 && none5.body.error === 'server_not_connected',
    `${r5?.text} ${m5.body.error} ${old5.status} ${old5.body.error} ${true5.status} ${still5} ${new5.status} ${ok5.status} ${bad5.status} ${JSON.stringify(bad5.body)} ${none5.status} ${JSON.stringify(none5.body)}`);

  // M6 형식 오류 = 도구 오류 글 (선언 그대로) · 빈 서버 목록 = 선언 지움
  const r6 = await say(`MCP:artifact_declare_bad MCPID:${D.id} 틀린 선언`, /앱 도구 결과: .*mcp 형식 오류/), keep6 = (await dash()).mcp?.servers.length;
  const r6b = await say(`MCP:artifact_declare_none MCPID:${D.id} 선언 지워`, /앱 도구 결과: 선언 지움/), d6 = await dash(), m6 = await call();
  log('M6 형식 오류 = 도구 오류 글 · 빈 목록 = 선언 지움 → not_declared', !!r6 && keep6 === 2 && !!r6b && !d6.mcp && m6.body.error === 'not_declared', `${r6?.text} ${keep6} ${r6b?.text} ${m6.body.error}`);

  // M7 Codex agent (callTool 없는 엔진)
  const B = (await api('POST', '/api/agents', { as: ME, name: '코덱스시험', role: '시험' })).body.agent;
  const ai7 = await api('PUT', `/api/agents/${B.id}/ai`, { as: ME, engine: 'codex' });
  const X = (await api('POST', `/api/projects/${B.id}/dashboards`, { as: ME, kind: 'html', title: '코덱스', html: HTML })).body.dashboard;
  const raw7 = (await api('GET', `/api/dashboards/${X.id}/raw?as=${me}&data=live`)).text, h7 = helper(raw7), use7 = await h7.w.claude.use('mcp');
  const m7 = await api('POST', `/api/dashboards/${X.id}/mcp`, { as: ME, server: 'Gmail', tool: 'list_labels', input: {} });
  log('M7 Codex agent: 도우미 use("mcp") = null (보낸 말 없음) · 직접 POST = ENGINE_NO_MCP', ai7.status === 200 && raw7.includes('var C={"live":true}') && use7 === null && !h7.sent.length && m7.status === 400 && m7.body.error === 'ENGINE_NO_MCP', `${ai7.status} ${use7} ${m7.status} ${m7.body.error}`);

  // M8 페이지 도우미 (Claude 모양)
  const h = helper(rawLive), ro = helper(rawPlain);
  let early = 'none'; const pu = h.w.claude.use('mcp').then((v) => { early = v; return v; }); const first = early; // 첫 실행 안에서는 안 풀림
  const M = await pu, again = await h.w.claude.use('mcp'), other = await h.w.claude.use('db'), roUse = await ro.w.claude.use('mcp');
  const p1 = M.callTool('Gmail', 'list_labels', { a: 1 }); const q1 = h.sent.at(-1); h.answer(q1.req, { value: { payload: { n: 1 }, storedAt: 5 } });
  const v1 = await p1;
  const p2 = M.callTool('Gmail', 'nope', {}); h.answer(h.sent.at(-1).req, { error: '없는 도구', code: 'tool_error', retryable: false });
  const e2 = await p2.then(() => null, (e) => e);
  const p3 = M.callTool('Gmail', 'x', {}); h.answer(h.sent.at(-1).req, { error: '시간 초과', code: 'timeout', retryable: true }); const e3 = await p3.then(() => null, (e) => e);
  const evs = [], stop = M.watchTool('Gmail', 'list_labels', {}, (e) => evs.push(e), { refetchInterval: 60 }); const w1 = h.sent.at(-1);
  h.answer(w1.req, { value: { payload: { n: 2 }, storedAt: 7 } }); await sleep(100);
  const w2 = h.sent.at(-1); h.answer(w2.req, { error: '끊김', code: 'server_not_connected' }); await sleep(20);
  stop(); const nStop = h.sent.length; await sleep(150); const stopped = h.sent.length === nStop; // 멈춘 뒤에는 다시 안 부름
  const evs2 = [], n0 = h.sent.length; M.watchTool('Gmail', 'list_labels', {}, (e) => evs2.push(e)); await sleep(150); const once = h.sent.length - n0; // 간격을 안 주면 한 번만
  const sv = await M.server('Gmail'), p5 = sv.list_labels({ b: 2 }); const q5 = h.sent.at(-1); h.answer(q5.req, { value: { payload: [1, 2] } }); const v5 = await p5;
  log('M8 도우미: use()는 다음 차례 · 같은 것 · 모르는 이름·읽기 전용 = null · callTool {payload} · 실패 reject {code, retryable} · watchTool data(cache.storedAt)·간격 때만 다시(fresh)·error·멈춤 · server().<tool>() = payload',
    first === 'none' && !!M && again === M && other === null && roUse === null && Object.isFrozen(M)
    && q1.acoraData === 1 && q1.op === 'mcp' && q1.server === 'Gmail' && q1.tool === 'list_labels' && q1.input.a === 1 && q1.watch === undefined && JSON.stringify(v1) === '{"payload":{"n":1}}'
    && e2?.code === 'tool_error' && e2.retryable === false && e2.message === '없는 도구' && e3?.code === 'timeout' && e3.retryable === true
    && w1.watch === 'cache' && w2.watch === 'fresh' && w2.req !== w1.req && evs[0]?.type === 'data' && evs[0].result.payload.n === 2 && evs[0].cache.storedAt === 7 && evs[1]?.type === 'error' && evs[1].error.code === 'server_not_connected'
    && stopped && once === 1 && q5.tool === 'list_labels' && q5.input.b === 2 && JSON.stringify(v5) === '[1,2]',
    JSON.stringify({ first, other, roUse, q1, v1, e2: e2 && [e2.code, e2.retryable, e2.message], w1, w2, evs: evs.map((e) => e.type), stopped, once, q5, v5 }));

  // M9 (12-07) host:<이름> = 붙인 MCP 서버 그 이름 그대로 · 없는 host = server_not_connected
  const r9 = await say(`MCP:artifact_declare_host MCPID:${D.id} host 선언`, /앱 도구 결과: 선언: .*host:probe_local/), d9 = await dash();
  const g9 = await api('PATCH', `/api/dashboards/${D.id}`, { as: ME, grantMcp: d9.mcpSig }), n9 = callsLog().length;
  const host9 = await call({ server: 'host:probe_local', tool: 'echo', input: { text: 'hi' } }), log9 = callsLog().slice(n9);
  const none9 = await call({ server: 'host:없는것', tool: 'x' }), conn9 = await call({ server: 'host:claude.ai Gmail', tool: 'list_labels' }); // 계정 커넥터는 host:로 안 불림 (선언 밖)
  log('M9 host:probe_local = mcp__probe_local__echo 부름 · 없는 host = server_not_connected', !!r9 && g9.status === 200 && host9.status === 200 && JSON.stringify(host9.body.payload).includes('echo:hi') && log9.length === 1 && log9[0].tool === 'mcp__probe_local__echo'
    && none9.status === 409 && none9.body.error === 'server_not_connected' && conn9.body.error === 'not_declared' && callsLog().length === n9 + 1, `${r9?.text} ${g9.status} ${host9.status} ${JSON.stringify(host9.body).slice(0, 200)} ${JSON.stringify(log9)} ${none9.status} ${none9.body.error} ${conn9.body.error}`);

  // M10 (12-07) 사용자의 금지 규칙·훅 = 아티팩트 호출에도. 허용된 선언이어도 not_granted (needsGrant 없음 = 허용 띠 안 뜸), 엔진에 안 감
  const rules = (deny) => fs.writeFileSync(path.join(CAPS, 'rules.json'), JSON.stringify({ schema: 1, mode: 'claude', allow: [], ask: [], deny }));
  const hooks = (items) => fs.writeFileSync(path.join(CAPS, 'hooks.json'), JSON.stringify({ schema: 1, items }));
  const host = () => call({ server: 'host:probe_local', tool: 'echo', input: { text: 'hi' } }), gmail = (tool) => call({ tool }), no = (x) => x.status === 403 && x.body.error === 'not_granted' && !('needsGrant' in x.body);
  const n10 = callsLog().length;
  rules(['mcp__probe_local']); const a10 = await host(), a10g = await gmail('list_labels'); // 서버 전부
  rules(['mcp__claude_ai_Gmail__list_labels']); const b10 = await gmail('list_labels'), b10o = await gmail('search_threads'), b10h = await host(); // 도구 하나
  const N = 'mcp__claude_ai_Gmail__list_labels', c10 = mcpRuleHit('mcp__claude_ai_Gmail__*', N) && mcpRuleHit('mcp__claude_ai_*', N) && mcpRuleHit('mcp__claude_ai_Gmail', N) && mcpRuleHit(N, N) // * 꼴 · 서버 전부 · 도구
    && !mcpRuleHit('mcp__claude_ai_Gmai', N) && !mcpRuleHit('mcp__claude_ai_Gmail__list', N) && !mcpRuleHit('mcp__probe_*', N) && !mcpRuleHit('Bash(*)', N) && !mcpRuleHit('*', N);
  rules(['Bash(mcp__probe_local*)', 'Read']); const d10 = await host(); // 다른 꼴 = 안 걸림
  rules([]); hooks([{ event: 'PreToolUse', matcher: 'mcp__probe_local__.*', decision: 'deny', reason: '시험' }, { event: 'PreToolUse', matcher: 'mcp__claude_ai_Gmail__.*', decision: 'ask' }]); const e10 = await host(), e10g = await gmail('list_labels'); // 훅 deny만 (ask는 안 막음)
  hooks([]); const f10 = await host();
  log('M10 금지 규칙(서버 전부 · 도구 · 함수의 * 꼴)·훅 deny = not_granted (needsGrant 없음) · 안 걸린 것은 그대로 부름', no(a10) && a10g.status === 200 && no(b10) && b10o.status === 502 && b10h.status === 200 && c10 && d10.status === 200
    && no(e10) && e10g.status === 200 && f10.status === 200 && callsLog().length === n10 + 6,
    JSON.stringify({ a10: [a10.status, a10.body], a10g: a10g.status, b10: [b10.status, b10.body.error], b10o: b10o.status, b10h: b10h.status, c10, d10: d10.status, e10: [e10.status, e10.body], e10g: e10g.status, f10: f10.status, n: callsLog().length - n10 }));
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  osx.killTree(srv, { wait: true });
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
