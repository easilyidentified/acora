// Acora 바탕화면 앱: 서버(server.mjs)를 자식 프로세스로 띄우고 창을 엶. 창을 닫으면 트레이로 숨음(예약 Workflow 계속)
// 준비된 AI 엔진(설치 + 로그인 또는 API 키)이 하나도 없으면 첫 실행 창(onboarding.html = 엔진 줄)을 먼저 보여 줌. 엔진별 동작은 desktop/engines/
const { app, BrowserWindow, Tray, Menu, ipcMain, safeStorage, shell, nativeImage, session, net: enet, powerSaveBlocker, clipboard, Notification, dialog } = require('electron');
// 11-27 공개 전 점검 H: 설치본에서는 개발·시험용 환경변수를 맨 처음 한 곳에서 지움 (권한 모드 강제·가짜 claude·가짜 서버 주소 등이 설치본에서 먹히지 않게)
// 남기는 것: ACORA_DATA_DIR(데이터 폴더) · ACORA_HOME(사용자 자산 폴더 덮어쓰기) · ACORA_PORT · ACORA_HIDDEN(시작 프로그램)
const DEV_ENV = /^(ACORA_TEST_|ACORA_TELEMETRY_(?:HOST|KEY|CFG)|ACORA_SUPABASE_|ACORA_COMMUNITY_|WORKFLOW_|WFCHAT_|AGENT_|FAKE_CLAUDE|LLM_)|^(DIST_DIR|CLAUDE_BIN|CODEX_BIN|APP_AUTO_EXIT_MS|ACORA_UI_SECRET|ACORA_API_TOKEN|ACORA_DESKTOP|ACORA_ANTHROPIC_API_KEY|PORT|ELECTRON_RUN_AS_NODE)$/;
if (app.isPackaged) for (const k of Object.keys(process.env)) if (DEV_ENV.test(k)) delete process.env[k];
const { fork, execFile } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const net = require('net');
const path = require('path');
const { createEngines, anyReady } = require('./engines/index.cjs');
const osx = require('../shared/os.cjs');
const i18n = require('./i18n.cjs'); // 화면 글 사전 (메뉴·트레이·엔진 줄 글)
const { t } = i18n;
const telemetry = require('../shared/telemetry.cjs'); // 익명 사용 통계: 켜짐·ID 판단은 여기 한 곳 → server에는 serverEnv()로 넘김 (docs/specs/telemetry-v0.md)
const { createUpdater } = require('./updater.cjs'); // 새 버전 확인·내려받기·설치 (v19 B3)
const { RAW_PATH } = require('../shared/rawpath.cjs'); // 아티팩트 raw 주소 모양 하나 (서버 열쇠 검사와 같이 씀) // 운영체제 차이 원본 (데이터 폴더 · 로그인 셸 PATH · 프로세스 트리 끝내기)

const ROOT = path.resolve(__dirname, '..');
const DATA = osx.dataDir(); // Windows %APPDATA%\Acora\data · Mac ~/Library/Application Support/Acora/data (ACORA_DATA_DIR가 있으면 그것, server/store/paths.mjs와 같은 원본)
const PREF_PORT = +(process.env.ACORA_PORT || 4310);
const ONBOARD = path.join(__dirname, 'onboarding.html');
const ONBOARD_URL = require('url').pathToFileURL(ONBOARD).href;
const STATE_FILE = path.join(DATA, 'desktop.json'); // 창 크기·위치

fs.mkdirSync(DATA, { recursive: true });
app.setPath('userData', path.join(DATA, 'electron'));
if (process.platform === 'win32') app.setAppUserModelId('Acora'); // Windows 전용 API (알림·작업 표시줄 묶음)
if (!app.requestSingleInstanceLock()) app.exit(0); // 두 번째 실행은 기존 창만 앞으로

