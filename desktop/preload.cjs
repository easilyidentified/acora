// 화면에 노출하는 최소 기능: 첫 실행 창(로컬 파일) = acora · 앱 본 화면(서버 주소) = acoraDesktop
const { contextBridge, ipcRenderer, webUtils } = require('electron');

// 화면 능력 (운영체제별, 메인 프로세스 desktop/main.cjs DESK.caps가 정해 additionalArguments로 넘김): 창 버튼 자리 · 음성 입력
let caps = { platform: '', insetLeft: 0, voice: false };
try { const a = process.argv.find((x) => x.startsWith('--acora-caps=')); if (a) caps = { ...caps, ...JSON.parse(a.slice('--acora-caps='.length)) }; } catch { /* 기본값 */ }
// 맨 위 줄 왼쪽 비움(Mac 신호등 버튼 자리) = CSS 변수 --aw-inset-left 하나 + <html class="platform-<이름>">. 첫 실행 창·앱 화면 같음
const markRoot = () => { const r = document.documentElement; if (!r) return; r.style.setProperty('--aw-inset-left', (+caps.insetLeft || 0) + 'px'); if (caps.platform) r.classList.add('platform-' + caps.platform); };
markRoot(); window.addEventListener('DOMContentLoaded', markRoot);

// 엔진 줄 다리 (desktop/engine-rows.js가 씀): 첫 실행 창과 앱 화면 설정 'AI 엔진'이 같은 모양. 메인 프로세스가 보낸 창·주소를 다시 확인
let onInstall = null; // 설치 진행 알림을 받을 곳 하나 (화면을 다시 그려도 듣는 곳이 쌓이지 않게)
ipcRenderer.on('acora:engines:install-state', (_e, id, st) => { if (onInstall) onInstall(String(id), st); });
const engines = {
  texts: () => ipcRenderer.invoke('acora:texts'), // 첫 실행 창의 글 (지금 언어)
  status: () => ipcRenderer.invoke('acora:engines:status'),
  recheck: () => ipcRenderer.invoke('acora:engines:recheck'),
  install: (id) => ipcRenderer.invoke('acora:engines:install', String(id)), // 이미 설치 중이면 그 설치의 상태를 돌려줌
  login: (id) => ipcRenderer.invoke('acora:engines:login', String(id)),
  saveKey: (id, key) => ipcRenderer.invoke('acora:engines:saveKey', String(id), String(key || '')),
  clearKey: (id) => ipcRenderer.invoke('acora:engines:clearKey', String(id)),
  openDocs: (id) => ipcRenderer.invoke('acora:engines:openDocs', String(id)),
  onInstall: (cb) => { onInstall = typeof cb === 'function' ? cb : null; },
};

// 새 버전 다리 (v19 B3, src/update.js가 씀): 상태 {status, version} 읽기 · 바뀜 듣기(듣는 곳 하나) · 지금 확인 · 다시 시작해 설치
let onUpdate = null;
ipcRenderer.on('acora:app:update-state', (_e, st) => { if (onUpdate) onUpdate(st); });
const update = {
  state: () => ipcRenderer.invoke('acora:app:update:state'),
  check: () => ipcRenderer.invoke('acora:app:update:check'),
  install: () => ipcRenderer.invoke('acora:app:update:install'),
  onState: (cb) => { onUpdate = typeof cb === 'function' ? cb : null; },
};

// 첫 실행 창(로컬 파일): 엔진 줄 + [시작]
if (location.protocol === 'file:') {
  contextBridge.exposeInMainWorld('acora', { ...engines, continue: () => ipcRenderer.invoke('acora:continue') });
}
// 앱 화면(서버 주소): 창 버튼 색 맞춤 · 엔진 줄 · 승인 머리 등 (메인 프로세스가 보낸 창·주소를 다시 확인)
else if (/^https?:$/.test(location.protocol)) {
  contextBridge.exposeInMainWorld('acoraDesktop', {
    setTheme: (t) => ipcRenderer.invoke('acora:app:setTheme', t === 'light' ? 'light' : 'dark'),
    openEngineSetup: (t) => ipcRenderer.invoke('acora:app:openEngineSetup', t === 'light' ? 'light' : 'dark'), // 엔진 줄 창 (트레이 '엔진 연결 설정'과 같은 창)
    engines, // 설정 'AI 엔진' 줄 (상태에는 위치·키가 없음)
    update, // 새 버전 (desktop/updater.cjs)
    openArtifact: (url) => ipcRenderer.invoke('acora:app:openArtifact', String(url || '')), // 아티팩트를 기본 브라우저로 (메인이 이 서버의 아티팩트 raw 주소만 엶, shared/rawpath.cjs)
    uiHeaders: () => ipcRenderer.invoke('acora:app:uiHeaders'), // 명령 단계 승인 머리 {X-Acora-UI} (아티팩트 iframe에는 preload가 없음)
    ...(caps.voice ? { voiceType: () => ipcRenderer.invoke('acora:app:voiceType') } : {}), // 11-27 입력칸 마이크: Windows 음성 입력(Win+H) 열기 (Electron은 브라우저 음성 인식이 안 됨). 없으면 화면이 마이크 버튼을 안 그림 (Composer)
    copyText: (t) => ipcRenderer.invoke('acora:app:copy', typeof t === 'string' ? t : ''), // 11-29 G 복사: 클립보드 쓰기만 (읽기 없음). 권한 요청은 계속 모두 거절
    notify: (title, body, tag) => ipcRenderer.invoke('acora:app:notify', String(title || ''), String(body || ''), String(tag || '')), // P6 OS 알림 (나를 기다림·실패만)
    onNotifyClick: (cb) => { ipcRenderer.on('acora:app:notify-click', (_e, id) => cb(String(id || ''))); }, // 알림 누름 → 그 대화 열기
    // F6 작업 폴더 다리: 화면은 agent id + 작업 폴더 안 상대 경로만 줌. 메인이 서버 resolve로 확인한 절대 경로만 씀 (확인 안 되면 아무것도 안 함)
    pickFolder: () => ipcRenderer.invoke('acora:app:pickFolder'), // OS 폴더 고르기 창 → 경로 | null
    pickFile: (image) => ipcRenderer.invoke('acora:app:pickFile', !!image), // OS 파일 고르기 창 (image = 그림만) → 경로 | null (빈칸 파일·이미지 형식, 노드 v2)
    revealPath: (url) => ipcRenderer.invoke('acora:app:revealPath', url), // 대화 속 file:/// 링크 = 폴더 열기·파일 고른 채 보이기 (v9 K, 실행 없음)
    openData: () => ipcRenderer.invoke('acora:app:openData'), // 설정 데이터 폴더 [열기] (v9 R)
    revealWork: (agentId, p) => ipcRenderer.invoke('acora:app:revealWork', agentId, p), // 탐색기·Finder에서 보이기 ('' = 작업 폴더 자체 열기)
    openWork: (agentId, p) => ipcRenderer.invoke('acora:app:openWork', agentId, p), // 기본 앱으로 열기
    trashWork: (agentId, paths) => ipcRenderer.invoke('acora:app:trashWork', agentId, paths), // OS 휴지통 → {ok, n}
    clipboardFiles: () => ipcRenderer.invoke('acora:app:clipboardFiles'), // 탐색기·Finder에서 복사한 파일·폴더 절대 경로만 (글·그림은 안 읽음)
    pathOfDropped: (f) => { try { return webUtils.getPathForFile(f) || ''; } catch { return ''; } }, // 끌어다 놓은 OS 파일의 절대 경로 (File이 아니면 '')
  });
}
