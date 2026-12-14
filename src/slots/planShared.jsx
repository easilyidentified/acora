import React, { createContext, useEffect, useRef, useState } from 'react';
import { IconAnswer, IconAnswerShort, IconCheck } from './icons.jsx';
import { ANSWER } from '../../shared/terms.mjs';
import { itemMenu, itemMenuValue, itemName, itemType } from '../../shared/plan.mjs';
import { ModelChip } from './ModelMenu.jsx';
import { cn } from 'cn';
import { Tip } from '@/components/Tip';
import { t } from '../../shared/i18n/index.mjs';

// workflow 편집기 공용 조각 (11-29 Track I): 캔버스 노드(Plan.jsx)·화살표(PlanEdge.jsx)·목록 보기(ListView.jsx)가 같이 씀
export const PlanCtx = createContext(null);
// 편집기 공용 모양 (12-14 T8, 시안 components/Flow.jsx): 떠 있는 메뉴 · 메뉴 줄 · 도구 아이콘 단추 · 노드 안 작은 칸
export const MENU_BOX = 'z-float flex min-w-[176px] flex-col rounded-xl bg-raise p-1.5 shadow-pop animate-in fade-in-0 zoom-in-95 snap';
export const MENU_ITEM = 'flex h-9 w-full shrink-0 items-center gap-2.5 rounded-lg px-2.5 text-left text-[14px] text-ink transition-colors hover:bg-hover disabled:pointer-events-none disabled:opacity-40 [&_svg]:shrink-0 [&_svg]:text-sub';
export const MENU_HEAD = 'truncate px-2.5 pt-1 pb-1.5 text-[12px] font-medium text-faint';
export const TOOL = 'grid size-8 shrink-0 place-items-center rounded-lg text-sub transition-colors snap hover:bg-hover hover:text-ink disabled:pointer-events-none disabled:opacity-40 aria-pressed:bg-sel aria-pressed:text-ink';
const CK = 'ml-auto inline-flex text-sub';
// 칸 태그 (v6 U8): 이름·뜻·목록 = shared/plan.mjs 원본. 카드·팝오버 글머리 = 빈칸은 라벨(없으면 태그 이름)
export const tagText = (it) => (itemType(it.type) === 'blank' ? it.label || itemName(it) : itemName(it));
// 태그 고르기 값 → 칸 고침: 'blank?' = 빈칸 + 선택, 'blank' = 빈칸 + 필수, 그 밖 = 종류만 (optional 지움)
export const tagPatch = (v) => (v === 'blank?' ? { type: 'blank', optional: true } : v === 'blank' ? { type: 'blank', optional: false } : { type: v, optional: undefined });
// 태그 메뉴: 원본 목록 그대로 (뜻 = 툴팁), 지금 값에 체크
export function TagMenu({ at, it, onPick, menuRef }) {
  const cur = itemMenuValue(it);
  return (
    <div className={cn(MENU_BOX, 'absolute min-w-[150px]')} role="menu" data-plan-tag-menu ref={menuRef} style={{ left: at.x, top: at.y }}>
      {itemMenu().map((m) => (
        <Tip key={m.value} label={m.desc} side="right"><button type="button" className={MENU_ITEM} role="menuitemradio" aria-checked={cur === m.value} aria-description={m.desc} data-plan-tag-pick={m.value} onClick={() => onPick(m.value)}>
          {m.name}{cur === m.value && <span className={CK}><IconCheck size={12} /></span>}</button></Tip>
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
export const ANS_ICON = { '': IconAnswer, short: IconAnswerShort };
export const ANS_KEYS = Object.keys(ANSWER);
// 노드 모델 (v19 E): 노드가 쓸 값 = 노드 칸 ?? 기본(ai.base = 대화 설정). ai = {groups: modelGroups, base: {engine, model?, effort?}} (Plan.jsx Editor)
export const nodeAi = (node, ai) => {
  const g = node.model ? ai.groups.find((x) => x.models.some((m) => m.id === node.model)) : null, engine = node.model ? g?.id || '' : ai.base.engine;
  return { engine, model: node.model || ai.base.model || ai.groups.find((x) => x.id === engine)?.models[0]?.id || '', effort: node.effort || (node.model ? '' : ai.base.effort) || '', follow: !node.model && !node.effort };
};
// 노드 발의 모델 칩 (노드·목록 보기): 모델 이름 = 엔진 시그니처 색 + 생각 깊이 · 누르면 편집기의 모델 메뉴 (ed.openModel). 보기 전용 = 고른 노드만 표시
const MODEL = 'inline-flex h-6 max-w-[190px] shrink-0 items-center overflow-hidden rounded-sm px-2';
export function NodeModel({ id, node, ed, className }) {
  if (!ed.ai) return null;
  const v = nodeAi(node, ed.ai), chip = <ModelChip groups={ed.ai.groups} engine={v.engine} model={v.model} effort={v.effort} />;
  if (ed.readOnly || !ed.openModel) return v.follow ? null : <span data-k="pl-model ro" className={cn(MODEL, className)} data-plan-model={node.model || ''}>{chip}</span>;
  return <Tip label={t('common.model')}><button type="button" data-k={`pl-model ${v.follow ? 'follow' : ''}`} className={cn(MODEL, 'nodrag transition-colors hover:bg-sel aria-expanded:bg-sel', v.follow && '[&_[data-k~=mm-chip]]:opacity-55 hover:[&_[data-k~=mm-chip]]:opacity-100', className)} data-plan-model={node.model || ''} data-plan-effort={node.effort || ''} aria-haspopup="menu" onClick={(e) => { e.stopPropagation(); ed.openModel(id, e.currentTarget); }}>{chip}</button></Tip>;
}
// 노드 머리 말풍선 (단계만): 늘 보임 · 기본 = 흐리게 · 누르면 그 노드의 답변 형식 메뉴 (ed.openAns, Plan.jsx Editor). 보기 전용이면 표시만
const ANS = 'grid size-6 shrink-0 place-items-center rounded-sm';
//   병렬 묶음 안 단계 (ed.par) = 그냥 고정이라 없음 · 옛 'none' = 짧게로 읽음
export function AnsBubble({ id, node, ed }) {
  if (ed.par?.(id)) return null;
  const v = node.answer === 'none' ? 'short' : node.answer || '', Ic = ANS_ICON[v], tip = t('planShared.answerFormatNamed', { name: ANSWER[v].name });
  if (ed.readOnly || !ed.openAns) return <Tip label={tip}><span data-k={`pl-ans ${v ? 'set' : ''}`} className={cn(ANS, 'cursor-default', v ? 'bg-sel text-ink' : 'text-faint opacity-55')} data-plan-ans={v} aria-label={tip}><Ic size={13} /></span></Tip>;
  return <Tip label={tip}><button type="button" data-k={`ib pl-ans ${v ? 'set' : ''}`} className={cn(ANS, 'nodrag transition-[opacity,background-color] snap hover:bg-hover', v ? 'bg-sel text-ink hover:bg-sel' : 'text-faint opacity-55 hover:opacity-100')} data-plan-ans={v} aria-label={tip} aria-haspopup="menu" onClick={(e) => { e.stopPropagation(); ed.openAns([id], e.currentTarget); }}><Ic size={13} /></button></Tip>;
}
