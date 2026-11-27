// 계획(프롬프팅 시각화 C1) 서버 시험 (docs/specs/prompt-viz.md). 진짜 claude는 부르지 않음: 가짜 claude(tests/fake-claude.mjs)
// P1 계획 저장(conv.plans·run) · P2 단계 차례대로 한 턴씩 + 단계 글 모양 + 갈래는 '맞음'으로 · P3 보낼 글 없음 400 · 도는 중 409
// P10 판단 첫 줄 한 단어 · GET /plans · P11 계획 수 상한 · P12 모든 AI 멈춤 = 멈춘 계획 중단
// P6 갈래 아님 · P7 판단 못 읽음 → 중단 · P8 여기서 확인(paused·고쳐서 다시·계속·대기열) · P9 TodoWrite → Claude 계획
// P4 계획 중 보낸 일반 말 = 대기열, 계획이 끝난 뒤 처리 · P5 중단 = 지금 단계 멈춤 + status 'stopped', 다음 단계 안 감, 대기열은 이어 처리
// 사용: node tests/plan_api.mjs   (PORT=4315 기본, TEST_DIR로 임시 폴더 지정)
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseChoice, capPlans, cleanPlan, planMap, stepNo, planPick } from '../server/agents/workspace.mjs';
import { planOrder } from '../shared/planOrder.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-plan-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, 'store.json'), JSON.stringify({ version: 1, people: [{ handle: '@나', name: '나' }, { handle: '@남', name: '남' }] }));
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, ms = 10000) => { for (let t = 0; t < ms; t += 100) { const v = await fn(); if (v) return v; await sleep(100); } return fn(); };
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0', AGENT_IDLE_MS: '1500', // 쉬는 세션 1.5초 뒤 끝냄 (멈춘 계획이 그대로 남는지)
  CLAUDE_BIN: process.execPath, ACORA_TEST_CLAUDE_ARGS: JSON.stringify([path.join(ROOT, 'tests', 'fake-claude.mjs')]) };
