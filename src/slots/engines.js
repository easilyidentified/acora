// 엔진 목록 · 엔진별 입력칸 정보 · 앱 기본값 (앱 전체 한 번씩 받아 나눠 씀, P4)
//   GET /api/engines → engines [{id, label, installed, models:[{id, label, desc, efforts}]}]
//   GET /api/engines/<id>/info → info[id] {models:[{value,name,desc,efforts}], commands, usage, plan, defaults}
//   GET /api/settings/ai → ai {aiOrder: 엔진 순서 [{engine, model?, effort?}] (맨 위 = 기본, 줄마다 그 엔진의 기본 모델·생각 깊이, v19 B1), engineOpts: 엔진 켜기 칸 {<엔진>: {<칸>: true}}, limitResume: 한도 풀렸을 때 'auto'|'stop'} (공통 AI도 이 순서를 따름) · SSE SETTINGS_UPDATED {aiOrder, engineOpts, limitResume}
//   SSE ENGINE_USAGE {engine, usage} = 서버의 '마지막 사용량'이 바뀜 (뒤에서 새로 물은 값·대화 중 한도 알림, 12-02 R2) → info[engine].usage 그 자리 갱신
// 시험 고리 (진짜 엔진 없이): 'acora:test-engines' (engines 목록) · 'acora:test-engine-info' ({engine?, ...info})
import { useEffect, useState } from 'react';
import { api, testMode } from './awUtil.js';
import { t } from '../../shared/i18n/index.mjs';

const st = { engines: null, info: {}, ai: null, err: '', infoErr: {} }; // err = 엔진 목록을 못 받은 이유 · infoErr[id] = 입력칸 정보를 못 받은 이유 (v19 U5: 빈 목록으로 숨기지 않음, 다음에 다시 받음)
const subs = new Set();
const emit = () => { const v = { ...st }; subs.forEach((f) => f(v)); };
let engP = null, aiP = null;
const infoP = {};

export const loadEngines = (fresh = false) => {
  if (!fresh && engP) return engP;
  engP = api('GET', '/api/engines').then((d) => { if (d?.ok) { st.engines = d.engines || []; st.err = ''; emit(); } }).catch((e) => { st.err = e.message; engP = null; emit(); });
  return engP;
};
export const loadInfo = (id, fresh = false) => {
  if (!id || (!fresh && infoP[id])) return infoP[id];
  infoP[id] = api('GET', `/api/engines/${encodeURIComponent(id)}/info${fresh ? '?fresh=1' : ''}`).then((d) => { if (d?.ok) { st.info = { ...st.info, [id]: d }; st.infoErr = { ...st.infoErr, [id]: '' }; } else { st.infoErr = { ...st.infoErr, [id]: d?.error || '' }; delete infoP[id]; } emit(); }).catch((e) => { st.infoErr = { ...st.infoErr, [id]: e.message }; delete infoP[id]; emit(); });
  return infoP[id];
};
export const loadAi = (fresh = false) => {
  if (!fresh && aiP) return aiP;
  aiP = api('GET', '/api/settings/ai').then((d) => { if (d?.ok) setAiLocal(d); }).catch(() => {});
  return aiP;
};
export const setAiLocal = (d) => { st.ai = { aiOrder: d.aiOrder || st.ai?.aiOrder || [], engineOpts: d.engineOpts || st.ai?.engineOpts || {}, limitResume: d.limitResume || st.ai?.limitResume || 'auto' }; emit(); };
const setUsage = (id, usage) => { st.info = { ...st.info, [id]: { ...st.info[id], usage } }; emit(); };

if (typeof window !== 'undefined') {
  window.addEventListener('acora:test-engines', (e) => { st.engines = e.detail || []; emit(); });
  window.addEventListener('acora:test-engines-err', (e) => { st.err = e.detail || ''; emit(); });
  window.addEventListener('acora:test-engine-info', (e) => { const { engine = 'claude', ...info } = e.detail || {}; st.info = { ...st.info, [engine]: info }; emit(); });
  window.addEventListener('mmp:sse', (e) => { const x = e.detail || {}; if (x.type === 'SETTINGS_UPDATED' && 'aiOrder' in x) setAiLocal(x); if (x.type === 'ENGINE_USAGE' && typeof x.engine === 'string') setUsage(x.engine, x.usage || null); });
}

// 한도 풀렸을 때 (v5 S3) 값 = [값, 글, 툴팁]: 설정 'AI 엔진' 전체 기본 · 대화 ⋮ 대화 값이 같이 씀
export const LIMIT_OPTS = [['auto', t('engines.limit.auto'), t('engines.limit.autoDesc')], ['stop', t('engines.limit.stop'), t('engines.limit.stopDesc')]];
// 생각 깊이 이름 (입력칸·노드·설정이 같이 씀)
export const EFFORT_NAME = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max', minimal: 'Minimal' };
// 모델 이름: Claude의 'default' = 설명의 진짜 모델 이름 (예 'Opus 5.5')
export const modelName = (m) => (m.id === 'default' ? (String(m.desc || '').split('·')[0].trim() || m.name) : m.name);
// 모델 메뉴·모델 칩의 목록 (v19 E): 설치된 엔진마다 [{id, label, short, color, models [{id, name, desc, efforts}]}] · first = 맨 위에 둘 엔진 (그 대화의 엔진)
//   모델 = 그 엔진의 입력칸 정보(info)가 있으면 그것, 없으면 엔진 목록의 것 (같은 원본: 엔진이 주는 목록)
export const modelGroups = (E, first = '') => {
  const list = (E.engines || []).filter((e) => e.installed);
  if (first && !list.some((e) => e.id === first)) list.unshift({ id: first, label: engineLabel(E.engines, first), models: [] });
  return list.map((e) => ({ id: e.id, label: e.label, short: e.short || e.label, color: e.color || null,
    models: E.info?.[e.id]?.models?.length ? E.info[e.id].models.map((m) => ({ id: m.value, name: m.name, desc: m.desc || '', efforts: m.efforts || [] })) : (e.models || []).map((m) => ({ id: m.id, name: m.label, desc: m.desc || '', efforts: m.efforts || [] })) }))
    .sort((a, b) => (b.id === first) - (a.id === first));
};
// engine = 입력칸 정보가 필요한 엔진 id (없으면 목록만)
export function useEngines(engine = null) {
  const [v, setV] = useState(() => ({ ...st }));
  useEffect(() => { subs.add(setV); loadAi(); if (!testMode()) loadEngines(); return () => { subs.delete(setV); }; }, []);
  useEffect(() => { if (engine && !testMode()) loadInfo(engine); }, [engine]);
  return v;
}
// 목록을 아직 못 받았을 때(시험 포함)만 뒤 글자: 엔진이 안 적힌 옛 데이터 = claude
// 그 엔진의 목록·정보를 못 받은 이유 한 줄 (없으면 '')
export const engineErr = (E, id) => E.err || (E.engines || []).find((e) => e.id === id)?.error || E.infoErr?.[id] || '';
export const engineLabel = (list, id) => (list || []).find((e) => e.id === id)?.label || (id === 'claude' ? 'Claude Code' : id);
