import React, { useMemo, useRef } from 'react';
import { sizeOf, isStartNode } from './planOps.js';
import { edgeRoute, GAP } from './edgePath.js';
import { mapRows } from './planRows.js';
import { withStart } from '../../shared/plan.mjs';
import { cn } from 'cn';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 지도 (11-29 Track I): 편집기 왼쪽 아래 작은 그림 (시안 장면 9: 노드 = 점 · 시작점 조금 크게 · 갈래 마름모, 크기 = size 너비 × .65). 캔버스·목록 보기가 같은 부품을 씀
 * - 옆 보기와 같은 원본으로 그림 (12-01 D)
 *     - 캔버스: 자리 = 캔버스 자리 그대로, 화살표 = 편집기와 같은 길 edgePath.js edgeRoute (되돌아가는 길 = 노드 아래로 · 꺾는 점 포함)
 *     - vertical (목록 보기): 자리 = 목록과 같은 위→아래 순서 planRows.js mapRows (병렬·갈래는 옆으로), 노드는 목록처럼 동그라미·갈래는 마름모
 *       화살표 = 같은 edgeRoute를 (흐름 방향, 옆) 자리로 계산해 맞바꿔 그림 → 앞으로 = 아래로, 되돌아감 = 노드 옆으로 돌아 올라감
 * - 길은 원래 단위로 계산하고 지도 크기로 줄임 (선 굵기는 그대로)
 * - bright = 밝게 그릴 노드 id Set (캔버스: 화면 안 · 목록: 보이는 길). view = 캔버스 화면 네모 (그리드 좌표) | null (다 보이면 안 그림)
 * - 누르거나 끌면 onJump({x, y} 캔버스 좌표) → 보기가 그곳으로 (vertical: 가장 가까운 노드의 캔버스 가운데)
 * - card (v7 W4) = Workflows 카드 지도: 150×24에 맞춤(왼쪽 정렬) · 테두리·바탕 없음 · 회색 · 누르기 없음. 카드 칸 map {nodes:[{id, kind, pos}], edges} → CardMap
 * 선택자: [data-plan-map][data-card] [data-map-node=id][data-on] [data-map-edge=id][data-back] [data-map-view]
 */
const W = 200, H = 130, M = 8;
const S = 40, PU = 100, PV = 80; // 세로 지도 칸: 노드 크기 · 줄 간격 · 옆 간격 (edgeRoute 단위)
const toG = (nodes, edges) => ({ nodes: nodes.map((n) => n.data.node), edges: edges.map((e) => ({ from: [e.source, e.sourceHandle || 'out'], to: [e.target, 'in'] })) });
// 노드 상자 {n, x, y, w, h}: 캔버스 = 캔버스 자리 · 세로 = x 흐름 방향(줄), y 옆 (그릴 때 맞바꿈)
//   카드 = 납작한 상자 (시안 보드 2: 노드 높이 56 · 시작점 40)
function boxesOf(nodes, edges, vertical, card) {
  if (card) return nodes.map((n) => { const st = isStartNode(n); return { n, x: n.position.x, y: n.position.y, w: st ? 40 : sizeOf(n).w, h: st ? 40 : 56 }; });
  if (!vertical) return nodes.map((n) => { const s = sizeOf(n); return { n, x: n.position.x, y: n.position.y, w: s.w, h: s.h }; });
  const at = mapRows(toG(nodes, edges));
  return nodes.map((n) => { const p = at.get(n.id); return { n, x: p.row * PU, y: (p.col - (p.n - 1) / 2) * PV - S / 2, w: S, h: S }; });
}

