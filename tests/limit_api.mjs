// 한도 풀렸을 때 서버 시험 (v5 S3, docs/specs/next-build-v5.md). 진짜 엔진은 부르지 않음: 가짜 claude·codex 'LIMIT:<초|none>' = 한도 거절 한 번 (ENGINES로 엔진 고름)
// L1 전체 기본(자동 시작): 한도 거절 → conv.limit {resetsAt, items} (기다리던 말도 거둠) · 그 시각 전 예약 판정 = 그대로 · 지난 뒤(가짜 시계 _tick) = 거둔 말을 다시 보냄 → 답
// L2 대화 값 '멈춤' = 시각이 지나도 버튼만 · [자동으로 이어가기](대화 값 'auto') → 다음 판정에 이어감
// L3 전체 '멈춤' + 대화 값 없음 = 안 이어감 · 대화 값 'auto'가 이김 · null(전체 설정 따름)로 되돌림 · 틀린 값 400
// L4 풀리는 시각 모름(none) = 자동 시작이어도 안 이어감 · POST …/limit/resume = 지금 이어감
// L5 workflow 단계가 한도 → 멈춘 workflow(plan) · 시각이 지나면 재개 길(resumePlan)로 끝까지
// L6 앱이 꺼져 있던 동안 시각이 지남 → 켜지자마자 이어감 (Automation 'missed' 규칙 아님)
// 사용: node tests/run.mjs limit_api   (PORT=4315 기본, TEST_DIR로 임시 폴더 지정)
import { spawn } from 'node:child_process';
import osx from '../shared/os.cjs';
import { seedStore, fakeEngineEnv, homeOf } from './seed.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-limit-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
await seedStore(DIR, ({ version: 1, people: [{ handle: '@나', name: '나' }] }));
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${ok ? '' : detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, ms = 12000) => { for (let t = 0; t < ms; t += 100) { const v = await fn(); if (v) return v; await sleep(100); } return fn(); };
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: homeOf(DIR), LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0', ACORA_TEST_HOOKS: '1',
  FAKE_CLAUDE_LIMITS: path.join(DIR, 'limits.txt'), FAKE_CODEX_LIMITS: path.join(DIR, 'limits-codex.txt'), ...fakeEngineEnv(ROOT) };
