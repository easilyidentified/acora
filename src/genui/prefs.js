// 생성형 UI 설정 (시각화 정도·사진 포함) 화면 쪽 저장소: GET /api/settings/ui 한 번 + SSE SETTINGS_UPDATED {ui}로 갱신
import { useEffect, useState } from 'react';

let prefs = { viz: 'normal', photos: true }, loaded = false;
const subs = new Set();
const set = (p) => { prefs = { viz: ['off', 'normal', 'more'].includes(p?.viz) ? p.viz : 'normal', photos: p?.photos !== false }; for (const f of subs) f(prefs); };
function load() {
  if (loaded) return; loaded = true;
  fetch('/api/settings/ui').then((r) => r.json()).then((d) => { if (d?.ok) set(d); }).catch(() => {});
  window.addEventListener('mmp:sse', (ev) => { const m = ev.detail || {}; if (m.type === 'SETTINGS_UPDATED' && m.ui) set(m.ui); });
}
export const getUiPrefs = () => prefs;
export const setUiPrefsLocal = set; // 설정 화면이 저장한 직후 바로 반영
export function useUiPrefs() {
  const [p, setP] = useState(prefs);
  useEffect(() => { load(); subs.add(setP); setP(prefs); return () => { subs.delete(setP); }; }, []);
  return p;
}
