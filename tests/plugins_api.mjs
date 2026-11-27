// 플러그인 화면 서버 시험 (server/plugins.mjs). 진짜 claude는 부르지 않음: 가짜 CLI(tests/fake-claude.mjs → fake-claude-cli.mjs), 상태는 임시 JSON 파일
//   서버 env: CLAUDE_BIN=<node.exe> + ACORA_TEST_CLAUDE_ARGS=["tests/fake-claude.mjs"], FAKE_CLAUDE_PLUGINS(상태)·FAKE_CLAUDE_PLUGINS_LOG(실행 기록)·FAKE_CLAUDE_DELAY_MS, CLAUDE_CONFIG_DIR(가짜 개인 스킬), 화면 비밀값
// G1 목록 해석: 플러그인(켜짐·꺼짐·claude.ai 동기화·MCP)·마켓·MCP(설정·claude.ai·플러그인, 상태)·개인 스킬 · 10초 기억(다시 안 부름)
// G2 켜기·끄기가 목록에 바로 반영 · 활동 기록
// G3 설치: 설치 가능 목록(찾기·깔린 것 뺌) → 설치 → 목록 · 형식 틀림 400(CLI 안 부름) · 없는 플러그인 502 한 줄 이유 · 제거
// G4 마켓 추가 검사: 셸 글자·내 PC 경로·사설 주소·http·옵션 흉내 거부(CLI 안 부름) · owner/repo·https git 주소 추가 · 제거
// G5 MCP 추가 검사: http·localhost·사설 IP·IPv6 루프백·셸 글자·계정 붙은 주소·이름·방식 거부 · https 추가(sse) · 제거
// G6 경계: 머리 없음·비밀값 틀림·AI 도구 머리·앱 머리(X-Acora-App, GET 포함) 모두 403, CLI 안 부름
// G7 대기열: 동시에 보낸 바꾸기 3개가 하나씩 실행 (실행 시간 겹치지 않음) · 도는 동안 busy
// G8 일반 서버 모드(비밀값 없음): 바꾸기 403 DESKTOP_ONLY (서버를 끄고 같은 포트로 다시 띄움, 동시에 1개)
// 사용: node tests/plugins_api.mjs   (PORT=4315 기본, TEST_DIR로 임시 폴더 지정)
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-plugins-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, 'store.json'), JSON.stringify({ version: 1, people: [{ handle: '@나', name: '나' }] }));
const STATE = path.join(DIR, 'fake-plugins.json'), LOG = path.join(DIR, 'fake-plugins-log.txt'), CFG = path.join(DIR, 'claude-config');
fs.mkdirSync(path.join(CFG, 'skills', 'my-skill'), { recursive: true });
fs.writeFileSync(path.join(CFG, 'skills', 'my-skill', 'SKILL.md'), '---\nname: my-skill\ndescription: 내 스킬 설명\n---\n본문');
const UI_SECRET = 'ui-' + Math.random().toString(36).slice(2) + Date.now().toString(36);

const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${ok ? '' : detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const baseEnv = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0', WORKFLOW_AGENT_MOCK: '1',
  CLAUDE_BIN: process.execPath, ACORA_TEST_CLAUDE_ARGS: JSON.stringify([path.join(ROOT, 'tests', 'fake-claude.mjs')]),
  FAKE_CLAUDE_PLUGINS: STATE, FAKE_CLAUDE_PLUGINS_LOG: LOG, FAKE_CLAUDE_DELAY_MS: '300', CLAUDE_CONFIG_DIR: CFG };
