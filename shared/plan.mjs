// workflow 그림(plan) 규격 하나 (11-28 S3): 서버(보낼 때·조각 검사)와 화면(첨부 칩·생성형 UI Workflow·캔버스 붙여넣기)이 같은 검사·배치를 씀
// plan = {nodes:[{id, kind:'start'|'step'|'branch', name?, icon?, pause?, answer?, model?, effort?, est?, when?, items:[{type, label?, format?, text}], pos:{x,y}, pinned?}], edges:[{from:[id,'out'|'yes'|'no'], to:[id,'in'], bend?}], memos?:[{id, text, pos, w, h, color?, pinned?}]}
// 노드 v2 N1 (12-12, docs/specs/wf-node-v2-build.md): icon = 화면 아이콘 이름 · blank.format = 입력 형식(FORM_TYPES, 없음 = text) · memos = 배경 메모 (흐름 아님: 번호·지도·실행·AI 글에 안 들어감) · 시작점 여러 개 허용
// 11-28 C1 (빌드 계획 v2):
// - 시작점(kind 'start') 하나. 단계 아님(번호·AI에게 보내는 단계 없음), 출구 out만, 들어오는 화살표 없음. when = 언제 (있으면 Automation)
// - 모든 출구(start.out·step.out·branch.yes·branch.no)에 화살표 여러 개 = 병렬
// - 뜻을 말없이 바꾸지 않음: 시작점에서 닿지 않는 노드·잘못된 화살표 = 오류 (지우지 않음). 같은 화살표 두 번만 하나로
// - 옛 workflow(시작점 없음)는 읽을 때 시작점을 붙여 planStart가 고르던 노드로 이음
import { planOrder, planStart, planStarts } from './planOrder.mjs';
import { FORM_TYPES, FORM_OPTIONS_MAX } from './genuiForm.mjs';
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
// 항목 하나 정리 (checkPlan·꾸러미 wfpack이 같이 씀): label = 빈칸 칸 이름 · 규칙 라벨(skill·금지·필수 등, 노드 v2 N3)
//   blank.format = 입력 형식(모르는 형식 = text) · choice·multi = 보기 options 1~FORM_OPTIONS_MAX개 (없으면 text) · 글 길이 상한 없음 (크기 안전선은 저장 요청 바이트만, 12-14)
export function cleanItem(i) {
  const type = itemType(i?.type), label = type === 'blank' || type === 'rule' ? String(i?.label || '').trim().slice(0, LABEL_MAX) : '';
  const opts = [...new Set((Array.isArray(i?.options) ? i.options : []).map((o) => String(o ?? '').trim().slice(0, OPTION_MAX)).filter(Boolean))].slice(0, FORM_OPTIONS_MAX);
  let format = type === 'blank' && FORM_TYPES.includes(i?.format) && i.format !== 'text' ? i.format : null;
  if ((format === 'choice' || format === 'multi') && !opts.length) format = null;
  return { type, ...(label ? { label } : {}), ...(type === 'blank' ? { optional: itemOptional(i) } : {}), ...(format ? { format } : {}), ...(format === 'choice' || format === 'multi' ? { options: opts } : {}), text: String(i?.text ?? '') };
}
export const itemOptional = (i) => (i?.optional != null ? !!i.optional : /선택/.test(String(i?.label || '')));
// 태그 고르기 목록 (화면): 빈칸은 필수·선택 두 줄. value = 'blank' | 'blank?'
export const itemMenu = (tr = t) => [...itemDefs(tr).filter((d) => d.type !== 'blank').map((d) => ({ value: d.type, name: d.name, desc: d.desc })),
  { value: 'blank', name: tr('item.blankReq.name'), desc: tr('item.blankReq.desc') }, { value: 'blank?', name: tr('item.blankOpt.name'), desc: tr('item.blankOpt.desc') }];
