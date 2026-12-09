// 만들기 전 질문 카드 시험 (docs/specs/batch-night-2.md [다]). P3부터 질문 = 앱 도구 ask_user (Claude 내장 AskUserQuestion은 세션에서 꺼짐). 진짜 claude는 부르지 않음: 가짜 claude(tests/fake-claude.mjs, 글에 MCP:ask_user)
//   서버 env: CLAUDE_BIN=<node.exe> + ACORA_TEST_CLAUDE_ARGS, AGENT_IDLE_MS=3000 (질문 카드는 이 시간에 안 끝남), ASK_WAIT_UNIT_MS=1500 (wait 1분 = 1.5초), 화면 비밀값 ACORA_UI_SECRET
// Q1 질문 기록(questions·what) + 사람만 + 답 검증(400) · Q2 답 → ask_user 결과 answers (여러 개 쉼표·직접 입력) → 기록 answered + 다시 읽어도 남음
// (옛 Q3 연결도 Automation 단계 질문 거절은 11-28 제거) · Q4 질문 카드는 IDLE_MS가 지나도 안 끝남 (v6 U7h)
// Q5 wait(분) 지남 → expired + '주인이 n분 동안 답하지 않음', 늦은 답 409 · Q6 양식 질문 (기록 form·답 = 칸 key → AI에는 칸 이름) · Q7 양식 형식 오류 → 도구 오류 글 (카드 없음)
// Q8 (12-06) 긴 양식 제목 그대로 카드에 · 질문 5개 → 도구 오류 (말없이 버리지 않음, 카드 없음)
// 사용: node tests/question_api.mjs   (PORT=4315 기본, TEST_DIR로 임시 폴더 지정)
import { spawn } from 'node:child_process';
import osx from '../shared/os.cjs';
import { seedStore } from './seed.mjs';
import { fakeEngineEnv } from './seed.mjs'; // 가짜 엔진 환경 (기본 = 가짜 claude만 설치, ENGINES=codex = 가짜 codex만)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-question-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
await seedStore(DIR, ({ version: 1, people: [{ handle: '@나', name: '나' }] }));
const UI_SECRET = 'ui-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, ms = 8000) => { for (let t = 0; t < ms; t += 150) { const v = await fn(); if (v) return v; await sleep(150); } return fn(); };
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: path.join(DIR, 'home'), ACORA_UI_SECRET: UI_SECRET, LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0', AGENT_IDLE_MS: '3000', ASK_WAIT_UNIT_MS: '1500',
  ...fakeEngineEnv(ROOT) };
