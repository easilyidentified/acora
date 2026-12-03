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

// 되돌아가는 화살표 판정 하나 (v6 U7f, 12-03): u→v = 되돌아감 ⇔ 고리 안(v에서 u로 다시 닿음) + 시작에서 거리(화살표 수) v ≤ u
//   번호(planOrder)와 실행 고르기(planPick: 되돌아가는 화살표는 '앞 노드 남음'으로 안 셈)가 같이 씀. 반환 = Set('u>v')
//   - 깊이 우선으로 먼저 만난 순서로 가르면 갈래 '아님'→b2를 a→b2보다 먼저 만나 b2를 갈래 뒤로 셈 (병렬이 따로 돌던 문제)
//   - 거리만으로 가르면 지름길(시작→A→B→C, 시작→C)의 B→C가 되돌아감이 됨 → 고리 안일 때만
//   - 고리마다 거리가 줄거나 같은 화살표가 하나는 있음 → 나머지 화살표는 고리 없음 (위상 순서가 있음)
export function planBack(plan) {
  const start = planStart(plan), outs = new Map();
  for (const e of plan.edges) (outs.get(e.from[0]) || outs.set(e.from[0], []).get(e.from[0])).push(e.to[0]);
  const dist = new Map(start ? [[start.id, 0]] : []), q = start ? [start.id] : [];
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
  const start = planStart(plan);
  // 찾은 순서(깊이 우선, 맞음 출구가 아님보다 먼저) = 같은 번호끼리의 순서. 되돌아가는 화살표(planBack)를 뺀 그림에서 가장 긴 길 = 번호
  const pre = [], seen = new Set();
  const visit = (id) => { seen.add(id); pre.push(id); for (const to of outs(id)) if (!seen.has(to)) visit(to); };
  if (start) visit(start.id);
  const back = planBack(plan), fwd = (id) => outs(id).filter((to) => !back.has(id + '>' + to));
  const indeg = new Map(pre.map((id) => [id, 0]));
  for (const id of pre) for (const to of fwd(id)) indeg.set(to, indeg.get(to) + 1);
  const lv = new Map(pre.map((id) => [id, 0]));
  if (start) lv.set(start.id, start.kind === 'step' ? 1 : 0);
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

// 대화마다 Acora가 쓰는 숨은 폴더 하나 (v5 S6): <작업 폴더>/.acora/<대화> — 첨부 = attachments, 단계 보충 내용 = workflow/<실행 id>/<번호>-<이름>[-회차].md (v6 U2: 서버가 보낼 때 정해 단계 카드에 적음)
//   k = 회차 (그 실행에서 그 노드가 든 단계 카드 수 + 1). 1회차는 접미사 없음, 2회차부터 -2·-3
export const CONV_DIR = '.acora';
export const stepFile = (n, name, k = 1) => `${n}-${String(name || '').replace(/[\/:*?"<>|\x00-\x1f]/g, '_').trim().slice(0, 60).replace(/[. ]+$/, '') || '단계'}${k > 1 ? '-' + k : ''}.md`;
// 단계 카드의 보충 파일 (v6 U2): 경로 = 보낼 때 서버가 카드에 적음 (작업 폴더 기준 상대 경로, 카드.file · 묶음은 group[i].file). 화면·앞 단계 결과·멈춤 카드는 여기서 읽음
//   옛 카드(경로 없음) = 옛 이름 규칙 <CONV_DIR>/<대화>/workflow/<번호>-<이름>.md
export function cardFile(card, nodeId, convId, n, name) {
  const g = card?.group?.find((x) => x.nodeId === nodeId);
  const f = g ? g.file : card?.nodeId === nodeId ? card.file : null;
  return f || `${CONV_DIR}/${convId}/workflow/${stepFile(n, name)}`;
}
// 보충 내용 파일을 남기는 단계: '짧게'·'생략' 답변 형식이고 다음 노드가 있음 (마지막 단계는 파일 없이 답)
export const keepsFile = (plan, node) => (node?.answer === 'short' || node?.answer === 'none') && plan.edges.some((e) => e.from[0] === node.id);
