// 간단히 보기 서버 시험 (server/plansimple.mjs, 12-01 G6). 진짜 엔진은 부르지 않음: 켜진 가짜 엔진(ENGINES, tests/fake-claude.mjs·fake-codex.mjs)이 구조화 출력 호출에 [id] 줄마다 'B:'+앞 8자로 답하고 <LOG>.schema에 한 줄 남김 (AI 횟수 = 두 기록의 합)
// S1 첫 요청 → 노드마다 요약 · AI 1회 · S2 같은 판(자리·화살표만 다름) → 저장된 것, AI 안 부름 · S3 노드 글 바뀜 → 새로 부름
// S4 같은 새 판 동시 2번 → AI 1회 · S5 AI 실패 502 + 한 줄 · 저장 안 함(다시 누르면 다시 부름) · S6 사람 확인 400 · 형식 400 · 앱 요청 403 · 화면 밖(AI 도구·Origin 없음) 403 · S7 저장 파일 = 판 키·요약만 (plan 복사 없음)
// 사용: node tests/plan_simple_api.mjs   (PORT=4315 기본, TEST_DIR로 임시 폴더 지정)
import { spawn } from 'node:child_process';
import { seedStore, fakeEngineEnv } from './seed.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-plan-simple-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
const ME = '@나', LOG = path.join(DIR, 'fake-claude.log'), XLOG = path.join(DIR, 'fake-codex.log');
await seedStore(DIR, { version: 1, people: [{ handle: ME, name: '나' }] });
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: path.join(DIR, 'home'), LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0', FAKE_CLAUDE_LOG: LOG, FAKE_CODEX_LOG: XLOG, ...fakeEngineEnv(ROOT) };
delete env.WORKFLOW_AGENT_MOCK;
let srvLog = '';
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
srv.stderr.on('data', (d) => { srvLog += d; });
const api = async (body, headers = {}) => { const r = await fetch(BASE + '/api/plan/simplify', { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE, ...headers }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
const calls = () => [LOG, XLOG].reduce((n, f) => { try { return n + fs.readFileSync(f + '.schema', 'utf8').split('\n').filter(Boolean).length; } catch { return n; } }, 0); // 앱 AI가 어느 엔진이든
const node = (id, name, text, extra = {}) => ({ id, kind: 'step', name, items: [{ type: 'query', text }], pos: { x: 0, y: 0 }, ...extra });
const plan = (a = '시장', pos = 0) => ({
  nodes: [{ id: 'start', kind: 'start', items: [], pos: { x: 0, y: 0 } }, node('n1', '자료찾기', a, { pos: { x: 300 + pos, y: 0 } }), { id: 'b1', kind: 'branch', name: '충분한가', items: [{ type: 'query', text: '자료 셋 이상' }], pos: { x: 600, y: 0 } },
    node('n2', '표만들기', '정리', { pos: { x: 900, y: 0 } }), node('n3', '보고쓰기', '요약', { pos: { x: 900, y: 200 } })],
  edges: [{ from: ['start', 'out'], to: ['n1', 'in'] }, { from: ['n1', 'out'], to: ['b1', 'in'] }, { from: ['b1', 'yes'], to: ['n2', 'in'] }, { from: ['b1', 'yes'], to: ['n3', 'in'] }, { from: ['b1', 'no'], to: ['n1', 'in'] }] });

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }

  const r1 = await api({ as: ME, plan: plan() }), L = r1.body.labels || {};
  log('S1 첫 요청: 노드마다 요약 · AI 1회', r1.status === 200 && r1.body.cached === false && L.n1 === 'B:자료찾기: 시장' && L.n2 === 'B:표만들기: 정리' && L.b1?.startsWith('B:') && !('start' in L) && Object.keys(L).length === 4 && calls() === 1,
    `${r1.status} ${JSON.stringify(r1.body)} calls=${calls()}`);

  const p2 = plan(); p2.nodes[1].pos = { x: 999, y: 99 }; p2.edges.pop();
  const r2 = await api({ as: ME, plan: p2 });
  log('S2 같은 판(자리·화살표만 다름) → 저장된 것, AI 안 부름', r2.status === 200 && r2.body.cached === true && JSON.stringify(r2.body.labels) === JSON.stringify(L) && calls() === 1, `${JSON.stringify(r2.body)} calls=${calls()}`);

  const r3 = await api({ as: ME, plan: plan('고객') });
  log('S3 노드 글 바뀜 → 새로 부름', r3.status === 200 && r3.body.cached === false && r3.body.labels?.n1 === 'B:자료찾기: 고객' && calls() === 2, `${JSON.stringify(r3.body)} calls=${calls()}`);

  const [a, b] = await Promise.all([api({ as: ME, plan: plan('경쟁') }), api({ as: ME, plan: plan('경쟁') })]);
  log('S4 같은 새 판 동시 2번 → AI 1회', a.status === 200 && b.status === 200 && a.body.labels?.n1 === b.body.labels?.n1 && calls() === 3, `calls=${calls()}`);

  const bad = plan('BRIEFFAIL'), f1 = await api({ as: ME, plan: bad }), c1 = calls(), f2 = await api({ as: ME, plan: bad });
  log('S5 AI 실패 → 502 + 한 줄 · 저장 안 함(다시 부름)', f1.status === 502 && f1.body.error === 'SIMPLIFY_FAILED' && typeof f1.body.reason === 'string' && !f1.body.reason.includes('\n') && f2.status === 502 && calls() === c1 + 1, `${f1.status} ${JSON.stringify(f1.body)} calls=${calls()}`);

  const x1 = await api({ as: '@없음', plan: plan() }), x2 = await api({ as: ME, plan: { nodes: [{ id: 'a b' }] } }), x3 = await api({ as: ME, plan: plan() }, { 'X-Acora-App': 'some.app' }), x4 = await api({ as: ME, plan: plan() }, { 'x-origin-id': 'app-tools' }), c6 = calls();
  log('S6 사람 확인 400 · 형식 400 · 앱 요청 403 · AI 도구 403', x1.status === 400 && x2.status === 400 && x2.body.error === 'INVALID_PLAN' && x3.status === 403 && x4.status === 403 && x4.body.error === 'HUMAN_ONLY' && c6 === calls(), `${x1.status} ${x2.status} ${x3.status} ${x4.status}`);

  // S8 아이콘 고르기 (노드 v2 N2): 노드 글 → 아이콘 이름 하나 (AI 1회) · 빈 노드 400 · AI 실패 502 + 한 줄 · 사람 확인 400 · 앱 요청 403
  const icon = (body, headers = {}) => fetch(BASE + '/api/plan/icon', { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE, ...headers }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));
  const c8 = calls(), i1 = await icon({ as: ME, node: { kind: 'step', name: '메일 보내기', items: [{ type: 'query', text: '고객에게 답장' }] } });
  const i2 = await icon({ as: ME, node: { kind: 'step', items: [{ type: 'query', text: '' }] } }), i3 = await icon({ as: ME, node: { kind: 'step', items: [{ type: 'query', text: 'BRIEFFAIL' }] } });
  const i4 = await icon({ as: '@없음', node: { kind: 'step', items: [{ type: 'query', text: 'x' }] } }), i5 = await icon({ as: ME, node: { kind: 'step', items: [{ type: 'query', text: 'x' }] } }, { 'X-Acora-App': 'some.app' });
  log('S8 아이콘 고르기', i1.status === 200 && i1.body.icon === 'mail' && calls() === c8 + 2 && i2.status === 400 && i3.status === 502 && i3.body.error === 'ICON_FAILED' && !/\n/.test(i3.body.reason || '') && i4.status === 400 && i5.status === 403,
    JSON.stringify([i1, i2.status, i3, i4.status, i5.status]));

  const saved = JSON.parse(fs.readFileSync(path.join(DIR, 'plan-simple.json'), 'utf8')), keys = Object.keys(saved), txt = JSON.stringify(saved);
  log('S7 저장 파일 = 판 키·요약만 (plan 복사 없음, 실패 판 없음)', keys.length === 3 && keys.every((k) => /^[0-9a-f]{40}$/.test(k) && saved[k].labels && saved[k].at) && !txt.includes('"items"') && !txt.includes('BRIEFFAIL') && !txt.includes('자료 셋 이상'), `${keys.length} ${txt.slice(0, 160)}`);
} catch (e) {
  log('예외', false, e.stack);
} finally {
  srv.kill();
  if (results.some((x) => !x)) console.log(srvLog.slice(-2000));
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  process.exitCode = pass === results.length ? 0 : 1;
}
