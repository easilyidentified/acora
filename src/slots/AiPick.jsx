import React from 'react';
import { useEngines, engineLabel, engineErr, EFFORT_NAME } from './engines.js';
import { t } from '../../shared/i18n/index.mjs';

// 고르기 칸 하나 (OS 고르기 창 그대로, 모양만 시안 v3)
const SEL = 'h-9 w-auto min-w-[150px] shrink-0 cursor-pointer rounded-lg bg-tint pr-2 pl-3 text-[13.5px] text-ink outline-none transition-colors snap hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring';



/**
 * 기본 엔진 · 모델 · 생각 깊이 고르기 (P4: agent 설정 · 설정 'AI 엔진'의 엔진 줄). 목록은 엔진에서 (GET /api/engines)
 *   value = {engine, model?, effort?} | null · onPick(같은 모양 | null). 엔진을 바꾸면 모델·생각 깊이는 비움
 *   follow = 엔진 칸의 '따름' 글 (null을 고를 수 있음, 예 agent '앱 기본값')
 *   engine = 엔진이 정해진 자리 (설정 'AI 엔진'의 엔진 줄, v19 B1): 엔진 칸 없이 그 엔진의 모델·생각 깊이만
 * 선택자: [data-ai-pick] [data-ai-engine] [data-ai-model] [data-ai-effort]
 */
export default function AiPick({ value, onPick, follow = '', engine = '', withEffort = true, label }) {
  const E = useEngines(), { engines } = E;
  const list = (engines || []).filter((e) => e.installed || e.id === value?.engine);
  const eng = engine || value?.engine || '';
  const models = list.find((e) => e.id === eng)?.models || [];
  const efforts = (models.find((m) => m.id === value?.model) || models[0])?.efforts || [];
  const set = (patch) => ({ engine: eng, ...(value?.model ? { model: value.model } : {}), ...(value?.effort ? { effort: value.effort } : {}), ...patch });
  const clean = (v) => Object.fromEntries(Object.entries(v || {}).filter(([, x]) => x)); // 빈 칸 = 엔진 기본
  return (
    <div className="flex flex-wrap items-center gap-2" data-ai-pick aria-label={label}>
      {!engine && <select className={SEL} data-ai-engine value={eng} title={t('aiPick.engine')} aria-label={t('aiPick.engine')}
        onChange={(e) => onPick(e.target.value ? { engine: e.target.value } : null)}>
        {follow && <option value="">{follow}</option>}
        {eng && !list.some((e) => e.id === eng) && <option value={eng}>{engineLabel(engines, eng)}</option>}
        {list.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
      </select>}
      {eng && <select className={SEL} data-ai-model value={value?.model || ''} title={t('common.model')} aria-label={t('common.model')}
        onChange={(e) => onPick(clean(set({ model: e.target.value, effort: '' })))}>
        <option value="">{t('aiPick.defaultModel')}</option>
        {models.filter((m) => m.id !== 'default').map((m) => <option key={m.id} value={m.id} title={m.desc}>{m.label}</option>)}
        {value?.model && !models.some((m) => m.id === value.model) && <option value={value.model}>{value.model}</option>}
      </select>}
      {eng && withEffort && efforts.length > 0 && <select className={SEL} data-ai-effort value={value?.effort || ''} title={t('aiPick.effort')} aria-label={t('aiPick.effort')}
        onChange={(e) => onPick(clean(set({ effort: e.target.value })))}>
        <option value="">{t('aiPick.defaultEffort')}</option>
        {efforts.map((x) => <option key={x} value={x}>{EFFORT_NAME[x] || x}</option>)}
      </select>}
      {engineErr(E, eng) && <span data-k="am-err" className="text-[12.5px] text-err" data-ai-err>{engineErr(E, eng)}</span>}
    </div>
  );
}
