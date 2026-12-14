// 공식 Claude Code(claude) 찾기·로그인 상태 확인·설치·로그인 실행. 앱은 로그인 정보(토큰)를 읽거나 저장하지 않음
// 공식 명령 (2026-11-22 확인):
//   설치(Windows PowerShell): irm https://claude.ai/install.ps1 | iex      — https://code.claude.com/docs/en/setup
//   설치(macOS·Linux): curl -fsSL https://claude.ai/install.sh | bash        — 같은 문서 (2026-12-01 확인, 위치 ~/.local/bin/claude)
//   로그인 상태: claude auth status  (JSON, 로그인=종료코드 0, 아님=1)  — https://code.claude.com/docs/en/cli-reference
//   로그인: claude auth login  (Anthropic 공식 페이지가 브라우저에서 열림)
const { execFile, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { isCmd, exists, sleep, run, testScript } = require('./util.cjs');
const claudePaths = require('../../shared/claude-bin.cjs');
const osx = require('../../shared/os.cjs');
const { t } = require('../i18n.cjs');

const INSTALL_PS = 'irm https://claude.ai/install.ps1 | iex';
const INSTALL_SH = 'curl -fsSL https://claude.ai/install.sh | bash';
const DOCS_URL = 'https://code.claude.com/docs/en/setup';

// npm 전역 설치의 claude.cmd → 같은 패키지의 claude.exe (서버가 .cmd를 바로 실행할 수 없어서)
function preferExe(f) {
  if (!isCmd(f)) return f;
  const exe = path.join(path.dirname(f), 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe');
  return exists(exe) ? exe : f;
}

// 찾는 순서: CLAUDE_BIN → 서버와 같은 후보(shared/claude-bin.cjs, 운영체제별) → (Windows만) PATH(where claude, 실행 파일만·현재 폴더 제외) → npm .cmd → WinGet
async function findClaude({ platform = process.platform, env = process.env, home = os.homedir() } = {}) {
  const list = [env.CLAUDE_BIN, ...claudePaths.candidates({ platform, env, home })];
  if (platform !== 'win32') return list.find(exists) || null; // macOS·Linux: 후보에 PATH(로그인 셸 PATH를 들여온 뒤)까지 있음, 셔임 없음
  const appdata = env.APPDATA || path.join(home, 'AppData', 'Roaming');
  const local = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  const w = await run('where.exe', ['claude'], { timeout: 5000 });
  const cwd = path.resolve(process.cwd()).toLowerCase();
  if (w.code === 0) list.push(...w.out.split(/\r?\n/).map((s) => s.trim())
    .filter((f) => /\.(exe|cmd|bat)$/i.test(f) && path.dirname(path.resolve(f)).toLowerCase() !== cwd) // 확장자 없는 npm 셸 스크립트·현재 폴더 제외
    .sort((a, b) => isCmd(a) - isCmd(b)));
  list.push(path.join(appdata, 'npm', 'claude.cmd'), path.join(local, 'Microsoft', 'WinGet', 'Links', 'claude.exe'));
  const f = list.find(exists);
  return f ? preferExe(f) : null;
}

// 상태: { bin, version, loggedIn, authMethod, how } — how: 판정 방법(auth-status | credentials-file)
async function checkClaude(bin) {
  // 서버는 .cmd를 안전하게 실행할 수 없음(인자에 JSON·긴 지시문) → 준비 안 됨으로 안내. ACORA_TEST_ALLOW_CMD=1은 시험(가짜 claude.cmd) 전용
  if (isCmd(bin) && process.env.ACORA_TEST_ALLOW_CMD !== '1')
    return { bin, version: null, loggedIn: false, error: t('desktopClaude.err.notExe', { bin }) };
  const v = await run(bin, ['--version']);
  if (v.code !== 0) return { bin, version: null, loggedIn: false, error: (v.err || v.out).trim().slice(0, 300) || t('desktopClaude.err.runFailed') };
  const version = v.out.trim().split(/\r?\n/)[0];
  const env = { ...process.env }; delete env.ANTHROPIC_API_KEY; // 구독 로그인 여부만 봄
  const a = await run(bin, ['auth', 'status'], { env });
  let j = null; try { j = JSON.parse(a.out); } catch {}
  if (j && typeof j === 'object') return { bin, version, loggedIn: a.code === 0, authMethod: j.authMethod || null, plan: typeof j.subscriptionType === 'string' && j.subscriptionType ? j.subscriptionType : null, how: 'auth-status' };
  // 옛 버전(auth status 없음): 로그인 파일이 있는지만 봄 (내용은 읽지 않음)
  const cred = path.join(process.env.USERPROFILE || os.homedir(), '.claude', '.credentials.json');
  return { bin, version, loggedIn: exists(cred), authMethod: null, how: 'credentials-file' };
}

// ---------- 설치 (메인 프로세스에 1개만 — 안내 화면을 새로 고쳐도 같은 설치에 다시 붙음) ----------
// 실패 원인 '파일 잠김': 다른 설치·백신이 %USERPROFILE%\.claude\downloads 의 파일을 잡고 있을 때 (11-22 새 계정 시험에서 실제 발생)
const LOCK_RE = /사용 중|다른 프로세스|액세스가 거부|being used by another process|access (is )?denied|locked|EBUSY|EPERM|sharing violation/i;
const downloadsDir = () => path.join(process.env.USERPROFILE || os.homedir(), '.claude', 'downloads');

// downloads 폴더만 지움. 지우지 못하면(누가 잡고 있음) false
function clearDownloads() {
  try { fs.rmSync(downloadsDir(), { recursive: true, force: true }); return true; } catch { return false; }
}

// 이 앱 밖에서 도는 공식 설치: install.ps1/install.cmd 를 실행 중인 프로세스, 또는 downloads 폴더 안의 실행 파일(설치 프로그램 본체)
function externalInstallers() {
  if (process.platform !== 'win32') return Promise.resolve([]); // 동시 설치·잠김 확인은 Windows 일
  const dl = downloadsDir().toLowerCase() + path.sep;
  const ps = 'Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID } | Select-Object ProcessId,ExecutablePath,CommandLine | ConvertTo-Json -Compress';
  return new Promise((resolve) => execFile('powershell.exe', ['-NoProfile', '-Command', ps], { timeout: 20000, windowsHide: true, maxBuffer: 32 << 20 }, (_err, out) => {
    let list = []; try { list = [].concat(JSON.parse(out) || []); } catch {}
    resolve(list.filter((p) => /install\.(ps1|cmd)/i.test(p.CommandLine || '') || (p.ExecutablePath || '').toLowerCase().startsWith(dl)).map((p) => p.ProcessId));
  }));
}

// 설치 작업. ready(): 설치 뒤 claude를 찾아 실행되면 true. onChange(상태): 화면에 알림
// 시험 전용 환경 변수: ACORA_TEST_INSTALL_CMD(가짜 설치 .cmd·.sh), ACORA_TEST_RETRY_DELAYS(ms,ms,ms), ACORA_TEST_INSTALL_TIMEOUT_MS
function createInstaller({ ready, onChange }) {
  let job = null, seq = 0;
  const state = () => job && { id: job.id, phase: job.phase, running: job.running, startedAt: job.startedAt, attempt: job.attempt, maxAttempts: job.delays.length + 1,
    retryIn: job.retryIn || 0, cause: job.cause || null, timeoutMs: job.timeout, lines: job.lines.slice(-200) };
  const set = (patch) => { Object.assign(job, patch); onChange(state()); };
  const log = (s) => { job.lines.push(s); if (job.lines.length > 400) job.lines.splice(0, job.lines.length - 400); onChange(state()); };

  function start() {
    if (job && job.running) return state(); // 이미 설치 중 → 새로 시작하지 않고 그 설치에 붙음
    const env = process.env;
    job = { id: ++seq, phase: 'check', running: true, startedAt: Date.now(), attempt: 0, lines: [], child: null,
      delays: (env.ACORA_TEST_RETRY_DELAYS || '5000,15000,30000').split(',').map(Number), timeout: +(env.ACORA_TEST_INSTALL_TIMEOUT_MS || 10 * 60 * 1000) };
    run(job).catch((e) => fail(job, 'other', t('desktopClaude.err.generic', { message: e.message })));
    return state();
  }
  function fail(j, cause, line) { if (job !== j) return; if (line) log(line); set({ phase: 'failed', running: false, cause, child: null }); }

  // 설치 1회. 출력이 처음 나오면 내려받기는 끝난 것(공식 설치는 내려받는 동안 출력이 없음) → '설치 중'
  function once(j, ms) {
    return new Promise((resolve) => {
      const test = process.env.ACORA_TEST_INSTALL_CMD;
      const [file, args, opts] = test ? testScript(test) : installCommand();
      const c = spawn(file, args, opts);
      j.child = c;
      let out = '', timedOut = false;
      const timer = setTimeout(() => { timedOut = true; osx.killTree(c); }, Math.max(1, ms)); // 이 앱이 띄운 설치 프로세스(와 그 자식)만 종료
      const pipe = (d) => { out += d; String(d).split(/\r?\n/).filter((s) => s.trim()).forEach((s) => { if (j.phase === 'download') set({ phase: 'install' }); log(s); }); };
      c.stdout.on('data', pipe); c.stderr.on('data', pipe);
      c.on('error', (e) => { out += e.message; log(t('desktopInstall.log.runFailed', { message: e.message })); });
      c.on('close', (code) => { clearTimeout(timer); j.child = null; resolve({ code: code ?? -1, out, timedOut }); });
    });
  }

  async function run(j) {
    const left = () => j.startedAt + j.timeout - Date.now();
    const timeoutMsg = t('desktopClaude.err.installTimeout', { v: Math.round(j.timeout / 60000) });
    // 1) 다른 곳에서 설치가 돌고 있으면 끝날 때까지 기다림. 아무도 안 쓰는 지난 내려받기 파일은 지움
    let waited = false;
    for (;;) {
      const pids = await externalInstallers();
      if (!pids.length && clearDownloads()) break;
      if (!waited) { waited = true; set({ phase: 'wait' }); log(t('desktopInstall.log.waitOther')); }
      if (left() <= 0) return fail(j, 'timeout', timeoutMsg);
      await sleep(Math.min(3000, left()));
    }
    if (waited && await ready()) return set({ phase: 'done', running: false }); // 다른 설치가 이미 끝냄
    // 2) 공식 설치 실행. 파일 잠김이면 기다렸다가 downloads 정리 후 다시 (최대 3번)
    for (let attempt = 1; ; attempt++) {
      set({ phase: 'download', attempt, retryIn: 0 });
      log('> ' + (process.env.ACORA_TEST_INSTALL_CMD ? '(시험) ' + process.env.ACORA_TEST_INSTALL_CMD : installCommand()[3]) + (attempt > 1 ? t('desktopInstall.log.retry', { v: attempt - 1, n: j.delays.length }) : ''));
      const r = await once(j, left());
      if (r.timedOut) return fail(j, 'timeout', timeoutMsg);
      if (r.code === 0) break;
      if (!LOCK_RE.test(r.out)) return fail(j, 'other', t('desktopClaude.err.installFailedCode', { code: r.code }));
      if (attempt > j.delays.length) return fail(j, 'locked', t('desktopClaude.err.installLocked', { n: j.delays.length }));
      const wait = j.delays[attempt - 1];
      if (wait >= left()) return fail(j, 'timeout', timeoutMsg);
      set({ phase: 'retry-wait', retryIn: wait });
      log(t('desktopInstall.log.locked', { v: Math.round(wait / 1000) }));
      await sleep(wait);
      if (!clearDownloads()) log(t('desktopInstall.log.cleanPending'));
    }
    // 3) 확인: 공식 위치(~/.local/bin/claude(.exe))까지 바로 찾음 — PATH가 아직 안 바뀌어도 됨
    set({ phase: 'verify' });
    if (await ready()) { log(t('desktopInstall.log.done')); return set({ phase: 'done', running: false }); }
    fail(j, 'notfound', t('desktopClaude.err.notFoundAfterInstall'));
  }
  return { start, state };
}

// 공식 설치 명령 (운영체제별 한 곳): [실행 파일, 인자, spawn 옵션, 기록에 보일 글]
//   win32 = PowerShell 한 줄 (창 없음, 전과 같음) · 그 밖 = 로그인 셸(bash -lc)로 공식 install.sh, 프로세스 묶음(detached)으로 띄워 시간 초과 때 묶음째 끝냄
function installCommand(platform = process.platform) {
  if (platform === 'win32') return ['powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', INSTALL_PS], { windowsHide: true }, INSTALL_PS];
  return ['/bin/bash', ['-lc', INSTALL_SH], { detached: true }, INSTALL_SH];
}

// 공식 로그인: claude auth login (브라우저에 Anthropic 로그인 페이지가 열림)
//   win32 = 새 콘솔 창 (전과 같음) · 그 밖 = 창 없이 띄워 둠 (Codex 로그인과 같은 방식, 브라우저에서 마치면 스스로 끝남)
function openLogin(bin, platform = process.platform) {
  if (platform !== 'win32') { spawn(bin, ['auth', 'login'], { detached: true, stdio: 'ignore' }).unref(); return; }
  spawn('cmd.exe', ['/d', '/c', `start "Claude 로그인" "${bin}" auth login`], { detached: true, stdio: 'ignore', windowsVerbatimArguments: true }).unref();
}

// ---------- 엔진 줄 약속 (desktop/engines/index.cjs): 위 함수들을 그대로 묶음 ----------
// API 키: Electron safeStorage(Windows DPAPI)로 암호화해 데이터 폴더에. 서버에는 환경변수로만 넘김 (서버가 claude 프로세스에만 줌)
function setup({ safeStorage, dataDir }) {
  const KEY_FILE = path.join(dataDir, 'anthropic_key.bin');
  const readKey = () => { try { return safeStorage.decryptString(fs.readFileSync(KEY_FILE)); } catch { return ''; } };
  let bin = null; // 마지막으로 찾은 위치 (status가 정함)
  return {
    id: 'claude', label: 'Claude Code', mark: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6v12"/><path d="M17.196 9 6.804 15"/><path d="m6.804 9 10.392 6"/></svg>', docsUrl: DOCS_URL, // mark = 줄 아이콘 (시안 v3 EngineRow: 별표)
    find: findClaude,
    async status() {
      bin = await findClaude();
      const s = bin ? await checkClaude(bin) : { version: null, loggedIn: false };
      return { installed: !!s.version, version: s.version, loggedIn: !!s.loggedIn, account: s.plan ? 'Claude ' + s.plan[0].toUpperCase() + s.plan.slice(1) : null, apiKey: !!readKey(), error: s.error || null }; // apiKey: 복호화에 성공해야 '저장됨'
    },
    installer: createInstaller,
    login() { if (!bin) return false; openLogin(bin); return true; },
    apiKey: {
      save(key) {
        key = String(key || '').trim();
        if (!/^sk-ant-[\w-]{10,}$/.test(key)) return { ok: false, error: t('desktopClaude.err.keyFormat') };
        if (!safeStorage.isEncryptionAvailable()) return { ok: false, error: t('desktopClaude.err.noEncryption') };
        fs.writeFileSync(KEY_FILE, safeStorage.encryptString(key));
        return { ok: true };
      },
      clear() { try { fs.unlinkSync(KEY_FILE); } catch {} return { ok: true }; },
    },
    // 서버(자식)에 넘길 환경: 찾은 위치 + 내 API 키 (서버가 받아 claude 프로세스에만 ANTHROPIC_API_KEY로 넘김). sig = 이 값이 바뀌었는지 (바뀌면 서버를 다시 띄움)
    serverEnv() { const key = readKey(); return { ...(bin ? { CLAUDE_BIN: bin } : {}), ...(key ? { ACORA_ANTHROPIC_API_KEY: key } : {}) }; },
    sig() { return `${bin || ''}|${readKey() ? fs.statSync(KEY_FILE).mtimeMs : ''}`; },
  };
}

module.exports = { findClaude, checkClaude, createInstaller, installCommand, openLogin, setup, INSTALL_PS, INSTALL_SH, DOCS_URL };