delete env.AGENT_PERMISSION_MODE; delete env.WORKFLOW_AGENT_MOCK;
let srv = null, srvLog = '';
srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env }); srv.stderr.on('data', (d) => { srvLog += d; });
const waitSrv = async () => { for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) return; } catch {} await sleep(250); } };
const api = async (method, p, body, headers = {}) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { text: t }; } return { status: r.status, body: j }; };
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`;
const H = { origin: BASE, 'x-acora-ui': UI_SECRET };
const convMsgs = async (id) => (await api('GET', `/api/convs/${id}/messages?${Q}`)).body;
const agentReply = (id, re) => poll(async () => (await convMsgs(id)).messages?.filter((m) => m.authorType === 'agent').find((m) => re.test(m.text)));
const pendingQ = (id) => poll(async () => (await convMsgs(id)).approvals?.find((x) => x.status === 'pending' && x.tool === 'mcp__acora__ask_user')); // P3: Claude 내장 AskUserQuestion은 꺼짐 → 질문 카드 = 앱 도구 ask_user

try {
  await waitSrv();
  const Q1 = '어떤 모양으로 만들까요?', Q2 = '넣을 항목은?';

  // Q1 질문 기록: questions(보기 포함)·what(첫 질문) · AI 머리·비밀값 없음 → 403 · 빠진 답·없는 카드 400
  const c1 = (await api('POST', '/api/convs', { as: ME })).body.conv;
  await api('POST', `/api/convs/${c1.id}/messages`, { as: ME, text: 'MCP:ask_user 만들어 줘' });
  const qa = await pendingQ(c1.id);
  const full = { [Q1]: '카드', [Q2]: ['날짜', '내가 쓴 항목'] };
  const noAI = qa && await api('POST', `/api/approvals/${qa.id}/answer`, { as: ME, answers: full }, { ...H, 'x-origin-id': 'app-tools' });
  const noUi = qa && await api('POST', `/api/approvals/${qa.id}/answer`, { as: ME, answers: full }, { origin: BASE });
  const bad = qa && await api('POST', `/api/approvals/${qa.id}/answer`, { as: ME, answers: { [Q1]: '카드' } }, H);
  log('Q1 질문 기록 + 사람만 + 답 검증', qa?.what === Q1 && qa.questions?.length === 2 && qa.questions[0].options.length === 2 && qa.questions[1].multiSelect === true && qa.convId === c1.id
    && noAI?.status === 403 && noUi?.status === 403 && bad?.status === 400 && bad.body.error === 'BAD_ANSWERS', `${JSON.stringify(qa)?.slice(0, 140)} ${noAI?.status},${noUi?.status},${bad?.status}`);

  // Q2 답 → ask_user 도구 결과 '주인의 답' (가짜 claude가 받은 결과를 글로 돌려줌) → 기록 answered + answers, 다시 읽어도 남음, detail 없음
  const ok = qa && await api('POST', `/api/approvals/${qa.id}/answer`, { as: ME, answers: full }, H);
  const r2 = await agentReply(c1.id, /앱 도구 결과: 주인의 답/);
  const rec = (await convMsgs(c1.id)).approvals?.find((x) => x.id === qa?.id);
  log('Q2 답 → ask_user 결과 = answers', ok?.status === 200 && ok.body.approval?.status === 'answered' && !!r2 && r2.text.includes(`"${Q1}":"카드"`) && r2.text.includes(`"${Q2}":"날짜, 내가 쓴 항목"`)
    && rec?.status === 'answered' && rec.answers?.[Q1] === '카드' && rec.questions?.length === 2 && !('detail' in rec), `${ok?.status} ${r2?.text} 기록 ${rec?.status}`);

  // Q4 질문 카드는 시간 상한 없음 (v6 U7h): IDLE_MS(3초)를 넘겨도 pending → 그 뒤 답하면 그대로 감
  const c4 = (await api('POST', '/api/convs', { as: ME })).body.conv;
  await api('POST', `/api/convs/${c4.id}/messages`, { as: ME, text: 'MCP:ask_user 또 물어봐' });
  const q4 = await pendingQ(c4.id);
  await sleep(4500);
  const rec4 = (await convMsgs(c4.id)).approvals?.find((x) => x.id === q4?.id);
  const ok4 = q4 && await api('POST', `/api/approvals/${q4.id}/answer`, { as: ME, answers: full }, H);
  const r4 = await agentReply(c4.id, /앱 도구 결과: 주인의 답/);
  log('Q4 질문 카드 IDLE_MS 지나도 안 끝남 → 늦게 답해도 감', !!q4 && rec4?.status === 'pending' && ok4?.status === 200 && !!r4, `${rec4?.status} ${ok4?.status} ${!!r4}`);

  // Q5 wait 1(분) = 1.5초 → expired + AI에 '주인이 1분 동안 답하지 않음 — 질문 없이 가장 무난한 가정으로 진행' · 기록 wait · 늦은 답 409
  const c5 = (await api('POST', '/api/convs', { as: ME })).body.conv;
  await api('POST', `/api/convs/${c5.id}/messages`, { as: ME, text: 'MCP:ask_wait 물어봐' });
  const q5 = await pendingQ(c5.id);
  const r5 = await agentReply(c5.id, /주인이 1분 동안 답하지 않음 — 질문 없이 가장 무난한 가정으로 진행/);
  const rec5 = (await convMsgs(c5.id)).approvals?.find((x) => x.id === q5?.id);
  const late = q5 && await api('POST', `/api/approvals/${q5.id}/answer`, { as: ME, answers: { [Q1]: '카드' } }, H);
  log('Q5 wait 지남 → expired · 기다림 끝 글 · 늦은 답 409', q5?.wait === 1 && !!r5 && rec5?.status === 'expired' && late?.status === 409, `${q5?.wait} ${!!r5} ${rec5?.status} ${late?.status}`);

  // Q6 양식 질문 (v6 U7a): 기록 form (정리된 칸) · what = 제목 · /allow 400 NOT_ANSWER · 답 {key: 값} → 양식에 맞춰 정리 (모르는 보기 버림) → AI에는 칸 이름 · 기록 answered + answers(key)
  const c6 = (await api('POST', '/api/convs', { as: ME })).body.conv;
  await api('POST', `/api/convs/${c6.id}/messages`, { as: ME, text: 'MCP:ask_form 조건 받아' });
  const q6 = await pendingQ(c6.id);
  const al6 = q6 && await api('POST', `/api/approvals/${q6.id}/allow`, { as: ME }, H);
  const bad6 = q6 && await api('POST', `/api/approvals/${q6.id}/answer`, { as: ME, answers: 'x' }, H);
  const ok6 = q6 && await api('POST', `/api/approvals/${q6.id}/answer`, { as: ME, answers: { topic: '로봇 청소기', hyp: '| a | b |', k: ['로봇', '없는 보기'] } }, H);
  const r6 = await agentReply(c6.id, /앱 도구 결과: 주인의 답/);
  const rec6 = (await convMsgs(c6.id)).approvals?.find((x) => x.id === q6?.id);
  log('Q6 양식 질문 → 칸 key 답 → AI에는 칸 이름', q6?.what === '조사 조건' && q6.form?.fields.length === 3 && q6.form.fields[1].type === 'long' && !q6.questions && al6?.status === 400 && al6.body.error === 'NOT_ANSWER'
    && bad6?.status === 400 && bad6.body.error === 'BAD_ANSWERS' && ok6?.status === 200 && !!r6 && r6.text.includes('"주제":"로봇 청소기"') && r6.text.includes('"분야":["로봇"]')
    && rec6?.status === 'answered' && rec6.answers?.topic === '로봇 청소기' && rec6.answers.k.join() === '로봇' && rec6.form?.fields.length === 3, `${JSON.stringify(q6)?.slice(0, 160)} ${al6?.status} ${bad6?.status} ${r6?.text}`);

  // Q7 양식 형식 오류 (칸 7개) → 도구 오류 글 (AI가 같은 턴에서 고침) · 카드 안 생김
  const c7 = (await api('POST', '/api/convs', { as: ME })).body.conv;
  await api('POST', `/api/convs/${c7.id}/messages`, { as: ME, text: 'MCP:ask_form7 조건 받아' });
  const r7 = await agentReply(c7.id, /앱 도구 결과:/);
  log('Q7 양식 형식 오류 → 도구 오류 · 카드 없음', !!r7 && r7.text.includes('양식 형식 오류: 양식 칸은 6개까지 (지금 7개)') && !(await convMsgs(c7.id)).approvals?.length, r7?.text);

  // Q8 긴 제목 그대로 · 질문 5개 → 도구 오류
  const c8 = (await api('POST', '/api/convs', { as: ME })).body.conv;
  await api('POST', `/api/convs/${c8.id}/messages`, { as: ME, text: 'MCP:ask_formlong 조건 받아' });
  const q8 = await pendingQ(c8.id);
  const c9 = (await api('POST', '/api/convs', { as: ME })).body.conv;
  await api('POST', `/api/convs/${c9.id}/messages`, { as: ME, text: 'MCP:ask_q5 물어봐' });
  const r9 = await agentReply(c9.id, /앱 도구 결과:/);
  log('Q8 긴 양식 제목 안 자름 · 질문 5개 → 도구 오류', q8?.form?.title.endsWith('등기부 열람(700원)뿐입니다.') && q8.what === q8.form.title && !!r9 && r9.text.includes('질문은 4개까지 (지금 5개)') && !(await convMsgs(c9.id)).approvals?.length, `${q8?.form?.title} | ${r9?.text}`);
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  osx.killTree(srv, { wait: true });
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
