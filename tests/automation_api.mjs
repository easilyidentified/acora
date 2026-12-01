// Automation 시험 (11-28 C3, server/automations.mjs). Automation = 시작점에 '언제'가 걸린 workflow. 진짜 claude 없음: 가짜 claude(tests/fake-claude.mjs)
// A0 규격(서버 없음): 언제 없음·닿지 않는 노드 = 오류, 다음 시각 계산 · A1 AI 제안(automation_create) = 언제 + 단계 카드, 아직 안 만들어짐
// A2 [적용] → Automation + 전용 대화, 켜짐·다음 시각 · A3 정해진 때(가짜 시각 _tick) 전용 대화에 workflow를 보냄 = 채팅과 같은 실행 → 끝남 · 다음 시각은 다음 날
// A4 같은 시각 다시 판정 = 안 돎 · A5 지금 실행 (사람만) · A6 끄기 = 안 돎 · A7 언제 바꾸기 · A8 늦은 예약(앱 꺼져 있었음) = 안 돌리고 missed
// A9 남은 못 봄·못 바꿈 · A10 지우기 (사람만, 전용 대화는 남음)
// A11 workflow 저장 (Automation 화면 [저장], A3): 사람만 · 같은 검사(틀리면 400) · 도는 실행은 보낼 때의 workflow 그대로 · 다음 실행부터 새 workflow
// A12 Automation 화면 패널 맥락 (ctx automation): 세션에만 id + 지금 저장된 workflow (저장되는 글은 그대로) · 남의 것·없는 id = 맥락 없음
// 사용: node tests/automation_api.mjs   (PORT=4315 기본, TEST_DIR로 임시 폴더 지정)
import { spawn, execSync } from 'node:child_process';
import { seedStore } from './seed.mjs';
import { fakeEngineEnv } from './seed.mjs'; // 가짜 엔진 환경 (기본 = 가짜 claude만 설치, ENGINES=codex = 가짜 codex만)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkAuto, nextAfter } from '../server/automations.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-automation-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
await seedStore(DIR, ({ version: 1, people: [{ handle: '@나', name: '나' }, { handle: '@동료', name: '동료' }] }));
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
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`, H = { origin: BASE, 'x-acora-ui': UI_SECRET };
const msgs = async (id) => (await api('GET', `/api/convs/${id}/messages?${Q}`)).body;
const list = async (as = ME, agent = '') => (await api('GET', `/api/automations?as=${encodeURIComponent(as)}${agent ? `&agent=${agent}` : ''}`)).body.automations || [];
const tick = async (now) => (await api('POST', '/api/automations/_tick', { now: new Date(now).toISOString() })).body;

try {
  // A0 규격 (서버 없음)
  const st = (id, t) => ({ id, kind: 'step', items: [{ type: 'query', text: t }] });
  const noWhen = checkAuto({ nodes: [st('a', 'x')], edges: [] }), lost = checkAuto({ nodes: [st('a', 'x'), st('b', 'y')], edges: [] }, { every: 'day', at: '08:00' });
  const okA = checkAuto({ nodes: [st('a', 'x')], edges: [] }, { every: 'hours', n: 6 }), badW = checkAuto({ nodes: [st('a', 'x')], edges: [] }, { every: 'day', at: '25:00' });
  const sat = new Date(2026, 10, 28, 9, 30); // 토요일
  const n1 = nextAfter({ every: 'day', at: '08:00' }, sat), n2 = nextAfter({ every: 'week', days: [1, 6], at: '09:00' }, sat), n3 = nextAfter({ every: 'hours', n: 6 }, sat);
  log('A0 규격: 언제 필요·닿지 않음 오류·다음 시각', /언제/.test(noWhen.error) && /닿지 않는 노드: b/.test(lost.error) && okA.plan?.nodes[0].when.n === 6 && /when/.test(badW.error)
    && n1.getDate() === 29 && n1.getHours() === 8 && n2.getDate() === 30 && n2.getHours() === 9 && n3.getDate() === 28 && n3.getHours() === 12, `${noWhen.error} | ${lost.error} | ${n1} | ${n2} | ${n3}`);

  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }
  const ag = (await api('POST', '/api/agents', { as: ME, name: '뉴스봇', role: '시험' })).body.agent;
  const c = (await api('POST', '/api/convs', { as: ME, projectId: ag.id })).body.conv;

  // A1 제안
  await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text: '매일 아침 뉴스 요약 MCP:automation_create' });
  const pm = await poll(async () => (await msgs(c.id)).messages?.find((m) => m.proposal?.kind === 'automation_create'));
  const before = await list();
  log('A1 제안 = 언제 + 단계, 아직 없음', pm?.proposal?.status === 'pending' && /제안 시험/.test(pm.proposal.title) && pm.proposal.lines[0] === '언제: 매일 08:00' && pm.proposal.lines.some((l) => l.includes('뉴스 모으기')) && before.length === 0,
    JSON.stringify(pm?.proposal?.lines));

  // A2 적용
  const ap = await api('POST', `/api/proposals/${pm?.proposal?.id}/apply`, { as: ME }, H);
  const [a] = await list(), ac = a && (await msgs(a.convId)).conv;
  log('A2 [적용] → Automation + 전용 대화', ap.status === 200 && ap.body.proposal?.status === 'applied' && a?.title === '제안 시험' && a.agentId === ag.id && a.when?.every === 'day' && a.when.at === '08:00' && a.enabled === true
    && !!a.nextAt && new Date(a.nextAt).getHours() === 8 && a.lastRun === null && ac?.automationId === a.id && ac.projectId === ag.id && a.convId !== c.id && a.plan.nodes[0].kind === 'start' && (await list(ME, ag.id)).length === 1 && (await list(ME, 'AG-none')).length === 0,
    `${ap.status} ${ap.body.reason || ''} ${JSON.stringify(a && { ...a, plan: undefined })}`);

  // A3 정해진 때 → 전용 대화에 workflow (채팅과 같은 실행기) → 끝남
  const due = new Date(Date.parse(a.nextAt) + 1000);
  const t3 = await tick(due);
  const v3 = await poll(async () => { const v = await msgs(a.convId); return v.conv?.run?.status === 'done' && !v.working && v; });
  const [a3] = await list(), pl3 = v3?.conv.plans?.[0];
  log('A3 정해진 때 = 전용 대화에 workflow → 끝남', t3.ran?.includes(a.id) && pl3?.automationId === a.id && pl3.nodes[0].when?.at === '08:00' && v3.messages.filter((m) => m.planStep).length === 2 && v3.messages.filter((m) => m.authorType === 'agent').length === 2
    && a3.lastRun?.status === 'done' && Date.parse(a3.nextAt) - Date.parse(a.nextAt) === 86400000, `${JSON.stringify(t3)} · ${JSON.stringify(a3?.lastRun)} · ${a3?.nextAt}`);

  // A4 같은 시각 다시 = 안 돎
  const t4 = await tick(due);
  log('A4 같은 시각 다시 판정 = 안 돎', t4.ran?.length === 0 && (await msgs(a.convId)).conv.plans.length === 1, JSON.stringify(t4));

  // A5 지금 실행 (사람만)
  const r5x = await api('POST', `/api/automations/${a.id}/run`, { as: ME });
  const r5 = await api('POST', `/api/automations/${a.id}/run`, { as: ME }, H);
  const v5 = await poll(async () => { const v = await msgs(a.convId); return v.conv?.plans?.length === 2 && v.conv.run?.status === 'done' && !v.working && v; });
  log('A5 지금 실행 (사람만)', r5x.status === 403 && r5.status === 200 && !!v5, `${r5x.status} ${r5.status} ${r5.body.error || ''}`);

  // A6 끄기 = 안 돎 (사람만)
  const p6x = await api('PUT', `/api/automations/${a.id}`, { as: ME, enabled: false }, { origin: BASE });
  const p6 = await api('PUT', `/api/automations/${a.id}`, { as: ME, enabled: false }, H);
  const t6 = await tick(Date.parse(a.nextAt) + 3 * 86400000 + 1000);
  log('A6 끄기 = 안 돎', p6x.status === 403 && p6.status === 200 && p6.body.automation?.enabled === false && p6.body.automation.nextAt === null && t6.ran?.length === 0 && (await msgs(a.convId)).conv.plans.length === 2,
    `${p6x.status} ${p6.status} ${JSON.stringify(t6)}`);

  // A7 언제 바꾸기 + 다시 켜기 · 틀린 언제 400
  const p7 = await api('PUT', `/api/automations/${a.id}`, { as: ME, enabled: true, when: { every: 'week', days: [2], at: '07:30' }, title: '주간 뉴스' }, H);
  const p7b = await api('PUT', `/api/automations/${a.id}`, { as: ME, when: { every: 'hours', n: 99 } }, H);
  const x7 = p7.body.automation;
  log('A7 언제 바꾸기', p7.status === 200 && x7?.when.every === 'week' && x7.when.days.join() === '2' && x7.title === '주간 뉴스' && x7.plan.nodes[0].when.at === '07:30' && new Date(x7.nextAt).getDay() === 2 && p7b.status === 400,
    `${p7.status} ${JSON.stringify(x7?.when)} ${x7?.nextAt} · ${p7b.status}`);

  // A8 늦은 예약 = 안 돌리고 missed (다음 시각은 다음 칸)
  const t8 = await tick(Date.parse(x7.nextAt) + 10 * 60 * 1000);
  const [a8] = await list();
  log('A8 늦은 예약 = missed', t8.missed?.includes(a.id) && t8.ran.length === 0 && a8.lastRun?.status === 'missed' && Date.parse(a8.nextAt) > Date.parse(x7.nextAt) && (await msgs(a.convId)).conv.plans.length === 2, `${JSON.stringify(t8)} ${JSON.stringify(a8?.lastRun)}`);

  // A11 workflow 저장: 실행 중(여기서 확인으로 멈춘 채)에 저장해도 그 실행은 옛 workflow, 다음 실행은 새 workflow
  const P = (t) => ({ nodes: [{ id: 'st', kind: 'start', when: { every: 'day', at: '08:00' } }, { id: 'p1', kind: 'step', name: '초안', pause: true, items: [{ type: 'query', text: '초안 쓰기' }] }, { id: 'p2', kind: 'step', name: '마무리', items: [{ type: 'query', text: t }] }],
    edges: [{ from: ['st', 'out'], to: ['p1', 'in'] }, { from: ['p1', 'out'], to: ['p2', 'in'] }] });
  const s11x = await api('PUT', `/api/automations/${a.id}`, { as: ME, plan: P('마무리 옛') }, { origin: BASE });
  const s11 = await api('PUT', `/api/automations/${a.id}`, { as: ME, plan: P('마무리 옛') }, H);
  const s11bad = await api('PUT', `/api/automations/${a.id}`, { as: ME, plan: { nodes: [{ id: 'p1', kind: 'step', items: [{ type: 'query', text: 'x' }] }], edges: [] } }, H); // 언제 없음
  const n11 = (await msgs(a.convId)).conv.plans.length;
  await api('POST', `/api/automations/${a.id}/run`, { as: ME }, H);
  await poll(async () => { const v = await msgs(a.convId); return v.conv.plans.length === n11 + 1 && v.conv.run?.status === 'paused' && !v.working; });
  const s11b = await api('PUT', `/api/automations/${a.id}`, { as: ME, plan: P('마무리 새') }, H);
  const mid = (await msgs(a.convId)).conv, text2 = (pl) => pl?.nodes.find((x) => x.id === 'p2')?.items[0].text;
  await api('POST', `/api/convs/${a.convId}/plan/continue`, { as: ME });
  const v11 = await poll(async () => { const v = await msgs(a.convId); return v.conv.run?.status === 'done' && !v.working && v; });
  await api('POST', `/api/automations/${a.id}/run`, { as: ME }, H);
  const v11n = await poll(async () => { const v = await msgs(a.convId); return v.conv.plans.length === n11 + 2 && v.conv.run?.status === 'paused' && !v.working && v; });
  await api('POST', `/api/convs/${a.convId}/plan/continue`, { as: ME });
  await poll(async () => { const v = await msgs(a.convId); return v.conv.run?.status === 'done' && !v.working; });
  log('A11 workflow 저장: 도는 실행은 그대로 · 다음 실행부터', s11x.status === 403 && s11.status === 200 && text2(s11.body.automation?.plan) === '마무리 옛' && s11.body.automation.when?.every === 'day' && s11bad.status === 400 && s11bad.body.error === 'INVALID_PLAN'
    && s11b.status === 200 && text2(s11b.body.automation?.plan) === '마무리 새' && mid.run?.status === 'paused' && text2(mid.plans.at(-1)) === '마무리 옛' && text2(v11?.conv.plans[n11]) === '마무리 옛'
    && v11.messages.some((m) => m.planStep?.nodeId === 'p2' && m.planStep.planId === v11.conv.plans[n11].id) && text2(v11n?.conv.plans.at(-1)) === '마무리 새',
    `${s11x.status} ${s11.status} ${s11bad.status} ${s11bad.body.error} ${s11b.status} · 도는 것 "${text2(mid.plans?.at(-1))}" · 끝난 것 "${text2(v11?.conv.plans[n11])}" · 다음 "${text2(v11n?.conv.plans.at(-1))}"`);

  // A12 패널 맥락 (세션에 들어간 글 전체 = 가짜 claude ECHO:)
  const echo = async (ctx) => { const n0 = (await msgs(a.convId)).messages.length; await api('POST', `/api/convs/${a.convId}/messages`, { as: ME, text: 'ECHO: 환율도 넣어 줘', ctx });
    const got = await poll(async () => { const l = (await msgs(a.convId)).messages.slice(n0); return l.some((m) => m.authorType === 'agent') && l; }); await poll(async () => !(await msgs(a.convId)).working);
    return { human: got?.find((m) => m.authorType === 'human')?.text, reply: got?.find((m) => m.authorType === 'agent')?.text || '' }; };
  const e12 = await echo({ kind: 'automation', id: a.id }), e12x = await echo({ kind: 'automation', id: 'AUTO-none' });
  log('A12 패널 맥락: id + 지금 workflow', e12.human === 'ECHO: 환율도 넣어 줘' && e12.reply.includes(`automation_update에 id="${a.id}"`) && e12.reply.includes('마무리 새') && !e12.reply.includes('마무리 옛') && !e12x.reply.includes('[맥락]'),
    `"${e12.reply.slice(0, 160)}" / "${e12x.reply.slice(0, 60)}"`);

  // A9 남
  const o9 = await list('@동료'), p9 = await api('PUT', `/api/automations/${a.id}`, { as: '@동료', enabled: false }, H), d9 = await api('DELETE', `/api/automations/${a.id}`, { as: '@동료' }, H);
  log('A9 남은 못 봄·못 바꿈', o9.length === 0 && p9.status === 403 && d9.status === 403, `${o9.length} ${p9.status} ${d9.status}`);

  // A10 지우기 (사람만, 전용 대화는 남음)
  const d10x = await api('DELETE', `/api/automations/${a.id}`, { as: ME }), d10 = await api('DELETE', `/api/automations/${a.id}`, { as: ME }, H);
  log('A10 지우기', d10x.status === 403 && d10.status === 200 && (await list()).length === 0 && !!(await msgs(a.convId)).conv, `${d10x.status} ${d10.status}`);
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  try { execSync(`taskkill /pid ${srv.pid} /T /F`, { stdio: 'ignore' }); } catch {}
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
