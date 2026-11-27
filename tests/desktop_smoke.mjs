// 바탕화면 앱(Electron) 시험: node tests/desktop_smoke.mjs
// 진짜 claude는 부르지 않음 — 가짜 claude(.cmd)가 버전·로그인 상태(상태 파일 in/out)만 흉내
// 설치본 시험: ACORA_EXE=<설치 폴더>\Acora.exe 이면 electron . 대신 그 exe를 띄움
// 규칙: 남은 메모리 1500MB 초과일 때만 Electron 시작, 900MB 미만이면 즉시 중단. Electron 1개씩, 포트 4316, CDP 9339, 임시 폴더
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { artifactCsp } from '../shared/blockcsp.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const ELECTRON = require('electron'); // electron.exe 경로
const PORT = 4316, CDP = 9339, BASE = `http://127.0.0.1:${PORT}`;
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
const HOME = path.join(TMP, 'home'); fs.mkdirSync(path.join(HOME, 'AppData', 'Roaming'), { recursive: true }); fs.mkdirSync(path.join(HOME, 'AppData', 'Local'), { recursive: true });
const DATA = path.join(TMP, 'data');
const STATE = path.join(TMP, 'fake-state.txt');
const FAKE_JS = path.join(TMP, 'fake-claude.mjs');
const FAKE = path.join(TMP, 'claude.cmd');
fs.writeFileSync(FAKE_JS, `import fs from 'node:fs';
const a = process.argv.slice(2), inn = (fs.readFileSync(process.env.FAKE_CLAUDE_STATE, 'utf8').trim() === 'in');
if (a[0] === '--version') { console.log('9.9.9 (Claude Code)'); process.exit(0); }
if (a[0] === 'auth' && a[1] === 'status') { console.log(JSON.stringify({ loggedIn: inn, authMethod: inn ? 'claude.ai' : 'none' })); process.exit(inn ? 0 : 1); }
console.error('fake claude: not supported'); process.exit(3);
`);
fs.writeFileSync(FAKE, `@"${process.execPath}" "${FAKE_JS}" %*\r\n`);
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
    ACORA_DATA_DIR: DATA, ACORA_PORT: String(PORT), CLAUDE_BIN: claudeBin, FAKE_CLAUDE_STATE: STATE, ACORA_TEST_ALLOW_CMD: '1',
    LLM_PREWARM: '0', WORKFLOW_AGENT_MOCK: '1', ...extra };
}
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
const up = async () => { const r = await fetch(BASE + '/api/canvases'); return r.ok || r.status === 401; }; // 서버 응답 (바탕화면 앱은 출입증 없으면 401)
const until = async (fn, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await fn(); if (v) return v; } catch {} await sleep(250); } return null; };

// CDP: 창(page) 1개에 연결해 JS 실행
async function page(match) {
  const t = await until(async () => (await (await fetch(`http://127.0.0.1:${CDP}/json`)).json()).find((p) => p.type === 'page' && match(p.url)));
  if (!t) return null;
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let n = 0; const wait = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); } };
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

