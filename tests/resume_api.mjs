// workflow 중단 → 재개 서버 시험 (11-29 Track H). 진짜 claude는 부르지 않음: 가짜 claude(tests/fake-claude.mjs)
// R1 중단해도 멈춘 자리(at·done) 남음 · 중단 뒤 말 = 보통 대화(대기 아님, workflow는 그대로 멈춤) · POST …/plan/resume = 멈춘 단계부터 다시 → 끝까지
// R2 틀린 상태 재개 = 오류 (도는 중 409 PLAN_RUNNING · 끝남·없음 409 NOT_STOPPED · 남의 대화 403)
// R3 서버 재시작으로 멈춘 workflow도 같은 재개
// R4 말로 재개: 가짜 claude가 앱 도구 workflow_resume을 부름 → 같은 재개 · 멈춘 workflow 없으면 도구 오류 글
// R5 빠른 중단→재개 반복 = 같은 단계 두 번 안 감 (run.seq) · R6 확인 대기 중 재시작 → 멈춤 표시 없이 중단 → 재개
// 사용: node tests/resume_api.mjs   (PORT=4315 기본, TEST_DIR로 임시 폴더 지정)
import { spawn, execSync } from 'node:child_process';
import { seedStore } from './seed.mjs';
import { fakeEngineEnv } from './seed.mjs'; // 가짜 엔진 환경 (기본 = 가짜 claude만 설치, ENGINES=codex = 가짜 codex만, claude,codex = 둘 다)
import { CAPS as ENGINE_CAPS } from './engine-view.mjs'; // 시험 대화의 엔진이 스스로 밝힌 것 (병렬 묶음 = parallelSubagents 엔진만 한 턴)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-resume-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
await seedStore(DIR, ({ version: 1, people: [{ handle: '@나', name: '나' }, { handle: '@남', name: '남' }] }));
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, ms = 12000) => { for (let t = 0; t < ms; t += 100) { const v = await fn(); if (v) return v; await sleep(100); } return fn(); };
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: path.join(DIR, 'home'), LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0',
  ...fakeEngineEnv(ROOT) };
