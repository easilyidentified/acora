import React, { useEffect, useRef, useState } from 'react';
import { IconCopy, IconTrash } from './icons.jsx';
import './plan.css';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 캔버스 조작 공통 (Workflow 편집기 FlowEditor · 계획 그리드 Plan)
 * - 노드 누름·끌기 = 고르기·옮기기 · 빈 곳 끌기 = 네모 고르기 · 휠 = 위아래 이동 · Shift+휠 = 좌우 이동
 * - Space+끌기 = 화면 이동 · Space+휠 = 확대·축소 · 터치패드 두 손가락 = 모든 방향 이동 (집기 확대는 그대로) · 오른쪽 누름 = 메뉴
 * 선택자: [data-cv-menu] [data-cv-act=dup|del]
 */
// 읽기 전용(실행 기록)은 고르기가 없으니 왼쪽 끌기 = 화면 이동
export const canvasProps = (readOnly = false) => ({
  panOnScroll: true, zoomOnScroll: false, panActivationKeyCode: 'Space', zoomActivationKeyCode: 'Space',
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
  const [cm, setCm] = useState(null); // { x, y, t: { nodes, edges } }
  const at = (kind) => (e, item) => { e.preventDefault(); setCm({ x: e.clientX, y: e.clientY, t: targetsOf(rf, kind, item) }); };
  const handlers = off ? {} : { onNodeContextMenu: at('node'), onEdgeContextMenu: at('edge'), onSelectionContextMenu: at('sel') };
  const remove = (t) => rf.deleteElements({ nodes: t.nodes.map((id) => ({ id })), edges: t.edges.map((id) => ({ id })) });
  return { cm, close: () => setCm(null), handlers, remove };
}

// 작은 메뉴 (.pl-menu 모양). 닫기 = Esc · 바깥 누르기 · 휠
export function CanvasMenu({ at, items, onClose }) {
  const ref = useRef();
  const closeRef = useRef(onClose); closeRef.current = onClose;
  useEffect(() => {
    const down = (e) => { if (!ref.current?.contains(e.target)) closeRef.current(); };
    const key = (e) => { if (e.key === 'Escape') closeRef.current(); };
    const wheel = () => closeRef.current();
    window.addEventListener('pointerdown', down, true); window.addEventListener('keydown', key, true); window.addEventListener('wheel', wheel, true);
    return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', key, true); window.removeEventListener('wheel', wheel, true); };
  }, []);
  if (!items.length) return null;
  const left = Math.min(at.x, window.innerWidth - 140), top = Math.min(at.y, window.innerHeight - items.length * 30 - 16);
  return (
    <div className="pl-menu" role="menu" data-cv-menu ref={ref} style={{ position: 'fixed', zIndex: 1000, left, top }} onContextMenu={(e) => e.preventDefault()}>
      {items.map((it) => <button key={it.key} role="menuitem" data-cv-act={it.key} title={it.label} onClick={() => { it.run(); onClose(); }}>{it.icon}{it.label}</button>)}
    </div>
  );
}

// 메뉴 줄: 복제(dup 있을 때) · 삭제
export const menuItems = (t_, { dup, remove }) => [
  dup && t_.nodes.length ? { key: 'dup', label: t('canvasControls.menu.duplicate'), icon: <IconCopy size={13} />, run: () => dup(t_.nodes) } : null,
  t_.nodes.length || t_.edges.length ? { key: 'del', label: t('canvasControls.menu.delete'), icon: <IconTrash size={13} />, run: () => remove(t_) } : null,
].filter(Boolean);
