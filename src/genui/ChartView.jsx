// 차트 그리는 곳 하나 (D8): AI 요소 Chart와 옛 ```widget 차트가 같이 씀
// 모양 = 시안 Viz 그대로 (T5 V4): 막대 = 가로 겹 막대(이번 진하게 · 지난 옅게, 계열 2개까지) · 선 = 영역 채운 꺾은선(계열 1개, 점에 마우스 → 값) · 비중(share) = 한 줄 쌓은 막대 + 범례
//   그 밖(계열 3개 이상 막대·선, 옛 원그래프)은 recharts + shadcn chart
// T5 V7 더 많은 차트: area(쌓은 영역) · radar · combo(막대 + 오른쪽 축 선) · scatter = recharts · funnel · heatmap = 작은 React · treemap = recharts 배치 + 우리 칸
//   마우스를 올린 칸·점의 값은 아래 한 줄(data-chart-cap)에 (처음엔 가장 큰 것 · 짚은 것). 색 규칙 같음: 비중·진하기 = run 농도, 그 밖은 무채색 + 짚은 하나만 run
// 색 = 시안: 강조는 AI가 짚은 항목(highlight) 하나만 --a-run, 없으면 강조 없음. 나머지 무채색(sub·off·faint), 비중은 run 농도 단계. 팔레트는 만들지 않음 (색 규칙은 나중에 한 번에)
// CSS 변수로 그리므로 테마를 바꾸면 다시 그리지 않아도 색이 바뀜
import React, { useContext, useMemo, useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line as LineMark, Pie, PieChart, PolarAngleAxis, PolarGrid, Radar, RadarChart, Scatter, ScatterChart, Treemap, XAxis, YAxis } from 'recharts';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import { Tip } from '@/components/Tip';
import { cn } from 'cn';
import { InFull, Broken } from './Box.jsx';
import { t } from '../../shared/i18n/index.mjs';
import { fmtNum } from '../../shared/i18n/index.mjs';

const RUN = 'var(--a-run)';
const NEUTRAL = ['var(--a-sub)', 'var(--a-off)', 'var(--a-faint)'];
const STEPS = [100, 72, 50, 34, 20];
// 비중 칸 i번째 색: 시안 Share의 5단계, 넘으면 12%까지 고르게
const pct = (i, n) => (n <= STEPS.length ? STEPS[i] : Math.round(100 - (88 * i) / (n - 1)));
const tone = (i, n) => `color-mix(in srgb, var(--a-run) ${pct(i, n)}%, var(--a-box))`;
const num = (v) => (Number.isFinite(v) ? v : null);
const f = (v) => (v == null ? '–' : fmtNum(v));
const clip = (s, n) => (s.length > n ? `${s.slice(0, Math.max(1, n - 1))}…` : s); // svg 글은 줄바꿈·말줄임이 없음 → 글자 수로 (전체는 아래 한 줄)
// 마우스를 올린 것의 값 한 줄 (자리를 늘 차지 = 올릴 때 아래가 밀리지 않음)
const Cap = ({ children }) => <div className="h-5 truncate text-[12.5px] text-sub tabular-nums" data-chart-cap>{children}</div>;

function Legend({ items }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-sub" data-chart-legend>
      {items.map(([name, color, extra], i) => (
        <span key={i} className="flex items-center gap-1.5"><i className="size-2 shrink-0 rounded-full" style={{ background: color }} />{name}{extra && <b className="font-semibold text-ink tabular-nums">{extra}</b>}</span>
      ))}
    </div>
  );
}

