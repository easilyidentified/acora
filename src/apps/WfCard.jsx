import React from 'react';
import { Clock, Heart, Play } from 'lucide-react';
import { cn } from 'cn';
import { Tip } from '@/components/Tip';
import WorkflowMini from '../slots/WorkflowMini.jsx';
import { RING } from '../slots/pageStyle.js';
import { types, timeText } from '../../shared/wfpack.mjs';
import { t } from '../../shared/i18n/index.mjs';

/**
 * workflow 카드 하나 (v7 W3 · 12-14 T9 시안 v3 Community Card): Community 목록 · 계정 닉네임 단계 미리보기가 같은 부품
 *   표지 = 캔버스 축소(WorkflowMini, 목록 줄의 map) → 종류 · 작업 유형 · ⋯ → 제목 → 한 줄 설명 → 얼굴 + 닉네임 · 시간 · ♥ · 사용 수(써보기 + 복사)
 * w = 목록 카드 칸 {id, title, summary, types, time, author, likes, tries, map} (서버 /api/wf-community items[] 그대로. 미리보기 = map: packMap(plan))
 * tag = 종류 표시 글자 (Community '전체'에 두 종류가 섞일 때만, [data-wf-kindtag]) · more = ⋯ 메뉴 (ItemMore) · onClick 없음 = 누를 수 없는 카드(미리보기) · 나머지 props(우클릭 메뉴 onContextMenu 등)는 카드 바깥 칸에 그대로
 * selector: [data-wf-card=<id>][data-saved] [data-wf-types] [data-wf-title] [data-wf-sum] [data-wf-time] [data-wf-by] [data-wf-likes] [data-wf-tries] (표지 = [data-wf-mini])
 */
const TYPE_NAME = Object.fromEntries(types());
export const CARD = cn('group flex min-w-0 flex-col gap-2.5 rounded-2xl p-1.5 text-left transition-colors snap', RING);
// 목록 줄의 map(packMap = id·kind·pos만) → 그림용 계획 (WorkflowMini·layoutPlan이 단계 items를 읽음)
export const mapPlan = (m) => ({ nodes: (m?.nodes || []).map((n) => ({ ...n, name: '', items: [] })), edges: m?.edges || [] });
// 올린 사람 얼굴 = 회색 동그라미 + 첫 글자 (12-14 주인: 얼굴은 회색). Community 카드·팝업·올리기가 같이 씀
export const Face = ({ name, size = 20 }) => <span className="grid shrink-0 place-items-center rounded-full bg-sel font-semibold text-ink-2" style={{ width: size, height: size, fontSize: Math.round(size * 0.55) }} aria-hidden="true">{(name || '?').slice(0, 1).toUpperCase()}</span>;
export const press = (onClick) => (onClick ? { role: 'button', tabIndex: 0, onClick, onKeyDown: (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onClick(); } } : {});
export const Num = ({ tip, children, ...rest }) => <Tip label={tip}><span className="flex items-center gap-1 [&_svg]:size-3.5" {...rest}>{children}</span></Tip>;
export function CardText({ x, tag, more, children }) {
  const types = (x.types || []).map((k) => TYPE_NAME[k]).filter(Boolean).join(' · ');
  return (
    <div className="flex min-w-0 flex-col gap-1 px-1.5 pb-1">
      <div className="flex min-h-6 items-center gap-1.5 text-[12px] text-faint">
        <span className="min-w-0 flex-1 truncate" data-wf-types>{tag && <b className="mr-1.5 font-semibold text-sub" data-wf-kindtag>{tag}</b>}{types}</span>
        {more && <span className="contents" onClick={(e) => e.stopPropagation()}>{more}</span>}
      </div>
      <b className="truncate text-[15px] font-semibold text-ink" data-wf-title>{x.title}</b>
      {x.summary && <p className="m-0 line-clamp-2 text-[13px] leading-[1.5] text-sub" data-wf-sum>{x.summary}</p>}
      <div className="mt-1 flex items-center gap-3 text-[12.5px] text-faint tabular-nums">
        <span className="flex min-w-0 flex-1 items-center gap-1.5"><Face name={x.author} size={18} /><span className="truncate" data-wf-by>{x.author}</span></span>
        {children}
      </div>
    </div>
  );
}
export default function WfCard({ w, saved = false, tag = '', more = null, onClick, ...rest }) {
  return (
    <div className={cn(CARD, onClick && 'cursor-pointer hover:bg-hover')} data-wf-card={w.id || ''} data-saved={saved ? '1' : undefined} {...press(onClick)} {...rest}>
      <div className="aspect-[16/10] overflow-hidden rounded-xl bg-tint p-2"><WorkflowMini plan={mapPlan(w.map)} className="size-full" /></div>
      <CardText x={w} tag={tag} more={more}>
        <Num tip={t('wfCard.authorEstimate')} data-wf-time><Clock />{timeText(w.time)}</Num>
        <Num tip={t('wfCard.likes')} data-wf-likes><Heart />{w.likes || 0}</Num>
        <Num tip={t('wfCard.useCount')} data-wf-tries><Play />{w.tries || 0}</Num>
      </CardText>
    </div>
  );
}
