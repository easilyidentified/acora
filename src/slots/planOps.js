// workflow 편집 동작 한 곳 (11-29 Track I): 캔버스(Plan.jsx)·목록 보기(ListView.jsx)가 같은 함수만 씀 → 보기마다 다른 규칙 없음
// 그림 d = { nodes, edges } (React Flow 모양 그대로: node {id, type, position, measured?, selected?, data:{node}} · edge {id, source, sourceHandle, target, ...})
// 모든 동작 = 순수 함수 (d, ...) → 새 d. 바뀐 게 없으면 같은 d를 돌려줌 (되돌리기 기록 안 함). 새로 만든 노드는 골라 둠 (selected)
// 되돌리기 기록: 초안(dkey)마다 하나 (두 보기가 같이 씀) · 글자 입력만 같은 노드면 잠깐 동안 한 번으로 묶음 (확인 깃발·항목 종류·줄 지우기는 따로) · 끌기(노드·꺾는 점)는 놓을 때 한 번 · 화살표 키 옮기기는 잠깐 사이 한 번
import { t } from '../../shared/i18n/index.mjs';
export const PORT_LABEL = { yes: t('planOps.portLabel.yes'), no: t('planOps.portLabel.no') };
const GX = 70, GY = 40, NODE = 140; // 노드 사이 띄움 (가로·세로) · 노드 상자 한 변