delete env.WORKFLOW_AGENT_MOCK;
let srvLog = '', srv = null;
const up = async () => {
  srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
  srv.stderr.on('data', (d) => { srvLog += d; });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) return; } catch {} await sleep(250); }
};
const down = () => { try { execSync(`taskkill /pid ${srv.pid} /T /F`, { stdio: 'ignore' }); } catch {} };
const api = async (method, p, body) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { raw: t }; } return { status: r.status, body: j }; };
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`;
const view = async (id) => (await api('GET', `/api/convs/${id}/messages?${Q}`)).body;
const newConv = async () => (await api('POST', '/api/convs', { as: ME })).body.conv;
const step = (id, name, text) => ({ id, kind: 'step', name, items: [{ type: 'query', text }], pos: { x: 0, y: 0 } });
const edge = (a, b) => ({ from: [a, 'out'], to: [b, 'in'] });
const kind = (m) => (m.planStep ? 'S' : m.authorType === 'human' ? 'H' : 'A');
const brief = (ms) => ms.map((m) => `${kind(m)}${m.planStep ? `(${m.planStep.nodeId})` : ""}:${m.text.replace(/\n/g, '/').slice(0, 36)}`).join(' | ');
// 3단계: 둘째 단계가 오래 걸림 (그사이 중단)
const plan3 = (slow) => ({ nodes: [{ id: 's', kind: 'start' }, step('a', '자료', '첫 단계'), step('b', '분석', `SLOW:${slow} 둘째 단계`), step('c', '정리', '셋째 단계')], edges: [edge('s', 'a'), edge('a', 'b'), edge('b', 'c')] });
const done = (r) => (r?.done || []).map((x) => x.nodeId).join(',');
// 둘째 단계(b)가 도는 중이 될 때까지
const atB = (id) => poll(async () => { const v = await view(id); return v.conv.run?.at === 'b' && v.working && v.messages.some((m) => m.planStep?.nodeId === 'b') && v; });

try {
  await up();

  // R1 중단 → 독립 질문 → 재개
  const c1 = await newConv();
  await api('POST', `/api/convs/${c1.id}/plan`, { as: ME, plan: plan3(2500) });
  await atB(c1.id);
  const st = await api('POST', `/api/convs/${c1.id}/plan/stop`, { as: ME });
  const vs = await poll(async () => { const v = await view(c1.id); return !v.working && v.messages.some((m) => m.stopped) && v; });
  const kept = vs?.conv.run.status === 'stopped' && vs.conv.run.at === 'b' && done(vs.conv.run) === 'a';
  const q = (await api('POST', `/api/convs/${c1.id}/messages`, { as: ME, text: '독립 질문 환율은?' })).body.message;
  const vq = await view(c1.id);
  const va = await poll(async () => { const v = await view(c1.id); return !v.working && /독립 질문 환율은\?$/.test(v.messages.at(-1)?.text || '') && v.messages.at(-1).authorType === 'agent' && v; });
  log('R1a 중단해도 자리 남음 · 중단 뒤 말 = 보통 대화 (대기 아님, workflow 그대로 멈춤)', st.body.stopped === 1 && kept && !vq.queue?.length && !!va && va.conv.run.status === 'stopped' && va.conv.run.at === 'b' && done(va.conv.run) === 'a'
    && !va.messages.some((m) => m.text.includes('셋째 단계')), `${st.body.stopped} · ${JSON.stringify(vs?.conv.run)} · 대기 ${JSON.stringify(vq.queue)} · ${brief(va?.messages || [])}`);
  const rs = await api('POST', `/api/convs/${c1.id}/plan/resume`, { as: ME });
  const vr = await poll(async () => { const v = await view(c1.id); return v.conv.run?.status === 'done' && !v.working && v; });
  const ms = vr?.messages || [], qi = ms.findIndex((m) => m.id === q?.id), bCards = ms.filter((m) => m.planStep?.nodeId === 'b');
  log('R1b 재개 = 멈춘 단계(b)부터 다시 (두 번째 카드 = 다시 1) → c까지 done', rs.status === 200 && !!vr && done(vr.conv.run) === 'a,b,c' && bCards.length === 2 && ms.indexOf(bCards[1]) > qi && !bCards[0].planStep.retry && bCards[1].planStep.retry === 1
    && ms.filter((m) => m.planStep?.nodeId === 'a').length === 1 && ms.at(-2)?.planStep?.nodeId === 'c' && /셋째 단계$/.test(ms.at(-1)?.text || '') && !vr.conv.run.error,
  `${rs.status} ${JSON.stringify(rs.body)} · ${JSON.stringify(vr?.conv.run)} · ${brief(ms)}`);

  // R2 틀린 상태
  const again = await api('POST', `/api/convs/${c1.id}/plan/resume`, { as: ME }); // 끝난 workflow
  const c2 = await newConv();
  const none = await api('POST', `/api/convs/${c2.id}/plan/resume`, { as: ME }); // workflow 없음
  await api('POST', `/api/convs/${c2.id}/plan`, { as: ME, plan: plan3(2000) });
  await atB(c2.id);
  const busy = await api('POST', `/api/convs/${c2.id}/plan/resume`, { as: ME }); // 도는 중
  await api('POST', `/api/convs/${c2.id}/plan/stop`, { as: ME });
  const other = await api('POST', `/api/convs/${c2.id}/plan/resume`, { as: '@남' }); // 남의 대화
  const v2 = await poll(async () => { const v = await view(c2.id); return !v.working && v.conv.run?.status === 'stopped' && v; });
  log('R2 틀린 상태 재개 = 오류 · 상태 그대로', again.status === 409 && again.body.error === 'NOT_STOPPED' && none.status === 409 && none.body.error === 'NOT_STOPPED' && busy.status === 409 && busy.body.error === 'PLAN_RUNNING'
    && other.status === 403 && v2?.conv.run.at === 'b', `${again.status} ${again.body.error} · ${none.status} ${none.body.error} · ${busy.status} ${busy.body.error} · ${other.status} · ${JSON.stringify(v2?.conv.run)}`);

  // R3 서버 재시작 (도는 중) → 멈춤으로 남고 같은 재개
  const c3 = await newConv();
  await api('POST', `/api/convs/${c3.id}/plan`, { as: ME, plan: plan3(2500) });
  await atB(c3.id);
  down(); await sleep(500); await up();
  const v3a = await view(c3.id);
  const rs3 = await api('POST', `/api/convs/${c3.id}/plan/resume`, { as: ME });
  const v3 = await poll(async () => { const v = await view(c3.id); return v.conv.run?.status === 'done' && !v.working && v; });
  log('R3 재시작으로 멈춘 workflow도 재개 → 끝까지', v3a.conv.run?.status === 'stopped' && v3a.conv.run.at === 'b' && done(v3a.conv.run) === 'a' && rs3.status === 200 && done(v3?.conv.run) === 'a,b,c'
    && /셋째 단계$/.test(v3?.messages.at(-1)?.text || ''), `${JSON.stringify(v3a.conv.run)} · ${rs3.status} ${JSON.stringify(rs3.body)} · ${brief(v3?.messages || [])}`);

  // R4 말로 재개 (앱 도구 workflow_resume) · 멈춘 workflow 없으면 도구 오류
  const r4 = await api('POST', `/api/convs/${c2.id}/messages`, { as: ME, text: 'MCP:workflow_resume 재개해' });
  const v4 = await poll(async () => { const v = await view(c2.id); return v.conv.run?.status === 'done' && !v.working && v; });
  const m4 = v4?.messages || [], hi = m4.findIndex((m) => m.id === r4.body.message?.id), tail = m4.slice(hi).map(kind).join('');
  log('R4a 말로 재개 = 앱 도구 → 멈춘 단계부터 끝까지', !!v4 && done(v4.conv.run) === 'a,b,c' && tail === 'HASASA' && /앱 도구 결과: 멈춘 단계부터/.test(m4[hi + 1]?.text || '') && m4[hi + 2]?.planStep?.nodeId === 'b',
    `${tail} · ${brief(m4.slice(hi))}`);
  await api('POST', `/api/convs/${c2.id}/messages`, { as: ME, text: 'MCP:workflow_resume 또 재개' });
  const v4b = await poll(async () => { const v = await view(c2.id); return !v.working && /^앱 도구 결과/.test(v.messages.at(-1)?.text || '') && v; });
  log('R4b 멈춘 workflow 없음 = 도구 오류 글', /멈춘 workflow가 없다/.test(v4b?.messages.at(-1)?.text || '') && v4b.conv.run.status === 'done', v4b?.messages.at(-1)?.text);

  // R5 빠른 중단→재개→중단→재개 (단계 카드 저장 중): 같은 단계가 두 번 가지 않음 (run.seq 세대)
  const c5 = await newConv();
  await api('POST', `/api/convs/${c5.id}/plan`, { as: ME, plan: plan3(1500) });
  await atB(c5.id);
  const codes = [];
  for (let i = 0; i < 4; i++) {
    await api('POST', `/api/convs/${c5.id}/plan/stop`, { as: ME });
    await poll(async () => { const v = await view(c5.id); return !v.working && v.conv.run?.status === 'stopped' && v; });
    const rs5 = await Promise.all(['resume', 'stop', 'resume', 'stop', 'resume'].map((k) => api('POST', `/api/convs/${c5.id}/plan/${k}`, { as: ME })));
    codes.push(rs5.map((x) => x.status).join(','));
    await sleep(200);
  }
  let v5 = await poll(async () => { const v = await view(c5.id); return !v.working && ['done', 'stopped'].includes(v.conv.run?.status) && v; }, 20000);
  if (v5?.conv.run.status === 'stopped') { await api('POST', `/api/convs/${c5.id}/plan/resume`, { as: ME }); v5 = await poll(async () => { const v = await view(c5.id); return !v.working && v.conv.run?.status === 'done' && v; }, 20000); }
  const m5 = v5?.messages || [], twice = m5.filter((m, i) => m.planStep && m5[i + 1]?.planStep?.nodeId === m.planStep.nodeId).length;
  log('R5 빠른 중단·재개 반복 = 같은 단계 두 번 안 감', !!v5 && done(v5.conv.run) === 'a,b,c' && twice === 0 && m5.filter((m) => m.planStep?.nodeId === 'c').length === 1 && !v5.conv.run.error,
    `${codes.join(' / ')} · 겹침 ${twice} · ${JSON.stringify(v5?.conv.run)} · ${brief(m5)}`);

  // R6 '여기서 확인'(병렬 묶음)으로 멈춘 채 서버 재시작 → 멈춤 표시(paused·pausedGroup·why) 없이 중단 → 재개 → 끝까지
  //   한 턴에 여럿을 못 돌리는 엔진 = a1만 돌고 멈춤(묶음 없음) → 재개하면 다음 단계 a2가 돌고 그 '여기서 확인'에서 다시 멈춤 → 계속 → 끝까지
  const PAR = !!ENGINE_CAPS.parallelSubagents;
  const c6 = await newConv();
  const pz = (id) => ({ ...step(id, id, `${id} 단계`), pause: true });
  await api('POST', `/api/convs/${c6.id}/plan`, { as: ME, plan: { nodes: [{ id: 's', kind: 'start' }, pz('a1'), pz('a2'), step('b', '정리', '마지막 단계')], edges: [edge('s', 'a1'), edge('s', 'a2'), edge('a1', 'b'), edge('a2', 'b')] } });
  const v6p = await poll(async () => { const v = await view(c6.id); return v.conv.run?.status === 'paused' && !v.working && v; });
  down(); await sleep(500); await up();
  const v6a = await view(c6.id), r6 = v6a.conv.run || {};
  const rs6 = await api('POST', `/api/convs/${c6.id}/plan/resume`, { as: ME });
  const v6b = PAR ? null : await poll(async () => { const v = await view(c6.id); return v.conv.run?.status === 'paused' && !v.working && v; });
  const go6 = PAR ? null : await api('POST', `/api/convs/${c6.id}/plan/continue`, { as: ME });
  const v6 = await poll(async () => { const v = await view(c6.id); return v.conv.run?.status === 'done' && !v.working && v; });
  const stale = (r) => ['paused', 'pausedGroup', 'why'].filter((k) => r && k in r);
  log('R6 확인 대기 중 재시작 → 멈춤 표시 없이 중단 → 재개 끝까지', !!v6p && (PAR ? v6p.conv.run.pausedGroup?.length === 2 : v6p.conv.run.paused === 'a1' && !v6p.conv.run.pausedGroup && done(v6p.conv.run) === 'a1' && v6b?.conv.run.paused === 'a2' && go6.status === 200) && r6.status === 'stopped' && !stale(r6).length && rs6.status === 200 && done(v6?.conv.run) === 'a1,a2,b' && !stale(v6?.conv.run).length,
    `${JSON.stringify(v6p?.conv.run)} → ${JSON.stringify(r6)} · ${rs6.status} · ${JSON.stringify(v6b?.conv.run)} · ${JSON.stringify(v6?.conv?.run)}`);
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  down();
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
