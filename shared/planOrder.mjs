// 계획 단계 번호·순서 (11-24): 만든 순서가 아니라 흐름 순서. 서버(단계 글·계획 지도)와 화면(편집기·bar 칩)이 같이 씀
// plan = {nodes:[{id, kind:'start'|'step'|'branch', items}], edges:[{from:[id,'out'|'yes'|'no'], to:[id,'in']}]} (시작점은 번호 없음, order 맨 앞)
// - 시작 = 들어오는 화살표 없고 나가는 화살표 있는 첫 노드 → 들어오는 화살표 없는 첫 노드(빈 단계 건너뜀) → 글 있는 첫 단계
// - 번호 = 시작부터 가장 긴 길에서 거친 단계 수 (되돌아가는 화살표는 빼고 셈). 갈래의 두 출구 뒤 단계는 같은 번호, 갈래는 번호 없음
//   → 실제로 도는 어느 길에서도 번호가 줄거나 겹치지 않음 (되돌아가는 반복 제외). N = 가장 큰 번호
// - 시작에서 닿지 않는 단계(아직 안 이은 것)는 N 뒤에 만든 순서로 번호 (N에는 안 셈)
const hasText = (n) => n.items.some((i) => i.text.trim());
// 11-24: 이어진 흐름의 머리(들어오는 화살표 없고 나가는 화살표 있음)를 먼저. 따로 떨어진 노드를 먼저 만들었으면 그것이 시작이 되던 문제
// 11-28 C1: 시작점(kind 'start')이 있으면 그것 (단계 아님, 번호 없음). 아래는 시작점 없는 옛 workflow
export const planStart = (plan) => {
  const s = plan.nodes.find((n) => n.kind === 'start'); if (s) return s;
  const head = (n) => !plan.edges.some((e) => e.to[0] === n.id), out = (n) => plan.edges.some((e) => e.from[0] === n.id);
  return plan.nodes.find((n) => head(n) && out(n)) || plan.nodes.find((n) => head(n) && (n.kind === 'branch' || hasText(n)))
    || plan.nodes.find((n) => n.kind === 'step' && hasText(n)) || plan.nodes[0];
};
// 시작점 모두 (노드 v2 N1: 여러 개 허용, 주인 결정 12-12). 흐름은 모든 시작점에서 함께 출발 (번호·닿음·되돌아감 판정이 같이 씀). 옛 workflow = planStart 하나
export const planStarts = (plan) => { const s = plan.nodes.filter((n) => n.kind === 'start'); if (s.length) return s; const h = planStart(plan); return h ? [h] : []; };

// 되돌아가는 화살표 판정 하나 (v6 U7f, 12-03): u→v = 되돌아감 ⇔ 고리 안(v에서 u로 다시 닿음) + 시작에서 거리(화살표 수) v ≤ u
//   번호(planOrder)와 실행 고르기(planPick: 되돌아가는 화살표는 '앞 노드 남음'으로 안 셈)가 같이 씀. 반환 = Set('u>v')
//   - 깊이 우선으로 먼저 만난 순서로 가르면 갈래 '아님'→b2를 a→b2보다 먼저 만나 b2를 갈래 뒤로 셈 (병렬이 따로 돌던 문제)
//   - 거리만으로 가르면 지름길(시작→A→B→C, 시작→C)의 B→C가 되돌아감이 됨 → 고리 안일 때만
//   - 고리마다 거리가 줄거나 같은 화살표가 하나는 있음 → 나머지 화살표는 고리 없음 (위상 순서가 있음)
export function planBack(plan) {
  const starts = planStarts(plan), outs = new Map();
  for (const e of plan.edges) (outs.get(e.from[0]) || outs.set(e.from[0], []).get(e.from[0])).push(e.to[0]);
  const dist = new Map(starts.map((s) => [s.id, 0])), q = starts.map((s) => s.id);
  while (q.length) { const x = q.shift(); for (const y of outs.get(x) || []) if (!dist.has(y)) { dist.set(y, dist.get(x) + 1); q.push(y); } }
  const reachOf = new Map(), reach = (a) => {
    if (!reachOf.has(a)) { const seen = new Set([a]), st = [a]; while (st.length) for (const y of outs.get(st.pop()) || []) if (!seen.has(y)) { seen.add(y); st.push(y); } reachOf.set(a, seen); }
    return reachOf.get(a);
  };
  const d = (id) => (dist.has(id) ? dist.get(id) : Infinity), back = new Set();
  for (const e of plan.edges) { const [u, v] = [e.from[0], e.to[0]]; if (reach(v).has(u) && d(v) <= d(u)) back.add(u + '>' + v); }
  return back;
}

