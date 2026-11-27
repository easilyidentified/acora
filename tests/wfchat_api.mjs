// Workflow 대화 기록 서버 시험 (Claude 안 씀: WORKFLOW_AGENT_MOCK=1 가짜 답). 기록 유지 · 답 · 가짜 초안 검사(baseAt) · 잘못된 id 400 · 주인만 · 지우기 · 최대 개수 · 다른 출처 거부 · Workflow 지우면 대화 파일 지움
// claude 없음 503·초안 재시도·답 중 삭제는 가짜 모드 서버로 재현 불가 → 맨 앞 U 묶음(server/wfchat.mjs 단위 확인, callModel·claudeReady 주입)으로 검증
// 사용: node tests/wfchat_api.mjs   (PORT=4315 기본, 빈 저장소 + 시험용 사람 @지훈. TEST_DIR로 임시 폴더 지정). 먼저 server.mjs에 wfchat 연결 (docs/specs/wf-chat.md)
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { validateWorkflow } from '../shared/workflow.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200) throw new Error('실서버 포트 금지');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-wfchat-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, 'store.json'), JSON.stringify({ version: 1, people: [{ handle: '@나', name: '나' }, { handle: '@지훈', name: '지훈' }] }));
const CAP = 10;
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- U: server/wfchat.mjs 단위 확인 (서버 없음, 가짜 callModel 주입) ----------
// U1 초안이 검사에서 2번 떨어짐 → draftError, 2번째 프롬프트에 이유 · U2 JSON 아님 → 다시 → 초안 + baseAt · U3 호출 실패 502
// U4 답 기다리는 동안 Workflow 지움 → 404, 대화 파일 안 만듦 · U5 답 기다리는 동안 프로젝트 지움 → 초안 다시 검사해 draftError · U6 claude 없음 503, 파일 없음
// WFCHAT_UNIT_ONLY=1이면 단위 확인만 하고 끝 (서버·포트 안 씀)
{
  const { createWfChat } = await import('../server/wfchat.mjs');
  const UDIR = fs.mkdtempSync(path.join(os.tmpdir(), 'acora-wfchat-unit-'));
  const SAVED_AT = '2026-11-22T01:02:03.000Z';
  const store = { people: [{ handle: '@나' }], agents: [{ id: 'AG-1', owner: '@나', name: '직원' }],
    workflows: [{ id: 'WF-u', owner: '@나', name: '단위', updatedAt: SAVED_AT, flow: { nodes: [{ id: 'go', type: 'trigger.manual', config: {} }], edges: [] } }] };
  const good = { nodes: [{ id: 'go', type: 'trigger.manual' }, { id: 'a', type: 'agent', config: { projectId: 'AG-1', prompt: 'x' } }], edges: [{ from: ['go', 'out'], to: ['a', 'in'] }] };
  const bad = { nodes: [{ id: 'go', type: 'trigger.manual' }, { id: 'a', type: 'agent', config: { projectId: 'AG-남', prompt: 'x' } }], edges: [{ from: ['go', 'out'], to: ['a', 'in'] }] };
  let script = [], prompts = [], gate = null;
  const callModel = async ({ prompt }) => { prompts.push(prompt); if (gate) await gate; const s = script.shift(); return typeof s === 'string' ? { ok: true, output: s } : s; };
  let ready = true;
  const chat = createWfChat({ dataDir: UDIR, loadDomainStore: async () => JSON.parse(JSON.stringify(store)), callModel, mock: () => false, claudeReady: () => ready });
  const post = async (text) => {
    let out = null; const req = { method: 'POST' }, url = new URL('http://x/api/workflows/WF-u/chat');
    try { await chat.route(req, null, url, { readJsonBody: async () => ({ as: '@나', text }), sendJson: (_r, status, body) => { out = { status, body }; } }); }
    catch (e) { out = { status: e.statusCode, body: { ok: false, error: e.message, reason: e.reason } }; }
    return out;
  };
  const chatFile = path.join(UDIR, 'wfchat', 'WF-u.json');
  const msgs = () => { try { return JSON.parse(fs.readFileSync(chatFile, 'utf8')).messages; } catch { return null; } };
  const reset = () => { script = []; prompts = []; gate = null; };

  reset(); script = [JSON.stringify({ reply: '고쳤어요', flow: bad }), JSON.stringify({ reply: '또 고쳤어요', flow: bad })];
  const u1 = await post('직원 바꿔');
  log('U1 초안 검사 2번 실패 → draftError', u1.status === 200 && prompts.length === 2 && /검사에서 떨어짐/.test(prompts[1]) && /내 agent가 아님/.test(u1.body.message.draftError || '')
    && !u1.body.message.draft && !('baseAt' in u1.body.message) && u1.body.message.text === '또 고쳤어요', `${u1.status} 호출 ${prompts.length} · ${u1.body.message?.draftError}`);

  reset(); script = ['그냥 글', JSON.stringify({ reply: '됐어요', flow: good })];
  const u2 = await post('agent 붙여');
  log('U2 형식 실패 → 다시 → 초안 + baseAt', u2.status === 200 && prompts.length === 2 && /형식에서 떨어짐/.test(prompts[1]) && u2.body.message.draft?.nodes.length === 2 && u2.body.message.baseAt === SAVED_AT,
    `${u2.status} baseAt ${u2.body.message?.baseAt}`);

  reset(); script = [{ ok: false, error: 'boom' }];
  const u3 = await post('실패해 봐');
  const m3 = msgs();
  log('U3 호출 실패 502 + error 말 저장', u3.status === 502 && u3.body.error === 'CHAT_FAILED' && u3.body.message.error === true && m3.at(-1).error === true && m3.at(-2).text === '실패해 봐', `${u3.status}`);

  reset(); let open; gate = new Promise((r) => { open = r; }); script = [JSON.stringify({ reply: 'x', flow: good })];
  const p4 = post('지우는 중에');
  await sleep(30);
  store.workflows = []; await chat.drop('WF-u'); open();
  const u4 = await p4;
  log('U4 답 기다리는 중 Workflow 지움 → 404, 파일 없음', u4.status === 404 && u4.body.error === 'WORKFLOW_NOT_FOUND' && /지워졌어요/.test(u4.body.reason || '') && !fs.existsSync(chatFile), `${u4.status} ${u4.body.reason} · 파일 ${fs.existsSync(chatFile)}`);

  store.workflows = [{ id: 'WF-u', owner: '@나', name: '단위', updatedAt: SAVED_AT, flow: { nodes: [{ id: 'go', type: 'trigger.manual', config: {} }], edges: [] } }];
  reset(); gate = new Promise((r) => { open = r; }); script = [JSON.stringify({ reply: '붙였어요', flow: good })];
  const p5 = post('프로젝트 지우는 중에');
  await sleep(30);
  const agentsBefore = store.agents; store.agents = []; open();
  const u5 = await p5; store.agents = agentsBefore;
  log('U5 답 기다리는 중 프로젝트 지움 → 다시 검사해 draftError', u5.status === 200 && !u5.body.message.draft && /내 agent가 아님/.test(u5.body.message.draftError || ''), `${u5.status} ${u5.body.message?.draftError}`);

  await chat.drop('WF-u'); ready = false; reset();
  const u6 = await post('연결 없음');
  log('U6 claude 없음 503, 파일 없음', u6.status === 503 && u6.body.error === 'CLAUDE_UNAVAILABLE' && prompts.length === 0 && !fs.existsSync(chatFile), `${u6.status}`);

  fs.rmSync(UDIR, { recursive: true, force: true });
  if (process.env.WFCHAT_UNIT_ONLY === '1') { const pass = results.filter(Boolean).length; console.log(`\n${pass}/${results.length} 통과`); process.exit(pass === results.length ? 0 : 1); }
}
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR,
  LLM_PREWARM: '0', CLAUDE_BIN: path.join(DIR, 'no-claude.exe'), APP_AUTO_EXIT_MS: '0', WORKFLOW_AGENT_MOCK: '1', WFCHAT_MAX: String(CAP) } });
