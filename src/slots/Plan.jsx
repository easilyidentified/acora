import React, { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ReactFlow, ReactFlowProvider, Background, Panel, Handle, Position, useNodesState, useEdgesState, useReactFlow, useNodesInitialized, useViewport } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { IconAlert, IconBranch, IconBulb, IconCheck, IconClock, IconEye, IconExpand, IconFile, IconFitView, IconMinus, IconPlay, IconDown, IconDownload, IconReturn, IconFlag, IconFlow, IconList, IconPlus, IconSend, IconShrink, IconSpark, IconStop, IconTrash, IconUp, IconX } from './icons.jsx';
import { StatusMark, CHIP_STATE } from '../status.jsx'; // 칩 색 = 상태 4종과 같게 (cur 작업 중 · pause 나를 기다림 · halt 실패 · done 끝남)
import { api, q, copyText } from './awUtil.js';
import { ME } from '../me.js';
import { modKey, kbd } from './keys.js';
import { partToClip, clipToPart } from '../../shared/parts.mjs';
import { planOrder, planStart, keepsFile, cardFile } from '../../shared/planOrder.mjs';
import { useSupp } from './SuppView.jsx';
import { layoutPlan, LAYOUT, withStart, whenText, cleanWhen, reachable, itemType, itemName } from '../../shared/plan.mjs';
import { canvasProps, useShiftWheel, useCanvasMenu, CanvasMenu, menuItems } from './canvasControls.jsx';
import PlanEdge from './PlanEdge.jsx';
import ListView from './ListView.jsx';
import PlanMap from './PlanMap.jsx';
import * as ops from './planOps.js';
import { listRows, choiceFor } from './planRows.js';
import { PlanCtx, Field, isTyping, AnsBubble, ANS_ICON, ANS_KEYS, TagButton, TagMenu, tagText, tagPatch } from './planShared.jsx';
import { ANSWER } from '../../shared/terms.mjs';
import { motionMs, motionEase } from '../motion.js';
import './plan.css';
import './planEdit.css';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 프롬프팅 시각화 C1 (docs/specs/prompt-viz.md). 대화 화면(ConvPane)·패널(PanelChat) 공용
 * - 글/workflow 전환은 입력칸(src/slots/Composer.jsx)의 왼쪽 끝 아이콘 (11-27)
 * - PlanEditor: 그리드 창 (React Flow). 빈 곳 더블클릭·'+' → [단계 | 갈래] 메뉴 → 그 자리에 노드. 출구 점 끌어 화살표 (갈래 = 맞음/아님). Delete = 지우기
 *   캔버스 조작·오른쪽 메뉴(복제·삭제)는 canvasControls.jsx (Workflow 편집기와 같음) · 단계 출구 여러 개 = 병렬 · Ctrl+→ 이어진 새 단계 · Ctrl+↓ 병렬 복제
 *   11-28 C2: 시작점(점 하나, 못 지움, 빈 캔버스 왼쪽 1/3) + 언제(시계 → 비움·매일·매주·N시간마다). 모든 출구 여러 화살표 = 병렬
 *   Ctrl+C = 고른 노드를 workflow 조각으로 복사 · Ctrl+V = 클립보드의 workflow 조각 덧붙이기 (A1, shared/parts.mjs partToClip·clipToPart)
 *   onSend(plan {nodes, edges}) → Promise. 초안은 dkey별로 기억 (전환해도 남음, 보내면 지움)
 * - PlanBar: 대화 위 프롬프트 bar (글 + conv.plans, conv.run). 칩 = 끝남(체크) / 지금 / 안 감(흐림) · 중단 · 가져오기(loadPlanDraft)
 * - PlanMsg: 계획 단계 카드 (msg.planStep) · 갈래 판단 접힌 한 줄 (msg.planJudge, C2)
 * - PlanPauseCard: 여기서 확인 (run.status 'paused') [보충 내용] [계속] (v6 U7e)
 * 선택자: [data-plan-editor] · [data-plan-plus] · [data-plan-menu] [data-plan-add=step|branch] · [data-plan-node=id][data-kind]
 *   [data-plan-start=id] [data-plan-when] [data-plan-when-pop] [data-plan-when-kind=none|day|week|hours] [data-plan-when-day=1~7] [data-plan-when-at] [data-plan-when-n]
 *   [data-plan-name] · [data-plan-pause] · [data-plan-item] [data-plan-type] [data-plan-label] [data-plan-text] [data-plan-item-del] · [data-plan-item-add] · [data-plan-send]
 *   [data-plan-bar][data-by=user|claude][data-status] [data-plan-chip=nodeId][data-st=done|cur|pause|skip|wait|halt] [data-plan-stop] [data-plan-resume] [data-plan-glow] [data-plan-error] · [data-plan-step=nodeId][data-retry]
 *   C3: [data-plan-prev] [data-plan-pos] [data-plan-next] · [data-plan-pop=nodeId] [data-plan-pop-choice] [data-plan-jump]
 *   [data-plan-judge=nodeId][data-plan-id][data-choice] · [data-plan-pause-card] [data-plan-supp=nodeId] [data-plan-continue] · 칸 태그 [data-plan-type=값] [data-plan-tag-menu] [data-plan-tag-pick=값]
 *   11-24: [data-plan-rows][data-row] [data-plan-row=i][data-lane][data-cur] · [data-plan-import] · [data-prompt-list] [data-prompt-item=i][data-kind]
 */
