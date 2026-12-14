// 플러그인·지침·도구 = Acora가 주인 (P2) 서버 시험. 진짜 엔진 없음: 가짜 엔진(tests/fake-claude.mjs · fake-codex.mjs)이 받은 것·앱 도구·훅 흉내. 엔진이 받은 것은 tests/engine-view.mjs로 읽음 (R4)
// A1 세션이 받은 것 = 그 엔진의 번역 골든: Claude --settings(rules.json = 금지·허용)·--mcp-config·--add-dir, 이행기 플래그 없음 (P3) · Codex 권한 프로필 폴더 금지·mcp_servers·skills/extraRoots
// A2 앱 도구 ask_user = 같은 질문 카드 (질문·보기·여러 개) → 답이 AI에게 · 거절 → '답하지 않았다' (질문 카드는 시간 만료 없음, v6 U7h)
// A3 앱 도구 todo_set = 내장 TodoWrite와 같은 계획 bar (by:'claude', 상태, barPlan)
// A4 hooks.json → http 훅 → 서버 판정 (deny) · 출입증 틀림 403 · 훅 없으면 인자에 없음
// A5 지침.md를 손으로 고치면 다음 세션 지시문에 그 글 (화면 지침도 맞춰짐) · 메모리도 세션마다 읽음
// A6 권한 모드 = rules.json mode (PUT /api/settings/permission → 파일, 손으로 고친 파일 → GET)
// A11 (v19 U1·U2) 능력 스위치 = 길 하나: 커넥터 끄기(금지 규칙)·켜기 칸 → 쉬는 세션 바로 새 인자 · app_help 능력 절 = 같은 목록
// A7 ask_user 카드 + 멈춤 → 만료 (리뷰 7) · A8 답 두 번 → 409 (500 없음) · A9 rules.json을 비워도 앱 자체 규칙 유지 (리뷰 4) · A10 GET /api/engines (P3)
import { spawn } from 'node:child_process';
import osx from '../shared/os.cjs';
import { seedStore, agentDirOf } from './seed.mjs';
import { fakeEngineEnv } from './seed.mjs'; // 가짜 엔진 환경 (기본 = 가짜 claude만 설치, ENGINES=codex = 가짜 codex만, claude,codex = 둘 다)
import { engineView } from './engine-view.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-caps-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
await seedStore(DIR, ({ version: 1, people: [{ handle: '@나', name: '나' }] }));
const CAPS = path.join(DIR, 'capabilities'), LOG = path.join(DIR, 'claude-args.log'), V = engineView(LOG), EID = V.engine;
// 서버 시작 전에 깔아 둠: 사용자 MCP 하나 · 사람이 넣은 스킬 하나
fs.mkdirSync(path.join(CAPS, 'skills', 'my-skill'), { recursive: true });
fs.writeFileSync(path.join(CAPS, 'skills', 'my-skill', 'SKILL.md'), '---\nname: my-skill\ndescription: 내 스킬\n---\n본문');
fs.writeFileSync(path.join(CAPS, 'mcp.json'), JSON.stringify({ schema: 1, servers: { notes: { type: 'http', url: 'https://mcp.example.com/notes', headers: { Authorization: 'Bearer x' } } } }));
const UI_SECRET = 'ui-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${ok ? '' : detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, ms = 8000) => { for (let t = 0; t < ms; t += 150) { const v = await fn(); if (v) return v; await sleep(150); } return fn(); };
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: path.join(DIR, 'home'), ACORA_UI_SECRET: UI_SECRET, LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0', AGENT_IDLE_MS: '3000',
  ...fakeEngineEnv(ROOT), ...V.env };