delete env.WORKFLOW_AGENT_MOCK;
let srvLog = '', srv = null;
const up = async () => {
  srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
  srv.stderr.on('data', (d) => { srvLog += d; });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) return; } catch {} await sleep(250); }
};
const down = () => { osx.killTree(srv, { wait: true }); };
const api = async (method, p, body) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', origin: BASE }, body: body && JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { raw: t }; } return { status: r.status, body: j }; };
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`;
const view = async (id) => (await api('GET', `/api/convs/${id}/messages?${Q}`)).body;
const newConv = async () => (await api('POST', '/api/convs', { as: ME })).body.conv;
const say = async (id, text) => (await api('POST', `/api/convs/${id}/messages`, { as: ME, text })).body.message;
const tick = async (iso) => (await api('POST', '/api/automations/_tick', { now: iso })).body;
const limited = (id) => poll(async () => { const v = await view(id); return v.conv.limit && !v.working && v; });
const answered = (id, qid) => poll(async () => { const v = await view(id); const a = v.messages.find((m) => m.replyTo === qid && m.authorType === 'agent' && !m.failed); return a && !v.conv.limit && v; });
const T = Math.floor(Date.now() / 1000) + 86400, iso = (s) => new Date(s * 1000).toISOString(); // 하루 뒤 (진짜 시계 예약이 건드리지 않게, 가짜 시계로만)
const step = (id, name, text) => ({ id, kind: 'step', name, items: [{ type: 'query', text }], pos: { x: 0, y: 0 } });

try {
  await up();
  const g0 = (await api('GET', '/api/settings/ai')).body;

  // L1 전체 기본 = 자동 시작 · 기다리던 말도 거둠 · 시각 전 그대로 · 지난 뒤 다시 보냄
  const c1 = await newConv();
  const a1 = await say(c1.id, `LIMIT:${T}#1 질문 A`), b1 = await say(c1.id, '질문 B'); // B = A가 도는 사이 대기열
  const v1 = await limited(c1.id);
  const early = await tick(iso(T - 60)), v1e = await view(c1.id);
  const late = await tick(iso(T + 1));
  const v1r = await answered(c1.id, a1.id), v1b = await answered(c1.id, b1.id);
  log('L1 전체 기본 자동 시작: 한도 → 기다림(말 둘) · 시각 전 그대로 · 지난 뒤 두 말 다시 보내 답', g0.limitResume === 'auto' && v1?.conv.limit.resetsAt === iso(T) && v1.conv.limit.items.map((x) => x.qid).join() === [a1.id, b1.id].join()
    && v1.messages.some((m) => m.replyTo === a1.id && m.failed) && !v1.messages.some((m) => m.replyTo === b1.id) && !early.limits?.length && !!v1e.conv.limit
    && late.limits?.includes(c1.id) && !!v1r && !!v1b, JSON.stringify({ g0, lim: v1?.conv.limit, early, late, msgs: (v1b || await view(c1.id)).messages.map((m) => [m.authorType, m.text.slice(0, 30), m.replyTo || '', !!m.failed]) }));

  // L2 대화 값 멈춤 = 버튼만 · [자동으로 이어가기] = 대화 값 auto → 다음 판정에 이어감
  const c2 = await newConv();
  const s2 = await api('PUT', `/api/convs/${c2.id}/limit`, { as: ME, resume: 'stop' });
  const a2 = await say(c2.id, `LIMIT:${T}#2 질문 C`);
  const v2 = await limited(c2.id);
  const t2 = await tick(iso(T + 1)), v2s = await view(c2.id);
  const s2b = await api('PUT', `/api/convs/${c2.id}/limit`, { as: ME, resume: 'auto' });
  const t2b = await tick(iso(T + 2)), v2r = await answered(c2.id, a2.id);
  log('L2 대화 값 멈춤 = 그대로 · 자동으로 이어가기 → 이어감', s2.body.resume === 'stop' && !!v2 && !t2.limits?.includes(c2.id) && !!v2s.conv.limit && v2s.conv.limitResume === 'stop'
    && s2b.body.resume === 'auto' && t2b.limits?.includes(c2.id) && !!v2r, JSON.stringify({ s2: s2.body, t2, s2b: s2b.body, t2b }));

  // L3 전체 멈춤 · 대화 값이 이김 · null = 전체 설정 따름 · 틀린 값
  const g3 = await api('PUT', '/api/settings/ai', { as: ME, limitResume: 'stop' });
  const c3 = await newConv();
  const a3 = await say(c3.id, `LIMIT:${T}#3 질문 D`);
  await limited(c3.id);
  const t3 = await tick(iso(T + 1));
  const bad = await api('PUT', `/api/convs/${c3.id}/limit`, { as: ME, resume: 'later' }), badG = await api('PUT', '/api/settings/ai', { as: ME, limitResume: 'x' });
  await api('PUT', `/api/convs/${c3.id}/limit`, { as: ME, resume: 'auto' });
  const back = await api('PUT', `/api/convs/${c3.id}/limit`, { as: ME, resume: null }), v3b = await view(c3.id);
  const t3b = await tick(iso(T + 2));
  await api('PUT', `/api/convs/${c3.id}/limit`, { as: ME, resume: 'auto' });
  const t3c = await tick(iso(T + 3)), v3r = await answered(c3.id, a3.id);
  const g3b = await api('PUT', '/api/settings/ai', { as: ME, limitResume: 'auto' });
  log('L3 전체 멈춤 = 그대로 · 대화 값 auto가 이김 · null = 전체 따름 · 틀린 값 400', g3.body.limitResume === 'stop' && !t3.limits?.includes(c3.id) && bad.status === 400 && badG.status === 400
    && back.body.resume === null && !('limitResume' in v3b.conv) && !t3b.limits?.includes(c3.id) && t3c.limits?.includes(c3.id) && !!v3r && g3b.body.limitResume === 'auto',
  JSON.stringify({ g3: g3.body, t3, bad: bad.status, badG: badG.status, back: back.body, t3b, t3c }));

  // L4 시각 모름 = 자동 없음 · 지금 이어가기
  const c4 = await newConv();
  const a4 = await say(c4.id, 'LIMIT:none#4 질문 E');
  const v4 = await limited(c4.id);
  const t4 = await tick(iso(T + 86400 * 30));
  const r4 = await api('POST', `/api/convs/${c4.id}/limit/resume`, { as: ME }), v4r = await answered(c4.id, a4.id);
  log('L4 풀리는 시각 모름 = 자동 없음 · 지금 이어가기', v4?.conv.limit.resetsAt === null && !t4.limits?.includes(c4.id) && r4.body.resumed === true && !!v4r, JSON.stringify({ lim: v4?.conv.limit, t4, r4: r4.body }));

  // L5 workflow 단계가 한도 → 멈춤(plan) → 시각이 지나면 재개 길로 끝까지
  const c5 = await newConv();
  await api('POST', `/api/convs/${c5.id}/plan`, { as: ME, plan: { nodes: [{ id: 's', kind: 'start' }, step('a', '자료', `LIMIT:${T}#5 첫 단계`), step('b', '정리', '둘째 단계')], edges: [{ from: ['s', 'out'], to: ['a', 'in'] }, { from: ['a', 'out'], to: ['b', 'in'] }] } });
  const v5 = await poll(async () => { const v = await view(c5.id); return v.conv.limit && v.conv.run?.status === 'stopped' && !v.working && v; });
  const t5 = await tick(iso(T + 1));
  const v5r = await poll(async () => { const v = await view(c5.id); return v.conv.run?.status === 'done' && !v.working && v; });
  log('L5 workflow 단계 한도 → 멈춘 workflow · 지난 뒤 재개로 끝까지', v5?.conv.limit.plan === true && !v5.conv.limit.items.length && v5.conv.run.at === 'a' && t5.limits?.includes(c5.id)
    && (v5r?.conv.run.done || []).map((x) => x.nodeId).join() === 'a,b' && !v5r?.conv.limit, JSON.stringify({ lim: v5?.conv.limit, run: v5?.conv.run, t5, run2: v5r?.conv.run }));

  // L6 앱이 꺼진 동안 시각이 지남 → 켜지자마자 (진짜 시계: 4초 뒤 풀림, 그 전에 끔)
  const c6 = await newConv(), R6 = Math.floor(Date.now() / 1000) + 4;
  const a6 = await say(c6.id, `LIMIT:${R6}#6 질문 F`);
  const v6 = await limited(c6.id);
  down(); await sleep(Math.max(0, R6 * 1000 - Date.now()) + 800);
  const t0 = Date.now(); await up();
  const v6r = await answered(c6.id, a6.id, 8000);
  log('L6 꺼진 동안 시각 지남 → 켜지자마자 이어감', !!v6 && !!v6r && Date.now() - t0 < 15000, JSON.stringify({ lim: v6?.conv.limit, ms: Date.now() - t0 }));
} catch (e) {
  log('예외', false, e.stack);
} finally {
  down();
  const pass = results.filter(Boolean).length;
  console.log(`${pass}/${results.length}`, pass === results.length ? 'PASS' : 'FAIL');
  if (pass !== results.length) console.log(srvLog.slice(-2000));
  process.exit(pass === results.length ? 0 : 1);
}
