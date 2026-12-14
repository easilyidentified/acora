// agent 작업 폴더 (12-02 F1~F5, docs/specs/workfolder-build-v1.md): AI가 일하는 폴더 = 화면 '작업 폴더' 칸이 보는 폴더
// 원본 하나 workRoot(store, agent|null) = {abs, custom, missing}: 대화 세션 cwd · 작업 폴더 API · 바탕화면 다리(resolve) · agent 지우기 개수가 모두 이것만 씀
//   agent.folder가 있으면 그 폴더 (검사 folderProblem 통과해야 함. 없으면 missing:true — 기본 폴더로 몰래 바꾸지 않음), 없으면 agents\<이름>\files (기본 비서 = HOME\files)
//   지정 폴더 검사도 하나 folderProblem: 저장 때(PATCH {folder}, registry.mjs)와 쓸 때(workRoot)가 같은 함수
// API (사람·주인만. 쓰기는 JSON·같은 출처 = 서버 공통 검사):
//   GET  /api/agents/:id/work?as=&path=       → {ok, root:{name, abs, custom, missing}, path, items:[{name, dir, size, mtime}]} (점 파일 숨김, 한 단계만, 폴더 먼저·이름 순, missing이면 items [])
//   GET  /api/agents/:id/work/file?as=&path=  → 파일 바이트 (Range 지원: 보기 창의 영상·소리)
//   POST /api/agents/:id/work/ops {as, op: mkdir|rename|copy|move, from:[{path}|{local}], to, name?} → {ok, items:[{path, name}]}
//        local(내 PC 절대 경로) = copy만 · 같은 이름 = '이름 복사본', '이름 복사본 2' …
//   GET  /api/agents/:id/work/resolve?path=   (바탕화면 메인만, 출입증 머리 X-Acora-Token) → {ok, abs} 작업 폴더 안 확인된 절대 경로
// 경로 규칙 한 곳 inside(): 상대 경로만 · '..' 없음 · realpath 뒤에도 작업 폴더 안 (바로가기·심볼릭 링크·정션으로 밖 = 400 BAD_PATH)
import fs from 'node:fs';
import path from 'node:path';
import { systemFolder } from '../appinstall.mjs';
import { humanOnly, mainCaller } from '../uisecret.mjs';
import { t } from '../../shared/i18n/index.mjs';

const err = (code, msg, reason) => Object.assign(new Error(msg), { statusCode: code, ...(reason ? { reason } : {}) });
const WORK_MISSING = () => t('workfolder.err.missing'); // 읽을 때 지금 언어
const FOLDER_BAD = { INVALID_PATH: () => t('workfolder.err.invalidPath'), FOLDER_NOT_FOUND: WORK_MISSING, NOT_A_FOLDER: () => t('workfolder.err.notFolder'), SYSTEM_FOLDER: () => t('workfolder.err.systemFolder') };

// 지정 폴더 검사 하나 → 문제 코드 (괜찮으면 null). 시스템 폴더·드라이브 맨 위·사용자 폴더 자체·Acora 데이터 폴더 안 = SYSTEM_FOLDER (appinstall.mjs systemFolder)
export function folderProblem(store, folder) {
  const p = String(folder || '').trim();
  if (!p || p.length > 500 || !path.isAbsolute(p)) return 'INVALID_PATH';
  let real; try { real = fs.realpathSync(p); } catch { return 'FOLDER_NOT_FOUND'; }
  try { if (!fs.statSync(real).isDirectory()) return 'NOT_A_FOLDER'; } catch { return 'FOLDER_NOT_FOUND'; }
  return systemFolder(real, [store.dataDir].filter(Boolean)) ? 'SYSTEM_FOLDER' : null;
}
// 저장 때 (PATCH·POST /api/agents {folder}): '' = 기본 폴더로. 틀리면 400 (코드 + 한 줄 이유)
export function checkFolder(store, folder) {
  const p = String(folder ?? '').trim(); if (!p) return '';
  const bad = folderProblem(store, p); if (bad) throw err(400, bad, FOLDER_BAD[bad]());
  return path.resolve(p);
}
export function workRoot(store, a) {
  if (a?.folder) return { abs: path.resolve(a.folder), custom: true, missing: !!folderProblem(store, a.folder) };
  const abs = a ? store.agentPaths(a.id).files : store.assistantDir();
  fs.mkdirSync(abs, { recursive: true });
  return { abs, custom: false, missing: false };
}
// 대화 세션 cwd (workspace.mjs): 폴더가 없으면 한 줄 오류 (그 agent의 모든 실행 = Agent·Bots·Automation 대화가 같은 오류)
export function workDir(store, a) {
  const r = workRoot(store, a); if (r.missing) throw err(409, 'WORK_FOLDER_MISSING', WORK_MISSING());
  return r.abs;
}

