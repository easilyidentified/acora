import React, { useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { NodeChangeset, ReactFlow, ReactFlowProvider, Background, Panel, Handle, Position, useNodesState, useEdgesState, useReactFlow, useNodesInitialized, useViewport, useConnection } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { ArrowUp, Check, ChevronDown, ChevronRight, CircleDot, Clock, Expand, Eye, Flag, Lightbulb, List, Minimize2, Minus, Pin, Play, Plus, Scan, Shapes, Sparkles, Split, StickyNote, Workflow, X } from 'lucide-react';
import { cn } from 'cn';
import { Tip } from '@/components/Tip';
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { api, q, copyText } from './awUtil.js';
import { modKey, kbd } from './keys.js';
import { partToClip, clipToPart } from '../../shared/parts.mjs';
import { planOrder, inParallel } from '../../shared/planOrder.mjs';
import { ICONS, iconOf, Glyph, tailsOf, EngineMark } from './nodeIcons.jsx';
import { layoutPlan, LAYOUT, withStart, whenText, reachable, itemType } from '../../shared/plan.mjs';
import { canvasProps, useShiftWheel, useCanvasMenu, CanvasMenu, menuItems } from './canvasControls.jsx';
import PlanEdge from './PlanEdge.jsx';
import { edgeRoute } from './edgePath.js';
import ListView from './ListView.jsx';
import WhenPop from './WhenPop.jsx';
import MemoNode, { MemoCard, MEMO, MEMO_OPTS, isMemo, memoRf, memoOut } from './PlanMemo.jsx';
import PlanMap from './PlanMap.jsx';
import PlanCard, { NodeBody } from './PlanCard.jsx';
import RunStrip from './RunStrip.jsx';
import * as ops from './planOps.js';
import { listRows, choiceFor } from './planRows.js';
import ModelMenu, { ModelChip } from './ModelMenu.jsx';
import { useEngines, modelGroups, modelName } from './engines.js';
import { PlanCtx, isTyping, NodeModel, nodeAi, ANS_ICON, ANS_KEYS, TagMenu, tagPatch, MENU_BOX, MENU_ITEM, MENU_HEAD, TOOL } from './planShared.jsx';
import { ANSWER } from '../../shared/terms.mjs';
import { motionMs, motionEase, useExit } from '../motion.js';
import '../vendor/flow.css';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 프롬프팅 시각화 C1 (docs/specs/prompt-viz.md). 대화 화면(ConvPane)·패널(PanelChat) 공용
 * - 글/workflow 전환은 입력칸(src/slots/Composer.jsx)의 왼쪽 끝 아이콘 (11-27)
 * - PlanEditor: 그리드 창 (React Flow). 빈 곳 더블클릭·'+' → [단계 | 갈래] 메뉴 → 그 자리에 노드. 출구 점 끌어 화살표 (갈래 = 맞음/아님). Delete = 지우기
 *   캔버스 조작·오른쪽 메뉴(복제·삭제)는 canvasControls.jsx (Workflow 편집기와 같음) · 단계 출구 여러 개 = 병렬 · Ctrl+→ 이어진 새 단계 · Ctrl+↓ 병렬 복제
 *   11-28 C2: 시작점(점 하나, 못 지움, 빈 캔버스 왼쪽 1/3) + 언제(시계 → 비움·매일·매주·N시간마다). 모든 출구 여러 화살표 = 병렬
 *   Ctrl+C = 고른 노드를 workflow 조각으로 복사 · Ctrl+V = 클립보드의 workflow 조각 덧붙이기 (A1, shared/parts.mjs partToClip·clipToPart)
 *   onSend(plan {nodes, edges}) → Promise. 초안은 dkey별로 기억 (전환해도 남음, 보내면 지움)
 * - PlanStrip: 머리 줄 아래 칩 줄 (대화에 보이는 workflow · AI 할 일, RunStrip) · 지도 창 PlanWin
 * - PlanMsg: 실행 메시지 = 단계 머리 칩 + 설명 창 (msg.planStep) · 첫 글 위 보낸 workflow 말풍선 · 갈래 판단 한 줄 (msg.planJudge, C2)
 * - PlanPauseCard: 여기서 확인 (run.status 'paused') [계속] (v6 U7e)
 * 선택자: [data-plan-editor] · [data-plan-plus] · [data-plan-menu] [data-plan-add=step|branch] · [data-plan-node=id][data-kind]
 *   [data-plan-start=id] [data-plan-when] · 언제 창 [data-plan-when-pop]은 body에 뜸 (선택자는 WhenPop.jsx)
 *   [data-plan-name] · [data-plan-pause] · [data-plan-item] [data-plan-type] [data-plan-label] [data-plan-text] [data-plan-item-del] · [data-plan-item-add] · [data-plan-send]
 *   칩 줄·실행 메시지 선택자 = PlanStrip·PlanMsg 머리말 · [data-plan-error]
 *   [data-plan-judge=nodeId][data-plan-id][data-choice] · [data-plan-pause-card] [data-plan-continue] · 칸 태그 [data-plan-type=값] [data-plan-tag-menu] [data-plan-tag-pick=값]
 *   11-24: [data-plan-rows][data-row] [data-plan-row=i][data-lane][data-cur] · [data-plan-import] · [data-prompt-list] [data-prompt-item=i][data-kind]
 */
export const PLAN_ERR = { NOT_PAUSED: t('plan.err.alreadyNext'), NOT_STOPPED: t('plan.err.noStoppedWorkflow'), PLAN_DONE: t('plan.err.noStepsLeft'), PLAN_NOT_FOUND: t('plan.err.workflowNotFound'), PLAN_RUNNING: t('plan.err.workflowRunning'), INVALID_PLAN: t('plan.err.nothingToSend'), PLAN_TOO_BIG: t('plan.err.workflowTextTooLong') };
const live = new Map(); // dkey → 지금 열린 편집기의 그림 (붙여넣기가 저장 전 편집도 보게, S3)
const drafts = new Map(); // dkey → { nodes, edges } (그리드를 닫았다 열어도 남음)
// 고친 초안을 이 PC에 남김 (11-30): 앱을 다시 켜도 입력칸 캔버스·대화 속 카드의 고친 판이 그대로. 고칠 때마다 잠깐 뒤(창을 닫으면 바로) 저장 · 보냄·빈 캔버스면 지움 · 최근 50개
const SAVE_KEY = 'acora.planDrafts.v1', SAVE_MAX = 50, saveWait = new Map(); // dkey → {t, run}
const savedAll = () => { try { return JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') || {}; } catch { return {}; } };
function persist(dkey, d) {
  clearTimeout(saveWait.get(dkey)?.t);
  const run = () => {
    saveWait.delete(dkey);
    d = d && (live.get(dkey) || d); // 그사이 더 고친 그림 (끌기·화살표 키 옮기기)
    const all = savedAll(); if (d && hasWork(d)) all[dkey] = { plan: toPlan(d), at: Date.now() }; else delete all[dkey];
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(Object.fromEntries(Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, SAVE_MAX)))); } catch { /* 못 남겨도 편집은 됨 */ }
  };
  saveWait.set(dkey, { t: setTimeout(run, 400), run });
}
if (typeof window !== 'undefined') window.addEventListener('beforeunload', () => { for (const w of [...saveWait.values()]) { clearTimeout(w.t); w.run(); } });
// 지운 대화의 초안 (convForget.js): 열쇠가 맞는 것을 메모리·이 PC 저장에서 지움
export function dropPlanDrafts(match) {
  for (const m of [drafts, live, saveWait]) for (const k of [...m.keys()]) if (match(k)) { if (m === saveWait) clearTimeout(m.get(k).t); m.delete(k); }
  const all = savedAll(), ks = Object.keys(all).filter(match); if (!ks.length) return;
  for (const k of ks) delete all[k];
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(all)); } catch { /* 저장소 못 씀 */ }
}
const restore = (dkey) => { if (drafts.has(dkey) || live.has(dkey)) return; const s = savedAll()[dkey]; if (s?.plan?.nodes?.length) try { drafts.set(dkey, toDraft(s.plan)); } catch { /* 깨진 초안은 버림 */ } };
const Ctx = PlanCtx;

