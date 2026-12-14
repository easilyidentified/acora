// workflow 꾸러미 규격 v1 (v7 12-03, docs/specs/next-build-v7.md). 서버(server/wfcommunity.mjs)·화면·시험이 같이 씀
// 꾸러미는 서버(Supabase workflows.pack)에만 있음. PC에 받아 두지 않음 (바로 써보기 = wf-start가 서버에서 읽어 대화에 실음)
// workflow.json
//   id 'u1a2b3c4.wxyz' (소문자·숫자·점·하이픈, 2단 이상, acora.* 안 씀) · version '1.0.0' · title 1~40자 · summary 하는 일 한 줄 (≤120자)
//   types [TYPES 키] 작업 유형 · time {min?, max?} 분(1~600, min ≤ max, 하나만도 됨) 또는 null(= 요청에 따라 다름, 작성자 예상) (v9 E1)
//   plan {nodes, edges} = 단계 그림 (입력칸 workflow와 같은 형식, shared/plan.mjs) · 노드 est = 예상 초
//   빈칸 = 항목 type 'blank' + label (+ optional, 바로 써보기에서 사람이 채움). 작성자 이름은 꾸러미에 없음 = 서버 profiles(nickname)에서 읽음 (v9 B2)
//   readme 소개 md 하나 (≤ README_MAX, 패널·크게 보기). 그림·첨부 주소 = 아래 주소 종류 표 (올린 꾸러미는 community:만)
//   항목 type = 칸 태그 원본 shared/plan.mjs (v6 U8). 옛 태그(url·ban)도 받아 itemType으로 바꿔 읽음
import { t, tAi } from './i18n/index.mjs';
import { badName } from './names.mjs';
import { ANSWERS, KINDS, itemDefs, knownItemType, itemType, itemOptional, cleanItem, planCols, isModel, isEffort, isIcon, cleanMemos } from './plan.mjs';
// 작업 유형 원본 하나 (v7 W1 · v13 7개): Community 탭 · 카드 · 올리기 칩 · 도우미 · Supabase types 칸 (supabase/005_community.sql 같은 7개, workflow·skill 같이 씀)
//   이름 = 사전 wftype.<key> (v15 4-1). tr = 화면이면 t(기본), AI에게 가는 글이면 tAi
export const TYPE_KEYS = ['research', 'marketing', 'sales', 'ops', 'dev', 'design', 'video'];
export const types = (tr = t) => TYPE_KEYS.map((k) => [k, tr(`wftype.${k}`)]);
export const cleanTypes = (v) => [...new Set((Array.isArray(v) ? v : []).filter((k) => TYPE_KEYS.includes(k)))];
export const PACK_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*)+$/;
export const PACK_VERSION = /^\d{1,6}\.\d{1,6}\.\d{1,6}$/;
export const README_MAX = 200 * 1024; // 소개 md (바이트)
// 기본 소개 양식 (v13): ## 7개 = 사이트 페이지 순서 (강제 아님). 올리기 창 · AI 도구 workflow_upload_draft가 같이 읽음
//   블록 둘은 소개 글 속 빈 코드 블록: ```workflow = 이 꾸러미 단계 그림 (앱 = 캔버스, 사이트 = 도식) · ```prompt = 채팅용 프롬프트 (사이트에만 보임, 앱 설명 창은 안 그림)
export const README_HEADS = ['결과물', '작동 방식', '프롬프트 만들기', '왜 이 방법인가', '내 상황에 맞게 쓰기', '쓰기 전에', '참고'];
const HEAD_BLOCK = { '작동 방식': 'workflow', '프롬프트 만들기': 'prompt' };
const fence = (lang, body = '') => `\`\`\`${lang}\n${body ? `${body}\n` : ''}\`\`\``;
// 기본 소개 글: prompt = 프롬프트 블록에 미리 넣을 글 (올리기 창 = planPrompt(고른 workflow))
export const readme0 = (prompt = '') => README_HEADS.map((h) => `## ${h}\n${HEAD_BLOCK[h] ? `\n${fence(HEAD_BLOCK[h], HEAD_BLOCK[h] === 'prompt' ? prompt : '')}\n` : ''}`).join('\n');
// 소개 글 속 프롬프트 블록 글 (없으면 '') — 사이트 생성기·시험
export const promptOf = (readme) => (/^```prompt[^\n]*\n([\s\S]*?)^```[ \t]*$/m.exec(String(readme || ''))?.[1] || '').trim();
// workflow가 쓰는 skill (v13 D3): 꾸러미 skills = GitHub 저장소 'owner/repo' 목록 (소문자). 등록된 skill(skills 표 repo)과 맞으면 화면에서 이어짐
export const SKILL_REPO = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;
export const SKILLS_MAX = 8;
export const cleanSkills = (v) => [...new Set((Array.isArray(v) ? v : []).filter((x) => typeof x === 'string' && SKILL_REPO.test(x.trim())).map((x) => x.trim().toLowerCase()))].slice(0, SKILLS_MAX);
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
export const timeText = (x, tr = t) => (x?.min && x?.max ? (x.min === x.max ? tr('wftime.exact', { min: x.min }) : tr('wftime.range', { min: x.min, max: x.max })) : x?.max ? tr('wftime.upTo', { max: x.max }) : x?.min ? tr('wftime.from', { min: x.min }) : tr('wftime.varies'));
// 메일 인증번호 (v19 A1): 자릿수는 Supabase 설정을 따름 (6~10자리 숫자). 서버(verify)·화면(입력칸·[확인])이 같이 씀
export const CODE_MAX = 10;
export const CODE_RE = new RegExp(`^\\d{6,${CODE_MAX}}$`);
// 닉네임 (v9 B1 → v19 A3): 이름 규칙 원본 하나 = shared/names.mjs (agent 이름과 같음, 금지어 없음). 통과 = 다듬은 글, 아니면 오류 코드
export const nickOf = (v) => { const s = typeof v === 'string' ? v.trim() : ''; return badName(s) ? { error: 'INVALID_NICK' } : { nick: s }; };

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
  if (!nodes.length) return bad('plan 단계 1개 이상'); // 단계·항목 개수 상한 없음 (12-14, 크기 안전선 = PACK_MAX)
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
      nodes: nodes.map((n, i) => ({ id: n.id, kind: n.kind === 'branch' || n.kind === 'start' ? n.kind : 'step', ...(str(n.name, 60) ? { name: str(n.name, 60) } : {}), ...(n.kind !== 'start' && isIcon(n.icon) ? { icon: n.icon } : {}), ...(n.pause ? { pause: true } : {}), // start = 시작점 (11-28 C1, 없으면 읽을 때 붙음)
        ...(+n.est > 0 ? { est: Math.min(36000, Math.round(+n.est)) } : {}), ...(n.kind === 'step' && (ANSWERS.includes(n.answer) || n.answer === 'none') ? { answer: n.answer === 'none' ? 'short' : n.answer } : {}), // 답변 형식 (12-02 T7, 옛 생략 = 짧게 12-14)
        ...(n.kind !== 'start' && isModel(n.model) ? { model: n.model } : {}), ...(n.kind !== 'start' && isEffort(n.effort) ? { effort: n.effort } : {}), // 노드의 모델·생각 깊이 (v19 E, 받는 사람에게 그 모델이 없으면 그 단계에서 한 줄 오류 → 노드 메뉴 '대화 설정 따름')
        items: n.items.map(cleanItem), // 항목 정리 = checkPlan과 같은 함수 (shared/plan.mjs cleanItem)
        pos: { x: Number.isFinite(+n.pos?.x) ? Math.round(+n.pos.x) : i * 300, y: Math.round(+n.pos?.y || 0) } })), // x 0도 그대로 (위치 없을 때만 옆으로 늘어놓음)
      edges: edges.map((e) => ({ from: [e.from[0], e.from[1] === 'yes' || e.from[1] === 'no' ? e.from[1] : 'out'], to: [e.to[0], 'in'] })),
      ...(cleanMemos(m.plan?.memos).length ? { memos: cleanMemos(m.plan.memos) } : {}),
    },
    readme, skills: cleanSkills(m.skills),
  };
}