let srvLog = '', srv = null;
const start = async (env) => {
  srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
  srv.stderr.on('data', (d) => { srvLog += d; });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/canvases')).ok) return; } catch {} await sleep(250); }
};
const stop = async () => { if (!srv) return; try { execSync(`taskkill /pid ${srv.pid} /T /F`, { stdio: 'ignore' }); } catch {} srv = null; await sleep(500); };
const raw = async (method, p, body, headers = {}) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { text: t }; } return { status: r.status, body: j }; };
const H = { origin: BASE, 'x-acora-ui': UI_SECRET }; // 사람 (바탕화면 앱 화면)
const act = (body, headers = H) => raw('POST', '/api/plugins/action', body, headers);
const list = async (refresh = true) => (await raw('GET', `/api/plugins${refresh ? '?refresh=1' : ''}`)).body;
const calls = () => { try { return fs.readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
const isRead = (c) => c.argv.includes('list');
const writes = () => calls().filter((c) => !isRead(c));

try {
  await start({ ...baseEnv, ACORA_UI_SECRET: UI_SECRET });

  // G1 목록
  const g = await list(false);
  const pl = g.plugins?.items || [], mk = g.marketplaces?.items || [], mc = g.mcp?.items || [], sk = g.skills?.items || [];
  const alpha = pl.find((p) => p.id === 'alpha@acme'), beta = pl.find((p) => p.id === 'beta@acme'), gamma = pl.find((p) => p.id === 'gamma@synced');
  const docs = mc.find((m) => m.name === 'docs'), gmail = mc.find((m) => m.name === 'claude.ai Gmail'), pmcp = mc.find((m) => m.name === 'plugin:alpha:alpha');
  const n0 = calls().length; await list(false); const n1 = calls().length;
  log('G1 목록 해석·기억', g.ok && alpha?.enabled === true && alpha.name === 'alpha' && alpha.marketplace === 'acme' && alpha.version === '1.0.0' && alpha.mcpServers.join() === 'alpha'
    && beta?.enabled === false && gamma?.synced === true && mk.length === 1 && mk[0].name === 'acme' && mk[0].target === 'acme/plugins'
    && docs?.source === 'config' && docs.removable && docs.status === 'ok' && docs.transport === 'http' && gmail?.source === 'claudeai' && !gmail.removable
    && pmcp?.source === 'plugin' && pmcp.status === 'auth' && !pmcp.removable && sk.some((s) => s.name === 'my-skill' && s.description === '내 스킬 설명') && n0 > 0 && n1 === n0,
  JSON.stringify({ g, n0, n1 }).slice(0, 1500));

  // G2 켜기·끄기
  const e1 = await act({ action: 'plugin-enable', id: 'beta@acme' });
  const afterE = await list(false); // 바꾸면 기억을 비우므로 refresh 없이도 새 목록
  const d1 = await act({ action: 'plugin-disable', id: 'alpha@acme' });
  const afterD = await list(false);
  const acts1 = (await raw('GET', '/api/plugins/activity')).body.items || [];
  log('G2 켜기·끄기 반영·활동 기록', e1.status === 200 && afterE.plugins.items.find((p) => p.id === 'beta@acme')?.enabled === true
    && d1.status === 200 && afterD.plugins.items.find((p) => p.id === 'alpha@acme')?.enabled === false
    && acts1[0]?.action === 'plugin-disable' && acts1[0].target === 'alpha@acme' && acts1[0].ok === true && acts1.some((x) => x.action === 'plugin-enable'),
  JSON.stringify({ e1, d1, acts1 }).slice(0, 800));

  // G3 설치
  const av = (await raw('GET', '/api/plugins/available?q=del')).body.items || [];
  const avAll = (await raw('GET', '/api/plugins/available')).body.items || [];
  const w0 = writes().length;
  const bad = await act({ action: 'plugin-install', id: 'delta' });
  const bad2 = await act({ action: 'plugin-install', id: 'delta@acme;calc' });
  const w1 = writes().length;
  const i1 = await act({ action: 'plugin-install', id: 'delta@acme' });
  const afterI = await list(false);
  const miss = await act({ action: 'plugin-install', id: 'zzz@acme' });
  const un = await act({ action: 'plugin-uninstall', id: 'delta@acme', scope: 'user' });
  const afterU = await list(false);
  const acts2 = (await raw('GET', '/api/plugins/activity')).body.items || [];
  const instCall = writes().find((c) => c.argv.includes('install'));
  log('G3 설치 목록·설치·검사·실패 이유·제거', av.length === 1 && av[0].id === 'delta@acme' && !avAll.some((x) => x.id === 'alpha@acme') && avAll[0]?.id === 'delta@acme'
    && bad.status === 400 && bad.body.error === 'INVALID_PLUGIN' && bad2.status === 400 && w1 === w0
    && i1.status === 200 && afterI.plugins.items.some((p) => p.id === 'delta@acme') && JSON.stringify(instCall?.argv) === '["plugin","install","delta@acme","-s","user"]'
    && miss.status === 502 && miss.body.error === 'CLI_FAILED' && /not found/.test(miss.body.reason || '') && !/\n/.test(miss.body.reason || '')
    && un.status === 200 && !afterU.plugins.items.some((p) => p.id === 'delta@acme') && acts2.some((x) => x.action === 'plugin-install' && x.target === 'zzz@acme' && x.ok === false),
  JSON.stringify({ av, bad, bad2, w0, w1, i1, miss, un, instCall }).slice(0, 1200));

  // G4 마켓 추가 검사
  const BAD_SRC = ['acme/x;calc', 'acme/x && calc', '$(calc)/x', 'acme/`calc`', './local', '..\\x', 'C:\\Users\\me\\market', '/etc/x', 'file:///C:/x', '\\\\server\\share',
    'http://github.com/a/b', 'https://localhost/a/b', 'https://127.0.0.1/a/b', 'https://192.168.0.10/a/b', 'https://[::1]/a/b', 'https://user:pw@github.com/a/b', 'https://github.com/a/b?x=1',
    '-x/y', '--sparse', 'a/..', 'onlyname', '', 'git@github.com:a/b.git'];
  const w2 = writes().length;
  const bads = [];
  for (const s of BAD_SRC) { const r = await act({ action: 'marketplace-add', source: s }); if (!(r.status === 400 && r.body.error === 'INVALID_SOURCE')) bads.push([s, r.status, r.body.error]); }
  const badRm = await act({ action: 'marketplace-remove', name: '../x' });
  const w3 = writes().length;
  const m1 = await act({ action: 'marketplace-add', source: 'newco/market' });
  const m2 = await act({ action: 'marketplace-add', source: 'https://github.com/foo/bar.git' });
  const afterM = await list(false);
  const mr = await act({ action: 'marketplace-remove', name: 'bar' });
  const afterMr = await list(false);
  log('G4 마켓 추가 검사·추가·제거', bads.length === 0 && badRm.status === 400 && w3 === w2 && m1.status === 200 && m2.status === 200
    && afterM.marketplaces.items.some((m) => m.name === 'market' && m.target === 'newco/market') && afterM.marketplaces.items.some((m) => m.name === 'bar' && m.target === 'https://github.com/foo/bar.git')
    && mr.status === 200 && !afterMr.marketplaces.items.some((m) => m.name === 'bar'),
  JSON.stringify({ bads, badRm, w2, w3, m1, m2, mr }).slice(0, 1200));

  // G5 MCP 추가 검사
  const BAD_URL = ['http://mcp.example.com/mcp', 'https://localhost/mcp', 'https://127.0.0.1/mcp', 'https://10.0.0.5/mcp', 'https://172.16.1.1/mcp', 'https://192.168.1.1/mcp', 'https://[::1]/mcp',
    'https://169.254.169.254/latest', 'https://printer.local/mcp', 'https://a.example.com/x;rm', 'https://a.example.com/x y', 'https://u:p@a.example.com/mcp', 'file:///C:/x', 'C:\\x\\server.js', 'node server.js', ''];
  const w4 = writes().length;
  const badU = [];
  for (const u of BAD_URL) { const r = await act({ action: 'mcp-add', name: 'svc', url: u, transport: 'http' }); if (!(r.status === 400 && r.body.error === 'INVALID_URL')) badU.push([u, r.status, r.body.error]); }
  const badN = await act({ action: 'mcp-add', name: 'a b', url: 'https://mcp.example.com/mcp' });
  const badN2 = await act({ action: 'mcp-add', name: '-e', url: 'https://mcp.example.com/mcp' });
  const badT = await act({ action: 'mcp-add', name: 'svc', url: 'https://mcp.example.com/mcp', transport: 'stdio' });
  const badR = await act({ action: 'mcp-remove', name: 'claude.ai Gmail' });
  const w5 = writes().length;
  const a1 = await act({ action: 'mcp-add', name: 'svc', url: 'https://mcp.example.com/mcp', transport: 'sse' });
  const afterA = await list(false);
  const svc = afterA.mcp.items.find((m) => m.name === 'svc');
  const addCall = writes().find((c) => c.argv.includes('add') && c.argv[0] === 'mcp');
  const r1 = await act({ action: 'mcp-remove', name: 'svc' });
  const afterR = await list(false);
  log('G5 MCP 추가 검사·추가·제거', badU.length === 0 && badN.status === 400 && badN2.status === 400 && badT.status === 400 && badT.body.error === 'INVALID_TRANSPORT' && badR.status === 400 && w5 === w4
    && a1.status === 200 && svc?.transport === 'sse' && svc.removable && JSON.stringify(addCall?.argv) === '["mcp","add","--transport","sse","-s","user","svc","https://mcp.example.com/mcp"]'
    && r1.status === 200 && !afterR.mcp.items.some((m) => m.name === 'svc'),
  JSON.stringify({ badU, badN, badT, badR, w4, w5, a1, svc, addCall, r1 }).slice(0, 1200));

  // G6 경계
  const w6 = writes().length;
  const body = { action: 'plugin-disable', id: 'beta@acme' };
  const b1 = await act(body, {}); // 머리 없음 (Origin 없음)
  const b2 = await act(body, { origin: BASE }); // 비밀값 없음
  const b3 = await act(body, { origin: BASE, 'x-acora-ui': 'wrong' });
  const b4 = await act(body, { ...H, 'x-agent-id': 'P-1' }); // AI 도구
  const b5 = await act(body, { ...H, 'x-origin-id': 'app-tools' });
  const b6 = await act(body, { ...H, 'x-acora-app': 'evil.app' }); // 앱 요청: 비밀값이 맞아도 거절
  const b7 = await raw('GET', '/api/plugins', undefined, { 'x-acora-app': 'evil.app' });
  const b8 = await raw('POST', '/api/plugins/action', body, { ...H, 'content-type': 'text/plain' });
  const w7 = writes().length;
  log('G6 사람·바탕화면 경계 (앱·AI 거절)', b1.status === 403 && b2.status === 403 && b3.status === 403 && b4.status === 403 && b5.status === 403
    && b6.status === 403 && b6.body.error === 'APP_FORBIDDEN' && b7.status === 403 && b7.body.error === 'APP_FORBIDDEN' && b8.status === 415 && w7 === w6,
  JSON.stringify({ b1, b2, b3, b4, b5, b6, b7, b8, w6, w7 }));

  // G7 대기열
  const w8 = writes().length;
  const ps = [act({ action: 'plugin-enable', id: 'alpha@acme' }), act({ action: 'plugin-disable', id: 'beta@acme' }), act({ action: 'plugin-install', id: 'epsilon@acme' })]; // 대상이 달라 도착 순서와 상관없이 결과가 같음
  await sleep(150);
  const busyNow = (await raw('GET', '/api/plugins/activity')).body.busy; // 도는 중 (대기열 수)
  const rs = await Promise.all(ps);
  const q = writes().slice(w8).sort((a, b) => a.start - b.start);
  const serial = q.length === 3 && q.every((c, i) => i === 0 || c.start >= q[i - 1].end);
  const fin = await list(false);
  log('G7 바꾸기 대기열 (한 번에 하나)', rs.every((r) => r.status === 200) && serial && busyNow >= 1
    && fin.plugins.items.find((p) => p.id === 'alpha@acme')?.enabled === true && fin.plugins.items.find((p) => p.id === 'beta@acme')?.enabled === false && fin.plugins.items.some((p) => p.id === 'epsilon@acme'),
  JSON.stringify({ rs: rs.map((r) => r.status), q, busyNow }));

  // G8 일반 서버 모드: 바꾸기는 바탕화면 앱만
  await stop();
  await start(baseEnv); // ACORA_UI_SECRET 없음
  const w9 = writes().length;
  const dsk = await act(body, { origin: BASE });
  const lst = await list(false);
  log('G8 일반 서버 모드 바꾸기 403 DESKTOP_ONLY · 읽기는 됨', dsk.status === 403 && dsk.body.error === 'DESKTOP_ONLY' && writes().length === w9 && Array.isArray(lst.plugins?.items),
    JSON.stringify({ dsk, w9 }));
} catch (e) {
  console.log('중단', e?.stack || e); results.push(false);
} finally {
  await stop();
}
const pass = results.filter(Boolean).length;
if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
console.log(`\n${pass}/${results.length} 통과`);
process.exit(pass === results.length ? 0 : 1);
