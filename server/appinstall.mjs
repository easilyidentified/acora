// 앱 설치 도우미 (앱 규격 v0 L5, 7절): zip · GitHub(커밋 고정) · 내 폴더(개발 모드) → 파일 목록 + 패키지 검사. 블록 가져오기 도우미(blockimport.mjs) 재사용
// 쓰는 곳: server/apps.mjs (검사 → 임시 보관 → 사람 동의 → 설치). app.json 검사(checkManifest)는 apps.mjs가 넘겨 줌
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readZip, pickFiles, classifyLicense, htmlWarnings, cleanRel, extOf, STATIC_EXT, PKG_MAX, FILES_MAX } from './blockimport.mjs';
import { safeGet } from './netguard.mjs';
import { t } from '../shared/i18n/index.mjs';

const fail = (code, msg, reason) => Object.assign(new Error(msg), { statusCode: code, ...(reason ? { reason } : {}) });
export const APP_FILE_MAX = 5 * 1024 * 1024; // 파일 1개 (앱 규격 2절)
const GH_SUB_MAX = 100 * 1024 * 1024; // 하위 폴더만 쓸 때 저장소 전체 zip 내려받기 상한 (블록과 같음)

// ---------- GitHub ----------
// 'owner/repo[/path][@ref]' 또는 https://github.com/owner/repo[/tree/<ref>/<path>]
export function parseGithub(input) {
  let s = String(input || '').trim(), owner, repo, ref = '', sub = '';
  if (/^https?:\/\//i.test(s)) {
    let u; try { u = new URL(s); } catch { throw fail(400, 'INVALID_GITHUB_URL'); }
    if (u.protocol !== 'https:' || !/^(www\.)?github\.com$/i.test(u.hostname)) throw fail(400, 'INVALID_GITHUB_URL');
    const segs = u.pathname.split('/').filter(Boolean);
    [owner, repo] = segs;
    if (segs[2] === 'tree') { ref = segs[3] || ''; sub = segs.slice(4).join('/'); }
  } else {
    const at = s.lastIndexOf('@'); if (at > 0) { ref = s.slice(at + 1); s = s.slice(0, at); }
    const segs = s.split('/').filter(Boolean);
    [owner, repo] = segs; sub = segs.slice(2).join('/');
  }
  repo = String(repo || '').replace(/\.git$/, '');
  if (!/^[\w.-]{1,100}$/.test(owner || '') || !/^[\w.-]{1,100}$/.test(repo) || (ref && (!/^[\w./-]{1,100}$/.test(ref) || ref.includes('..'))) || (sub && !cleanRel(sub))) throw fail(400, 'INVALID_GITHUB_URL');
  return { owner, repo, ref, sub };
}

// 커밋 고정: ref(없으면 기본 가지)를 커밋 sha로 바꾼 뒤 그 커밋의 zip을 받음 → 같은 주소를 다시 받아도 내용이 바뀌지 않음
export async function fetchGithub(input) {
  const { owner, repo, ref, sub } = parseGithub(input);
  const big = (e) => { throw e.message === 'FETCH_TOO_LARGE' ? fail(413, 'PACKAGE_TOO_LARGE') : e; };
  const c = await safeGet(`https://api.github.com/repos/${owner}/${repo}/commits/${ref || 'HEAD'}`, { timeoutMs: 20000, maxBytes: 64 * 1024, headers: { accept: 'application/vnd.github.sha' } });
  if (c.status === 404 || c.status === 422) throw fail(404, 'GITHUB_NOT_FOUND');
  if (c.status !== 200) throw fail(502, `UPSTREAM_${c.status}`);
  const sha = c.body.toString('utf8').trim();
  if (!/^[0-9a-f]{40}$/.test(sha)) throw fail(502, 'GITHUB_SHA');
  const r = await safeGet(`https://codeload.github.com/${owner}/${repo}/zip/${sha}`, { timeoutMs: 90000, maxBytes: sub ? GH_SUB_MAX : PKG_MAX }).catch(big);
  if (r.status === 404) throw fail(404, 'GITHUB_NOT_FOUND');
  if (r.status !== 200) throw fail(502, `UPSTREAM_${r.status}`);
  const entries = readZip(r.body, sub ? { totalMax: 4 * 1024 * 1024 * 1024 } : {});
  const root = (entries[0]?.name.split('/')[0] || '') + '/';
  const pick = pickFiles(entries, { root, sub });
  if (sub && !pick.files.some((f) => f.rel !== 'LICENSE.txt')) throw fail(404, 'GITHUB_PATH_NOT_FOUND');
  return { ...pick, publisher: owner.toLowerCase(), origin: { kind: 'github', repo: `${owner}/${repo}`, ...(sub ? { path: sub } : {}), ...(ref ? { ref } : {}), sha, url: `https://github.com/${owner}/${repo}/tree/${sha}${sub ? '/' + sub : ''}` } };
}

