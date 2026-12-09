// workflow 그림(plan) 규격 하나 (11-28 S3): 서버(보낼 때·조각 검사)와 화면(첨부 칩·생성형 UI Workflow·캔버스 붙여넣기)이 같은 검사·배치를 씀
// plan = {nodes:[{id, kind:'start'|'step'|'branch', name?, pause?, answer?, est?, when?, items:[{type, label?, text}], pos:{x,y}}], edges:[{from:[id,'out'|'yes'|'no'], to:[id,'in'], bend?}]}
// 11-28 C1 (빌드 계획 v2):
// - 시작점(kind 'start') 하나. 단계 아님(번호·AI에게 보내는 단계 없음), 출구 out만, 들어오는 화살표 없음. when = 언제 (있으면 Automation)
// - 모든 출구(start.out·step.out·branch.yes·branch.no)에 화살표 여러 개 = 병렬
// - 뜻을 말없이 바꾸지 않음: 시작점에서 닿지 않는 노드·잘못된 화살표 = 오류 (지우지 않음). 같은 화살표 두 번만 하나로
// - 옛 workflow(시작점 없음)는 읽을 때 시작점을 붙여 planStart가 고르던 노드로 이음
import { planOrder, planStart } from './planOrder.mjs';
import { t, tAi } from './i18n/index.mjs';

// 노드 칸 태그 원본 하나 (v6 U8, 12-03): 역할로 나눔. 서버(단계 글·지도·검사·도구 설명)·화면(편집기·목록 보기·카드)·꾸러미가 모두 여기서 읽음
//   빈칸은 필수·선택 둘 (데이터 = blank + optional). 옛 태그는 itemType이 한 곳에서 바꿔 읽음 (url → 자료, ban → 규칙)
//   이름·뜻 = 사전 item.<type>.name·desc (v15 4-1). tr = 화면이면 t(기본), AI에게 가는 글이면 tAi
export const ITEM_TYPES = ['query', 'ref', 'rule', 'out', 'blank'];
export const itemDefs = (tr = t) => ITEM_TYPES.map((type) => ({ type, name: tr(`item.${type}.name`), desc: tr(`item.${type}.desc`) }));
const ITEM_ALIAS = { url: 'ref', ban: 'rule' };
export const itemType = (t) => (ITEM_TYPES.includes(t) ? t : ITEM_ALIAS[t] || 'query');
export const knownItemType = (t) => ITEM_TYPES.includes(t) || Object.hasOwn(ITEM_ALIAS, t); // 꾸러미 검사(wfpack): 옛 태그도 받고, 모르는 글은 오류
// 빈칸 선택 여부: 값 optional. 옛 빈칸(값 없음)은 라벨에 '선택' 글자가 있으면 선택 (옛 바로 써보기 규칙, checkPlan이 한 번 읽어 값으로 적음)
export const itemOptional = (i) => (i?.optional != null ? !!i.optional : /선택/.test(String(i?.label || '')));
// 태그 고르기 목록 (화면): 빈칸은 필수·선택 두 줄. value = 'blank' | 'blank?'
export const itemMenu = (tr = t) => [...itemDefs(tr).filter((d) => d.type !== 'blank').map((d) => ({ value: d.type, name: d.name, desc: d.desc })),
  { value: 'blank', name: tr('item.blankReq.name'), desc: tr('item.blankReq.desc') }, { value: 'blank?', name: tr('item.blankOpt.name'), desc: tr('item.blankOpt.desc') }];
export const itemMenuValue = (i) => (itemType(i?.type) === 'blank' ? (itemOptional(i) ? 'blank?' : 'blank') : itemType(i?.type));
export const itemName = (i, tr = t) => itemMenu(tr).find((m) => m.value === itemMenuValue(i)).name;
// 비어 있는 빈칸(필수) [{node, label}] (v6 U7g): 시작 전에 받음 (startPlan이 빈칸 카드를 올림) · Automation 등록은 막음 (checkAuto)
export const emptyBlanks = (plan) => plan.nodes.flatMap((n) => (n.items || []).filter((i) => itemType(i.type) === 'blank' && !itemOptional(i) && !String(i.text ?? '').trim()).map((i) => ({ node: n.id, label: i.label || '메모' })));
export const KINDS = ['start', 'step', 'branch'];
export const NODES_MAX = 40; // 시작점 빼고
export const ANSWERS = ['short', 'none']; // 단계 답변 형식 (12-02 T7): 칸 없음 = 그냥 답변하기(기본). 이름·AI 지시는 shared/terms.mjs ANSWER
export const EDGES_MAX = 120;
export const PLANS_MAX = 20; // 대화에 남기는 직접 쓴 계획 수 (workspace capPlans)
const ITEMS_MAX = 20, TEXT_MAX = 4000, NAME_MAX = 60, LABEL_MAX = 30;
const ID_SRC = '^[\\w-]{1,40}$', HHMM_SRC = '^([01]\\d|2[0-3]):[0-5]\\d$'; // 검사(정규식)와 도구 입력 스키마(pattern)가 같은 글을 씀
const ID = new RegExp(ID_SRC);
const HHMM = new RegExp(HHMM_SRC);

