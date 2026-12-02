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

export function planOrder(plan) {
  const byId = new Map(plan.nodes.map((n) => [n.id, n]));
  const RANK = { out: 0, yes: 1, no: 2 };
  const outs = (id) => plan.edges.filter((e) => e.from[0] === id && byId.has(e.to[0])).sort((a, b) => RANK[a.from[1]] - RANK[b.from[1]]).map((e) => e.to[0]);
  const start = planStart(plan);
  // 깊이 우선으로 돌며 되돌아가는 화살표(지금 길 위의 노드로 가는 것)를 빼고, 끝난 순서의 역순 = 위상 순서
  const state = new Map(), pre = [], post = [], back = new Set();
  const visit = (id) => {
    state.set(id, 1); pre.push(id);
    for (const to of outs(id)) { if (state.get(to) === 1) back.add(id + '>' + to); else if (!state.has(to)) visit(to); }
    state.set(id, 2); post.push(id);
  };
  if (start) visit(start.id);
  const topo = post.reverse(), lv = new Map(topo.map((id) => [id, 0]));
  if (start) lv.set(start.id, start.kind === 'step' ? 1 : 0);
  for (const id of topo) for (const to of outs(id)) if (!back.has(id + '>' + to)) lv.set(to, Math.max(lv.get(to), lv.get(id) + (byId.get(to).kind === 'step' ? 1 : 0)));
  const seq = new Map(pre.map((id, i) => [id, i])); // 같은 번호끼리는 찾은 순서 (맞음 출구가 아님보다 먼저)
  const reach = topo.map((id) => byId.get(id)).sort((a, b) => lv.get(a.id) - lv.get(b.id) || (a.kind === 'step' ? 0 : 1) - (b.kind === 'step' ? 0 : 1) || seq.get(a.id) - seq.get(b.id));
  const N = Math.max(0, ...reach.map((n) => lv.get(n.id)));
  const num = {};
  for (const n of reach) if (n.kind === 'step') num[n.id] = lv.get(n.id);
  let k = N;
  const rest = plan.nodes.filter((n) => !lv.has(n.id));
  for (const n of rest) if (n.kind === 'step') num[n.id] = ++k;
  return { order: [...reach, ...rest], num, N };
}

// 대화마다 Acora가 쓰는 숨은 폴더 하나 (v5 S6): <작업 폴더>/.acora/<대화> — 첨부 = attachments, 단계 보충 내용 = workflow/<번호>-<이름>.md (서버 지시·화면 [보충 내용]이 같은 이름)
export const CONV_DIR = '.acora';
export const stepFile = (n, name) => `${n}-${String(name || '').replace(/[\/:*?"<>|\x00-\x1f]/g, '_').trim().slice(0, 60).replace(/[. ]+$/, '') || '단계'}.md`;
// 보충 내용 파일을 남기는 단계: '짧게'·'생략' 답변 형식이고 다음 노드가 있음 (마지막 단계는 파일 없이 답)
export const keepsFile = (plan, node) => (node?.answer === 'short' || node?.answer === 'none') && plan.edges.some((e) => e.from[0] === node.id);
