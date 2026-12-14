import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Check, Copy, Download, Maximize2, MessageCircle, MessageSquareQuote, Minimize2, MoreHorizontal, SquareArrowOutUpRight, X } from 'lucide-react';
import { cn } from 'cn';
import { Tip } from '@/components/Tip';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 아티팩트 도구 줄 부품 하나 (12-02 R6 · 12-14 T6 시안): 저장본 탭(DashboardTab) · 대화 옆 아티팩트 창 · 대화 속 블록(ArtifactBlock)이 같이 씀 (따로 그리지 않음)
 * - ArtTools = 아이콘만, 이 순서: [크게 보기] [코멘트] [AI 고치기] [복사] [⋯ 기본 앱에서 보기 · 내려받기] — 받은 손잡이만 그림. 설명은 툴팁 (12-13 주인: 기본 앱·내려받기는 ⋯ 안, 메모 → 코멘트)
 * - usePick = 코멘트 고르기: iframe(raw 길 ?pick=1, 고르기 스크립트는 서버 projects.mjs 하나)과 postMessage로만, 그 iframe이 보낸 것만 받음
 * - MemoBox = 고른 요소 + 코멘트 입력 · memoText = "이 부분(글 · 경로): 코멘트" 글 하나
 * - openOut = 기본 앱(브라우저)에서 보기: 바탕화면 앱 = 메인 다리(openArtifact, 아티팩트 raw 주소만 엶 shared/rawpath.cjs), 브라우저 = 새 탭
 * 선택자: [data-art-big] [data-memo-toggle] [data-panel-toggle] [data-art-copy] [data-art-more] → (body) [data-open-out] [data-art-download] · [data-memo-box] [data-memo-target] [data-memo-input] [data-memo-send] [data-memo-cancel]
 */
export const IB = 'grid size-8 shrink-0 place-items-center rounded-lg text-sub transition-colors snap hover:bg-hover hover:text-ink aria-pressed:bg-sel aria-pressed:text-ink aria-expanded:text-ink disabled:opacity-45 [&_svg]:size-4';
export const MENU = 'w-auto min-w-[190px] rounded-xl p-1.5 shadow-pop ring-0';
export const MENU_ITEM = 'h-9 gap-2.5 rounded-lg px-2.5 text-[14px] [&_svg]:text-sub';

// 아이콘 단추 하나 (툴팁 = 이름). 나머지 속성(data-*·aria-*)은 그대로
export function ToolBtn({ label, tip = label, children, className, ...rest }) {
  return <Tip label={tip}><button type="button" data-k="ib" aria-label={label} className={cn(IB, className)} {...rest}>{children}</button></Tip>;
}

