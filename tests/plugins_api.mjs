// 플러그인 화면 서버 시험 (P2, server/plugins.mjs): 받은 플러그인에서 스킬만 꺼내 capabilities에. Claude 전용 명령은 부르지 않음
//   커넥터 = 엔진이 알려 준 것 그대로 (읽기만, 12-01 단순화). 전에 Acora에서 추가한 MCP는 시험 앞에서 파일로 심어 둠 (old-kit 플러그인의 old-notes·old-web + 손으로 넣은 hand)
//   출처 = 시험 폴더 tests/fixtures/plugin-demo · plugin-market (내 PC 폴더 경로). 진짜 claude 없음: 가짜 claude(tests/fake-claude.mjs)로 세션 인자만 확인
// G1 빈 목록 · 불러오기(미리 보기): MCP 둘·스킬 하나·옮기지 않는 훅/명령/agent 개수·PC 실행 MCP 표시
// G2 넣기 → 스킬만 (MCP는 안 넣고 개수만 · 받은 파일 사본 없음) · 아무것도 실행 안 됨 (EXECUTED 없음)
// G3 끄기 → 스킬 꺼짐 · 켜기 · G4 마켓: 목록 3개(같은 저장소·다른 GitHub·지원 안 함) · m-one 넣기 · 지원 안 함 422 · 지난 미리 보기 410
// G5 전에 Acora에서 추가한 MCP: 넣기·스위치·도구 권한 요청은 없는 것 · 지우기만 (플러그인에서 들어온 것도)
// G6 경계: 머리 없음·비밀값 틀림·AI 머리·앱 머리 403 (불러오기도) · 틀린 출처·시스템/데이터 폴더·http 400
// G7 대화 세션: 켜진 플러그인 스킬 → --add-dir (.claude/skills) · 끄면 빠짐 · 전에 추가한 MCP는 전처럼 --mcp-config
// G10 나쁜 마켓 항목 (리뷰 1) · 플러그인 MCP는 하나도 안 들어감 · G8 지우기 → 스킬 빠짐 · G9 일반 서버 모드(비밀값 없음): 바꾸기·불러오기 403 DESKTOP_ONLY, 읽기는 됨
// 사용: node tests/plugins_api.mjs   (PORT=4315 기본, TEST_DIR로 임시 폴더 지정)
import { spawn } from 'node:child_process';
import osx from '../shared/os.cjs';
import { seedStore } from './seed.mjs';
import { fakeEngineEnv } from './seed.mjs'; // 가짜 엔진 환경 (기본 = 가짜 claude만 설치, ENGINES=codex = 가짜 codex만, claude,codex = 둘 다)
import { engineView, ENGINES } from './engine-view.mjs'; // 대화 세션이 받은 MCP·스킬·규칙을 그 엔진의 번역으로 읽음
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-plugins-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
await seedStore(DIR, ({ version: 1, people: [{ handle: '@나', name: '나' }] }));
const FIX = path.join(ROOT, 'tests', 'fixtures'), DEMO = path.join(FIX, 'plugin-demo'), MARKET = path.join(FIX, 'plugin-market');
const CAPS = path.join(DIR, 'capabilities'), LOG = path.join(DIR, 'claude-args.log'), V = engineView(LOG), EID = V.engine;
const INSTALLED = ['claude', 'codex'].filter((e) => ENGINES.includes(e)).join(); // 설치된 엔진 (등록 순서) = Acora에서 추가한 것이 들어가는 엔진들
const NX = INSTALLED.includes('codex') ? 4 : 0; // 둘 다 깔리면 둘러보기에 Codex 마켓 플러그인 4개가 더해짐 (tests/fixtures/codex-cli)
const UI_SECRET = 'ui-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
// 전에 Acora에서 추가한 MCP (12-01 단순화 전 데이터 흉내. 이제 화면·API로는 못 넣음): 플러그인 old-kit에서 들어온 둘(명령 서버는 꺼진 채) + 손으로 넣은 hand
fs.mkdirSync(CAPS, { recursive: true });
fs.writeFileSync(path.join(CAPS, 'plugins.json'), JSON.stringify({ schema: 1, items: [{ name: 'old-kit', version: '0.9.0', description: '', source: 'github:o/old@abc', enabled: true, mcp: ['old-notes', 'old-web'], skills: [], skipped: {}, addedAt: '2026-11-20T00:00:00.000Z' }] }));
fs.writeFileSync(path.join(CAPS, 'mcp.json'), JSON.stringify({ schema: 1, servers: { 'old-notes': { type: 'stdio', command: 'node', args: ['notes.js'], plugin: 'old-kit', enabled: false }, 'old-web': { type: 'http', url: 'https://example.com/old-mcp', plugin: 'old-kit' }, hand: { type: 'http', url: 'https://mcp.example.com/hand' } } }));

const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${ok ? '' : detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, ms = 8000) => { for (let t = 0; t < ms; t += 150) { const v = await fn(); if (v) return v; await sleep(150); } return fn(); };
const baseEnv = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: path.join(DIR, 'home'), LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0', WORKFLOW_AGENT_MOCK: '1',
  ...fakeEngineEnv(ROOT), ...V.env,
  CLAUDE_CONFIG_DIR: path.join(FIX, 'claude-cli', 'home'), FAKE_CLAUDE_STATE: path.join(DIR, 'fake-claude-state.json'), FAKE_CLAUDE_MCP_MS: '600', ACORA_MCP_REGISTRY_URL: `http://127.0.0.1:${PORT + 3}/v0/servers`, ACORA_SUPABASE_URL: '', ACORA_SUPABASE_ANON_KEY: '' }; // Community 끔 = 진짜 Community skill 목록이 둘러보기에 안 섞임 // 엔진 쪽 목록 = 가짜 claude (tests/fixtures/claude-cli), 진짜 ~/.claude는 안 읽음
