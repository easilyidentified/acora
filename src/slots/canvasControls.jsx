import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, BringToFront, ChevronRight, Copy, Layers, Pin, PinOff, SendToBack, Trash2 } from 'lucide-react';
import { cn } from 'cn';
import { MENU_BOX, MENU_ITEM } from './planShared.jsx';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 캔버스 조작 공통 (Workflow 편집기 FlowEditor · 계획 그리드 Plan)
 * - 노드 누름·끌기 = 고르기·옮기기 · 빈 곳 끌기 = 네모 고르기 · 휠 = 확대·축소 (마우스 자리 기준, 대화 속 카드도, S2 U4 시안 680-694) · Shift+휠 = 좌우 이동
 * - Space+끌기 = 화면 이동 · 집기 = 확대 · 오른쪽 누름 = 메뉴 · 스크롤되는 칸(.nowheel: 설명 창·목록)은 그 칸만 스크롤
 * 선택자: [data-cv-menu] [data-cv-act=pin|dup|del|layer] · 레이어 옆 목록 [data-cv-sub] [data-cv-act=layer-top|layer-up|layer-down|layer-bottom]
 */
// 읽기 전용(실행 기록)은 고르기가 없으니 왼쪽 끌기 = 화면 이동
export const canvasProps = (readOnly = false) => ({
  panOnScroll: false, zoomOnScroll: true, panActivationKeyCode: 'Space',
  selectionOnDrag: !readOnly, panOnDrag: readOnly ? true : [1],
  multiSelectionKeyCode: ['Shift', 'Meta', 'Control'], // 노드 여러 개 고르기 = Shift(+Ctrl·Cmd)+누르기 (12-02 T7 답변 형식을 고른 단계에만)
});

// Shift+휠 = 좌우 이동. React Flow는 deltaY만 옮겨 씀 → 브라우저가 deltaX로 바꿔 주는 경우까지 직접 처리
export function useShiftWheel(ref, rf, dep) {
  useEffect(() => {
    const el = ref.current; if (!el) return undefined;
    const h = (e) => {
      if (!e.shiftKey || e.ctrlKey || !e.target.closest?.('.react-flow') || e.target.closest('.nowheel')) return;
      e.preventDefault(); e.stopPropagation();
      const d = (e.deltaX || e.deltaY) * (e.deltaMode === 1 ? 20 : 1), v = rf.getViewport();
      rf.setViewport({ ...v, x: v.x - d * 0.5 });
    };
    el.addEventListener('wheel', h, { capture: true, passive: false });
    return () => el.removeEventListener('wheel', h, { capture: true });
  }, [ref, rf, dep]);
}

// 오른쪽 누름 대상: 고른 것 위면 고른 것 전부, 아니면 그것 하나
function targetsOf(rf, kind, item) {
  const sel = { nodes: rf.getNodes().filter((n) => n.selected).map((n) => n.id), edges: rf.getEdges().filter((e) => e.selected).map((e) => e.id) };
  if (kind === 'sel' || item?.selected) return sel;
  return kind === 'node' ? { nodes: [item.id], edges: [] } : { nodes: [], edges: [item.id] };
}

// 노드·화살표·고른 묶음의 오른쪽 메뉴 상태. handlers를 ReactFlow에 펼쳐 넣음
export function useCanvasMenu(rf, off = false) {
  const [cm, setCm] = useState(null); // { x, y, t: { nodes, edges }, id: 누른 노드 (고정은 그것 하나) }
  const at = (kind) => (e, item) => { e.preventDefault(); setCm({ x: e.clientX, y: e.clientY, t: targetsOf(rf, kind, item), id: kind === 'node' ? item.id : null }); };
  const handlers = off ? {} : { onNodeContextMenu: at('node'), onEdgeContextMenu: at('edge'), onSelectionContextMenu: at('sel') };
  const remove = (t) => rf.deleteElements({ nodes: t.nodes.map((id) => ({ id })), edges: t.edges.map((id) => ({ id })) });
  return { cm, close: () => setCm(null), handlers, remove };
}