export const PLAN_ERR = { NOT_PAUSED: t('plan.err.alreadyNext'), NOT_STOPPED: t('plan.err.noStoppedWorkflow'), PLAN_DONE: t('plan.err.noStepsLeft'), PLAN_NOT_FOUND: t('plan.err.workflowNotFound'), PLAN_RUNNING: t('plan.err.workflowRunning'), INVALID_PLAN: t('plan.err.nothingToSend'), PLAN_TOO_BIG: t('plan.err.workflowTextTooLong') };
const arrow = ops.ARROW; // Track D: 화살촉 크게 (선 굵기와 따로 px)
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
const PauseMark = () => <span className="pl-pause on" data-plan-pause-mark title={t('plan.pause.tooltip')} aria-label={t('plan.pause.label')}><IconFlag size={12} /></span>;
function PlanNode({ id, data, selected }) {
  const ed = useContext(Ctx);
  const { node } = data;
  if (ed.simple) return <SimpleNode id={id} node={node} label={ed.simple[id]} ed={ed} />;
  const set = (patch, typing = false) => ed.update(id, patch, typing); // typing = 글자 입력 (되돌리기에서 잠깐 사이 한 번으로 묶음)
  const setItem = (i, patch, typing = false) => set((cur) => ({ items: cur.items.map((x, j) => (j === i ? { ...x, ...patch } : x)) }), typing); // 최신 노드 기준 (그린 값은 한 박자 늦을 수 있음)
  const br = node.kind === 'branch', ro = ed.readOnly, off = ed.off(id); // off = 시작점에서 닿지 않음 (번호 없음, 흐림, 11-29)
  return (
    <div className={`pl-node ${br ? 'br' : ''} ${selected ? 'on' : ''} ${off ? 'off' : ''}`} data-plan-node={id} data-kind={node.kind} {...(off ? { 'data-plan-off': '' } : {})}>
      <Handle type="target" position={Position.Left} id="in" />
      <div className="pl-node-h">
        {off ? <span className="pl-num pl-off" title={t('plan.node.notConnectedToStart')} aria-label={t('plan.node.notConnectedToStart')}>{br ? <IconBranch size={12} /> : <IconAlert size={12} />}</span>
          : <span className="pl-num" title={br ? t('plan.node.branch') : t('plan.node.step')}>{br && <IconBranch size={12} />}{ed.numOf(id)}</span>}
        <Field className="pl-name nodrag" data-plan-name value={node.name || ''} maxLength={60} placeholder={br ? t('plan.node.branch') : t('plan.node.step')} title={t('common.name')} readOnly={ro} onValue={(name) => set({ name }, true)} />
        {!br && <AnsBubble id={id} node={node} ed={ed} />}
        {!ro ? <button className={`pl-pause nodrag ${node.pause ? 'on' : ''}`} data-plan-pause aria-pressed={!!node.pause} title={t('plan.pause.tooltip')} aria-label={t('plan.pause.label')} onClick={() => set({ pause: !node.pause })}><IconFlag size={12} /></button>
          : node.pause ? <PauseMark /> : null}
      </div>
      <div className="pl-items">
        {node.items.map((it, i) => (
          <div className="pl-item" key={i} data-plan-item={i}>
            <span className="pl-l" aria-hidden="true">{t('plan.node.itemMarker')}</span>
            <TagButton id={id} i={i} it={it} ed={ed} className="pl-tagb" />
            {itemType(it.type) === 'blank' && <Field className="pl-label nodrag" data-plan-label value={it.label || ''} maxLength={30} placeholder={t('plan.node.blankLabel')} title={t('plan.node.blankLabel')} readOnly={ro} onValue={(label) => setItem(i, { label }, true)} />}
            <Field as="textarea" className="pl-text nodrag nowheel" data-plan-text rows={1} value={it.text} title={itemName(it)} aria-label={itemName(it)} readOnly={ro} onValue={(text) => setItem(i, { text }, true)} />
            {!ro && <button className="ib pl-x nodrag" data-plan-item-del title={t('plan.node.deleteLine')} aria-label={t('plan.node.deleteLine')} onClick={() => set({ items: node.items.filter((_, j) => j !== i) })}><IconX size={11} /></button>}
          </div>
        ))}
        {!ro && <button className="pl-add nodrag" data-plan-item-add title={t('plan.node.addItem')} aria-label={t('plan.node.addItem')} onClick={() => set({ items: [...node.items, { type: 'query', text: '' }] })}>{t('plan.node.itemMarker')}<IconPlus size={11} /></button>}
      </div>
      {br ? <>
        <Handle type="source" position={Position.Right} id="yes" style={{ top: '38%' }} /><span className="pl-port" style={{ top: '38%' }}>{t('plan.node.portYes')}</span>
        <Handle type="source" position={Position.Right} id="no" style={{ top: '72%' }} /><span className="pl-port" style={{ top: '72%' }}>{t('plan.node.portNo')}</span>
      </> : <Handle type="source" position={Position.Right} id="out" />}
    </div>
  );
}
// 간단히 보기 (12-01 G6): 같은 노드·같은 잇는 점(화살표·갈래·병렬 그대로), 글만 앱 AI가 만든 몇 단어 · 보기 전용 · 원래 글은 툴팁
function SimpleNode({ id, node, label, ed }) {
  const br = node.kind === 'branch', off = ed.off(id), full = node.name || node.items.find((i) => i.text.trim())?.text || '';
  return (
    <div className={`pl-node pl-simple ${br ? 'br' : ''} ${off ? 'off' : ''}`} data-plan-node={id} data-kind={node.kind} data-plan-simple-node title={full.slice(0, 200)}>
      <Handle type="target" position={Position.Left} id="in" />
      <div className="pl-node-h">
        <span className="pl-num">{br ? <IconBranch size={12} /> : ed.numOf(id)}</span>
        <span className="pl-sname" data-plan-simple-label>{label || full.slice(0, 16) || (br ? t('plan.node.branch') : t('plan.node.step'))}</span>
        {!br && <AnsBubble id={id} node={node} ed={ed} />}
        {node.pause && <PauseMark />}
      </div>
      {br ? <>
        <Handle type="source" position={Position.Right} id="yes" style={{ top: '38%' }} /><span className="pl-port" style={{ top: '38%' }}>{t('plan.node.portYes')}</span>
        <Handle type="source" position={Position.Right} id="no" style={{ top: '72%' }} /><span className="pl-port" style={{ top: '72%' }}>{t('plan.node.portNo')}</span>
      </> : <Handle type="source" position={Position.Right} id="out" />}
    </div>
  );
}
// 시작점 (11-28 C2): 점 + 언제. 출구 out 하나 (여러 화살표 = 병렬). 지우기·복제 안 됨
const DAY = t('plan.when.days');
// 언제 팝업 (12-07 n8n 방식): 규칙 줄 목록 (하나라도 맞으면 돎). 줄 = 종류 + 값 + 지우기 · 아래 [+] = 규칙 더하기 · 맨 위 '비움' = 규칙 전부 지움
function WhenPop({ when, onSet }) {
  const rules = cleanWhen(when)?.rules || [];
  const set = (rs) => onSet(rs.length ? { rules: rs } : null);
  const put = (i, r) => set(rules.map((x, j) => (j === i ? r : x)));
  const kindOf = (r, k) => (k === 'day' ? { every: k, at: r.at || '09:00' } : k === 'week' ? { every: k, days: r.days || [1], at: r.at || '09:00' } : { every: k, n: r.n || 3, m: r.m || 0 });
  return (
    <div className="pl-when-pop nodrag nowheel" data-plan-when-pop role="dialog" aria-label={t('plan.when.label')}>
      <div className="pl-seg"><button className={rules.length ? '' : 'on'} data-plan-when-kind="none" aria-pressed={!rules.length} onClick={() => onSet(null)}>{t('plan.when.none')}</button></div>
      {rules.map((r, i) => (
        <div key={i} className="pl-when-rule" data-plan-when-rule={i}>
          <div className="pl-seg">{[['day', t('plan.when.everyDay')], ['week', t('plan.when.everyWeek')], ['hours', t('plan.when.everyNHours')]].map(([k, l]) => (
            <button key={k} className={r.every === k ? 'on' : ''} data-plan-when-kind={k} aria-pressed={r.every === k} onClick={() => put(i, kindOf(r, k))}>{l}</button>))}</div>
          <button className="ib pl-when-del" data-plan-when-del={i} title={t('plan.when.deleteRule')} aria-label={t('plan.when.deleteRule')} onClick={() => set(rules.filter((_, j) => j !== i))}><IconTrash size={13} /></button>
          {r.every === 'week' && <div className="pl-seg pl-days">{[1, 2, 3, 4, 5, 6, 7].map((d) => (
            <button key={d} className={r.days.includes(d) ? 'on' : ''} data-plan-when-day={d} aria-pressed={r.days.includes(d)} onClick={() => { const x = r.days.includes(d) ? r.days.filter((v) => v !== d) : [...r.days, d].sort(); if (x.length) put(i, { ...r, days: x }); }}>{DAY[d - 1]}</button>))}</div>}
          {r.every !== 'hours' && <input type="time" className="pl-when-in" data-plan-when-at value={r.at} title={t('plan.when.time')} aria-label={t('plan.when.time')} onChange={(e) => { if (/^\d\d:\d\d$/.test(e.target.value)) put(i, { ...r, at: e.target.value }); }} />}
          {r.every === 'hours' && <span className="pl-when-n">
            <input type="number" className="pl-when-in" data-plan-when-n min={1} max={24} value={r.n} title={t('plan.when.hoursTitle')} aria-label={t('plan.when.hoursTitle')} onChange={(e) => { const v = Math.round(+e.target.value); if (v >= 1 && v <= 24) put(i, { ...r, n: v }); }} />{t('plan.when.hoursSuffix')}
            <input type="number" className="pl-when-in" data-plan-when-m min={0} max={59} value={r.m} title={t('plan.when.minuteTitle')} aria-label={t('plan.when.minuteTitle')} onChange={(e) => { const v = Math.round(+e.target.value); if (e.target.value !== '' && v >= 0 && v <= 59) put(i, { ...r, m: v }); }} />{t('plan.when.minuteSuffix')}</span>}
        </div>))}
      <button className="ib pl-when-add" data-plan-when-add title={t('plan.when.addRule')} aria-label={t('plan.when.addRule')} onClick={() => set([...rules, { every: 'day', at: '09:00' }])}><IconPlus size={14} /></button>
    </div>
  );
}
function StartNode({ id, data, selected }) {
  const ed = useContext(Ctx), w = data.node.when || null;
  const [open, setOpen] = useState(false);
  const ref = useRef();
  useEffect(() => {
    if (!open) return undefined;
    const down = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); }, esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div className={`pl-start ${selected ? 'on' : ''}`} ref={ref} data-plan-start={id}>
      <span className="pl-dot" title={t('plan.start.title')}><IconPlay size={22} /></span>
      <button className={`pl-when nodrag ${w ? 'set' : 'ib'}`} data-plan-when title={w ? t('plan.start.when', { whenText: whenText(w) }) : t('plan.start.whenNone')} aria-label={t('plan.when.label')} aria-expanded={open} disabled={ed.readOnly} onClick={() => setOpen((x) => !x)}>
        <IconClock size={12} />{w ? <span>{whenText(w)}</span> : null}
      </button>
      {open && <WhenPop when={w} onSet={(when) => ed.update(id, { when })} />}
      <Handle type="source" position={Position.Right} id="out" />
    </div>
  );
}
const nodeTypes = { plan: PlanNode, start: StartNode };
const startRf = (n = { id: 'start', kind: 'start' }, position = { x: 0, y: 0 }) => ({ id: n.id, type: 'start', position, deletable: false, data: { node: { id: n.id, kind: 'start', items: [], ...(n.when ? { when: n.when } : {}) } } });
const isStart = (n) => n.data.node.kind === 'start';
const hasWork = (d) => !!d?.nodes?.some((n) => !isStart(n) || n.data.node.when); // 시작점만 있는 빈 캔버스는 초안으로 남기지 않음
const edgeTypes = { plan: PlanEdge }; // Track D: 굵은 화살표 · 되돌아가는 길은 노드 아래로 · 꺾는 점 끌기 (bend)
const PORT_LABEL = ops.PORT_LABEL;
const edgeOut = (e) => ({ from: [e.source, e.sourceHandle || 'out'], to: [e.target, 'in'], ...(e.data?.bend ? { bend: e.data.bend } : {}) }); // Track D: RF 화살표 → plan edge (bend 포함)
// 편집기 그림 {nodes, edges}(React Flow) → plan (보내기·카드 실행·가져오기·복사가 같이 씀)
const toPlan = (d) => ({ nodes: d.nodes.map((n) => { const { when, ...x } = n.data.node; return { ...x, ...(when ? { when } : {}), pos: { x: Math.round(n.position.x), y: Math.round(n.position.y) } }; }),
  edges: d.edges.map(edgeOut) });
// 지금 편집 중인(또는 내려가며 남긴) 그림의 plan | null (11-29 C6: 대화 속 카드의 [실행]·[가져오기]·[적용]이 고친 판을 씀)
export function getPlanDraft(dkey) { const d = live.get(dkey) || drafts.get(dkey); return d?.nodes?.length ? toPlan(d) : savedAll()[dkey]?.plan || null; }
const focus = new Map(); // dkey → 다음에 열릴 때 화면에 맞출 노드 id 목록 | 'all' (가져오기·덧붙이기 뒤 화면이 그대로라 안 보이던 문제, 11-29)
const FIT = { maxZoom: 1, padding: '10%' }; // @xyflow 13: 숫자 padding = px (0.2 → 0px라 가장자리 노드가 잘리던 원인, 11-29 I-0). 비율은 '%' 글로

