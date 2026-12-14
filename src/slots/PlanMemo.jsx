// 배경 메모 (노드 v2 N3, 저장 = plan.memos, shared/plan.mjs cleanMemos): 흐름 아님 (번호·지도·실행·AI 글에 안 들어감)
// 캔버스에서는 React Flow 노드 type 'memo' (옮기기·고르기·지우기·되돌리기 = 노드와 같은 길). data.node = {id, kind:'memo', text, color?, size?, items:[]}
// S2 U6 (시안 Flow.jsx 메모·MemoCard): 글 = md 라이브 · 고치기 = 연필 누른 뒤만 (새 메모 = 바로) · 고르면 위 줄 [연필 · 화면 맞추기]
//   크기 = 안 보이는 가장자리 8방향 (최소 80×48) · 글 크기 작게·보통·크게 · 색 6가지 (우클릭 메뉴·메모 창) · 두 번 누름 = 메모 창 (설명 창 자리)
// selector: [data-plan-memo=id][data-size] [data-plan-pin] [data-plan-memo-text] [data-plan-memo-edit] [data-plan-memo-focus]
//   메모 창 [data-plan-memo-card=id] [data-plan-memo-card-text] [data-plan-memo-tools] [data-plan-memo-tool=text|style|list|color] [data-plan-memo-cmd=h1|…] [data-plan-memo-size=s|m|l] [data-plan-memo-color=none|yellow|…]
import React, { useContext, useEffect, useRef, useState } from 'react';
import { NodeResizer } from '@xyflow/react';
import { ALargeSmall, Bold, Check, ChevronDown, ChevronRight, Focus, Heading1, Heading2, Heading3, Italic, List, ListOrdered, ListTodo, Pencil, Pilcrow, Pin, Strikethrough, TextQuote, Type, Underline, X } from 'lucide-react';
import { cn } from 'cn';
import { Tip } from '@/components/Tip';
import { PlanCtx, MENU_BOX, MENU_ITEM, TOOL } from './planShared.jsx';
import { LiveMd, mdCmd } from './LiveMd.jsx';
import { MEMO_COLORS } from '../../shared/plan.mjs';
import { t } from '../../shared/i18n/index.mjs';

export const MEMO = { w: 220, h: 96 }; // 새 메모 크기 (시안 817)
// 메모 바탕 (시안 MEMO_BG: 선 대신 밝기, 옅은 색만). 키 = shared/plan.mjs MEMO_COLORS (6색 유지, 주인 답 Q4)
const BG = { '': 'bg-tint', yellow: 'bg-warn-soft', blue: 'bg-run-soft', green: 'bg-ok-soft', pink: 'bg-err-soft', gray: 'bg-chip' };
export const MEMO_OPTS = ['', ...MEMO_COLORS].map((k) => ({ k, cls: BG[k], label: t(`plan.memo.c.${k || 'none'}`) }));
const PX = { s: 12.5, m: 14, l: 16.5 }; // 글 크기 (시안 MEMO_SIZE)
export const isMemo = (n) => n.type === 'memo';
export const memoRf = (m) => ({ id: m.id, type: 'memo', position: { x: m.pos.x, y: m.pos.y }, width: m.w, height: m.h, zIndex: -1, data: { node: { id: m.id, kind: 'memo', text: m.text, ...(m.color ? { color: m.color } : {}), ...(m.size ? { size: m.size } : {}), ...(m.pinned ? { pinned: true } : {}), items: [] } } });
export const memoOut = (n) => ({ id: n.id, text: n.data.node.text || '', pos: { x: Math.round(n.position.x), y: Math.round(n.position.y) }, w: Math.round(n.width ?? n.measured?.width ?? MEMO.w), h: Math.round(n.height ?? n.measured?.height ?? MEMO.h), ...(n.data.node.color ? { color: n.data.node.color } : {}), ...(n.data.node.size && n.data.node.size !== 'm' ? { size: n.data.node.size } : {}), ...(n.data.node.pinned ? { pinned: true } : {}) });
const BAR_BTN = 'grid size-7 place-items-center rounded-lg text-sub transition-colors snap hover:bg-hover hover:text-ink';
const SWATCH = 'size-4 shrink-0 rounded-full shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--a-text)_18%,transparent)]';

