// 블록 가져오기 도우미 (블록규격 11절): zip 풀기 · 정적 파일만 고르기 · 라이선스 찾기 · HTML 속 선언 읽기 · 입력·출력 선언 검사 · 패키지 쓰기
// 쓰는 곳: server/apps.mjs·appinstall.mjs (옛 server/blocks.mjs는 11-28 archive/). 가져온 앱 파일은 고치지 않음 (어댑터는 acora-adapter.js 따로)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const fail = (code, msg, extra = {}) => Object.assign(new Error(msg), { statusCode: code, ...extra });
export const PKG_MAX = 20 * 1024 * 1024, FILES_MAX = 2000, FILE_MAX = 20 * 1024 * 1024, RATIO_MAX = 1000;
// zip 파일 이름: UTF-8 표시(bit 11)가 없고 UTF-8로도 안 맞으면 한국어 윈도우 압축(CP949)으로 읽음
const utf8 = new TextDecoder('utf-8', { fatal: true }), cp949 = new TextDecoder('euc-kr');
function zipName(b, flags) { if (flags & 0x800) return b.toString('utf8'); try { return utf8.decode(b); } catch { return cp949.decode(b); } }
// 정적 파일만 (실행 파일·서버 코드·소스맵 등은 버림)
export const STATIC_EXT = new Set(['html', 'htm', 'js', 'mjs', 'css', 'json', 'map', 'txt', 'md', 'csv', 'svg', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'ico', 'bmp',
  'woff', 'woff2', 'ttf', 'otf', 'eot', 'wasm', 'mp3', 'mp4', 'webm', 'ogg', 'wav']);
const LICENSE_RE = /^(licen[cs]e|copying)(\.(md|txt))?$/i;
export const MIME = { html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8',
  json: 'application/json; charset=utf-8', map: 'application/json; charset=utf-8', txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8', csv: 'text/csv; charset=utf-8',
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon', bmp: 'image/bmp',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', eot: 'application/vnd.ms-fontobject', wasm: 'application/wasm',
  mp3: 'audio/mpeg', mp4: 'video/mp4', webm: 'video/webm', ogg: 'audio/ogg', wav: 'audio/wav' };
