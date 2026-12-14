import React, { useContext, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, CircleDot, CornerUpLeft, Flag, Play, Plus, Split, TriangleAlert, X } from 'lucide-react';
import { cn } from 'cn';
import { Tip } from '@/components/Tip';
import { PlanCtx, Field, AnsBubble, NodeModel, MENU_BOX, MENU_ITEM } from './planShared.jsx';
import { NodeBody } from './PlanCard.jsx';
import { WhenButton } from './WhenPop.jsx';
import * as ops from './planOps.js';
import { optKey } from './planRows.js';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 목록 보기 (11-29 Track I): 같은 초안을 위에서 아래로. 편집은 전부 planOps (캔버스와 같은 동작·같은 되돌리기)
 * - 가운데 680 (시안 S2 U8) · 왼쪽 84 = 번호 노드 + 세로 선 (시작점 = 채운 원 ▶, 갈래 = 마름모), 오른쪽 = 머리 + 설명 창과 같은 몸통 (PlanCard.jsx NodeBody) · 시작 줄 = 언제 버튼 → 캔버스와 같은 언제 창
 * - 갈라지는 곳 = 고른 하나만 (번호 노드 양옆 ‹ › · Shift+휠 · 제목 옆 '1 / 4'). 고른 것에 따라 아래 줄이 바뀜
 * - 줄 사이 선에 올리면 + (마우스를 따라감) → [단계 | 갈래 | 있는 노드로 | 끊기] · 번호 노드에 올리면 왼쪽 + = 병렬 하나 더
 * - 줄 계산 = planRows.js listRows (Editor가 계산해 rows로 넘김), 고름(choice)·지도도 Editor가 들고 있음
 * 선택자: [data-plan-list] [data-list-row=id][data-kind][data-on] [data-list-node=id] [data-list-prev] [data-list-next] [data-list-count] [data-list-port]
 *   [data-list-par] [data-list-line=i] [data-list-plus] [data-list-menu] [data-list-act=step|branch|link|cut] [data-list-pick=id] [data-list-loop=id] · 글 칸은 캔버스와 같은 [data-plan-name] [data-plan-text] …
 */
