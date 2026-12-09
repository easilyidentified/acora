import React, { createContext, useEffect, useRef, useState } from 'react';
import { IconAnswer, IconAnswerShort, IconAnswerNone, IconCheck, IconDown } from './icons.jsx';
import { ANSWER } from '../../shared/terms.mjs';
import { itemMenu, itemMenuValue, itemName, itemType } from '../../shared/plan.mjs';
import { t } from '../../shared/i18n/index.mjs';

// workflow 편집기 공용 조각 (11-29 Track I): 캔버스 노드(Plan.jsx)·화살표(PlanEdge.jsx)·목록 보기(ListView.jsx)가 같이 씀
export const PlanCtx = createContext(null);
// 칸 태그 (v6 U8): 이름·뜻·목록 = shared/plan.mjs 원본. 카드·팝오버 글머리 = 빈칸은 라벨(없으면 태그 이름)
export const tagText = (it) => (itemType(it.type) === 'blank' ? it.label || itemName(it) : itemName(it));
// 태그 고르기 값 → 칸 고침: 'blank?' = 빈칸 + 선택, 'blank' = 빈칸 + 필수, 그 밖 = 종류만 (optional 지움)
export const tagPatch = (v) => (v === 'blank?' ? { type: 'blank', optional: true } : v === 'blank' ? { type: 'blank', optional: false } : { type: v, optional: undefined });
// 칸 태그 버튼 (노드·목록 보기): 누르면 편집기의 태그 메뉴 (ed.openTag, Plan.jsx Editor). 보기 전용이면 이름만
export function TagButton({ id, i, it, ed, className }) {
  const nm = itemName(it), tip = itemMenu().find((m) => m.value === itemMenuValue(it)).desc;
  if (ed.readOnly || !ed.openTag) return <span className={`${className} ro`} data-plan-type={itemMenuValue(it)} title={tip}>{nm}</span>;
  return <button type="button" className={`${className} nodrag`} data-plan-type={itemMenuValue(it)} title={tip} aria-haspopup="menu" onClick={(e) => { e.stopPropagation(); ed.openTag(id, i, e.currentTarget); }}>{nm}<IconDown size={10} /></button>;
}
// 태그 메뉴: 원본 목록 그대로 (뜻 = 툴팁), 지금 값에 체크
export function TagMenu({ at, it, onPick, menuRef }) {
  const cur = itemMenuValue(it);
  return (
    <div className="pl-menu pl-tag-menu" role="menu" data-plan-tag-menu ref={menuRef} style={{ left: at.x, top: at.y }}>
      {itemMenu().map((m) => (
        <button key={m.value} type="button" role="menuitemradio" aria-checked={cur === m.value} data-plan-tag-pick={m.value} title={m.desc} onClick={() => onPick(m.value)}>
          {m.name}{cur === m.value && <span className="pl-ans-ck"><IconCheck size={12} /></span>}</button>
      ))}
    </div>
  );
}
export const isTyping = (t) => !!t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);

// 노드 안 입력칸: 값은 칸이 들고, 바뀌면 위로 올림
// React Flow는 nodes를 effect에서야 store로 옮겨 한 박자 늦은 값으로 다시 그림 → 제어 입력이면 커서가 끝으로 튀고 한글 조합이 깨짐
// 바깥 값은 다를 때만, 칸에 초점이 없을 때만(조합 중 아님) 다시 받음
export function Field({ as: Tag = 'input', value, onValue, ...rest }) {
  const [v, setV] = useState(value);
  const ref = useRef();
  useEffect(() => { if (value !== v && document.activeElement !== ref.current) setV(value); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Tag ref={ref} {...rest} value={v} onChange={(e) => { setV(e.target.value); onValue(e.target.value); }} />;
}

// 답변 형식 (12-02 T7): 노드 칸 answer ('' 칸 없음 = 그냥 답변하기 · short · none). 이름 = shared/terms.mjs ANSWER (단계 글 지시와 같은 원본)
export const ANS_ICON = { '': IconAnswer, short: IconAnswerShort, none: IconAnswerNone };
export const ANS_KEYS = Object.keys(ANSWER);
// 노드 머리 말풍선 (단계만): 늘 보임 · 기본 = 흐리게 · 누르면 그 노드의 답변 형식 메뉴 (ed.openAns, Plan.jsx Editor). 보기 전용이면 표시만
export function AnsBubble({ id, node, ed, className = 'pl-ans' }) {
  const v = node.answer || '', Ic = ANS_ICON[v], tip = t('planShared.answerFormatNamed', { name: ANSWER[v].name });
  if (ed.readOnly || !ed.openAns) return <span className={`${className} ${v ? 'set' : ''}`} data-plan-ans={v} title={tip} aria-label={tip}><Ic size={13} /></span>;
  return <button type="button" className={`${className} nodrag ${v ? 'set' : ''}`} data-plan-ans={v} title={tip} aria-label={tip} aria-haspopup="menu" onClick={(e) => { e.stopPropagation(); ed.openAns([id], e.currentTarget); }}><Ic size={13} /></button>;
}
