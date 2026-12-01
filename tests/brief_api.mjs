// AI 대화 제목·글별 요약(brief) 시험 (server/agents/workspace.mjs aiBrief·fillBriefs). 진짜 claude는 부르지 않음: 가짜 claude(tests/fake-claude.mjs)가 구조화 출력 호출에 'B:'+앞 8자(제목은 'T:'+앞 8자)로 답함
// B1 긴 글 → brief 저장 + 첫 글이면 AI 제목 · B2 짧은 글(20자 이하) → brief = 글 그대로(모델 안 부름), 제목은 그래도 AI
// B3 직접 고친 제목은 안 덮음 (autoTitle과 다른 제목·기본 아닌 제목) · B4 둘째 글은 제목 안 바꿈
// B5 계획 보내기 → plan.brief + 첫 단계 글 brief + AI 제목 · B6 backfill(빠진 것만, 짧은 글 그대로, 다시 하면 0) · B7 주인 아님 403 · 동시 409 · 실패 502 뒤 429
// 사용: node tests/brief_api.mjs   (PORT=4315 기본, TEST_DIR로 임시 폴더 지정)
import { spawn, execSync } from 'node:child_process';
import { seedStore } from './seed.mjs';
import { fakeEngineEnv } from './seed.mjs'; // 가짜 엔진 환경 (기본 = 가짜 claude만 설치, ENGINES=codex = 가짜 codex만)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-brief-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`;
// 미리 심은 대화: 직접 고친 제목 · 'AI 제목 뒤 직접 고침' · backfill용 글(brief 없음)
const T0 = '2026-11-24T00:00:00.000Z', cv = (id, title, extra = {}) => ({ id, title, projectId: null, owner: ME, createdAt: T0, updatedAt: T0, ...extra });
const hm = (id, conv, text) => ({ id, channelId: 'conv:' + conv, createdAt: T0, author: ME, authorType: 'human', text });
await seedStore(DIR, ({ version: 1, people: [{ handle: '@나', name: '나' }, { handle: '@남', name: '남' }],
  convs: [cv('CONV-manual', '내가 붙인 제목'), cv('CONV-renamed', '고친 제목', { autoTitle: '옛 자동 제목' }), cv('CONV-fill', '채우기'), cv('CONV-run', '동시'), cv('CONV-fail', '실패')],
  messages: [hm('M1', 'CONV-fill', '짧은 글'), hm('M2', 'CONV-fill', '이 글은 스무 자를 훨씬 넘기는 아주 긴 첫 번째 글입니다'), hm('M3', 'CONV-fill', '두 번째로 길게 쓴 글이라서 요약이 필요합니다 정말로'),
    { id: 'M4', channelId: 'conv:CONV-fill', createdAt: T0, author: 'agent', authorType: 'agent', text: '답' },
    hm('M5', 'CONV-run', '동시에 두 번 부르면 하나는 막혀야 하는 긴 글이라서 요약 필요'), hm('M6', 'CONV-fail', 'BRIEFFAIL 이 글은 요약이 실패하도록 만든 긴 글입니다 정말')] }));
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, ms = 10000) => { for (let t = 0; t < ms; t += 150) { const v = await fn(); if (v) return v; await sleep(150); } return fn(); };
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: path.join(DIR, 'home'), LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0',
  ...fakeEngineEnv(ROOT) };
