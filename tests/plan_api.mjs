// 계획(프롬프팅 시각화 C1) 서버 시험 (docs/specs/prompt-viz.md). 진짜 claude는 부르지 않음: 가짜 claude(tests/fake-claude.mjs)
// P1 계획 저장(conv.plans·run) · P2 단계 차례대로 한 턴씩 + 단계 글 모양 + 갈래는 '맞음'으로 · P3 보낼 글 없음 400 · 도는 중 409
// P10 판단 첫 줄 한 단어 · GET /plans · P11 계획 수 상한 · P21 반복 상한(설정 GET/PUT·검사·N번 뒤 멈춤)
// P6 갈래 아님 · P7 판단 못 읽음 → 중단 · P8 여기서 확인(paused·멈춤 중 말 바로 + 머리 줄·말 턴 중 계속 = 턴 뒤 다음 단계, v6 U7d) · P9 TodoWrite → Claude 계획
// P4 계획 중 보낸 일반 말 = 대기열, 계획이 끝난 뒤 처리 · P5 중단 = 지금 단계 멈춤 + status 'stopped', 다음 단계 안 감, 대기열은 이어 처리
// P18~P20 (11-28 C1): 시작점 병렬 → 합류 · 갈래 출구 여러 화살표(g·h·i) 모두 실행 → 합류 · 닿지 않는 노드 = 400 + 이유, 옛 계획에 시작점
// P17 (v5 S2) 백그라운드 셸만 남긴 단계 = 세지 않음 → 멈춤 없이 다음 단계 · P22 (v5 S1) AI가 workflow_start {id} = [실행]과 같은 결과 · 도는 중 거절 한 줄 · 모르는 id 거절
// P23·P24 (v6 U7c) 깃발 단계만 묻기 · 깃발 없는 단계·갈래 판단·병렬 = 거절 · P25 (v6 U7g) 빈칸(필수) 빔 → 빈칸 카드 · P21 보충 파일 = 실행마다 폴더·회차 (v6 U2)
// 사용: node tests/plan_api.mjs   (PORT=4315 기본, TEST_DIR로 임시 폴더 지정)
import { spawn } from 'node:child_process';
import osx from '../shared/os.cjs';
import { seedStore } from './seed.mjs';
import { fakeEngineEnv } from './seed.mjs'; // 가짜 엔진 환경 (기본 = 가짜 claude만 설치, ENGINES=codex = 가짜 codex만, claude,codex = 둘 다)
import { CAPS as ENGINE_CAPS } from './engine-view.mjs'; // 시험 대화의 엔진이 스스로 밝힌 것 (병렬 묶음 = parallelSubagents 엔진만 한 턴, 아니면 하나씩 차례로)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseChoice, capPlans, cleanPlan, planMap, stepNo, planPick, LOOP_MAX } from '../server/agents/workspace.mjs';
import { planOrder } from '../shared/planOrder.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-plan-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
await seedStore(DIR, ({ version: 1, people: [{ handle: '@나', name: '나' }, { handle: '@남', name: '남' }] }));
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, ms = 10000) => { for (let t = 0; t < ms; t += 100) { const v = await fn(); if (v) return v; await sleep(100); } return fn(); };
const UI_SECRET = 'ui-' + Math.random().toString(36).slice(2); // 질문 카드 답 = 사람 화면만 (P23)
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_UI_SECRET: UI_SECRET, ACORA_HOME: path.join(DIR, 'home'), LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0', AGENT_IDLE_MS: '1500', // 쉬는 세션 1.5초 뒤 끝냄 (멈춘 계획이 그대로 남는지)
  ...fakeEngineEnv(ROOT) };