export const itemMenuValue = (i) => (itemType(i?.type) === 'blank' ? (itemOptional(i) ? 'blank?' : 'blank') : itemType(i?.type));
export const itemName = (i, tr = t) => itemMenu(tr).find((m) => m.value === itemMenuValue(i)).name;
// 비어 있는 빈칸(필수) [{node, label}] (v6 U7g): 시작 전에 받음 (startPlan이 빈칸 카드를 올림) · Automation 등록은 막음 (checkAuto)
export const emptyBlanks = (plan) => plan.nodes.flatMap((n) => (n.items || []).filter((i) => itemType(i.type) === 'blank' && !itemOptional(i) && !String(i.text ?? '').trim()).map((i) => ({ node: n.id, label: i.label || '메모' })));
export const KINDS = ['start', 'step', 'branch'];
export const ANSWERS = ['short']; // 단계 답변 형식 (12-02 T7): 칸 없음 = 그냥 답변하기(기본). 이름·AI 지시는 shared/terms.mjs ANSWER · 옛 'none'(생략) = 읽을 때 short (12-14)
// 노드의 모델·생각 깊이 (v19 E): 칸 없음 = 대화 설정 따름. 엔진은 모델에서 정해짐 (어느 엔진의 목록에 있는 모델인지 = 보낼 때 서버가 엔진 목록에서 찾음, server/engines/engine.mjs engineOfModel)
//   형식 검사는 여기 한 곳 (대화 /opts·agent 기본값·노드가 같이 씀). 생각 깊이 이름 = 엔진들이 쓰는 이름 모두 (Claude low…max · Codex none·minimal·…·ultra·persistent, refs/codex protocol/src/openai_models.rs:76-97). 어느 모델이 무엇을 받는지는 엔진의 모델 목록(models()의 efforts)이 줌
export const MODEL_RE = /^[\w.\-\[\]]{1,60}$/;
export const EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent'];
export const isModel = (m) => typeof m === 'string' && MODEL_RE.test(m);
export const isEffort = (e) => EFFORTS.includes(e);
// 노드·화살표·항목·메모 개수와 항목·메모 글 길이 상한 없음 (12-14 주인: 앱이 내용을 자르거나 막지 않음, 크기 안전선 = 저장 요청 바이트)
const NAME_MAX = 60, LABEL_MAX = 30, OPTION_MAX = 60;
export const MEMO_COLORS = ['yellow', 'blue', 'green', 'pink', 'gray']; // 메모 색 (없음 = 기본)
export const MEMO_SIZES = ['s', 'l']; // 메모 글 크기 (없음 = 보통 m, S2 U6)
const ICON = /^[a-z0-9-]{1,40}$/;
const ID_SRC = '^[\\w-]{1,40}$', HHMM_SRC = '^([01]\\d|2[0-3]):[0-5]\\d$'; // 검사(정규식)와 도구 입력 스키마(pattern)가 같은 글을 씀
const ID = new RegExp(ID_SRC);
const HHMM = new RegExp(HHMM_SRC);
const YMD_SRC = '^\\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])$', YMD = new RegExp(YMD_SRC);