// 작은 메뉴 (편집기 메뉴와 같은 모양). 닫기 = Esc · 바깥 누르기 · 휠. 줄에 sub가 있으면 옆 목록 (올리거나 누르면)
export function CanvasMenu({ at, items, onClose }) {
  const ref = useRef();
  const [sub, setSub] = useState(null);
  const closeRef = useRef(onClose); closeRef.current = onClose;
  useEffect(() => {
    const down = (e) => { if (!ref.current?.contains(e.target)) closeRef.current(); };
    const key = (e) => { if (e.key === 'Escape') closeRef.current(); };
    const wheel = () => closeRef.current();
    window.addEventListener('pointerdown', down, true); window.addEventListener('keydown', key, true); window.addEventListener('wheel', wheel, true);
    return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', key, true); window.removeEventListener('wheel', wheel, true); };
  }, []);
  if (!items.length) return null;
  const left = Math.min(at.x, window.innerWidth - 190), top = Math.min(at.y, window.innerHeight - items.length * 36 - 16);
  const flip = left + 190 + 176 > window.innerWidth; // 옆 목록이 오른쪽에 자리가 없으면 왼쪽
  return (
    <div className={cn(MENU_BOX, 'fixed z-[1000]')} role="menu" data-cv-menu ref={ref} style={{ left, top }} onContextMenu={(e) => e.preventDefault()}>
      {items.map((it) => it.row ? (
        <div key={it.key} className="flex gap-1.5 px-2 py-1.5" role="radiogroup" aria-label={t('plan.memo.color')} onMouseEnter={() => setSub(null)}>
          {it.row.opts.map((o) => <button key={o.k || 'none'} type="button" role="radio" aria-checked={it.row.cur === o.k} aria-label={o.label} title={o.label} data-cv-color={o.k || 'none'} className={cn('size-6 rounded-full shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--a-text)_12%,transparent)] transition-shadow snap aria-checked:shadow-[0_0_0_2px_var(--a-text)]', o.cls)} onClick={() => { it.row.set(o.k); onClose(); }} />)}
        </div>
      ) : it.sub ? (
        <div key={it.key} className="relative">
          <button type="button" role="menuitem" className={cn(MENU_ITEM, sub === it.key && 'bg-hover')} aria-haspopup="menu" aria-expanded={sub === it.key} data-cv-act={it.key} onMouseEnter={() => setSub(it.key)} onClick={() => setSub(it.key)}>{it.icon}<span className="flex-1">{it.label}</span><ChevronRight className="size-3.5 text-faint" /></button>
          {sub === it.key && <div className={cn(MENU_BOX, 'absolute top-[-6px] w-[176px]', flip ? 'right-[calc(100%+10px)]' : 'left-[calc(100%+10px)]')} role="menu" aria-label={it.label} data-cv-sub>
            {it.sub.map((s) => <button key={s.key} type="button" role="menuitem" className={MENU_ITEM} data-cv-act={s.key} disabled={s.off} onClick={() => { s.run(); onClose(); }}>{s.icon}{s.label}</button>)}
          </div>}
        </div>
      ) : <button key={it.key} type="button" role="menuitem" className={cn(MENU_ITEM, it.key === 'del' && 'text-err [&_svg]:text-err')} data-cv-act={it.key} onMouseEnter={() => setSub(null)} onClick={() => { it.run(); onClose(); }}>{it.icon}{it.label}</button>)}
    </div>
  );
}

// 메뉴 줄: 고정(pin = {on, memo, run}, 누른 노드·메모 하나) · 복제(dup 있을 때) · 레이어(메모 하나, 메모가 2개 이상일 때: layer = {first, last, run(to)}) · 삭제
const LAYER = [['layer-top', 'top', BringToFront, 'last', 'layerTop'], ['layer-up', 1, ArrowUp, 'last', 'layerUp'], ['layer-down', -1, ArrowDown, 'first', 'layerDown'], ['layer-bottom', 'bottom', SendToBack, 'first', 'layerBottom']]; // [고리, 옮길 곳, 아이콘, 막히는 끝, 글 열쇠]
const IC = 'size-4';
export const menuItems = (t_, { dup, remove, layer, color, pin }) => {
  const p = pin && { key: 'pin', label: t(pin.on ? 'canvasControls.menu.unpin' : 'canvasControls.menu.pin'), icon: pin.on ? <PinOff className={IC} strokeWidth={1.8} /> : <Pin className={IC} strokeWidth={1.8} />, run: pin.run }; // 고정 (시안 1031·1053): 노드 = 맨 앞, 메모 = 레이어 뒤
  return [
  color ? { key: 'color', row: color } : null, // 메모 하나: 색 점 줄 (S2 U6, 시안 1036) {opts:[{k, cls, label}], cur, set}
  pin?.memo ? null : p,
  dup && t_.nodes.length ? { key: 'dup', label: t('canvasControls.menu.duplicate'), icon: <Copy className={IC} strokeWidth={1.8} />, run: () => dup(t_.nodes) } : null,
  layer ? { key: 'layer', label: t('plan.memo.layer'), icon: <Layers className={IC} strokeWidth={1.8} />, sub: LAYER.map(([key, to, I, end, tk]) => ({ key, label: t(`plan.memo.${tk}`), icon: <I className={IC} strokeWidth={1.8} />, off: layer[end], run: () => layer.run(to) })) } : null,
  pin?.memo ? p : null,
  t_.nodes.length || t_.edges.length ? { key: 'del', label: t('canvasControls.menu.delete'), icon: <Trash2 className={IC} strokeWidth={1.8} />, run: () => remove(t_) } : null,
].filter(Boolean); };
