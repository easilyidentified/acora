import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ReactFlow, ReactFlowProvider, Background, Panel, Handle, Position, MarkerType, useNodesState, useEdgesState, useReactFlow, addEdge } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { IconBranch, IconCheck, IconDown, IconDownload, IconFlag, IconFlow, IconPlus, IconSend, IconSpark, IconStop, IconUp, IconX } from './icons.jsx';
import { api, q } from './awUtil.js';
import { planOrder, planStart } from '../../shared/planOrder.mjs';
import { canvasProps, useShiftWheel, useCanvasMenu, CanvasMenu, menuItems } from './canvasControls.jsx';
import './plan.css';

/**
 * 프롬프팅 시각화 C1 (docs/specs/prompt-viz.md). 대화 화면(ConvPane)·패널(PanelChat) 공용
 * - 글/workflow 전환은 입력칸(src/slots/Composer.jsx)의 왼쪽 끝 아이콘 (11-27)
 * - PlanEditor: 그리드 창 (React Flow). 빈 곳 더블클릭·'+' → [단계 | 갈래] 메뉴 → 그 자리에 노드. 출구 점 끌어 화살표 (갈래 = 맞음/아님). Delete = 지우기
 *   캔버스 조작·오른쪽 메뉴(복제·삭제)는 canvasControls.jsx (Workflow 편집기와 같음) · 단계 출구 여러 개 = 병렬 · Ctrl+→ 이어진 새 단계 · Ctrl+↓ 병렬 복제
 *   onSend(plan {nodes, edges}) → Promise. 초안은 dkey별로 기억 (전환해도 남음, 보내면 지움)
 * - PlanBar: 대화 위 프롬프트 bar (글 + conv.plans, conv.run). 칩 = 끝남(체크) / 지금 / 안 감(흐림) · 중단 · 가져오기(loadPlanDraft)
 * - PlanMsg: 계획 단계 카드 (msg.planStep) · 갈래 판단 접힌 한 줄 (msg.planJudge, C2)
 * - PlanPauseCard: 여기서 확인 (run.status 'paused') [계속] [고쳐서 다시] + 고칠 점 (C2)
 * 선택자: [data-plan-editor] · [data-plan-plus] · [data-plan-menu] [data-plan-add=step|branch] · [data-plan-node=id][data-kind]
 *   [data-plan-name] · [data-plan-pause] · [data-plan-item] [data-plan-type] [data-plan-label] [data-plan-text] [data-plan-item-del] · [data-plan-item-add] · [data-plan-send]
 *   [data-plan-bar][data-by=user|claude][data-status] [data-plan-chip=nodeId][data-st=done|cur|pause|skip|wait|halt] [data-plan-stop] [data-plan-error] · [data-plan-step=nodeId][data-retry]
 *   C3: [data-plan-prev] [data-plan-pos] [data-plan-next] · [data-plan-pop=nodeId] [data-plan-pop-choice] [data-plan-jump]
 *   [data-plan-judge=nodeId][data-plan-id][data-choice] · [data-plan-pause-card] [data-plan-note] [data-plan-retry] [data-plan-continue]
 *   11-24: [data-plan-rows][data-row] [data-plan-row=i][data-lane][data-cur] · [data-plan-import] · [data-prompt-list] [data-prompt-item=i][data-kind]
 */
export const PLAN_ERR = { NOT_PAUSED: '이미 다음으로 넘어갔어요', PLAN_RUNNING: 'workflow가 아직 도는 중이에요', INVALID_PLAN: '보낼 항목이 없어요', PLAN_TOO_BIG: 'workflow 글이 너무 길어요' };
export const ITEM_OPTS = [['query', '쿼리'], ['ref', '레퍼런스'], ['url', 'url'], ['ban', '금지'], ['blank', 'blank']];
const LABEL = Object.fromEntries(ITEM_OPTS);
const arrow = { type: MarkerType.ArrowClosed, width: 14, height: 14 };
const drafts = new Map(); // dkey → { nodes, edges } (그리드를 닫았다 열어도 남음)
const Ctx = createContext(null);

