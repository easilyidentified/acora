import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ReactFlow, ReactFlowProvider, Background, Panel, Handle, Position, MarkerType, useNodesState, useEdgesState, useReactFlow, addEdge } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import NodeForm from './NodeForm.jsx';
import NodePicker, { ICONS as PICK_ICONS } from './NodePicker.jsx';
import { CommandOut, isCommandOut } from './RunHistory.jsx';
import { canvasProps, useShiftWheel, useCanvasMenu, CanvasMenu, menuItems } from './canvasControls.jsx';
import './workflowExtra.css';
import { uiOf, summaryText, PORT_WORD, EDGE_FIELDS } from './nodeCatalog.js';
import { DRAG_MIME, makeDragData, refRaw, joinPath } from './valueRefs.js';
import { IconPlus, IconMinus, IconFit, IconCopy, IconPlay, IconClock, IconDownload, IconShuffle, IconBranch, IconSpark, IconChart, IconFile, IconBell, IconBox, IconX, IconGear, IconInto, IconOutOf, IconCode, IconStop, IconGlobe, IconTable } from './icons.jsx';
import { plainError } from '../../shared/workflow.mjs';

/**
 * 연결도 편집 (블록규격 v0 4·5절 · 12절 Workflow). 라이브러리 @xyflow/react (React Flow, MIT). n8n은 UX 참고만 (코드 안 씀)
 * 보드(GridBoard)와 Workflow 탭(WorkflowTab)이 함께 씀. 노드 종류·칸·저장·AI 초안은 부르는 쪽이 넘김
 *   id, title, flow, tiles(보드 블록 칸, Workflow는 없음), portsOf(node), palette({ type: 기본 config } — 키 = 넣을 수 있는 종류), typeLabel(node)(없으면 nodeCatalog 이름)
 *   renderHead({ save, busy, saved }) 있으면: 그 머리 (Workflow 배치), footer: 아래 칸, hideBody: 편집 칸 숨김 (실행 기록 보기), aside: 오른쪽 칸 (대화)
 *   onSave(flow) → Promise<결과>, onDraft(sentence) → Promise<{flow, calls}> (보드만), sayPlaceholder, sayLabel, onClose(없으면 닫기 버튼 없음), flash
 *   lastRun({ 노드id: 마지막 실행 단계 { status, in, out, error, ms, at } }), formCtx(NodeForm ctx), validateNode(node) → 이유|null
 *   clearKey: 바뀌면 '이 단계만 실행' 결과도 지움 (Workflow '실행 지우기')
 *   onRunStep(flow, nodeId, input) → Promise<{ status, steps }>, onCancelStep() 있으면 (Workflow): 노드를 누르면 큰 노드 창 (받은 것 · 하는 일 · 내놓은 것 + '이 단계만 실행')
 *   readOnly: 보기만 (끌기·잇기·지우기·넣기·설정 없음, 실행 기록의 연결도). apiRef: { current: { isDirty() } } 저장 안 한 편집 여부
 *   pickerExclude: 피커에서 뺄 항목 key (보드 = ['fetch-http']: 인터넷에서 가져오기 없음)
 * 단계 넣기 = NodePicker (규격 docs/specs/wf-step3-picker.md 2절): 빈 바탕 더블클릭 · 출력 옆 '+' · 오른쪽 위 '+' · 캔버스에서 Tab · 첫 단계 버튼
 * 캔버스 조작(휠 이동·Space·네모 고르기)·오른쪽 메뉴(복제·삭제, 빈 곳 = 피커) = canvasControls.jsx (계획 그리드와 같음)
 * 노드 = 아이콘·이름·요약 한 줄(nodeCatalog)·마지막 실행 표시. onRunStep 없으면(보드) 노드를 고를 때 오른쪽 칸에 설정·들어온 데이터·나간 데이터
 */
const ICONS = { ...PICK_ICONS, Play: IconPlay, Clock: IconClock, Download: IconDownload, Globe: IconGlobe, Shuffle: IconShuffle, Branch: IconBranch, Spark: IconSpark, Chart: IconChart, File: IconFile, Bell: IconBell, Box: IconBox, Table: IconTable };
const iconOf = (node) => (node.type === 'fetch' && node.config?.mode === 'http' ? IconGlobe : ICONS[uiOf(node.type).icon] || IconBox);
const RUN_LABEL = { ok: '성공', error: '실패', skipped: '건너뜀', running: '실행 중' };
const portWord = (p) => PORT_WORD[p.name] || p.title || p.name;
const cls = (t) => String(t).replace(/\W/g, '-');
const arrow = { type: MarkerType.ArrowClosed, width: 14, height: 14 };
const NODE_W = 210, NODE_H = 60; // 노드 반폭·반높이 계산용 (CSS .fe-node 폭 220 · 높이 60)
// 마지막 실행 기록은 같은 id + 같은 종류일 때만 그 노드 것으로 봄 (지우고 같은 id로 다시 넣은 노드에 옛 기록이 붙지 않게)
const runOf = (lastRun, node) => { const r = lastRun?.[node.id]; return r && (!r.type || r.type === node.type) ? r : undefined; };
const spread = (i, n) => `${((i + 1) / (n + 1)) * 100}%`;
// 칸 머리 시각: 오늘이면 HH:MM, 아니면 MM-DD HH:MM
const hhmm = (iso) => { const d = new Date(iso), p = (x) => String(x).padStart(2, '0'); if (!iso || isNaN(d)) return ''; const t = `${p(d.getHours())}:${p(d.getMinutes())}`; return d.toDateString() === new Date().toDateString() ? t : `${p(d.getMonth() + 1)}-${p(d.getDate())} ${t}`; };
// 실행 전 흐린 칸 이름: 받을 것 = 바로 앞 노드의 마지막 출력 칸, 내놓을 것 = 칸 정리의 새 칸
const keysOf = (v) => { const o = Array.isArray(v) ? v[0] : v; return o && typeof o === 'object' && !Array.isArray(o) ? Object.keys(o).slice(0, 30) : []; };

const Ctx = createContext(null); // 노드 그림 → 편집기 (출력 '+', 연결 여부, 마지막 실행, 요약)

