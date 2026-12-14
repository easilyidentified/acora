// 바탕화면 앱(Electron) 시험: node tests/desktop_smoke.mjs
// 진짜 claude·codex는 부르지 않음 — 가짜 CLI(.cmd, tests/desktop_fakes.mjs)가 버전·로그인 상태(상태 파일)만 흉내
// 엔진 줄 (S2·C2): 첫 실행 창·설정 'AI 엔진'의 줄 상태 + 시작 조건 4상태(Claude만·Codex만·둘 다·없음, 두 번씩)
// 설치본 시험: ACORA_EXE=<설치 폴더>\Acora.exe 이면 electron . 대신 그 exe를 띄움
// 규칙: 남은 메모리 1500MB 초과일 때만 Electron 시작, 900MB 미만이면 즉시 중단. Electron 1개씩, 포트 4316, CDP 9339 (DESKTOP_PORT·DESKTOP_CDP로 바꿈), 임시 폴더
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { artifactCsp } from '../shared/blockcsp.mjs';
import { makeFakes } from './desktop_fakes.mjs';
import { reduceMotionOn } from './reduce-motion.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const ELECTRON = require('electron'); // electron.exe 경로
const PORT = +(process.env.DESKTOP_PORT || 4316), CDP = +(process.env.DESKTOP_CDP || 9339), BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freeMB = () => +execFileSync('powershell', ['-NoProfile', '-Command', '[int]((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1024)']).toString().trim();
const mine = new Set();
const killTree = (pid) => { try { execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' }); } catch {} };
const killOne = (pid) => { try { execFileSync('taskkill', ['/PID', String(pid), '/F'], { stdio: 'ignore' }); } catch {} };
const killAll = () => { for (const c of mine) killTree(c.pid); mine.clear(); };
const guard = setInterval(() => { const m = freeMB(); if (m < 900) { console.error(`남은 메모리 ${m}MB < 900MB → 중단`); killAll(); process.exit(2); } }, 5000);
guard.unref();

let pass = 0, total = 0;
const T0 = Date.now();
const ok = (cond, name, extra = '') => { total++; if (cond) pass++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : ' ' + extra} (${((Date.now() - T0) / 1000).toFixed(0)}s)`); };

// 임시 집: 진짜 claude를 못 찾게 PATH·USERPROFILE·APPDATA를 바꿈
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'acora-desktop-'));
const OPEN_LOG = path.join(TMP, 'opened.txt'); // 아티팩트 '기본 앱에서 보기'가 연 주소 (시험 = 바깥 브라우저를 띄우지 않음, desktop/main.cjs ACORA_TEST_OPEN_LOG)
const HOME = path.join(TMP, 'home'); fs.mkdirSync(path.join(HOME, 'AppData', 'Roaming'), { recursive: true }); fs.mkdirSync(path.join(HOME, 'AppData', 'Local'), { recursive: true });
const DATA = path.join(TMP, 'data');
const fk = makeFakes(path.join(TMP, 'fakes')); // 가짜 claude.cmd · codex.cmd + 상태 파일
const FAKE = fk.claude, NONE = path.join(TMP, 'none', 'x.exe');
const KEY = 'sk-ant-test-' + 'Q'.repeat(24);
// 가짜 설치 프로그램: PLAN 파일의 첫 낱말대로 동작 (lock=파일 잠김 실패, ok=성공 후 claude.cmd 설치, hang=끝나지 않음). RUNS 파일에 start/end 기록
const PLAN = path.join(TMP, 'install-plan.txt'), RUNS = path.join(TMP, 'install-runs.txt'), HANG_PID = path.join(TMP, 'hang.pid');
const INST_BIN = path.join(TMP, 'inst', 'claude.cmd');
const FAKE_INST_JS = path.join(TMP, 'fake-install.mjs'), FAKE_INST = path.join(TMP, 'fake-install.cmd');
fs.writeFileSync(FAKE_INST_JS, `import fs from 'node:fs'; import path from 'node:path';
const e = process.env, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const plan = fs.readFileSync(e.FAKE_INSTALL_PLAN, 'utf8').trim().split(/\\s+/).filter(Boolean);
const step = plan.shift() || 'ok'; fs.writeFileSync(e.FAKE_INSTALL_PLAN, plan.join(' '));
fs.appendFileSync(e.FAKE_INSTALL_RUNS, 'start ' + step + '\\n');
const dl = path.join(e.USERPROFILE, '.claude', 'downloads'); fs.mkdirSync(dl, { recursive: true });
const bin = path.join(dl, 'claude-9.9.9-win32-x64.exe'); fs.writeFileSync(bin, 'x');
if (step === 'hang') { fs.writeFileSync(e.FAKE_HANG_PID, String(process.pid)); setInterval(() => {}, 1000); }
else if (step === 'lock') { await sleep(800); fs.appendFileSync(e.FAKE_INSTALL_RUNS, 'end\\n'); console.error("Failed to download binary: '" + bin + "' 파일은 다른 프로세스에서 사용 중이므로 프로세스에서 액세스할 수 없습니다."); process.exit(1); }
else { await sleep(1200); console.log('Setting up Claude Code...'); await sleep(800);
  fs.mkdirSync(path.dirname(e.FAKE_INSTALL_TARGET), { recursive: true }); fs.copyFileSync(e.FAKE_CLAUDE_CMD, e.FAKE_INSTALL_TARGET); fs.rmSync(bin);
  console.log('Claude Code successfully installed!'); fs.appendFileSync(e.FAKE_INSTALL_RUNS, 'end\\n'); process.exit(0); }
`);
fs.writeFileSync(FAKE_INST, `@"${process.execPath}" "${FAKE_INST_JS}" %*\r\n`);

function envFor(claudeBin, extra = {}) {
  return { SystemRoot: process.env.SystemRoot, windir: process.env.windir, TEMP: process.env.TEMP, TMP: process.env.TMP, ComSpec: process.env.ComSpec,
    PATH: `${process.env.SystemRoot}\\System32;${process.env.SystemRoot};${process.env.SystemRoot}\\System32\\WindowsPowerShell\\v1.0`,
    USERPROFILE: HOME, APPDATA: path.join(HOME, 'AppData', 'Roaming'), LOCALAPPDATA: path.join(HOME, 'AppData', 'Local'),
    ACORA_DATA_DIR: DATA, ACORA_HOME: path.join(DATA, 'home'), ACORA_PORT: String(PORT), CLAUDE_BIN: claudeBin, CODEX_BIN: NONE, ...fk.env,
    LLM_PREWARM: '0', WORKFLOW_AGENT_MOCK: '1', ACORA_TEST_OPEN_LOG: OPEN_LOG, ACORA_TELEMETRY_HOST: TM_HOST, ACORA_TELEMETRY_KEY: 'phc_test', ...(process.env.ACORA_EXE ? { DO_NOT_TRACK: '1' } : {}), ...extra }; // 설치본은 시험 주소가 지워짐 → 진짜 키로 보내지 않게 끔
}
// 익명 사용 통계: 가짜 받는 서버 (켜짐·ID = main 한 곳 → server에 넘김, docs/specs/telemetry-v0.md). 설치본(ACORA_EXE)은 시험 주소가 지워져 안 보냄
const TM_GOT = [], tmSrv = http.createServer((req, res) => { let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => { try { TM_GOT.push(JSON.parse(b)); } catch {} res.end('{}'); }); });
await new Promise((r) => tmSrv.listen(0, '127.0.0.1', r)); tmSrv.unref();
const TM_HOST = `http://127.0.0.1:${tmSrv.address().port}`;
// 본 앱 실행은 1500MB 초과일 때만. 두 번째 실행·종료 명령(창 없이 바로 끝남)은 900MB 이상이면 허용
function launch(env, args = [`--remote-debugging-port=${CDP}`]) {
  const need = args.some((a) => a.startsWith('--remote-debugging-port')) ? 1500 : 900;
  let m = freeMB();
  for (let i = 0; i < 12 && m <= need; i++) { execFileSync('powershell', ['-NoProfile', '-Command', 'Start-Sleep 5']); m = freeMB(); } // 앞 Electron이 막 끝난 직후면 최대 60초 회복 대기
  if (m <= need) { console.error(`남은 메모리 ${m}MB ≤ ${need}MB → 시작 안 함`); killAll(); process.exit(2); }
  const c = process.env.ACORA_EXE ? spawn(process.env.ACORA_EXE, args, { env, stdio: ['ignore', 'pipe', 'pipe'] }) : spawn(ELECTRON, [ROOT, ...args], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  mine.add(c); c.log = ''; c.stdout.on('data', (d) => (c.log += d)); c.stderr.on('data', (d) => (c.log += d));
  c.done = new Promise((r) => c.on('exit', (code) => { mine.delete(c); r(code); }));
  return c;
}
const up = async () => { const r = await fetch(BASE + '/api/app/info'); return r.ok || r.status === 401; }; // 서버 응답 (바탕화면 앱은 출입증 없으면 401)
const until = async (fn, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await fn(); if (v) return v; } catch {} await sleep(250); } return null; };

// CDP: 창(page) 1개에 연결해 JS 실행
async function page(match) {
  const t = await until(async () => (await (await fetch(`http://127.0.0.1:${CDP}/json`)).json()).find((p) => p.type === 'page' && match(p.url)));
  if (!t) return null;
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let n = 0; const wait = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); } };
  await reduceMotionOn((method, params) => { const id = ++n; ws.send(JSON.stringify({ id, method, params })); return new Promise((res) => wait.set(id, res)); }); // 화면 시험과 같은 '움직임 줄이기' 길 (8절)
  const ev = async (js) => { const id = ++n; ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: js, awaitPromise: true, returnByValue: true } }));
    const r = await Promise.race([new Promise((res) => wait.set(id, res)), sleep(5000).then(() => ({}))]); return r.result?.result?.value; }; // 5초 안에 답 없으면 undefined
  return { url: t.url, ev, close: () => ws.close() };
}
const serverPid = () => { const out = execFileSync('netstat', ['-ano', '-p', 'tcp']).toString(); const l = out.split(/\r?\n/).find((s) => s.includes(`127.0.0.1:${PORT} `) && /LISTENING/.test(s)); return l ? +l.trim().split(/\s+/).pop() : 0; };
const alive = (pid) => { try { return execFileSync('tasklist', ['/FI', `PID eq ${pid}`, '/NH']).toString().includes(String(pid)); } catch { return false; } };
async function quitApp(app, env, name) {
  const spid = serverPid();
  const q = launch(env, ['--acora-quit']); await q.done;
  const code = await Promise.race([app.done, sleep(15000).then(() => 'timeout')]);
  ok(code !== 'timeout', `${name}: 완전 종료로 앱 끝남`, app.log.slice(-600));
  ok(spid > 0 && (await until(async () => !alive(spid), 5000)) === true, `${name}: 서버 프로세스 남지 않음`, 'pid ' + spid);
}