// 언제 (시작점, 12-07 n8n Schedule Trigger 방식): null = 비움(사람이 보낼 때 한 번) | {rules:[규칙, …]} 1개 이상, 하나라도 맞으면 돎
//   규칙 = {every:'day', at:'HH:MM'} | {every:'week', days:[1~7, 월=1], at} | {every:'hours', n:1~24, m:0~59 (몇 분, 없으면 0)}
// 반환: 정리한 값 | null(비움) | undefined(형식 틀림). 옛 모양(규칙 하나)은 여기서 {rules:[그것]}으로 바꿔 읽음 = 저장소 밖에서 오는 입력을 받는 일 (이어 쓰는 세션의 옛 도구 형식 · 옛 제안 카드 · 옛 초안). 저장본은 새 모양만 (옛 저장본은 시작 때 데이터 버전 올리기, server/store/migrations.mjs)
const cleanRule = (w) => {
  if (w?.every === 'day' && HHMM.test(w.at)) return { every: 'day', at: w.at };
  if (w?.every === 'week' && HHMM.test(w.at) && Array.isArray(w.days) && w.days.length && w.days.every((d) => Number.isInteger(d) && d >= 1 && d <= 7)) return { every: 'week', days: [...new Set(w.days)].sort(), at: w.at };
  const m = w?.m ?? 0;
  if (w?.every === 'hours' && Number.isInteger(w.n) && w.n >= 1 && w.n <= 24 && Number.isInteger(m) && m >= 0 && m <= 59) return { every: 'hours', n: w.n, m };
  return undefined;
};
export function cleanWhen(w) {
  if (w === undefined || w === null || w === '') return null;
  const rules = (Array.isArray(w?.rules) ? w.rules : w?.every ? [w] : []).map(cleanRule);
  return rules.length && !rules.includes(undefined) ? { rules } : undefined;
}
export const WHEN_GUIDE = '{"rules":[{"every":"day","at":"08:00"},{"every":"day","at":"19:00"}]} · {"rules":[{"every":"week","days":[1,3],"at":"09:00"}]} (월=1~일=7) · {"rules":[{"every":"hours","n":3,"m":15}]} (n 1~24시간마다, m 몇 분 0~59). 규칙 여러 개 = 하나라도 맞으면 돎';