function AcoraNode({ data, selected }) {
  const { node, ports, label } = data;
  const ed = useContext(Ctx);
  const run = runOf(ed.lastRun, node);
  const Ic = iconOf(node);
  const rows = Math.max(ports.inputs.length, ports.outputs.length, 1);
  const named = ports.outputs.length > 1 || node.type === 'block';
  const sub = ed.summary(node);
  const ap = node.type === 'command' && ed.approvalOf ? ed.approvalOf(node) : null;
  return (
    <div className={`fe-node fe-${cls(node.type)} ${node.type === 'fetch' && node.config?.mode === 'http' ? 'fe-http' : ''} ${selected ? 'on' : ''} ${run ? `st-${run.status}` : ''}`}
      data-node={node.id} title={uiOf(node.type).tooltip || label} style={{ height: Math.max(60, 16 + rows * 26) }}>
      <span className="fe-ic"><Ic size={16} /></span>
      <div className="fe-node-t"><b>{label}</b><small className="fe-node-s">{sub || ' '}</small></div>
      {ap?.state === 'need' && String(node.config?.cmd || '').trim() && <span className="fe-appr" data-approval="need" title="처음이거나 바뀐 명령은 승인해야 실행됨">승인 필요</span>}
      {run && run.status !== 'stale' && <span className={`fe-badge ${run.status}`} data-badge={run.status}>{RUN_LABEL[run.status] || run.status}{run.status !== 'skipped' && run.ms !== undefined ? ` ${(run.ms / 1000).toFixed(1)}초` : ''}</span>}
      {ports.inputs.map((p, i) => (
        <React.Fragment key={'i' + p.name}>
          <Handle type="target" position={Position.Left} id={p.name} style={{ top: spread(i, ports.inputs.length) }} isConnectable={!ed.readOnly} />
          {ports.inputs.length > 1 && <span className="fe-port in" style={{ top: spread(i, ports.inputs.length) }}>{p.title || p.name}</span>}
        </React.Fragment>
      ))}
      {ports.outputs.map((p, i) => {
        const top = spread(i, ports.outputs.length), used = ed.used.has(`${node.id}.${p.name}`);
        return (
          <React.Fragment key={'o' + p.name}>
            <Handle type="source" position={Position.Right} id={p.name} style={{ top }} isConnectable={!ed.readOnly} />
            {named && <span className={`fe-port out ${used ? 'used' : ''}`} style={{ top }}>{portWord(p)}</span>}
            {!used && ed.canAdd && <button className={`fe-plus nodrag nopan ${named ? 'far' : ''}`} style={{ top }} data-plus={`${node.id}.${p.name}`} title="다음 단계 넣기"
              onClick={(e) => { e.stopPropagation(); ed.openPlus(e, [node.id, p.name]); }}><IconPlus size={11} /></button>}
          </React.Fragment>
        );
      })}
    </div>
  );
}
const nodeTypes = { acora: AcoraNode };

// 위치 없는 노드: 화살표 깊이로 왼쪽 → 오른쪽
function layout(flow) {
  const depth = {}, nx = (id) => flow.edges.filter((e) => e.from[0] === id).map((e) => e.to[0]);
  const roots = flow.nodes.filter((n) => !flow.edges.some((e) => e.to[0] === n.id));
  const walk = (id, d, seen) => { if (seen.has(id)) return; depth[id] = Math.max(depth[id] || 0, d); for (const x of nx(id)) walk(x, d + 1, new Set([...seen, id])); };
  for (const r of roots) walk(r.id, 0, new Set());
  const col = {};
  return Object.fromEntries(flow.nodes.map((n) => { const d = depth[n.id] || 0; col[d] = (col[d] || 0) + 1; return [n.id, n.pos || { x: 40 + d * 270, y: 30 + (col[d] - 1) * 120 }]; }));
}

const rfData = (n, portsOf, typeLabel) => ({ node: n, ports: portsOf(n) || { inputs: [], outputs: [] }, label: typeLabel(n) });
const rfEdge = (e, i) => ({ id: `e${i}-${e.from.join('.')}-${e.to.join('.')}`, source: e.from[0], sourceHandle: e.from[1], target: e.to[0], targetHandle: e.to[1], markerEnd: arrow,
  data: { map: e.map }, label: e.map !== undefined ? '고침' : undefined, className: e.map !== undefined ? 'fe-mapped' : '' });
function toRf(flow, portsOf, typeLabel) {
  const pos = layout(flow);
  return { nodes: flow.nodes.map((n) => ({ id: n.id, type: 'acora', position: pos[n.id], data: rfData(n, portsOf, typeLabel) })), edges: flow.edges.map(rfEdge) };
}
const fromRf = (nodes, edges) => ({
  nodes: nodes.map((n) => ({ ...n.data.node, pos: { x: Math.round(n.position.x), y: Math.round(n.position.y) } })),
  edges: edges.map((e) => ({ from: [e.source, e.sourceHandle], to: [e.target, e.targetHandle], ...(e.data?.map !== undefined ? { map: e.data.map } : {}) })),
});
// 저장 안 한 편집 비교용 (자리 옮김은 편집으로 치지 않음)
const flowKey = (f) => JSON.stringify({ nodes: (f?.nodes || []).map(({ pos, ...n }) => n), edges: (f?.edges || []).map((e) => ({ from: e.from, to: e.to, ...(e.map !== undefined ? { map: e.map } : {}) })) });

// 보드에 있는데 연결도에 없는 블록 칸은 노드로 보여 줌 (연결 재료)
function withTiles(flow, tiles) {
  const f = { nodes: [...(flow?.nodes || [])], edges: [...(flow?.edges || [])] };
  for (const t of tiles) if (!f.nodes.some((n) => n.type === 'block' && n.tile === t.id)) f.nodes.push({ id: t.id.replace(/[^\w-]/g, '_').slice(0, 40), type: 'block', tile: t.id });
  return f;
}

// 자동 연결할 출력 (규격 2절): 고른 노드의 비어 있는 첫 출력(다 차면 첫 출력) → 없으면 넣는 자리보다 왼쪽 600px 안 가장 가까운 노드의 비어 있는 출력
function pickSource(nodes, used, selId, pos) {
  const freeOut = (n) => n.data.ports.outputs.find((o) => !used.has(`${n.id}.${o.name}`))?.name;
  const s = selId && nodes.find((n) => n.id === selId);
  if (s && s.data.ports.outputs.length) return [s.id, freeOut(s) || s.data.ports.outputs[0].name];
  let best = null, bd = Infinity;
  for (const n of nodes) {
    if (n.position.x >= pos.x || !freeOut(n)) continue;
    const d = Math.hypot(pos.x - n.position.x, pos.y - n.position.y);
    if (d <= 600 && d < bd) { bd = d; best = n; }
  }
  return best ? [best.id, freeOut(best)] : null;
}

