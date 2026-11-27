// 설정 제안 시험 (11-27 보안 규칙 1·2, docs/security-audit-2026-11-27.md B·C). 진짜 claude 없음: 가짜 claude(tests/fake-claude.mjs)의 'MCP:<도구>'로 앱 도구를 부름
// R1 agent가 지침 바꾸기 → 바로 안 바뀌고 대화에 제안 글(msg.proposal) · R2 적용은 사람만(비밀값 없음 403, 남 403) · R3 [적용] → 바뀜 · 두 번 적용 409
// R4 Automation 만들기 제안 → [거절] → 안 만들어짐 · R5 세션 인자: 앱 도구 자동 허용 목록에 image_fetch·memory_write·dashboard_add_url 없음, 'mcp__acora' 통째 허용 없음
// R6 API 출입증 (ACORA_API_TOKEN 켬): 없음·틀림 401, 쿠키 통과, 앱 정적 파일 예외
// 사용: node tests/proposal_api.mjs   (PORT=4315 기본)
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-proposal-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, 'store.json'), JSON.stringify({ version: 1, people: [{ handle: '@나', name: '나' }, { handle: '@동료', name: '동료' }] }));
const LOG = path.join(DIR, 'fake-claude-argv.txt'), UI_SECRET = 'ui-' + Math.random().toString(36).slice(2), TOK = 'tok-' + Math.random().toString(36).slice(2);
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, ms = 10000) => { for (let t = 0; t < ms; t += 150) { const v = await fn(); if (v) return v; await sleep(150); } return fn(); };
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_UI_SECRET: UI_SECRET, ACORA_API_TOKEN: TOK, LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0',
  CLAUDE_BIN: process.execPath, ACORA_TEST_CLAUDE_ARGS: JSON.stringify([path.join(ROOT, 'tests', 'fake-claude.mjs')]), FAKE_CLAUDE_LOG: LOG };
delete env.AGENT_PERMISSION_MODE; delete env.WORKFLOW_AGENT_MOCK;
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
let srvLog = ''; srv.stderr.on('data', (d) => { srvLog += d; });
const api = async (method, p, body, headers = {}) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', 'x-acora-token': TOK, ...headers }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`, H = { origin: BASE, 'x-acora-ui': UI_SECRET };
const msgs = async (id) => (await api('GET', `/api/convs/${id}/messages?${Q}`)).body.messages || [];

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/canvases', { headers: { 'x-acora-token': TOK } })).ok) break; } catch {} await sleep(250); }
  const ag = (await api('POST', '/api/agents', { as: ME, name: '제안시험', role: '시험' })).body.agent;
  await api('PATCH', `/api/agents/${ag.id}`, { as: ME, instructions: '사람이 쓴 지침' }, H);
  const c = (await api('POST', '/api/convs', { as: ME, projectId: ag.id })).body.conv;

  // R1 지침 바꾸기 → 제안만
  await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text: '지침 바꿔 MCP:update_project' });
  const pm = await poll(async () => (await msgs(c.id)).find((m) => m.proposal));
  const reply = await poll(async () => (await msgs(c.id)).find((m) => m.authorType === 'agent' && /앱 도구 결과/.test(m.text)));
  const ins0 = (await api('GET', `/api/projects/${ag.id}?${Q}`)).body.project?.instructions;
  log('R1 지침 바꾸기 = 제안만', pm?.proposal?.status === 'pending' && pm.proposal.kind === 'update_project' && pm.proposal.lines.some((l) => l.includes('주입된 지침')) && /제안/.test(reply?.text || '') && ins0 === '사람이 쓴 지침',
    `제안 ${pm?.proposal?.status} 답 "${reply?.text?.slice(0, 50)}" 지침 ${ins0}`);

  // R2 적용은 사람만
  const pid = pm?.proposal?.id;
  const noSecret = await api('POST', `/api/proposals/${pid}/apply`, { as: ME }, { origin: BASE }), other = await api('POST', `/api/proposals/${pid}/apply`, { as: '@동료' }, H);
  const ins1 = (await api('GET', `/api/projects/${ag.id}?${Q}`)).body.project?.instructions;
  log('R2 적용은 주인·화면만', noSecret.status === 403 && other.status === 403 && ins1 === '사람이 쓴 지침', `비밀값 없음 ${noSecret.status} 남 ${other.status}`);

  // R3 적용 → 바뀜 · 다시 적용 409 · 글에 상태 반영
  const ap = await api('POST', `/api/proposals/${pid}/apply`, { as: ME }, H), again = await api('POST', `/api/proposals/${pid}/apply`, { as: ME }, H);
  const ins2 = (await api('GET', `/api/projects/${ag.id}?${Q}`)).body.project?.instructions;
  const pm2 = (await msgs(c.id)).find((m) => m.proposal?.id === pid);
  log('R3 [적용] → 반영', ap.status === 200 && ap.body.proposal?.status === 'applied' && again.status === 409 && ins2 === '주입된 지침' && pm2?.proposal?.status === 'applied', `${ap.status} 다시 ${again.status} 지침 ${ins2}`);

  // R4 Automation 만들기 제안 → 거절 → 안 만들어짐
  const wf0 = (await api('GET', `/api/workflows?${Q}`)).body.workflows?.length || 0;
  await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text: '자동화 MCP:workflow_create' });
  const pw = await poll(async () => (await msgs(c.id)).find((m) => m.proposal?.kind === 'workflow_create'));
  const rj = await api('POST', `/api/proposals/${pw?.proposal?.id}/reject`, { as: ME }, H);
  await sleep(300);
  const wf1 = (await api('GET', `/api/workflows?${Q}`)).body.workflows?.length || 0;
  log('R4 Automation 제안 → 거절', pw?.proposal?.status === 'pending' && rj.status === 200 && rj.body.proposal?.status === 'rejected' && wf1 === wf0, `제안 ${pw?.proposal?.title} 거절 ${rj.status} 개수 ${wf0}→${wf1}`);

  // R5 세션 인자: 앱 도구 자동 허용 목록
  const argv = fs.readFileSync(LOG, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).find((a) => a.includes('--mcp-config'));
  const allowed = argv[argv.indexOf('--allowedTools') + 1].split(',');
  log('R5 자동 허용 목록 (규칙 1)', allowed.includes('mcp__acora__memory_read') && allowed.includes('mcp__acora__update_project') && !allowed.includes('mcp__acora')
    && !allowed.some((t) => /image_fetch|memory_write|dashboard_add_url|WebFetch|WebSearch/.test(t)), allowed.length + '개');
  // R6 API 출입증 (공개 전 점검 G): 이 시험 서버는 바탕화면 앱처럼 출입증을 켬 → R1~R4의 서버 안 도구(apptools)도 출입증으로 통과한 것
  const st = async (p, h = {}) => (await fetch(BASE + p, { headers: h })).status;
  const r6 = [await st('/api/canvases'), await st('/api/canvases', { 'x-acora-token': 'wrong' }), await st('/api/canvases', { cookie: 'acora_t=' + TOK }), await st('/api/apps/acora.none/1.0.0/index.html'), await st('/api/apps/_/activity')];
  log('R6 출입증: 없음·틀림 401, 쿠키 200, 앱 정적 파일은 통과(404), 앱 관리 API 401', JSON.stringify(r6) === '[401,401,200,404,401]', JSON.stringify(r6));
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  try { execSync(`taskkill /pid ${srv.pid} /T /F`, { stdio: 'ignore' }); } catch {}
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