// 도구 입력 JSON 스키마 (11-29 G): AI가 형식을 글 설명보다 잘 따름. 위 검사(cleanWhen·checkPlan)와 같은 상수에서 만듦 → 어긋나지 않게 (tests/plan_engine G12가 견줌)
const AT = { type: 'string', pattern: HHMM_SRC, description: 'HH:MM (24시간)' };
export const WHEN_SCHEMA = { type: 'object', description: '언제 (규칙 1개 이상, 하나라도 맞으면 돎)', properties: { rules: { type: 'array', minItems: 1, items: { oneOf: [
  { type: 'object', properties: { every: { const: 'day' }, at: AT }, required: ['every', 'at'], additionalProperties: false },
  { type: 'object', properties: { every: { const: 'week' }, days: { type: 'array', items: { type: 'integer', minimum: 1, maximum: 7 }, minItems: 1, description: '월=1 ~ 일=7' }, at: AT }, required: ['every', 'days', 'at'], additionalProperties: false },
  { type: 'object', properties: { every: { const: 'hours' }, n: { type: 'integer', minimum: 1, maximum: 24 }, m: { type: 'integer', minimum: 0, maximum: 59, description: '몇 분 (없으면 0)' } }, required: ['every', 'n'], additionalProperties: false },
] } } }, required: ['rules'], additionalProperties: false };
const ITEM_SCHEMA = { type: 'object', properties: { type: { enum: ITEM_TYPES, description: itemDefs(tAi).map((d) => `${d.type} ${d.name}: ${d.desc}`).join(' · ') }, label: { type: 'string', maxLength: LABEL_MAX, description: 'blank의 칸 이름 (blank면 필수)' }, optional: { type: 'boolean', description: 'blank만: true = 빈칸(선택, 비워도 시작) · 없음·false = 빈칸(필수, 채워야 시작)' }, text: { type: 'string', maxLength: TEXT_MAX } }, required: ['type', 'text'] };
const NODE_SCHEMA = { type: 'object', properties: {
  id: { type: 'string', pattern: ID_SRC, description: '영문·숫자·_·-' },
  kind: { enum: KINDS, description: 'start 시작점(꼭 하나, 단계 아님) · step 단계 · branch 갈래(출구 yes·no, 조건은 query)' },
  name: { type: 'string', maxLength: NAME_MAX },
  pause: { type: 'boolean', description: 'true = 그 단계 뒤 주인 확인 (멈춤)' },
  answer: { enum: ANSWERS, description: 'step만: 답변 형식. short = 짧게 답변 · none = 답변 생략. 없으면 그냥 답변 (기본)' },
  items: { type: 'array', maxItems: ITEMS_MAX, items: ITEM_SCHEMA, description: 'step·branch의 항목 (start는 비움)' },
  when: { ...WHEN_SCHEMA, description: 'start만: 언제 (Automation)' },
}, required: ['id', 'kind'] };
const EDGE_SCHEMA = { type: 'object', properties: {
  from: { type: 'array', prefixItems: [{ type: 'string', description: '출발 노드 id' }, { enum: ['out', 'yes', 'no'], description: 'start·step = out, branch = yes·no' }], minItems: 2, maxItems: 2 },
  to: { type: 'array', prefixItems: [{ type: 'string', description: '도착 노드 id' }, { const: 'in' }], minItems: 2, maxItems: 2 },
}, required: ['from', 'to'] };
export const PLAN_SCHEMA = { type: 'object', description: 'workflow 그림. 모든 노드는 시작점에서 화살표로 닿아야 함. 한 출구에 화살표 여러 개 = 병렬. 위치(pos)는 쓰지 않음', properties: {
  nodes: { type: 'array', minItems: 1, maxItems: NODES_MAX + 1, items: NODE_SCHEMA },
  edges: { type: 'array', maxItems: EDGES_MAX, items: EDGE_SCHEMA },
}, required: ['nodes', 'edges'] };
const ruleText = (r, tr) => (r.every === 'day' ? tr('when.everyDay', { at: r.at }) : r.every === 'week' ? tr('when.everyWeek', { days: r.days.map((d) => tr('when.days').split(',')[d - 1]).join('·'), at: r.at }) : tr('when.everyHours', { n: r.n, m: r.m ? ` :${String(r.m).padStart(2, '0')}` : '' }));
// tr = 화면이면 t(기본), AI에게 가는 글이면 tAi
export const whenText = (w, tr = t) => (cleanWhen(w)?.rules || []).map((r) => ruleText(r, tr)).join(' · '); // 규칙마다 글 → ' · ' (옛 제안 카드·초안의 옛 모양도 cleanWhen이 받음)
const bendOf = (b) => (b && Number.isFinite(b.dx) && Number.isFinite(b.dy) ? { dx: Math.max(-5000, Math.min(5000, b.dx)), dy: Math.max(-5000, Math.min(5000, b.dy)) } : null); // 사람이 끌어 둔 화살표 꺾임 (편집기)
const hasText = (n) => n.kind === 'step' && n.items.some((i) => i.text.trim());

