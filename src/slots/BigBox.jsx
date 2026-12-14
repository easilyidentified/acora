import React, { createContext, useContext, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { motionMs } from '../motion.js';
import { Maximize2, Minimize2 } from 'lucide-react';
import { Tip } from '@/components/Tip';
import { ICB } from './pageStyle.js';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 2×2 틀 공용 '크게 보기' (12-02 F7, docs/specs/workfolder-build-v1.md): 어느 칸이든 같은 방식 하나
 * - <BigGrid k="ag-grid" className=…> = 틀. 크게 본 칸 열쇠를 data-big에 둠 → 틀의 data-big: 유틸리티가 그 칸만 2×2 전체로, 나머지는 숨김 (ProjectPage.jsx)
 * - 칸이 켜려면: const big = useBig('<열쇠>') → 칸 요소에 data-big-on={big.on || undefined} · 칸 머리에 <BigBtn box="<열쇠>" />
 * - 움직임 = View Transitions (도는 동안만 칸마다 view-transition-name, 시간·곡선 = snap, src/app.css). 움직임 0이면 바로 바뀜
 * 선택자: [data-big=<열쇠>] [data-big-on] [data-big-btn=<열쇠>]
 */
const Ctx = createContext(null);

export function BigGrid({ k, className, children }) {
  const [big, setBig] = useState(null);
  const ref = useRef(null);
  const toggle = (box) => {
    const next = big === box ? null : box, el = ref.current;
    if (!document.startViewTransition || !el || !motionMs('--d-snap')) { setBig(next); return; }
    const boxes = [...el.querySelectorAll(':scope > [data-box]')], name = (v) => boxes.forEach((b) => { b.style.viewTransitionName = v && `ag-box-${b.dataset.box}`; });
    name(true);
    document.startViewTransition(() => flushSync(() => setBig(next))).finished.finally(() => name(false));
  };
  return <Ctx.Provider value={{ big, toggle }}><div ref={ref} data-k={k} className={className} data-big={big || undefined}>{children}</div></Ctx.Provider>;
}

export const useBig = (box) => { const c = useContext(Ctx); return { on: !!c && c.big === box, toggle: () => c?.toggle(box) }; };

export function BigBtn({ box }) {
  const { on, toggle } = useBig(box);
  const tip = on ? t('bigBox.backTo2x2') : t('common.expand');
  return <Tip label={tip}><button type="button" data-k="ib ag-act" className={ICB} data-big-btn={box} aria-expanded={on} aria-label={tip} onClick={toggle}>{on ? <Minimize2 className="size-[15px]" strokeWidth={1.8} /> : <Maximize2 className="size-[15px]" strokeWidth={1.8} />}</button></Tip>;
}
