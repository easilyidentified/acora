// 시작점 '언제' 창 (시안 v3 12-13, 알람 시계 방식): 직접 · 시각 · 간격
// 창은 body에 띄움 (캔버스 확대·잘림과 무관, 자리 = popStyle) · 달력은 창 옆 (오른쪽이 모자라면 왼쪽)
// 원본 = when.rules (shared/plan.mjs). 창은 규칙 목록을 그대로 그림: 같은 요일·날짜 규칙들 = 한 칸 (whenBlocks), 칸 = 요일 동그라미 · 달력(날짜 여럿) · 시각들
//   시각 = 시·분 두 칸 (숫자만, 칸을 떠나면 범위 맞춤, 저장은 늘 HH:MM) · + 로 시각 더하기 · 간격 = 숫자 + 분/시간 (저장은 분)
// selector: [data-plan-when-pop] [data-plan-when-kind=none|at|interval] [data-plan-when-block=i] [data-plan-when-day=1~7] [data-plan-when-cal] [data-plan-when-date=YYYY-MM-DD]
//   [data-plan-when-time=j] [data-plan-when-h] [data-plan-when-mi] [data-plan-when-add-time] [data-plan-when-del-time] [data-plan-when-n] [data-plan-when-unit=m|h]
import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronLeft, ChevronRight, Clock, Plus, X } from 'lucide-react';
import { cn } from 'cn';
import { Tip } from '@/components/Tip';
import { cleanWhen, whenBlocks, whenText } from '../../shared/plan.mjs';
import { t } from '../../shared/i18n/index.mjs';
// 기준 요소 옆 창 기준 자리 (아래 자리가 모자라면 위로)
function popStyle(anchor, w, h) {
  const b = anchor?.getBoundingClientRect?.(); if (!b) return { left: 8, top: 8, width: w };
  const left = Math.max(8, Math.min(b.left, window.innerWidth - w - 8));
  return window.innerHeight - b.bottom >= h + 12 || b.top < h + 12 ? { left, top: b.bottom + 4, width: w } : { left, bottom: window.innerHeight - b.top + 4, width: w };
}

const DAYS = [1, 2, 3, 4, 5, 6, 7]; // 월=1
// 모양 (시안 v3 알람 시계): 고른 동그라미 = 글 색 채움 · 칸 = tint · 초점 = 파랑 테
const CIRC = 'grid size-8 place-items-center rounded-full text-[13px] transition-colors snap hover:text-ink aria-pressed:bg-ink aria-pressed:font-medium aria-pressed:text-box';
const SEG = 'flex gap-0.5 rounded-xl bg-tint p-0.5';
const SEG_B = 'h-[30px] rounded-lg px-3 text-[13px] font-medium whitespace-nowrap text-faint transition-colors snap hover:text-ink aria-checked:bg-box aria-checked:text-ink aria-checked:shadow-soft';
const IB = 'grid place-items-center rounded-lg text-sub transition-colors snap hover:bg-hover hover:text-ink disabled:pointer-events-none disabled:opacity-40';
const FOCUS = 'focus-within:shadow-[0_0_0_2px_color-mix(in_srgb,var(--a-run)_55%,transparent)]';
const pad = (n) => String(n).padStart(2, '0');
const mins = (at) => +at.slice(0, 2) * 60 + +at.slice(3);
const sortAts = (ats) => [...new Set(ats)].sort((a, b) => mins(a) - mins(b));
// 칸 → 규칙들 (시각마다 규칙 하나)
const rulesOf = (b) => b.ats.map((at) => (b.every === 'date' ? { every: 'date', dates: b.dates, at } : b.every === 'week' ? { every: 'week', days: b.days, at } : { every: 'day', at }));