// 가로 겹 막대 (시안 Bars): 이번(진함) · 지난(옅음, compare). 강조 = hi 한 칸만. 칸 사이 줄 맞춤 = 격자 하나
function Bars({ labels, series, hi, big }) {
  const [now, prev] = series;
  const at = (s, i) => num(s?.values?.[i]);
  const max = Math.max(...labels.flatMap((_, i) => [at(now, i) ?? 0, at(prev, i) ?? 0]), 0) || 1;
  const w = (v) => `${(Math.max(0, v ?? 0) / max) * 100}%`;
  return (
    <div className={cn('flex flex-col', big ? 'gap-4' : 'gap-3')} data-chart-kind="bar" data-chart-bars>
      {prev && <Legend items={[[now.name, 'var(--a-sub)'], [prev.name, 'var(--a-off)']]} />}
      <div className={cn('grid items-center gap-x-3', big ? 'gap-y-4' : 'gap-y-3', big && prev ? 'grid-cols-[6rem_minmax(0,1fr)_auto_auto]' : big ? 'grid-cols-[6rem_minmax(0,1fr)_auto]' : 'grid-cols-[76px_minmax(0,1fr)_auto]')}>
        {labels.map((l, i) => {
          const on = i === hi, a = at(now, i), b = at(prev, i);
          return (
            <div key={i} className="contents" data-chart-row={l} {...(on ? { 'data-hi': '' } : {})}>
              <Tip label={l}><span className="truncate text-[13px] text-ink-2">{l}</span></Tip>
              <Tip label={prev ? `${now.name} ${f(a)} · ${prev.name} ${f(b)}` : `${now.name ? `${now.name} ` : ''}${f(a)}`}>
                <div className="flex min-w-0 flex-col gap-[3px]">
                  <span className={cn('block rounded-full', big ? 'h-3' : 'h-2.5', on ? 'bg-run' : 'bg-sub')} style={{ width: w(a) }} data-bar-now />
                  {prev && <span className="block h-1.5 rounded-full bg-off" style={{ width: w(b) }} />}
                </div>
              </Tip>
              <span className={cn('min-w-12 text-right text-[13px] font-semibold whitespace-nowrap tabular-nums', on ? 'text-run' : 'text-ink')}>{f(a)}</span>
              {big && prev && <span className="min-w-9 text-right text-[12.5px] font-medium whitespace-nowrap text-sub tabular-nums">{a != null && b != null ? `${a > b ? '+' : ''}${fmtNum(a - b)}` : ''}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// 꺾은선 (시안 Line): 영역 채움 · 점 근처에 마우스를 올리면 그 값 (처음엔 마지막 점). 빈 값은 건너뜀
function Line({ labels, s, big }) {
  const n = labels.length;
  const [hi, setHi] = useState(n - 1);
  const W = 600, H = big ? 300 : 170, P = 22;
  const vals = labels.map((_, i) => num(s.values?.[i]));
  const ok = vals.filter((v) => v != null);
  const lo = Math.min(0, ...ok), top = Math.max(...ok, 0) * 1.1 || 1;
  const x = (i) => (n > 1 ? P + (i * (W - P * 2)) / (n - 1) : W / 2);
  const y = (v) => H - 24 - ((v - lo) / (top - lo || 1)) * (H - 48);
  const pts = vals.map((v, i) => (v == null ? null : [x(i), y(v)]));
  const on = pts.filter(Boolean);
  const path = on.map(([a, b], i) => `${i ? 'L' : 'M'}${a},${b}`).join(' ');
  const every = Math.max(1, Math.ceil(n / (big ? 12 : 8))); // 아래 이름이 겹치지 않게 건너뜀 (고른 점은 늘)
  const step = n > 1 ? (W - P * 2) / (n - 1) : W;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block w-full overflow-visible" role="img" aria-label={labels.map((l, i) => `${l} ${f(vals[i])}`).join(', ')} data-chart-kind="line" data-chart-line>
      {on.length > 1 && <path d={`${path} L${on.at(-1)[0]},${H - 24} L${on[0][0]},${H - 24} Z`} fill={RUN} opacity=".08" />}
      {on.length > 0 && <path d={path} fill="none" stroke={RUN} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />}
      {labels.map((l, i) => (
        <g key={i} onPointerEnter={() => setHi(i)} data-line-pt={i} {...(hi === i ? { 'data-hi': '' } : {})}>
          <rect x={x(i) - step / 2} y="0" width={step} height={H} fill="transparent" />
          {pts[i] && <circle cx={pts[i][0]} cy={pts[i][1]} r={hi === i ? 5.5 : 3.5} fill={hi === i ? RUN : 'var(--a-box)'} stroke={RUN} strokeWidth="2" />}
          {pts[i] && hi === i && <text x={pts[i][0]} y={pts[i][1] - 13} textAnchor="middle" className="fill-ink text-[13px] font-semibold" data-line-val>{f(vals[i])}</text>}
          {(hi === i || i % every === 0) && <text x={x(i)} y={H - 4} textAnchor="middle" className={cn('text-[12px]', hi === i ? 'fill-ink' : 'fill-sub')}>{l}</text>}
        </g>
      ))}
    </svg>
  );
}

// 비중 (시안 Share): 한 줄 막대 + 범례. 마우스를 올린 칸만 진하게 (나머지 흐리게)
function Share({ labels, s, big }) {
  const [hi, setHi] = useState(null);
  const vals = labels.map((_, i) => Math.max(0, num(s.values?.[i]) ?? 0));
  const total = vals.reduce((a, b) => a + b, 0) || 1;
  const dim = (i, o) => hi !== null && hi !== i && o;
  return (
    <div onPointerLeave={() => setHi(null)} data-chart-kind="share">
      <div className={cn('flex gap-[3px] overflow-hidden rounded-full', big ? 'h-6' : 'h-4')}>
        {labels.map((l, i) => vals[i] > 0 && (
          <span key={i} onPointerEnter={() => setHi(i)} className={cn('transition-opacity snap', dim(i, 'opacity-35'))} style={{ width: `${(vals[i] / total) * 100}%`, background: tone(i, labels.length) }} data-share-seg={l} />
        ))}
      </div>
      <ul className="m-0 mt-3 grid list-none grid-cols-2 gap-x-6 gap-y-1.5 p-0 sm:grid-cols-3">
        {labels.map((l, i) => (
          <li key={i} onPointerEnter={() => setHi(i)} className={cn('flex min-w-0 items-center gap-2 text-[13px] transition-opacity snap', dim(i, 'opacity-45'))} data-share-item={l}>
            <i className="size-2.5 shrink-0 rounded-full" style={{ background: tone(i, labels.length) }} />
            <span className="min-w-0 flex-1 truncate text-ink-2">{l}</span>
            <b className="font-semibold text-ink tabular-nums">{Math.round((vals[i] / total) * 100)}%</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

// 깔때기: 단계마다 가운데 맞춘 막대 · 값 · 첫 단계 대비 %. 강조 = 짚은 단계 하나
function Funnel({ labels, s, hi, big }) {
  const vals = labels.map((_, i) => Math.max(0, num(s.values?.[i]) ?? 0));
  const max = Math.max(...vals, 0) || 1, first = vals[0];
  return (
    <div className={cn('grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)_auto_auto] items-center gap-x-3', big ? 'gap-y-3' : 'gap-y-2')} data-chart-kind="funnel">
      {labels.map((l, i) => {
        const on = i === hi;
        return (
          <div key={i} className="contents" data-funnel-row={l} {...(on ? { 'data-hi': '' } : {})}>
            <Tip label={l}><span className="truncate text-[13px] text-ink-2">{l}</span></Tip>
            <div className="flex justify-center"><span className={cn('block rounded-full', big ? 'h-7' : 'h-6', on ? 'bg-run' : 'bg-sub')} style={{ width: `${Math.max(1, (vals[i] / max) * 100)}%` }} /></div>
            <span className={cn('min-w-12 text-right text-[13px] font-semibold whitespace-nowrap tabular-nums', on ? 'text-run' : 'text-ink')}>{f(vals[i])}</span>
            <span className="min-w-10 text-right text-[12.5px] whitespace-nowrap text-sub tabular-nums">{i && first ? `${Math.round((vals[i] / first) * 100)}%` : ''}</span>
          </div>
        );
      })}
    </div>
  );
}

// 열지도: 행(series) × 열(labels) 칸, 진하기 = 값 (run 농도). 칸이 많으면 가로로 넘김 · 값은 아래 한 줄 (처음 = 가장 큰 칸)
function Heat({ labels, series, big }) {
  const at = (j, k) => num(series[j].values?.[k]);
  const cells = series.flatMap((_, j) => labels.map((__, k) => [j, k, at(j, k)])).filter((c) => c[2] != null);
  const lo = Math.min(0, ...cells.map((c) => c[2])), span = Math.max(0, ...cells.map((c) => c[2])) - lo || 1;
  const top = cells.reduce((a, c) => (!a || c[2] > a[2] ? c : a), null);
  const [hov, setHov] = useState(null), cur = hov || top;
  const bg = (v) => (v == null ? 'var(--a-tint)' : `color-mix(in srgb, var(--a-run) ${Math.round(8 + ((v - lo) / span) * 84)}%, var(--a-tint))`);
  return (
    <div className="flex flex-col gap-2" data-chart-kind="heatmap" onPointerLeave={() => setHov(null)}>
      <div className="overflow-x-auto overflow-y-hidden">
        <div className="grid gap-[3px]" style={{ gridTemplateColumns: `minmax(4.5rem,7rem) repeat(${labels.length}, minmax(${big ? 36 : 28}px,1fr))` }}>
          <span />
          {labels.map((l, k) => <Tip key={k} label={l}><span className="truncate text-center text-[11.5px] text-sub">{l}</span></Tip>)}
          {series.map((s, j) => (
            <React.Fragment key={j}>
              <Tip label={s.name}><span className={cn('truncate pr-2 text-[12.5px] text-ink-2', big ? 'leading-9' : 'leading-7')}>{s.name}</span></Tip>
              {labels.map((l, k) => (
                <span key={k} role="img" aria-label={`${s.name} · ${l} ${f(at(j, k))}`} onPointerEnter={() => setHov([j, k, at(j, k)])} className={cn('rounded-md', big ? 'h-9' : 'h-7')} style={{ background: bg(at(j, k)) }}
                  data-heat-cell={`${j}:${k}`} {...(cur && cur[0] === j && cur[1] === k ? { 'data-hi': '' } : {})} />
              ))}
            </React.Fragment>
          ))}
        </div>
      </div>
      <Cap>{cur ? `${series[cur[0]].name} · ${labels[cur[1]]}  ${f(cur[2])}` : ''}</Cap>
    </div>
  );
}

// 트리맵: 큰 것부터 넓은 칸 (recharts 배치), 색 = 비중 순서의 run 농도 · 칸이 작으면 이름을 쓰지 않음 (값은 아래 한 줄)
function Tree({ labels, s, big }) {
  const items = labels.map((name, k) => ({ name, k, value: Math.max(0, num(s.values?.[k]) ?? 0) })).filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
  const total = items.reduce((a, x) => a + x.value, 0) || 1;
  const [hov, setHov] = useState(0), cur = items[hov] || items[0];
  if (!items.length) return <Broken why={t('parse.check.chartSeriesEmpty')} />; // 값이 다 0 = 빈 차트와 같은 한 줄
  const cell = ({ x, y, width: w, height: h, depth, rank }) => {
    if (depth !== 1 || !(w > 0 && h > 0)) return <g />;
    const n = items.length, fill = tone(rank, n), dark = pct(rank, n) >= 50;
    return (
      <g onPointerEnter={() => setHov(rank)} data-tree-cell={items[rank].name} {...(rank === hov ? { 'data-hi': '' } : {})}>
        <rect x={x} y={y} width={w} height={h} rx={8} fill={fill} stroke="var(--a-box)" strokeWidth={3} />
        {w > 48 && h > 26 && <text x={x + 9} y={y + 19} className="text-[12.5px] font-medium" fill={dark ? 'var(--a-box)' : 'var(--a-text)'}>{clip(items[rank].name, Math.floor((w - 14) / 8))}</text>}
      </g>
    );
  };
  return (
    <div className="flex flex-col gap-2" data-chart-kind="treemap" onPointerLeave={() => setHov(0)}>
      <ChartContainer config={{}} className={cn('aspect-auto w-full', big ? 'h-[420px]' : 'h-[240px]')}>
        <Treemap data={items.map((x, rank) => ({ ...x, rank }))} dataKey="value" content={cell} isAnimationActive={false} />
      </ChartContainer>
      <Cap>{`${cur.name}  ${f(cur.value)} · ${Math.round((cur.value / total) * 100)}%`}</Cap>
    </div>
  );
}

// 흩어진 점: 점마다 이름 · x · y (series[0] = x, series[1] = y). 강조 = 짚은 점 하나 · 값은 아래 한 줄
function Dots({ labels, series, hi, big }) {
  const [xs, ys] = series;
  const pts = labels.map((label, i) => ({ label, i, x: num(xs?.values?.[i]), y: num(ys?.values?.[i]) })).filter((p) => p.x != null && p.y != null);
  const [hov, setHov] = useState(null), cur = pts[hov] || pts.find((p) => p.i === hi);
  return (
    <div className="flex flex-col gap-2" data-chart-kind="scatter">
      <ChartContainer config={{}} className={cn('aspect-auto w-full', big ? 'h-[420px]' : 'h-[240px]')}>
        <ScatterChart margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="var(--a-line)" />
          <XAxis type="number" dataKey="x" name={xs?.name} tickLine={false} axisLine={false} tickMargin={8} />
          <YAxis type="number" dataKey="y" name={ys?.name} tickLine={false} axisLine={false} width={40} />
          <Scatter data={pts} isAnimationActive={false} onMouseEnter={(_, k) => setHov(k)} onMouseLeave={() => setHov(null)}>
            {pts.map((p, k) => <Cell key={k} fill={p.i === hi ? RUN : 'var(--a-sub)'} data-dot={p.label} />)}
          </Scatter>
        </ScatterChart>
      </ChartContainer>
      <Cap>{cur ? `${cur.label} · ${xs?.name || 'x'} ${f(cur.x)} · ${ys?.name || 'y'} ${f(cur.y)}` : ''}</Cap>
    </div>
  );
}

// data = {kind:'line'|'bar'|'share'|'pie'|'area'|'radar'|'combo'|'funnel'|'treemap'|'scatter'|'heatmap', labels, series:[{name, values}], highlight?} (검사는 widgets/parse.js checkWidget) · big = 전체 화면
export default function ChartView({ data, big: bigProp }) {
  const big = useContext(InFull) || !!bigProp;
  const { kind } = data;
  const series = ['pie', 'share', 'funnel', 'treemap'].includes(kind) ? data.series.slice(0, 1) : kind === 'scatter' || kind === 'combo' ? data.series.slice(0, 2) : data.series; // 원·비중·깔때기·트리맵 = 첫 계열만 · 점·겹 = x·y / 막대·선
  const hi = data.highlight != null ? data.labels.findIndex((l) => String(l ?? '') === String(data.highlight)) : -1; // 강조 = AI가 짚은 항목만 (없으면 없음)
  const rows = useMemo(() => data.labels.map((l, i) => Object.fromEntries([['label', String(l ?? '')], ...series.map((s, j) => [`s${j}`, num(s.values?.[i])])])), [data, series]);
  const config = useMemo(() => Object.fromEntries(series.map((s, j) => [`s${j}`, { label: String(s.name ?? '') }])), [series]);
  const labels = rows.map((r) => r.label);
  if (kind === 'share') return <Share labels={labels} s={series[0]} big={big} />;
  if (kind === 'bar' && series.length <= 2) return <Bars labels={labels} series={series.map((s) => ({ ...s, name: String(s.name ?? '') }))} hi={hi} big={big} />;
  if (kind === 'line' && series.length === 1) return <Line labels={labels} s={series[0]} big={big} />;
  if (kind === 'funnel') return <Funnel labels={labels} s={series[0]} hi={hi} big={big} />;
  if (kind === 'heatmap') return <Heat labels={labels} series={series.map((s) => ({ ...s, name: String(s.name ?? '') }))} big={big} />;
  if (kind === 'treemap') return <Tree labels={labels} s={series[0]} big={big} />;
  if (kind === 'scatter') return <Dots labels={labels} series={series.map((s) => ({ ...s, name: String(s.name ?? '') }))} hi={hi} big={big} />;

  const color = (j) => (kind === 'area' ? tone(j, series.length) : kind === 'combo' ? (j ? 'var(--a-text-2)' : 'var(--a-sub)') : kind === 'line' || kind === 'radar' ? (j ? NEUTRAL[(j - 1) % NEUTRAL.length] : RUN) : NEUTRAL[j % NEUTRAL.length]);
  const h = big ? 'h-[420px]' : 'h-[240px]';
  const tip = <ChartTooltip cursor={kind === 'bar' ? { fill: 'var(--a-hover)' } : true} content={<ChartTooltipContent className="border-0 bg-raise shadow-pop" />} />;
  const axes = [
    <CartesianGrid key="g" vertical={false} stroke="var(--a-line)" />,
    <XAxis key="x" dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={8} />,
    <YAxis key="y" tickLine={false} axisLine={false} width={40} />,
  ];

  if (kind === 'pie') {
    const total = rows.reduce((a, r) => a + (r.s0 || 0), 0) || 1;
    const slices = rows.map((r, i) => ({ name: r.label, value: r.s0 || 0, fill: tone(i, rows.length) }));
    return (
      <div className="flex flex-col gap-3" data-chart-kind="pie">
        <ChartContainer config={config} className={cn('aspect-auto w-full', h)}>
          <PieChart>
            <ChartTooltip content={<ChartTooltipContent className="border-0 bg-raise shadow-pop" nameKey="name" hideLabel />} />
            <Pie data={slices} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="85%" paddingAngle={1.5} stroke="var(--a-box)" isAnimationActive={false}>
              {slices.map((s, i) => <Cell key={i} fill={s.fill} />)}
            </Pie>
          </PieChart>
        </ChartContainer>
        <Legend items={slices.map((s) => [s.name, s.fill, `${Math.round((s.value / total) * 100)}%`])} />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3" data-chart-kind={kind}>
      {series.length > 1 && <Legend items={series.map((s, j) => [String(s.name ?? ''), color(j)])} />}
      <ChartContainer config={config} className={cn('aspect-auto w-full', h)}>
        {kind === 'radar' ? (
          <RadarChart data={rows} outerRadius="70%">
            <PolarGrid stroke="var(--a-line)" />
            <PolarAngleAxis dataKey="label" tick={{ fill: 'var(--a-sub)', fontSize: 12 }} tickFormatter={(v) => clip(String(v), 12)} />
            <ChartTooltip content={<ChartTooltipContent className="border-0 bg-raise shadow-pop" />} />
            {series.map((s, j) => <Radar key={j} dataKey={`s${j}`} stroke={color(j)} strokeWidth={j ? 1.5 : 2} fill={color(j)} fillOpacity={j ? 0 : 0.15} dot={{ r: 2.5, fill: color(j) }} isAnimationActive={false} />)}
          </RadarChart>
        ) : kind === 'combo' ? (
          <ComposedChart data={rows} margin={{ top: 8, right: 0, left: 0, bottom: 0 }}>
            {axes.slice(0, 2)}{tip}
            <YAxis yAxisId="l" tickLine={false} axisLine={false} width={40} />
            <YAxis yAxisId="r" orientation="right" tickLine={false} axisLine={false} width={40} />
            <Bar yAxisId="l" dataKey="s0" fill={color(0)} radius={4} maxBarSize={36} isAnimationActive={false}>
              {rows.map((_, i) => <Cell key={i} fill={i === hi ? RUN : color(0)} />)}
            </Bar>
            {series[1] && <LineMark yAxisId="r" dataKey="s1" type="monotone" stroke={color(1)} strokeWidth={2} dot={{ r: 3, fill: 'var(--a-box)', stroke: color(1), strokeWidth: 2 }} isAnimationActive={false} />}
          </ComposedChart>
        ) : kind === 'area' ? (
          <AreaChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            {axes}{tip}
            {series.map((s, j) => <Area key={j} dataKey={`s${j}`} stackId="a" type="monotone" stroke="var(--a-box)" strokeWidth={1.5} fill={color(j)} fillOpacity={1} isAnimationActive={false} />)}
          </AreaChart>
        ) : kind === 'line' ? (
          <AreaChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            {axes}{tip}
            {series.map((s, j) => (
              <Area key={j} dataKey={`s${j}`} type="monotone" stroke={color(j)} strokeWidth={j ? 2 : 2.5} fill={color(j)} fillOpacity={j ? 0 : 0.08}
                dot={{ r: 3, fill: 'var(--a-box)', stroke: color(j), strokeWidth: 2 }} activeDot={{ r: 5, fill: color(j), stroke: 'var(--a-box)' }} isAnimationActive={false} />
            ))}
          </AreaChart>
        ) : (
          <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            {axes}{tip}
            {series.map((s, j) => (
              <Bar key={j} dataKey={`s${j}`} fill={color(j)} radius={4} maxBarSize={36} isAnimationActive={false}>
                {!j && rows.map((_, i) => <Cell key={i} fill={i === hi ? RUN : 'var(--a-sub)'} />)}
              </Bar>
            ))}
          </BarChart>
        )}
      </ChartContainer>
    </div>
  );
}
