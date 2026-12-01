// btw 서버 시험 (12-01 G5, docs/specs/ui-fixes-build-v2.md 6절 G5). 진짜 claude·codex 없음: 가짜 엔진 (ENGINES 세 상태 모두)
// Claude /btw = control_request side_question (가짜 claude가 같은 모양으로 답: 'btw 답: <질문> (앞 <앞 질문 수>)')
// B1 메인 턴(SLOW)이 도는 중 btw → 메인이 끝나기 전에 답 (conv.btw done) · 메인 대화 기록에는 질문·답 없음
// B2 다음 btw = 앞 질문·답을 엔진에 같이 줌 (앞 1) · 실패 답 = failed + 한 줄
// B3 세션이 없는 대화(처음) = 메인 말과 같은 세션을 띄워 답
// B3b 조각 = 메인 말과 같은 펼친 글(partsToAI)로 질문 뒤에
// B4 btw 기록은 GET …/btw 한 곳 (대화 목록·GET messages의 conv에는 없음) · 주인만 · 빈 글 400
// B5 곁 질문이 없는 엔진(Codex) = side false · POST 400 NOT_SUPPORTED
// 사용: node tests/btw_api.mjs   (PORT=4315 기본, TEST_DIR로 임시 폴더 지정)
import { spawn, execSync } from 'node:child_process';
import { seedStore, fakeEngineEnv } from './seed.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-btw-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });

const ME = '@나', OTHER = '@남';
await seedStore(DIR, { people: [{ handle: ME, name: '나' }, { handle: OTHER, name: '남' }] });
const UI_SECRET = 'ui-' + Math.random().toString(36).slice(2);
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${ok ? '' : detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, ms = 15000) => { for (let t = 0; t < ms; t += 100) { const v = await fn(); if (v) return v; await sleep(100); } return fn(); };
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: path.join(DIR, 'home'), ACORA_UI_SECRET: UI_SECRET, ACORA_TEST_HOOKS: '1', LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0',
  ...fakeEngineEnv(ROOT) };