// 화면 비밀값: 실행마다 새로. 서버에는 환경변수로만(명령줄 X — 다른 프로세스가 명령줄을 읽을 수 있음), 화면에는 preload(IPC)로만. 명령 단계 승인 경계 (server/uisecret.mjs)
const UI_SECRET = crypto.randomBytes(32).toString('hex');
const API_TOKEN = crypto.randomBytes(32).toString('hex'); // API 출입증 (공개 전 점검 G, server/uisecret.mjs): 화면은 쿠키로, 메인 프로세스는 머리로
let TCFG = null, TM = telemetry.createTelemetry(null); // whenReady에서 정함
let win = null, tray = null, server = null, origin = '', serverEnvSig = '', quitting = false, stopped = false, restarts = 0;
// AI 엔진들 (찾기·설치·로그인·상태·API 키). 설치 진행 상태는 지금 창(첫 실행 창이든 앱 화면이든)에 계속 보냄. 앱 화면에서 한 설치가 끝나면 서버에 반영
// onReady (v19 B1) = 엔진 '준비됨'이 바뀜 (로그인·로그아웃·키) → 도는 서버에 넘김 (서버는 받기만, server/engines/engine.mjs setReady). 서버가 새로 뜰 때는 serverEnv로 감
const engines = createEngines({ safeStorage, dataDir: DATA, onReady: (ready) => { try { server?.send({ type: 'acora:engine-ready', ready }); } catch {} }, onInstall: (id, st) => {
  if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) win.webContents.send('acora:engines:install-state', id, st);
  if (st && st.phase === 'done' && win && !win.isDestroyed() && allowed(win.webContents.getURL())) applyFromApp();
} });
// 새 버전: 상태 원본 = desktop/updater.cjs 하나. 바뀔 때마다 앱 화면에 보냄 (왼쪽 위 버튼 · 설정 > 버전)
const updater = createUpdater({ packaged: app.isPackaged, onState: (st) => { if (win && !win.isDestroyed() && !win.webContents.isDestroyed() && allowed(win.webContents.getURL())) win.webContents.send('acora:app:update-state', st); } });

// ---------- 서버 ----------
const portFree = (port) => new Promise((r) => { const s = net.createServer().once('error', () => r(false)).once('listening', () => s.close(() => r(true))).listen(port, '127.0.0.1'); });
const randomPort = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });

function serverEnv() {
  const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1', ACORA_DATA_DIR: DATA, ACORA_HOME_DEFAULT: path.join(app.getPath('documents'), 'Acora'), ACORA_DESKTOP: '1' }; // ACORA_HOME_DEFAULT: 사용자 자산 첫 위치 = 실제 문서 폴더(OneDrive로 옮겨졌어도). 한 번 정하면 서버가 state.json에 적고 그 뒤로는 그것 (server/store/paths.mjs) // ACORA_DESKTOP: 서버가 artifact_check를 켬
  delete env.APP_AUTO_EXIT_MS; delete env.ACORA_ANTHROPIC_API_KEY; delete env.ACORA_ENGINE_READY;
  env.ACORA_UI_SECRET = UI_SECRET; env.ACORA_API_TOKEN = API_TOKEN;
  delete env.ACORA_TELEMETRY_CFG; if (TCFG) env.ACORA_TELEMETRY_CFG = JSON.stringify(TCFG); // 통계 켜짐·ID = main이 정한 것만
  return Object.assign(env, engines.serverEnv()); // 엔진이 찾은 위치·내 API 키 (desktop/engines/<id>.cjs serverEnv)
}

async function startServer() {
  const port = origin ? +new URL(origin).port : ((await portFree(PREF_PORT)) ? PREF_PORT : await randomPort());
  const env = { ...serverEnv(), PORT: String(port) };
  serverEnvSig = engines.sig();
  const child = fork(path.join(ROOT, 'server.mjs'), [], { cwd: ROOT, env, execPath: process.execPath, stdio: ['ignore', 'pipe', 'pipe', 'ipc'], windowsHide: true });
  server = child;
  child.stdout.on('data', (d) => process.stdout.write('[server] ' + d));
  child.stderr.on('data', (d) => process.stderr.write('[server] ' + d));
  child.on('exit', (code, sig) => {
    if (server !== child) return;
    server = null;
    if (!quitting) TM.error('server', { name: 'exit', code: String(code ?? sig ?? '') }); // 통계: server가 스스로 꺼짐 = 처리 안 된 오류 (꺼지는 순간에는 server가 못 보냄 → 지켜보는 main이 셈)
    if (!quitting && restarts++ < 3) { console.error('[Acora] 서버 종료(' + code + ') → 다시 시작'); setTimeout(startServer, 1000); }
  });
  child.on('message', (m) => onServerMessage(child, m));
  origin = `http://127.0.0.1:${port}`;
  await session.defaultSession.cookies.set({ url: origin, name: 'acora_t', value: API_TOKEN, httpOnly: true, sameSite: 'strict' }).catch((e) => console.error('[Acora] 출입증 쿠키 실패', e));
  return serverReady();
}
// 서버가 뜰 때까지 기다림. 시간으로 실패를 정하지 않음 (v19 U4: 첫 실행은 백신 검사로 느림): 실패 = 서버 프로세스가 실제로 끝났고 자동 다시 시작(3번)도 다 썼을 때만
async function serverReady() {
  for (;;) {
    if (server) { try { if ((await fetch(origin + '/api/app/info', { headers: { 'X-Acora-Token': API_TOKEN } })).ok) { restarts = 0; return true; } } catch {} }
    else if (quitting || restarts > 3) return false;
    await new Promise((r) => setTimeout(r, 250));
  }
}