// 노드 안 입력칸: 값은 칸이 들고, 바뀌면 위로 올림
// React Flow는 nodes를 effect에서야 store로 옮겨 한 박자 늦은 값으로 다시 그림 → 제어 입력이면 커서가 끝으로 튀고 한글 조합이 깨짐
// 바깥 값은 다를 때만, 칸에 초점이 없을 때만(조합 중 아님) 다시 받음
function Field({ as: Tag = 'input', value, onValue, ...rest }) {
  const [v, setV] = useState(value);
  const ref = useRef();
  useEffect(() => { if (value !== v && document.activeElement !== ref.current) setV(value); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Tag ref={ref} {...rest} value={v} onChange={(e) => { setV(e.target.value); onValue(e.target.value); }} />;
}

function PlanNode({ id, data, selected }) {
  const ed = useContext(Ctx);
  const { node } = data;
  const set = (patch) => ed.update(id, patch);
  const setItem = (i, patch) => set((cur) => ({ items: cur.items.map((x, j) => (j === i ? { ...x, ...patch } : x)) })); // 최신 노드 기준 (그린 값은 한 박자 늦을 수 있음)
  const br = node.kind === 'branch';
  return (
    <div className={`pl-node ${br ? 'br' : ''} ${selected ? 'on' : ''}`} data-plan-node={id} data-kind={node.kind}>
      <Handle type="target" position={Position.Left} id="in" />
      <div className="pl-node-h">
        <span className="pl-num" title={br ? '갈래' : '단계'}>{br && <IconBranch size={12} />}{ed.numOf(id)}</span>
        <Field className="pl-name nodrag" data-plan-name value={node.name || ''} maxLength={60} placeholder={br ? '갈래' : '단계'} title="이름" onValue={(name) => set({ name })} />
        {node.pause && <span className="pl-chk">확인</span>}
        <button className={`pl-pause nodrag ${node.pause ? 'on' : ''}`} data-plan-pause aria-pressed={!!node.pause} title="여기서 확인 (이 단계 뒤 멈춤)" aria-label="여기서 확인" onClick={() => set({ pause: !node.pause })}><IconFlag size={12} /></button>
      </div>
      <div className="pl-items">
        {node.items.map((it, i) => (
          <div className="pl-item" key={i} data-plan-item={i}>
            <span className="pl-l" aria-hidden="true">ㄴ</span>
            <select className="nodrag" data-plan-type value={it.type} title="항목 종류" aria-label="항목 종류" onChange={(e) => setItem(i, { type: e.target.value })}>
              {ITEM_OPTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            {it.type === 'blank' && <Field className="pl-label nodrag" data-plan-label value={it.label || ''} maxLength={30} placeholder="라벨" title="라벨" onValue={(label) => setItem(i, { label })} />}
            <Field as="textarea" className="pl-text nodrag nowheel" data-plan-text rows={1} value={it.text} title={LABEL[it.type]} aria-label={LABEL[it.type]} onValue={(text) => setItem(i, { text })} />
            <button className="pl-x nodrag" data-plan-item-del title="줄 지우기" aria-label="줄 지우기" onClick={() => set({ items: node.items.filter((_, j) => j !== i) })}><IconX size={11} /></button>
          </div>
        ))}
        <button className="pl-add nodrag" data-plan-item-add title="항목 더하기" aria-label="항목 더하기" onClick={() => set({ items: [...node.items, { type: 'query', text: '' }] })}>ㄴ<IconPlus size={11} /></button>
      </div>
      {br ? <>
        <Handle type="source" position={Position.Right} id="yes" style={{ top: '38%' }} /><span className="pl-port" style={{ top: '38%' }}>맞음</span>
        <Handle type="source" position={Position.Right} id="no" style={{ top: '72%' }} /><span className="pl-port" style={{ top: '72%' }}>아님</span>
      </> : <Handle type="source" position={Position.Right} id="out" />}
    </div>
  );
}
const nodeTypes = { plan: PlanNode };
const PORT_LABEL = { yes: '맞음', no: '아님' };

function Editor({ dkey, onSend }) {
  const rf = useReactFlow();
  const init = drafts.get(dkey);
  const [nodes, setNodes, onNodesChange] = useNodesState(init?.nodes || []);
  const [edges, setEdges, onEdgesChange] = useEdgesState(init?.edges || []);
  const [menu, setMenu] = useState(null); // { x, y (창 안 자리), at (그리드 자리) }
  const [busy, setBusy] = useState(false);
  const wrap = useRef();
  const latest = useRef({ nodes, edges }); latest.current = { nodes, edges };
  useEffect(() => () => { if (latest.current.nodes.length) drafts.set(dkey, latest.current); }, [dkey]);

  const update = useCallback((id, patch) => setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, data: { ...n.data, node: { ...n.data.node, ...(typeof patch === 'function' ? patch(n.data.node) : patch) } } } : n))), [setNodes]);
  const nums = planOrder({ nodes: nodes.map((n) => n.data.node), edges: edges.map((e) => ({ from: [e.source, e.sourceHandle || 'out'], to: [e.target, 'in'] })) }).num;
  const ctx = { update, numOf: (id) => nums[id] || '' }; // 번호 = 흐름 순서, 단계만 (갈래는 아이콘만, 서버 n/N과 같은 계산 shared/planOrder.mjs)
  const openAt = (cx, cy) => { const b = wrap.current.getBoundingClientRect(); setMenu({ x: Math.min(cx - b.left, b.width - 130), y: Math.min(cy - b.top, b.height - 90), at: rf.screenToFlowPosition({ x: cx, y: cy }) }); };
  const newId = () => `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const add = (kind) => {
    const id = newId();
    setNodes((ns) => [...ns.map((n) => (n.selected ? { ...n, selected: false } : n)), { id, type: 'plan', position: menu.at, selected: true, data: { node: { id, kind, items: [{ type: 'query', text: '' }] } } }]);
    setMenu(null);
  };
  // 오른쪽 메뉴: 노드 = 복제·삭제, 화살표 = 삭제, 빈 곳 = [단계|갈래]
  const cv = useCanvasMenu(rf);
  useShiftWheel(wrap, rf);
  const dup = (ids) => {
    const copies = nodes.filter((n) => ids.includes(n.id)).map((n) => { const id = newId(); return { id, type: 'plan', position: { x: n.position.x + 40, y: n.position.y + 40 }, selected: true, data: { node: { ...JSON.parse(JSON.stringify(n.data.node)), id } } }; });
    setNodes((ns) => [...ns.map((n) => (n.selected ? { ...n, selected: false } : n)), ...copies]);
  };
  useEffect(() => { // 메뉴 Esc (초점이 그리드 밖이어도)
    if (!menu) return undefined;
    const k = (e) => { if (e.key === 'Escape') setMenu(null); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [menu]);
  // 빈 곳 누름: 네모 고르기를 켜면 React Flow의 onPaneClick엔 누른 횟수가 없음 → 바탕의 진짜 click으로 셈
  const onWrapClick = (e) => { if (!e.target.classList?.contains('react-flow__pane')) return; if (e.detail === 2) openAt(e.clientX, e.clientY); else if (e.detail === 1) setMenu(null); };
  // 갈래 출구(맞음·아님)는 화살표 하나 (다시 끌면 바꿈). 단계 출구는 여러 개 = 병렬 (11-25, 서브 agent로 동시에)
  const onConnect = useCallback((c) => setEdges((es) => addEdge({ ...c, id: `e-${c.source}.${c.sourceHandle}-${c.target}`, markerEnd: arrow, label: PORT_LABEL[c.sourceHandle] },
    es.filter((e) => !(e.source === c.source && e.sourceHandle === c.sourceHandle && (c.sourceHandle !== 'out' || e.target === c.target))))), [setEdges]);
  // 단축키 (11-25, 노드 하나 골랐을 때): Ctrl+→ = 오른쪽에 이어진 새 단계 · Ctrl+↓ = 아래에 같은 내용 복제 + 같은 앞·뒤 화살표 (병렬)
  const onKey = (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || (e.key !== 'ArrowRight' && e.key !== 'ArrowDown')) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return; // 글 칸에서는 보통 Ctrl+화살표 (낱말 이동)
    const sel = nodes.filter((n) => n.selected); if (sel.length !== 1) return;
    e.preventDefault(); e.stopPropagation(); // React Flow의 화살표 노드 옮기기 막음 (잡는 단계에서)
    const s = sel[0], id = newId(), w = s.measured?.width || 260, h = s.measured?.height || 120;
    const free = (p) => { let q = p; while (nodes.some((n) => Math.abs(n.position.x - q.x) < 120 && Math.abs(n.position.y - q.y) < 60)) q = { ...q, y: q.y + 40 }; return q; };
    const put = (node, position) => setNodes((ns) => [...ns.map((n) => (n.selected ? { ...n, selected: false } : n)), { id, type: 'plan', position: free(position), selected: true, data: { node } }]);
    if (e.key === 'ArrowRight') {
      const port = s.data.node.kind !== 'branch' ? 'out' : edges.some((x) => x.source === s.id && x.sourceHandle === 'yes') ? 'no' : 'yes';
      put({ id, kind: 'step', items: [{ type: 'query', text: '' }] }, { x: s.position.x + w + 60, y: s.position.y + (port === 'no' ? h + 40 : 0) });
      onConnect({ source: s.id, sourceHandle: port, target: id, targetHandle: 'in' });
    } else {
      put({ ...JSON.parse(JSON.stringify(s.data.node)), id }, { x: s.position.x, y: s.position.y + h + 40 });
      setEdges((es) => [...es,
        ...es.filter((x) => x.target === s.id && (x.sourceHandle || 'out') === 'out').map((x) => ({ ...x, id: `e-${x.source}.out-${id}`, target: id, selected: false })),
        ...es.filter((x) => x.source === s.id && (x.sourceHandle || 'out') === 'out').map((x) => ({ ...x, id: `e-${id}.out-${x.target}`, source: id, selected: false }))]);
    }
  };
  const plan = () => ({ nodes: nodes.map((n) => ({ ...n.data.node, pos: { x: Math.round(n.position.x), y: Math.round(n.position.y) } })),
    edges: edges.map((e) => ({ from: [e.source, e.sourceHandle || 'out'], to: [e.target, 'in'] })) });
  const ready = nodes.some((n) => n.data.node.kind === 'step' && n.data.node.items.some((i) => i.text.trim()));
  const send = async () => {
    if (!ready || busy) return;
    setBusy(true);
    try { await onSend(plan()); drafts.delete(dkey); latest.current = { nodes: [], edges: [] }; } catch { /* 부르는 쪽이 알림 */ } finally { setBusy(false); }
  };

  return (
    <div className="pl-grid" ref={wrap} data-plan-editor tabIndex={-1} onClick={onWrapClick} onKeyDownCapture={onKey}>
      <Ctx.Provider value={ctx}>
        <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={onConnect}
          {...canvasProps()} {...cv.handlers} onPaneContextMenu={(e) => { e.preventDefault(); cv.close(); openAt(e.clientX, e.clientY); }} zoomOnDoubleClick={false} connectionRadius={36}
          onMoveStart={() => { setMenu(null); cv.close(); }} minZoom={0.4} maxZoom={1.5} defaultViewport={{ x: 24, y: 24, zoom: 1 }} deleteKeyCode="Delete" proOptions={{ hideAttribution: true }}>
          <Background gap={16} size={1} />
          <Panel position="bottom-right">
            <button className="aw-send" data-plan-send title="보내기" aria-label="보내기" disabled={!ready || busy} onClick={send}><IconSend size={14} /></button>
          </Panel>
        </ReactFlow>
        {!nodes.length && <div className="pl-hint" data-plan-hint aria-hidden="true">더블 클릭으로 단계 추가</div>}
      </Ctx.Provider>
      {menu && (
        <div className="pl-menu" role="menu" data-plan-menu style={{ left: menu.x, top: menu.y }}>
          <button role="menuitem" data-plan-add="step" title="단계" onClick={() => add('step')}><IconFlow size={13} />단계</button>
          <button role="menuitem" data-plan-add="branch" title="갈래" onClick={() => add('branch')}><IconBranch size={13} />갈래</button>
        </div>
      )}
      {cv.cm && <CanvasMenu at={cv.cm} items={menuItems(cv.cm.t, { dup, remove: cv.remove })} onClose={cv.close} />}
    </div>
  );
}
// 가져오기 (bar → 편집기): 보낸 계획을 그 대화의 초안으로. 편집기가 열려 있으면 다시 그림 (rev가 바뀌면 key가 바뀜)
const revs = new Map(), pending = new Map(), subs = new Set();
export function loadPlanDraft(dkey, plan) {
  const nodes = plan.nodes.map((n, i) => ({ id: n.id, type: 'plan', position: n.pos ? { x: n.pos.x, y: n.pos.y } : { x: i * 300, y: 0 },
    data: { node: { id: n.id, kind: n.kind, ...(n.name ? { name: n.name } : {}), ...(n.pause ? { pause: true } : {}), items: (n.items || []).map((it) => ({ ...it })) } } }));
  const edges = plan.edges.map((e) => ({ id: `e-${e.from[0]}.${e.from[1]}-${e.to[0]}`, source: e.from[0], sourceHandle: e.from[1], target: e.to[0], targetHandle: 'in', markerEnd: arrow, label: PORT_LABEL[e.from[1]] }));
  const d = { nodes, edges };
  drafts.set(dkey, d); pending.set(dkey, d); revs.set(dkey, (revs.get(dkey) || 0) + 1);
  for (const f of subs) f(dkey);
}
export function PlanEditor(props) {
  const { dkey } = props;
  const [rev, setRev] = useState(revs.get(dkey) || 0);
  useEffect(() => { setRev(revs.get(dkey) || 0); const f = (k) => { if (k === dkey) setRev(revs.get(k)); }; subs.add(f); return () => { subs.delete(f); }; }, [dkey]);
  // 옛 편집기가 내려가며 남긴 초안이 가져온 계획을 덮지 않게 다시 넣음
  useLayoutEffect(() => { const d = pending.get(dkey); if (d) { drafts.set(dkey, d); pending.delete(dkey); } }, [dkey, rev]);
  return <ReactFlowProvider key={`${dkey}#${rev}`}><Editor key={dkey} {...props} /></ReactFlowProvider>;
}