// ---------- 경로 ----------
const under = (root, real) => { const rel = path.relative(root, real); return rel === '' || (!!rel && !rel.startsWith('..') && !path.isAbsolute(rel)); };
const relOf = (root, real) => path.relative(root, real).split(path.sep).join('/');
// 작업 폴더 안 상대 경로 → 실제 절대 경로 (있는 것만). rootReal = 작업 폴더의 realpath
function inside(rootReal, rel) {
  const s = String(rel ?? '');
  if (s.length > 1000 || s.includes('\0') || path.isAbsolute(s) || /^[\\/]/.test(s) || /^[a-z]:/i.test(s)) throw err(400, 'BAD_PATH');
  const parts = s.split(/[\\/]+/).filter((x) => x && x !== '.');
  if (parts.includes('..')) throw err(400, 'BAD_PATH');
  const joined = path.join(rootReal, ...parts);
  let real; try { real = fs.realpathSync(joined); } catch { if (under(rootReal, joined)) throw err(404, 'FILE_NOT_FOUND'); throw err(400, 'BAD_PATH'); }
  if (!under(rootReal, real)) throw err(400, 'BAD_PATH'); // 링크·정션으로 밖
  return real;
}
// 절대 경로 → 그 작업 폴더 안이면 실제 경로 (inside 규칙 그대로: 링크로 밖 = 거절). 입력칸 첨부 칩 미리보기 (v11)
export function insideAbs(root, abs) {
  let rootReal; try { rootReal = fs.realpathSync(root); } catch { throw err(404, 'FILE_NOT_FOUND'); }
  const rel = path.relative(path.resolve(root), path.resolve(String(abs || ''))); // 작업 폴더 경로(링크 그대로) 기준 → inside가 실제 경로로 다시 검사
  if (!rel || path.isAbsolute(rel) || rel.split(/[\\/]/)[0] === '..') throw err(400, 'BAD_PATH');
  return inside(rootReal, rel);
}
// 새로 만들 이름 하나 (폴더 경로 아님): 윈도우에서 못 쓰는 글자는 _ · 끝 점·공백 뺌 · 예약 이름(장치) 거절
const safeName = (n) => {
  const s = String(n || '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim().slice(0, 120).replace(/[. ]+$/, '');
  if (!s || s === '.' || s === '..' || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s)) throw err(400, 'INVALID_NAME'); return s;
};
// 같은 이름이 있으면 '이름 복사본', '이름 복사본 2' … (파일은 확장자 앞에)
function freeName(dir, name, isDir) {
  if (!fs.existsSync(path.join(dir, name))) return name;
  const ext = isDir ? '' : path.extname(name), base = ext ? name.slice(0, -ext.length) : name;
  for (let i = 1; ; i++) { const n = t('workfolder.copyName', { base, v: i > 1 ? ' ' + i : '', ext }); if (!fs.existsSync(path.join(dir, n))) return n; }
}