// 실행 기록의 값(잘린 JSON 글) → 보기 좋게: 객체 배열 = 표, 나머지 = 들여쓴 JSON
const parse = (s) => { if (s === undefined || s === null) return { none: true }; try { return { v: JSON.parse(s) }; } catch { return { raw: String(s) }; } };
const sampleOf = (s, k) => { if (!s || s.status === 'skipped' || s[k] === undefined || (k === 'in' && s[k] === 'null')) return undefined; const p = parse(s[k]); return 'v' in p ? p.v : undefined; };
function DataView({ raw, empty }) {
  const p = parse(raw);
  if (p.none || raw === 'null') return <div className="aw-muted fe-nodata">{empty}</div>;
  const text = p.raw ?? JSON.stringify(p.v, null, 2);
  const rows = Array.isArray(p.v) && p.v.length && p.v.every((x) => x && typeof x === 'object' && !Array.isArray(x)) ? p.v : null;
  const cols = rows ? [...new Set(rows.flatMap((r) => Object.keys(r)))].slice(0, 8) : [];
  const cell = (x) => { const s = x === undefined ? '' : typeof x === 'object' ? JSON.stringify(x) : String(x); return s.length > 60 ? s.slice(0, 60) + '…' : s; };
  return (
    <div className="fe-data">
      <div className="fe-data-h"><span className="aw-muted">{rows ? `${rows.length}줄` : Array.isArray(p.v) ? `${p.v.length}개` : p.raw ? '글 (잘림)' : typeof p.v}</span>
        <button className="nf-link" data-copy onClick={() => navigator.clipboard?.writeText(text).catch(() => {})}><IconCopy size={11} />복사</button></div>
      {rows ? (
        <div className="fe-table"><table><thead><tr>{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>{rows.slice(0, 20).map((r, i) => <tr key={i}>{cols.map((c) => <td key={c}>{cell(r[c])}</td>)}</tr>)}</tbody></table>
          {rows.length > 20 && <div className="aw-muted">… {rows.length - 20}줄 더</div>}</div>
      ) : <pre className="fe-pre">{text.length > 4000 ? text.slice(0, 4000) + '\n…' : text}</pre>}
    </div>
  );
}

// 값 칸(ValueField)이 쓸 값 출처: '$' = 이 노드가 받은 값, 앞 노드 id = 그 노드의 마지막 출력 (화살표를 거슬러 닿는 노드만)
function sourcesFor(nodeId, nodes, edges, runs) {
  const node = nodes.find((n) => n.id === nodeId)?.data.node; if (!node) return {};
  const anc = [], seen = new Set([nodeId]), todo = [nodeId];
  while (todo.length) { const id = todo.pop(); for (const e of edges) if (e.target === id && !seen.has(e.source)) { seen.add(e.source); anc.push(e.source); todo.push(e.source); } }
  const out = { $: { label: '받은 것', sample: sampleOf(runOf(runs, node), 'in') } };
  const list = anc.map((id) => nodes.find((n) => n.id === id)?.data.node).filter(Boolean);
  const count = {}; for (const n of list) count[n.type] = (count[n.type] || 0) + 1;
  for (const n of list) out[n.id] = { type: n.type, label: count[n.type] > 1 ? `${uiOf(n.type).label} ${n.id}` : uiOf(n.type).label, sample: sampleOf(runOf(runs, n), 'out') };
  return out;
}

// 고른 노드 패널 (보드): 설정(양식 · 고급) / 들어온 데이터 / 나간 데이터
function NodePanel({ node, label, ports, run, setConfig, formCtx, validateNode, sources, tab, setTab }) {
  const [json, setJson] = useState(false);
  const [text, setText] = useState('');
  const [jerr, setJerr] = useState('');
  useEffect(() => { if (json) { setText(JSON.stringify(node.config || {}, null, 2)); setJerr(''); } }, [json]); // eslint-disable-line react-hooks/exhaustive-deps
  if (node.type === 'block') return <div className="aw-muted">칸 {node.tile}<br />입력: {ports.inputs.map((p) => p.name).join(', ') || '없음'}<br />출력: {ports.outputs.map((p) => p.name).join(', ') || '없음'}</div>;
  const reason = validateNode?.(node);
  const apply = () => {
    let v; try { v = text.trim() ? JSON.parse(text) : {}; } catch { return setJerr('형식이 맞지 않아요'); }
    if (!v || typeof v !== 'object' || Array.isArray(v)) return setJerr('설정 형식이 맞지 않아요');
    setConfig(v); setJerr('');
  };
  const toForm = () => { // 적용 안 한 고침이 있으면 물어봄
    let same = false; try { same = JSON.stringify(JSON.parse(text || '{}')) === JSON.stringify(node.config || {}); } catch { /* 깨진 글 = 다름 */ }
    if (!same && !window.confirm('적용하지 않은 고침이 있어요. 버리고 양식으로 갈까요?')) return;
    setJson(false);
  };
  return <>
    <div className="fe-tabs" role="tablist">
      {[['set', '설정'], ['in', '들어온 데이터'], ['out', '나간 데이터']].map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={`fe-tab ${tab === k ? 'on' : ''}`} data-ptab={k} onClick={() => setTab(k)}>{l}</button>)}
    </div>
    {tab === 'set' && <>
      {!json ? <NodeForm node={node} cfg={node.config} set={setConfig} ctx={formCtx} sources={sources} own={sampleOf(run, 'out')} />
        : <><textarea className="fe-text" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} /><button className="aw-btn fe-apply" onClick={apply}>적용</button>{jerr && <div className="nf-err">{jerr}</div>}</>}
      {reason && <div className="nf-err" data-node-err>{reason.replace(/^\S+ 노드 \S+: /, '')}</div>}
      <button className="nf-link fe-json" data-json onClick={() => (json ? toForm() : setJson(true))}>{json ? '양식으로' : '고급 편집'}</button>
    </>}
    {tab !== 'set' && (!run ? <div className="fe-ndv-empty fe-nodata" data-nodata title="아직 실행 안 함 · 실행하면 여기에 보임">{tab === 'in' ? <IconInto size={24} /> : <IconOutOf size={24} />}</div>
      : run.status === 'skipped' ? <div className="fe-ndv-empty fe-nodata" data-nodata title="마지막 실행에서 여기까지 오지 않음 (조건이 다른 쪽 · 앞 단계 실패)"><span>건너뜀</span></div>
      : <>
        <div className="aw-muted fe-runmeta"><span className={`wf-st ${run.status}`}>{RUN_LABEL[run.status]}</span>{run.ms !== undefined && ` · ${run.ms}ms`}{run.port && ` · ${PORT_WORD[run.port] || run.port} 쪽으로`}</div>
        {tab === 'out' && run.error && <div className="nf-err">{run.error}</div>}
        <DataView raw={tab === 'in' ? run.in : run.out} empty={tab === 'in' ? '없음' : '없음'} />
      </>)}
  </>;
}

// 받은 것·내놓은 것 표: 객체 배열 = 칸 표, 그 밖 = 이름/값 줄 (안쪽은 들여씀)
// drag(받은 것 칸): 줄·칸을 끌어 값 칸(ValueField)에 놓으면 그 값의 참조 칩. 엔진 문법으로 못 쓰는 이름(joinPath null)은 끌 수 없음
const short = (x) => { const s = typeof x === 'string' ? x : JSON.stringify(x); return s.length > 120 ? s.slice(0, 120) + '…' : s; };
function kvRows(v, depth = 0, out = [], path = '$') {
  for (const [k, x] of Array.isArray(v) ? v.map((y, i) => [i, y]) : Object.entries(v)) {
    if (out.length >= 300) break;
    const nest = x && typeof x === 'object', p = path && joinPath(path, k);
    out.push({ k: String(k), depth, v: nest ? (Array.isArray(x) ? `${x.length}개` : '') : x, nest, path: p });
    if (nest && depth < 6) kvRows(x, depth + 1, out, p);
  }
  return out;
}
const dragProps = (on, path) => (on && path ? { draggable: true, 'data-drag-path': path, title: refRaw('$', path) || undefined, onDragStart: (e) => {
  e.dataTransfer.setData(DRAG_MIME, makeDragData({ node: '$', path }));
  e.dataTransfer.setData('text/plain', refRaw('$', path) || '');
  e.dataTransfer.effectAllowed = 'copy';
} } : {});
function IoTable({ v, drag }) {
  if (v === null || typeof v !== 'object') return <div className="fe-kv"><div className={`fe-kv-r one ${drag ? 'drag' : ''}`} {...dragProps(drag, '$')}><span className="fe-kv-v">{v === null ? 'null' : short(v)}</span></div></div>;
  const flat = Array.isArray(v) && v.length && v.every((x) => x && typeof x === 'object' && !Array.isArray(x));
  if (flat) {
    const cols = [...new Set(v.flatMap((r) => Object.keys(r)))].slice(0, 12);
    const full = (x) => (x === undefined ? '' : typeof x === 'object' ? JSON.stringify(x) : String(x));
    return <div className={`fe-table fe-ndv-table ${drag ? 'drag' : ''}`}><table><thead><tr><th className="fe-num">#</th>{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
      <tbody>{v.slice(0, 100).map((r, i) => { const rp = joinPath('$', i); return <tr key={i}><td className="fe-num" {...dragProps(drag, rp)}>{i + 1}</td>{cols.map((c) => {
        const cp = joinPath(rp, c); return <td key={c} title={full(r[c])} {...dragProps(drag && r[c] !== undefined, cp)}>{r[c] === undefined ? '' : short(r[c])}</td>; })}</tr>; })}</tbody></table></div>;
  }
  const rows = kvRows(v);
  return <div className="fe-kv">{rows.map((r, i) => <div key={i} className={`fe-kv-r ${r.nest ? 'nest' : ''} ${drag && r.path ? 'drag' : ''}`} style={{ paddingLeft: 10 + r.depth * 16 }} {...dragProps(drag, r.path)}><span className="fe-kv-k">{r.k}</span><span className="fe-kv-v">{r.nest ? r.v : r.v === null ? 'null' : short(r.v)}</span></div>)}</div>;
}

