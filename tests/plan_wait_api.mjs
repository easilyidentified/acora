// 단계 끝 = 남긴 하위 agent까지 끝남 (v5 S2, docs/specs/next-build-v5.md). 진짜 엔진 없음: 가짜 claude 'SUBWAIT:<n>:<ms>' · 'SUBHANG' (가짜 codex는 SUBHANG만)
// W1·W2 = Claude 방식 (하위 agent를 띄운 채 턴을 끝내고, 다 끝나면 남의 턴으로 이어 씀). Codex는 wait로 같은 턴 안에서 기다림 → 이어 쓰는 턴이 없어 건너뜀
// W1 하위 agent를 띄우고 턴을 끝낸 단계 = 기다리는 중(run.waiting, 다음 단계 안 보냄) → 하위 agent 끝 + 이어 쓴 남의 턴 → 그 글이 단계 결과(replyTo = 단계 카드) → 다음 단계 → 끝
// W2 병렬 묶음도 같은 규칙 (하위 agent 둘 다 끝난 뒤 합류 단계) · W3 하위 agent 신호가 상한(PLAN_WAIT_MS) 동안 끊김 = 실패 한 줄, 다음 단계 안 감 · 세션 그대로
// 사용: node tests/plan_wait_api.mjs   (PORT=4315 기본, TEST_DIR로 임시 폴더 지정)
import { spawn } from 'node:child_process';
import osx from '../shared/os.cjs';
import { seedStore, fakeEngineEnv } from './seed.mjs';
import { CAPS, ENGINE } from './engine-view.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-plan-wait-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
await seedStore(DIR, ({ version: 1, people: [{ handle: '@나', name: '나' }] }));
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, ms = 15000) => { for (let t = 0; t < ms; t += 100) { const v = await fn(); if (v) return v; await sleep(100); } return fn(); };
const WAIT_MS = 2500; // 상한 (시험용으로 짧게): 하위 agent는 1.5초 뒤 끝나므로 W1·W2는 넘지 않음
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: path.join(DIR, 'home'), LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0', AGENT_IDLE_MS: '1000', PLAN_WAIT_MS: String(WAIT_MS),
  ...fakeEngineEnv(ROOT) };
