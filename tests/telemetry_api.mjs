// 익명 사용 통계 서버 이벤트 시험 (docs/specs/telemetry-v0.md 3·4절). 서버를 main이 넘기는 ACORA_TELEMETRY_CFG(가짜 받는 주소)로 띄움. 진짜 claude 없음 (가짜 claude)
// M1 message_sent: 엔진·첫 메시지 여부·화면 단어만 · M2 workflow_run_started·ended: 출처·단계 수·끝 상태만
// M3 automation_created: 언제 단어·개수만 · M4 화면 오류 라우트: name·code·fn만, 같은 오류 1번, 식별자 아닌 값 빈칸
// M5 누출: 메시지·workflow 제목·단계 글·Automation 제목에 넣은 표식 글이 받은 본문 어디에도 없음 · 모든 이벤트가 정해진 속성 이름만 · 모두 같은 ID
// 사용: node tests/telemetry_api.mjs   (PORT=4315 기본, TEST_DIR로 임시 폴더 지정)
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import osx from '../shared/os.cjs';
import { fakeEngineEnv } from './seed.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-telemetry-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
const CANARY = 'LEAK_CANARY_7f3';
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, ms = 15000) => { for (let t = 0; t < ms; t += 150) { const v = await fn(); if (v) return v; await sleep(150); } return fn(); };

// 가짜 받는 서버 (PostHog capture 주소 자리)
const got = [];
const recv = http.createServer((req, res) => { let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => { got.push({ url: req.url, raw: b, body: JSON.parse(b || '{}') }); res.end('{}'); }); });
await new Promise((r) => recv.listen(0, '127.0.0.1', r));
const CFG = { id: 'tm-api-0001', host: `http://127.0.0.1:${recv.address().port}`, key: 'phc_test', version: '9.9.9', internal: true };

const UI_SECRET = 'ui-' + Math.random().toString(36).slice(2);
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: path.join(DIR, 'home'), ACORA_UI_SECRET: UI_SECRET, ACORA_TEST_HOOKS: '1', LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0',
  ...fakeEngineEnv(ROOT), ACORA_TELEMETRY_CFG: JSON.stringify(CFG) };
