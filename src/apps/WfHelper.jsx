import React, { useEffect, useRef, useState } from 'react';
import { api } from '../slots/awUtil.js';
import { IconBookmark, IconClock, IconDownload, IconPlay, IconSend, IconSpark, IconX } from '../slots/icons.jsx';
import { timeText } from '../../shared/wfpack.mjs';
import { useStickToBottom } from '../slots/useStickToBottom.js';
import JumpBottom from '../slots/JumpBottom.jsx';
import { t } from '../../shared/i18n/index.mjs';

/**
 * Community 도우미 (11-27 I단계 Workflow 도우미 → v13: workflow + skill 한 목록에서 고름): 검색칸 옆 AI 아이콘 → 작은 대화창. 기록은 사람마다 하나로 이어짐 (server/wfhelper.mjs)
 * AI가 고른 것 = 카드 → [열기](오른쪽 패널) · 저장 · workflow [바로 써보기](agent 고르기) | skill [설치]·[설치됨]·[업데이트]. AI는 아무것도 바꾸지 않음
 * 목록 하나 (v7 W0, 서버 Workflows 목록). [바로 써보기]도 화면의 신뢰 문(withTrust)을 지남
 * selector: [data-wf-ai] [data-wf-helper] [data-wfh-msg=<id>][data-role] [data-wfh-pick=<id>] [data-wfh-open] [data-wfh-save][aria-pressed] [data-wfh-try] [data-wfh-install][data-state] [data-wfh-input] [data-wfh-send] [data-wfh-busy]
 */
export default function WfHelper({ ME, items, saved = [], onOpen, onSave, onTry, onInstall, onClose }) {
  const q = `as=${encodeURIComponent(ME)}`;
  const [msgs, setMsgs] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const inp = useRef(null);
  const [box, toBottom, stuck] = useStickToBottom(); // 맨 아래에 붙어 있을 때만 따라감 (v4 R1)
  useEffect(() => { api('GET', `/api/wf-helper?${q}`).then((d) => setMsgs(d.messages || [])).catch((e) => { setMsgs([]); setErr(t('wfHelper.err.loadHistory', { v: e.reason || e.message })); }); }, [q]);
  useEffect(() => { inp.current?.focus(); }, []);
  const send = async () => {
    const t = text.trim(); if (!t || busy) return;
    setBusy(true); setErr(''); setText(''); toBottom();
    setMsgs((m) => [...(m || []), { id: `tmp-${Date.now()}`, role: 'user', text: t }]);
    try { const d = await api('POST', '/api/wf-helper', { as: ME, text: t }); setMsgs((m) => [...m, d.message]); }
    catch (e) { setErr(e.message); api('GET', `/api/wf-helper?${q}`).then((d) => setMsgs(d.messages || [])).catch(() => {}); }
    finally { setBusy(false); inp.current?.focus(); }
  };
  return (
    <div className="wfh" data-wf-helper role="dialog" aria-label={t('wfHelper.title')} onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
      <div className="wfh-h"><IconSpark size={15} /><b>{t('wfHelper.title')}</b><span className="wfp-fill" /><button className="ib bi-x" title={t('common.close')} onClick={onClose}><IconX size={13} /></button></div>
      <div className="wfh-list" ref={box}>
        {msgs === null ? <div className="wfp-muted">{t('common.loading')}</div> : !msgs.length && <div className="wfh-hint">{t('wfHelper.hint')}</div>}
        {(msgs || []).map((m) => (
          <div key={m.id} className={`wfh-m ${m.role === 'user' ? 'me' : ''} ${m.error ? 'err' : ''}`} data-wfh-msg={m.id} data-role={m.role}>
            <div className="wfh-b">{m.text}</div>
            {m.picks?.map((id) => { const p = items.find((x) => x.id === id); if (!p) return null; const on = saved.includes(id); return (
              <div key={id} className="wfh-card" data-wfh-pick={id}>
                <div className="wfh-ct"><b>{p.title}</b>{p.kind === 'skill' ? <span className="wfp-muted aw-ellipsis" title={p.repo}>{p.repo}</span> : <span className="wfp-time" title={t('wfHelper.authorEstimate')}><IconClock size={11} />{timeText(p.time)}</span>}</div>
                <div className="wfh-acts">
                  <button className="aw-btn" data-wfh-open title={t('wfHelper.openRight')} onClick={() => onOpen(p)}>{t('common.open')}</button>
                  <button className={`ib wfp-icb ${on ? 'on' : ''}`} data-wfh-save aria-pressed={on} title={on ? t('wfHelper.unsave') : t('wfHelper.save')} aria-label={t('common.save')} onClick={() => onSave(p, !on)}><IconBookmark size={14} /></button>
                  {p.kind === 'skill'
                    ? <button className="aw-btn pri" data-wfh-install data-state={p.installed && !p.update ? 'done' : p.update ? 'update' : 'new'} disabled={p.installed && !p.update} onClick={() => onInstall(p)}><IconDownload size={12} />{p.installed && !p.update ? t('wfHelper.installed') : p.update ? t('common.update') : t('wfHelper.install')}</button>
                    : <button className="aw-btn pri" data-wfh-try title={t('wfHelper.tryItTip')} onClick={() => onTry(p)}><IconPlay size={12} />{t('wfHelper.tryIt')}</button>}
                </div>
              </div>
            ); })}
          </div>
        ))}
        {busy && <div className="wfh-m" data-wfh-busy><div className="wfh-b wfh-dots"><span /><span /><span /></div></div>}
      </div>
      <JumpBottom stuck={stuck} working={busy} onClick={toBottom} />
      {err && <div className="wfp-err">{err}</div>}
      <div className="wfh-in">
        <textarea ref={inp} data-wfh-input rows={1} placeholder={t('wfHelper.placeholder')} aria-label={t('wfHelper.inputLabel')} value={text} maxLength={1000}
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
        <button className="aw-btn pri wfh-send" data-wfh-send title={t('wfHelper.sendTitle')} aria-label={t('common.send')} disabled={!text.trim() || busy} onClick={send}><IconSend size={14} /></button>
      </div>
    </div>
  );
}
