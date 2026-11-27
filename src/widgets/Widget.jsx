import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
const UiBlock = lazy(() => import('../genui/UiBlock.jsx')); // H1: 보드 칸·채팅의 생성형 UI (처음 쓸 때만 불러옴)
import './widgets.css';
import { api } from '../slots/awUtil.js';
import { uiOf, summaryText } from '../slots/nodeCatalog.js';
import { appImageSrc, fileName } from './parse.js';
import { useAppTheme } from './theme.js';
import { IconChart, IconFile, IconFlow, IconOpen, IconTable } from '../slots/icons.jsx';

/**
 * 위젯 본문 (채팅·보드 칸 공용). widget = { type, title, data } (parse.js checkWidget 통과본)
 * - chart: 앱에 묶인 Chart.js (iframe 아님, 처음 그릴 때 따로 읽음) · table · workflow(미니 연결도, 읽기 전용 + 열기) · image(앱 안 파일만)
 * - fill: 보드 칸처럼 부모 높이를 채움 (채팅은 고정 높이)
 * - onOpen(kind, id) 없으면 window 'mmp:open-wf' 이벤트로 엶 (보드 칸)
 */
export const WIDGET_META = { chart: ['차트', IconChart], table: ['표', IconTable], workflow: ['Automation', IconFlow], image: ['이미지', IconFile], ui: ['화면 요소', IconTable] };
const openEvent = (kind, id) => window.dispatchEvent(new CustomEvent(kind === 'wf' ? 'mmp:open-wf' : 'mmp:open-board', { detail: { id } }));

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
    }).catch(() => { if (!dead) setErr('차트를 그리지 못했어요'); });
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

// 미니 연결도: 노드 자리(pos)가 있으면 그대로, 없으면 단계 깊이로 (FlowEditor와 같은 간격)
const NW = 200, NH = 56;
function place(flow) {
  const nodes = flow.nodes || [], edges = flow.edges || [], depth = Object.fromEntries(nodes.map((n) => [n.id, 0]));
  for (let k = 0; k < nodes.length; k++) for (const e of edges) { const a = e.from?.[0], b = e.to?.[0]; if (a in depth && b in depth && depth[b] < depth[a] + 1) depth[b] = Math.min(depth[a] + 1, nodes.length); }
  const col = {};
  return Object.fromEntries(nodes.map((n) => { if (n.pos) return [n.id, n.pos]; const d = depth[n.id]; col[d] = (col[d] || 0) + 1; return [n.id, { x: 40 + d * 270, y: 30 + (col[d] - 1) * 120 }]; }));
}
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
function FlowView({ id, as, open }) {
  const [w, setW] = useState(null); // null 불러오는 중 · false 못 찾음
  useEffect(() => {
    let dead = false;
    api('GET', `/api/workflows/${encodeURIComponent(id)}?as=${encodeURIComponent(as || '')}`).then((d) => { if (!dead) setW(d.workflow || false); }).catch(() => { if (!dead) setW(false); });
    return () => { dead = true; };
  }, [id, as]);
  const g = useMemo(() => {
    if (!w) return null;
    const flow = w.flow || { nodes: [], edges: [] }, pos = place(flow), ps = Object.values(pos);
    if (!ps.length) return { flow, pos, box: '0 0 400 80' };
    const x0 = Math.min(...ps.map((p) => p.x)) - 16, y0 = Math.min(...ps.map((p) => p.y)) - 16;
    const x1 = Math.max(...ps.map((p) => p.x)) + NW + 16, y1 = Math.max(...ps.map((p) => p.y)) + NH + 16;
    return { flow, pos, box: `${x0} ${y0} ${x1 - x0} ${y1 - y0}` };
  }, [w]);
  if (w === null) return <div className="wg-note">불러오는 중…</div>;
  if (!w) return <div className="wg-note wg-err" data-widget-missing>Automation을 찾지 못했어요</div>;
  return (
    <div className="wg-flow">
      <div className="wg-flow-h">
        <IconFlow size={13} /><span className="wg-flow-name" title={w.name}>{w.name}</span>
        <button type="button" className="cm-tb wg-open" data-wg-openwf title="Automation 열기" onClick={() => open('wf', id)}><IconOpen size={13} />열기</button>
      </div>
      {!g.flow.nodes.length ? <div className="wg-note">빈 Automation</div> : (
        <svg className="wg-flow-svg" viewBox={g.box} preserveAspectRatio="xMidYMid meet" role="img" aria-label={`${w.name} 연결도`}>
          {g.flow.edges.map((e, i) => {
            const a = g.pos[e.from?.[0]], b = g.pos[e.to?.[0]]; if (!a || !b) return null;
            const x1 = a.x + NW, y1 = a.y + NH / 2, x2 = b.x, y2 = b.y + NH / 2, dx = Math.max(40, Math.abs(x2 - x1) / 2);
            return <path key={i} className="wg-edge" d={`M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`} />;
          })}
          {g.flow.nodes.map((n) => {
            const p = g.pos[n.id], sum = summaryText(n);
            return (
              <g key={n.id} data-wf-node={n.id} transform={`translate(${p.x},${p.y})`}>
                <title>{[uiOf(n.type).label, sum].filter(Boolean).join(' · ')}</title>
                <rect className="wg-node" width={NW} height={NH} rx="8" />
                <text className="wg-node-t" x="14" y={sum ? 23 : 33}>{clip(uiOf(n.type).label, 16)}</text>
                {sum && <text className="wg-node-s" x="14" y="42">{clip(sum, 24)}</text>}
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}

function ImageView({ src, as }) {
  const url = appImageSrc(src, as);
  const [bad, setBad] = useState(false);
  if (!url) return <div className="wg-file" data-widget-blocked title="앱 안 파일만 그려요"><IconFile size={14} /><span>{fileName(src)}</span></div>;
  if (bad) return <div className="wg-file wg-err" data-widget-missing title={fileName(src)}><IconFile size={14} /><span>이미지를 불러오지 못했어요</span></div>;
  return <div className="wg-image"><img src={url} alt={fileName(src)} referrerPolicy="same-origin" onError={() => setBad(true)} /></div>;
}

export default function WidgetView({ widget, as, onOpen, fill = false }) {
  const open = onOpen || openEvent;
  const { type, data } = widget;
  return (
    <div className={`wg-body ${fill ? 'wg-fill' : ''}`} data-widget-body={type}>
      {type === 'chart' ? <ChartView data={data} />
        : type === 'table' ? <TableView data={data} />
          : type === 'workflow' ? <FlowView id={data.id} as={as} open={open} />
            : type === 'ui' ? <Suspense fallback={null}><UiBlock raw={data.raw} /></Suspense>
              : <ImageView src={data.src} as={as} />}
    </div>
  );
}