delete env.AGENT_PERMISSION_MODE; delete env.WORKFLOW_AGENT_MOCK;
const CLAUDE = (process.env.ENGINES || 'claude').split(',').map((s) => s.trim())[0] === 'claude'; // 대화 엔진 = 설치된 첫 엔진
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
let srvLog = ''; srv.stderr.on('data', (d) => { srvLog += d; });
const api = async (method, p, body) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
const Q = `as=${encodeURIComponent(ME)}`;
const btwOf = async (id, as = ME) => api('GET', `/api/convs/${id}/btw?as=${encodeURIComponent(as)}`);
const settled = (id, n) => poll(async () => { const b = (await btwOf(id)).body.btw || []; return b.length === n && b.every((x) => x.status !== 'pending') && b; });
const msgsOf = async (id) => (await api('GET', `/api/convs/${id}/messages?${Q}`)).body;

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }
  const ag = (await api('POST', '/api/agents', { as: ME, name: '조사원', role: '시험' })).body.agent;
  const c = (await api('POST', '/api/convs', { as: ME, projectId: ag.id })).body.conv;

  if (CLAUDE) {
    // B1 메인이 도는 중
    await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text: 'SLOW:2500 오래 걸리는 일' });
    await poll(async () => (await msgsOf(c.id)).working);
    const p1 = await api('POST', `/api/convs/${c.id}/btw`, { as: ME, text: '비밀 낱말?' });
    const b1 = await settled(c.id, 1), workingAtAnswer = (await msgsOf(c.id)).working;
    await poll(async () => !(await msgsOf(c.id)).working);
    const texts = ((await msgsOf(c.id)).messages || []).map((m) => m.text).join('|');
    log('B1 메인 턴 중 btw → 메인 끝 전에 답 · 메인 대화 기록에 없음', p1.status === 200 && /^BTW/.test(p1.body.id || '') && b1 && b1[0].id === p1.body.id && b1[0].q === '비밀 낱말?' && b1[0].status === 'done'
      && b1[0].a === 'btw 답: 비밀 낱말? (앞 0)' && workingAtAnswer === true && !/btw 답|비밀 낱말/.test(texts) && /오래 걸리는 일/.test(texts), JSON.stringify({ p1, b1, workingAtAnswer, texts }));

    // B2 앞 질문 같이 · 실패
    await api('POST', `/api/convs/${c.id}/btw`, { as: ME, text: '두 번째?' });
    await api('POST', `/api/convs/${c.id}/btw`, { as: ME, text: 'BTWFAIL 세 번째' });
    const b2 = await settled(c.id, 3);
    log('B2 다음 btw = 앞 질문·답 같이 (앞 1) · 실패 = failed 한 줄 (기록에 남고 다음에 안 줌)', b2 && b2[1].a === 'btw 답: 두 번째? (앞 1)' && b2[2].status === 'failed' && b2[2].error === 'side_question failed' && !b2[2].a, JSON.stringify(b2));

    // B3 세션 없는 대화
    const c2 = (await api('POST', '/api/convs', { as: ME, projectId: ag.id })).body.conv;
    const p3 = await api('POST', `/api/convs/${c2.id}/btw`, { as: ME, text: '처음 질문' });
    const b3 = await settled(c2.id, 1);
    log('B3 세션 없는 대화 = 같은 세션을 띄워 답', p3.status === 200 && b3 && b3[0].a === 'btw 답: 처음 질문 (앞 0)' && ((await msgsOf(c2.id)).messages || []).length === 0, JSON.stringify({ p3, b3 }));

    // B3b 조각 (입력칸 + · workflow): 메인 말과 같은 펼친 글로 질문 뒤에 · 기록에는 조각 그대로
    await api('POST', `/api/convs/${c2.id}/btw`, { as: ME, text: '조각 질문', parts: [{ type: 'quote', text: '인용 글', source: '메모' }] });
    const b3b = await settled(c2.id, 2), bad = await api('POST', `/api/convs/${c2.id}/btw`, { as: ME, text: 'x', parts: [{ type: 'nope' }] });
    log('B3b 조각 = 펼친 글(attachments·quote)로 질문 뒤에 · 기록 parts 그대로 · 틀린 조각 400', b3b && /^btw 답: 조각 질문\n\n<attachments[\s\S]*<quote source="메모">\n인용 글\n<\/quote>[\s\S]*\(앞 1\)$/.test(b3b[1].a) && b3b[1].q === '조각 질문' && b3b[1].parts?.[0]?.type === 'quote' && bad.status === 400, JSON.stringify({ b3b, bad }));

    // B4 한 곳 · 주인만 · 빈 글
    const list = (await api('GET', `/api/convs?${Q}`)).body.convs || [], m4 = await msgsOf(c.id);
    const other = await btwOf(c.id, OTHER), otherPost = await api('POST', `/api/convs/${c.id}/btw`, { as: OTHER, text: 'x' }), empty = await api('POST', `/api/convs/${c.id}/btw`, { as: ME, text: '  ' });
    log('B4 btw 기록 = GET …/btw 한 곳 · side true · 주인만 · 빈 글 400', list.some((x) => x.id === c.id) && list.every((x) => !('btw' in x)) && m4.conv && !('btw' in m4.conv) && (await btwOf(c.id)).body.side === true
      && other.status === 403 && otherPost.status === 403 && empty.status === 400, JSON.stringify([other.status, otherPost.status, empty.status]));
  } else {
    // B5 Codex: 곁 질문 없음
    const g = await btwOf(c.id), p5 = await api('POST', `/api/convs/${c.id}/btw`, { as: ME, text: '질문' });
    log('B5 곁 질문 없는 엔진 = side false · POST 400 NOT_SUPPORTED · 기록 안 생김', g.status === 200 && g.body.side === false && p5.status === 400 && /NOT_SUPPORTED/.test(JSON.stringify(p5.body)) && ((await btwOf(c.id)).body.btw || []).length === 0, JSON.stringify({ g, p5 }));
  }
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  try { execSync(`taskkill /pid ${srv.pid} /T /F`, { stdio: 'ignore' }); } catch {}
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
