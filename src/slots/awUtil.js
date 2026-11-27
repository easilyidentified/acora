// Agent 화면 공용: API 호출 · 시각 표시
export const api = (method, url, body, headers = {}) =>
  fetch(url, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body && JSON.stringify(body) }).then(async (r) => {
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(d.error || `HTTP ${r.status}`); e.status = r.status; if (d.reason) e.reason = d.reason; throw e; }
    return d;
  });
export const when = (ts) => {
  if (!ts) return '-';
  const d = new Date(ts), p = (n) => String(n).padStart(2, '0'), t = `${p(d.getHours())}:${p(d.getMinutes())}`;
  return d.toDateString() === new Date().toDateString() ? t : `${d.getMonth() + 1}/${d.getDate()} ${t}`;
};
export const q = (ME) => `as=${encodeURIComponent(ME)}`;
// SSE 알림 구독 (window 'mmp:sse')
export const onSse = (fn) => { const h = (ev) => fn(ev.detail || {}); window.addEventListener('mmp:sse', h); return () => window.removeEventListener('mmp:sse', h); };
// 명령 단계 승인 머리 {X-Acora-UI}: 바탕화면 앱 preload만 줌 (server/uisecret.mjs). 시험: localStorage 'acora.test'==='1' + 'acora.uiSecret'
export async function uiHeaders() {
  try { if (typeof window.acoraDesktop?.uiHeaders === 'function') return (await window.acoraDesktop.uiHeaders()) || {}; } catch { /* 앱 창이 아님 */ }
  try { if (localStorage.getItem('acora.test') === '1' && localStorage.getItem('acora.uiSecret')) return { 'X-Acora-UI': localStorage.getItem('acora.uiSecret') }; } catch { /* 저장소 못 씀 */ }
  return {};
}
export const testMode = () => { try { return localStorage.getItem('acora.test') === '1'; } catch { return false; } }; // 시험 고리 켜짐 (11-27 Composer도 씀)
