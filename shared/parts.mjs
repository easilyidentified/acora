// 대화 조각 (11-28 S2·S3, docs/specs/workflow-quote-v0.md 구조 1)
// 사람 글 = 글(text) + 조각(parts) 목록. 조각 종류마다 같은 칸을 채운다:
//   검사(KINDS) · 상한 · AI에게 펼치기(서버 workspace.partsToAI) · 미리보기(화면 src/slots/PartCard.jsx) · 복사(partToClip / clipToPart)
// 새 종류가 생기면 이 칸들만 채운다 (종류별 전용 통로를 따로 만들지 않음)
// 상한은 사용자 쪽 제한이 아니라 이상한 요청만 막는 안전선 (11-28: 인용 길이 상한 없음)
import { cleanPlan } from './plan.mjs';

export const PARTS_MAX = 20; // 글 하나에 붙는 조각 수
export const PART_BYTES_MAX = 256 * 1024; // 조각 하나 (workflow 그림 포함)
export const PASTE_ATTACH = 4096; // 이 글자 수 이상 붙여넣으면 입력 글 대신 인용 조각 (v9 M1, claude.ai 실측 12-04: 4096자부터 첨부)
export const MSG_BODY_MAX = 6 * 1024 * 1024; // 글 + 조각 전체 요청 크기 (서버 readJsonBody)
const MEDIA_ID = /^m[0-9a-z]{6,20}$/; // 사진 미리보기 = 앱 사진 저장소 번호 (server/media.mjs, /api/media/<id>)

const str = (v, n) => (typeof v === 'string' && v.trim() && v.length <= n ? v.trim() : null);
const opt = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const base = (p) => p.split(/[\\/]/).pop();

// 종류별 검사: 고친 조각 | null (거절)
export const KINDS = {
  file: (p) => { const path = str(p.path, 1000); return path && { type: 'file', path, name: opt(p.name, 200) || base(path) }; },
  image: (p) => { const path = str(p.path, 1000); return path && { type: 'image', path, name: opt(p.name, 200) || base(path), ...(MEDIA_ID.test(p.media || '') ? { media: p.media } : {}) }; },
  workflow: (p) => { const plan = cleanPlan(p.plan); return plan && { type: 'workflow', title: opt(p.title, 120) || '이름 없는 workflow', plan }; },
  // 인용 (A2): 다른 대화·화면에서 가져온 글 + 어디서 왔는지(source). 길이 상한은 조각 크기 안전선(PART_BYTES_MAX)만
  quote: (p) => { const text = str(p.text, PART_BYTES_MAX); return text && { type: 'quote', text, ...(opt(p.source, 120) ? { source: opt(p.source, 120) } : {}) }; },
};

// 조각 목록 검사 → { parts } | { error: 'PARTS_INVALID' | 'PARTS_TOO_MANY' | 'PART_TOO_BIG' }
export function checkParts(raw) {
  if (raw === undefined || raw === null) return { parts: [] };
  if (!Array.isArray(raw)) return { error: 'PARTS_INVALID' };
  if (raw.length > PARTS_MAX) return { error: 'PARTS_TOO_MANY' };
  const parts = [];
  for (const p of raw) {
    const k = KINDS[p?.type]; const x = k && k(p);
    if (!x) return { error: 'PARTS_INVALID' };
    if (new TextEncoder().encode(JSON.stringify(x)).length > PART_BYTES_MAX) return { error: 'PART_TOO_BIG' };
    parts.push(x);
  }
  return { parts };
}

// 글이 비었을 때 제목·미리보기에 쓸 한 줄
export const partsLabel = (parts) => parts.map((p) => (p.type === 'workflow' ? `workflow: ${p.title}` : p.type === 'quote' ? `인용: ${p.source || p.text.slice(0, 40)}` : p.name)).join(', ');

// 복사 칸: 클립보드 글 = 표시가 붙은 JSON (다른 앱에 붙이면 그냥 글). 읽을 때 같은 검사를 다시 거침
export const partToClip = (part) => JSON.stringify({ acora: 'part', v: 1, part });
export function clipToPart(text) {
  try { const j = JSON.parse(String(text || '')); if (j?.acora !== 'part' || j.v !== 1) return null; const k = KINDS[j.part?.type]; return (k && k(j.part)) || null; } catch { return null; }
}

// 글 하나의 조각 원본 (v10 D): 새 글 = msg.parts · 옛 글 = 글 끝 "첨부:" 목록. 화면 미리보기와 서버 첨부 바이트 주소가 같은 i를 씀
export const msgParts = (msg) => (msg?.parts?.length ? { text: msg.text, parts: msg.parts } : legacyAttachments(msg?.text));
// 첨부 바이트 주소 (v10 D3): 그 글의 i번째 file·image 조각 경로만 내어 줌 (서버 workspace.mjs GET /api/convs/:id/parts/file)
export const partFileUrl = (convId, msgId, i, as) => `/api/convs/${encodeURIComponent(convId)}/parts/file?as=${encodeURIComponent(as)}&msg=${encodeURIComponent(msgId)}&i=${i}`;

// 보내기 전 칩 (v11): 그 대화 작업 폴더 안 경로만 (서버가 검사)
export const draftFileUrl = (convId, p, as) => `/api/convs/${encodeURIComponent(convId)}/parts/file?as=${encodeURIComponent(as)}&path=${encodeURIComponent(p)}`;

// 옛 글 읽기: 11-27 입력칸이 글 끝에 붙이던 "첨부:\n- 경로" → 파일 조각 (화면이 같은 미리보기로 그림)
export function legacyAttachments(text) {
  const m = String(text || '').match(/\n\n첨부:\n((?:- [^\n]+\n?)+)$/);
  if (!m) return { text, parts: [] };
  const parts = m[1].trim().split('\n').map((l) => l.replace(/^- /, '').trim()).filter(Boolean).map((path) => KINDS.file({ path })).filter(Boolean);
  return { text: text.slice(0, m.index), parts };
}
