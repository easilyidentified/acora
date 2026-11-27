// Acora 바탕화면 앱: 서버(server.mjs)를 자식 프로세스로 띄우고 창을 엶. 창을 닫으면 트레이로 숨음(예약 Workflow 계속)
// Claude 준비가 안 됐으면 첫 실행 안내(onboarding.html)를 먼저 보여 줌
const { app, BrowserWindow, Tray, Menu, ipcMain, safeStorage, shell, nativeImage, session, net: enet, powerSaveBlocker } = require('electron');
// 11-27 공개 전 점검 H: 설치본에서는 개발·시험용 환경변수를 맨 처음 한 곳에서 지움 (권한 모드 강제·가짜 claude·가짜 서버 주소 등이 설치본에서 먹히지 않게)
// 남기는 것: ACORA_DATA_DIR(데이터 폴더) · ACORA_PORT · ACORA_HIDDEN(시작 프로그램)
const DEV_ENV = /^(ACORA_TEST_|ACORA_SUPABASE_|ACORA_COMMUNITY_|WORKFLOW_|WFCHAT_|AGENT_|FAKE_CLAUDE|LLM_)|^(DIST_DIR|ACORA_RELEASES_REPO|CLAUDE_BIN|APP_AUTO_EXIT_MS|ACORA_UI_SECRET|ACORA_API_TOKEN|ACORA_DESKTOP|ACORA_ANTHROPIC_API_KEY|PORT|ELECTRON_RUN_AS_NODE)$/;
if (app.isPackaged) for (const k of Object.keys(process.env)) if (DEV_ENV.test(k)) delete process.env[k];
const { fork, execFile } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const claude = require('./claude.cjs');

const ROOT = path.resolve(__dirname, '..');
const DATA = process.env.ACORA_DATA_DIR || path.join(process.env.APPDATA || path.join(os.homedir(), '.config'), 'Acora', 'data');
const PREF_PORT = +(process.env.ACORA_PORT || 4310);
const ONBOARD = path.join(__dirname, 'onboarding.html');
const ONBOARD_URL = require('url').pathToFileURL(ONBOARD).href;
const KEY_FILE = path.join(DATA, 'anthropic_key.bin'); // safeStorage(Windows DPAPI)로 암호화한 API 키
const STATE_FILE = path.join(DATA, 'desktop.json'); // 창 크기·위치

fs.mkdirSync(DATA, { recursive: true });
app.setPath('userData', path.join(DATA, 'electron'));
app.setAppUserModelId('Acora');
if (!app.requestSingleInstanceLock()) app.exit(0); // 두 번째 실행은 기존 창만 앞으로

// 화면 비밀값: 실행마다 새로. 서버에는 환경변수로만(명령줄 X — 다른 프로세스가 명령줄을 읽을 수 있음), 화면에는 preload(IPC)로만. 명령 단계 승인 경계 (server/uisecret.mjs)
const UI_SECRET = crypto.randomBytes(32).toString('hex');
const API_TOKEN = crypto.randomBytes(32).toString('hex'); // API 출입증 (공개 전 점검 G, server/uisecret.mjs): 화면은 쿠키로, 메인 프로세스는 머리로
let win = null, tray = null, server = null, origin = '', serverEnvSig = '', quitting = false, stopped = false, restarts = 0, claudeBin = null;

// ---------- 서버 ----------
const portFree = (port) => new Promise((r) => { const s = net.createServer().once('error', () => r(false)).once('listening', () => s.close(() => r(true))).listen(port, '127.0.0.1'); });
const randomPort = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });

