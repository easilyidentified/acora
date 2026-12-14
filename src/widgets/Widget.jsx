import React, { Suspense, lazy, useState } from 'react';
import { File } from 'lucide-react';
import { appImageSrc, fileName } from './parse.js';
const ChartView = lazy(() => import('../genui/ChartView.jsx')); // recharts는 처음 그릴 때만 불러옴 (옛 chart.js와 같음, 앱 켜는 속도)
import { Tip } from '@/components/Tip';
import { cn } from 'cn';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 옛 ```widget 본문 (옛 대화를 그릴 때). widget = { type, title, data } (parse.js checkWidget 통과본). 상자는 WidgetCard (src/genui/Box.jsx)
 * - chart: recharts (src/genui/ChartView.jsx, AI 요소 Chart와 같은 곳) · table · image(앱 안 파일만). ui는 WidgetCard가 UiBlock으로
 * - 옛 workflow(연결도 Automation 미니 그림)는 2026-11-28 제거
 * - big: 전체 화면 (표는 높이 제한 없이)
 */
const ROW_MAX = 1000;
function TableView({ data, big }) {
  const num = (v) => typeof v === 'number';
  return (
    <div className={cn('overflow-auto rounded-xl bg-tint', !big && 'max-h-[360px]')}>
      <table className="w-full border-collapse text-left text-[13.5px]">
        <thead><tr>{data.columns.map((c, i) => <th key={i} scope="col" className="sticky top-0 h-10 bg-tint px-3.5 text-[12.5px] font-semibold whitespace-nowrap text-sub">{String(c ?? '')}</th>)}</tr></thead>
        <tbody>{data.rows.slice(0, ROW_MAX).map((r, i) => (
          <tr key={i} className="border-t border-line">
            {data.columns.map((_, j) => <td key={j} data-k={num(r[j]) ? 'n' : ''} className={cn('h-10 px-3.5 whitespace-nowrap text-ink', num(r[j]) && 'text-right tabular-nums')}>{r[j] == null ? '' : num(r[j]) ? r[j].toLocaleString() : String(r[j])}</td>)}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

const fileRow = 'inline-flex h-8 max-w-full items-center gap-1.5 rounded-lg bg-tint px-2.5 text-[13px]';
function ImageView({ src, as, big }) {
  const url = appImageSrc(src, as);
  const [bad, setBad] = useState(false);
  if (!url) return <Tip label={t('widget.blockedTip')}><div className={cn(fileRow, 'text-sub')} data-widget-blocked><File className="size-3.5 shrink-0" /><span className="truncate">{fileName(src)}</span></div></Tip>;
  if (bad) return <Tip label={fileName(src)}><div className={cn(fileRow, 'text-err')} data-widget-missing><File className="size-3.5 shrink-0" /><span className="truncate">{t('widget.imageFail')}</span></div></Tip>;
  return <div className="flex justify-center"><img src={url} alt={fileName(src)} referrerPolicy="same-origin" onError={() => setBad(true)} className={cn('block max-w-full rounded-lg object-contain', !big && 'max-h-[420px]')} /></div>;
}

export default function WidgetView({ widget, as, big = false }) {
  const { type, data } = widget;
  return (
    <div className="min-w-0" data-widget-body={type}>
      {type === 'chart' ? <Suspense fallback={<div className={big ? 'h-[420px]' : 'h-[240px]'} />}><ChartView data={data} big={big} /></Suspense>
        : type === 'table' ? <TableView data={data} big={big} />
          : <ImageView src={data.src} as={as} big={big} />}
    </div>
  );
}
