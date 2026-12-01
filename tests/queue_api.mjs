// 대화 대기열·멈춤·진행 한 줄 시험 (docs/specs/batch-night-3.md [마]). 진짜 claude는 부르지 않음: 가짜 claude(tests/fake-claude.mjs)
// 'SLOW:<ms>' 글 = WebSearch(환율) 쓰는 척하고 ms 뒤 답 (그사이 멈춤이면 바로 끝)
// Q1 진행 한 줄 쉬운 말('웹 검색 중 · 환율') · Q2 답하는 중에 보낸 말 = 대기열 · Q3 대기 취소 (글도 지움, 두 번째는 404, 남의 것 거절)
// Q4 멈춤 = 지금 답만 멈춤, 대기열은 남아 이어 처리 · Q5 doingOf 표 (도구 이름 → 쉬운 말)
// 사용: node tests/queue_api.mjs   (PORT=4315 기본, TEST_DIR로 임시 폴더 지정)
import { spawn, execSync } from 'node:child_process';
import { seedStore } from './seed.mjs';
import { fakeEngineEnv } from './seed.mjs'; // 가짜 엔진 환경 (기본 = 가짜 claude만 설치, ENGINES=codex = 가짜 codex만)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { doingOf } from '../server/agents/workspace.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-queue-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
await seedStore(DIR, ({ version: 1, people: [{ handle: '@나', name: '나' }, { handle: '@남', name: '남' }] }));
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, ms = 8000) => { for (let t = 0; t < ms; t += 100) { const v = await fn(); if (v) return v; await sleep(100); } return fn(); };
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: path.join(DIR, 'home'), LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0',
  ...fakeEngineEnv(ROOT) };
delete env.WORKFLOW_AGENT_MOCK;
let srvLog = '';
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
srv.stderr.on('data', (d) => { srvLog += d; });
const api = async (method, p, body) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { raw: t }; } return { status: r.status, body: j }; };
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`;
const view = async (id) => (await api('GET', `/api/convs/${id}/messages?${Q}`)).body;
const send = (id, text) => api('POST', `/api/convs/${id}/messages`, { as: ME, text });

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }
  const conv = (await api('POST', '/api/convs', { as: ME })).body.conv;

  // Q1 진행 한 줄
  await send(conv.id, 'SLOW:5000 첫째');
  const v1 = await poll(async () => { const v = await view(conv.id); return v.working && v.doing === '웹 검색 중 · 환율' && v; });
  log('Q1 진행 한 줄 쉬운 말', !!v1, `doing "${v1?.doing ?? (await view(conv.id)).doing}"`);

  // Q2 대기열
  const m2 = (await send(conv.id, '둘째')).body.message, m3 = (await send(conv.id, '셋째')).body.message;
  const v2 = await poll(async () => { const v = await view(conv.id); return v.queue?.length === 2 && v; }, 3000);
  log('Q2 답하는 중에 보낸 말 = 대기열', !!v2 && v2.queue[0] === m2?.id && v2.queue[1] === m3?.id && v2.working, JSON.stringify(v2?.queue));

  // Q3 대기 취소
  const other = await api('DELETE', `/api/convs/${conv.id}/queue/${m3.id}?as=${encodeURIComponent('@남')}`);
  const del = await api('DELETE', `/api/convs/${conv.id}/queue/${m3.id}?${Q}`);
  const again = await api('DELETE', `/api/convs/${conv.id}/queue/${m3.id}?${Q}`);
  const v3 = await view(conv.id);
  log('Q3 대기 취소', other.status !== 200 && del.status === 200 && again.status === 404 && v3.queue.length === 1 && v3.queue[0] === m2.id && !v3.messages.some((m) => m.id === m3.id),
    `남 ${other.status} · 취소 ${del.status} · 다시 ${again.status} · 남은 ${JSON.stringify(v3.queue)}`);

  // Q4 멈춤 = 지금 답만, 대기열은 이어 처리
  const st = await api('POST', `/api/convs/${conv.id}/stop`, { as: ME });
  const done = await poll(async () => { const v = await view(conv.id); return !v.working && v.messages.filter((m) => m.authorType === 'agent').length >= 2 && v; }, 8000);
  const agents = (done?.messages || []).filter((m) => m.authorType === 'agent');
  log('Q4 멈춤 = 지금 답만 · 대기열 이어 처리', st.body.stopped === 1 && agents[0]?.stopped === true && /둘째$/.test(agents[1]?.text || '') && !agents.some((m) => m.text.includes('셋째')) && done.queue.length === 0,
    agents.map((m) => m.text).join(' | '));

  // Q6 (11-25) 턴 맞추기: 내 글 앞에 다른 턴의 결과가 끼어들어도 내 글의 답은 내 답 ('(답 없음)'·한 칸 밀림 없음), 끼어든 답은 따로 글
  const c6 = (await api('POST', '/api/convs', { as: ME })).body.conv;
  await api('POST', `/api/convs/${c6.id}/messages`, { as: ME, text: 'FOREIGN: 내 질문' });
  const d6 = await poll(async () => { const d = (await api('GET', `/api/convs/${c6.id}/messages?${Q}`)).body; return !d.working && d.messages.filter((m) => m.authorType === 'agent').length >= 2 && d; });
  const a6 = (d6?.messages || []).filter((m) => m.authorType === 'agent').map((m) => m.text);
  log('Q6 끼어든 턴은 따로, 내 답은 내 글에', a6.length === 2 && a6[0] === '백그라운드 작업 알림 답' && /^가짜 답: .*내 질문$/.test(a6[1]) && !a6.some((t) => t.includes('답 없음')), a6.join(' | '));

  // Q5 도구 이름 → 쉬운 말
  const cases = [[doingOf('Read', { file_path: 'C:\\자료\\매출.csv' }), '파일 읽는 중 · 매출.csv'], [doingOf('WebSearch', { query: '환율' }), '웹 검색 중 · 환율'],
    [doingOf('Bash', { command: 'rm -rf x' }), '명령 실행 중 · rm -rf x'], [doingOf('PowerShell', { command: 'ls', description: '폴더 보기' }), '명령 실행 중 · 폴더 보기'], [doingOf('Agent', { description: '자료 조사' }), '일 나눠 맡기는 중 · 자료 조사'], [doingOf('mcp__acora__dashboard_save', {}), '아티팩트 저장 중'], [doingOf('Zzz', {}), '작업 중']];
  log('Q5 도구 이름 → 쉬운 말', cases.every(([a, b]) => a === b), cases.map(([a]) => a).join(' / '));
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  try { execSync(`taskkill /pid ${srv.pid} /T /F`, { stdio: 'ignore' }); } catch {}
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
