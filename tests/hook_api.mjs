// 훅 시작 시험 (노드 v2 N5 1단계, server/automations.mjs receive · docs/specs/hook-start-v0.md). 진짜 노션·Supabase 없음: 시험 전용 _signal로 신호를 넣음 · 가짜 claude
// H0 규격(서버 없음): hook 정리(주소 → DB id, 틀린 이벤트 = 오류) · 훅만 있어도 Automation · 맞는 시작점 고르기 · 신호 한 줄
// H1 신호 → 맞는 시작점부터 실행 (다른 시작점의 갈래는 안 돎) · 단계 글에 '시작 신호' 줄 · 실행 기록 한 줄
// H2 같은 신호 두 번 = 한 번 · 다른 DB·다른 이벤트 = 안 돎 · 꺼 둔 Automation = 안 돎
// H3 밀린 신호(late) = 실행 안 하고 목록 · 무시(사람만) · 실행 = 그 신호로 돎 · 남은 못 봄·못 누름
// H4 신호 연결 (server/hooks.mjs, 가짜 Supabase): 받는 주소 만들기(사람만) · 앱 켜기 전 행 = 밀린 신호 · 켠 뒤 행 = 바로 실행 · 읽은 행은 지움
// 사용: node tests/hook_api.mjs   (PORT=4315 기본, TEST_DIR로 임시 폴더 지정)
import { spawn } from 'node:child_process';
import osx from '../shared/os.cjs';
import { seedStore, fakeEngineEnv } from './seed.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkAuto, hookStarts, signalText } from '../server/automations.mjs';
import { checkPlan } from '../shared/plan.mjs';
import http from 'node:http';
import crypto from 'node:crypto';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-hook-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
await seedStore(DIR, { version: 1, people: [{ handle: '@나', name: '나' }, { handle: '@동료', name: '동료' }] });
const UI_SECRET = 'ui-' + Math.random().toString(36).slice(2);
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, ms = 10000) => { for (let t = 0; t < ms; t += 150) { const v = await fn(); if (v) return v; await sleep(150); } return fn(); };
// 가짜 Supabase (신호 연결 H4): 익명 가입 · hook_links · hook_signals (행 넣기 = Edge Function 대신 시험이 직접)
const SB_PORT = PORT + 2, fake = { links: [], signals: [], seq: 0 };
const sbSrv = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'), send = (s, j) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(j === undefined ? '' : JSON.stringify(j)); };
  if (u.pathname === '/auth/v1/signup') return send(200, { access_token: 'tok', refresh_token: 'r', expires_in: 3600, user: { id: 'u1', is_anonymous: true } });
  if (req.headers.authorization !== 'Bearer tok') return send(401, { message: 'no token' });
  if (u.pathname === '/rest/v1/hook_links') {
    if (req.method === 'GET') return send(200, fake.links.map((l) => ({ token: l.token })));
    if (req.method === 'POST') { const l = { token: crypto.randomUUID(), user_id: 'u1' }; fake.links.push(l); return send(201, [{ token: l.token }]); }
    if (req.method === 'DELETE') { fake.links = []; return send(204); }
  }
  if (u.pathname === '/rest/v1/hook_signals') {
    if (req.method === 'GET') return send(200, fake.signals.slice(0, 50));
    if (req.method === 'DELETE') { const id = +u.searchParams.get('id').replace('eq.', ''); fake.signals = fake.signals.filter((s) => s.id !== id); return send(204); }
  }
  send(404, {});
});
await new Promise((r) => sbSrv.listen(SB_PORT, '127.0.0.1', r));
const env = { ...process.env, PORT: String(PORT), ACORA_SUPABASE_URL: `http://127.0.0.1:${SB_PORT}`, ACORA_SUPABASE_ANON_KEY: 'anon', ACORA_DATA_DIR: DIR, ACORA_HOME: path.join(DIR, 'home'), ACORA_UI_SECRET: UI_SECRET, ACORA_TEST_HOOKS: '1', LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0', ...fakeEngineEnv(ROOT) };
delete env.AGENT_PERMISSION_MODE; delete env.WORKFLOW_AGENT_MOCK;
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
let srvLog = ''; srv.stderr.on('data', (d) => { srvLog += d; });
const api = async (method, p, body, headers = {}) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
const ME = '@나', H = { origin: BASE, 'x-acora-ui': UI_SECRET };
const msgs = async (id) => (await api('GET', `/api/convs/${id}/messages?as=${encodeURIComponent(ME)}`)).body;
const list = async () => (await api('GET', `/api/automations?as=${encodeURIComponent(ME)}`)).body.automations || [];
const signal = (signal, late = false) => api('POST', '/api/hooks/_signal', { signal, late }).then((r) => r.body);
const pending = async (as = ME) => (await api('GET', `/api/hooks/pending?as=${encodeURIComponent(as)}`)).body.pending || [];

const DB = '1a2b3c4d5e6f40718293a4b5c6d7e8f9', DB_URL = `https://www.notion.so/team/견적-문의-${DB}?v=abc`, DB_DASH = '1a2b3c4d-5e6f-4071-8293-a4b5c6d7e8f9';
const st = (id, t) => ({ id, kind: 'step', items: [{ type: 'query', text: t }] });
const plan = { nodes: [{ id: 'sh', kind: 'start', hook: { source: 'notion', events: ['page.created'], db: DB_URL } }, { id: 'sw', kind: 'start', when: { rules: [{ every: 'day', at: '08:00' }] } }, st('a', '문의 정리'), st('b', '아침 요약')],
  edges: [{ from: ['sh', 'out'], to: ['a', 'in'] }, { from: ['sw', 'out'], to: ['b', 'in'] }] };
const sig = (id, extra = {}) => ({ id, source: 'notion', type: 'page.created', at: '2026-12-13T01:00:00.000Z', db: DB_DASH, page: { id: 'p1', title: '새 견적 문의', url: 'https://www.notion.so/p1' }, ...extra });

try {
  // H0 규격
  const p0 = checkPlan(plan).plan, bad0 = checkPlan({ ...plan, nodes: plan.nodes.map((n) => (n.id === 'sh' ? { ...n, hook: { source: 'notion', events: ['page.exploded'] } } : n)) });
  const only0 = checkAuto({ nodes: [plan.nodes[0], st('a', 'x')], edges: [plan.edges[0]] }), none0 = checkAuto({ nodes: [{ id: 's', kind: 'start' }, st('a', 'x')], edges: [{ from: ['s', 'out'], to: ['a', 'in'] }] });
  log('H0 규격: hook 정리·훅만 Automation·시작점 고르기·신호 한 줄', p0?.nodes[0].hook.db === DB && /hook 형식/.test(bad0.error) && !only0.error && /훅/.test(none0.error)
    && hookStarts(p0, sig('x')).join() === 'sh' && hookStarts(p0, sig('x', { db: 'ffffffffffffffffffffffffffffffff' })).length === 0 && hookStarts(p0, sig('x', { type: 'page.deleted' })).length === 0
    && signalText(sig('x')) === 'notion page.created · "새 견적 문의" · https://www.notion.so/p1 · 2026-12-13T01:00:00.000Z', `${bad0.error} | ${none0.error} | ${signalText(sig('x'))}`);

  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }
  const made = await api('POST', '/api/automations', { as: ME, title: '견적 문의', plan }, H), a = made.body.automation;

  // H1 신호 → 훅 시작점부터 실행
  const r1 = await signal(sig('ev1'));
  const v1 = await poll(async () => { const v = await msgs(a.convId); return v.conv?.run?.status === 'done' && !v.working && v; });
  const cards1 = v1?.messages.filter((m) => m.planStep) || [], [a1] = await list();
  log('H1 신호 → 훅 시작점부터 · 시작 신호 줄', made.status === 201 && r1.ran?.join() === a.id && cards1.length === 1 && cards1[0].planStep.nodeId === 'a' && cards1[0].text.includes('- 시작 신호: notion page.created · "새 견적 문의" · https://www.notion.so/p1')
    && a1.runs.length === 1 && a1.runs[0].status === 'done', `${made.status} ${JSON.stringify(r1)} ${cards1.map((m) => m.text).join(' / ')}`);

  // H2 두 번 = 한 번 · 다른 DB·이벤트 = 안 돎 · 꺼 둔 것 = 안 돎
  const r2a = await signal(sig('ev1')), r2b = await signal(sig('ev2', { db: 'ffffffffffffffffffffffffffffffff' })), r2c = await signal(sig('ev3', { type: 'page.deleted' }));
  await api('PUT', `/api/automations/${a.id}`, { as: ME, enabled: false }, H);
  const r2d = await signal(sig('ev4'));
  await api('PUT', `/api/automations/${a.id}`, { as: ME, enabled: true }, H);
  log('H2 두 번·다른 DB·다른 이벤트·꺼 둠 = 안 돎', [r2a, r2b, r2c, r2d].every((r) => r.ran?.length === 0) && (await msgs(a.convId)).conv.plans.length === 1, JSON.stringify([r2a, r2b, r2c, r2d]));

  // H3 밀린 신호
  const r3 = await signal(sig('ev5'), true), l3 = await pending(), other3 = await pending('@동료');
  const ign3x = await api('POST', `/api/hooks/pending/${encodeURIComponent(l3[0]?.id)}/ignore`, { as: ME }), run3o = await api('POST', `/api/hooks/pending/${encodeURIComponent(l3[0]?.id)}/run`, { as: '@동료' }, H);
  const ign3 = await api('POST', `/api/hooks/pending/${encodeURIComponent(l3[0]?.id)}/ignore`, { as: ME }, H), after3 = await pending();
  await signal(sig('ev6', { page: { id: 'p2', title: '두 번째 문의', url: 'https://www.notion.so/p2' } }), true);
  const l3b = await pending(), run3 = await api('POST', `/api/hooks/pending/${encodeURIComponent(l3b[0]?.id)}/run`, { as: ME }, H);
  const v3 = await poll(async () => { const v = await msgs(a.convId); return v.conv?.plans?.length === 2 && v.conv.run?.status === 'done' && !v.working && v; });
  log('H3 밀린 신호: 목록·무시·실행·남은 못 봄', r3.pending === 1 && r3.ran.length === 0 && l3.length === 1 && l3[0].title === '견적 문의' && l3[0].signal.page.title === '새 견적 문의' && other3.length === 0
    && ign3x.status === 403 && run3o.status === 403 && ign3.status === 200 && after3.length === 0 && run3.status === 200 && (await pending()).length === 0
    && !!v3 && v3.messages.filter((m) => m.planStep).at(-1).text.includes('"두 번째 문의"'), `${JSON.stringify(r3)} ${ign3x.status} ${run3o.status} ${ign3.status} ${run3.status} ${run3.body.error || ''}`);

  // H4 신호 연결 (가짜 Supabase)
  const l4x = await api('POST', '/api/hooks/link', { as: ME }), l4 = await api('POST', '/api/hooks/link', { as: ME }, H), g4 = await api('GET', `/api/hooks/link?as=${encodeURIComponent(ME)}`), g4o = await api('GET', `/api/hooks/link?as=${encodeURIComponent('@동료')}`);
  fake.signals.push({ id: ++fake.seq, created_at: '2020-01-01T00:00:00.000Z', signal: sig('ev7') }); // 앱이 켜지기 전에 온 신호
  const p4a = (await api('POST', '/api/hooks/_poll', {})).body, pend4 = await pending();
  fake.signals.push({ id: ++fake.seq, created_at: new Date(Date.now() + 60000).toISOString(), signal: sig('ev8', { page: { id: 'p3', title: '세 번째 문의', url: 'https://www.notion.so/p3' } }) });
  const p4b = (await api('POST', '/api/hooks/_poll', {})).body;
  const v4 = await poll(async () => { const v = await msgs(a.convId); return v.conv?.plans?.length === 3 && v.conv.run?.status === 'done' && !v.working && v; });
  log('H4 신호 연결: 받는 주소·밀린 신호·바로 실행·행 지움', l4x.status === 403 && l4.status === 200 && new RegExp(`^http://127\\.0\\.0\\.1:${SB_PORT}/functions/v1/notion-hook\\?k=[0-9a-f-]{36}$`).test(l4.body.url) && g4.body.url === l4.body.url && g4o.body.url === null
    && p4a.got === 1 && pend4.length === 1 && pend4[0].signal.id === 'ev7' && p4b.got === 1 && fake.signals.length === 0 && !!v4 && v4.messages.filter((m) => m.planStep).at(-1).text.includes('"세 번째 문의"'),
    `${l4x.status} ${l4.status} ${l4.body.url} ${JSON.stringify([p4a, p4b])} pending ${pend4.length}`);
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  osx.killTree(srv, { wait: true }); sbSrv.close();
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
