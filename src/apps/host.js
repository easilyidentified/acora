// 설치 앱 호스트 (앱 규격 v0 3·4절): 앱 iframe 신호(acora:2) → 권한 확인 → 서버 앱 통로 /api/app-rpc (X-Acora-App은 여기서만 붙임)
// 보낸 앱은 event.source === 그 앱 iframe의 contentWindow 로만 확인 (앱이 보낸 id·이름은 안 믿음). 모르는 창의 신호는 버림
// 앱에 보내는 알림 {acora:2, event, data}: theme(테마 바뀜) · visibility({visible, focused}: 앱이 보이는지·창 초점) · conv(이 앱 대화의 진행·새 글·부분 답, 새·바뀐 글 message·제목 title 포함) · approval(승인 대기 여부만, 내용은 호스트 화면에만)
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, onSse, q } from '../slots/awUtil.js';
import { methodAllowed, HOST_METHODS, APP_METHODS, needsPrompt } from '../../shared/appRules.mjs';
import { t } from '../../shared/i18n/index.mjs';

// 윈도우 알림: 호스트 화면의 Web Notification (Electron이 윈도우 알림으로 보임). 권한이 없으면 한 번 묻고, 거절·없음이면 조용히 건너뜀
const osNotify = (appName, title, body, last) => {
  const now = Date.now(); if (now - last.current < NOTIFY_GAP || typeof Notification === 'undefined') return;
  const show = () => { try { new Notification(title || appName, { body: body || '', silent: false }); last.current = now; } catch { /* 못 띄움 */ } };
  if (Notification.permission === 'granted') show();
  else if (Notification.permission === 'default') Notification.requestPermission().then((p) => { if (p === 'granted') show(); }).catch(() => {});
};
export const fetchApp = (appId) => api('GET', `/api/apps/${encodeURIComponent(appId)}`).then((d) => d.app);
export const appRpc = (appId, method, as, params, ticket) =>
  api('POST', `/api/app-rpc/${encodeURIComponent(appId)}/${encodeURIComponent(method)}`, { as, params, ...(ticket ? { ticket } : {}) }, { 'X-Acora-App': appId });
// 민감 권한 동의 (사람 전용 API, 앱 머리 없음): decision 'once'면 1회용 표 { ticket }
export const appConsent = (appId, permission, decision) =>
  api('POST', `/api/apps/${encodeURIComponent(appId)}/consent`, { permission, decision });

// 앱에 넘기는 색 이름(앱 SDK 규격, 바꾸지 않음) → 읽는 원본 (src/tokens.css · 글꼴 = app.css --font-sans)
const TOKENS = { bg: 'a-box', surface: 'a-tint', 'surface-2': 'a-bubble', text: 'a-text', muted: 'a-text-2', faint: 'a-sub', border: 'a-edge', accent: 'a-accent', 'on-accent': 'a-on-accent', ok: 'a-ok', warn: 'a-warn', err: 'a-err', font: 'font-sans', 'r-ctl': 'r-ctl', 'r-md': 'r-md', 'r-card': 'r-card', hover: 'a-hover', selected: 'a-sel' };
export const themeData = () => {
  const cs = getComputedStyle(document.documentElement);
  return { theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark', tokens: Object.fromEntries(Object.entries(TOKENS).map(([k, v]) => [k, cs.getPropertyValue('--' + v).trim()])) }; // selected = 고른 목록 줄
};
// agent 사진: 앱은 서버 주소를 못 읽음(CSP) → 호스트가 data: 주소로 바꿔 줌
const toDataUrl = (url) => fetch(url).then((r) => (r.ok ? r.blob() : null)).then((b) => b && new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => res(null); fr.readAsDataURL(b); }));
const NOTIFY_GAP = 10000; // 앱 하나당 윈도우 알림 간격 (ms)
const RATE = 50; // 1초에 받는 부탁 상한 (넘으면 RATE_LIMITED)