// 칩 상태: done 끝남 · cur 지금 · pause 여기서 확인 대기 · halt 멈춘 단계 · skip 안 감(흐림) · wait 아직
function chipStates(plan, run) {
  const done = new Set(run.done.map((x) => x.nodeId)), off = new Set(), live = run.status === 'running' || run.status === 'paused';
  for (const x of run.done) if (x.choice) { const e = plan.edges.find((y) => y.from[0] === x.nodeId && y.from[1] !== x.choice); if (e && !done.has(e.to[0])) off.add(e.to[0]); }
  const at = new Set(run.group || [run.at]), pz = new Set(run.pausedGroup || [run.paused]); // 병렬 묶음 = 여러 칩이 같이 지금·확인 대기
  return Object.fromEntries(plan.nodes.map((n) => [n.id, run.status === 'paused' && pz.has(n.id) ? 'pause' : done.has(n.id) ? 'done'
    : at.has(n.id) && run.status !== 'paused' ? (run.status === 'running' ? 'cur' : 'halt') : !live || off.has(n.id) ? 'skip' : 'wait']));
}
// Claude가 세운 계획 (TodoWrite): todo 상태 → 칩
const TODO_CHIP = { completed: 'done', in_progress: 'cur', pending: 'wait' };
const ST_WORD = { done: '끝남', cur: '지금', wait: '아직', pause: '여기서 확인', halt: '멈춤', skip: '안 감' };
const byTime = (x, y) => String(x.createdAt || '').localeCompare(String(y.createdAt || ''));
const planName = (plan) => (plan.by === 'claude' ? 'AI 할 일' : planStart(plan)?.name || 'workflow');
const itemLabel = (it) => (it.type === 'blank' ? it.label || 'blank' : LABEL[it.type]);