// 언제 (시작점, 12-07 n8n Schedule Trigger 방식): null = 비움(사람이 보낼 때 한 번) | {rules:[규칙, …]} 1개 이상, 하나라도 맞으면 돎
//   규칙 = {every:'day', at:'HH:MM'} | {every:'week', days:[1~7, 월=1], at} | {every:'date', dates:['YYYY-MM-DD', …], at} | {every:'interval', minutes:1~1440, m:0~59 (0시부터 몇 분 어긋나게, 없으면 0)}
//   시각 여럿 = 규칙 여럿 (화면 '언제' 창은 같은 요일·날짜 규칙들을 한 칸으로 보여 줌). 간격은 분 하나로 셈 (화면에서 분·시간은 보이는 단위일 뿐)
// 반환: 정리한 값 | null(비움) | undefined(형식 틀림). 옛 모양(규칙 하나 · 12-13 전 {every:'hours', n, m})은 여기서 새 모양으로 바꿔 읽음 = 저장소 밖에서 오는 입력을 받는 일 (이어 쓰는 세션의 옛 도구 형식 · 옛 제안 카드 · 옛 초안). 저장본은 새 모양만 (옛 저장본은 시작 때 데이터 버전 올리기, server/store/migrations.mjs)
const cleanRule = (w) => {
  if (w?.every === 'day' && HHMM.test(w.at)) return { every: 'day', at: w.at };
  if (w?.every === 'week' && HHMM.test(w.at) && Array.isArray(w.days) && w.days.length && w.days.every((d) => Number.isInteger(d) && d >= 1 && d <= 7)) return { every: 'week', days: [...new Set(w.days)].sort(), at: w.at };
  if (w?.every === 'date' && HHMM.test(w.at) && Array.isArray(w.dates) && w.dates.length && w.dates.every((d) => YMD.test(d))) return { every: 'date', dates: [...new Set(w.dates)].sort(), at: w.at };
  const m = w?.m ?? 0, min = w?.every === 'hours' && Number.isInteger(w.n) ? w.n * 60 : w?.minutes; // 옛 N시간마다 = N×60분
  if ((w?.every === 'interval' || w?.every === 'hours') && Number.isInteger(min) && min >= 1 && min <= 1440 && Number.isInteger(m) && m >= 0 && m <= 59) return { every: 'interval', minutes: min, m };
  return undefined;
};
export function cleanWhen(w) {
  if (w === undefined || w === null || w === '') return null;
  const rules = (Array.isArray(w?.rules) ? w.rules : w?.every ? [w] : []).map(cleanRule);
  return rules.length && !rules.includes(undefined) ? { rules } : undefined;
}
// 훅 = 바깥 서비스의 일로 시작 (노드 v2 N5, docs/specs/hook-start-v0.md). 시작 노드 hook 칸 = {source, events, db?}
//   source = 지금 notion만 · events = 그 출처의 이벤트 이름(노션 webhook type 그대로) 1개 이상 · db = 노션 DB id (주소를 붙여도 id만 뽑음, 없음 = 연결된 모든 곳)
//   null = 훅 없음 · undefined = 틀린 모양
export const HOOK_EVENTS = { notion: ['page.created', 'page.properties_updated', 'page.content_updated', 'page.deleted', 'comment.created'] };
export const notionId = (s) => { const m = String(s ?? '').replace(/-/g, '').match(/[0-9a-f]{32}(?![0-9a-f])/i); return m ? m[0].toLowerCase() : null; }; // 주소·대시 있는 id → 32자 id
export function cleanHook(h) {
  if (h === undefined || h === null || h === '') return null;
  const evs = HOOK_EVENTS[h?.source]; if (!evs) return undefined;
  const events = [...new Set(Array.isArray(h.events) ? h.events : [])]; if (!events.length || events.some((e) => !evs.includes(e))) return undefined;
  const db = h.db == null || h.db === '' ? null : notionId(h.db); if (db === null && h.db != null && h.db !== '') return undefined;
  return { source: h.source, events, ...(db ? { db } : {}) };
}
export const HOOK_SCHEMA = { type: 'object', description: '훅 = 노션에서 일이 생기면 시작 (Automation)', properties: { source: { enum: Object.keys(HOOK_EVENTS) }, events: { type: 'array', minItems: 1, items: { enum: HOOK_EVENTS.notion } }, db: { type: 'string', description: '노션 DB 주소 또는 id (없으면 연결된 모든 곳)' } }, required: ['source', 'events'], additionalProperties: false };
export const WHEN_GUIDE = '{"rules":[{"every":"day","at":"08:00"},{"every":"day","at":"19:00"}]} · {"rules":[{"every":"week","days":[1,3],"at":"09:00"}]} (월=1~일=7) · {"rules":[{"every":"date","dates":["2026-12-24"],"at":"09:00"}]} (그 날짜만) · {"rules":[{"every":"interval","minutes":180,"m":15}]} (minutes 1~1440분마다, m 0시부터 몇 분 0~59). 규칙 여러 개 = 하나라도 맞으면 돎';

