import React from 'react';
import { t } from '../shared/i18n/index.mjs';
import { Tip } from '@/components/Tip';

// 상태 4종 (P6, docs/specs/storage-engine-v0.md 4-4) — 원본 한 곳. 대화 목록·agent 페이지·Automation·workflow 칩이 모두 이것만 씀
//   working  작업 중 (돌기, 색 없음)
//   needs    나를 기다림 (주황): 승인·질문 카드 · workflow '여기서 확인' 멈춤 · 오류로 멈춘 workflow(재개 가능, 아직 안 봄)
//   done     끝남 (초록): 마지막으로 본 뒤 새 AI 답 — 열면 사라짐
//   failed   실패 (빨강): 마지막으로 본 뒤 실패한 답 · Automation 시작 실패 — 열면 사라짐
//   ''       아무 표시 없음
// 색 원칙: 내 눈이 필요할 때만 색. 글 대신 아이콘, 설명은 툴팁
export const TIP = { working: t('status.tip.working'), needs: t('status.tip.needs'), done: t('status.tip.done'), failed: t('common.failed') };
const NEEDS_TIP = { pending: t('status.needsTip.pending'), paused: t('status.needsTip.paused'), halt: t('status.needsTip.halt') };
// 실패 이유별 글 (12-07): 툴팁(tipOf)과 OS 알림 본문(notifyChanges)이 같이 읽음. 표에 없는 이유 = TIP·NOTIFY_BODY
export const FAILED_TIP = { busy: t('status.failedTip.busy'), error: t('status.failedTip.error'), missed: t('status.failedTip.missed') };

// 대화 c = /api/convs 한 줄 {working, pending, pendingAt, run:{status,error,at,endedAt}, last:{at, failed}}. seenAt = 이 PC에서 마지막으로 본 시각
// at = 그 상태가 생긴 시각 (알림 중복 막기 열쇠: 대화 id + 상태 + at)
export function convState(c, seenAt = '') {
  if (!c) return { s: '' };
  const r = c.run, lastAt = c.last?.at || '', seen = seenAt || '';
  if (c.pending > 0) return { s: 'needs', why: 'pending', at: c.pendingAt || '' };
  if (r?.status === 'paused') return { s: 'needs', why: 'paused', at: lastAt };
  if (c.working || r?.status === 'running') return { s: 'working' };
  if (r?.status === 'stopped' && r.error && r.at && (r.endedAt || '') > seen) return { s: 'needs', why: 'halt', at: r.endedAt };
  if (lastAt > seen) return { s: c.last.failed ? 'failed' : 'done', at: lastAt };
  return { s: '' };
}
// Automation a = /api/automations 한 줄 + 그 전용 대화 conv. 대화 상태가 먼저, 마지막 실행(runs[0])이 시작 실패(error·busy)·놓침(missed)이면 실패
export function autoState(a, conv, seenAt = '') {
  const cs = convState(conv, seenAt);
  if (cs.s === 'working' || cs.s === 'needs') return cs;
  const lr = a?.runs?.[0];
  if (lr && (lr.status === 'error' || lr.status === 'busy' || lr.status === 'missed') && lr.at > (seenAt || '') && !(conv?.last?.at > lr.at)) return { s: 'failed', why: lr.status, at: lr.at };
  return cs;
}
export const tipOf = (st) => (st.s === 'needs' ? NEEDS_TIP[st.why] || TIP.needs : FAILED_TIP[st.why] || TIP[st.s] || '');
// Automation 실행 기록 한 줄 (runs[] {status}) → 같은 4종 (12-07). started = 끝 결과를 모름 → 표시 없음
const RUN_S = { started: '', running: 'working', paused: 'needs', done: 'done' };
export const runState = (r) => ({ s: RUN_S[r.status] ?? 'failed', why: r.status });
// workflow 칩 상태(Plan.jsx chipStates) → 같은 4종 (색이 같게)
export const CHIP_STATE = { cur: 'working', pause: 'needs', halt: 'failed', done: 'done' };

