// 공식 Codex(codex) 찾기·로그인 상태 확인·설치·로그인 실행 (엔진 줄 약속, desktop/engines/index.cjs). 앱은 로그인 정보(토큰·키)를 읽거나 저장하지 않음 — Codex가 자기 저장소에 둠
// 공식 명령 (openai/codex @7caec30 · Orca 코드로 확인, 근거: docs/specs/engine-neutral-build-v1.md S2·C2):
//   설치(Windows PowerShell): irm https://chatgpt.com/codex/install.ps1 | iex   (안 되면 npm install -g @openai/codex)
//   설치(macOS·Linux): curl -fsSL https://chatgpt.com/codex/install.sh | sh   (안 되면 npm, openai/codex README '설치' 절 2026-12-01 확인)
//   로그인 상태: codex login status  (종료 코드 0 = 로그인됨. 글은 stderr, 버전마다 바뀜 → 판정에 안 씀)
//   로그인: codex login  (OpenAI 공식 페이지가 브라우저에서 열림) · API 키: codex login --with-api-key (키는 stdin으로)
const { spawn } = require('child_process');
const path = require('path');
const { candidates } = require('../../shared/codex-bin.cjs');
const osx = require('../../shared/os.cjs');
const { t } = require('../i18n.cjs');
const { isCmd, exists, run, testScript } = require('./util.cjs');

const INSTALL_PS = 'irm https://chatgpt.com/codex/install.ps1 | iex';
const INSTALL_SH = 'curl -fsSL https://chatgpt.com/codex/install.sh | sh';
const INSTALL_NPM = 'npm install -g @openai/codex';
const DOCS_URL = 'https://github.com/openai/codex#readme';

// 찾는 순서: CODEX_BIN → 서버와 같은 후보(shared/codex-bin.cjs, 운영체제별: 공식 설치 위치 → npm 전역 네이티브 → PATH) → (Windows만) 셔임(npm codex.cmd · PATH codex.cmd)
// 셔임만 있으면 찾기는 하되 '쓸 수 없음'으로 안내 (서버는 codex.exe만 띄움, server/engines/codex/bin.mjs)
async function findCodex({ platform = process.platform, env = process.env, home } = {}) {
  const shims = platform !== 'win32' ? [] : [path.join(env.APPDATA || '', 'npm', 'codex.cmd'), ...osx.pathDirs({ platform, env }).map((d) => path.join(d, 'codex.cmd'))];
  return [env.CODEX_BIN, ...candidates(env, home, { platform }), ...shims].find(exists) || null;
}

// 로그인 판정 = 종료 코드만. 글(stderr·stdout)은 어떤 방법인지 보여 주는 데만 (못 읽어도 판정은 같음)
function loginStatus({ code, out = '', err = '' }) {
  const signedIn = code === 0, text = err + '\n' + out;
  const apiKey = signedIn && /API key/i.test(text);
  return { loggedIn: signedIn && !apiKey, apiKey, account: signedIn && !apiKey && /ChatGPT/i.test(text) ? 'ChatGPT' : null };
}

// 상태: { bin, version, loggedIn, apiKey, account } · 못 쓰면 { version: null, error }
async function checkCodex(bin) {
  // ACORA_TEST_ALLOW_CMD=1은 시험(가짜 codex.cmd) 전용
  if (isCmd(bin) && process.env.ACORA_TEST_ALLOW_CMD !== '1') return { bin, version: null, loggedIn: false, apiKey: false, error: t('desktopCodex.err.unusableInstall') };
  const v = await run(bin, ['--version'], { timeout: 10000 });
  if (v.code !== 0) return { bin, version: null, loggedIn: false, apiKey: false, error: (v.err || v.out).trim().split(/\r?\n/)[0].slice(0, 120) || t('desktopCodex.err.runFailed') };
  return { bin, version: v.out.trim().split(/\r?\n/)[0], ...loginStatus(await run(bin, ['login', 'status'], { timeout: 10000 })) };
}

