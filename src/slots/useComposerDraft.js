import { useEffect, useRef, useState } from 'react';
import { api } from './awUtil.js';

/**
 * 입력 임시 저장 (v9 J → v19 A7): 입력 중인 글 + 붙인 조각이 페이지를 떠났다 와도·앱을 다시 켜도 남음
 * - 원본 = 서버 한 곳 (state.json 사람별 drafts, server/agents/drafts.mjs). 여기는 읽고(GET) 쓰기(PUT)만
 * - 열쇠 = 입력칸 정체 (Composer가 정함: 대화 id · 시작 입력칸 'start'·'start:<agent id>' · 곁 입력칸은 앞에 'btw:')
 * - 열쇠가 정해질 때 저장된 것을 넣음 (칸이 비어 있을 때만) · 글·조각이 바뀌면 잠깐 모아 저장 · 둘 다 비면 서버가 기록을 지움 (보내면 부르는 쪽이 비움 → 지워짐)
 * - 돌려줌 = [지금 글·조각이 서버 기록과 같은지, 보낸 뒤 부를 forget] (사진 미리보기 주소는 기록에 든 경로만 내어 주므로, 같아진 뒤에 그림)
 * - 옛 값 (이 PC localStorage 'acora.drafts' {열쇠: 글}) = 처음 한 번 서버로 옮기고 지움
 */
const OLD_KEY = 'acora.drafts', WAIT = 300;
const url = (key) => `/api/drafts/${encodeURIComponent(key)}`;
let moved = null; // 옛 값 옮기기 = 한 번 (약속 하나)
const moveOld = (ME) => (moved ||= (async () => {
  let old = null; try { old = JSON.parse(localStorage.getItem(OLD_KEY) || 'null'); } catch { /* 깨진 값 = 버림 */ }
  if (!old || typeof old !== 'object') return;
  for (const [k, v] of Object.entries(old)) if (typeof v === 'string' && v) await api('PUT', url(k), { as: ME, text: v, parts: [] }).catch(() => {});
  try { localStorage.removeItem(OLD_KEY); } catch { /* 못 지움 */ }
})());

export function useComposerDraft(key, ME, text, setText, parts, setParts, hold = false) { // hold = 보내는 중: 저장을 쉼 (부르는 쪽이 글을 먼저 비우므로, 서버가 기록을 거둔 뒤에 옛 조각이 다시 저장되지 않게)
  const body = JSON.stringify({ text, parts });
  const cur = useRef({}); cur.current = { text, parts };
  const at = useRef({ key: null, saved: '' }); // 읽기가 끝난 열쇠 · 서버에 있는 값
  const last = useRef(null); // 읽기가 끝난 열쇠의 가장 새 값 (떠날 때 바로 저장할 것)
  const [, setTick] = useState(0); // 읽기·쓰기가 끝나면 다시 그림 (돌려주는 값이 바뀜)
  const put = (x) => api('PUT', url(x.key), { as: x.ME, text: x.text, parts: x.parts }).then(() => { if (at.current.key === x.key) { at.current.saved = x.body; setTick((n) => n + 1); } }).catch(() => {});
  useEffect(() => { // 읽기: 열쇠가 정해질 때 한 번
    at.current = { key: null, saved: '' }; last.current = null;
    if (!key) return undefined;
    let on = true;
    (async () => {
      await moveOld(ME);
      const d = (await api('GET', `${url(key)}?as=${encodeURIComponent(ME)}`).catch(() => null))?.draft || null;
      if (!on) return;
      const have = { text: d?.text || '', parts: d?.parts || [] }, c = cur.current;
      if (d && !c.text && !c.parts.length) { if (have.text) setText(have.text); if (have.parts.length) setParts(have.parts); }
      at.current = { key, saved: JSON.stringify(have) }; setTick((n) => n + 1);
    })();
    return () => { on = false; const l = last.current; if (l && l.key === key && at.current.key === key && at.current.saved !== l.body) put(l); }; // 떠날 때(열쇠 바뀜·화면 닫힘) 모으던 것 바로 저장
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const loaded = !!key && at.current.key === key;
  useEffect(() => { // 쓰기: 바뀌면 잠깐 모아서
    if (!loaded || hold) return undefined;
    const x = { key, ME, text, parts, body }; last.current = x;
    if (at.current.saved === body) return undefined;
    const tm = setTimeout(() => put(x), WAIT);
    return () => clearTimeout(tm);
  }, [key, body, loaded, hold]); // eslint-disable-line react-hooks/exhaustive-deps
  // 보내기 시작: 모으던 것을 버림 → 보내는 동안 입력칸이 닫혀도(시작 입력칸 → 새 대화) 옛 글·조각을 다시 저장하지 않음. 실패하면 hold가 풀리며 다시 저장됨
  const forget = () => { last.current = null; };
  return [loaded && at.current.saved === body, forget];
}