const TIME_IN = 'w-11 rounded-sm bg-transparent text-center text-[22px] font-medium text-ink tabular-nums outline-none focus:bg-box';
function TimeField({ value, onChange, autoFocus }) {
  const [h, setH] = useState(String(+value.slice(0, 2))), [m, setM] = useState(value.slice(3));
  const mRef = useRef(null);
  const done = (hh = h, mm = m) => { const H = Math.min(23, +hh || 0), M = Math.min(59, +mm || 0); setH(String(H)); setM(pad(M)); onChange(`${pad(H)}:${pad(M)}`); };
  const step = (e, v, set, max) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); set(String(((+v || 0) + (e.key === 'ArrowUp' ? 1 : -1) + max + 1) % (max + 1))); }
    if (e.key === 'Enter') e.currentTarget.blur();
  };
  return (
    <span className={cn('flex h-11 flex-1 items-center justify-center rounded-lg bg-tint', FOCUS)}>
      <input className={TIME_IN} value={h} autoFocus={autoFocus} inputMode="numeric" maxLength={2} data-plan-when-h aria-label={t('plan.when.hour')} onFocus={(e) => e.target.select()}
        onChange={(e) => { const d = e.target.value.replace(/\D/g, ''); setH(d); if (d.length === 2 || +d > 2) mRef.current?.focus(); }}
        onKeyDown={(e) => step(e, h, setH, 23)} onBlur={(e) => { if (e.relatedTarget !== mRef.current) done(); }} />
      <i className="pb-0.5 text-[20px] text-faint not-italic">:</i>
      <input ref={mRef} className={TIME_IN} value={m} inputMode="numeric" maxLength={2} data-plan-when-mi aria-label={t('plan.when.minute')} onFocus={(e) => e.target.select()}
        onChange={(e) => setM(e.target.value.replace(/\D/g, ''))} onKeyDown={(e) => step(e, m, setM, 59)} onBlur={() => done()} />
    </span>
  );
}

// 달력 한 달: 지난 날은 못 고름 · 고른 날 = 채운 동그라미 · 누를 때마다 켜고 끔
function MiniCal({ value, onPick }) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const [ym, setYm] = useState(() => { const d = value[0] ? new Date(`${value[0]}T00:00`) : today; return [d.getFullYear(), d.getMonth()]; });
  const [y, mo] = ym, lead = (new Date(y, mo, 1).getDay() + 6) % 7, last = new Date(y, mo + 1, 0).getDate(); // 월요일부터
  const iso = (d) => `${y}-${pad(mo + 1)}-${pad(d)}`;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between px-1">
        <button type="button" data-k="ib" className={cn(IB, 'size-7')} aria-label={t('plan.when.prevMonth')} disabled={y === today.getFullYear() && mo === today.getMonth()} onClick={() => setYm(mo ? [y, mo - 1] : [y - 1, 11])}><ChevronLeft className="size-3.5" /></button>
        <b className="text-[14px] font-medium tabular-nums">{t('plan.when.month', { y, m: mo + 1 })}</b>
        <button type="button" data-k="ib" className={cn(IB, 'size-7')} aria-label={t('plan.when.nextMonth')} onClick={() => setYm(mo === 11 ? [y + 1, 0] : [y, mo + 1])}><ChevronRight className="size-3.5" /></button>
      </div>
      <div className="grid grid-cols-7 justify-items-center gap-y-0.5">
        {DAYS.map((d) => <span key={d} className="h-6 text-[11.5px] leading-6 text-faint">{t('plan.when.days')[d - 1]}</span>)}
        {Array.from({ length: lead }, (_, i) => <span key={`b${i}`} />)}
        {Array.from({ length: last }, (_, i) => {
          const d = i + 1, past = new Date(y, mo, d) < today, on = value.includes(iso(d)), now = +new Date(y, mo, d) === +today;
          return <button key={d} type="button" data-k={`${on ? 'on' : ''}`} className={cn(CIRC, 'tabular-nums disabled:cursor-default disabled:opacity-35', now && !on ? 'font-bold text-ink' : 'text-sub')} disabled={past} aria-pressed={on} data-plan-when-date={iso(d)} onClick={() => onPick(iso(d))}>{d}</button>;
        })}
      </div>
    </div>
  );
}

