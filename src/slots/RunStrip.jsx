import React from 'react';
import { Clock } from 'lucide-react';
import { cn } from 'cn';
import { Tip } from '@/components/Tip';
import { ICONS, iconOf, Glyph } from './nodeIcons.jsx';
import { whenText } from '../../shared/plan.mjs';
import { t } from '../../shared/i18n/index.mjs';

/**
 * workflow 한 줄 지도 (K2, 시안 components/Flow.jsx RunStrip): 자동화 목록 줄 · 대화 칩 줄(S3)이 같이 씀
 * - 시작점부터 화살표를 따라 노드 아이콘 칩 (시작 = 시계 · 단계 = 노드 아이콘 · 갈래 = 마름모). 칩 사이 짧은 선
 * - 갈래의 다른 길 = 있다는 것만: 그 길 첫 칩이 갈래 다음 칸 뒤 오른쪽 아래로 반쯤 비침
 * - run = {노드 id: 'done'|'cur'|'pause'|'wait'|'skip'|'halt'} → 끝남 = 초록 점 · 지금 = 테 · 깃발 멈춤 = 주황 테 · 기다림·건너뜀 = 흐림
 * - n.num (AI 할 일, 아이콘 없음) = 아이콘 대신 번호 (시안 1271)
 * - pop = 칩이 차례로 뿅 나옴 · onClick = 줄 전체가 단추 (지도 창 등) · onNode(id, 칩) = 칩마다 단추 (대화 칩 줄: 누르면 설명 창, open = 연 칩). 없으면 칩마다 툴팁(이름 · 언제)만
 * 선택자: [data-run-strip] [data-strip-node=id][data-st] [data-strip-ghost]
 */
// [원 · 마름모] 테 (Tailwind가 읽도록 글 그대로)
const RING = { cur: ['shadow-[0_0_0_1.5px_var(--a-text)]', 'before:shadow-[0_0_0_1.5px_var(--a-text)]'], pause: ['shadow-[0_0_0_1.5px_var(--a-warn-fill)]', 'before:shadow-[0_0_0_1.5px_var(--a-warn-fill)]'] };

// 지나는 길: 갈래는 고른 길(run에 나온 쪽) 또는 '맞음' 길 하나. 다른 길 = 비침용 첫 노드들
function walk(plan, run) {
  const by = new Map(plan.nodes.map((n) => [n.id, n])), main = [], seen = new Set();
  let other = null, id = (plan.nodes.find((n) => n.kind === 'start') || plan.nodes[0])?.id;
  while (id && by.has(id) && !seen.has(id)) {
    seen.add(id); main.push(id);
    const outs = plan.edges.filter((e) => e.from[0] === id && by.has(e.to[0]));
    if (by.get(id).kind === 'branch' && outs.length > 1) {
      const taken = outs.find((e) => run[e.to[0]] && run[e.to[0]] !== 'skip') || outs.find((e) => e.from[1] === 'yes') || outs[0];
      const rest = outs.find((e) => e !== taken);
      if (rest && !other) other = { at: main.length, first: rest.to[0] };
      id = taken.to[0];
    } else id = outs[0]?.to[0];
  }
  return { by, main, other };
}

export default function RunStrip({ plan, run = {}, pop = false, onClick, onNode, open = null, className }) {
  if (!plan?.nodes?.length) return null;
  const { by, main, other } = walk(plan, run);
  const dot = (nid, ghost) => {
    const n = by.get(nid), st = run[nid], br = n.kind === 'branch', btn = !!onNode && !ghost, Tag = btn ? 'button' : 'span';
    const el = (
      <Tag key={ghost ? `g${nid}` : nid} {...(btn ? { type: 'button', 'aria-expanded': open === nid, 'aria-label': n.name || undefined, onClick: (e) => onNode(nid, e.currentTarget) } : {})} data-strip-node={ghost ? undefined : nid} data-strip-ghost={ghost ? '' : undefined} data-st={ghost ? undefined : st || undefined} style={pop ? { animationDelay: `${main.indexOf(nid) * 90}ms` } : undefined}
        className={cn('relative grid size-6 shrink-0 place-items-center text-ink-2', br ? 'before:absolute before:inset-[3.5px] before:rotate-45 before:rounded-[4px] before:bg-chip' : 'rounded-full bg-chip', pop && 'pop-in',
          !ghost && (st === 'wait' || st === 'skip') && 'opacity-40', !ghost && RING[st]?.[br ? 1 : 0], btn && cn('cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring', br ? 'hover:before:bg-chip-hover aria-expanded:before:bg-sel' : 'hover:bg-chip-hover aria-expanded:bg-sel'))}>
        {n.kind === 'start' ? <Clock className="relative size-3" strokeWidth={2} /> : n.num ? <span className="relative text-[11px] font-semibold tabular-nums">{n.num}</span> : <span className="relative grid"><Glyph d={ICONS[iconOf(n)]} size={12} sw={2} /></span>}
        {!ghost && st === 'done' && <span className="pop-in absolute -right-0.5 -bottom-0.5 size-[7px] rounded-full bg-ok shadow-[0_0_0_1.5px_var(--a-box)]" />}
      </Tag>
    );
    const tip = n.kind === 'start' ? (n.when ? whenText(n.when) : t('runStrip.manual')) : n.name || (br ? t('plan.node.branch') : t('workflowMini.step'));
    return ghost || onClick ? el : <Tip key={nid} label={tip}>{el}</Tip>;
  };
  const line = (k) => <i key={k} aria-hidden="true" className={cn('h-[1.5px] w-2 shrink-0 bg-faint/70', pop && 'pop-in')} />;
  const row = (ids) => ids.flatMap((x, i) => (i ? [line(`l${x}`), dot(x)] : [dot(x)]));
  const head = other ? main.slice(0, other.at) : main, tail = other ? main.slice(other.at) : [];
  const body = (
    <>
      {row(head)}
      {other && (
        <span className="relative flex items-center">
          {line('lb')}
          <svg aria-hidden="true" className="pointer-events-none absolute top-0 left-0 overflow-visible" width="20" height="30"><path d="M0 12 C6 12 8 20 18 20" fill="none" stroke="var(--a-faint)" strokeOpacity=".7" strokeWidth="1.5" /></svg>
          <span aria-hidden="true" className="pointer-events-none absolute top-[8px] left-[18px] opacity-70">{dot(other.first, true)}</span>
          {tail.length > 0 && <span className="relative flex items-center"><span className="rounded-full bg-box">{dot(tail[0])}</span>{row(tail).slice(1)}</span>}
        </span>
      )}
    </>
  );
  return onClick
    ? <button type="button" data-run-strip className={cn('flex items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring', className)} onClick={onClick}>{body}</button>
    : <span data-run-strip className={cn('flex items-center', className)}>{body}</span>;
}