// 편집기 하나 (입력칸 캔버스 · 대화 속 workflow 카드 · Automation 제안 카드가 같이 씀, 11-29 C6·C7)
// card = 대화 속 (휠은 대화 스크롤, 열릴 때마다 전체 보기) · readOnly = 보기만 · height · onWhen(when) = 시작점 '언제'가 바뀔 때 · onPlan(plan) = 그림이 바뀔 때 (Automation 화면이 저장한 것과 견줌, A3) · onSend 없으면 보내기 버튼 없음
// 11-29 Track I: 편집 동작은 전부 planOps.js (캔버스·목록 보기가 같이 씀) · 되돌리기 Ctrl+Z / 다시 Ctrl+Shift+Z (초안마다 기록 하나)
//   보기 = 캔버스 | 목록 (오른쪽 위 버튼, 마지막 고른 보기를 기억) · 지도(오른쪽 아래) · 단축키 목록(왼쪽 아래 전구) · Space 누른 동안 = 화면 이동만
// 선택자: [data-plan-simple] (간단히 보기 눈, aria-pressed) [data-plan-simple-node] [data-plan-simple-label] [data-plan-simple-err] · [data-plan-view=list|canvas] (누르면 그 보기로) [data-plan-keys] [data-plan-keys-pop] [data-plan-space] · 12-02: [data-plan-ans-btn] [data-plan-ans-menu] [data-plan-ans-h] [data-plan-ans-pick=''|short|none] 노드 말풍선 [data-plan-ans] · [data-plan-fit] (맞춤) · [data-plan-full] (aria-pressed) [data-plan-full-on] [data-plan-zoom] · 지도 PlanMap.jsx · 목록 ListView.jsx · 화살표 + PlanEdge.jsx
const VIEW_KEY = 'acora.planView';
const readView = () => { try { return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'canvas'; } catch { return 'canvas'; } };
const hists = new Map(), choices = new Map(); // dkey → 되돌리기 기록 · 목록 보기 고름 (보기를 바꾸거나 닫았다 열어도 남음, 고친 적 없으면 내려갈 때 버림)
const histOf = (k) => { if (!hists.has(k)) hists.set(k, ops.newHistory()); return hists.get(k); };
const KEYS = [[t('plan.keys.newStepAfter'), 'Ctrl+→'], [t('plan.keys.addParallel'), 'Ctrl+↓'], [t('common.delete'), 'Delete'], [t('plan.keys.undo'), 'Ctrl+Z'], [t('plan.keys.redo'), 'Ctrl+Shift+Z'], [t('plan.keys.scrollSideways'), t('plan.keys.shiftWheel')], [t('plan.keys.pan'), t('plan.keys.spaceDrag')]];
function KeysButton() {
  const [open, setOpen] = useState(false);
  const ref = useRef();
  useEffect(() => {
    if (!open) return undefined;
    const down = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); }, esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', down, true); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div className="pl-keys" ref={ref}>
      <button type="button" className="ib pl-ib" data-plan-keys aria-haspopup="dialog" aria-expanded={open} title={t('plan.keys.shortcuts')} aria-label={t('plan.keys.shortcuts')} onClick={() => setOpen((x) => !x)}><IconBulb size={14} /></button>
      {open && <div className="pl-keys-pop" data-plan-keys-pop role="dialog" aria-label={t('plan.keys.shortcuts')}>{KEYS.map(([l, k]) => <div className="pl-key" key={l}><span>{l}</span><kbd>{kbd(k)}</kbd></div>)}</div>}
    </div>
  );
}
// 캔버스 보기의 지도: 화면 네모 + 화면 안 노드 밝게. 누르면 화면 가운데를 그곳으로
function CanvasMap({ nodes, edges, small, box }) {
  const rf = useReactFlow();
  const { x: tx, y: ty, zoom: z } = useViewport(), w = box.current?.clientWidth || 0, h = box.current?.clientHeight || 0;
  const view = w && h ? { x: -tx / z, y: -ty / z, w: w / z, h: h / z } : null;
  const bright = view ? new Set(nodes.filter((n) => { const s = ops.sizeOf(n); return n.position.x < view.x + view.w && n.position.x + s.w > view.x && n.position.y < view.y + view.h && n.position.y + s.h > view.y; }).map((n) => n.id)) : null;
  return <PlanMap nodes={nodes} edges={edges} bright={bright} view={view} small={small} onJump={(p) => rf.setCenter(p.x, p.y, { zoom: rf.getZoom() })} />;
}
const AnsIcon = ANS_ICON[''];
// 답변 형식 메뉴 (12-02 T7, 시안): 머리 = 안 고름 '노드 기본 답변 형식' · 하나 '이름 · 답변 형식' · 여럿 'n개 단계 · 답변 형식'. 모두 같은 값이면 그 줄에 체크
function AnsMenu({ ans, ids, nodes, numOf, onPick, menuRef }) {
  const byId = new Map(nodes.map((n) => [n.id, n.data.node])), cur = new Set(ids.map((id) => byId.get(id)?.answer || '')), one = cur.size === 1 ? [...cur][0] : null;
  const nm = (id) => byId.get(id)?.name || t('plan.ans.stepNum', { v: numOf(id) || '' }).trim();
  const head = !ans.ids ? t('plan.ans.defaultFormat') : t('plan.ans.headNamed', { v: ids.length === 1 ? nm(ids[0]) : t('plan.ans.stepCount', { n: ids.length }) });
  return (
    <div className="pl-menu pl-ans-menu" role="menu" data-plan-ans-menu ref={menuRef} style={{ left: ans.x, top: ans.y, '--m-origin': 'top right' }}>
      <div className="pl-menu-h aw-ellipsis" data-plan-ans-h>{head}</div>
      {ANS_KEYS.map((k) => { const Ic = ANS_ICON[k]; return (
        <button key={k || 'plain'} type="button" role="menuitemradio" aria-checked={one === k} data-plan-ans-pick={k} onClick={() => onPick(k)}><Ic size={14} />{ANSWER[k].name}{one === k && <span className="pl-ans-ck"><IconCheck size={12} /></span>}</button>); })}
    </div>
  );
}
// 전체 화면 확대 비율 (12-02 T3): [−] n% [+]
function ZoomBox({ ro }) {
  const rf = useReactFlow(), { zoom } = useViewport();
  return (
    <div className={`pl-zoom ${ro ? 'ro' : ''}`} data-plan-zoom-box>
      <button type="button" className="ib pl-zb" title={t('plan.zoom.out')} aria-label={t('plan.zoom.out')} onClick={() => rf.zoomOut({ duration: 150 })}><IconMinus size={13} /></button>
      <span data-plan-zoom>{Math.round(zoom * 100)}%</span>
      <button type="button" className="ib pl-zb" title={t('plan.zoom.in')} aria-label={t('plan.zoom.in')} onClick={() => rf.zoomIn({ duration: 150 })}><IconPlus size={13} /></button>
    </div>
  );
}
const nearest = (nodes, p) => {
  let best = null, bd = Infinity;
  for (const n of nodes) { const s = ops.sizeOf(n), dx = Math.max(n.position.x - p.x, 0, p.x - n.position.x - s.w), dy = Math.max(n.position.y - p.y, 0, p.y - n.position.y - s.h), d = dx * dx + dy * dy; if (d < bd) { bd = d; best = n; } }
  return best;
};