// 표시 하나: 작업 중 = 도는 고리 · 나머지 = 색 점. 없으면 아무것도 안 그림. 설명 = 툴팁
const MARK = {
  working: 'size-[11px] rounded-full border-[1.6px] border-off border-t-ink animate-spin [animation-duration:calc(.9s*var(--m-loop,1))]',
  needs: 'size-2 rounded-full bg-warn-fill shadow-[0_0_0_3px_color-mix(in_srgb,var(--a-warn-fill)_22%,transparent)]',
  done: 'size-2 rounded-full bg-ok',
  failed: 'size-2 rounded-full bg-err',
};
export function StatusMark({ st, tip }) {
  const s = st?.s; if (!s) return null;
  const t = tip || tipOf(st);
  return <Tip label={t}><span data-k="st-mark" className={`inline-block flex-none ${MARK[s]}`} data-status={s} aria-label={t} role="img" /></Tip>;
}

// ---------- 본 시각 (이 PC, localStorage) ----------
// {_since: 처음 쓴 시각, [convId]: 마지막으로 본 시각}. 기록 없는 대화 = _since (첫 실행 때 옛 대화가 모두 '끝남'이 되지 않게)
const SEEN_KEY = 'acora.convSeen';
const subs = new Set();
let seenCache = null;
export function loadSeen() {
  if (seenCache) return seenCache;
  let s = {}; try { s = JSON.parse(localStorage.getItem(SEEN_KEY)) || {}; } catch {}
  if (!s._since) { s._since = new Date().toISOString(); try { localStorage.setItem(SEEN_KEY, JSON.stringify(s)); } catch {} }
  seenCache = s; return s;
}
export const seenOf = (seen, id) => seen[id] || seen._since || '';
// 여러 창·탭: 쓰기 전에 저장된 값과 합침 (각 대화 = 더 늦은 시각), 다른 창이 쓰면 storage 알림으로 합침
const mergeSeen = (a, b) => { const o = { ...a }; for (const [k, v] of Object.entries(b || {})) if (typeof v === 'string' && (!o[k] || (k === '_since' ? v < o[k] : v > o[k]))) o[k] = v; return o; };
const readStored = () => { try { return JSON.parse(localStorage.getItem(SEEN_KEY)) || {}; } catch { return {}; } };
const setSeen = (s) => { seenCache = s; for (const f of subs) f(s); };
window.addEventListener('storage', (e) => { if (e.key === SEEN_KEY) setSeen(mergeSeen(loadSeen(), readStored())); });
export function markConvSeen(id) {
  if (!id) return;
  const s = mergeSeen(readStored(), { ...loadSeen(), [id]: new Date().toISOString() });
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(s)); } catch {}
  setSeen(s);
}
// 지운 대화의 본 시각 (convForget.js). 다른 창도 같은 SSE를 받아 자기 기억에서 지움
export function forgetSeen(id) {
  const s = { ...mergeSeen(readStored(), loadSeen()) }; delete s[id];
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(s)); } catch {}
  setSeen(s);
}
export function useSeen() {
  const [s, set] = React.useState(loadSeen);
  React.useEffect(() => { subs.add(set); return () => { subs.delete(set); }; }, []);
  return s;
}
// 사람이 이 창을 보고 있나 (초점 + 보임)
export const winFocused = () => document.visibilityState === 'visible' && document.hasFocus();
// 지금 화면에 보이는 대화 id들 (대화 화면·패널 대화 어디든: [data-conv-view=id]가 보이는 곳에 있음). 한 번에 읽음
export const visibleConvs = () => new Set([...document.querySelectorAll('[data-conv-view]')].filter((e) => e.dataset.convView && e.getClientRects().length > 0).map((e) => e.dataset.convView));
export const convVisible = (id) => visibleConvs().has(id);

