import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useExit } from '../motion.js';
import { blockCsp, appBase } from '../../shared/blockcsp.mjs';
import ApprovalCard from '../slots/ApprovalCard.jsx';
import { IconRefresh, IconShield } from '../slots/icons.jsx';
import { PERM_LABEL } from '../../shared/appRules.mjs';
import { fetchApp, useAppHost } from './host.js';
import { cn } from 'cn';
import { Tip } from '@/components/Tip';
import { ICB, BTN, BTN_PRI, TOAST_IN } from '../slots/pageStyle.js';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 설치 앱 화면 (앱 규격 v0 3절): 격리 iframe 1개 (sandbox="allow-scripts"만, same-origin 없음) + 그 위에 호스트가 그리는 승인 카드·짧은 알림
 * props { appId, ME, active } · active=false면 숨기기만 함 (iframe 유지)
 * csp 속성(CSP Embedded Enforcement): 앱이 다른 페이지로 이동하면 브라우저가 막음. 같은 iframe이 두 번 읽히면(스스로 이동) 연결을 끊음 (블록과 같은 규칙)
 * 민감 권한 묻는 창 (L4): 외부 앱이 data.read·file.pick·workflow.run을 처음 쓸 때 호스트가 앱 위에 그림. 앱은 이 창을 보거나 누를 수 없음
 * selector: [data-k~=appf][data-app] · iframe[data-app-frame] · [data-app-approvals] .apv · [data-app-toast] · [data-app-note] · [data-app-prompt=<권한>] [data-prompt=once|always|deny]
 */
// 앱 위에 호스트가 띄우는 칸 (승인 카드 · 권한 묻는 창) · 앱이 비었을 때 한 줄
const OVER = 'absolute inset-0 z-20 flex flex-col items-center gap-2 overflow-auto bg-black/30 px-6 pt-16 pb-6';
const NOTE = 'm-auto flex items-center gap-2 text-[13px] text-sub';

export default function AppFrame({ appId, ME, active = true }) {
  const [app, setApp] = useState(null);
  const [error, setError] = useState('');
  const [nonce, setNonce] = useState(0);
  const [moved, setMoved] = useState(false);
  const [toast, setToast] = useState('');
  const [toastShown, toastLeaving, toastBox] = useExit(toast);
  const [prompt, setPrompt] = useState(null); // { perm, resolve }
  const frameRef = useRef(null), loads = useRef(0), timer = useRef();
  const flash = useCallback((t) => { if (!t) return; setToast(t); clearTimeout(timer.current); timer.current = setTimeout(() => setToast(''), 3000); }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    let off = false; setApp(null); setError('');
    fetchApp(appId).then((a) => { if (!off) setApp(a); }, (e) => { if (!off) setError(e.status === 404 ? t('appFrame.notFound') : t('appFrame.openFail', { v: e.reason || e.message })); });
    return () => { off = true; };
  }, [appId]);

  const live = app?.enabled && !moved ? app : null;
  const onPrompt = useCallback((perm) => new Promise((resolve) => setPrompt({ perm, resolve })), []);
  const answer = (decision) => { prompt?.resolve(decision); setPrompt(null); };
  const promptRef = useRef(null); promptRef.current = prompt;
  useEffect(() => () => promptRef.current?.resolve('deny'), []); // 화면이 내려가면 거절로
  useEffect(() => { if (!live && promptRef.current) { promptRef.current.resolve('deny'); setPrompt(null); } }, [live]);
  const { approvals, reloadApprovals } = useAppHost({ app: live, ME, frameRef, onToast: flash, onPrompt, active });
  const reopen = () => { loads.current = 0; setMoved(false); setNonce((v) => v + 1); };
  const onLoad = () => { if (++loads.current > 1) { setMoved(true); try { frameRef.current.src = 'about:blank'; } catch { /* 없어짐 */ } } };
  const csp = app ? blockCsp({ base: appBase(window.location.origin, app.id, app.version), allow: app.allow || [] }) : '';

  return (
    <div data-k="appf" className="relative flex h-full min-h-0 min-w-0 flex-1 bg-box" data-app={appId} style={active ? undefined : { display: 'none' }}>
      {error ? <div className={NOTE} data-app-note>{error}</div>
        : !app ? null
        : !app.enabled ? <div className={NOTE} data-app-note>{t('appFrame.disabled')}</div>
        : moved ? <div className={NOTE} data-app-note>{t('appFrame.navBlocked')}<Tip label={t('appFrame.reopen')}><button type="button" data-k="ib" className={ICB} aria-label={t('appFrame.reopen')} onClick={reopen}><IconRefresh size={14} /></button></Tip></div>
        : <iframe key={nonce} ref={frameRef} className="size-full flex-1 border-0 bg-box" data-app-frame title={app.name} sandbox="allow-scripts" csp={csp} src={app.url} onLoad={onLoad} />}
      {live && approvals.length > 0 && <div className={cn(OVER, '[&_[data-approval]]:w-[min(520px,100%)] [&_[data-approval]]:shadow-pop')} data-app-approvals>
        {approvals.map((a) => <ApprovalCard key={a.id} a={a} as={ME} onDone={reloadApprovals} flash={flash} />)}
      </div>}
      {live && prompt && <div className={OVER} data-app-prompt={prompt.perm}>
        <div className="flex w-[min(400px,100%)] flex-col gap-2.5 rounded-[18px] bg-raise p-5 text-[13px] text-ink shadow-pop" role="dialog" aria-label={t('appFrame.permissionRequest')}>
          <div className="flex items-center gap-2 text-[14px]"><IconShield size={18} /><b>{app.name}</b></div>
          <div className="text-[15px] font-semibold">{PERM_LABEL[prompt.perm] || prompt.perm}</div>
          {app.declared?.find((x) => x.name === prompt.perm)?.why && <div className="text-sub">{app.declared.find((x) => x.name === prompt.perm).why}</div>}
          <div className="mt-1 flex justify-end gap-2">
            <button type="button" data-k="aw-btn" className={BTN} data-prompt="deny" onClick={() => answer('deny')}>{t('common.deny')}</button>
            <button type="button" data-k="aw-btn" className={BTN} data-prompt="always" onClick={() => answer('always')}>{t('appFrame.allowAlways')}</button>
            <button type="button" data-k="aw-btn pri" className={BTN_PRI} data-prompt="once" onClick={() => answer('once')}>{t('appFrame.allowOnce')}</button>
          </div>
        </div>
      </div>}
      {toastShown && <div ref={toastBox} className={cn('pointer-events-none absolute bottom-6 left-1/2 z-30 max-w-[min(480px,calc(100%-48px))] -translate-x-1/2 truncate rounded-xl bg-raise px-3.5 py-2 text-[13px] text-ink shadow-pop', TOAST_IN)} data-app-toast role="status" data-leaving={toastLeaving || undefined}>{toastShown}</div>}
    </div>
  );
}

export { AppFrame }; // 앱 전환(App.jsx)이 이름으로 가져감
