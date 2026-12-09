import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
const UiBlock = lazy(() => import('../genui/UiBlock.jsx')); // H1: 채팅의 생성형 UI (처음 쓸 때만 불러옴)
import './widgets.css';
import { appImageSrc, fileName } from './parse.js';
import { useAppTheme } from './theme.js';
import { IconChart, IconFile, IconTable } from '../slots/icons.jsx';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 위젯 본문 (채팅). widget = { type, title, data } (parse.js checkWidget 통과본)
 * - chart: 앱에 묶인 Chart.js (iframe 아님, 처음 그릴 때 따로 읽음) · table · image(앱 안 파일만) · ui(생성형 UI)
 * - 옛 workflow(연결도 Automation 미니 그림)는 2026-11-28 제거
 * - fill: 부모 높이를 채움 (채팅은 고정 높이)
 */
export const WIDGET_META = { chart: [t('widget.meta.chart'), IconChart], table: [t('widget.meta.table'), IconTable], image: [t('widget.meta.image'), IconFile], ui: [t('widget.meta.ui'), IconTable] };

function ChartView({ data }) {
  const ref = useRef();
  const [err, setErr] = useState('');
  const theme = useAppTheme(); // 테마가 바뀌면 CSS 변수 색으로 다시 그림
  useEffect(() => {
    let chart = null, dead = false;
    import('chart.js/auto').then(({ default: Chart }) => {
      if (dead || !ref.current) return;
      const css = getComputedStyle(document.documentElement), v = (n) => css.getPropertyValue(n).trim();
      const pal = [v('--down'), v('--ok'), v('--warn'), v('--err'), '#a48afb', v('--muted')];
      const pie = data.kind === 'pie', muted = v('--muted'), grid = v('--border');
      Chart.defaults.font.family = v('--font');
      const series = pie ? data.series.slice(0, 1) : data.series; // 원그래프는 첫 계열만
      chart = new Chart(ref.current, {
        type: data.kind,
        data: { labels: data.labels, datasets: series.map((s, i) => ({ label: String(s.name ?? ''), data: s.values,
          backgroundColor: pie ? data.labels.map((_, j) => pal[j % pal.length]) : pal[i % pal.length],
          borderColor: pie ? v('--surface') : pal[i % pal.length], borderWidth: pie ? 1 : 2, tension: 0.3, pointRadius: 2, borderRadius: data.kind === 'bar' ? 4 : 0 })) },
        options: { responsive: true, maintainAspectRatio: false, animation: false,
          plugins: { legend: { display: pie || series.length > 1, labels: { color: muted, boxWidth: 10, boxHeight: 10 } } },
          scales: pie ? {} : { x: { ticks: { color: muted }, grid: { color: grid } }, y: { ticks: { color: muted }, grid: { color: grid }, beginAtZero: data.kind === 'bar' } } },
      });
      ref.current.dataset.drawn = '1';
    }).catch(() => { if (!dead) setErr(t('widget.chartFail')); });
    return () => { dead = true; chart?.destroy(); };
  }, [data, theme]);
  return err ? <div className="wg-note wg-err">{err}</div> : <div className="wg-chart"><canvas ref={ref} /></div>;
}

const ROW_MAX = 1000;
function TableView({ data }) {
  const num = (v) => typeof v === 'number';
  return (
    <div className="wg-table">
      <table>
        <thead><tr>{data.columns.map((c, i) => <th key={i}>{String(c ?? '')}</th>)}</tr></thead>
        <tbody>{data.rows.slice(0, ROW_MAX).map((r, i) => <tr key={i}>{data.columns.map((_, j) => <td key={j} className={num(r[j]) ? 'n' : ''}>{r[j] == null ? '' : num(r[j]) ? r[j].toLocaleString() : String(r[j])}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function ImageView({ src, as }) {
  const url = appImageSrc(src, as);
  const [bad, setBad] = useState(false);
  if (!url) return <div className="wg-file" data-widget-blocked title={t('widget.blockedTip')}><IconFile size={14} /><span>{fileName(src)}</span></div>;
  if (bad) return <div className="wg-file wg-err" data-widget-missing title={fileName(src)}><IconFile size={14} /><span>{t('widget.imageFail')}</span></div>;
  return <div className="wg-image"><img src={url} alt={fileName(src)} referrerPolicy="same-origin" onError={() => setBad(true)} /></div>;
}

export default function WidgetView({ widget, as, fill = false }) {
  const { type, data } = widget;
  return (
    <div className={`wg-body ${fill ? 'wg-fill' : ''}`} data-widget-body={type}>
      {type === 'chart' ? <ChartView data={data} />
        : type === 'table' ? <TableView data={data} />
          : type === 'ui' ? <Suspense fallback={null}><UiBlock raw={data.raw} /></Suspense>
              : <ImageView src={data.src} as={as} />}
    </div>
  );
}