// ---------- OS 알림 (2단계: 나를 기다림·실패만, 끝남은 초록 점만) ----------
const NOTIFY_KEY = 'acora.notify'; // '0' = 끔 (기본 켬)
export const notifyOn = () => { try { return localStorage.getItem(NOTIFY_KEY) !== '0'; } catch { return true; } };
export const setNotifyOn = (on) => { try { localStorage.setItem(NOTIFY_KEY, on ? '1' : '0'); } catch {} };
const testMode = () => { try { return localStorage.getItem('acora.test') === '1'; } catch { return false; } };
// '이 대화 열기' 길 하나 (알림 누름·배지): 먼저 Agent 화면으로 (App.jsx 'acora:show-agent' → 다른 앱·Bots를 보고 있어도), 그다음 그 대화
//   planId (12-07 실행 기록 줄): 대화가 열린 뒤 그 계획의 첫 실행 글로 (같은 이벤트에 실음, Plan.jsx PlanStrip이 받음)
export const openConv = (id, { planId } = {}) => { if (!id) return; window.dispatchEvent(new CustomEvent('acora:show-agent')); window.dispatchEvent(new CustomEvent('mmp:open-conv', { detail: { id, ...(planId ? { planId } : {}) } })); };
// 바탕화면 앱: 알림 누르면 창이 앞으로 오고 그 대화를 엶
window.acoraDesktop?.onNotifyClick?.((id) => typeof id === 'string' && openConv(id));
// 시험 고리: 'acora:test-notify-click' {convId} = 알림 누름과 같은 길
if (testMode()) window.addEventListener('acora:test-notify-click', (e) => openConv(e.detail?.convId));
export function notify({ title, body, convId }) {
  if (!notifyOn()) return false;
  if (testMode()) { (window.__acoraNotes ||= []).push({ title, body, convId }); return true; } // 시험: 실제 알림 대신 기록
  if (window.acoraDesktop?.notify) { window.acoraDesktop.notify(String(title || 'Acora'), String(body || ''), String(convId || '')).catch(() => {}); return true; }
  if (typeof Notification === 'undefined') return false;
  const show = () => { const n = new Notification(title || 'Acora', { body, tag: convId }); n.onclick = () => { window.focus(); openConv(convId); n.close(); }; };
  if (Notification.permission !== 'granted') return false; // 권한은 설정에서 켤 때만 물음 (askNotifyPermission)
  show(); return true;
}
// 브라우저: 설정에서 'OS 알림'을 켤 때만 권한을 물음 (바탕화면 앱은 필요 없음)
export const askNotifyPermission = () => { if (!window.acoraDesktop?.notify && typeof Notification !== 'undefined' && Notification.permission === 'default') Notification.requestPermission().catch(() => {}); };
// 상태판이 바뀔 때: 새로 '나를 기다림'·'실패'·'끝남'(답 완료, v19 U11)이 된 것만, 창을 안 보고 있거나 그 대화가 안 보일 때 알림
export const NOTIFY_BODY = { needs: t('status.notifyBody.needs'), failed: t('status.notifyBody.failed'), done: t('status.notifyBody.done') };
// 같은 일(대화 id + 상태 + 생긴 시각)은 한 번만 (늦게 온 옛 응답·다시 읽기로 상태가 오락가락해도)
const notified = new Set();
const noteKey = (id, st) => `${id}|${st.s}|${st.why || ''}|${st.at || ''}`;
export function notifyChanges(prev, next, titleOf) {
  if (!prev) { for (const [id, st] of next) if (NOTIFY_BODY[st.s]) notified.add(noteKey(id, st)); return []; } // 첫 상태판 = 이미 있던 것은 알린 것으로
  const out = [], vis = winFocused() ? visibleConvs() : new Set();
  for (const [id, st] of next) {
    if (!NOTIFY_BODY[st.s]) continue;
    const k = noteKey(id, st); if (notified.has(k)) continue;
    notified.add(k);
    if (vis.has(id)) continue;
    if (notify({ title: titleOf(id), body: FAILED_TIP[st.why] || NOTIFY_BODY[st.s], convId: id })) out.push(id);
  }
  return out;
}
