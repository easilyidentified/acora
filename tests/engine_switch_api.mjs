// 엔진·모델 자유 이동 서버 시험 (v19 E). 진짜 claude·codex 없음: 가짜 엔진 둘 다 설치 (이 시험은 ENGINES와 무관하게 claude,codex)
// X1 입력칸: 첫 말 뒤 엔진 바꿈 (Claude → Codex) = Codex 세션의 첫 글 앞에 넘겨받음 지시문 + 기록 파일 + 앞 대화 · 답 글에 엔진·모델 표시
//    다시 Claude = 옛 세션 이어 가기 + 자리 비운 사이 것만 (처음 주고받기는 다시 안 줌)
// X2 노드별 모델 (차례): 단계 칸의 모델이 대화와 다르면 그 단계만 그 엔진 세션 → 다음 단계는 다시 대화 설정 (되돌리기 호출 없음, 보낼 때마다 계산) · 단계 카드에 모델 칩 값
// X3 병렬 묶음에서 모델이 다른 단계 = 새 맥락 노드: conv.agents 한 줄 (node {n, engine, model}) · 답 = 대화 글(side·planNode) · 합류 단계가 그 답을 받음 · 묶음 카드 줄마다 칩 값
// X4 어느 엔진 목록에도 없는 모델 = 그 단계에서 한 줄 오류로 멈춤 · X5 노드 model·effort 저장·불러오기 (잘못된 값 400)
// 사용: node tests/engine_switch_api.mjs   (PORT=4315 기본, TEST_DIR로 임시 폴더 지정)
import { spawn } from 'node:child_process';
import osx from '../shared/os.cjs';
import { seedStore, fakeEngineEnv } from './seed.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-engine-switch-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
const ME = '@나';
await seedStore(DIR, { people: [{ handle: ME, name: '나' }] });
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${ok ? '' : detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, ms = 15000) => { for (let t = 0; t < ms; t += 150) { const v = await fn(); if (v) return v; await sleep(150); } return fn(); };
const UI_SECRET = 'ui-' + Math.random().toString(36).slice(2), CODEX_LOG = path.join(DIR, 'codex.log');
process.env.ENGINES = 'claude,codex';
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: path.join(DIR, 'home'), ACORA_UI_SECRET: UI_SECRET, LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0', FAKE_CODEX_LOG: CODEX_LOG, ...fakeEngineEnv(ROOT) };
delete env.AGENT_PERMISSION_MODE; delete env.WORKFLOW_AGENT_MOCK; delete env.AGENT_MODEL;
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
let srvLog = ''; srv.stderr.on('data', (d) => { srvLog += d; });
const api = async (method, p, body, headers = {}) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
const Q = `as=${encodeURIComponent(ME)}`, H = { origin: BASE, 'x-acora-ui': UI_SECRET };
const view = async (id) => (await api('GET', `/api/convs/${id}/messages?${Q}`)).body;
const say = async (id, text) => { const n = (await view(id)).messages.filter((m) => m.authorType === 'agent').length; await api('POST', `/api/convs/${id}/messages`, { as: ME, text }); return poll(async () => { const v = await view(id), a = v.messages.filter((m) => m.authorType === 'agent'); return a.length > n && !v.working && a[a.length - 1]; }); };
const codexTurns = () => { try { return fs.readFileSync(CODEX_LOG, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.method === 'turn/start').map((x) => (x.params.input || []).map((i) => i.text || '').join('')); } catch { return []; } };
const step = (id, name, text, x = {}) => ({ id, kind: 'step', name, items: [{ type: 'query', text }], pos: { x: 0, y: 0 }, ...x });
const edge = (a, b) => ({ from: [a, 'out'], to: [b, 'in'] });
const HEAD = '[대화 이어받음]';
const done = (id) => poll(async () => { const v = await view(id); return v.conv.run && v.conv.run.status !== 'running' && !v.working && v; }, 30000);

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }

  // X1 입력칸에서 엔진 바꾸기
  const c1 = (await api('POST', '/api/convs', { as: ME })).body.conv;
  const a1 = await say(c1.id, '첫 말');
  const to = await api('PUT', `/api/convs/${c1.id}/opts`, { as: ME, engine: 'codex', model: 'gpt-5.5-mini' }, H);
  const a2 = await say(c1.id, '둘째 말'), t2 = codexTurns().pop() || '';
  const back = await api('PUT', `/api/convs/${c1.id}/opts`, { as: ME, engine: 'claude' }, H);
  const a3 = await say(c1.id, 'ECHO: 셋째 말');
  const hist = (t2.match(/전체 기록 파일: (.+?history\.md)/) || [])[1] || '';
  log('X1 첫 말 뒤 엔진 바꿈: Codex = 지시문 + 기록 파일 + 앞 대화 · 답 글 표시 · 다시 Claude = 이어 가기 + 못 본 것만', c1.engine === 'claude' && a1?.engine === 'claude' && to.status === 200 && to.body.engine === 'codex'
    && t2.startsWith(HEAD) && t2.includes('- 주인: 첫 말') && t2.includes('- AI (claude): ') && t2.endsWith('둘째 말') && !!hist && fs.existsSync(hist)
    && a2?.engine === 'codex' && a2.model === 'gpt-5.5-mini' && back.status === 200 && a3?.engine === 'claude'
    && a3.text.includes(HEAD) && a3.text.split('<history>')[1]?.startsWith('\n- 주인: 둘째 말\n- AI (gpt-5.5-mini): ') && a3.text.endsWith('ECHO: 셋째 말'),
    JSON.stringify({ to, t2: t2.slice(0, 300), a2, back, a3: a3?.text?.slice(0, 500) }));

  // X2 노드별 모델, 차례
  const c2 = (await api('POST', '/api/convs', { as: ME })).body.conv;
  const p2 = await api('POST', `/api/convs/${c2.id}/plan`, { as: ME, plan: { nodes: [step('a', '조사', '시장 조사'), step('b', '검토', '검토하기', { model: 'gpt-5.5-mini', effort: 'low' }), step('c', '정리', 'ECHO: 정리하기', { model: 'sonnet' }), step('d', '끝', '마무리')], edges: [edge('a', 'b'), edge('b', 'c'), edge('c', 'd')] } });
  const n2 = codexTurns().length, v2 = await done(c2.id), ms2 = v2?.messages || [];
  const cards2 = ms2.filter((m) => m.planStep), ans2 = ms2.filter((m) => m.authorType === 'agent'), tb = codexTurns().slice(n2);
  log('X2 노드별 모델 (차례): 그 단계만 그 엔진·모델 · 다음 단계는 그 단계 값 · 카드에 칩 값 · 넘어간 엔진도 계획 지도 + 앞 단계 기록', p2.status === 201 && v2?.conv.run.status === 'done' && cards2.length === 4
    && cards2.map((m) => m.planStep.engine).join() === 'claude,codex,claude,claude' && cards2[1].planStep.model === 'gpt-5.5-mini' && cards2[1].planStep.effort === 'low' && cards2[2].planStep.model === 'sonnet' && !cards2[0].planStep.model && !cards2[3].planStep.model
    && ans2.map((m) => m.engine).join() === 'claude,codex,claude,claude' && ans2[1].model === 'gpt-5.5-mini' && ans2[2].model === 'sonnet' && !ans2[3].model
    && tb.length === 1 && tb[0].startsWith(HEAD) && tb[0].includes('시장 조사') && tb[0].includes('<plan') && tb[0].includes('검토하기')
    && ans2[2].text.includes(HEAD) && ans2[2].text.includes('- AI (gpt-5.5-mini): ') && v2.conv.engine === 'claude' && !v2.conv.model,
    JSON.stringify({ st: p2.status, run: v2?.conv.run, cards: cards2.map((m) => m.planStep), ans: ans2.map((m) => [m.engine, m.model, m.text.slice(0, 200)]), tb: tb.map((x) => x.slice(0, 300)) }));

  // X3 병렬 묶음에서 모델이 다른 단계 = 새 맥락 노드
  const c3 = (await api('POST', '/api/convs', { as: ME })).body.conv;
  await api('POST', `/api/convs/${c3.id}/plan`, { as: ME, plan: { nodes: [{ id: 's', kind: 'start', pos: { x: 0, y: 0 } }, step('a', '가', '가 조사'), step('b', '나', '나 조사', { model: 'gpt-5.5-mini' }), step('c', '합', 'ECHO: 합치기')], edges: [edge('s', 'a'), edge('s', 'b'), edge('a', 'c'), edge('b', 'c')] } });
  const n3 = codexTurns().length, v3 = await done(c3.id), ms3 = v3?.messages || [], g3 = ms3.find((m) => m.planStep?.group);
  const rows = (await api('GET', `/api/convs/${c3.id}/agents?${Q}`)).body.agents || [], row = rows.find((x) => x.node), side = ms3.find((m) => m.side), tc = codexTurns().slice(n3), last = ms3[ms3.length - 1];
  log('X3 병렬 + 다른 모델 = 새 맥락 노드: Sub Agent 줄(node) · 받은 것 = 그 단계 글만 · 답 = 대화 글(side) · 합류 단계가 그 답을 받음 · 묶음 카드 줄마다 칩 값', v3?.conv.run.status === 'done' && !!g3
    && g3.planStep.group.map((x) => [x.engine, x.model || ''].join(':')).join() === 'claude:,codex:gpt-5.5-mini'
    && rows.length === 1 && row?.status === 'done' && row.node.engine === 'codex' && row.node.model === 'gpt-5.5-mini' && row.node.n === 1 && row.description === '나' && row.prompt.includes('나 조사') && row.messages.some((m) => m.blocks.some((b) => b.type === 'text'))
    && tc.length === 1 && tc[0].includes('나 조사') && !tc[0].includes(HEAD) && !tc[0].includes('가 조사')
    && side?.engine === 'codex' && side.side === row.id && side.planNode?.nodeId === 'b' && side.replyTo === g3.id
    && last.engine === 'claude' && last.text.includes(HEAD) && last.text.includes('- AI (gpt-5.5-mini · 나): ') && last.text.includes('ECHO: 합치기'),
    JSON.stringify({ run: v3?.conv.run, g: g3?.planStep, rows: rows.map((r) => ({ ...r, messages: r.messages.length })), tc: tc.map((x) => x.slice(0, 300)), side, last: last?.text?.slice(0, 400) }));

  // X4 모르는 모델
  const c4 = (await api('POST', '/api/convs', { as: ME })).body.conv;
  await api('POST', `/api/convs/${c4.id}/plan`, { as: ME, plan: { nodes: [step('a', '조사', '시장 조사', { model: 'no-such-model' })], edges: [] } });
  const v4 = await done(c4.id);
  log('X4 어느 엔진 목록에도 없는 모델 = 그 단계에서 한 줄 오류로 멈춤 (세션 안 띄움)', v4?.conv.run.status === 'stopped' && /no-such-model/.test(v4.conv.run.error || '') && !v4.messages.some((m) => m.authorType === 'agent' && !m.failed), JSON.stringify(v4?.conv.run));

  // X5 저장·불러오기
  const pl = (await api('GET', `/api/convs/${c2.id}/plans?${Q}`)).body.plans || [], nb = pl[0]?.nodes.find((n) => n.id === 'b');
  const bad1 = await api('POST', `/api/convs/${c4.id}/plan`, { as: ME, plan: { nodes: [step('a', '조사', '시장 조사', { effort: 'huge' })], edges: [] } });
  const bad2 = await api('POST', `/api/convs/${c4.id}/plan`, { as: ME, plan: { nodes: [step('a', '조사', '시장 조사', { model: 'a b;c' })], edges: [] } });
  log('X5 노드 model·effort 저장·불러오기 · 잘못된 값 400', nb?.model === 'gpt-5.5-mini' && nb.effort === 'low' && !pl[0].nodes.find((n) => n.id === 'a').model && bad1.status === 400 && bad2.status === 400, JSON.stringify({ nb, bad1: bad1.status, bad2: bad2.status }));
} catch (e) { log('실행 오류', false, String(e?.stack || e)); }
finally { osx.killTree(srv, { wait: true }); }
if (results.some((x) => !x)) console.log(srvLog.slice(-3000));
console.log(`\n${results.filter(Boolean).length}/${results.length} 통과`);
process.exit(results.every(Boolean) ? 0 : 1);