function Editor({ dkey, onSend, card = false, readOnly = false, height, onWhen, onPlan }) {
  const rf = useReactFlow();
  const init = drafts.get(dkey);
  const want = useRef(card ? 'all' : focus.get(dkey) || null).current;
  useEffect(() => { if (want) focus.delete(dkey); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [nodes, setNodes, onNodesChange] = useNodesState(init?.nodes || [startRf()]);
  const [edges, setEdges, onEdgesChange] = useEdgesState(init?.edges || []);
  const [menu, setMenu] = useState(null); // { x, y (창 안 자리), at (그리드 자리), edge? (화살표 사이에 끼우기) }
  const [busy, setBusy] = useState(false);
  const [view, setView0] = useState(readView);
  const [choice, setChoice0] = useState(() => choices.get(dkey) || {});
  const [space, setSpace] = useState(false);
  const [ans, setAns] = useState(null); // 답변 형식 메뉴 (12-02 T7) {ids: 단계 id 목록 | null(안 고름 = 모든 단계), el: 누른 버튼, x, y}
  const [tag, setTag] = useState(null); // 칸 태그 메뉴 (v6 U8) {id: 노드, i: 칸 번호, el: 누른 태그, x, y}
  const [full, setFull] = useState(false); // 전체 화면 (12-02 T3): 이 편집기 요소 그대로 맨 위 층(popover)으로. 두 번째 편집기 없음 = 되돌리기·고른 노드·화면이 하나
  // 간단히 보기 (12-01 G6): 눈 = 앱 AI 요약(판마다 한 번, 서버 plan-simple.json) → 같은 그래프를 글만 짧게, 보기 전용. 캔버스 보기만 (목록 보기로 넘기면 원래로)
  const [simple, setSimple] = useState(null); // {nodeId: 짧은 글} | null
  const [simpling, setSimpling] = useState(false);
  const [simpleErr, setSimpleErr] = useState('');
  const ro = readOnly || !!simple || simpling; // 간단히 보기(만드는 중 포함) 동안은 고치기 없음 (요약이 그림과 어긋나지 않게)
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
    if (b?.width) setNodes((ns) => ns.map((n) => (isStart(n) ? { ...n, position: { x: Math.round(b.width / 3 - v), y: Math.round(b.height / 2 - 26 - v) } } : n)));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // 편집 = planOps 함수 하나를 지금 그림에 적용 + 되돌리기 기록 (key가 같으면 잠깐 사이 한 번으로 묶음: 글자 입력)
  const hist = histOf(dkey);
  const put = (d) => { latest.current = d; live.set(dkey, d); setNodes(d.nodes); setEdges(d.edges); if (!readOnly) persist(dkey, d); };
  const apply = (fn, key = null) => {
    if (ro) return;
    const cur = latest.current, nx = fn(cur); if (!nx || nx === cur) return;
    ops.record(hist, cur, key); put(nx);
    requestAnimationFrame(() => { const el = wrap.current; if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true }); }); // 메뉴가 사라져도 단축키가 이 편집기로
    if (view === 'canvas') seeNew(cur, nx);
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
  const setView = (v) => { if (view === 'canvas') vpRef.current = rf.getViewport(); try { localStorage.setItem(VIEW_KEY, v); } catch { /* 기억 못 해도 됨 */ } setMenu(null); cv.close(); setAns(null); setTag(null); setSimple(null); setView0(v); };

  const g = { nodes: nodes.map((n) => n.data.node), edges: edges.map((e) => ({ from: [e.source, e.sourceHandle || 'out'], to: [e.target, 'in'] })) };
  const nums = planOrder(g).num, reach = reachable(g);
  const lr = view === 'list' ? listRows(g, choice) : null;
  const selId = nodes.find((n) => n.selected)?.id || null;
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
  const stepIds = () => latest.current.nodes.filter((n) => n.data.node.kind === 'step').map((n) => n.id);
  const openAns = (ids, el) => {
    if (ro || !wrap.current) return;
    const b = wrap.current.getBoundingClientRect(), r = el.getBoundingClientRect();
    setMenu(null); cv.close();
    setAns((a) => (a?.el === el ? null : { ids, el, x: Math.max(8, Math.min(r.right - b.left - 220, b.width - 228)), y: r.bottom - b.top + 6 }));
  };
  const pickAns = (v) => {
    const ids = ans.ids || stepIds(); setAns(null);
    apply((d) => (ids.every((id) => (d.nodes.find((n) => n.id === id)?.data.node.answer || '') === v) ? d : ids.reduce((x, id) => ops.update(x, id, { answer: v || undefined }), d)));
  };
  // 칸 태그 (v6 U8): 노드·목록 보기의 태그 버튼 → 원본 목록 메뉴 (답변 형식 메뉴와 같은 자리·닫기 규칙). 고르기 = 그 칸 종류(+ 빈칸 필수·선택)
  const openTag = (id, i, el) => {
    if (ro || !wrap.current) return;
    const b = wrap.current.getBoundingClientRect(), r = el.getBoundingClientRect();
    setMenu(null); cv.close(); setAns(null);
    setTag((t) => (t?.el === el ? null : { id, i, el, x: Math.max(8, Math.min(r.left - b.left, b.width - 180)), y: r.bottom - b.top + 4 }));
  };
  const pickTag = (v) => { const t = tag; setTag(null); update(t.id, (cur) => ({ items: cur.items.map((x, j) => (j === t.i ? { ...x, ...tagPatch(v) } : x)) })); };
  const tagIt = tag && nodes.find((n) => n.id === tag.id)?.data.node.items[tag.i];
  const ctx = { update, openAns, openTag, readOnly: ro, simple, space, dragStart: () => dragStart(), dragEnd: () => dragEnd(), setBend: (id, b) => setBend(id, b), numOf: (id) => (reach.has(id) && nums[id]) || '', off: (id) => !reach.has(id), openInsert: (edge, cx, cy) => openAt(cx, cy, edge) };
  const when = nodes.find(isStart)?.data.node.when || null, whenKey = JSON.stringify(when);
  useEffect(() => { onWhen?.(when); }, [whenKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onPlan?.(toPlan({ nodes, edges })); }, [nodes, edges]); // eslint-disable-line react-hooks/exhaustive-deps
  const add = (kind) => { const m = menu; setMenu(null); apply((d) => (m.edge ? ops.insertOnEdge(d, m.edge, kind) : ops.addNode(d, kind, m.at))); };
  // 오른쪽 메뉴: 노드 = 복제·삭제, 화살표 = 삭제, 빈 곳 = [단계|갈래]
  const cv = useCanvasMenu(rf);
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
  useEffect(() => { // 태그 메뉴: 바깥 누름·Esc = 닫기
    if (!tag) return undefined;
    const down = (e) => { if (!tagRef.current?.contains(e.target) && !e.target.closest?.('[data-plan-type]')) setTag(null); };
    const esc = (e) => { if (e.key === 'Escape') setTag(null); };
    document.addEventListener('pointerdown', down, true); document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('keydown', esc, true); };
  }, [tag]);
  // 전체 화면 (12-02 T3): 같은 요소를 popover(manual)로 맨 위 층에 → 옆 패널 transform·overflow 틀과 무관하게 가득. 바탕 어둡게 = ::backdrop (plan.css)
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
    const esc = (e) => { if (e.key === 'Escape' && !menu && !ans && !cv.cm) { e.preventDefault(); e.stopPropagation(); toggleFull(); } };
    const out = (e) => { // 바탕(=편집기 밖) 누름. 편집기 안 떠 있는 메뉴가 테두리 밖으로 나온 것은 안
      const el = wrap.current; if (!el || (el.contains(e.target) && e.target !== el)) return;
      const b = el.getBoundingClientRect(); if (e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom) return;
      e.preventDefault(); e.stopPropagation(); toggleFull();
    };
    document.addEventListener('keydown', esc, true); document.addEventListener('pointerdown', out, true);
    return () => { document.removeEventListener('keydown', esc, true); document.removeEventListener('pointerdown', out, true); };
  }, [full, menu, ans, cv.cm]); // eslint-disable-line react-hooks/exhaustive-deps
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
  // 빈 곳 누름: 네모 고르기를 켜면 React Flow의 onPaneClick엔 누른 횟수가 없음 → 바탕의 진짜 click으로 셈
  const onWrapClick = (e) => { if (!e.target.classList?.contains('react-flow__pane') || space) return; if (e.detail === 2) openAt(e.clientX, e.clientY); else if (e.detail === 1) setMenu(null); };
  // 대화 카드: 노드 크기를 잰 뒤 + 카드 크기가 바뀔 때(처음 뜰 때·[크게]) 전체가 보이게 맞춤 (11-29)
  // 캔버스 안 글 칸에 초점이 가면 브라우저가 캔버스 틀(overflow hidden)을 스크롤해 화면이 밀림 → 틀 스크롤은 늘 0으로 (글 칸 자체 스크롤은 둠, 11-29)
  useEffect(() => {
    const el = wrap.current; if (!el) return undefined;
    const fix = (e) => { const t = e.target; if (t instanceof Element && !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !t.closest('[data-plan-list]') && (t.scrollLeft || t.scrollTop)) { t.scrollLeft = 0; t.scrollTop = 0; } };
    el.addEventListener('scroll', fix, true); return () => el.removeEventListener('scroll', fix, true);
  }, []);
  const measured = useNodesInitialized();
  useEffect(() => {
    const el = wrap.current; if (!card || !measured || !el || view !== 'canvas') return undefined;
    const fit = () => requestAnimationFrame(() => rf.fitView(FIT));
    if (!vpRef.current) fit();
    if (typeof ResizeObserver === 'undefined') return undefined;
    let w = el.clientWidth, h = el.clientHeight;
    const ro = new ResizeObserver(([e]) => { const r = e.contentRect; if (r.width > 0 && (r.width !== w || r.height !== h)) { w = r.width; h = r.height; fit(); } });
    ro.observe(el); return () => ro.disconnect();
  }, [card, measured, rf, view]);
  // 모든 출구(시작점·단계 out, 갈래 맞음·아님)는 여러 화살표 = 병렬 (11-28 C2, 서브 agent로 동시에). 같은 곳으로 두 번은 하나
  const onConnect = (c) => apply((d) => ops.connect(d, c.source, c.sourceHandle || 'out', c.target));
  // Track D: 잇는 점이 아니라 노드 몸통 어디에 놓아도 그 노드의 입구로 이음 (규칙은 onConnect 그대로)
  const onConnectEnd = (e, st) => {
    if (st.isValid || st.fromHandle?.type !== 'source' || !st.fromNode) return;
    const p = e.changedTouches?.[0] || e, el = document.elementFromPoint(p.clientX, p.clientY)?.closest('.react-flow__node'), to = el?.dataset.id;
    if (to && to !== st.fromNode.id) onConnect({ source: st.fromNode.id, sourceHandle: st.fromHandle.id, target: to, targetHandle: 'in' });
  };
  // 끌기 (노드 · 화살표 꺾는 점) = 놓을 때 되돌리기 한 번: 잡을 때 그림을 두고, 놓을 때 보내는 모양(자리·꺾는 점)이 바뀌었으면 기록
  const dragStart = () => { dragSnap.current = latest.current; };
  const dragEnd = () => {
    const b = dragSnap.current; dragSnap.current = null;
    if (b && JSON.stringify(toPlan(b)) !== JSON.stringify(toPlan(latest.current))) { ops.record(hist, b); persist(dkey, latest.current); }
  };
  // 화살표 키로 노드 옮기기 (React Flow 기본, 끌기 아님) = 바뀌기 전 그림 기록, 잠깐 사이 여러 번은 한 번
  const onNodesMove = (chs) => { // chs = NodeChangeset (@xyflow 13, 배열 아님)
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
      const d = latest.current, ns = d.nodes.filter((n) => n.selected && !isStart(n)).map((n) => n.id), es = d.edges.filter((x) => x.selected).map((x) => x.id);
      if (ns.length || es.length) { e.preventDefault(); e.stopPropagation(); apply((x) => ops.remove(x, ns, es)); }
      return;
    }
    if (!mod || e.altKey || (e.key !== 'ArrowRight' && e.key !== 'ArrowDown') || typing) return; // 글 칸에서는 보통 Ctrl+화살표 (낱말 이동)
    const sel = latest.current.nodes.filter((n) => n.selected); if (sel.length !== 1) return;
    e.preventDefault(); e.stopPropagation(); // React Flow의 화살표 노드 옮기기 막음 (잡는 단계에서)
    const s = sel[0];
    if (e.key === 'ArrowRight') apply((d) => ops.addAfter(d, s.id));
    else if (!isStart(s)) apply((d) => ops.addParallel(d, s.id, { copy: true }));
  };
  const plan = () => toPlan({ nodes, edges });
  const toggleSimple = () => {
    setSimpleErr('');
    if (simple) { setSimple(null); return; }
    if (simpling) return;
    setSimpling(true); setMenu(null); cv.close();
    api('POST', '/api/plan/simplify', { as: ME, plan: plan() }).then((x) => setSimple(x.labels || {}))
      .catch((e) => setSimpleErr(e.reason || t('plan.editor.simpleViewFail'))).finally(() => setSimpling(false));
  };
  useEffect(() => { if (!simpleErr) return undefined; const t = setTimeout(() => setSimpleErr(''), 5000); return () => clearTimeout(t); }, [simpleErr]);
  const ready = nodes.some((n) => n.data.node.kind === 'step' && n.data.node.items.some((i) => i.text.trim()));
  const send = async () => {
    if (!ready || busy) return;
    setBusy(true);
    try { await onSend(plan()); persist(dkey, null); drafts.delete(dkey); live.delete(dkey); hists.delete(dkey); choices.delete(dkey); latest.current = { nodes: [], edges: [] }; } catch { /* 부르는 쪽이 알림 */ } finally { setBusy(false); }
  };
  const mapOn = full || !card || (height || 0) >= 600; // 작은 대화 카드는 지도가 노드를 가림 → [크게]·전체 화면에서만
  const mapStyle = { right: onSend ? 48 : 8 }; // 보내기 버튼 옆

  return (
    <div className={`pl-grid ${card ? 'pl-card-ed' : ''} ${ro ? 'ro' : ''} ${space ? 'pl-space' : ''} ${view === 'list' ? 'pl-listed' : ''} ${full ? 'pl-full' : ''}`} ref={wrap} {...(card ? { 'data-plan-card-ed': dkey } : { 'data-plan-editor': '' })} {...(space ? { 'data-plan-space': '' } : {})} {...(full ? { 'data-plan-full-on': '', role: 'dialog', 'aria-label': t('plan.editor.fullScreenAria') } : {})}
      data-view={view} tabIndex={-1} onClick={onWrapClick} onKeyDownCapture={onKey} onPaste={onPaste} onPointerEnter={() => { hover.current = true; }} onPointerLeave={() => { hover.current = false; }} style={height && !full ? { height } : undefined}>
      <Ctx.Provider value={ctx}>
        {view === 'canvas' ? <>
          <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} onNodesChange={onNodesMove} onEdgesChange={onEdgesChange} onConnect={onConnect} onConnectEnd={onConnectEnd}
            onNodeDragStart={dragStart} onNodeDragStop={dragEnd}
            {...canvasProps(ro)} {...(card ? { panOnScroll: false, preventScrolling: false } : {})} {...(ro ? {} : cv.handlers)} nodesDraggable={!ro && !space} nodesConnectable={!ro && !space} elementsSelectable={!ro && !space}
            {...(space ? { panOnDrag: true, selectionOnDrag: false } : {})}
            onPaneContextMenu={(e) => { e.preventDefault(); cv.close(); openAt(e.clientX, e.clientY); }} zoomOnDoubleClick={false} connectionRadius={64}
            onMoveStart={() => { setMenu(null); cv.close(); setAns(null); }} minZoom={0.4} maxZoom={1.5} defaultViewport={vpRef.current || { x: 24, y: 24, zoom: 1 }} deleteKeyCode={null} proOptions={{ hideAttribution: true }}
            {...(want && !vpRef.current ? { fitView: true, fitViewOptions: { ...FIT, ...(want === 'all' ? {} : { nodes: want.map((id) => ({ id })) }) } } : {})}>
            <Background gap={16} size={1} />
            {onSend && <Panel position="bottom-right">
              <button className="aw-send" data-plan-send title={t('common.send')} aria-label={t('common.send')} disabled={!ready || busy} onClick={send}><IconSend size={14} /></button>
            </Panel>}
          </ReactFlow>
          {!ro && !nodes.some((n) => !isStart(n)) && <div className="pl-hint" data-plan-hint aria-hidden="true">{t('plan.editor.doubleClickAdd')}</div>}
          {mapOn && <div className="pl-map-at" style={mapStyle}><CanvasMap nodes={nodes} edges={edges} box={wrap} /></div>}
          {full && <ZoomBox ro={ro} />}
        </> : <>
          <ListView nodes={nodes} edges={edges} rows={lr} choice={choice} setChoice={setChoice} act={apply} select={(id) => selectIds([id])} />
          {mapOn && <div className="pl-map-at" style={mapStyle}><PlanMap vertical nodes={nodes} edges={edges} bright={lr.path} onJump={(p) => { const n = nearest(nodes, p); if (n) { setChoice(choiceFor(g, n.id, choice)); shownSel.current = n.id; selectIds([n.id]); } }} /></div>}
          {onSend && <div className="pl-list-send"><button className="aw-send" data-plan-send title={t('common.send')} aria-label={t('common.send')} disabled={!ready || busy} onClick={send}><IconSend size={14} /></button></div>}
        </>}
      </Ctx.Provider>
      <div className="pl-tools">
        {!ro && <><button type="button" className="ib pl-ib pl-ans-btn" data-plan-ans-btn aria-haspopup="menu" aria-expanded={!!ans?.el.hasAttribute('data-plan-ans-btn')} title={t('plan.editor.answerFormatTitle')} aria-label={t('plan.editor.answerFormatLabel')}
          onClick={(e) => { const sel = latest.current.nodes.filter((n) => n.selected && n.data.node.kind === 'step').map((n) => n.id); openAns(sel.length ? sel : null, e.currentTarget); }}><AnsIcon size={14} /><IconDown size={10} /></button>
          <span className="pl-tsep" aria-hidden="true" /></>}
        {view === 'canvas' && <button type="button" className={`ib pl-ib ${simple ? 'on' : ''}`} data-plan-simple aria-pressed={!!simple} title={t('plan.editor.simpleView')} aria-label={t('plan.editor.simpleView')} disabled={!nodes.some((n) => !isStart(n))} onClick={toggleSimple}>
          {simpling ? <StatusMark st={{ s: 'working' }} tip={t('plan.editor.simpleView')} /> : <IconEye size={14} />}</button>}
        {view === 'canvas' && <button type="button" className="ib pl-ib" data-plan-fit title={t('plan.editor.fitTitle')} aria-label={t('plan.editor.fitLabel')} onClick={() => rf.fitView({ ...FIT, duration: 200 })}><IconFitView size={14} /></button>}
        <button type="button" className="ib pl-ib" data-plan-view={view === 'canvas' ? 'list' : 'canvas'} title={view === 'canvas' ? t('plan.editor.viewAsList') : t('plan.editor.viewAsCanvas')} aria-label={view === 'canvas' ? t('plan.editor.viewAsList') : t('plan.editor.viewAsCanvas')}
          onClick={() => setView(view === 'canvas' ? 'list' : 'canvas')}>{view === 'canvas' ? <IconList size={14} /> : <IconFlow size={14} />}</button>
        <button type="button" className="ib pl-ib" data-plan-full aria-expanded={full} title={full ? t('plan.editor.exitFullScreen') : t('plan.editor.fullScreen')} aria-label={full ? t('plan.zoom.out') : t('plan.editor.fullScreen')} onClick={toggleFull}>{full ? <IconShrink size={14} /> : <IconExpand size={14} />}</button>
      </div>
      {!ro && <KeysButton />}
      {simpleErr && <div className="pl-simple-err" data-plan-simple-err role="alert">{simpleErr}</div>}
      {menu && (
        <div className="pl-menu" role="menu" data-plan-menu style={{ left: menu.x, top: menu.y }}>
          <button role="menuitem" data-plan-add="step" title={t('plan.node.step')} onClick={() => add('step')}><IconFlow size={13} />{t('plan.node.step')}</button>
          <button role="menuitem" data-plan-add="branch" title={t('plan.node.branch')} onClick={() => add('branch')}><IconBranch size={13} />{t('plan.node.branch')}</button>
        </div>
      )}
      {tagIt && <TagMenu at={tag} it={tagIt} onPick={pickTag} menuRef={tagRef} />}
      {ans && <AnsMenu ans={ans} ids={ans.ids || stepIds()} nodes={nodes} numOf={ctx.numOf} onPick={pickAns} menuRef={ansRef} />}
      {cv.cm && <CanvasMenu at={cv.cm} items={menuItems({ ...cv.cm.t, nodes: cv.cm.t.nodes.filter((id) => !nodes.some((n) => n.id === id && isStart(n))) }, { dup, remove: removeT })} onClose={cv.close} />}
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
function toDraft(plan0) {
  let plan = withStart(plan0); if (!plan.nodes.every((n) => n.pos)) plan = layoutPlan(plan);
  const x0 = Math.min(0, ...plan.nodes.map((n) => n.pos.x)), y0 = Math.min(0, ...plan.nodes.map((n) => n.pos.y));
  const nodes = plan.nodes.map((n) => (n.kind === 'start' ? startRf(n, { x: n.pos.x - x0, y: n.pos.y - y0 }) : { id: n.id, type: 'plan', position: { x: n.pos.x - x0, y: n.pos.y - y0 },
    data: { node: { id: n.id, kind: n.kind, ...(n.name ? { name: n.name } : {}), ...(n.pause ? { pause: true } : {}), ...(n.answer ? { answer: n.answer } : {}), items: (n.items || []).map((it) => ({ ...it })) } } }));
  const edges = plan.edges.map((e) => ({ id: `e-${e.from[0]}.${e.from[1]}-${e.to[0]}`, source: e.from[0], sourceHandle: e.from[1], target: e.to[0], targetHandle: 'in', markerEnd: arrow, label: PORT_LABEL[e.from[1]],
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
const ST_WORD = { done: t('common.done'), cur: t('plan.status.now'), wait: t('plan.status.pending'), pause: t('plan.pause.label'), halt: t('plan.status.stopped'), skip: t('plan.status.skipped'), again: t('plan.status.runsAgain') };
const byTime = (x, y) => String(x.createdAt || '').localeCompare(String(y.createdAt || ''));
const planName = (plan) => (plan.by === 'claude' ? t('plan.name.aiTodo') : planOrder(plan).order.find((n) => n.kind !== 'start')?.name || 'workflow');

const ROW = 36, PEEK = 10; // bar 한 줄 높이 · 아래 줄(아님 길)이 비치는 높이
// 대화 안에서 그 프롬프트의 자리: 글 = 그 말(또는 대기 중 말), 사람 계획 = 첫 단계 카드, AI 할 일 = 없음
const promptEl = (host, e) => {
  if (!host) return null; const k = CSS.escape(e.key);
  return e.msg ? host.querySelector(`[data-msg="${k}"], [data-queued="${k}"]`) : e.plan.by === 'claude' ? null : host.querySelector(`[data-plan-step][data-plan-id="${k}"]`);
};
const byAt = (x, y) => String(x.at || '').localeCompare(String(y.at || ''));
// 실행 기록 줄 → 그 실행 위치 (12-07): 'mmp:open-conv' {id, planId} = 그 대화의 bar가 메시지가 그려진 뒤 그 계획의 첫 단계 카드로 (PlanBar hit)
let jumpTo = null; // {convId, planId} (bar가 아직 없을 때 온 것도 받게 여기에)
window.addEventListener('mmp:open-conv', (e) => { const d = e.detail; jumpTo = d?.planId ? { convId: d.id, planId: d.planId } : null; });
const firstLine = (t) => String(t || '').trim().split('\n')[0];
const promptTitle = (m) => String(m.brief || '').trim() || (firstLine(m.text).length > 30 ? `${firstLine(m.text).slice(0, 30)}…` : firstLine(m.text));

// 갈래 줄 나누기: 0번 줄 = 시작에서 '아님' 화살표 없이 닿는 노드(맞음 길) + 안 이은 노드, 그 뒤 = 갈래마다 '아님' 길 줄
//   pre = 그 줄을 갈래 칩 아래에 맞추려고 앞에 투명하게 까는 칩들 (부모 줄의 pre + 갈래까지)
export function planLanes(plan, order) {
  const has = new Set(plan.nodes.map((n) => n.id)), lane = new Map();
  const outs = (id, all) => plan.edges.filter((e) => e.from[0] === id && (all || e.from[1] !== 'no') && has.has(e.to[0])).map((e) => e.to[0]);
  const fill = (id, k, all) => {
    const st = [id], seen = new Set();
    while (st.length) { const x = st.pop(); if (seen.has(x) || (!all && lane.has(x))) continue; seen.add(x); if (!all) lane.set(x, k); st.push(...outs(x, all)); }
    return seen;
  };
  const start = planStart(plan), reach = start ? fill(start.id, 0, true) : new Set();
  for (const n of plan.nodes) if (!reach.has(n.id)) lane.set(n.id, 0); // 시작에서 닿지 않는 노드 = 0번 줄 맨 뒤 (planOrder와 같음)
  if (start) fill(start.id, 0, false);
  const lanes = [{ pre: [], branch: null }];
  for (let k = 0; k < lanes.length; k++) {
    const row = order.filter((n) => lane.get(n.id) === k && n.kind !== 'start'); // 시작점은 칩 없음 (11-28 C2)
    lanes[k].nodes = row;
    row.forEach((b, i) => {
      if (b.kind !== 'branch') return;
      const e = plan.edges.find((x) => x.from[0] === b.id && x.from[1] === 'no');
      if (!e || !has.has(e.to[0]) || lane.has(e.to[0])) return; // 아님 길이 이미 다른 줄에 있음(합쳐짐) → 줄 안 만듦
      lanes.push({ pre: [...lanes[k].pre, ...row.slice(0, i + 1)], branch: b.id });
      fill(e.to[0], lanes.length - 1, false);
    });
  }
  return lanes;
}

/**
 * 프롬프트 bar (C1·C3, 11-24 개편): 대화 위. 이 대화의 사람 프롬프트 전부(글 + 계획 + AI 할 일)를 시간 순으로 오감
 * - 왼쪽 '프롬프트 n/N' (누르면 목록 펼침 → 고르면 그 글로 스크롤) + 위·아래 = 프롬프트 단위
 * - 줄(row) = 프롬프트마다 1줄 + 갈래 '아님' 길은 아래 줄. 휠 한 칸 = 한 줄 (스냅, 부드럽게). 다음 줄이 아님 길이면 위쪽만 살짝 비침
 * - 계획 줄: [가져오기](사용자 계획만) 이름 + 칩 (마우스 올리면 항목 팝오버, 클릭 = 고정) · 글 줄: 요약(brief) 또는 앞 30자 + 본문 한 줄
 * - 기본 = 가장 최근 프롬프트 (11-29 H6. workflow 단계 안에서 AI가 세운 할 일은 그 workflow 것이라 기본에서 뺌). 전체 계획 목록은 GET /api/convs/:id/plans (conv.plans는 최근 것만)
 * - 도는(확인 대기 포함) workflow가 bar에 안 보이면 '프롬프트 n/N'이 빛남 · 멈춘 workflow(재개 가능)가 보이면 [재개] (11-29 H5·H6)
 */
// 진행 막대 시간 (11-27 G): 경과 / 예상 (단계 est 합, Workflows 꾸러미만 있음). 예상보다 길어지면 경고색
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function PlanClock({ plan, run }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t); }, []);
  const done = new Set((run?.done || []).map((x) => x.nodeId)); // 이어 갈 때(계속·다시) = 남은 단계 예상, 경과는 그때부터
  const est = plan.nodes.reduce((a, n) => a + (done.has(n.id) ? 0 : n.est || 0), 0), took = Math.max(0, (Date.now() - Date.parse(run?.startedAt || plan.createdAt)) / 1000);
  return <span className={`pl-clock ${est && took > est * 1.5 ? 'over' : ''}`} data-plan-clock title={est ? t('plan.clock.elapsedExpected', { v: Math.round(est / 60) || 1 }) : t('plan.clock.elapsed')}>{mmss(took)}{est > 0 && <i>{` / ${mmss(est)}`}</i>}</span>;
}
// 단계의 보충 파일 경로 (v6 U2): 그 단계(묶음 포함)의 마지막 카드에 적힌 경로 · 옛 카드는 옛 이름 규칙 (shared/planOrder.mjs cardFile 한 곳)
const stepCard = (messages, planId, nodeId) => (messages || []).filter((m) => m.planStep?.planId === planId && (m.planStep.nodeId === nodeId || m.planStep.group?.some((g) => g.nodeId === nodeId))).at(-1)?.planStep;
const suppFile = (messages, plan, node, convId, n) => cardFile(stepCard(messages, plan.id, node.id), node.id, convId, n, node.name);
// 접기 (v5 S5, v4 R7 바꿈): 진행 줄 왼쪽 아래에 매달린 손잡이 탭 → 줄 전체가 접혀 사라지고 탭만 남음. 접힘은 이 PC 기억 (모든 대화 같이)
const FOLD_KEY = 'acora.planBar.folded';
const readFold = () => { try { return localStorage.getItem(FOLD_KEY) === '1'; } catch { return false; } };
export function PlanBar({ conv, convId, ME, onStop, onResume, queued = 0, messages = [], onImport, onFix, flash }) {
  const [all, setAll] = useState(null);
  const [fold, setFold0] = useState(readFold);
  const setFold = (f) => { try { localStorage.setItem(FOLD_KEY, f ? '1' : '0'); } catch { /* 기억 못 해도 됨 */ } setFold0(f); setPop(null); setList(false); };
  const [cur, setCur] = useState(null); // 고른 줄 {key, lane} (null = 기본)
  const [pop, setPop] = useState(null); // {pid, id, x, pin}
  const [list, setList] = useState(false);
  const supp = useSupp({ conv, convId, ME, flash, onFix }); // 보충 내용 보기 (v5 S6 · v6 U7e 고칠 점)
  useEffect(() => { supp.clearErr(); }, [pop?.pid, pop?.id]); // eslint-disable-line react-hooks/exhaustive-deps -- 오류 한 줄은 그 팝오버에만
  const ref = useRef(), rowsRef = useRef(), listRef = useRef(), hov = useRef(), lock = useRef(0), prog = useRef(0), scrollT = useRef(), lastEl = useRef(), nav = useRef({ rows: [], rowIdx: 0 });
  const jumpRef = useRef(null), [, setJumpN] = useState(0);
  jumpRef.current = null;
  useEffect(() => { const on = () => setJumpN((n) => n + 1); window.addEventListener('mmp:open-conv', on); return () => window.removeEventListener('mmp:open-conv', on); }, []); // 이미 열린 대화 = 다시 그려 jumpRef가 봄
  useEffect(() => { jumpRef.current?.(); });
  const recent = conv?.plans || [], run = conv?.run;
  const key = recent.map((p) => p.id).join(',');
  useEffect(() => {
    if (!convId || !key || !ME) { setAll(null); return undefined; }
    let off = false;
    api('GET', `/api/convs/${convId}/plans?${q(ME)}`).then((d) => { if (!off) setAll(d.plans || []); }).catch(() => {});
    return () => { off = true; };
  }, [convId, ME, key]);
  const map = new Map(); for (const p of all || []) map.set(p.id, p); for (const p of recent) map.set(p.id, p);
  const plans = [...map.values()].sort(byTime);
  const human = (messages || []).filter((m) => m.authorType === 'human' && !m.planStep && !m.planJudge && String(m.text || '').trim());
  const entries = [...plans.map((p) => ({ key: p.id, plan: p, at: p.createdAt })), ...human.map((m) => ({ key: m.id, msg: m, at: m.createdAt }))].sort(byAt);
  const live = run && (run.status === 'running' || run.status === 'paused') && map.has(run.planId) ? run.planId : null;
  const stepMsgs = new Set((messages || []).filter((m) => m.planStep || m.planJudge).map((m) => m.id));
  const defKey = entries.filter((e) => !(e.plan?.by === 'claude' && stepMsgs.has(e.plan.turn))).at(-1)?.key;
  useEffect(() => { setCur(null); setPop(null); setList(false); }, [defKey, convId]);
  useEffect(() => {
    if (!pop && !list) return undefined;
    const down = (e) => { if (!ref.current?.contains(e.target)) { setPop(null); setList(false); } };
    const esc = (e) => { if (e.key === 'Escape') { setPop(null); setList(false); } };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', esc); };
  }, [pop, list]);

  const view = (e) => {
    if (e.msg) return { title: promptTitle(e.msg), lanes: [{ nodes: [], pre: [] }] };
    const plan = e.plan, claude = plan.by === 'claude', r = !claude && run?.planId === plan.id ? run : null;
    const st = claude ? Object.fromEntries(plan.nodes.map((n) => [n.id, TODO_CHIP[n.status] || 'wait'])) : r ? chipStates(plan, r) : Object.fromEntries(plan.nodes.map((n) => [n.id, 'wait']));
    const po = claude ? null : planOrder(plan); // 사람 계획: 칩 순서·번호 = 흐름 순서 (AI 할 일은 목록 순서 그대로)
    const nums = po ? po.num : Object.fromEntries(plan.nodes.map((n, i) => [n.id, i + 1]));
    const status = claude ? (plan.nodes.every((n) => n.status === 'completed') ? 'done' : 'running') : r?.status || 'done';
    return { plan, claude, r, st, nums, status, title: planName(plan), lanes: claude ? [{ nodes: plan.nodes, pre: [] }] : planLanes(plan, po.order) };
  };
  const views = entries.map(view);
  const rows = views.flatMap((v, j) => v.lanes.map((_, k) => ({ j, k, key: entries[j].key })));
  const ci = cur ? rows.findIndex((x) => x.key === cur.key && x.k === cur.lane) : -1;
  const rowIdx = ci >= 0 ? ci : Math.max(0, rows.findIndex((x) => x.key === defKey && x.k === 0));
  nav.current = { rows, rowIdx };
  const shown = entries.length > 0 && (plans.length > 0 || human.length >= 2);

  // 고른 줄로 스크롤 (처음 그릴 때는 바로, 그 뒤는 부드럽게)
  useLayoutEffect(() => {
    const el = rowsRef.current; if (!el) { lastEl.current = null; return; }
    const fresh = lastEl.current !== el; lastEl.current = el;
    if (Math.abs(el.scrollTop - rowIdx * ROW) < 1) return;
    prog.current = Date.now() + 700;
    el.scrollTo({ top: rowIdx * ROW, behavior: fresh ? 'auto' : 'smooth' });
  });
  // 휠 한 칸 = 한 줄 (비례 스크롤 아님). 잇달아 오는 휠(터치패드)은 잠깐 막음
  useEffect(() => {
    const el = rowsRef.current; if (!el) return undefined;
    const wheel = (ev) => {
      if (Math.abs(ev.deltaY) <= Math.abs(ev.deltaX)) return;
      ev.preventDefault();
      const now = Date.now(); if (now < lock.current || Math.abs(ev.deltaY) < 4) return;
      const { rows: rs, rowIdx: ri } = nav.current, to = Math.max(0, Math.min(rs.length - 1, ri + (ev.deltaY > 0 ? 1 : -1)));
      lock.current = now + 280;
      if (to !== ri) { setCur({ key: rs[to].key, lane: rs[to].k }); setPop(null); }
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [shown, convId, fold]);
  // 11-25 대화 스크롤 따라가기: 화면 가운데보다 위에 머리가 있는 마지막 프롬프트 = bar의 지금 프롬프트. 맨 아래면 기본(가장 최근·도는 계획)
  const sync = useRef({ entries: [], key: null });
  sync.current = { entries, key: rows[rowIdx]?.key ?? null };
  useEffect(() => {
    const host = ref.current?.parentElement, sc = host?.querySelector('.aw-msgs-scroll'); if (!sc) return undefined;
    let raf = 0;
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 4) { setCur((c) => (c ? null : c)); return; }
        const mid = sc.getBoundingClientRect().top + sc.clientHeight / 2, es = sync.current.entries;
        let pick = -1;
        es.forEach((e, j) => { const t = promptEl(host, e); if (t && t.getBoundingClientRect().top <= mid) pick = j; });
        if (pick >= 0 && es[pick].key !== sync.current.key) { setCur({ key: es[pick].key, lane: 0 }); setPop(null); }
      });
    };
    sc.addEventListener('scroll', on, { passive: true });
    return () => { sc.removeEventListener('scroll', on); cancelAnimationFrame(raf); };
  }, [shown, convId]);
  // bar에 보이는 프롬프트 = 대화 안 그 글 오른쪽에 얇은 세로 선 (.pl-cur-prompt)
  //   v6 U5: 선은 그 줄의 본문 [data-prompt-body](내 말 = 첨부+말풍선 · 대기 중 말 = 말풍선 · 단계 카드)에만 → 아래 줄(복사·시간)까지 안 내려옴. 줄 찾기(promptEl)는 그대로
  const curKey = rows[rowIdx]?.key;
  useEffect(() => {
    const host = ref.current?.parentElement; if (!host) return;
    const e = entries.find((x) => x.key === curKey), t = shown && e ? promptEl(host, e)?.querySelector('[data-prompt-body]') : null;
    for (const x of host.querySelectorAll('.pl-cur-prompt')) if (x !== t) x.classList.remove('pl-cur-prompt');
    t?.classList.add('pl-cur-prompt');
  });
  // 손가락·키보드로 직접 굴렸을 때: 멈춘 자리의 줄을 고름
  const onScroll = () => {
    clearTimeout(scrollT.current);
    scrollT.current = setTimeout(() => {
      const el = rowsRef.current; if (!el || Date.now() < prog.current) return;
      const r = Math.round(el.scrollTop / ROW), { rows: rs, rowIdx: ri } = nav.current;
      if (rs[r] && r !== ri) setCur({ key: rs[r].key, lane: rs[r].k });
    }, 150);
  };
  if (!shown) return null;

  const idx = rows[rowIdx]?.j ?? entries.length - 1, v = views[idx];
  const peek = rows[rowIdx + 1]?.j === idx; // 다음 줄이 같은 계획의 아님 길 → 위쪽만 비침
  const go = (j) => { setCur({ key: entries[j].key, lane: 0 }); setPop(null); const t = promptEl(ref.current?.parentElement, entries[j]); if (t) t.scrollIntoView({ block: 'center', behavior: 'smooth' }); }; // 앞·뒤 = 대화도 그 프롬프트로
  const hit = (t) => { t.scrollIntoView({ block: 'center', behavior: 'smooth' }); t.classList.add('pl-hit'); setTimeout(() => t.classList.remove('pl-hit'), 1600); };
  jumpRef.current = () => { // 이 대화가 다 읽힌 뒤 한 번. 그 카드가 없으면(대화를 지움 등) 대화만 열림
    if (jumpTo?.convId !== convId || conv?.id !== convId) return;
    const t = ref.current?.parentElement?.querySelector(`[data-plan-step][data-plan-id="${CSS.escape(jumpTo.planId)}"]`); jumpTo = null;
    if (t) hit(t);
  };
  // 결과로 이동: 그 단계의 (마지막) 카드 또는 갈래 판단 줄
  const target = (plan, n) => {
    const host = ref.current?.parentElement; if (!host || plan.by === 'claude') return null;
    const e = (x) => CSS.escape(String(x)), s = n.kind === 'branch' ? `[data-plan-judge="${e(n.id)}"][data-plan-id="${e(plan.id)}"]`
      : `[data-plan-step="${e(n.id)}"][data-plan-id="${e(plan.id)}"], [data-plan-group~="${e(n.id)}"][data-plan-id="${e(plan.id)}"]`;
    return [...host.querySelectorAll(s)].pop() || null;
  };
  // 목록에서 고른 프롬프트: 글 = 그 말, 계획 = 첫 단계 카드
  const entryTarget = (e) => promptEl(ref.current?.parentElement, e);
  const pick = (j) => { go(j); setList(false); const t = entryTarget(entries[j]); if (t) hit(t); };

  // 칩 팝오버: 올리면 잠깐 뒤 열림 · 벗어나면 닫힘 (팝오버 위에 있으면 남음) · 클릭 = 고정/닫기 (터치·키보드)
  const popAt = (pid, id, el, pin) => { const b = ref.current.getBoundingClientRect(), c = el.getBoundingClientRect(); return { pid, id, x: Math.max(8, Math.min(c.left - b.left, b.width - 300)), pin }; };
  const enter = (pid, id, ev) => { const el = ev.currentTarget; clearTimeout(hov.current); hov.current = setTimeout(() => setPop((p) => (p && p.pid === pid && p.id === id ? p : popAt(pid, id, el, false))), 120); };
  const leave = () => { clearTimeout(hov.current); hov.current = setTimeout(() => setPop((p) => (p && !p.pin ? null : p)), 200); };
  const stay = () => clearTimeout(hov.current);
  const clickChip = (pid, id, ev) => { const el = ev.currentTarget; clearTimeout(hov.current); setPop((p) => (p && p.pid === pid && p.id === id ? (p.pin ? null : { ...p, pin: true }) : popAt(pid, id, el, true))); };
  const pv = pop && views.find((w) => w.plan?.id === pop.pid), pn = pv && pv.plan.nodes.find((n) => n.id === pop.id);
  const choice = pn && pv.r?.done.find((x) => x.nodeId === pn.id && x.choice)?.choice;
  const jump = () => { const t = target(pv.plan, pn); if (t) hit(t); setPop(null); };
  // 보충 내용 (v5 S6): 짧게·생략 단계가 남긴 파일. 경로 = 그 단계 카드에 적힌 것 (회차·실행마다, v6 U2 cardFile) → 작업 폴더 칸과 같은 보기 창 (SuppView)
  const hasSupp = pn && !pv.claude && pn.kind === 'step' && !!conv?.projectId && pv.st[pn.id] === 'done' && keepsFile(pv.plan, pn);
  const openSupp = async () => { if (await supp.open(suppFile(messages, pv.plan, pn, convId, pv.nums[pn.id]))) setPop(null); };

  const chipIn = (w, n) => <>{w.st[n.id] === 'done' ? <IconCheck size={11} /> : w.st[n.id] === 'pause' ? <IconFlag size={11} /> : w.st[n.id] === 'cur' ? <StatusMark st={{ s: 'working' }} /> : w.st[n.id] === 'again' ? <IconReturn size={11} /> : n.kind === 'branch' ? <IconBranch size={11} /> : null}{w.nums[n.id] || ''}{n.name ? <span className="aw-ellipsis">{n.name}</span> : null}</>;
  // par = 앞 칩과 같은 번호의 단계 (한 단계에서 여러 단계로 갈라진 병렬, 서브 agent로 동시에)
  const chip = (w, n, prev) => {
    const open = pop?.pid === w.plan.id && pop.id === n.id;
    const par = !w.claude && prev && n.kind === 'step' && prev.kind === 'step' && !!w.nums[n.id] && w.nums[n.id] === w.nums[prev.id];
    return (
      <button key={n.id} className={`pl-chip ${w.st[n.id]} ${open ? 'open' : ''} ${par ? 'par' : ''}`} data-plan-chip={n.id} data-st={w.st[n.id]} data-status={CHIP_STATE[w.st[n.id]] || ''} {...(par ? { 'data-par': '' } : {})} aria-expanded={open} title={`${par ? t('plan.bar.parallelPrefix') : ''}${n.name || n.items?.find((x) => x.text.trim())?.text || ''}`}
        onClick={(e) => clickChip(w.plan.id, n.id, e)} onMouseEnter={(e) => enter(w.plan.id, n.id, e)} onMouseLeave={leave}>{chipIn(w, n)}</button>
    );
  };
  // 아님 줄 앞에 까는 투명 칩 (위 줄과 칸을 맞춤). 갈래 자리에는 'ㄴ'만 보임
  const ghost = (w, n, mark) => <span key={`g-${n.id}`} className={`pl-chip pl-ghost ${w.st[n.id]}`} aria-hidden="true">{chipIn(w, n)}{mark && <span className="pl-lane-mark" title={t('plan.bar.whenNo')}>{t('plan.node.itemMarker')}</span>}</span>;
  const row = (w, j, k) => {
    const e = entries[j], lane = w.lanes[k], g = k > 0, imp = w.plan && !w.claude && onImport;
    return (
      <div key={`${e.key}:${k}`} className={`pl-row ${g ? 'lane' : ''}`} data-plan-row={j} {...(g ? { 'data-lane': k } : {})} {...(j === idx ? { 'data-cur': '' } : {})} data-kind={e.plan ? 'plan' : 'text'}>
        {imp && (g ? <span className="pl-nb pl-ghost" aria-hidden="true"><IconDownload size={12} /></span>
          : <button className="ib pl-nb" data-plan-import title={t('plan.bar.import')} aria-label={t('plan.bar.import')} onClick={() => { setPop(null); onImport(w.plan); }}><IconDownload size={12} /></button>)}
        <span className={`pl-bar-t aw-ellipsis ${g ? 'pl-ghost' : ''}`} title={w.claude ? t('plan.bar.aiPlanned') : w.title} {...(g ? { 'aria-hidden': 'true' } : {})}>{w.claude && <IconSpark size={12} />}{w.title}</span>
        {e.msg ? <span className="pl-ptext aw-ellipsis" title={e.msg.text}>{e.msg.text}</span>
          : <div className="pl-chips">{lane.pre.map((n, i) => ghost(w, n, i === lane.pre.length - 1))}{lane.nodes.map((n, i) => chip(w, n, lane.nodes[i - 1]))}</div>}
      </div>
    );
  };
  const r = v.r, resumable = !!(r && r.status === 'stopped' && r.at && onResume), side = r && ((r.error && r.status === 'stopped') || r.status === 'running' || r.status === 'paused' || resumable);
  const glow = !!live && entries[idx]?.key !== live; // 도는 workflow가 다른 프롬프트에 있음
  return (
    <div className="pl-barwrap" ref={ref} data-folded={fold || undefined}>
    <div className="pl-bar" data-plan-bar data-by={v.claude ? 'claude' : 'user'} data-plan={v.plan?.id || ''} data-status={v.plan ? v.status : ''} data-kind={v.plan ? 'plan' : 'text'} inert={fold || undefined}>
      <span className="pl-nav">
        <button className="ib pl-nb" data-plan-prev title={t('plan.bar.prevPrompt')} aria-label={t('plan.bar.prevPrompt')} disabled={idx === 0} onClick={() => go(idx - 1)}><IconUp size={12} /></button>
        <button className={`pl-pos ${list ? 'on' : ''} ${glow ? 'glow' : ''}`} data-plan-pos {...(glow ? { 'data-plan-glow': '' } : {})} aria-expanded={list} title={glow ? t('plan.bar.promptListRunning') : t('plan.bar.promptList')} onClick={() => { setPop(null); setList((x) => !x); }}>{t('plan.bar.promptPos', { v: idx + 1, n: entries.length })}</button>
        <button className="ib pl-nb" data-plan-next title={t('plan.bar.nextPrompt')} aria-label={t('plan.bar.nextPrompt')} disabled={idx === entries.length - 1} onClick={() => go(idx + 1)}><IconDown size={12} /></button>
      </span>
      <div className="pl-rows" ref={rowsRef} data-plan-rows data-row={rowIdx} style={{ height: ROW + (peek ? PEEK : 0) }} onScroll={onScroll}>
        {views.flatMap((w, j) => w.lanes.map((_, k) => row(w, j, k)))}
        <div style={{ height: PEEK }} />
      </div>
      {side && (
        <span className="pl-side">
          {r.error && r.status === 'stopped' && <span className="pl-bar-err aw-ellipsis" data-plan-error title={r.error}>{r.error}</span>}
          {r.status === 'running' && v.plan?.createdAt && <PlanClock plan={v.plan} run={r} />}
          {r.status === 'running' && r.waiting && <span className="pl-wait" data-plan-waiting title={t('plan.bar.waitingSubAgent')}>{t('plan.bar.waiting')}</span>}
          {r.status === 'paused' && queued > 0 && <span className="pl-wait" data-plan-queued title={t('plan.bar.queuedTip')}>{t('plan.bar.queued', { queued })}</span>}
          {(r.status === 'running' || r.status === 'paused') && <button className="pl-stop" data-plan-stop title={t('plan.bar.stopWorkflow')} onClick={onStop}><IconStop size={12} />{t('plan.bar.stop')}</button>}
          {resumable && <button className="pl-stop pl-resume" data-plan-resume title={t('plan.bar.resumeFromStopped')} onClick={onResume}><IconPlay size={12} />{t('plan.bar.resume')}</button>}
        </span>
      )}
      {pn && (
        <div className="pl-pop" role="dialog" data-plan-pop={pn.id} style={{ left: pop.x }} onMouseEnter={stay} onMouseLeave={() => { if (!pop.pin) leave(); }}>
          <div className="pl-card-h">{pn.kind === 'branch' ? <IconBranch size={12} /> : <IconFlow size={12} />}<b>{pv.nums[pn.id] || ''}</b><span className="aw-ellipsis">{pn.name || ''}</span><span className={`pl-pop-st ${pv.st[pn.id]}`}>{ST_WORD[pv.st[pn.id]]}</span></div>
          {(pn.items || []).filter((it) => it.text.trim()).map((it, i) => (
            <div className="pl-card-i" key={i}><span className="pl-tag">{pn.kind === 'branch' && itemType(it.type) === 'query' ? t('plan.bar.condition') : tagText(it)}</span><span className="pl-card-t">{it.text}</span></div>
          ))}
          {pn.kind === 'branch' && choice && <div className="pl-card-i" data-plan-pop-choice><span className="pl-tag">{t('plan.bar.decision')}</span><span className="pl-card-t">{choice === 'yes' ? t('plan.node.portYes') : t('plan.node.portNo')}</span></div>}
          {supp.err && hasSupp && <div className="pl-bar-err" data-plan-supp-err>{supp.err}</div>}
          <div className="pl-pop-acts">
            {hasSupp && <button className="aw-btn" data-plan-supp title={t('plan.bar.supportingTip')} onClick={openSupp}><IconFile size={12} />{t('plan.bar.supporting')}</button>}
            {target(pv.plan, pn) && <button className="aw-btn pl-jump" data-plan-jump onClick={jump}>{t('plan.bar.goToResult')}</button>}
          </div>
        </div>
      )}
      {supp.view}
      {list && <PromptList entries={entries} views={views} idx={idx} onPick={pick} listRef={listRef} />}
    </div>
    <button className="ib pl-fold" data-plan-fold aria-expanded={!fold} title={fold ? t('plan.bar.expandProgress') : t('plan.bar.collapseProgress')} aria-label={fold ? t('plan.bar.expandProgress') : t('plan.bar.collapseProgress')} onClick={() => setFold(!fold)}>
      {fold ? <IconDown size={12} /> : <IconUp size={12} />}
    </button>
    </div>
  );
}