const ROW = 36, PEEK = 10; // bar 한 줄 높이 · 아래 줄(아님 길)이 비치는 높이
// 대화 안에서 그 프롬프트의 자리: 글 = 그 말(또는 대기 중 말), 사람 계획 = 첫 단계 카드, AI 할 일 = 없음
const promptEl = (host, e) => {
  if (!host) return null; const k = CSS.escape(e.key);
  return e.msg ? host.querySelector(`[data-msg="${k}"], [data-queued="${k}"]`) : e.plan.by === 'claude' ? null : host.querySelector(`[data-plan-step][data-plan-id="${k}"]`);
};
const byAt = (x, y) => String(x.at || '').localeCompare(String(y.at || ''));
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
    const row = order.filter((n) => lane.get(n.id) === k);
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
 * - 기본 = 도는(멈춘) 계획 → barPlan(그 뒤 글이 없을 때) → 가장 최근. 전체 계획 목록은 GET /api/convs/:id/plans (conv.plans는 최근 것만)
 */
// 진행 막대 시간 (11-27 G): 경과 / 예상 (단계 est 합, Workflows 꾸러미만 있음). 예상보다 길어지면 경고색
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function PlanClock({ plan, run }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t); }, []);
  const done = new Set((run?.done || []).map((x) => x.nodeId)); // 이어 갈 때(계속·다시) = 남은 단계 예상, 경과는 그때부터
  const est = plan.nodes.reduce((a, n) => a + (done.has(n.id) ? 0 : n.est || 0), 0), took = Math.max(0, (Date.now() - Date.parse(run?.startedAt || plan.createdAt)) / 1000);
  return <span className={`pl-clock ${est && took > est * 1.5 ? 'over' : ''}`} data-plan-clock title={est ? `경과 / 예상 ${Math.round(est / 60) || 1}분` : '경과'}>{mmss(took)}{est > 0 && <i>{` / ${mmss(est)}`}</i>}</span>;
}
export function PlanBar({ conv, convId, ME, onStop, queued = 0, messages = [], onImport }) {
  const [all, setAll] = useState(null);
  const [cur, setCur] = useState(null); // 고른 줄 {key, lane} (null = 기본)
  const [pop, setPop] = useState(null); // {pid, id, x, pin}
  const [list, setList] = useState(false);
  const ref = useRef(), rowsRef = useRef(), listRef = useRef(), hov = useRef(), lock = useRef(0), prog = useRef(0), scrollT = useRef(), lastEl = useRef(), nav = useRef({ rows: [], rowIdx: 0 });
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
  const bp = conv?.barPlan && map.get(conv.barPlan);
  const defKey = live || (bp && !human.some((m) => String(m.createdAt || '') > String(bp.createdAt || '')) ? bp.id : null) || entries.at(-1)?.key;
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
  }, [shown, convId]);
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
  const curKey = rows[rowIdx]?.key;
  useEffect(() => {
    const host = ref.current?.parentElement; if (!host) return;
    const e = entries.find((x) => x.key === curKey), t = shown && e ? promptEl(host, e) : null;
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

  const chipIn = (w, n) => <>{w.st[n.id] === 'done' ? <IconCheck size={11} /> : w.st[n.id] === 'pause' ? <IconFlag size={11} /> : n.kind === 'branch' ? <IconBranch size={11} /> : null}{w.nums[n.id] || ''}{n.name ? <span className="aw-ellipsis">{n.name}</span> : null}</>;
  // par = 앞 칩과 같은 번호의 단계 (한 단계에서 여러 단계로 갈라진 병렬, 서브 agent로 동시에)
  const chip = (w, n, prev) => {
    const open = pop?.pid === w.plan.id && pop.id === n.id;
    const par = !w.claude && prev && n.kind === 'step' && prev.kind === 'step' && !!w.nums[n.id] && w.nums[n.id] === w.nums[prev.id];
    return (
      <button key={n.id} className={`pl-chip ${w.st[n.id]} ${open ? 'open' : ''} ${par ? 'par' : ''}`} data-plan-chip={n.id} data-st={w.st[n.id]} {...(par ? { 'data-par': '' } : {})} aria-expanded={open} title={`${par ? '병렬 · ' : ''}${n.name || n.items?.find((x) => x.text.trim())?.text || ''}`}
        onClick={(e) => clickChip(w.plan.id, n.id, e)} onMouseEnter={(e) => enter(w.plan.id, n.id, e)} onMouseLeave={leave}>{chipIn(w, n)}</button>
    );
  };
  // 아님 줄 앞에 까는 투명 칩 (위 줄과 칸을 맞춤). 갈래 자리에는 'ㄴ'만 보임
  const ghost = (w, n, mark) => <span key={`g-${n.id}`} className={`pl-chip pl-ghost ${w.st[n.id]}`} aria-hidden="true">{chipIn(w, n)}{mark && <span className="pl-lane-mark" title="아님일 때">ㄴ</span>}</span>;
  const row = (w, j, k) => {
    const e = entries[j], lane = w.lanes[k], g = k > 0, imp = w.plan && !w.claude && onImport;
    return (
      <div key={`${e.key}:${k}`} className={`pl-row ${g ? 'lane' : ''}`} data-plan-row={j} {...(g ? { 'data-lane': k } : {})} {...(j === idx ? { 'data-cur': '' } : {})} data-kind={e.plan ? 'plan' : 'text'}>
        {imp && (g ? <span className="pl-nb pl-ghost" aria-hidden="true"><IconDownload size={12} /></span>
          : <button className="pl-nb" data-plan-import title="가져오기" aria-label="가져오기" onClick={() => { setPop(null); onImport(w.plan); }}><IconDownload size={12} /></button>)}
        <span className={`pl-bar-t aw-ellipsis ${g ? 'pl-ghost' : ''}`} title={w.claude ? 'AI가 세운 할 일' : w.title} {...(g ? { 'aria-hidden': 'true' } : {})}>{w.claude && <IconSpark size={12} />}{w.title}</span>
        {e.msg ? <span className="pl-ptext aw-ellipsis" title={e.msg.text}>{e.msg.text}</span>
          : <div className="pl-chips">{lane.pre.map((n, i) => ghost(w, n, i === lane.pre.length - 1))}{lane.nodes.map((n, i) => chip(w, n, lane.nodes[i - 1]))}</div>}
      </div>
    );
  };
  const r = v.r, side = r && ((r.error && r.status === 'stopped') || r.status === 'running' || r.status === 'paused');
  return (
    <div className="pl-bar" ref={ref} data-plan-bar data-by={v.claude ? 'claude' : 'user'} data-plan={v.plan?.id || ''} data-status={v.plan ? v.status : ''} data-kind={v.plan ? 'plan' : 'text'}>
      <span className="pl-nav">
        <button className="pl-nb" data-plan-prev title="앞 프롬프트" aria-label="앞 프롬프트" disabled={idx === 0} onClick={() => go(idx - 1)}><IconUp size={12} /></button>
        <button className={`pl-pos ${list ? 'on' : ''}`} data-plan-pos aria-expanded={list} title="프롬프트 목록" onClick={() => { setPop(null); setList((x) => !x); }}>{`프롬프트 ${idx + 1}/${entries.length}`}</button>
        <button className="pl-nb" data-plan-next title="다음 프롬프트" aria-label="다음 프롬프트" disabled={idx === entries.length - 1} onClick={() => go(idx + 1)}><IconDown size={12} /></button>
      </span>
      <div className="pl-rows" ref={rowsRef} data-plan-rows data-row={rowIdx} style={{ height: ROW + (peek ? PEEK : 0) }} onScroll={onScroll}>
        {views.flatMap((w, j) => w.lanes.map((_, k) => row(w, j, k)))}
        <div style={{ height: PEEK }} />
      </div>
      {side && (
        <span className="pl-side">
          {r.error && r.status === 'stopped' && <span className="pl-bar-err aw-ellipsis" data-plan-error title={r.error}>{r.error}</span>}
          {r.status === 'running' && v.plan?.createdAt && <PlanClock plan={v.plan} run={r} />}
          {r.status === 'paused' && queued > 0 && <span className="pl-wait" data-plan-queued title="workflow가 끝난 뒤 보낼 말">{`대기 ${queued}`}</span>}
          {(r.status === 'running' || r.status === 'paused') && <button className="pl-stop" data-plan-stop title="workflow 중단" onClick={onStop}><IconStop size={12} />중단</button>}
        </span>
      )}
      {pn && (
        <div className="pl-pop" role="dialog" data-plan-pop={pn.id} style={{ left: pop.x }} onMouseEnter={stay} onMouseLeave={() => { if (!pop.pin) leave(); }}>
          <div className="pl-card-h">{pn.kind === 'branch' ? <IconBranch size={12} /> : <IconFlow size={12} />}<b>{pv.nums[pn.id] || ''}</b><span className="aw-ellipsis">{pn.name || ''}</span><span className={`pl-pop-st ${pv.st[pn.id]}`}>{ST_WORD[pv.st[pn.id]]}</span></div>
          {(pn.items || []).filter((it) => it.text.trim()).map((it, i) => (
            <div className="pl-card-i" key={i}><span className="pl-tag">{pn.kind === 'branch' && it.type === 'query' ? '조건' : itemLabel(it)}</span><span className="pl-card-t">{it.text}</span></div>
          ))}
          {pn.kind === 'branch' && choice && <div className="pl-card-i" data-plan-pop-choice><span className="pl-tag">판단</span><span className="pl-card-t">{choice === 'yes' ? '맞음' : '아님'}</span></div>}
          {target(pv.plan, pn) && <button className="aw-btn pl-jump" data-plan-jump onClick={jump}>결과로 이동</button>}
        </div>
      )}
      {list && <PromptList entries={entries} views={views} idx={idx} onPick={pick} listRef={listRef} />}
    </div>
  );
}

// 프롬프트 목록 (n/N을 누르면 펼침): 오래된 것 위 · 최근 아래, 지금 것 강조. 계획 = 이름 + 작은 칩, 글 = 요약 + 본문 두 줄
function PromptList({ entries, views, idx, onPick, listRef }) {
  useLayoutEffect(() => { listRef.current?.querySelector('[data-prompt-item].on')?.scrollIntoView({ block: 'nearest' }); }, [listRef]);
  return (
    <div className="pl-plist" role="listbox" aria-label="프롬프트 목록" data-prompt-list ref={listRef}>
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
  const word = j.choice === 'yes' ? '맞음' : j.choice === 'no' ? '아님' : '판단 못 함';
  return (
    <div className="aw-msg" data-plan-judge={j.nodeId} data-plan-id={j.planId || ''} data-choice={j.choice || ''}>
      <details className="pl-judge">
        <summary title="갈래 판단"><IconBranch size={12} /><span className="aw-ellipsis">{j.name || '갈래'}</span><b className={j.choice ? '' : 'err'}>{word}</b></summary>
        <div className="pl-judge-t">{msg.text}</div>
      </details>
    </div>
  );
}
export function PlanStepCard({ msg }) {
  const s = msg.planStep;
  if (s.group?.length) return ( // 병렬 묶음 (11-25): 한 카드에 단계마다 한 칸, 서브 agent로 동시에
    <div className="aw-msg me" data-plan-step={s.nodeId} data-plan-group={s.group.map((g) => g.nodeId).join(' ')} data-plan-id={s.planId} data-retry={s.retry || 0}>
      <div className="pl-card">
        <div className="pl-card-h"><IconFlow size={13} /><b>{s.n}/{s.N}</b><span className="pl-par-tag" title="서브 agent로 동시에 실행">{`병렬 ${s.group.length}`}</span>{s.retry ? <span className="pl-retry" title="고쳐서 다시">{`다시 ${s.retry}`}</span> : null}</div>
        {s.group.map((g) => (
          <div className="pl-par-one" key={g.nodeId} data-plan-par={g.nodeId}>
            {g.name ? <div className="pl-par-name aw-ellipsis">{g.name}</div> : null}
            {(g.items || []).map((it, i) => (
              <div className="pl-card-i" key={i}><span className="pl-tag">{it.type === 'blank' ? it.label || 'blank' : LABEL[it.type]}</span><span className="pl-card-t">{it.text}</span></div>
            ))}
          </div>
        ))}
        {s.note ? <div className="pl-card-i"><span className="pl-tag">고칠 점</span><span className="pl-card-t">{s.note}</span></div> : null}
      </div>
    </div>
  );
  return (
    <div className="aw-msg me" data-plan-step={s.nodeId} data-plan-id={s.planId} data-retry={s.retry || 0}>
      <div className="pl-card">
        <div className="pl-card-h"><IconFlow size={13} /><b>{s.n}/{s.N}</b>{s.name ? <span className="aw-ellipsis">{s.name}</span> : null}{s.retry ? <span className="pl-retry" title="고쳐서 다시">{`다시 ${s.retry}`}</span> : null}</div>
        {(s.items || []).map((it, i) => (
          <div className="pl-card-i" key={i}><span className="pl-tag">{it.type === 'blank' ? it.label || 'blank' : LABEL[it.type]}</span><span className="pl-card-t">{it.text}</span></div>
        ))}
        {s.note ? <div className="pl-card-i"><span className="pl-tag">고칠 점</span><span className="pl-card-t">{s.note}</span></div> : null}
      </div>
    </div>
  );
}

// 여기서 확인 (paused): 결과 아래 [계속] [고쳐서 다시] + 고칠 점
export function PlanPauseCard({ conv, onContinue, onRetry }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const run = conv?.run;
  if (run?.status !== 'paused') return null;
  const node = (conv.plans || []).find((p) => p.id === run.planId)?.nodes.find((n) => n.id === run.paused);
  const act = async (f) => { setBusy(true); try { await f(); setNote(''); } catch { /* 부르는 쪽이 알림 */ } finally { setBusy(false); } };
  return (
    <div className="aw-msg" data-plan-pause-card={run.paused}>
      <div className="pl-pause-card">
        <div className="pl-card-h" {...(run.why === 'bg' ? { 'data-plan-bg': '', title: '이 단계가 백그라운드 작업을 남기고 끝남 · 작업이 끝났는지 확인한 뒤 계속' } : {})}><IconFlag size={13} /><b>{run.why === 'bg' ? '백그라운드 작업 확인' : '여기서 확인'}</b>{node?.name ? <span className="aw-ellipsis">{node.name}</span> : null}</div>
        <textarea className="pl-note" data-plan-note rows={1} value={note} maxLength={2000} placeholder="고칠 점" title="고칠 점" onChange={(e) => setNote(e.target.value)} />
        <div className="pl-pause-b">
          <button className="aw-btn" data-plan-retry disabled={busy} title="같은 단계를 고칠 점과 함께 다시" onClick={() => act(() => onRetry(note.trim()))}>고쳐서 다시</button>
          <button className="aw-btn pri" data-plan-continue disabled={busy} title="다음 단계로" onClick={() => act(onContinue)}>계속</button>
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