// 깨끗한 종료: IPC로 'quit'(AI 프로세스 정리) → 3초 안에 안 끝나면 프로세스 트리 강제 종료
function stopServer() {
  const child = server; server = null;
  if (!child || child.exitCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    const t = setTimeout(() => { osx.killTree(child); setTimeout(resolve, 2000); }, 3000);
    child.once('exit', () => { clearTimeout(t); resolve(); });
    try { child.send('quit'); } catch { child.kill(); }
  });
}
// 엔진 설정(위치·API 키)이 바뀌었으면 서버를 새 환경으로 다시 시작. 바뀌었으면 true
async function applyConfig() {
  if (engines.sig() === serverEnvSig && server) return false;
  await stopServer(); await startServer();
  return true;
}
// 앱 화면(설정 'AI 엔진')에서 설치·API 키·다시 확인으로 엔진 설정이 바뀐 경우: 서버를 다시 띄우고 화면을 새로 불러옴 (바뀐 게 없으면 아무것도 안 함)
let applying = Promise.resolve();
const applyFromApp = () => (applying = applying.then(async () => { if (await applyConfig()) showMain(); }).catch((e) => console.error('[Acora] 엔진 설정 반영 실패', e)));

// ---------- 아티팩트 검사 (서버 artifact_check 도구 → IPC): 숨은 창에서 실제 화면처럼 렌더, 오류 수집·캡처, 닫기 ----------
// 서버(자식)가 보낸 {type:'acora:check', id, html, csp}만 받음. 창은 offscreen·sandbox·노드 없음·preload 없음, 임시(메모리) 세션,
// 요청은 앱 서버 주소의 이 문서와 /lib/ 만 통과(나머지 전부 차단), 이동·새 창·권한 거절. 동시 1개, 10초 상한
const CHECK_MS = 10000, CHECK_WAIT_MS = 2500;
let checkChain = Promise.resolve();
function onServerMessage(child, m) {
  if (m?.type === 'acora:lang' && child === server) { i18n.setLang(m.lang); appMenu(); trayMenu(); return; } // 설정에서 언어를 바꿈 → 메뉴·트레이를 다시 만듦 (v15 4-3)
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

// ---------- 창 ----------
const readState = () => { try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch { return {}; } };
let saveT = null;
const saveBounds = () => { clearTimeout(saveT); saveT = setTimeout(() => { if (win && !win.isMinimized()) fs.writeFileSync(STATE_FILE, JSON.stringify({ ...readState(), bounds: win.getNormalBounds(), maximized: win.isMaximized() })); }, 400); };

const icon = () => nativeImage.createFromPath(path.join(ROOT, 'build', DESK.icon)); // build/make-icon.mjs로 만든 A 아이콘 (창·트레이)

// 화면 안에서 갈 수 있는 곳 = 서버 주소만. 안내 화면(file:)은 메인 프로세스의 loadFile로만 들어감 (앱 화면의 링크로 preload 기능에 닿지 못하게)
// 위 줄(44px) 색(= CSS --side·--top: 어두움 #262628 · 밝음 #fafafa)과 같은 창 버튼 영역
const OVERLAY = { dark: { color: '#262628', symbolColor: '#b0b0b6', height: 44 }, light: { color: '#fafafa', symbolColor: '#52525b', height: 44 } };
// 창·트레이·메뉴·화면 능력의 운영체제 차이 (한 곳, M 12-01). 화면은 preload가 받은 caps만 봄 (--aw-inset-left · 음성 입력 버튼)
//   Windows = 창 틀 없음 + 기본 창 버튼(오른쪽, 위 줄 색) · 트레이 .ico · 음성 입력(Win+H)
//   Mac = hiddenInset(왼쪽 위 신호등 버튼, 위 줄 44px 가운데) + 맨 위 줄 왼쪽 76px 비움 · 메뉴 막대 아이콘 18px · 편집 메뉴(⌘C·⌘V는 메뉴 역할이 있어야 동작) · ⌘Q · 음성 입력 없음
const MAC = process.platform === 'darwin';
const DESK = MAC
  ? { icon: 'icon.png', trayIcon: (img) => img.resize({ width: 18, height: 18 }), chrome: () => ({ titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y: 16 } }), caps: { platform: 'darwin', insetLeft: 76, voice: false } }
  : { icon: 'icon.ico', trayIcon: (img) => img, chrome: (t) => ({ titleBarStyle: 'hidden', titleBarOverlay: OVERLAY[t] }), caps: { platform: process.platform, insetLeft: 0, voice: process.platform === 'win32' } };
