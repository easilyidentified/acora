import React from 'react';
import { IconDownload, IconHeart, IconStar } from '../slots/icons.jsx';
import { types } from '../../shared/wfpack.mjs';
import './workflows.css';
import { t, fmtNum } from '../../shared/i18n/index.mjs';

/**
 * skill 카드 하나 (v13, Community 목록): WfCard와 같은 틀 (.wfp-card)
 *   저장소 이름(윗칸 = workflow 카드의 지도 자리) → 작업 유형 → 제목 → 한 줄 설명 → 저장소 주인 · 별 · ♥ · 설치 횟수
 * s = 목록 줄 {id, title, summary, types, repo, author, stars, likes, tries} (서버 /api/wf-community items[]의 kind 'skill')
 * tag = 종류 표시 글자 ('전체'로 볼 때만) · on = 고른 카드
 * selector: [data-wf-card=<id>][data-kind="skill"][data-saved] [data-sk-repo] [data-wf-kindtag] [data-wf-types] [data-wf-sum] [data-wf-by] [data-sk-stars] [data-wf-likes] [data-wf-tries]
 */
const TYPE_NAME = Object.fromEntries(types());
// 큰 수 = 1.2천 · 33.2만 (별 수)
export const shortNum = (n) => { const v = +n || 0; return v >= 1000 ? fmtNum(v, { notation: 'compact', maximumFractionDigits: 1 }) : String(v); };
export default function SkillCard({ s, on = false, saved = false, tag = '', onClick, ...rest }) {
  const types = (s.types || []).map((k) => TYPE_NAME[k]).filter(Boolean).join(' · ');
  return (
    <div className={`wfp-card ${on ? 'on' : ''}`} data-wf-card={s.id} data-kind="skill" data-saved={saved ? '1' : undefined} role="button" tabIndex={0} onClick={onClick} onKeyDown={(e) => { if (e.key === 'Enter') onClick(); }} {...rest}>
      <div className="wfp-map wfp-repo aw-ellipsis" data-sk-repo title={s.repo}>{s.repo}</div>
      {(tag || types) && <div className="wfp-types" data-wf-types>{tag && <b className="wfp-kt" data-wf-kindtag>{tag}</b>}{types}</div>}
      <div className="wfp-ct">{s.title}</div>
      {s.summary && <div className="wfp-dec" data-wf-sum>{s.summary}</div>}
      <div className="wfp-by" data-wf-by>
        <span className="aw-ellipsis">{s.author}</span>
        <span className="wfp-acts">
          <span className="wfp-n" data-sk-stars title={t('skillCard.skillCard.githubStars')}><IconStar size={13} />{shortNum(s.stars)}</span>
          <span className="wfp-n" data-wf-likes title={t('skillCard.skillCard.likes')}><IconHeart size={13} />{s.likes || 0}</span>
          <span className="wfp-n" data-wf-tries title={t('skillCard.skillCard.installCount')}><IconDownload size={12} />{s.tries || 0}</span>
        </span>
      </div>
    </div>
  );
}
