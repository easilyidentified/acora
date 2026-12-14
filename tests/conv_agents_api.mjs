// 채팅 옆 패널 서버 시험 (12-01 E, docs/specs/sidebar-automation-build-v1.md 11번). 진짜 claude·codex 없음: 가짜 엔진 (ENGINES 세 상태 모두)
// A1 하위 agent = 대화 기록 conv.agents 한 칸: 가짜 엔진 'SUBAGENT:2' → GET /api/convs/:id/agents 두 개 (상태 done · 설명 · 지시 · 대화 덩이: 도구 한 줄·글) · Claude는 종류 칸
// A2 도는 하위 agent ('SUBRUN') = status running, 끝 없음
// A3 하위 agent 기록은 GET …/agents 한 곳: 대화 목록·GET messages의 conv에는 없음 · 다른 사람 = 403
// A5 뒤 작업 하나 멈춤 (v14, Claude만: stop_task): 실시간 값 bg = 엔진 목록 · 멈춤 버튼(턴 없음) = 0, 하위 agent 그대로 · POST …/stop {task} = 1 → 그 agent stopped·bg 빔 · 모르는 id = 1이지만 아무것도 안 바뀜 (진짜 Claude도 성공 답)
// A4 아티팩트 '이 대화': AI 도구 artifact_save(대화 안) = 그 대화 id가 적힘 · 사람이 저장한 것 = convId 없음 (agent 쪽에만)
// 사용: node tests/conv_agents_api.mjs   (PORT=4315 기본, TEST_DIR로 임시 폴더 지정)
import { spawn } from 'node:child_process';
import osx from '../shared/os.cjs';
import { seedStore, fakeEngineEnv } from './seed.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-conv-agents-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });

const ME = '@나', OTHER = '@남';
await seedStore(DIR, { people: [{ handle: ME, name: '나' }, { handle: OTHER, name: '남' }] });
const UI_SECRET = 'ui-' + Math.random().toString(36).slice(2);
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${ok ? '' : detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, ms = 15000) => { for (let t = 0; t < ms; t += 150) { const v = await fn(); if (v) return v; await sleep(150); } return fn(); };
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: path.join(DIR, 'home'), ACORA_UI_SECRET: UI_SECRET, ACORA_TEST_HOOKS: '1', LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0',
  ...fakeEngineEnv(ROOT) };
