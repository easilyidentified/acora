// 만들기 전 질문(AskUserQuestion) 시험 (docs/specs/batch-night-2.md [다]). 진짜 claude는 부르지 않음: 가짜 claude(tests/fake-claude.mjs, 글에 TOOL:AskUserQuestion)
//   서버 env: CLAUDE_BIN=<node.exe> + ACORA_TEST_CLAUDE_ARGS, AGENT_IDLE_MS=3000 (만료 시험), 화면 비밀값 ACORA_UI_SECRET
// Q1 질문 기록(questions·what) + 사람만 + 답 검증(400) · Q2 답 → control_response allow + updatedInput.answers (여러 개 쉼표·직접 입력) → 기록 answered + 다시 읽어도 남음
// Q3 Workflow AI 단계: 질문 바로 거절 ('질문할 수 없음' 메시지, 승인 기록·대기 없음) · Q4 대기 중 질문 IDLE_MS 뒤 만료 → deny, 늦은 답 409
// 사용: node tests/question_api.mjs   (PORT=4315 기본, TEST_DIR로 임시 폴더 지정)
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-question-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, 'store.json'), JSON.stringify({ version: 1, people: [{ handle: '@나', name: '나' }] }));
const UI_SECRET = 'ui-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, ms = 8000) => { for (let t = 0; t < ms; t += 150) { const v = await fn(); if (v) return v; await sleep(150); } return fn(); };
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_UI_SECRET: UI_SECRET, LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0', AGENT_IDLE_MS: '3000',
  CLAUDE_BIN: process.execPath, ACORA_TEST_CLAUDE_ARGS: JSON.stringify([path.join(ROOT, 'tests', 'fake-claude.mjs')]) };
