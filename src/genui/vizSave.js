// 대화 속 요소 → 아티팩트로 저장 (T5 V6, ai-elements-design-v0 5절). 'ui' 종류 없음 = 보통 HTML 아티팩트 (판 · 메모 · AI 고치기 · 기본 앱에서 보기 그대로)
// - 문서 = 요소 JSON(WidgetCard가 받는 글 그대로) + 앱 내장 /lib/acora-ui.js·css (src/genui/artifact.jsx, vite.config.mjs가 빌드) → 대화와 같은 모양·상호작용
// - 사진(media:)은 문서에 data: 주소로 담음 (아티팩트 iframe은 /api를 못 읽음, shared/blockcsp.mjs artifactCsp)
// - '저장됨' = 아티팩트 목록 하나 (서버 source 칸 {convId, msgId, index}, 따로 두는 표시 없음). 저장·지우기·폴더 바뀜 알림 때 목록을 다시 읽음
import { useState, useSyncExternalStore } from 'react';
import { api, onSse } from '../slots/awUtil.js';
import { getLang, t } from '../../shared/i18n/index.mjs';

const box = { as: '', list: [], subs: new Set(), off: null };
const ping = () => box.subs.forEach((f) => f());
const reload = () => api('GET', `/api/dashboards?as=${encodeURIComponent(box.as)}`).then((x) => { box.list = x.dashboards || []; ping(); }).catch(() => {});
function subscribe(f) {
  box.subs.add(f);
  if (!box.off) { // 첫 구독 = 다시 읽고 알림을 들음 (구독이 없던 사이 바뀐 것도 맞춤)
    box.off = onSse((m) => { if (m.type === 'ARTIFACTS_UPDATED' || (m.type === 'DOMAIN_MUTATED' && m.mutation === 'DASHBOARDS_UPDATED')) reload(); });
    reload();
  }
  return () => { box.subs.delete(f); if (!box.subs.size) { box.off(); box.off = null; } };
}
const noSub = () => () => {};
const same = (s, src) => s && s.convId === src.convId && s.msgId === src.msgId && s.index === src.index;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const dataUrl = (b) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); });
// 아티팩트 문서 한 장. raw = WidgetCard 글 ({type, title?, data}). '<' 막기: 글 안의 </script>가 문서를 깨지 않게
export async function vizHtml(raw, title, state) { // state = 대화에서 고친 값 (아티팩트의 처음 값, 그 뒤는 Acora.data)
  const media = {};
  for (const id of new Set([...raw.matchAll(/media:(m[0-9a-z]{6,20})/g)].map((m) => m[1]))) {
    try { const r = await fetch(`/api/media/${id}`); if (r.ok) media[id] = await dataUrl(await r.blob()); } catch { /* 못 읽은 사진 = 아티팩트에서 설명 글 자리 */ }
  }
  const el = JSON.stringify({ raw, ...(Object.keys(media).length ? { media } : {}), ...(state !== undefined ? { state } : {}) }).replace(/</g, '\\u003c');
  return `<!DOCTYPE html><html lang="${getLang()}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>`
    + `<link rel="stylesheet" href="/lib/acora-ui.css"></head><body><div id="acora-ui"></div><script type="application/json" id="acora-el">${el}</script><script src="/lib/acora-ui.js"></script></body></html>`;
}

// src = {convId, msgId, index} (대화 화면만 줌. 옆 창·보드·아티팩트 안 = null → 저장 없음)
// → null | { saved, err, act(title) }: act = 저장 (이미 있으면 그 아티팩트를 엶 = 결과 카드와 같은 onOpen)
export function useVizSave({ raw, src, agentId, as, onOpen, state }) {
  if (as) box.as = as;
  const list = useSyncExternalStore(src ? subscribe : noSub, () => box.list);
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  if (!src) return null;
  const art = list.find((x) => same(x.source, src));
  const act = async (title) => {
    if (art) { onOpen?.('artifact', art.id, { agentId: art.projectId || undefined }); return; }
    if (busy) return;
    setBusy(true); setErr('');
    try {
      const name = title || t('chatMessage.message.uiElement');
      const r = await api('POST', agentId ? `/api/projects/${encodeURIComponent(agentId)}/dashboards` : '/api/dashboards', { as, kind: 'html', title: name, html: await vizHtml(raw, name, state?.()), source: src });
      box.list = [{ ...r.dashboard, projectId: agentId || null }, ...box.list]; ping(); // 알림을 기다리지 않고 바로 '저장됨'
    } catch (e) { setErr(t('chatMessage.artifactBlock.saveFail', { message: e.message })); }
    setBusy(false);
  };
  return { saved: !!art, err, act };
}