delete env.AGENT_PERMISSION_MODE; delete env.WORKFLOW_AGENT_MOCK;
const CLAUDE = (process.env.ENGINES || 'claude').split(',').map((s) => s.trim())[0] === 'claude'; // 대화 엔진 = 설치된 첫 엔진
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
let srvLog = ''; srv.stderr.on('data', (d) => { srvLog += d; });
const api = async (method, p, body, headers = {}) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
const Q = `as=${encodeURIComponent(ME)}`, H = { origin: BASE, 'x-acora-ui': UI_SECRET };
const agentsOf = async (id, as = ME) => api('GET', `/api/convs/${id}/agents?as=${encodeURIComponent(as)}`);
const idle = (id) => poll(async () => !(await api('GET', `/api/convs/${id}/messages?${Q}`)).body.working);

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }
  const ag = (await api('POST', '/api/agents', { as: ME, name: '조사원', role: '시험' })).body.agent;
  const c = (await api('POST', '/api/convs', { as: ME, projectId: ag.id })).body.conv;

  // A1 하위 agent 두 개, 끝남
  await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text: 'SUBAGENT:2' });
  await idle(c.id);
  const l1 = await poll(async () => { const a = (await agentsOf(c.id)).body.agents || []; return a.length === 2 && a.every((x) => x.status === 'done') && a.every((x) => x.messages.length) && a; });
  const a0 = l1 && l1[0], blocks = a0 ? a0.messages.flatMap((m) => m.blocks) : [];
  log('A1 하위 agent = conv.agents (상태·설명·지시·대화 덩이)', !!l1 && l1.length === 2 && a0.description && a0.prompt && a0.startedAt && a0.endedAt && a0.background === true
    && (CLAUDE ? a0.type === 'general-purpose' && a0.summary === '6' && a0.usage?.tokens > 0 : a0.type === '' && a0.summary === '6')
    && blocks.some((b) => b.type === 'tool' && b.name === 'WebSearch' && b.input === 'banana 철자') && blocks.some((b) => b.type === 'text' && b.text === '6')
    && !blocks.some((b) => b.type === 'thinking'), JSON.stringify(l1).slice(0, 800));

  // A2 도는 하위 agent
  await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text: 'SUBAGENT:1 SUBRUN' });
  await idle(c.id);
  const l2 = await poll(async () => { const a = (await agentsOf(c.id)).body.agents || []; return a.length === 3 && a; });
  log('A2 도는 하위 agent = running (끝 시각 없음)', !!l2 && l2[2].status === 'running' && !l2[2].endedAt && l2[0].status === 'done', JSON.stringify(l2 && l2.map((x) => [x.id, x.status])));

  // A5 뒤 작업 하나 멈춤
  if (CLAUDE) {
    const run = l2 && l2[2];
    const bg0 = (await api('GET', `/api/convs/${c.id}/messages?${Q}`)).body.bg || [];
    const plain = (await api('POST', `/api/convs/${c.id}/stop`, { as: ME }, H)).body;
    const still = ((await agentsOf(c.id)).body.agents || []).find((x) => x.id === run?.id)?.status;
    const no = (await api('POST', `/api/convs/${c.id}/stop`, { as: ME, task: 'a-nope' }, H)).body;
    const still2 = ((await agentsOf(c.id)).body.agents || []).find((x) => x.id === run?.id)?.status;
    const yes = (await api('POST', `/api/convs/${c.id}/stop`, { as: ME, task: run?.id }, H)).body;
    const st5 = await poll(async () => { const a = ((await agentsOf(c.id)).body.agents || []).find((x) => x.id === run?.id); const m = (await api('GET', `/api/convs/${c.id}/messages?${Q}`)).body; return a?.status === 'stopped' && !(m.bg || []).length && a; }, 5000);
    log('A5 뒤 작업 하나 멈춤: bg 목록 · 멈춤 버튼은 안 끊음 · {task} = 그것만 stopped · 모르는 id = 그대로', bg0.length === 1 && bg0[0].id === run?.id && plain.stopped === 0 && still === 'running' && no.stopped === 1 && still2 === 'running' && yes.stopped === 1 && !!st5,
      JSON.stringify({ bg0, plain, still, no, yes, st5: st5 && st5.status }));
    // A5b (W1, docs/specs/workflow-control-v0.md) 멈춘 agent를 같은 id로 다시 시작 (Claude SendMessage 이어 돌리기) → running, 끝 시각 지움
    await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text: `SUBAGAIN:${+String(run?.id || '').slice(1)}` }, H);
    const back = await poll(async () => { const a = ((await agentsOf(c.id)).body.agents || []).find((x) => x.id === run?.id); return a?.status === 'running' && a; }, 5000);
    log('A5b 멈춘 agent 같은 id로 다시 시작 = running', !!back && !back.endedAt, JSON.stringify(((await agentsOf(c.id)).body.agents || []).find((x) => x.id === run?.id)));
  }

  // A3 한 곳에서만 · 주인만
  const list = (await api('GET', `/api/convs?${Q}`)).body.convs || [], msgs = (await api('GET', `/api/convs/${c.id}/messages?${Q}`)).body;
  const other = await agentsOf(c.id, OTHER);
  log('A3 하위 agent 기록 = GET …/agents 한 곳 · 주인만', list.some((x) => x.id === c.id) && list.every((x) => !('agents' in x)) && msgs.conv && !('agents' in msgs.conv) && other.status === 403, `${other.status}`);

  // A4 아티팩트 '이 대화'
  await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text: 'MCP:artifact_save' });
  await idle(c.id);
  const human = await api('POST', `/api/projects/${ag.id}/dashboards`, { as: ME, kind: 'html', title: '사람 저장', html: '<!DOCTYPE html><p>x</p>' }, H);
  const ds = await poll(async () => { const r = (await api('GET', `/api/projects/${ag.id}/dashboards?${Q}`)).body; return Array.isArray(r) && r.length === 2 && r; });
  const fromConv = ds && ds.find((x) => x.title === '대화 아티팩트'), byHuman = ds && ds.find((x) => x.title === '사람 저장');
  log('A4 artifact_save = 만든 대화 id · 사람이 저장한 것 = 없음', human.status === 201 && fromConv?.convId === c.id && byHuman && byHuman.convId === null, JSON.stringify(ds) + ' ' + human.status);
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  osx.killTree(srv, { wait: true });
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
