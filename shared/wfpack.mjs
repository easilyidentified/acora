// workflow 꾸러미 규격 v1 (v7 12-03, docs/specs/next-build-v7.md). 서버(server/wfcommunity.mjs)·화면·시험이 같이 씀
// 꾸러미는 서버(Supabase workflows.pack)에만 있음. PC에 받아 두지 않음 (바로 써보기 = wf-start가 서버에서 읽어 대화에 실음)
// workflow.json
//   id 'u1a2b3c4.wxyz' (소문자·숫자·점·하이픈, 2단 이상, acora.* 안 씀) · version '1.0.0' · title 1~40자 · summary 하는 일 한 줄 (≤120자)
//   types [TYPES 키] 작업 유형 · time {min?, max?} 분(1~600, min ≤ max, 하나만도 됨) 또는 null(= 요청에 따라 다름, 작성자 예상) (v9 E1)
//   plan {nodes, edges} = 단계 그림 (입력칸 workflow와 같은 형식, shared/plan.mjs) · 노드 est = 예상 초
//   빈칸 = 항목 type 'blank' + label (+ optional, 바로 써보기에서 사람이 채움). 작성자 이름은 꾸러미에 없음 = 서버 profiles(nickname)에서 읽음 (v9 B2)
//   readme 소개 md 하나 (≤ README_MAX, 패널·크게 보기). 그림·첨부 주소 = 아래 주소 종류 표 (올린 꾸러미는 community:만)
//   항목 type = 칸 태그 원본 shared/plan.mjs (v6 U8). 옛 태그(url·ban)도 받아 itemType으로 바꿔 읽음
import { ANSWERS, KINDS, knownItemType, itemType, itemOptional } from './plan.mjs'; // 답변 형식 값 (12-02 T7)
// 작업 유형 원본 하나 (v7 W1): Workflows 탭 · 카드 · 올리기 칩 · 도우미 · Supabase types 칸 (supabase/003_readme.sql 같은 5개)
export const TYPES = [['research', '리서치'], ['marketing', '마케팅'], ['sales', '영업·고객'], ['ops', '운영'], ['dev', '툴·개발·데이터']];
export const TYPE_KEYS = TYPES.map(([k]) => k);
export const cleanTypes = (v) => [...new Set((Array.isArray(v) ? v : []).filter((k) => TYPE_KEYS.includes(k)))];
export const PACK_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*)+$/;
export const PACK_VERSION = /^\d{1,6}\.\d{1,6}\.\d{1,6}$/;
export const README_MAX = 200 * 1024; // 소개 md (바이트)
export const README_HEADS = ['활용 목적', '특징', '결과물 미리보기', '단계 상세', '내 PC에서 하는 일']; // 기본 소개 ## 5개 (올리기 창 · AI 도구 workflow_upload_draft)
export const PACK_MAX = 1024 * 1024; // 꾸러미 전체 JSON (바이트, Supabase pack_small과 같은 값)
const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const bytes = (s) => new TextEncoder().encode(s).length;

// 시간 한 값 (v9 E1): {min?, max?} 분 범위 · null = 요청에 따라 다름 · 그 밖 = false (잘못된 값). 둘 다 비면 null
//   읽는 곳 하나: 꾸러미·임시 저장·올리기 입력·Supabase 칸(time_min·time_max → {min, max})
const minute = (v) => (v == null || v === '' ? null : Number.isInteger(+v) && +v >= 1 && +v <= 600 ? +v : false);
export const timeOf = (v) => {
  if (v == null) return null;
  if (typeof v !== 'object' || Array.isArray(v)) return false;
  const min = minute(v.min), max = minute(v.max);
  if (min === false || max === false || (min && max && min > max)) return false;
  return min || max ? { ...(min ? { min } : {}), ...(max ? { max } : {}) } : null;
};
// 시간 표기 원본 하나: 카드·패널·올리기 미리보기·바로 써보기 카드·도우미 → 25~40분 · ~40분 · 25분~ · 요청에 따라 다름
export const timeText = (t) => (t?.min && t?.max ? (t.min === t.max ? `${t.min}분` : `${t.min}~${t.max}분`) : t?.max ? `~${t.max}분` : t?.min ? `${t.min}분~` : '요청에 따라 다름');
// 닉네임 (v9 B1): 2~20자 · 공식처럼 보이는 이름 금지 (supabase 002 author_name_not_official·004 profiles와 같은 규칙). 통과 = 다듬은 글, 아니면 오류 코드
export const NICK_RESERVED = /(acora|아코라|공식|official|anthropic|claude)/i;
export const nickOf = (v) => { const s = typeof v === 'string' ? v.trim() : ''; if (s.length < 2 || s.length > 20 || /\p{Cc}/u.test(s)) return { error: 'INVALID_NICK' }; if (NICK_RESERVED.test(s)) return { error: 'NICK_RESERVED' }; return { nick: s }; };