// 색: 밝음 = 글 색 · 흐림 = faint (선은 옅게). 카드 = 회색 하나, 시작점만 조금 진하게
const FILL = (on, st, card) => (card ? (st ? 'var(--a-sub)' : 'var(--a-faint)') : on ? 'var(--a-text)' : 'var(--a-faint)');
export default function PlanMap({ nodes, edges, bright, view, onJump, size, vertical = false, card = false }) {
  const ref = useRef(), drag = useRef(false);
  const w = card ? 150 : size || W, h = card ? 24 : size ? Math.round(size * 0.65) : H, m = card ? 1 : M;
  if (!nodes.length) return null;
  const box = boxesOf(nodes, edges, vertical, card), at = new Map(box.map((b) => [b.n.id, b]));
  const nx0 = Math.min(...box.map((b) => b.x)), ny0 = Math.min(...box.map((b) => b.y)), nx1 = Math.max(...box.map((b) => b.x + b.w)), ny1 = Math.max(...box.map((b) => b.y + b.h));
  const x0 = nx0 - GAP, y0 = ny0 - GAP, x1 = nx1 + GAP, y1 = ny1 + GAP; // 되돌아가는 길이 노드 밖으로 GAP만큼 나감
  const [ew, eh] = vertical ? [y1 - y0, x1 - x0] : [x1 - x0, y1 - y0];
  const k = Math.min((w - 2 * m) / Math.max(1, ew), (h - 2 * m) / Math.max(1, eh), card ? 0.1 : Infinity); // 카드: 노드가 적어도 크게 부풀지 않게
  const ox = card ? m : (w - ew * k) / 2, oy = (h - eh * k) / 2;
  const P = (x, y) => (vertical ? [ox + (y - y0) * k, oy + (x - x0) * k] : [ox + (x - x0) * k, oy + (y - y0) * k]); // 상자 자리 → 지도 점
  const tf = vertical ? `matrix(0 ${k} ${k} 0 ${ox - y0 * k} ${oy - x0 * k})` : `matrix(${k} 0 0 ${k} ${ox - x0 * k} ${oy - y0 * k})`; // 같은 바꿈 (길)
  const jump = (e) => {
    const r = ref.current.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
    if (!vertical) { onJump?.({ x: x0 + (px - ox) / k, y: y0 + (py - oy) / k }); return; }
    let best = null, bd = Infinity;
    for (const b of box) { const [cx, cy] = P(b.x + b.w / 2, b.y + b.h / 2), d = (cx - px) ** 2 + (cy - py) ** 2; if (d < bd) { bd = d; best = b.n; } }
    const s = sizeOf(best); onJump?.({ x: best.position.x + s.w / 2, y: best.position.y + s.h / 2 });
  };
  const down = (e) => { if (e.button !== 0) return; e.preventDefault(); e.stopPropagation(); drag.current = true; e.currentTarget.setPointerCapture?.(e.pointerId); jump(e); };
  const move = (e) => { if (drag.current) jump(e); };
  const up = (e) => { drag.current = false; e.currentTarget.releasePointerCapture?.(e.pointerId); };
  const on = (id) => !bright || bright.has(id);
  const mark = (b) => ({ 'data-map-node': b.n.id, ...(on(b.n.id) ? { 'data-on': '' } : {}) });
  return (
    <div className={cn('overflow-hidden', !card && 'nodrag nopan nowheel cursor-pointer rounded-xl bg-tint')} data-plan-map {...(card ? { 'data-card': '', 'aria-hidden': true } : { 'aria-label': t('planMap.map.title') })} style={{ width: w, height: h }}>
      <svg ref={ref} width={w} height={h} className="block touch-none" {...(card ? {} : { onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up })}>
        <g transform={tf}>
          {edges.map((e) => {
            const a = at.get(e.source), b = at.get(e.target); if (!a || !b) return null;
            const r = edgeRoute({ sx: a.x + a.w, sy: a.y + a.h / 2, tx: b.x, ty: b.y + b.h / 2, boxes: box, bend: vertical ? null : e.data?.bend });
            const lit = card || (on(e.source) && on(e.target));
            return <path key={e.id} d={r.d} data-k={`${lit && !card ? 'on' : ''}`} fill="none" stroke={card ? 'var(--a-faint)' : lit ? 'var(--a-sub)' : 'var(--a-faint)'} strokeOpacity={lit ? 1 : 0.55} strokeWidth={1.4} vectorEffect="non-scaling-stroke" data-map-edge={e.id} {...(r.back ? { 'data-back': '' } : {})} />;
          })}
        </g>
        {!card && box.map((b) => { const [cx, cy] = P(b.x + b.w / 2, b.y + b.h / 2), st = isStartNode(b.n), f = FILL(on(b.n.id), st), r = 3.5;
          return b.n.data.node?.kind === 'branch' ? <rect key={b.n.id} {...mark(b)} data-k={`${on(b.n.id) ? 'on' : ''}`} fill={f} x={cx - r} y={cy - r} width={2 * r} height={2 * r} rx={1.5} transform={`rotate(45 ${cx} ${cy})`} />
            : <circle key={b.n.id} {...mark(b)} data-k={`${on(b.n.id) ? 'on' : ''}`} fill={f} cx={cx} cy={cy} r={st ? 4.6 : 3.8} />; })}
        {card && box.map((b) => { const [x, y] = P(b.x, b.y), st = isStartNode(b.n), f = FILL(true, st, true);
          return st ? <circle key={b.n.id} {...mark(b)} data-k="st" fill={f} cx={x + (b.w * k) / 2} cy={y + (b.h * k) / 2} r={Math.max(3, (b.w * k) / 2)} />
            : b.n.data.node.kind === 'branch' ? <rect key={b.n.id} {...mark(b)} x={x} y={y} width={Math.max(4, b.w * k)} height={Math.max(3, b.h * k)} rx={2} fill="none" stroke={f} strokeDasharray="2 1.5" />
              : <rect key={b.n.id} {...mark(b)} x={x} y={y} width={Math.max(4, b.w * k)} height={Math.max(3, b.h * k)} rx={2} fill={f} />; })}
        {!vertical && view && !(view.x <= nx0 && view.y <= ny0 && view.x + view.w >= nx1 && view.y + view.h >= ny1) && <rect className="pointer-events-none" fill="none" stroke="var(--a-sub)" strokeWidth={1.2} data-map-view x={P(view.x, view.y)[0]} y={P(view.x, view.y)[1]} width={view.w * k} height={view.h * k} rx={5} />}
      </svg>
    </div>
  );
}

// 카드 지도 (v7 W4): 꾸러미 칸 map(shared/wfpack.mjs packMap, 글 없음) → 같은 PlanMap 카드 모양. 시작점 없는 옛 그림은 시작점을 붙임 (편집기와 같은 withStart)
export function CardMap({ map }) {
  const g = useMemo(() => {
    const p = withStart({ nodes: (map?.nodes || []).map((n) => ({ ...n, items: [] })), edges: map?.edges || [] });
    return { nodes: p.nodes.map((n) => ({ id: n.id, position: n.pos || { x: 0, y: 0 }, data: { node: { kind: n.kind } } })),
      edges: p.edges.map((e, i) => ({ id: `m${i}`, source: e.from[0], sourceHandle: e.from[1], target: e.to[0] })) };
  }, [map]);
  return map?.nodes?.length ? <PlanMap card nodes={g.nodes} edges={g.edges} /> : null;
}