export default function MemoNode({ id, data, selected }) {
  const ed = useContext(PlanCtx), m = data.node, ro = ed.readOnly, editing = !ro && ed.memoEdit === id;
  return (
    <div className={cn('relative size-full rounded-2xl px-4 py-3 leading-[1.55] text-ink-2', BG[m.color || ''], selected && 'shadow-[0_0_0_1.5px_var(--a-text)]')} style={{ fontSize: PX[m.size || 'm'] }} data-plan-memo={id} data-size={m.size || 'm'}>
      {/* 크기 조절 = 안 보이는 가장자리·모서리 (마우스 모양만, 시안 HANDLES) */}
      <NodeResizer isVisible={!ro && !editing && !ed.cards} minWidth={80} minHeight={48} maxWidth={2000} maxHeight={2000} handleClassName="!size-3 !border-0 !bg-transparent" lineClassName="!border-transparent" onResizeStart={ed.dragStart} onResizeEnd={ed.dragEnd} />
      {m.pinned && <span className="absolute -top-2 -left-2 z-[2] grid size-5 place-items-center rounded-full bg-box text-sub shadow-soft" data-plan-pin><Pin className="size-3" strokeWidth={2.2} /></span>}{/* 고정 표시 (시안 909) */}
      {selected && !editing && ed.sel1 === id && <div className="nodrag absolute inset-x-0 -top-9 flex h-7 items-center gap-2">
        {!ro && <Tip label={t('plan.memo.edit')}><button type="button" className={BAR_BTN} data-plan-memo-edit aria-label={t('plan.memo.edit')} onClick={() => ed.editMemo(id)}><Pencil className="size-4" strokeWidth={1.8} /></button></Tip>}
        <span className="flex-1" />
        <Tip label={t('plan.memo.focus')}><button type="button" className={BAR_BTN} data-plan-memo-focus aria-label={t('plan.memo.focus')} onClick={() => ed.focusOn(id)}><Focus className="size-4" strokeWidth={1.8} /></button></Tip>
      </div>}
      <LiveMd value={m.text || ''} onChange={(text) => ed.update(id, { text }, true)} editable={editing} autoFocus={editing} onBlur={() => { if (editing) ed.editMemo(null); }} label={t('plan.memo.label')} data-plan-memo-text
        className={cn('h-full overflow-hidden', editing ? 'nodrag nowheel cursor-text' : 'pointer-events-none')} />
    </div>
  );
}

