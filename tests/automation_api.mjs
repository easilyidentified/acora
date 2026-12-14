// Automation 시험 (11-28 C3, server/automations.mjs). Automation = 시작점에 '언제'가 걸린 workflow. 진짜 claude 없음: 가짜 claude(tests/fake-claude.mjs)
// A0 규격(서버 없음): 언제 없음·닿지 않는 노드 = 오류, 다음 시각 계산 · A1 AI 제안(automation_create) = 언제 + 단계 카드, 아직 안 만들어짐
// A2 [적용] → Automation + 전용 대화, 켜짐·다음 시각 · A3 정해진 때(가짜 시각 _tick) 전용 대화에 workflow를 보냄 = 채팅과 같은 실행 → 끝남 · 다음 시각은 다음 날
// A4 같은 시각 다시 판정 = 안 돎 · A5 지금 실행 (사람만) · A6 끄기 = 안 돎 · A7 언제 바꾸기 · A8 늦은 예약(앱 꺼져 있었음) = 안 돌리고 missed
// A9 남은 못 봄·못 바꿈 · A10 지우기 (사람만, 전용 대화도 지움 E1)
// A11 workflow 저장 (Automation 화면 [저장], A3): 사람만 · 같은 검사(틀리면 400) · 도는 실행은 보낼 때의 workflow 그대로 · 다음 실행부터 새 workflow
// A12 Automation 화면 패널 맥락 (ctx automation): 세션에만 id + 지금 저장된 workflow (저장되는 글은 그대로) · 남의 것·없는 id = 맥락 없음 · 옛 모양으로 시작한 것도 새 모양(rules)으로 (v16 1단계)
// A13 규칙 2개 = 두 번 돎 · runs에 끝 결과 · A14 몇 분 · runs 개수 상한 없음 · A15 옛 저장 모양(lastRun·when 하나) = 서버 시작 뒤 파일이 이미 새 모양 (데이터 버전 올리기, v16 1단계) + 옛 폴더 이름 workflows → automations · 옮기기 전 백업 1회 (v19 B2)
// A17 (v19 U1) automation_list = workflow(plan)까지 (화면에 보이는 것과 같음)
// A16 실행 기록 보관 7일: 8일 전 줄은 읽을 때 지워짐 (꺼 둔 Automation도) · 7일 안 줄은 남음 · 끝 결과 = 실행 줄(runs[].ended), plan 기록에 ended 없음 · API 줄에 planId (12-07 F1·F2)
// 사용: node tests/automation_api.mjs   (PORT=4315 기본, TEST_DIR로 임시 폴더 지정)
import { spawn } from 'node:child_process';
import osx from '../shared/os.cjs';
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
const ago = (days) => new Date(Date.now() - days * 86400000).toISOString();
const T0 = ago(1), T6 = ago(6), T8 = ago(8); // 옛 저장 모양 (A15): when 규칙 하나 · lastRun 칸 · 보관 7일 (A16): 6일 전·8일 전 줄
await seedStore(DIR, ({ version: 1, people: [{ handle: '@나', name: '나' }, { handle: '@동료', name: '동료' }, { handle: '@옛', name: '옛' }],
  automations: [{ id: 'AUTO-days', owner: '@옛', agentId: null, convId: 'CONV-days', title: '꺼 둔 Automation', enabled: false, createdAt: T0, updatedAt: T0, nextAt: null, runs: [{ at: T6, rule: null, planId: null, status: 'missed' }, { at: T8, rule: null, planId: null, status: 'missed' }],
    plan: { nodes: [{ id: 'st', kind: 'start', when: { rules: [{ every: 'day', at: '08:00' }] } }, { id: 'a', kind: 'step', items: [{ type: 'query', text: '뉴스' }] }], edges: [{ from: ['st', 'out'], to: ['a', 'in'] }] } },
  { id: 'AUTO-old', owner: '@옛', agentId: null, convId: 'CONV-old', title: '옛 Automation', enabled: false, createdAt: T0, updatedAt: T0, nextAt: null, lastRun: { at: T0, planId: null, status: 'missed' },
    plan: { nodes: [{ id: 'st', kind: 'start', when: { every: 'hours', n: 6 } }, { id: 'a', kind: 'step', items: [{ type: 'query', text: '뉴스' }] }], edges: [{ from: ['st', 'out'], to: ['a', 'in'] }] } }] }));
