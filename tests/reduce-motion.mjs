// 화면 시험 = OS '움직임 줄이기'를 켠 상태 (next-build-v3 8절): 시험용 스위치 없이 사용자와 같은 길 (prefers-reduced-motion → --m 0)
// 두 길: (1) 시험 파일마다 자기 창 연결에 reduceMotionOn(call) — 그 연결이 열린 동안 유지 (다른 연결이 붙었다 떨어지면 풀릴 수 있어 시험마다 다시 켬)
//         (2) run.mjs가 브라우저에 reduceMotion(port) — 시험 중 새로 열리는 창(팝업·새 탭)까지
const FEATURE = { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] };

export async function reduceMotion(cdpPort) {
  const ver = await (await fetch(`http://127.0.0.1:${cdpPort}/json/version`)).json();
  const ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let n = 0; const wait = new Map();
  const call = (method, params = {}, sessionId) => new Promise((ok) => { const id = ++n; wait.set(id, ok); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  ws.onmessage = async (e) => {
    const m = JSON.parse(e.data);
    if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); return; }
    if (m.method === 'Target.targetCreated') { // 자동 붙기가 놓치는 창 (Edge가 다시 띄우는 edge:// 대화 창 등)도 붙음
      const t = m.params.targetInfo;
      if (t.type === 'page' && !t.attached) call('Target.attachToTarget', { targetId: t.targetId, flatten: true });
      return;
    }
    if (m.method !== 'Target.attachedToTarget') return;
    const { sessionId, targetInfo, waitingForDebugger } = m.params;
    if (targetInfo.type === 'page') await call('Emulation.setEmulatedMedia', FEATURE, sessionId);
    if (waitingForDebugger) await call('Runtime.runIfWaitingForDebugger', {}, sessionId); // 새 창은 멈춘 채 붙음 → 설정 뒤 풂
  };
  await call('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
  await call('Target.setDiscoverTargets', { discover: true });
  return { close: () => ws.close() };
}

// 창 하나에만 (바탕화면 시험처럼 창마다 연결을 여는 곳): 이미 열린 CDP 연결의 call로
export const reduceMotionOn = (call) => call('Emulation.setEmulatedMedia', FEATURE);