// 노드 창의 받은 것 / 내놓은 것 칸
function IoCol({ kind, run, names = [], isStart }) {
  const [raw, setRaw] = useState(false);
  const Ic = kind === 'in' ? IconInto : IconOutOf;
  const val = run && run.status !== 'skipped' ? (kind === 'in' ? run.in : run.out) : undefined;
  const p = val === undefined || (kind === 'in' && val === 'null') ? null : parse(val);
  const err = kind === 'out' && run?.status === 'error';
  const text = p ? p.raw ?? JSON.stringify(p.v, null, 2) : '';
  const cutAt = run?.[kind === 'in' ? 'inCut' : 'outCut']; // 미리보기가 잘림: '보인 줄/전체 줄' 또는 'text'
  const count = cutAt && cutAt !== 'text' ? `${cutAt.split('/')[0]}/${cutAt.split('/')[1]}개` : cutAt ? '일부' : p && 'v' in p && Array.isArray(p.v) ? `${p.v.length}개` : '';
  return (
    <section className="fe-ndv-col fe-ndv-io" data-col={kind}>
      <div className="fe-ndv-ch">
        <Ic size={14} /><span>{kind === 'in' ? '받은 것' : '내놓은 것'}</span>
        {(p || err) && hhmm(run.at) && <span className="fe-ndv-when" data-when>마지막 실행 · {hhmm(run.at)}</span>}
        {kind === 'out' && run && RUN_LABEL[run.status] && run.status !== 'skipped' && <span className={`wf-st ${run.status}`} title={run.ms !== undefined ? `${run.ms}ms` : ''}>{RUN_LABEL[run.status]}</span>}
        {count && <span className="fe-ndv-count" data-count title={cutAt ? '앞부분만 보임 (복사도 보이는 만큼)' : undefined}>{count}</span>}
        {p && <span className="fe-ndv-tools">
          {'v' in p && <span className="fe-seg" role="group" aria-label="보기"><button className={!raw ? 'on' : ''} data-view="table" title="표로 보기" onClick={() => setRaw(false)}>표</button><button className={raw ? 'on' : ''} data-view="raw" title="원본 보기" onClick={() => setRaw(true)}>원본</button></span>}
          <button className="fe-ndv-ib" data-copy title={cutAt ? '보이는 만큼 복사' : '복사'} onClick={() => navigator.clipboard?.writeText(text).catch(() => {})}><IconCopy size={13} /></button>
        </span>}
      </div>
      <div className="fe-ndv-cb">
        {err && <>
          <div className="fe-ndv-err" data-err-line>{plainError(run.error)}</div>
          <details className="fe-ndv-more"><summary>자세히</summary><pre className="fe-pre">{run.error}</pre></details>
        </>}
        {p ? (raw || !('v' in p) ? <pre className="fe-pre fe-ndv-raw">{text.length > 20000 ? text.slice(0, 20000) + '\n…' : text}</pre> : kind === 'out' && isCommandOut(p.v) ? <CommandOut v={p.v} /> : <IoTable v={p.v} drag={kind === 'in'} />)
          : !err && (names.length && !(kind === 'in' && isStart)
            ? <div className="fe-ndv-names" data-empty-names title={kind === 'in' ? '받을 칸' : '내놓을 칸'}>{names.map((k) => <span key={k}>{k}</span>)}</div>
            : <div className="fe-ndv-empty" data-empty title={kind === 'in' && isStart ? '시작 단계는 받는 값이 없음' : run?.status === 'skipped' ? '마지막 실행에서 여기까지 오지 않음' : '아직 실행 안 함'}><Ic size={28} /></div>)}
      </div>
    </section>
  );
}

