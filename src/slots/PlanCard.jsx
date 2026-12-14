import React, { useContext, useEffect, useRef, useState } from 'react';
import { AlignLeft, CalendarDays, ChevronDown, CircleDot, File, Flag, Hash, Image, Link, ListChecks, Plus, Sparkles, Split, SquareCheck, TriangleAlert, Type, X } from 'lucide-react';
import { cn } from 'cn';
import { Tip } from '@/components/Tip';
import { StatusMark, CHIP_STATE } from '../status.jsx';
import { api } from './awUtil.js';
import { ME } from '../me.js';
import { ICONS, iconOf, Glyph, TAILS } from './nodeIcons.jsx';
import { itemType, itemMenuValue } from '../../shared/plan.mjs';
import { FORM_TYPES } from '../../shared/genuiForm.mjs';
import { ANSWER } from '../../shared/terms.mjs';
import { LiveMd } from './LiveMd.jsx';
import { PlanCtx, Field, NodeModel, ANS_ICON, TOOL } from './planShared.jsx';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 노드 설명 창 (S2 U1 · 시안 components/Flow.jsx NodeCard·NodeBody). 캔버스 옆 창 · 목록 보기 줄 몸통 · (S3) 대화 단계 팝오버가 같이 씀
 * - 머리(아이콘·이름·상태·깃발·닫기)와 발(답변 형식·모델)은 고정, 가운데만 스크롤
 * - 몸통 = 할 일 상자 → 자료 · 규칙 · 빈칸 · 결과 (저장 모양 items 그대로, 보이는 묶음만 종류별). 빈 칸 = 그 자리 옅은 점선
 *   새 줄은 바로 쓰는 중으로 열리고, 비운 채 그 줄 밖을 누르면 사라짐 (메뉴 안 누름 제외)
 * - 편집기 밖(PlanCtx 없음) = 보기 전용
 * 실제만 (유지): 번호 배지·안 닿음 배지 · 줄 우클릭 = 칸 종류 메뉴(빈칸 필수·선택) · 줄마다 지우기 X · 고르기 보기(options) · 아이콘 AI 고르기 · 모델 '대화 설정 따름'
 * 선택자: [data-plan-card=id][data-kind] · [data-plan-name] [data-plan-pause] [data-plan-side-close] · [data-plan-part=종류] [data-plan-item=i][data-plan-type]
 *   [data-plan-text] [data-plan-label] [data-plan-rule-label] [data-plan-format] [data-plan-options] [data-plan-item-del] [data-plan-item-add=종류] · [data-plan-ans] (발)
 *   글 칸 = LiveMd ([data-lmd], .value · .cmView)
 */
const RO = { readOnly: true, numOf: () => '', off: () => false };
const PARTS = ['ref', 'rule', 'blank', 'out'];
const TAIL_D = Object.fromEntries(TAILS);
export const FORM_ICON = { text: Type, long: AlignLeft, number: Hash, choice: CircleDot, multi: ListChecks, check: SquareCheck, date: CalendarDays, link: Link, file: File, image: Image };
const ruleLabels = () => [t('plan.rule.skill'), t('plan.rule.ban'), t('plan.rule.must'), ''];
const empty = (it) => (itemType(it.type) === 'blank' ? !it.label?.trim() && !it.text.trim() : !it.text.trim());
const NUM = 'inline-flex h-5 min-w-5 shrink-0 items-center justify-center gap-[3px] rounded-sm bg-sel px-[5px] text-[11px] font-semibold text-sub tabular-nums';