// 엔진 줄 읽기 (첫 실행 창과 설정 'AI 엔진'이 같은 부품 desktop/engine-rows.js → 같은 식)
const rowsOf = (p) => p.ev(`[...document.querySelectorAll('[data-engine]')].map((e) => e.dataset.engine + ':' + e.dataset.state).join(',')`);
const row = (id) => `document.querySelector('[data-engine="${id}"]')`;
const rowIs = (p, id, state, ms = 20000) => until(() => p.ev(`${row(id)}?.dataset.state === '${state}'`), ms);
const statusOf = async (p, bridge, id) => JSON.parse((await p.ev(`${bridge}.status().then(JSON.stringify)`)) || '[]').find((s) => s.id === id) || {};
// 앱 화면: 왼쪽 아래 '나' → 계정 메뉴 [설정] (12-14 W9) → 'AI 엔진' 범주 (v3 S1)
const openSettings = async (p) => { await until(() => p.ev(`!!document.querySelector('[data-k~=aw-me]')`)); await p.ev(`document.querySelector('[data-k~=aw-me]').click(); true`); await until(() => p.ev(`!!document.querySelector('[data-acct-settings]')`)); await p.ev(`document.querySelector('[data-acct-settings]').click(); true`); await until(() => p.ev(`!!document.querySelector('[data-set-cat="ai"]')`)); await p.ev(`document.querySelector('[data-set-cat="ai"]').click(); true`); return until(() => p.ev(`!!document.querySelector('[data-engine-settings] [data-engine]')`)); };

// 0) 탐지 규칙 (Electron 없이)
{
  const claude = require(path.join(ROOT, 'desktop', 'engines', 'claude.cjs'));
  const saved = { ...process.env }, cwd0 = process.cwd();
  const BIN = path.join(TMP, 'pathbin'); fs.mkdirSync(BIN);
  Object.assign(process.env, envFor(path.join(TMP, 'none', 'claude.exe')), { ACORA_TEST_ALLOW_CMD: '' });
  fs.writeFileSync(path.join(BIN, 'claude'), '#!/bin/sh'); // npm의 확장자 없는 셸 스크립트
  process.env.PATH += ';' + BIN;
  ok((await claude.findClaude()) === null, '탐지: 확장자 없는 claude는 무시');
  const CWD = path.join(TMP, 'cwd'); fs.mkdirSync(CWD); fs.writeFileSync(path.join(CWD, 'claude.exe'), '');
  process.chdir(CWD);
  ok((await claude.findClaude()) === null, '탐지: 현재 폴더의 claude.exe는 무시');
  process.chdir(cwd0);
  const r = await claude.checkClaude(FAKE);
  ok(r.version === null && (r.error || '').includes('.exe'), '탐지: .cmd만 있으면 준비 안 됨 + 안내 문구', JSON.stringify(r));
  for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
  Object.assign(process.env, saved);
}