let srvLog = ''; srv.stderr.on('data', (d) => { srvLog += d; });
const api = async (method, p, body) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { text: t }; } return { status: r.status, body: j }; };
const ME = '@나', OTHER = '@지훈', q = (as) => `?as=${encodeURIComponent(as)}`;

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/canvases')).ok) break; } catch {} await sleep(250); }
  const W = (await api('POST', '/api/workflows', { as: ME, name: '대화 시험', flow: { nodes: [{ id: 'go', type: 'trigger.manual' }], edges: [] } })).body.workflow;
  const chat = `/api/workflows/${W.id}/chat`;

  // C1 처음은 빈 기록, 보내면 사용자 말 + AI 답(가짜) 저장, 다시 읽어도 남음 (파일 wfchat/<id>.json)
  const g0 = await api('GET', chat + q(ME));
  const p1 = await api('POST', chat, { as: ME, text: '실패하면 알려 줘' });
  const g1 = await api('GET', chat + q(ME));
  const disk = JSON.parse(fs.readFileSync(path.join(DIR, 'wfchat', `${W.id}.json`), 'utf8'));
  const m = p1.body.message;
  log('C1 보내기·기록 유지', g0.status === 200 && g0.body.messages.length === 0 && p1.status === 200 && m.role === 'assistant' && /\[가짜 답\]/.test(m.text) && m.mock === true && !!m.at
    && g1.body.messages.length === 2 && g1.body.messages[0].role === 'user' && g1.body.messages[0].text === '실패하면 알려 줘' && g1.body.messages[1].id === m.id
    && disk.workflowId === W.id && disk.messages.length === 2, `${p1.status} 기록 ${g1.body.messages?.length}`);

  // C2 가짜 초안: 지금 연결도 + 알림 노드, 같은 검사 통과, 저장된 Workflow는 그대로 (적용은 화면이 PUT)
  const v = m.draft && validateWorkflow(m.draft);
  const w1 = (await api('GET', `/api/workflows/${W.id}${q(ME)}`)).body.workflow;
  const put = m.draft && await api('PUT', `/api/workflows/${W.id}`, { as: ME, flow: m.draft });
  log('C2 가짜 초안 검사·적용', !!v?.ok && m.baseAt === W.updatedAt && m.draft.nodes.map((n) => n.id).join() === 'go,note1' && m.draft.edges.length === 1 && w1.flow.nodes.length === 1
    && put?.status === 200 && put.body.workflow.flow.nodes.length === 2, `${m.draft?.nodes.map((n) => n.id)} · baseAt ${m.baseAt} · 적용 ${put?.status}`);

  // C3 잘못된 요청: 잘못된 id 400 · 빈 말 400 · 너무 긴 말 400 · 없는 Workflow 404 · 남의 Workflow 403 · 다른 출처 403
  const r = await Promise.all([api('GET', `/api/workflows/WF.bad/chat${q(ME)}`), api('POST', chat, { as: ME, text: '  ' }), api('POST', chat, { as: ME, text: 'x'.repeat(2001) }),
    api('GET', `/api/workflows/WF-none/chat${q(ME)}`), api('GET', chat + q(OTHER)), api('POST', chat, { as: OTHER, text: 'h' })]);
  const xo = await fetch(BASE + chat, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://evil.example' }, body: JSON.stringify({ as: ME, text: 'x' }) });
  const want = [[400, 'INVALID_ID'], [400, 'INVALID_TEXT'], [400, 'INVALID_TEXT'], [404, 'WORKFLOW_NOT_FOUND'], [403, 'NOT_OWNER'], [403, 'NOT_OWNER']];
  log('C3 잘못된 요청', r.every((x, i) => x.status === want[i][0] && x.body.error === want[i][1] && typeof x.body.reason === 'string') && xo.status === 403
    && (await api('GET', chat + q(ME))).body.messages.length === 2, r.map((x) => x.status).join(',') + ` · 출처 ${xo.status} · ${r[1].body.reason}`);

  // C4 최대 개수: WFCHAT_MAX=10 → 6번 더 보내면(합 16) 오래된 것부터 지워 10개
  for (let i = 0; i < 6; i++) await api('POST', chat, { as: ME, text: `말${i}` });
  const g4 = (await api('GET', chat + q(ME))).body.messages;
  log('C4 최대 개수', g4.length === CAP && g4[0].text === '말1' && g4.at(-2).text === '말5', `${g4.length}개 · 첫 ${g4[0]?.text}`);

  // C5 지우기: 기록 비움, 다른 Workflow 기록은 영향 없음
  const W2 = (await api('POST', '/api/workflows', { as: ME, name: '빈 것' })).body.workflow;
  const p5 = await api('POST', `/api/workflows/${W2.id}/chat`, { as: ME, text: '처음부터' });
  const del = await api('DELETE', chat + q(ME));
  const g5 = (await api('GET', chat + q(ME))).body.messages, g5b = (await api('GET', `/api/workflows/${W2.id}/chat${q(ME)}`)).body.messages;
  log('C5 지우기', del.status === 200 && g5.length === 0 && g5b.length === 2 && p5.body.message.draft?.nodes.map((n) => n.id).join() === 'go,note1', `${del.status} · ${g5.length}/${g5b.length}`);

  // C6 Workflow 지우면 대화 파일도 지움 (server.mjs: createWorkflows({..., onDelete: (id) => wfchat?.drop(id)}))
  const f6 = path.join(DIR, 'wfchat', `${W2.id}.json`), had6 = fs.existsSync(f6);
  const d6 = await api('DELETE', `/api/workflows/${W2.id}${q(ME)}`);
  log('C6 Workflow 지우기 → 대화 파일 지움', had6 && d6.status === 200 && !fs.existsSync(f6) && (await api('GET', `/api/workflows/${W2.id}/chat${q(ME)}`)).status === 404, `${d6.status} · 파일 ${had6}→${fs.existsSync(f6)}`);
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  try { execSync(`taskkill /pid ${srv.pid} /T /F`, { stdio: 'ignore' }); } catch {}
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
