// 목록 보기 줄 계산 (11-29 Track I, 순수 함수 · tests/plan_ops_engine.mjs)
// g = plan 모양 {nodes:[{id, kind}], edges:[{from:[id, port], to:[id, 'in']}]}
// - 시작점에서 아래로 걸음. 갈라지는 곳(한 출구의 여러 화살표 = 병렬, 갈래의 맞음·아님)에서는 고른 하나만 보이고 그 길만 따라감
//   choice = { [갈라지는 노드 id]: 'port>대상 id' } (없거나 사라졌으면 첫째). 고른 것이 바뀌면 아래 줄이 바뀜, 다시 만나면 같은 줄
// - 지금 길 위의 노드로 돌아가는 화살표(반복) = 그 길의 끝 줄 '↩ 번호' · 시작점에서 닿지 않는 노드 = 맨 아래 (표시)
// 반환 { rows, path(Set: 보이는 길의 노드), tail({from, port}: 마지막 노드의 빈 출구 | null) }
//   row = { type:'node', id, kind, via, split, off? } | { type:'loop', to, via }
//   via = 앞 줄에서 이 줄로 온 화살표 {edge, from, port} · split = 이 줄이 고른 하나인 갈림 {key, opts:[{port,to}], idx}
import { planOrder } from '../../shared/planOrder.mjs';
import { reachable, planCols } from '../../shared/plan.mjs';

const RANK = { out: 0, yes: 1, no: 2 };
const eid = (from, port, to) => `e-${from}.${port}-${to}`;
export const optKey = (o) => `${o.port}>${o.to}`;

// 한 노드에서 갈 수 있는 곳 (출구 순서 → 흐름 순서)
export function optionsOf(g, id, idx = new Map(planOrder(g).order.map((n, i) => [n.id, i]))) {
  const has = new Set(g.nodes.map((n) => n.id));
  return g.edges.filter((e) => e.from[0] === id && has.has(e.to[0])).map((e) => ({ port: e.from[1] || 'out', to: e.to[0] }))
    .sort((a, b) => RANK[a.port] - RANK[b.port] || (idx.get(a.to) ?? 1e9) - (idx.get(b.to) ?? 1e9));
}

export function listRows(g, choice = {}) {
  const po = planOrder(g), idx = new Map(po.order.map((n, i) => [n.id, i])), kind = new Map(g.nodes.map((n) => [n.id, n.kind]));
  const start = g.nodes.find((n) => n.kind === 'start') || po.order[0];
  const rows = [], path = new Set();
  let cur = start?.id, via = null, split = null, tail = null;
  while (cur) {
    if (path.has(cur)) { rows.push({ type: 'loop', to: cur, via, split }); break; }
    path.add(cur); rows.push({ type: 'node', id: cur, kind: kind.get(cur), via, split });
    const opts = optionsOf(g, cur, idx);
    if (!opts.length) { tail = { from: cur, port: kind.get(cur) === 'branch' ? 'yes' : 'out' }; break; }
    const pick = opts.find((o) => optKey(o) === choice[cur]) || opts[0];
    split = opts.length > 1 ? { key: cur, opts, idx: opts.indexOf(pick) } : null;
    via = { edge: eid(cur, pick.port, pick.to), from: cur, port: pick.port };
    cur = pick.to;
  }
  const reach = reachable(g);
  for (const n of po.order) if (!reach.has(n.id)) rows.push({ type: 'node', id: n.id, kind: n.kind, via: null, split: null, off: true });
  return { rows, path, tail };
}

// 그 노드가 보이게 하는 고름 (지도 누름·새로 만든 노드): 시작점에서 가장 짧은 길을 따라 갈림마다 그쪽을 고름. 닿지 않으면 그대로
export function choiceFor(g, target, choice = {}) {
  const start = g.nodes.find((n) => n.kind === 'start') || planOrder(g).order[0]; if (!start || start.id === target) return choice;
  const prev = new Map([[start.id, null]]), q = [start.id];
  while (q.length && !prev.has(target)) { const x = q.shift(); for (const o of optionsOf(g, x)) if (!prev.has(o.to)) { prev.set(o.to, { from: x, o }); q.push(o.to); } }
  if (!prev.has(target)) return choice;
  const next = { ...choice };
  for (let p = prev.get(target); p; p = prev.get(p.from)) next[p.from] = optKey(p.o);
  return next;
}

// 세로 지도 자리 (PlanMap vertical, 목록 보기와 같은 위→아래 순서): 줄 = 열(깊이) planCols (캔버스 배치 layoutPlan과 같은 계산, 되돌아가는 반복 빼고)
// - 같은 줄 = 갈라진 것들(병렬·갈래 맞음·아님)을 옆으로, 흐름 순서대로 · 시작점에서 닿지 않는 노드 = 맨 아래 (listRows와 같음)
// 반환 Map id → {row, col, n(그 줄 노드 수)}
export function mapRows(g) {
  const { order, col } = planCols(g), reach = reachable(g);
  const last = Math.max(-1, ...order.filter((n) => reach.has(n.id)).map((n) => col.get(n.id)));
  const at = new Map(), per = new Map();
  for (const n of order) {
    const row = reach.has(n.id) ? col.get(n.id) : last + 1 + col.get(n.id), c = per.get(row) || 0;
    per.set(row, c + 1); at.set(n.id, { row, col: c });
  }
  for (const p of at.values()) p.n = per.get(p.row);
  return at;
}
