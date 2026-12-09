// Community 글 번역 (v17, docs/specs/next-build-v17.md): 모양 · 고르기 · 번역 하나
//   DB 칸 (supabase/006_i18n.sql): 원문 title·summary·readme 그대로 + tr = {src, <언어>: {title?, summary?}} + tr_readme = {<언어>: readme}
//   언어 키에는 그 언어가 아닌 원문 칸의 번역만 들어감 (원문 언어는 저장 안 함 = 칸마다 글에서 판정)
//   고르기 pick = 보이는 곳 전부 (Community 목록·패널·Plugins 목록). 바로 써보기는 원문 (실행 내용은 하나)
//   채우기 = tools/i18n-fill.mjs 하나 (workflow·skill 공통, 원문 지문이 바뀐 줄만)
import crypto from 'node:crypto';

export const TR_LANGS = ['ko', 'en'];
const LIMIT = { title: 40, summary: 120 }; // 원문 칸 상한 (schema.sql · 005, 글자 수)
// 번역 상한 = 화면 폭 기준: 한글·한자·전각 = 2칸, 나머지 = 1칸 → 원문 한국어 40자가 차지하는 폭(80칸) 안이면 카드에 같은 만큼 들어감
//   (글자 수로 재면 같은 뜻의 영어가 한국어보다 1.5~2배 길어 늘 넘침 — 12-09 첫 실행 실패 53건 중 대부분)
const width = (s) => { let n = 0; for (const c of s) n += /[ᄀ-ᇿ⺀-鿿가-힣＀-￯]/.test(c) ? 2 : 1; return n; };
const fits = (k, v) => okText(v) && width(v) <= LIMIT[k] * 2;
// 소개 글 한 번 호출 분량: claude 출력 상한 32,000 토큰(기본값) · 한국어 최악 1글자 ≈ 1토큰 → 원문 12,000자면 출력 절반 안 (여유 2배)
export const CHUNK_CHARS = 12000;

// 칸 하나의 언어: 한글이 있으면 ko, 없으면 en (두 언어만 다룸. 언어를 늘리면 이 판정을 바꿔야 함 → 계획 4절)
export const langOf = (s) => (/[가-힣]/.test(String(s || '')) ? 'ko' : 'en');
const other = (l) => (l === 'ko' ? 'en' : 'ko');
export const srcOf = ({ title, summary, readme }) => crypto.createHash('sha256').update(JSON.stringify([title || '', summary || '', readme || ''])).digest('hex').slice(0, 16);

// 앱 언어 lang으로 보이는 글 고르기. readme는 row에 있을 때만 (목록에는 없음)
const okText = (v) => typeof v === 'string' && v.length > 0;
export function pick(row, lang) {
  const t = row?.tr && typeof row.tr === 'object' ? row.tr[lang] || {} : {}, out = {};
  for (const k of Object.keys(LIMIT)) if (k in (row || {})) out[k] = fits(k, t[k]) ? t[k] : row[k];
  if (row && 'readme' in row) { const r = row.tr_readme?.[lang]; out.readme = okText(r) ? r : row.readme; }
  return out;
}