// 프롬프트 목록 (n/N을 누르면 펼침): 오래된 것 위 · 최근 아래, 지금 것 강조. 계획 = 이름 + 작은 칩, 글 = 요약 + 본문 두 줄
function PromptList({ entries, views, idx, onPick, listRef }) {
  useLayoutEffect(() => { listRef.current?.querySelector('[data-prompt-item].on')?.scrollIntoView({ block: 'nearest' }); }, [listRef]);
  return (
    <div className="pl-plist" role="listbox" aria-label={t('plan.bar.promptList')} data-prompt-list ref={listRef}>
      {entries.map((e, j) => {
        const w = views[j];
        return (
          <button key={e.key} role="option" aria-selected={j === idx} className={`pl-pitem ${j === idx ? 'on' : ''}`} data-prompt-item={j} data-kind={e.plan ? 'plan' : 'text'} title={e.msg ? e.msg.text : w.title} onClick={() => onPick(j)}>
            <span className="pl-pitem-h">{w.claude ? <IconSpark size={12} /> : e.plan ? <IconFlow size={12} /> : null}<span className="aw-ellipsis">{w.title}</span></span>
            {e.plan ? <span className="pl-minis">{w.lanes.flatMap((l) => l.nodes).map((n) => <span key={n.id} className={`pl-mini ${w.st[n.id]}`}>{n.kind === 'branch' ? <IconBranch size={10} /> : null}{w.nums[n.id] || ''}{n.name ? ` ${n.name}` : ''}</span>)}</span>
              : <span className="pl-pitem-t">{e.msg.text}</span>}
          </button>
        );
      })}
    </div>
  );
}