// 메모 창 (메모 두 번 누름, 설명 창 자리): 그 메모를 크게 + 아래 가운데 떠 있는 도구 4개 (글자 ▸ 제목·본문·크기 · 꾸밈 · 목록 · 색). 도구를 누르면 그 위에 고르는 목록
const TOOLS = {
  text: [Type, [['h1', Heading1], ['h2', Heading2], ['h3', Heading3], ['p', Pilcrow]]],
  style: [Bold, [['b', Bold, 'Ctrl+B'], ['i', Italic, 'Ctrl+I'], ['u', Underline, 'Ctrl+U'], ['s', Strikethrough]]],
  list: [List, [['ul', List], ['ol', ListOrdered], ['task', ListTodo], ['quote', TextQuote]]],
};
export function MemoCard({ id, node, onClose }) {
  const ed = useContext(PlanCtx), ro = ed.readOnly, view = useRef(null), bar = useRef(null), size = node.size || 'm';
  const [tool, setTool] = useState(null), [sub, setSub] = useState(false);
  useEffect(() => { // 도구 목록 닫기 = 바깥 누름 · Esc (Esc 순서: 목록 먼저, 창은 그다음)
    if (!tool) return undefined;
    const down = (e) => { if (!bar.current?.contains(e.target)) setTool(null); };
    const esc = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setTool(null); view.current?.focus(); } };
    document.addEventListener('pointerdown', down, true); window.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', esc, true); };
  }, [tool]);
  useEffect(() => setSub(false), [tool]);
  const set = (patch) => ed.update(id, patch);
  const cmd = (k) => { setTool(null); mdCmd(view.current, k); };
  const open = (k) => setTool((x) => (x === k ? null : k));
  const tb = 'flex h-9 items-center gap-0.5 rounded-full px-2.5 text-sub transition-colors snap hover:bg-hover hover:text-ink aria-expanded:bg-sel aria-expanded:text-ink';
  const btn = (k, icon) => <Tip label={t(`plan.memo.tool.${k}`)}><button type="button" className={tb} data-plan-memo-tool={k} aria-haspopup="menu" aria-expanded={tool === k} aria-label={t(`plan.memo.tool.${k}`)} onMouseDown={(e) => e.preventDefault()} onClick={() => open(k)}>{icon}<ChevronDown className="size-3 opacity-70" /></button></Tip>;
  return (
    <div className={cn('relative flex h-full min-h-0 flex-col', BG[node.color || ''])} data-plan-memo-card={id}>
      <Tip label={t('plan.node.close')}><button type="button" className={cn(TOOL, 'absolute top-3 right-3 z-[1]')} data-plan-side-close aria-label={t('plan.node.close')} onClick={onClose}><X className="size-4" /></button></Tip>
      <div className="nowheel scroll-soft min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pt-6 pb-20 leading-[1.6] text-ink-2" style={{ fontSize: PX[size] + 2 }}>
        <LiveMd value={node.text || ''} onChange={(text) => ed.update(id, { text }, true)} editable={!ro} autoFocus={!ro} onView={(v) => { view.current = v; }} label={t('plan.memo.label')} data-plan-memo-card-text className="min-h-full" />
      </div>
      {!ro && <div ref={bar} role="toolbar" aria-label={t('plan.memo.tools')} className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-full bg-raise p-1 shadow-pop" data-plan-memo-tools>
        {Object.entries(TOOLS).map(([k, [I, items]]) => <div key={k} className="relative">
          {btn(k, <I className="size-4" strokeWidth={k === 'style' ? 2.1 : 1.9} />)}
          {tool === k && <div className={cn(MENU_BOX, 'absolute bottom-[calc(100%+8px)] left-1/2 w-[200px] -translate-x-1/2')} role="menu" aria-label={t(`plan.memo.tool.${k}`)}>
            {items.map(([c, CI, key]) => <button key={c} type="button" role="menuitem" className={MENU_ITEM} data-plan-memo-cmd={c} onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setSub(false)} onClick={() => cmd(c)}><CI className="size-4" strokeWidth={1.9} /><span className="flex-1">{t(`plan.memo.cmd.${c}`)}</span>{key && <span className="text-[12px] text-faint">{key}</span>}</button>)}
            {k === 'text' && <>
              <div className="mx-2 my-1 h-px bg-off" />
              <div className="relative">
                <button type="button" role="menuitem" aria-haspopup="menu" aria-expanded={sub} className={cn(MENU_ITEM, sub && 'bg-hover')} data-plan-memo-tool="size" onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setSub(true)} onClick={() => setSub(true)}>
                  <ALargeSmall className="size-4" strokeWidth={1.9} /><span className="flex-1">{t('plan.memo.size')}</span><span className="text-[12.5px] text-faint">{t(`plan.memo.size.${size}`)}</span><ChevronRight className="size-3.5 text-faint" /></button>
                {sub && <div className={cn(MENU_BOX, 'absolute bottom-[-6px] left-[calc(100%+10px)] w-[132px]')} role="menu" aria-label={t('plan.memo.size')}>
                  {Object.keys(PX).map((s) => <button key={s} type="button" role="menuitemradio" aria-checked={size === s} className={MENU_ITEM} style={{ fontSize: PX[s] }} data-plan-memo-size={s} onMouseDown={(e) => e.preventDefault()} onClick={() => { set({ size: s === 'm' ? undefined : s }); setTool(null); }}><span className="flex-1">{t(`plan.memo.size.${s}`)}</span>{size === s && <Check className="size-3.5" />}</button>)}
                </div>}
              </div>
            </>}
          </div>}
        </div>)}
        <div className="relative">
          {btn('color', <span className={cn(SWATCH, BG[node.color || ''])} />)}
          {tool === 'color' && <div className={cn(MENU_BOX, 'absolute right-0 bottom-[calc(100%+8px)] w-[150px]')} role="menu" aria-label={t('plan.memo.tool.color')}>
            {MEMO_OPTS.map((o) => <button key={o.k || 'none'} type="button" role="menuitemradio" aria-checked={(node.color || '') === o.k} className={MENU_ITEM} data-plan-memo-color={o.k || 'none'} onMouseDown={(e) => e.preventDefault()} onClick={() => { set({ color: o.k || undefined }); setTool(null); }}><span className={cn(SWATCH, o.cls)} /><span className="flex-1">{o.label}</span>{(node.color || '') === o.k && <Check className="size-3.5" />}</button>)}
          </div>}
        </div>
      </div>}
    </div>
  );
}