function readKey() {
  try { return safeStorage.decryptString(fs.readFileSync(KEY_FILE)); } catch { return ''; }
}
function serverEnv() {
  const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1', ACORA_DATA_DIR: DATA, ACORA_DESKTOP: '1' }; // ACORA_DESKTOP: 서버가 artifact_check를 켬 (IPC 대상이 이 앱임)
  delete env.APP_AUTO_EXIT_MS; delete env.ACORA_ANTHROPIC_API_KEY;
  env.ACORA_UI_SECRET = UI_SECRET; env.ACORA_API_TOKEN = API_TOKEN;
  if (claudeBin) env.CLAUDE_BIN = claudeBin;
  const key = readKey();
  if (key) env.ACORA_ANTHROPIC_API_KEY = key; // 서버가 받아 claude 프로세스에만 ANTHROPIC_API_KEY로 넘김
  return env;
}
const sigOf = (env) => `${env.CLAUDE_BIN || ''}|${env.ACORA_ANTHROPIC_API_KEY ? fs.statSync(KEY_FILE).mtimeMs : ''}`;

async function startServer() {
  const port = origin ? +new URL(origin).port : ((await portFree(PREF_PORT)) ? PREF_PORT : await randomPort());
  const env = { ...serverEnv(), PORT: String(port) };
  serverEnvSig = sigOf(env);
  const child = fork(path.join(ROOT, 'server.mjs'), [], { cwd: ROOT, env, execPath: process.execPath, stdio: ['ignore', 'pipe', 'pipe', 'ipc'], windowsHide: true });
  server = child;
  child.stdout.on('data', (d) => process.stdout.write('[server] ' + d));
  child.stderr.on('data', (d) => process.stderr.write('[server] ' + d));
  child.on('exit', (code) => {
    if (server !== child) return;
    server = null;
    if (!quitting && restarts++ < 3) { console.error('[Acora] 서버 종료(' + code + ') → 다시 시작'); setTimeout(startServer, 1000); }
  });
  child.on('message', (m) => onServerMessage(child, m));
  origin = `http://127.0.0.1:${port}`;
  await session.defaultSession.cookies.set({ url: origin, name: 'acora_t', value: API_TOKEN, httpOnly: true, sameSite: 'strict' }).catch((e) => console.error('[Acora] 출입증 쿠키 실패', e));
  for (let i = 0; i < 120; i++) { // 최대 30초
    try { if ((await fetch(origin + '/api/canvases', { headers: { 'X-Acora-Token': API_TOKEN } })).ok) { restarts = 0; return true; } } catch {}
    if (server !== child) return false;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

// 깨끗한 종료: IPC로 'quit'(AI 프로세스 정리) → 3초 안에 안 끝나면 프로세스 트리 강제 종료
function stopServer() {
  const child = server; server = null;
  if (!child || child.exitCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    const t = setTimeout(() => execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], () => resolve()), 3000);
    child.once('exit', () => { clearTimeout(t); resolve(); });
    try { child.send('quit'); } catch { child.kill(); }
  });
}
// Claude 설정(위치·API 키)이 바뀌었으면 서버를 새 환경으로 다시 시작
async function applyConfig() {
  if (sigOf(serverEnv()) === serverEnvSig && server) return;
  await stopServer(); await startServer();
}