// 계획 글: 단계 카드 · 갈래 판단(접힌 한 줄, 사람 쪽 판단 요청 글은 숨김)
export function PlanMsg({ msg }) {
  if (msg.planStep) return <PlanStepCard msg={msg} />;
  const j = msg.planJudge;
  if (!j || msg.authorType === 'human') return null;
  const word = j.choice === 'yes' ? t('plan.node.portYes') : j.choice === 'no' ? t('plan.node.portNo') : t('plan.msg.undecided');
  return (
    <div className="aw-msg" data-plan-judge={j.nodeId} data-plan-id={j.planId || ''} data-choice={j.choice || ''}>
      <details className="pl-judge">
        <summary title={t('plan.msg.branchDecision')}><IconBranch size={12} /><span className="aw-ellipsis">{j.name || t('plan.node.branch')}</span><b className={j.choice ? '' : 'err'}>{word}</b></summary>
        <div className="pl-judge-t">{msg.text}</div>
      </details>
    </div>
  );
}
export function PlanStepCard({ msg }) {
  const s = msg.planStep;
  if (s.group?.length) return ( // 병렬 묶음 (11-25): 한 카드에 단계마다 한 칸, 서브 agent로 동시에
    <div className="aw-msg me" data-plan-step={s.nodeId} data-plan-group={s.group.map((g) => g.nodeId).join(' ')} data-plan-id={s.planId} data-retry={s.retry || 0}>
      <div className="pl-card" data-prompt-body>
        <div className="pl-card-h"><IconFlow size={13} /><b>{s.n}/{s.N}</b><span className="pl-par-tag" title={t('plan.stepCard.runParallelSubAgent')}>{t('plan.stepCard.parallelN', { n: s.group.length })}</span>{s.retry ? <span className="pl-retry" title={t('plan.stepCard.runAgain')}>{t('plan.stepCard.retryN', { retry: s.retry })}</span> : null}</div>
        {s.group.map((g) => (
          <div className="pl-par-one" key={g.nodeId} data-plan-par={g.nodeId}>
            {g.name ? <div className="pl-par-name aw-ellipsis">{g.name}</div> : null}
            {(g.items || []).map((it, i) => (
              <div className="pl-card-i" key={i}><span className="pl-tag">{tagText(it)}</span><span className="pl-card-t">{it.text}</span></div>
            ))}
          </div>
        ))}
        {s.note ? <div className="pl-card-i"><span className="pl-tag">{t('plan.stepCard.toFix')}</span><span className="pl-card-t">{s.note}</span></div> : null}
      </div>
    </div>
  );
  return (
    <div className="aw-msg me" data-plan-step={s.nodeId} data-plan-id={s.planId} data-retry={s.retry || 0}>
      <div className="pl-card" data-prompt-body>
        <div className="pl-card-h"><IconFlow size={13} /><b>{s.n}/{s.N}</b>{s.name ? <span className="aw-ellipsis">{s.name}</span> : null}{s.retry ? <span className="pl-retry" title={t('plan.stepCard.runAgain')}>{t('plan.stepCard.retryN', { retry: s.retry })}</span> : null}</div>
        {(s.items || []).map((it, i) => (
          <div className="pl-card-i" key={i}><span className="pl-tag">{tagText(it)}</span><span className="pl-card-t">{it.text}</span></div>
        ))}
        {s.note ? <div className="pl-card-i"><span className="pl-tag">{t('plan.stepCard.toFix')}</span><span className="pl-card-t">{s.note}</span></div> : null}
      </div>
    </div>
  );
}