// 검사·정리 → { plan } | { error: 한 줄 (AI·사람에게 그대로 보여 줌) }
export function checkPlan(raw) {
  const bad = (error) => ({ error });
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return bad('plan은 {nodes, edges} 객체');
  const rn = Array.isArray(raw.nodes) ? raw.nodes : [], re = Array.isArray(raw.edges) ? raw.edges : [];
  if (re.length > EDGES_MAX) return bad(`화살표는 ${EDGES_MAX}개까지`);
  const nodes = [], byId = new Map();
  for (const n of rn) {
    const id = String(n?.id ?? '');
    if (!ID.test(id)) return bad(`노드 id "${id.slice(0, 40)}": 영문·숫자·_·- 1~40자`);
    if (byId.has(id)) return bad(`노드 id "${id}" 중복`);
    const kind = n.kind ?? 'step';
    if (!KINDS.includes(kind)) return bad(`노드 ${id}: kind는 start·step·branch`);
    const pos = n.pos && Number.isFinite(+n.pos.x) && Number.isFinite(+n.pos.y) ? { pos: { x: Math.round(+n.pos.x), y: Math.round(+n.pos.y) } } : {}; // 위치 없으면 layoutPlan이 놓음 (AI가 쓴 workflow)
    let x;
    if (kind === 'start') {
      const when = cleanWhen(n.when);
      if (when === undefined) return bad(`시작점 when 형식: null 또는 ${WHEN_GUIDE}`);
      x = { id, kind, ...(when ? { when } : {}), items: [], ...pos };
    } else {
      const items = Array.isArray(n.items) ? n.items : [];
      if (items.length > ITEMS_MAX) return bad(`노드 ${id}: 항목은 ${ITEMS_MAX}개까지`);
      if (items.some((i) => String(i?.text ?? '').length > TEXT_MAX)) return bad(`노드 ${id}: 항목 글은 ${TEXT_MAX}자까지`);
      const name = String(n.name || '').trim().slice(0, NAME_MAX);
      if (n.answer != null && n.answer !== '' && (kind !== 'step' || !ANSWERS.includes(n.answer))) return bad(`노드 ${id}: answer는 step만 ${ANSWERS.join('·')} (없으면 그냥 답변)`);
      x = { id, kind, ...(name ? { name } : {}), ...(n.pause ? { pause: true } : {}), ...(n.answer ? { answer: n.answer } : {}), ...(+n.est > 0 ? { est: Math.min(36000, Math.round(+n.est)) } : {}), // est = 예상 초 (Workflows 꾸러미, 진행 막대)
        items: items.map((i) => {
          const type = itemType(i?.type), label = type === 'blank' ? String(i?.label || '').trim().slice(0, LABEL_MAX) : '';
          return { type, ...(label ? { label } : {}), ...(type === 'blank' ? { optional: itemOptional(i) } : {}), text: String(i?.text ?? '') };
        }), ...pos };
    }
    nodes.push(x); byId.set(id, x);
  }
  const starts = nodes.filter((n) => n.kind === 'start');
  if (starts.length > 1) return bad('시작점(kind start)은 하나만');
  if (nodes.length - starts.length > NODES_MAX) return bad(`노드는 ${NODES_MAX}개까지`);
  if (!nodes.some(hasText)) return bad('할 일 글이 있는 단계(step)가 하나도 없음');
  const edges = [], seen = new Set();
  for (const e of re) {
    const a = String(e?.from?.[0] ?? ''), b = String(e?.to?.[0] ?? ''), n = byId.get(a);
    if (!n) return bad(`화살표 출발 노드 "${a.slice(0, 40)}" 없음`);
    if (!byId.has(b)) return bad(`화살표 도착 노드 "${b.slice(0, 40)}" 없음`);
    if (a === b) return bad(`노드 ${a}: 자기 자신으로 가는 화살표`);
    if (byId.get(b).kind === 'start') return bad('시작점으로 들어오는 화살표는 안 됨');
    const port = e.from[1] ?? (n.kind === 'branch' ? null : 'out');
    if (n.kind === 'branch' ? port !== 'yes' && port !== 'no' : port !== 'out') return bad(`노드 ${a}: 출구는 ${n.kind === 'branch' ? 'yes·no' : 'out'}`);
    const k = `${a}.${port}>${b}`; if (seen.has(k)) continue; seen.add(k); // 같은 화살표 두 번 = 하나 (뜻 같음)
    const bend = bendOf(e.bend);
    edges.push({ from: [a, port], to: [b, 'in'], ...(bend ? { bend } : {}) });
  }
  let plan = { nodes, edges };
  if (!starts.length) plan = withStart(plan);
  const s = plan.nodes.find((n) => n.kind === 'start'), reach = new Set([s.id]), st = [s.id];
  while (st.length) { const id = st.pop(); for (const e of plan.edges) if (e.from[0] === id && !reach.has(e.to[0])) { reach.add(e.to[0]); st.push(e.to[0]); } }
  const lost = plan.nodes.filter((n) => !reach.has(n.id));
  if (lost.length) return bad(`시작점에서 닿지 않는 노드: ${lost.slice(0, 8).map((n) => (n.name ? `${n.id}(${n.name})` : n.id)).join(', ')}${lost.length > 8 ? ` 외 ${lost.length - 8}개` : ''}. 화살표로 잇거나 지운다`);
  return { plan };
}
// 시작점(planStart)에서 화살표로 닿는 노드 id (11-29 C6: 편집기가 안 이은 노드를 흐리게, 번호 없음)
export function reachable(plan) {
  const s = planStart(plan), seen = new Set(s ? [s.id] : []), st = s ? [s.id] : [];
  while (st.length) { const id = st.pop(); for (const e of plan.edges) if (e.from[0] === id && !seen.has(e.to[0])) { seen.add(e.to[0]); st.push(e.to[0]); } }
  return seen;
}
// 고친 plan | null (오류 글이 필요 없는 곳)
export const cleanPlan = (raw) => checkPlan(raw).plan || null;