// ---------- 아티팩트 검사 (서버 artifact_check 도구 → IPC): 숨은 창에서 실제 화면처럼 렌더, 오류 수집·캡처, 닫기 ----------
// 서버(자식)가 보낸 {type:'acora:check', id, html, csp}만 받음. 창은 offscreen·sandbox·노드 없음·preload 없음, 임시(메모리) 세션,
// 요청은 앱 서버 주소의 이 문서와 /lib/ 만 통과(나머지 전부 차단), 이동·새 창·권한 거절. 동시 1개, 10초 상한
const CHECK_MS = 10000, CHECK_WAIT_MS = 2500;
let checkChain = Promise.resolve();
function onServerMessage(child, m) {
  if (!m || m.type !== 'acora:check' || child !== server) return;
  checkChain = checkChain.then(() => checkArtifact(m).catch((e) => ({ ok: false, error: '검사 실패: ' + e.message })))
    .then((r) => { try { child.send({ type: 'acora:check-result', id: m.id, ...r }); } catch {} });
}
// 검사용 세션은 하나만 (메모리 세션, 검사마다 저장소 비움). 핸들러는 한 번만 걸고 지금 검사(chk)를 가리킴
let chk = null, checkSes = null;
function checkSession() {
  if (checkSes) return checkSes;
  const ses = checkSes = session.fromPartition('acora-check'); // persist: 없음 = 메모리 세션
  const deny = (request) => { try { chk?.warn('차단된 요청: ' + new URL(request.url).host); } catch {} return new Response('', { status: 403 }); };
  ses.protocol.handle('http', (request) => {
    let u; try { u = new URL(request.url); } catch { return deny(request); }
    if (!chk || u.origin !== origin) return deny(request);
    if (u.pathname === chk.docPath) return new Response(chk.html, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': chk.csp, 'X-Content-Type-Options': 'nosniff' } });
    if (/^\/lib\/[\w./-]+$/.test(u.pathname) && !u.pathname.includes('..')) return enet.fetch(u.href, { bypassCustomProtocolHandlers: true });
    return deny(request);
  });
  ses.protocol.handle('https', deny);
  ses.webRequest.onBeforeRequest((d, cb) => { let ok = false; try { ok = new URL(d.url).origin === origin || /^(data|blob):/.test(d.url); } catch {} cb({ cancel: !ok }); });
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  return ses;
}
async function checkArtifact({ html, csp }) {
  if (typeof html !== 'string' || typeof csp !== 'string' || !origin) return { ok: false, error: '잘못된 검사 요청' };
  if (!csp.startsWith('sandbox allow-scripts')) csp = 'sandbox allow-scripts; ' + csp; // 서버 값을 그대로 믿지 않음: 격리(sandbox)는 항상
  const ses = checkSession();
  const docPath = '/__acora_check/' + crypto.randomBytes(8).toString('hex');
  const errors = [], warnings = [];
  const add = (list, t) => { if (list.length < 20) list.push(String(t).slice(0, 300)); };
  chk = { html, csp, docPath, warn: (t) => add(warnings, t) }; // 동시 1개라 지금 검사 하나만
  let w = null;
  const work = (async () => {
    w = new BrowserWindow({ show: false, width: 1280, height: 900, useContentSize: true, webPreferences: { offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, spellcheck: false, backgroundThrottling: false, session: ses } });
    const wc = w.webContents;
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.on('will-navigate', (e) => e.preventDefault());
    wc.on('will-redirect', (e) => e.preventDefault());
    wc.on('will-attach-webview', (e) => e.preventDefault());
    wc.on('render-process-gone', (_e, d) => add(errors, '화면 프로세스 종료: ' + (d?.reason || '')));
    wc.on('console-message', (e, level, message) => { // Electron 신형은 이벤트 하나({level, message}), 구형은 (e, level, message)
      const lv = e && e.message !== undefined ? e.level : level, msg = e && e.message !== undefined ? e.message : message;
      if (lv === 'error' || lv === 3) add(errors, msg); else if (lv === 'warning' || lv === 2) add(warnings, msg);
    });
    await w.loadURL(origin + docPath).catch((e) => add(errors, '불러오기 실패: ' + e.message));
    await new Promise((r) => setTimeout(r, CHECK_WAIT_MS));
    let size = null;
    try { size = await wc.executeJavaScript('({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight })'); } catch {}
    if (size && size.w > 1290) add(warnings, '가로로 넘침: 화면 1280보다 넓음 (' + size.w + ')');
    if (size && size.h > 900) { w.setContentSize(1280, Math.min(size.h, 2400)); await new Promise((r) => setTimeout(r, 400)); } // 긴 화면은 끝까지 한 장
    let png = '';
    try { let img = await wc.capturePage(); if (img.getSize().width > 1024) img = img.resize({ width: 1024 }); png = img.toPNG().toString('base64'); } catch (e) { add(warnings, '캡처 실패: ' + e.message); }
    return { ok: true, errors, warnings, size, png };
  })();
  let timer;
  const cap = new Promise((r) => { timer = setTimeout(() => r({ ok: true, errors, warnings: [...warnings, '시간 초과(10초): 도중까지의 결과'], size: null, png: '' }), CHECK_MS); });
  try { return await Promise.race([work, cap]); }
  finally { clearTimeout(timer); try { if (w && !w.isDestroyed()) w.destroy(); } catch {} chk = null; try { await ses.clearStorageData(); await ses.clearCache(); } catch {} }
}
// 시험 전용(ACORA_TEST_CHECK_DIR): 폴더의 req-*.json({html,csp})을 렌더해 res-*.json으로 씀 (서버·IPC 없이 렌더 경로만 시험). csp 안의 __ORIGIN__은 앱 서버 주소로 바꿈
if (process.env.ACORA_TEST_CHECK_DIR && !app.isPackaged) {
  const dir = process.env.ACORA_TEST_CHECK_DIR, seen = new Set();
  setInterval(() => { try { for (const f of fs.readdirSync(dir)) { const m = /^req-(.+)\.json$/.exec(f); if (!m || seen.has(f) || !origin) continue; seen.add(f);
    const req = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    checkChain = checkChain.then(() => checkArtifact({ html: req.html, csp: req.csp.split('__ORIGIN__').join(origin) }).catch((e) => ({ ok: false, error: e.message }))).then((r) => fs.writeFileSync(path.join(dir, 'res-' + m[1] + '.json'), JSON.stringify(r))); } } catch {} }, 300).unref();
}

// ---------- Claude 상태 ----------
async function status() {
  claudeBin = await claude.findClaude();
  const s = claudeBin ? await claude.checkClaude(claudeBin) : { bin: null, version: null, loggedIn: false };
  const apiKey = !!readKey(); // 복호화에 성공해야 '저장됨'
  return { ...s, apiKey, ready: !!s.version && (s.loggedIn || apiKey), installCmd: claude.INSTALL_PS, docsUrl: claude.DOCS_URL, canEncrypt: safeStorage.isEncryptionAvailable() };
}

// ---------- 창 ----------
const readState = () => { try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch { return {}; } };
let saveT = null;
const saveBounds = () => { clearTimeout(saveT); saveT = setTimeout(() => { if (win && !win.isMinimized()) fs.writeFileSync(STATE_FILE, JSON.stringify({ ...readState(), bounds: win.getNormalBounds(), maximized: win.isMaximized() })); }, 400); };

const icon = () => nativeImage.createFromPath(path.join(ROOT, 'build', 'icon.ico')); // build/make-icon.mjs로 만든 A 아이콘 (창·트레이)

// 화면 안에서 갈 수 있는 곳 = 서버 주소만. 안내 화면(file:)은 메인 프로세스의 loadFile로만 들어감 (앱 화면의 링크로 preload 기능에 닿지 못하게)
// 위 줄(44px) 색(= CSS --side·--top: 어두움 #262628 · 밝음 #fafafa)과 같은 창 버튼 영역
const OVERLAY = { dark: { color: '#262628', symbolColor: '#b0b0b6', height: 44 }, light: { color: '#fafafa', symbolColor: '#52525b', height: 44 } };
const allowed = (url) => { try { return new URL(url).origin === origin; } catch { return false; } };
// 앱 파일 주소면 그 앱 폴더 주소 (origin/api/apps/<id>/<버전>/), 아니면 null
const appDir = (url) => { try { const u = new URL(url); const m = u.origin === origin && u.pathname.match(/^\/api\/apps\/[^/]+\/[^/]+\//); return m ? origin + m[0] : null; } catch { return null; } };

function createWindow() {
  const st = readState();
  win = new BrowserWindow({ width: 1280, height: 820, ...(st.bounds || {}), minWidth: 900, minHeight: 600, title: 'Acora', backgroundColor: getTheme() === 'light' ? '#ffffff' : '#1f1f21', icon: icon(), show: false,
    titleBarStyle: 'hidden', titleBarOverlay: OVERLAY[getTheme()], // 창 틀 없음 + Windows 기본 창 버튼(최소화·최대화·닫기)은 그대로, 위 줄 색에 맞춤
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false } });
  if (st.maximized) win.maximize();
  win.on('page-title-updated', (e) => e.preventDefault()); // 제목은 'Acora' 고정
  win.on('resize', saveBounds); win.on('move', saveBounds);
  win.on('close', (e) => { if (!quitting) { e.preventDefault(); win.hide(); } }); // 닫기 = 트레이로
  win.webContents.setWindowOpenHandler(({ url, referrer }) => { if (/^https?:/i.test(url) && !allowed(url) && !appDir(referrer?.url)) shell.openExternal(url); return { action: 'deny' }; }); // 앱 iframe이 연 창은 바깥 브라우저로도 안 엶
  win.webContents.on('will-navigate', (e, url) => {
    if (appDir(e.initiator?.url)) { e.preventDefault(); return; } // 앱 iframe이 시킨 최상위 이동 거부 (sandbox도 막음, 한 번 더)
    if (!allowed(url)) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); }
  });
  // 하위 틀(iframe) 이동 규칙 (11-27 공개 전 점검 F: 앱 안 내용이 주소에 데이터를 실어 밖으로 나가는 길을 한 규칙으로 막음)
  //   - 호스트 화면(맨 위 틀)이 연 것은 그대로 (주소 아티팩트·보드 칸 등 사람이 넣은 외부 주소)
  //   - 앱 iframe(/api/apps/<id>/<버전>/…)은 자기 폴더 안으로만 (앱 규격 3·6절)
  //   - 앱 서버 문서·srcdoc·빈 틀(= AI 아티팩트·블록·앱)은 앱 서버 밖으로 못 감. 이미 외부 사이트인 틀(주소 아티팩트)은 그 안에서 자유 (우리 데이터가 없음)
  const local = (u) => { const x = String(u || ''); return !x || /^(about:|data:|blob:)/i.test(x) || allowed(x); };
  win.webContents.on('will-frame-navigate', (e) => {
    if (e.isMainFrame) return;
    const mf = win.webContents.mainFrame, by = e.initiator;
    if (by && by.processId === mf.processId && by.routingId === mf.routingId) return;
    const dir = appDir(e.frame?.url) || appDir(by?.url);
    if (dir) { if (!String(e.url || '').startsWith(dir)) e.preventDefault(); return; }
    if (!local(e.url) && (local(e.frame?.url) || local(by?.url))) e.preventDefault();
  });
  win.webContents.on('will-redirect', (e, url) => { if (!allowed(url)) e.preventDefault(); });
  win.webContents.on('will-attach-webview', (e) => e.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_wc, _perm, cb) => cb(false)); // 카메라·알림 등 권한 요청은 모두 거절
  win.once('ready-to-show', () => { if (process.env.ACORA_HIDDEN !== '1' && !process.argv.includes('--hidden')) win.show(); }); // --hidden = 컴퓨터 켤 때 자동 시작 (트레이에만)
}
// 마지막으로 정한 테마 (앱 화면이 setTheme으로 알려 줌). 트레이·메뉴에서 연 첫 실행 안내도 같은 테마로. 다음 실행을 위해 userData에 남김
const THEME_FILE = () => path.join(app.getPath('userData'), 'theme.txt');
let lastTheme = null;
const getTheme = () => { if (lastTheme === null) { try { lastTheme = fs.readFileSync(THEME_FILE(), 'utf8').trim() === 'light' ? 'light' : 'dark'; } catch { lastTheme = 'dark'; } } return lastTheme; };
const setLastTheme = (t) => { t = t === 'light' ? 'light' : 'dark'; if (t === lastTheme) return; lastTheme = t; try { fs.writeFileSync(THEME_FILE(), t); } catch {} };
const showOnboarding = (fromSettings, theme = getTheme()) => win.loadFile(ONBOARD, { query: { ...(fromSettings ? { from: 'settings' } : {}), ...(theme === 'light' ? { theme: 'light' } : {}) } });
const showMain = () => win.loadURL(origin + '/');
// 11-26 봇이 알아서 일하려면 (그록봇식, 내 PC가 켜져 있을 때): 트레이 체크 2개. 둘 다 기본 꺼짐, 사용자가 켬
// - 컴퓨터 켤 때 시작: Windows 로그인 항목 (창 없이 트레이로, --hidden)
// - 잠자기 막기: 시스템 잠자기만 막음(화면은 꺼짐) → 밤사이 루틴·긴 작업이 멈추지 않음. 설정은 STATE_FILE keepAwake
let awakeId = null;
const setKeepAwake = (on) => {
  if (on && awakeId == null) awakeId = powerSaveBlocker.start('prevent-app-suspension');
  if (!on && awakeId != null) { powerSaveBlocker.stop(awakeId); awakeId = null; }
  try { fs.writeFileSync(STATE_FILE, JSON.stringify({ ...readState(), keepAwake: !!on })); } catch { /* 저장 못 함 */ }
};
const loginOn = () => { try { return !!app.getLoginItemSettings({ args: ['--hidden'] }).openAtLogin; } catch { return false; } };
const setLogin = (on) => { if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: !!on, args: ['--hidden'] }); };
function trayMenu() {
  tray?.setContextMenu(Menu.buildFromTemplate([{ label: '열기', click: open },
    { type: 'separator' },
    { label: '컴퓨터 켤 때 시작', type: 'checkbox', checked: loginOn(), enabled: app.isPackaged, click: (i) => { setLogin(i.checked); trayMenu(); } },
    { label: '잠자기 막기', type: 'checkbox', checked: awakeId != null, click: (i) => { setKeepAwake(i.checked); trayMenu(); } },
    { type: 'separator' },
    { label: 'Claude 연결 설정', click: () => { open(); showOnboarding(true); } }, { type: 'separator' }, { label: '완전 종료', click: () => app.quit() }]));
}
function open() { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); }