// app = GET /api/apps/<id>의 app (켜진 앱만 넘김) · frameRef = 앱 iframe · onToast(글) = 앱 위 짧은 알림
// onPrompt(perm) → Promise<'once'|'always'|'deny'>: 외부 앱이 민감 권한(data.read·file.pick·workflow.run)을 처음 쓸 때 호스트가 앱 위에 묻는 창 (한 번에 하나씩)
export function useAppHost({ app, ME, frameRef, onToast, onPrompt, active = true }) {
  const convs = useRef(new Set()); // 이 앱이 만든 대화 (알림 거르기)
  const waiting = useRef(new Map()); // convId → 승인 대기 중인지 (바뀔 때만 앱에 알림)
  const [approvals, setApprovals] = useState([]);
  const toastRef = useRef(onToast); toastRef.current = onToast;
  const promptRef = useRef(onPrompt); promptRef.current = onPrompt;
  const always = useRef(new Set()); // 이 화면에서 [항상 허락]한 권한 (서버 기록과 함께)
  const asking = useRef(Promise.resolve());
  const activeRef = useRef(active); activeRef.current = active;
  const lastNote = useRef(0);
  const sendVis = useRef(null);
  useEffect(() => { always.current = new Set(app?.always || []); }, [app]);
  // 묻는 창: 차례로 하나씩. 기다리는 사이 [항상 허락]이 되었으면 다시 묻지 않음. 반환 = 1회용 표(없으면 null), 거절이면 throw
  const ask = useCallback((method) => {
    const run = async () => {
      if (!needsPrompt({ source: app.source, always: [...always.current] }, method)) return null;
      const perm = APP_METHODS[method];
      const decision = promptRef.current ? await promptRef.current(perm) : 'deny';
      const r = await appConsent(app.id, perm, decision);
      if (decision === 'deny') throw Object.assign(new Error('PERMISSION_DENIED'), { reason: t('host.denied') });
      if (decision === 'always') always.current.add(perm);
      return r.ticket || null;
    };
    const next = asking.current.then(run, run);
    asking.current = next.catch(() => {});
    return next;
  }, [app]);
  const post = useCallback((msg) => { try { frameRef.current?.contentWindow?.postMessage({ acora: 2, ...msg }, '*'); } catch { /* 창이 없어짐 */ } }, [frameRef]);

  // 이 앱 대화의 승인 대기: 카드는 호스트가 앱 위에 그림, 앱에는 대기 여부만
  const loadApprovals = useCallback(async () => {
    if (!app || !convs.current.size) { setApprovals([]); return; }
    const d = await api('GET', `/api/approvals?${q(ME)}`).catch(() => null); if (!d) return;
    const mine = (d.approvals || []).filter((a) => a.convId && convs.current.has(a.convId));
    setApprovals(mine);
    for (const id of convs.current) {
      const w = mine.some((a) => a.convId === id);
      if ((waiting.current.get(id) || false) !== w) { waiting.current.set(id, w); post({ event: 'approval', data: { convId: id, waiting: w } }); }
    }
  }, [app, ME, post]);
  const loadRef = useRef(loadApprovals); loadRef.current = loadApprovals;

  // 처음: 이 앱 대화 목록 (agent.talk 권한이 있을 때만)
  useEffect(() => {
    convs.current = new Set(); waiting.current = new Map(); setApprovals([]);
    if (!app?.permissions?.includes('agent.talk')) return;
    appRpc(app.id, 'conv.list', ME, {}).then((d) => { for (const c of d.result?.convs || []) convs.current.add(c.id); loadRef.current(); }).catch(() => {});
  }, [app, ME]);

  // 앱 → 호스트
  useEffect(() => {
    if (!app) return;
    let t0 = 0, n = 0;
    const onMsg = async (ev) => {
      const f = frameRef.current;
      if (!f || ev.source !== f.contentWindow) return; // 이 앱 iframe이 아님
      const d = ev.data; if (!d || d.acora !== 2 || typeof d.id !== 'string' || typeof d.method !== 'string') return;
      const reply = (ok, val) => { try { ev.source.postMessage(ok ? { acora: 2, id: d.id, ok: true, result: val } : { acora: 2, id: d.id, ok: false, error: val }, '*'); } catch { /* 창이 없어짐 */ } };
      const now = Date.now(); if (now - t0 > 1000) { t0 = now; n = 0; }
      if (++n > RATE) return reply(false, { code: 'RATE_LIMITED', message: t('host.rateLimited') });
      if (!methodAllowed(d.method, app.permissions)) return reply(false, { code: 'PERMISSION_DENIED', message: t('host.methodNotAllowed') });
      const params = d.params && typeof d.params === 'object' && !Array.isArray(d.params) ? d.params : {};
      try {
        let result;
        if (d.method === 'ui.theme') result = themeData();
        else if (d.method === 'ui.toast') { toastRef.current?.(String(params.text ?? '').slice(0, 120)); result = { ok: true }; }
        else if (!HOST_METHODS.includes(d.method)) {
          const ticket = await ask(d.method);
          result = (await appRpc(app.id, d.method, ME, params, ticket)).result;
          if (d.method === 'conv.create' && result?.conv?.id) convs.current.add(result.conv.id);
          if (d.method === 'conv.list') for (const c of result?.convs || []) convs.current.add(c.id);
          if (d.method === 'notify') {
            if (activeRef.current && document.hasFocus()) toastRef.current?.([result.title, result.body].filter(Boolean).join(' · ')); // 보이는 중: 앱 위 알림
            else osNotify(app.name, result.title, result.body, lastNote); // 안 보이거나 창에 초점 없음: 윈도우 알림 (호스트 화면의 Notification, 앱당 10초에 1번)
          }
          if (d.method === 'agent.list') for (const a of result?.agents || []) a.avatar = a.avatar && a.avatar.startsWith('/api/agents/') ? await toDataUrl(a.avatar).catch(() => null) : null;
        }
        reply(true, result);
      } catch (e) { reply(false, { code: e.code || e.message || 'ERROR', message: e.reason || e.message || t('common.failed') }); }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [app, ME, frameRef, ask]);

  // 호스트 → 앱: 테마
  useEffect(() => {
    if (!app) return;
    const mo = new MutationObserver(() => post({ event: 'theme', data: themeData() }));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => mo.disconnect();
  }, [app, post]);

  // 호스트 → 앱: 보임·창 초점 (앱 전환으로 숨김·보임, 창 초점 바뀜). 앱 쪽이 막 떠도 처음 값을 받도록 로드 직후에도 한 번 보냄
  useEffect(() => {
    if (!app) return;
    const send = (ev) => { const v = { visible: !!activeRef.current && document.visibilityState === 'visible', focused: ev?.type === 'focus' ? true : ev?.type === 'blur' ? false : document.hasFocus() }; post({ event: 'visibility', data: v }); };
    sendVis.current = () => send(); send();
    window.addEventListener('focus', send); window.addEventListener('blur', send); document.addEventListener('visibilitychange', send);
    return () => { window.removeEventListener('focus', send); window.removeEventListener('blur', send); document.removeEventListener('visibilitychange', send); sendVis.current = null; };
  }, [app, post]);
  useEffect(() => { sendVis.current?.(); }, [active]);

  // 호스트 → 앱: 이 앱 대화의 진행·새 글·부분 답 + 승인 대기 (화면 SSE를 그대로 씀)
  useEffect(() => {
    if (!app) return;
    return onSse((m) => {
      if (m.type === 'CONV_UPDATED' && convs.current.has(m.convId)) post({ event: 'conv', data: { convId: m.convId, working: !!m.working, doing: m.doing || '', messageId: m.messageId || null, ...(m.title ? { title: m.title } : {}), ...(m.message ? { message: m.message } : {}) } });
      else if (m.type === 'CONV_DELTA' && convs.current.has(m.convId)) post({ event: 'conv', data: { convId: m.convId, partial: String(m.text || '') } });
      if ((m.type === 'DOMAIN_MUTATED' && /^APPROVAL_/.test(m.mutation || '')) || m.type === 'SSE_OPEN' || (m.type === 'CONV_UPDATED' && convs.current.has(m.convId))) loadRef.current();
    });
  }, [app, post]);

  // 시험 고리 (localStorage 'acora.test' === '1'): window 'acora:test-app-approvals' {approvals} → 승인 대기 흉내 (진짜 claude 없이 카드·대기 알림 확인)
  useEffect(() => {
    if (!app) return;
    let on = false; try { on = localStorage.getItem('acora.test') === '1'; } catch { /* 저장소 못 씀 */ }
    if (!on) return;
    const h = (e) => { const list = Array.isArray(e.detail?.approvals) ? e.detail.approvals : []; setApprovals(list); for (const a of list) if (a.convId) post({ event: 'approval', data: { convId: a.convId, waiting: true } }); };
    window.addEventListener('acora:test-app-approvals', h);
    return () => window.removeEventListener('acora:test-app-approvals', h);
  }, [app, post]);

  return { approvals, reloadApprovals: loadApprovals };
}
