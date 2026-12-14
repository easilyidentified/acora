import React, { useState } from 'react';
import { IconCheck, IconChevron, IconReturn } from './icons.jsx';
import { EFFORT_NAME, modelName } from './engines.js';
import { cn } from 'cn';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 모델 메뉴 (v19 E, Claude 앱 방식 · 시안 docs/mockups/wf-node-v1 Picker) — workflow 노드용 (입력칸은 12-14 C1부터 Composer RunMenu)
 *   맨 위 = 지금 모델 · 생각 깊이 ▸ · 다른 모델 ▸ (엔진마다 묶음, 엔진은 모델에 딸림) · 노드만 '대화 설정 따름'
 *   groups = modelGroups(E, 첫 엔진) [{id, label, short, color {text, dot}, models [{id, name, desc, efforts}]}] (목록·색 = 엔진 정의, GET /api/engines)
 *   cur = {engine, model, effort} 지금 쓰는 값 · onModel(engine, model) · onEffort(effort)
 *   follow = null | {on, pick()} (노드: 대화 설정 따름) · err = 목록을 못 받은 이유 한 줄
 * 선택자: [data-model-menu] [data-mm-cur] [data-mm-effort-row] [data-mm-more] [data-mm-sub=effort|models] [data-mm-effort] [data-mm-model][data-mm-engine] [data-mm-follow]
 * down = 옆 목록을 아래로 펼침 · right = 옆 목록을 오른쪽에 (왼쪽 끝 가까이 연 메뉴: workflow 노드 모델)
 */
// 모양: 폭 300 · 옆 메뉴 220 · 모서리 12/8
const BOX = 'flex flex-col gap-px rounded-xl border border-edge bg-tint p-1.5 shadow-[0_12px_32px_rgba(0,0,0,.45)]';
const HR = 'my-1 h-px border-0 bg-edge';
const IT = 'flex h-[34px] w-full shrink-0 cursor-pointer items-center gap-2.5 rounded-md border-0 bg-transparent px-2.5 text-left text-ink hover:bg-hover [&_b]:font-medium';
const CK = <span className="ml-auto inline-flex text-[#84adff]"><IconCheck size={15} /></span>;
export const ModelChip = ({ groups, engine, model, effort, small = false, ...rest }) => {
  const g = groups.find((x) => x.id === engine), m = g?.models.find((x) => x.id === model);
  return <span data-k="mm-chip" className={cn('inline-flex items-center gap-[5px] text-[12px] whitespace-nowrap', small && 'gap-1 text-[11px]')} {...rest}><span className="font-medium text-ink" data-mm-chip-model style={g?.color?.text ? { color: g.color.text } : undefined}>{m ? modelName(m) : model || g?.short || ''}</span>{effort && <span className="text-ink-2" data-mm-chip-effort>{EFFORT_NAME[effort] || effort}</span>}</span>;
};
export default function ModelMenu({ groups, cur, onModel, onEffort, follow = null, err = '', boxRef, down = false, right = false, style, ...rest }) {
  const [sub, setSub] = useState(null);
  const g = groups.find((x) => x.id === cur.engine), m = g?.models.find((x) => x.id === cur.model) || (cur.model ? { id: cur.model, name: cur.model, desc: '', efforts: g?.models[0]?.efforts || [] } : null);
  const efforts = m?.efforts || [];
  const SUB = cn(BOX, 'absolute right-[calc(100%+4px)] -bottom-px max-h-[360px] w-[220px] overflow-auto', down && 'top-[-1px] bottom-auto', right && 'right-auto left-[calc(100%+4px)]');
  const dot = (x) => <i className="size-1.5 flex-none rounded-full bg-faint" style={x?.color?.dot ? { background: x.color.dot } : undefined} aria-hidden="true" />;
  const row = (k, label, value) => (
    <button type="button" data-k={`${sub === k ? 'on' : ''}`} className={cn(IT, 'h-9 aria-expanded:bg-hover')} role="menuitem" aria-haspopup="menu" aria-expanded={sub === k} {...{ [k === 'effort' ? 'data-mm-effort-row' : 'data-mm-more']: '' }} onClick={() => setSub(sub === k ? null : k)}>
      <span className="flex-1">{label}</span>{value && <em className="text-[13px] text-ink-2 not-italic">{value}</em>}<IconChevron size={12} className="flex-none text-sub" />
    </button>
  );
  return (
    <div className={cn(BOX, 'absolute z-40 w-[300px] text-left text-[14px] text-ink')} role="menu" data-model-menu ref={boxRef} style={style} {...rest}>
      {m && <div className="flex min-h-11 items-center gap-2.5 px-2.5 py-1" data-mm-cur={m.id}>{dot(g)}<span className="flex min-w-0 flex-1 flex-col gap-px"><b className="font-medium">{modelName(m)}</b>{m.desc && modelName(m) !== m.desc && <small className="text-[12px] text-ink-2">{m.desc}</small>}</span>{CK}</div>}
      {err && <div className="px-2.5 py-1 text-[12px] text-err" data-cmp-engine-err>{err}</div>}
      {efforts.length > 0 && <><hr className={HR} />{row('effort', t('composer.thinkingDepth'), EFFORT_NAME[cur.effort] || '')}</>}
      <hr className={HR} />
      {row('models', t('modelMenu.more'))}
      {sub === 'effort' && (
        <div className={SUB} role="menu" data-mm-sub="effort">
          {efforts.map((e) => <button type="button" key={e} role="menuitemradio" className={IT} aria-checked={cur.effort === e} data-mm-effort={e} onClick={() => onEffort(e)}><b>{EFFORT_NAME[e] || e}</b>{cur.effort === e && CK}</button>)}
        </div>
      )}
      {sub === 'models' && (
        <div className={SUB} role="menu" data-mm-sub="models">
          {groups.map((x, i) => (
            <React.Fragment key={x.id}>
              {i > 0 && <><hr className={HR} /><div data-k="mm-h" className="px-2.5 pt-1 pb-0.5 text-[11px] text-sub">{x.short}</div></>}
              {x.models.map((y) => { const on = x.id === cur.engine && y.id === cur.model; return (
                <button type="button" key={y.id} role="menuitemradio" className={IT} aria-checked={on} data-mm-model={y.id} data-mm-engine={x.id} title={y.desc || undefined} onClick={() => onModel(x.id, y.id)}>{dot(x)}<b>{modelName(y)}</b>{on && CK}</button>
              ); })}
            </React.Fragment>
          ))}
          {follow && <><hr className={HR} /><button type="button" role="menuitemradio" className={IT} aria-checked={follow.on} data-mm-follow onClick={follow.pick}><IconReturn size={14} /><b>{t('modelMenu.follow')}</b>{follow.on && CK}</button></>}
        </div>
      )}
    </div>
  );
}