delete env.WORKFLOW_AGENT_MOCK;
let srvLog = '';
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
srv.stderr.on('data', (d) => { srvLog += d; });
const api = async (method, p, body) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`;
const view = async (id) => (await api('GET', `/api/convs/${id}/messages?${Q}`)).body;
const newConv = async () => (await api('POST', '/api/convs', { as: ME })).body.conv;
const step = (id, items) => ({ id, kind: 'step', items: items.map((text) => ({ type: 'query', text })), pos: { x: 0, y: 0 } });
const edge = (a, b) => ({ from: [a, 'out'], to: [b, 'in'] });
const cards = (v) => (v?.messages || []).filter((m) => m.planStep);
const subs = async (id) => ((await api('GET', `/api/convs/${id}/agents?${Q}`)).body.agents || []).map((a) => a.status);

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }

  // W1 한 단계: 하위 agent 1개를 띄우고 턴 끝 → 기다리는 중 → 하위 끝 + 이어 쓴 턴 = 단계 결과 → 다음 단계
  if (ENGINE === 'claude') {
    const c1 = await newConv();
    await api('POST', `/api/convs/${c1.id}/plan`, { as: ME, plan: { nodes: [step('a', ['조사 맡기기 SUBWAIT:1:1500']), step('b', ['정리'])], edges: [edge('a', 'b')] } });
    const w1 = await poll(async () => { const v = await view(c1.id); return v.conv.run?.waiting && v.messages.some((m) => m.text === '하위 agent를 띄움') && v; });
    const cards1 = cards(w1).length;
    const v1 = await poll(async () => { const v = await view(c1.id); return v.conv.run?.status === 'done' && !v.working && v; });
    const ms1 = v1?.messages || [], card1 = ms1.find((m) => m.planStep?.nodeId === 'a'), res1 = ms1.find((m) => m.text === '하위 결과 정리: 1개 끝');
    const iRes = ms1.indexOf(res1), iB = ms1.findIndex((m) => m.planStep?.nodeId === 'b');
    log('W1 하위 agent 남긴 단계 = 기다리는 중 → 하위 끝 + 이어 쓴 글 = 단계 결과 → 다음 단계', !!w1 && w1.conv.run.status === 'running' && w1.conv.run.at === 'a' && cards1 === 1
      && !!res1 && res1.replyTo === card1?.id && iRes >= 0 && iB > iRes && !('waiting' in v1.conv.run) && !('why' in v1.conv.run) && v1.conv.run.done.map((x) => x.nodeId).join() === 'a,b'
      && (await subs(c1.id)).join() === 'done',
      `${JSON.stringify(w1?.conv.run)} · 카드 ${cards1} · ${ms1.map((m) => (m.planStep ? 'S:' + m.planStep.nodeId : m.text.slice(0, 16))).join(' | ')}`);
  } else log('W1 하위 agent 남긴 단계 (이 엔진은 하위 agent 뒤 이어 쓰는 턴이 없음 → 건너뜀)', true);

  // W2 병렬 묶음 (start → {a, b} → c): 한 턴에 하위 agent 둘 → 둘 다 끝난 뒤 이어 쓴 글 = 묶음 결과 → 합류 단계 c
  if (ENGINE === 'claude' && CAPS.parallelSubagents) {
    const c2 = await newConv();
    await api('POST', `/api/convs/${c2.id}/plan`, { as: ME, plan: { nodes: [{ id: 's', kind: 'start', pos: { x: 0, y: 0 } }, step('a', ['가 조사 SUBWAIT:2:1500']), step('b', ['나 조사']), step('c', ['합치기'])], edges: [edge('s', 'a'), edge('s', 'b'), edge('a', 'c'), edge('b', 'c')] } });
    const w2 = await poll(async () => { const v = await view(c2.id); return v.conv.run?.waiting && v; });
    const v2 = await poll(async () => { const v = await view(c2.id); return v.conv.run?.status === 'done' && !v.working && v; });
    const ms2 = v2?.messages || [], g2 = ms2.find((m) => m.planStep?.group), res2 = ms2.find((m) => m.text === '하위 결과 정리: 2개 끝');
    log('W2 병렬 묶음도 같음 (하위 둘 다 끝난 뒤 합류 단계)', !!w2 && w2.conv.run.group?.join() === 'a,b' && cards(w2).length === 1 && res2?.replyTo === g2?.id
      && ms2.indexOf(res2) < ms2.findIndex((m) => m.planStep?.nodeId === 'c') && (await subs(c2.id)).join() === 'done,done' && v2.conv.run.done.map((x) => x.nodeId).sort().join() === 'a,b,c',
      `${JSON.stringify(w2?.conv.run)} · ${ms2.map((m) => (m.planStep ? 'S:' + m.planStep.nodeId : m.text.slice(0, 16))).join(' | ')}`);
  } else log('W2 병렬 묶음 (이 엔진은 묶음을 한 턴에 받지 않음 → 건너뜀)', true);

  // W3 하위 agent가 끝나지 않고 신호도 없음 → 상한 뒤 실패 한 줄 · 다음 단계 안 보냄
  const c3 = await newConv();
  await api('POST', `/api/convs/${c3.id}/plan`, { as: ME, plan: { nodes: [step('a', ['멈춘 조사 SUBHANG']), step('b', ['안 가야 함'])], edges: [edge('a', 'b')] } });
  const w3 = await poll(async () => { const v = await view(c3.id); return v.conv.run?.waiting && v; });
  const t3 = Date.now();
  const v3 = await poll(async () => { const v = await view(c3.id); return v.conv.run?.status === 'stopped' && v; }, WAIT_MS + 8000);
  log('W3 신호 끊김 상한 = 실패 한 줄 · 다음 단계 안 감', !!w3 && !!v3 && /하위 agent가 .*분 동안 소식이 없어 멈췄어요/.test(v3.conv.run.error || '') && v3.conv.run.at === 'a' && cards(v3).length === 1
    && !('waiting' in v3.conv.run) && Date.now() - t3 >= WAIT_MS - 1500, `${JSON.stringify(v3?.conv?.run)} · ${Date.now() - t3}ms`);
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  osx.killTree(srv, { wait: true });
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