// 깃발 = 여기서 확인 (보기 전용 자리). 글자 '확인' 없이 깃발 색만 (12-02 T7), 뜻은 툴팁
// 모양 (12-14 T8, 시안 components/Flow.jsx IconNode · NodeCard): 노드 테 = 글 색 20% (가리키면 40%) · 고름 = 글 색 테 · 선 대신 밝기
const NODE_LINE = 'border-[1.5px] border-[color-mix(in_srgb,var(--a-text)_20%,transparent)] group-hover/n:border-[color-mix(in_srgb,var(--a-text)_40%,transparent)]';
const RING = 'shadow-[0_0_0_2px_var(--a-text)]';
const PORT = 'pointer-events-none absolute -translate-y-1/2 text-[11.5px] leading-4 text-sub';
const STUB1 = '[transform:rotate(var(--a1))_translateX(31px)]', STUB4 = '[transform:rotate(var(--a4))_translateX(31px)]'; // 꼬다리 선: 채운 것끼리 자리 · 넷 자리
const CIRCLE = cn('pointer-events-auto absolute grid place-items-center bg-box text-ink-2 transition-[box-shadow,border-color] snap', NODE_LINE);
// 아이콘 노드 (S2 U2, 시안 IconNode): 상자 140 가운데 동그라미 60 (갈래 = 마름모 44) · 위 = 엔진 표시 + 제목(여러 줄, 최대 180) · 아래 = 꼬다리(채운 칸 종류) · 깃발 = 오른쪽 위
// 출구 점 = 11px, 노드를 가리킬 때만 (flow.css) · 입구 점은 안 보임 (노드 몸통·둘레에 놓으면 이어짐)
// 노드 내용 고치기 = 고른 노드 하나의 설명 창 (NodeCard, 편집기 오른쪽)
const nodeTitle = (node) => node.name || node.items.find((i) => i.text.trim())?.text.slice(0, 40) || (node.kind === 'branch' ? t('plan.node.branch') : t('plan.node.step'));
const filledKinds = (node) => new Set(node.items.filter((i) => i.text.trim() || (itemType(i.type) === 'blank' && i.label)).map((i) => itemType(i.type)));
const IPORT = { yes: { top: 55, right: 4 }, no: { top: 85, right: 4 } }; // 갈래 출구 = 맞음·아님 글 오른쪽 (시안 dx 66 · dy ±15)
// 실행 상태 (지도 창, 시안 RunMark): 지금 = 도는 테 · 확인 대기·멈춤 = 테 · 끝남 = 왼쪽 위 체크 (PlanNode) · 아직 = 45% · 안 감 = 30%
const RUN_RING = { cur: '-inset-[6px] animate-spin rounded-full border-2 border-transparent border-t-ink [animation-duration:1s] motion-reduce:animate-none', pause: 'pop-in -inset-[5px] rounded-[inherit] shadow-[0_0_0_2px_var(--a-warn-fill)]', halt: 'pop-in -inset-[5px] rounded-[inherit] shadow-[0_0_0_2px_var(--a-err)]' };
function PlanNode({ id, data, selected }) {
  const ed = useContext(Ctx);
  const { node } = data;
  const br = node.kind === 'branch', off = ed.off(id), v = ed.ai ? nodeAi(node, ed.ai) : null, title = nodeTitle(node), st = ed.st?.[id];
  const m = v && ed.ai.groups.find((g) => g.id === v.engine)?.models.find((x) => x.id === v.model);
  const snap = useConnection((c) => c.inProgress && !!c.toHandle && c.toNode?.id === id); // 끄는 화살표가 붙을 노드 = 테 (S2 U3)
  const [nameEd, setNameEd] = useState(false); // 제목 한 번 누름 = 그 자리 이름 고치기 (S2 U4, 시안 782·485-488)
  if (ed.cards) return <CardNode id={id} node={node} ring={selected || snap} ed={ed} />;
  return (
    <div data-k={`pl-inode ${selected ? 'on' : ''} ${off ? 'off' : ''}`} className={cn('group/n relative size-[140px] text-[12px] text-ink', off && 'opacity-55', st === 'wait' && 'opacity-45', st === 'skip' && 'opacity-30')} data-plan-node={id} data-kind={node.kind} data-plan-icon={iconOf(node)} {...(off ? { 'data-plan-off': '' } : {})} {...(st ? { 'data-st': st } : {})}>
      <Handle type="target" position={Position.Left} id="in" style={{ left: 40 }} />
      <div className={cn('absolute bottom-[106px] left-1/2 w-max max-w-[180px] -translate-x-1/2 text-center text-[13px] leading-[1.35] font-medium whitespace-pre-line break-words', node.name ? 'text-ink' : 'text-faint')} data-plan-title onClick={() => { if (!ed.readOnly && !ed.space) setNameEd(true); }}>{nameEd
        ? <textarea autoFocus rows={1} value={node.name || ''} placeholder={t('plan.node.step')} maxLength={60} aria-label={t('common.name')} data-plan-title-edit className="nodrag nowheel block w-[170px] resize-none rounded-md bg-box text-center text-ink outline-none placeholder:text-faint [field-sizing:content]"
          onFocus={(e) => { const n = e.currentTarget.value.length; e.currentTarget.setSelectionRange(n, n); }} onChange={(e) => ed.update(id, { name: e.target.value }, true)} onBlur={() => setNameEd(false)}
          onKeyDown={(e) => { if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.currentTarget.blur(); } }} />
        : <>{node.pinned && <Pin className="mr-1 inline-block size-3 align-[-1px] text-sub" strokeWidth={2.2} data-plan-pin />}{v && <span className="mr-1 inline-block align-[-2px]"><EngineMark engine={v.engine} tip={[m ? modelName(m) : v.model, v.effort].filter(Boolean).join(' · ')} /></span>}{title}</>}</div>
      {tailsOf(filledKinds(node)).map((x) => <React.Fragment key={x.key}>
        <span data-k={`${x.on ? '' : 'off'}`} className={cn('pointer-events-none absolute top-[70px] left-[70px] h-[1.5px] w-[13px] origin-left transition-transform snap', selected ? STUB4 : cn(STUB1, 'group-hover/n:[transform:rotate(var(--a4))_translateX(31px)]'), x.on ? 'bg-faint' : cn('bg-[repeating-linear-gradient(90deg,var(--a-faint)_0_2px,transparent_2px_4px)]', selected ? 'block' : 'hidden group-hover/n:block'))} style={x.vars} />
        <Tip label={t(`item.${x.key}.name`)}><span data-k={`${x.on ? '' : 'off'}`} className={cn('absolute size-[22px] place-items-center rounded-full transition-[left,top] snap', selected ? 'top-(--y4) left-(--x4)' : 'top-(--y1) left-(--x1) group-hover/n:top-(--y4) group-hover/n:left-(--x4)', x.on ? 'grid bg-chip text-sub' : cn('border border-dashed border-faint bg-box text-faint', selected ? 'grid' : 'hidden group-hover/n:grid'))} style={x.vars} data-plan-tail={x.key} data-on={x.on ? '1' : '0'} onDoubleClick={(e) => { if (ed.readOnly || br) return; e.stopPropagation(); ed.openPart?.(id, x.key); }}><Glyph d={x.d} size={11} /></span></Tip>
      </React.Fragment>)}
      <span data-k="pl-circle" className={cn(CIRCLE, br ? 'top-12 left-12 size-11 rotate-45 rounded-[10px]' : 'top-10 left-10 size-[60px] rounded-full', (selected || snap) && RING)}><span className={cn('grid', br && '-rotate-45')}><Glyph d={ICONS[iconOf(node)]} size={br ? 20 : 24} sw={1.6} /></span>{RUN_RING[st] && <span key={st} className={cn('pointer-events-none absolute', RUN_RING[st])} />}</span>
      {st === 'done' && <span className="pop-in pointer-events-none absolute top-[34px] left-[34px] grid size-[18px] place-items-center rounded-full bg-ok text-box" data-plan-done><Check className="size-3" strokeWidth={3} /></span>}
      {node.pause && <Tip label={t('plan.pause.tooltip')}><span className="absolute top-[34px] left-[86px] grid size-5 place-items-center rounded-full bg-box text-warn-fill" data-plan-pause-mark aria-label={t('plan.pause.label')}><Flag className="size-3 fill-current" strokeWidth={2} /></span></Tip>}
      {br ? <>
        <Handle type="source" position={Position.Right} id="yes" style={IPORT.yes} /><span data-k="pl-port" className={cn(PORT, 'left-[106px]')} style={{ top: IPORT.yes.top }}>{t('plan.node.portYes')}</span>
        <Handle type="source" position={Position.Right} id="no" style={IPORT.no} /><span data-k="pl-port" className={cn(PORT, 'left-[106px]')} style={{ top: IPORT.no.top }}>{t('plan.node.portNo')}</span>
      </> : <Handle type="source" position={Position.Right} id="out" style={{ right: 36 }} />}
    </div>
  );
}
// 내용 보기 카드 (S2 U7, 시안 Flow.jsx 944-964): 284 카드 = 설명 창 NodeCard 작은 판, 그 자리에서 고침 · 출구 = 카드 오른쪽 가운데 (갈래 = ±15, 맞음·아님 글은 카드 오른쪽) · 끌기 = 머리
const CPORT = { yes: { top: 'calc(50% - 15px)', right: -44 }, no: { top: 'calc(50% + 15px)', right: -44 } };
function CardNode({ id, node, ring, ed }) {
  const br = node.kind === 'branch', off = ed.off(id), st = ed.st?.[id];
  return (
    <div data-k={`pl-cnode ${off ? 'off' : ''}`} className={cn('relative w-[284px] rounded-2xl bg-box shadow-soft transition-shadow snap', st === 'pause' && 'shadow-[0_0_0_2px_var(--a-warn-fill)]', ring && RING, (st === 'wait' || st === 'skip') && 'opacity-45')} data-plan-node={id} data-kind={node.kind} data-plan-cardview {...(off ? { 'data-plan-off': '' } : {})} {...(st ? { 'data-st': st } : {})}>
      <Handle type="target" position={Position.Left} id="in" />
      <PlanCard id={id} node={node} compact />
      {br ? <>
        <Handle type="source" position={Position.Right} id="yes" style={CPORT.yes} /><span data-k="pl-port" className={cn(PORT, 'left-[calc(100%+8px)]')} style={{ top: CPORT.yes.top }}>{t('plan.node.portYes')}</span>
        <Handle type="source" position={Position.Right} id="no" style={CPORT.no} /><span data-k="pl-port" className={cn(PORT, 'left-[calc(100%+8px)]')} style={{ top: CPORT.no.top }}>{t('plan.node.portNo')}</span>
      </> : <Handle type="source" position={Position.Right} id="out" />}
    </div>
  );
}
// 시작점 (11-28 C2): 점 + 언제. 출구 out 하나 (여러 화살표 = 병렬). 지우기·복제 안 됨
// 언제 창 = WhenPop.jsx (시안 v3 알람 시계 방식)
function StartNode({ id, data, selected }) {
  const ed = useContext(Ctx), w = data.node.when || null;
  const [open, setOpen] = useState(false);
  const ref = useRef();
  useEffect(() => {
    if (!open) return undefined;
    const down = (e) => { if (!ref.current?.contains(e.target) && !e.target.closest?.('[data-plan-when-pop]')) setOpen(false); }, esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', esc); };
  }, [open]);
  if (ed.cards) return ( // 내용 보기 = 150×56 알약 [시계 · 언제] (시안 955-957)
    <div data-k={`pl-cstart ${selected ? 'on' : ''}`} className={cn('flex h-14 w-[150px] items-center gap-2 rounded-[16px_28px_28px_16px] bg-box px-4 text-[13.5px] font-medium text-ink', NODE_LINE, selected && RING)} data-plan-start={id} data-plan-cardview>
      <Clock className="size-4 shrink-0 text-sub" strokeWidth={1.8} /><span className="truncate">{w ? whenText(w) : t('plan.start.manual')}</span>
      <Handle type="source" position={Position.Right} id="out" />
    </div>
  );
  return (
    <div data-k={`pl-inode ${selected ? 'on' : ''}`} className="group/n relative size-[140px] text-[12px] text-ink" ref={ref} data-plan-start={id}>
      {!ed.byAi && <div className="absolute bottom-[106px] left-1/2 w-max max-w-[180px] -translate-x-1/2 text-center">
        <button type="button" data-k={`pl-when ${w ? 'set' : ''}`} className="nodrag rounded-md px-1 text-[13px] leading-[1.35] font-medium text-ink transition-colors snap enabled:hover:bg-hover" data-plan-when data-plan-title aria-label={w ? t('plan.start.when', { whenText: whenText(w) }) : t('plan.when.label')} aria-expanded={open} disabled={ed.readOnly} onClick={() => setOpen((x) => !x)}>
          {data.node.pinned && <Pin className="mr-1 inline-block size-3 align-[-1px] text-sub" strokeWidth={2.2} data-plan-pin />}{w ? whenText(w) : t('plan.start.manual')}
        </button>
      </div>}
      {ed.byAi ? <Tip label={t('plan.bar.aiPlanned')}><span data-k="pl-circle" className={cn(CIRCLE, 'top-10 left-10 size-[60px] rounded-[16px_30px_30px_16px]')} data-plan-start-ai><Sparkles className="size-6" strokeWidth={1.6} /></span></Tip>
        : <Tip label={t('plan.start.title')}><span data-k="pl-circle" className={cn(CIRCLE, 'top-10 left-10 size-[60px] cursor-pointer rounded-[16px_30px_30px_16px]', selected && RING)} onDoubleClick={() => { if (!ed.readOnly) setOpen(true); }}><Clock className="size-6" strokeWidth={1.6} /></span></Tip>}
      {open && <WhenPop anchor={ref.current} when={w} onSet={(when) => ed.update(id, { when })} />}
      <Handle type="source" position={Position.Right} id="out" style={{ right: 36 }} />
    </div>
  );
}
const nodeTypes = { plan: PlanNode, start: StartNode, memo: MemoNode };
// 끄는 화살표 (S2 U3, 시안 937-942): 붙을 곳이 없으면 옅은 점선 곡선 · 붙으면 진한 실선(화살표 길 그대로) + 촉
function LinkLine({ fromX, fromY, toX, toY, toHandle }) {
  const ed = useContext(Ctx);
  if (toHandle) return <path data-plan-link="on" d={edgeRoute({ sx: fromX, sy: fromY, tx: toX, ty: toY }).d} fill="none" stroke="var(--a-text)" strokeWidth={1.8} markerEnd={`url(#${ed.mid}b)`} />;
  const k = Math.max(30, Math.abs(toX - fromX) / 2);
  return <path data-plan-link="" d={`M${fromX} ${fromY}C${fromX + k} ${fromY} ${toX - k} ${toY} ${toX} ${toY}`} fill="none" stroke="var(--a-faint)" strokeWidth={1.6} strokeDasharray="5 4" />;
}
const startRf = (n = { id: 'start', kind: 'start' }, position = { x: 0, y: 0 }) => ({ id: n.id, type: 'start', position, deletable: false, data: { node: { id: n.id, kind: 'start', items: [], ...(n.when ? { when: n.when } : {}), ...(n.pinned ? { pinned: true } : {}) } } });
const isStart = (n) => n.data.node.kind === 'start';
// 내용 보기 자리 = 아이콘 자리 × (2.3, 2.1) (시안 544-546: 노드는 가운데 기준, 메모는 왼쪽 위 기준·크기도) · 되돌림 = 끌어 옮긴 카드를 아이콘 자리로 저장
const SX = 2.3, SY = 2.1, MID = 70; // MID = 아이콘 노드 상자 140의 가운데
const toCard = (n, m) => (isMemo(n) ? { ...n, position: { x: (n.position.x - 60) * SX, y: (n.position.y - 140) * SY }, width: (n.width ?? MEMO.w) * SX, height: (n.height ?? MEMO.h) * SY, measured: m }
  : { ...n, position: { x: (n.position.x + MID - 60) * SX, y: (n.position.y + MID - 140) * SY }, measured: m });
const fromCard = (n, p) => (isMemo(n) ? { x: Math.round(p.x / SX + 60), y: Math.round(p.y / SY + 140) } : { x: Math.round(p.x / SX + 60 - MID), y: Math.round(p.y / SY + 140 - MID) });
const hasWork = (d) => !!d?.nodes?.some((n) => !isStart(n) || n.data.node.when); // 시작점만 있는 빈 캔버스는 초안으로 남기지 않음
const edgeTypes = { plan: PlanEdge }; // Track D: 굵은 화살표 · 되돌아가는 길은 노드 아래로 · 꺾는 점 끌기 (bend)
const edgeOut = (e) => ({ from: [e.source, e.sourceHandle || 'out'], to: [e.target, 'in'], ...(e.data?.bend ? { bend: e.data.bend } : {}) }); // Track D: RF 화살표 → plan edge (bend 포함)
// 편집기 그림 {nodes, edges}(React Flow) → plan (보내기·카드 실행·가져오기·복사가 같이 씀)
const toPlan = (d) => { const memos = d.nodes.filter(isMemo).map(memoOut);
  return { nodes: d.nodes.filter((n) => !isMemo(n)).map((n) => { const { when, ...x } = n.data.node; return { ...x, ...(when ? { when } : {}), pos: { x: Math.round(n.position.x), y: Math.round(n.position.y) } }; }),
    edges: d.edges.map(edgeOut), ...(memos.length ? { memos } : {}) }; }; // 배경 메모 = plan.memos (흐름 아님)
// 지금 편집 중인(또는 내려가며 남긴) 그림의 plan | null (11-29 C6: 대화 속 카드의 [실행]·[가져오기]·[적용]이 고친 판을 씀)
export function getPlanDraft(dkey) { const d = live.get(dkey) || drafts.get(dkey); return d?.nodes?.length ? toPlan(d) : savedAll()[dkey]?.plan || null; }
const focus = new Map(); // dkey → 다음에 열릴 때 화면에 맞출 노드 id 목록 | 'all' (가져오기·덧붙이기 뒤 화면이 그대로라 안 보이던 문제, 11-29)

// 편집기 하나 (입력칸 캔버스 · 대화 속 workflow 카드 · Automation 제안 카드가 같이 씀, 11-29 C6·C7)
// card = 대화 속 (휠은 대화 스크롤, 열릴 때마다 전체 보기) · readOnly = 보기만 · height · onWhen(when) = 시작점 '언제'가 바뀔 때 · onPlan(plan) = 그림이 바뀔 때 (Automation 화면이 저장한 것과 견줌, A3) · onSend 없으면 보내기 버튼 없음
// 11-29 Track I: 편집 동작은 전부 planOps.js (캔버스·목록 보기가 같이 씀) · 되돌리기 Ctrl+Z / 다시 Ctrl+Shift+Z (초안마다 기록 하나)
//   보기 = 캔버스 | 목록 (오른쪽 위 버튼, 마지막 고른 보기를 기억) · 지도(오른쪽 아래) · 단축키 목록(왼쪽 아래 전구) · Space 누른 동안 = 화면 이동만
// 선택자: [data-plan-cards] (내용 보기 눈, aria-pressed) [data-plan-cardview] (카드·알약 노드) · [data-plan-view=list|canvas] (누르면 그 보기로) [data-plan-keys] [data-plan-keys-pop] [data-plan-space] · 12-02: [data-plan-ans-btn] [data-plan-ans-menu] [data-plan-ans-h] [data-plan-ans-pick=''|short|none] 노드 말풍선 [data-plan-ans] · [data-plan-fit] (맞춤) · [data-plan-full] (aria-pressed) [data-plan-full-on] [data-plan-zoom] · 지도 PlanMap.jsx · 목록 ListView.jsx · 화살표 + PlanEdge.jsx
const VIEW_KEY = 'acora.planView';
const readView = () => { try { return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'canvas'; } catch { return 'canvas'; } };
const hists = new Map(), choices = new Map(); // dkey → 되돌리기 기록 · 목록 보기 고름 (보기를 바꾸거나 닫았다 열어도 남음, 고친 적 없으면 내려갈 때 버림)
const histOf = (k) => { if (!hists.has(k)) hists.set(k, ops.newHistory()); return hists.get(k); };
// 단축키 목록 = 시안 SHORTCUTS 8줄 (S2 U4). Delete·다시(Ctrl+Shift+Z)·Shift+휠은 그대로 되지만 목록엔 없음
const KEYS = [[t('plan.keys.dblEmptyDo'), t('plan.keys.dblEmpty')], [t('plan.keys.dblNodeDo'), t('plan.keys.dblNode')], [t('plan.keys.undo'), 'Ctrl+Z'], [t('plan.keys.copyPaste'), 'Ctrl+C · V'], [t('plan.keys.newStepAfter'), 'Ctrl+→'], [t('plan.keys.addParallel'), 'Ctrl+↓'], [t('plan.keys.pan'), t('plan.keys.spaceDrag')], [t('plan.keys.zoom'), t('plan.keys.scroll')]];
function KeysButton() {
  const [open, setOpen] = useState(false);
  const ref = useRef();
  useEffect(() => {
    if (!open) return undefined;
    const down = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); }, esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } }; // Esc = 이 목록 먼저 (설명 창보다)
    document.addEventListener('pointerdown', down, true); document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('keydown', esc, true); };
  }, [open]);
  return (
    <div className="absolute top-3 left-3 z-20" ref={ref}>
      <Tip label={t('plan.keys.shortcuts')}><button type="button" data-k="ib pl-ib" className={cn(TOOL, 'aria-expanded:bg-sel aria-expanded:text-ink')} data-plan-keys aria-haspopup="dialog" aria-expanded={open} aria-label={t('plan.keys.shortcuts')} onClick={() => setOpen((x) => !x)}><Lightbulb className="size-4" strokeWidth={1.8} /></button></Tip>
      {open && <div className="absolute top-10 left-0 w-[290px] rounded-xl bg-raise p-2 shadow-pop animate-in fade-in-0 zoom-in-95 snap" data-plan-keys-pop role="dialog" aria-label={t('plan.keys.shortcuts')}>{KEYS.map(([l, k]) => <div className="flex h-8 items-center gap-3 px-2 text-[13px]" key={l}><kbd className="min-w-[118px] font-sans text-[12.5px] font-medium text-sub">{kbd(k)}</kbd><span className="text-ink">{l}</span></div>)}</div>}
    </div>
  );
}
// 캔버스 보기의 지도: 화면 네모 + 화면 안 노드 밝게. 누르면 화면 가운데를 그곳으로
function CanvasMap({ nodes, edges, size, box }) {
  const rf = useReactFlow();
  const { x: tx, y: ty, zoom: z } = useViewport(), w = box.current?.clientWidth || 0, h = box.current?.clientHeight || 0;
  const view = w && h ? { x: -tx / z, y: -ty / z, w: w / z, h: h / z } : null;
  const bright = view ? new Set(nodes.filter((n) => { const s = ops.sizeOf(n); return n.position.x < view.x + view.w && n.position.x + s.w > view.x && n.position.y < view.y + view.h && n.position.y + s.h > view.y; }).map((n) => n.id)) : null;
  return <PlanMap nodes={nodes} edges={edges} bright={bright} view={view} size={size} onJump={(p) => rf.setCenter(p.x, p.y, { zoom: rf.getZoom() })} />;
}
const AnsIcon = ANS_ICON[''];
// 답변 형식 메뉴 (12-02 T7, 시안): 머리 = 안 고름 '노드 기본 답변 형식' · 하나 '이름 · 답변 형식' · 여럿 'n개 단계 · 답변 형식'. 모두 같은 값이면 그 줄에 체크
function AnsMenu({ ans, ids, nodes, numOf, onPick, menuRef }) {
  const byId = new Map(nodes.map((n) => [n.id, n.data.node])), cur = new Set(ids.map((id) => ({ none: 'short' })[byId.get(id)?.answer] || byId.get(id)?.answer || '')), one = cur.size === 1 ? [...cur][0] : null;
  const nm = (id) => byId.get(id)?.name || t('plan.ans.stepNum', { v: numOf(id) || '' }).trim();
  const head = !ans.ids ? t('plan.ans.defaultFormat') : t('plan.ans.headNamed', { v: ids.length === 1 ? nm(ids[0]) : t('plan.ans.stepCount', { n: ids.length }) });
  return (
    <div className={cn(MENU_BOX, 'absolute z-[12] w-[220px] origin-top-right')} role="menu" data-plan-ans-menu ref={menuRef} style={{ left: ans.x, top: ans.y }}>
      <div data-k="aw-ellipsis" className={MENU_HEAD} data-plan-ans-h>{head}</div>
      {ANS_KEYS.map((k) => { const Ic = ANS_ICON[k]; return (
        <button key={k || 'plain'} type="button" className={MENU_ITEM} role="menuitemradio" aria-checked={one === k} data-plan-ans-pick={k} onClick={() => onPick(k)}><Ic size={16} />{ANSWER[k].name}{one === k && <Check className="ml-auto size-3.5" />}</button>); })}
    </div>
  );
}
// 전체 화면 확대 비율 (12-02 T3): [−] n% [+]
function ZoomBox({ ro }) {
  const rf = useReactFlow(), { zoom } = useViewport();
  return (
    <div data-k={`${ro ? 'ro' : ''}`} className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-0.5 rounded-full bg-tint p-1" data-plan-zoom-box>
      <Tip label={t('plan.zoom.out')}><button type="button" data-k="ib" className={TOOL} aria-label={t('plan.zoom.out')} onClick={() => rf.zoomOut({ duration: 150 })}><Minus className="size-4" /></button></Tip>
      <span className="w-12 text-center text-[12.5px] font-medium text-sub tabular-nums" data-plan-zoom>{Math.round(zoom * 100)}%</span>
      <Tip label={t('plan.zoom.in')}><button type="button" data-k="ib" className={TOOL} aria-label={t('plan.zoom.in')} onClick={() => rf.zoomIn({ duration: 150 })}><Plus className="size-4" /></button></Tip>
    </div>
  );
}
// 지도 자리 = 왼쪽 아래 (캔버스·목록 같음) · 전체 화면 = 앱 창 안 가운데 큰 팝업 (popover 맨 위 층, 바탕 어둡게)
const MAP_AT = 'absolute bottom-3 left-3 z-20';
const FULL = '[&:popover-open]:fixed [&:popover-open]:bg-box [&:popover-open]:inset-[4vh_4vw] [&:popover-open]:m-0 [&:popover-open]:h-auto [&:popover-open]:max-h-none [&:popover-open]:min-h-0 [&:popover-open]:w-auto [&:popover-open]:max-w-none [&:popover-open]:rounded-2xl [&:popover-open]:border-0 [&:popover-open]:p-0 [&:popover-open]:shadow-pop backdrop:bg-black/30';
const nearest = (nodes, p) => {
  let best = null, bd = Infinity;
  for (const n of nodes) { const s = ops.sizeOf(n), dx = Math.max(n.position.x - p.x, 0, p.x - n.position.x - s.w), dy = Math.max(n.position.y - p.y, 0, p.y - n.position.y - s.h), d = dx * dx + dy * dy; if (d < bd) { bd = d; best = n; } }
  return best;
};

