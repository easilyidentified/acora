import React from 'react';
import { IconClock, IconHeart, IconPlay } from '../slots/icons.jsx';
import { CardMap } from '../slots/PlanMap.jsx';
import { types, timeText } from '../../shared/wfpack.mjs';
import './workflows.css';
import { t } from '../../shared/i18n/index.mjs';

/**
 * workflow 카드 하나 (v7 W3, 시안 보드 2·4): Community 목록 · 올리기 창 미리보기(Z3)가 같은 부품
 *   지도(PlanMap 카드 모양) → 작업 유형(작게) → 제목 → 한 줄 설명 → 시계 + 시간 → 닉네임 · ♥ 수 · 써 본 횟수 (테두리 없음)
 * w = 목록 카드 칸 {id, title, summary, types, time, author, likes, tries, map} (서버 /api/wf-community items[] 그대로. 미리보기 = map: packMap(plan))
 * tag = 종류 표시 글자 (Community '전체'로 볼 때만, [data-wf-kindtag]) · on = 고른 카드 · onClick 없음 = 누를 수 없는 카드(미리보기) · 나머지 props(우클릭 메뉴 onContextMenu 등)는 카드 바깥 칸에 그대로
 * selector: [data-wf-card=<id>][data-saved] [data-wf-types] [data-wf-sum] [data-wf-time] [data-wf-by] [data-wf-likes] [data-wf-tries] (지도 = [data-plan-map][data-card])
 */
const TYPE_NAME = Object.fromEntries(types());
export default function WfCard({ w, on = false, saved = false, tag = '', onClick, ...rest }) {
  const types = (w.types || []).map((k) => TYPE_NAME[k]).filter(Boolean).join(' · ');
  const press = onClick ? { role: 'button', tabIndex: 0, onClick, onKeyDown: (e) => { if (e.key === 'Enter') onClick(); } } : {};
  return (
    <div className={`wfp-card ${on ? 'on' : ''} ${onClick ? '' : 'still'}`} data-wf-card={w.id || ''} data-saved={saved ? '1' : undefined} {...press} {...rest}>
      <div className="wfp-map"><CardMap map={w.map} /></div>
      {(tag || types) && <div className="wfp-types" data-wf-types>{tag && <b className="wfp-kt" data-wf-kindtag>{tag}</b>}{types}</div>}
      <div className="wfp-ct">{w.title}</div>
      {w.summary && <div className="wfp-dec" data-wf-sum>{w.summary}</div>}
      <div className="wfp-meta"><span className="wfp-time" data-wf-time title={t('wfCard.authorEstimate')}><IconClock size={12} />{timeText(w.time)}</span></div>
      <div className="wfp-by" data-wf-by>
        <span className="aw-ellipsis">{w.author}</span>
        <span className="wfp-acts">
          <span className="wfp-n" data-wf-likes title={t('wfCard.likes')}><IconHeart size={13} />{w.likes || 0}</span>
          <span className="wfp-n" data-wf-tries title={t('wfCard.timesTried')}><IconPlay size={12} />{w.tries || 0}</span>
        </span>
      </div>
    </div>
  );
}