// 보기 창 Content-Type (없으면 application/octet-stream). 스크립트가 돌 수 있는 형식(html·svg·xml)은 CSP sandbox로 (같은 출처에서 실행되지 않게)
const FILE_TYPES = { '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.csv': 'text/csv; charset=utf-8', '.json': 'application/json; charset=utf-8', '.log': 'text/plain; charset=utf-8',
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.pdf': 'application/pdf',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.bmp': 'image/bmp',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4',
  '.zip': 'application/zip', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.xls': 'application/vnd.ms-excel',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
const ACTIVE = new Set(['.html', '.htm', '.xml', '.svg']);
const disp = (name) => `inline; filename="${name.replace(/[^\x20-\x7e]|["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())}`;
// 파일 바이트 응답 하나 (v10 D: 작업 폴더 보기 창 · 첨부 바이트 주소가 같이 씀). f = 이미 허락된 절대 경로 · Range 지원 (영상·소리)
export function sendFileAt(req, res, f) {
  const st = fs.statSync(f);
  if (!st.isFile()) throw err(400, 'NOT_A_FILE');
  const ext = path.extname(f).toLowerCase(), size = st.size;
  const head = { 'Content-Type': FILE_TYPES[ext] || 'application/octet-stream', 'Content-Disposition': disp(path.basename(f)), 'Accept-Ranges': 'bytes', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store',
    ...(ACTIVE.has(ext) ? { 'Content-Security-Policy': "sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'" } : {}) };
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || '').trim());
  if (req.headers.range && m && (m[1] || m[2])) {
    let start = m[1] ? +m[1] : Math.max(0, size - +m[2]), end = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
    if (start >= size || start > end) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); res.end(); return; }
    res.writeHead(206, { ...head, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(f, { start, end }).on('error', () => res.destroy()).pipe(res); return;
  }
  res.writeHead(200, { ...head, 'Content-Length': size });
  if (req.method === 'HEAD') { res.end(); return; }
  fs.createReadStream(f).on('error', () => res.destroy()).pipe(res);
}