delete baseEnv.AGENT_PERMISSION_MODE;
// 엔진 쪽 목록 = 가짜 엔진 (tests/fixtures/claude-cli · codex-cli). Codex 설정 폴더는 사본 (켜고 끄기가 config.toml을 고침) · 사용자 폴더(~/.agents/skills)도 임시 폴더 → 진짜 ~/.codex·~/.agents는 안 읽음
const CODEX_HOME = path.join(DIR, 'codex-home'), USER_HOME = path.join(DIR, 'user-home');
fs.cpSync(path.join(FIX, 'codex-cli', 'home'), CODEX_HOME, { recursive: true, filter: () => true }); // filter 필수 (없으면 Node 24 빠른 복사가 한글 경로에서 죽음)
fs.mkdirSync(path.join(USER_HOME, '.agents', 'skills', 'agent-skill'), { recursive: true }); fs.writeFileSync(path.join(USER_HOME, '.agents', 'skills', 'agent-skill', 'SKILL.md'), '---\nname: agent-skill\ndescription: 사용자 폴더의 스킬\n---\n본문');
Object.assign(baseEnv, { CODEX_HOME, USERPROFILE: USER_HOME, HOME: USER_HOME, FAKE_CODEX_MCP_MS: '600' });
// 가짜 MCP 레지스트리 (두 쪽, 진짜 레지스트리는 안 부름): 넣을 수 있는 것 2개 + 걸러질 것 (키 필요·패키지만·변수 주소·옛 판·http)
const OFFICIAL = 'io.modelcontextprotocol.registry/official', regHits = [];
const REG = { '': { servers: [
  { server: { name: 'io.github.acme/context-docs', title: 'Context Docs', description: '문서 찾기', version: '1.2.0', remotes: [{ type: 'streamable-http', url: 'https://ctx.example.com/mcp' }], repository: { url: 'https://github.com/acme/context-docs' } }, _meta: { [OFFICIAL]: { status: 'active', isLatest: true } } },
  { server: { name: 'io.github.acme/keyed', remotes: [{ type: 'streamable-http', url: 'https://k.example.com/mcp', headers: [{ name: 'Authorization', isRequired: true }] }] } },
  { server: { name: 'io.github.acme/local-only', packages: [{ registryType: 'npm', identifier: 'x' }] } },
  { server: { name: 'io.github.acme/tenant', remotes: [{ type: 'streamable-http', url: 'https://{tenant}.example.com/mcp' }] } },
  { server: { name: 'io.github.acme/old', version: '0.1', remotes: [{ type: 'sse', url: 'https://old.example.com/sse' }] }, _meta: { [OFFICIAL]: { status: 'active', isLatest: false } } }], metadata: { nextCursor: 'p2' } },
p2: { servers: [{ name: 'com.example/events sse!', description: '옛 모양', remotes: [{ type: 'sse', url: 'https://sse.example.com/sse' }] }, { server: { name: 'io.github.acme/plain-http', remotes: [{ type: 'streamable-http', url: 'http://insecure.example.com/mcp' }] } }], metadata: {} } };
const regSrv = http.createServer((req, res) => { const c = new URL(req.url, 'http://x').searchParams.get('cursor') || ''; regHits.push(c); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(REG[c] || { servers: [] })); });
await new Promise((r) => regSrv.listen(PORT + 3, '127.0.0.1', r));
let srvLog = '', srv = null;
const start = async (env) => {
  srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
  srv.stderr.on('data', (d) => { srvLog += d; });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) return; } catch {} await sleep(250); }
};
const stop = async () => { if (!srv) return; osx.killTree(srv, { wait: true }); srv = null; await sleep(500); };
const raw = async (method, p, body, headers = {}) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { text: t }; } return { status: r.status, body: j }; };
const H = { origin: BASE, 'x-acora-ui': UI_SECRET }; // 사람 (바탕화면 앱 화면)
const act = (body, headers = H) => raw('POST', '/api/plugins/action', body, headers);
const preview = (source, headers = H) => raw('POST', '/api/plugins/preview', { source }, headers);
const list = async () => (await raw('GET', '/api/plugins')).body;
const inuse = async (q = '') => (await raw('GET', '/api/plugins/inuse' + q)).body;
const setOn = (targets, on, headers = H) => act({ action: 'set-enabled', targets, on }, headers);
const A = (kind, id) => [{ target: 'acora', kind, id }];
const cliLog = () => { try { return fs.readFileSync(LOG + '.cli', 'utf8').trim().split('\n').map((l) => JSON.parse(l)); } catch { return []; } };
const rd = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const executed = () => [DEMO, path.join(CAPS, 'plugins', 'demo-kit')].some((d) => fs.existsSync(path.join(d, 'EXECUTED')));
const Q = `as=${encodeURIComponent('@나')}`;
const chat = async (text) => {
  const c = (await raw('POST', '/api/convs', { as: '@나' })).body.conv;
  await raw('POST', `/api/convs/${c.id}/messages`, { as: '@나', text });
  await poll(async () => (await raw('GET', `/api/convs/${c.id}/messages?${Q}`)).body.messages?.some((m) => m.authorType === 'agent'));
  return V.last(); // 그 대화 세션이 받은 것
};

