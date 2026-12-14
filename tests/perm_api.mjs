// 권한 모드 + 대화 승인 시험 (docs/specs/batch-perm.md). 진짜 claude는 부르지 않음: 가짜 claude(tests/fake-claude.mjs)를 node로 실행
//   서버 env: CLAUDE_BIN=<node.exe> + ACORA_TEST_CLAUDE_ARGS=["tests/fake-claude.mjs"] (시험 전용), AGENT_IDLE_MS=3000 (승인 시간 초과 시험), 화면 비밀값 ACORA_UI_SECRET
// P1 기본 인자 --permission-mode manual · P2 설정 변경 403(AI 요청·비밀값 없음)·400 · P3 대화 승인 기록(what·warn·detail) + 사람만 허용
// P18 Bots 화면(via bots) = 짧게·자율 말투만, Mode는 강제하지 않음 (11-26)
// P21 Claude 정보·대화 모델·생각 깊이·첨부 (11-27)
// P19 대화·agent Mode (대화 > agent > 앱) · 넓히기 사람·바탕화면만 · 도는 세션은 set_permission_mode로 바로 · P20 Claude '다시 묻지 않음' 제안 그대로
// P4 설정 auto → 새 세션 auto (쉬는 세션은 끝내고 다음 말부터) · (옛 P5~P9 연결도 Automation 단계 승인은 11-28 제거)
// P10 처리된 승인은 detail 없음 · P11 일반 서버 모드(비밀값 없음): auto·승인 403 DESKTOP_ONLY, manual은 됨
// 사용: node tests/perm_api.mjs   (PORT=4315 기본, TEST_DIR로 임시 폴더 지정)
import { spawn } from 'node:child_process';
import osx from '../shared/os.cjs';
import { seedStore, readStore } from './seed.mjs';
import { fakeEngineEnv } from './seed.mjs'; // 가짜 엔진 환경 (기본 = 가짜 claude만 설치, ENGINES=codex = 가짜 codex만, claude,codex = 둘 다)
import { engineView, ENGINES } from './engine-view.mjs'; // 엔진이 받은 것 (모드·모델·지시문·규칙)을 그 엔진의 번역으로 읽음
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-perm-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
await seedStore(DIR, ({ version: 1, people: [{ handle: '@나', name: '나' }] }));
{ const sf = path.join(DIR, 'state.json'), st = JSON.parse(fs.readFileSync(sf, 'utf8')); fs.writeFileSync(sf, JSON.stringify({ ...st, schema: 1, appAi: { engine: 'claude', model: 'haiku' } })); } // 옛 버전 앱의 앱 AI 값 (v3 S5: 불러올 때 지움, P22)
const LOG = path.join(DIR, 'fake-claude-argv.txt'), V = engineView(LOG), EID = V.engine;
// 엔진마다 다른 값 (가짜 엔진이 주는 것): 고를 모델 · 앱 기본 모델 · '다시 묻지 않음' 제안 글 · 입력칸 정보
const X = { claude: { model: 'sonnet', base: 'haiku', always: 'Bash(npm test:*)', info: (b) => b.models?.[1]?.value === 'sonnet' && b.models[0].efforts.length === 5 && b.commands?.[0]?.name === '리뷰분석' && b.usage?.session?.percent === 13 && b.usage.weekly.percent === 57 },
  codex: { model: 'gpt-5.5-mini', base: 'gpt-5.5', always: 'Bash(npm test …)', info: (b) => b.models?.[1]?.value === 'gpt-5.5-mini' && b.models[0].efforts.length === 3 && !b.models.some((m) => m.value === 'codex-auto-review') && Array.isArray(b.commands) && b.usage?.session?.percent === 12 && b.usage.weekly.percent === 3 } }[EID];