function Block({ b, i, onSet }) {
  const [cal, setCal] = useState(false), [newAt, setNewAt] = useState(-1), head = useRef(null);
  const flip = cal && head.current && head.current.getBoundingClientRect().right + 300 > window.innerWidth;
  const set = (patch) => onSet({ ...b, ...patch });
  const days = b.every === 'day' ? DAYS : b.every === 'week' ? b.days : [];
  const toggleDay = (d) => {
    const x = days.includes(d) ? days.filter((v) => v !== d) : [...days, d].sort();
    if (!x.length) return; // 요일은 하나 이상
    onSet({ every: x.length === 7 ? 'day' : 'week', ...(x.length === 7 ? {} : { days: x }), ats: b.ats });
  };
  const pick = (iso) => {
    const ds = b.dates || [], x = ds.includes(iso) ? ds.filter((v) => v !== iso) : [...ds, iso].sort();
    onSet(x.length ? { every: 'date', dates: x, ats: b.ats } : { every: 'day', ats: b.ats });
  };
  const addAt = () => { let h = (+b.ats.at(-1).slice(0, 2) + 1) % 24; while (b.ats.includes(`${pad(h)}:00`)) h = (h + 1) % 24; const ats = sortAts([...b.ats, `${pad(h)}:00`]); setNewAt(ats.indexOf(`${pad(h)}:00`)); set({ ats }); };
  return (
    <div className={cn('flex flex-col gap-2', i > 0 && 'pt-2.5')} data-plan-when-block={i}>
      <div className="relative flex items-center justify-between pr-0.5 pl-1 text-[14px] font-medium" ref={head}>
        <span>{whenText({ rules: rulesOf({ ...b, ats: [b.ats[0]] }) }).replace(/ \d+:\d\d$/, '')}</span>
        <Tip label={t('plan.when.pickDate')}><button type="button" data-k="ib" className={cn(IB, 'size-8 aria-pressed:bg-sel aria-pressed:text-ink')} data-plan-when-cal aria-pressed={cal || b.every === 'date'} aria-label={t('plan.when.pickDate')} onClick={() => setCal((x) => !x)}><CalendarDays className="size-4" strokeWidth={1.8} /></button></Tip>
        {cal && <div className={cn('absolute top-[-10px] z-[2] w-[264px] rounded-xl bg-raise p-2.5 font-normal shadow-pop', flip ? 'right-[calc(100%+20px)]' : 'left-[calc(100%+20px)]')}><MiniCal value={b.dates || []} onPick={pick} /></div>}
      </div>
      <div className="flex justify-between px-0.5">
        {DAYS.map((d) => <button key={d} type="button" data-k={days.includes(d) ? 'on' : ''} className={cn(CIRC, 'text-faint shadow-[inset_0_0_0_1px_var(--a-off)] aria-pressed:shadow-none')} aria-pressed={days.includes(d)} data-plan-when-day={d} onClick={() => toggleDay(d)}>{t('plan.when.days')[d - 1]}</button>)}
      </div>
      {b.ats.map((at, j) => (
        <div key={at} className="group/row flex items-center gap-1.5" data-plan-when-time={j}>
          <TimeField value={at} autoFocus={j === newAt} onChange={(v) => { setNewAt(-1); set({ ats: sortAts(b.ats.map((x, k) => (k === j ? v : x))) }); }} />
          {b.ats.length > 1 && <Tip label={t('plan.when.delTime')}><button type="button" data-k="ib" className={cn(IB, 'size-7 opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100')} data-plan-when-del-time aria-label={t('plan.when.delTime')} onClick={() => set({ ats: b.ats.filter((_, k) => k !== j) })}><X className="size-[13px]" /></button></Tip>}
        </div>
      ))}
      <Tip label={t('plan.when.addTime')}><button type="button" data-k="ib" className={cn(IB, 'h-8')} data-plan-when-add-time aria-label={t('plan.when.addTime')} onClick={addAt}><Plus className="size-[15px]" /></button></Tip>
    </div>
  );
}

