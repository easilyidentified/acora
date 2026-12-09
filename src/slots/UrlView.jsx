import React, { useEffect, useState } from 'react';
import { api, copyText, openExt } from './awUtil.js';
import { IconLink, IconOpen } from './icons.jsx';
import './artifactView.css';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 바깥 주소(url) 아티팩트 보기 부품 하나 (v8 X4): 대화 옆 창(ArtWindow) · 탭(DashboardTab)이 같이 씀
 * - 규칙 = 옛 DashboardTab 그대로: /api/webcheck가 띄울 수 있다면 iframe, 아니면 '앱 안에서 열 수 없는 페이지' + [기본 브라우저에서 열기]. 확인 중 = 빈 칸
 * - CopyLink = 머리의 링크 복사 아이콘 (옆 창·탭)
 * 선택자: [data-url-view=wait|frame|blocked] [data-url-out] [data-copy-link]
 */
export default function UrlView({ title, url }) {
  const [embed, setEmbed] = useState(undefined);
  useEffect(() => {
    let off = false; setEmbed(undefined);
    api('GET', `/api/webcheck?url=${encodeURIComponent(url)}`).then((x) => { if (!off) setEmbed(!!x.embeddable); }).catch(() => { if (!off) setEmbed(false); });
    return () => { off = true; };
  }, [url]);
  if (embed) return <iframe title={title} className="db-frame" data-url-view="frame" src={url} sandbox="allow-scripts allow-same-origin allow-forms allow-popups" />;
  if (embed === undefined) return <div className="uv-na" data-url-view="wait" />;
  return (
    <div className="uv-na" data-url-view="blocked">
      <h3>{t('urlView.cantOpenTitle')}</h3>
      <button className="aw-btn pri" data-url-out onClick={() => openExt(url)}><IconOpen size={15} />{t('common.openInBrowser')}</button>
    </div>
  );
}

export function CopyLink({ url, flash }) {
  const copy = () => copyText(url).then(() => flash?.(t('urlView.copied'))).catch(() => flash?.(t('urlView.copyFail')));
  return <button className="ib db-ib" data-copy-link title={t('urlView.copyLink')} aria-label={t('urlView.copyLink')} onClick={copy}><IconLink size={15} /></button>;
}
