import React from 'react';
import { Download, Heart, Sparkles, Star } from 'lucide-react';
import { cn } from 'cn';
import { CARD, CardText, Num, press } from './WfCard.jsx';
import { t, fmtNum } from '../../shared/i18n/index.mjs';

/**
 * skill 카드 하나 (v13, Community 목록 · 12-14 T9 시안 v3): WfCard와 같은 틀
 *   표지 = 저장소 이름 (workflow 카드의 캔버스 자리) → 종류 · 작업 유형 · ⋯ → 제목 → 한 줄 설명 → 저장소 주인 · 별 · ♥ · 설치 횟수
 * s = 목록 줄 {id, title, summary, types, repo, author, stars, likes, tries} (서버 /api/wf-community items[]의 kind 'skill')
 * selector: [data-wf-card=<id>][data-kind="skill"][data-saved] [data-sk-repo] [data-wf-kindtag] [data-wf-types] [data-wf-title] [data-wf-sum] [data-wf-by] [data-sk-stars] [data-wf-likes] [data-wf-tries]
 */
// 큰 수 = 1.2천 · 33.2만 (별 수)
export const shortNum = (n) => { const v = +n || 0; return v >= 1000 ? fmtNum(v, { notation: 'compact', maximumFractionDigits: 1 }) : String(v); };
export default function SkillCard({ s, saved = false, tag = '', more = null, onClick, ...rest }) {
  return (
    <div className={cn(CARD, 'cursor-pointer hover:bg-hover')} data-wf-card={s.id} data-kind="skill" data-saved={saved ? '1' : undefined} {...press(onClick)} {...rest}>
      <div className="grid aspect-[16/10] place-items-center overflow-hidden rounded-xl bg-tint px-4">
        <span className="flex min-w-0 items-center gap-2 text-[15px] font-semibold text-ink-2"><Sparkles className="size-5 shrink-0 text-sub" strokeWidth={1.8} /><span className="truncate" data-sk-repo>{s.repo}</span></span>
      </div>
      <CardText x={s} tag={tag} more={more}>
        <Num tip={t('skillCard.skillCard.githubStars')} data-sk-stars><Star />{shortNum(s.stars)}</Num>
        <Num tip={t('skillCard.skillCard.likes')} data-wf-likes><Heart />{s.likes || 0}</Num>
        <Num tip={t('skillCard.skillCard.installCount')} data-wf-tries><Download />{s.tries || 0}</Num>
      </CardText>
    </div>
  );
}