const F15 = [path.join(DIR, 'automations.json'), path.join(DIR, 'home', 'automations', '옛 Automation.json')]; // 옛 앱이 쓴 파일 = schema 1 (깔기는 지금 번호로 적음 → 낮춤)
for (const f of F15) fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), schema: 1 }));
// 옛 앱의 폴더 이름·버전으로 되돌림 (v19 B2 전): HOME\workflows · state.json schema 3 → 서버가 시작 때 automations로 옮기고 그 전에 백업 한 번
fs.renameSync(path.join(DIR, 'home', 'automations'), path.join(DIR, 'home', 'workflows'));
const SF15 = path.join(DIR, 'state.json'), BK15 = path.join(DIR, 'bk');
fs.writeFileSync(SF15, JSON.stringify({ ...JSON.parse(fs.readFileSync(SF15, 'utf8')), schema: 3 }));
const UI_SECRET = 'ui-' + Math.random().toString(36).slice(2);
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, ms = 10000) => { for (let t = 0; t < ms; t += 150) { const v = await fn(); if (v) return v; await sleep(150); } return fn(); };
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: path.join(DIR, 'home'), ACORA_BACKUP_DIR: BK15, ACORA_UI_SECRET: UI_SECRET, ACORA_TEST_HOOKS: '1', LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0',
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
  log('A0 규격: 언제 필요·닿지 않음 오류·다음 시각', /언제/.test(noWhen.error) && /닿지 않는 노드: b/.test(lost.error) && okA.plan?.nodes[0].when.rules[0].minutes === 360 && /when/.test(badW.error)
    && n1.at.getDate() === 29 && n1.at.getHours() === 8 && n2.at.getDate() === 30 && n2.at.getHours() === 9 && n3.at.getDate() === 28 && n3.at.getHours() === 12, `${noWhen.error} | ${lost.error} | ${n1?.at} | ${n2?.at} | ${n3?.at}`);

  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }
  const rd15 = () => F15.map((f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } });
  const [f15, w15] = await poll(() => { const x = rd15(); return x.every((j) => j?.schema === 2) && x; }, 5000) || rd15(); // A15: 저장 요청 전, 서버 시작 때 올린 파일 (시작 때 읽기가 끝나기를 기다림)
  const ag = (await api('POST', '/api/agents', { as: ME, name: '뉴스봇', role: '시험' })).body.agent;
  const c = (await api('POST', '/api/convs', { as: ME, projectId: ag.id })).body.conv;

  // A1 제안
  await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text: '매일 아침 뉴스 요약 MCP:automation_create' });
  const pm = await poll(async () => (await msgs(c.id)).messages?.find((m) => m.proposal?.kind === 'automation_create'));
  const before = await list();
  log('A1 제안 = 언제 + 단계, 아직 없음', pm?.proposal?.status === 'pending' && /제안 시험/.test(pm.proposal.title) && pm.proposal.lines[0] === '언제: 매일 8:00' && pm.proposal.lines.some((l) => l.includes('뉴스 모으기')) && before.length === 0,
    JSON.stringify(pm?.proposal?.lines));

  // A2 적용
  const ap = await api('POST', `/api/proposals/${pm?.proposal?.id}/apply`, { as: ME }, H);
  const [a] = await list(), ac = a && (await msgs(a.convId)).conv;
  log('A2 [적용] → Automation + 전용 대화', ap.status === 200 && ap.body.proposal?.status === 'applied' && a?.title === '제안 시험' && a.agentId === ag.id && a.when?.rules.length === 1 && a.when.rules[0].every === 'day' && a.when.rules[0].at === '08:00' && a.enabled === true
    && !!a.nextAt && new Date(a.nextAt).getHours() === 8 && a.runs.length === 0 && !('lastRun' in a) && ac?.automationId === a.id && ac.projectId === ag.id && a.convId !== c.id && a.plan.nodes[0].kind === 'start' && (await list(ME, ag.id)).length === 1 && (await list(ME, 'AG-none')).length === 0,
    `${ap.status} ${ap.body.reason || ''} ${JSON.stringify(a && { ...a, plan: undefined })}`);

  // A3 정해진 때 → 전용 대화에 workflow (채팅과 같은 실행기) → 끝남
  const due = new Date(Date.parse(a.nextAt) + 1000);
  const t3 = await tick(due);
  const v3 = await poll(async () => { const v = await msgs(a.convId); return v.conv?.run?.status === 'done' && !v.working && v; });
  const [a3] = await list(), pl3 = v3?.conv.plans?.[0];
  log('A3 정해진 때 = 전용 대화에 workflow → 끝남', t3.ran?.includes(a.id) && pl3?.automationId === a.id && pl3.nodes[0].when?.rules[0].at === '08:00' && v3.messages.filter((m) => m.planStep).length === 2 && v3.messages.filter((m) => m.authorType === 'agent').length === 2
    && a3.runs.length === 1 && a3.runs[0].status === 'done' && !!a3.runs[0].endedAt && a3.runs[0].convId === a.convId && a3.runs[0].planId === pl3.id && !('ended' in pl3) && Date.parse(a3.nextAt) - Date.parse(a.nextAt) === 86400000, `${JSON.stringify(t3)} · ${JSON.stringify(a3?.runs)} · ${a3?.nextAt}`);

  // A4 같은 시각 다시 = 안 돎
  const t4 = await tick(due);
  log('A4 같은 시각 다시 판정 = 안 돎', t4.ran?.length === 0 && (await msgs(a.convId)).conv.plans.length === 1, JSON.stringify(t4));

  // A5 지금 실행 (사람만)
  const r5x = await api('POST', `/api/automations/${a.id}/run`, { as: ME });
  const r5 = await api('POST', `/api/automations/${a.id}/run`, { as: ME }, H);
  const v5 = await poll(async () => { const v = await msgs(a.convId); return v.conv?.plans?.length === 2 && v.conv.run?.status === 'done' && !v.working && v; });
  log('A5 지금 실행 (사람만) · 응답 planId = 그 실행', r5x.status === 403 && r5.status === 200 && !!v5 && r5.body.planId === v5.conv.plans.at(-1)?.id, `${r5x.status} ${r5.status} ${r5.body.error || ''}`);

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
  log('A7 언제 바꾸기', p7.status === 200 && x7?.when.rules[0].every === 'week' && x7.when.rules[0].days.join() === '2' && x7.title === '주간 뉴스' && x7.plan.nodes[0].when.rules[0].at === '07:30' && new Date(x7.nextAt).getDay() === 2 && p7b.status === 400,
    `${p7.status} ${JSON.stringify(x7?.when)} ${x7?.nextAt} · ${p7b.status}`);

  // A8 늦은 예약 = 안 돌리고 missed (다음 시각은 다음 칸)
  const t8 = await tick(Date.parse(x7.nextAt) + 10 * 60 * 1000);
  const [a8] = await list();
  log('A8 늦은 예약 = missed', t8.missed?.includes(a.id) && t8.ran.length === 0 && a8.runs[0]?.status === 'missed' && a8.runs[0].planId === null && a8.runs.length === 3 && Date.parse(a8.nextAt) > Date.parse(x7.nextAt) && (await msgs(a.convId)).conv.plans.length === 2, `${JSON.stringify(t8)} ${JSON.stringify(a8?.runs)}`);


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
  log('A11 workflow 저장: 도는 실행은 그대로 · 다음 실행부터', s11x.status === 403 && s11.status === 200 && text2(s11.body.automation?.plan) === '마무리 옛' && s11.body.automation.when?.rules[0].every === 'day' && s11bad.status === 400 && s11bad.body.error === 'INVALID_PLAN'
    && s11b.status === 200 && text2(s11b.body.automation?.plan) === '마무리 새' && mid.run?.status === 'paused' && text2(mid.plans.at(-1)) === '마무리 옛' && text2(v11?.conv.plans[n11]) === '마무리 옛'
    && v11.messages.some((m) => m.planStep?.nodeId === 'p2' && m.planStep.planId === v11.conv.plans[n11].id) && text2(v11n?.conv.plans.at(-1)) === '마무리 새',
    `${s11x.status} ${s11.status} ${s11bad.status} ${s11bad.body.error} ${s11b.status} · 도는 것 "${text2(mid.plans?.at(-1))}" · 끝난 것 "${text2(v11?.conv.plans[n11])}" · 다음 "${text2(v11n?.conv.plans.at(-1))}"`);

  // A12 패널 맥락 (세션에 들어간 글 전체 = 가짜 claude ECHO:)
  const echo = async (ctx, cid = a.convId, as = ME) => { const ms = async () => (await api('GET', `/api/convs/${cid}/messages?as=${encodeURIComponent(as)}`)).body, n0 = (await ms()).messages.length; await api('POST', `/api/convs/${cid}/messages`, { as, text: 'ECHO: 환율도 넣어 줘', ctx });
    const got = await poll(async () => { const l = (await ms()).messages.slice(n0); return l.some((m) => m.authorType === 'agent') && l; }); await poll(async () => !(await ms()).working);
    return { human: got?.find((m) => m.authorType === 'human')?.text, reply: got?.find((m) => m.authorType === 'agent')?.text || '' }; };
  const e12 = await echo({ kind: 'automation', id: a.id }), e12x = await echo({ kind: 'automation', id: 'AUTO-none' });
  // 옛 모양으로 시작한 Automation(AUTO-old)의 맥락 = 새 모양 (AI에게 옛 모양이 안 감, v16 1단계)
  const ag12 = (await api('POST', '/api/agents', { as: '@옛', name: '옛봇', role: '시험' })).body.agent, c12 = (await api('POST', '/api/convs', { as: '@옛', projectId: ag12?.id })).body.conv;
  const e12o = await echo({ kind: 'automation', id: 'AUTO-old' }, c12?.id, '@옛');
  log('A12 패널 맥락: id + 지금 workflow · 옛 모양 없음', e12.human === 'ECHO: 환율도 넣어 줘' && e12.reply.includes(`automation_update에 id="${a.id}"`) && e12.reply.includes('마무리 새') && !e12.reply.includes('마무리 옛') && !e12x.reply.includes('[맥락]')
    && e12o.reply.includes('automation_update에 id="AUTO-old"') && e12o.reply.includes('"rules"') && !e12o.reply.includes('"when":{"every"'),
    `"${e12.reply.slice(0, 160)}" / "${e12x.reply.slice(0, 60)}" / "${e12o.reply.slice(0, 400)}"`);

  // A13 (12-07) 규칙 2개 = 하나라도 맞으면 돎: 예약 두 번 → 두 번 돌고 실행 기록에 끝 결과 (그 줄의 ended)
  const p13 = await api('PUT', `/api/automations/${a.id}`, { as: ME, plan: { nodes: [{ id: 'st', kind: 'start', when: { rules: [{ every: 'day', at: '08:00' }, { every: 'day', at: '19:00' }] } }, { id: 'p1', kind: 'step', items: [{ type: 'query', text: '한 줄 쓰기' }] }], edges: [{ from: ['st', 'out'], to: ['p1', 'in'] }] } }, H); // 멈춤 없는 workflow
  const runTick = async () => { const x = (await list())[0], prev = (await msgs(a.convId)).conv.run?.planId, t = await tick(Date.parse(x.nextAt) + 1000);
    await poll(async () => { const v = await msgs(a.convId); return v.conv.run?.planId !== prev && v.conv.run?.status === 'done' && !v.working; }); return { t, h: new Date(x.nextAt).getHours() }; };
  const r13a = await runTick(), r13b = await runTick(), [a13] = await list();
  log('A13 규칙 2개 → 두 번 돎 · runs에 끝 결과', p13.status === 200 && p13.body.automation?.when.rules.length === 2 && r13a.t.ran?.includes(a.id) && r13b.t.ran?.includes(a.id) && [r13a.h, r13b.h].sort().join() === '19,8'
    && a13.runs.length === 7 && a13.runs.map((x) => x.status).join() === 'done,done,done,done,missed,done,done' && a13.runs.slice(0, 2).every((x) => x.endedAt) && !a13.runs[4].endedAt,
    `${p13.status} ${r13a.h} ${r13b.h} ${JSON.stringify(a13?.runs.map((x) => x.status))}`);

  // A14 (12-07) 몇 분 + 실행 기록 개수 상한 없음 (보관 = 7일): 1시간마다 :15를 21번 놓침 → 21줄이 앞 7줄 위에 다 남음
  const p14 = await api('PUT', `/api/automations/${a.id}`, { as: ME, when: { rules: [{ every: 'hours', n: 1, m: 15 }] } }, H);
  let x14 = p14.body.automation; const m14 = new Date(x14?.nextAt).getMinutes();
  for (let i = 0; i < 21; i++) { await tick(Date.parse(x14.nextAt) + 10 * 60 * 1000); x14 = (await list())[0]; }
  log('A14 몇 분 · runs 개수 상한 없음', p14.status === 200 && m14 === 15 && x14.runs.length === 28 && x14.runs.slice(0, 21).every((x) => x.status === 'missed') && new Date(x14.nextAt).getMinutes() === 15, `${p14.status} ${m14} ${x14?.runs.length}`);

  // A15 (v16 1단계) 옛 저장 모양 = 데이터 버전 올리기: 서버 시작 뒤 파일이 이미 새 모양 (f15·w15 = 저장 요청 전에 읽은 것) · lastRun → runs · when 하나 → rules
  const o15 = (await list('@옛')).find((x) => x.id === 'AUTO-old'), i15 = f15?.items?.find((x) => x.id === 'AUTO-old'), n15 = w15?.plan?.nodes?.[0].when;
  log('A15 옛 lastRun·when → 시작 뒤 파일이 새 모양', o15?.runs.length === 1 && o15.runs[0].status === 'missed' && o15.runs[0].at === T0 && !('lastRun' in o15) && o15.when?.rules[0].minutes === 360 && o15.when.rules[0].m === 0
    && f15?.schema === 2 && !!i15 && !('lastRun' in i15) && i15.runs?.length === 1 && i15.runs[0].at === T0 && w15?.schema === 3 && n15?.rules?.[0].minutes === 360 && !('every' in n15),
    `${JSON.stringify(o15 && { runs: o15.runs, when: o15.when })} 파일 ${JSON.stringify({ schema: f15?.schema, item: i15 && { ...i15, workflow: undefined }, wf: w15?.schema, when: n15 })}`);
  // A15b (v19 B2) 옛 폴더 이름: 시작 때 HOME\workflows → automations · state.json 4 · 적어 둔 경로도 새 이름 · 옮기기 전 백업 1회 (백업 안에는 옛 이름)
  const ls15 = (d) => { try { return fs.readdirSync(d); } catch { return []; } }, home15 = ls15(path.join(DIR, 'home')), bk15 = ls15(BK15).filter((n) => /^\d{4}-/.test(n));
  log('A15b 옛 폴더 workflows → automations · 옮기기 전 백업', home15.includes('automations') && !home15.includes('workflows') && JSON.parse(fs.readFileSync(SF15, 'utf8')).schema === 4
    && i15?.workflow === 'automations/옛 Automation.json' && bk15.length >= 1 && ls15(path.join(BK15, bk15[0], 'home')).includes('workflows'), `${home15} · ${i15?.workflow} · 백업 ${bk15.length} ${ls15(path.join(BK15, bk15[0] || '-', 'home'))}`);

  // A16 (12-07) 보관 7일: 꺼 둔 Automation의 8일 전 줄 = 읽을 때 지워짐, 6일 전 줄은 남음 · 다음 저장에도 없음 · 끝 결과는 automations.json의 그 줄에 (대화 plan 기록에는 없음)
  const o16 = (await list('@옛')).find((x) => x.id === 'AUTO-days');
  await api('PUT', `/api/automations/AUTO-days`, { as: '@옛', title: '꺼 둔 Automation 2' }, H);
  const f16 = await poll(() => { try { const t = fs.readFileSync(path.join(DIR, 'automations.json'), 'utf8'); return t.includes(T6) && !t.includes(T8) && t; } catch { return ''; } }, 3000);
  const j16 = f16 ? JSON.parse(f16) : null, all16 = j16?.items || [], s16 = all16.find((x) => x.id === a.id), c16 = (await msgs(a.convId)).conv;
  log('A16 보관 7일 · 끝 결과 = 실행 줄', o16?.runs.length === 1 && o16.runs[0].at === T6 && !!f16 && f16.includes(T6) && !f16.includes(T8)
    && s16?.runs.filter((x) => x.planId).length === 6 && s16.runs.filter((x) => x.planId).every((x) => x.ended?.status === 'done' && x.ended.at) && c16.plans.every((p) => !('ended' in p)),
    `${JSON.stringify(o16?.runs)} ${!!f16} ${JSON.stringify(s16?.runs.filter((x) => x.planId).map((x) => x.ended?.status))}`);

  // A17 (v19 U1) 읽기 도구 = 화면에 보이는 것: automation_list에 workflow(plan) 전체 → AI가 데이터 폴더를 뒤질 일 없음 (그림 자리 값은 없음)
  await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text: '내 자동화 보여 줘 MCPFULL MCP:automation_list' });
  const m17 = await poll(async () => (await msgs(c.id)).messages?.filter((m) => m.authorType === 'agent').find((m) => /앱 도구 결과/.test(m.text) && m.text.includes(a.id)));
  const j17 = (() => { try { return JSON.parse(m17.text.slice(m17.text.indexOf('['))); } catch { return null; } })(), x17 = j17?.find((x) => x.id === a.id), now17 = (await list()).find((x) => x.id === a.id);
  log('A17 automation_list = plan 포함 (화면과 같은 workflow)', !!x17?.plan && x17.plan.nodes.length === now17.plan.nodes.length && x17.plan.nodes.some((n) => n.kind === 'start' && n.when?.rules?.length) && x17.plan.nodes.every((n) => !('pos' in n))
    && JSON.stringify(x17.plan.nodes.filter((n) => n.kind === 'step').map((n) => n.items)) === JSON.stringify(now17.plan.nodes.filter((n) => n.kind === 'step').map((n) => n.items)), (m17?.text || '').slice(0, 300));

  // A18 (v19 U9) 사람이 만들기 = POST /api/automations: 사람만 · 이름 필수 · 검사는 제안과 같은 checkAuto (언제 없음·빈 plan 400 + 이유) · 만들어지면 목록에 (전용 대화 같이)
  {
    const P18 = { nodes: [{ id: 'st', kind: 'start', when: { every: 'day', at: '06:30' } }, { id: 'a', kind: 'step', name: '정리', items: [{ type: 'query', text: '메일 정리' }] }], edges: [{ from: ['st', 'out'], to: ['a', 'in'] }] };
    const noWhen = { ...P18, nodes: [{ id: 'st', kind: 'start' }, P18.nodes[1]] };
    const n0 = (await list()).length;
    const st18 = [await api('POST', '/api/automations', { as: ME, title: '손으로', plan: P18 }), await api('POST', '/api/automations', { as: ME, title: '손으로', plan: P18 }, { ...H, 'x-agent-id': 'AG-x' }), await api('POST', '/api/automations', { as: ME, title: '  ', plan: P18 }, H),
      await api('POST', '/api/automations', { as: ME, title: '손으로', plan: noWhen }, H), await api('POST', '/api/automations', { as: ME, title: '손으로' }, H), await api('POST', '/api/automations', { as: '@없음', title: '손으로', plan: P18 }, H)];
    const none18 = (await list()).length === n0;
    const ok18 = await api('POST', '/api/automations', { as: ME, title: '  손으로 만든 것  ', plan: P18 }, H), got18 = (await list()).find((x) => x.id === ok18.body.automation?.id);
    log('A18 사람이 만들기: 사람만 · 이름 필수 · checkAuto(언제 없음·plan 없음 400 + 이유) · 실패는 아무것도 안 남김 · 201 → 목록·전용 대화', st18.map((x) => x.status).join() === '403,403,400,400,400,400' && st18[2].body.error === 'INVALID_TITLE' && st18[3].body.error === 'INVALID_PLAN' && /언제/.test(st18[3].body.reason || '') && none18
      && ok18.status === 201 && got18?.title === '손으로 만든 것' && got18.agentId === null && !!got18.convId && got18.enabled === true && got18.when?.rules?.[0]?.at === '06:30' && !!got18.nextAt, `${st18.map((x) => x.status + ':' + (x.body.error || '')).join()} ${ok18.status} ${JSON.stringify(got18).slice(0, 200)}`);
    await api('DELETE', `/api/automations/${got18?.id}`, { as: ME }, H);
    // A19 (Q8) 초안 오른쪽에서 시작한 일반 대화 = 만들 때 전용 대화로 (convId) · 남의 것·다른 agent·이미 쓴 대화 = 400 INVALID_CONV, 아무것도 안 남김
    const c19 = (await api('POST', '/api/convs', { as: ME, projectId: null })).body.conv, cAg = (await api('POST', '/api/convs', { as: ME, projectId: ag.id })).body.conv;
    const bad19 = [await api('POST', '/api/automations', { as: ME, title: '초안', plan: P18, convId: cAg.id }, H), await api('POST', '/api/automations', { as: ME, title: '초안', plan: P18, convId: 'CONV-없음' }, H), await api('POST', '/api/automations', { as: ME, title: '초안', plan: P18, convId: a.convId }, H)];
    const n19 = (await list()).length;
    const ok19 = await api('POST', '/api/automations', { as: ME, title: '초안', plan: P18, convId: c19.id }, H), x19 = ok19.body.automation;
    const agentList = (await api('GET', `/api/convs?${Q}`)).body.convs.map((c) => c.id), autoList = (await api('GET', `/api/convs?${Q}&surface=automation`)).body.convs.map((c) => c.id);
    log('A19 초안 대화 = 전용 대화', bad19.every((x) => x.status === 400 && x.body.error === 'INVALID_CONV') && n19 === n0 && ok19.status === 201 && x19?.convId === c19.id && !agentList.includes(c19.id) && autoList.includes(c19.id),
      `${bad19.map((x) => x.status + ':' + x.body.error).join()} ${ok19.status} ${x19?.convId}`);
    await api('DELETE', `/api/automations/${x19?.id}`, { as: ME }, H);
  }

  // A9 남
  const o9 = await list('@동료'), p9 = await api('PUT', `/api/automations/${a.id}`, { as: '@동료', enabled: false }, H), d9 = await api('DELETE', `/api/automations/${a.id}`, { as: '@동료' }, H);
  log('A9 남은 못 봄·못 바꿈', o9.length === 0 && p9.status === 403 && d9.status === 403, `${o9.length} ${p9.status} ${d9.status}`);

  // A10 지우기 (사람만, 전용 대화도 지움 E1)
  const d10x = await api('DELETE', `/api/automations/${a.id}`, { as: ME }), d10 = await api('DELETE', `/api/automations/${a.id}`, { as: ME }, H);
  log('A10 지우기', d10x.status === 403 && d10.status === 200 && (await list()).length === 0 && !(await msgs(a.convId)).conv, `${d10x.status} ${d10.status}`);
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  osx.killTree(srv, { wait: true });
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