// ⋯ 메뉴 하나 (items = [{ key(data-* 이름), label, icon, run }]). 여는 단추에 툴팁 없음: 메뉴가 닫히며 초점이 돌아오면 툴팁이 떠서 남음
export function MoreMenu({ items, ...rest }) {
  const [open, setOpen] = useState(false);
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button type="button" data-k="ib" className={IB} aria-label={t('common.more')} onClick={(e) => { if (!e.detail) setOpen(!open); }} {...rest}><MoreHorizontal strokeWidth={1.8} /></button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={MENU}>
        {items.map((x) => <DropdownMenuItem key={x.key} className={MENU_ITEM} {...{ [`data-${x.key}`]: '' }} onSelect={x.run}>{x.icon}{x.label}</DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// out·download = 누르면 할 일 · copy = 누르면 할 일 → Promise (성공하면 잠깐 체크) · big·memo·fix = {on, toggle, tip?} (big = 전체 화면 팝업) · outTip = out 이름 (바깥 주소 = '기본 브라우저에서 열기')
export function ArtTools({ big, out, outTip = t('artTools.viewDefaultApp'), memo, fix, copy, download }) {
  const [copied, setCopied] = useState(false); // 복사 뒤 잠깐 체크 (copy = Promise, 실패는 부르는 쪽이 알림)
  const doCopy = () => Promise.resolve(copy()).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }, () => {});
  const more = [out && { key: 'open-out', label: outTip, icon: <SquareArrowOutUpRight />, run: out }, download && { key: 'art-download', label: t('artTools.download'), icon: <Download />, run: download }].filter(Boolean);
  return <>
    {big && <ToolBtn data-art-big aria-pressed={!!big.on} label={big.on ? t('artTools.originalSizeLabel') : t('common.expand')} tip={big.on ? t('artTools.originalSizeTitle') : t('common.expand')} onClick={big.toggle}>{big.on ? <Minimize2 strokeWidth={1.8} /> : <Maximize2 strokeWidth={1.8} />}</ToolBtn>}
    {memo && <ToolBtn data-memo-toggle aria-pressed={!!memo.on} label={t('artTools.memoLabel')} tip={t('artTools.memoTitle')} onClick={memo.toggle}><MessageSquareQuote strokeWidth={1.8} /></ToolBtn>}
    {fix && <ToolBtn data-panel-toggle aria-expanded={!!fix.on} label={t('artTools.aiPanelLabel')} tip={fix.tip || (fix.on ? t('artTools.collapseAiPanel') : t('artTools.openAiPanel'))} onClick={fix.toggle}><MessageCircle strokeWidth={1.8} /></ToolBtn>}
    {copy && <ToolBtn data-art-copy data-copied={copied || undefined} label={t('common.copy')} onClick={doCopy}>{copied ? <Check strokeWidth={1.8} /> : <Copy strokeWidth={1.8} />}</ToolBtn>}
    {more.length > 0 && <MoreMenu items={more} data-art-more />}
  </>;
}

// 내려받기: 글 → 파일 하나 (바탕화면 앱 = 저장 창, 브라우저 = 내려받기)
export function saveFile(name, text, type = 'text/html') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const clip = (s, n) => String(s || '').replace(/["'`()\s]+/g, ' ').trim().slice(0, n); // 고른 요소 글·경로: 따옴표·괄호·줄바꿈 빼고 한 줄
// 코멘트 고르기: on = 고르는 중, onEsc = iframe 안에서 Esc. 다시 읽으면(again 값이 바뀌면) 고른 것은 사라짐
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
// 고르는 중 = 보기 칸 안쪽 고리
export const PICKING = 'shadow-[inset_0_0_0_2px_var(--a-run)]';

// 고른 요소 + 코멘트 입력 (보기 칸 아래 가운데에 뜸, 부모 relative). onSend(note) → Promise (보낸 뒤 닫는 것은 부르는 쪽) · onCancel = 고른 것 지움 · onEsc = 코멘트 끄기
export function MemoBox({ pick, onSend, onCancel, onEsc }) {
  const [note, setNote] = useState('');
  useEffect(() => { setNote(''); }, [pick]);
  const send = () => { const t_ = note.trim(); if (t_) onSend(t_); };
  return (
    <div data-k="av-memo" className="absolute bottom-5 left-1/2 z-10 flex w-[min(520px,calc(100%-40px))] -translate-x-1/2 flex-col gap-2 rounded-2xl bg-box p-2.5 pl-3.5 shadow-pop" data-memo-box>
      <Tip label={pick.path}><div className="truncate pl-2 text-[12.5px] text-sub [box-shadow:inset_2px_0_0_var(--a-run)]" data-memo-target aria-label={pick.path}>{pick.text || pick.path}</div></Tip>
      <div className="flex items-center gap-1.5">
        <input data-memo-input autoFocus value={note} maxLength={2000} placeholder={t('artTools.memoLabel')} aria-label={t('artTools.memoLabel')} onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') onEsc(); if (e.key === 'Enter' && !e.nativeEvent.isComposing) send(); }}
          className="h-8 min-w-0 flex-1 bg-transparent px-1 text-[14px] text-ink outline-none placeholder:text-faint" />
        <Tip label={t('artTools.sendToAi')}><button type="button" data-k="aw-send" data-memo-send aria-label={t('artTools.sendToAi')} disabled={!note.trim()} onClick={send}
          className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-colors snap disabled:bg-off disabled:text-box"><ArrowUp className="size-4" strokeWidth={2.2} /></button></Tip>
        <ToolBtn data-memo-cancel label={t('common.cancel')} tip={t('artTools.cancelEsc')} onClick={onCancel}><X strokeWidth={1.8} /></ToolBtn>
      </div>
    </div>
  );
}

export function openOut(url, flash) {
  if (typeof window.acoraDesktop?.openArtifact === 'function') window.acoraDesktop.openArtifact(url).catch((e) => flash?.(t('artTools.openFail', { message: e.message })));
  else window.open(url, '_blank', 'noopener');
}