// 배치: 흐름 순서대로 열(깊이) · 행. 위치가 다 있으면 그대로. 편집기 노드 크기 기준 간격 (시작점 열은 좁게)
export const LAYOUT = { dx: 330, dy: 200 };
export const START_GAP = 120;

// 옛 workflow(시작점 없음) → 시작점을 앞에 붙여 planStart가 고르던 노드로 이음 (닿지 않는 노드는 그대로 → checkPlan이 오류)
export function withStart(plan) {
  if (plan.nodes.some((n) => n.kind === 'start')) return plan;
  const head = planStart(plan), ids = new Set(plan.nodes.map((n) => n.id));
  let id = 'start'; for (let i = 1; ids.has(id); i++) id = `start${i}`;
  const pos = head?.pos && plan.nodes.every((n) => n.pos) ? { pos: { x: head.pos.x - START_GAP, y: head.pos.y } } : {};
  return { ...plan, nodes: [{ id, kind: 'start', items: [], ...pos }, ...plan.nodes], edges: head ? [{ from: [id, 'out'], to: [head.id, 'in'] }, ...plan.edges] : plan.edges };
}

// 열(깊이) = 흐름 순서에서 앞으로 가는 화살표만 따라 가장 먼 거리 (되돌아가는 반복은 빼고). layoutPlan · 세로 지도(src/slots/planRows.js mapRows)가 같이 씀
export function planCols(plan) {
  const { order } = planOrder(plan), idx = new Map(order.map((n, i) => [n.id, i])), col = new Map();
  for (const n of order) {
    const pre = plan.edges.filter((e) => e.to[0] === n.id && idx.get(e.from[0]) < idx.get(n.id)).map((e) => col.get(e.from[0]) ?? 0);
    col.set(n.id, pre.length ? Math.max(...pre) + 1 : 0);
  }
  return { order, col };
}

export function layoutPlan(plan) {
  if (plan.nodes.every((n) => n.pos)) return plan;
  const { col } = planCols(plan);
  const s = plan.nodes.find((n) => n.kind === 'start'), shift = s ? START_GAP - LAYOUT.dx : 0; // 시작점 다음 열이 START_GAP에서 시작
  const next = new Map(); // 열마다 다음 노드의 y: 앞 노드의 키(글 길이로 어림)만큼 내려 겹치지 않게, 짧은 노드끼리는 LAYOUT.dy 그대로
  return { ...plan, nodes: plan.nodes.map((n) => { const c = col.get(n.id) ?? 0, y = next.get(c) || 0; next.set(c, y + Math.max(LAYOUT.dy, nodeHeight(n) + 60)); return { ...n, pos: { x: n === s ? 0 : c * LAYOUT.dx + shift, y } }; }) };
}
// 편집기 노드 키 어림 (plan.css .pl-node 폭 260: 머리 34 + 항목마다 한 줄 약 12자·17px, 항목 칸은 120px까지 보이고 그 위는 칸 안 스크롤)
export const nodeHeight = (n) => (n.kind === 'start' ? 52 : 34 + (n.items || []).reduce((h, it) => h + 4 + Math.min(120, Math.max(24, Math.ceil(String(it.text || '').length / 12) * 17 + 8)), 0) + 10);