const UI_SECRET = 'ui-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, ms = 8000) => { for (let t = 0; t < ms; t += 150) { const v = await fn(); if (v) return v; await sleep(150); } return fn(); };
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: path.join(DIR, 'home'), ACORA_UI_SECRET: UI_SECRET, LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0', AGENT_IDLE_MS: '3000',
  ...fakeEngineEnv(ROOT), ...V.env };
delete env.AGENT_PERMISSION_MODE; delete env.WORKFLOW_AGENT_MOCK; // 가짜 agent가 아니라 진짜 agentTurn(가짜 claude)으로
let srv = null, srvLog = '';
const startSrv = (e) => { srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: e }); srv.stderr.on('data', (d) => { srvLog += d; }); };
const waitSrv = async () => { for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) return; } catch {} await sleep(250); } };
const stopSrv = async () => { osx.killTree(srv, { wait: true }); for (let i = 0; i < 40; i++) { try { await fetch(BASE + '/api/app/info'); } catch { return; } await sleep(250); } };
startSrv(env);
const api = async (method, p, body, headers = {}) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { text: t }; } return { status: r.status, body: j }; };
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`;
const H = { origin: BASE, 'x-acora-ui': UI_SECRET }; // 사람(바탕화면 앱 화면) 머리
const argvs = V.sessions; // 대화 세션들 (엔진이 받은 것, 띄운 순서)
const pm = (s) => s?.mode; // 세션의 Acora 모드 (null = 엔진 기본)
const modes = V.live; // 도는 세션에 반영된 바꾸기 (Claude = 바로 · Codex = 다음 턴 칸)
const convMsgs = async (id) => (await api('GET', `/api/convs/${id}/messages?${Q}`)).body;
const agentReply = (id, re) => poll(async () => { const d = await convMsgs(id); return d.messages?.filter((m) => m.authorType === 'agent').find((m) => re.test(m.text)); });
// 도는 세션 바꾸기가 엔진에 닿게 함: 다음 턴에 싣는 엔진(V.onTurn)은 한 턴을 보냄
let nudges = 0;
const nudge = async (id) => { if (!V.onTurn) return; const t = `닿기 ${++nudges}`; await api('POST', `/api/convs/${id}/messages`, { as: ME, text: t }); await agentReply(id, new RegExp(`가짜 답: .*${t}$`)); };

try {
  await waitSrv();

  // P1 기본 (11-25): 설정 claude = 내 Claude Code 설정을 따름 → 새 대화 세션 인자에 --permission-mode 없음 (거부 규칙은 맨 끝 그대로)
  const g0 = await api('GET', '/api/settings/permission');
  const c1 = (await api('POST', '/api/convs', { as: ME })).body.conv;
  await api('POST', `/api/convs/${c1.id}/messages`, { as: ME, text: '안녕' });
  const r1 = await agentReply(c1.id, /가짜 답/);
  const a1 = argvs()[0];
  log('P1 기본 claude(엔진 기본): 세션에 모드를 안 넘김 · 데이터 폴더 금지는 엔진 설정 안', g0.body.mode === 'claude' && !!r1 && a1?.mode === null && a1.protects(DIR) && a1.engine === EID, // Claude = --settings deny · Codex = 권한 프로필 filesystem deny
    `설정 ${g0.body.mode} 답 ${!!r1} 모드 ${a1?.mode ?? '없음'} 보호 ${a1?.protects(DIR)}`);

  // P18 (11-26) Bots 화면 = 같은 대화, 보이는 방식만 다름: via bots → 짧게·자율 말투(세션에만, 저장 글엔 없음). Mode는 화면이 정하지 않음 (앱 기본값 그대로, 세션 다시 안 띄움)
  {
    const c = (await api('POST', '/api/convs', { as: ME })).body.conv, n0 = argvs().length;
    await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text: '봇에서 안녕', via: 'bots' });
    const rb = await agentReply(c.id, /먼저 묻는다/);
    const ab = argvs()[n0], d1 = await convMsgs(c.id);
    await sleep(300);
    await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text: '에이전트 화면에서' });
    const ra = await agentReply(c.id, /에이전트 화면에서$/);
    const d2 = await convMsgs(c.id);
    log('P18 Bots 화면 말투만, Mode 강제 없음', !!rb && !!ab && ab.mode === null && d1.conv.surface === 'bots' && d1.messages.find((m) => m.authorType === 'human')?.text === '봇에서 안녕'
      && !!ra && argvs().length === n0 + 1 && d2.conv.surface === 'agent',
      JSON.stringify({ rb: rb?.text, m1: ab && pm(ab), s1: d1.conv.surface, ra: ra?.text, spawns: argvs().length - n0, s2: d2.conv.surface }));
  }

  // P2 설정 변경은 사람만: AI 도구 머리 · X-Agent-Id · 화면 비밀값 없음 · Origin 없음 → 403, 모르는 모드 400. 바뀌지 않음
  const nAI = await api('PUT', '/api/settings/permission', { as: ME, mode: 'auto' }, { ...H, 'x-origin-id': 'app-tools' });
  const nAg = await api('PUT', '/api/settings/permission', { as: ME, mode: 'auto' }, { ...H, 'x-agent-id': 'AG-x' });
  const nUi = await api('PUT', '/api/settings/permission', { as: ME, mode: 'auto' }, { origin: BASE });
  const nOr = await api('PUT', '/api/settings/permission', { as: ME, mode: 'auto' }, { 'x-acora-ui': UI_SECRET });
  const nMd = await api('PUT', '/api/settings/permission', { as: ME, mode: 'bypassPermissions' }, H);
  const g1 = await api('GET', '/api/settings/permission');
  log('P2 AI 요청으로 설정 변경 403', [nAI, nAg, nUi, nOr].every((r) => r.status === 403 && r.body.error === 'HUMAN_ONLY') && nMd.status === 400 && nMd.body.error === 'INVALID_MODE' && g1.body.mode === 'claude',
    `${[nAI, nAg, nUi, nOr, nMd].map((r) => r.status).join(',')} 지금 ${g1.body.mode}`);

  // P3 대화 승인: 기록 what·warn·detail · AI 머리 허용 403 · 사람 허용 → 도구 허용됨
  await api('POST', `/api/convs/${c1.id}/messages`, { as: ME, text: 'TOOL:Bash 지워 줘' });
  const ca = await poll(async () => (await convMsgs(c1.id)).approvals?.find((x) => x.status === 'pending'));
  const caAI = ca && await api('POST', `/api/approvals/${ca.id}/allow`, { as: ME }, { ...H, 'x-origin-id': 'app-tools' });
  const caOk = ca && await api('POST', `/api/approvals/${ca.id}/allow`, { as: ME }, H);
  const r3 = await agentReply(c1.id, /도구 허용됨/);
  log('P3 대화 승인 what·경고·자세히 + 사람만', ca?.what === 'rm -rf build' && ca.note === '빌드 폴더 지우기' && ca.warn === '파일 삭제·덮어쓰기 가능' && /rm -rf build/.test(ca.detail) && ca.convId === c1.id
    && caAI?.status === 403 && caOk?.status === 200 && caOk.body.approval?.status === 'allowed' && !!r3, `${JSON.stringify(ca)?.slice(0, 160)} AI ${caAI?.status} 허용 ${caOk?.status} 답 ${!!r3}`);

  // P4 설정 auto (사람) → SSE·GET auto → 새 대화 세션 auto. 쉬던 세션(c1)은 끝나고 다음 말부터 auto로 이어감 (--resume)
  const n0 = argvs().length;
  const up = await api('PUT', '/api/settings/permission', { as: ME, mode: 'auto' }, H);
  const g2 = await api('GET', '/api/settings/permission');
  const c2 = (await api('POST', '/api/convs', { as: ME })).body.conv;
  await api('POST', `/api/convs/${c2.id}/messages`, { as: ME, text: '자동 모드 대화' });
  await agentReply(c2.id, /가짜 답: 자동 모드 대화/);
  await api('POST', `/api/convs/${c1.id}/messages`, { as: ME, text: '이어서' });
  await agentReply(c1.id, /가짜 답: .*이어서/);
  const new4 = argvs().slice(n0);
  const resumed = new4.find((a) => a.resumed);
  log('P4 설정 auto → 새 세션 auto', up.status === 200 && up.body.mode === 'auto' && g2.body.mode === 'auto' && new4.length >= 1 && new4.every((a) => pm(a) === 'auto'),
    `PUT ${up.status} 새 세션 ${new4.map(pm).join(',')} 이어감 ${!!resumed}`);
  await api('PUT', '/api/settings/permission', { as: ME, mode: 'manual' }, H);

  // (옛 P5~P9 연결도 Automation AI 단계 승인 시험은 11-28 제거: 기능이 archive/로 감)
  const ag = (await api('POST', '/api/agents', { as: ME, name: '권한시험' + Date.now().toString(36).slice(-4), role: '시험', visibility: 'public' })).body.agent;

  // P19 (11-26) Mode 3단: agent Mode → 그 agent 새 대화 세션 · 대화 Mode가 agent보다 먼저 · 도는 세션은 바로 · null = 위 단계 · 넓히기는 화면 비밀값 필요 · AI 요청 403
  {
    await api('PUT', '/api/settings/permission', { as: ME, mode: 'claude' }, H);
    const aOk = await api('PUT', `/api/agents/${ag.id}/mode`, { as: ME, mode: 'acceptEdits' }, H);
    const cA = (await api('POST', '/api/convs', { as: ME, projectId: ag.id })).body.conv, n1 = argvs().length;
    await api('POST', `/api/convs/${cA.id}/messages`, { as: ME, text: 'agent 모드 대화' });
    await agentReply(cA.id, /가짜 답: agent 모드 대화/);
    const aArg = argvs()[n1];
    const m0 = modes().length;
    const cOk = await api('PUT', `/api/convs/${cA.id}/mode`, { as: ME, mode: 'plan' }, H);
    await nudge(cA.id);
    const live = await poll(() => modes().slice(m0).includes('plan'), 3000);
    const loosen = await api('PUT', `/api/convs/${cA.id}/mode`, { as: ME, mode: 'auto' }, { origin: BASE }); // 화면 비밀값 없으면 403
    const byAi = await api('PUT', `/api/convs/${cA.id}/mode`, { as: ME, mode: 'manual' }, { ...H, 'x-agent-id': ag.id });
    const bad = await api('PUT', `/api/convs/${cA.id}/mode`, { as: ME, mode: 'bypassPermissions' }, H);
    const back = await api('PUT', `/api/convs/${cA.id}/mode`, { as: ME, mode: null }, H);
    await nudge(cA.id);
    const live2 = await poll(() => modes().slice(m0).includes('acceptEdits'), 3000);
    const dA = await convMsgs(cA.id);
    await api('PUT', `/api/agents/${ag.id}/mode`, { as: ME, mode: null }, H);
    log('P19 Mode 3단 (대화 > agent > 앱)', aOk.status === 200 && pm(aArg) === 'acceptEdits' && cOk.status === 200 && cOk.body.mode === 'plan' && !!live && loosen.status === 403 && byAi.status === 403
      && bad.status === 400 && back.status === 200 && back.body.mode === null && !!live2 && !dA.conv.permMode,
      JSON.stringify({ a: aOk.status, arg: aArg && pm(aArg), c: cOk.status, live: !!live, loosen: loosen.status, ai: byAi.status, bad: bad.status, back: back.status, live2: !!live2 }));
  }

  // P20 (11-26) 승인 카드 '다시 묻지 않음' = 엔진의 제안 그대로 (Claude permission_suggestions · Codex 접두 규칙 제안): 기록 always 한 줄 · allow {always:true} → 그 제안을 엔진에 돌려줌
  {
    const c = (await api('POST', '/api/convs', { as: ME })).body.conv;
    await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text: 'TOOL:Bash 지워 줘' });
    const a20 = await poll(async () => (await api('GET', `/api/approvals?${Q}`)).body.approvals?.find((x) => x.convId === c.id && x.status === 'pending'));
    const ok20 = await api('POST', `/api/approvals/${a20?.id}/allow`, { as: ME, always: true }, H);
    const r20 = await agentReply(c.id, /도구 허용됨 규칙/);
    log('P20 다시 묻지 않음 = 엔진 제안 그대로', a20?.always === X.always && ok20.status === 200 && /npm\W+test/.test(r20?.text || ''),
      JSON.stringify({ always: a20?.always, ok: ok20.status, r: r20?.text }));
  }

  // P21 (11-27) 입력칸 아래 줄: Claude 정보(모델·생각 깊이·명령·사용량, 이메일 없음) · 대화 모델·생각 깊이 = 새 세션 인자 + 도는 세션 바로 · 첨부 저장
  {
    const info = await api('GET', `/api/engines/${EID}/info`); // P4: 엔진별 주소 (옛 /api/claude/info)
    const c = (await api('POST', '/api/convs', { as: ME })).body.conv, n0 = argvs().length;
    const o1 = await api('PUT', `/api/convs/${c.id}/opts`, { as: ME, model: X.model, effort: 'low' }, H);
    await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text: '모델 대화' });
    await agentReply(c.id, /가짜 답: 모델 대화/);
    const a0 = argvs()[n0] || {};
    const m0 = modes().length;
    const o2 = await api('PUT', `/api/convs/${c.id}/opts`, { as: ME, effort: 'high' }, H);
    await nudge(c.id);
    const live = await poll(() => modes().slice(m0).includes('effort:high'), 3000);
    const bad = await api('PUT', `/api/convs/${c.id}/opts`, { as: ME, effort: 'turbo' }, H);
    const byAi = await api('PUT', `/api/convs/${c.id}/opts`, { as: ME, effort: 'low' }, { ...H, 'x-agent-id': 'x' });
    const f = await api('POST', `/api/convs/${c.id}/files`, { as: ME, name: '../보고서 초안.txt', data: Buffer.from('안녕').toString('base64') }, H);
    const saved = f.body.path && fs.existsSync(f.body.path) && fs.readFileSync(f.body.path, 'utf8') === '안녕' && !f.body.path.includes('..');
    log('P21 모델·생각 깊이·엔진 정보·첨부', info.body.ok === true && X.info(info.body) && !JSON.stringify(info.body).includes('x@y')
      && o1.status === 200 && a0.model === X.model && a0.effort === 'low' && o2.body.effort === 'high' && !!live && bad.status === 400 && byAi.status === 403 && f.status === 200 && saved,
      JSON.stringify({ info: info.body.ok, models: info.body.models?.map((m) => m.value), usage: info.body.usage, o1: o1.status, m: a0.model, e: a0.effort, live: !!live, bad: bad.status, ai: byAi.status, f: f.status, name: f.body.name, saved }));
  }

  // P22 (P4) 엔진 목록 (설치된 엔진 = ENGINES 그대로) · 앱 기본 모델·생각 깊이 → 새 대화 세션이 받음 · 대화에서 고르면 그것이 먼저
  {
    const el = await api('GET', '/api/engines');
    const s22 = await api('PUT', '/api/settings/ai', { as: ME, aiOrder: [{ engine: EID, model: X.base, effort: 'medium' }] }, H);
    const c = (await api('POST', '/api/convs', { as: ME })).body.conv, n0 = argvs().length;
    await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text: '기본 모델 대화' });
    await agentReply(c.id, /가짜 답: 기본 모델 대화/);
    const a0 = argvs()[n0] || {};
    const v = (await api('GET', `/api/convs/${c.id}/messages?as=${encodeURIComponent(ME)}`)).body;
    const noAi = await api('PUT', '/api/settings/ai', { as: ME, aiOrder: [{ engine: EID }] }, { ...H, 'x-agent-id': 'x' });
    await api('PUT', '/api/settings/ai', { as: ME, aiOrder: [{ engine: EID }] }, H);
    const old = await api('PUT', '/api/settings/ai', { as: ME, appAi: { engine: EID } }, H), g22 = await api('GET', '/api/settings/ai'), stFile = JSON.parse(fs.readFileSync(path.join(DIR, 'state.json'), 'utf8')); // v3 S5: 앱 AI 따로 없음
    const cl = el.body.engines?.find((e) => e.id === EID), inst = (el.body.engines || []).filter((e) => e.installed).map((e) => e.id);
    log('P22 엔진 목록(설치된 엔진·모델) · 앱 기본 모델·깊이 medium → 세션이 받음 · aiBase · AI는 못 바꿈 · appAi 없음(옛 값은 불러올 때 지움·PUT은 무시)', el.body.ok === true && cl?.installed === true && cl.models?.some((m) => m.id === X.model) && inst.join() === ['claude', 'codex'].filter((e) => ENGINES.includes(e)).join() && !('default' in el.body)
      && s22.status === 200 && c.engine === EID && a0.model === X.base && a0.effort === 'medium' && v.conv?.aiBase?.model === X.base && noAi.status === 403
      && !('appAi' in s22.body) && old.status === 200 && !('appAi' in old.body) && !('appAi' in g22.body) && !('appAi' in stFile) && !('ai' in stFile) && stFile.schema === 4 && stFile.aiOrder?.[0]?.engine === EID && !stFile.aiOrder[0].model && g22.body.aiOrder?.map((x) => x.engine).sort().join() === 'claude,codex',
      JSON.stringify({ inst, s22: s22.status, m: a0.model, e: a0.effort, base: v.conv?.aiBase, noAi: noAi.status, old: old.body, g22: g22.body, stFile: { schema: stFile.schema, appAi: stFile.appAi, aiOrder: stFile.aiOrder } }));
  }

  // P23 (S1) 대화 만들 때 고른 값 함께: Mode·모델·생각 깊이·엔진 → 대화에 저장 + 첫 세션 인자 · 검사 = /mode·/opts와 같음 (잘못된 값 400 · 없는 엔진 400 · AI 요청 403 · 값 없으면 옛 그대로)
  {
    const n0 = argvs().length;
    const mk = await api('POST', '/api/convs', { as: ME, permMode: 'plan', engine: EID, model: X.model, effort: 'low' }, H), c = mk.body.conv || {};
    await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text: '고른 값 대화' });
    await agentReply(c.id, /가짜 답: 고른 값 대화/);
    const a0 = argvs()[n0] || {};
    const bad = await Promise.all([{ permMode: 'root' }, { model: 'a b' }, { effort: 'turbo' }, { engine: 'ghost' }].map((x) => api('POST', '/api/convs', { as: ME, ...x }, H)));
    const byAi = await api('POST', '/api/convs', { as: ME, model: X.model }, { ...H, 'x-agent-id': 'x' });
    const wide = await api('POST', '/api/convs', { as: ME, permMode: 'auto' }, { origin: BASE }); // 넓히기 = 화면 비밀값 필요
    const plain = await api('POST', '/api/convs', { as: ME });
    const df = await api('GET', `/api/convs/defaults?${Q}`);
    log('P23 대화 만들 때 Mode·엔진·모델·생각 깊이 함께 · 검사 = /mode·/opts', mk.status === 201 && c.permMode === 'plan' && c.engine === EID && c.model === X.model && c.effort === 'low'
      && pm(a0) === 'plan' && a0.model === X.model && a0.effort === 'low' && bad.every((x) => x.status === 400) && bad.map((x) => x.body.error).join() === 'INVALID_MODE,INVALID_MODEL,INVALID_EFFORT,INVALID_ENGINE'
      && byAi.status === 403 && wide.status === 403 && plain.status === 201 && !plain.body.conv.permMode && !plain.body.conv.model && df.body.engine === EID && typeof df.body.aiBase === 'object',
      JSON.stringify({ mk: mk.status, c: { m: c.permMode, e: c.engine, mo: c.model, ef: c.effort }, pm: pm(a0), bad: bad.map((x) => `${x.status} ${x.body.error}`), ai: byAi.status, wide: wide.status, plain: plain.status, df: df.body }));
  }

  // P10 처리된 승인 기록은 원래 입력(detail)을 지움 (대기 중인 것만 detail 있음)
  const all10 = (await readStore(DIR)).approvals || [];
  log('P10 처리된 승인은 detail 없음', all10.length > 0 && all10.every((x) => x.status === 'pending' || !('detail' in x)), `기록 ${all10.length} detail 남음 ${all10.filter((x) => x.status !== 'pending' && 'detail' in x).length}`);

  // P12 (11-25) 생성형 UI 설정: 기본 보통·사진 켜기 · 사람만 바꿈 · 잘못된 값 400 · 바꾸면 새 세션 지시문에 반영 (시각화 정도: 많이 · 사진 포함 꺼짐)
  const u0 = await api('GET', '/api/settings/ui');
  const uAI = await api('PUT', '/api/settings/ui', { as: ME, viz: 'more' }, { origin: BASE });
  const uBad = await api('PUT', '/api/settings/ui', { as: ME, viz: 'max' }, H);
  const uOk = await api('PUT', '/api/settings/ui', { as: ME, viz: 'more', photos: false }, H);
  const n12 = argvs().length;
  const c12 = (await api('POST', '/api/convs', { as: ME })).body.conv;
  await api('POST', `/api/convs/${c12.id}/messages`, { as: ME, text: '시각화 시험' });
  await agentReply(c12.id, /가짜 답: 시각화 시험/);
  const sp = (s) => s?.system || '';
  const a12 = argvs().slice(n12).find((s) => !s.resumed);
  log('P12 생성형 UI 설정', u0.body.viz === 'normal' && u0.body.photos === true && uAI.status === 403 && uBad.status === 400 && uOk.body.viz === 'more' && uOk.body.photos === false
    && /시각화 정도: 많이/.test(sp(a12)) && /사진 포함: 꺼짐/.test(sp(a12)), `${JSON.stringify(u0.body)} ${uAI.status} ${uBad.status} ${JSON.stringify(uOk.body)} ${sp(a12).slice(-120)}`);
  await api('PUT', '/api/settings/ui', { as: ME, viz: 'normal', photos: true }, H);

  // P11 일반 서버 모드(화면 비밀값 없음): auto로 바꾸기·승인 처리는 403 DESKTOP_ONLY (Origin 머리는 AI도 흉내 냄), manual로 되돌리기는 됨
  await stopSrv(); const env11 = { ...env }; delete env11.ACORA_UI_SECRET; startSrv(env11); await waitSrv();
  const o = { origin: BASE };
  const pAuto = await api('PUT', '/api/settings/permission', { as: ME, mode: 'auto' }, o);
  const pMan = await api('PUT', '/api/settings/permission', { as: ME, mode: 'manual' }, o);
  const pApv = await api('POST', '/api/approvals/APV-x/allow', { as: ME }, o);
  log('P11 일반 서버 모드: auto·승인 403 DESKTOP_ONLY', pAuto.status === 403 && pAuto.body.error === 'DESKTOP_ONLY' && pMan.status === 200 && pApv.status === 403 && pApv.body.error === 'DESKTOP_ONLY',
    `auto ${pAuto.status} ${pAuto.body.error} manual ${pMan.status} 승인 ${pApv.status} ${pApv.body.error}`);
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  osx.killTree(srv, { wait: true });
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
