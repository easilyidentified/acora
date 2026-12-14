import React, { useEffect, useState } from 'react';
import { Link, SquareArrowOutUpRight } from 'lucide-react';
import { api, copyText, openExt } from './awUtil.js';
import { Button } from '@/components/ui/button';
import { ToolBtn } from './ArtTools.jsx';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 바깥 주소(url) 아티팩트 보기 부품 하나 (v8 X4): 대화 옆 창(ArtWindow) · 탭(DashboardTab)이 같이 씀
 * - 규칙 = 옛 DashboardTab 그대로: /api/webcheck가 띄울 수 있다면 iframe, 아니면 '앱 안에서 열 수 없는 페이지' + [기본 브라우저에서 열기]. 확인 중 = 빈 칸
 * - CopyLink = 머리의 링크 복사 아이콘 (옆 창·탭. url 아티팩트의 '복사')
 * 선택자: [data-url-view=wait|frame|blocked] [data-url-out] [data-copy-link]
 */
export default function UrlView({ title, url }) {
  const [embed, setEmbed] = useState(undefined);
  useEffect(() => {
    let off = false; setEmbed(undefined);
    api('GET', `/api/webcheck?url=${encodeURIComponent(url)}`).then((x) => { if (!off) setEmbed(!!x.embeddable); }).catch(() => { if (!off) setEmbed(false); });
    return () => { off = true; };
  }, [url]);
  if (embed) return <iframe title={title} data-k="db-frame" className="block min-h-0 w-full flex-1 border-0 bg-white" data-url-view="frame" src={url} sandbox="allow-scripts allow-same-origin allow-forms allow-popups" />;
  if (embed === undefined) return <div className="min-h-0 flex-1" data-url-view="wait" />;
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3.5" data-url-view="blocked">
      <h3 className="m-0 text-[20px] font-semibold text-ink">{t('urlView.cantOpenTitle')}</h3>
      <Button size="lg" className="h-10 rounded-full px-[18px] text-[14px]" data-url-out onClick={() => openExt(url)}><SquareArrowOutUpRight />{t('common.openInBrowser')}</Button>
    </div>
  );
}

export function CopyLink({ url, flash }) {
  const copy = () => copyText(url).then(() => flash?.(t('urlView.copied'))).catch(() => flash?.(t('urlView.copyFail')));
  return <ToolBtn data-copy-link label={t('urlView.copyLink')} onClick={copy}><Link strokeWidth={1.8} /></ToolBtn>;
}

// 주소 칸 글 (url 줄·머리): 흐린 작은 글
export const HOST = 'shrink-0 text-[12.5px] whitespace-nowrap text-faint';