// skill 한 줄 규격 (v13 D2, Supabase skills 표 = 주인이 등록): id 'skill.<이름>' (PACK_ID를 지남 → Saved·신뢰·그림 주소를 그대로 씀) · repo 'owner/repo' · ref 등록한 커밋 40자
//   plugin = 저장소 안 플러그인 이름 (등록 도구가 설치 검사와 같은 함수로 찾아 적음) · readme = workflow와 같은 md (## 절)
export const SKILL_ID = /^skill\.[a-z0-9]+(?:-[a-z0-9]+)*$/;
export function checkSkill(x) {
  const bad = (why) => ({ error: why });
  if (!x || typeof x !== 'object' || Array.isArray(x)) return bad('skill이 객체가 아님');
  if (typeof x.id !== 'string' || x.id.length > 80 || !SKILL_ID.test(x.id)) return bad('id 형식 (skill.<이름>)');
  if (typeof x.repo !== 'string' || !SKILL_REPO.test(x.repo)) return bad('repo 형식 (owner/repo)');
  if (typeof x.ref !== 'string' || !/^[0-9a-f]{40}$/.test(x.ref)) return bad('ref = 커밋 40자');
  const plugin = str(x.plugin, 81); if (!plugin || plugin.length > 80) return bad('plugin 이름');
  const title = str(x.title, 41); if (!title || title.length > 40) return bad('title 1~40자');
  const readme = typeof x.readme === 'string' ? x.readme : '';
  if (bytes(readme) > README_MAX) return bad(`readme ${README_MAX / 1024}KB 이하`);
  return { id: x.id, repo: x.repo.toLowerCase(), ref: x.ref, plugin, title, summary: str(x.summary, 120), types: cleanTypes(x.types), readme };
}