try {
  await start({ ...baseEnv, ACORA_UI_SECRET: UI_SECRET });

  // G1
  const g0 = await list();
  const pv = await preview(DEMO), it = pv.body.items?.[0];
  log('G1 처음 목록 (전에 추가한 것만) · 미리 보기 (MCP 둘·스킬 하나·옮기지 않는 것 개수)', g0.ok && g0.plugins.map((p) => p.name).join() === 'old-kit' && g0.mcp.map((m) => `${m.name}:${m.enabled}`).join() === 'old-notes:false,old-web:true,hand:true' && g0.skills.length === 0 && pv.status === 200 && !!pv.body.token
    && it?.name === 'demo-kit' && it.version === '1.2.0' && it.mcp.map((m) => m.name).join() === 'demo-notes,demo-web' && it.mcp[0].type === 'stdio' && it.mcp[1].type === 'http'
    && it.skills.length === 1 && it.skills[0].name === 'demo-summary' && it.skipped.hooks === 1 && it.skipped.commands === 1 && it.skipped.agents === 1 && !('stdio' in it) && !fs.existsSync(path.join(CAPS, 'plugins', 'demo-kit')),
  JSON.stringify(pv).slice(0, 600));

  // G2
  const a2 = await act({ action: 'plugin-add', token: pv.body.token, name: 'demo-kit' });
  const g2 = await list(), mj = rd(path.join(CAPS, 'mcp.json')), pj = rd(path.join(CAPS, 'plugins.json'));
  const pdir = path.join(CAPS, 'plugins', 'demo-kit'), kit = g2.plugins.find((p) => p.name === 'demo-kit');
  log('G2 넣기 → 스킬만 · MCP는 안 넣고 개수만 (mcp.json 그대로) · 받은 파일 사본 없음 · 실행 없음', a2.status === 200 && g2.plugins.length === 2 && kit?.enabled === true && kit.mcp.length === 0 && kit.skipped.mcp === 2 && kit.skills.join() === 'demo-summary'
    && g2.mcp.length === 3 && !g2.mcp.some((m) => m.plugin === 'demo-kit') && Object.keys(mj.servers).join() === 'old-notes,old-web,hand' && g2.skills.length === 1 && g2.skills[0].enabled
    && !fs.existsSync(pdir) && fs.existsSync(path.join(CAPS, 'skills', 'demo-summary', 'ref.md'))
    && pj.schema === 1 && pj.items.find((p) => p.name === 'demo-kit').source === DEMO && !executed(),
  JSON.stringify({ a2, g2 }).slice(0, 900));

  // G7 대화 세션이 받은 것 (켜짐 → 끔): Claude = --mcp-config·--add-dir(.claude/skills) · Codex = 스레드 설정 mcp_servers·skills/extraRoots
  const av = await chat('안녕'), mc = av.mcp;
  const sk = av.skillDirs.flatMap((d) => { try { return fs.readdirSync(d); } catch { return []; } });
  const off = await setOn(A('plugin', 'demo-kit'), false), g3 = await list();
  const av2 = await chat('꺼진 뒤'), mc2 = av2.mcp;
  await setOn(A('plugin', 'old-kit'), false); const mc3 = (await chat('옛 플러그인 끔')).mcp; await setOn(A('plugin', 'old-kit'), true);
  const keys = (m) => Object.keys(m).sort().join();
  log('G7 대화 세션: 켜진 플러그인 스킬을 엔진이 받음 · 끄면 빠짐 · 플러그인 MCP는 안 들어감 · 전에 추가한 MCP는 전처럼 (꺼진 명령 서버 빼고, 그 플러그인을 끄면 그것만 빠짐)', av.appTools && keys(mc) === 'acora,hand,old-web' && /^https:/.test(mc['old-web']?.url || '') && !('plugin' in av.servers['old-web']) && sk.join() === 'demo-summary'
    && keys(mc2) === 'acora,hand,old-web' && !av2.skillDirs.length && keys(mc3) === 'acora,hand', JSON.stringify({ mc: keys(mc), sk, mc2: keys(mc2), add: av2.skillDirs, mc3: keys(mc3) }));

  // G3 끄기·켜기
  const on = await setOn(A('plugin', 'demo-kit'), true), g3b = await list();
  log('G3 끄기 → 스킬 꺼짐 · 켜기', off.status === 200 && g3.plugins.find((p) => p.name === 'demo-kit').enabled === false && g3.skills.every((s) => !s.enabled) && on.status === 200 && g3b.skills.every((s) => s.enabled),
    JSON.stringify({ g3, g3b }).slice(0, 600));

  // G4 마켓
  const pm = await preview(MARKET), items = pm.body.items || [];
  const am = await act({ action: 'plugin-add', token: pm.body.token, name: 'm-one' });
  const an = await act({ action: 'plugin-add', token: pm.body.token, name: 'm-npm' });
  const ax = await act({ action: 'plugin-add', token: 'no-such-token', name: 'm-one' });
  const g4 = await list();
  log('G4 마켓 목록 · 같은 저장소 플러그인 넣기 · 지원 안 함 422 · 지난 미리 보기 410', pm.status === 200 && items.length === 2 && items[0].name === 'm-one' && items[0].skills.length === 1 && !!items[1].error
    && am.status === 200 && g4.plugins.some((p) => p.name === 'm-one') && g4.skills.some((s) => s.dir === 'one' && s.plugin === 'm-one') && an.status === 422 && ax.status === 410, JSON.stringify({ items, am, an, ax }).slice(0, 800));

  // G5 전에 Acora에서 추가한 MCP: 넣기·스위치·도구 권한 = 없는 요청 (커넥터는 엔진에서) · 지우기만 (플러그인에서 들어온 것도 → 그 플러그인의 목록에서 빠짐)
  const gone = [await act({ action: 'mcp-add', name: 'svc', url: 'https://mcp.example.com/mcp' }), await setOn(A('mcp', 'hand'), false), await act({ action: 'tool-perm', server: 'hand', tools: ['a'], perm: 'allow' }), await raw('POST', '/api/plugins/tools', { name: 'hand' }, H)];
  const rmBad = [await act({ action: 'mcp-remove', name: 'no-such' }), await act({ action: 'mcp-remove', name: 'acora' }), await act({ action: 'mcp-remove', name: 'old-web' }, { origin: BASE }), await act({ action: 'mcp-remove', name: 'old-web' }, { ...H, 'x-agent-id': 'P-1' })];
  const r5 = await act({ action: 'mcp-remove', name: 'old-web' }), r5b = await act({ action: 'mcp-remove', name: 'hand' }), g5 = await list();
  log('G5 전에 추가한 MCP: 넣기·스위치·도구 권한 요청 없음 · 지우기 (플러그인에서 들어온 것도) · 없는 것 404·틀린 이름 400·사람 전용 403', gone.slice(0, 3).every((x) => x.status === 400) && gone[0].body.error === 'INVALID_ACTION' && gone[2].body.error === 'INVALID_ACTION' && gone[3].status === 404
    && rmBad.map((x) => x.status).join() === '404,400,403,403' && r5.status === 200 && r5b.status === 200 && g5.mcp.map((m) => m.name).join() === 'old-notes' && g5.plugins.find((p) => p.name === 'old-kit').mcp.join() === 'old-notes'
    && rd(path.join(CAPS, 'rules.json')).allow.length === 0, JSON.stringify({ gone: gone.map((x) => [x.status, x.body.error]), rmBad: rmBad.map((x) => x.status), r5, r5b, g5: g5.mcp }).slice(0, 800));

  // G6 경계
  const body = { action: 'set-enabled', targets: A('plugin', 'demo-kit'), on: false };
  const b = [await act(body, {}), await act(body, { origin: BASE }), await act(body, { origin: BASE, 'x-acora-ui': 'wrong' }), await act(body, { ...H, 'x-agent-id': 'P-1' }), await act(body, { ...H, 'x-origin-id': 'app-tools' }),
    await act(body, { ...H, 'x-acora-app': 'evil.app' }), await preview(DEMO, { ...H, 'x-origin-id': 'app-tools' }), await preview(DEMO, { origin: BASE })];
  const s = [await preview('not a source!'), await preview(process.platform === 'win32' ? process.env.SystemRoot || 'C:\\Windows' : '/usr'), await preview('http://example.com/p.zip'), await preview(DIR)];
  const still = (await list()).plugins.find((p) => p.name === 'demo-kit')?.enabled === true;
  log('G6 사람·바탕화면 경계 (앱·AI 거절, 불러오기 포함) · 틀린 출처·시스템/데이터 폴더·http 400', b.every((x) => x.status === 403) && b[5].body.error === 'APP_FORBIDDEN' && still
    && s.every((x) => x.status === 400), JSON.stringify({ b: b.map((x) => x.status), s: s.map((x) => `${x.status} ${x.body.error}`) }));

  // G10 나쁜 마켓 (리뷰 1·2·3): 내 PC 경로·\\서버·file·http·.. 다른 저장소 항목 = 미리 보기에서 오류, 넣기 422 (폴더를 읽으러 가지 않음)
  //   leak 플러그인 (MCP 7개: ${…} 남은 env·url·headers, 사설·http 주소, 멀쩡한 명령·https 서버): 하나도 안 들어감 (개수만)
  const EVIL = path.join(FIX, 'plugin-evil-market');
  const pe = await preview(EVIL), eItems = pe.body.items || [];
  const badNames = ['local-path', 'unc-path', 'file-url', 'http-url', 'dotdot'];
  const eAdds = []; for (const name of badNames) eAdds.push((await act({ action: 'plugin-add', token: pe.body.token, name })).status);
  const al = await act({ action: 'plugin-add', token: pe.body.token, name: 'leak' });
  const ms = rd(path.join(CAPS, 'mcp.json')).servers, leakItem = (await list()).plugins.find((p) => p.name === 'leak');
  const leakServers = Object.entries(ms).filter(([, v]) => v.plugin === 'leak').map(([k, v]) => k + (v.enabled === false ? ':off' : '')).sort();
  log('G10 나쁜 마켓 항목 = 오류·넣기 422 · 플러그인 MCP는 하나도 안 들어감 (개수만)', pe.status === 200 && badNames.every((n) => eItems.find((x) => x.name === n)?.error) && eAdds.every((x) => x === 422)
    && badNames.every((n) => !fs.existsSync(path.join(CAPS, 'plugins', n))) && al.status === 200 && leakServers.length === 0 && leakItem?.skipped?.mcp === 7 && leakItem.mcp.length === 0 && !JSON.stringify(ms).includes('${'),
  JSON.stringify({ e: eItems.map((x) => [x.name, x.error]), eAdds, al: al.status, leakServers, sk: leakItem?.skipped }));
  await act({ action: 'plugin-remove', name: 'leak' });

  // G8 지우기
  const rm = await act({ action: 'plugin-remove', name: 'demo-kit' }), g8 = await list(), mj8 = rd(path.join(CAPS, 'mcp.json'));
  log('G8 지우기 → 스킬 빠짐 (다른 플러그인·전에 추가한 MCP는 그대로)', rm.status === 200 && !g8.plugins.some((p) => p.name === 'demo-kit') && !fs.existsSync(pdir) && Object.keys(mj8.servers).join() === 'old-notes'
    && !fs.existsSync(path.join(CAPS, 'skills', 'demo-summary')) && g8.plugins.some((p) => p.name === 'm-one') && fs.existsSync(path.join(CAPS, 'skills', 'one')) && !executed(), JSON.stringify(g8).slice(0, 500));

  if (EID === 'codex') {
    // H1c 사용 중 한 벌 (R5): 엔진 쪽(가짜 codex = tests/fixtures/codex-cli) + Acora 것 · MCP 로그인 상태는 뒤에서 확인 (처음엔 모름 → 마지막 결과 + checkedAt) · 계정 커넥터 없음
    const u0 = await inuse('?fresh=1'), e0 = u0.engines?.find((e) => e.id === 'codex');
    const u1 = await poll(async () => { const u = await inuse(), e = u.engines?.find((x) => x.id === 'codex'); return e?.checkedAt && !e.checking ? u : null; }, 10000);
    const it = (k) => u1?.items.find((x) => x.key === k), pl = (k) => u1?.plugins.find((x) => x.key === k), sk = (n) => u1?.items.find((x) => x.kind === 'skill' && x.name === n), DK = 'demo-kit@openai-curated', web = it(`mcp:codex:plugin:${DK}:demo-web`), old = it('mcp:acora:old-notes');
    log('H1c 사용 중 (Codex): 처음엔 확인 중 → 확인 시각 · 커넥터 줄 = 엔진이 알려 준 그대로 (내 MCP 로그인 필요·이 PC 명령·꺼 둔 서버 · 플러그인 MCP), 스위치 없음 · [Codex에서 관리] = 안내 문서 · 계정 커넥터 없음 · 전에 추가한 MCP = 지우기만',
      u0.ok && e0?.label === 'Codex' && e0.installed === true && e0.account === null && e0.checking === true && !!u1 && !u1.items.some((x) => x.key.startsWith('conn:') || (x.kind === 'skill' && x.manage)) && u1.items.filter((x) => x.kind === 'connector').every((x) => x.toggle === null)
      && it('mcp:codex:docs')?.status === 'auth' && it('mcp:codex:docs').origin === 'user' && same(it('mcp:codex:docs').manage, { label: 'Codex', url: 'https://developers.openai.com/codex/mcp', title: 'Codex 설정(config.toml) · codex mcp 명령으로 관리 (안내 문서)' }) && it('mcp:codex:files')?.local === true && it('mcp:codex:files').command === 'npx -y files-mcp' && it('mcp:codex:old')?.enabled === false
      && web?.origin === 'plugin' && web.url === 'https://example.com/mcp' && web.manage?.label === 'Codex' && web.plugin?.key === `plugin:${DK}`
      && old?.origin === 'acora' && old.enabled === false && old.manage === null && same(old.remove, { action: 'mcp-remove', name: 'old-notes' }) && old.engines.join() === INSTALLED, JSON.stringify({ e0, items: u1?.items.filter((x) => x.kind === 'connector').map((x) => [x.key, x.status, x.enabled]) }).slice(0, 700));
    log('H1c 플러그인·스킬 (Codex): 안에 든 것 = 받은 폴더 · 꺼진 것 = config.toml · 개인 제작(사용자 폴더·설정 폴더)·플러그인 스킬 · Acora 것은 설치된 엔진 라벨 · 엔진이 하나면 "다른 모델에서도 쓰기" 없음',
      pl(`plugin:${DK}`)?.origin === 'engine' && pl(`plugin:${DK}`).skills.join() === 'demo-summary' && pl(`plugin:${DK}`).only.hooks === 1 && pl(`plugin:${DK}`).only.commands === 1 && pl(`plugin:${DK}`).version === '1.0.0' && pl(`plugin:${DK}`).manage === null
      && pl('plugin:off-kit@openai-curated')?.enabled === false && sk('agent-skill')?.origin === 'personal' && sk('agent-skill').path === path.join(USER_HOME, '.agents', 'skills', 'agent-skill') && sk('codex-notes')?.origin === 'personal' && sk('codex-notes').toggle === null
      && sk('demo-summary')?.plugin?.key === `plugin:${DK}` && sk('off-skill')?.enabled === false && u1.items.some((x) => x.key === 'skill:acora:one' && x.engines.join() === INSTALLED) && pl('plugin:acora:m-one')?.toggle[0].target === 'acora'
      && u1.items.every((x) => x.link === null && x.linked.length === 0), JSON.stringify({ pl: u1?.plugins.map((p) => [p.key, p.origin, p.enabled]), sk: u1?.items.filter((x) => x.kind === 'skill').map((x) => [x.key, x.origin, x.enabled]) }).slice(0, 900));

    // H1ct 도구 칸 (12-02 C3, Codex): G7 대화 턴 끝 mcpServerStatus/list → '마지막 결과 파일' → 다음 확인(codex mcp list)에도 이름이 같은 줄(files)의 도구는 이어 씀 · 목록에 없는 서버(gone)는 빠짐 · 플러그인 커넥터 설명 = 플러그인 설명
    const ut = await poll(async () => { const u = await inuse(); return u.items?.find((x) => x.key === 'mcp:codex:files')?.tools.length ? u : null; }), ct = (k) => ut?.items.find((x) => x.key === k);
    log('H1ct 커넥터 도구 (Codex): files = read_file·list_dir (설명 그대로) · docs 없음 · gone 무시 · 플러그인 커넥터 설명', same(ct('mcp:codex:files')?.tools, [{ name: 'read_file', description: '파일 읽기' }, { name: 'list_dir', description: '' }])
      && ct('mcp:codex:docs')?.tools.length === 0 && !ut.items.some((x) => x.tools.some((t) => t.name === 'x')) && ct(`mcp:codex:plugin:${DK}:demo-web`)?.description === pl(`plugin:${DK}`).description, JSON.stringify(ut?.items.filter((x) => x.kind === 'connector').map((x) => [x.key, x.tools, x.description])).slice(0, 700));

    // H2c 켜고 끄기 = 원본에: Codex 것 = 설정 폴더 config.toml의 그 플러그인 줄만 (엔진 명령 없음) · 모르는 대상·다른 종류 거절 · 사람 전용
    const T = [{ target: 'codex', kind: 'plugin', id: DK }], toml = () => fs.readFileSync(path.join(CODEX_HOME, 'config.toml'), 'utf8'), t0 = toml();
    const e1 = await setOn(T, false), t1 = toml(), u2 = await inuse(), offRows = u2.items.filter((x) => x.plugin?.key === `plugin:${DK}`).map((x) => x.enabled).join();
    const e2 = await setOn(T, true), t2 = toml(), u3 = await inuse();
    const e4 = [await setOn([{ target: 'codex', kind: 'plugin', id: 'nope@x' }], false), await setOn([{ target: 'codex', kind: 'mcp', id: 'docs' }], false), await setOn([{ target: 'nope', kind: 'plugin', id: 'x@y' }], false), await setOn(T, 'yes')];
    const e5 = [await setOn(T, false, { origin: BASE }), await setOn(T, false, { ...H, 'x-agent-id': 'P-1' }), await setOn(T, false, { ...H, 'x-acora-app': 'evil.app' })];
    log('H2c Codex 플러그인 끄기·켜기 = config.toml 그 줄만 (다른 글 그대로) · 없는 플러그인 404 · 틀린 대상 400 · 사람 전용 403', e1.status === 200 && t1.startsWith(t0.replace(/\s+$/, '')) && /\[plugins\."demo-kit@openai-curated"\]\r?\nenabled = false\r?\n$/.test(t1) && t1.includes('enabled = false  # 꺼 둠')
      && u2.plugins.find((p) => p.key === `plugin:${DK}`).enabled === false && offRows === 'false,false' && e2.status === 200 && t2 === t1.replace(/enabled = false(\r?\n)$/, 'enabled = true$1') && u3.plugins.find((p) => p.key === `plugin:${DK}`).enabled === true
      && e4.map((x) => x.status).join() === '404,400,400,400' && e5.every((x) => x.status === 403) && toml() === t2, JSON.stringify({ e1, t1, offRows, e2: e2.status, e4: e4.map((x) => [x.status, x.body.error]), e5: e5.map((x) => x.status) }).slice(0, 900));

    // H3c 둘러보기: Codex 마켓(가짜 codex) + 레지스트리 · 계정이 없는 엔진만 있으면 추천 커넥터 없음 · GitHub 출처만 추가 가능
    const br = async (q = '') => (await raw('GET', '/api/plugins/browse' + q)).body;
    await br(); const b1 = await poll(async () => { const b = await br('?limit=50'); return !b.refreshing && b.items?.some((x) => x.kind === 'plugin') && b.items.some((x) => x.key.startsWith('reg:')) && b; }, 10000);
    const bk = (k) => b1?.items.find((x) => x.key === k), fig = bk('cat:codex:figma@openai-curated');
    const c4 = [await act({ action: 'catalog-add', key: 'cat:codex:no-such@x' }), await act({ action: 'catalog-add', key: 'cat:codex:local-one@acme' }), await act({ action: 'catalog-add', key: 'cat:codex:gitlab-one@acme' }), await act({ action: 'catalog-add', key: 'cat:codex:figma@openai-curated' }, { origin: BASE }),
      await raw('POST', '/api/plugins/contents', { key: 'cat:codex:local-one@acme' }, H)];
    log('H3c 둘러보기 (Codex): 공식 마켓 먼저 · 받아 둔 것·못 받는 것 빠짐 · GitHub 아닌 출처는 추가 못 함 · 추천 커넥터 없음(계정 화면이 없는 엔진) · 틀린 추가 요청 404·422·403',
      fig?.from === 'Codex 공식' && fig.addable === true && fig.link === 'https://github.com/openai/figma-plugin' && fig.version === '2.1.0' && bk('cat:codex:sheet@acme')?.from === 'acme' && bk('cat:codex:sheet@acme').addable === true
      && bk('cat:codex:local-one@acme')?.addable === false && bk('cat:codex:gitlab-one@acme')?.addable === false && !bk('cat:codex:hidden@openai-curated') && !bk(`cat:codex:${DK}`) && !b1.items.some((x) => x.kind === 'connector') && b1.items.filter((x) => x.kind === 'plugin').length === 4
      && b1.items.filter((x) => x.key.startsWith('reg:')).length === 2 && b1.items.findIndex((x) => x.key === fig.key) < b1.items.findIndex((x) => x.key === 'cat:codex:sheet@acme') && !JSON.stringify(b1).includes('"source"')
      && c4.map((x) => x.status).join() === '404,422,422,403,422', JSON.stringify({ b1: b1?.items.map((x) => [x.key, x.from, x.addable]), c4: c4.map((x) => [x.status, x.body.error]) }).slice(0, 900));
  } else {
  // H1 사용 중 한 벌 (Q1): 엔진 쪽(가짜 claude) + Acora 것 · 연결 상태는 뒤에서 확인 (G7 대화가 남긴 마지막 결과 → 새로 확인 = control-only mcp_status, 12-02 C3)
  const u0 = await inuse('?fresh=1');
  const u1 = await poll(async () => { const u = await inuse(); return u.engines?.[0]?.checkedAt && !u.engines[0].checking ? u : null; }, 10000);
  const it = (k) => u1.items.find((x) => x.key === k), pl = (k) => u1.plugins.find((x) => x.key === k), named = (kind, name) => u1.items.filter((x) => x.kind === kind && x.name === name);
  const DK = 'demo-kit@claude-plugins-official', web = it(`mcp:claude:plugin:${DK}:demo-web`), notes = it(`mcp:claude:plugin:${DK}:demo-notes`), cal = it('mcp:claude:plugin:m-one@synced:google calendar'), old = it('mcp:acora:old-notes');
  const e0 = u0.engines?.[0], web0 = u0.items?.find((x) => x.key === `mcp:claude:plugin:${DK}:demo-web`), ACCT = 'https://claude.ai/settings/connectors', DOCS = 'https://code.claude.com/docs/en/mcp';
  log('H1 사용 중: 확인 중 → 마지막 결과 + 확인 시각', u0.ok && e0?.id === 'claude' && e0.label === 'Claude' && e0.account?.label === 'claude.ai' && e0.checking === true && !!web0
    && !!u1 && !Number.isNaN(Date.parse(u1.engines[0].checkedAt)), JSON.stringify({ e0, web0, e1: u1?.engines }).slice(0, 500));
  log('H1 커넥터 줄 = 엔진이 알려 준 그대로 (스위치 = 서버 이름 · 엔진 켜기 칸 줄, v19 U2): 계정 커넥터 = 엔진이 준 줄마다 (같은 서비스도 안 묶음)·[Claude에서 관리] = 계정 화면·설명 = 추천 목록 · 내 MCP = 안내 문서 · 못 읽은 줄만 모름 · 전에 추가한 MCP = 지우기만', it('conn:claude:gmail')?.status === 'ok' && it('conn:claude:gmail').description === '메일 찾기·읽기·초안 쓰기'
    && same(it('conn:claude:gmail').manage, { label: 'Claude', url: ACCT, title: 'claude.ai 계정에서 연결·관리' }) && it('conn:claude:higgsfield')?.status === 'failed' && it('conn:claude:higgsfield (2)')?.status === 'ok' && it('conn:claude:higgsfield (2)').name === 'Higgsfield (2)' && it('conn:claude:notion')?.status === 'auth'
    && it('mcp:claude:chrome')?.origin === 'user' && it('mcp:claude:chrome').local === true && it('mcp:claude:chrome').status === 'ok' && it('mcp:claude:chrome').manage?.url === DOCS && it('mcp:claude:chrome').manage.label === 'Claude' && it('mcp:claude:chrome').command.startsWith('npx -y chrome-devtools-mcp') && it('mcp:claude:odd-one')?.status === 'unknown' && !u1.items.some((x) => x.key === 'mcp:claude:acora')
    && u1.items.filter((x) => x.kind === 'connector').every((x) => (x.origin === 'acora' ? x.toggle === null : x.toggle?.length === 1 && x.toggle[0].kind === (x.origin === 'option' ? 'option' : 'connector')) && !('conn' in x))
    && same(it('conn:claude:gmail').toggle, [{ target: 'claude', kind: 'connector', id: 'claude.ai Gmail' }]) && it('conn:claude:gmail').on === true && same(it('opt:claude:chrome')?.toggle, [{ target: 'claude', kind: 'option', id: 'chrome' }]) && it('opt:claude:chrome').on === false /* v19 U2: 스위치 = 서버 이름(끄기 = 금지 규칙) · 엔진 켜기 칸 = 설정 값 */ && old?.origin === 'acora' && old.enabled === false && old.manage === null && same(old.remove, { action: 'mcp-remove', name: 'old-notes' }) && old.engines.join() === INSTALLED
    , JSON.stringify(u1.items.filter((x) => x.kind === 'connector').map((x) => [x.key, x.status, x.toggle, x.on])));
  log('H1 엔진 플러그인: MCP 줄 = 상태 그대로·스위치 없음(안내 문서) · 계정 소유(synced)는 계정 화면 · 설정 안 됨도 그대로 · 엔진에 든 것은 안 보임 · 꺼진 것', web?.status === 'auth' && web.url === 'https://example.com/mcp' && web.manage?.url === DOCS && web.plugin?.key === `plugin:${DK}`
    && notes?.status === 'failed' && /ENOENT/.test(notes.error) && pl(`plugin:${DK}`)?.origin === 'engine' && pl(`plugin:${DK}`).skills.join() === 'demo-summary' && pl(`plugin:${DK}`).only.hooks === 1 && pl(`plugin:${DK}`).only.commands === 1
    && pl('plugin:m-one@synced')?.origin === 'account' && pl('plugin:m-one@synced').toggle === null && !!pl('plugin:m-one@synced').manage && cal?.status === 'unknown' && cal.manage?.url === ACCT
    && !u1.plugins.some((p) => /builtin/.test(p.key)) && pl('plugin:postiz@claude-plugins-official')?.enabled === false, JSON.stringify({ web, notes, cal, pl: u1.plugins.map((p) => [p.key, p.origin, p.enabled]) }).slice(0, 900));
  // H1t 도구 칸 (12-02 C3): 확인(control-only mcp_status) 한 번에 상태+도구 → 엔진마다 '마지막 결과 파일' (DATA\engines\claude\mcp-status.json) · 줄의 도구 = 그 서버 것 그대로 · 플러그인 커넥터 설명 = 플러그인 설명
  const u1t = u1, tt = (k) => u1t?.items.find((x) => x.key === k)?.tools || [];
  const cacheF = path.join(DIR, 'engines', 'claude', 'mcp-status.json'), cache = fs.existsSync(cacheF) ? JSON.parse(fs.readFileSync(cacheF, 'utf8')) : null;
  log('H1t 마지막 결과 파일 = {at(확인 시각), servers(상태·도구)} · Acora가 넣은 서버(acora·hand·old-web) 없음 · 조회 세션 인자 = 훅 끔', cache?.at === u1.engines[0].checkedAt && cache.servers.find((x) => x.name === 'claude.ai Gmail')?.tools.length === 11
    && !cache.servers.some((x) => ['acora', 'hand', 'old-web'].includes(x.name)) && fs.readFileSync(LOG + '.cli', 'utf8').includes('disableAllHooks'), JSON.stringify(cache).slice(0, 600));
  log('H1t 커넥터 도구 = 엔진이 알려 준 이름 그대로 (그 서버 것만) · 설명 있으면 같이 · 도구 없는 줄은 빈 칸 · 플러그인 커넥터 줄 설명 = 그 플러그인 설명',
    tt('conn:claude:gmail').length === 11 && same(tt('conn:claude:gmail')[0], { name: 'search_threads', description: 'search_threads 설명' }) && tt('conn:claude:gmail')[1].description === '' && tt('mcp:claude:chrome').map((x) => x.name).join() === 'click,navigate'
    && tt(`mcp:claude:plugin:${DK}:demo-web`).length === 0 && tt('conn:claude:higgsfield (2)').length === 0 && tt('conn:claude:notion').length === 0 && tt('mcp:acora:old-web').length === 0
    && u1t.items.find((x) => x.key === `mcp:claude:plugin:${DK}:demo-web`)?.description === pl(`plugin:${DK}`).description && !!pl(`plugin:${DK}`).description, JSON.stringify(u1t?.items.filter((x) => x.kind === 'connector').map((x) => [x.key, x.tools.length, x.description])).slice(0, 900));
  const sk = (name) => named('skill', name);
  log('H1 스킬: 개인 제작·계정·플러그인 · Acora 것과 이름만 같으면 따로 · Acora 것은 설치된 엔진 라벨', sk('리뷰분석')[0]?.origin === 'personal' && sk('리뷰분석')[0].toggle === null && sk('리뷰분석')[0].manage === null && sk('pdf')[0]?.origin === 'account' && !!sk('pdf')[0].manage
    && sk('demo-summary')[0]?.plugin?.key === `plugin:${DK}` && sk('one').length === 2 && sk('one').some((x) => x.key === 'skill:acora:one' && x.engines.join() === INSTALLED && x.plugin?.key === 'plugin:acora:m-one')
    && pl('plugin:acora:m-one')?.origin === 'acora' && pl('plugin:acora:m-one').toggle[0].target === 'acora' && pl('plugin:acora:m-one').remove?.action === 'plugin-remove', JSON.stringify(u1.items.filter((x) => x.kind === 'skill').map((x) => [x.key.slice(0, 30), x.origin, x.name])));

  // H2 켜고 끄기 = 원본에: 엔진 것은 엔진 명령 (-s user --json), 계정 소유·모르는 대상 거절, 사람 전용
  const T = [{ target: 'claude', kind: 'plugin', id: DK }];
  const e1 = await setOn(T, false), u2 = await inuse(), call = cliLog().find((a) => a[1] === 'disable');
  const offRows = u2.items.filter((x) => x.plugin?.key === `plugin:${DK}`).map((x) => x.enabled).join();
  const e2 = await setOn(T, true), u3 = await inuse();
  const e3 = await setOn([{ target: 'claude', kind: 'plugin', id: 'm-one@synced' }], false);
  const e4 = [await setOn([{ target: 'nope', kind: 'plugin', id: 'x@y' }], false), await setOn([{ target: 'claude', kind: 'mcp', id: 'chrome' }], false), await setOn(T, 'yes'), await setOn([], false), await setOn([{ target: 'acora', kind: 'skill', id: 'one' }], false)];
  const e5 = [await setOn(T, false, { origin: BASE }), await setOn(T, false, { ...H, 'x-agent-id': 'P-1' }), await setOn(T, false, { ...H, 'x-acora-app': 'evil.app' })];
  log('H2 엔진 플러그인 끄기·켜기 = 엔진 명령 (-s user) · 계정 소유 409 · 틀린 대상 400 · 사람 전용 403', e1.status === 200 && call?.join(' ') === `plugin disable ${DK} --json -s user` && u2.plugins.find((p) => p.key === `plugin:${DK}`).enabled === false && offRows === 'false,false,false'
    && e2.status === 200 && u3.plugins.find((p) => p.key === `plugin:${DK}`).enabled === true && e3.status === 409 && e3.body.error === 'ACCOUNT_OWNED' && e4.every((x) => x.status === 400) && e5.every((x) => x.status === 403)
    && rd(path.join(DIR, 'fake-claude-state.json'))[DK] === true, JSON.stringify({ e1, call, offRows, e2: e2.status, e3, e4: e4.map((x) => x.status), e5: e5.map((x) => x.status) }));

    // H3 둘러보기 (Q2): 엔진 마켓(가짜 claude) + 레지스트리(가짜 서버 두 쪽) + 추천 커넥터 · 이미 쓰는 것 빠짐 · 순서·거르기·개수
    const br = async (q = '') => (await raw('GET', '/api/plugins/browse' + q)).body;
    await br();
    const b1 = await poll(async () => { const b = await br('?limit=50'); return !b.refreshing && b.items?.some((x) => x.kind === 'plugin') && b.items.some((x) => x.kind === 'mcp') ? b : null; }, 10000);
    const bk = (k) => b1.items.find((x) => x.key === k), ofKind = (b, k) => b.items.filter((x) => x.kind === k).map((x) => x.name).join();
    const sup = bk('cat:claude:superpowers@claude-plugins-official'), slack = bk('cur:slack'), ctx = bk('reg:io.github.acme/context-docs');
    log('H3 엔진 마켓: 공식 먼저·많이 받은 순 · 받아 둔 것·같은 플러그인 겹침 빠짐 · GitHub 아닌 출처는 추가 못 함 · 설치 수는 안 보냄', b1.ok && b1.items.filter((x) => x.key.startsWith('cat:claude:')).map((x) => x.name).join() === 'superpowers,code-review,xcode,42crunch-api-security-testing,oberskills,docs-guide,design,elsewhere'
      && sup?.from === 'Claude 공식' && sup.addable === true && sup.link === 'https://github.com/obra/superpowers' && bk('cat:claude:oberskills@rtd')?.from === 'rtd' && bk('cat:claude:design@anthropic-plugin-directory')?.version === '1.2.0'
      && bk('cat:claude:xcode@claude-plugins-official')?.addable === false && bk('cat:claude:elsewhere@anthropic-plugin-directory')?.addable === false && !JSON.stringify(b1).includes('installs') && !JSON.stringify(b1).includes('"source"'), JSON.stringify(b1.items?.filter((x) => x.kind === 'plugin')).slice(0, 700));
    log('H3 레지스트리: https·키 없이 쓰는 최신 서버만 (두 쪽) · 알려 주기만 (Acora에 못 넣음, 저장소 링크) · 추천 커넥터: 연결된 것 빠짐 + 엔진 계정 연결 주소', ofKind(b1, 'mcp') === 'Context Docs,events sse!' && ctx?.addable === false && !('mcp' in ctx) && ctx.url === 'https://ctx.example.com/mcp' && ctx.from === '공식 레지스트리' && ctx.link === 'https://github.com/acme/context-docs'
      && bk('reg:com.example/events sse!')?.addable === false && bk('reg:com.example/events sse!').link === '' && regHits.join() === ',p2'
      && slack?.connect?.length === 1 && slack.connect[0].label === 'claude.ai' && slack.connect[0].url === 'https://claude.ai/settings/connectors' && !bk('cur:gmail') && !bk('cur:notion') && b1.items.filter((x) => x.kind === 'connector').length === 18, JSON.stringify({ m: b1.items.filter((x) => x.kind === 'mcp'), slack, regHits }).slice(0, 700));
    const b3 = await br('?limit=3'), bc = await br('?kind=connector&limit=50'), bs = await br('?kind=skill&limit=50'), bq = await br('?q=DESIGN&limit=50');
    log('H3 개수·번갈아 섞기·종류·찾기', b1.total === b1.items.length && b1.total === 28 + NX && b3.items.length === 3 && b3.total === 28 + NX && b3.items.map((x) => x.kind).join() === 'plugin,connector,mcp'
      && bc.total === 20 && !bc.items.some((x) => x.kind === 'plugin') && bs.total === 8 + NX && bs.items.every((x) => x.kind === 'plugin') && bq.items.map((x) => x.key).join() === 'cat:claude:design@anthropic-plugin-directory', JSON.stringify({ t: b1.total, b3: b3.items.map((x) => x.key), bc: bc.total, bs: bs.total, bq: bq.items.map((x) => x.key) }));

    // H4 추가: 레지스트리 서버는 Acora에 못 넣음 (mcp-add 없음 → 목록·mcp.json 그대로) · 플러그인 추가 요청 검사 (받기는 GitHub만, 시험에서는 바깥으로 안 나감)
    const a1 = await act({ action: 'mcp-add', name: 'context-docs', url: ctx.url, transport: 'http' });
    const b2 = await br('?limit=50');
    const c4 = [await act({ action: 'catalog-add', key: 'nope' }), await act({ action: 'catalog-add', key: 'cat:claude:no-such@x' }), await act({ action: 'catalog-add', key: 'cat:nope:x@y' }), await act({ action: 'catalog-add', key: 'cat:claude:xcode@claude-plugins-official' }),
      await act({ action: 'catalog-add', key: 'cat:claude:elsewhere@anthropic-plugin-directory' }), await act({ action: 'catalog-add', key: 'cat:claude:superpowers@claude-plugins-official' }, { origin: BASE }), await act({ action: 'catalog-add', key: 'cat:claude:superpowers@claude-plugins-official' }, { ...H, 'x-agent-id': 'P-1' })];
    log('H4 레지스트리 서버는 Acora에 못 넣음 (400, 둘러보기·mcp.json 그대로) · 플러그인 추가: 틀린 key 400·없는 항목 404·GitHub 아님 422·사람 전용 403', a1.status === 400 && a1.body.error === 'INVALID_ACTION' && b2.items.some((x) => x.key === ctx.key) && b2.total === 28 + NX && !rd(path.join(CAPS, 'mcp.json')).servers['context-docs']
      && c4.map((x) => x.status).join() === '400,404,404,422,422,403,403', JSON.stringify({ a1, c4: c4.map((x) => [x.status, x.body.error]) }));
    // H5 자세히 보기: 둘러보기 플러그인 안에 든 것 받기 = 사람 전용·GitHub 출처만 (시험에서는 바깥으로 안 나감. 받은 뒤 흐름은 caps_engine K22)
    const cont = (key, headers = H) => raw('POST', '/api/plugins/contents', { key }, headers);
    const c5 = [await cont('nope'), await cont('cat:claude:no-such@x'), await cont('cat:claude:xcode@claude-plugins-official'), await cont('cat:claude:superpowers@claude-plugins-official', { origin: BASE }), await cont('cat:claude:superpowers@claude-plugins-official', { ...H, 'x-acora-app': 'evil.app' })];
    log('H5 안에 든 것 받기: 틀린 key 400·없는 항목 404·GitHub 아님 422·사람 전용 403', c5.map((x) => x.status).join() === '400,404,422,403,403', JSON.stringify(c5.map((x) => [x.status, x.body.error])));
  }
  if (INSTALLED === 'claude,codex') {
    // H7 두 엔진이 같이 깔림 (R5): 한 벌에 엔진마다 라벨 · 다른 모델에서도 쓰기 = Claude 개인 제작 스킬을 Codex 대화에서도 (사본 없음: links.json에 원본 자리만 → Codex 세션의 스킬 묶음에 원본에서 읽어 같이)
    const VC = engineView(LOG, 'codex'), u = await poll(async () => { const x = await inuse(); return x.engines?.every((e) => e.checkedAt && !e.checking) ? x : null; }, 10000), find = (n, eng) => u?.items.find((x) => x.kind === 'skill' && x.name === n && x.engines.join() === eng);
    const rv = find('리뷰분석', 'claude'), cn = find('codex-notes', 'codex');
    log('H7 두 엔진 한 벌: 엔진 둘(라벨·계정) · 엔진마다 자기 항목 · Acora 것은 두 엔진 라벨 · 개인 제작 스킬에 link (그 스킬이 없는 엔진) · 계정·플러그인 스킬에는 없음', u?.engines.map((e) => `${e.id}:${e.label}:${e.account?.label || ''}`).join() === 'claude:Claude:claude.ai,codex:Codex:'
      && same(rv?.link, { path: rv?.path, engines: [{ id: 'codex', on: false }] }) && same(cn?.link?.engines, [{ id: 'claude', on: false }]) && u.items.find((x) => x.name === 'pdf' && x.origin === 'account')?.link === null && u.items.filter((x) => x.origin === 'plugin' || x.origin === 'acora').every((x) => x.link === null)
      && !!u.items.find((x) => x.key === 'mcp:codex:docs') && !!u.items.find((x) => x.key === 'mcp:claude:chrome') && u.items.find((x) => x.key === 'skill:acora:one')?.engines.join() === 'claude,codex', JSON.stringify({ e: u?.engines, rv: rv?.link, cn: cn?.link }).slice(0, 600));
    const link = (b, headers = H) => act({ action: 'skill-link', ...b }, headers), codexChat = async (text) => {
      const c = (await raw('POST', '/api/convs', { as: '@나', engine: 'codex' }, H)).body.conv; await raw('POST', `/api/convs/${c.id}/messages`, { as: '@나', text });
      await poll(async () => (await raw('GET', `/api/convs/${c.id}/messages?${Q}`)).body.messages?.some((m) => m.authorType === 'agent')); return VC.last();
    };
    const has = (s, n) => (s?.skillDirs || []).some((d) => fs.existsSync(path.join(d, n, 'SKILL.md')));
    const s0 = await codexChat('가리키기 전'), l1 = await link({ path: rv.path, engine: 'codex', on: true }), u2 = await inuse(), rv2 = u2.items.find((x) => x.key === rv.key), lj = rd(path.join(CAPS, 'links.json'));
    const s1 = await codexChat('가리킨 뒤'), sC = await chat('Claude 대화');
    const bad = [await link({ path: rv.path, engine: 'claude', on: true }), await link({ path: path.join(DIR, 'nowhere'), engine: 'codex', on: true }), await link({ path: rv.path, engine: 'codex', on: 'yes' }), await link({ path: rv.path, engine: 'codex', on: true }, { origin: BASE }), await link({ path: rv.path, engine: 'codex', on: true }, { ...H, 'x-agent-id': 'P-1' })];
    const l2 = await link({ path: rv.path, engine: 'codex', on: false }), s2 = await codexChat('푼 뒤'), u3 = await inuse();
    log('H7 다른 모델에서도 쓰기: links.json에 원본 자리만 · 줄에 linked · Codex 대화의 스킬 묶음에 그 스킬 (Claude 대화 묶음에는 안 넣음: 원래 있음) · 풀면 빠짐 · 원래 있는 엔진·모르는 폴더·틀린 값 400 · 사람 전용 403',
      !has(s0, '리뷰분석') && l1.status === 200 && same(rv2.linked, ['codex']) && rv2.link.engines[0].on === true && same(lj.items, [{ kind: 'skill', path: rv.path, engines: ['codex'] }]) && !fs.existsSync(path.join(CAPS, 'skills', '리뷰분석'))
      && s1.engine === 'codex' && has(s1, '리뷰분석') && has(s1, 'one') && !has(sC, '리뷰분석') && bad.map((x) => x.status).join() === '400,400,400,403,403' && l2.status === 200 && !has(s2, '리뷰분석') && u3.items.find((x) => x.key === rv.key).linked.length === 0 && rd(path.join(CAPS, 'links.json')).items.length === 0,
      JSON.stringify({ l1: l1.status, linked: rv2?.linked, lj, s1: s1?.skillDirs, bad: bad.map((x) => [x.status, x.body.error]), l2: l2.status }).slice(0, 900));
  } else {
    const u = await inuse();
    log('H7 엔진이 하나면 "다른 모델에서도 쓰기" 없음 · 요청해도 400', u.items.every((x) => x.link === null && x.linked.length === 0) && (await act({ action: 'skill-link', path: u.items.find((x) => x.path)?.path || DIR, engine: EID === 'claude' ? 'codex' : 'claude', on: true })).status === 400);
  }
  {
    // H6 전에 추가한 MCP가 든 플러그인을 지우면 남은 MCP도 같이 빠짐 (사용 중 줄에서도)
    const rmOld = await act({ action: 'plugin-remove', name: 'old-kit' }), u6 = await inuse();
    log('H6 전에 추가한 MCP가 든 플러그인 지우기 → 그 MCP도 빠짐 · 커넥터 줄에 Acora 것 없음', rmOld.status === 200 && Object.keys(rd(path.join(CAPS, 'mcp.json')).servers).length === 0 && !u6.items.some((x) => x.kind === 'connector' && x.origin === 'acora'), JSON.stringify(rmOld));
  }

  // G9 일반 서버 모드
  await stop();
  await start(baseEnv); // ACORA_UI_SECRET 없음
  const dsk = await setOn(A('plugin', 'm-one'), false, { origin: BASE }), dpv = await preview(DEMO, { origin: BASE }), lst = await list();
  log('G9 일반 서버 모드: 바꾸기·불러오기 403 DESKTOP_ONLY · 읽기는 됨', dsk.status === 403 && dsk.body.error === 'DESKTOP_ONLY' && dpv.status === 403 && lst.plugins.length === 1, JSON.stringify({ dsk, dpv }));
} catch (e) {
  console.log('중단', e?.stack || e); results.push(false);
} finally {
  await stop(); regSrv.close();
}
const pass = results.filter(Boolean).length;
if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
console.log(`\n${pass}/${results.length} 통과`);
process.exit(pass === results.length ? 0 : 1);
