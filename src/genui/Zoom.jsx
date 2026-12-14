// 사진 크게 보기 (생성형 UI 규격 5절 5번): 화면 위 겹침 창 + 출처(/api/media/<번호>/info, AI가 받은 사진만 · workflow 소개 그림은 출처 없음). 누르면 닫힘, Esc도
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { t } from '../../shared/i18n/index.mjs';

export function useZoom() {
  const [z, setZ] = useState(null); // {src, alt, page}
  const open = (src, alt = '') => {
    setZ({ src, alt });
    if (src.startsWith('/api/media/')) fetch(`${src}/info`).then((r) => r.json()).then((d) => setZ((x) => (x && x.src === src ? { ...x, page: d.page || d.src } : x))).catch(() => {});
  };
  useEffect(() => {
    if (!z) return undefined;
    const k = (e) => { if (e.key === 'Escape') setZ(null); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [z]);
  const view = z && createPortal( // 화면 단위 창 = body에 그림: 대화 글 크기(.aw-msgs zoom) 밖 (v14 2절, vw·vh가 배율만큼 커져 화면을 넘지 않게)
    <span className="gu-zoom" role="dialog" aria-label={z.alt || t('zoom.photo')} data-img-zoom onClick={() => setZ(null)}>
      <img src={z.src} alt={z.alt} />
      {z.page ? <span data-k="gu-zoom-src" className="gu-zoom-src">{t('zoom.source')}<a href={z.page} target="_blank" rel="noreferrer noopener" onClick={(e) => e.stopPropagation()}>{z.page}</a></span> : null}
    </span>,
    document.body,
  );
  return [open, view];
}
