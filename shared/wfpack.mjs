// workflow 꾸러미 규격 v0 (11-27 E단계, docs/specs/build-plan-v1.md E). 서버(server/wfcatalog.mjs)·시험이 같이 씀
// 위치: 공식 = <저장소>/workflows/built/<id>/<version>/workflow.json (함께 배포) · 다운로드 = <데이터 폴더>/workflows/<id>/<version>/ (Community, J단계)
// workflow.json
//   id 'acora.meeting-todo' (소문자·숫자·점·하이픈, 2단 이상) · version '1.0.0' · title 1~40자 · summary 하는 일 한 줄 (≤120자)
//   industries [INDUSTRY 키] (비면 기본 업무) · rec 추천 탭에 보일지 · rank 목록 순서 (작을수록 앞, 기본 500) · time {min, max} 분 (예상, 실측 전 추정) · unit 시간 앞말 ('5종목' 등, 선택)
//   setup [준비물] (비면 '설정 없음') · does [[하는 일, true|false]] (내 PC에서 하는 일 · 안 하는 일) · result {cols:[열 이름 3개], kind, ex: 결과물 예시 (대화 글 형식 — ```ui 묶음·마크다운 표, 화면 미리보기 + 바로 써보기 때 마지막 단계의 '결과물 틀')}
//   plan {nodes, edges} = 단계 그림 (입력칸 workflow와 같은 형식, server/agents/workspace.mjs cleanPlan) · 노드 est = 예상 초
//   빈칸 = 항목 type 'blank' + label (+ optional, 바로 써보기에서 사람이 채움) · author ('' = 공식) · official (공식 폴더만 true)
//   항목 type = 칸 태그 원본 shared/plan.mjs (v6 U8). 옛 태그(url·ban)도 받아 itemType으로 바꿔 읽음 → 공식 꾸러미 파일은 판을 올리지 않음
import { ANSWERS, knownItemType, itemType, itemOptional } from './plan.mjs'; // 답변 형식 값 (12-02 T7)
export const INDUSTRIES = [['invest', '투자'], ['pe', '사모펀드'], ['blog', '블로그'], ['creator', '인플루언서'], ['shop', '자영업'], ['marketing', '마케팅'], ['sales', '영업'], ['hr', '인사']];
export const IND_KEYS = INDUSTRIES.map(([k]) => k);
export const DEFAULT_TABS = ['invest', 'blog']; // 처음 보이는 업종 탭 (사람이 (+)로 바꿈)
export const PACK_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*)+$/;
export const PACK_VERSION = /^\d{1,6}\.\d{1,6}\.\d{1,6}$/;
export const EX_MAX = 3600; // 결과물 예시 글 (레퍼런스 항목 4000자 안에 머리말과 같이 들어가게)
const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