delete env.WORKFLOW_AGENT_MOCK;
let srvLog = '';
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
srv.stderr.on('data', (d) => { srvLog += d; });
const api = async (method, p, body) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { raw: t }; } return { status: r.status, body: j }; };
const view = async (id) => (await api('GET', `/api/convs/${id}/messages?${Q}`)).body;
const newConv = async () => (await api('POST', '/api/convs', { as: ME })).body.conv;
const send = async (id, text) => (await api('POST', `/api/convs/${id}/messages`, { as: ME, text })).body.message;
const humanOf = async (id, text) => (await view(id)).messages.find((m) => m.authorType === 'human' && m.text === text);
const titleOf = async (id) => (await view(id)).conv.title;
const B = (s) => ('B:' + s.slice(0, 8)).trim(), TI = 'T:AI'; // 가짜 claude는 글에 AITITLE이 있을 때만 제목 'T:AI'를 돌려줌

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }

  // B1 긴 글: 바로는 앞 30자 제목 → 곧 AI 제목, 글에 brief
  const long1 = '이번 분기 매출 보고서를 정리해서 표로 만들어 줘 부탁해요 AITITLE';
  const c1 = await newConv(); await send(c1.id, long1);
  const m1 = await poll(async () => { const m = await humanOf(c1.id, long1); return m?.brief && m; });
  const t1 = await poll(async () => { const t = await titleOf(c1.id); return t === TI && t; });
  log('B1 긴 글: brief 저장 + 첫 글 AI 제목', m1?.brief === B(long1) && t1 === TI, `${m1?.brief} | ${await titleOf(c1.id)}`);

  // B4 둘째 글: brief만, 제목 그대로
  const long2 = '그 표에서 둘째 열을 빼고 합계 행을 추가해서 다시 보여 줘 제발요';
  await send(c1.id, long2);
  const m2 = await poll(async () => { const m = await humanOf(c1.id, long2); return m?.brief && m; });
  log('B4 둘째 글: brief만, 제목 그대로', m2?.brief === B(long2) && (await titleOf(c1.id)) === TI, `${m2?.brief} | ${await titleOf(c1.id)}`);

  // B2 짧은 글: brief = 글 그대로, 제목은 AI
  const c2 = await newConv(); await send(c2.id, '매출 요약 AITITLE');
  const m3 = await poll(async () => { const m = await humanOf(c2.id, '매출 요약 AITITLE'); return m?.brief && m; });
  const t2 = await poll(async () => { const t = await titleOf(c2.id); return t === TI && t; });
  log('B2 짧은 글: brief = 글 그대로 · 제목은 AI', m3?.brief === '매출 요약 AITITLE' && !!t2, `${m3?.brief} | ${await titleOf(c2.id)}`);

  // B3 직접 고친 제목은 그대로 (brief는 저장)
  const long3 = '직접 제목을 붙인 대화에 보내는 아주 길고 긴 첫 번째 글입니다 AITITLE';
  await send('CONV-manual', long3); await send('CONV-renamed', long3);
  const m4 = await poll(async () => { const m = await humanOf('CONV-manual', long3); return m?.brief && m; });
  const m5 = await poll(async () => { const m = await humanOf('CONV-renamed', long3); return m?.brief && m; });
  log('B3 직접 고친 제목은 안 덮음', m4?.brief === B(long3) && m5?.brief === B(long3) && (await titleOf('CONV-manual')) === '내가 붙인 제목' && (await titleOf('CONV-renamed')) === '고친 제목', `${await titleOf('CONV-manual')} | ${await titleOf('CONV-renamed')}`);

  // B5 계획 보내기
  const c5 = await newConv();
  const plan = { nodes: [{ id: 'a', kind: 'step', name: '조사하기', items: [{ type: 'query', text: '시장 규모와 경쟁사를 자세히 조사해 줘 AITITLE' }], pos: { x: 0, y: 0 } }], edges: [] };
  const pr = await api('POST', `/api/convs/${c5.id}/plan`, { as: ME, plan });
  const pt = '조사하기: 시장 규모와 경쟁사를 자세히 조사해 줘 AITITLE';
  const v5 = await poll(async () => { const v = await view(c5.id); const sm = v.messages.find((m) => m.planStep); return v.conv.plans?.[0]?.brief && sm?.brief && v.conv.title === TI && v; });
  log('B5 계획: plan.brief · 첫 단계 글 brief · AI 제목', pr.status === 201 && v5?.conv.plans[0].brief === B(pt) && v5.messages.find((m) => m.planStep).brief === B(pt), `${pr.status} ${v5?.conv.plans?.[0]?.brief} | ${v5?.conv.title}`);

  // B6 backfill: 빠진 사람 글만 (짧은 글 = 그대로, 긴 글 = 한 번에 모델), 다시 하면 0
  const f1 = await api('POST', '/api/convs/CONV-fill/briefs', { as: ME });
  const fm = (await view('CONV-fill')).messages;
  const ids = (id) => fm.find((m) => m.id === id);
  const f2 = await api('POST', '/api/convs/CONV-fill/briefs', { as: ME });
  log('B6 backfill', f1.status === 200 && f1.body.updated === 3 && ids('M1').brief === '짧은 글' && ids('M2').brief === B(ids('M2').text) && ids('M3').brief === B(ids('M3').text) && !ids('M4').brief && f2.status === 200 && f2.body.updated === 0,
    `${JSON.stringify(f1.body)} ${JSON.stringify(f2.body)} ${JSON.stringify(fm.map((m) => [m.id, m.brief]))}`);

  // B7 주인 아님 403 · 동시 실행 409 · 실패 502 → 바로 다시 429
  const forb = await api('POST', '/api/convs/CONV-fill/briefs', { as: '@남' });
  const [r1, r2] = await Promise.all([api('POST', '/api/convs/CONV-run/briefs', { as: ME }), api('POST', '/api/convs/CONV-run/briefs', { as: ME })]);
  const bad = await api('POST', '/api/convs/CONV-fail/briefs', { as: ME }), again = await api('POST', '/api/convs/CONV-fail/briefs', { as: ME });
  log('B7 403 · 동시 409 · 실패 502 뒤 429', forb.status === 403 && [r1.status, r2.status].sort().join() === '200,409' && bad.status === 502 && again.status === 429, `${forb.status} ${r1.status}/${r2.status} ${bad.status} ${again.status}`);
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  try { execSync(`taskkill /pid ${srv.pid} /T /F`, { stdio: 'ignore' }); } catch {}
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