try {
  // 1) Claude 없음 → 안내(설치) + 서버 시작 + 한 번만 실행
  fk.setClaude('out');
  const env1 = envFor(NONE, { ACORA_HIDDEN: '1' });
  let app = launch(env1);
  let p = await page((u) => u.includes('onboarding.html'));
  ok(!!p, '없음: 안내 화면 열림', app.log.slice(-400));
  ok(await until(up), '서버 시작됨(4316)');
  const badHost = await new Promise((r) => http.get({ host: '127.0.0.1', port: PORT, path: '/api/app/info', headers: { Host: 'evil.example:' + PORT } }, (res) => { res.resume(); r(res.statusCode); }).on('error', () => r(0)));
  ok(badHost === 403, '다른 Host 헤더 거절(DNS 리바인딩)', String(badHost));
  ok(await rowIs(p, 'codex', 'missing') && (await rowsOf(p)) === 'claude:missing,codex:missing', '없음: 엔진 줄 둘 다 "이 PC에 없음"', await rowsOf(p));
  const ui1 = await p.ev(`JSON.stringify({ names: [...document.querySelectorAll('.eng-nm')].map((e) => e.textContent), metas: [...document.querySelectorAll('[data-engine] .eng-meta')].map((e) => e.textContent), acts: [...document.querySelectorAll('[data-engine] .eng-card .eng-act')].map((e) => e.hidden ? '' : e.textContent),
    go: document.getElementById('b-go').disabled, p: document.querySelectorAll('main p').length, radius: getComputedStyle(document.querySelector('.eng-card')).borderRadius, h1: document.querySelector('h1').textContent })`);
  ok(ui1 === JSON.stringify({ names: ['Claude Code', 'Codex (GPT)'], metas: ['이 PC에 없음', '이 PC에 없음'], acts: ['설치', '설치'], go: true, p: 0, radius: '16px', h1: 'Acora 시작' }), '없음: 줄마다 [설치] · [시작] 꺼짐 · 설명 문단 없음 · 줄 모양(CSS) 적용', ui1);
  await p.ev(`${row('claude')}.querySelector('.eng-more').click(); true`);
  const menu1 = await p.ev(`JSON.stringify({ open: !${row('claude')}.querySelector('.eng-menu').hidden, items: [...${row('claude')}.querySelectorAll('.eng-menu button')].map((b) => b.textContent) })`);
  ok(menu1 === JSON.stringify({ open: true, items: ['공식 설치 문서', '다시 확인'] }), '없음: ⋯ 메뉴 = 공식 설치 문서 · 다시 확인 (시안 v3 순서 · 설치 전에는 API 키 없음)', menu1);
  await p.ev(`${row('claude')}.querySelector('[data-engine-menu="recheck"]').click(); true`);
  ok(await rowIs(p, 'claude', 'missing') && (await p.ev(`${row('claude')}.querySelector('.eng-menu').hidden`)), '없음: 다시 확인 → 다시 "이 PC에 없음", 메뉴 닫힘');
  const second = launch(env1, []);
  const c2 = await Promise.race([second.done, sleep(10000).then(() => 'timeout')]);
  ok(c2 !== 'timeout' && app.exitCode === null, '두 번째 실행은 바로 끝나고 첫 앱은 그대로');
  p.close(); await quitApp(app, env1, '없음');

  // 1b) 줄의 [설치] (가짜 설치 프로그램): 다른 설치 기다림 → 설치 중 표시 → 두 번째 누름 무시 → 새로 고쳐도 이어 보임 → 잠김 3번 재시도 후 한 줄 오류 + [다시 시도] → 성공 → 로그인 필요 → 시간 초과
  //     이어서 Codex 줄: [설치](가짜) → 로그인 필요 → [로그인] → 스스로 '연결됨' → [시작] 켜짐
  // 설치본(ACORA_EXE)은 시험용 설치 명령이 꺼져 있음(공개 전 점검 H) → 진짜 설치가 돌지 않게 건너뜀
  if (!process.env.ACORA_EXE) {
    fs.writeFileSync(PLAN, 'lock lock lock lock'); fs.writeFileSync(RUNS, ''); fk.setClaude('out'); fk.setCodex('out');
    fs.mkdirSync(path.join(HOME, '.claude'), { recursive: true }); fs.writeFileSync(path.join(HOME, '.claude', 'keep.txt'), 'keep');
    const INST_CODEX = path.join(TMP, 'inst', 'codex.cmd'), FAKE_CODEX_INST = path.join(TMP, 'fake-codex-install.cmd');
    fs.mkdirSync(path.join(TMP, 'inst'), { recursive: true });
    fs.writeFileSync(FAKE_CODEX_INST, `@echo off\r\necho Installing Codex...\r\nping -n 2 127.0.0.1 >nul\r\ncopy /y "${fk.codex}" "${INST_CODEX}" >nul\r\necho Codex installed\r\n`);
    const envI = envFor(INST_BIN, { ACORA_HIDDEN: '1', CODEX_BIN: INST_CODEX, ACORA_TEST_INSTALL_CMD: FAKE_INST, ACORA_TEST_CODEX_INSTALL_CMD: FAKE_CODEX_INST, ACORA_TEST_RETRY_DELAYS: '300,300,300', ACORA_TEST_INSTALL_TIMEOUT_MS: '25000',
      FAKE_INSTALL_PLAN: PLAN, FAKE_INSTALL_RUNS: RUNS, FAKE_INSTALL_TARGET: INST_BIN, FAKE_CLAUDE_CMD: FAKE, FAKE_HANG_PID: HANG_PID });
    const runs = () => fs.readFileSync(RUNS, 'utf8').trim().split('\n').filter(Boolean);
    const starts = () => runs().filter((s) => s.startsWith('start')).length;
    const noOverlap = () => runs().every((s, i, a) => (i % 2 === 0) === s.startsWith('start')); // start/end가 번갈아 = 동시에 2개 돈 적 없음
    const phase = (pg) => pg.ev(`${row('claude')}?.dataset.install`);
    const act = (id) => `${row(id)}.querySelector('.eng-card .eng-act')`;
    app = launch(envI);
    p = await page((u) => u.includes('onboarding.html'));
    ok(p && await rowIs(p, 'claude', 'missing'), '설치: 첫 실행 창(없음)', app.log.slice(-400));
    // 밖에서 도는 공식 설치 흉내 (명령줄에 install.ps1) → 앱은 시작하지 않고 기다려야 함
    const ext = spawn('powershell.exe', ['-NoProfile', '-Command', 'Start-Sleep -Seconds 6; # install.ps1'], { stdio: 'ignore' });
    mine.add(ext); ext.on('exit', () => mine.delete(ext));
    await sleep(1500);
    await p.ev(`${act('claude')}.click(); true`);
    ok(await until(async () => (await phase(p)) === 'wait', 10000) && starts() === 0, '설치: 다른 설치가 돌면 시작하지 않고 기다림', String(starts()));
    ok(await until(async () => ['download', 'install', 'retry-wait'].includes(await phase(p)), 15000), '설치: 다른 설치가 끝나면 시작');
    const ui = await p.ev(`JSON.stringify({ state: ${row('claude')}.dataset.state, meta: ${row('claude')}.querySelector('.eng-meta').textContent, spin: !${row('claude')}.querySelector('.eng-spin').hidden, act: ${act('claude')}.hidden, codex: ${row('codex')}.dataset.state })`);
    const u = JSON.parse(ui || '{}');
    ok(u.state === 'installing' && /설치 중|다시 설치/.test(u.meta) && u.spin && u.act && u.codex === 'missing', '설치: 그 줄만 "설치 중" + 돌아가는 표시, 버튼 숨김 (다른 줄은 그대로)', ui);
    const id1 = (await statusOf(p, 'acora', 'claude')).install?.id, id2 = await p.ev(`acora.install('claude').then((s) => s.id)`);
    ok(id1 && id1 === id2, '설치: 두 번째 누름은 같은 설치에 붙음(새로 시작 안 함)', `${id1} ${id2}`);
    await p.ev(`location.reload(); true`); p.close(); await sleep(800);
    p = await page((u) => u.includes('onboarding.html'));
    ok(p && await until(async () => { const ph = await phase(p); return !!ph && ph !== 'failed' && (await p.ev(`${row('claude')}.dataset.state`)) === 'installing'; }, 5000), '설치: 창을 새로 고쳐도 진행 중 설치가 이어서 보임');
    ok(await until(async () => (await phase(p)) === 'failed', 30000), '설치: 잠김 반복 → 실패로 끝남');
    ok(starts() === 4 && noOverlap(), '설치: 잠김 → 자동 재시도 3번(총 4번), 동시 실행 없음', runs().join(','));
    const fail = await p.ev(`JSON.stringify({ state: ${row('claude')}.dataset.state, meta: ${row('claude')}.querySelector('.eng-meta').textContent, bad: ${row('claude')}.querySelector('.eng-meta').classList.contains('bad'), act: ${act('claude')}.textContent, tip: ${row('claude')}.querySelector('.eng-meta').title.includes('다시 시도함') })`);
    ok(fail === JSON.stringify({ state: 'error', meta: '설치하지 못했어요 (다른 설치 창을 닫고 다시)', bad: true, act: '다시 시도', tip: true }), '설치: 3번 실패 → 한 줄 오류 + [다시 시도] (기록은 툴팁)', fail);
    ok(fs.existsSync(path.join(HOME, '.claude', 'keep.txt')), '설치: .claude 안에서 downloads 외 파일은 그대로');
    // 다시 시도: 잠김 1번 → 자동 재시도 → 성공 → 로그인 필요로 자동 이동
    fs.writeFileSync(PLAN, 'lock ok');
    await p.ev(`${act('claude')}.click(); true`);
    ok(await rowIs(p, 'claude', 'login', 25000) && (await p.ev(`${act('claude')}.textContent + '|' + ${act('claude')}.classList.contains('pri') + '|' + document.getElementById('b-go').disabled`)) === '로그인|false|true', '설치: 잠김 → 재시도 → 성공 → "로그인 필요" + [로그인], [시작]은 아직 꺼짐', runs().join(',') + ' ' + await rowsOf(p));
    ok(starts() === 6 && noOverlap() && !fs.existsSync(path.join(HOME, '.claude', 'downloads', 'claude-9.9.9-win32-x64.exe')), '설치: 재시도 1번으로 성공 (총 6번 실행)', runs().join(','));
    // 시간 초과: 끝나지 않는 설치 → 제한 시간에 중단, 앱이 띄운 프로세스만 종료
    fs.rmSync(INST_BIN); fs.writeFileSync(PLAN, 'hang');
    await p.ev(`acora.install('claude'); true`);
    const to = await until(async () => { const s = (await statusOf(p, 'acora', 'claude')).install; return s && s.phase === 'failed' && s; }, 40000);
    const hp = fs.existsSync(HANG_PID) ? +fs.readFileSync(HANG_PID, 'utf8') : 0;
    ok(to && to.cause === 'timeout' && to.lines.join('\n').includes('분 안에 끝나지 않아') && await until(() => p.ev(`${row('claude')}.querySelector('.eng-meta').textContent === '설치하지 못했어요 (인터넷 연결 확인)'`), 5000), '설치: 제한 시간 초과 → 중단 + 한 줄 오류', JSON.stringify(to).slice(0, 300));
    ok(hp > 0 && (await until(async () => !alive(hp), 5000)) === true, '설치: 시간 초과 시 앱이 띄운 설치 프로세스 종료', 'pid ' + hp);
    // Codex 줄: 설치(가짜) → 로그인 필요 → [로그인] (가짜 codex login이 바로 로그인됨으로) → 3초마다 확인해 스스로 '연결됨' → [시작] 켜짐
    await p.ev(`${act('codex')}.click(); true`);
    ok(await rowIs(p, 'codex', 'login', 20000) && fs.existsSync(INST_CODEX), 'Codex 설치: [설치] → 끝나면 "로그인 필요"', await rowsOf(p));
    ok((await statusOf(p, 'acora', 'codex')).install?.lines.some((l) => l.includes('Codex installed')), 'Codex 설치: 출력이 기록에 (터미널 창 없음)');
    await p.ev(`${act('codex')}.click(); true`);
    ok(await rowIs(p, 'codex', 'ready', 15000), 'Codex 로그인: [로그인] → 마치면 스스로 "연결됨"', await rowsOf(p) + ' ' + fs.readFileSync(fk.codexLog, 'utf8'));
    const cx = await p.ev(`JSON.stringify({ meta: ${row('codex')}.querySelector('.eng-meta').textContent, ok: !${row('codex')}.querySelector('.eng-ok').hidden, go: document.getElementById('b-go').disabled, here: location.href.includes('onboarding.html') })`);
    ok(cx === JSON.stringify({ meta: 'ChatGPT · 로그인됨', ok: true, go: false, here: true }), 'Codex만 준비됨: [시작] 켜짐 (누르기 전에는 창 그대로)', cx);
    p.close(); await quitApp(app, envI, '설치');
    fk.setCodex('out');
  }

  // 2) 설치됨 + 로그인 안 됨 → 로그인 필요 줄 → ⋯ 메뉴 'API 키로 쓰기' → 연결됨 → [시작] → 앱 화면, 키는 화면에 안 보임
  fk.setClaude('out');
  const env2 = envFor(FAKE, { ACORA_HIDDEN: '1' });
  app = launch(env2);
  p = await page((u) => u.includes('onboarding.html'));
  ok(p && await rowIs(p, 'claude', 'login') && (await rowsOf(p)) === 'claude:login,codex:missing' && (await p.ev(`document.getElementById('b-go').disabled`)) === true, '로그인 안 됨: "로그인 필요" 줄, [시작] 꺼짐', app.log.slice(-400));
  const st = await statusOf(p, 'acora', 'claude');
  ok(!st.ready && st.installed && st.version === '9.9.9 (Claude Code)' && st.canKey, '가짜 claude 버전 인식', JSON.stringify(st));
  ok((await p.ev(`acora.saveKey('claude', 'not-a-key').then((r) => r.ok)`)) === false, '잘못된 키 거절');
  await p.ev(`${row('claude')}.querySelector('.eng-more').click(); true`);
  const menu2 = await p.ev(`[...${row('claude')}.querySelectorAll('.eng-menu button')].map((b) => b.textContent).join(',')`);
  ok(menu2 === '공식 설치 문서,다시 확인,API 키로 쓰기', '⋯ 메뉴 = 공식 설치 문서 · 다시 확인 · API 키로 쓰기 (시안 v3 순서)', menu2);
  const look2 = await p.ev(`JSON.stringify({ icon: !!${row('claude')}.querySelector('.eng-av svg'), menuIcons: [...${row('claude')}.querySelectorAll('.eng-menu button')].every((b) => !!b.querySelector('svg')), border: getComputedStyle(${row('claude')}.querySelector('.eng-menu')).borderTopWidth })`);
  ok(look2 === JSON.stringify({ icon: true, menuIcons: true, border: '0px' }), '줄 모양 (시안 v3): 엔진 아이콘 그림 · 메뉴 항목 아이콘 · 메뉴 상자 테두리 없음', look2);
  await p.ev(`${row('claude')}.querySelector('[data-engine-menu="key"]').click(); true`);
  ok((await p.ev(`!${row('claude')}.querySelector('.eng-key').hidden && ${row('claude')}.querySelector('.eng-key input').type + ':' + ${row('claude')}.querySelector('.eng-key [type=submit]').disabled`)) === 'password:true', 'API 키로 쓰기 → 그 줄 아래 입력칸 (가려짐) · 빈칸이면 [저장] 꺼짐');
  await p.ev(`${row('claude')}.querySelector('.eng-key input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true`);
  ok(await p.ev(`${row('claude')}.querySelector('.eng-key').hidden`), 'Esc → 키 칸 닫힘');
  await p.ev(`${row('claude')}.querySelector('.eng-more').click(); ${row('claude')}.querySelector('[data-engine-menu="key"]').click(); true`);
  await p.ev(`(() => { const f = ${row('claude')}.querySelector('.eng-key'); f.querySelector('input').value = 'bad'; f.requestSubmit(); return true; })()`);
  ok(await until(() => p.ev(`!${row('claude')}.querySelector('.eng-err').hidden && ${row('claude')}.querySelector('.eng-err').textContent.includes('sk-ant-')`), 5000), '잘못된 키 → 한 줄 오류');
  await p.ev(`(() => { const f = ${row('claude')}.querySelector('.eng-key'); f.querySelector('input').value = ${JSON.stringify(KEY)}; f.requestSubmit(); return true; })()`);
  const keyFile = path.join(DATA, 'anthropic_key.bin');
  ok(await until(() => fs.existsSync(keyFile)), 'API 키 파일 저장됨');
  ok(fs.existsSync(keyFile) && !fs.readFileSync(keyFile).toString('latin1').includes('sk-ant-'), 'API 키 파일은 암호화됨(평문 없음)');
  const keyed = await until(() => p.ev(`${row('claude')}.dataset.state === 'ready' && JSON.stringify({ meta: ${row('claude')}.querySelector('.eng-meta').textContent, form: ${row('claude')}.querySelector('.eng-key').hidden, err: ${row('claude')}.querySelector('.eng-err').hidden, go: document.getElementById('b-go').disabled, here: location.href.includes('onboarding.html'), html: document.documentElement.outerHTML.includes(${JSON.stringify(KEY)}) })`));
  ok(keyed === JSON.stringify({ meta: 'API 키', form: true, err: true, go: false, here: true, html: false }), '키 저장 → "연결됨"(API 키) + [시작] 켜짐, 창은 그대로, 키는 화면에 없음', String(keyed));
  await p.ev(`document.getElementById('b-go').click(); true`);
  p.close();
  const m = await page((u) => u.startsWith(BASE));
  ok(!!m, '[시작] → 앱 화면으로 넘어감');
  if (m) {
    await until(() => m.ev(`document.readyState === 'complete'`));
    ok((await m.ev(`typeof window.acora`)) === 'undefined', '앱 화면에는 preload 기능 없음');
    if (!process.env.ACORA_EXE) { // 통계: main 이벤트(앱 켬·엔진 확인·첫 실행 [시작]) + main이 넘긴 설정으로 server도 같은 ID (화면 오류 라우트)
      await m.ev(`fetch('/api/telemetry/error', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'SmokeError', code: '', fn: 'smoke' }) }).then((r) => r.status)`);
      const tmOk = await until(() => ['app_opened', 'engine_checked', 'onboarding_completed', 'app_error'].every((e) => TM_GOT.some((x) => x.event === e)), 10000);
      let tmId = ''; try { tmId = JSON.parse(fs.readFileSync(path.join(DATA, 'telemetry.json'), 'utf8')).id; } catch {}
      const eng = TM_GOT.find((x) => x.event === 'engine_checked')?.properties || {};
      ok(tmOk && !!tmId && TM_GOT.every((x) => x.distinct_id === tmId) && TM_GOT.some((x) => x.event === 'app_error' && x.properties.where === 'renderer' && x.properties.name === 'SmokeError') && ['ready', 'not_installed', 'not_logged_in', 'error'].includes(eng.claude) && eng.trigger === 'startup',
        '통계: app_opened·engine_checked·onboarding_completed + server 이벤트 = 같은 ID (main이 정해 넘김)', JSON.stringify(TM_GOT.map((x) => [x.event, x.distinct_id === tmId])));
    }
    const desk = await m.ev(`JSON.stringify({ keys: Object.keys(window.acoraDesktop || {}).sort(), wco: navigator.windowControlsOverlay?.visible })`);
    ok(desk === JSON.stringify({ keys: ['clipboardFiles', 'copyText', 'engines', 'notify', 'onNotifyClick', 'openArtifact', 'openData', 'openEngineSetup', 'openWork', 'pathOfDropped', 'pickFile', 'pickFolder', 'revealPath', 'revealWork', 'setTheme', 'trashWork', 'uiHeaders', 'update', 'voiceType'], wco: true }), '앱 화면: 기능 19개만(설정 2 + 새 버전 다리 + 엔진 줄 다리 + 승인 머리 + 아티팩트 기본 앱 보기 + 음성 입력 Win+H + 복사 + OS 알림·알림 누름 + 파일 고르기 + 데이터 폴더 열기 + 위치 링크 + 작업 폴더 다리 6) + 창 틀 없음(창 버튼 오버레이)', desk);
    // F6 작업 폴더 다리: 메인은 서버 resolve가 확인한 경로만 씀 → 확인 안 되는 경로(밖·절대·없는 agent·잘못된 모양)는 아무것도 안 하고 거절. 폴더 창은 열지 않음(있음만)
    const victim = path.join(TMP, 'victim.txt'); fs.writeFileSync(victim, 'keep');
    const wf = await m.ev(`(async () => { const D = window.acoraDesktop, org = await fetch('/api/org?as=%40%EB%82%98').then((r) => r.json()).catch(() => ({})), id = org.agents?.[0]?.id || 'AG-none';
      const bad = [['../victim.txt'], [${JSON.stringify(victim)}], ['..\\\\..\\\\victim.txt'], [''], []];
      const trash = []; for (const ids of [id, 'AG-none']) for (const p of bad) trash.push(await D.trashWork(ids, p));
      trash.push(await D.trashWork(123, 'x'), await D.trashWork(id, [42]));
      const opens = [await D.openWork(id, '../victim.txt'), await D.openWork(id, ${JSON.stringify(victim)}), await D.revealWork(id, '../victim.txt'), await D.revealWork('../x', ''), await D.openWork({}, 1),
        await D.revealPath('file://server/share/x'), await D.revealPath('file:////server/share/x'), await D.revealPath('https://example.com/'), await D.revealPath('file:///' + 'Z:/acora-no-such/x.txt'), await D.revealPath(42)]; // v9 K: 다른 컴퓨터·웹 주소·없는 위치 = 거절
      const clip = await D.clipboardFiles();
      return JSON.stringify({ real: id !== 'AG-none', trash: trash.every((r) => r && r.ok === false && r.n === 0), opens: opens.every((x) => x === false), clip: Array.isArray(clip) && clip.every((x) => typeof x === 'string'), pick: typeof D.pickFolder, drop: D.pathOfDropped('x') }); })()`);
    const wfo = JSON.parse(wf || '{}');
    ok(wfo.trash && wfo.opens && fs.existsSync(victim) && fs.readFileSync(victim, 'utf8') === 'keep', '작업 폴더 다리: 확인 안 되는 경로 → 휴지통·열기·폴더에서 보기 모두 거절, 파일 그대로', wf);
    ok(wfo.clip && wfo.pick === 'function' && wfo.drop === '', '작업 폴더 다리: clipboardFiles = 경로 배열 · pickFolder 있음 · pathOfDropped(File 아님) = 빈 글', wf);
    // R6 (12-02) 아티팩트 '기본 앱에서 보기' 다리: 저장본 raw · 대화 메시지 속 아티팩트 raw 두 모양만 (shared/rawpath.cjs 하나) → 열쇠 k를 붙여 엶 (시험 = 바깥 브라우저 대신 ACORA_TEST_OPEN_LOG)
    //   그 밖의 주소(다른 모양·다른 포트·https)는 거절 · 열쇠 k가 붙은 새 모양 주소는 출입증 없이 통과(대화 없음 = 404, 401 아님) · k 없으면 401
    const oa = await m.ev(`(async () => { const D = window.acoraDesktop, o = location.origin, out = {};
      const one = async (u) => { try { return await D.openArtifact(u); } catch (e) { return String(e.message || e).includes('BAD_URL') ? 'BAD' : 'ERR ' + e.message; } };
      out.ok = [await one(o + '/api/dashboards/DB-x/raw?as=%40%EB%82%98'), await one(o + '/api/convs/CONV-x/messages/MSG-x/art/1/raw?as=%40%EB%82%98&theme=dark')];
      out.bad = [await one(o + '/api/convs/CONV-x/messages/MSG-x/raw'), await one(o + '/api/convs/CONV-x/messages/MSG-x/art/z/raw'), await one(o + '/api/convs/CONV-x/messages/MSG-x/art/1/raw/x'),
        await one(o + '/api/dashboards/DB-x/data'), await one('http://127.0.0.1:1/api/dashboards/DB-x/raw'), await one(o.replace('http:', 'https:') + '/api/dashboards/DB-x/raw')];
      return JSON.stringify(out); })()`);
    const oao = JSON.parse(oa || '{}'), opened = fs.existsSync(OPEN_LOG) ? fs.readFileSync(OPEN_LOG, 'utf8').trim().split('\n') : [];
    const msgUrl = opened.find((u) => u.includes('/art/1/raw')) || '';
    const withK = msgUrl ? (await fetch(msgUrl)).status : 0, noK = msgUrl ? (await fetch(msgUrl.replace(/([?&])k=[0-9a-f]{64}/, '$1'))).status : 0;
    ok(JSON.stringify(oao.ok) === '[true,true]' && oao.bad?.every((x) => x === 'BAD') && opened.length === 2 && opened.every((u) => /[?&]k=[0-9a-f]{64}(&|$)/.test(u)) && withK === 404 && noK === 401,
      '기본 앱에서 보기 다리: 저장본·메시지 속 아티팩트 raw만 엶 (열쇠 k) · 그 밖 주소 거절 · 새 모양도 열쇠로 통과(404) · 열쇠 없으면 401', JSON.stringify({ oao, opened, withK, noK }));
    // F6·F9 작업 폴더 다리 (진짜 서버 확인 길): 작업 폴더 안 파일 → 휴지통 다리 = 실제 OS 휴지통 (ok · n 1 · 파일 없어짐, 칸 밖 파일은 그대로)
    //   PDF 보기 = Electron에 든 Chromium PDF 보기가 앱 창 iframe 안에서 뜸 (webPreferences 바꿈 없이, 12-02 W3 결정: pdf.js 안 씀) → CDP 목록에 PDF 보기 확장 틀
    const wa = JSON.parse((await m.ev(`(async () => { const h = await window.acoraDesktop.uiHeaders(); const a = await fetch('/api/agents', { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify({ as: '@나', name: '휴지통봇', role: '' }) }).then((r) => r.json());
      const w = await fetch('/api/agents/' + a.agent.id + '/work?as=%40%EB%82%98').then((r) => r.json()); return JSON.stringify({ id: a.agent.id, abs: w.root && w.root.abs }); })()`)) || '{}');
    if (wa.abs) {
      fs.writeFileSync(path.join(wa.abs, 'trash-me.txt'), 'bye');
      const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
      const st = 'BT /F1 24 Tf 40 100 Td (Hello PDF) Tj ET'; objs[3] = `<< /Length ${st.length} >>\nstream\n${st}\nendstream`;
      let pdf = '%PDF-1.4\n'; const offs = []; objs.forEach((o, i) => { offs.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
      const xref = pdf.length; pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
      fs.writeFileSync(path.join(wa.abs, '안내.pdf'), pdf);
    }
    const tr = await m.ev(`window.acoraDesktop.trashWork(${JSON.stringify(wa.id || 'AG-none')}, ['trash-me.txt']).then(JSON.stringify)`);
    ok(!!wa.abs && tr === JSON.stringify({ ok: true, n: 1 }) && !fs.existsSync(path.join(wa.abs, 'trash-me.txt')) && fs.existsSync(victim), '작업 폴더 다리: 작업 폴더 안 파일 → 서버 확인 → OS 휴지통 (칸 밖 파일 그대로)', `${tr} ${JSON.stringify(wa)}`);
    await m.ev(`(() => { const f = document.createElement('iframe'); f.id = 'pdf-probe'; f.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px;border:0;z-index:9999'; f.src = '/api/agents/${encodeURIComponent(wa.id || 'AG-none')}/work/file?as=%40%EB%82%98&path=' + encodeURIComponent('안내.pdf'); document.body.appendChild(f); return true; })()`);
    const pdfFrame = await until(async () => (await (await fetch(`http://127.0.0.1:${CDP}/json`)).json()).find((t) => t.url.startsWith('chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/')), 10000);
    await m.ev(`document.getElementById('pdf-probe')?.remove(), true`);
    ok(!!pdfFrame, 'PDF 보기: 작업 폴더 PDF가 앱 창 iframe 안 Chromium PDF 보기로 뜸 (보기 창 FileViewer와 같은 길)', JSON.stringify(pdfFrame || null));
    const plat = await m.ev(`JSON.stringify({ inset: document.documentElement.style.getPropertyValue('--aw-inset-left'), cls: document.documentElement.classList.contains('platform-win32'), pad: getComputedStyle(document.querySelector('[data-side-head]')).paddingLeft })`);
    ok(plat === JSON.stringify({ inset: '0px', cls: true, pad: '6px' }), '앱 화면: 운영체제 능력(preload caps) = Windows 창 버튼 자리 0 · 맨 위 줄 왼쪽 여백 그대로 (M)', plat);
    // 명령 승인 경계: 화면만 화면 비밀값(preload)으로 승인됨, 밖에서 Origin만 흉내 낸 요청은 거절. 비밀값은 화면 HTML에 없음
    // API 출입증 (공개 전 점검 G): 밖(쿠키 없음)은 읽기도 401, 화면은 쿠키로 통과, 쿠키는 JS로 못 읽음
    const noTok = await fetch(BASE + '/api/convs?as=%40%EB%82%98');
    const inTok = await m.ev(`fetch('/api/convs?as=%40%EB%82%98').then((r) => r.status + '|' + document.cookie.includes('acora_t'))`);
    ok(noTok.status === 401 && inTok === '200|false', 'API 출입증: 밖 401, 화면 200, 쿠키는 JS로 못 읽음', `${noTok.status} ${inTok}`);
    // 하위 틀 밖으로 이동 (공개 전 점검 F): 앱 서버 문서·srcdoc 틀이 스스로 바깥 주소로 이동 → 막힘. 호스트 화면이 연 바깥 주소 틀은 그대로
    const hits = [], ext = http.createServer((q, r) => { hits.push(q.url); r.end('x'); }).listen(PORT + 80, '127.0.0.1');
    await m.ev(`(() => { const a = document.createElement('iframe'); a.sandbox = 'allow-scripts'; a.srcdoc = '<script>location.href = "http://127.0.0.1:${PORT + 80}/?d=leak"<\/script>'; document.body.appendChild(a);
      const b = document.createElement('iframe'); b.src = 'http://127.0.0.1:${PORT + 80}/?d=host'; document.body.appendChild(b); return true; })()`);
    await sleep(1500); ext.close();
    ok(hits.includes('/?d=host') && !hits.includes('/?d=leak'), '하위 틀: srcdoc가 바깥으로 이동 막힘, 호스트가 연 바깥 틀은 열림', hits.join(','));
    // (11-28: 옛 연결도 Automation 명령 승인 API가 없어져 사람 전용 설정 API(생성형 UI 설정, 기본값 그대로 넣음)로 같은 경계를 봄)
    const outside = await fetch(`${BASE}/api/settings/ui`, { method: 'PUT', headers: { 'content-type': 'application/json', origin: BASE }, body: JSON.stringify({ as: '@나', viz: 'normal' }) });
    const inside = await m.ev(`(async () => { const h = await window.acoraDesktop.uiHeaders(); const r = await fetch('/api/settings/ui', { method: 'PUT', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify({ as: '@나', viz: 'normal' }) }); return JSON.stringify({ s: r.status, len: (h['X-Acora-UI'] || '').length, inHtml: document.documentElement.outerHTML.includes(h['X-Acora-UI']) }); })()`);
    ok(outside.status === 401 && inside === JSON.stringify({ s: 200, len: 64, inHtml: false }), '사람 전용 설정: 화면(preload 비밀값)만 200, 밖의 흉내 요청 401', `${outside.status} ${inside}`);
    ok((await m.ev(`document.documentElement.outerHTML.includes(${JSON.stringify(KEY)})`)) === false, '앱 화면에 키 없음');
    const onb = pathToFileURL(path.join(ROOT, 'desktop', 'onboarding.html')).href;
    await m.ev(`location.href = ${JSON.stringify(onb)}; true`); await sleep(800);
    ok((await m.ev(`location.origin`)) === BASE, '앱 화면에서 안내 화면(file:)으로 이동 막음');
    await m.ev(`window.open(${JSON.stringify(onb)}); true`); await sleep(500);
    ok(!(await (await fetch(`http://127.0.0.1:${CDP}/json`)).json()).some((t) => t.url.startsWith('file:')), '새 창으로도 안내 화면 못 엶');
    // 설정 'AI 엔진' = 첫 실행 창과 같은 줄 (같은 부품·같은 다리)
    ok(await openSettings(m) && await rowIs(m, 'claude', 'ready') && (await rowsOf(m)) === 'claude:ready,codex:missing', "설정 'AI 엔진': 같은 엔진 줄 (Claude 연결됨 · Codex 없음)", String(await rowsOf(m)));
    const set = await m.ev(`JSON.stringify({ sec: document.querySelector('[data-engine-settings]').closest('[data-set-pane]').querySelector('h2').textContent, meta: ${row('claude')}.querySelector('.eng-meta').textContent, act: ${row('codex')}.querySelector('.eng-card .eng-act').textContent, radius: getComputedStyle(document.querySelector('.eng-card')).borderRadius, old: [...document.querySelectorAll('[data-settings] button')].some((b) => b.textContent.includes('엔진 연결 설정')) })`);
    ok(set === JSON.stringify({ sec: 'AI 엔진', meta: 'API 키', act: '설치', radius: '16px', old: false }), "설정 'AI 엔진': 줄 모양·글자 같음, 옛 '엔진 연결 설정 열기' 버튼 없음", set);
    const stIn = await statusOf(m, 'acoraDesktop.engines', 'claude');
    ok(stIn.ready && stIn.apiKey && !JSON.stringify(stIn).includes('sk-ant-') && !('bin' in stIn), '앱 화면의 엔진 상태에 위치·키 없음', JSON.stringify(stIn));
    // 앱 화면에서 API 키 지우기 → 서버를 새 환경으로 다시 띄우고 화면을 새로 불러옴. 준비된 엔진이 없어져도 첫 실행 창으로 튕기지 않음 (돌지 않음)
    const pid0 = serverPid();
    await m.ev(`${row('claude')}.querySelector('.eng-more').click(); ${row('claude')}.querySelector('[data-engine-menu="clear-key"]').click(); true`);
    ok(await until(() => !fs.existsSync(keyFile), 5000), '설정에서 API 키 지우기 → 키 파일 없어짐');
    ok(await until(async () => { const n = serverPid(); return n > 0 && n !== pid0 && (await up()); }, 20000), '키 지움 → 서버가 새 환경으로 다시 시작됨', `${pid0} → ${serverPid()}`);
    await sleep(1500);
    ok(await until(() => m.ev(`location.origin === ${JSON.stringify(BASE)} && document.readyState === 'complete' && !!document.querySelector('[data-k~=aw-me]')`), 15000), '키 지움 뒤에도 앱 화면 그대로 (첫 실행 창으로 안 감)', String(await m.ev(`location.href`)));
    const pid1 = serverPid(); await sleep(3000);
    ok(serverPid() === pid1 && (await m.ev(`location.origin`)) === BASE, '다시 시작은 한 번만 (되풀이 없음)', `${pid1} ${serverPid()}`);
    // 앱 화면 → 엔진 줄 창 (트레이 '엔진 연결 설정'과 같은 창)
    await m.ev(`window.acoraDesktop.openEngineSetup('dark'); true`);
    m.close();
    const o2 = await page((u) => u.includes('onboarding.html'));
    ok(o2 && await rowIs(o2, 'claude', 'login') && (await o2.ev(`document.getElementById('b-go').disabled`)) === true, '앱 화면에서 엔진 줄 창 열기 → 같은 창 (Claude 로그인 필요, [시작] 꺼짐)', String(o2 && await rowsOf(o2)));
    o2?.close();
  }
  await quitApp(app, env2, '키');

  // 3) 로그인 됨 → 안내 없이 바로 앱 화면, 창 닫기 = 트레이로 숨김
  fk.setClaude('in');
  const CHK = path.join(TMP, 'check'); fs.mkdirSync(CHK);
  const env3 = envFor(FAKE, { ACORA_TEST_CHECK_DIR: CHK }); // 시험 전용: 폴더로 검사 요청·결과 주고받기 (artifact_check 렌더 경로)
  app = launch(env3);
  const w = await page((u) => u.startsWith(BASE) || u.includes('onboarding.html'));
  ok(w && w.url.startsWith(BASE), '로그인 됨: 첫 실행 창 없이 앱 화면', w?.url);
  if (w) {
    await until(() => w.ev(`document.visibilityState === 'visible'`), 8000);
    // 아티팩트 검사(artifact_check의 렌더 경로): 숨은 창 렌더 → 오류 잡힘 · 정상은 캡처 있음 · 노드 기능 없음
    const check = async (name, html) => {
      fs.writeFileSync(path.join(CHK, `req-${name}.json`), JSON.stringify({ html, csp: artifactCsp('__ORIGIN__', { sandbox: true }) }));
      const f = path.join(CHK, `res-${name}.json`);
      return (await until(() => fs.existsSync(f) && fs.statSync(f).size > 0, 20000)) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
    };
    const bad = await check('bad', '<!DOCTYPE html><body><script>nope.x()</script><script>console.error("boom")</script><img src="https://example.com/x.png"></body>');
    ok(bad?.ok && bad.errors.some((e) => /nope/.test(e)) && bad.errors.some((e) => /boom/.test(e)), '검사: 오류 있는 html → 예외·콘솔 오류 잡힘', JSON.stringify(bad)?.slice(0, 400));
    const good = await check('good', '<!DOCTYPE html><body><h1>정상</h1><script>console.warn("R:" + typeof require + typeof process)</script></body>');
    ok(good?.ok && good.errors.length === 0 && good.png?.length > 1000 && good.size?.w > 0, '검사: 정상 html → 오류 없음 + 캡처 있음', JSON.stringify(good)?.slice(0, 300));
    ok(good?.warnings.some((x) => x.includes('R:undefinedundefined')), '검사: 숨은 창에 노드 기능 없음(sandbox)', JSON.stringify(good?.warnings));
    try { execFileSync('taskkill', ['/PID', String(app.pid)], { stdio: 'ignore' }); } catch {} // /F 없이 = 창 닫기(X)와 같은 WM_CLOSE
    ok(await until(() => w.ev(`document.visibilityState === 'hidden'`), 8000), '창 닫기 → 숨김', String(await w.ev(`document.visibilityState`)) + ' ' + app.log.slice(-600));
    await sleep(500);
    ok(app.exitCode === null && (await up()), '숨긴 뒤에도 앱·서버 동작(트레이 상주)');
    w.close();
  }
  // Electron이 갑자기 죽으면(IPC 끊김) 서버도 스스로 끝남
  const spid = serverPid();
  killOne(app.pid);
  ok(spid > 0 && (await until(async () => !alive(spid), 8000)) === true, 'Electron 강제 종료 → 서버도 종료(고아 없음)', 'pid ' + spid);
  await Promise.race([app.done, sleep(3000)]);

  // 4) 시작 조건 4상태 × 2번: 준비된 엔진이 하나라도 있으면 앱 화면, 없으면 첫 실행 창. 줄 상태는 첫 실행 창·설정이 같은 부품
  // 설치본(ACORA_EXE)은 가짜 CLI 환경 변수가 꺼져 있어 건너뜀
  if (!process.env.ACORA_EXE) {
    for (const round of [1, 2]) for (const [name, c, x, toApp, want] of [['Claude만', 'in', 'none', true, 'claude:ready,codex:missing'], ['Codex만', 'none', 'in', true, 'claude:missing,codex:ready'],
      ['둘 다', 'in', 'in', true, 'claude:ready,codex:ready'], ['Claude 로그아웃 + Codex', 'out', 'in', true, 'claude:login,codex:ready'], ['없음', 'none', 'none', false, 'claude:missing,codex:missing']]) {
      if (c !== 'none') fk.setClaude(c); if (x !== 'none') fk.setCodex(x);
      const envS = envFor(c === 'none' ? NONE : FAKE, { ACORA_HIDDEN: '1', CODEX_BIN: x === 'none' ? NONE : fk.codex });
      app = launch(envS);
      const pg = await page((u) => u.startsWith(BASE) || u.includes('onboarding.html'));
      const tag = `${name}(${round})`;
      ok(pg && pg.url.startsWith(BASE) === toApp, `${tag}: ${toApp ? '앱 화면으로 바로' : '첫 실행 창'}`, pg?.url + ' ' + app.log.slice(-300));
      if (pg) {
        if (toApp) await openSettings(pg); else await rowIs(pg, 'codex', 'missing');
        const rowsWant = toApp ? want.split(',').sort((a, b) => a.endsWith(':missing') - b.endsWith(':missing')).join() : want; // 설정 'AI 엔진'(v19 B1) = 설치된 줄이 위, 설치 안 된 줄은 아래 · 첫 실행 창 = 등록 순서
        await until(async () => (await rowsOf(pg)) === rowsWant, 10000);
        const got = await rowsOf(pg), sts = JSON.parse((await pg.ev(`${toApp ? 'acoraDesktop.engines' : 'acora'}.status().then(JSON.stringify)`)) || '[]');
        ok(got === rowsWant && sts.some((s) => s.ready) === toApp, `${tag}: 엔진 줄 = ${rowsWant}`, `${got} ${JSON.stringify(sts.map((s) => [s.id, s.ready]))}`);
        if (!toApp) ok((await pg.ev(`document.getElementById('b-go').disabled`)) === true, `${tag}: [시작] 꺼짐`);
        else { // v19 B1: 새 대화의 엔진 = 순서(Claude → Codex)에서 준비된 첫 엔진 (준비됨 = 이 엔진 줄 결과를 main이 서버에 넘긴 것)
          const eng = await pg.ev(`(async () => { const h = await window.acoraDesktop.uiHeaders(); const r = await fetch('/api/convs', { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify({ as: '@나' }) }).then((x) => x.json()).catch((e) => ({ error: String(e) })); return r.conv?.engine || JSON.stringify(r); })()`);
          const wantEng = sts.find((x) => x.ready)?.id;
          ok(!!wantEng && eng === wantEng, `${tag}: 새 대화 엔진 = 준비된 첫 엔진 (${wantEng})`, String(eng));
        }
        await sleep(1500);
        ok((await pg.ev(`location.href`)).startsWith(toApp ? BASE : 'file:'), `${tag}: 화면이 바뀌지 않음 (되풀이 없음)`);
        pg.close();
      }
      await quitApp(app, envS, tag);
    }
  }
} finally {
  killAll();
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {}
}
console.log(`${pass}/${total} 통과`);
process.exit(pass === total ? 0 : 1);