// 카드 지도 (v7 W4): 노드 id·kind·pos + 화살표, 글 없음. 올릴 때 map 칸을 만들고, 목록에서 받은 map도 같은 함수로 다시 거름
export function packMap(plan) {
  const nodes = (Array.isArray(plan?.nodes) ? plan.nodes : []).filter((n) => typeof n?.id === 'string' && /^[\w-]{1,40}$/.test(n.id)).slice(0, 41)
    .map((n) => ({ id: n.id, kind: KINDS.includes(n.kind) ? n.kind : 'step', pos: { x: Math.round(+n.pos?.x || 0), y: Math.round(+n.pos?.y || 0) } }));
  const ids = new Set(nodes.map((n) => n.id));
  const edges = (Array.isArray(plan?.edges) ? plan.edges : []).filter((e) => ids.has(e?.from?.[0]) && ids.has(e?.to?.[0])).slice(0, 120)
    .map((e) => ({ from: [e.from[0], e.from[1] === 'yes' || e.from[1] === 'no' ? e.from[1] : 'out'], to: [e.to[0], 'in'] }));
  return { nodes, edges };
}

// 검사·정리: 통과하면 정리한 꾸러미, 아니면 { error }
export function checkPack(m, { id = null, version = null } = {}) {
  const bad = (why) => ({ error: why });
  if (!m || typeof m !== 'object' || Array.isArray(m)) return bad('workflow.json이 객체가 아님');
  if (typeof m.id !== 'string' || m.id.length > 80 || !PACK_ID.test(m.id)) return bad('id 형식');
  if (id && m.id !== id) return bad('id가 서버 행과 다름');
  if (/^acora\./.test(m.id)) return bad('acora.* 는 쓰지 않음');
  if (typeof m.version !== 'string' || !PACK_VERSION.test(m.version)) return bad('version 형식 (1.0.0)');
  if (version && m.version !== version) return bad('version이 서버 행과 다름');
  const title = str(m.title, 41);
  if (!title || title.length > 40) return bad('title 1~40자');
  const time = timeOf(m.time); if (time === false) return bad('time = {min, max} 분 (1~600, min ≤ max) 또는 null');
  const readme = typeof m.readme === 'string' ? m.readme : '';
  if (bytes(readme) > README_MAX) return bad(`readme ${README_MAX / 1024}KB 이하`);
  const nodes = Array.isArray(m.plan?.nodes) ? m.plan.nodes : [], edges = Array.isArray(m.plan?.edges) ? m.plan.edges : [];
  if (!nodes.length || nodes.length > 40) return bad('plan 단계 1~40개');
  const ids = new Set();
  for (const n of nodes) {
    if (typeof n?.id !== 'string' || !/^[\w-]{1,40}$/.test(n.id) || ids.has(n.id)) return bad('단계 id 형식·중복');
    ids.add(n.id);
    if (!Array.isArray(n.items) || n.items.some((i) => !knownItemType(i?.type) || typeof i.text !== 'string')) return bad(`단계 ${n.id}: 항목 형식`);
  }
  for (const e of edges) if (!ids.has(e?.from?.[0]) || !ids.has(e?.to?.[0])) return bad('화살표가 없는 단계를 가리킴');
  return {
    id: m.id, version: m.version, title, summary: str(m.summary, 120), types: cleanTypes(m.types), time,
    plan: {
      nodes: nodes.map((n, i) => ({ id: n.id, kind: n.kind === 'branch' || n.kind === 'start' ? n.kind : 'step', ...(str(n.name, 60) ? { name: str(n.name, 60) } : {}), ...(n.pause ? { pause: true } : {}), // start = 시작점 (11-28 C1, 없으면 읽을 때 붙음)
        ...(+n.est > 0 ? { est: Math.min(36000, Math.round(+n.est)) } : {}), ...(n.kind === 'step' && ANSWERS.includes(n.answer) ? { answer: n.answer } : {}), // 답변 형식 (12-02 T7)
        items: n.items.slice(0, 20).map((it) => { const type = itemType(it.type); return { type, ...(type === 'blank' && str(it.label, 30) ? { label: str(it.label, 30) } : {}), ...(type === 'blank' ? { optional: itemOptional(it) } : {}), text: String(it.text).slice(0, 4000) }; }),
        pos: { x: Number.isFinite(+n.pos?.x) ? Math.round(+n.pos.x) : i * 300, y: Math.round(+n.pos?.y || 0) } })), // x 0도 그대로 (위치 없을 때만 옆으로 늘어놓음)
      edges: edges.map((e) => ({ from: [e.from[0], e.from[1] === 'yes' || e.from[1] === 'no' ? e.from[1] : 'out'], to: [e.to[0], 'in'] })),
    },
    readme,
  };
}

