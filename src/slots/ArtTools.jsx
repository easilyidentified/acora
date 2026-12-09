import React, { useEffect, useRef, useState } from 'react';
import { IconChat, IconExpand, IconOpen, IconSend, IconShrink, IconX } from './icons.jsx';
import './artifactView.css';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 아티팩트 도구 줄 부품 하나 (12-02 R6): 저장본 탭(DashboardTab) · 대화 옆 아티팩트 창 · 대화 속 블록(ArtifactBlock)이 같이 씀 (따로 그리지 않음)
 * - ArtTools = 아이콘만, 이 순서: [크게 보기] [기본 앱에서 보기] [메모] [AI 패널] [닫기] — 받은 손잡이만 그림. 설명은 툴팁
 * - usePick = 메모 고르기: iframe(raw 길 ?pick=1, 고르기 스크립트는 서버 projects.mjs 하나)과 postMessage로만, 그 iframe이 보낸 것만 받음
 * - MemoBox = 고른 요소 + 메모 입력 · memoText = "이 부분(글 · 경로): 메모" 글 하나
 * - openOut = 기본 앱(브라우저)에서 보기: 바탕화면 앱 = 메인 다리(openArtifact, 아티팩트 raw 주소만 엶 shared/rawpath.cjs), 브라우저 = 새 탭
 * 선택자: [data-art-big] [data-open-out] [data-memo-toggle] [data-panel-toggle] [data-art-close] · [data-memo-box] [data-memo-target] [data-memo-input] [data-memo-send] [data-memo-cancel]
 */
const I = ({ size = 14, children }) => (
  <svg className="ic" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
export const IconMemo = (p) => <I {...p}><path d="M5 4h14a1 1 0 0 1 1 1v10l-5 5H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" /><polyline points="20 15 15 15 15 20" /><line x1="8" y1="9" x2="16" y2="9" /><line x1="8" y1="12.5" x2="12" y2="12.5" /></I>;

// out·close = 누르면 할 일 · big·memo·fix = {on, toggle, tip?} (big = 같은 창을 화면 가운데 크게, v10 C) · outTip = out 툴팁 (바깥 주소 = '기본 브라우저에서 열기')
export function ArtTools({ big, out, outTip = t('artTools.viewDefaultApp'), memo, fix, close }) {
  const b = 'ib db-ib';
  return <>
    {big && <button className={b} data-art-big aria-pressed={!!big.on} title={big.on ? t('artTools.originalSizeTitle') : t('common.expand')} aria-label={big.on ? t('artTools.originalSizeLabel') : t('common.expand')} onClick={big.toggle}>{big.on ? <IconShrink size={15} /> : <IconExpand size={15} />}</button>}
    {out && <button className={`${b} av-out`} data-open-out title={outTip} aria-label={outTip} onClick={out}><IconOpen size={15} /></button>}
    {memo && <button className={b} data-memo-toggle aria-pressed={!!memo.on} title={t('artTools.memoTitle')} aria-label={t('artTools.memoLabel')} onClick={memo.toggle}><IconMemo size={15} /></button>}
    {fix && <button className={b} data-panel-toggle aria-expanded={!!fix.on} title={fix.tip || (fix.on ? t('artTools.collapseAiPanel') : t('artTools.openAiPanel'))} aria-label={t('artTools.aiPanelLabel')} onClick={fix.toggle}><IconChat size={15} /></button>}
    {close && <button className={b} data-art-close title={t('common.close')} aria-label={t('common.close')} onClick={close}><IconX size={15} /></button>}
  </>;
}

const clip = (s, n) => String(s || '').replace(/["'`()\s]+/g, ' ').trim().slice(0, n); // 고른 요소 글·경로: 따옴표·괄호·줄바꿈 빼고 한 줄
// 메모 고르기: on = 고르는 중, onEsc = iframe 안에서 Esc. 다시 읽으면(again 값이 바뀌면) 고른 것은 사라짐
export function usePick(frame, on, onEsc, again) {
  const [pick, setPick] = useState(null); // {text, path}
  const onRef = useRef(on), escRef = useRef(onEsc);
  onRef.current = on; escRef.current = onEsc;
  const post = (m) => { try { frame.current?.contentWindow?.postMessage(m, '*'); } catch { /* 닫힘 */ } };
  useEffect(() => {
    const h = (e) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      const d = e.data; if (!d || typeof d !== 'object') return;
      if (d.acoraPickReady) post({ acoraPick: onRef.current });
      else if (d.acoraPicked && onRef.current) setPick({ text: clip(d.acoraPicked.text, 80), path: clip(d.acoraPicked.path, 120) });
      else if (d.acoraPickEsc) escRef.current?.();
    };
    window.addEventListener('message', h);
    return () => window.removeEventListener('message', h);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { post({ acoraPick: on }); if (!on) setPick(null); }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPick(null); }, [again]);
  const clear = () => { setPick(null); post({ acoraPickClear: true }); };
  return { pick, clear };
}

export const memoText = (pick, note) => t('artTools.memoText', { v: [pick.text && `"${pick.text}"`, pick.path].filter(Boolean).join(' · ') || t('artTools.selectedElement'), note });

// 고른 요소 + 메모 입력. onSend(note) → Promise (보낸 뒤 닫는 것은 부르는 쪽) · onCancel = 고른 것 지움 · onEsc = 메모 끄기
export function MemoBox({ pick, onSend, onCancel, onEsc }) {
  const [note, setNote] = useState('');
  useEffect(() => { setNote(''); }, [pick]);
  const send = () => { const t = note.trim(); if (t) onSend(t); };
  return (
    <div className="av-memo" data-memo-box>
      <div className="av-memo-t" data-memo-target title={pick.path}>{pick.text || pick.path}</div>
      <div className="av-memo-row">
        <input data-memo-input autoFocus value={note} maxLength={2000} placeholder={t('artTools.memoLabel')} onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') onEsc(); if (e.key === 'Enter' && !e.nativeEvent.isComposing) send(); }} />
        <button className="aw-send" data-memo-send aria-label={t('artTools.sendToAi')} title={t('artTools.sendToAi')} disabled={!note.trim()} onClick={send}><IconSend size={14} /></button>
        <button className="ib db-ib" data-memo-cancel aria-label={t('common.cancel')} title={t('artTools.cancelEsc')} onClick={onCancel}><IconX size={14} /></button>
      </div>
    </div>
  );
}

export function openOut(url, flash) {
  if (typeof window.acoraDesktop?.openArtifact === 'function') window.acoraDesktop.openArtifact(url).catch((e) => flash?.(t('artTools.openFail', { message: e.message })));
  else window.open(url, '_blank', 'noopener');
}