export const extOf = (p) => (String(p).match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();

// 패키지 안 상대 경로 검사: 빈 칸·..·절대·역슬래시·제어 문자·숨김(.으로 시작) 거부. 통과하면 'a/b.js'
export function cleanRel(p) {
  const s = String(p || '');
  if (!s || s.length > 300 || /[\\\x00-\x1f:*?"<>|#%]/.test(s) || s.startsWith('/')) return null; // #·%는 주소에서 뜻이 바뀌어 거부
  const segs = s.split('/');
  if (segs.some((x) => !x || x === '.' || x === '..' || x.startsWith('.'))) return null;
  return segs.join('/');
}

// ---------- zip (저장·deflate만, zip64 없음) ----------
export function readZip(buf, { totalMax = PKG_MAX * 2 } = {}) { // totalMax: 선언 크기 합 상한 (풀지 않은 항목은 디스크에 안 씀)
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw fail(400, 'INVALID_ZIP');
  const count = buf.readUInt16LE(eocd + 10); let p = buf.readUInt32LE(eocd + 16);
  if (count > 20000) throw fail(400, 'ZIP_TOO_MANY_FILES');
  const out = [], seenLoc = new Set(); let total = 0;
  for (let k = 0; k < count; k++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw fail(400, 'INVALID_ZIP');
    const flags = buf.readUInt16LE(p + 8), method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), loc = buf.readUInt32LE(p + 42);
    const name = zipName(buf.slice(p + 46, p + 46 + nlen), flags);
    p += 46 + nlen + xlen + clen;
    if (name.endsWith('/')) continue;
    // 압축 폭탄·디스크 폭탄 막기: 항목끼리 같은 데이터 위치 공유 금지, 저장 방식은 선언 크기 = 실제 크기, 파일 하나·합계 상한, deflate 비율 상한
    if (seenLoc.has(loc)) throw fail(400, 'INVALID_ZIP'); seenLoc.add(loc);
    if (loc + 30 > buf.length || buf.readUInt32LE(loc) !== 0x04034b50) throw fail(400, 'INVALID_ZIP');
    const start = loc + 30 + buf.readUInt16LE(loc + 26) + buf.readUInt16LE(loc + 28);
    if (start + csize > buf.length) throw fail(400, 'INVALID_ZIP');
    if (method === 0 && csize !== usize) throw fail(400, 'INVALID_ZIP');
    if (method !== 0 && method !== 8) throw fail(400, 'ZIP_METHOD_UNSUPPORTED');
    // 파일 하나 상한·압축 비율은 실제로 풀 때 거부 (저장소 전체 zip에서 하위 폴더만 쓸 때 밖의 큰 파일 때문에 막히지 않게)
    const bad = usize > FILE_MAX ? 'FILE_TOO_LARGE' : method === 8 && usize > Math.max(csize, 1) * RATIO_MAX ? 'ZIP_RATIO_TOO_HIGH' : null;
    total += usize; if (total > totalMax) throw fail(413, 'PACKAGE_TOO_LARGE'); // 선언 크기로 먼저 거름 (실제 크기는 pickFiles가 다시 셈)
    out.push({ name, get: () => {
      if (bad) throw fail(413, bad);
      const raw = buf.slice(start, start + csize);
      let data;
      try { data = method === 0 ? raw : zlib.inflateRawSync(raw, { maxOutputLength: Math.max(usize, 1) }); } catch { throw fail(400, 'INVALID_ZIP'); }
      if (data.length !== usize) throw fail(400, 'INVALID_ZIP'); // 선언과 실제가 다르면 거부
      return data;
    }, size: usize });
  }
  return out;
}

// ---------- 라이선스 ----------
// 글 → { spdx, kind: 'permissive'|'copyleft'|'unknown' }
export function classifyLicense(text) {
  const t = String(text || '');
  const rules = [['AGPL-3.0', /GNU AFFERO GENERAL PUBLIC LICENSE/i, 'copyleft'], ['LGPL', /GNU LESSER GENERAL PUBLIC LICENSE/i, 'copyleft'], ['GPL', /GNU GENERAL PUBLIC LICENSE/i, 'copyleft'],
    ['MPL-2.0', /Mozilla Public License/i, 'copyleft'], ['EPL', /Eclipse Public License/i, 'copyleft'], ['Apache-2.0', /Apache License[\s,]*Version 2\.0/i, 'permissive'],
    ['MIT', /Permission is hereby granted, free of charge/i, 'permissive'], ['ISC', /Permission to use, copy, modify, and\/or distribute this software for any purpose/i, 'permissive'],
    ['BSD', /Redistribution and use in source and binary forms/i, 'permissive'], ['Unlicense', /This is free and unencumbered software released into the public domain/i, 'permissive'],
    ['Zlib', /This software is provided 'as-is', without any express or implied warranty/i, 'permissive']];
  for (const [spdx, re, kind] of rules) if (re.test(t)) return { spdx, kind };
  return { spdx: '', kind: 'unknown' };
}

// ---------- HTML 속 선언 · 외부 주소 · 빌드 필요 신호 ----------
// <script type="application/acora+json">{ name, description, inputs, outputs, size }</script>
export function embeddedManifest(html) {
  const m = String(html || '').match(/<script[^>]*type=["']application\/acora\+json["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!m) return null;
  try { const j = JSON.parse(m[1]); return j && typeof j === 'object' && !Array.isArray(j) ? j : null; } catch { return null; }
}
// HTML이 인터넷에서 불러오는 파일의 출처 (script src · link href · img src). 블록 인터넷 허용 제안용
export function externalOrigins(html) {
  const set = new Set();
  for (const m of String(html || '').matchAll(/<(?:script|link|img)\b[^>]*?\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)) {
    try { const u = new URL(m[1].startsWith('//') ? 'https:' + m[1] : m[1]); if (/^https?:$/.test(u.protocol)) set.add(u.origin); } catch { /* 상대 경로 */ }
  }
  return [...set];
}
export function htmlWarnings(html) {
  const w = [], s = String(html || '');
  if (/<script[^>]+src=["'][^"']*\.(tsx?|jsx|vue|svelte)["']/i.test(s)) w.push('빌드가 필요한 앱으로 보여요 (ts·jsx·vue 파일을 직접 불러옴). 이번 단계는 빌드 없이 도는 정적 파일만 지원해요 — 빌드된 dist 폴더를 가져오세요');
  if (/<(?:script|link|img)\b[^>]*\b(?:src|href)=["']\/(?!\/)/i.test(s)) w.push('"/"로 시작하는 주소가 있어요. 블록 안에서는 상대 주소(./)만 찾을 수 있어 일부 파일이 안 보일 수 있어요');
  if (/<script[^>]+src=["']http:\/\//i.test(s)) w.push('http(암호화 안 됨) 주소 파일은 허용할 수 없어요 (https만)');
  return w;
}

// ---------- 입력·출력 선언 검사 ----------
const PORT_NAME = /^[A-Za-z][\w-]{0,40}$/;
export function cleanPorts(list, kind) {
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list) || list.length > 20) throw fail(400, `INVALID_${kind.toUpperCase()}`, { reason: `${kind}는 20개까지의 배열` });
  const seen = new Set();
  return list.map((p) => {
    if (!p || typeof p !== 'object' || !PORT_NAME.test(String(p.name || ''))) throw fail(400, `INVALID_${kind.toUpperCase()}`, { reason: `${kind} 이름 형식 오류: ${JSON.stringify(p?.name)}` });
    if (seen.has(p.name)) throw fail(400, `INVALID_${kind.toUpperCase()}`, { reason: `${kind} 이름 중복: ${p.name}` }); seen.add(p.name);
    const schema = p.schema === undefined ? { type: 'object' } : p.schema;
    if (!schema || typeof schema !== 'object' || Array.isArray(schema) || JSON.stringify(schema).length > 4000) throw fail(400, `INVALID_${kind.toUpperCase()}`, { reason: `${p.name}: schema는 4KB 이하 객체` });
    return { name: p.name, ...(p.title ? { title: String(p.title).slice(0, 60) } : {}), schema };
  });
}

// ---------- 패키지 쓰기 ----------
// files: [{ rel, data(Buffer) }] → <dir>/<id>/<version>/. 실패하면 남기지 않음
export function writePackage(dir, manifest, files) {
  const dst = path.join(dir, manifest.id, manifest.version), tmp = `${dst}.tmp-${process.pid}`;
  if (fs.existsSync(dst)) throw fail(409, 'BLOCK_EXISTS');
  fs.rmSync(tmp, { recursive: true, force: true });
  try {
    for (const f of files) { const t = path.join(tmp, ...f.rel.split('/')); fs.mkdirSync(path.dirname(t), { recursive: true }); fs.writeFileSync(t, f.data); }
    fs.writeFileSync(path.join(tmp, 'block.json'), JSON.stringify(manifest, null, 2));
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.renameSync(tmp, dst);
  } catch (e) { fs.rmSync(tmp, { recursive: true, force: true }); throw e; }
  return dst;
}

// zip 항목 → 패키지 파일 목록. root = 앞에서 떼어 낼 폴더('repo-HEAD/'), sub = 고를 하위 폴더('example')
// 반환 { files, skipped, license: { text, file } | null }
export function pickFiles(entries, { root = '', sub = '' } = {}) {
  const pre = root + (sub ? sub.replace(/\/?$/, '/') : '');
  const files = [], skipped = []; let license = null, total = 0;
  for (const e of entries) {
    if (!e.name.startsWith(root)) continue;
    const inRepo = e.name.slice(root.length);
    if (!license && LICENSE_RE.test(inRepo) && e.size <= 1024 * 1024) license = { text: e.get().toString('utf8'), file: inRepo }; // 저장소 맨 위 라이선스
    if (!e.name.startsWith(pre)) continue;
    const rel = cleanRel(e.name.slice(pre.length));
    if (!rel || rel === 'block.json' || rel === 'acora-adapter.js') { skipped.push(e.name.slice(pre.length)); continue; }
    if (LICENSE_RE.test(rel)) { if (e.size > 1024 * 1024) { skipped.push(rel); continue; } const data = e.get(); total += data.length; license = { text: data.toString('utf8'), file: inRepo, inPkg: true }; files.push({ rel, data }); continue; } // 하위 폴더 자체 라이선스가 우선
    if (!STATIC_EXT.has(extOf(rel)) || rel.split('/').includes('node_modules')) { skipped.push(rel); continue; }
    if (files.length >= FILES_MAX) throw fail(413, 'TOO_MANY_FILES');
    if (total + e.size > PKG_MAX) throw fail(413, 'PACKAGE_TOO_LARGE'); // 풀기 전에 한 번
    const data = e.get(); total += data.length; if (total > PKG_MAX) throw fail(413, 'PACKAGE_TOO_LARGE'); // 실제 크기로 다시
    files.push({ rel, data });
  }
  if (license && !license.inPkg) files.push({ rel: 'LICENSE.txt', data: Buffer.from(license.text) }); // 하위 폴더만 가져와도 저장소 라이선스 글은 함께 둠
  return { files, skipped, license };
}

// 시작 파일 고르기: index.html → html 하나뿐이면 그것 → dist·build·docs·public 의 index.html
export function findEntry(files) {
  const htmls = files.map((f) => f.rel).filter((r) => /\.html?$/i.test(r));
  if (htmls.includes('index.html')) return 'index.html';
  if (htmls.length === 1) return htmls[0];
  for (const d of ['dist', 'build', 'docs', 'public', 'example', 'demo']) if (htmls.includes(`${d}/index.html`)) return `${d}/index.html`;
  return null;
}
