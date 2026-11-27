// 첫 실행 안내 화면(로컬 파일)에만 최소 기능을 노출. 앱 본 화면(서버 주소)에는 아무것도 노출하지 않음
const { contextBridge, ipcRenderer } = require('electron');

if (location.protocol === 'file:') {
  contextBridge.exposeInMainWorld('acora', {
    status: () => ipcRenderer.invoke('acora:status'),
    install: () => ipcRenderer.invoke('acora:install'), // 이미 설치 중이면 그 설치의 상태를 돌려줌
    installState: () => ipcRenderer.invoke('acora:installState'),
    onInstall: (cb) => ipcRenderer.on('acora:install-state', (_e, st) => cb(st)),
    login: () => ipcRenderer.invoke('acora:login'),
    saveKey: (key) => ipcRenderer.invoke('acora:saveKey', key),
    clearKey: () => ipcRenderer.invoke('acora:clearKey'),
    continue: () => ipcRenderer.invoke('acora:continue'),
    openDocs: () => ipcRenderer.invoke('acora:openDocs'),
  });
}
// 앱 화면(서버 주소): 창 버튼 색 맞춤 · 'Claude 연결 설정' 열기 · 승인 머리. 데이터는 돌려주지 않음 (메인 프로세스가 보낸 창·주소를 다시 확인)
else if (/^https?:$/.test(location.protocol)) {
  contextBridge.exposeInMainWorld('acoraDesktop', {
    setTheme: (t) => ipcRenderer.invoke('acora:app:setTheme', t === 'light' ? 'light' : 'dark'),
    openClaudeSetup: (t) => ipcRenderer.invoke('acora:app:openClaudeSetup', t === 'light' ? 'light' : 'dark'),
    openArtifact: (url) => ipcRenderer.invoke('acora:app:openArtifact', String(url || '')), // 아티팩트를 기본 브라우저로 (메인이 이 서버의 /api/dashboards/<id>/raw 주소만 엶)
    uiHeaders: () => ipcRenderer.invoke('acora:app:uiHeaders'), // 명령 단계 승인 머리 {X-Acora-UI} (아티팩트 iframe에는 preload가 없음)
    voiceType: () => ipcRenderer.invoke('acora:app:voiceType'), // 11-27 입력칸 마이크: Windows 음성 입력(Win+H) 열기 (Electron은 브라우저 음성 인식이 안 됨)
  });
}