delete env.WORKFLOW_AGENT_MOCK;
let srvLog = '';
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
srv.stderr.on('data', (d) => { srvLog += d; });
const api = async (method, p, body) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { raw: t }; } return { status: r.status, body: j }; };
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`;
const view = async (id) => (await api('GET', `/api/convs/${id}/messages?${Q}`)).body;
const newConv = async () => (await api('POST', '/api/convs', { as: ME })).body.conv;
const step = (id, name, items, kind = 'step') => ({ id, kind, ...(name ? { name } : {}), items, pos: { x: 0, y: 0 } });
const edge = (a, out, b) => ({ from: [a, out], to: [b, 'in'] });
const kind = (m) => (m.planStep ? 'S' : m.planJudge ? (m.authorType === 'human' ? 'J' : 'j') : m.authorType === 'human' ? 'H' : 'A');
const brief = (ms) => ms.map((m) => `${kind(m)}:${m.text.replace(/\n/g, '/').slice(0, 40)}`).join(' | ');

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/canvases')).ok) break; } catch {} await sleep(250); }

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
  const expA = '[계획 단계 1/2 · 조사]\n- 쿼리: 시장 조사', expC = '[계획 단계 2/2]\n- 레퍼런스: 보고서.md\n- 금지: 추측\n- 형식: 표';
  const order = ms.map(kind).join('');
  log('P2 단계 차례대로 한 턴씩 · 갈래 판단 턴(맞음)', order === 'SAJjSA' && ms[0].text === expA && ms[4].text === expC && ms[0].planStep.nodeId === 'a' && ms[4].planStep.n === 2 && ms[4].planStep.N === 2 && ms[4].planStep.items.length === 3
    && ms[2].text === '[계획 갈래] 조건: 충분한가 — 지금까지 결과로 판단해 첫 줄에 맞음 또는 아님 한 단어만 답' && ms[3].planJudge?.choice === 'yes' && ms[3].planJudge.nodeId === 'b' && ms[3].planJudge.planId === r1.body.plan.id
    && /단계 1\/2 · 조사\]\/- 쿼리: 시장 조사$/.test(ms[1].text.replace(/\n/g, '/')) && JSON.stringify(v2.conv.run.done.map((x) => x.nodeId + (x.choice || ''))) === '["a","byes","c"]' && v2.conv.run.done[0].msgId === ms[0].id
    && v2.conv.title === '조사', `${order} · ${brief(ms)} · ${JSON.stringify(v2?.conv.run)}`);

  // P3 잘못된 계획 400
  const bad = await api('POST', `/api/convs/${c1.id}/plan`, { as: ME, plan: { nodes: [step('x', '이름만', [])], edges: [] } });
  const other = await api('POST', `/api/convs/${c1.id}/plan`, { as: '@남', plan: plan1 });
  const big = await api('POST', `/api/convs/${c1.id}/plan`, { as: ME, plan: { nodes: Array.from({ length: 12 }, (_, i) => step('k' + i, '', [{ type: 'query', text: 'x'.repeat(4000) }])), edges: [] } });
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

  // P8 여기서 확인: paused → 대기열 기다림 → 고쳐서 다시(같은 단계 + 고칠 점) → paused → 계속 → 다음 단계 → 대기열 처리
  const c8 = await newConv();
  await api('POST', `/api/convs/${c8.id}/plan`, { as: ME, plan: { nodes: [{ ...step('p1', '초안', [{ type: 'query', text: '초안 쓰기' }]), pause: true }, step('p2', '', [{ type: 'query', text: '마무리' }])], edges: [edge('p1', 'out', 'p2')] } });
  await poll(async () => { const v = await view(c8.id); return v.conv.run?.status === 'paused' && !v.working; });
  await sleep(2500); // 세션이 쉬다 끝나도 (AGENT_IDLE_MS) 멈춘 계획은 그대로
  const v8a = await view(c8.id); if (v8a.conv.run?.status !== 'paused') console.log('P8 쉬다 끝남 뒤', JSON.stringify(v8a.conv.run));
  const early = await api('POST', `/api/convs/${c8.id}/plan`, { as: ME, plan: plan2 });
  const q8 = (await api('POST', `/api/convs/${c8.id}/messages`, { as: ME, text: '멈춘 동안 말' })).body.message;
  await sleep(500);
  const v8q = await view(c8.id);
  const rt = await api('POST', `/api/convs/${c8.id}/plan/retry`, { as: ME, note: '더 짧게' });
  const v8b = await poll(async () => { const v = await view(c8.id); return v.conv.run?.status === 'paused' && v.messages.filter((m) => m.planStep).length === 2 && !v.working && v; });
  const ct = await api('POST', `/api/convs/${c8.id}/plan/continue`, { as: ME });
  const v8c = await poll(async () => { const v = await view(c8.id); return v.conv.run?.status === 'done' && !v.working && v.messages.at(-1)?.authorType === 'agent' && /멈춘 동안 말$/.test(v.messages.at(-1).text) && v; });
  const ct2 = await api('POST', `/api/convs/${c8.id}/plan/continue`, { as: ME });
  const retryCard = v8b?.messages?.filter((m) => m.planStep)[1];
  log('P8 여기서 확인 · 고쳐서 다시 · 계속 · 대기열', v8a?.conv.run.paused === 'p1' && v8a.conv.run.at === 'p2' && early.status === 409 && v8q.queue?.[0] === q8?.id && v8q.messages.filter((m) => m.authorType === 'agent').length === 1
    && rt.status === 200 && retryCard?.planStep.nodeId === 'p1' && retryCard.planStep.retry === 1 && retryCard.text.endsWith('\n고칠 점: 더 짧게') && ct.status === 200
    && (v8c?.messages || []).map(kind).join('') === 'SASASAHA' && ct2.status === 409 && ct2.body.error === 'NOT_PAUSED',
    `${v8a?.conv.run.status} · 409 ${early.status} · 대기 ${JSON.stringify(v8q.queue)} · ${retryCard?.text.replace(/\n/g, '/')} · ${ct2.status} · ${brief(v8c?.messages || (await view(c8.id)).messages)}`);

  // P9 Claude가 세운 계획: TodoWrite → by:'claude' 계획 (같은 턴의 두 번째 호출이 상태를 고침) · barPlan
  const c9 = await newConv();
  await api('POST', `/api/convs/${c9.id}/messages`, { as: ME, text: 'TODO: 표 정리' });
  const v9 = await poll(async () => { const v = await view(c9.id); return !v.working && v.messages.some((m) => m.authorType === 'agent') && v; });
  const cp = (v9?.conv.plans || []).filter((x) => x.by === 'claude');
  log('P9 TodoWrite → Claude 계획 bar', cp.length === 1 && cp[0].nodes.map((n) => n.name + ':' + n.status).join(',') === '자료 찾기:completed,표 만들기:in_progress,정리하기:pending' && v9.conv.barPlan === cp[0].id && !v9.conv.run,
    JSON.stringify(cp.map((x) => x.nodes.map((n) => n.status))));

  // P13 계획 전체 지도 (첫 턴 세션에만): 시작부터 화살표 순서 · 다음·갈래 출구 · 라벨 뜻 · 여기서 확인 · 글의 따옴표·꺾쇠 바꿈
  {
    const pm = cleanPlan({ nodes: [{ id: 's3', kind: 'step', name: '더 "찾기"', items: [{ type: 'blank', label: '톤', text: '짧게' }] }, { id: 's1', kind: 'step', items: [{ type: 'ban', text: '추측' }] }, { id: 'b1', kind: 'branch', items: [{ type: 'query', text: '3곳 이상' }] }, { id: 's2', kind: 'step', pause: true, items: [{ type: 'query', text: '표' }] }],
      edges: [{ from: ['s1', 'out'], to: ['b1', 'in'] }, { from: ['b1', 'yes'], to: ['s2', 'in'] }, { from: ['b1', 'no'], to: ['s3', 'in'] }, { from: ['s3', 'out'], to: ['b1', 'in'] }] });
    const t = planMap(pm), at = (s) => t.indexOf(s);
    log('P13 계획 전체 지도', at('id="s1"') < at('id="b1"') && at('id="b1"') < at('id="s2"') && at('id="s2"') < at('id="s3"') && t.includes('yes="s2" no="s3"') && t.includes('pause="주인 확인" next="끝"')
      && t.includes('- 금지: 추측') && t.includes('- 톤: 짧게') && t.includes('name="더 &quot;찾기&quot;"') && t.includes('<labels>') && t.includes('<rules>'), t.length + '자');
  }

  // P14 번호 = 흐름 순서 (만든 순서 아님): 갈래 두 출구 뒤 같은 번호 · 되돌아가는 반복은 번호에 안 셈 · 합쳐지는 단계는 가장 긴 길 기준 · 안 이은 단계는 N 뒤
  {
    const st = (id) => ({ id, kind: 'step', items: [{ type: 'query', text: id }] }), br = (id) => ({ id, kind: 'branch', items: [{ type: 'query', text: id }] }), E = (a, o, b) => ({ from: [a, o], to: [b, 'in'] });
    const pm = cleanPlan({ nodes: [st('z9'), st('x0'), st('a1'), br('q1'), st('a2'), st('k1'), br('q2'), st('k2')],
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

  // P12 모든 AI 멈춤 = 멈춰 기다리는 계획도 중단
  const c12 = await newConv();
  await api('POST', `/api/convs/${c12.id}/plan`, { as: ME, plan: { nodes: [{ ...step('q1', '', [{ type: 'query', text: '하나' }]), pause: true }, step('q2', '', [{ type: 'query', text: '둘' }])], edges: [edge('q1', 'out', 'q2')] } });
  await poll(async () => (await view(c12.id)).conv.run?.status === 'paused');
  const sa = await api('POST', '/api/agents/stop-all', { as: ME });
  const v12 = await view(c12.id);
  const again12 = await api('POST', `/api/convs/${c12.id}/plan/continue`, { as: ME });
  log('P12 모든 AI 멈춤 → 멈춘 계획 중단', sa.body.stopped >= 1 && v12.conv.run.status === 'stopped' && again12.status === 409, `${sa.body.stopped} · ${v12.conv.run.status} · ${again12.status}`);
  // P15 병렬 (11-25): a → {b, c} → d. b·c는 한 턴(병렬 묶음 카드, 서브 agent 안내) · d는 b·c가 끝난 뒤 · 지도 next="b,c"
  const c15 = await newConv();
  const plan15 = { nodes: [step('a', '', [{ type: 'query', text: '먼저' }]), step('b', '가', [{ type: 'query', text: '갈래 가' }]), step('c', '나', [{ type: 'query', text: '갈래 나' }]), step('d', '', [{ type: 'query', text: '합치기' }])],
    edges: [edge('a', 'out', 'b'), edge('a', 'out', 'c'), edge('b', 'out', 'd'), edge('c', 'out', 'd')] };
  const r15 = await api('POST', `/api/convs/${c15.id}/plan`, { as: ME, plan: plan15 });
  const v15 = await poll(async () => { const v = await view(c15.id); return v.conv.run?.status === 'done' && !v.working && v; });
  const m15 = v15?.messages || [], g15 = m15.find((m) => m.planStep?.group);
  log('P15 병렬 묶음 한 턴 · 합치는 단계는 뒤', r15.status === 201 && r15.body.plan.edges.length === 4 && m15.map(kind).join('') === 'SASASA' && g15?.planStep.group.map((x) => x.nodeId).join(',') === 'b,c'
    && /^\[계획 병렬 2\/3\]/.test(g15.text) && /서브 agent/.test(g15.text) && /- 쿼리: 갈래 가/.test(g15.text) && /- 쿼리: 갈래 나/.test(g15.text) && m15[4].planStep?.nodeId === 'd'
    && /next="b,c"/.test(m15[1].text) && JSON.stringify(v15.conv.run.done.map((x) => x.nodeId)) === '["a","b","c","d"]', `${m15.map(kind).join('')} · ${brief(m15)} · ${JSON.stringify(v15?.conv.run)}`);

  // P16 합쳐짐 대기: a → {b, c}, b → b2 → d, c → d → d는 b2 뒤 (c와 같이 안 감). cleanPlan: 갈래 출구는 하나만, 단계 출구 같은 곳 두 번은 하나
  const pk = { nodes: ['a', 'b', 'c', 'b2', 'd'].map((id) => ({ id, kind: 'step' })), edges: [edge('a', 'out', 'b'), edge('a', 'out', 'c'), edge('b', 'out', 'b2'), edge('c', 'out', 'd'), edge('b2', 'out', 'd')] };
  const run16 = { done: [{ nodeId: 'a' }], queue: ['b', 'c'] }, k1 = planPick(pk, run16); run16.done.push(...k1.map((nodeId) => ({ nodeId }))); run16.queue.push('b2', 'd');
  const k2 = planPick(pk, run16); run16.done.push(...k2.map((nodeId) => ({ nodeId }))); run16.queue.push('d');
  const k3 = planPick(pk, run16);
  const cp16 = cleanPlan({ nodes: [step('x', '', [{ type: 'query', text: 'q' }]), step('y', '', []), step('z', '', []), step('w', '', [], 'branch')],
    edges: [edge('x', 'out', 'y'), edge('x', 'out', 'z'), edge('x', 'out', 'y'), edge('w', 'yes', 'y'), edge('w', 'yes', 'z')] });
  log('P16 준비된 것만 묶음 · 출구 규칙', k1.join(',') === 'b,c' && k2.join(',') === 'b2' && k3.join(',') === 'd' && cp16.edges.length === 3, `${k1} | ${k2} | ${k3} · 화살표 ${cp16.edges.length}`);
  // P17 (11-25) 백그라운드 남긴 단계: 다음 단계로 바로 가지 않고 멈춤(why 'bg') → 계속 → 다음 단계
  const c17 = await newConv();
  await api('POST', `/api/convs/${c17.id}/plan`, { as: ME, plan: { nodes: [step('a', '', [{ type: 'query', text: 'BG: 크롤링' }]), step('b', '', [{ type: 'query', text: '저장' }])], edges: [edge('a', 'out', 'b')] } });
  const v17 = await poll(async () => { const v = await view(c17.id); return v.conv.run?.status === 'paused' && !v.working && v; });
  const before17 = (v17?.messages || []).filter((m) => m.planStep).length;
  await api('POST', `/api/convs/${c17.id}/plan/continue`, { as: ME });
  const w17 = await poll(async () => { const v = await view(c17.id); return v.conv.run?.status === 'done' && !v.working && v; });
  log('P17 백그라운드 남긴 단계 = 멈춤 후 계속', v17?.conv.run.why === 'bg' && v17.conv.run.paused === 'a' && before17 === 1 && (w17?.messages || []).filter((m) => m.planStep).length === 2 && !('why' in (w17?.conv.run || {})),
    `${JSON.stringify(v17?.conv.run)} · ${before17} · ${w17?.conv.run.status}`);
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  try { execSync(`taskkill /pid ${srv.pid} /T /F`, { stdio: 'ignore' }); } catch {}
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