// 도구 입력 JSON 스키마 (11-29 G): AI가 형식을 글 설명보다 잘 따름. 위 검사(cleanWhen·checkPlan)와 같은 상수에서 만듦 → 어긋나지 않게 (tests/plan_engine G12가 견줌)
const AT = { type: 'string', pattern: HHMM_SRC, description: 'HH:MM (24시간)' };
export const WHEN_SCHEMA = { type: 'object', description: '언제 (규칙 1개 이상, 하나라도 맞으면 돎)', properties: { rules: { type: 'array', minItems: 1, items: { oneOf: [
  { type: 'object', properties: { every: { const: 'day' }, at: AT }, required: ['every', 'at'], additionalProperties: false },
  { type: 'object', properties: { every: { const: 'week' }, days: { type: 'array', items: { type: 'integer', minimum: 1, maximum: 7 }, minItems: 1, description: '월=1 ~ 일=7' }, at: AT }, required: ['every', 'days', 'at'], additionalProperties: false },
  { type: 'object', properties: { every: { const: 'date' }, dates: { type: 'array', items: { type: 'string', pattern: YMD_SRC }, minItems: 1, description: 'YYYY-MM-DD (그 날짜만)' }, at: AT }, required: ['every', 'dates', 'at'], additionalProperties: false },
  { type: 'object', properties: { every: { const: 'interval' }, minutes: { type: 'integer', minimum: 1, maximum: 1440, description: '몇 분마다 (3시간 = 180)' }, m: { type: 'integer', minimum: 0, maximum: 59, description: '0시부터 몇 분 어긋나게 (없으면 0)' } }, required: ['every', 'minutes'], additionalProperties: false },
] } } }, required: ['rules'], additionalProperties: false };
const ITEM_SCHEMA = { type: 'object', properties: { type: { enum: ITEM_TYPES, description: itemDefs(tAi).map((d) => `${d.type} ${d.name}: ${d.desc}`).join(' · ') }, label: { type: 'string', maxLength: LABEL_MAX, description: 'blank의 칸 이름 (blank면 필수) · rule의 라벨 (스킬·금지·필수 등, 없어도 됨)' }, optional: { type: 'boolean', description: 'blank만: true = 빈칸(선택, 비워도 시작) · 없음·false = 빈칸(필수, 채워야 시작)' }, format: { enum: FORM_TYPES, description: 'blank만: 입력 형식 (없으면 text)' }, options: { type: 'array', maxItems: FORM_OPTIONS_MAX, items: { type: 'string', maxLength: OPTION_MAX }, description: 'blank의 format이 choice·multi일 때 보기 (값 = 고른 보기 글)' }, text: { type: 'string' } }, required: ['type', 'text'] };
const NODE_SCHEMA = { type: 'object', properties: {
  id: { type: 'string', pattern: ID_SRC, description: '영문·숫자·_·-' },
  kind: { enum: KINDS, description: 'start 시작점(하나 이상, 단계 아님) · step 단계 · branch 갈래(출구 yes·no, 조건은 query)' },
  name: { type: 'string', maxLength: NAME_MAX },
  pause: { type: 'boolean', description: 'true = 그 단계 뒤 주인 확인 (멈춤)' },
  answer: { enum: ANSWERS, description: 'step만: 답변 형식. short = 필요한 말만 짧게. 없으면 그냥 답변 (기본)' },
  model: { type: 'string', pattern: MODEL_RE.source, description: 'step·branch만: 이 노드만 쓸 모델 이름. 주인이 그 모델을 말했을 때만 적는다. 없으면 대화 설정 따름 (기본)' },
  effort: { enum: EFFORTS, description: 'step·branch만: 이 노드만 쓸 생각 깊이. 없으면 대화 설정 따름 (기본)' },
  items: { type: 'array', items: ITEM_SCHEMA, description: 'step·branch의 항목 (start는 비움)' },
  when: { ...WHEN_SCHEMA, description: 'start만: 언제 (Automation)' },
  hook: { ...HOOK_SCHEMA, description: 'start만: 노션에서 일이 생기면 시작 (Automation). when과 같이 있어도 됨 (둘 중 하나로 시작)' },
}, required: ['id', 'kind'] };
const EDGE_SCHEMA = { type: 'object', properties: {
  from: { type: 'array', prefixItems: [{ type: 'string', description: '출발 노드 id' }, { enum: ['out', 'yes', 'no'], description: 'start·step = out, branch = yes·no' }], minItems: 2, maxItems: 2 },
  to: { type: 'array', prefixItems: [{ type: 'string', description: '도착 노드 id' }, { const: 'in' }], minItems: 2, maxItems: 2 },
}, required: ['from', 'to'] };
export const PLAN_SCHEMA = { type: 'object', description: 'workflow 그림. 모든 노드는 시작점(어느 것이든)에서 화살표로 닿아야 함. 한 출구에 화살표 여러 개 = 병렬. 위치(pos)는 쓰지 않음', properties: {
  nodes: { type: 'array', minItems: 1, items: NODE_SCHEMA },
  edges: { type: 'array', items: EDGE_SCHEMA },
}, required: ['nodes', 'edges'] };
// 같은 요일·날짜 규칙 묶음 = 한 칸 (화면 '언제' 창의 칸과 같은 묶음, 시각은 늘어놓음): [{key, every, days?|dates?, ats:[…]} | {interval 규칙}]
export const whenBlocks = (w) => {
  const out = [];
  for (const r of cleanWhen(w)?.rules || []) {
    if (r.every === 'interval') { out.push(r); continue; }
    const key = r.every + ':' + (r.days || r.dates || []).join(','), b = out.find((x) => x.key === key);
    if (b) b.ats = [...b.ats, r.at].sort(); else out.push({ key, every: r.every, ...(r.days ? { days: r.days } : {}), ...(r.dates ? { dates: r.dates } : {}), ats: [r.at] });
  }
  return out;
};
const hm = (at) => at.replace(/^0(\d)/, '$1'); // 09:00 → 9:00
const blockText = (b, tr) => {
  if (b.every === 'interval') return b.minutes % 60 ? tr('when.everyMinutes', { n: b.minutes }) : tr('when.everyHours', { n: b.minutes / 60, m: b.m ? ` :${String(b.m).padStart(2, '0')}` : '' });
  const ats = b.ats.map(hm).join(', '), D = tr('when.days').split(',');
  if (b.every === 'day') return tr('when.everyDay', { at: ats });
  if (b.every === 'date') return tr('when.onDates', { dates: b.dates.map((x) => tr('when.date', { m: +x.slice(5, 7), d: +x.slice(8) })).join('·'), at: ats });
  return b.days.join() === '1,2,3,4,5' ? tr('when.weekdays', { at: ats }) : tr('when.everyWeek', { days: b.days.map((d) => D[d - 1]).join('·'), at: ats });
};
// tr = 화면이면 t(기본), AI에게 가는 글이면 tAi
export const whenText = (w, tr = t) => whenBlocks(w).map((b) => blockText(b, tr)).join(' · '); // 칸마다 글 → ' · ' (옛 제안 카드·초안의 옛 모양도 cleanWhen이 받음)
const bendOf = (b) => (b && Number.isFinite(b.dx) && Number.isFinite(b.dy) ? { dx: Math.max(-5000, Math.min(5000, b.dx)), dy: Math.max(-5000, Math.min(5000, b.dy)) } : null); // 사람이 끌어 둔 화살표 꺾임 (편집기)
const hasText = (n) => n.kind === 'step' && n.items.some((i) => i.text.trim());
const pin = (x) => (x?.pinned === true ? { pinned: true } : {}); // 고정(pin): 열 때 그것에 맞춰 시작 (시작점·단계·갈래·메모, 화면 표시만, AI 규격엔 없음). true만 받음