// 단계 그림 → 채팅용 프롬프트 글 (v13, 규칙으로만 바꿈). 어느 AI 앱에나 붙여 쓰는 글 · 빈칸 = {{칸 이름}} (사이트가 입력칸으로 바꿈)
//   쓰는 곳: 올리기 창이 프롬프트 블록에 미리 채움 (작성자가 고침) · 사이트 생성기는 블록 글만 보여 줌
export function planPrompt({ title = '', summary = '', plan }) {
  const { order } = planCols(plan), idx = new Map(order.map((n, i) => [n.id, i])), steps = order.filter((n) => n.kind !== 'start');
  const num = new Map(steps.map((n, i) => [n.id, i + 1])), and = (ids) => ids.map((i) => `${num.get(i)}단계`).join('와 ');
  const fwd = (e) => idx.get(e.to[0]) > idx.get(e.from[0]);
  const blanks = [...new Set(packBlanks(plan).map((b) => b.label))], pauses = steps.some((n) => n.pause), loops = steps.some((n) => n.kind === 'branch');
  const out = ['아래 업무 방식대로 일해 줘.', '', ...(title ? [`목표: ${title}`] : []), ...(summary ? [summary] : []), ...(title || summary ? [''] : [])];
  if (blanks.length) out.push('[입력]', ...blanks.map((l) => `- ${l}: {{${l}}}`), '');
  out.push('[진행 방식]', `- 아래 ${steps.length}단계를 순서대로 진행해. 단계가 끝날 때마다 한 일을 세 줄 안으로 보고하고 바로 다음 단계로 넘어가.`,
    pauses ? "- '확인' 표시가 있는 단계 뒤에서만 멈추고 내 답을 기다려. 다른 곳에서는 묻지 말고 이어 가." : '- 중간에 묻지 말고 끝까지 진행해.',
    ...(loops ? ['- 확인 단계의 조건을 채우지 못하면 적힌 단계로 돌아가 다시 해. 대충 끝내지 마.'] : []), '- 한 번에 다 못 하면 어디까지 했는지 밝히고, 내가 "계속"이라고 하면 이어서 해.');
  for (const n of steps) {
    const o = plan.edges.filter((e) => e.from[0] === n.id && num.has(e.to[0])), to = (port) => o.filter((e) => e.from[1] === port).map((e) => e.to[0]);
    const inn = plan.edges.filter((e) => e.to[0] === n.id && num.has(e.from[0]) && fwd(e)).map((e) => e.from[0]), next = to('out'), branch = n.kind === 'branch';
    out.push('', `## ${num.get(n.id)}단계${branch ? ' (확인)' : ''}. ${n.name || '단계'}${n.pause ? ' [확인]' : ''}`);
    if (inn.length > 1) out.push(`${and(inn)}의 결과를 합쳐서 시작합니다.`);
    for (const d of itemDefs(tAi)) {
      const its = (n.items || []).filter((x) => itemType(x.type) === d.type && (d.type === 'blank' || String(x.text || '').trim())); if (!its.length) continue;
      out.push(`${branch && d.type === 'query' ? '조건' : d.type === 'blank' ? '입력' : d.name}:`, ...its.map((x) => (d.type === 'blank' ? `- ${x.label || '메모'}: {{${x.label || '메모'}}}` : `- ${String(x.text).trim().split('\n').join('\n  ')}`)));
    }
    const after = branch ? [to('yes').length && `그렇다면 ${and(to('yes'))}로 넘어갑니다.`, to('no').length && `아니라면 ${and(to('no'))}로 돌아가 다시 진행합니다.`].filter(Boolean)
      : next.length > 1 ? [`다음 ${and(next)}는 서로 따로 진행합니다.`] : next.length === 1 && num.get(next[0]) !== num.get(n.id) + 1 ? [`다음은 ${num.get(next[0])}단계입니다.`] : [];
    if (n.pause) after.push('이 단계가 끝나면 결과를 보여 주고, 내가 확인할 때까지 기다립니다.');
    if (after.length) out.push(`→ ${after.join(' ')}`);
  }
  return out.join('\n').trim();
}

// 빈칸 목록 (바로 써보기 양식): [{node, i, label, text}]
export const packBlanks = (plan) => plan.nodes.flatMap((n) => n.items.map((it, i) => (itemType(it.type) === 'blank' ? { node: n.id, i, label: it.label || '메모', text: it.text, optional: itemOptional(it), format: it.format || 'text', ...(it.options ? { options: it.options } : {}) } : null)).filter(Boolean));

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