delete env.AGENT_PERMISSION_MODE; delete env.WORKFLOW_AGENT_MOCK;
let srvLog = '';
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env }); srv.stderr.on('data', (d) => { srvLog += d; });
const api = async (method, p, body, headers = {}) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { text: t }; } return { status: r.status, body: j }; };
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`, H = { origin: BASE, 'x-acora-ui': UI_SECRET };
const view = async (id) => (await api('GET', `/api/convs/${id}/messages?${Q}`)).body;
const newConv = async (projectId) => (await api('POST', '/api/convs', { as: ME, ...(projectId ? { projectId } : {}) })).body.conv;
const reply = (id, re) => poll(async () => (await view(id)).messages?.filter((m) => m.authorType === 'agent').find((m) => re.test(m.text)));
const argOf = (a, k) => a[a.indexOf(k) + 1];

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }
  const { mergeRules, userRulesSeed } = await import('../server/capabilities.mjs');
  const { claudeSettings } = await import('../server/engines/claude/args.mjs'); // P3: Claude 번역은 번역기
  const { REPLACED_BUILTINS } = await import('../server/engines/claude/args.mjs');
  const gold = claudeSettings({ rules: mergeRules(userRulesSeed()), dataDir: DIR, home: path.join(DIR, 'home') });
  gold.permissions.deny.push(...REPLACED_BUILTINS); // P3: 앱 도구 세션 = 내장 AskUserQuestion·TodoWrite 끔 (진짜 시험 5)
  const { translateRules } = await import('../server/engines/codex/config.mjs');
  const goldX = translateRules(mergeRules(userRulesSeed()), { dataDir: DIR, home: path.join(DIR, 'home') }); // Codex 번역: 폴더 통째 금지 · 앱 도구 허용 목록
  const sorted = (xs) => [...xs].map((x) => path.resolve(x).toLowerCase()).sort().join('|');
  // 엔진마다: 그 엔진의 번역 골든과 같은가 (s = 세션)
  const GOLD = {
    claude: (s) => { const a = s.raw, d = a.indexOf('--disallowedTools'); return JSON.stringify(JSON.parse(argOf(a, '--settings') || '{}')) === JSON.stringify(gold) && d < 0 && !a.includes('--allowedTools') && a.includes('--permission-prompt-tool'); }, // P3: 이행기 플래그 뺌 (진짜 claude 시험 1·1b)
    codex: (s) => ['acora_ro', 'acora_ws'].every((id) => sorted(Object.entries(s.rules[`permissions.${id}`]?.filesystem || {}).filter(([, v]) => v === 'deny').map(([d]) => d)) === sorted(goldX.fsDeny))
      && Object.keys(s.rules['mcp_servers.acora.tools'] || {}).sort().join() === [...goldX.mcp('acora').approve].sort().join() && s.rules['mcp_servers.notes.default_tools_approval_mode'] === 'prompt' && s.raw.threadSource === 'user',
  }[EID];

  // A1
  const c1 = await newConv();
  await api('POST', `/api/convs/${c1.id}/messages`, { as: ME, text: '인자 확인' });
  await reply(c1.id, /가짜 답/);
  const s1 = V.last(), m1 = s1?.mcp || {}, skillRoot = (s1?.skillDirs || []).find((d) => fs.existsSync(path.join(d, 'my-skill', 'SKILL.md')));
  log('A1 세션이 받은 것: 규칙 = 그 엔진의 번역 골든 · 데이터 폴더 금지 · 앱 도구 + 사용자 MCP · 스킬 묶음', !!s1 && GOLD(s1) && s1.protects(DIR) && s1.appTools && m1.notes?.url === 'https://mcp.example.com/notes' && m1.notes.headers?.Authorization === 'Bearer x'
    && !!skillRoot && skillRoot.startsWith(path.join(DIR, 'run')),
  JSON.stringify({ gold: !!s1 && GOLD(s1), protects: s1?.protects(DIR), app: s1?.appTools, n: m1.notes, m1: Object.keys(m1), sk: s1?.skillDirs, rules: JSON.stringify(s1?.rules).slice(0, 600) }));

  // A2 ask_user → 같은 질문 카드
  const Q1 = '어떤 모양으로 만들까요?', Q2 = '넣을 항목은?';
  const c2 = await newConv();
  await api('POST', `/api/convs/${c2.id}/messages`, { as: ME, text: 'MCP:ask_user 물어보고 만들어 줘' });
  const qa = await poll(async () => (await view(c2.id)).approvals?.find((x) => x.status === 'pending' && x.questions));
  const working = (await view(c2.id)).working;
  const ans = qa && await api('POST', `/api/approvals/${qa.id}/answer`, { as: ME, answers: { [Q1]: '카드', [Q2]: ['날짜', '내가 쓴 항목'] } }, H);
  const r2 = await reply(c2.id, /앱 도구 결과/);
  const rec2 = (await view(c2.id)).approvals?.find((x) => x.id === qa?.id);
  // 거절 → '답하지 않았다' (질문 카드는 AGENT_IDLE_MS로 만료되지 않음, question_api Q4)
  const c2b = await newConv();
  await api('POST', `/api/convs/${c2b.id}/messages`, { as: ME, text: 'MCP:ask_user 또 물어봐' });
  const qb = await poll(async () => (await view(c2b.id)).approvals?.find((x) => x.status === 'pending' && x.questions));
  if (qb) await api('POST', `/api/approvals/${qb.id}/deny`, { as: ME }, H);
  const r2b = await poll(async () => (await view(c2b.id)).messages?.find((m) => m.authorType === 'agent' && /답하지 않았다/.test(m.text)), 9000);
  log('A2 ask_user = 같은 질문 카드 → 답이 AI에게 · 거절 → 답하지 않았다', qa?.tool === 'mcp__acora__ask_user' && qa.what === Q1 && qa.questions.length === 2 && qa.questions[1].multiSelect === true && qa.questions[0].options.length === 2 && working === true
    && ans?.status === 200 && (r2?.text || '').includes(`"${Q1}":"카드"`) && (r2?.text || '').includes(`"${Q2}":"날짜, 내가 쓴 항목"`) && rec2?.status === 'answered' && rec2.answers?.[Q1] === '카드' && !!r2b,
  JSON.stringify({ qa, ans: ans?.status, r2: r2?.text, rec2: rec2?.status, r2b: r2b?.text }).slice(0, 700));

  // A3 todo_set = 계획 bar · 엔진 내장 할 일: Claude = P3부터 꺼짐 (--settings deny, 가짜 claude가 불러도 계획을 만들지 않음) · Codex = 내장 목록(turn/plan/updated)이 같은 bar (todo 이벤트)
  const plansOf = async (text) => {
    const c = await newConv(); await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text });
    const v = await poll(async () => { const x = await view(c.id); return !x.working && x.messages?.some((m) => m.authorType === 'agent') && x; });
    const cp = (v?.conv.plans || []).filter((x) => x.by === 'claude');
    return { cp, bar: v?.conv.barPlan, shape: cp.map((p) => p.nodes.map((n) => `${n.name}:${n.status}`).join(',')) };
  };
  const tA = await plansOf('ATODO: 표 정리'), tB = await plansOf('TODO: 표 정리');
  const SHAPE = '자료 찾기:completed,표 만들기:in_progress,정리하기:pending', builtin = { claude: tB.cp.length === 0, codex: tB.cp.length === 1 && tB.bar === tB.cp[0].id && tB.shape[0] === SHAPE }[EID];
  log('A3 todo_set = 계획 bar · 엔진 내장 할 일 = Claude 꺼짐(계획 없음) · Codex 같은 bar', tA.cp.length === 1 && tA.bar === tA.cp[0].id && builtin && tA.shape[0] === SHAPE,
    JSON.stringify({ tA: tA.shape, tB: tB.shape, bar: tA.bar }));

  // A4 hooks.json → 훅 통로가 있는 엔진(capabilities().hooks) = http 훅 → 서버 판정 · 없는 엔진 = 승인 요청 때 같은 판정 (2겹, 카드 없이 거절)
  if (V.caps.hooks.length) {
  const c4a = await newConv(); await api('POST', `/api/convs/${c4a.id}/messages`, { as: ME, text: 'HOOK: 없음' });
  const r4a = await reply(c4a.id, /훅/);
  fs.writeFileSync(path.join(CAPS, 'hooks.json'), JSON.stringify({ schema: 1, items: [{ event: 'PreToolUse', matcher: 'Bash', match: 'git push*', decision: 'deny', reason: '밀어 올리기 금지' }] }));
  const c4 = await newConv(); await api('POST', `/api/convs/${c4.id}/messages`, { as: ME, text: 'HOOK: 밀기' });
  const r4 = await reply(c4.id, /훅 결과/);
  const s4 = JSON.parse(argOf(V.last()?.raw || [], '--settings') || '{}');
  const bad4 = await fetch(`${BASE}/hook/claude`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-acora-hook': 'wrong' }, body: '{}' });
  const noTok = await fetch(`${BASE}/hook/claude`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  fs.writeFileSync(path.join(CAPS, 'hooks.json'), JSON.stringify({ schema: 1, items: [] }));
  log('A4 hooks.json → http 훅 (/hook/claude) → deny 판정 · 출입증 틀림·없음 403 · 훅 없으면 인자에 없음', r4a?.text === '훅 없음' && /훅 결과: 200 .*"permissionDecision":"deny".*밀어 올리기 금지/.test(r4?.text || '')
    && s4.hooks?.PreToolUse?.[0]?.hooks?.[0]?.url === `http://127.0.0.1:${PORT}/hook/claude` && bad4.status === 403 && noTok.status === 403, JSON.stringify({ r4a: r4a?.text, r4: r4?.text, b: bad4.status, n: noTok.status }));
  } else {
    const tool = async (text) => { const c = await newConv(); await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text }); const r = await poll(async () => { const v = await view(c.id); return (v.approvals?.find((x) => x.status === 'pending') || v.messages?.find((m) => m.authorType === 'agent' && /도구 (허용|거절)됨/.test(m.text))) && v; }); return { card: r?.approvals?.find((x) => x.status === 'pending'), said: r?.messages?.find((m) => m.authorType === 'agent' && /도구 (허용|거절)됨/.test(m.text))?.text }; };
    const before = await tool('TOOL:Bash 훅 없이'); // 훅 규칙 없음 = 승인 카드
    if (before.card) await api('POST', `/api/approvals/${before.card.id}/deny`, { as: ME }, H);
    fs.writeFileSync(path.join(CAPS, 'hooks.json'), JSON.stringify({ schema: 1, items: [{ event: 'PreToolUse', matcher: 'Bash', match: 'rm -rf*', decision: 'deny', reason: '지우기 금지' }] }));
    const after = await tool('TOOL:Bash 훅 있음');
    fs.writeFileSync(path.join(CAPS, 'hooks.json'), JSON.stringify({ schema: 1, items: [] }));
    log('A4 hooks.json → 훅 통로 없는 엔진: 승인 요청 때 같은 판정 (규칙 없음 = 카드 · deny 규칙 = 카드 없이 거절)', !!before.card && before.card.what === 'rm -rf build' && !after.card && /도구 거절됨/.test(after.said || ''), JSON.stringify({ before: before.card?.what, after }));
  }

  // A5 지침.md 손으로 고치기 → 다음 세션
  const ag = (await api('POST', '/api/agents', { as: ME, name: '지침시험', role: '시험' })).body.agent;
  await api('PATCH', `/api/agents/${ag.id}`, { as: ME, instructions: '화면에서 쓴 지침' });
  await sleep(300);
  const adir = agentDirOf(DIR, ag.id);
  fs.writeFileSync(path.join(adir, '지침.md'), '손으로 고친 지침 XYZ');
  fs.mkdirSync(path.join(adir, 'memory'), { recursive: true }); fs.writeFileSync(path.join(adir, 'memory', 'MEMORY.md'), '손으로 쓴 기억 MEM1');
  const c5 = await newConv(ag.id);
  await api('POST', `/api/convs/${c5.id}/messages`, { as: ME, text: '지침 확인' });
  await reply(c5.id, /가짜 답/);
  const sys5 = V.last()?.system || '';
  const roots5 = EID === 'claude' ? V.last().raw.flatMap((x, i, r) => (x === '--add-dir' ? [path.resolve(r[i + 1]).toLowerCase()] : [])) : null;
  if (roots5) log('A5b agent 대화 = 그 agent 아티팩트 폴더를 엔진이 읽고 고침 (--add-dir, v9 S6)', roots5.includes(path.resolve(adir, 'artifacts').toLowerCase()) && fs.existsSync(path.join(adir, 'artifacts')), JSON.stringify(roots5));
  const shown = (await api('GET', `/api/projects/${ag.id}?${Q}`)).body.project?.instructions;
  // v18: 메모리는 지시문에 넣지 않음 → Claude = --settings autoMemoryDirectory(그 agent 메모리 폴더) + 끄기 환경 변수 없음 · 기본 비서 세션은 꺼짐 · Codex = 메모리 없음
  const set5 = EID === 'claude' ? JSON.parse(argOf(V.last().raw, '--settings') || '{}') : null, memEnv = (() => { try { return fs.readFileSync(LOG + '.mem', 'utf8').split('\n').slice(0, -1); } catch { return []; } })();
  const memOk = EID === 'claude' ? set5.autoMemoryDirectory === path.join(adir, 'memory').split(path.sep).join('/') && memEnv.at(-1) === '' && memEnv.includes('1') : true;
  log('A5 지침.md를 손으로 고치면 다음 세션 지시문에 · 화면 지침도 그 글 · 메모리는 지시문 밖(엔진이 폴더에서)', sys5.includes('손으로 고친 지침 XYZ') && !sys5.includes('화면에서 쓴 지침') && !sys5.includes('손으로 쓴 기억 MEM1') && shown === '손으로 고친 지침 XYZ' && memOk,
    JSON.stringify({ shown, has: sys5.includes('XYZ'), mem: sys5.includes('MEM1'), dir: set5?.autoMemoryDirectory, env: memEnv.slice(-3) }));

  // A6 권한 모드 = rules.json mode
  const put = await api('PUT', '/api/settings/permission', { as: ME, mode: 'manual' }, H);
  const rjm = JSON.parse(fs.readFileSync(path.join(CAPS, 'rules.json'), 'utf8')).mode;
  const rj = JSON.parse(fs.readFileSync(path.join(CAPS, 'rules.json'), 'utf8')); fs.writeFileSync(path.join(CAPS, 'rules.json'), JSON.stringify({ ...rj, mode: 'plan' }));
  const got = (await api('GET', '/api/settings/permission')).body.mode;
  log('A6 권한 모드 = rules.json mode (화면에서 바꾸면 파일, 파일을 고치면 화면) · 파일에는 사용자 몫만', put.status === 200 && rjm === 'manual' && got === 'plan' && JSON.parse(fs.readFileSync(path.join(CAPS, 'rules.json'), 'utf8')).deny.length === 0, JSON.stringify({ put: put.status, rjm, got }));
  await api('PUT', '/api/settings/permission', { as: ME, mode: 'manual' }, H);

  // A7 ask_user 카드가 떠 있을 때 멈춤 → 카드 만료 + 도구는 '답하지 않았다' (리뷰 7)
  const c7 = await newConv();
  await api('POST', `/api/convs/${c7.id}/messages`, { as: ME, text: 'MCP:ask_user 물어봐' });
  const q7 = await poll(async () => (await view(c7.id)).approvals?.find((x) => x.status === 'pending' && x.questions));
  const st7 = await api('POST', `/api/convs/${c7.id}/stop`, { as: ME });
  // 멈춘 뒤: Claude = 도구 결과('답하지 않았다')를 받고 턴이 끝남 · Codex = 멈춤이 턴을 바로 끝냄 (도구 결과를 받은 답 글은 없음, 일하는 중 표시가 꺼짐)
  const r7 = EID === 'claude' ? await reply(c7.id, /답하지 않았다/) : await poll(async () => { const v = await view(c7.id); return !v.working && !v.messages.some((m) => /주인의 답/.test(m.text)) && { text: '턴 끝남' }; });
  const rec7 = (await view(c7.id)).approvals?.find((x) => x.id === q7?.id);
  const late7 = q7 && await api('POST', `/api/approvals/${q7.id}/answer`, { as: ME, answers: { [Q1]: '카드', [Q2]: ['날짜'] } }, H);
  log('A7 멈춤 → ask_user 카드 만료 · 도구 결과 = 답하지 않았다 · 늦은 답 409', !!q7 && st7.body.stopped === 1 && !!r7 && rec7?.status === 'expired' && late7?.status === 409, JSON.stringify({ st: st7.body, r7: r7?.text, rec: rec7?.status, late: late7?.status }));

  // A8 같은 카드 답 두 번 동시에 → 하나만 200, 나머지 409 (500 없음)
  const c8 = await newConv();
  await api('POST', `/api/convs/${c8.id}/messages`, { as: ME, text: 'MCP:ask_user 또' });
  const q8 = await poll(async () => (await view(c8.id)).approvals?.find((x) => x.status === 'pending' && x.questions));
  const both = await Promise.all([1, 2].map(() => api('POST', `/api/approvals/${q8.id}/answer`, { as: ME, answers: { [Q1]: '카드', [Q2]: ['날짜'] } }, H)));
  const r8 = await reply(c8.id, /주인의 답/);
  const answersSeen = ((await view(c8.id)).messages || []).filter((m) => /주인의 답/.test(m.text)).length;
  log('A8 같은 카드 두 번 답 → 200 하나 · 409 하나 · AI에는 한 번', both.map((x) => x.status).sort().join() === '200,409' && !!r8 && answersSeen === 1, JSON.stringify(both.map((x) => [x.status, x.body.error])));

  // A9 rules.json을 비우거나 바꿔도(AI 명령·손) 앱 자체 금지는 세션에 남음 (리뷰 4)
  fs.writeFileSync(path.join(CAPS, 'rules.json'), JSON.stringify({ schema: 1, mode: 'manual', allow: ['Bash(*)'], ask: [], deny: [] }));
  const c9 = await newConv(); await api('POST', `/api/convs/${c9.id}/messages`, { as: ME, text: '규칙 확인' }); await reply(c9.id, /가짜 답/);
  const s9 = V.last();
  // 사용자 규칙 Bash(*) 허용이 닿았나: Claude = --settings allow에 있음 · Codex = 명령 승인 요청에 번역기가 바로 허용 (2겹, 카드 없음)
  const userRule = { claude: async () => s9.rules.allow?.includes('Bash(*)') && gold.permissions.deny.every((x) => s9.rules.deny?.includes(x)) && gold.permissions.allow.every((x) => s9.rules.allow?.includes(x)),
    codex: async () => { await api('POST', `/api/convs/${c9.id}/messages`, { as: ME, text: 'TOOL:Bash 규칙으로' }); return !!(await reply(c9.id, /도구 허용됨/)) && !(await view(c9.id)).approvals?.length && GOLD(s9); } }[EID];
  log('A9 rules.json을 비워도 앱 자체 금지·허용은 세션에 그대로 (코드 원본) · 사용자 규칙은 더함', !!s9 && s9.protects(DIR) && s9.allows('mcp__acora__artifact_list') && await userRule(), JSON.stringify(s9?.rules).slice(0, 300));

  // A10 엔진 목록 (P3, P4 고르는 화면용): GET /api/engines → 설치된 엔진 · 모델 = 엔진이 준 목록 (가짜 claude initialize models[] · 가짜 codex model/list, 숨긴 모델 뺌)
  const E10 = { claude: { label: 'Claude Code', models: '["default","sonnet"]', efforts: 3 }, codex: { label: 'Codex (GPT)', models: '["gpt-5.5","gpt-5.5-mini"]', efforts: 2 } }[EID];
  const en = (await api('GET', '/api/engines')).body, ce = en.engines?.find((e) => e.id === EID);
  const convE = (await newConv()).engine;
  log('A10 GET /api/engines: 설치된 엔진·모델 목록(엔진에서) · 새 대화에 engine 고정', en.ok === true && ce?.label === E10.label && ce.installed === true && JSON.stringify(ce.models.map((m) => m.id)) === E10.models && ce.models[1].efforts.length === E10.efforts && convE === EID && !('default' in en)
    && en.engines.map((e) => e.id).join() === 'claude,codex', JSON.stringify(en).slice(0, 300));

  // A11 (v19 U2) 능력 묶음 하나 · 켜기 길 하나 (Claude 엔진): 목록의 스위치 → 커넥터 끄기 = rules.json deny 한 줄 · 쉬는 세션은 바로 끝나 다음 말이 새 인자(--resume, 그 서버 금지)로 · 켜기 칸(Chrome) = 설정 화면과 같은 값 → --chrome
  //   (v19 U1) app_help의 능력 절 = 같은 목록에서 만든 글 (켜기 칸 이름 = 번역기 options 원본 · 켜짐/꺼짐 = 지금 값)
  if (EID === 'claude') {
    const inuse = async () => (await api('GET', '/api/plugins/inuse')).body, act = (targets, on) => api('POST', '/api/plugins/action', { action: 'set-enabled', targets, on }, H);
    const { claudeEngine } = await import('../server/engines/claude/index.mjs');
    const u0 = await poll(async () => { const u = await inuse(); return u.items?.some((x) => x.origin === 'account' && x.toggle) && u; }, 15000) || await inuse();
    const g = u0.items?.find((x) => x.origin === 'account' && x.toggle), opt = u0.items?.find((x) => x.key === 'opt:claude:chrome'), rule = g && claudeEngine.mcpRule(g.toggle[0].id);
    const c11 = await newConv(); await api('POST', `/api/convs/${c11.id}/messages`, { as: ME, text: '하나' }); await reply(c11.id, /가짜 답/);
    const n0 = V.count(), sA = V.last();
    const noHuman = await act(g?.toggle, false).then(() => api('POST', '/api/plugins/action', { action: 'set-enabled', targets: g?.toggle, on: true })), off = await act(g?.toggle, false);
    const u1 = await inuse(), denyFile = JSON.parse(fs.readFileSync(path.join(CAPS, 'rules.json'), 'utf8')).deny;
    await api('POST', `/api/convs/${c11.id}/messages`, { as: ME, text: '둘' }); await poll(async () => (await view(c11.id)).messages?.filter((m) => m.authorType === 'agent').length >= 2);
    const n1 = V.count(), sB = V.last();
    const on = await act(opt?.toggle, true), ai = (await api('GET', '/api/settings/ai')).body, u2 = await inuse();
    await api('POST', `/api/convs/${c11.id}/messages`, { as: ME, text: '셋 MCPFULL MCP:app_help_caps' }); const h11 = await reply(c11.id, /앱 도구 결과/);
    const n2 = V.count(), sC = V.last();
    const back = await act(g?.toggle, true), u3 = await inuse(), bad = await act([{ target: 'claude', kind: 'option', id: 'nope' }], true), bad2 = await act([{ target: 'claude', kind: 'connector', id: 'acora' }], false);
    await act(opt?.toggle, false);
    log('A11 능력 스위치: 커넥터 끄기 = 금지 규칙 → 쉬는 세션 바로 새 인자(이어 가기) · 켜기 칸 = 설정 값 → --chrome · 안내서 능력 절 = 같은 목록 · 사람만 · 틀린 대상 400',
      !!g && !!opt && opt.on === false && !sA.blocks(rule) && noHuman.status === 403 && off.status === 200 && denyFile.includes(rule) && u1.items.find((x) => x.key === g.key)?.on === false
      && n1 === n0 + 1 && sB.resumed === true && sB.blocks(rule) && !sB.raw.includes('--chrome')
      && on.status === 200 && ai.engineOpts?.claude?.chrome === true && u2.items.find((x) => x.key === 'opt:claude:chrome')?.on === true && n2 === n1 + 1 && sC.raw.includes('--chrome') && sC.blocks(rule)
      && /## 커넥터 · 능력 켜기/.test(h11?.text || '') && h11.text.includes(`Claude in Chrome (Claude 켜기 칸): 켜짐`) && h11.text.includes(`${g.name} (꺼짐)`) && /입력칸 \+ 메뉴/.test(h11.text) && /설정 > AI 엔진/.test(h11.text)
      && back.status === 200 && u3.items.find((x) => x.key === g.key)?.on === true && !JSON.parse(fs.readFileSync(path.join(CAPS, 'rules.json'), 'utf8')).deny.includes(rule) && bad.status === 400 && bad2.status === 400,
      JSON.stringify({ g: g?.key, rule, opt: opt?.on, st: [noHuman.status, off.status, on.status, back.status, bad.status, bad2.status], n: [n0, n1, n2], resumed: sB?.resumed, blocks: [sA?.blocks(rule), sB?.blocks(rule)], chrome: sC?.raw.includes('--chrome'), ai: ai.engineOpts, help: (h11?.text || '').slice(-700) }));
  }
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  osx.killTree(srv, { wait: true });
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