// 큰 노드 창 (n8n의 노드 화면 배치를 참고, 코드는 안 씀): 받은 것 · 하는 일(설정 양식) · 내놓은 것. 닫기 = X · Esc · 바깥 누르기
function NodeDetail({ node, label, run, names, busy, onRun, onCancel, onClose, setConfig, formCtx, validateNode, sources, onBlock }) {
  const [json, setJson] = useState(false);
  const [text, setText] = useState('');
  const [jerr, setJerr] = useState('');
  const [warned, setWarned] = useState(false);
  useEffect(() => { if (json) { setText(JSON.stringify(node.config || {}, null, 2)); setJerr(''); } }, [json]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = () => { if (!json) return false; try { return JSON.stringify(JSON.parse(text || '{}')) !== JSON.stringify(node.config || {}); } catch { return true; } };
  // 닫기: 적용 안 한 고급 편집이 있으면 한 번 막고 알림, 한 번 더 누르면 닫힘
  const [block, setBlock] = useState(''); // 양식이 알린 막을 이유 (칸 정리의 빈·겹친 이름)
  useEffect(() => { onBlock?.(block); }, [block]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onBlock?.(''), []); // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => {
    const why = dirty() ? '적용 안 한 고침 있음' : block;
    if (why && !warned) { setWarned(true); setJerr(`${why} · 한 번 더 누르면 닫힘`); return; }
    onClose();
  };
  const closeRef = useRef(close); closeRef.current = close;
  // Esc: 입력 칸에 있으면 그 칸만 벗어남(고친 값 유지), 아니면 닫기
  useEffect(() => {
    const k = (e) => {
      if (e.key !== 'Escape' || e.isComposing) return;
      const a = document.activeElement;
      if (a && a.closest?.('.fe-ndv') && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) { a.blur(); return; }
      closeRef.current();
    };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, []);
  const reason = validateNode?.(node);
  const apply = () => {
    let v; try { v = text.trim() ? JSON.parse(text) : {}; } catch { return setJerr('형식이 맞지 않아요'); }
    if (!v || typeof v !== 'object' || Array.isArray(v)) return setJerr('설정 형식이 맞지 않아요');
    setConfig(v); setJerr(''); setWarned(false);
  };
  const Ic = iconOf(node);
  return (
    <div className="fe-ndv-back" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className={`fe-ndv fe-${cls(node.type)}`} role="dialog" aria-label={label} data-ndv={node.id}>
        <div className="fe-ndv-h">
          <span className="fe-ic"><Ic size={16} /></span><b title={node.id}>{label}</b>
          {busy ? <button className="aw-btn fe-ndv-run" data-step-cancel title="실행 멈추기" onClick={onCancel}><IconStop size={12} />중지</button>
            : <button className="aw-btn pri fe-ndv-run" data-run-step title="앞 단계부터 이 단계까지 실행 (기록에는 안 남음)" onClick={onRun}><IconPlay size={12} />이 단계만 실행</button>}
          <button className="fe-ndv-ib fe-ndv-x" data-ndv-close title="닫기 (Esc)" onClick={close}><IconX size={16} /></button>
        </div>
        <div className="fe-ndv-cols">
          <IoCol kind="in" run={run} names={names.in} isStart={node.type.startsWith('trigger.')} />
          <section className="fe-ndv-col fe-ndv-set" data-col="set">
            <div className="fe-ndv-ch"><IconGear size={14} /><span>하는 일</span>
              <span className="fe-ndv-tools"><button className={`fe-ndv-ib ${json ? 'on' : ''}`} data-json aria-pressed={json} title={json ? '양식으로' : '고급 편집'} onClick={() => { if (json && dirty() && !warned) { setWarned(true); return setJerr('적용 안 한 고침 있음 · 한 번 더 누르면 양식으로'); } setWarned(false); setJson(!json); }}><IconCode size={14} /></button></span></div>
            <div className="fe-ndv-cb">
              {!json ? <NodeForm node={node} cfg={node.config} set={setConfig} ctx={formCtx} sources={sources} own={sampleOf(run, 'out')} setBlock={(b) => { setBlock(b); if (!b) { setWarned(false); setJerr(''); } }} />
                : <textarea className="fe-text" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />}
              {json && <button className="aw-btn fe-apply" onClick={apply}>적용</button>}
              {jerr && <div className="nf-err" data-close-guard>{jerr}</div>}
              {reason && <div className="nf-err" data-node-err>{reason.replace(/^\S+ 노드 \S+: /, '')}</div>}
            </div>
          </section>
          <IoCol kind="out" run={run} names={names.out} />
        </div>
      </div>
    </div>
  );
}

function Zoom() {
  const rf = useReactFlow();
  return (
    <Panel position="bottom-left" className="fe-zoom">
      <button data-zoom="in" title="확대" onClick={() => rf.zoomIn()}><IconPlus size={13} /></button>
      <button data-zoom="out" title="축소" onClick={() => rf.zoomOut()}><IconMinus size={13} /></button>
      <button data-zoom="fit" title="전체 보기" onClick={() => rf.fitView({ padding: 0.15, maxZoom: 1.15, minZoom: 0.6 })}><IconFit size={13} /></button>
    </Panel>
  );
}


function Editor({ id, title, flow, tiles = [], portsOf, palette, paletteLabel, typeLabel: labels, onSave, onDraft, sayPlaceholder, sayLabel = '말로 연결하기', onClose, flash, renderHead, footer, hideBody, aside,
  lastRun, liveRun, clearKey, formCtx, validateNode, onRunStep, onCancelStep, readOnly = false, apiRef, pickerExclude }) {
  const rf = useReactFlow();
  const typeLabel = useCallback((n) => (labels ? labels(n) : uiOf(n.type).label), [labels]);
  const init = useMemo(() => toRf(withTiles(flow, tiles), portsOf, typeLabel), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [nodes, setNodes, onNodesChange] = useNodesState(init.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(init.edges);
  const [sel, setSel] = useState(null); // { kind:'node'|'edge', id }
  const [tab, setTab] = useState('set');
  const [text, setText] = useState(''); // 화살표 map
  const [msg, setMsg] = useState(null); // { ok, text }
  const [saved, setSaved] = useState(false); // 저장 버튼 옆 잠깐 체크 (Workflow)
  const [said, setSaid] = useState('');
  const [busy, setBusy] = useState(false);
  const [picker, setPicker] = useState(null); // { anchor:{x,y} 창 기준, key, from:[노드, 출력]|null, at:{x,y}|null 놓을 점(창), src: 자동 연결할 노드 id|null, center: 캔버스 가운데에 }
  const [stepRuns, setStepRuns] = useState({}); // '이 단계만 실행' 결과 (기록에 안 남음, 새 전체 실행이 오면 지움)
  const [stepBusy, setStepBusy] = useState(false);
  const lastKey = JSON.stringify(lastRun || {});
  useEffect(() => setStepRuns({}), [lastKey, clearKey]);
  const runs = useMemo(() => ({ ...(lastRun || {}), ...(liveRun || {}), ...stepRuns }), [lastRun, liveRun, stepRuns]); // liveRun = 단계 실행 중 노드 상태 (lastKey에 안 넣음: 넣으면 단계 결과가 지워짐)
  const savedKey = useRef(flowKey(flow));
  const blockRef = useRef(''); // 노드 창 양식이 막은 이유 (고칠 때까지 저장 안 함)
  const saveRef = useRef(null); // apiRef.save: 바깥(승인 등)에서 지금 편집을 저장 → true/false
  if (apiRef) apiRef.current = { isDirty: () => !!blockRef.current || flowKey(fromRf(nodes, edges)) !== savedKey.current, getFlow: () => fromRf(nodes, edges), save: () => saveRef.current?.() };

  const onConnect = useCallback((c) => setEdges((es) => addEdge({ ...c, id: `e-${Date.now().toString(36)}-${c.source}.${c.sourceHandle}-${c.target}.${c.targetHandle}`, markerEnd: arrow, data: {} }, es)), [setEdges]);
  const pick = (kind, nid) => {
    if (readOnly) return;
    setSel({ kind, id: nid }); setPicker(null);
    if (kind === 'edge') { const e = edges.find((x) => x.id === nid); setText(e?.data?.map !== undefined ? JSON.stringify(e.data.map, null, 2) : ''); }
  };
  const setConfig = (nid, config) => {
    setNodes((ns) => ns.map((n) => (n.id !== nid ? n : { ...n, data: rfData({ ...n.data.node, config }, portsOf, typeLabel) })));
    // 설정이 바뀌면 그 노드의 단계 실행 결과(내놓은 것)는 옛것 → 받은 것만 남김 (미리 보기·값 칸이 계속 씀). 내놓은 것은 마지막 전체 실행 것이 있으면 그것
    setStepRuns((x) => { const s = x[nid]; if (!s) return x; return { ...x, [nid]: { ...(lastRun?.[nid] || { status: 'stale', type: s.type, at: s.at }), in: s.in, inCut: s.inCut } }; });
  };
  const applyEdge = () => {
    let v; try { v = text.trim() ? JSON.parse(text) : undefined; } catch { return setMsg({ ok: false, text: '형식이 맞지 않아요' }); }
    setEdges((es) => es.map((e) => (e.id === sel.id ? { ...e, data: { ...e.data, map: v }, label: v !== undefined ? '고침' : undefined, className: v !== undefined ? 'fe-mapped' : '' } : e)));
    setMsg(null);
  };

  // ---------- 단계 넣기 (피커) ----------
  const canvasRef = useRef(null);
  const lastSel = useRef(null), dblSrc = useRef(null), closedAt = useRef({ key: '', t: 0 });
  useEffect(() => { const s = nodes.find((n) => n.selected); if (s) lastSel.current = s.id; }, [nodes]);
  const closePicker = useCallback(() => setPicker((p) => { if (p) closedAt.current = { key: p.key, t: Date.now() }; return null; }), []);
  const open = (p) => {
    if (readOnly) return;
    if (picker?.key === p.key || (closedAt.current.key === p.key && Date.now() - closedAt.current.t < 400)) { setPicker(null); closedAt.current = { key: '', t: 0 }; return; } // 같은 '+' 다시 누름 = 닫기
    setPicker(p);
  };
  const openPlus = (e, from) => { const r = e.currentTarget.getBoundingClientRect(); open({ key: from.join('.'), anchor: { x: r.right + 6, y: r.top - 10 }, from }); };
  const openTop = (e) => { const r = e.currentTarget.getBoundingClientRect(); open({ key: 'top', anchor: { x: r.right - 280, y: r.bottom + 6 }, src: lastSel.current }); };
  const openAt = (x, y, src) => open({ key: `at:${x},${y}`, anchor: { x, y }, at: { x, y }, src });
  const openTab = () => {
    const s = lastSel.current && nodes.some((n) => n.id === lastSel.current && n.selected) ? lastSel.current : null;
    const r = s && canvasRef.current?.querySelector(`[data-node="${s}"]`)?.getBoundingClientRect(), b = canvasRef.current.getBoundingClientRect();
    open(r ? { key: 'tab', anchor: { x: r.right + 30, y: r.top }, src: s } : { key: 'tab', anchor: { x: b.left + b.width / 2 - 140, y: b.top + b.height / 3 }, center: true });
  };
  const openEmpty = (e) => { const r = e.currentTarget.getBoundingClientRect(); open({ key: 'empty', anchor: { x: r.left + r.width / 2 - 140, y: r.bottom + 8 }, center: true }); };
  useEffect(() => { if (hideBody) setPicker(null); }, [hideBody]);
  const stage = nodes.some((n) => uiOf(n.data.node.type).category === 'start') ? 'next' : 'start';
  const used = useMemo(() => new Set(edges.map((e) => `${e.source}.${e.sourceHandle}`)), [edges]);

  const addNode = (item, p = {}) => {
    const type = item.type, base = type.split('.').pop();
    let i = 1; while (nodes.some((n) => n.id === `${base}${i}`) || lastRun?.[`${base}${i}`]) i++; // 실행 기록에 남은 id도 피함
    const node = { id: `${base}${i}`, type, config: item.preset ? JSON.parse(JSON.stringify(item.preset)) : JSON.parse(JSON.stringify(palette[type] || {})) };
    const free = (q) => !nodes.some((n) => Math.abs(n.position.x - q.x) < 200 && Math.abs(n.position.y - q.y) < 70);
    const centerPos = () => { const b = canvasRef.current?.getBoundingClientRect(); const f = b ? rf.screenToFlowPosition({ x: b.left + b.width / 2, y: b.top + b.height / 2 }) : { x: 165, y: 150 }; return { x: f.x - NODE_W / 2, y: f.y - NODE_H / 2 }; };
    let pos, exact = false;
    if (p.from) { // 그 출력 오른쪽에 (조건 '아님' 쪽은 아래로)
      const src = nodes.find((n) => n.id === p.from[0]), outs = src.data.ports.outputs, k = Math.max(0, outs.findIndex((o) => o.name === p.from[1]));
      pos = { x: src.position.x + 270, y: src.position.y + (outs.length > 1 ? (k - (outs.length - 1) / 2) * 110 : 0) };
    } else if (p.at) { const f = rf.screenToFlowPosition(p.at); pos = { x: f.x - NODE_W / 2, y: f.y - NODE_H / 2 }; exact = true; }
    else if (p.src && nodes.some((n) => n.id === p.src)) { const s = nodes.find((n) => n.id === p.src); pos = { x: s.position.x + 270, y: s.position.y }; }
    else if (!nodes.length || p.center) pos = centerPos();
    else { const right = nodes.reduce((m, x) => (x.position.x > m.x ? x.position : m), { x: -270, y: 40 }); pos = { x: right.x + 270, y: right.y }; }
    if (!exact) while (!free(pos)) pos = { ...pos, y: pos.y + 90 };
    pos = { x: Math.round(pos.x), y: Math.round(pos.y) };
    const inPort = (portsOf(node)?.inputs || [])[0]?.name;
    const from = p.from || (inPort && uiOf(type).category !== 'start' ? pickSource(nodes, used, p.src, pos) : null);
    setNodes((ns) => [...ns.map((n) => ({ ...n, selected: false })), { id: node.id, type: 'acora', position: pos, selected: true, data: rfData(node, portsOf, typeLabel) }]);
    if (from && inPort) onConnect({ source: from[0], sourceHandle: from[1], target: node.id, targetHandle: inPort });
    setPicker(null); setSel({ kind: 'node', id: node.id }); setTab('set');
  };
  // 오른쪽 메뉴: 노드 = 복제·삭제, 화살표 = 삭제, 빈 곳 = 피커 (canvasControls.jsx)
  const cv = useCanvasMenu(rf, readOnly);
  useShiftWheel(canvasRef, rf, hideBody);
  const canDup = (nid) => { const t = nodes.find((n) => n.id === nid)?.data.node.type; return !!t && t in palette; }; // 넣을 수 있는 종류만 (보드 블록 칸 빼고)
  const dup = (ids) => {
    const taken = new Set([...nodes.map((n) => n.id), ...Object.keys(lastRun || {})]), copies = [];
    for (const n of nodes) {
      if (!ids.includes(n.id) || !canDup(n.id)) continue;
      const base = n.data.node.type.split('.').pop(); let i = 1; while (taken.has(`${base}${i}`)) i++;
      const id = `${base}${i}`; taken.add(id);
      copies.push({ id, type: 'acora', position: { x: n.position.x + 40, y: n.position.y + 40 }, selected: true, data: rfData({ ...JSON.parse(JSON.stringify(n.data.node)), id }, portsOf, typeLabel) });
    }
    setNodes((ns) => [...ns.map((n) => (n.selected ? { ...n, selected: false } : n)), ...copies]);
  };
  // 빈 바탕 누름: 네모 고르기를 켜면 React Flow의 onPaneClick엔 누른 횟수가 없음 → 바탕의 진짜 click으로 셈
  const onPaneClick = (e) => {
    if (!e.target.classList?.contains('react-flow__pane')) return;
    if (readOnly || e.detail > 2) return; // 세 번째 누름은 무시 (열린 피커 유지)
    if (e.detail === 2) { if (types.length) openAt(e.clientX, e.clientY, dblSrc.current); return; } // 빈 바탕 더블클릭 = 그 자리에 단계 넣기
    dblSrc.current = lastSel.current; lastSel.current = null; setSel(null); closePicker();
  };
  // 단축키 (11-25, 노드 하나 골랐을 때): Ctrl+→ = 오른쪽에 이어진 새 단계 (같은 종류, 시작 단계면 고르기 창) · Ctrl+↓ = 아래에 복제 + 같은 앞·뒤 화살표 (병렬 갈래)
  const onCanvasArrow = (e) => {
    if (readOnly || !(e.ctrlKey || e.metaKey) || e.altKey || (e.key !== 'ArrowRight' && e.key !== 'ArrowDown')) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return; // 글 칸에서는 보통 Ctrl+화살표 (낱말 이동)
    const sel = nodes.filter((n) => n.selected); if (sel.length !== 1) return;
    const s = sel[0], t = s.data.node.type;
    e.preventDefault(); e.stopPropagation(); // React Flow의 화살표 노드 옮기기 막음 (잡는 단계에서)
    if (e.key === 'ArrowRight') {
      const outs = s.data.ports.outputs || [], port = (outs.find((o) => !used.has(`${s.id}.${o.name}`)) || outs[0])?.name; if (!port) return;
      if (canDup(s.id) && uiOf(t).category !== 'start') { addNode({ type: t }, { from: [s.id, port] }); return; }
      const r = canvasRef.current?.querySelector(`[data-node="${CSS.escape(s.id)}"]`)?.getBoundingClientRect(); if (!r || !types.length) return;
      open({ key: `${s.id}.${port}`, anchor: { x: r.right + 30, y: r.top }, from: [s.id, port] }); return;
    }
    if (!canDup(s.id)) return;
    const taken = new Set([...nodes.map((n) => n.id), ...Object.keys(lastRun || {})]), base = t.split('.').pop();
    let i = 1; while (taken.has(`${base}${i}`)) i++;
    const id = `${base}${i}`, h = s.measured?.height || NODE_H;
    let pos = { x: s.position.x, y: s.position.y + h + 40 };
    while (nodes.some((n) => Math.abs(n.position.x - pos.x) < 200 && Math.abs(n.position.y - pos.y) < 50)) pos = { ...pos, y: pos.y + 40 };
    setNodes((ns) => [...ns.map((n) => (n.selected ? { ...n, selected: false } : n)), { id, type: 'acora', position: pos, selected: true, data: rfData({ ...JSON.parse(JSON.stringify(s.data.node)), id }, portsOf, typeLabel) }]);
    const k = Date.now().toString(36);
    setEdges((es) => [...es,
      ...es.filter((x) => x.target === s.id).map((x, j) => ({ ...x, id: `e-${k}i${j}-${x.source}.${x.sourceHandle}-${id}.${x.targetHandle}`, target: id, selected: false })),
      ...es.filter((x) => x.source === s.id).map((x, j) => ({ ...x, id: `e-${k}o${j}-${id}.${x.sourceHandle}-${x.target}.${x.targetHandle}`, source: id, selected: false }))]);
    setSel({ kind: 'node', id });
  };
  const onCanvasKey = (e) => {
    if (e.key !== 'Tab' || e.shiftKey || readOnly || picker || !Object.keys(palette).length) return;
    if (/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(e.target.tagName) || e.target.isContentEditable || e.target.closest?.('.react-flow__node, .react-flow__edge')) return; // 노드·화살표에 초점 = 보통 Tab 이동
    e.preventDefault(); openTab();
  };

  const save = async () => {
    if (blockRef.current) { setMsg({ ok: false, text: `저장 안 됨: ${blockRef.current}` }); return false; }
    setBusy(true); setMsg(null);
    let ok = false;
    try {
      const f = fromRf(nodes, edges);
      await onSave(f); savedKey.current = flowKey(f); ok = true;
      if (renderHead) { setSaved(true); setTimeout(() => setSaved(false), 1800); } else setMsg({ ok: true, text: '저장했어요' });
      flash?.('저장했어요');
    } catch (e) { setMsg({ ok: false, text: `저장 안 됨: ${e.reason || e.message}` }); }
    setBusy(false);
    return ok;
  };
  saveRef.current = save;
  const runStep = async (nid) => {
    const node = nodes.find((n) => n.id === nid)?.data.node; if (!node || stepBusy) return;
    // 트리거로 이어지지 않으면 앞 실행의 입력을 다시 씀. 미리보기가 잘렸으면 안 보냄 → 서버가 저장해 둔 원본 입력을 씀
    const prev = runOf(runs, node), pin = prev?.in && prev.in !== 'null' && !prev.inCut ? parse(prev.in) : null;
    setStepBusy(true);
    try {
      const r = await onRunStep(fromRf(nodes, edges), nid, pin && 'v' in pin ? pin.v : undefined);
      if (r.status === 'cancelled') { setStepBusy(false); return; } // 멈춤: 결과 안 바꿈
      const at = new Date().toISOString(), m = {}; for (const st of r.steps || []) m[st.node] = { at, ...st };
      if (!m[nid]) m[nid] = { status: 'skipped', type: node.type };
      setStepRuns((x) => ({ ...x, ...m }));
    } catch (e) { setStepRuns((x) => ({ ...x, [nid]: { status: 'error', type: node.type, at: new Date().toISOString(), error: e.reason ? `${e.message}: ${e.reason}` : e.message } })); }
    setStepBusy(false);
  };
  const talk = async () => {
    const s = said.trim(); if (!s) return;
    setBusy(true); setMsg({ ok: true, text: 'AI가 연결도를 짜는 중… (10~40초)' });
    try {
      const d = await onDraft(s);
      const r = toRf(withTiles(d.flow, tiles), portsOf, typeLabel);
      setNodes(r.nodes); setEdges(r.edges); setSel(null);
      setMsg({ ok: true, text: '초안을 만들었어요. 확인 후 저장하세요' });
    } catch (e) { setMsg({ ok: false, text: `AI 초안 실패: ${e.reason || e.message}` }); }
    setBusy(false);
  };

  // 처음 보기: 배율 0.85 이상으로 다 들어가면 전체 보기, 아니면 배율 1.0으로 첫 시작 노드를 왼쪽 가운데에 (나머지는 끌어서 봄)
  // 읽기 전용(실행 기록): 글자가 읽히는 배율(0.65) 아래로는 줄이지 않음 → 다 안 들어가면 시작 노드를 왼쪽에 두고 끌어서 봄. 칸 크기가 바뀌면 다시 맞춤
  const initView = (inst) => {
    const ns = inst.getNodes(); if (!ns.length) return inst.setViewport({ x: 0, y: 0, zoom: 1 });
    const box = canvasRef.current?.getBoundingClientRect() || { width: 900, height: 600 };
    if (!box.width || !box.height) return undefined;
    const xs = ns.map((n) => n.position.x), ys = ns.map((n) => n.position.y);
    const bw = Math.max(...xs) - Math.min(...xs) + 210 + 120, bh = Math.max(...ys) - Math.min(...ys) + 70 + 80; // 노드 폭·높이 + 여백 (출력 라벨·+)
    const least = readOnly ? 0.65 : 0.85;
    if (Math.min(box.width / bw, box.height / bh) >= least) return inst.fitView({ padding: readOnly ? 0.08 : 0.15, maxZoom: 1, minZoom: least });
    const t = ns.find((n) => String(n.data.node.type).startsWith('trigger.')) || ns.reduce((a, b) => (b.position.x < a.position.x ? b : a));
    const z = readOnly ? least : 1;
    inst.setViewport({ x: 40 - t.position.x * z, y: box.height / 2 - 30 * z - t.position.y * z, zoom: z });
  };
  const initRef = useRef(initView); initRef.current = initView;
  useEffect(() => {
    if (!readOnly || !canvasRef.current || typeof ResizeObserver === 'undefined') return undefined;
    let raf = 0, last = '';
    const ro = new ResizeObserver(([e]) => {
      const k = `${Math.round(e.contentRect.width)}x${Math.round(e.contentRect.height)}`; if (k === last) return; last = k;
      cancelAnimationFrame(raf); raf = requestAnimationFrame(() => initRef.current(rf));
    });
    ro.observe(canvasRef.current);
    return () => { ro.disconnect(); cancelAnimationFrame(raf); };
  }, [readOnly, hideBody]); // eslint-disable-line react-hooks/exhaustive-deps
  const closeSel = useCallback(() => setSel(null), []);
  const selRf = sel?.kind === 'node' ? nodes.find((n) => n.id === sel.id) : null;
  const selNode = selRf?.data.node;
  const selEdge = sel?.kind === 'edge' && edges.find((e) => e.id === sel.id);
  const urls = nodes.map((n) => n.data.node).filter((n) => n.type === 'fetch' && n.config?.mode === 'http').map((n) => n.config.url);
  const types = Object.keys(palette);
  const projectName = useCallback((pid) => formCtx?.projects?.find((p) => p.id === pid)?.name, [formCtx]);
  const summary = useCallback((n) => summaryText(n, { projectName }), [projectName]);
  const ctx = useMemo(() => ({ lastRun: runs, used, openPlus, summary, readOnly, canAdd: !readOnly && types.length > 0, approvalOf: formCtx?.approvalOf }), [runs, used, summary, readOnly, types.length, picker, formCtx]); // eslint-disable-line react-hooks/exhaustive-deps
  const big = !!onRunStep; // Workflow: 노드는 큰 노드 창, 화살표만 오른쪽 칸
  const sources = useMemo(() => (selNode ? sourcesFor(selNode.id, nodes, edges, runs) : {}), [selNode?.id, nodes, edges, runs]); // eslint-disable-line react-hooks/exhaustive-deps
  const names = useMemo(() => { // 큰 노드 창의 빈 칸에 흐리게 보일 칸 이름
    if (!big || !selNode) return { in: [], out: [] };
    const up = edges.filter((e) => e.target === selNode.id).map((e) => nodes.find((n) => n.id === e.source)?.data.node).filter(Boolean);
    const m = selNode.type === 'map' && selNode.config?.map;
    return { in: [...new Set(up.flatMap((n) => keysOf(sampleOf(runOf(runs, n), 'out'))))], out: m && typeof m === 'object' && !Array.isArray(m) ? Object.keys(m).slice(0, 30) : [] };
  }, [big, selNode, nodes, edges, runs]);
  const edgeName = (e) => `${typeLabel(nodes.find((n) => n.id === e.source)?.data.node || { type: e.source })} → ${typeLabel(nodes.find((n) => n.id === e.target)?.data.node || { type: e.target })}`;

  return (
    <div className={`fe ${readOnly ? 'fe-ro' : ''}`} data-flow-editor={id}>
      {readOnly ? null : renderHead ? renderHead({ save, busy, saved }) : (
        <div className="fe-bar">
          <b>{title}</b>
          {types.map((t) => <button key={t} className="aw-btn fe-add" data-add={t} onClick={() => addNode({ type: t })}><IconPlus size={11} />{paletteLabel?.[t] || uiOf(t).label}</button>)}
          {onDraft && <><input className="fe-say" placeholder={sayPlaceholder} value={said} onChange={(e) => setSaid(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && !busy && talk()} />
            <button className="aw-btn fe-talk" disabled={busy || !said.trim()} onClick={talk}>{sayLabel}</button></>}
          <button className="aw-btn pri fe-save" disabled={busy} onClick={save}>저장</button>
          {onClose && <button className="aw-btn fe-close" onClick={onClose}>닫기</button>}
        </div>
      )}
      {!hideBody && <>
        {msg && !readOnly && <div className={`fe-msg ${msg.ok ? '' : 'fe-err'}`}>{msg.text}</div>}
        <div className="fe-body">
          <div className="fe-canvas" ref={canvasRef} tabIndex={readOnly ? undefined : 0} onKeyDown={onCanvasKey} onKeyDownCapture={onCanvasArrow} onClick={onPaneClick}>
            <Ctx.Provider value={ctx}>
              <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={readOnly ? undefined : onConnect}
                nodesDraggable={!readOnly} nodesConnectable={!readOnly} elementsSelectable={!readOnly} edgesFocusable={!readOnly} nodesFocusable={!readOnly}
                onNodeClick={(_, n) => pick('node', n.id)} onNodeDoubleClick={(_, n) => { pick('node', n.id); setTab(runOf(lastRun, n.data.node) ? 'out' : 'set'); }} onEdgeClick={(_, e) => pick('edge', e.id)}
                {...canvasProps(readOnly)} {...cv.handlers} onMoveStart={cv.close}
                onPaneContextMenu={readOnly ? undefined : (e) => { e.preventDefault(); cv.close(); if (types.length) openAt(e.clientX, e.clientY, lastSel.current); }} zoomOnDoubleClick={false} connectionRadius={36}
                onInit={initView} minZoom={0.3} onNodesDelete={(ds) => sel && ds.some((d) => d.id === sel.id) && setSel(null)} onEdgesDelete={(ds) => sel && ds.some((d) => d.id === sel.id) && setSel(null)}
                deleteKeyCode={readOnly || (big && selNode) ? null : ['Delete', 'Backspace']} proOptions={{ hideAttribution: false }}>
                <Background gap={16} size={1} />
                <Zoom />
                {!readOnly && (types.length > 0 || urls.length > 0) && <Panel position="top-right" className="fe-tr">
                  {urls.length > 0 && <span className="fe-net" data-http-warn title={`인터넷 주소로 요청하는 단계\n${urls.join('\n')}`}><IconGlobe size={13} />인터넷 {urls.length}</span>}
                  {types.length > 0 && <button className="fe-plus-canvas" data-plus-canvas title="단계 넣기 (Tab)" onClick={openTop}><IconPlus size={15} /></button>}
                </Panel>}
              </ReactFlow>
            </Ctx.Provider>
            {cv.cm && <CanvasMenu at={cv.cm} items={menuItems(cv.cm.t, { dup: cv.cm.t.nodes.some(canDup) && dup, remove: cv.remove })} onClose={cv.close} />}
            {!nodes.length && !readOnly && <div className="fe-empty">
              <button className="aw-btn pri" data-empty-add title="빈 곳을 두 번 눌러도 됨" onClick={openEmpty}><IconPlus size={12} />첫 단계 넣기</button></div>}
            {picker && <NodePicker key={picker.key} stage={picker.from ? 'next' : stage} allowed={types} exclude={pickerExclude} anchor={picker.anchor} fromPlus={!!picker.from}
              onPick={(item) => addNode(item, picker)} onClose={closePicker} />}
          </div>
          {aside}
          {big && selNode && <NodeDetail key={selNode.id} node={selNode} label={typeLabel(selNode)} run={runOf(runs, selNode)} names={names} busy={stepBusy} onRun={() => runStep(selNode.id)} onCancel={() => onCancelStep?.()} onClose={closeSel}
            setConfig={(c) => setConfig(selNode.id, c)} formCtx={formCtx} validateNode={validateNode} sources={sources} onBlock={(b) => { const was = blockRef.current; blockRef.current = b; if (!b && was) setMsg((m) => (m && !m.ok && m.text === `저장 안 됨: ${was}` ? null : m)); }} />}
          {sel && !(big && selNode) && <div className="fe-side">
            <div className="fe-side-h">{selNode ? typeLabel(selNode) : selEdge ? '연결' : '도움말'}<span>{selNode ? selNode.id : ''}</span></div>
            {selNode && <NodePanel key={selNode.id} node={selNode} label={typeLabel(selNode)} ports={selRf.data.ports} run={runOf(runs, selNode)} setConfig={(c) => setConfig(selNode.id, c)}
              formCtx={formCtx} validateNode={validateNode} sources={sources} tab={tab} setTab={setTab} />}
            {selEdge && <>
              <b>{edgeName(selEdge)}</b>
              <div className="nf-l has-tip" title={EDGE_FIELDS.map.tip}>{EDGE_FIELDS.map.label}</div>
              <textarea className="fe-text" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
              <button className="aw-btn fe-apply" onClick={applyEdge}>적용</button>
            </>}
          </div>}
        </div>
      </>}
      {footer}
    </div>
  );
}

export default function FlowEditor(props) {
  return <ReactFlowProvider><Editor {...props} /></ReactFlowProvider>;
}