delete env.AGENT_PERMISSION_MODE; delete env.WORKFLOW_AGENT_MOCK;
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
let srvLog = ''; srv.stderr.on('data', (d) => { srvLog += d; });
const api = async (method, p, body, headers = {}) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', origin: BASE, ...headers }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`, H = { 'x-acora-ui': UI_SECRET };
const ev = (name) => got.filter((x) => x.body.event === name).map((x) => x.body.properties);
const COMMON = ['app_version', '$os', 'os_release', 'arch', 'locale', 'timezone', 'app_lang', 'is_internal'];
const ALLOWED = { message_sent: ['engine', 'is_first_in_conv', 'conv_kind'], workflow_run_started: ['source', 'steps', 'has_branch'], workflow_run_ended: ['status', 'steps_done', 'duration_s', 'source'],
  automation_created: ['every', 'rules', 'steps'], community_used: ['action'], app_error: ['where', 'name', 'code', 'fn'] };

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }
  const ag = (await api('POST', '/api/agents', { as: ME, name: '시험봇', role: `시험 ${CANARY}` })).body.agent;
  const c = (await api('POST', '/api/convs', { as: ME, projectId: ag.id })).body.conv;

  // M1
  await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text: `첫 메시지 ${CANARY} C:\\Users\\홍길동\\비밀.txt` });
  await poll(async () => ((await api('GET', `/api/convs/${c.id}/messages?${Q}`)).body.messages || []).some((m) => m.authorType === 'agent'));
  await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text: `둘째 ${CANARY}` });
  await poll(() => ev('message_sent').length >= 2, 5000);
  const ms = ev('message_sent');
  log('M1 message_sent', ms.length === 2 && ms[0].engine === 'claude' && ms[0].is_first_in_conv === true && ms[1].is_first_in_conv === false && ms[0].conv_kind === 'agent', JSON.stringify(ms.map((x) => [x.engine, x.is_first_in_conv, x.conv_kind])));

  // M2 workflow 실행 (채팅에서 보냄) → 끝
  await poll(async () => !(await api('GET', `/api/convs/${c.id}/messages?${Q}`)).body.conv?.busy, 8000);
  const step = (id, t) => ({ id, kind: 'step', name: `단계 ${CANARY}`, items: [{ type: 'query', text: t }] });
  let pr; for (let i = 0; i < 40; i++) { pr = await api('POST', `/api/convs/${c.id}/plan`, { as: ME, plan: { title: `흐름 ${CANARY}`, nodes: [{ id: 's', kind: 'start' }, step('a', `글 ${CANARY}`), step('b', '둘째')], edges: [{ from: ['s', 'out'], to: ['a', 'in'] }, { from: ['a', 'out'], to: ['b', 'in'] }] } }); if (pr.status !== 409) break; await sleep(300); }
  await poll(() => ev('workflow_run_ended').length >= 1, 30000);
  const ws = ev('workflow_run_started'), we = ev('workflow_run_ended');
  log('M2 workflow_run_started·ended', pr.status < 300 && ws.length === 1 && ws[0].source === 'chat' && ws[0].steps === 2 && ws[0].has_branch === false
    && we.length === 1 && ['done', 'stopped', 'failed'].includes(we[0].status) && we[0].source === 'chat' && Number.isInteger(we[0].steps_done) && Number.isInteger(we[0].duration_s), `${pr.status} ${JSON.stringify(ws)} ${JSON.stringify(we)} ${JSON.stringify(pr.body).slice(0, 200)}`);

  // M3 Automation 제안 → [적용]
  const c3 = (await api('POST', '/api/convs', { as: ME, projectId: ag.id })).body.conv;
  await api('POST', `/api/convs/${c3.id}/messages`, { as: ME, text: `매일 아침 ${CANARY} MCP:automation_create` });
  const pm = await poll(async () => ((await api('GET', `/api/convs/${c3.id}/messages?${Q}`)).body.messages || []).find((m) => m.proposal?.kind === 'automation_create'));
  const ap = await api('POST', `/api/proposals/${pm?.proposal?.id}/apply`, { as: ME }, H);
  await poll(() => ev('automation_created').length >= 1, 5000);
  const au = ev('automation_created');
  log('M3 automation_created', ap.status < 300 && au.length === 1 && au[0].every === 'day' && au[0].rules === 1 && au[0].steps >= 1, `${ap.status} ${JSON.stringify(au)}`);

  // M4 화면 오류 라우트
  const n0 = ev('app_error').length;
  const e1 = { name: 'TypeError', code: '', fn: 'Sidebar.render', message: CANARY };
  await api('POST', '/api/telemetry/error', e1); await api('POST', '/api/telemetry/error', e1);
  await api('POST', '/api/telemetry/error', { name: `이름 ${CANARY}`, code: 'a b', fn: `${CANARY} 글` });
  const bad = await api('POST', '/api/telemetry/error', 'x'.repeat(4000));
  await poll(() => ev('app_error').length >= n0 + 2, 5000); await sleep(300);
  const er = ev('app_error').slice(n0);
  log('M4 화면 오류 = name·code·fn만, 같은 오류 1번', er.length === 2 && er[0].where === 'renderer' && er[0].name === 'TypeError' && er[0].fn === 'Sidebar.render' && er[1].name === '' && er[1].fn === '' && bad.status >= 400,
    `${JSON.stringify(er)} 큰 본문 ${bad.status}`);

  // M5 누출·속성 이름·ID
  const extra = got.flatMap((x) => Object.keys(x.body.properties || {}).filter((k) => !COMMON.includes(k) && !(ALLOWED[x.body.event] || []).includes(k)).map((k) => `${x.body.event}.${k}`));
  log('M5 누출 없음·정해진 속성만·같은 ID', got.length >= 6 && got.every((x) => !x.raw.includes(CANARY) && !x.raw.includes('홍길동')) && extra.length === 0
    && got.every((x) => x.url === '/i/v0/e/' && x.body.distinct_id === CFG.id && x.body.api_key === 'phc_test' && x.body.properties.is_internal === true && x.body.properties.app_version === '9.9.9'),
    `${got.length}건 · 목록 밖 ${extra.join(',')} · 사건 ${[...new Set(got.map((x) => x.body.event))].join(',')}`);
} catch (e) {
  log('예외', false, e.stack);
} finally {
  osx.killTree(srv, { wait: true }); recv.close();
  await sleep(500);
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch {}
}
if (results.some((x) => !x)) console.log(srvLog.slice(-2000));
const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} 통과`);
process.exit(pass === results.length ? 0 : 1);