delete env.AGENT_PERMISSION_MODE; delete env.WORKFLOW_AGENT_MOCK;
let srv = null, srvLog = '';
srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env }); srv.stderr.on('data', (d) => { srvLog += d; });
const waitSrv = async () => { for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/canvases')).ok) return; } catch {} await sleep(250); } };
const api = async (method, p, body, headers = {}) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { text: t }; } return { status: r.status, body: j }; };
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`;
const H = { origin: BASE, 'x-acora-ui': UI_SECRET };
const convMsgs = async (id) => (await api('GET', `/api/convs/${id}/messages?${Q}`)).body;
const agentReply = (id, re) => poll(async () => (await convMsgs(id)).messages?.filter((m) => m.authorType === 'agent').find((m) => re.test(m.text)));
const pendingQ = (id) => poll(async () => (await convMsgs(id)).approvals?.find((x) => x.status === 'pending' && x.tool === 'AskUserQuestion'));

try {
  await waitSrv();
  const Q1 = '어떤 모양으로 만들까요?', Q2 = '넣을 항목은?';

  // Q1 질문 기록: questions(보기 포함)·what(첫 질문) · AI 머리·비밀값 없음 → 403 · 빠진 답·없는 카드 400
  const c1 = (await api('POST', '/api/convs', { as: ME })).body.conv;
  await api('POST', `/api/convs/${c1.id}/messages`, { as: ME, text: 'TOOL:AskUserQuestion 만들어 줘' });
  const qa = await pendingQ(c1.id);
  const full = { [Q1]: '카드', [Q2]: ['날짜', '내가 쓴 항목'] };
  const noAI = qa && await api('POST', `/api/approvals/${qa.id}/answer`, { as: ME, answers: full }, { ...H, 'x-origin-id': 'app-tools' });
  const noUi = qa && await api('POST', `/api/approvals/${qa.id}/answer`, { as: ME, answers: full }, { origin: BASE });
  const bad = qa && await api('POST', `/api/approvals/${qa.id}/answer`, { as: ME, answers: { [Q1]: '카드' } }, H);
  log('Q1 질문 기록 + 사람만 + 답 검증', qa?.what === Q1 && qa.questions?.length === 2 && qa.questions[0].options.length === 2 && qa.questions[1].multiSelect === true && qa.convId === c1.id
    && noAI?.status === 403 && noUi?.status === 403 && bad?.status === 400 && bad.body.error === 'BAD_ANSWERS', `${JSON.stringify(qa)?.slice(0, 140)} ${noAI?.status},${noUi?.status},${bad?.status}`);

  // Q2 답 → allow + updatedInput.answers (가짜 claude가 받은 답을 글로 돌려줌) → 기록 answered + answers, 다시 읽어도 남음, detail 없음
  const ok = qa && await api('POST', `/api/approvals/${qa.id}/answer`, { as: ME, answers: full }, H);
  const r2 = await agentReply(c1.id, /질문 답: /);
  const rec = (await convMsgs(c1.id)).approvals?.find((x) => x.id === qa?.id);
  log('Q2 답 → control_response allow + answers', ok?.status === 200 && ok.body.approval?.status === 'answered' && !!r2 && r2.text.includes(`"${Q1}":"카드"`) && r2.text.includes(`"${Q2}":"날짜, 내가 쓴 항목"`) && /질문수 2/.test(r2.text)
    && rec?.status === 'answered' && rec.answers?.[Q1] === '카드' && rec.questions?.length === 2 && !('detail' in rec), `${ok?.status} ${r2?.text} 기록 ${rec?.status}`);

  // Q3 Workflow AI 단계: 질문은 바로 거절 (승인 기록·대기 없음), 답 글에 '질문할 수 없음' 사유
  const ag = (await api('POST', '/api/agents', { as: ME, name: '질문시험' + Date.now().toString(36).slice(-4), role: '시험', visibility: 'public' })).body.agent;
  const flow = { nodes: [{ id: 'go', type: 'trigger.manual' }, { id: 'a', type: 'agent', config: { projectId: ag.id, prompt: 'TOOL:AskUserQuestion 만들어' } }], edges: [{ from: ['go', 'out'], to: ['a', 'in'] }] };
  const wf = (await api('POST', '/api/workflows', { as: ME, name: '질문 거절 시험', agentId: ag.id, flow })).body.workflow;
  await api('POST', `/api/workflows/${wf.id}/run`, { as: ME });
  const run3 = await poll(async () => { const r = (await api('GET', `/api/workflows/${wf.id}/runs?${Q}`)).body; return !r.running && r.runs?.[0]; }, 12000);
  const out3 = run3?.steps?.find((s) => s.node === 'a')?.out || '';
  const apv3 = (await api('GET', `/api/approvals?${Q}&workflowId=${wf.id}`)).body.approvals || [];
  const saved3 = (JSON.parse(fs.readFileSync(path.join(DIR, 'store.json'), 'utf8')).approvals || []).filter((x) => x.workflowId === wf.id);
  log('Q3 Workflow 단계 질문 바로 거절', run3?.status === 'ok' && /도구 거절됨: Automation 실행 중에는 질문할 수 없습니다/.test(out3) && /가장 무난한 가정/.test(out3) && !apv3.length && !saved3.length, `${run3?.status} ${out3.slice(0, 90)} 대기 ${apv3.length} 기록 ${saved3.length}`);

  // Q4 만료: 대기 중 질문은 IDLE_MS(3초) 뒤 expired → AI에는 deny, 늦은 답 409
  const c4 = (await api('POST', '/api/convs', { as: ME })).body.conv;
  await api('POST', `/api/convs/${c4.id}/messages`, { as: ME, text: 'TOOL:AskUserQuestion 또 물어봐' });
  const q4 = await pendingQ(c4.id);
  const r4 = await agentReply(c4.id, /도구 거절됨: 주인이 제때 확인하지 않아/);
  const rec4 = (await convMsgs(c4.id)).approvals?.find((x) => x.id === q4?.id);
  const late = q4 && await api('POST', `/api/approvals/${q4.id}/answer`, { as: ME, answers: full }, H);
  log('Q4 질문 만료 → deny, 늦은 답 409', !!q4 && !!r4 && rec4?.status === 'expired' && late?.status === 409, `만료 ${rec4?.status} 답 ${!!r4} 늦은 답 ${late?.status}`);
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  try { execSync(`taskkill /pid ${srv.pid} /T /F`, { stdio: 'ignore' }); } catch {}
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