const allowed = (url) => { try { return new URL(url).origin === origin; } catch { return false; } };
// 앱 파일 주소면 그 앱 폴더 주소 (origin/api/apps/<id>/<버전>/), 아니면 null
const appDir = (url) => { try { const u = new URL(url); const m = u.origin === origin && u.pathname.match(/^\/api\/apps\/[^/]+\/[^/]+\//); return m ? origin + m[0] : null; } catch { return null; } };

function createWindow() {
  const st = readState();
  win = new BrowserWindow({ width: 1280, height: 820, ...(st.bounds || {}), minWidth: 900, minHeight: 600, title: 'Acora', backgroundColor: getTheme() === 'light' ? '#ffffff' : '#1f1f21', icon: icon(), show: false,
    ...DESK.chrome(getTheme()), // Windows: 창 틀 없음 + 기본 창 버튼(최소화·최대화·닫기)은 그대로, 위 줄 색에 맞춤 · Mac: 신호등 버튼
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false,
      additionalArguments: ['--acora-caps=' + JSON.stringify(DESK.caps)] } }); // preload가 읽는 화면 능력 (desktop/preload.cjs)
  if (st.maximized) win.maximize();
  win.webContents.on('render-process-gone', (e, d) => { if (d?.reason !== 'clean-exit') TM.error('main', { name: 'render_' + String(d?.reason || '').replace(/-/g, '_') }); }); // 통계: 화면 프로세스가 죽음 (이유 단어만)
  win.on('page-title-updated', (e) => e.preventDefault()); // 제목은 'Acora' 고정
  win.on('resize', saveBounds); win.on('move', saveBounds);
  win.on('close', (e) => { if (!quitting) { e.preventDefault(); win.hide(); } }); // 닫기 = 트레이로
  win.webContents.setWindowOpenHandler(({ url, referrer }) => { if (/^https?:/i.test(url) && !allowed(url) && !appDir(referrer?.url)) shell.openExternal(url); return { action: 'deny' }; }); // 앱 iframe이 연 창은 바깥 브라우저로도 안 엶
  win.webContents.on('will-navigate', (e, url) => {
    if (url === RETRY_URL) { e.preventDefault(); if (!server) { restarts = 0; boot(); } return; } // 서버 시작 실패 화면의 [다시 시도] (서버가 없을 때만)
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
  tray?.setContextMenu(Menu.buildFromTemplate([{ label: t('desktop.tray.open'), click: open },
    { type: 'separator' },
    { label: t('desktop.tray.launchAtLogin'), type: 'checkbox', checked: loginOn(), enabled: app.isPackaged, click: (i) => { setLogin(i.checked); trayMenu(); } },
    { label: t('desktop.tray.keepAwake'), type: 'checkbox', checked: awakeId != null, click: (i) => { setKeepAwake(i.checked); trayMenu(); } },
    { type: 'separator' },
    { label: t('desktop.tray.engineSetup'), click: openEngineSetup }, { type: 'separator' }, { label: t('desktop.tray.quit'), click: () => app.quit() }]));
}
function open() { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
function openEngineSetup() { open(); showOnboarding(true); } // 엔진 줄 창 (트레이·메뉴·앱 화면이 같은 창을 엶)

// 앱 화면(서버 주소)에서 온 요청: 본 창의 맨 위 문서가 서버 주소일 때만 (블록 iframe·다른 창 거절)
const fromApp = (e) => !!win && e.sender === win.webContents && e.senderFrame === win.webContents.mainFrame && allowed(e.senderFrame?.url || '');
const fromOnboarding = (e) => (e.senderFrame?.url || '').split(/[?#]/)[0] === ONBOARD_URL;

// ---------- 엔진 줄 IPC (첫 실행 창 + 앱 화면 설정 'AI 엔진'이 같은 통로). 상태에는 위치·키가 없음 ----------
const handle = (ch, fn) => ipcMain.handle(ch, (e, ...a) => { if (!fromOnboarding(e) && !fromApp(e)) throw new Error('FORBIDDEN'); return fn(e, ...a); });
// 앱 화면에서 바꾼 것은 바로 서버에 반영 (첫 실행 창에서는 [시작]을 누를 때 = acora:continue)
const applied = (e, r) => { if (fromApp(e)) applyFromApp(); return r; };
handle('acora:engines:status', () => engines.status());
handle('acora:engines:recheck', async (e) => { const r = await engines.status(); engineChecked(r, 'recheck'); if (fromApp(e)) applyFromApp(); return r; }); // 사람이 누른 '다시 확인' (밖에서 설치한 경우)
handle('acora:engines:install', (e, id) => engines.install(String(id))); // 이미 설치 중이면 그 설치의 상태
handle('acora:engines:login', (e, id) => engines.login(String(id))); // 위치는 마지막 status가 정한 것
handle('acora:engines:saveKey', async (e, id, key) => { const r = await engines.saveKey(String(id), key); return r.ok ? applied(e, r) : r; });
handle('acora:engines:clearKey', async (e, id) => applied(e, await engines.clearKey(String(id))));
handle('acora:engines:openDocs', (e, id) => shell.openExternal(engines.docsUrl(String(id))));
handle('acora:texts', () => ({ lang: i18n.getLang(), texts: i18n.texts(['engineRows.', 'onboarding.', 'common.']) })); // 첫 실행 창의 글 (그 창은 사전 모듈을 직접 못 읽음)
ipcMain.handle('acora:continue', async (e) => { if (!fromOnboarding(e)) throw new Error('FORBIDDEN'); TM.capture('onboarding_completed'); await applyConfig(); showMain(); return true; }); // 첫 실행 창 [시작]

// ---------- 앱 화면(서버 주소)용 IPC: 창 버튼 색 · 엔진 줄 창 열기 등. 본 창의 맨 위 문서가 서버 주소일 때만 받음 (fromApp) ----------
ipcMain.handle('acora:app:setTheme', (e, t) => { if (!fromApp(e)) throw new Error('FORBIDDEN'); setLastTheme(t); try { win.setTitleBarOverlay(OVERLAY[t === 'light' ? 'light' : 'dark']); } catch {} win.setBackgroundColor(t === 'light' ? '#ffffff' : '#1f1f21'); return true; });
// 11-27 입력칸 마이크: 창에 초점을 둔 채 Win+H (Windows 음성 입력, 한국어 지원). 받아쓴 글은 초점이 있는 입력칸에 들어감
const VOICE_PS = "Add-Type -Namespace A -Name K -MemberDefinition '[DllImport(\"user32.dll\")] public static extern void keybd_event(byte b, byte s, uint f, System.UIntPtr e);'; [A.K]::keybd_event(0x5B,0,0,[UIntPtr]::Zero); [A.K]::keybd_event(0x48,0,0,[UIntPtr]::Zero); [A.K]::keybd_event(0x48,0,2,[UIntPtr]::Zero); [A.K]::keybd_event(0x5B,0,2,[UIntPtr]::Zero)";
ipcMain.handle('acora:app:voiceType', (e) => { if (!fromApp(e) || !DESK.caps.voice) return false; win.focus(); execFile('powershell', ['-NoProfile', '-NonInteractive', '-Command', VOICE_PS], { windowsHide: true }, () => {}); return true; });
ipcMain.handle('acora:app:copy', (e, t) => { if (!fromApp(e)) throw new Error('FORBIDDEN'); if (typeof t !== 'string' || t.length > 1_000_000) return false; clipboard.writeText(t); return true; }); // 11-29 G 복사 (글만, 1MB까지, 쓰기만)
ipcMain.handle('acora:app:uiHeaders', (e) => { if (!fromApp(e)) throw new Error('FORBIDDEN'); return { 'X-Acora-UI': UI_SECRET }; }); // 승인 요청 머리 (앱 본 화면 맨 위 틀만)
// 아티팩트 '기본 앱에서 보기': 이 서버(127.0.0.1·localhost + 지금 포트)의 아티팩트 raw 주소만 기본 브라우저로 (저장본 · 대화 메시지 속, shared/rawpath.cjs)
ipcMain.handle('acora:app:openArtifact', (e, url) => {
  if (!fromApp(e)) throw new Error('FORBIDDEN');
  let u; try { u = new URL(String(url)); } catch { throw new Error('BAD_URL'); }
  const port = origin ? new URL(origin).port : '';
  if (u.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(u.hostname) || !port || u.port !== port || u.username || u.password || u.hash
    || !RAW_PATH.test(u.pathname)) throw new Error('BAD_URL');
  u.searchParams.set('k', crypto.createHmac('sha256', API_TOKEN).update(u.pathname).digest('hex')); // API 출입증 대신 이 아티팩트만 열리는 열쇠 (server/uisecret.mjs rawKey)
  // 시험 전용(ACORA_TEST_OPEN_LOG, 설치본 아님): 바깥 브라우저를 띄우지 않고 연 주소를 파일에 한 줄씩 (desktop_smoke)
  if (process.env.ACORA_TEST_OPEN_LOG && !app.isPackaged) { fs.appendFileSync(process.env.ACORA_TEST_OPEN_LOG, u.href + '\n'); return true; }
  return shell.openExternal(u.href).then(() => true);
});
// P6 OS 알림 (나를 기다림·실패만, 화면 src/status.jsx가 고름): 글만 받음. 누르면 창을 앞으로 + 그 대화 id를 화면에 돌려줌
// 대화 id당 알림 하나 (같은 대화의 새 알림은 옛것을 닫고 바꿈 = tag처럼) · 최대 20개 (알림 센터로 넘어가 close가 안 와도 쌓이지 않게). 객체를 들고 있어야 클릭을 받음
const notes = new Map();
ipcMain.handle('acora:app:notify', (e, title, body, tag) => {
  if (!fromApp(e)) throw new Error('FORBIDDEN');
  if (!Notification.isSupported()) return false;
  const id = String(tag || '').slice(0, 80) || String(Date.now()), n = new Notification({ title: String(title || 'Acora').slice(0, 120), body: String(body || '').slice(0, 240), icon: icon() });
  const old = notes.get(id); if (old) { notes.delete(id); try { old.close(); } catch {} }
  notes.set(id, n);
  while (notes.size > 20) { const [k, o] = notes.entries().next().value; notes.delete(k); try { o.close(); } catch {} }
  const drop = () => { if (notes.get(id) === n) notes.delete(id); };
  n.on('click', () => { drop(); open(); if (win && !win.isDestroyed() && tag) win.webContents.send('acora:app:notify-click', id); });
  for (const ev of ['close', 'failed', 'action']) n.on(ev, drop);
  n.show(); return true;
});
// F6 작업 폴더 다리: 화면은 agent id + 작업 폴더 안 상대 경로만 줌. 메인은 그 경로를 믿지 않고 서버 GET /api/agents/:id/work/resolve(출입증 머리)가 확인한 절대 경로만 씀
// 경로 검사 원본 = 서버 한 곳 (realpath 뒤 작업 폴더 안). 확인 안 되면(서버 오류·없는 파일·밖 경로) null → 아무것도 안 함
const workId = (id) => typeof id === 'string' && /^[\w.-]{1,80}$/.test(id);
const workPath = (p) => typeof p === 'string' && p.length <= 4096 && !p.includes('\0');
async function resolveWork(agentId, p) {
  if (!origin || !workId(agentId) || !workPath(p)) return null;
  try {
    const r = await fetch(`${origin}/api/agents/${encodeURIComponent(agentId)}/work/resolve?path=${encodeURIComponent(p)}`, { headers: { 'X-Acora-Token': API_TOKEN } });
    if (!r.ok) return null;
    const { abs } = await r.json();
    return typeof abs === 'string' && path.isAbsolute(abs) && fs.existsSync(abs) ? abs : null;
  } catch { return null; }
}
ipcMain.handle('acora:app:pickFolder', async (e) => {
  if (!fromApp(e)) throw new Error('FORBIDDEN');
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
  return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
});
ipcMain.handle('acora:app:pickFile', async (e, image) => {
  if (!fromApp(e)) throw new Error('FORBIDDEN');
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], ...(image ? { filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp'] }] } : {}) });
  return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
});
// 위치 보이기 한 함수 (v9 K): 폴더 열기(openDir) = 그 폴더를 탐색기·Finder로 · 그 밖 = 그 항목을 고른 채. 없으면 false. 파일을 실행하지 않음 (openPath는 폴더에만)
async function revealAbs(abs, openDir) {
  let st; try { st = fs.statSync(abs); } catch { return false; }
  if (openDir && st.isDirectory()) return (await shell.openPath(abs)) === '';
  shell.showItemInFolder(abs); return true;
}
// 대화 속 file 링크 (v9 K2): 호스트가 빈 file:/// 주소만 → 이 PC 경로 (Windows C:\… · Mac /Users/… 같은 규칙). 다른 컴퓨터 주소(file://host/ · \\…)는 거절 = 탐색기가 로그인 정보를 보내지 않게
const localOf = (u) => {
  try { const x = new URL(u); if (x.protocol !== 'file:' || x.hostname) return null; const p = require('url').fileURLToPath(x); return path.isAbsolute(p) && !/^[\\/]{2}/.test(p) ? p : null; } catch { return null; }
};
ipcMain.handle('acora:app:revealPath', async (e, url) => {
  if (!fromApp(e)) throw new Error('FORBIDDEN');
  if (typeof url !== 'string' || url.length > 4096 || url.includes('\0')) return false;
  const abs = localOf(url);
  return abs ? revealAbs(abs, true) : false;
});
// 설정 > 데이터 폴더 [열기] (v9 R): 화면은 경로를 주지 않음, 메인이 아는 데이터 폴더
ipcMain.handle('acora:app:openData', async (e) => { if (!fromApp(e)) throw new Error('FORBIDDEN'); return revealAbs(DATA, true); });
// 폴더에서 보기: '' = 작업 폴더 자체를 엶 · 그 밖 = 그 항목을 고른 채 탐색기·Finder (같은 revealAbs)
ipcMain.handle('acora:app:revealWork', async (e, agentId, p) => {
  if (!fromApp(e)) throw new Error('FORBIDDEN');
  const abs = await resolveWork(agentId, p);
  return abs ? revealAbs(abs, p === '') : false;
});
ipcMain.handle('acora:app:openWork', async (e, agentId, p) => {
  if (!fromApp(e)) throw new Error('FORBIDDEN');
  const abs = await resolveWork(agentId, p);
  return abs ? (await shell.openPath(abs)) === '' : false;
});
// OS 휴지통 (되살리기 가능): 전부 확인된 뒤에만 시작 (하나라도 안 되면 아무것도 안 버림). 작업 폴더 자체는 절대 안 버림
ipcMain.handle('acora:app:trashWork', async (e, agentId, paths) => {
  if (!fromApp(e)) throw new Error('FORBIDDEN');
  if (!workId(agentId) || !Array.isArray(paths) || !paths.length || paths.length > 1000 || !paths.every((p) => workPath(p) && p !== '')) return { ok: false, n: 0 };
  const root = await resolveWork(agentId, '');
  if (!root) return { ok: false, n: 0 };
  const key = (x) => { const r = path.resolve(x); return process.platform === 'win32' || MAC ? r.toLowerCase() : r; };
  const abs = [];
  for (const p of paths) { const a = await resolveWork(agentId, p); if (!a || key(a) === key(root)) return { ok: false, n: 0 }; abs.push(a); }
  let n = 0;
  for (const a of abs) { try { await shell.trashItem(a); n++; } catch { return { ok: false, n }; } }
  return { ok: true, n };
});
// 탐색기·Finder에서 복사한 파일·폴더 경로만 (OS 파일 목록 형식, shared/os.cjs). 글·그림 클립보드는 계속 못 읽음
ipcMain.handle('acora:app:clipboardFiles', (e) => { if (!fromApp(e)) throw new Error('FORBIDDEN'); return osx.clipboardFiles(); });
// 새 버전 (v19 B3): 상태 읽기 · 지금 확인 · 다시 시작해 설치 (받아 둔 것이 있을 때만, Windows 설치본)
ipcMain.handle('acora:app:update:state', (e) => { if (!fromApp(e)) throw new Error('FORBIDDEN'); return updater.state(); });
ipcMain.handle('acora:app:update:check', (e) => { if (!fromApp(e)) throw new Error('FORBIDDEN'); return updater.check(); });
ipcMain.handle('acora:app:update:install', (e) => { if (!fromApp(e)) throw new Error('FORBIDDEN'); return updater.install(); });
ipcMain.handle('acora:app:openEngineSetup', (e, t) => { if (!fromApp(e)) throw new Error('FORBIDDEN'); setLastTheme(t); showOnboarding(true, getTheme()); return true; });

// ---------- 시작·종료 ----------
app.on('second-instance', (_e, argv) => (argv.includes('--acora-quit') ? app.quit() : open())); // 'Acora --acora-quit' = 완전 종료
app.on('window-all-closed', () => {}); // 트레이(Mac 메뉴 막대) 상주
app.on('activate', open); // Mac: Dock 아이콘을 누르면 숨은 창을 다시 엶 (Windows에서는 오지 않음)
app.on('before-quit', (e) => {
  if (stopped) return;
  e.preventDefault();
  if (quitting) return;
  quitting = true;
  engines.stop(); // 떠 있는 로그인 프로세스 정리
  stopServer().then(() => { stopped = true; tray?.destroy(); app.quit(); });
});

function appMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: 'Acora', submenu: [
    { label: t('desktop.tray.engineSetup'), click: openEngineSetup },
    { role: 'reload', label: t('desktop.menu.reload') },
    { type: 'separator' },
    { label: t('desktop.tray.quit'), ...(MAC ? { accelerator: 'Cmd+Q' } : {}), click: () => app.quit() }] }, ...(MAC ? [{ role: 'editMenu' }, { role: 'windowMenu' }] : [])]));
}
// 통계: 엔진 상태 = 정해진 단어만 (위치·계정·오류 글 없음)
function engineChecked(sts, trigger) {
  const word = (s) => (!s ? 'not_installed' : s.ready ? 'ready' : s.error ? 'error' : !s.installed ? 'not_installed' : 'not_logged_in');
  TM.capture('engine_checked', { claude: word(sts.find((s) => s.id === 'claude')), codex: word(sts.find((s) => s.id === 'codex')), trigger });
}
// 통계: 처리 안 된 오류 기록만 (동작은 그대로: Monitor는 영향 없음, 거절된 Promise는 지금처럼 콘솔에 남김)
process.on('uncaughtExceptionMonitor', (e) => TM.error('main', e));
process.on('unhandledRejection', (e) => { console.error(e); TM.error('main', e); });
app.whenReady().then(async () => {
  await i18n.loadLang(DATA); // 언어 = settings.json lang (없으면 OS 언어), 메뉴·창보다 먼저
  try { const { TELEMETRY } = await import(require('url').pathToFileURL(path.join(ROOT, 'shared', 'community-config.mjs')).href); TCFG = telemetry.decide({ packaged: app.isPackaged, dataDir: DATA, version: app.getVersion(), conf: TELEMETRY }); TM = telemetry.createTelemetry(TCFG, { lang: i18n.getLang }); } catch (e) { console.error('[Acora] 통계 설정 실패', e); }
  appMenu();
  await osx.hydratePath(); // Mac·Linux: Dock·Finder에서 연 앱은 로그인 셸 PATH가 없음 → 엔진 찾기·서버 전에 한 번 들여옴 (Windows = 아무것도 안 함)
  tray = new Tray(DESK.trayIcon(icon()));
  tray.setToolTip('Acora');
  if (readState().keepAwake) setKeepAwake(true);
  trayMenu();
  tray.on('click', open);
  createWindow();
  boot();
});
// 서버 시작 → 첫 화면. 실패(서버 프로세스가 끝남) = 한 줄 + [다시 시도] (같은 길을 다시, v19 U4)
const RETRY_URL = 'http://acora.retry/';
async function boot() {
  const sts = await engines.status().catch((e) => { console.error('[Acora] 엔진 확인 실패', e); return []; }); // 엔진 위치를 정한 뒤 서버 시작 (확인이 실패해도 앱은 열림 → 첫 실행 창)
  const ok = await startServer();
  if (!ok) { win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<body style="background:#1f1f21;color:#dcdcdf;font:13px Segoe UI,Malgun Gothic,sans-serif;padding:56px 24px 24px">' + t('desktop.err.serverStart') + '<p><a href="' + RETRY_URL + '" style="display:inline-block;padding:6px 12px;border:1px solid #4a4a4f;border-radius:6px;color:#dcdcdf;text-decoration:none">' + t('desktop.retry') + '</a></p></body>')); return; }
  engineChecked(sts, 'startup');
  TM.capture('app_opened', { engines_ready: sts.filter((s) => s.ready).length, screen: anyReady(sts) ? 'main' : 'onboarding', $set_once: { first_version: app.getVersion() } });
  if (anyReady(sts)) showMain(); else showOnboarding(false); // 엔진 하나라도 준비됨 → 앱 화면
  updater.start(); // 새 버전: 시작 뒤 한 번 + 6시간마다 (설치본만). [다시 시도]로 다시 와도 한 번만 걸림
}