// ---------- zip ----------
export function readZipPackage(base64) {
  const buf = Buffer.from(String(base64 || ''), 'base64'); if (!buf.length) throw fail(400, 'INVALID_ZIP');
  if (buf.length > PKG_MAX) throw fail(413, 'PACKAGE_TOO_LARGE');
  const entries = readZip(buf), tops = new Set(entries.map((e) => e.name.split('/')[0]));
  const root = tops.size === 1 && entries.every((e) => e.name.includes('/')) ? [...tops][0] + '/' : ''; // 폴더째 압축했으면 그 폴더를 뗌
  return pickFiles(entries, { root });
}

// ---------- 내 폴더 (개발 모드: 복사하지 않고 그 폴더에서 바로 보냄) ----------
const norm = (p) => { let r = path.resolve(p); try { r = fs.realpathSync(r); } catch { /* 없는 폴더 = 적힌 그대로 */ } return process.platform === 'win32' ? r.toLowerCase() : r; }; // 비교하는 쪽도 실제 경로 (Mac 임시 폴더 /var → /private/var 같은 바로가기)
const under = (p, base) => { const a = norm(p), b = norm(base); return a === b || a.startsWith(b.endsWith(path.sep) ? b : b + path.sep); };
// 시스템 폴더·드라이브 맨 위·사용자 폴더 자체·Acora 폴더·데이터 폴더 안은 거부
export function systemFolder(real, extra = []) {
  if (path.parse(real).root === real || norm(real) === norm(os.homedir())) return true;
  const env = process.env, sys = [env.SystemRoot, env.windir, env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramW6432, env.ProgramData, env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs'),
    process.platform !== 'win32' && '/usr', process.platform !== 'win32' && '/etc', process.platform !== 'win32' && '/bin', ...extra].filter(Boolean);
  return sys.some((d) => under(real, d));
}
export function readLocalFolder(input, { forbid = [] } = {}) {
  const p = String(input || '').trim();
  if (!p || p.length > 500 || !path.isAbsolute(p)) throw fail(400, 'INVALID_PATH', t('appinstall.err.invalidPath'));
  let real; try { real = fs.realpathSync(p); } catch { throw fail(404, 'FOLDER_NOT_FOUND', t('appinstall.err.folderNotFound')); }
  if (!fs.statSync(real).isDirectory()) throw fail(400, 'NOT_A_FOLDER', t('appinstall.err.notFolder'));
  if (systemFolder(real, forbid)) throw fail(400, 'SYSTEM_FOLDER', t('appinstall.err.systemFolder'));
  const files = [], skipped = []; let total = 0;
  const walk = (dir, pre) => {
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = pre + d.name;
      if (d.name.startsWith('.') || d.name === 'node_modules' || d.isSymbolicLink()) { skipped.push(rel); continue; } // 숨김·바로가기는 안 봄 (보낼 때도 거부)
      if (d.isDirectory()) { walk(path.join(dir, d.name), rel + '/'); continue; }
      if (!d.isFile() || !cleanRel(rel) || !STATIC_EXT.has(extOf(rel))) { skipped.push(rel); continue; }
      const size = fs.statSync(path.join(dir, d.name)).size;
      if (files.length >= FILES_MAX) throw fail(413, 'TOO_MANY_FILES');
      total += size; if (total > PKG_MAX) throw fail(413, 'PACKAGE_TOO_LARGE');
      files.push({ rel, size });
    }
  };
  walk(real, '');
  return { dir: real, files, skipped, read: (rel) => fs.readFileSync(path.join(real, ...rel.split('/'))) };
}

// ---------- 패키지 검사 (세 경로 공통) ----------
// pkg: { files:[{rel, size?, data?}], skipped, license?, read?(rel) } → { manifest, warnings }
export function checkPackage(pkg, checkManifest) {
  const read = (rel) => { const f = pkg.files.find((x) => x.rel === rel); if (!f) return null; return f.data || pkg.read(rel); };
  const mf = read('app.json');
  if (!mf) throw fail(422, 'NO_MANIFEST', t('appinstall.err.noManifest'));
  let raw; try { raw = JSON.parse(mf.toString('utf8').replace(/^﻿/, '')); } catch { throw fail(422, 'INVALID_MANIFEST', t('appinstall.err.invalidManifest')); }
  const m = checkManifest(raw, { official: false });
  if (m.error) throw fail(422, 'INVALID_MANIFEST', m.error);
  for (const f of pkg.files) if ((f.size ?? f.data.length) > APP_FILE_MAX) throw fail(413, 'FILE_TOO_LARGE', t('appinstall.err.fileTooLarge', { rel: f.rel.slice(0, 80) }));
  const html = read(m.entry);
  if (!html) throw fail(422, 'NO_ENTRY', t('appinstall.err.noEntry', { entry: m.entry }));
  const warnings = htmlWarnings(html.toString('utf8'));
  if (m.icon && !read(m.icon)) warnings.push(t('appinstall.warn.noIcon', { icon: m.icon }));
  if (pkg.skipped?.length) warnings.push(t('appinstall.warn.skipped', { n: pkg.skipped.length }));
  const lic = pkg.license ? classifyLicense(pkg.license.text) : null;
  if (lic?.kind === 'copyleft') warnings.push(t('appinstall.warn.copyleft', { spdx: lic.spdx }));
  return { manifest: m, warnings, license: lic?.spdx || '' };
}
