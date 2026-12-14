// 새 버전 (v19 B3): 확인 길 하나 = electron-updater (GitHub 릴리스의 latest.yml · latest-mac.yml). 상태 원본 = 여기 하나, 화면은 받기만
//   Windows 설치본: 확인 → 뒤에서 내려받기 (지문 sha512 대조는 라이브러리) → 'ready' → 화면 버튼 = install() · 안 누르면 앱을 끌 때 설치
//   Mac 설치본: 확인·알림만 ('available', 화면이 릴리스 주소를 엶). 서명·공증 전이라 내려받기·설치 없음
//   그 밖(개발 실행 등): 'off' = 확인 안 함
// 상태 {status, version}: off · idle(아직 확인 전) · latest · downloading · available · ready · failed
const EVERY_MS = 6 * 3600 * 1000;

function createUpdater({ platform = process.platform, packaged = false, load = () => require('electron-updater').autoUpdater, onState = () => {}, log = console.error } = {}) {
  const auto = platform === 'win32'; // 내려받아 설치까지
  const on = packaged && (auto || platform === 'darwin');
  let st = { status: on ? 'idle' : 'off', version: '' }, up = null, running = null, timer = null;
  const set = (status, version = st.version) => {
    if (st.status === 'ready' && status !== 'ready') return; // 받아 둔 새 버전은 다시 시작할 때까지 그대로 (뒤 확인이 실패해도 설치할 것은 있음)
    if (st.status === status && st.version === version) return;
    st = { status, version }; onState(st);
  };
  const lib = () => {
    if (up) return up;
    up = load();
    up.autoDownload = auto; up.autoInstallOnAppQuit = auto; up.logger = null;
    up.on('update-available', (i) => set(auto ? 'downloading' : 'available', String(i?.version || '')));
    up.on('update-not-available', () => set('latest', ''));
    up.on('update-downloaded', (i) => set('ready', String(i?.version || st.version)));
    up.on('error', (e) => { log('[Acora] 새 버전 확인 실패', e?.message || e); set('failed'); });
    return up;
  };
  // 확인 한 번 (겹치면 같은 확인을 기다림). 끝난 뒤의 상태를 돌려줌. 실패 = 'failed' ('latest'로 보이지 않음)
  const check = () => {
    if (!on) return Promise.resolve(st);
    if (!running) running = (async () => {
      try { if (!(await lib().checkForUpdates())) set('failed'); } // 결과 없이 끝남 = 확인 못 함
      catch (e) { log('[Acora] 새 버전 확인 실패', e?.message || e); set('failed'); }
      running = null; return st;
    })();
    return running;
  };
  // 시작 뒤 한 번 + 6시간마다
  const start = () => { if (!on || timer) return; check(); timer = setInterval(check, EVERY_MS); timer.unref?.(); };
  // 다시 시작해 설치 (조용히 설치 + 설치 뒤 앱 다시 열기). 받아 둔 것이 없으면 아무것도 안 함
  const install = () => { if (!auto || st.status !== 'ready') return false; lib().quitAndInstall(true, true); return true; };
  return { state: () => st, check, start, install };
}

module.exports = { createUpdater, EVERY_MS };
