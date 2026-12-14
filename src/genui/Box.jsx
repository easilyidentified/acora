// 대화 속 요소 상자 (D10 · T5 V3, 시안 Viz.jsx Block · Full)
// <VizBox title box saved onSave>{(big) => 몸통}</VizBox>
// - box = shared/genui/registry.mjs의 save | full | plain | bare. plain = 제목 상자만 · bare = 상자 없이 몸통만 (숫자 묶음·강조 상자)
// - 마우스를 올리면 전체 화면 · 아티팩트로 저장 (V6: onSave = src/genui/vizSave.js). saved = '저장됨' 모양 · 그때 누르면 저장한 아티팩트를 엶 (같은 onSave, 주인 12-14)
// - 몸통이 iframe이어도 같은 틀 (T5b MCP 앱 카드): 제목 줄 · 전체 화면 그대로, 상자는 높이를 고정하지 않음 = 몸통(iframe이 알려 온 높이)에 맞춤
//   children(big): big=false 대화 안 · big=true 전체 화면. 한 인스턴스만 있어야 하는 몸통은 big일 때 같은 상태를 넘겨 씀 (시안 AppCard state)
import React, { createContext, useRef, useState } from 'react';
import { Dialog as D } from 'radix-ui';
import { BookmarkCheck, BookmarkPlus, Maximize2, X } from 'lucide-react';
import { Tip } from '@/components/Tip';
import { cn } from 'cn';
import { t } from '../../shared/i18n/index.mjs';

const ring = 'outline-none focus-visible:ring-2 focus-visible:ring-ring';
const hoverBtn = cn('grid size-7 place-items-center rounded-lg text-sub opacity-0 transition-[opacity,background-color] snap group-hover/b:opacity-100 hover:bg-hover hover:text-ink focus-visible:opacity-100', ring);

function HoverBtn({ label, on, children, ...rest }) {
  return (
    <Tip label={label}>
      <button type="button" aria-label={label} aria-pressed={on} className={cn(hoverBtn, on && 'text-ink opacity-100')} {...rest}>{children}</button>
    </Tip>
  );
}

// 상자: 제목 + (마우스를 올리면) 저장 · 전체 화면. 제목이 없으면 단추만 오른쪽 위에 뜸 (빈 제목 줄을 두지 않음)
export function Block({ title, onFull, onSave, saved, children, className, ...rest }) {
  const btns = (onSave || onFull) && (
    <span className={cn('flex shrink-0 items-center gap-1', !title && 'absolute top-2 right-2 z-[1] rounded-lg bg-box/90 opacity-0 transition-opacity snap group-hover/b:opacity-100 focus-within:opacity-100')}>
      {onSave && (
        <HoverBtn label={t(saved ? 'vizBox.saved' : 'vizBox.save')} on={!!saved} onClick={onSave} data-viz-save {...(saved ? { 'data-viz-saved': '' } : {})}>
          {saved ? <BookmarkCheck className="size-[15px]" strokeWidth={1.8} /> : <BookmarkPlus className="size-[15px]" strokeWidth={1.8} />}
        </HoverBtn>
      )}
      {onFull && <HoverBtn label={t('vizBox.full')} onClick={onFull} data-viz-full-open><Maximize2 className="size-[15px]" strokeWidth={1.8} /></HoverBtn>}
    </span>
  );
  return (
    <figure data-viz-box className={cn('group/b relative m-0 min-w-0 rounded-2xl bg-box p-4 shadow-soft', title && 'pt-3', className)} {...rest}>
      {title ? (
        <figcaption className="mb-3 flex h-7 items-center gap-1">
          <b className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-ink" data-viz-title>{title}</b>{btns}
        </figcaption>
      ) : btns}
      {children}
    </figure>
  );
}

// 전체 화면 안인지 (A2UI 조각처럼 big을 넘겨받지 못하는 몸통이 읽음: 차트 높이)
export const InFull = createContext(false);

// 전체 화면 (MCP 앱 규격의 fullscreen). 화면 단위 창 = body에 그림 (대화 글 크기 배율 밖). 닫으면(Esc·닫기) 대화 그 자리, 초점은 전체 화면 단추로 돌아감
export function Full({ open, onClose, title, children }) {
  const opener = useRef(null); // 연 단추 (Dialog.Trigger 없이 열면 Radix가 초점을 body로 보냄 → 직접 돌려줌)
  return (
    <D.Root open={open} onOpenChange={(v) => !v && onClose()}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-float bg-black/20 snap data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
        <D.Content data-viz-full onOpenAutoFocus={() => { opener.current = document.activeElement; }} onCloseAutoFocus={(e) => { e.preventDefault(); opener.current?.focus?.(); }} className="fixed inset-6 z-float flex flex-col rounded-3xl bg-box shadow-pop outline-none snap data-open:animate-in data-open:fade-in-0 data-open:zoom-in-[.98] data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-[.98]">
          <div className="flex h-[58px] shrink-0 items-center gap-2 pr-3 pl-7">
            <D.Title className="m-0 flex-1 truncate text-[16px] font-semibold text-ink">{title}</D.Title>
            <D.Description className="sr-only">{title}</D.Description>
            <D.Close asChild>
              <button type="button" aria-label={t('common.close')} data-viz-full-close className={cn('grid size-9 place-items-center rounded-lg text-sub transition-colors snap hover:bg-hover hover:text-ink', ring)}><X className="size-[18px]" strokeWidth={1.8} /></button>
            </D.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-7 pb-7"><div className="mx-auto max-w-[960px]"><InFull.Provider value>{children}</InFull.Provider></div></div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

// 상자 + 전체 화면 상태. box 'bare'면 몸통만 · 'plain'이면 제목 상자만 (주인이 누르는 요소: 전체 화면·저장 없음, 시안 Budget·Todo)
export function VizBox({ title, box = 'save', saved, onSave, children, ...rest }) {
  const [full, setFull] = useState(false);
  if (box === 'bare') return <div className="min-w-0" data-viz-bare {...rest}>{children(false)}</div>;
  if (box === 'plain') return <Block title={title} {...rest}>{children(false)}</Block>;
  return (
    <>
      <Block title={title} onFull={() => setFull(true)} onSave={box === 'save' ? onSave : undefined} saved={saved} {...rest}>{children(false)}</Block>
      <Full open={full} onClose={() => setFull(false)} title={title || t('chatMessage.message.uiElement')}>{children(true)}</Full>
    </>
  );
}

// 형식이 깨진 요소 = 한 줄만 (원본 JSON·'코드' 단추 없음, 12-13 주인). 까닭은 툴팁 (data-why = 시험이 읽음)
export function Broken({ why, ...rest }) {
  return (
    <Tip label={why}>
      <p className="m-0 self-start text-[13.5px] text-err" data-viz-broken data-why={why} {...rest}>{t('vizBox.broken')}</p>
    </Tip>
  );
}
