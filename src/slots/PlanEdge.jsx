import React, { useContext, useEffect, useRef, useState } from 'react';
import { BaseEdge, EdgeLabelRenderer, useNodes, useReactFlow } from '@xyflow/react';
import { edgeRoute } from './edgePath.js';
import { PlanCtx } from './planShared.jsx';
import { IconPlus } from './icons.jsx';
import { t } from '../../shared/i18n/index.mjs';

/**
 * workflow 편집기 화살표 (Plan.jsx, edge type 'plan')
 * - 길: edgePath.js (앞으로 = 곡선, 되돌아감 = 노드 아래로 돌아감) · 굵은 선 · 넓은 누름 자리
 * - 고른 화살표 = 꺾는 점 손잡이. 끌면 data.bend {dx, dy} 저장 (보낼 때 plan edge.bend) · 두 번 누르면 처음대로 · 되돌리기 = 노드 끌기와 같음 (놓을 때 한 번, Plan.jsx dragStart·dragEnd)
 * - 11-29 Track I: 올리면 밝아지고 '+'가 마우스를 따라 선을 타고 움직임 (선 바로 옆, 선은 그대로 눌러 고름) → 누르면 [단계 | 갈래] → 두 노드 사이에 끼움 (planOps.insertOnEdge)
 * 선택자: [data-plan-bend=edgeId][data-bent] · [data-plan-eplus=edgeId]
 */
const LIM = 5000;
const OFF = 20; // '+'를 선에서 띄우는 거리
const clamp = (v) => Math.max(-LIM, Math.min(LIM, Math.round(v)));

export default function PlanEdge({ id, sourceX, sourceY, targetX, targetY, markerEnd, style, label, selected, data }) {
  const rf = useReactFlow();
  const ed = useContext(PlanCtx);
  const nodes = useNodes();
  const drag = useRef(null), path = useRef(null), hideT = useRef(0);
  const [hov, setHov] = useState(null); // 선 위 '+' 자리 (그리드 좌표)
  useEffect(() => () => clearTimeout(hideT.current), []);
  const boxes = nodes.map((n) => ({ x: n.position.x, y: n.position.y, w: n.measured?.width || 260, h: n.measured?.height || 100 }));
  const bend = data?.bend;
  const r = edgeRoute({ sx: sourceX, sy: sourceY, tx: targetX, ty: targetY, boxes, bend });
  const setBend = (b) => ed.setBend(id, b);
  const down = (e) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { z: rf.getViewport().zoom, b: bend || { dx: 0, dy: 0 }, x: e.clientX, y: e.clientY };
    ed.dragStart();
  };
  const move = (e) => {
    const d = drag.current; if (!d) return;
    setBend({ dx: clamp(d.b.dx + (e.clientX - d.x) / d.z), dy: clamp(d.b.dy + (e.clientY - d.y) / d.z) });
  };
  const up = (e) => { if (!drag.current) return; drag.current = null; e.currentTarget.releasePointerCapture?.(e.pointerId); ed.dragEnd(); };
  const can = !!ed && !ed.readOnly && !ed.space;
  // 마우스에서 가장 가까운 선 위 점 (길이를 나눠 찾음). 양 끝(잇는 점 근처)은 피함
  const follow = (e) => {
    const el = path.current; if (!can || !el) return;
    clearTimeout(hideT.current);
    const p = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }), L = el.getTotalLength(), a = Math.min(30, L / 4), b = Math.max(L - 30, (L * 3) / 4);
    let best = 0, bd = Infinity;
    for (let i = 0; i <= 48; i++) { const s = a + ((b - a) * i) / 48, q = el.getPointAtLength(s), d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2; if (d < bd) { bd = d; best = s; } }
    // 선 바로 위가 아니라 살짝 옆(위쪽)에: 선 자체는 그대로 눌러 고를 수 있게 (꺾는 점·지우기)
    const q = el.getPointAtLength(best), q0 = el.getPointAtLength(Math.max(0, best - 3)), q1 = el.getPointAtLength(Math.min(L, best + 3));
    let nx = -(q1.y - q0.y), ny = q1.x - q0.x; const k = Math.hypot(nx, ny) || 1; nx /= k; ny /= k; if (ny > 0 || (Math.abs(ny) < 0.2 && nx < 0)) { nx = -nx; ny = -ny; }
    const z = rf.getViewport().zoom; // 화면에서 늘 같은 크기·거리 (작게 줄인 화면에서도 누르기 쉽게)
    setHov({ x: q.x + (nx * OFF) / z, y: q.y + (ny * OFF) / z, z });
  };
  const hideSoon = () => { clearTimeout(hideT.current); hideT.current = setTimeout(() => setHov(null), 220); };
  const on = !!hov && can;
  return (
    <>
      <BaseEdge id={id} path={r.d} markerEnd={markerEnd} style={on ? { ...style, stroke: 'var(--text)' } : style} interactionWidth={0}
        label={label} labelX={r.x} labelY={r.y - 16} labelBgPadding={[6, 3]} labelBgBorderRadius={6} />
      <path ref={path} d={r.d} className="react-flow__edge-interaction pl-ehit" fill="none" stroke="transparent" strokeWidth={26} onMouseMove={follow} onMouseLeave={hideSoon} />
      {(selected || on) && (
        <EdgeLabelRenderer>
          {selected && <div className="pl-bend nodrag nopan" data-plan-bend={id} {...(bend ? { 'data-bent': '' } : {})} title={t('planEdge.bend.title')}
            style={{ transform: `translate(-50%, -50%) translate(${r.x}px, ${r.y}px)` }}
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={(e) => { e.stopPropagation(); ed.dragStart(); setBend(undefined); ed.dragEnd(); }} />}
          {on && <button type="button" className="pl-eplus nodrag nopan" data-plan-eplus={id} title={t('planEdge.insertBetween')} aria-label={t('planEdge.insertBetween')}
            style={{ transform: `translate(${hov.x}px, ${hov.y}px) scale(${1 / hov.z}) translate(-50%, -50%)`, transformOrigin: '0 0' }}
            onMouseEnter={() => clearTimeout(hideT.current)} onMouseLeave={hideSoon} onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); setHov(null); ed.openInsert(id, e.clientX, e.clientY); }}><IconPlus size={13} /></button>}
        </EdgeLabelRenderer>
      )}
    </>
  );
}