// ---------- 첫 실행 안내용 IPC (안내 화면에서 온 요청만 받음) ----------
const fromOnboarding = (e) => (e.senderFrame?.url || '').split(/[?#]/)[0] === ONBOARD_URL;
const handle = (ch, fn) => ipcMain.handle(ch, (e, ...a) => { if (!fromOnboarding(e)) throw new Error('FORBIDDEN'); return fn(e, ...a); });
handle('acora:status', () => status());
// 설치는 메인 프로세스에 1개만 (두 번 눌러도·안내 화면을 새로 고쳐도 같은 설치). 진행 상태는 창에 계속 보냄
const installer = claude.createInstaller({
  ready: async () => !!(await status()).version,
  onChange: (st) => { if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) win.webContents.send('acora:install-state', st); },
});
handle('acora:install', () => installer.start());
handle('acora:installState', () => installer.state());
handle('acora:login', async () => { const s = await status(); if (!s.bin) return false; claude.openLogin(s.bin); return true; });
handle('acora:saveKey', (e, key) => {
  key = String(key || '').trim();
  if (!/^sk-ant-[\w-]{10,}$/.test(key)) return { ok: false, error: 'API 키 형식이 아님 (sk-ant-로 시작)' };
  if (!safeStorage.isEncryptionAvailable()) return { ok: false, error: '이 PC에서 암호화를 쓸 수 없음' };
  fs.writeFileSync(KEY_FILE, safeStorage.encryptString(key));
  return { ok: true };
});
handle('acora:clearKey', () => { try { fs.unlinkSync(KEY_FILE); } catch {} return { ok: true }; });
handle('acora:continue', async () => { await applyConfig(); showMain(); return true; });
handle('acora:openDocs', () => shell.openExternal(claude.DOCS_URL));

// ---------- 앱 화면(서버 주소)용 IPC 2개: 창 버튼 색 · 'Claude 연결 설정' 열기. 본 창의 맨 위 문서가 서버 주소일 때만 받음 (블록 iframe·다른 창 거절) ----------
const fromApp = (e) => !!win && e.sender === win.webContents && e.senderFrame === win.webContents.mainFrame && allowed(e.senderFrame?.url || '');
ipcMain.handle('acora:app:setTheme', (e, t) => { if (!fromApp(e)) throw new Error('FORBIDDEN'); setLastTheme(t); try { win.setTitleBarOverlay(OVERLAY[t === 'light' ? 'light' : 'dark']); } catch {} win.setBackgroundColor(t === 'light' ? '#ffffff' : '#1f1f21'); return true; });
// 11-27 입력칸 마이크: 창에 초점을 둔 채 Win+H (Windows 음성 입력, 한국어 지원). 받아쓴 글은 초점이 있는 입력칸에 들어감
const VOICE_PS = "Add-Type -Namespace A -Name K -MemberDefinition '[DllImport(\"user32.dll\")] public static extern void keybd_event(byte b, byte s, uint f, System.UIntPtr e);'; [A.K]::keybd_event(0x5B,0,0,[UIntPtr]::Zero); [A.K]::keybd_event(0x48,0,0,[UIntPtr]::Zero); [A.K]::keybd_event(0x48,0,2,[UIntPtr]::Zero); [A.K]::keybd_event(0x5B,0,2,[UIntPtr]::Zero)";
ipcMain.handle('acora:app:voiceType', (e) => { if (!fromApp(e) || process.platform !== 'win32') return false; win.focus(); execFile('powershell', ['-NoProfile', '-NonInteractive', '-Command', VOICE_PS], { windowsHide: true }, () => {}); return true; });
ipcMain.handle('acora:app:uiHeaders', (e) => { if (!fromApp(e)) throw new Error('FORBIDDEN'); return { 'X-Acora-UI': UI_SECRET }; }); // 승인 요청 머리 (앱 본 화면 맨 위 틀만)
// 아티팩트 '기본 앱에서 보기': 이 서버(127.0.0.1·localhost + 지금 포트)의 /api/dashboards/<id>/raw 주소만 기본 브라우저로
ipcMain.handle('acora:app:openArtifact', (e, url) => {
  if (!fromApp(e)) throw new Error('FORBIDDEN');
  let u; try { u = new URL(String(url)); } catch { throw new Error('BAD_URL'); }
  const port = origin ? new URL(origin).port : '';
  if (u.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(u.hostname) || !port || u.port !== port || u.username || u.password || u.hash
    || !/^\/api\/dashboards\/[\w.-]{1,80}\/raw$/.test(u.pathname)) throw new Error('BAD_URL');
  u.searchParams.set('k', crypto.createHmac('sha256', API_TOKEN).update(u.pathname).digest('hex')); // API 출입증 대신 이 아티팩트만 열리는 열쇠 (server/uisecret.mjs rawKey)
  return shell.openExternal(u.href).then(() => true);
});
ipcMain.handle('acora:app:openClaudeSetup', (e, t) => { if (!fromApp(e)) throw new Error('FORBIDDEN'); setLastTheme(t); showOnboarding(true, getTheme()); return true; });

// ---------- 시작·종료 ----------
app.on('second-instance', (_e, argv) => (argv.includes('--acora-quit') ? app.quit() : open())); // 'Acora --acora-quit' = 완전 종료
app.on('window-all-closed', () => {}); // 트레이 상주
app.on('before-quit', (e) => {
  if (stopped) return;
  e.preventDefault();
  if (quitting) return;
  quitting = true;
  stopServer().then(() => { stopped = true; tray?.destroy(); app.quit(); });
});

app.whenReady().then(async () => {
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: 'Acora', submenu: [
    { label: 'Claude 연결 설정', click: () => { open(); showOnboarding(true); } },
    { role: 'reload', label: '새로 고침' },
    { type: 'separator' },
    { label: '완전 종료', click: () => app.quit() }] }]));
  tray = new Tray(icon());
  tray.setToolTip('Acora');
  if (readState().keepAwake) setKeepAwake(true);
  trayMenu();
  tray.on('click', open);
  createWindow();
  const s = await status(); // claudeBin을 정한 뒤 서버 시작
  const ok = await startServer();
  if (!ok) { win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<body style="background:#1f1f21;color:#dcdcdf;font:13px Segoe UI,Malgun Gothic,sans-serif;padding:56px 24px 24px">서버를 시작하지 못했습니다. 앱을 다시 실행해 주세요.</body>')); return; }
  if (s.ready) showMain(); else showOnboarding(false);
});