// 아이콘 고르기: 찾기 + AI가 고르기 (앱 AI, server/plansimple.mjs /api/plan/icon)
function IconPick({ node, onPick, size }) {
  const [open, setOpen] = useState(false), [qs, setQs] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const ref = useRef();
  useEffect(() => {
    if (!open) return undefined;
    const down = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); }, esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    document.addEventListener('pointerdown', down, true); document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('keydown', esc, true); };
  }, [open]);
  const cur = iconOf(node), s = qs.trim().toLowerCase(), list = Object.keys(ICONS).filter((k) => !s || k.includes(s) || t(`plan.icon.${k}`).toLowerCase().includes(s));
  const pick = (k) => { onPick(k); setOpen(false); };
  const ai = () => { setBusy(true); setErr(''); api('POST', '/api/plan/icon', { as: ME, node }).then((x) => pick(x.icon)).catch((e) => setErr(e.reason || e.message)).finally(() => setBusy(false)); };
  return (
    <div data-k="pl-ipick" className="relative shrink-0" ref={ref}>
      <Tip label={t('plan.icon.pick')}><button type="button" className="grid place-items-center rounded-full bg-chip text-ink-2 transition-colors snap hover:bg-chip-hover aria-expanded:bg-sel" style={{ width: size, height: size }} data-plan-icon-btn aria-haspopup="dialog" aria-expanded={open} aria-label={t('plan.icon.pick')} onClick={() => setOpen((x) => !x)}><Glyph d={ICONS[cur]} size={18} sw={1.7} /></button></Tip>
      {open && <div className="absolute left-0 z-[12] flex w-[256px] flex-col gap-2 rounded-xl bg-raise p-2 shadow-pop animate-in fade-in-0 zoom-in-95 snap" style={{ top: size + 6 }} data-plan-icon-pop role="dialog" aria-label={t('plan.icon.pick')}>
        <div className="flex items-center gap-1"><input className="h-8 min-w-0 flex-1 rounded-lg bg-tint px-2.5 text-[13px] text-ink outline-none placeholder:text-faint" data-plan-icon-q autoFocus value={qs} placeholder={t('plan.icon.find')} aria-label={t('plan.icon.find')} onChange={(e) => setQs(e.target.value)} />
          <Tip label={t('plan.icon.ai')}><button type="button" data-k="ib" className={TOOL} data-plan-icon-ai disabled={busy || !node.items.some((i) => i.text.trim()) && !node.name} aria-label={t('plan.icon.ai')} onClick={ai}>{busy ? <StatusMark st={{ s: 'working' }} tip={t('plan.icon.ai')} /> : <Sparkles className="size-4" strokeWidth={1.8} />}</button></Tip></div>
        {err && <div className="text-[12px] text-err" role="alert">{err}</div>}
        <div className="grid grid-cols-6 gap-1">{list.map((k) => <Tip key={k} label={t(`plan.icon.${k}`)}><button type="button" data-k={k === cur ? 'on' : ''} className="grid h-9 place-items-center rounded-lg text-sub transition-colors hover:bg-hover hover:text-ink aria-pressed:bg-sel aria-pressed:text-ink" data-plan-icon-pick={k} aria-pressed={k === cur} aria-label={t(`plan.icon.${k}`)} onClick={() => pick(k)}><Glyph d={ICONS[k]} size={17} sw={1.7} /></button></Tip>)}</div>
      </div>}
    </div>
  );
}

// 글 한 칸 = md 라이브 (커서 없는 곳은 꾸밈·칩) · md 아닌 칸은 한 줄 (Enter = 끝)
function Text({ value, onChange, ro, md, autoFocus, className, ...rest }) {
  return <LiveMd value={value} onChange={onChange} single={!md} editable={!ro} autoFocus={autoFocus} className={cn('nodrag nowheel min-h-[24px] w-full min-w-0 leading-[1.6]', !ro && 'cursor-text', className)} {...rest} />;
}

// 답변 형식 칩 (발 왼쪽): 아이콘 + 이름 + ▾ → 편집기의 답변 형식 메뉴 (ed.openAns). 갈래·병렬 묶음 안 단계 = 없음 (그냥 고정)
function AnsPick({ id, node, ed, compact }) {
  const v = node.answer === 'none' ? 'short' : node.answer || '', Ic = ANS_ICON[v], name = ANSWER[v].name, ro = ed.readOnly || !ed.openAns;
  return <Tip label={t('planShared.answerFormatNamed', { name })}><button type="button" data-k={`pl-ans ${v ? 'set' : ''}`} className={cn('flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2 text-[13px] font-medium text-sub transition-colors snap enabled:hover:bg-hover enabled:hover:text-ink aria-expanded:bg-sel', ro && 'cursor-default')}
    data-plan-ans={v} disabled={ro} aria-haspopup="menu" aria-label={t('planShared.answerFormatNamed', { name })} onClick={(e) => { e.stopPropagation(); ed.openAns([id], e.currentTarget); }}>
    <Ic size={15} />{!compact && name}{!ro && <ChevronDown className="size-3 opacity-70" />}</button></Tip>;
}