// fill = 감싼 칸을 채움 (Automation 화면: 모서리·테 없음)
// st = 노드 실행 상태 {id: done|cur|pause|halt|skip|…} · byAi = AI가 세운 계획 (시작점 = AI 표시) — 지도 창 (PlanWin)
function Editor({ dkey, onSend, card = false, fill = false, readOnly = false, height, onWhen, onPlan, ai: aiProp = null, st = null, byAi = false, onOpenNode }) { // onOpenNode = 노드 두 번 누름을 바깥 설명 창으로 (지도 창)
  const rf = useReactFlow();
  const init = drafts.get(dkey);
  const want = useRef(card || readOnly ? 'all' : focus.get(dkey) || null).current; // 보기 전용(Community 상세·올리기·실행 지도)도 처음에 전체 맞춤
  useEffect(() => { if (want) focus.delete(dkey); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const pins = useRef((init?.nodes || []).filter((n) => n.data.node.pinned)).current; // A8 (시안 653-661): 고정(pin)된 것이 있으면 열 때 그것에 맞춰 시작 (덧붙인 노드 맞춤이 먼저)
  const [nodes, setNodes, onNodesChange] = useNodesState(init?.nodes || [startRf()]);
  const [edges, setEdges, onEdgesChange] = useEdgesState(init?.edges || []);
  const [menu, setMenu] = useState(null); // { x, y (창 안 자리), at (그리드 자리), edge? (화살표 사이에 끼우기) }
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState(null); // 설명 창 노드
  const [view, setView0] = useState(readView);
  const [choice, setChoice0] = useState(() => choices.get(dkey) || {});
  const [space, setSpace] = useState(false);
  const [ans, setAns] = useState(null); // 답변 형식 메뉴 (12-02 T7) {ids: 단계 id 목록 | null(안 고름 = 모든 단계), el: 누른 버튼, x, y}
  const [mdl, setMdl] = useState(null); // 모델 메뉴 (v19 E) {id: 노드, el: 누른 칩, x, y, side}
  const mdlRef = useRef(null);
  const [tag, setTag] = useState(null); // 칸 태그 메뉴 (v6 U8) {id: 노드, i: 칸 번호, el: 누른 태그, x, y}
  const [pick, setPick] = useState(null); // 설명 창 고르기 메뉴 (S2 U1: 규칙 라벨 · 빈칸 형식) {el, k, cur, items: [{v, name, Icon?}], onPick, x, y}
  const pickRef = useRef(null);
  const [full, setFull] = useState(false); // 전체 화면 (12-02 T3): 이 편집기 요소 그대로 맨 위 층(popover)으로. 두 번째 편집기 없음 = 되돌리기·고른 노드·화면이 하나
  // 내용 보기 (S2 U7, 시안 990): 눈 = 노드를 카드로 (그 자리에서 고침) · 켜면 설명 창 닫고 확대 1로 왼쪽 위부터 · 캔버스 보기만 (목록 보기로 넘기면 끔)
  const [cards, setCards] = useState(false), [cardDims, setCardDims] = useState({}); // cardDims = 카드 크기 (React Flow가 잰 값, 아이콘 노드 크기와 따로)
  const ro = readOnly;
  const wrap = useRef(), vpRef = useRef(null), hover = useRef(false), dragSnap = useRef(null), ansRef = useRef(null), tagRef = useRef(null), fromRect = useRef(null);
  const latest = useRef({ nodes, edges }); latest.current = { nodes, edges }; live.set(dkey, latest.current);
  useEffect(() => () => {
    live.delete(dkey); if (hasWork(latest.current)) drafts.set(dkey, latest.current);
    // 고친 적 없는 편집기(읽기 전용 포함)는 내려갈 때 되돌리기 기록·목록 고름을 버림 (대화 카드마다 쌓이지 않게). 고친 게 있으면 남김 (스크롤로 내려갔다 와도 되돌리기)
    const h = hists.get(dkey); if (!h?.past.length && !h?.future.length) { hists.delete(dkey); choices.delete(dkey); }
  }, [dkey]);
  useLayoutEffect(() => { // 빈 캔버스: 시작점을 왼쪽 1/3, 세로 가운데에 (화면 이동은 그대로, 점 자리만)
    if (init) return;
    const b = wrap.current?.getBoundingClientRect(), v = 24; // v = 처음 화면 이동 (defaultViewport x·y)
    if (b?.width) setNodes((ns) => ns.map((n) => (isStart(n) ? { ...n, position: { x: Math.round(b.width / 3 - 80 - v), y: Math.round(b.height / 2 - 80 - v) } } : n)));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // 편집 = planOps 함수 하나를 지금 그림에 적용 + 되돌리기 기록 (key가 같으면 잠깐 사이 한 번으로 묶음: 글자 입력)
  const hist = histOf(dkey);
  const put = (d) => { latest.current = d; live.set(dkey, d); setNodes(d.nodes); setEdges(d.edges); if (!readOnly) persist(dkey, d); };
  const apply = (fn, key = null, keepPane = false) => { // keepPane = 새 노드여도 설명 창을 안 엶 (끌어서 만든 단계, S2 U3)
    if (ro) return;
    const cur = latest.current, nx = fn(cur); if (!nx || nx === cur) return;
    ops.record(hist, cur, key); put(nx);
    requestAnimationFrame(() => { const el = wrap.current; if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true }); }); // 메뉴가 사라져도 단축키가 이 편집기로
    if (view === 'canvas' && !cards) seeNew(cur, nx);
    const old = new Set(cur.nodes.map((n) => n.id)), born = nx.nodes.filter((n) => !old.has(n.id) && !isStart(n) && !isMemo(n)); if (born.length === 1 && !keepPane) setOpenId(born[0].id); // 새 노드 하나 = 바로 설명 창
  };
  // 새로 생긴 노드(Ctrl+→·Ctrl+↓·메뉴·화살표 +)가 화면 밖이면 그 노드로 화면을 옮김 (확대 비율은 그대로)
  const seeNew = (cur, nx) => {
    const old = new Set(cur.nodes.map((n) => n.id)), n = nx.nodes.find((x) => !old.has(x.id)); if (!n) return;
    requestAnimationFrame(() => {
      const b = wrap.current?.getBoundingClientRect(); if (!b) return;
      const { w, h } = ops.sizeOf(n), p1 = rf.flowToScreenPosition(n.position), p2 = rf.flowToScreenPosition({ x: n.position.x + w, y: n.position.y + h });
      if (p1.x < b.left || p1.y < b.top || p2.x > b.right || p2.y > b.bottom) rf.setCenter(n.position.x + w / 2, n.position.y + h / 2, { zoom: rf.getZoom(), duration: 200 });
    });
  };
  const update = (id, patch, typing = false) => apply((d) => ops.update(d, id, patch), typing ? `t:${id}` : null); // 글자 입력만 묶음, 깃발·종류·줄 지우기·언제는 한 번씩
  const selectIds = (ids) => put(ops.select(latest.current, ids));
  const undo = () => { const d = ops.undo(hist, latest.current); if (d) put(d); };
  const redo = () => { const d = ops.redo(hist, latest.current); if (d) put(d); };
  const setChoice = (c) => { choices.set(dkey, c); setChoice0(c); };
  const setView = (v) => { if (view === 'canvas' && !cards) vpRef.current = rf.getViewport(); try { localStorage.setItem(VIEW_KEY, v); } catch { /* 기억 못 해도 됨 */ } setMenu(null); cv.close(); setAns(null); setTag(null); setCards(false); setView0(v); };

  const g = { nodes: nodes.filter((n) => !isMemo(n)).map((n) => n.data.node), edges: edges.map((e) => ({ from: [e.source, e.sourceHandle || 'out'], to: [e.target, 'in'] })) };
  const nums = planOrder(g).num, reach = reachable(g);
  const lr = view === 'list' ? listRows(g, choice) : null;
  const selId = nodes.find((n) => n.selected)?.id || null;
  const side = cards ? null : nodes.find((n) => n.id === openId && !isStart(n)) || null; // 설명 창 = 더블클릭(또는 새로 만든) 노드 하나. 닫기 = X
  // 설명 창 (S2 U1, 시안): 늘 그려 두고 열고 닫을 때 같은 곡선 · 닫는 동안은 마지막 노드 그대로 (useExit) · 누른 노드를 가리면 캔버스를 왼쪽으로 밀고 닫으면 제자리
  const [paneId, , paneRef] = useExit(side?.id || null), paneNode = paneId ? nodes.find((n) => n.id === paneId) : null;
  const pushed = useRef(0);
  useEffect(() => {
    if (view !== 'canvas') { pushed.current = 0; return; }
    const ms = motionMs('--d-snap'), v = rf.getViewport();
    if (!side) { if (pushed.current) rf.setViewport({ ...v, x: v.x + pushed.current }, { duration: ms }); pushed.current = 0; return; }
    const b = wrap.current?.getBoundingClientRect(), n = latest.current.nodes.find((x) => x.id === side.id); if (!b || !n) return;
    const paneLeft = b.right - 12 - Math.min(b.width / 2 - 18, 460), over = rf.flowToScreenPosition({ x: n.position.x + ops.sizeOf(n).w, y: n.position.y }).x + 16 - paneLeft;
    if (over > 0) { rf.setViewport({ ...v, x: v.x - over }, { duration: ms }); pushed.current += over; }
  }, [side?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const shownSel = useRef(null);
  useEffect(() => { // 목록 보기: 새로 고른 노드(새로 만든 것·목록으로 넘어올 때 골라 둔 것)가 안 보이는 길에 있으면 그 길을 고름. ‹ ›로 넘긴 뒤에는 되돌리지 않음
    if (view !== 'list') { shownSel.current = null; return; }
    if (!selId || shownSel.current === selId) return;
    shownSel.current = selId;
    if (!lr.path.has(selId)) { const c = choiceFor(g, selId, choice); if (c !== choice) setChoice(c); }
  }); // eslint-disable-line react-hooks/exhaustive-deps
  const openAt = (cx, cy, edge = null) => {
    if (ro) return; const b = wrap.current.getBoundingClientRect(); setMenu({ x: Math.min(cx - b.left, b.width - 130), y: Math.min(cy - b.top, b.height - 90), at: rf.screenToFlowPosition({ x: cx, y: cy }), edge }); };
  // 번호 = 흐름 순서, 단계만 (갈래는 아이콘만, 서버 n/N과 같은 계산 shared/planOrder.mjs). 시작점에서 닿지 않는 노드 = 번호 없음 + 표시 (11-29)
  // 답변 형식 (12-02 T7): 도구 줄 [답변 형식 ▾] = 고른 단계(Shift 여러 개) · 안 고르면 모든 단계 / 노드 머리 말풍선 = 그 노드. 바꾸기 = 되돌리기 한 번
  //   병렬 묶음 안 단계 = 그냥 고정 (12-14 주인): 말풍선 없음 · 여럿 바꾸기에서도 빠짐
  const stepIds = () => latest.current.nodes.filter((n) => n.data.node.kind === 'step').map((n) => n.id);
  const openAns = (ids, el) => {
    if (ro || !wrap.current) return;
    const b = wrap.current.getBoundingClientRect(), r = el.getBoundingClientRect();
    setMenu(null); cv.close();
    setAns((a) => (a?.el === el ? null : { ids, el, x: Math.max(8, Math.min(r.right - b.left - 220, b.width - 228)), y: r.bottom - b.top + 6 }));
  };
  const pickAns = (v) => {
    const ids = (ans.ids || stepIds()).filter((id) => !inParallel(g, id)); setAns(null);
    apply((d) => (ids.every((id) => (d.nodes.find((n) => n.id === id)?.data.node.answer || '') === v) ? d : ids.reduce((x, id) => ops.update(x, id, { answer: v || undefined }), d)));
  };
  // 칸 태그 (v6 U8): 노드·목록 보기의 태그 버튼 → 원본 목록 메뉴 (답변 형식 메뉴와 같은 자리·닫기 규칙). 고르기 = 그 칸 종류(+ 빈칸 필수·선택)
  const openTag = (id, i, el) => {
    if (ro || !wrap.current) return;
    const b = wrap.current.getBoundingClientRect(), r = el.getBoundingClientRect();
    setMenu(null); cv.close(); setAns(null);
    setTag((t) => (t?.el === el ? null : { id, i, el, x: Math.max(8, Math.min(r.left - b.left, b.width - 180)), y: r.bottom - b.top + 4 }));
  };
  // 노드 모델 (v19 E): 노드 발의 모델 칩 → 입력칸과 같은 모델 메뉴 (부품 하나). 고르기 = 그 노드의 model·effort (엔진은 모델에 딸림) · '대화 설정 따름' = 둘 다 비움
  //   기본(따름일 때 칩에 보이는 값) = 이 편집기가 붙은 대화의 값 (ai) → 없으면 앱 기본 (엔진 순서의 첫 설치된 줄 = 새 대화가 쓸 값)
  const E = useEngines(), row0 = (E.ai?.aiOrder || []).find((x) => (E.engines || []).some((e) => e.id === x.engine && e.installed)) || { engine: (E.engines || []).find((e) => e.installed)?.id || 'claude' };
  const aiBase = aiProp?.engine ? aiProp : row0, ai = { groups: modelGroups(E, aiBase.engine), base: aiBase };
  const openModel = (id, el) => {
    if (ro || !wrap.current) return;
    const b = wrap.current.getBoundingClientRect(), r = el.getBoundingClientRect(), x = Math.max(8, Math.min(r.right - b.left - 300, b.width - 308));
    setMenu(null); cv.close(); setAns(null); setTag(null);
    setMdl((m) => (m?.el === el ? null : { id, el, x, y: Math.max(8, Math.min(r.bottom - b.top + 6, b.height - 150)), right: x < 232 }));
  };
  const mdlNode = mdl && nodes.find((n) => n.id === mdl.id)?.data.node, mdlCur = mdlNode && nodeAi(mdlNode, ai);
  const setModel = (patch) => { const m = mdl; setMdl(null); update(m.id, patch); };
  const pickTag = (v) => { const t = tag; setTag(null); update(t.id, (cur) => ({ items: cur.items.map((x, j) => (j === t.i ? { ...x, ...tagPatch(v) } : x)) })); };
  const tagIt = tag && nodes.find((n) => n.id === tag.id)?.data.node.items[tag.i];
  const openPick = (m) => {
    if (ro || !wrap.current) return;
    const b = wrap.current.getBoundingClientRect(), r = m.el.getBoundingClientRect();
    setMenu(null); cv.close(); setAns(null); setTag(null); setMdl(null);
    setPick((p) => (p?.el === m.el ? null : { ...m, x: Math.max(8, Math.min(r.left - b.left, b.width - 200)), y: Math.min(r.bottom - b.top + 4, b.height - 40) }));
  };
  const mid = 'pl' + useId().replace(/\W/g, ''); // 화살촉 id (편집기마다)
  // 처음 맞춤 (S2 U4, 시안 643-651): 확대 상한 1 · 축소 하한 0.85 (대화 카드 0.5 · Community 0.45) · 옆 32 · 위 56 여백
  const FIT = { maxZoom: 1, minZoom: card ? 0.5 : dkey.startsWith('community:') ? 0.45 : 0.85, padding: { x: '32px', top: '56px', bottom: '32px' } };
  const FIT0 = Array.isArray(want) ? { ...FIT, nodes: want.map((id) => ({ id })) } : pins.length ? { nodes: pins.map((n) => ({ id: n.id })), maxZoom: pins.every(isMemo) ? 2 : 1.4, minZoom: 0.3, padding: '60px' } : want ? FIT : null; // 처음 화면
  const [fp, setFp] = useState(null); // 꼬다리 두 번 누름 = 설명 창 + 그 칸 새 줄 바로 쓰기 (S2 U4 B11) {id, p, n}
  const openPart = (id, p) => { selectIds([id]); setOpenId(id); setFp((x) => ({ id, p, n: (x?.n || 0) + 1 })); };
  const [moving, setMoving] = useState(false), moveT = useRef(0); // 지도 = 화면이 움직이는 동안만 (1.1초, 시안 1015)
  const ping = () => { setMoving(true); clearTimeout(moveT.current); moveT.current = setTimeout(() => setMoving(false), 1100); };
  useEffect(() => () => clearTimeout(moveT.current), []);
  const hasSel = nodes.some((n) => n.selected) || edges.some((e) => e.selected);
  const sel1 = (() => { const l = nodes.filter((n) => n.selected); return l.length === 1 ? l[0].id : null; })();
  const [memoEdit, setMemoEdit] = useState(null); // 글을 고치는 메모 (연필 · 새 메모, S2 U6)
  const focusOn = (id) => rf.fitView({ nodes: [{ id }], maxZoom: 2, minZoom: 0.3, padding: '60px', duration: motionMs('--d-snap') }); // 메모 위 줄 '화면 맞추기'
  const ctx = { mid, openPart, sel1, memoEdit, editMemo: setMemoEdit, focusOn, update, openAns, openTag, openModel, openPick, ai, readOnly: ro, cards, space, st, byAi, dragStart: () => dragStart(), dragEnd: () => dragEnd(), setBend: (id, b) => setBend(id, b), numOf: (id) => (reach.has(id) && nums[id]) || '', par: (id) => inParallel(g, id), off: (id) => !reach.has(id), openInsert: (edge, cx, cy) => openAt(cx, cy, edge) };
  const when = nodes.find(isStart)?.data.node.when || null, whenKey = JSON.stringify(when);
  useEffect(() => { onWhen?.(when); }, [whenKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onPlan?.(toPlan({ nodes, edges })); }, [nodes, edges]); // eslint-disable-line react-hooks/exhaustive-deps
  const add = (kind) => { const m = menu; setMenu(null); apply((d) => (m.edge ? ops.insertOnEdge(d, m.edge, kind) : ops.addNode(d, kind, m.at))); if (kind === 'memo') setMemoEdit(latest.current.nodes.at(-1)?.id); }; // 새 메모 = 바로 고치기
  // 오른쪽 메뉴: 노드 = 복제·삭제, 화살표 = 삭제, 빈 곳 = [단계|갈래]
  const cv = useCanvasMenu(rf);
  useEffect(() => { // Esc 순서 (시안): 메뉴 → 설명 창 → 고름 → 전체 화면. 글 칸이 먼저 받은 Esc(초점 빼기)는 안 셈
    if (!side && !hasSel) return undefined;
    const esc = (e) => { if (e.key !== 'Escape' || e.defaultPrevented || menu || ans || tag || pick || mdl || cv.cm) return; const el = wrap.current; if (!el || !(hover.current || el.contains(document.activeElement))) return; if (side) setOpenId(null); else if (!isTyping(e.target)) put(ops.select(latest.current, [])); }; // 설명 창은 글을 쓰는 중에도 닫힘 · 고름 풀기는 글 칸 밖에서만
    window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc);
  }, [side?.id, hasSel, menu, ans, tag, pick, mdl, cv.cm]); // eslint-disable-line react-hooks/exhaustive-deps
  useShiftWheel(wrap, rf, view);
  const dup = (ids) => apply((d) => ops.dup(d, ids));
  const removeT = (t) => apply((d) => ops.remove(d, t.nodes, t.edges));
  useEffect(() => { // 메뉴 Esc (초점이 그리드 밖이어도)
    if (!menu) return undefined;
    const k = (e) => { if (e.key === 'Escape') setMenu(null); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [menu]);
  useEffect(() => { // 답변 형식 메뉴: 바깥 누름·Esc = 닫기 (말풍선·도구 줄 버튼은 openAns가 열고 닫음)
    if (!ans) return undefined;
    const down = (e) => { if (!ansRef.current?.contains(e.target) && !e.target.closest?.('[data-plan-ans],[data-plan-ans-btn]')) setAns(null); };
    const esc = (e) => { if (e.key === 'Escape') setAns(null); };
    document.addEventListener('pointerdown', down, true); document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('keydown', esc, true); };
  }, [ans]);
  useEffect(() => { // 모델 메뉴: 바깥 누름·Esc = 닫기
    if (!mdl) return undefined;
    const down = (e) => { if (!mdlRef.current?.contains(e.target) && !e.target.closest?.('[data-plan-model]')) setMdl(null); };
    const esc = (e) => { if (e.key === 'Escape') setMdl(null); };
    document.addEventListener('pointerdown', down, true); document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('keydown', esc, true); };
  }, [mdl]);
  useEffect(() => { // 고르기 메뉴: 바깥 누름·Esc = 닫기
    if (!pick) return undefined;
    const down = (e) => { if (!pickRef.current?.contains(e.target) && e.target !== pick.el && !pick.el.contains(e.target)) setPick(null); };
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setPick(null); } };
    document.addEventListener('pointerdown', down, true); document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('keydown', esc, true); };
  }, [pick]);
  useEffect(() => { // 태그 메뉴: 바깥 누름·Esc = 닫기
    if (!tag) return undefined;
    const down = (e) => { if (!tagRef.current?.contains(e.target) && !e.target.closest?.('[data-plan-type]')) setTag(null); };
    const esc = (e) => { if (e.key === 'Escape') setTag(null); };
    document.addEventListener('pointerdown', down, true); document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('keydown', esc, true); };
  }, [tag]);
  // 전체 화면 (12-02 T3 · 시안 장면 9 #17): 같은 요소를 popover(manual)로 맨 위 층에 → 앱 창 안 가운데 큰 팝업 (OS 전체 화면 아님). 바탕 어둡게 = ::backdrop (FULL)
  //   열고 닫을 때 원래 자리 ↔ 큰 자리를 잇는 움직임 (움직임 토큰 --d-slow·--e-out, 움직임 줄이기 = 0이면 없음) · 열면 맞춤 · 닫기 = [작게]·Esc·바깥(바탕) 누름
  const toggleFull = () => { const el = wrap.current; if (!el?.showPopover) return; fromRect.current = el.getBoundingClientRect(); setMenu(null); cv.close(); setAns(null); setTag(null); setFull((x) => !x); };
  useLayoutEffect(() => {
    const el = wrap.current, from = fromRect.current; if (!el || !from) return; // 처음 그릴 때는 없음
    fromRect.current = null;
    if (full) { el.setAttribute('popover', 'manual'); el.showPopover(); el.focus({ preventScroll: true }); } else { if (el.matches(':popover-open')) el.hidePopover(); el.removeAttribute('popover'); }
    const to = el.getBoundingClientRect(), ms = motionMs('--d-slow');
    if (ms && to.width && to.height) el.animate([{ transformOrigin: '0 0', transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})` }, { transformOrigin: '0 0', transform: 'none' }], { duration: ms, easing: motionEase('--e-out') });
    if (full && view === 'canvas') requestAnimationFrame(() => requestAnimationFrame(() => rf.fitView(FIT)));
  }, [full]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!full) return undefined;
    const esc = (e) => { if (e.key === 'Escape' && !menu && !ans && !cv.cm && !side && !hasSel && !pick && !tag && !mdl && !isTyping(e.target)) { e.preventDefault(); e.stopPropagation(); toggleFull(); } };
    const out = (e) => { // 바탕(=편집기 밖) 누름. 편집기 안 떠 있는 메뉴가 테두리 밖으로 나온 것은 안
      const el = wrap.current; if (!el || (el.contains(e.target) && e.target !== el)) return;
      const b = el.getBoundingClientRect(); if (e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom) return;
      e.preventDefault(); e.stopPropagation(); toggleFull();
    };
    document.addEventListener('keydown', esc, true); document.addEventListener('pointerdown', out, true);
    return () => { document.removeEventListener('keydown', esc, true); document.removeEventListener('pointerdown', out, true); };
  }, [full, menu, ans, cv.cm, side?.id, pick, tag, mdl, hasSel]); // eslint-disable-line react-hooks/exhaustive-deps
  // Space 누른 동안 = 화면 이동만 (노드·화살표·잇는 점·+ 안 눌림, 손 모양). 글 칸에서는 그냥 띄어쓰기
  useEffect(() => {
    if (ro || view !== 'canvas') { setSpace(false); return undefined; }
    const down = (e) => {
      if (e.code !== 'Space' || e.ctrlKey || e.altKey || e.metaKey || isTyping(e.target)) return;
      const el = wrap.current; if (!el || !(hover.current || el.contains(document.activeElement))) return;
      e.preventDefault(); if (!e.repeat) setSpace(true);
    };
    const up = (e) => { if (e.code === 'Space') setSpace(false); }, blur = () => setSpace(false);
    window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', blur);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur); };
  }, [ro, view]);
  const fitSub = (el) => { // 요소 ▸ 옆 목록이 캔버스 오른쪽·아래로 넘치면 왼쪽으로 펼침 · 위로 올림 (D2, 시안 597-604)
    if (!el || !wrap.current) return;
    const r = el.getBoundingClientRect(), w = wrap.current.getBoundingClientRect();
    if (r.right > w.right - 8) { el.style.left = 'auto'; el.style.right = 'calc(100% + 10px)'; }
    const dy = Math.min(0, w.bottom - 8 - r.bottom); if (dy) el.style.translate = `0 ${dy}px`;
  };
  // 빈 곳 누름: 네모 고르기를 켜면 React Flow의 onPaneClick엔 누른 횟수가 없음 → 바탕의 진짜 click으로 셈
  const onWrapClick = (e) => { if (!e.target.classList?.contains('react-flow__pane') || space || cards) return; /* 내용 보기 = 두 번 누름 메뉴 없음 */ if (e.detail === 2) openAt(e.clientX, e.clientY); else if (e.detail === 1) setMenu(null); };
  // 대화 카드: 노드 크기를 잰 뒤 + 카드 크기가 바뀔 때(처음 뜰 때·[크게]) 전체가 보이게 맞춤 (11-29)
  // 캔버스 안 글 칸에 초점이 가면 브라우저가 캔버스 틀(overflow hidden)을 스크롤해 화면이 밀림 → 틀 스크롤은 늘 0으로 (글 칸 자체 스크롤은 둠, 11-29)
  useEffect(() => {
    const el = wrap.current; if (!el) return undefined;
    const fix = (e) => { const t = e.target; if (t instanceof Element && !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !t.closest('[data-plan-list]') && (t.scrollLeft || t.scrollTop)) { t.scrollLeft = 0; t.scrollTop = 0; } };
    el.addEventListener('scroll', fix, true); return () => el.removeEventListener('scroll', fix, true);
  }, []);
  const [wrapW, setWrapW] = useState(0);
  useEffect(() => { // 칸 너비 (지도 크기)
    const el = wrap.current; if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const o = new ResizeObserver(([e]) => setWrapW(Math.round(e.contentRect.width))); o.observe(el); return () => o.disconnect();
  }, []);
  const measured = useNodesInitialized();
  useEffect(() => {
    const el = wrap.current; if (!card || !measured || !el || view !== 'canvas') return undefined;
    const fit = (o = FIT) => requestAnimationFrame(() => rf.fitView(o));
    if (!vpRef.current) fit(FIT0 || FIT);
    if (typeof ResizeObserver === 'undefined') return undefined;
    let w = el.clientWidth, h = el.clientHeight;
    const ro = new ResizeObserver(([e]) => { const r = e.contentRect; if (r.width > 0 && (r.width !== w || r.height !== h)) { w = r.width; h = r.height; fit(); } });
    ro.observe(el); return () => ro.disconnect();
  }, [card, measured, rf, view]);
  // 모든 출구(시작점·단계 out, 갈래 맞음·아님)는 여러 화살표 = 병렬 (11-28 C2, 서브 agent로 동시에). 같은 곳으로 두 번은 하나
  const onConnect = (c) => apply((d) => ops.connect(d, c.source, c.sourceHandle || 'out', c.target));
  // Track D: 잇는 점이 아니라 노드 몸통 어디에 놓아도 그 노드의 입구로 이음 (규칙은 onConnect 그대로)
  // S2 U3: 빈 곳에 놓으면 그 자리에 새 단계 (입구 = 놓은 자리, 동그라미 왼쪽 가장자리 40 · 가운데 70)
  const onConnectEnd = (e, st) => {
    if (st.isValid || st.fromHandle?.type !== 'source' || !st.fromNode) return;
    const p = e.changedTouches?.[0] || e, hit = document.elementFromPoint(p.clientX, p.clientY), to = hit?.closest('.react-flow__node')?.dataset.id;
    if (to) { if (to !== st.fromNode.id) onConnect({ source: st.fromNode.id, sourceHandle: st.fromHandle.id, target: to, targetHandle: 'in' }); return; }
    if (!hit?.closest('.react-flow__pane')) return; // 창·메뉴 위에 놓음 = 아무것도 안 함
    const q = rf.screenToFlowPosition({ x: p.clientX, y: p.clientY });
    apply((d) => ops.addLinked(d, st.fromNode.id, st.fromHandle.id || 'out', { x: Math.round(q.x - 40), y: Math.round(q.y - 70) }), null, true); // 설명 창은 안 엶
  };
  // 끌기 (노드 · 화살표 꺾는 점) = 놓을 때 되돌리기 한 번: 잡을 때 그림을 두고, 놓을 때 보내는 모양(자리·꺾는 점)이 바뀌었으면 기록
  const dragStart = () => { dragSnap.current = latest.current; };
  const dragEnd = () => {
    const b = dragSnap.current; dragSnap.current = null;
    if (b && JSON.stringify(toPlan(b)) !== JSON.stringify(toPlan(latest.current))) { ops.record(hist, b); persist(dkey, latest.current); }
  };
  // 화살표 키로 노드 옮기기 (React Flow 기본, 끌기 아님) = 바뀌기 전 그림 기록, 잠깐 사이 여러 번은 한 번
  const onNodesMove = (chs) => { // chs = NodeChangeset (@xyflow 13, 배열 아님)
    if (cards) { // 내용 보기: 옮긴 카드 = 아이콘 자리로 되돌려 저장 · 잰 크기 = 카드 크기로만
      const keep = [], dims = {}, byId = new Map(latest.current.nodes.map((n) => [n.id, n]));
      for (const c of chs.toArray()) {
        if (c.type === 'dimensions') { if (c.dimensions) dims[c.id] = c.dimensions; } else if (c.type === 'position' && c.position && byId.has(c.id)) keep.push({ ...c, position: fromCard(byId.get(c.id), c.position) }); else keep.push(c);
      }
      if (Object.keys(dims).length) setCardDims((d) => ({ ...d, ...dims }));
      chs = new NodeChangeset(keep);
    }
    if (!dragSnap.current && chs.getByType('position').some((c) => c.position && !c.dragging)) { ops.record(hist, latest.current, 'key-move'); if (!readOnly) persist(dkey, latest.current); }
    onNodesChange(chs);
  };
  // 꺾는 점 바꾸기 (PlanEdge): 끄는 동안은 그림만, 기록은 dragStart·dragEnd
  const setBend = (id, b) => { if (!ro) put(ops.bend(latest.current, id, b)); };
  // 복사 → 붙여넣기 (A1): Ctrl+V = 클립보드의 workflow 조각을 오른쪽에 덧붙임(빈 캔버스면 그대로 놓음) · 붙인 노드가 골라진 채 · 되돌리기 한 번. 글 칸에서는 보통 붙여넣기
  const onPaste = (e) => {
    if (ro || isTyping(e.target)) return;
    const part = clipToPart(e.clipboardData?.getData('text/plain')); if (part?.type !== 'workflow') return;
    e.preventDefault();
    apply((d) => { const r = pasteInto(d, part.plan); return ops.select(toDraft(r.plan), r.ids || r.plan.nodes.filter((n) => n.kind !== 'start').map((n) => n.id)); });
  };
  // 단축키 (두 보기 같음, 노드 하나 골랐을 때): Ctrl+→ = 이어진 새 단계 · Ctrl+↓ = 같은 내용 병렬 · Delete = 지우기(앞뒤 이어 줌) · Ctrl+Z / Ctrl+Shift+Z (글 칸 안에서는 브라우저 글 되돌리기)
  const onKey = (e) => {
    // Esc + 설명 창 = 창만 닫음: 초점 있는 노드가 Esc로 고름을 푸는 React Flow 기본(접근성 키)보다 먼저 받아 막음 (Esc 순서 창 → 고름)
    if (e.key === 'Escape' && side && !menu && !ans && !tag && !pick && !mdl && !cv.cm) { e.stopPropagation(); setOpenId(null); return; }
    if (ro) return;
    const typing = isTyping(e.target), mod = modKey(e);
    if (mod && !e.altKey && !e.shiftKey && e.code === 'KeyC') { // Ctrl+C = 고른 노드를 workflow 조각으로 복사 (글 칸·글을 긁어 둔 때는 보통 복사)
      if (typing || String(window.getSelection?.() || '')) return;
      const p = selPlan(latest.current), text = p && partToClip({ type: 'workflow', plan: p });
      if (text && clipToPart(text)) { e.preventDefault(); copyText(text).catch(() => {}); }
      return;
    }
    if (mod && !e.altKey && e.code === 'KeyZ') { if (typing) return; e.preventDefault(); e.stopPropagation(); if (e.shiftKey) redo(); else undo(); return; }
    if (!mod && e.key === 'Delete') {
      if (typing) return;
      const d = latest.current, ns = d.nodes.filter((n) => n.selected).map((n) => n.id), /* 시작점은 하나 남을 때까지만 지움 (ops.remove) */ es = d.edges.filter((x) => x.selected).map((x) => x.id);
      if (ns.length || es.length) { e.preventDefault(); e.stopPropagation(); apply((x) => ops.remove(x, ns, es)); }
      return;
    }
    if (!mod || e.altKey || (e.key !== 'ArrowRight' && e.key !== 'ArrowDown') || typing) return; // 글 칸에서는 보통 Ctrl+화살표 (낱말 이동)
    const sel = latest.current.nodes.filter((n) => n.selected); if (sel.length !== 1 || isMemo(sel[0])) return;
    e.preventDefault(); e.stopPropagation(); // React Flow의 화살표 노드 옮기기 막음 (잡는 단계에서)
    const s = sel[0];
    if (e.key === 'ArrowRight') apply((d) => ops.addAfter(d, s.id));
    else if (!isStart(s)) apply((d) => ops.addParallel(d, s.id, { copy: true }));
  };
  const plan = () => toPlan({ nodes, edges });
  const toggleCards = () => { setMenu(null); cv.close(); setAns(null); setOpenId(null); setCards((c) => !c); };
  const cardsSeen = useRef(false);
  useEffect(() => { // 켤 때 = 확대 1, 왼쪽 위부터 (시안 647) · 끌 때 = 맞춤 · 0.25 이동
    if (!cardsSeen.current) { cardsSeen.current = true; return undefined; }
    if (view !== 'canvas') return undefined;
    const id = requestAnimationFrame(() => requestAnimationFrame(() => {
      const ms = motionMs('--d-snap'), ns = rf.getNodes();
      if (!cards) { rf.fitView({ ...FIT, duration: ms }); return; }
      if (ns.length) rf.setViewport({ x: 32 - Math.min(...ns.map((n) => n.position.x)), y: 64 - Math.min(...ns.map((n) => n.position.y)), zoom: 1 }, { duration: ms });
    }));
    return () => cancelAnimationFrame(id);
  }, [cards]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = useMemo(() => (cards ? nodes.map((n) => toCard(n, cardDims[n.id])) : nodes), [nodes, cards, cardDims]);
  const ready = nodes.some((n) => n.data.node.kind === 'step' && n.data.node.items.some((i) => i.text.trim()));
  const send = async () => {
    if (!ready || busy) return;
    setBusy(true);
    try { await onSend(plan()); persist(dkey, null); drafts.delete(dkey); live.delete(dkey); hists.delete(dkey); choices.delete(dkey); latest.current = { nodes: [], edges: [] }; } catch { /* 부르는 쪽이 알림 */ } finally { setBusy(false); }
  };
  const sendBtn = <Tip label={t('common.send')}><button type="button" data-k="aw-send" className="grid size-[34px] place-items-center rounded-full bg-primary text-primary-foreground transition-[background-color,scale] snap active:scale-95 disabled:bg-off disabled:text-box" data-plan-send aria-label={t('common.send')} disabled={!ready || busy} onClick={send}><ArrowUp className="size-[18px]" strokeWidth={2.3} /></button></Tip>;
  const mapOn = view === 'list' || full || !card || (height || 0) >= 600; // 작은 대화 카드 캔버스는 지도가 노드를 가림 → [크게]·전체 화면에서만. 목록 보기는 늘 (시안 장면 9)
  const mapW = Math.round(Math.min(200, Math.max(96, (wrapW || 400) * 0.24))); // 지도 크기 = 칸 너비를 따라 (96~200px, 시안 장면 9)
  // 메모 레이어 (시안 장면 9): 메모 하나를 우클릭, 메모가 2개 이상일 때
  const memoIds = nodes.filter(isMemo).map((n) => n.id), cmOne = cv.cm && cv.cm.t.nodes.length === 1 && !cv.cm.t.edges.length ? cv.cm.t.nodes[0] : null, li = cmOne ? memoIds.indexOf(cmOne) : -1;
  const cmMemo = cmOne ? nodes.find((n) => n.id === cmOne && isMemo(n)) : null;
  const color = cmMemo && !ro ? { opts: MEMO_OPTS, cur: cmMemo.data.node.color || '', set: (c) => update(cmOne, { color: c || undefined }) } : null;
  const layer = memoIds.length > 1 && li >= 0 ? { first: li === 0, last: li === memoIds.length - 1, run: (to) => apply((d) => ops.layer(d, cmOne, to)) } : null;
  const cmAt = cv.cm?.id && nodes.find((n) => n.id === cv.cm.id), pin = cmAt && !ro ? { on: !!cmAt.data.node.pinned, memo: isMemo(cmAt), run: () => apply((d) => ops.pin(d, cmAt.id)) } : null; // 고정 = 누른 것 하나 (A8 · D5 · D6, 시작점 하나 = [고정]만)

  return (
    <div data-k={`pl-grid ${ro ? 'ro' : ''}`} className={cn('relative isolate overflow-hidden text-ink outline-none', !(readOnly && fill) && 'bg-box', fill ? 'min-h-0 flex-1' : card ? 'h-[min(560px,62vh)] min-h-[200px]' : 'h-[min(560px,62vh)] min-h-[280px] rounded-[18px] shadow-[0_0_0_1px_var(--a-off)]', FULL)} ref={wrap} data-flow {...(ro ? { 'data-ro': '' } : {})} {...(card ? { 'data-plan-card-ed': dkey } : { 'data-plan-editor': '' })} {...(space ? { 'data-plan-space': '' } : {})} {...(full ? { 'data-plan-full-on': '', role: 'dialog', 'aria-label': t('plan.editor.fullScreenAria') } : {})}
      data-view={view} tabIndex={-1} onClick={onWrapClick} onKeyDownCapture={onKey} onPaste={onPaste} onPointerEnter={() => { hover.current = true; }} onPointerLeave={() => { hover.current = false; }} style={height && !full ? { height } : undefined}>
      <svg className="absolute size-0" aria-hidden="true"><defs>{[['a', 'var(--a-faint)'], ['b', 'var(--a-text)']].map(([k, c]) => <marker key={k} id={mid + k} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill={c} /></marker>)}</defs></svg>
      <Ctx.Provider value={ctx}>
        {view === 'canvas' ? <>
          <ReactFlow nodes={shown} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} onNodesChange={onNodesMove} onEdgesChange={onEdgesChange} onConnect={onConnect} onConnectEnd={onConnectEnd} connectionLineComponent={LinkLine}
            onNodeDragStart={dragStart} onNodeDragStop={dragEnd} onNodeDoubleClick={(e, n) => { if (onOpenNode) { if (!isStart(n) && !isMemo(n)) onOpenNode(n.id); return; } if (!cards && !isStart(n) && memoEdit !== n.id) { if (!ro) selectIds([n.id]); setOpenId(n.id); } }}
            {...canvasProps(ro)} {...(ro || cards ? {} : cv.handlers)} nodesDraggable={!ro && !space} nodesConnectable={!ro && !space} elementsSelectable={!ro && !space}
            {...(space ? { panOnDrag: true, selectionOnDrag: false } : {})}
            onPaneContextMenu={(e) => { e.preventDefault(); cv.close(); if (!cards) openAt(e.clientX, e.clientY); }} zoomOnDoubleClick={false} connectionRadius={64}
            onMoveStart={() => { setMenu(null); cv.close(); setAns(null); }} onMove={(e) => { if (e) ping(); }} minZoom={0.3} maxZoom={2} elevateNodesOnSelect={false} defaultViewport={vpRef.current || { x: 24, y: 24, zoom: 1 }} deleteKeyCode={null} proOptions={{ hideAttribution: true }}
            {...(FIT0 && !vpRef.current ? { fitView: true, fitViewOptions: FIT0 } : {})}>
            <Background gap={22} size={1.5} />
            {onSend && <Panel position="bottom-right">{sendBtn}</Panel>}
          </ReactFlow>
          <div ref={paneRef} data-k="pl-side" className={cn('nowheel absolute top-14 right-3 bottom-3 z-20 flex w-[min(calc(50%-18px),460px)] flex-col overflow-hidden rounded-2xl bg-box shadow-pop transition-[translate,opacity] snap', !side && 'pointer-events-none translate-x-6 opacity-0')} inert={!side} {...(side ? { 'data-plan-side': side.id } : {})}>
            {paneNode && (isMemo(paneNode) ? <MemoCard key={paneNode.id} id={paneNode.id} node={paneNode.data.node} onClose={() => setOpenId(null)} /> : <PlanCard key={fp?.id === paneNode.id ? `${paneNode.id}:${fp.n}` : paneNode.id} id={paneNode.id} node={paneNode.data.node} focus={fp?.id === paneNode.id ? fp.p : undefined} onClose={() => setOpenId(null)} />)}
          </div>
          {mapOn && <div data-k="pl-map-at" className={cn(MAP_AT, 'transition-opacity snap', !moving && 'pointer-events-none opacity-0')} data-moving={moving ? '' : undefined} aria-hidden={!moving}><CanvasMap nodes={shown} edges={edges} box={wrap} size={mapW} /></div>}
          {full && <ZoomBox ro={ro} />}
        </> : <>
          <ListView nodes={nodes.filter((n) => !isMemo(n))} edges={edges} rows={lr} choice={choice} setChoice={setChoice} act={apply} select={(id) => selectIds([id])} />
          {mapOn && <div data-k="pl-map-at" className={MAP_AT}><PlanMap vertical size={mapW} nodes={nodes} edges={edges} bright={lr.path} onJump={(p) => { const n = nearest(nodes, p); if (n) { setChoice(choiceFor(g, n.id, choice)); shownSel.current = n.id; selectIds([n.id]); } }} /></div>}
          {onSend && <div className="absolute right-3 bottom-3 z-20">{sendBtn}</div>}
        </>}
      </Ctx.Provider>
      {/* 위 도구 (시안): 왼쪽부터 간단히 보기 · 맞춤 | 답변 형식 · 보기 방식 · 전체 화면 (목록에선 앞 둘 빠짐) */}
      <div data-k="pl-tools" className="absolute top-3 right-3 z-20 flex items-center gap-0.5">
        {view === 'canvas' && <><Tip label={cards ? t('plan.editor.iconView') : t('plan.editor.cardView')}><button type="button" data-k={`ib pl-ib ${cards ? 'on' : ''}`} className={TOOL} data-plan-cards aria-pressed={cards} aria-label={t('plan.editor.cardView')} disabled={!nodes.some((n) => n.data.node.kind === 'step')} onClick={toggleCards}>
          <Eye className="size-4" strokeWidth={1.8} /></button></Tip>
          <Tip label={t('plan.editor.fitTitle')}><button type="button" data-k="ib pl-ib" className={TOOL} data-plan-fit aria-label={t('plan.editor.fitLabel')} onClick={() => rf.fitView({ ...FIT, duration: 200 })}><Scan className="size-4" strokeWidth={1.8} /></button></Tip>
          {!ro && <span data-k="pl-tsep" className="mx-1 h-4 w-px bg-off" aria-hidden="true" />}</>}
        {!ro && <Tip label={t('plan.editor.answerFormatTitle')}><button type="button" data-k="ib pl-ib" className="flex h-8 shrink-0 items-center gap-0.5 rounded-lg px-1.5 text-sub transition-colors snap hover:bg-hover hover:text-ink aria-expanded:bg-sel aria-expanded:text-ink" data-plan-ans-btn aria-haspopup="menu" aria-expanded={!!ans?.el.hasAttribute('data-plan-ans-btn')} aria-label={t('plan.editor.answerFormatLabel')}
          onClick={(e) => { const sel = latest.current.nodes.filter((n) => n.selected && n.data.node.kind === 'step').map((n) => n.id); openAns(sel.length ? sel : null, e.currentTarget); }}><AnsIcon size={16} /><ChevronDown className="size-3" /></button></Tip>}
        <Tip label={view === 'canvas' ? t('plan.editor.viewAsList') : t('plan.editor.viewAsCanvas')}><button type="button" data-k="ib pl-ib" className={TOOL} data-plan-view={view === 'canvas' ? 'list' : 'canvas'} aria-label={view === 'canvas' ? t('plan.editor.viewAsList') : t('plan.editor.viewAsCanvas')}
          onClick={() => setView(view === 'canvas' ? 'list' : 'canvas')}>{view === 'canvas' ? <List className="size-4" strokeWidth={1.8} /> : <Workflow className="size-4" strokeWidth={1.8} />}</button></Tip>
        <Tip label={full ? t('plan.editor.exitFullScreen') : t('plan.editor.fullScreen')}><button type="button" data-k="ib pl-ib" className={TOOL} data-plan-full aria-expanded={full} aria-label={full ? t('plan.zoom.out') : t('plan.editor.fullScreen')} onClick={toggleFull}>{full ? <Minimize2 className="size-4" strokeWidth={1.8} /> : <Expand className="size-4" strokeWidth={1.8} />}</button></Tip>
      </div>
      {!ro && view === 'canvas' && <KeysButton />}
      {menu && (
        <div className={cn(MENU_BOX, 'absolute z-30')} role="menu" data-plan-menu style={{ left: menu.x, top: menu.y }}>
          {/* 빈 곳 두 번 누름 = [단계 · 갈래 · 시작점 · 요소 ▸] (S2 U5, 시안 1057-1087) · 요소 ▸ = 메모 (사진·아티팩트는 뒤에) · 화살표 + = [단계 · 갈래] */}
          {[['step', CircleDot, t('plan.node.step')], ['branch', Split, t('plan.node.branch')], ...(menu.edge ? [] : [['start', Clock, t('plan.start.title')]])].map(([k, I, l]) => (
            <button key={k} type="button" role="menuitem" className={MENU_ITEM} data-plan-add={k} onMouseEnter={() => menu.sub && setMenu({ ...menu, sub: null })} onClick={() => add(k)}><I className="size-4" strokeWidth={1.8} />{l}</button>))}
          {!menu.edge && <div className="relative">
            <button type="button" role="menuitem" aria-haspopup="menu" aria-expanded={menu.sub === 'el'} className={cn(MENU_ITEM, menu.sub === 'el' && 'bg-hover')} data-plan-add="el" onMouseEnter={() => menu.sub !== 'el' && setMenu({ ...menu, sub: 'el' })} onClick={() => setMenu({ ...menu, sub: 'el' })}>
              <Shapes className="size-4" strokeWidth={1.8} /><span className="flex-1">{t('plan.add.element')}</span><ChevronRight className="size-3.5 text-faint" /></button>
            {menu.sub === 'el' && <div className={cn(MENU_BOX, 'absolute top-[-6px] left-[calc(100%+10px)] w-[196px]')} role="menu" aria-label={t('plan.add.element')} data-plan-add-sub ref={fitSub}>
              <button type="button" role="menuitem" className={MENU_ITEM} data-plan-add="memo" onClick={() => add('memo')}><StickyNote className="size-4" strokeWidth={1.8} />{t('plan.memo.add')}</button>
            </div>}
          </div>}
        </div>
      )}
      {tagIt && <TagMenu at={tag} it={tagIt} onPick={pickTag} menuRef={tagRef} />}
      {pick && <div className={cn(MENU_BOX, 'absolute max-h-[300px] min-w-[150px] overflow-auto')} role="menu" data-plan-pick-menu={pick.k} ref={pickRef} style={{ left: pick.x, top: pick.y }}>
        {pick.items.map((x) => <button key={x.v} type="button" role="menuitemradio" aria-checked={pick.cur === x.v} className={MENU_ITEM} data-plan-pick={x.v} onClick={() => { const p = pick; setPick(null); p.onPick(x.v); }}>{x.Icon && <x.Icon className="size-4" strokeWidth={1.9} />}{x.name}{pick.cur === x.v && <Check className="ml-auto size-3.5" />}</button>)}
      </div>}
      {mdlCur && <ModelMenu down right={mdl.right} data-plan-model-menu boxRef={mdlRef} style={{ left: mdl.x, top: mdl.y }} groups={ai.groups} cur={mdlCur}
        onModel={(e, m) => { const ef = ai.groups.find((g) => g.id === e)?.models.find((x) => x.id === m)?.efforts || []; setModel({ model: m, effort: ef.includes(mdlNode.effort) ? mdlNode.effort : undefined }); }}
        onEffort={(e) => setModel({ effort: e })} follow={{ on: mdlCur.follow, pick: () => setModel({ model: undefined, effort: undefined }) }} />}
      {ans && <AnsMenu ans={ans} ids={ans.ids || stepIds()} nodes={nodes} numOf={ctx.numOf} onPick={pickAns} menuRef={ansRef} />}
      {cv.cm && <CanvasMenu at={cv.cm} items={menuItems(nodes.filter(isStart).length > 1 ? cv.cm.t : { ...cv.cm.t, nodes: cv.cm.t.nodes.filter((id) => !nodes.some((n) => n.id === id && isStart(n))) }, { dup, remove: removeT, layer, color, pin })} onClose={cv.close} />}
    </div>
  );
}
// 가져오기 (bar → 편집기): 보낸 계획을 그 대화의 초안으로. 편집기가 열려 있으면 다시 그림 (rev가 바뀌면 key가 바뀜)
const revs = new Map(), pending = new Map(), subs = new Set();
// 시작점 없는 옛 workflow는 시작점을 붙임 (shared/plan.mjs withStart). 왼쪽·위로 넘친 그림은 0으로 당김
// fit = 다음에 열릴 때 화면에 맞출 노드 ('all' | id 목록, 덧붙임은 붙인 노드만)
export function loadPlanDraft(dkey, plan0, fit = 'all') {
  const d = toDraft(plan0);
  drafts.set(dkey, d); persist(dkey, d); pending.set(dkey, d); revs.set(dkey, (revs.get(dkey) || 0) + 1); focus.set(dkey, fit); hists.delete(dkey); // 새 그림 = 되돌리기 기록 새로
  for (const f of subs) f(dkey);
}
export const draftPlan = (plan) => toPlan(toDraft(plan)); // plan을 편집기가 읽었을 때의 모양 (onPlan·getPlanDraft 값과 견줄 때)
const nodeOf = ({ pos, ...n }) => n; // 노드 칸은 그대로 (규격이 칸을 더해도 여기서 빠지지 않게, 검사 = 서버 checkPlan)
function toDraft(plan0) {
  let plan = withStart(plan0); if (!plan.nodes.every((n) => n.pos)) plan = layoutPlan(plan);
  const x0 = Math.min(0, ...plan.nodes.map((n) => n.pos.x)), y0 = Math.min(0, ...plan.nodes.map((n) => n.pos.y));
  const nodes = plan.nodes.map((n) => (n.kind === 'start' ? startRf(n, { x: n.pos.x - x0, y: n.pos.y - y0 }) : { id: n.id, type: 'plan', position: { x: n.pos.x - x0, y: n.pos.y - y0 },
    data: { node: { ...nodeOf(n), items: (n.items || []).map((it) => ({ ...it })) } } })).concat((plan.memos || []).map((m) => memoRf({ ...m, pos: { x: m.pos.x - x0, y: m.pos.y - y0 } })));
  const edges = plan.edges.map((e) => ({ id: `e-${e.from[0]}.${e.from[1]}-${e.to[0]}`, source: e.from[0], sourceHandle: e.from[1], target: e.to[0], targetHandle: 'in',
    type: 'plan', data: e.bend ? { bend: { dx: e.bend.dx, dy: e.bend.dy } } : {} })); // Track D
  return { nodes, edges };
}
// 붙여넣기 대상 '캔버스' (11-28 S3·S4, docs/specs/workflow-quote-v0.md 구조 2): 비었으면 그대로, 그림이 있으면 오른쪽에 덧붙임 (id 새로 매김). 실행 안 함
// 위치가 없는 workflow(AI가 쓴 것)는 layoutPlan으로 놓음. 반환 = 'load'|'append'
export function pastePlanDraft(dkey, plan) {
  const r = pasteInto(live.get(dkey) || drafts.get(dkey), plan);
  loadPlanDraft(dkey, r.plan, r.ids || 'all'); return r.ids ? 'append' : 'load';
}
// 붙여넣을 그림 계산 (pastePlanDraft · 편집기 Ctrl+V가 같이 씀): cur = 지금 그림(React Flow) → { plan, ids: 덧붙인 노드 id 목록 | null(빈 캔버스에 그대로 놓음) }
function pasteInto(cur, plan) {
  const inc = layoutPlan(withStart(plan));
  const curStart = cur?.nodes?.find(isStart)?.data.node;
  if (!cur?.nodes?.some((n) => !isStart(n))) // 빈 캔버스(시작점만): 그대로 놓음. 걸어 둔 '언제'는 남김
    return { plan: curStart?.when ? { ...inc, nodes: inc.nodes.map((n) => (n.kind === 'start' && !n.when ? { ...n, when: curStart.when } : n)) } : inc, ids: null };
  // 덧붙임: 붙인 쪽 시작점과 그 화살표는 뺌 (시작점은 하나) → 덧붙인 흐름은 사람이 시작점에서 이어 줌 (안 이으면 보낼 때 오류)
  const incStart = inc.nodes.find((n) => n.kind === 'start');
  const body = { nodes: inc.nodes.filter((n) => n !== incStart), edges: inc.edges.filter((e) => e.from[0] !== incStart?.id) };
  const curPlan = toPlan(cur);
  const tag = Date.now().toString(36), rid = (id) => `${id}_${tag}`.slice(0, 40);
  const right = Math.max(...curPlan.nodes.map((n) => n.pos.x)) + LAYOUT.dx, top = Math.min(...curPlan.nodes.map((n) => n.pos.y)), x0 = Math.min(...body.nodes.map((n) => n.pos.x)), y0 = Math.min(...body.nodes.map((n) => n.pos.y));
  return { plan: { nodes: [...curPlan.nodes, ...body.nodes.map((n) => ({ ...n, id: rid(n.id), pos: { x: n.pos.x - x0 + right, y: n.pos.y - y0 + top } }))],
    edges: [...curPlan.edges, ...body.edges.map((e) => ({ ...e, from: [rid(e.from[0]), e.from[1]], to: [rid(e.to[0]), 'in'] }))] }, ids: body.nodes.map((n) => rid(n.id)) };
}
// 고른 노드(와 그 사이 화살표) → 복사할 workflow | null (A1). 조각 검사(시작점에서 다 닿아야 함)를 지나게 시작점을 붙여 들어오는 화살표가 없는 노드에 이음 (붙여넣을 때 이 시작점은 빠짐)
function selPlan(d) {
  const ns = d.nodes.filter((n) => n.selected && !isStart(n)); if (!ns.length) return null;
  const ids = new Set(ns.map((n) => n.id)), p = toPlan({ nodes: ns, edges: d.edges.filter((e) => ids.has(e.source) && ids.has(e.target)) });
  let sid = 'start'; for (let i = 1; ids.has(sid); i++) sid = `start${i}`;
  const edges = [...p.edges], reach = new Set(), walk = (id) => { if (reach.has(id)) return; reach.add(id); for (const e of p.edges) if (e.from[0] === id) walk(e.to[0]); };
  for (const n of [...p.nodes.filter((x) => !p.edges.some((e) => e.to[0] === x.id)), ...p.nodes]) if (!reach.has(n.id)) { edges.push({ from: [sid, 'out'], to: [n.id, 'in'] }); walk(n.id); }
  const x = Math.min(...p.nodes.map((n) => n.pos.x)), y = Math.min(...p.nodes.map((n) => n.pos.y));
  return { nodes: [{ id: sid, kind: 'start', items: [], pos: { x: x - LAYOUT.dx / 2, y } }, ...p.nodes], edges };
}
// props: dkey, onSend?, initialPlan?(초안이 없을 때 이 plan으로 시작 · 대화 속 카드), card, readOnly, height, onWhen, onPlan
export function PlanEditor(props) {
  const { dkey, initialPlan } = props;
  restore(dkey); // 이 PC에 남긴 고친 판 (앱을 다시 켠 뒤 처음 열 때)
  if (initialPlan && !drafts.has(dkey) && !live.has(dkey)) drafts.set(dkey, toDraft(initialPlan)); // 같은 읽기 길 (withStart·layoutPlan)
  const [rev, setRev] = useState(revs.get(dkey) || 0);
  useEffect(() => { setRev(revs.get(dkey) || 0); const f = (k) => { if (k === dkey) setRev(revs.get(k)); }; subs.add(f); return () => { subs.delete(f); }; }, [dkey]);
  // 옛 편집기가 내려가며 남긴 초안이 가져온 계획을 덮지 않게 다시 넣음
  useLayoutEffect(() => { const d = pending.get(dkey); if (d) { drafts.set(dkey, d); pending.delete(dkey); } }, [dkey, rev]);
  return <ReactFlowProvider key={`${dkey}#${rev}`}><Editor key={dkey} {...props} /></ReactFlowProvider>;
}

// 칩 상태: done 끝남 · cur 지금 · pause 여기서 확인 대기 · halt 멈춘 단계 · again 다시 돌 차례 · skip 안 감(흐림) · wait 아직
//   again (12-02 T6) = 서버 run.again (planAgain): 반복 고리가 돌아오기 전이라 아직 run.done에 있어도 '끝남'으로 안 보임. 그 갈래의 지난 판단으로 흐리게 하지도 않음 (다시 판단함)
function chipStates(plan, run) {
  const done = new Set(run.done.map((x) => x.nodeId)), off = new Set(), live = run.status === 'running' || run.status === 'paused' || (run.status === 'stopped' && !!run.at); // 멈춘 자리가 남은 중단(재개 가능) = 남은 단계는 '아직' (11-29 H)
  const again = new Set(live ? run.again || [] : []);
  for (const x of run.done) if (x.choice && !again.has(x.nodeId)) { const e = plan.edges.find((y) => y.from[0] === x.nodeId && y.from[1] !== x.choice); if (e && !done.has(e.to[0])) off.add(e.to[0]); }
  const at = new Set(run.group || [run.at]), pz = new Set(run.pausedGroup || [run.paused]); // 병렬 묶음 = 여러 칩이 같이 지금·확인 대기
  return Object.fromEntries(plan.nodes.map((n) => [n.id, run.status === 'paused' && pz.has(n.id) ? 'pause' : again.has(n.id) ? 'again' : done.has(n.id) ? 'done'
    : at.has(n.id) && run.status !== 'paused' ? (run.status === 'running' ? 'cur' : 'halt') : !live || off.has(n.id) ? 'skip' : 'wait']));
}
// AI가 세운 계획 (앱 도구 todo_set): todo 상태 → 칩
const TODO_CHIP = { completed: 'done', in_progress: 'cur', pending: 'wait' };
const byTime = (x, y) => String(x.createdAt || '').localeCompare(String(y.createdAt || ''));
const planName = (plan) => (plan.by === 'claude' ? t('plan.name.aiTodo') : planOrder(plan).order.find((n) => n.kind !== 'start')?.name || 'workflow');
const firstLine = (s) => String(s || '').trim().split('\n')[0];

// 이 대화의 계획 전체: conv.plans = 최근 것만 → GET /api/convs/:id/plans로 채움 (오래된 것부터). 칩 줄 · 실행 메시지 · 대화 히스토리가 같이 씀
export function useConvPlans(conv, convId, ME) {
  const [all, setAll] = useState(null);
  const recent = conv?.plans, key = (recent || []).map((p) => p.id).join(',');
  useEffect(() => {
    if (!convId || !key || !ME) { setAll(null); return undefined; }
    let off = false;
    api('GET', `/api/convs/${convId}/plans?${q(ME)}`).then((d) => { if (!off) setAll(d.plans || []); }).catch(() => {});
    return () => { off = true; };
  }, [convId, ME, key]);
  return useMemo(() => { const m = new Map(); for (const p of all || []) m.set(p.id, p); for (const p of recent || []) m.set(p.id, p); return [...m.values()].sort(byTime); }, [all, recent]);
}
// 한 계획의 보기 (칩 줄 · 지도 창): 상태 = 사람 계획은 지금 실행(run)이 그 계획일 때만 (지난 계획 = 상태 없음), AI 할 일 = 할 일 상태 · strip = RunStrip 모양 (AI 할 일 = 목록 순서 한 줄)
export function planView(plan, run) {
  const claude = plan.by === 'claude', r = !claude && run?.planId === plan.id ? run : null;
  const st = claude ? Object.fromEntries(plan.nodes.map((n) => [n.id, TODO_CHIP[n.status] || 'wait'])) : r ? chipStates(plan, r) : {};
  if (r) for (const n of plan.nodes) if (n.kind === 'start') st[n.id] = 'done'; // 시작점 = 이미 지남 (시안 RUN_STATE)
  const strip = claude ? { nodes: plan.nodes.map((n, i) => (n.icon ? n : { ...n, num: i + 1 })), edges: plan.nodes.slice(1).map((n, i) => ({ from: [plan.nodes[i].id, 'out'], to: [n.id, 'in'] })) } : plan;
  return { plan, claude, r, st, strip, title: planName(plan) };
}
// 대화 히스토리 줄 (주인 12-14, 지난 일 찾는 곳 하나): 내 말 하나 = 한 줄 · workflow 실행 하나 = 한 줄 (그 실행의 첫 단계 글 자리, 글 = workflow 이름, wf)
export function historyItems(messages, plans) {
  const by = new Map(plans.map((p) => [p.id, p])), seen = new Set(), out = [];
  for (const m of messages) {
    if (m.authorType !== 'human') continue;
    const s = m.planStep || m.planJudge;
    if (!s) { if (String(m.text || '').trim()) out.push({ id: m.id, text: m.text }); continue; }
    if (seen.has(s.planId)) continue;
    seen.add(s.planId);
    const p = by.get(s.planId);
    out.push({ id: m.id, text: p ? planName(p) : s.name || 'workflow', wf: true, plan: p || null });
  }
  return out;
}
// workflow마다 첫 실행 글 id (그 글 위에 보낸 workflow 말풍선)
export function planFirsts(messages) {
  const seen = new Set(), out = new Set();
  for (const m of messages) { const s = m.planStep || m.planJudge; if (s && !seen.has(s.planId)) { seen.add(s.planId); out.add(m.id); } }
  return out;
}
// 대화 안 그 자리로 (대화 히스토리 줄 · 실행 기록 줄): 가운데로 스크롤 + 잠깐 테 (data-hit)
export const hitEl = (el) => { if (!el) return; el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.dataset.hit = ''; setTimeout(() => delete el.dataset.hit, 1600); };
// 실행 기록 줄 → 그 실행 위치 (12-07): 'mmp:open-conv' {id, planId} = 그 대화가 그려진 뒤 그 계획의 첫 실행 글로 (PlanStrip)
let jumpTo = null; // {convId, planId} (칩 줄이 아직 없을 때 온 것도 받게 여기에)
window.addEventListener('mmp:open-conv', (e) => { const d = e.detail; jumpTo = d?.planId ? { convId: d.id, planId: d.planId } : null; });

const RO_CTX = (st) => ({ readOnly: true, numOf: () => '', off: () => false, st }); // 편집기 밖 설명 창 = 보기 전용 + 실행 상태
const POP = 'w-[360px] max-h-[min(520px,var(--radix-popover-content-available-height))] gap-0 overflow-hidden rounded-2xl bg-box p-0 text-ink shadow-pop ring-0';
const WAIT = 'inline-flex h-5 shrink-0 items-center rounded-full bg-sel px-[7px] text-[11px] text-sub';
const PILL = 'inline-flex h-7 shrink-0 items-center gap-1 rounded-full bg-chip px-3 text-[12.5px] text-ink transition-colors snap hover:bg-chip-hover';
const SMALL_BTN = 'h-7 rounded-full px-3 text-[12px]';
const CARD_H = 'flex min-w-0 items-center gap-1.5 text-[12px] text-sub';
const TAG = 'shrink-0 rounded-full bg-tint px-1.5 text-[11px] text-faint';
const HIT = '[[data-hit]_&]:shadow-[0_0_0_1.5px_var(--a-text)]';

/**
 * 대화 칩 줄 (S3 B-U3 · A-U9, 주인 12-14): 머리 줄 바로 아래 왼쪽 위에 뜬 한 줄. 대화 화면에 지금 보이는 workflow의 칩 (스크롤 따라 바뀜, 보이는 것 없으면 없음)
 * - 사람 workflow 하나 + AI 할 일 하나까지 (같이 보이면 둘 다). 앞 아이콘 = 지도 창 (AI 할 일 = Sparkles) · 보낸 workflow 말풍선도 같은 창 ('acora-plan-win')
 * - 칩(RunStrip) 누름 = 그 단계 설명 창(보기 전용)이 칩 바로 아래 · 끝 = [재개](멈춘 workflow) · 실제만: 기다리는 중 · 대기 N
 * - 멈춤 = 입력칸 멈춤 단추 · 오류 = 대화 안 한 줄 (PlanPauseCard) · 걸린 시간 · 칩마다 결과로 이동 · 보충 내용 없음 (주인 Q3)
 * 보이는 것 = 대화 칸 안 [data-msg]·[data-plan-msg]·[data-plan-pause-card] 중 화면에 걸친 것 → 그 글이 속한 계획 (단계 글 = 그 계획, 사람 글 = 그 턴의 AI 할 일, AI 답 = 앞 것을 이어 받음)
 * 선택자: [data-plan-strip] [data-plan-bar][data-plan][data-by][data-status] [data-plan-win-btn] [data-strip-node] [data-plan-pop=노드 id] [data-plan-resume] [data-plan-waiting] [data-plan-queued] · 지도 창 [data-plan-win]
 */
export function PlanStrip({ conv, convId, plans, messages = [], onResume, queued = 0 }) {
  const ref = useRef(), anchor = useRef(null), run = conv?.run;
  const [vis, setVis] = useState([]);
  const [pop, setPop] = useState(null); // {pid, id, el}
  const [win, setWin] = useState(null); // 지도 창 {id, at}
  useEffect(() => { setWin(null); setPop(null); setVis([]); }, [convId]);
  const by = new Map(plans.map((p) => [p.id, p])), own = new Map();
  { const todo = new Map(plans.filter((p) => p.by === 'claude' && p.turn).map((p) => [p.turn, p.id])); let cur = [];
    for (const m of messages) { const s = m.planStep || m.planJudge; if (s || m.authorType === 'human') cur = [...(s ? [s.planId] : []), ...(todo.has(m.id) ? [todo.get(m.id)] : [])]; own.set(m.id, cur); } }
  const look = () => {
    const sc = ref.current?.parentElement?.querySelector('[data-msgs-scroll]'); if (!sc) return;
    const b = sc.getBoundingClientRect(), seen = [];
    for (const el of sc.querySelectorAll('[data-msg], [data-plan-msg], [data-plan-pause-card]')) {
      const r = el.getBoundingClientRect(); if (r.bottom <= b.top || r.top >= b.bottom) continue;
      for (const id of 'planPauseCard' in el.dataset ? [run?.planId] : own.get(el.dataset.msg ?? el.dataset.planMsg) || []) if (id && by.has(id) && !seen.includes(id)) seen.push(id);
    }
    const next = [seen.filter((id) => by.get(id).by !== 'claude').at(-1), seen.filter((id) => by.get(id).by === 'claude').at(-1)].filter(Boolean);
    setVis((v) => (v.join() === next.join() ? v : next));
  };
  const lookRef = useRef(look); lookRef.current = look;
  useEffect(() => { look(); });
  useEffect(() => {
    const host = ref.current?.parentElement, sc = host?.querySelector('[data-msgs-scroll]'); if (!sc) return undefined;
    let raf = 0; const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => lookRef.current()); };
    const ro = new ResizeObserver(on); ro.observe(sc);
    const open = (e) => { e.stopPropagation(); if (e.detail?.planId) setWin({ id: e.detail.planId, at: 0 }); }; // 보낸 workflow 말풍선 = 같은 지도 창
    sc.addEventListener('scroll', on, { passive: true }); host.addEventListener('acora-plan-win', open);
    return () => { sc.removeEventListener('scroll', on); host.removeEventListener('acora-plan-win', open); ro.disconnect(); cancelAnimationFrame(raf); };
  }, [convId]);
  const [, bump] = useState(0);
  useEffect(() => { const on = () => bump((n) => n + 1); window.addEventListener('mmp:open-conv', on); return () => window.removeEventListener('mmp:open-conv', on); }, []); // 이미 열린 대화 = 다시 그려 아래가 봄
  useEffect(() => { // 실행 기록 줄에서 옴: 이 대화가 다 읽힌 뒤 한 번 (그 글이 없으면 대화만 열림)
    if (jumpTo?.convId !== convId || conv?.id !== convId) return;
    const el = ref.current?.parentElement?.querySelector(`[data-plan-id="${CSS.escape(jumpTo.planId)}"][data-plan-msg]`); jumpTo = null; hitEl(el);
  });

  const views = vis.filter((id) => by.has(id)).map((id) => planView(by.get(id), run)); // 계획 목록이 바뀐 직후 한 번은 vis가 옛 id일 수 있음
  const wp = win && by.get(win.id), wv = wp && planView(wp, run);
  const pv = pop && views.find((v) => v.plan.id === pop.pid), pn = pv?.plan.nodes.find((n) => n.id === pop.id);
  anchor.current = pn ? pop.el : null;
  const openWin = (id, el) => { setPop(null); setWin((x) => (x?.id === id ? null : { id, at: Math.max(0, el.getBoundingClientRect().left - ref.current.getBoundingClientRect().left) })); };
  return (
    <div ref={ref} className="relative z-[5] h-0 shrink-0" data-plan-strip>
      <div className={cn('absolute top-0 left-3 flex h-9 items-center gap-2 transition-opacity snap', !views.length && 'pointer-events-none opacity-0')} inert={!views.length || undefined}>
        {views.map((v) => {
          const r = v.r, resumable = !!(r && r.status === 'stopped' && r.at && onResume);
          return (
            <div key={v.plan.id} className="flex h-9 items-center gap-1.5 rounded-full bg-box pr-2 pl-1 text-[12px]" data-plan-bar data-plan={v.plan.id} data-by={v.claude ? 'claude' : 'user'}
              data-status={v.claude ? (v.plan.nodes.every((n) => n.status === 'completed') ? 'done' : 'running') : r?.status || 'done'}>
              <Tip label={v.title}><button type="button" data-k="ib" className={cn(TOOL, 'size-7 rounded-full aria-expanded:bg-sel aria-expanded:text-ink')} data-plan-win-btn aria-expanded={win?.id === v.plan.id} aria-label={v.title} onClick={(e) => openWin(v.plan.id, e.currentTarget)}>
                {v.claude ? <Sparkles className="size-4" strokeWidth={1.8} /> : <Workflow className="size-4" strokeWidth={1.8} />}</button></Tip>
              <RunStrip plan={v.strip} run={v.st} open={pop?.pid === v.plan.id ? pop.id : null} onNode={(id, el) => setPop((p) => (p?.pid === v.plan.id && p.id === id ? null : { pid: v.plan.id, id, el }))} />
              {r?.status === 'running' && r.waiting && <Tip label={t('plan.bar.waitingSubAgent')}><span className={WAIT} data-plan-waiting>{t('plan.bar.waiting')}</span></Tip>}
              {r?.status === 'paused' && queued > 0 && <Tip label={t('plan.bar.queuedTip')}><span className={WAIT} data-plan-queued>{t('plan.bar.queued', { queued })}</span></Tip>}
              {resumable && <Tip label={t('plan.bar.resumeFromStopped')}><button type="button" className={PILL} data-plan-resume onClick={onResume}><Play className="size-3 fill-current" />{t('plan.bar.resume')}</button></Tip>}
            </div>
          );
        })}
      </div>
      <Popover open={!!pn} onOpenChange={(o) => { if (!o) setPop(null); }}>
        <PopoverAnchor virtualRef={anchor} />
        {pn && <PopoverContent side="bottom" align="start" sideOffset={6} collisionPadding={12} className={POP} data-plan-pop={pn.id} onOpenAutoFocus={(e) => e.preventDefault()} onInteractOutside={(e) => { if (e.target.closest?.('[data-run-strip]')) e.preventDefault(); }}>
          <PlanCtx.Provider value={RO_CTX(pv.st)}><PlanCard id={pn.id} node={pn} onClose={() => setPop(null)} /></PlanCtx.Provider>
        </PopoverContent>}
      </Popover>
      {wv && <PlanWin key={wv.plan.id} w={wv} at={win.at} onClose={() => setWin(null)} />}
    </div>
  );
}