delete env.WORKFLOW_AGENT_MOCK;
let srvLog = '';
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
srv.stderr.on('data', (d) => { srvLog += d; });
const api = async (method, p, body, h = {}) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...h }, body: body && JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { raw: t }; } return { status: r.status, body: j }; };
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`;
const view = async (id) => (await api('GET', `/api/convs/${id}/messages?${Q}`)).body;
const newConv = async () => (await api('POST', '/api/convs', { as: ME })).body.conv;
const step = (id, name, items, kind = 'step') => ({ id, kind, ...(name ? { name } : {}), items, pos: { x: 0, y: 0 } });
const edge = (a, out, b) => ({ from: [a, out], to: [b, 'in'] });
const kind = (m) => (m.planStep ? 'S' : m.planJudge ? (m.authorType === 'human' ? 'J' : 'j') : m.authorType === 'human' ? 'H' : 'A');
const brief = (ms) => ms.map((m) => `${kind(m)}:${m.text.replace(/\n/g, '/').slice(0, 40)}`).join(' | ');

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }

  // P1·P2 저장 + 차례대로 + 갈래 'yes' (번호 = 흐름 순서: c·d는 갈래 두 출구 뒤라 같은 2번 → 전체 2단계)
  const c1 = await newConv();
  const plan1 = { nodes: [step('a', '조사', [{ type: 'query', text: '시장 조사' }]), step('b', '', [{ type: 'query', text: '충분한가' }], 'branch'),
    step('c', '', [{ type: 'ref', text: '보고서.md' }, { type: 'ban', text: '추측' }, { type: 'blank', label: '형식', text: '표' }]), step('d', '다른 길', [{ type: 'query', text: '안 가야 함' }])],
  edges: [edge('a', 'out', 'b'), edge('b', 'yes', 'c'), edge('b', 'no', 'd')] };
  const r1 = await api('POST', `/api/convs/${c1.id}/plan`, { as: ME, plan: plan1 });
  const v1 = await view(c1.id);
  log('P1 계획 저장', r1.status === 201 && v1.conv.plans?.length === 1 && v1.conv.plans[0].id === r1.body.plan.id && v1.conv.run?.planId === r1.body.plan.id && v1.conv.run.at === 'a' && v1.conv.plans[0].by === 'user',
    `${r1.status} ${JSON.stringify(v1.conv.run)}`);
  const v2 = await poll(async () => { const v = await view(c1.id); return v.conv.run?.status === 'done' && !v.working && v; });
  const ms = v2?.messages || [];
  const expA = '[계획 단계 1/2 · 조사]\n- 할 일: 시장 조사', expC = '[계획 단계 2/2]\n- 자료: 보고서.md\n- 규칙: 추측\n- 형식: 표';
  const order = ms.map(kind).join('');
  log('P2 단계 차례대로 한 턴씩 · 갈래 판단 턴(맞음)', order === 'SAJjSA' && ms[0].text === expA && ms[4].text === expC && ms[0].planStep.nodeId === 'a' && ms[4].planStep.n === 2 && ms[4].planStep.N === 2 && ms[4].planStep.items.length === 3
    && ms[2].text === '[계획 갈래] 조건: 충분한가 — 지금까지 결과로 판단해 첫 줄에 맞음 또는 아님 한 단어만 답' && ms[3].planJudge?.choice === 'yes' && ms[3].planJudge.nodeId === 'b' && ms[3].planJudge.planId === r1.body.plan.id
    && /단계 1\/2 · 조사\]\/- 할 일: 시장 조사$/.test(ms[1].text.replace(/\n/g, '/')) && JSON.stringify(v2.conv.run.done.map((x) => x.nodeId + (x.choice || ''))) === '["a","byes","c"]' && v2.conv.run.done[0].msgId === ms[0].id
    && v2.conv.title === '조사', `${order} · ${brief(ms)} · ${JSON.stringify(v2?.conv.run)}`);

  // P3 잘못된 계획 400
  const bad = await api('POST', `/api/convs/${c1.id}/plan`, { as: ME, plan: { nodes: [step('x', '이름만', [])], edges: [] } });
  const other = await api('POST', `/api/convs/${c1.id}/plan`, { as: '@남', plan: plan1 });
  const big = await api('POST', `/api/convs/${c1.id}/plan`, { as: ME, plan: { nodes: Array.from({ length: 40 }, (_, i) => step('k' + i, '', [{ type: 'query', text: 'x'.repeat(4000) }, { type: 'ref', text: 'y'.repeat(4000) }])), edges: Array.from({ length: 39 }, (_, i) => edge('k' + i, 'out', 'k' + (i + 1))) } });
  const idle = await api('POST', `/api/convs/${c1.id}/plan/stop`, { as: ME });
  const again = await api('POST', `/api/convs/${c1.id}/plan`, { as: ME, plan: plan1 }); // 실패한 요청들이 '도는 중'을 남기지 않음
  log('P3 보낼 글 없음 400 · 남의 대화 403 · 너무 큼 400 · 계획 없을 때 중단 0', bad.status === 400 && bad.body.error === 'INVALID_PLAN' && other.status === 403 && big.body.error === 'PLAN_TOO_BIG'
    && idle.body.stopped === 0 && again.status === 201, `${bad.status} ${bad.body.error} · ${other.status} · ${big.body.error} · ${idle.body.stopped} · ${again.status}`);
  await poll(async () => { const v = await view(c1.id); return v.conv.run?.status === 'done' && !v.working; });

  // P4 계획 중 일반 말 = 대기열 → 계획 뒤
  const c2 = await newConv();
  const plan2 = { nodes: [step('s1', '', [{ type: 'query', text: 'SLOW:1500 첫 단계' }]), step('s2', '', [{ type: 'query', text: '둘째 단계' }])], edges: [edge('s1', 'out', 's2')] };
  await api('POST', `/api/convs/${c2.id}/plan`, { as: ME, plan: plan2 });
  await poll(async () => (await view(c2.id)).working, 3000);
  const busy = await api('POST', `/api/convs/${c2.id}/plan`, { as: ME, plan: plan2 });
  const mm = (await api('POST', `/api/convs/${c2.id}/messages`, { as: ME, text: '끼어든 말' })).body.message;
  const vq = await poll(async () => { const v = await view(c2.id); return v.queue?.length === 1 && v; }, 2000);
  const v4 = await poll(async () => { const v = await view(c2.id); return !v.working && v.messages.filter((m) => m.authorType === 'agent').length >= 3 && v; });
  const o4 = (v4?.messages || []).map(kind).join('');
  const last = (v4?.messages || []).at(-1)?.text || '';
  log('P4 계획 중 일반 말 = 대기열, 계획 뒤 처리', busy.status === 409 && busy.body.error === 'PLAN_RUNNING' && vq?.queue[0] === mm?.id && o4 === 'SASAHA' && /끼어든 말$/.test(last) && v4.conv.run.status === 'done',
    `409? ${busy.status} · 대기 ${JSON.stringify(vq?.queue)} · ${o4} · ${brief(v4?.messages || [])}`);

  // P5 중단
  const c3 = await newConv();
  const plan3 = { nodes: [step('t1', '', [{ type: 'query', text: 'SLOW:6000 오래 걸림' }]), step('t2', '', [{ type: 'query', text: '가면 안 됨' }])], edges: [edge('t1', 'out', 't2')] };
  await api('POST', `/api/convs/${c3.id}/plan`, { as: ME, plan: plan3 });
  await poll(async () => (await view(c3.id)).working, 3000);
  await api('POST', `/api/convs/${c3.id}/messages`, { as: ME, text: '중단 뒤 말' });
  const st = await api('POST', `/api/convs/${c3.id}/plan/stop`, { as: ME });
  const v5 = await poll(async () => { const v = await view(c3.id); return !v.working && v.messages.filter((m) => m.authorType === 'agent').length >= 2 && v; }, 8000);
  const ms5 = v5?.messages || [];
  log('P5 중단 = 지금 단계 멈춤 + stopped, 다음 단계 안 감, 대기열 이어 처리', st.body.stopped === 1 && v5?.conv.run.status === 'stopped' && !ms5.some((m) => m.text.includes('가면 안 됨'))
    && ms5.find((m) => m.authorType === 'agent')?.stopped === true && /중단 뒤 말$/.test(ms5.at(-1)?.text || ''), `${st.body.stopped} · ${v5?.conv.run.status} · ${brief(ms5)}`);

  // P6 갈래 '아님' → 아님 출구 · P7 판단을 못 읽으면 중단 + 한 줄 오류
  const branchPlan = (ans) => ({ nodes: [step('a', '', [{ type: 'query', text: '먼저' }]), step('b', '확인', [{ type: 'query', text: `ANSWER:${ans} 충분한가` }], 'branch'),
    step('c', '', [{ type: 'query', text: '맞음 길' }]), step('d', '', [{ type: 'query', text: '아님 길' }])], edges: [edge('a', 'out', 'b'), edge('b', 'yes', 'c'), edge('b', 'no', 'd')] });
  const c6 = await newConv();
  await api('POST', `/api/convs/${c6.id}/plan`, { as: ME, plan: branchPlan('아님') });
  const v6 = await poll(async () => { const v = await view(c6.id); return v.conv.run?.status === 'done' && !v.working && v; });
  const ms6 = v6?.messages || [];
  log('P6 갈래 아님 → 아님 출구', ms6.map(kind).join('') === 'SAJjSA' && ms6[2].text.startsWith('[계획 갈래 · 확인] 조건:') && ms6[3].planJudge?.choice === 'no' && /아님 길$/.test(ms6[4].text) && !ms6.some((m) => m.text.includes('맞음 길'))
    && JSON.stringify(v6.conv.run.done.map((x) => x.nodeId + (x.choice || ''))) === '["a","bno","d"]', brief(ms6));
  const c7 = await newConv();
  await api('POST', `/api/convs/${c7.id}/plan`, { as: ME, plan: branchPlan('글쎄') });
  const v7 = await poll(async () => { const v = await view(c7.id); return v.conv.run?.status === 'stopped' && !v.working && v; });
  log('P7 판단 못 읽음 → 중단 + 오류 한 줄', !!v7 && /읽지 못해/.test(v7.conv.run.error || '') && !v7.messages.some((m) => /(맞음|아님) 길/.test(m.text)) && v7.conv.run.at === 'b', `${v7?.conv.run.status} ${v7?.conv.run.error} · ${brief(v7?.messages || [])}`);

  // P8 여기서 확인 (v6 U7d): paused = 사람 차례 → 멈춤 중 말은 바로 감 (세션에만 '[계획 단계 n/N · 이름] 확인 중 — 주인 말' + 그 단계 보충 파일 줄, 저장 글은 그대로)
  //   옛 '고쳐서 다시'(…/plan/retry) 없음 · 말 턴 중 [계속] → 그 턴이 끝난 뒤 다음 단계 · 멈춤 아닐 때 계속 409
  const c8 = await newConv();
  const r8 = await api('POST', `/api/convs/${c8.id}/plan`, { as: ME, plan: { nodes: [{ ...step('p1', '초안', [{ type: 'query', text: '초안 쓰기' }]), pause: true, answer: 'short' }, step('p2', '', [{ type: 'query', text: '마무리' }])], edges: [edge('p1', 'out', 'p2')] } });
  await poll(async () => { const v = await view(c8.id); return v.conv.run?.status === 'paused' && !v.working; });
  await sleep(2500); // 세션이 쉬다 끝나도 (AGENT_IDLE_MS) 멈춘 계획은 그대로
  const v8a = await view(c8.id); if (v8a.conv.run?.status !== 'paused') console.log('P8 쉬다 끝남 뒤', JSON.stringify(v8a.conv.run));
  const early = await api('POST', `/api/convs/${c8.id}/plan`, { as: ME, plan: plan2 });
  const rt = await api('POST', `/api/convs/${c8.id}/plan/retry`, { as: ME, note: '더 짧게' });
  const card8 = v8a.messages.find((m) => m.planStep)?.planStep;
  const q8 = (await api('POST', `/api/convs/${c8.id}/messages`, { as: ME, text: 'ECHO: 멈춘 동안 말' })).body.message;
  const e8 = await poll(async () => { const v = await view(c8.id); return !v.working && v.messages.filter((m) => m.authorType === 'agent').length === 2 && v; });
  const echo8 = e8?.messages.at(-1)?.text || '', file8 = card8?.file || '';
  const head8 = echo8.startsWith('받은 글:\n[계획 단계 1/2 · 초안] 확인 중 — 주인 말\n- ') && echo8.includes(file8.split('/').at(-1)) && echo8.endsWith('\nECHO: 멈춘 동안 말');
  await api('POST', `/api/convs/${c8.id}/messages`, { as: ME, text: 'SLOW:1200 고친 결과 다시' });
  await poll(async () => (await view(c8.id)).working, 3000);
  const ct = await api('POST', `/api/convs/${c8.id}/plan/continue`, { as: ME });
  const v8c = await poll(async () => { const v = await view(c8.id); return v.conv.run?.status === 'done' && !v.working && v; });
  const ct2 = await api('POST', `/api/convs/${c8.id}/plan/continue`, { as: ME });
  log('P8 여기서 확인 · 멈춤 중 말 바로 + 머리 줄 · 말 턴 중 계속 = 턴 뒤 다음 단계', r8.status === 201 && v8a?.conv.run.paused === 'p1' && v8a.conv.run.at === 'p2' && early.status === 409 && rt.status !== 200
    && q8?.text === 'ECHO: 멈춘 동안 말' && head8 && /^\.acora\/CONV-[\w-]+\/workflow\/PLAN-[\w-]+\/1-초안\.md$/.test(file8) && ct.status === 200
    && (v8c?.messages || []).map(kind).join('') === 'SAHAHASA' && v8c.messages[6].planStep?.nodeId === 'p2' && ct2.status === 409 && ct2.body.error === 'NOT_PAUSED',
    `${rt.status} · ${file8} · ${echo8.replace(/\n/g, '/')} · ${ct.status} ${ct2.status} · ${brief(v8c?.messages || (await view(c8.id)).messages)}`);

  // P23 (v6 U7c) 깃발 = 묻는 유일한 자리: 깃발 단계 턴의 ask_user → 질문 카드 → 답이 같은 턴의 도구 결과 → 그 턴 끝에 멈춤
  //   깃발 없는 단계 · 갈래 판단 · 병렬 묶음 = 거절 한 줄 (카드 없음, 같은 문구). 권한 승인·보통 대화는 상관없음 (question_api·perm_api)
  const DENY = '질문 없이 가장 무난한 가정으로 진행', UIH = { origin: BASE, 'x-acora-ui': UI_SECRET };
  const cF = await newConv();
  await api('POST', `/api/convs/${cF.id}/plan`, { as: ME, plan: { nodes: [{ ...step('f1', '확인', [{ type: 'query', text: 'MCP:ask_user 가설 묻기' }]), pause: true }, step('f2', '', [{ type: 'query', text: '정리' }])], edges: [edge('f1', 'out', 'f2')] } });
  const qF = await poll(async () => (await view(cF.id)).approvals?.find((x) => x.status === 'pending' && x.tool === 'mcp__acora__ask_user'));
  const ansF = qF && await api('POST', `/api/approvals/${qF.id}/answer`, { as: ME, answers: Object.fromEntries(qF.questions.map((x) => [x.question, x.options[0].label])) }, UIH);
  const vF = await poll(async () => { const v = await view(cF.id); return v.conv.run?.status === 'paused' && !v.working && v; });
  const mF = vF?.messages || [];
  log('P23 깃발 단계 질문 → 답이 같은 턴 → 단계 끝에 멈춤', !!qF && ansF?.status === 200 && mF.map(kind).join('') === 'SA' && /앱 도구 결과: 주인의 답/.test(mF[1].text) && vF.conv.run.paused === 'f1',
    `${!!qF} ${ansF?.status} ${brief(mF)} ${vF?.conv?.run?.status}`);
  await api('POST', `/api/convs/${cF.id}/plan/stop`, { as: ME });

  const denyCase = async (plan, done) => {
    const c = await newConv(); await api('POST', `/api/convs/${c.id}/plan`, { as: ME, plan });
    const v = await poll(async () => { const x = await view(c.id); return done(x.conv.run?.status) && !x.working && x; }, 15000);
    return { v, deny: (v?.messages || []).filter((m) => m.authorType === 'agent' && m.text.includes('앱 도구 결과: ' + DENY)).length, cards: (v?.approvals || []).length };
  };
  const d1 = await denyCase({ nodes: [step('n1', '', [{ type: 'query', text: 'MCP:ask_user 물어보기' }])], edges: [] }, (x) => x === 'done');
  const d2 = await denyCase({ nodes: [step('j', '', [{ type: 'query', text: 'JUDGEASK MCP:ask_user 충분한가' }], 'branch'), step('y', '', [{ type: 'query', text: '끝' }])], edges: [edge('j', 'yes', 'y')] }, (x) => x === 'stopped');
  // 병렬 묶음은 묶음 한 턴인 엔진만 (아니면 하나씩 = 깃발 단계 하나)
  const d3 = !ENGINE_CAPS.parallelSubagents ? null : await denyCase({ nodes: [{ id: 's', kind: 'start', items: [], pos: { x: 0, y: 0 } }, { ...step('g1', '', [{ type: 'query', text: 'MCP:ask_user 가' }]), pause: true }, { ...step('g2', '', [{ type: 'query', text: '나' }]), pause: true }],
    edges: [edge('s', 'out', 'g1'), edge('s', 'out', 'g2')] }, (x) => x === 'paused');
  log('P24 깃발 없는 단계 · 갈래 판단 · 병렬 묶음 = 묻기 거절 (카드 없음)', d1.deny === 1 && d1.cards === 0 && d2.deny === 1 && d2.cards === 0 && (!d3 || (d3.deny === 1 && d3.cards === 0 && !!d3.v?.messages[0].planStep.group)),
    `${JSON.stringify([d1, d2, d3].filter(Boolean).map((x) => [x.deny, x.cards, x.v?.conv?.run?.status]))}`);

  // P25 (v6 U7g) 빈칸(필수)이 비면 시작하지 않고 빈칸 카드 (wfStart {title, plan}) → 200 {card, message} · 카드에서 채워 시작 = 201 · 카드에서 보냈는데 비면 400 · 빈칸(선택)은 비어도 시작
  const c25 = await newConv();
  const bp = (text, optional = false) => ({ nodes: [step('a', '자료 받기', [{ type: 'blank', label: '파일', text, ...(optional ? { optional } : {}) }, { type: 'query', text: '읽기' }])], edges: [] });
  const r25 = await api('POST', `/api/convs/${c25.id}/plan`, { as: ME, plan: bp('') });
  const v25 = await view(c25.id), card25 = v25.messages.find((m) => m.id === r25.body.card);
  const e25 = await api('POST', `/api/convs/${c25.id}/plan`, { as: ME, plan: bp(''), fromMsg: r25.body.card });
  const s25 = await api('POST', `/api/convs/${c25.id}/plan`, { as: ME, plan: bp('회의록.txt'), fromMsg: r25.body.card });
  await poll(async () => { const v = await view(c25.id); return v.conv.run?.status === 'done' && !v.working; });
  const c25b = await newConv(), o25 = await api('POST', `/api/convs/${c25b.id}/plan`, { as: ME, plan: bp('', true) });
  await poll(async () => { const v = await view(c25b.id); return v.conv.run?.status === 'done' && !v.working; });
  log('P25 빈칸(필수) 빔 → 빈칸 카드 · 채워 시작 · 빈칸(선택) 빔 = 시작', r25.status === 200 && !!r25.body.card && !r25.body.run && !v25.conv.run && card25?.authorType === 'agent' && card25.wfStart?.title === '자료 받기'
    && card25.wfStart.plan.nodes.some((n) => n.items.some((i) => i.type === 'blank' && i.optional === false && i.text === '')) && v25.conv.title === '자료 받기'
    && e25.status === 400 && e25.body.error === 'BLANKS_EMPTY' && s25.status === 201 && s25.body.plan.fromMsg === r25.body.card && o25.status === 201,
    `${r25.status} ${JSON.stringify(r25.body).slice(0, 120)} · ${e25.status} ${e25.body.error} · ${s25.status} · ${o25.status}`);

  // P9 AI가 세운 계획: 앱 도구 todo_set → by:'claude' 계획 (같은 턴의 두 번째 호출이 상태를 고침) · barPlan (P3: 내장 TodoWrite는 꺼짐 → ATODO:)
  const c9 = await newConv();
  await api('POST', `/api/convs/${c9.id}/messages`, { as: ME, text: 'ATODO: 표 정리' });
  const v9 = await poll(async () => { const v = await view(c9.id); return !v.working && v.messages.some((m) => m.authorType === 'agent') && v; });
  const cp = (v9?.conv.plans || []).filter((x) => x.by === 'claude');
  log('P9 todo_set → AI 계획 bar', cp.length === 1 && cp[0].nodes.map((n) => n.name + ':' + n.status).join(',') === '자료 찾기:completed,표 만들기:in_progress,정리하기:pending' && v9.conv.barPlan === cp[0].id && !v9.conv.run,
    JSON.stringify(cp.map((x) => x.nodes.map((n) => n.status))));

  // P13 계획 전체 지도 (첫 턴 세션에만): 시작부터 화살표 순서 · 다음·갈래 출구 · 라벨 뜻 · 여기서 확인 · 글의 따옴표·꺾쇠 바꿈
  {
    const pm = cleanPlan({ nodes: [{ id: 's3', kind: 'step', name: '더 "찾기"', items: [{ type: 'blank', label: '톤', text: '짧게' }] }, { id: 's1', kind: 'step', items: [{ type: 'ban', text: '추측' }] }, { id: 'b1', kind: 'branch', items: [{ type: 'query', text: '3곳 이상' }] }, { id: 's2', kind: 'step', pause: true, items: [{ type: 'query', text: '표' }] }],
      edges: [{ from: ['s1', 'out'], to: ['b1', 'in'] }, { from: ['b1', 'yes'], to: ['s2', 'in'] }, { from: ['b1', 'no'], to: ['s3', 'in'] }, { from: ['s3', 'out'], to: ['b1', 'in'] }] });
    const t = planMap(pm), at = (s) => t.indexOf(s);
    log('P13 계획 전체 지도', at('id="s1"') < at('id="b1"') && at('id="b1"') < at('id="s2"') && at('id="s2"') < at('id="s3"') && t.includes('yes="s2" no="s3"') && t.includes('pause="주인 확인" next="끝"')
      && t.includes('- 규칙: 추측') && t.includes('- 톤: 짧게') && t.includes('name="더 &quot;찾기&quot;"') && t.includes('<labels>') && t.includes('<rules>'), t.length + '자');
  }

  // P14 번호 = 흐름 순서 (만든 순서 아님): 갈래 두 출구 뒤 같은 번호 · 되돌아가는 반복은 번호에 안 셈 · 합쳐지는 단계는 가장 긴 길 기준 · 안 이은 단계는 N 뒤
  {
    const st = (id) => ({ id, kind: 'step', items: [{ type: 'query', text: id }] }), br = (id) => ({ id, kind: 'branch', items: [{ type: 'query', text: id }] }), E = (a, o, b) => ({ from: [a, o], to: [b, 'in'] });
    const pm = ({ nodes: [st('z9'), st('x0'), st('a1'), br('q1'), st('a2'), st('k1'), br('q2'), st('k2')],
      edges: [E('a1', 'out', 'q1'), E('q1', 'no', 'a2'), E('a2', 'out', 'q1'), E('q1', 'yes', 'k1'), E('k1', 'out', 'q2'), E('q2', 'yes', 'k2'), E('q2', 'no', 'z9'), E('k2', 'out', 'z9')] });
    const o = planOrder(pm), ids = o.order.map((n) => n.id).join(','), n = o.num;
    const t = planMap(pm);
    log('P14 번호 흐름 순서', n.a1 === 1 && n.k1 === 2 && n.a2 === 2 && n.k2 === 3 && n.z9 === 4 && o.N === 4 && n.x0 === 5 && n.q1 === undefined
      && ids.indexOf('a1') < ids.indexOf('q1') && ids.indexOf('q1') < ids.indexOf('k1') && ids.indexOf('k2') < ids.indexOf('z9') && ids.endsWith('x0')
      && stepNo(pm, pm.nodes.find((x) => x.id === 'z9')).join('/') === '4/4' && t.includes('<plan steps="4">') && t.includes('id="a1" no="1"'), `${ids} · ${JSON.stringify(n)}`);
  }

  // P10 판단 읽기 = 첫 줄(문장 부호·마크다운 뺌)이 정확히 한 단어일 때만 · 계획 전체 목록 GET /plans (주인만)
  const pc = [['아님.\n맞음일 수도', 'no'], ['  \n**맞음**', 'yes'], ['No.', 'no'], ['**맞음** 입니다', null], ['그런 듯\n결국 아님', null], ['Yes, but no', null], ['글쎄', null]].map(([t, w]) => parseChoice(t) === w);
  const all = await api('GET', `/api/convs/${c1.id}/plans?${Q}`), nope = await api('GET', `/api/convs/${c1.id}/plans?as=${encodeURIComponent('@남')}`);
  log('P10 판단 첫 줄 우선 · 계획 전체 목록', pc.every(Boolean) && all.status === 200 && all.body.plans?.length === 2 && all.body.plans.every((x) => x.by === 'user') && nope.status === 403,
    `${pc.join(',')} · ${all.status} ${all.body.plans?.length} · ${nope.status}`);

  // P11 계획 수 상한: 직접 20 · AI 할 일 10 따로, 도는 계획·bar 계획은 남김
  const cc = { plans: [...Array.from({ length: 25 }, (_, i) => ({ id: 'u' + i, by: 'user' })), ...Array.from({ length: 12 }, (_, i) => ({ id: 'a' + i, by: 'claude' }))], run: { planId: 'u0' }, barPlan: 'a0' };
  capPlans(cc);
  log('P11 계획 수 상한 따로 · 도는 계획 남김', cc.plans.filter((x) => x.by === 'user').length === 21 && cc.plans.filter((x) => x.by === 'claude').length === 11 && cc.plans.some((x) => x.id === 'u0') && cc.plans.some((x) => x.id === 'a0'),
    `${cc.plans.filter((x) => x.by === 'user').length} / ${cc.plans.filter((x) => x.by === 'claude').length}`);

  // P15 병렬 (11-25): a → {b, c} → d. b·c는 한 턴(병렬 묶음 카드, 서브 agent 안내) · d는 b·c가 끝난 뒤 · 지도 next="b,c"
  //   한 턴에 여럿을 못 돌리는 엔진(parallelSubagents 아님) = 같은 계획을 b → c 차례로 (묶음 카드 없음), 합치는 단계는 둘 다 끝난 뒤 그대로
  const PAR = !!ENGINE_CAPS.parallelSubagents, stepsOf = (ms) => ms.filter((m) => m.planStep).map((m) => (m.planStep.group ? m.planStep.group.map((x) => x.nodeId).join('+') : m.planStep.nodeId)).join(',');
  const c15 = await newConv();
  const plan15 = { nodes: [step('a', '', [{ type: 'query', text: '먼저' }]), step('b', '가', [{ type: 'query', text: '갈래 가' }]), step('c', '나', [{ type: 'query', text: '갈래 나' }]), step('d', '', [{ type: 'query', text: '합치기' }])],
    edges: [edge('a', 'out', 'b'), edge('a', 'out', 'c'), edge('b', 'out', 'd'), edge('c', 'out', 'd')] };
  const r15 = await api('POST', `/api/convs/${c15.id}/plan`, { as: ME, plan: plan15 });
  const v15 = await poll(async () => { const v = await view(c15.id); return v.conv.run?.status === 'done' && !v.working && v; });
  const m15 = v15?.messages || [], g15 = m15.find((m) => m.planStep?.group);
  const shape15 = PAR ? m15.map(kind).join('') === 'SASASA' && stepsOf(m15) === 'a,b+c,d' && /^\[계획 병렬 2\/3\]/.test(g15.text) && /서브 agent/.test(g15.text) && /- 할 일: 갈래 가/.test(g15.text) && /- 할 일: 갈래 나/.test(g15.text)
    : m15.map(kind).join('') === 'SASASASA' && stepsOf(m15) === 'a,b,c,d' && !g15 && /^\[계획 단계 2\/3 · 가\]/.test(m15[2].text) && /- 할 일: 갈래 가/.test(m15[2].text) && /^\[계획 단계 2\/3 · 나\]/.test(m15[4].text) && /- 할 일: 갈래 나/.test(m15[4].text) && !m15.some((m) => /계획 병렬/.test(m.text));
  log('P15 병렬 묶음 = 엔진이 되면 한 턴, 아니면 차례로 · 합치는 단계는 뒤', r15.status === 201 && r15.body.plan.edges.length === 5 /* + 시작점 화살표 */ && shape15 && m15.at(-2).planStep?.nodeId === 'd'
    && /next="b,c"/.test(m15[1].text) && JSON.stringify(v15.conv.run.done.map((x) => x.nodeId)) === '["a","b","c","d"]', `${m15.map(kind).join('')} · ${brief(m15)} · ${JSON.stringify(v15?.conv.run)}`);

  // P16 합쳐짐 대기: a → {b, c}, b → b2 → d, c → d → d는 b2 뒤 (c와 같이 안 감). cleanPlan: 모든 출구 여러 개, 같은 곳 두 번은 하나
  const pk = { nodes: ['a', 'b', 'c', 'b2', 'd'].map((id) => ({ id, kind: 'step' })), edges: [edge('a', 'out', 'b'), edge('a', 'out', 'c'), edge('b', 'out', 'b2'), edge('c', 'out', 'd'), edge('b2', 'out', 'd')] };
  const run16 = { done: [{ nodeId: 'a' }], queue: ['b', 'c'] }, k1 = planPick(pk, run16); run16.done.push(...k1.map((nodeId) => ({ nodeId }))); run16.queue.push('b2', 'd');
  const k2 = planPick(pk, run16); run16.done.push(...k2.map((nodeId) => ({ nodeId }))); run16.queue.push('d');
  const k3 = planPick(pk, run16);
  const cp16 = cleanPlan({ nodes: [step('x', '', [{ type: 'query', text: 'q' }]), step('y', '', []), step('z', '', []), step('w', '', [], 'branch')],
    edges: [edge('x', 'out', 'y'), edge('x', 'out', 'z'), edge('x', 'out', 'y'), edge('x', 'out', 'w'), edge('w', 'yes', 'y'), edge('w', 'yes', 'z')] }); // 11-28 C1: 갈래 출구도 여러 개 = 병렬 · 같은 화살표 두 번만 하나로 (+ 시작점 화살표)
  log('P16 준비된 것만 묶음 · 출구 규칙', k1.join(',') === 'b,c' && k2.join(',') === 'b2' && k3.join(',') === 'd' && cp16.edges.length === 6, `${k1} | ${k2} | ${k3} · 화살표 ${cp16.edges.length}`);
  // P17 (v5 S2) 백그라운드 셸(개발 서버처럼 계속 도는 것)만 남긴 단계: 단계 끝 셈에 안 넣음 → 멈춤·확인 카드 없이 다음 단계 (옛 why='bg' 없음)
  const c17 = await newConv();
  await api('POST', `/api/convs/${c17.id}/plan`, { as: ME, plan: { nodes: [step('a', '', [{ type: 'query', text: 'BG: 크롤링' }]), step('b', '', [{ type: 'query', text: '저장' }])], edges: [edge('a', 'out', 'b')] } });
  const w17 = await poll(async () => { const v = await view(c17.id); return v.conv.run?.status === 'done' && !v.working && v; });
  const m17 = w17?.messages || [];
  log('P17 백그라운드 셸만 남긴 단계 = 멈춤 없이 끝까지', m17.some((m) => m.authorType === 'agent' && /백그라운드에서 돌리는 중/.test(m.text))
    && m17.filter((m) => m.planStep).length === 2 && !('why' in (w17?.conv.run || {})) && !('paused' in (w17?.conv.run || {})) && !('waiting' in (w17?.conv.run || {})),
    `${JSON.stringify(w17?.conv?.run)}`);

  // P22 (v5 S1) AI가 workflow_start {id}: id = workflow_draft가 돌려준 id → [실행](POST …/plan)과 같은 서버 함수 = 같은 실행 · 도는 중이면 거절 한 줄 · 모르는 id 거절
  const c22 = await newConv();
  await api('POST', `/api/convs/${c22.id}/messages`, { as: ME, text: 'MCP:workflow_draft 짜줘' });
  const d22 = await poll(async () => { const v = await view(c22.id); const m = v.messages.find((x) => x.parts?.[0]?.type === 'workflow'); return m && !v.working && v.messages.some((x) => /앱 도구 결과/.test(x.text || '')) && { m, v }; });
  const said22 = d22?.v.messages.find((x) => /앱 도구 결과/.test(x.text || ''))?.text || '';
  await api('POST', `/api/convs/${c22.id}/messages`, { as: ME, text: `MCP:workflow_start MCPID:${d22?.m.id} 시작해` });
  const v22 = await poll(async () => { const v = await view(c22.id); return v.conv.run?.status === 'done' && !v.working && v; });
  const c22b = await newConv(); // 사람 [실행] = 같은 workflow를 POST …/plan
  await api('POST', `/api/convs/${c22b.id}/plan`, { as: ME, plan: d22?.m.parts[0].plan });
  const v22b = await poll(async () => { const v = await view(c22b.id); return v.conv.run?.status === 'done' && !v.working && v; });
  const steps22 = (v) => (v?.messages || []).filter((m) => m.planStep).map((m) => `${m.planStep.n}/${m.planStep.N} ${m.planStep.name}|${m.text}`).join(' ; ');
  const plan22 = (v) => JSON.stringify((v?.conv.plans || []).at(-1)?.nodes.map(({ id, kind, name, items }) => ({ id, kind, name, items })));
  log('P22a workflow_draft 답에 id · workflow_start(id) = [실행]과 같은 실행 (같은 계획·같은 단계 글)', said22.includes(`id ${d22?.m.id}`) && !!v22 && (v22.conv.plans || []).length === 1 && v22.conv.plans[0].by === 'user'
    && steps22(v22) && steps22(v22) === steps22(v22b) && plan22(v22) === plan22(v22b) && v22.messages.some((m) => /앱 도구 결과: workflow를 시작했다/.test(m.text || '')),
    `${said22.slice(0, 80)} · ${steps22(v22)} ‖ ${steps22(v22b)}`);
  // 도는 중: 단계 턴 안에서 AI가 workflow_start → 거절 한 줄 (도는 workflow는 그대로 끝까지) · 모르는 id
  const c23 = await newConv();
  await api('POST', `/api/convs/${c23.id}/messages`, { as: ME, text: 'MCP:workflow_draft 짜줘' });
  const d23 = await poll(async () => { const v = await view(c23.id); const m = v.messages.find((x) => x.parts?.[0]?.type === 'workflow'); return m && !v.working && v.messages.some((x) => /앱 도구 결과/.test(x.text || '')) && m; });
  await api('POST', `/api/convs/${c23.id}/plan`, { as: ME, plan: { nodes: [step('a', '', [{ type: 'query', text: `MCP:workflow_start MCPID:${d23?.id}` }]), step('b', '', [{ type: 'query', text: '정리' }])], edges: [edge('a', 'out', 'b')] } });
  const v23 = await poll(async () => { const v = await view(c23.id); return v.conv.run?.status === 'done' && !v.working && v; });
  const no23 = (v23?.messages || []).find((m) => /앱 도구 결과/.test(m.text || '') && /도는 workflow/.test(m.text || ''));
  await api('POST', `/api/convs/${c23.id}/messages`, { as: ME, text: 'MCP:workflow_start MCPID:MSG-nope 시작해' });
  const bad23 = await poll(async () => (await view(c23.id)).messages.find((m) => /앱 도구 결과/.test(m.text || '') && /MSG-nope/.test(m.text || '')));
  const v23b = await view(c23.id);
  log('P22b 도는 중 workflow_start = 거절 한 줄 (도는 것 그대로) · 모르는 id 거절', !!no23 && /이미 도는 workflow가 있어 시작하지 않았다/.test(no23.text) && (v23?.conv.plans || []).filter((p) => p.by === 'user').length === 1
    && v23.messages.filter((m) => m.planStep).length === 2 && !!bad23 && /workflow가 없다/.test(bad23.text) && (v23b.conv.plans || []).filter((p) => p.by === 'user').length === 1,
    `${no23?.text?.slice(0, 80)} · ${bad23?.text?.slice(0, 80)}`);

  // P18 (11-28 C1) 시작점 병렬: start → {a, b} → c. 첫 턴 = a·b 병렬 묶음 (지도 포함), c는 둘 뒤
  const c18 = await newConv();
  const r18 = await api('POST', `/api/convs/${c18.id}/plan`, { as: ME, plan: { nodes: [{ id: 's', kind: 'start', pos: { x: 0, y: 0 } }, step('a', '가', [{ type: 'query', text: '시작 가' }]), step('b', '나', [{ type: 'query', text: '시작 나' }]), step('c', '', [{ type: 'query', text: '합치기' }])],
    edges: [edge('s', 'out', 'a'), edge('s', 'out', 'b'), edge('a', 'out', 'c'), edge('b', 'out', 'c')] } });
  const v18 = await poll(async () => { const v = await view(c18.id); return v.conv.run?.status === 'done' && !v.working && v; });
  const m18 = v18?.messages || [];
  const shape18 = PAR ? r18.body.run?.group?.join() === 'a,b' && m18.map(kind).join('') === 'SASA' && stepsOf(m18) === 'a+b,c' && m18[0].text.startsWith('[계획 병렬 1/2]')
    : !r18.body.run?.group && m18.map(kind).join('') === 'SASASA' && stepsOf(m18) === 'a,b,c' && m18[0].text.startsWith('[계획 단계 1/2 · 가]') && m18[2].text.startsWith('[계획 단계 1/2 · 나]');
  log('P18 시작점 병렬 → 합류', r18.status === 201 && r18.body.run.at === 'a' && shape18 && m18.at(-2)?.planStep?.nodeId === 'c' && JSON.stringify(v18?.conv?.run.done.map((x) => x.nodeId)) === '["a","b","c"]', `${r18.status} ${JSON.stringify(r18.body.run)} · ${brief(m18)}`);

  // P19 (11-28 버그) 갈래 출구 여러 화살표: f.yes → g, h, i 모두 실행 (병렬) → j 합류. 아님 길(k)은 안 감
  const c19 = await newConv();
  const r19 = await api('POST', `/api/convs/${c19.id}/plan`, { as: ME, plan: { nodes: [step('a', '', [{ type: 'query', text: '먼저' }]), step('f', '', [{ type: 'query', text: 'ANSWER:맞음 충분한가' }], 'branch'),
    step('g', '', [{ type: 'query', text: '길 g' }]), step('h', '', [{ type: 'query', text: '길 h' }]), step('i', '', [{ type: 'query', text: '길 i' }]), step('j', '', [{ type: 'query', text: '합류 j' }]), step('k', '', [{ type: 'query', text: '아님 k' }])],
    edges: [edge('a', 'out', 'f'), edge('f', 'yes', 'g'), edge('f', 'yes', 'h'), edge('f', 'yes', 'i'), edge('f', 'no', 'k'), edge('g', 'out', 'j'), edge('h', 'out', 'j'), edge('i', 'out', 'j')] } });
  const v19 = await poll(async () => { const v = await view(c19.id); return v.conv.run?.status === 'done' && !v.working && v; });
  const m19 = (v19 || await view(c19.id)).messages || [], g19 = m19.find((m) => m.planStep?.group);
  const shape19 = PAR ? g19?.planStep.group.map((x) => x.nodeId).join() === 'g,h,i' && /길 h/.test(g19.text) && /길 i/.test(g19.text) : !g19 && stepsOf(m19) === 'a,g,h,i,j' && ['길 g', '길 h', '길 i'].every((t) => m19.filter((m) => m.planStep && m.text.includes(t)).length === 1);
  log('P19 갈래 출구 g·h·i 모두 실행 → j', r19.status === 201 && r19.body.plan.edges.filter((e) => e.from.join() === 'f,yes').length === 3 && shape19
    && !m19.some((m) => /아님 k/.test(m.text)) && JSON.stringify(v19?.conv?.run.done.map((x) => x.nodeId)) === '["a","f","g","h","i","j"]', `${brief(m19)} · ${JSON.stringify((v19 || await view(c19.id)).conv?.run)}`);

  // P20 닿지 않는 노드 = 400 + 이유 (지우고 돌리지 않음) · 옛 계획(시작점 없음)은 P1처럼 붙여서 돎
  const c20 = await newConv();
  const r20 = await api('POST', `/api/convs/${c20.id}/plan`, { as: ME, plan: { nodes: [step('a', '', [{ type: 'query', text: '하나' }]), step('b', '외딴', [{ type: 'query', text: '둘' }])], edges: [] } });
  const v20 = await view(c20.id);
  log('P20 닿지 않는 노드 = 오류 · 옛 계획에 시작점', r20.status === 400 && r20.body.error === 'INVALID_PLAN' && (r20.body.reason || '').includes('닿지 않는 노드: b(외딴)') && !v20.conv.run
    && r1.body.plan.nodes[0].kind === 'start' && r1.body.plan.edges[0].to[0] === 'a', `${r20.status} ${r20.body.reason}`);

  // P21 반복 상한 (설정 plan.loopMax, 기본 10): GET 기본값 · PUT 사람만·1~100 정수 · 3으로 바꾸면 a → q(갈래, 늘 아님) → r → q … 같은 노드로 3번 되돌아간 뒤 멈춤 + 오류 한 줄 (자리 = 방금 끝난 r) · 재개 = 횟수 다시 셈
  const N = 3, UI = { origin: BASE, 'x-acora-ui': UI_SECRET };
  const g21 = await api('GET', '/api/settings/plan');
  const bad21 = await Promise.all([0, 101, 2.5, '3', null].map((v) => api('PUT', '/api/settings/plan', { as: ME, loopMax: v }, UI)));
  const ai21 = await api('PUT', '/api/settings/plan', { as: ME, loopMax: N }, { ...UI, 'x-agent-id': 'x' });
  const ok21 = await api('PUT', '/api/settings/plan', { as: ME, loopMax: N }, UI), g21b = await api('GET', '/api/settings/plan');
  log('P21a 반복 상한 설정 = 기본 10 · 잘못된 값 400 · AI 403 · 바꾸면 GET에 반영', g21.body.loopMax === LOOP_MAX && LOOP_MAX === 10 && bad21.every((r) => r.status === 400 && r.body.error === 'INVALID_LOOP_MAX')
    && ai21.status === 403 && ok21.status === 200 && ok21.body.loopMax === N && g21b.body.loopMax === N, `${g21.body.loopMax} · ${bad21.map((r) => r.status)} · ${ai21.status} · ${ok21.status} ${g21b.body.loopMax}`);
  const c21 = await newConv();
  await api('POST', `/api/convs/${c21.id}/plan`, { as: ME, plan: { nodes: [step('a', '', [{ type: 'query', text: '먼저' }]), step('q', '', [{ type: 'query', text: 'ANSWER:아님 충분한가' }], 'branch'), { ...step('r', '', [{ type: 'query', text: '다시 하기' }]), answer: 'short' }, step('d', '', [{ type: 'query', text: '끝 길' }])],
    edges: [edge('a', 'out', 'q'), edge('q', 'no', 'r'), edge('r', 'out', 'q'), edge('q', 'yes', 'd')] } });
  const v21 = await poll(async () => { const v = await view(c21.id); return v.conv.run?.status === 'stopped' && !v.working && v; }, 90000);
  const m21 = v21?.messages || [];
  const re21 = await api('POST', `/api/convs/${c21.id}/plan/resume`, { as: ME });
  const v21b = await poll(async () => { const v = await view(c21.id); return v.conv.run?.status === 'running' && v; }, 3000);
  await api('POST', `/api/convs/${c21.id}/plan/stop`, { as: ME });
  await poll(async () => { const v = await view(c21.id); return v.conv.run?.status === 'stopped' && !v.working; });
  log('P21 반복 상한 3 = 3번 뒤 멈춤 + 오류 한 줄(3번) · 재개 = 다시 셈', v21?.conv.run.error === '반복이 3번을 넘어 멈췄어요' && v21.conv.run.at === 'r' && v21.conv.run.loops?.q === N
    && m21.filter((m) => m.planJudge && m.authorType === 'human').length === N + 1 && m21.filter((m) => m.planStep?.nodeId === 'r').length === N + 1 && !m21.some((m) => /끝 길/.test(m.text))
    && m21.filter((m) => m.planStep?.nodeId === 'r').every((m, i) => m.planStep.file === `.acora/${c21.id}/workflow/${v21.conv.run.planId}/2-단계${i ? '-' + (i + 1) : ''}.md` && (i ? m.planStep.retry === i : !m.planStep.retry))
    && re21.status === 200 && !!v21b && !v21b.conv.run.error && (v21b.conv.run.loops?.q || 0) < N, `${v21?.conv.run.status} ${v21?.conv.run.error} · ${JSON.stringify(v21?.conv.run.loops)} · 재개 ${re21.status} ${JSON.stringify(v21b?.conv.run.loops)}`);
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  osx.killTree(srv, { wait: true });
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