// 모양 (시안 장면 9 목록 보기, planEdit.css에서 옮김): 왼쪽 = 번호 동그라미 + 세로 선 · 오른쪽 = 글 (상자 없음, 밑줄은 가리킬 때만)
const NODE = 'absolute top-0.5 left-[40px] z-[1] grid size-7 cursor-pointer place-items-center rounded-full border-[1.5px] border-faint bg-box text-[12px] font-semibold text-ink tabular-nums';
const SEL = 'border-ink shadow-[0_0_0_3px_color-mix(in_srgb,var(--a-text)_14%,transparent)]';
const NAV = 'absolute top-[7px] grid size-[18px] place-items-center rounded-sm text-sub transition-colors hover:bg-hover hover:text-ink';
const UNDER = 'rounded-none border-b border-transparent bg-transparent text-ink outline-none placeholder:text-faint hover:border-off focus:border-faint';
const IC = 'size-[13px]';
export default function ListView({ nodes, edges, rows: lr, choice, setChoice, act, select }) {
  const ed = useContext(PlanCtx), ro = ed.readOnly;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const sel = nodes.find((n) => n.selected)?.id || null;
  const [line, setLine] = useState(null); // { i, y } 선 위 + 자리
  const [menu, setMenu] = useState(null); // { x, y, from, port, edge?, pick? }
  const ref = useRef(), wheelT = useRef(0);
  // 고른 노드가 보이게 스크롤
  useEffect(() => { if (sel) ref.current?.querySelector(`[data-list-row="${CSS.escape(sel)}"]`)?.scrollIntoView({ block: 'nearest' }); }, [sel, lr.rows.length]);
  useEffect(() => {
    if (!menu) return undefined;
    const down = (e) => { if (!e.target.closest?.('[data-list-menu]')) setMenu(null); }, key = (e) => { if (e.key === 'Escape') setMenu(null); };
    window.addEventListener('pointerdown', down, true); window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', key, true); };
  }, [menu]);

  const cycle = (split, dir) => { const n = split.opts.length; setChoice({ ...choice, [split.key]: optKey(split.opts[(split.idx + dir + n) % n]) }); };
  const openMenu = (e, m) => { e.stopPropagation(); const b = ref.current.getBoundingClientRect(); setMenu({ ...m, x: Math.min(e.clientX - b.left + 8, b.width - 170), y: e.clientY - b.top + ref.current.scrollTop - 8 }); setLine(null); };
  const run = (fn) => { setMenu(null); act(fn); };
  const onLine = (e, i) => { const r = e.currentTarget.getBoundingClientRect(); setLine({ i, y: Math.max(8, Math.min(r.height - 8, e.clientY - r.top)) }); };

  // 줄 하나의 왼쪽 (번호 노드 + 아래 선)
  const gutter = (row, i, next) => {
    const n = row.type === 'node' ? byId.get(row.id) : null, k = n?.data.node.kind;
    const num = n && k === 'step' ? ed.numOf(n.id) : '';
    const lineTo = next ? { edge: next.via?.edge, from: next.via?.from, port: next.via?.port } : (row.type === 'node' && !row.off && lr.tail?.from === row.id ? { from: row.id, port: ops.freePort({ nodes, edges }, row.id) } : null);
    return (
      <div className="group/gut relative w-[84px] shrink-0">
        {!ro && n && k !== 'start' && <Tip label={t('listView.row.addParallel')}><button type="button" className="absolute top-[5px] left-0 grid size-[22px] place-items-center rounded-full bg-tint text-sub opacity-0 transition-opacity snap group-has-[[data-list-node]:hover]/gut:opacity-100 group-has-[[data-list-prev]:hover]/gut:opacity-100 group-has-[[data-list-next]:hover]/gut:opacity-100 hover:bg-ink hover:text-box hover:opacity-100 focus-visible:opacity-100" data-list-par aria-label={t('listView.row.addParallel')} onClick={(e) => { e.stopPropagation(); act((d) => ops.addParallel(d, n.id)); }}><Plus className="size-3" strokeWidth={2} /></button></Tip>}
        {row.split && <Tip label={t('listView.row.prev')}><button type="button" data-k="ib" className={cn(NAV, 'left-[20px]')} data-list-prev aria-label={t('listView.row.prev')} onClick={(e) => { e.stopPropagation(); cycle(row.split, -1); }}><ChevronLeft className="size-3.5" /></button></Tip>}
        {row.type === 'loop'
          ? <Tip label={t('listView.row.loopBack')}><span className={cn(NODE, 'cursor-default border-dashed text-sub')} data-list-node={row.to}><CornerUpLeft className={IC} /></span></Tip>
          : row.off ? <Tip label={t('listView.row.notConnected')}><span data-k="off" className={cn(NODE, 'border-dashed text-warn', row.id === sel && SEL)} data-list-node={row.id} aria-label={t('listView.row.notConnected')} onClick={() => select(row.id)}><TriangleAlert className="size-3" /></span></Tip>
            : <Tip label={k === 'start' ? t('listView.row.kind.start') : k === 'branch' ? t('listView.row.kind.branch') : t('listView.row.kind.step')}><span data-k={`${k}`} className={cn(NODE, k === 'start' && 'border-ink bg-ink text-box', k === 'branch' && 'border-transparent bg-transparent', k !== 'branch' && row.id === sel && SEL)} data-list-node={row.id} onClick={() => select(row.id)}>
              {k === 'start' ? <Play className={cn(IC, 'ml-0.5 fill-current')} /> : k === 'branch' ? <i className={cn('block size-[17px] rotate-45 rounded-[3px] border-[1.5px] border-sub bg-box', row.id === sel && SEL)} /> : num}
            </span></Tip>}
        {row.split && <Tip label={t('listView.row.next')}><button type="button" data-k="ib" className={cn(NAV, 'left-[70px]')} data-list-next aria-label={t('listView.row.next')} onClick={(e) => { e.stopPropagation(); cycle(row.split, 1); }}><ChevronRight className="size-3.5" /></button></Tip>}
        {lineTo && <div className={cn("absolute top-8 left-[43px] w-[22px] cursor-pointer before:absolute before:top-0 before:bottom-0 before:left-2.5 before:w-0.5 before:rounded-[1px] before:content-[''] hover:before:bg-sub", next ? 'bottom-0 before:bg-off' : 'h-[22px] before:bg-[repeating-linear-gradient(to_bottom,var(--a-off)_0_3px,transparent_3px_6px)]')} data-list-line={i} onMouseMove={ro ? undefined : (e) => onLine(e, i)} onMouseLeave={() => setLine(null)}>
          {!ro && line?.i === i && <Tip label={t('listView.row.addHere')}><button type="button" className="absolute left-0 z-[2] grid size-[22px] -translate-y-1/2 place-items-center rounded-full bg-raise text-ink shadow-pop transition-colors hover:bg-ink hover:text-box" data-list-plus style={{ top: line.y }} aria-label={t('listView.row.addHere')} onClick={(e) => openMenu(e, lineTo)}><Plus className="size-3" strokeWidth={2} /></button></Tip>}
        </div>}
      </div>
    );
  };
  // 오른쪽 글 (상자 없음)
  const body = (row) => {
    if (row.type === 'loop') {
      const t = byId.get(row.to)?.data.node;
      return <div data-k="pl-lc" className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 pt-[7px] pb-[18px]" data-list-loop={row.to} onClick={() => select(row.to)}><span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold text-ink"><CornerUpLeft className="size-3" />{ed.numOf(row.to) || (t?.kind === 'branch' ? <Split className="size-3" /> : '')}</span><span className="truncate text-[12px] text-faint">{t?.name || t?.items?.find((x) => x.text.trim())?.text || ''}</span></div>;
    }
    const n = byId.get(row.id), node = n.data.node, id = n.id, br = node.kind === 'branch';
    const set = (patch, typing = false) => ed.update(id, patch, typing); // typing = 글자 입력 (Plan.jsx와 같음)
    const head = <>
      {row.split && <Tip label={t('listView.row.splitCount')}><span className="inline-flex h-[18px] shrink-0 items-center rounded-full bg-tint px-1.5 text-[11px] text-sub tabular-nums" data-list-count>{row.split.idx + 1} / {row.split.opts.length}</span></Tip>}
      {(row.via?.port === 'yes' || row.via?.port === 'no') && <span className="shrink-0 text-[11px] text-faint" data-list-port={row.via.port}>{ops.PORT_LABEL[row.via.port]}</span>}
    </>;
    if (node.kind === 'start') {
      return <div data-k="pl-lc" className="min-w-0 flex-1 pt-0.5 pb-[18px]" onClick={() => select(id)}><div className="flex min-h-7 min-w-0 items-center gap-2">{!ed.byAi && <WhenButton when={node.when || null} ro={ro} onSet={(when) => set({ when })} className="inline-flex h-7 items-center gap-1.5 rounded-full bg-chip px-2.5 text-[12.5px] text-ink transition-colors snap enabled:hover:bg-chip-hover" />}</div></div>;
    }
    return (
      <div data-k="pl-lc" className={cn('group/lc min-w-0 flex-1 pt-[3px] pb-[18px]', row.off && row.id !== sel && 'opacity-[.72] focus-within:opacity-100')} onClick={() => select(id)}>
        <div className="flex min-h-7 min-w-0 items-center gap-2">
          <Field className={cn(UNDER, 'h-[26px] max-w-full min-w-12 flex-[0_1_auto] px-0.5 text-[14px] font-semibold [field-sizing:content] placeholder:font-medium', ro && 'cursor-default')} data-plan-name value={node.name || ''} maxLength={60} placeholder={br ? t('listView.row.kind.branch') : t('listView.row.kind.step')} aria-label={t('common.name')} readOnly={ro} onValue={(name) => set({ name }, true)} onFocus={() => select(id)} />
          {head}
          <NodeModel id={id} node={node} ed={ed} className="h-[22px] px-1.5" />
          {!br && <AnsBubble id={id} node={node} ed={ed} />}
          {!ro ? <Tip label={t('listView.pause.title')}><button type="button" data-k={`${node.pause ? 'on' : ''}`} className={cn('grid size-[22px] shrink-0 place-items-center rounded-full transition-[opacity,background-color] snap', node.pause ? 'bg-warn-soft text-warn-fill' : 'text-faint opacity-0 group-hover/lrow:opacity-100 hover:bg-hover hover:text-ink focus-visible:opacity-100')} data-plan-pause aria-pressed={!!node.pause} aria-label={t('listView.pause.ariaLabel')} onClick={(e) => { e.stopPropagation(); set({ pause: !node.pause }); }}><Flag className="size-3" /></button></Tip>
            : node.pause ? <span data-k="on" className="grid size-[22px] shrink-0 place-items-center rounded-full bg-warn-soft text-warn-fill"><Flag className="size-3" /></span> : null}
        </div>
        <div className="pt-1.5" onFocus={() => select(id)}><NodeBody id={id} node={node} ed={ed} /></div>
      </div>
    );
  };
  const onWheel = (e, split) => { if (!split || !e.shiftKey) return; const now = Date.now(); if (now < wheelT.current) return; wheelT.current = now + 250; cycle(split, (e.deltaY || e.deltaX) > 0 ? 1 : -1); };
  const main = lr.rows.filter((x) => !x.off), off = lr.rows.filter((x) => x.off);
  const ROW = 'group/lrow relative flex min-h-[46px] items-stretch gap-2.5';
  const others = menu?.pick ? nodes.filter((n) => n.id !== menu.from && n.data.node.kind !== 'start') : [];
  return (
    <div data-k={`${ro ? 'ro' : ''}`} className="absolute inset-0 overflow-auto bg-box outline-none" ref={ref} data-plan-list tabIndex={-1}>
      <div className="mx-auto max-w-[680px] px-5 pt-16 pb-[156px]">{/* 아래 여백 = 왼쪽 아래 지도 위까지 스크롤 */}
      {main.map((row, i) => (
        <div key={row.type === 'loop' ? `loop:${row.to}` : row.id} data-k={`${row.type} ${row.id && row.id === sel ? 'on' : ''}`} className={ROW} data-list-row={row.id || `loop:${row.to}`} data-kind={row.kind || 'loop'}
          {...(row.id && row.id === sel ? { 'data-on': '' } : {})} onWheel={(e) => onWheel(e, row.split)}>
          {gutter(row, i, main[i + 1])}
          {body(row)}
        </div>
      ))}
      {off.length > 0 && <div className="mt-1 mb-[18px] ml-[40px] h-px bg-line" aria-hidden="true" />}
      {off.map((row) => (
        <div key={row.id} data-k={`off ${row.kind} ${row.id === sel ? 'on' : ''}`} className={ROW} data-list-row={row.id} data-kind={row.kind} data-plan-off="" {...(row.id === sel ? { 'data-on': '' } : {})}>
          {gutter(row, -1, null)}
          {body(row)}
        </div>
      ))}
      </div>
      {menu && (
        <div className={cn(MENU_BOX, 'absolute z-20 max-h-[260px] min-w-[150px] overflow-auto')} role="menu" data-list-menu style={{ left: menu.x, top: menu.y }}>
          {!menu.pick ? <>
            <button type="button" role="menuitem" className={MENU_ITEM} data-list-act="step" onClick={() => run((d) => (menu.edge ? ops.insertOnEdge(d, menu.edge, 'step') : ops.addAfter(d, menu.from, 'step', menu.port)))}><CircleDot className="size-4" strokeWidth={1.8} />{t('listView.row.kind.step')}</button>
            <button type="button" role="menuitem" className={MENU_ITEM} data-list-act="branch" onClick={() => run((d) => (menu.edge ? ops.insertOnEdge(d, menu.edge, 'branch') : ops.addAfter(d, menu.from, 'branch', menu.port)))}><Split className="size-4" strokeWidth={1.8} />{t('listView.row.kind.branch')}</button>
            <Tip label={t('listView.menu.linkToExistingTitle')} side="right"><button type="button" role="menuitem" className={MENU_ITEM} data-list-act="link" onClick={() => setMenu({ ...menu, pick: true })}><CornerUpLeft className="size-4" strokeWidth={1.8} />{t('listView.menu.linkToExisting')}</button></Tip>
            {menu.edge && <Tip label={t('listView.menu.disconnectTitle')} side="right"><button type="button" role="menuitem" className={MENU_ITEM} data-list-act="cut" onClick={() => run((d) => ops.disconnect(d, menu.edge))}><X className="size-4" strokeWidth={1.8} />{t('listView.menu.disconnect')}</button></Tip>}
          </> : others.length ? others.map((n) => (
            <button key={n.id} type="button" role="menuitem" className={MENU_ITEM} data-list-pick={n.id} onClick={() => run((d) => ops.connect(d, menu.from, menu.port, n.id))}>
              <span data-k={`${n.data.node.kind}`} className="inline-flex h-[18px] min-w-5 shrink-0 items-center justify-center rounded-sm bg-sel px-1 text-[11px] font-semibold text-sub">{n.data.node.kind === 'branch' ? <Split className="size-[11px]" /> : ed.numOf(n.id) || <TriangleAlert className="size-[11px]" />}</span><span className="truncate">{n.data.node.name || n.data.node.items?.find((x) => x.text.trim())?.text || ''}</span>
            </button>)) : <span className="px-2.5 py-1.5 text-faint">-</span>}
        </div>
      )}
    </div>
  );
}
