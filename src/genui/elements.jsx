// 묶음 전용 요소 (T5 V4·V5, 모양 = 시안 Viz.jsx): 표 · 값 고르기 · 할 일 · 메일·메시지 초안 · 고치는 목록 · 고르기(일정 포함)
// 상태(체크·고친 값) = useEl → UiBlock의 Elem (대화마다 서버에 남음, uiState.js). [정하기]·[보내기 요청]만 대화에 주인 말로 남음 (acora-ui-action → AgentWorkspace)
// 요소는 직접 실행하지 않음 (메일을 보내지 않음): 값이 대화로 가면 agent가 평소 권한 흐름으로 (ai-elements-design-v0 1절). 보낸 뒤엔 값이 잠김 (질문 카드처럼)
// 시험 고리: [data-el=종류] · [data-el-done] · [data-el-send] · 표 [data-sort-col] [data-table-row] [data-table-more] · 할 일 [data-check-item] · 초안 [data-draft-field] · 목록 [data-list-item] [data-list-add|up|down|del] · 값 [data-pick-range] [data-pick-value]
// T5 V7 더 많은 요소: 이름·값 [data-kv-row] · 꼬리표 [data-badge] · 탭 [data-tab] [data-tab-panel] · 접기 [data-acc-open] · 칸반 [data-kan-col] [data-kan-card] [data-kan-move=left|right] · 달력 [data-cal-day] [data-cal-ev]
//   탭·접기·칸반 상태(고른 탭 · 펼친 것 · 옮긴 카드) = useEl (V5 요소와 같은 길: 대화 uiState · 아티팩트 Acora.data)
import React, { useContext, useMemo, useRef, useState } from 'react';
import { z } from 'zod';
import { createComponentImplementation } from '@a2ui/react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, Plus, X } from 'lucide-react';
import { CommonSchemas } from '@a2ui/web_core/v1_0';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Badge } from '@/components/ui/badge';
import { Tip } from '@/components/Tip';
import { cn } from 'cn';
import { InFull } from './Box.jsx';
import { Elem } from './uiState.js';
import QuestionCard from '../slots/QuestionCard.jsx';
import { t, fmtNum, locale } from '../../shared/i18n/index.mjs';

const ring = 'outline-none focus-visible:ring-2 focus-visible:ring-ring';
const MAIN_BTN = cn('h-9 rounded-full bg-primary px-5 text-[14px] font-semibold text-primary-foreground transition-opacity snap hover:opacity-90 disabled:opacity-40', ring);
const ICON_BTN = cn('grid size-7 shrink-0 place-items-center rounded-lg text-sub transition-[opacity,background-color] snap hover:bg-hover hover:text-ink', ring);
const opt = z.string().optional(), weight = z.number().optional();
const show = (v) => (typeof v === 'number' ? fmtNum(v) : String(v ?? ''));

// 요소 상태: init 위에 저장된 값을 덮음. put(바뀐 칸) · send(대화로 갈 값, 단추 이름) → 받는 곳이 있으면 true
function useEl(init) {
  const el = useContext(Elem);
  const [own, setOwn] = useState(null); // Elem이 없는 곳(이론상)에서도 눌러 볼 수 있게
  const st = { ...init, ...(el ? el.st : own) };
  const put = (patch) => (el ? el.put({ ...st, ...patch }) : setOwn({ ...st, ...patch }));
  return [st, put, el?.send || (() => false)];
}
// 보낸 뒤 줄 (시안 Budget 끝 모양): 체크 동그라미 + 글
const DoneMark = ({ children }) => (
  <span className="flex min-w-0 items-center gap-2 text-[14px] text-ink" data-el-done-mark>
    <span className="grid size-5 shrink-0 place-items-center rounded-full bg-chip text-ink-2"><Check className="size-3" strokeWidth={3} /></span>
    <span className="min-w-0 break-words">{children}</span>
  </span>
);