// 검사·정리 → { plan } | { error: 한 줄 (AI·사람에게 그대로 보여 줌) }
export function checkPlan(raw) {
  const bad = (error) => ({ error });
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return bad('plan은 {nodes, edges} 객체');
  const rn = Array.isArray(raw.nodes) ? raw.nodes : [], re = Array.isArray(raw.edges) ? raw.edges : [];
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
      const hook = cleanHook(n.hook);
      if (hook === undefined) return bad(`시작점 hook 형식: null 또는 {"source":"notion","events":[${HOOK_EVENTS.notion.map((e) => `"${e}"`).join('|')}],"db":"노션 DB 주소(없어도 됨)"}`);
      x = { id, kind, ...(when ? { when } : {}), ...(hook ? { hook } : {}), items: [], ...pos, ...pin(n) }; // 시작점 아이콘 = 종류(시계 when·지구본 hook)로 정해짐, icon 칸 없음
    } else {
      const items = Array.isArray(n.items) ? n.items : [];
      const name = String(n.name || '').trim().slice(0, NAME_MAX);
      const answer = n.answer === 'none' ? 'short' : n.answer; // 옛 생략 = 짧게 (12-14)
      if (answer != null && answer !== '' && (kind !== 'step' || !ANSWERS.includes(answer))) return bad(`노드 ${id}: answer는 step만 ${ANSWERS.join('·')} (없으면 그냥 답변)`);
      if (n.model != null && n.model !== '' && !isModel(n.model)) return bad(`노드 ${id}: model은 모델 이름 (없으면 대화 설정 따름)`);
      if (n.effort != null && n.effort !== '' && !isEffort(n.effort)) return bad(`노드 ${id}: effort는 ${EFFORTS.join('·')} (없으면 대화 설정 따름)`);
      if (n.icon != null && n.icon !== '' && !ICON.test(n.icon)) return bad(`노드 ${id}: icon은 아이콘 이름 (영문 소문자·숫자·-)`);
      x = { id, kind, ...(name ? { name } : {}), ...(n.icon ? { icon: n.icon } : {}), ...(n.pause ? { pause: true } : {}), ...(answer ? { answer } : {}), ...(n.model ? { model: n.model } : {}), ...(n.effort ? { effort: n.effort } : {}), ...(+n.est > 0 ? { est: Math.min(36000, Math.round(+n.est)) } : {}), // est = 예상 초 (Workflows 꾸러미, 진행 막대)
        items: items.map(cleanItem), ...pos, ...pin(n) };
    }
    nodes.push(x); byId.set(id, x);
  }
  const starts = nodes.filter((n) => n.kind === 'start');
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
  const memos = cleanMemos(raw.memos);
  let plan = { nodes, edges, ...(memos.length ? { memos } : {}) };
  if (!starts.length) plan = withStart(plan);
  const reach = reachable(plan);
  const lost = plan.nodes.filter((n) => !reach.has(n.id));
  if (lost.length) return bad(`시작점에서 닿지 않는 노드: ${lost.slice(0, 8).map((n) => (n.name ? `${n.id}(${n.name})` : n.id)).join(', ')}${lost.length > 8 ? ` 외 ${lost.length - 8}개` : ''}. 화살표로 잇거나 지운다`);
  return { plan };
}
// 배경 메모 정리 (노드 v2 N1): 흐름이 아니라 틀린 메모는 빼고 workflow는 그대로 (오류 아님). checkPlan·꾸러미(wfpack)가 같이 씀
export function cleanMemos(raw) {
  const memos = [], size = (v) => Math.max(40, Math.min(2000, Math.round(+v) || 200));
  for (const m of Array.isArray(raw) ? raw : []) {
    const id = String(m?.id ?? ''), p = m?.pos;
    if (!ID.test(id) || memos.some((x) => x.id === id) || !p || !Number.isFinite(+p.x) || !Number.isFinite(+p.y)) continue;
    memos.push({ id, text: String(m.text ?? ''), pos: { x: Math.round(+p.x), y: Math.round(+p.y) }, w: size(m.w), h: size(m.h), ...(MEMO_COLORS.includes(m.color) ? { color: m.color } : {}), ...(MEMO_SIZES.includes(m.size) ? { size: m.size } : {}), ...pin(m) });
  }
  return memos;
}
export const isIcon = (s) => typeof s === 'string' && ICON.test(s);
// 시작점(모두, planStarts)에서 화살표로 닿는 노드 id (11-29 C6: 편집기가 안 이은 노드를 흐리게, 번호 없음)
export function reachable(plan) {
  const s = planStarts(plan), seen = new Set(s.map((x) => x.id)), st = s.map((x) => x.id);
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
  const s = plan.nodes.some((n) => n.kind === 'start'), shift = s ? START_GAP - LAYOUT.dx : 0; // 시작점 다음 열이 START_GAP에서 시작
  const next = new Map(); // 열마다 다음 노드의 y: LAYOUT.dy 간격 (캔버스 노드 = 글 길이와 상관없이 같은 크기의 아이콘 노드, N2)
  return { ...plan, nodes: plan.nodes.map((n) => { const c = col.get(n.id) ?? 0, y = next.get(c) || 0; next.set(c, y + LAYOUT.dy); return { ...n, pos: { x: n.kind === 'start' ? 0 : c * LAYOUT.dx + shift, y } }; }) };
}
