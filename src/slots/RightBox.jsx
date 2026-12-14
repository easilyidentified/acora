import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PanelRight } from 'lucide-react';
import { cn } from 'cn';
import { Tip } from '@/components/Tip';
import ResizeEdge from './ResizeEdge.jsx';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 오른쪽 상자 하나 (K1, 시안 App.jsx 149·166-171): 대화 옆 창 · 자동화 편집 · 아티팩트 탭이 같이 씀
 * - 늘 마운트 · 폭 0 ↔ --pw(+8px 틈) 0.25초(snap) · 왼쪽 상자가 같이 줄고 늘어남 · 닫힘 = inert + 흐려짐
 * - 기본 폭 = 시안 clamp(380px, 46cqw, 620px): 그 탭 [data-pane] 폭을 재서 --pw0으로 (container-type은 안의 fixed 메뉴 자리를 바꿔서 안 씀)
 *     끌어서 폭 바꾸기 = ResizeEdge가 그 [data-pane]에 --pw를 씀 (이 PC 기억, name마다) · 두 번 누르면 기본(--pw0)
 * - 열림 상태 = 앱 하나 (useBoxOpen, localStorage key마다). 머리 X = 상자 안 내용이 · 왼쪽 상자 머리 끝 BoxToggle(PanelRight)
 * 선택자: [data-rbox] (나머지 속성은 그 aside에) · 닫힘 = 조상 [inert] · [data-side-toggle] · [data-resize=<name>]
 */
const W = 'calc(var(--pw, var(--pw0, 380px)) + 8px)';
// 왼쪽 상자 (오른쪽 상자 옆): 둥근 상자, 오른쪽 상자 폭 끌기의 '옆 칸'
export const LBOX = 'relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl bg-box';

export function RightBox({ open, name, label, className, children, ...rest }) {
  const ref = useRef(null);
  useEffect(() => {
    const pane = ref.current?.closest('[data-pane]'); if (!pane) return undefined;
    const ro = new ResizeObserver(() => { const w = pane.getBoundingClientRect().width; if (w) pane.style.setProperty('--pw0', `${Math.round(Math.min(620, Math.max(380, w * 0.46)))}px`); });
    ro.observe(pane); return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} data-k="rbox-wrap" className="shrink-0 overflow-hidden transition-[width] snap" style={{ width: open ? W : 0 }} inert={!open || undefined}>
      <div className={cn('h-full pl-2 transition-opacity snap', !open && 'opacity-0')} style={{ width: W }}>
        <aside data-rbox className={cn('relative flex h-full min-h-0 flex-col overflow-hidden rounded-2xl bg-box', className)} aria-label={label} {...rest}>
          <ResizeEdge name={name} cssVar="--pw" host="[data-pane]" grow="[data-lbox]" min={380} label={t('rightBox.width')} />
          {children}
        </aside>
      </div>
    </div>
  );
}

// 열림 상태 (앱 하나): 같은 key를 쓰는 다른 화면에도 같은 값. def = 저장값 없을 때
export function useBoxOpen(key, def = false) {
  const read = () => { try { const v = localStorage.getItem(key); return v === null ? def : v === '1'; } catch { return def; } };
  const [open, setOpen] = useState(read);
  useEffect(() => { const on = (e) => { if (e.detail?.key === key) setOpen(!!e.detail.v); }; window.addEventListener('acora:box-open', on); return () => window.removeEventListener('acora:box-open', on); }, [key]);
  const set = useCallback((v) => setBoxOpen(key, v), [key]);
  return [open, set];
}
// 열림 바꾸기 (그 key를 쓰는 화면 모두): 다른 화면에서 열며 오른쪽 상자도 열 때 (최근 대화의 Automation 대화)
export function setBoxOpen(key, v) { try { localStorage.setItem(key, v ? '1' : '0'); } catch { /* 저장소 못 씀 */ } window.dispatchEvent(new CustomEvent('acora:box-open', { detail: { key, v: !!v } })); }

// 왼쪽 상자 머리 끝 PanelRight (열고 닫기). dot = 닫혔고 오른쪽에서 일하는 중
export function BoxToggle({ open, onClick, dot = false }) {
  const tip = open ? t('rightBox.close') : t('rightBox.open');
  return (
    <Tip label={tip}><button type="button" data-k="ib" className="relative ml-auto grid size-8 shrink-0 place-items-center rounded-lg text-sub transition-colors snap hover:bg-hover hover:text-ink aria-expanded:text-ink" data-side-toggle aria-expanded={open} aria-label={tip} onClick={onClick}>
      <PanelRight className="size-4" strokeWidth={1.8} />{dot && !open && <span className="absolute top-1 right-1 size-[7px] rounded-full bg-run" data-side-dot />}</button></Tip>
  );
}
