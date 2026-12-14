import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Bookmark, Clock, Download, Play, Sparkles, X } from 'lucide-react';
import { cn } from 'cn';
import { api } from '../slots/awUtil.js';
import { timeText } from '../../shared/wfpack.mjs';
import { useStickToBottom } from '../slots/useStickToBottom.js';
import JumpBottom from '../slots/JumpBottom.jsx';
import { Tip } from '@/components/Tip';
import { RING, ICB } from '../slots/pageStyle.js';
import { t } from '../../shared/i18n/index.mjs';

/**
 * Community 도우미 (11-27 I단계 Workflow 도우미 → v13: workflow + skill 한 목록에서 고름 · 12-14 T9 시안 v3 모양): 검색칸 옆 AI 아이콘 → 작은 대화창. 기록은 사람마다 하나로 이어짐 (server/wfhelper.mjs)
 * AI가 고른 것 = 카드 → [열기](오른쪽 패널) · 저장 · workflow [바로 써보기](agent 고르기) | skill [설치]·[설치됨]·[업데이트]. AI는 아무것도 바꾸지 않음
 * 목록 하나 (v7 W0, 서버 Workflows 목록). [바로 써보기]도 화면의 신뢰 문(withTrust)을 지남
 * selector: [data-wf-ai] [data-wf-helper] [data-wfh-msg=<id>][data-role] [data-wfh-pick=<id>] [data-wfh-open] [data-wfh-save][aria-pressed] [data-wfh-try] [data-wfh-install][data-state] [data-wfh-input] [data-wfh-send] [data-wfh-busy]
 */
const PILL = cn('inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium transition-colors snap disabled:opacity-40', RING);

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
    <div className="absolute top-[42px] right-0 z-30 flex h-[460px] w-[380px] flex-col overflow-hidden rounded-2xl bg-raise shadow-pop animate-in fade-in-0 zoom-in-95 snap" data-wf-helper role="dialog" aria-label={t('wfHelper.title')} onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
      <div className="flex h-12 shrink-0 items-center gap-2 pr-2 pl-4 text-ink">
        <Sparkles className="size-4 text-sub" strokeWidth={1.8} /><b className="flex-1 text-[14px] font-semibold">{t('wfHelper.title')}</b>
        <Tip label={t('common.close')}><button type="button" data-k="ib bi-x" className={ICB} aria-label={t('common.close')} onClick={onClose}><X className="size-4" strokeWidth={1.8} /></button></Tip>
      </div>
      <div className="relative flex min-h-0 flex-1 flex-col gap-2.5 overflow-auto px-3 pb-3" ref={box}>
        {msgs === null ? <div className="m-auto text-[13px] text-faint">{t('common.loading')}</div> : !msgs.length && <div className="m-auto text-[13px] text-faint">{t('wfHelper.hint')}</div>}
        {(msgs || []).map((m) => (
          <div key={m.id} className={cn('flex flex-col gap-1.5', m.role === 'user' ? 'items-end' : 'items-start')} data-wfh-msg={m.id} data-role={m.role}>
            <div className={cn('max-w-[88%] rounded-2xl px-3 py-2 text-[13.5px] leading-[1.5] whitespace-pre-wrap', m.role === 'user' ? 'bg-bubble text-ink' : 'text-ink', m.error && 'text-err')}>{m.text}</div>
            {m.picks?.map((id) => { const p = items.find((x) => x.id === id); if (!p) return null; const on = saved.includes(id); return (
              <div key={id} className="flex w-full flex-col gap-2 rounded-xl bg-tint p-3" data-wfh-pick={id}>
                <div className="flex items-center justify-between gap-2 text-[13.5px]">
                  <b className="truncate font-semibold text-ink">{p.title}</b>
                  {p.kind === 'skill' ? <Tip label={p.repo}><span className="truncate text-[12.5px] text-faint">{p.repo}</span></Tip>
                    : <Tip label={t('wfHelper.authorEstimate')}><span className="inline-flex shrink-0 items-center gap-1 text-[12.5px] text-faint"><Clock className="size-3" strokeWidth={1.9} />{timeText(p.time)}</span></Tip>}
                </div>
                <div className="flex items-center gap-1.5">
                  <Tip label={t('wfHelper.openRight')}><button type="button" data-k="aw-btn" className={cn(PILL, 'bg-box text-ink hover:bg-hover')} data-wfh-open onClick={() => onOpen(p)}>{t('common.open')}</button></Tip>
                  <Tip label={on ? t('wfHelper.unsave') : t('wfHelper.save')}><button type="button" data-k="ib" className={cn(ICB, 'size-8 aria-pressed:text-ink')} data-wfh-save aria-pressed={on} aria-label={t('common.save')} onClick={() => onSave(p, !on)}><Bookmark className={cn('size-4', on && 'fill-current')} strokeWidth={1.8} /></button></Tip>
                  <span className="flex-1" />
                  {p.kind === 'skill'
                    ? <button type="button" data-k="aw-btn pri" className={cn(PILL, 'bg-primary text-primary-foreground')} data-wfh-install data-state={p.installed && !p.update ? 'done' : p.update ? 'update' : 'new'} disabled={p.installed && !p.update} onClick={() => onInstall(p)}><Download className="size-3.5" strokeWidth={1.9} />{p.installed && !p.update ? t('wfHelper.installed') : p.update ? t('common.update') : t('wfHelper.install')}</button>
                    : <Tip label={t('wfHelper.tryItTip')}><button type="button" data-k="aw-btn pri" className={cn(PILL, 'bg-primary text-primary-foreground')} data-wfh-try onClick={() => onTry(p)}><Play className="size-3.5" strokeWidth={1.9} />{t('wfHelper.tryIt')}</button></Tip>}
                </div>
              </div>
            ); })}
          </div>
        ))}
        {busy && <div className="flex gap-1 px-3 py-2" data-wfh-busy>{[0, 1, 2].map((i) => <span key={i} className="size-1.5 animate-dots rounded-full bg-faint" style={{ animationDelay: `calc(${i * 0.15}s * var(--m-loop))` }} />)}</div>}
      </div>
      <JumpBottom stuck={stuck} working={busy} onClick={toBottom} />
      {err && <div className="shrink-0 px-4 pb-1.5 text-[12.5px] text-err" role="alert">{err}</div>}
      <div className="m-2 mt-0 flex shrink-0 items-end gap-2 rounded-[20px] bg-box p-1.5 pl-3.5 shadow-input">
        <textarea ref={inp} data-wfh-input rows={1} placeholder={t('wfHelper.placeholder')} aria-label={t('wfHelper.inputLabel')} value={text} maxLength={1000}
          className="max-h-24 min-h-8 flex-1 resize-none bg-transparent py-1.5 text-[13.5px] text-ink outline-none [field-sizing:content] placeholder:text-faint"
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
        <Tip label={t('wfHelper.sendTitle')}><button type="button" data-k="aw-btn pri" className={cn('grid size-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-opacity snap disabled:opacity-30', RING)} data-wfh-send aria-label={t('common.send')} disabled={!text.trim() || busy} onClick={send}><ArrowUp className="size-4" strokeWidth={2.2} /></button></Tip>
      </div>
    </div>
  );
}