// 형식 같음: 코드 블록(수·안 글자 그대로 = 설치 명령) · 제목 수 · {{빈칸}} · 주소(community:·http) — 번역이 구조를 깨면 버림
const FENCE = /^[ \t]*```/; // 줄 앞 빈칸만 (\s는 앞 빈 줄까지 먹음)
// 줄 단위로 한 번 훑기: 코드 블록 안 줄·밖 줄을 가름 (나누기·검사가 같이 씀)
function lines(s) { let code = false; return s.split(/(?<=\n)/).map((l) => { const f = FENCE.test(l); if (f) code = !code; return { l, code: code || f, fence: f }; }); }
const fences = (s) => { const ls = lines(s); return ls.filter((x) => x.fence).length + '\n' + ls.filter((x) => x.code && !x.fence).map((x) => x.l.replace(/\n$/, '')).join('\n'); };
const heads = (s) => lines(s).filter((x) => !x.code && /^#{1,6} /.test(x.l)).length;
const URL_RE = /(community:|https?:\/\/)[A-Za-z0-9\-._~:/?#@!$&*+,;=%]+/g; // 주소 글자 = ASCII만 (한국어 조사·괄호·따옴표에서 끝남)
const urls = (s) => [...new Set((s.match(URL_RE) || []).map((u) => u.replace(/[.,;:!?]+$/, '')))].sort().join('\n'); // 문장 끝 문장부호 뗌
const set = (s, re) => [...new Set(s.match(re) || [])].sort().join('\n');
export const sameShape = (a, b) => fences(a) === fences(b) && heads(a) === heads(b)
  && set(a, /\{\{[^}]*\}\}/g) === set(b, /\{\{[^}]*\}\}/g) && urls(a) === urls(b);

// 소개 글 나누기: 늘 ## 제목 단위(코드 블록 밖만) → CHUNK_CHARS까지 묶음. 한 절이 넘으면 코드 블록 밖 빈 줄 단위. 합치면 원문 그대로
export function chunks(md) {
  const secs = [], parts = [], cur = []; let size = 0;
  for (const x of lines(md)) { if (!x.code && /^## /.test(x.l) || !secs.length) secs.push([]); secs[secs.length - 1].push(x); }
  const flush = () => { if (cur.length) parts.push(cur.join('')); cur.length = 0; size = 0; };
  const add = (p) => { if (!p) return; if (size + p.length > CHUNK_CHARS) flush(); cur.push(p); size += p.length; };
  for (const sec of secs) {
    const text = sec.map((x) => x.l).join('');
    if (text.length <= CHUNK_CHARS) { add(text); continue; }
    let para = '';
    for (const x of sec) { para += x.l; if (!x.code && x.l.trim() === '') { add(para); para = ''; } }
    add(para);
  }
  flush();
  return parts;
}

const NAME = { ko: 'Korean', en: 'English' };
const SYS = (to) => `You translate Acora community listings into ${NAME[to]}. Translate only human-readable sentences. Keep unchanged: Markdown structure (headings, lists, tables), code blocks and inline code, URLs and addresses (community:..., https://...), {{placeholders}}, product/skill/tool names, and install commands. Do not add or remove content. Answer with JSON only.`;
const S_FIELDS = (keys) => ({ type: 'object', properties: Object.fromEntries(keys.map((k) => [k, { type: 'string' }])), required: keys, additionalProperties: false });
const S_TEXT = S_FIELDS(['text']);

// 한 글 번역. call({system, prompt, schema}) → 객체 또는 null (도구가 넘김: 진짜 = haiku, 시험 = 가짜)
// 돌려줌 {tr, tr_readme, failed: [칸]} — 실패한 칸은 빠짐 (원문으로 보임). 한 번 다시 해 보고도 틀리면 실패, 그 글은 지문을 안 남김
export async function translate(row, call) {
  const tr = { src: srcOf(row) }, tr_readme = {}, failed = [];
  const once = async (fn) => { for (let i = 0; i < 2; i++) { const v = await fn().catch(() => null); if (v != null) return v; } return null; };
  // 제목·요약: 칸마다 반대 언어로, 같은 대상 언어끼리 한 번에. 칸마다 따로 받음 (한 칸이 넘쳐도 맞는 칸은 남김), 안 맞은 칸만 한 번 더
  const byTo = {};
  for (const k of Object.keys(LIMIT)) if (okText(row[k])) (byTo[other(langOf(row[k]))] ||= []).push(k);
  for (const [to, keys] of Object.entries(byTo)) {
    const got = {};
    for (let i = 0; i < 2; i++) {
      const need = keys.filter((k) => !(k in got)); if (!need.length) break;
      const max = (k) => (to === 'ko' ? `${k} <= ${LIMIT[k]} characters` : `${k} <= ${LIMIT[k] * 2} characters`); // 폭 기준 (fits)과 같은 값
      const o = await call({ system: SYS(to), schema: S_FIELDS(need),
        prompt: `Translate each field into ${NAME[to]}. Keep it short; shorten wording if needed but keep the meaning. Limits: ${need.map(max).join(', ')}.\n\n${JSON.stringify(Object.fromEntries(need.map((k) => [k, row[k]])))}` }).catch(() => null);
      for (const k of need) if (fits(k, o?.[k]) && sameShape(row[k], o[k])) got[k] = o[k];
    }
    if (Object.keys(got).length) tr[to] = got;
    failed.push(...keys.filter((k) => !(k in got)));
  }
  // 소개 글: 글 전체의 언어 → 반대 언어, 덩어리마다 형식 검사
  if (okText(row.readme)) {
    const to = other(langOf(row.readme)), out = [];
    for (const part of chunks(row.readme)) {
      if (!part.trim()) { out.push(part); continue; }
      const got = await once(async () => { const o = await call({ system: SYS(to), schema: S_TEXT, prompt: `Translate this Markdown into ${NAME[to]}.\n\n${part}` }); return o && okText(o.text) && sameShape(part, o.text) ? o.text : null; });
      if (got == null) { out.length = 0; failed.push('readme'); break; }
      out.push(/\n$/.test(part) && !/\n$/.test(got) ? got + '\n' : got);
    }
    if (out.length) tr_readme[to] = out.join('');
  }
  if (failed.length) delete tr.src; // 지문 없음 = 다음 번에 다시 시도 (된 칸은 그때까지 보임)
  return { tr, tr_readme, failed };
}
