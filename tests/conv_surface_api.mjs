// 대화 화면(conv.surface) 시험 (12-01 C, docs/specs/sidebar-automation-build-v1.md 7번). 진짜 claude 없음: 가짜 claude(tests/fake-claude.mjs)
// S1 옛 데이터: 서버 시작 때 automations[].convId 대화 = surface 'automation' (지우지 않음, 다른 대화 그대로)
// S2 대화 목록 = 같은 화면 것만: 기본(agent) · surface=bots · surface=automation
// S3 새 Automation 전용 대화 = surface 'automation' → 기본 목록·agent 페이지에 없음
// S4 Automation 화면에서 보낸 말(via automation) = 전용 대화 그대로 숨김 · 기본 화면에서 보낸 말 = agent 대화 (보낸 화면 규칙 하나)
// 사용: node tests/conv_surface_api.mjs   (PORT=4315 기본, TEST_DIR로 임시 폴더 지정)
import { spawn, execSync } from 'node:child_process';
import { seedStore, readStore, fakeEngineEnv } from './seed.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-conv-surface-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });

// 옛 데이터: surface 없는 Automation 전용 대화 + 보통 대화 + Bots 대화
const ME = '@나', t0 = '2026-11-30T00:00:00.000Z';
const conv = (id, extra = {}) => ({ id, title: id, projectId: null, owner: ME, engine: 'claude', createdAt: t0, updatedAt: t0, ...extra });
const plan = { nodes: [{ id: 'st', kind: 'start', when: { every: 'day', at: '08:00' } }, { id: 'a', kind: 'step', items: [{ type: 'query', text: '뉴스' }] }], edges: [{ from: ['st', 'out'], to: ['a', 'in'] }] };
await seedStore(DIR, {
  people: [{ handle: ME, name: '나' }],
  convs: [conv('CONV-old-auto', { automationId: 'AUTO-old' }), conv('CONV-plain'), conv('CONV-bots', { surface: 'bots' })],
  automations: [{ id: 'AUTO-old', owner: ME, agentId: null, convId: 'CONV-old-auto', title: '옛 Automation', plan, enabled: false, createdAt: t0, updatedAt: t0, nextAt: null, lastRun: null }],
});
const UI_SECRET = 'ui-' + Math.random().toString(36).slice(2);
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, ms = 10000) => { for (let t = 0; t < ms; t += 150) { const v = await fn(); if (v) return v; await sleep(150); } return fn(); };
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: path.join(DIR, 'home'), ACORA_UI_SECRET: UI_SECRET, ACORA_TEST_HOOKS: '1', LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0',
  ...fakeEngineEnv(ROOT) };
delete env.AGENT_PERMISSION_MODE; delete env.WORKFLOW_AGENT_MOCK;
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
let srvLog = ''; srv.stderr.on('data', (d) => { srvLog += d; });
const api = async (method, p, body, headers = {}) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
const Q = `as=${encodeURIComponent(ME)}`, H = { origin: BASE, 'x-acora-ui': UI_SECRET };
const ids = async (surface = '') => ((await api('GET', `/api/convs?${Q}${surface ? `&surface=${surface}` : ''}`)).body.convs || []).map((c) => c.id);

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }

  // S1 옛 데이터 옮김 (한 번, 지우지 않음)
  const d1 = await poll(async () => { const d = await readStore(DIR); return d.convs.find((c) => c.id === 'CONV-old-auto')?.surface === 'automation' && d; });
  const sf = (id) => d1?.convs.find((c) => c.id === id)?.surface;
  log('S1 옛 전용 대화 = surface automation, 나머지 그대로', !!d1 && d1.convs.length === 3 && sf('CONV-plain') === undefined && sf('CONV-bots') === 'bots' && d1.automations.length === 1,
    JSON.stringify(d1?.convs.map((c) => [c.id, c.surface])));

  // S2 같은 화면 것만
  const [l0, lb, la] = [await ids(), await ids('bots'), await ids('automation')];
  log('S2 목록 = 같은 화면 것만', l0.join() === 'CONV-plain' && lb.join() === 'CONV-bots' && la.join() === 'CONV-old-auto', `${l0} | ${lb} | ${la}`);

  // S3 새 Automation (제안 → 적용, 진짜와 같은 길) → 전용 대화 숨김 · agent 페이지에도 없음
  const ag = (await api('POST', '/api/agents', { as: ME, name: '표면봇', role: '시험' })).body.agent;
  const c0 = (await api('POST', '/api/convs', { as: ME, projectId: ag.id })).body.conv;
  const pr = (await api('POST', '/api/proposals/_test', { as: ME, convId: c0.id, kind: 'automation_create', args: { title: '새 Automation', agentId: ag.id, plan }, title: '만들기', lines: [] })).body;
  const ap = await api('POST', `/api/proposals/${pr.id}/apply`, { as: ME }, H);
  const au = ((await api('GET', `/api/automations?${Q}&agent=${ag.id}`)).body.automations || [])[0];
  const pg = (await api('GET', `/api/projects/${ag.id}?${Q}`)).body;
  const [l3, la3] = [await ids(), await ids('automation')];
  log('S3 새 전용 대화 숨김 (목록·agent 페이지)', ap.status === 200 && !!au && !l3.includes(au.convId) && l3.includes(c0.id) && la3.includes(au.convId)
    && (pg.convs || []).some((c) => c.id === c0.id) && !(pg.convs || []).some((c) => c.id === au.convId), `${ap.status} ${au?.convId} | ${l3} | ${(pg.convs || []).map((c) => c.id)}`);

  // S4 보낸 화면: Automation 화면(via automation) = 숨김 그대로 · 기본 화면 = agent 대화
  const m4 = await api('POST', `/api/convs/${au.convId}/messages`, { as: ME, text: '안녕', via: 'automation' });
  const hid = !(await ids()).includes(au.convId) && (await ids('automation')).includes(au.convId);
  await poll(async () => !(await api('GET', `/api/convs/${au.convId}/messages?${Q}`)).body.working);
  const m4b = await api('POST', `/api/convs/${c0.id}/messages`, { as: ME, text: '안녕' });
  log('S4 보낸 화면 규칙 하나', m4.status === 201 && hid && m4b.status === 201 && (await ids()).includes(c0.id), `${m4.status} ${hid} ${m4b.status}`);
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  try { execSync(`taskkill /pid ${srv.pid} /T /F`, { stdio: 'ignore' }); } catch {}
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