// 여기서 확인 (paused, v6 U7e): [계속] 하나. 고칠 말은 채팅으로 (멈춤 = 사람 차례, 바로 그 단계에)
// 멈춘 단계(묶음이면 깃발 단계들)가 보충 파일을 남기면 [보충 내용] = 계획 bar와 같은 버튼·같은 보기 창 (SuppView, 창 아래 고칠 점)
export function PlanPauseCard({ conv, convId, ME, messages, onContinue, onFix, flash }) {
  const [busy, setBusy] = useState(false);
  const supp = useSupp({ conv, convId, ME, flash, onFix });
  const run = conv?.run;
  if (run?.status !== 'paused') return null;
  const plan = (conv.plans || []).find((p) => p.id === run.planId), node = plan?.nodes.find((n) => n.id === run.paused);
  const card = node && stepCard(messages, plan.id, node.id);
  const ids = card?.group?.length ? card.group.map((g) => g.nodeId) : node ? [node.id] : [];
  const nums = plan ? planOrder(plan).num : {};
  const files = conv.projectId ? ids.map((id) => plan.nodes.find((n) => n.id === id)).filter((n) => n && keepsFile(plan, n)) : [];
  const act = async (f) => { setBusy(true); try { await f(); } catch { /* 부르는 쪽이 알림 */ } finally { setBusy(false); } };
  return (
    <div className="aw-msg" data-plan-pause-card={run.paused}>
      <div className="pl-pause-card">
        <div className="pl-card-h"><IconFlag size={13} /><b>{t('plan.pause.label')}</b>{node?.name ? <span className="aw-ellipsis">{node.name}</span> : null}
          <span className="pl-pause-b">
            {files.map((n) => (
              <button key={n.id} className="aw-btn" data-plan-supp={n.id} title={files.length > 1 ? t('plan.pauseCard.detailedResultNamed', { v: n.name || t('plan.node.step') }) : t('plan.pauseCard.detailedResult')}
                onClick={() => supp.open(suppFile(messages, plan, n, convId, nums[n.id]))}><IconFile size={12} />{t('plan.bar.supporting')}</button>
            ))}
            <button className="aw-btn pri" data-plan-continue disabled={busy} title={t('plan.pauseCard.toNextStep')} onClick={() => act(onContinue)}><IconPlay size={12} />{t('plan.pauseCard.continue')}</button>
          </span>
        </div>
        {supp.err && <div className="pl-bar-err" data-plan-supp-err>{supp.err}</div>}
      </div>
      {supp.view}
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
