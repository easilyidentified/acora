// Agent 화면 공용: API 호출 · 시각 표시
//   쓰기 요청(GET·HEAD 아님)에는 화면 비밀값 머리(uiHeaders)를 여기서 붙임 = 사람 전용 API(server/uisecret.mjs humanOnly)가 호출 자리마다 빠지지 않게. 같은 출처에만 (다른 서버로 비밀값이 나가지 않게)
import { t, fmtDate } from '../../shared/i18n/index.mjs';
const sameOrigin = (url) => { try { return new URL(url, location.href).origin === location.origin; } catch { return false; } };
export const api = async (method, url, body, headers = {}) => {
  const ui = !/^(GET|HEAD)$/i.test(method) && sameOrigin(url) ? await uiHeaders() : {};
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json', ...ui, ...headers }, body: body && JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  // 오류 한 곳 (v19 A2): e.message = 사람이 읽는 문구 (서버 reason, 없으면 코드) · e.code = 코드 (견줄 때는 이것만) · e.reason = 서버가 준 문구 (있을 때만)
  if (!r.ok) { const code = d.error || `HTTP ${r.status}`, e = new Error(d.reason || code); e.code = code; e.status = r.status; if (d.reason) e.reason = d.reason; e.data = d; throw e; }
  return d;
};
export const when = (ts) => {
  if (!ts) return '-';
  const d = new Date(ts), p = (n) => String(n).padStart(2, '0'), t = `${p(d.getHours())}:${p(d.getMinutes())}`;
  return d.toDateString() === new Date().toDateString() ? t : `${d.getMonth() + 1}/${d.getDate()} ${t}`;
};
// 짧은 시각 (v4 R4 메시지 아래 줄 · 옆 패널 목록): 방금 · n분 전 · n시간 전(오늘) · 어제 · M월 D일 (다른 해 = YYYY. M. D.) · 툴팁 = fullTime
export const ago = (ts, now = Date.now()) => {
  const d = new Date(ts); if (!ts || Number.isNaN(d.getTime())) return '';
  const m = Math.floor((now - d.getTime()) / 60000), today = new Date(now), y = new Date(now - 86400000);
  if (m < 1) return t('awUtil.ago.justNow');
  if (m < 60) return t('awUtil.ago.minutes', { m });
  if (d.toDateString() === today.toDateString()) return t('awUtil.ago.hours', { v: Math.floor(m / 60) });
  if (d.toDateString() === y.toDateString()) return t('awUtil.ago.yesterday');
  return d.getFullYear() === today.getFullYear() ? fmtDate(d, { month: 'long', day: 'numeric' }) : `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`;
};
export const fullTime = (ts) => { const d = new Date(ts); return !ts || Number.isNaN(d.getTime()) ? '' : fmtDate(d, { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit' }); };
export const q = (ME) => `as=${encodeURIComponent(ME)}`;
// 뒤 작업 하나 멈춤 (v14): 대화 멈춤 길에 {task}. 결과 {stopped: 0|1}, 목록은 서버 알림(bg)으로 바뀜
export const stopTask = (convId, ME, task) => api('POST', `/api/convs/${convId}/stop`, { as: ME, task });
// SSE 알림 구독 (window 'mmp:sse')
export const onSse = (fn) => { const h = (ev) => fn(ev.detail || {}); window.addEventListener('mmp:sse', h); return () => window.removeEventListener('mmp:sse', h); };
// 화면 비밀값 머리 {X-Acora-UI}: 바탕화면 앱 preload만 줌 (server/uisecret.mjs). api()가 쓰기 요청에 붙임. 시험: localStorage 'acora.test'==='1' + 'acora.uiSecret'
export async function uiHeaders() {
  try { if (typeof window.acoraDesktop?.uiHeaders === 'function') return (await window.acoraDesktop.uiHeaders()) || {}; } catch { /* 앱 창이 아님 */ }
  try { if (localStorage.getItem('acora.test') === '1' && localStorage.getItem('acora.uiSecret')) return { 'X-Acora-UI': localStorage.getItem('acora.uiSecret') }; } catch { /* 저장소 못 씀 */ }
  return {};
}
export const testMode = () => { try { return localStorage.getItem('acora.test') === '1'; } catch { return false; } }; // 시험 고리 켜짐 (11-27 Composer도 씀)
// 앱 공용 복사 (11-29 G): 바탕화면 앱은 권한 요청을 모두 거절해 navigator.clipboard가 막힘 → preload 다리(메인 프로세스 clipboard.writeText). 그 밖에는 브라우저 클립보드. 실패면 throw
// 바깥 주소 아티팩트 (v8): 주소 이름 = www. 뺀 호스트 (대화 카드·목록 두 곳·옆 창 머리·탭이 같이 씀) · 기본 브라우저로 열기 (바탕화면 앱은 새 창을 기본 브라우저로 넘김)
export const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
export const openExt = (url) => { window.open(url, '_blank', 'noopener'); };
export async function copyText(text) {
  const t = String(text ?? '');
  if (typeof window.acoraDesktop?.copyText === 'function') { if (await window.acoraDesktop.copyText(t)) return; throw new Error('COPY_FAILED'); }
  await navigator.clipboard.writeText(t);
}
