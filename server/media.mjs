// 사진 경로 (생성형 UI 규격 docs/specs/generative-ui-v0.md 6절): AI가 쓰는 사진은 PC 안 데이터 폴더 media/에 저장한 뒤에만 화면에 보임
// - 받기: 주소(fetchUrl, SSRF 막는 safeGet) 또는 AI가 내려받은 파일(fromFile, 허용 폴더 안만) → 그림 형식 확인(파일 앞 바이트) → media/<id>.<ext>
// - 화면: GET /api/media/<id> (그림만, nosniff·CSP) · GET /api/media/<id>/info → {src, page, at} (출처 표시)
// - 지우기: 대화를 지우면 그 대화에서 받은 사진도 지움 (dropConvs)
// limit: 작은 사본(썸네일)은 아직 안 만듦 (화면이 크기를 줄여 보여 줌)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { safeGet } from './netguard.mjs';
import { WF_FILES } from '../shared/wfpack.mjs';

export const MEDIA_MAX = 5 * 1024 * 1024; // 한 장 5MB
export const MEDIA_RATE = { n: 24, ms: 10 * 60 * 1000 }; // 한 대화 세션에서 10분에 24장 (규격 "한 답 24장"의 근사: 도구는 차례 경계를 모름)
const TYPES = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif' };
const ID_RE = /^m[0-9a-z]{6,20}$/;
// 파일 앞 바이트로 그림 형식 판정 (확장자·서버가 보낸 형식은 믿지 않음). SVG는 스크립트를 품을 수 있어 받지 않음
export function sniffImage(b) {
  if (!b || b.length < 12) return null;
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.toString('ascii', 0, 4) === 'GIF8') return 'gif';
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (b.toString('ascii', 4, 8) === 'ftyp' && /^avi[fs]$/.test(b.toString('ascii', 8, 12))) return 'avif'; // AVIF (ISO 묶음, 큰 상표 avif·avis)
  return null;
}
// workflow 소개 파일 판정 (v7 W7 ②·W13): 그림 = 앞 바이트(sniffImage) · 첨부 = 허용 형식(shared/wfpack.mjs WF_FILES)만 + 앞 바이트 확인. zip·SVG·그 밖 = null
//   pdf = %PDF · xlsx·docx·pptx = 오피스 묶음(PK) · csv = 글 (NUL 없음)
export function sniffFile(b, ext) {
  const img = sniffImage(b); if (img) return img in WF_FILES ? img : null; // 그림이어도 허용 형식표에 없는 것(avif)은 받지 않음
  if (!b || !b.length) return null;
  if (ext === 'pdf') return b.toString('ascii', 0, 5) === '%PDF-' ? 'pdf' : null;
  if (['xlsx', 'docx', 'pptx'].includes(ext)) return b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04 ? ext : null;
  if (ext === 'csv') return b.subarray(0, 8192).includes(0) ? null : 'csv';
  return null;
}
const err = (code, msg) => Object.assign(new Error(msg), { statusCode: code });

export function createMedia({ dataDir }) {
  const dir = path.join(dataDir, 'media'), indexFile = path.join(dir, 'index.json');
  let index = {}; try { index = JSON.parse(fs.readFileSync(indexFile, 'utf8')) || {}; } catch { /* 처음 */ }
  const persist = () => { fs.mkdirSync(dir, { recursive: true }); const t = `${indexFile}.${process.pid}.tmp`; fs.writeFileSync(t, JSON.stringify(index)); fs.renameSync(t, indexFile); };

  function save(buf, meta = {}) {
    if (!Buffer.isBuffer(buf) || !buf.length) throw err(400, 'EMPTY_IMAGE');
    if (buf.length > MEDIA_MAX) throw err(413, 'IMAGE_TOO_LARGE');
    const ext = sniffImage(buf); if (!ext) throw err(415, 'NOT_IMAGE');
    const id = 'm' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${id}.${ext}`), buf);
    index[id] = { ext, bytes: buf.length, at: new Date().toISOString(), ...(meta.src ? { src: String(meta.src).slice(0, 2000) } : {}), ...(meta.page ? { page: String(meta.page).slice(0, 2000) } : {}), ...(meta.convId ? { convId: meta.convId } : {}) };
    persist();
    return id;
  }
  // 주소에서 받기: http·https만, 내 PC·사내망 주소 막힘(safeGet), 5MB, 15초
  async function fetchUrl(url, { page, convId } = {}) {
    const r = await safeGet(url, { maxBytes: MEDIA_MAX, timeoutMs: 15000, headers: { accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif;q=0.9,*/*;q=0.1', ...(page && /^https?:/i.test(page) ? { referer: page } : {}) } });
    if (r.status !== 200) throw err(502, `FETCH_STATUS_${r.status}`);
    return save(r.body, { src: r.url, page, convId });
  }
  // AI가 내려받은 파일 등록: roots(허용 폴더) 안 파일만 (진짜 경로로 확인, 바로가기·..로 빠져나가기 막음)
  function fromFile(p, roots, { page, src, convId } = {}) {
    let real; try { real = fs.realpathSync(String(p || '')); } catch { throw err(404, 'FILE_NOT_FOUND'); }
    const ok = roots.filter(Boolean).some((r) => { let rr; try { rr = fs.realpathSync(r); } catch { return false; } const rel = path.relative(rr, real); return rel && !rel.startsWith('..') && !path.isAbsolute(rel); });
    if (!ok) throw err(403, 'FILE_OUTSIDE');
    const st = fs.statSync(real); if (!st.isFile()) throw err(400, 'NOT_FILE'); if (st.size > MEDIA_MAX) throw err(413, 'IMAGE_TOO_LARGE');
    return save(fs.readFileSync(real), { page, src, convId });
  }
  function dropConvs(ids) {
    let n = 0;
    for (const [id, m] of Object.entries(index)) if (m.convId && ids.includes(m.convId)) { fs.rmSync(path.join(dir, `${id}.${m.ext}`), { force: true }); delete index[id]; n++; }
    if (n) persist();
    return n;
  }
  async function route(req, res, url, { sendJson }) {
    const m = url.pathname.match(/^\/api\/media\/([^/]+)(\/info)?$/);
    if (!m || req.method !== 'GET') return false;
    if (ID_RE.test(m[1]) && !index[m[1]]) { try { index = { ...JSON.parse(fs.readFileSync(indexFile, 'utf8')), ...index }; } catch { /* 없음 */ } } // 다른 곳(다른 서버 실행·시험)이 쓴 기록 다시 읽기
    const it = ID_RE.test(m[1]) && index[m[1]];
    if (!it) { sendJson(res, 404, { ok: false, error: 'MEDIA_NOT_FOUND' }); return true; }
    if (m[2]) { sendJson(res, 200, { ok: true, id: m[1], src: it.src || null, page: it.page || null, at: it.at, bytes: it.bytes }); return true; }
    let buf; try { buf = fs.readFileSync(path.join(dir, `${m[1]}.${it.ext}`)); } catch { sendJson(res, 404, { ok: false, error: 'MEDIA_NOT_FOUND' }); return true; }
    res.writeHead(200, { 'Content-Type': TYPES[it.ext], 'Content-Length': buf.length, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; img-src 'self'", 'Cache-Control': 'private, max-age=86400', 'Content-Disposition': 'inline' });
    res.end(buf); return true;
  }
  return { save, fetchUrl, fromFile, dropConvs, route, has: (id) => !!index[id] };
}