export default function PlanCard({ id, node, onClose, compact = false, focus }) {
  const ed = useContext(PlanCtx) || RO, ro = ed.readOnly;
  const set = (patch, typing = false) => ed.update?.(id, patch, typing);
  const br = node.kind === 'branch', off = ed.off(id), st = CHIP_STATE[ed.st?.[id]];
  return (
    <div className={cn('flex min-h-0 flex-col text-ink', compact ? 'text-[13px]' : 'h-full text-[14px]')} data-plan-card={id} data-kind={node.kind} {...(off ? { 'data-plan-off': '' } : {})}>
      <div data-k="pl-node-h" className={cn('flex shrink-0 items-start gap-2', compact ? 'px-3.5 pt-3.5 pb-2.5' : 'px-4 pt-4 pb-3')}>
        {br ? <span className="grid shrink-0 place-items-center rounded-full bg-chip text-ink-2" style={{ width: compact ? 32 : 38, height: compact ? 32 : 38 }}><Split className="size-[18px]" strokeWidth={1.7} /></span>
          : ro ? <span className="grid shrink-0 place-items-center rounded-full bg-chip text-ink-2" style={{ width: compact ? 32 : 38, height: compact ? 32 : 38 }}><Glyph d={ICONS[iconOf(node)]} size={18} sw={1.7} /></span>
            : <IconPick node={node} onPick={(icon) => set({ icon })} size={compact ? 32 : 38} />}
        {off ? <Tip label={t('plan.node.notConnectedToStart')}><span data-k="pl-num" className={cn(NUM, 'mt-2.5 border border-dashed border-faint bg-transparent text-warn')} aria-label={t('plan.node.notConnectedToStart')}>{br ? <Split className="size-3" /> : <TriangleAlert className="size-3" />}</span></Tip>
          : !br && ed.numOf(id) ? <Tip label={t('plan.node.step')}><span data-k="pl-num" className={cn(NUM, 'mt-2.5')}>{ed.numOf(id)}</span></Tip> : null}
        <Field as="textarea" rows={1} className={cn('nodrag min-w-0 flex-1 resize-none self-center bg-transparent leading-[1.35] font-semibold text-ink outline-none [field-sizing:content] placeholder:text-faint', compact ? 'text-[14px]' : 'text-[16px] tracking-[-.01em]', ro && 'cursor-default')}
          data-plan-name value={node.name || ''} maxLength={60} placeholder={br ? t('plan.node.branch') : t('plan.node.step')} aria-label={t('common.name')} readOnly={ro} onValue={(name) => set({ name }, true)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.blur(); } }} />
        {st && <span className="mt-2 shrink-0"><StatusMark st={{ s: st }} /></span>}
        {!br && (!ro ? <Tip label={t('plan.pause.tooltip')}><button type="button" data-k={`ib ${node.pause ? 'on' : ''}`} className={cn(TOOL, 'mt-[3px]', node.pause && 'bg-warn-soft text-warn-fill hover:bg-warn-soft hover:text-warn-fill')} data-plan-pause aria-pressed={!!node.pause} aria-label={t('plan.pause.label')} onClick={() => set({ pause: !node.pause })}><Flag className={cn('size-4', node.pause && 'fill-current')} strokeWidth={1.8} /></button></Tip>
          : node.pause ? <Tip label={t('plan.pause.tooltip')}><span data-k="on" className="mt-[3px] grid size-8 shrink-0 place-items-center rounded-lg bg-warn-soft text-warn-fill" data-plan-pause-mark aria-label={t('plan.pause.label')}><Flag className="size-4 fill-current" strokeWidth={1.8} /></span></Tip> : null)}
        {onClose && <Tip label={t('plan.node.close')}><button type="button" data-k="ib" className={cn(TOOL, 'mt-[3px]')} data-plan-side-close aria-label={t('plan.node.close')} onClick={onClose}><X className="size-4" /></button></Tip>}
      </div>
      <div data-k="pl-card-body" className={cn('flex min-h-0 flex-col', compact ? 'nodrag px-3.5 pb-2' : 'scroll-soft nowheel flex-1 overflow-y-auto overscroll-contain px-4 pb-3')}>
        <NodeBody id={id} node={node} ed={ed} focus={focus} />
      </div>
      <div data-k="pl-node-f" className={cn('flex shrink-0 items-center gap-1', compact ? 'px-2 pb-2' : 'px-3 pt-1 pb-3')}>
        {!br && !ed.par?.(id) && <AnsPick id={id} node={node} ed={ed} compact={compact} />}
        <span data-k="pl-f-sp" className="flex-1" />
        <NodeModel id={id} node={node} ed={ed} />
      </div>
    </div>
  );
}