// ---------- 설치 (메인 프로세스에 1개만, 상태 모양은 Claude 설치와 같음: phase·running·cause·lines) ----------
// 공식 설치 → 실패하면(시간 초과 제외) npm이 있을 때 npm 전역 설치. 터미널 창 없음, 출력은 lines에
// 시험 전용 환경 변수: ACORA_TEST_CODEX_INSTALL_CMD(가짜 설치 .cmd·.sh, ';'로 둘이면 두 번째 = npm 자리), ACORA_TEST_INSTALL_TIMEOUT_MS
function createInstaller({ ready, onChange }) {
  let job = null, seq = 0;
  const state = () => job && { id: job.id, phase: job.phase, running: job.running, startedAt: job.startedAt, attempt: job.attempt, maxAttempts: 2, retryIn: 0, cause: job.cause || null, timeoutMs: job.timeout, lines: job.lines.slice(-200) };
  const set = (patch) => { Object.assign(job, patch); onChange(state()); };
  const log = (s) => { job.lines.push(s); if (job.lines.length > 400) job.lines.splice(0, job.lines.length - 400); onChange(state()); };

  function start() {
    if (job && job.running) return state(); // 이미 설치 중 → 그 설치에 붙음
    job = { id: ++seq, phase: 'download', running: true, startedAt: Date.now(), attempt: 0, lines: [], timeout: +(process.env.ACORA_TEST_INSTALL_TIMEOUT_MS || 10 * 60 * 1000) };
    const j = job;
    go(j).catch((e) => { if (job === j) { log(t('desktopClaude.err.generic', { message: e.message })); set({ phase: 'failed', running: false, cause: 'other' }); } });
    return state();
  }
  async function steps() {
    const test = process.env.ACORA_TEST_CODEX_INSTALL_CMD;
    if (test) return test.split(';').filter(Boolean).map((c) => ['(시험) ' + c, ...testScript(c)]);
    return installSteps();
  }
  const once = (j, file, args, opts, ms) => new Promise((resolve) => {
    const c = spawn(file, args, opts);
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; osx.killTree(c); }, Math.max(1, ms)); // 이 앱이 띄운 설치 프로세스(와 그 자식)만 종료
    const pipe = (d) => String(d).split(/\r?\n/).filter((s) => s.trim()).forEach((s) => { if (j.phase === 'download') set({ phase: 'install' }); log(s); });
    c.stdout.on('data', pipe); c.stderr.on('data', pipe);
    c.on('error', (e) => log(t('desktopInstall.log.runFailed', { message: e.message })));
    c.on('close', (code) => { clearTimeout(timer); resolve({ code: code ?? -1, timedOut }); });
  });
  async function go(j) {
    const left = () => j.startedAt + j.timeout - Date.now();
    const fail = (cause, line) => { log(line); set({ phase: 'failed', running: false, cause }); };
    let done = false;
    for (const [name, file, args, opts] of await steps()) {
      set({ phase: 'download', attempt: j.attempt + 1 });
      log('> ' + name);
      const r = await once(j, file, args, opts, left());
      if (r.timedOut) return fail('timeout', t('desktopCodex.err.installTimeout', { v: Math.round(j.timeout / 60000) }));
      if (r.code === 0) { done = true; break; }
      log(t('desktopClaude.err.installFailedCode', { code: r.code }));
    }
    if (!done) return set({ phase: 'failed', running: false, cause: 'other' });
    set({ phase: 'verify' });
    if (await ready()) { log(t('desktopInstall.log.done')); return set({ phase: 'done', running: false }); }
    fail('notfound', t('desktopCodex.err.notFoundAfterInstall'));
  }
  return { start, state };
}