// 검사·정리: 통과하면 정리한 꾸러미, 아니면 { error }
export function checkPack(m, { official = false, id = null, version = null } = {}) {
  const bad = (why) => ({ error: why });
  if (!m || typeof m !== 'object' || Array.isArray(m)) return bad('workflow.json이 객체가 아님');
  if (typeof m.id !== 'string' || m.id.length > 80 || !PACK_ID.test(m.id)) return bad('id 형식');
  if (id && m.id !== id) return bad('id가 폴더 이름과 다름');
  if (!official && /^acora\./.test(m.id)) return bad('acora.* 는 공식만');
  if (typeof m.version !== 'string' || !PACK_VERSION.test(m.version)) return bad('version 형식 (1.0.0)');
  if (version && m.version !== version) return bad('version이 폴더 이름과 다름');
  const title = str(m.title, 41);
  if (!title || title.length > 40) return bad('title 1~40자');
  const t = m.time || {}, min = Math.round(+t.min), max = Math.round(+t.max);
  if (!(min >= 1 && max >= min && max <= 600)) return bad('time {min, max} 분 (1~600)');
  const nodes = Array.isArray(m.plan?.nodes) ? m.plan.nodes : [], edges = Array.isArray(m.plan?.edges) ? m.plan.edges : [];
  if (!nodes.length || nodes.length > 40) return bad('plan 단계 1~40개');
  const ids = new Set();
  for (const n of nodes) {
    if (typeof n?.id !== 'string' || !/^[\w-]{1,40}$/.test(n.id) || ids.has(n.id)) return bad('단계 id 형식·중복');
    ids.add(n.id);
    if (!Array.isArray(n.items) || n.items.some((i) => !knownItemType(i?.type) || typeof i.text !== 'string')) return bad(`단계 ${n.id}: 항목 형식`);
  }
  for (const e of edges) if (!ids.has(e?.from?.[0]) || !ids.has(e?.to?.[0])) return bad('화살표가 없는 단계를 가리킴');
  const clean = {
    id: m.id, version: m.version, title, summary: str(m.summary, 120),
    industries: (Array.isArray(m.industries) ? m.industries : []).filter((x) => IND_KEYS.includes(x)),
    rec: m.rec === true, rank: Number.isInteger(m.rank) && m.rank >= 0 && m.rank <= 999 ? m.rank : 500, time: { min, max, ...(official && typeof t.measured === 'string' ? { measured: t.measured.slice(0, 60) } : {}) }, unit: str(m.unit, 20),
    setup: (Array.isArray(m.setup) ? m.setup : []).map((x) => str(x, 30)).filter(Boolean).slice(0, 5),
    does: (Array.isArray(m.does) ? m.does : []).filter((x) => Array.isArray(x) && str(x[0], 40)).map((x) => [str(x[0], 40), x[1] === true]).slice(0, 8),
    result: { cols: (Array.isArray(m.result?.cols) ? m.result.cols : []).map((x) => str(x, 20)).filter(Boolean).slice(0, 4), kind: str(m.result?.kind, 30), ex: typeof m.result?.ex === 'string' ? m.result.ex.slice(0, EX_MAX) : '' },
    plan: {
      nodes: nodes.map((n, i) => ({ id: n.id, kind: n.kind === 'branch' || n.kind === 'start' ? n.kind : 'step', ...(str(n.name, 60) ? { name: str(n.name, 60) } : {}), ...(n.pause ? { pause: true } : {}), // start = 시작점 (11-28 C1, 없으면 읽을 때 붙음) · name·pause는 주석 뒤에 묻혀 빠지던 것 되살림 (12-02)
        ...(+n.est > 0 ? { est: Math.min(36000, Math.round(+n.est)) } : {}), ...(n.kind === 'step' && ANSWERS.includes(n.answer) ? { answer: n.answer } : {}), // 답변 형식 (12-02 T7)
        items: n.items.slice(0, m.result?.ex ? 19 : 20).map((it) => { const type = itemType(it.type); return { type, ...(type === 'blank' && str(it.label, 30) ? { label: str(it.label, 30) } : {}), ...(type === 'blank' ? { optional: itemOptional(it) } : {}), text: String(it.text).slice(0, 4000) }; }),
        pos: { x: Math.round(+n.pos?.x || i * 300), y: Math.round(+n.pos?.y || 0) } })),
      edges: edges.map((e) => ({ from: [e.from[0], e.from[1] === 'yes' || e.from[1] === 'no' ? e.from[1] : 'out'], to: [e.to[0], 'in'] })),
    },
    author: official ? '' : str(m.author, 40), official,
  };
  return clean;
}

// 빈칸 목록 (바로 써보기 양식): [{node, i, label, text}]
export const packBlanks = (plan) => plan.nodes.flatMap((n) => n.items.map((it, i) => (itemType(it.type) === 'blank' ? { node: n.id, i, label: it.label || '메모', text: it.text, optional: itemOptional(it) } : null)).filter(Boolean));
// 시간 표기: '1~3분' · '5종목 2~4분'
// 시간 툴팁: 공식 꾸러미만 실측 표기 (time.measured = '진짜 Claude 3회 실측 (11-27)' 등), 그 밖은 작성자 예상
export const timeTip = (p) => (p.time?.measured ? `실측: ${p.time.measured}` : '예상 (실측 전)');
export const timeText = (p) => `${p.unit ? p.unit + ' ' : ''}${p.time.min === p.time.max ? p.time.min : `${p.time.min}~${p.time.max}`}분`;
// 바로 써보기 계획: 끝 단계(나가는 화살표 없는 단계)마다 결과물 틀(결과 칸 out, v6 U8)을 붙임. 예시가 없으면 그대로
export const RESULT_HEAD = '결과물 틀: 대화에 보여 줄 결과는 아래 예시와 같은 모양(같은 ```ui 묶음·표·순서)으로 쓴다. 값·행 수는 실제 결과로 바꾸고, 예시의 숫자·이름은 쓰지 않는다.';
export function planWithResult(p) {
  if (!p.result?.ex) return p.plan;
  const ends = new Set(p.plan.nodes.filter((n) => n.kind === 'step' && !p.plan.edges.some((e) => e.from[0] === n.id)).map((n) => n.id));
  return { ...p.plan, nodes: p.plan.nodes.map((n) => (ends.has(n.id) ? { ...n, items: [...n.items, { type: 'out', text: `${RESULT_HEAD}
${p.result.ex}` }] } : n)) };
}