// 몸통 = 할 일(배경 상자) + 자료·규칙·빈칸·결과 (라벨 왼쪽 60, 줄은 아래로). 설명 창과 목록 보기가 같이 씀
// focus = 그 칸에 새 줄 하나 바로 쓰기 (꼬다리 두 번 누름)
export function NodeBody({ id, node, ed, focus }) {
  const ro = ed.readOnly, br = node.kind === 'branch';
  const [fresh, setFresh] = useState(null); // 새 줄 번호 = 바로 쓰는 중
  const live = useRef(); live.current = { node, ed };
  const set = (patch, typing = false) => ed.update(id, patch, typing);
  const setItem = (i, patch, typing = false) => set((cur) => ({ items: cur.items.map((x, j) => (j === i ? { ...x, ...patch } : x)) }), typing);
  const add = (p) => { setFresh(live.current.node.items.length); set((cur) => ({ items: [...cur.items, p === 'blank' ? { type: 'blank', label: '', text: '' } : { type: p, text: '' }] })); };
  useEffect(() => { if (focus && !ro && !br) add(focus); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // 비운 줄 = 그 줄 밖을 누르면 사라짐 (할 일 상자는 그대로)
    if (ro) return undefined;
    const down = (e) => {
      if (e.target.closest?.('[data-plan-pick-menu],[data-plan-tag-menu],[data-plan-ans-menu],[role=menu]')) return;
      const { node: cur } = live.current, here = e.target.closest?.(`[data-plan-card-body="${CSS.escape(id)}"] [data-plan-item]`)?.dataset.planItem;
      const drop = cur.items.map((it, i) => itemType(it.type) !== 'query' && String(i) !== here && empty(it));
      if (drop.some(Boolean)) live.current.ed.update(id, (n) => ({ items: n.items.filter((_, i) => !drop[i]) }));
    };
    document.addEventListener('pointerdown', down, true);
    return () => document.removeEventListener('pointerdown', down, true);
  }, [ro, id]);
  const rows = node.items.map((it, i) => ({ it, i, p: itemType(it.type) }));
  const reqs = rows.filter((r) => r.p === 'query');
  const pickRule = (i, it, el) => {
    const opts = ruleLabels(), cur = it.label || '';
    ed.openPick?.({ el, k: 'rule', cur, items: [...(opts.includes(cur) ? [] : [{ v: cur, name: cur }]), ...opts.map((v) => ({ v, name: v || t('plan.rule.none') }))], onPick: (label) => setItem(i, { label }) });
  };
  const pickFormat = (i, it, el) => ed.openPick?.({ el, k: 'format', cur: it.format || 'text', items: FORM_TYPES.map((v) => ({ v, name: t(`plan.format.${v}`), Icon: FORM_ICON[v] })), onPick: (v) => setItem(i, { format: v === 'text' ? undefined : v }) });
  const rowOf = ({ it, i, p }) => {
    const f = fresh === i, F = FORM_ICON[it.format || 'text'] || Type, fmt = it.format || 'text';
    return (
      <div key={i} data-k="pl-item" className="group/item flex min-h-[24px] min-w-0 items-start gap-2.5 border-l-2 border-off pl-2.5 text-ink-2" data-plan-item={i} data-plan-type={itemMenuValue(it)}
        onContextMenu={ro || !ed.openTag ? undefined : (e) => { e.preventDefault(); e.stopPropagation(); ed.openTag(id, i, e.currentTarget); }}>
        {p === 'rule' && <button type="button" className={cn('h-[24px] max-w-[72px] min-w-[34px] shrink-0 truncate rounded-md text-left text-[12.5px] text-sub enabled:hover:text-ink', !it.label && 'text-faint')} data-plan-rule-label={it.label || ''} disabled={ro} aria-haspopup="menu" aria-label={t('plan.rule.label')}
          onClick={(e) => pickRule(i, it, e.currentTarget)}>{it.label || t('plan.rule.label')}</button>}
        {p === 'blank' && <Tip label={t(`plan.format.${fmt}`)}><button type="button" className="grid size-[24px] shrink-0 place-items-center rounded-md bg-chip text-sub enabled:hover:text-ink" data-plan-format={fmt} disabled={ro} aria-haspopup="menu" aria-label={t(`plan.format.${fmt}`)} onClick={(e) => pickFormat(i, it, e.currentTarget)}><F className="size-3.5" strokeWidth={1.9} /></button></Tip>}
        {p === 'blank' ? (
          <div className="flex min-w-0 flex-1 flex-col">
            <Text className="text-[12.5px] text-sub" data-plan-label value={it.label || ''} ro={ro} autoFocus={f} placeholder={t('plan.node.blankLabel')} label={t('plan.node.blankLabel')} onChange={(label) => setItem(i, { label }, true)} />
            <Text data-plan-text value={it.text} ro={ro} label={it.label || t('item.blank.name')} onChange={(text) => setItem(i, { text }, true)} />
            {(fmt === 'choice' || fmt === 'multi') && <Field className="nodrag h-6 rounded-md bg-tint px-2 text-[12px] text-ink outline-none placeholder:text-faint" data-plan-options value={(it.options || []).join(', ')} placeholder={t('plan.format.options')} aria-label={t('plan.format.options')} readOnly={ro}
              onValue={(s) => setItem(i, { options: s.split(/\s*,\s*/).filter(Boolean) }, true)} />}
          </div>
        ) : <Text md className="flex-1" data-plan-text value={it.text} ro={ro} autoFocus={f} label={t(`item.${p}.name`)} onChange={(text) => setItem(i, { text }, true)} />}
        {!ro && <Tip label={t('plan.node.deleteLine')}><button type="button" data-k="ib" className="grid size-6 shrink-0 place-items-center rounded-md text-faint opacity-0 transition-opacity snap hover:bg-hover hover:text-ink group-hover/item:opacity-100 focus-visible:opacity-100" data-plan-item-del aria-label={t('plan.node.deleteLine')} onClick={() => set((cur) => ({ items: cur.items.filter((_, j) => j !== i) }))}><X className="size-3" /></button></Tip>}
      </div>
    );
  };
  return (
    <div className="flex min-w-0 flex-col" data-plan-card-body={id}>
      <div data-k="pl-req" className="flex flex-col gap-1 rounded-xl bg-tint px-3.5 py-3 text-ink" data-plan-part="query">
        {(reqs.length ? reqs : [null]).map((r) => r
          ? <div key={r.i} data-plan-item={r.i} data-plan-type="query" onContextMenu={ro || !ed.openTag ? undefined : (e) => { e.preventDefault(); e.stopPropagation(); ed.openTag(id, r.i, e.currentTarget); }}><Text md data-plan-text value={r.it.text} ro={ro} placeholder={br ? t('plan.card.branchReq') : t('plan.card.req')} label={t('item.query.name')} onChange={(text) => setItem(r.i, { text }, true)} /></div>
          : <Text key="new" md data-plan-text value="" ro={ro} placeholder={br ? t('plan.card.branchReq') : t('plan.card.req')} label={t('item.query.name')} onChange={(text) => set((cur) => ({ items: [{ type: 'query', text }, ...cur.items] }), true)} />)}
      </div>
      {PARTS.map((p) => {
        const mine = rows.filter((r) => r.p === p), has = mine.length > 0, name = t(`item.${p}.name`);
        if ((ro || br) && !has) return null;
        return (
          <section key={p} data-plan-part={p} className="grid grid-cols-[60px_minmax(0,1fr)] gap-x-3 pt-3.5">
            <h4 className={cn('m-0 flex h-[24px] items-center gap-1.5 text-[12.5px] font-medium', has ? 'text-sub' : 'text-faint')}><Glyph d={TAIL_D[p]} size={14} sw={1.9} />{name}</h4>
            {has ? (
              <div className="flex min-w-0 flex-col gap-1.5">
                {mine.map(rowOf)}
                {!ro && <Tip label={t('plan.node.addItem')}><button type="button" data-k="ib" className="grid size-6 place-items-center rounded-md text-faint transition-colors hover:bg-hover hover:text-ink" data-plan-item-add={p} aria-label={t('plan.card.addTo', { v: name })} onClick={() => add(p)}><Plus className="size-3.5" /></button></Tip>}
              </div>
            ) : <button type="button" className="h-[24px] w-full rounded-md border border-dashed border-[color-mix(in_srgb,var(--a-off)_55%,transparent)] transition-colors hover:border-off" data-plan-item-add={p} aria-label={t('plan.card.addTo', { v: name })} onClick={() => add(p)} />}
          </section>
        );
      })}
    </div>
  );
}