// 빈칸 목록 (바로 써보기 양식): [{node, i, label, text}]
export const packBlanks = (plan) => plan.nodes.flatMap((n) => n.items.map((it, i) => (itemType(it.type) === 'blank' ? { node: n.id, i, label: it.label || '메모', text: it.text, optional: itemOptional(it) } : null)).filter(Boolean));

// 그림·첨부 주소 종류 표 하나 (v7 W7 ②): 화면(urlTransform·MdImage·링크·편집기)과 서버(파일 길·올리기)가 같이 읽음
//   media:<id>                                 AI가 받은 사진 (server/media.mjs, 그림만)
//   draft:<planId>/<이름>                       올리기 전 초안 파일 = <데이터 폴더>/wf_drafts/<planId>/<이름> (편집기·올리기 창)
//   community:<사용자 id>/<꾸러미 id>/<n>.<확장자>  올린 workflow 파일 = Supabase Storage wf-media (서버가 받아 흘려보냄, PC 저장 없음)
// 그림 = 화면에 보임 (파일 앞 바이트로 판정, SVG 없음) · 그 밖(첨부) = 내려받기 (Content-Disposition attachment). zip 없음
export const WF_FILES = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', pdf: 'application/pdf', csv: 'text/csv; charset=utf-8',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
export const WF_IMAGES = ['png', 'jpg', 'gif', 'webp'];
export const WF_FILE_MAX = 10 * 1024 * 1024; // 파일 하나 10MB
const EXT = Object.keys(WF_FILES).join('|');
export const PLAN_ID = /^[\w-]{1,80}$/;
export const DRAFT_NAME = new RegExp(`^[a-z0-9]{4,30}\\.(${EXT})$`); // 초안 파일 이름 (서버가 지음)
export const ADDR = {
  media: { re: /^m[0-9a-z]{6,20}$/, url: (v) => `/api/media/${v}` },
  draft: { re: new RegExp(`^[\\w-]{1,80}/[a-z0-9]{4,30}\\.(${EXT})$`), url: (v) => `/api/wf-file/draft/${v}` },
  community: { re: new RegExp(`^[0-9a-f-]{36}/[a-z0-9.-]{3,80}/\\d{1,3}\\.(${EXT})$`), url: (v) => `/api/wf-file/community/${v}` },
};
// 주소 하나 → {kind, value, url, ext, image} 또는 null (모르는 주소 = 그리지 않음)
export function addrOf(src) {
  const m = /^(media|draft|community):(.+)$/.exec(String(src || '')); if (!m || !ADDR[m[1]].re.test(m[2])) return null;
  const ext = m[1] === 'media' ? null : m[2].split('.').pop();
  return { kind: m[1], value: m[2], url: ADDR[m[1]].url(m[2]), ext, image: !ext || WF_IMAGES.includes(ext) };
}
// 글 속 주소 모두 (올리기: draft: → community:로 바꿀 것 찾기)
export const ADDR_IN_TEXT = /\b(?:media|draft|community):[\w./-]*\w/g;