export function planOrder(plan) {
  const byId = new Map(plan.nodes.map((n) => [n.id, n]));
  const RANK = { out: 0, yes: 1, no: 2 };
  const outs = (id) => plan.edges.filter((e) => e.from[0] === id && byId.has(e.to[0])).sort((a, b) => RANK[a.from[1]] - RANK[b.from[1]]).map((e) => e.to[0]);
  const starts = planStarts(plan);
  // 찾은 순서(깊이 우선, 맞음 출구가 아님보다 먼저) = 같은 번호끼리의 순서. 되돌아가는 화살표(planBack)를 뺀 그림에서 가장 긴 길 = 번호
  const pre = [], seen = new Set();
  const visit = (id) => { seen.add(id); pre.push(id); for (const to of outs(id)) if (!seen.has(to)) visit(to); };
  for (const s of starts) if (!seen.has(s.id)) visit(s.id);
  const back = planBack(plan), fwd = (id) => outs(id).filter((to) => !back.has(id + '>' + to));
  const indeg = new Map(pre.map((id) => [id, 0]));
  for (const id of pre) for (const to of fwd(id)) indeg.set(to, indeg.get(to) + 1);
  const lv = new Map(pre.map((id) => [id, 0]));
  for (const s of starts) lv.set(s.id, s.kind === 'step' ? 1 : 0);
  const st = pre.filter((id) => !indeg.get(id));
  while (st.length) {
    const id = st.shift();
    for (const to of fwd(id)) { lv.set(to, Math.max(lv.get(to), lv.get(id) + (byId.get(to).kind === 'step' ? 1 : 0))); indeg.set(to, indeg.get(to) - 1); if (!indeg.get(to)) st.push(to); }
  }
  const seq = new Map(pre.map((id, i) => [id, i]));
  const reach = pre.map((id) => byId.get(id)).sort((a, b) => lv.get(a.id) - lv.get(b.id) || (a.kind === 'step' ? 0 : 1) - (b.kind === 'step' ? 0 : 1) || seq.get(a.id) - seq.get(b.id));
  const N = Math.max(0, ...reach.map((n) => lv.get(n.id)));
  const num = {};
  for (const n of reach) if (n.kind === 'step') num[n.id] = lv.get(n.id);
  let k = N;
  const rest = plan.nodes.filter((n) => !lv.has(n.id));
  for (const n of rest) if (n.kind === 'step') num[n.id] = ++k;
  return { order: [...reach, ...rest], num, N };
}

// 대화마다 Acora가 쓰는 숨은 폴더 하나 (v5 S6): <작업 폴더>/.acora/<대화> — 첨부 = attachments · 기록 = history.md
export const CONV_DIR = '.acora';
// 병렬 = 한 출구(노드·포트)에서 화살표 여럿. 갈래의 맞음·아님은 둘 중 하나만 가므로 병렬 아님
const fanned = (plan, e) => plan.edges.filter((x) => x.from[0] === e.from[0] && x.from[1] === e.from[1]).length > 1;
// 병렬 묶음 안 노드 = 병렬 출구로 들어오는 노드 (12-14 주인: 답변 형식 = 그냥 고정. 하위 agent 답이 그대로 다음 단계 재료)
export const inParallel = (plan, id) => plan.edges.some((e) => e.to[0] === id && fanned(plan, e));