export function createWorkFolder({ loadDomainStore, store }) {
  const dec = (s) => { try { return decodeURIComponent(s); } catch { throw err(400, 'BAD_PATH'); } };
  const own = (d, id, as) => {
    if (!(d.people || []).some((x) => x.handle === as)) throw err(400, 'INVALID_AS');
    const a = (d.agents || []).find((x) => x.id === id); if (!a) throw err(404, 'AGENT_NOT_FOUND');
    if (a.owner !== as) throw err(403, 'NOT_OWNER');
    return a;
  };
  // 읽기도 사람만: AI 도구 요청(X-Agent-Id·app-tools)은 거절 (AI는 세션 안에서 폴더를 직접 봄). GET은 같은 출처라도 Origin이 안 붙어 humanOnly 대신 이 검사
  const noTool = (req) => { if (req.headers['x-origin-id'] === 'app-tools' || req.headers['x-agent-id']) throw err(403, 'HUMAN_ONLY', t('workfolder.err.humanOnly')); };
  const rootOf = (a) => { const r = workRoot(store, a); return { ...r, name: r.custom ? (path.basename(r.abs) || r.abs) : (a?.name || path.basename(r.abs)) }; }; // 기본 폴더(…iles)는 이름 대신 agent 이름으로 보임 (경로 맨 앞)
  const realRoot = (r) => { if (r.missing) throw err(409, 'WORK_FOLDER_MISSING', WORK_MISSING()); try { return fs.realpathSync(r.abs); } catch { throw err(409, 'WORK_FOLDER_MISSING', WORK_MISSING()); } };

  function list(r, rel) {
    if (r.missing) return { path: '', items: [] };
    const root = realRoot(r), dir = inside(root, rel);
    if (!fs.statSync(dir).isDirectory()) throw err(400, 'NOT_A_FOLDER');
    const items = [];
    for (const name of fs.readdirSync(dir)) {
      if (name.startsWith('.')) continue;
      let st; try { st = fs.statSync(path.join(dir, name)); } catch { continue; } // 끊긴 링크
      items.push({ name, dir: st.isDirectory(), size: st.isDirectory() ? 0 : st.size, mtime: st.mtime.toISOString() });
    }
    items.sort((x, y) => (x.dir === y.dir ? x.name.localeCompare(y.name) : x.dir ? -1 : 1));
    return { path: relOf(root, dir), items };
  }

  function sendFile(req, res, r, rel) { sendFileAt(req, res, inside(realRoot(r), rel)); }

  // 붙여넣기·끌어서 옮기기·탐색기에서 넣기·새 폴더·이름 바꾸기 = 이 하나
  async function ops(r, b) {
    const root = realRoot(r), op = b.op, from = Array.isArray(b.from) ? b.from.slice(0, 500) : [];
    if (!['mkdir', 'rename', 'copy', 'move'].includes(op)) throw err(400, 'BAD_OP');
    const out = (real) => ({ path: relOf(root, real), name: path.basename(real) });
    const folder = (rel) => { const d = inside(root, rel ?? ''); if (!fs.statSync(d).isDirectory()) throw err(400, 'NOT_A_FOLDER'); return d; };
    if (op === 'mkdir') {
      const dir = folder(b.to), name = freeName(dir, safeName(b.name || t('workfolder.newFolder')), true), t_ = path.join(dir, name);
      fs.mkdirSync(t_); return [out(t_)];
    }
    if (op === 'rename') {
      const src = inside(root, from[0]?.path); if (src === root) throw err(400, 'BAD_PATH');
      const name = safeName(b.name), t_ = path.join(path.dirname(src), name);
      if (t_ === src) return [out(src)];
      if (fs.existsSync(t_)) { let same = false; try { same = fs.realpathSync.native(t_) === fs.realpathSync.native(src); } catch {} if (!same) throw err(409, 'NAME_TAKEN', t('workfolder.err.nameTaken')); } // 대소문자만 바꾸기는 같은 파일
      fs.renameSync(src, t_); return [out(t_)];
    }
    if (!from.length) throw err(400, 'BAD_FROM');
    const dest = folder(b.to);
    // 원본 먼저 모두 확인 (하나라도 틀리면 아무것도 안 함)
    const srcs = from.map((x) => {
      if (x && typeof x.local === 'string') {
        if (op !== 'copy') throw err(400, 'BAD_FROM'); // 내 PC 경로는 복사만 (사람 요청만: 이 API 전체가 humanOnly)
        const p = x.local.trim(); if (!p || p.length > 1000 || !path.isAbsolute(p)) throw err(400, 'BAD_PATH');
        try { return fs.realpathSync(p); } catch { throw err(404, 'FILE_NOT_FOUND'); }
      }
      const s = inside(root, x?.path); if (s === root) throw err(400, 'BAD_PATH');
      return s;
    });
    for (const s of srcs) if (under(s, dest) && fs.statSync(s).isDirectory()) throw err(400, 'BAD_PATH'); // 폴더를 자기 안으로
    const done = [];
    for (const s of srcs) {
      const isDir = fs.statSync(s).isDirectory();
      if (op === 'move' && path.dirname(s) === dest) { done.push(out(s)); continue; } // 같은 폴더로 옮기기 = 그대로
      const t = path.join(dest, freeName(dest, path.basename(s), isDir));
      if (op === 'move') fs.renameSync(s, t);
      else await fs.promises.cp(s, t, { recursive: true, errorOnExist: true, force: false });
      done.push(out(t));
    }
    return done;
  }

  async function route(req, res, url, { readJsonBody, sendJson }) {
    const m = url.pathname.match(/^\/api\/agents\/([^/]+)\/work(?:\/(file|ops|resolve))?$/);
    if (!m) return false;
    const sub = m[2] || '', M = req.method, id = dec(m[1]);
    if (sub === 'resolve' && M === 'GET') { // 바탕화면 메인 프로세스가 받은 상대 경로를 열기·휴지통 전에 확인 (주인 확인 없음: 메인은 화면 요청을 이미 받은 쪽)
      mainCaller(req);
      const a = (await loadDomainStore()).agents?.find((x) => x.id === id); if (!a) throw err(404, 'AGENT_NOT_FOUND');
      const r = rootOf(a); if (r.missing) throw err(404, 'WORK_FOLDER_MISSING', WORK_MISSING());
      sendJson(res, 200, { ok: true, abs: inside(realRoot(r), url.searchParams.get('path') || '') }); return true;
    }
    if (sub === 'ops' && M === 'POST') {
      humanOnly(req);
      const b = await readJsonBody(req);
      const a = own(await loadDomainStore(), id, b.as);
      sendJson(res, 200, { ok: true, items: await ops(rootOf(a), b) }); return true;
    }
    if ((sub === '' || sub === 'file') && (M === 'GET' || (sub === 'file' && M === 'HEAD'))) {
      noTool(req);
      const a = own(await loadDomainStore(), id, url.searchParams.get('as') || ''), r = rootOf(a), rel = url.searchParams.get('path') || '';
      if (sub === 'file') { sendFile(req, res, r, rel); return true; }
      sendJson(res, 200, { ok: true, root: { name: r.name, abs: r.abs, custom: r.custom, missing: r.missing }, ...list(r, rel) }); return true;
    }
    return false;
  }
  return { route };
}
