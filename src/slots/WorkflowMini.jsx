import React, { useId, useMemo } from 'react';
import { layoutPlan, reachable } from '../../shared/plan.mjs';
import { planOrder } from '../../shared/planOrder.mjs';
import { edgeRoute } from './edgePath.js';
import { cn } from 'cn';
import { t } from '../../shared/i18n/index.mjs';

/**
 * workflow 그림 읽기 전용 (11-28 S3): 첨부 칩 · 보낸 말풍선 · 생성형 UI Workflow 부품이 같이 씀
 * 편집기(React Flow)는 입력칸 캔버스 하나뿐. 여기서는 SVG로 상자·화살표만 (가볍게, 고칠 수 없음)
 * - names: 상자 안에 단계 이름 (크게 볼 때) · 아니면 상자만 (작은 미리보기)
 * - 시작점(11-28 C2) = 원 + ▶ (번호·이름 없음, 11-29 크게)
 * - 화살표 길은 편집기와 같음 (edgePath.js: 되돌아가는 길은 노드 아래로, 꺾는 점 bend)
 * 선택자: [data-wf-mini] [data-wf-mini-node=id] [data-wf-mini-start=id]
 */
const W = 260, H = 96, R = 30; // R = 시작점 반지름 (11-29: 크게 + ▶)
export default function WorkflowMini({ plan, names = false, className = '' }) {
  const mk = `wfm${useId().replace(/:/g, '')}`;
  const g = useMemo(() => {
    const p = layoutPlan(plan || { nodes: [], edges: [] });
    if (!p.nodes.length) return null;
    const xs = p.nodes.map((n) => n.pos.x), ys = p.nodes.map((n) => n.pos.y);
    const x0 = Math.min(...xs), y0 = Math.min(...ys), pad = 24;
    const at = new Map(p.nodes.map((n) => [n.id, { x: n.pos.x - x0 + pad, y: n.pos.y - y0 + pad }]));
    const kind = new Map(p.nodes.map((n) => [n.id, n.kind]));
    const boxes = p.nodes.filter((n) => n.kind !== 'start').map((n) => ({ ...at.get(n.id), w: W, h: H }));
    const routes = p.edges.map((e) => {
      const a = at.get(e.from[0]), b = at.get(e.to[0]); if (!a || !b) return null;
      const sx = a.x + (kind.get(e.from[0]) === 'start' ? R * 2 : W);
      return edgeRoute({ sx, sy: a.y + H / 2 + (e.from[1] === 'no' ? 18 : e.from[1] === 'yes' ? -18 : 0), tx: b.x, ty: b.y + H / 2, boxes, bend: e.bend });
    });
    const order = planOrder(p).num, reach = reachable(p), num = Object.fromEntries(Object.entries(order).filter(([id]) => reach.has(id))); // 편집기와 같은 규칙: 끊긴 단계 = 번호 없음
    const low = Math.max(Math.max(...ys) - y0 + H, ...routes.filter((r) => r?.back).map((r) => r.y - pad + 6)); // 되돌아가는 길이 아래로 나가면 그림 높이도 늘림
    return { p, at, num, paths: routes.map((r) => r?.d), w: Math.max(...xs) - x0 + W + pad * 2, h: low + pad * 2 };
  }, [plan]);
  if (!g) return null;
  const { p, at, num, paths } = g;
  return (
    <svg className={cn('block', className)} data-wf-mini viewBox={`0 0 ${g.w} ${g.h}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label={t('workflowMini.stepsLabel', { n: p.nodes.filter((n) => n.kind !== 'start').length })}>
      <defs>
        <marker id={mk} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
          <path className="fill-faint" d="M1,1 L9,5 L1,9 Z" />
        </marker>
      </defs>
      {paths.map((d, i) => d && <path key={i} data-k="wf-mini-e" className="fill-none stroke-faint stroke-[6]" d={d} markerEnd={`url(#${mk})`} />)}
      {p.nodes.map((n) => { const { x, y } = at.get(n.id); if (n.kind === 'start') return <g key={n.id} data-wf-mini-start={n.id}><circle className="fill-ink" cx={x + R} cy={y + H / 2} r={R} /><polygon className="fill-box" points={`${x + R - 8},${y + H / 2 - 12} ${x + R + 13},${y + H / 2} ${x + R - 8},${y + H / 2 + 12}`} /></g>; return (
        <g key={n.id} data-wf-mini-node={n.id}>
          <rect data-k={`wf-mini-n ${n.kind === 'branch' ? 'br' : ''} ${n.pause ? 'chk' : ''}`} className={cn('fill-tint stroke-[4]', n.pause ? 'stroke-warn' : 'stroke-faint', n.kind === 'branch' && '[stroke-dasharray:14_10]')} x={x} y={y} width={W} height={H} rx="14" />
          {names && <text className="fill-ink text-[26px] font-semibold" x={x + 20} y={y + H / 2 + 9}>{`${num[n.id] ? num[n.id] + '  ' : ''}${(n.name || (n.kind === 'branch' ? t('workflowMini.branch') : t('workflowMini.step'))).slice(0, 14)}`}</text>}
        </g>); })}
    </svg>
  );
}