// 설치 방법들 (운영체제별 한 곳): [보여 줄 이름, 실행 파일, 인자, spawn 옵션]. 공식 설치 → npm이 있을 때 npm 전역
//   win32 = PowerShell · cmd (전과 같음, npm 찾기 = where.exe) · 그 밖 = 로그인 셸(bash -lc), 프로세스 묶음(detached), npm 찾기 = PATH
async function installSteps({ platform = process.platform, env = process.env } = {}) {
  if (platform === 'win32') {
    const list = [[INSTALL_PS, 'powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', INSTALL_PS], { windowsHide: true }]];
    if ((await run('where.exe', ['npm'], { timeout: 5000 })).code === 0) list.push([INSTALL_NPM, 'cmd.exe', ['/d', '/c', INSTALL_NPM], { windowsHide: true }]);
    return list;
  }
  const P = osx.pathOf(platform), hasNpm = osx.pathDirs({ platform, env }).some((d) => exists(P.join(d, 'npm')));
  return [[INSTALL_SH, '/bin/bash', ['-lc', INSTALL_SH], { detached: true }], ...(hasNpm ? [[INSTALL_NPM, '/bin/bash', ['-lc', INSTALL_NPM], { detached: true }]] : [])];
}

// ---------- 로그인: codex login을 창 없이 띄워 둠 (브라우저에 OpenAI 로그인 페이지가 열리고, 마치면 스스로 끝남). 1개만, 10분 뒤 정리 ----------
let loginChild = null;
const killLogin = () => { const c = loginChild; loginChild = null; osx.killTree(c); };
function openLogin(bin) {
  if (loginChild) return;
  const c = loginChild = isCmd(bin) ? spawn('cmd.exe', ['/d', '/s', '/c', `""${bin}" login"`], { windowsHide: true, stdio: 'ignore', windowsVerbatimArguments: true }) : spawn(bin, ['login'], { windowsHide: true, stdio: 'ignore' });
  const t = setTimeout(() => { if (loginChild === c) killLogin(); }, 10 * 60 * 1000);
  const end = () => { clearTimeout(t); if (loginChild === c) loginChild = null; };
  c.on('exit', end); c.on('error', end);
}

// ---------- 엔진 줄 약속 ----------
function setup() {
  let bin = null; // 마지막으로 찾은 위치 (status가 정함)
  return {
    id: 'codex', label: 'Codex (GPT)', mark: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>', docsUrl: DOCS_URL, // mark = 줄 아이콘 (시안 v3 EngineRow: 육각형)
    find: findCodex,
    async status() {
      bin = await findCodex();
      const s = bin ? await checkCodex(bin) : { version: null, loggedIn: false, apiKey: false };
      return { installed: !!s.version, version: s.version, loggedIn: !!s.loggedIn, account: s.account || null, apiKey: !!s.apiKey, error: s.error || null };
    },
    installer: createInstaller,
    login() { if (!bin) return false; openLogin(bin); return true; },
    // API 키 = Codex 공식 명령에 맡김 (키는 stdin으로만, 명령줄·파일에 남기지 않음. 보관은 Codex가 함). 지우기 = codex logout
    apiKey: {
      async save(key) {
        key = String(key || '').trim();
        if (!/^sk-[\w-]{10,}$/.test(key)) return { ok: false, error: t('desktopCodex.err.keyFormat') };
        if (!bin) return { ok: false, error: t('desktopCodex.err.notFound') };
        const r = await run(bin, ['login', '--with-api-key'], { timeout: 20000, input: key + '\n' });
        return r.code === 0 ? { ok: true } : { ok: false, error: t('desktopCodex.err.saveFailedCode', { code: r.code }) };
      },
      async clear() { if (bin) await run(bin, ['logout'], { timeout: 20000 }); return { ok: true }; },
    },
    serverEnv: () => ({}), // 서버가 같은 후보에서 스스로 찾음 (못 찾았으면 부를 때마다 다시 → 설치 뒤 서버를 다시 띄울 필요 없음)
    sig: () => '',
    stop: killLogin,
  };
}

module.exports = { findCodex, checkCodex, loginStatus, createInstaller, installSteps, openLogin, setup, INSTALL_PS, INSTALL_SH, INSTALL_NPM, DOCS_URL };