// 0) 탐지 규칙 (Electron 없이)
{
  const claude = require(path.join(ROOT, 'desktop', 'claude.cjs'));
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
  fs.writeFileSync(STATE, 'out');
  const env1 = envFor(path.join(TMP, 'none', 'claude.exe'), { ACORA_HIDDEN: '1' });
  let app = launch(env1);
  let p = await page((u) => u.includes('onboarding.html'));
  ok(!!p, '없음: 안내 화면 열림', app.log.slice(-400));
  ok(await until(up), '서버 시작됨(4316)');
  const badHost = await new Promise((r) => http.get({ host: '127.0.0.1', port: PORT, path: '/api/canvases', headers: { Host: 'evil.example:' + PORT } }, (res) => { res.resume(); r(res.statusCode); }).on('error', () => r(0)));
  ok(badHost === 403, '다른 Host 헤더 거절(DNS 리바인딩)', String(badHost));
  ok(await until(() => p.ev(`document.body.dataset.state === 'missing' && !document.getElementById('s-install').hidden`)), '없음: 설치 단계 보임');
  ok((await p.ev(`document.getElementById('cmd').textContent`)) === 'irm https://claude.ai/install.ps1 | iex', '없음: 공식 설치 명령 표시');
  const second = launch(env1, []);
  const c2 = await Promise.race([second.done, sleep(10000).then(() => 'timeout')]);
  ok(c2 !== 'timeout' && app.exitCode === null, '두 번째 실행은 바로 끝나고 첫 앱은 그대로');
  p.close(); await quitApp(app, env1, '없음');

  // 1b) 설치 버튼 (가짜 설치 프로그램): 다른 설치 기다림 → 진행 표시·잠금 → 두 번째 누름 무시 → 새로 고쳐도 이어 보임 → 잠김 3번 재시도 후 안내 → 다시 시도 → 성공 → 로그인 단계 → 시간 초과
  // 설치본(ACORA_EXE)은 시험용 설치 명령이 꺼져 있음(공개 전 점검 H) → 진짜 설치가 돌지 않게 건너뜀
  if (!process.env.ACORA_EXE) {
    fs.writeFileSync(PLAN, 'lock lock lock lock'); fs.writeFileSync(RUNS, ''); fs.writeFileSync(STATE, 'out');
    fs.mkdirSync(path.join(HOME, '.claude'), { recursive: true }); fs.writeFileSync(path.join(HOME, '.claude', 'keep.txt'), 'keep');
    const envI = envFor(INST_BIN, { ACORA_HIDDEN: '1', ACORA_TEST_INSTALL_CMD: FAKE_INST, ACORA_TEST_RETRY_DELAYS: '300,300,300', ACORA_TEST_INSTALL_TIMEOUT_MS: '25000',
      FAKE_INSTALL_PLAN: PLAN, FAKE_INSTALL_RUNS: RUNS, FAKE_INSTALL_TARGET: INST_BIN, FAKE_CLAUDE_CMD: FAKE, FAKE_HANG_PID: HANG_PID });
    const runs = () => fs.readFileSync(RUNS, 'utf8').trim().split('\n').filter(Boolean);
    const starts = () => runs().filter((s) => s.startsWith('start')).length;
    const noOverlap = () => runs().every((s, i, a) => (i % 2 === 0) === s.startsWith('start')); // start/end가 번갈아 = 동시에 2개 돈 적 없음
    app = launch(envI);
    p = await page((u) => u.includes('onboarding.html'));
    ok(p && await until(() => p.ev(`document.body.dataset.state === 'missing'`)), '설치: 안내 화면(없음)', app.log.slice(-400));
    // 밖에서 도는 공식 설치 흉내 (명령줄에 install.ps1) → 앱은 시작하지 않고 기다려야 함
    const ext = spawn('powershell.exe', ['-NoProfile', '-Command', 'Start-Sleep -Seconds 6; # install.ps1'], { stdio: 'ignore' });
    mine.add(ext); ext.on('exit', () => mine.delete(ext));
    await sleep(1500);
    await p.ev(`document.getElementById('b-install').click(); true`);
    ok(await until(() => p.ev(`document.body.dataset.install === 'wait'`), 10000) && starts() === 0, '설치: 다른 설치가 돌면 시작하지 않고 기다림', String(starts()));
    ok(await until(() => p.ev(`['download','install','retry-wait'].includes(document.body.dataset.install)`), 15000), '설치: 다른 설치가 끝나면 시작');
    const ui = await p.ev(`JSON.stringify({ phase: document.getElementById('inst-phase').textContent, run: !document.getElementById('inst-run').hidden, idle: document.getElementById('inst-idle').hidden,
      dis: document.getElementById('b-install').disabled, manual: document.getElementById('manual').hidden, meta: document.getElementById('inst-meta').textContent })`);
    const u = JSON.parse(ui || '{}');
    ok(u.run && u.idle && u.dis && u.manual && /내려받는 중|설치 중|다시 시도/.test(u.phase) && u.meta.includes('지난 시간'), '설치: 진행 단계·지난 시간 크게 표시, 버튼 잠금, 직접 설치 숨김', ui);
    const id1 = await p.ev(`acora.installState().then((s) => s.id)`), id2 = await p.ev(`acora.install().then((s) => s.id)`);
    ok(id1 && id1 === id2, '설치: 두 번째 누름은 같은 설치에 붙음(새로 시작 안 함)', `${id1} ${id2}`);
    await p.ev(`location.reload(); true`); p.close(); await sleep(800);
    p = await page((u) => u.includes('onboarding.html'));
    ok(p && await until(() => p.ev(`!!document.body.dataset.install && document.body.dataset.install !== 'failed' && !document.getElementById('inst-run').hidden`), 5000), '설치: 안내 화면을 새로 고쳐도 진행 중 설치가 이어서 보임');
    ok(await until(() => p.ev(`document.body.dataset.install === 'failed'`), 30000), '설치: 잠김 반복 → 실패로 끝남');
    const ft = await p.ev(`document.getElementById('fail-text').textContent`);
    ok(starts() === 4 && noOverlap(), '설치: 잠김 → 자동 재시도 3번(총 4번), 동시 실행 없음', runs().join(','));
    ok(/다시 시작/.test(ft || '') && /백신/.test(ft || '') && (await p.ev(`!document.getElementById('b-retry').hidden && !document.getElementById('manual').hidden`)), '설치: 3번 실패 → 원인별 안내(재시작·백신) + 다시 시도 + 직접 설치 다시 보임', ft);
    ok(fs.existsSync(path.join(HOME, '.claude', 'keep.txt')), '설치: .claude 안에서 downloads 외 파일은 그대로');
    // 다시 시도: 잠김 1번 → 자동 재시도 → 성공 → 로그인 단계로 자동 이동
    fs.writeFileSync(PLAN, 'lock ok');
    await p.ev(`document.getElementById('b-retry').click(); true`);
    ok(await until(() => p.ev(`document.body.dataset.state === 'login' && !document.getElementById('s-login').hidden && document.getElementById('s-install').hidden`), 25000), '설치: 잠김 → 재시도 → 성공 → 로그인 단계로 자동 이동', runs().join(',') + ' ' + await p.ev(`document.getElementById('log').textContent`));
    ok(starts() === 6 && noOverlap() && !fs.existsSync(path.join(HOME, '.claude', 'downloads', 'claude-9.9.9-win32-x64.exe')), '설치: 재시도 1번으로 성공 (총 6번 실행)', runs().join(','));
    // 시간 초과: 끝나지 않는 설치 → 제한 시간에 중단, 앱이 띄운 프로세스만 종료
    fs.rmSync(INST_BIN); fs.writeFileSync(PLAN, 'hang');
    await p.ev(`acora.install(); true`);
    const to = await until(async () => { const s = JSON.parse(await p.ev(`acora.installState().then(JSON.stringify)`)); return s.phase === 'failed' && s; }, 40000);
    const hp = fs.existsSync(HANG_PID) ? +fs.readFileSync(HANG_PID, 'utf8') : 0;
    ok(to && to.cause === 'timeout' && to.lines.join('\n').includes('분 안에 끝나지 않아'), '설치: 제한 시간 초과 → 중단 + 안내', JSON.stringify(to).slice(0, 300));
    ok(hp > 0 && (await until(async () => !alive(hp), 5000)) === true, '설치: 시간 초과 시 앱이 띄운 설치 프로세스 종료', 'pid ' + hp);
    p.close(); await quitApp(app, envI, '설치');
  }

  // 2) 설치됨 + 로그인 안 됨 → 로그인 단계 → API 키 저장 → 앱 화면, 키는 화면에 안 보임
  const env2 = envFor(FAKE, { ACORA_HIDDEN: '1' });
  app = launch(env2);
  p = await page((u) => u.includes('onboarding.html'));
  ok(p && await until(() => p.ev(`document.body.dataset.state === 'login' && !document.getElementById('s-login').hidden && !document.getElementById('s-key').hidden`)), '로그인 안 됨: 로그인·API 키 단계 보임', app.log.slice(-400));
  const st = await p.ev(`acora.status().then(JSON.stringify)`);
  ok(st && !JSON.parse(st).ready && JSON.parse(st).version === '9.9.9 (Claude Code)', '가짜 claude 버전 인식', st);
  ok((await p.ev(`acora.saveKey('not-a-key').then((r) => r.ok)`)) === false, '잘못된 키 거절');
  await p.ev(`document.getElementById('key').value = ${JSON.stringify(KEY)}; document.getElementById('b-key').click(); true`);
  p.close();
  const keyFile = path.join(DATA, 'anthropic_key.bin');
  ok(await until(() => fs.existsSync(keyFile)), 'API 키 파일 저장됨');
  ok(fs.existsSync(keyFile) && !fs.readFileSync(keyFile).toString('latin1').includes('sk-ant-'), 'API 키 파일은 암호화됨(평문 없음)');
  const m = await page((u) => u.startsWith(BASE));
  ok(!!m, '키 저장 후 앱 화면으로 넘어감');
  if (m) {
    await until(() => m.ev(`document.readyState === 'complete'`));
    ok((await m.ev(`typeof window.acora`)) === 'undefined', '앱 화면에는 preload 기능 없음');
    const desk = await m.ev(`JSON.stringify({ keys: Object.keys(window.acoraDesktop || {}).sort(), wco: navigator.windowControlsOverlay?.visible })`);
    ok(desk === JSON.stringify({ keys: ['openArtifact', 'openClaudeSetup', 'setTheme', 'uiHeaders', 'voiceType'], wco: true }), '앱 화면: 기능 5개만(설정 2 + 승인 머리 + 아티팩트 기본 앱 보기 + 음성 입력 Win+H) + 창 틀 없음(창 버튼 오버레이)', desk);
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
    const wfR = JSON.parse(await m.ev(`fetch('/api/workflows', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ as: '@나', name: '승인 시험', flow: { nodes: [{ id: 'go', type: 'trigger.manual' }, { id: 'c', type: 'command', config: { cmd: 'Write-Output hi' } }], edges: [{ from: ['go', 'out'], to: ['c', 'in'] }] } }) }).then((r) => r.text())`));
    const outside = await fetch(`${BASE}/api/workflows/${wfR.workflow?.id}/approve`, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE }, body: JSON.stringify({ as: '@나', node: 'c' }) });
    const inside = await m.ev(`(async () => { const h = await window.acoraDesktop.uiHeaders(); const r = await fetch('/api/workflows/${wfR.workflow?.id}/approve', { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify({ as: '@나', node: 'c' }) }); return JSON.stringify({ s: r.status, len: (h['X-Acora-UI'] || '').length, inHtml: document.documentElement.outerHTML.includes(h['X-Acora-UI']) }); })()`);
    ok(outside.status === 401 && inside === JSON.stringify({ s: 200, len: 64, inHtml: false }), '명령 승인: 화면(preload 비밀값)만 200, 밖의 흉내 요청 401', `${outside.status} ${inside}`);
    ok((await m.ev(`document.documentElement.outerHTML.includes(${JSON.stringify(KEY)})`)) === false, '앱 화면에 키 없음');
    const onb = pathToFileURL(path.join(ROOT, 'desktop', 'onboarding.html')).href;
    await m.ev(`location.href = ${JSON.stringify(onb)}; true`); await sleep(800);
    ok((await m.ev(`location.origin`)) === BASE, '앱 화면에서 안내 화면(file:)으로 이동 막음');
    await m.ev(`window.open(${JSON.stringify(onb)}); true`); await sleep(500);
    ok(!(await (await fetch(`http://127.0.0.1:${CDP}/json`)).json()).some((t) => t.url.startsWith('file:')), '새 창으로도 안내 화면 못 엶');
    m.close();
  }
  ok(await until(up), '새 설정으로 서버 다시 시작됨');
  await quitApp(app, env2, '키');
  fs.unlinkSync(keyFile);

  // 3) 로그인 됨 → 안내 없이 바로 앱 화면, 창 닫기 = 트레이로 숨김
  fs.writeFileSync(STATE, 'in');
  const CHK = path.join(TMP, 'check'); fs.mkdirSync(CHK);
  const env3 = envFor(FAKE, { ACORA_TEST_CHECK_DIR: CHK }); // 시험 전용: 폴더로 검사 요청·결과 주고받기 (artifact_check 렌더 경로)
  app = launch(env3);
  const w = await page((u) => u.startsWith(BASE) || u.includes('onboarding.html'));
  ok(w && w.url.startsWith(BASE), '로그인 됨: 안내 없이 앱 화면', w?.url);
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
} finally {
  killAll();
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {}
}
console.log(`${pass}/${total} 통과`);
process.exit(pass === total ? 0 : 1);