// 지도 창 (시안 Chat RunWin · A-U10): 칩 줄 앞 아이콘·보낸 workflow 말풍선 → 그 계획 지도 = 읽기 전용 편집기 + 실행 상태 (AI 할 일 = 시작점 AI 표시)
//   처음엔 칩 줄 바로 아래 · 머리 잡고 옮김 · 오른쪽·아래·모서리 손잡이로 크기 (손잡이가 편집기 위 = 목록 보기에서도) · 노드 두 번 누름 = 창 바로 옆 설명 창 상자 360 (같은 높이, 보기 전용)
//   Esc = 설명 창 먼저, 다음 창 (전체 화면 팝업이 열렸으면 Esc는 팝업만, 편집기가 먼저 막음) · X
// 선택자: [data-plan-win=계획 id] [data-plan-win-close] [data-plan-win-node=노드 id] [data-resize=r|b|rb]
const hash = (s) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 0).toString(36);
function PlanWin({ w, at, onClose }) {
  const [pos, setPos] = useState({ x: 0, y: 0 }), [sz, setSz] = useState({ w: 720, h: 460 }), [node, setNode] = useState(null), ref = useRef();
  useLayoutEffect(() => { const W = ref.current?.offsetParent?.clientWidth; if (W) setSz((z) => ({ ...z, w: Math.max(360, Math.min(z.w, W - at - 16)) })); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const close = useRef(); close.current = () => (node ? setNode(null) : onClose());
  useEffect(() => { const k = (e) => { if (e.key === 'Escape') close.current(); }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); }, []);
  const ns = w.plan.nodes, plan = w.claude ? { nodes: ns.map(({ pos: _, status: __, ...n }) => n), edges: ns.slice(1).map((n, i) => ({ from: [ns[i].id, 'out'], to: [n.id, 'in'] })) } : w.plan; // AI 할 일 = 목록 순서 한 줄 (칩 줄과 같음), 자리 없음(모두 0,0) → 편집기가 놓음 (layoutPlan)
  const dkey = `win:${w.plan.id}:${hash(JSON.stringify(plan.nodes.map((n) => [n.id, n.name])))}`; // AI 할 일은 같은 계획이 고쳐짐 → 바뀌면 새 그림
  if (!live.has(dkey)) focus.set(dkey, 'all'); // 열 때 전체가 보이게 맞춤
  useEffect(() => () => { setTimeout(() => dropPlanDrafts((k) => k.startsWith(`win:${w.plan.id}:`))); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- 편집기가 내려가며 남긴 초안까지 (다음 틱)
  const drag = (fn) => (e) => {
    if (e.button !== 0 || e.target.closest('button')) return; e.preventDefault(); e.stopPropagation();
    const s = { x: e.clientX, y: e.clientY, pos, sz }, mv = (ev) => fn(s, ev.clientX - s.x, ev.clientY - s.y);
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  const size = (dir) => drag((s, dx, dy) => setSz({ w: dir.includes('r') ? Math.max(360, s.sz.w + dx) : s.sz.w, h: dir.includes('b') ? Math.max(240, s.sz.h + dy) : s.sz.h }));
  const n = node && ns.find((x) => x.id === node);
  const BOX = 'pointer-events-auto flex shrink-0 flex-col overflow-hidden rounded-2xl bg-box shadow-pop animate-in fade-in-0 zoom-in-95 snap';
  return (
    <div ref={ref} className="pointer-events-none absolute top-[calc(100%+40px)] z-30 flex items-start gap-3" style={{ left: at, translate: `${pos.x}px ${pos.y}px` }}>
      <section role="dialog" aria-label={w.title} data-plan-win={w.plan.id} className={cn(BOX, 'relative')} style={{ width: sz.w, height: sz.h }}>
        <header className="flex h-12 shrink-0 cursor-grab items-center gap-2 pr-2 pl-4 select-none active:cursor-grabbing" onPointerDown={drag((s, dx, dy) => setPos({ x: s.pos.x + dx, y: s.pos.y + dy }))}>
          {w.claude ? <Sparkles className="size-4 shrink-0 text-sub" strokeWidth={1.8} /> : <Workflow className="size-4 shrink-0 text-sub" strokeWidth={1.8} />}
          <span className="truncate text-[14px] font-semibold text-ink">{w.title}</span><span className="flex-1" />
          <Tip label={t('plan.node.close')}><button type="button" data-k="ib" className={TOOL} data-plan-win-close aria-label={t('plan.node.close')} onClick={onClose}><X className="size-4" /></button></Tip>
        </header>
        <PlanEditor dkey={dkey} initialPlan={plan} readOnly fill st={w.claude || w.r ? w.st : null} byAi={w.claude} onOpenNode={setNode} />
        <span data-resize="r" className="absolute inset-y-3 right-0 z-40 w-1.5 cursor-ew-resize" onPointerDown={size('r')} />
        <span data-resize="b" className="absolute inset-x-3 bottom-0 z-40 h-1.5 cursor-ns-resize" onPointerDown={size('b')} />
        <span data-resize="rb" className="absolute right-0 bottom-0 z-40 size-4 cursor-nwse-resize" onPointerDown={size('rb')} />
      </section>
      {n && <section key={n.id} aria-label={t('plan.win.nodePane')} className={cn(BOX, 'w-[360px]')} style={{ height: sz.h }} data-plan-win-node={n.id}>
        <PlanCtx.Provider value={RO_CTX(w.st)}><PlanCard id={n.id} node={n} onClose={() => setNode(null)} /></PlanCtx.Provider>
      </section>}
    </div>
  );
}

// 보낸 workflow 말풍선 (시안 Chat FlowMsg · A-L13): 내 말 자리 [아이콘 · 이름 + 칩 줄] · 누르면 지도 창 (칩 줄 앞 아이콘과 같은 창)
function FlowMsg({ plan }) {
  const v = planView(plan, null);
  return (
    <button type="button" data-k="pl-flow" data-plan-flow className={cn('flex max-w-[78%] flex-col gap-2.5 self-end rounded-[20px] bg-bubble px-4 py-3 text-left transition-[filter,box-shadow] snap hover:brightness-[.97]', HIT)} aria-label={t('plan.msg.openMap', { v: v.title })}
      onClick={(e) => e.currentTarget.dispatchEvent(new CustomEvent('acora-plan-win', { bubbles: true, detail: { planId: plan.id } }))}>
      <span className="flex min-w-0 items-center gap-2 text-[14.5px] font-semibold text-ink"><Workflow className="size-4 shrink-0 text-sub" strokeWidth={1.9} /><span className="truncate">{v.title}</span></span>
      <RunStrip plan={v.strip} />
    </button>
  );
}
// 단계 머리 (시안 Chat NodeHead · A-L14): 아이콘 칩 + 이름 · 누르면 바로 아래 설명 창 (보기 전용, X·Esc·바깥으로 닫힘). 지금 단계 = 도는 테
function NodeHead({ node, st }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" data-k="pl-head" data-plan-head={node.id} className={cn('-ml-1 flex min-w-0 items-center gap-2.5 rounded-full py-0.5 pr-2.5 pl-1 text-[13.5px] font-semibold text-ink transition-colors snap hover:bg-hover data-[state=open]:bg-sel', HIT)}>
          <span className="relative grid size-[26px] shrink-0 place-items-center rounded-full bg-chip text-ink-2">
            {node.kind === 'branch' ? <Split className="size-[14px]" strokeWidth={1.9} /> : <Glyph d={ICONS[iconOf(node)]} size={14} sw={1.9} />}
            {st === 'cur' && <span className="absolute -inset-[3px] animate-spin rounded-full border-[1.6px] border-transparent border-t-ink [animation-duration:1s] motion-reduce:animate-none" />}
          </span>
          <span className="truncate">{node.name || (node.kind === 'branch' ? t('plan.node.branch') : t('plan.node.step'))}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent side="bottom" align="start" sideOffset={6} collisionPadding={12} className={POP} data-plan-pop={node.id} onOpenAutoFocus={(e) => e.preventDefault()}>
        <PlanCtx.Provider value={RO_CTX(st ? { [node.id]: st } : {})}><PlanCard id={node.id} node={node} onClose={() => setOpen(false)} /></PlanCtx.Provider>
      </PopoverContent>
    </Popover>
  );
}

/**
 * 실행 메시지 (S3 B-U4 · A-U11, 시안 Chat FlowMsg · NodeHead · judge): 계획 단계 글 = 단계 머리 (누르면 설명 창) · 그 workflow의 첫 글 위 = 보낸 workflow 말풍선
 * - 갈래 판단 = 한 줄 [갈래 · 이름 · 맞음/아님 · 판단 첫 줄] (누르면 판단 글 펼침, 실제만) · 사람 쪽 판단 요청 글은 숨김
 * - 실제만 (유지): 모델 칩 · 다시 N · 병렬 묶음(단계마다 머리 칩) · 고칠 점
 * plans = 이 대화의 계획 (useConvPlans) · run = conv.run · first = 이 workflow의 첫 실행 글 (planFirsts)
 * 선택자: [data-plan-msg=글 id][data-plan-id] · 단계 [data-plan-step][data-plan-group][data-retry] [data-plan-head=노드 id] [data-plan-par] · 판단 [data-plan-judge][data-choice] · 말풍선 [data-plan-flow]
 */
const MSG_ROW = 'group/msg relative flex flex-col gap-2.5'; // 대화 글 한 줄 = ChatMessage MSG와 같은 모양 (가져오면 Plan ↔ ChatMessage 순환)
export function PlanMsg({ msg, plans = [], run = null, first = false }) {
  const s = msg.planStep, j = msg.planJudge, pid = (s || j).planId || '', plan = plans.find((p) => p.id === pid) || null;
  const flow = first && plan && plan.by !== 'claude' ? <FlowMsg plan={plan} /> : null;
  const row = { 'data-plan-msg': msg.id, 'data-plan-id': pid };
  if (s) {
    const st = plan ? planView(plan, run).st : {}, nodeOf = (g) => plan?.nodes.find((n) => n.id === g.nodeId) || { id: g.nodeId, kind: 'step', name: g.name || '', items: g.items || [] };
    const heads = s.group?.length ? s.group : [s];
    return (
      <div data-k="aw-msg" className={cn(MSG_ROW, '-mb-3 pt-1')} data-plan-step={s.nodeId} {...(s.group?.length ? { 'data-plan-group': s.group.map((g) => g.nodeId).join(' ') } : {})} data-retry={s.retry || 0} {...row}>
        {flow}
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          {s.group?.length > 0 && <Tip label={t('plan.stepCard.runParallelSubAgent')}><span className={cn(TAG, 'bg-sel text-ink')}>{t('plan.stepCard.parallelN', { n: s.group.length })}</span></Tip>}
          {heads.map((g) => <span key={g.nodeId} className="flex min-w-0 items-center gap-1.5" {...(s.group?.length ? { 'data-plan-par': g.nodeId } : {})}><NodeHead node={nodeOf(g)} st={st[g.nodeId]} /><StepChip s={g} /></span>)}
          {s.retry ? <Tip label={t('plan.stepCard.runAgain')}><span className={TAG}>{t('plan.stepCard.retryN', { retry: s.retry })}</span></Tip> : null}
        </div>
        {s.note ? <div className="flex items-baseline gap-2 text-[13px] text-sub"><span className={TAG}>{t('plan.stepCard.toFix')}</span><span className="break-words whitespace-pre-wrap">{s.note}</span></div> : null}
      </div>
    );
  }
  if (msg.authorType === 'human') return flow ? <div data-k="aw-msg" className={MSG_ROW} {...row}>{flow}</div> : null;
  const word = j.choice === 'yes' ? t('plan.node.portYes') : j.choice === 'no' ? t('plan.node.portNo') : t('plan.msg.undecided');
  return (
    <div data-k="aw-msg" className={MSG_ROW} data-plan-judge={j.nodeId} data-choice={j.choice || ''} {...row}>
      {flow}
      <details className="group/j min-w-0 text-[13.5px] text-sub">
        <summary className={cn('flex min-w-0 cursor-pointer list-none items-center gap-2 rounded-md [&::-webkit-details-marker]:hidden', HIT)} aria-label={t('plan.msg.branchDecision')}>
          <Split className="size-3.5 shrink-0" strokeWidth={1.9} /><span className="shrink-0">{j.name || t('plan.node.branch')}</span>
          <b data-k={j.choice ? '' : 'err'} className={cn('shrink-0 font-medium', j.choice ? 'text-ink-2' : 'text-err')}>{word}</b>
          {firstLine(msg.text) && <span className="min-w-0 truncate group-open/j:hidden">· {firstLine(msg.text)}</span>}
        </summary>
        <div className="mt-1.5 rounded-lg bg-tint px-3 py-2 break-words whitespace-pre-wrap">{msg.text}</div>
      </details>
    </div>
  );
}
// 단계의 모델 칩 (v19 E): 그 단계를 보낼 때 쓴 값 (planStep.engine·model·effort, 묶음은 단계마다)
function StepChip({ s }) {
  const E = useEngines();
  return s.engine ? <ModelChip small groups={modelGroups(E, s.engine)} engine={s.engine} model={s.model || ''} effort={s.effort || ''} data-plan-model-chip={s.model || s.engine} /> : null;
}

// 여기서 확인 (paused, v6 U7e): [계속] 하나. 고칠 말은 채팅으로 (멈춤 = 사람 차례, 바로 그 단계에)
// 멈춘 workflow의 오류 (주인 Q3 '오류 = 채팅으로'): 칩 줄 대신 대화 끝에 한 줄 [data-plan-error]
export function PlanPauseCard({ conv, onContinue }) {
  const [busy, setBusy] = useState(false);
  const run = conv?.run;
  if (run?.status === 'stopped' && run.error) return <p data-k="aw-msg" className="m-0 text-[14px] text-err" data-plan-error>{run.error}</p>;
  if (run?.status !== 'paused') return null;
  const node = (conv.plans || []).find((p) => p.id === run.planId)?.nodes.find((n) => n.id === run.paused);
  const act = async (f) => { setBusy(true); try { await f(); } catch { /* 부르는 쪽이 알림 */ } finally { setBusy(false); } };
  return (
    <div data-k="aw-msg" className={MSG_ROW} data-plan-pause-card={run.paused}>
      <div data-k="pl-pause-card" className="flex w-[min(520px,100%)] flex-col gap-2 rounded-2xl bg-box px-3.5 py-3 shadow-[0_0_0_1.5px_var(--a-warn-fill)]">
        <div data-k="pl-card-h" className={CARD_H}><Flag className="size-[13px] fill-current text-warn-fill" /><b className="font-semibold text-ink">{t('plan.pause.label')}</b>{node?.name ? <span className="truncate">{node.name}</span> : null}
          <span className="ml-auto flex shrink-0 gap-1.5">
            <Tip label={t('plan.pauseCard.toNextStep')}><Button data-k="aw-btn pri" size="sm" className={SMALL_BTN} data-plan-continue disabled={busy} onClick={() => act(onContinue)}><Play className="size-3 fill-current" />{t('plan.pauseCard.continue')}</Button></Tip>
          </span>
        </div>
      </div>
    </div>
  );
}

// 시험 고리 (localStorage 'acora.test' === '1', 다른 시험 고리 acora:test-msg·test-live와 같은 조건): window 'acora:test-conv' {convId, conv} → 화면의 conv에 덮어씀 (진짜 claude 없이 paused·Claude 할 일 bar 흉내)
export function usePlanTestConv(convId, setData) {
  useEffect(() => {
    let on = false; try { on = localStorage.getItem('acora.test') === '1'; } catch { /* 저장소 못 씀 */ }
    if (!on || !convId) return undefined;
    const f = (e) => { const d = e.detail || {}; if (d.convId === convId && d.conv) setData((x) => ({ ...x, conv: { ...(x.conv || {}), ...d.conv } })); };
    window.addEventListener('acora:test-conv', f);
    return () => window.removeEventListener('acora:test-conv', f);
  }, [convId, setData]);
}
