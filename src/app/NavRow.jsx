import React, { createContext, useContext } from 'react';
import { ArrowLeft, ArrowRight, PanelLeft } from 'lucide-react';
import { cn } from 'cn';
import { Tip } from '@/components/Tip';
import { t } from '../../shared/i18n/index.mjs';

// 상자 머리 줄 (12-13 Dia 방식): [메뉴 접기][←][→] + 경로(부모 / 지금) + 화면마다 오른쪽 끝 버튼(children)
// 버튼 상태·동작은 App.jsx 하나 (NavCtx) → 어느 화면이든 같은 버튼. 숨긴 탭 칸에도 하나씩 있지만 상태가 같음
export const NavCtx = createContext(null);
const IB = 'grid size-8 shrink-0 place-items-center rounded-lg text-sub transition-colors snap hover:bg-hover hover:text-ink disabled:cursor-default disabled:opacity-45 disabled:hover:bg-transparent [&_svg]:size-4';

// crumb = [{ label, onClick?, icon? }, …] 마지막 = 지금 화면 (진하게, icon은 그 앞), 앞 = 누르면 그 화면으로 (흐리게)
export function NavRow({ crumb, children, className, ...rest }) {
  const n = useContext(NavCtx);
  const parts = (crumb || []).filter((c) => c?.label);
  return (
    <div data-nav-row {...rest} className={cn('flex h-[52px] min-w-0 shrink-0 items-center gap-2.5 px-3 text-[13px] text-ink-2', className)}>
      {/* 줄 높이 그대로(self-stretch): 떠 있는 메뉴는 이 줄 바로 아래에서 시작 → [펼치기]에서 아래로 내려가도 메뉴가 안 닫힘 */}
      <div data-nav-btns className="flex shrink-0 items-center gap-0.5 self-stretch">
        <Tip label={n.foldTip}><button type="button" data-k="ib" className={cn(IB, 'relative')} data-side-fold onMouseEnter={n.onFoldEnter} aria-label={n.foldTip} aria-expanded={!n.folded} onClick={n.toggleFold}><PanelLeft strokeWidth={1.8} />{n.needsDot && <span className="absolute top-1 right-1 size-[7px] rounded-full bg-warn-fill" data-needs-dot />}</button></Tip>
        <Tip label={t('app.nav.back')}><button type="button" data-k="ib" className={IB} data-nav="back" aria-label={t('app.nav.back')} disabled={!n.can(-1)} onClick={() => n.go(-1)}><ArrowLeft strokeWidth={1.8} /></button></Tip>
        <Tip label={t('app.nav.forward')}><button type="button" data-k="ib" className={IB} data-nav="fwd" aria-label={t('app.nav.forward')} disabled={!n.can(1)} onClick={() => n.go(1)}><ArrowRight strokeWidth={1.8} /></button></Tip>
      </div>
      {parts.length > 0 && (
        <div data-k="nav-crumb" className="ml-1 flex min-w-0 items-center overflow-hidden gap-1.5 text-[15px] tracking-[-.01em]">
          {parts.map((c, i) => (i < parts.length - 1
            ? <React.Fragment key={i}><button type="button" data-k="aw-crumb" className="min-w-0 truncate text-sub transition-colors snap hover:text-ink" onClick={c.onClick}>{c.label}</button><span className="text-faint">/</span></React.Fragment>
            : <React.Fragment key={i}>{c.icon}<b data-k="aw-head-title aw-ellipsis" className="min-w-0 truncate font-semibold text-ink">{c.label}</b></React.Fragment>))}
        </div>
      )}
      {children}
    </div>
  );
}