export const newId = () => `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
export const edgeId = (source, port, target) => `e-${source}.${port}-${target}`;
export const mkEdge = (source, port, target, extra = {}) => ({ id: edgeId(source, port, target), source, sourceHandle: port, target, targetHandle: 'in', type: 'plan', ...extra }); // 화살촉·모양 = PlanEdge (맞음·아님 글은 노드 옆에만, S2 U2)
export const isStartNode = (n) => n.data.node.kind === 'start';
const emptyNode = (id, kind) => ({ id, kind, items: [{ type: 'query', text: '' }] });
const mkNode = (node, position) => ({ id: node.id, type: 'plan', position, selected: true, data: { node } });
export const sizeOf = (n) => ({ w: n.measured?.width || NODE, h: n.measured?.height || NODE }); // 노드 상자 (Plan.jsx .pl-inode)
const byId = (d, id) => d.nodes.find((n) => n.id === id);
const unselect = (ns) => ns.map((n) => (n.selected ? { ...n, selected: false } : n));
const portOf = (e) => e.sourceHandle || 'out';
// 비어 있는 출구: 단계·시작점 = out, 갈래 = 맞음이 비었으면 맞음, 아니면 아님
export const freePort = (d, id) => (byId(d, id)?.data.node.kind !== 'branch' ? 'out' : d.edges.some((e) => e.source === id && portOf(e) === 'yes') ? 'no' : 'yes');
// 다른 노드와 겹치지 않는 자리 (새 노드 크기 NODE×NODE, 아래로 내려가며 찾음). 겹침 = 실제 크기(measured) 상자끼리 (글이 길어 키가 큰 노드 밑으로 들어가지 않게)
const freeAt = (d, p, skip) => {
  let q = p;
  for (let i = 0; i < 200; i++) {
    const hit = d.nodes.find((n) => { if (n.id === skip) return false; const { w, h } = sizeOf(n); return q.x < n.position.x + w + GX / 2 && n.position.x < q.x + NODE + GX / 2 && q.y < n.position.y + h + GY / 2 && n.position.y < q.y + NODE + GY / 2; });
    if (!hit) break;
    q = { ...q, y: hit.position.y + sizeOf(hit).h + GY };
  }
  return q;
};

// 화살표 잇기: 자기 자신·시작점으로 들어가기·같은 화살표 두 번은 안 함
export function connect(d, source, port, target, extra) {
  const t = byId(d, target);
  if (!byId(d, source) || !t || source === target || isStartNode(t) || t.type === 'memo' || byId(d, source).type === 'memo') return d; // 메모는 흐름 아님
  const id = edgeId(source, port, target);
  if (d.edges.some((e) => e.id === id || (e.source === source && portOf(e) === port && e.target === target))) return d;
  return { ...d, edges: [...d.edges, mkEdge(source, port, target, extra)] };
}
export const disconnect = (d, id) => (d.edges.some((e) => e.id === id) ? { ...d, edges: d.edges.filter((e) => e.id !== id) } : d);

// 빈 곳에 새 노드 (메뉴 [단계|갈래])
export function addNode(d, kind, position) {
  const id = newId(), n = kind === 'start' ? { ...mkNode({ id, kind, items: [] }, position), type: 'start' }
    : kind === 'memo' ? { ...mkNode({ id, kind, text: '', items: [] }, position), type: 'memo', width: 220, height: 96, zIndex: -1 } // 배경 메모 (PlanMemo.jsx)
      : mkNode(emptyNode(id, kind), position);
  return { ...d, nodes: [...unselect(d.nodes), n], edges: d.edges };
}
// 출구를 빈 곳에 놓기 = 그 자리 새 단계 + 화살표 (S2 U3, 시안 758-761: 새 단계의 입구 = 놓은 자리) · 골라 둠 (설명 창은 안 열림)
export function addLinked(d, from, port, position) { const a = addNode(d, 'step', position); return connect(a, from, port, a.nodes.at(-1).id); }
// 이어서 새 노드 (Ctrl+→ · 목록 끝 +): 그 노드의 빈 출구(port)에서 오른쪽으로
export function addAfter(d, from, kind = 'step', port = freePort(d, from)) {
  const s = byId(d, from); if (!s) return d;
  const id = newId(), { w, h } = sizeOf(s);
  const pos = freeAt(d, { x: s.position.x + w + GX, y: s.position.y + (port === 'no' ? h + GY : 0) });
  return connect({ nodes: [...unselect(d.nodes), mkNode(emptyNode(id, kind), pos)], edges: d.edges }, from, port, id);
}
// 화살표 사이에 끼우기 (캔버스 화살표 + · 목록 줄 사이 +): A→B 를 A→새→B 로. B부터 뒤 노드들은 자리가 모자라면 오른쪽으로 밂
export function insertOnEdge(d, eid, kind = 'step') {
  const e = d.edges.find((x) => x.id === eid); if (!e) return d;
  const a = byId(d, e.source), b = byId(d, e.target); if (!a || !b) return d;
  const id = newId(), aw = sizeOf(a).w, nw = NODE, back = b.position.x < a.position.x;
  let nodes = unselect(d.nodes), pos;
  if (back) pos = freeAt(d, { x: a.position.x + aw + GX, y: a.position.y + sizeOf(a).h + GY }); // 되돌아가는 화살표: 앞 노드 오른쪽 아래
  else {
    pos = { x: a.position.x + aw + GX, y: b.position.y };
    const need = pos.x + nw + GX - b.position.x;
    if (need > 0) { // B와 B에서 앞으로 닿는 노드(B보다 오른쪽)를 밂
      const reach = new Set([b.id]), st = [b.id];
      while (st.length) { const x = st.pop(); for (const y of d.edges) if (y.source === x && !reach.has(y.target)) { const t = byId(d, y.target); if (t && t.position.x >= b.position.x - 1 && !isStartNode(t)) { reach.add(t.id); st.push(t.id); } } }
      nodes = nodes.map((n) => (reach.has(n.id) ? { ...n, position: { x: n.position.x + need, y: n.position.y } } : n));
    }
  }
  const out = kind === 'branch' ? 'yes' : 'out';
  const edges = [...d.edges.filter((x) => x.id !== eid), mkEdge(e.source, portOf(e), id), mkEdge(id, out, e.target)];
  return { nodes: [...nodes, mkNode(emptyNode(id, kind), pos)], edges };
}
// 병렬 하나 더 (Ctrl+↓ = 같은 내용 복제 · 목록 노드 + = 빈 노드): 같은 앞·뒤 화살표, 아래 자리
export function addParallel(d, of, { copy = false } = {}) {
  const s = byId(d, of); if (!s || isStartNode(s)) return d;
  const id = newId(), node = copy ? { ...JSON.parse(JSON.stringify(s.data.node)), id, pinned: undefined } : emptyNode(id, s.data.node.kind);
  let y = s.position.y + sizeOf(s).h + GY; // 같은 앞 노드의 다른 병렬 노드들 아래로
  const sib = new Set(d.edges.filter((e) => e.target === of).flatMap((e) => d.edges.filter((x) => x.source === e.source && portOf(x) === portOf(e)).map((x) => x.target)));
  for (const n of d.nodes) if (sib.has(n.id) && Math.abs(n.position.x - s.position.x) < 200) y = Math.max(y, n.position.y + sizeOf(n).h + GY);
  const pos = freeAt(d, { x: s.position.x, y });
  const edges = [...d.edges,
    ...d.edges.filter((e) => e.target === of).map((e) => ({ ...mkEdge(e.source, portOf(e), id), selected: false })),
    ...d.edges.filter((e) => e.source === of).map((e) => ({ ...mkEdge(id, portOf(e), e.target), selected: false }))];
  return { nodes: [...unselect(d.nodes), mkNode(node, pos)], edges };
}
// 지우기 (Delete·오른쪽 메뉴·목록): 노드 B를 지우면 B의 앞 노드(그 출구 그대로) → B의 뒤 노드 전부로 이어 줌 (A→B→C = A→C). 시작점은 마지막 하나는 못 지움
// 이어 주기는 B의 나가는 화살표가 모두 한 출구일 때만 (단계 out 여럿 = 병렬, 그대로 병렬). 갈래처럼 출구가 여럿이면(맞음·아님) 이으면 병렬로 뜻이 바뀌므로 잇지 않음
export function remove(d, nodeIds = [], edgeIds = []) {
  let x = { ...d, edges: d.edges.filter((e) => !edgeIds.includes(e.id)) };
  for (const id of nodeIds) {
    const n = byId(x, id); if (!n || (isStartNode(n) && x.nodes.filter(isStartNode).length < 2)) continue; // 시작점은 하나는 남김
    const ins = x.edges.filter((e) => e.target === id && e.source !== id), outs = x.edges.filter((e) => e.source === id && e.target !== id);
    x = { nodes: x.nodes.filter((m) => m.id !== id), edges: x.edges.filter((e) => e.source !== id && e.target !== id) };
    if (new Set(outs.map(portOf)).size > 1) continue;
    for (const a of ins) for (const b of outs) x = connect(x, a.source, portOf(a), b.target);
  }
  return x.edges.length === d.edges.length && x.nodes.length === d.nodes.length ? d : x;
}
// 노드 글·이름·확인·언제 고치기. patch = 객체 | (지금 노드) => 객체
export function update(d, id, patch) {
  const n = byId(d, id); if (!n) return d;
  const p = typeof patch === 'function' ? patch(n.data.node) : patch;
  return { ...d, nodes: d.nodes.map((m) => (m.id === id ? { ...m, data: { ...m.data, node: { ...m.data.node, ...p } } } : m)) };
}
// 화살표 꺾는 점 (PlanEdge 끌기·두 번 누르기). b = {dx, dy} | undefined (처음대로)
export function bend(d, id, b) {
  const e = d.edges.find((x) => x.id === id); if (!e || JSON.stringify(e.data?.bend) === JSON.stringify(b)) return d;
  return { ...d, edges: d.edges.map((x) => (x.id === id ? { ...x, data: { ...x.data, bend: b } } : x)) };
}
export const move = (d, id, position) => ({ ...d, nodes: d.nodes.map((n) => (n.id === id ? { ...n, position } : n)) });
// 복제 (오른쪽 메뉴): 화살표 없이 살짝 옆에 (시작점 = 새 시작점, N2 시작점 여럿)
export function dup(d, ids) {
  const copies = d.nodes.filter((n) => ids.includes(n.id)).map((n) => { const id = newId(); return { ...n, measured: undefined, ...mkNode({ ...JSON.parse(JSON.stringify(n.data.node)), id, pinned: undefined }, { x: n.position.x + 40, y: n.position.y + 40 }), type: n.type }; }); // 메모 크기(width·height)도 그대로
  return copies.length ? { nodes: [...unselect(d.nodes), ...copies], edges: d.edges } : d;
}
// 고정(pin, 시안 664): 그것 하나만 고정 · 다시 누르면 풂 (복제·병렬 복제는 고정을 안 가져감)
export const pin = (d, id) => (byId(d, id) ? { ...d, nodes: d.nodes.map((n) => { const on = n.id === id && !n.data.node.pinned; return !!n.data.node.pinned === on ? n : { ...n, data: { ...n.data, node: { ...n.data.node, pinned: on || undefined } } }; }) } : d);
// 고르기 (되돌리기 기록 안 함)
export const select = (d, ids) => ({ ...d, nodes: d.nodes.map((n) => { const on = ids.includes(n.id); return !!n.selected === on ? n : { ...n, selected: on }; }), edges: d.edges.map((e) => (e.selected ? { ...e, selected: false } : e)) });

// ── 되돌리기 기록 (초안마다 하나)
const LIMIT = 100, MERGE_MS = 1200;
export const newHistory = () => ({ past: [], future: [], key: null, t: 0 });
// 바뀌기 전 그림을 기록. key가 같고 잠깐 사이면 (글자 하나씩 고치기) 한 번으로 묶음
export function record(h, before, key = null, now = Date.now()) {
  if (key && h.key === key && now - h.t < MERGE_MS) { h.t = now; return; }
  h.past.push(before); if (h.past.length > LIMIT) h.past.shift();
  h.future = []; h.key = key; h.t = now;
}
export function undo(h, cur) { const p = h.past.pop(); if (!p) return null; h.future.push(cur); h.key = null; return p; }
export function redo(h, cur) { const f = h.future.pop(); if (!f) return null; h.past.push(cur); h.key = null; return f; }

// 메모 앞뒤 (시안 장면 9): 메모끼리만 자리를 바꿈 (노드는 늘 메모 위, zIndex -1). 저장 순서 = 쌓인 순서 (toPlan이 nodes 순서대로 memos)
//   to = 'top' | 'bottom' | 1(앞으로) | -1(뒤로)
export function layer(d, id, to) {
  const ms = d.nodes.filter((n) => n.type === 'memo'), i = ms.findIndex((n) => n.id === id); if (i < 0) return d;
  const j = to === 'top' ? ms.length - 1 : to === 'bottom' ? 0 : Math.max(0, Math.min(ms.length - 1, i + to)); if (j === i) return d;
  const order = ms.filter((n) => n.id !== id); order.splice(j, 0, ms[i]);
  let k = 0; return { ...d, nodes: d.nodes.map((n) => (n.type === 'memo' ? order[k++] : n)) };
}