export default function WhenPop({ anchor, when, onSet }) {
  const [pos, setPos] = useState(null);
  useLayoutEffect(() => { setPos(popStyle(anchor, 300, 380)); }, [anchor]);
  const rules = cleanWhen(when)?.rules || [], iv = rules.find((r) => r.every === 'interval');
  const blocks = whenBlocks(when).filter((b) => b.every !== 'interval');
  const mode = iv ? 'interval' : rules.length ? 'at' : 'none';
  const setBlocks = (bs) => onSet({ rules: bs.flatMap(rulesOf) });
  const hours = iv && iv.minutes % 60 === 0;
  const [n, setN] = useState(iv ? String(hours ? iv.minutes / 60 : iv.minutes) : '30');
  const putIv = (num, h) => { const min = Math.min(1440, Math.max(1, (+num || 1) * (h ? 60 : 1))); onSet({ rules: [{ every: 'interval', minutes: min, m: iv?.m || 0 }] }); };
  const kind = (k) => {
    if (k === mode) return;
    if (k === 'none') onSet(null);
    else if (k === 'at') onSet({ rules: [{ every: 'day', at: '09:00' }] });
    else { setN('30'); onSet({ rules: [{ every: 'interval', minutes: 30, m: 0 }] }); }
  };
  return createPortal(
    <div className="fixed z-[1000] flex w-[300px] cursor-default flex-col gap-3 rounded-xl bg-raise p-2.5 text-[13px] text-ink shadow-pop" data-plan-when-pop role="dialog" aria-label={t('plan.when.label')} style={pos || { visibility: 'hidden' }}>
      <div className={SEG} role="radiogroup" aria-label={t('plan.when.label')}>
        {[['none', t('plan.when.direct')], ['at', t('plan.when.at')], ['interval', t('plan.when.interval')]].map(([k, l]) => (
          <button key={k} type="button" role="radio" aria-checked={mode === k} data-k={mode === k ? 'on' : ''} className={cn(SEG_B, 'flex-1')} data-plan-when-kind={k} onClick={() => kind(k)}>{l}</button>))}
      </div>
      {mode === 'at' && blocks.map((b, i) => <Block key={i} b={b} i={i} onSet={(nb) => setBlocks(blocks.map((x, j) => (j === i ? nb : x)))} />)}
      {mode === 'interval' && (
        <div className="flex items-center gap-1.5">
          <input className={cn('h-9 w-16 rounded-lg bg-tint px-2.5 text-center text-[14px] text-ink tabular-nums outline-none', FOCUS.replace('focus-within', 'focus'))} inputMode="numeric" maxLength={4} value={n} data-plan-when-n aria-label={t('plan.when.interval')} onFocus={(e) => e.target.select()}
            onChange={(e) => setN(e.target.value.replace(/\D/g, ''))} onBlur={() => putIv(n, hours)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
          <div className={cn(SEG, 'shrink-0')}>
            {[['m', t('plan.when.unitMin'), false], ['h', t('plan.when.unitHour'), true]].map(([k, l, h]) => (
              <button key={k} type="button" role="radio" aria-checked={!!hours === h} data-k={!!hours === h ? 'on' : ''} className={SEG_B} data-plan-when-unit={k} onClick={() => putIv(n, h)}>{l}</button>))}
          </div>
          <span className="whitespace-nowrap text-faint">{t('plan.when.every')}</span>
        </div>
      )}
    </div>,
    document.body,
  );
}

// 언제 버튼 + 창 (목록 보기 시작 줄, S2 U8): 누르면 창, 바깥 누름·Esc = 닫기. ro = 글만 · data-plan-when
export function WhenButton({ when, ro, onSet, className }) {
  const [open, setOpen] = useState(false);
  const ref = useRef();
  useLayoutEffect(() => {
    if (!open) return undefined;
    const down = (e) => { if (!ref.current?.contains(e.target) && !e.target.closest?.('[data-plan-when-pop]')) setOpen(false); }, esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', esc, true); };
  }, [open]);
  const label = when ? whenText(when) : t('plan.start.manual');
  return <>
    <Tip label={t('plan.when.label')}><button type="button" ref={ref} className={className} data-plan-when aria-expanded={open} disabled={ro} onClick={(e) => { e.stopPropagation(); setOpen((x) => !x); }}><Clock className="size-3.5" strokeWidth={1.9} />{label}</button></Tip>
    {open && <WhenPop anchor={ref.current} when={when} onSet={onSet} />}
  </>;
}
