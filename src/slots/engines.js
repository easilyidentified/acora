// 엔진 목록 · 엔진별 입력칸 정보 · 앱 기본값 (앱 전체 한 번씩 받아 나눠 씀, P4)
//   GET /api/engines → engines [{id, label, installed, models:[{id, label, desc, efforts}]}] · def = 아무것도 안 골랐을 때 서버가 쓰는 엔진 id (pickEngine)
//   GET /api/engines/<id>/info → info[id] {models:[{value,name,desc,efforts}], commands, usage, plan, defaults}
//   GET /api/settings/ai → ai {ai: 앱 기본값 {engine, model?, effort?}, engineOpts: 엔진 켜기 칸 {<엔진>: {<칸>: true}}, limitResume: 한도 풀렸을 때 'auto'|'stop'} (공통 AI도 이 엔진을 따름) · SSE SETTINGS_UPDATED {ai, engineOpts, limitResume}
//   SSE ENGINE_USAGE {engine, usage} = 서버의 '마지막 사용량'이 바뀜 (뒤에서 새로 물은 값·대화 중 한도 알림, 12-02 R2) → info[engine].usage 그 자리 갱신
// 시험 고리 (진짜 엔진 없이): 'acora:test-engines' (engines 목록) · 'acora:test-engine-info' ({engine?, ...info})
import { useEffect, useState } from 'react';
import { api, testMode } from './awUtil.js';
import { t } from '../../shared/i18n/index.mjs';

const st = { engines: null, def: null, info: {}, ai: null };
const subs = new Set();
const emit = () => { const v = { ...st }; subs.forEach((f) => f(v)); };
let engP = null, aiP = null;
const infoP = {};

export const loadEngines = (fresh = false) => {
  if (!fresh && engP) return engP;
  engP = api('GET', '/api/engines').then((d) => { if (d?.ok) { st.engines = d.engines || []; st.def = d.default || null; emit(); } }).catch(() => {});
  return engP;
};
export const loadInfo = (id, fresh = false) => {
  if (!id || (!fresh && infoP[id])) return infoP[id];
  infoP[id] = api('GET', `/api/engines/${encodeURIComponent(id)}/info${fresh ? '?fresh=1' : ''}`).then((d) => { if (d?.ok) { st.info = { ...st.info, [id]: d }; emit(); } }).catch(() => {});
  return infoP[id];
};
export const loadAi = (fresh = false) => {
  if (!fresh && aiP) return aiP;
  aiP = api('GET', '/api/settings/ai').then((d) => { if (d?.ok) setAiLocal(d); }).catch(() => {});
  return aiP;
};
export const setAiLocal = (d) => { st.ai = { ai: d.ai || null, engineOpts: d.engineOpts || st.ai?.engineOpts || {}, limitResume: d.limitResume || st.ai?.limitResume || 'auto' }; emit(); };
const setUsage = (id, usage) => { st.info = { ...st.info, [id]: { ...st.info[id], usage } }; emit(); };

if (typeof window !== 'undefined') {
  window.addEventListener('acora:test-engines', (e) => { st.engines = e.detail || []; emit(); });
  window.addEventListener('acora:test-engine-info', (e) => { const { engine = 'claude', ...info } = e.detail || {}; st.info = { ...st.info, [engine]: info }; emit(); });
  window.addEventListener('mmp:sse', (e) => { const x = e.detail || {}; if (x.type === 'SETTINGS_UPDATED' && 'ai' in x) setAiLocal(x); if (x.type === 'ENGINE_USAGE' && typeof x.engine === 'string') setUsage(x.engine, x.usage || null); });
}

// 한도 풀렸을 때 (v5 S3) 값 = [값, 글, 툴팁]: 설정 'AI 엔진' 전체 기본 · 대화 ⋮ 대화 값이 같이 씀
export const LIMIT_OPTS = [['auto', t('engines.limit.auto'), t('engines.limit.autoDesc')], ['stop', t('engines.limit.stop'), t('engines.limit.stopDesc')]];
// engine = 입력칸 정보가 필요한 엔진 id (없으면 목록만)
export function useEngines(engine = null) {
  const [v, setV] = useState(() => ({ ...st }));
  useEffect(() => { subs.add(setV); loadAi(); if (!testMode()) loadEngines(); return () => { subs.delete(setV); }; }, []);
  useEffect(() => { if (engine && !testMode()) loadInfo(engine); }, [engine]);
  return v;
}
// 목록을 아직 못 받았을 때(시험 포함)만 뒤 글자: 엔진이 안 적힌 옛 데이터 = claude
export const engineLabel = (list, id) => (list || []).find((e) => e.id === id)?.label || (id === 'claude' ? 'Claude Code' : id);