// 표 (시안 Table): 머리를 누르면 정렬(오름 → 내림) · 대화 안 5줄 + '외 N건' · 전체 화면에서 전부. 숫자 칸은 오른쪽 맞춤
const cmp = (a, b) => (typeof a === 'number' && typeof b === 'number' ? a - b : String(a ?? '').localeCompare(String(b ?? ''), locale(), { numeric: true }));
export const SortTable = createComponentImplementation({
  name: 'SortTable',
  schema: z.object({ title: opt, columns: z.array(z.string()), rows: z.any(), weight }),
}, ({ props }) => {
  const big = useContext(InFull);
  const [sort, setSort] = useState(null); // null = AI가 준 순서
  const cols = props.columns || [], all = Array.isArray(props.rows) ? props.rows : [];
  const isNum = cols.map((_, k) => all.length > 0 && all.every((r) => typeof r[k] === 'number' || r[k] === ''));
  const rows = sort ? [...all].sort((a, b) => cmp(a[sort.k], b[sort.k]) * (sort.up ? 1 : -1)) : all;
  return (
    <div className="overflow-x-auto overflow-y-hidden rounded-xl bg-tint" data-el="table">{/* 가로만 넘침 (세로 막대가 생기지 않게) */}
      <table className="w-full border-collapse text-left text-[13.5px]">
        <thead>
          <tr>
            {cols.map((h, k) => (
              <th key={k} scope="col" aria-sort={sort?.k === k ? (sort.up ? 'ascending' : 'descending') : 'none'} className={cn('h-10 px-1.5', isNum[k] && 'text-right')}>
                <button type="button" data-sort-col={k} onClick={() => setSort((s) => ({ k, up: s?.k === k ? !s.up : true }))}
                  className={cn('inline-flex h-7 items-center gap-1 rounded-md px-2 text-[12.5px] font-semibold whitespace-nowrap transition-colors snap hover:bg-hover', ring, sort?.k === k ? 'text-ink' : 'text-sub')}>
                  {h}{sort?.k === k && (sort.up ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(big ? rows : rows.slice(0, 5)).map((r, i) => (
            <tr key={i} className="border-t border-line" data-table-row>
              {cols.map((_, k) => <td key={k} className={cn('h-10 px-3.5 break-words', isNum[k] ? 'text-right font-semibold text-ink tabular-nums' : k ? 'text-ink' : 'text-sub tabular-nums')}>{show(r[k])}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {!big && rows.length > 5 && <div className="h-9 border-t border-line px-3.5 text-[12.5px] leading-9 text-faint" data-table-more>{t('el.table.more', { n: rows.length - 5 })}</div>}
    </div>
  );
});

// 값 고르기 (시안 Budget): 끌어서 값 → 비교 값과 차이가 바로 바뀜 → [정하기] = 값이 대화로. 보낸 뒤엔 한 줄
export const PickNumber = createComponentImplementation({
  name: 'PickNumber',
  schema: z.object({ title: opt, label: opt, min: z.number(), max: z.number(), step: z.number().optional(), value: z.number().optional(), unit: opt, base: z.any().optional(), weight }),
}, ({ props }) => {
  const [st, put, send] = useEl({ v: props.value ?? props.min });
  const unit = props.unit || '', name = props.label || props.title || t('el.pick.value'), v = st.v, val = `${fmtNum(v)}${unit}`;
  const base = props.base && Number.isFinite(props.base.value) ? props.base : null, d = base ? v - base.value : 0;
  if (st.done) return <p className="m-0" data-el="pick-number" data-el-done><DoneMark>{name} {val}</DoneMark></p>;
  return (
    <div className="flex flex-col gap-3" data-el="pick-number">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <b className="text-[26px] font-bold tracking-[-.02em] text-ink tabular-nums" data-pick-value>{val}</b>
        {base && <span className="text-[13.5px] font-medium text-sub tabular-nums" data-pick-diff>{t('el.pick.vs', { label: base.label, d: `${d > 0 ? '+' : ''}${fmtNum(d)}` })}</span>}
      </div>
      <input type="range" min={props.min} max={props.max} step={props.step || 1} value={v} onChange={(e) => put({ v: +e.target.value })} aria-label={name} className="w-full accent-[var(--a-run)]" data-pick-range />
      <div className="flex justify-end">
        <button type="button" className={MAIN_BTN} data-el-send onClick={() => { if (send({ [name]: val }, t('el.decide'))) put({ done: true }); }}>{t('el.decide')}</button>
      </div>
    </div>
  );
});

// 할 일 (시안 Todo): 누르면 체크 · 체크는 이 대화에 남음 (대화로 말을 보내지 않음)
export const Checklist = createComponentImplementation({
  name: 'Checklist',
  schema: z.object({ title: opt, items: z.array(z.string()), weight }),
}, ({ props }) => {
  const [st, put] = useEl({ ok: {} });
  return (
    <ul className="m-0 flex list-none flex-col gap-0.5 p-0" data-el="checklist">
      {(props.items || []).map((text, i) => {
        const on = !!st.ok[i];
        return (
          <li key={i}>
            <button type="button" role="checkbox" aria-checked={on} data-check-item={i} onClick={() => put({ ok: { ...st.ok, [i]: !on } })}
              className={cn('flex min-h-10 w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-[14px] transition-colors snap hover:bg-hover', ring)}>
              <span className={cn('grid size-[18px] shrink-0 place-items-center rounded-md transition-colors snap', on ? 'bg-ink-2 text-box' : 'shadow-[inset_0_0_0_1.5px_var(--a-off)]')}>{on && <Check className="size-3" strokeWidth={3} />}</span>
              <span className={cn('min-w-0 break-words transition-colors snap', on ? 'text-faint line-through' : 'text-ink')}>{text}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
});

// 메일·메시지 초안: 받는 사람 · 제목(메일만) · 본문을 고침 → [보내기 요청] = 고친 값이 대화로 (보내기는 agent가 권한 흐름으로)
const FIELD = 'flex min-h-10 items-center gap-3 rounded-lg bg-tint px-3 focus-within:ring-2 focus-within:ring-ring';
export const Draft = createComponentImplementation({
  name: 'Draft',
  schema: z.object({ title: opt, to: opt, subject: opt, body: opt, weight }),
}, ({ props }) => {
  const [st, put, send] = useEl({ to: props.to || '', subject: props.subject || '', body: props.body || '' });
  const hasSub = props.subject != null, done = !!st.done;
  const line = (k, label) => (
    <label className={FIELD}>
      <span className="w-16 shrink-0 text-[13px] text-sub">{label}</span>
      <input className="h-10 min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none" value={st[k]} readOnly={done} aria-label={label} data-draft-field={k} onChange={(e) => put({ [k]: e.target.value })} />
    </label>
  );
  const go = () => {
    const ctx = { [t('el.draft.to')]: st.to, ...(hasSub ? { [t('el.draft.subject')]: st.subject } : {}), [t('el.draft.body')]: st.body };
    if (send(ctx, t('el.draft.send'))) put({ done: true });
  };
  return (
    <div className="flex flex-col gap-2" data-el="draft" {...(done ? { 'data-el-done': '' } : {})}>
      {line('to', t('el.draft.to'))}
      {hasSub && line('subject', t('el.draft.subject'))}
      <textarea className="field-sizing-content max-h-[60vh] min-h-28 w-full resize-none rounded-xl bg-tint px-3 py-2.5 text-[14px] leading-[1.65] text-ink outline-none focus-visible:ring-2 focus-visible:ring-ring"
        value={st.body} readOnly={done} aria-label={t('el.draft.body')} data-draft-field="body" onChange={(e) => put({ body: e.target.value })} />
      <div className="flex justify-end">
        {done ? <DoneMark>{t('el.draft.sent')}</DoneMark> : <button type="button" className={MAIN_BTN} data-el-send disabled={!st.body.trim()} onClick={go}>{t('el.draft.send')}</button>}
      </div>
    </div>
  );
});

// 고치는 목록: 항목 고치기 · 더하기 · 지우기 · 순서 바꾸기(위·아래) → [정하기] = 목록이 대화로
export const EditList = createComponentImplementation({
  name: 'EditList',
  schema: z.object({ title: opt, items: z.array(z.string()), weight }),
}, ({ props }) => {
  const [st, put, send] = useEl({ items: props.items || [] });
  const box = useRef(null), items = st.items, done = !!st.done;
  const focus = (...sels) => requestAnimationFrame(() => sels.map((x) => box.current?.querySelector(x)).find(Boolean)?.focus());
  // 옮긴 항목을 따라 초점 (키보드로 이어서 옮기게). 끝에 닿아 그 단추가 없으면 그 항목 칸
  const move = (i, j) => { const n = [...items]; [n[i], n[j]] = [n[j], n[i]]; put({ items: n }); focus(`[data-list-${j < i ? 'up' : 'down'}="${j}"]`, `[data-list-item="${j}"]`); };
  const ok = items.filter((x) => x.trim());
  return (
    <div className="flex flex-col gap-2" ref={box} data-el="edit-list" {...(done ? { 'data-el-done': '' } : {})}>
      <ol className="m-0 flex list-none flex-col gap-0.5 p-0">
        {items.map((x, i) => (
          <li key={i} className="group/row flex min-h-10 items-center gap-1 rounded-lg pr-1 pl-2 transition-colors snap hover:bg-hover focus-within:bg-hover">
            <span className="w-5 shrink-0 text-[12.5px] text-faint tabular-nums">{i + 1}</span>
            <input className="h-10 min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none" value={x} readOnly={done} aria-label={t('el.list.item', { n: i + 1 })} data-list-item={i}
              onChange={(e) => put({ items: items.map((y, k) => (k === i ? e.target.value : y)) })} />
            {!done && [['up', ArrowUp, i > 0, () => move(i, i - 1)], ['down', ArrowDown, i < items.length - 1, () => move(i, i + 1)], ['del', X, true, () => put({ items: items.filter((_, k) => k !== i) })]].map(([k, Icon, can, fn]) => can && (
              <Tip key={k} label={t(`el.list.${k}`)}>
                <button type="button" aria-label={t(`el.list.${k}`)} className={cn(ICON_BTN, 'opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100')} {...{ [`data-list-${k}`]: i }} onClick={fn}><Icon className="size-[15px]" strokeWidth={1.8} /></button>
              </Tip>
            ))}
          </li>
        ))}
      </ol>
      {done ? <div className="flex justify-end"><DoneMark>{t('el.decided')}</DoneMark></div> : (
        <div className="flex items-center justify-between gap-2">
          <Tip label={t('el.list.add')}>
            <button type="button" aria-label={t('el.list.add')} className={cn(ICON_BTN, 'size-9 rounded-full')} data-list-add onClick={() => { put({ items: [...items, ''] }); focus(`[data-list-item="${items.length}"]`); }}><Plus className="size-[17px]" strokeWidth={1.8} /></button>
          </Tip>
          <button type="button" className={MAIN_BTN} data-el-send disabled={!ok.length} onClick={() => { if (send({ [props.title || t('el.list.name')]: ok }, t('el.decide'))) put({ items: ok, done: true }); }}>{t('el.decide')}</button>
        </div>
      )}
    </div>
  );
});

// 고르기 · 일정 고르기: 질문 카드와 같은 부품 (보기 + 직접 입력 + 보내기, 끝나면 고른 답). 답은 승인 기록 대신 대화로 (acora-ui-action)
export const Choose = createComponentImplementation({
  name: 'Choose',
  schema: z.object({ title: opt, options: z.any(), multi: z.boolean().optional(), weight }),
}, ({ props }) => {
  const [st, put, send] = useEl({});
  const q = props.title || '';
  const a = useMemo(() => ({ id: 'el', questions: [{ question: q, multiSelect: !!props.multi, options: Array.isArray(props.options) ? props.options : [] }], status: st.done ? 'answered' : 'pending', answers: st.answers }), [q, props.multi, props.options, st.done, st.answers]);
  return (
    <div data-el="choose" {...(st.done ? { 'data-el-done': '' } : {})}>
      <QuestionCard a={a} onSend={async (ans) => { if (send({ [q || t('el.choice')]: ans[q] }, t('el.decide'))) put({ done: true, answers: ans }); }} />
    </div>
  );
});

// 이름·값: 한 대상의 속성 몇 개 (줄 사이는 선 없이 간격만)
export const KeyValue = createComponentImplementation({
  name: 'KeyValue',
  schema: z.object({ title: opt, items: z.any(), weight }),
}, ({ props }) => (
  <dl className="m-0 grid grid-cols-[minmax(5rem,max-content)_minmax(0,1fr)] gap-x-5 rounded-xl bg-tint px-3.5 py-1.5" data-el="key-value">
    {(Array.isArray(props.items) ? props.items : []).map(([k, v], i) => (
      <div key={i} className="contents" data-kv-row={i}>
        <dt className="max-w-[14rem] py-1.5 text-[13px] break-words text-sub">{show(k)}</dt>
        <dd className="m-0 py-1.5 text-[14px] break-words text-ink">{show(v)}</dd>
      </div>
    ))}
  </dl>
));

// 꼬리표: 짧은 분류·상태를 한 줄로. 색 = 짚은 하나만 (run)
export const Badges = createComponentImplementation({
  name: 'Badges',
  schema: z.object({ items: z.array(z.string()), highlight: opt, weight }),
}, ({ props }) => (
  <div className="flex flex-wrap gap-1.5" data-el="badges">
    {props.items.map((x, i) => {
      const on = props.highlight != null && x === props.highlight;
      const b = <Badge key={i} variant="secondary" className={cn('h-6 max-w-full px-2.5 text-[12.5px]', on && 'bg-run-soft text-run')} data-badge={x} {...(on ? { 'data-hi': '' } : {})}><span className="truncate">{x}</span></Badge>;
      return x.length > 24 ? <Tip key={i} label={x}>{b}</Tip> : b; // 잘릴 만큼 길 때만 전체를 툴팁으로
    })}
  </div>
));

// 탭 · 접기: 칸 안은 아무 조각 (묶음은 마크다운 글). 고른 탭·펼친 것은 이 대화에 남음
const kidsOf = (p) => (Array.isArray(p.children) ? p.children : []);
export const TabsEl = createComponentImplementation({
  name: 'Tabs',
  schema: z.object({ title: opt, labels: z.array(z.string()), children: CommonSchemas.ChildList, weight }),
}, ({ props, buildChild }) => {
  const [st, put] = useEl({ tab: 0 });
  const kids = kidsOf(props), on = Math.min(st.tab || 0, Math.max(0, kids.length - 1));
  return (
    <Tabs value={String(on)} onValueChange={(v) => put({ tab: +v })} className="gap-3" data-el="tabs">
      <TabsList className="h-auto! w-full max-w-full justify-start overflow-x-auto rounded-xl bg-tint p-1">
        {kids.map((_, i) => (
          <TabsTrigger key={i} value={String(i)} className="h-8 max-w-56 flex-none rounded-lg px-3 text-[13px] text-sub data-active:bg-box data-active:text-ink data-active:shadow-none snap" data-tab={i}>
            <span className="truncate">{props.labels[i] || i + 1}</span>
          </TabsTrigger>
        ))}
      </TabsList>
      {kids.map((id, i) => <TabsContent key={id} value={String(i)} className="min-w-0 text-[14px]" data-tab-panel={i}>{buildChild(id)}</TabsContent>)}
    </Tabs>
  );
});
export const AccordionEl = createComponentImplementation({
  name: 'Accordion',
  schema: z.object({ title: opt, labels: z.array(z.string()), children: CommonSchemas.ChildList, weight }),
}, ({ props, buildChild }) => {
  const [st, put] = useEl({ open: [] });
  return (
    <Accordion type="multiple" value={(st.open || []).map(String)} onValueChange={(v) => put({ open: v.map(Number) })} className="gap-0.5" data-el="accordion">
      {kidsOf(props).map((id, i) => (
        <AccordionItem key={id} value={String(i)} className="border-0" data-acc-item={i}>
          <AccordionTrigger className="items-center rounded-lg px-2.5 py-2 text-[14px] font-medium text-ink transition-colors snap hover:bg-hover hover:no-underline" data-acc-open={i}>
            <span className="min-w-0 break-words">{props.labels[i] || i + 1}</span>
          </AccordionTrigger>
          <AccordionContent className="px-2.5 pt-1 text-[14px] text-ink-2">{buildChild(id)}</AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
});

// 칸반: 상태별 칸 · 카드를 끌어 놓거나 ←·→ 단추로 옆 칸에 (키보드도). 옮긴 상태는 이 대화에 남음 (말은 보내지 않음)
export const Kanban = createComponentImplementation({
  name: 'Kanban',
  schema: z.object({ title: opt, columns: z.any(), weight }),
}, ({ props }) => {
  const cols0 = Array.isArray(props.columns) ? props.columns : [];
  const [st, put] = useEl({ cols: cols0.map((c) => c.items) });
  const cols = cols0.map((_, k) => (Array.isArray(st.cols?.[k]) ? st.cols[k] : []));
  const drag = useRef(null);
  const move = (from, i, to) => { const n = cols.map((c) => [...c]); n[to].push(...n[from].splice(i, 1)); put({ cols: n }); };
  return (
    <div className="flex gap-2.5 overflow-x-auto" data-el="kanban">
      {cols0.map((c, k) => (
        <section key={k} className="flex min-h-28 w-56 min-w-44 flex-1 flex-col gap-1.5 rounded-xl bg-tint p-2" data-kan-col={k}
          onDragOver={(e) => { if (drag.current) e.preventDefault(); }} onDrop={(e) => { e.preventDefault(); const d = drag.current; drag.current = null; if (d && d[0] !== k) move(d[0], d[1], k); }}>
          <h4 className="m-0 truncate px-1.5 pt-0.5 pb-1 text-[12.5px] font-semibold text-ink-2">{c.title}</h4>
          {cols[k].map((x, i) => (
            <div key={`${i}:${x}`} draggable onDragStart={() => { drag.current = [k, i]; }} onDragEnd={() => { drag.current = null; }}
              className="group/card flex min-h-10 cursor-grab items-center gap-0.5 rounded-lg bg-box py-1.5 pr-1 pl-2.5 text-[13.5px] text-ink" data-kan-card={x}>
              <span className="min-w-0 flex-1 break-words">{x}</span>
              {[['left', ArrowLeft, k - 1], ['right', ArrowRight, k + 1]].map(([d, Icon, to]) => cols0[to] && (
                <Tip key={d} label={t('el.kanban.to', { col: cols0[to].title })}>
                  <button type="button" aria-label={t('el.kanban.to', { col: cols0[to].title })} className={cn(ICON_BTN, 'size-6 opacity-0 group-hover/card:opacity-100 focus-visible:opacity-100')} data-kan-move={d} onClick={() => move(k, i, to)}>
                    <Icon className="size-3.5" strokeWidth={1.8} />
                  </button>
                </Tip>
              ))}
            </div>
          ))}
        </section>
      ))}
    </div>
  );
});

// 달력: 한 달 칸 · 날마다 일정 (대화 안 2개 + '+N', 전체 화면 6개). 색 = 짚은 날 하나만
export const Calendar = createComponentImplementation({
  name: 'Calendar',
  schema: z.object({ title: opt, month: z.string(), events: z.any(), highlight: opt, weight }),
}, ({ props }) => {
  const big = useContext(InFull);
  const [y, m] = props.month.split('-').map(Number);
  const day = (s) => { const d = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return d && +d[1] === y && +d[2] === m ? +d[3] : null; };
  const by = {};
  for (const e of Array.isArray(props.events) ? props.events : []) { const d = day(e.date); if (d) (by[d] ||= []).push(e.title); }
  const hi = day(props.highlight), n = big ? 6 : 2, fmt = new Intl.DateTimeFormat(locale(), { weekday: 'short' });
  const cells = [...Array(new Date(y, m - 1, 1).getDay()).fill(null), ...Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => i + 1)];
  return (
    <div className="flex flex-col gap-1" data-el="calendar">
      <div className="grid grid-cols-7 gap-1 text-center text-[11.5px] text-sub">{Array.from({ length: 7 }, (_, i) => <span key={i}>{fmt.format(new Date(2024, 0, 7 + i)) /* 2024-01-07 = 일요일: 요일 이름을 언어대로 */}</span>)}</div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((d, i) => (d == null ? <span key={i} /> : (
          <div key={i} className={cn('flex min-w-0 flex-col gap-0.5 rounded-lg p-1', big ? 'min-h-24' : 'min-h-16', by[d] && 'bg-tint')} data-cal-day={d} {...(d === hi ? { 'data-hi': '' } : {})}>
            <span className={cn('px-0.5 text-[12px] tabular-nums', d === hi ? 'font-semibold text-run' : 'text-sub')}>{d}</span>
            {(by[d] || []).slice(0, n).map((x, k) => (
              <Tip key={k} label={x}><span className={cn('truncate rounded-md px-1.5 py-0.5 text-[11.5px]', d === hi ? 'bg-run-soft text-run' : 'bg-chip text-ink-2')} data-cal-ev>{x}</span></Tip>
            ))}
            {by[d]?.length > n && <span className="px-1 text-[11px] text-faint tabular-nums">+{by[d].length - n}</span>}
          </div>
        )))}
      </div>
    </div>
  );
});
