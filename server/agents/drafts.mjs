// 입력 임시 저장 (v19 A7): 입력칸에 쓰던 글·붙인 조각을 서버 한 곳에 둠 → 다른 화면에 갔다 와도·앱을 다시 켜도 남음
//   기록 = state.json 사람별 drafts {<사람>: {<열쇠>: {text, parts}}} (도메인 저장소의 작은 칸). 열쇠 = 입력칸 정체 (대화 id · 'start' · 'start:<agent id>' · 곁 입력칸 'btw:<대화 id>')
//   파일 칸 = DATA\drafts\<열쇠>\<이름>: 경로가 없는 것(붙여 넣은 캡처 등)만, 대화가 아직 없을 때. 경로 있는 파일은 원본 경로 조각 그대로 (올리지 않음)
//   draft 파일은 그 기록이 가리킬 때만 있음: 기록에서 조각이 빠지면 그 파일 지움 · 보내면 대화 attachments로 옮김(take) · 서버 시작 때 어느 기록도 안 가리키는 파일 지움(sweep). 날짜 어림 없음
// API (사람만): GET /api/drafts/:열쇠?as= → {draft: {text, parts} | null} · PUT /api/drafts/:열쇠 {as, text, parts} (둘 다 비면 기록 지움)
//               POST /api/drafts/:열쇠/files {as, name, data(base64)} → {path, name, kind} (기록에는 화면이 PUT으로 넣음)
import fs from 'node:fs';
import path from 'node:path';
import { humanOnly } from '../uisecret.mjs';
import { checkParts, MSG_BODY_MAX } from '../../shared/parts.mjs';
import { sniffImage } from '../media.mjs';

export const DRAFT_KEY = /^[\w:.-]{1,120}$/;
const TEXT_MAX = 100000, FILE_MAX = 10 * 1024 * 1024; // 파일 = 대화 첨부 올리기와 같은 상한
const err = (code, msg) => Object.assign(new Error(msg), { statusCode: code });
const same = (p) => { const r = path.resolve(String(p)); return process.platform === 'win32' ? r.toLowerCase() : r; }; // 경로 견주기 (Windows = 대소문자 무시)
const isFilePart = (p) => p.type === 'file' || p.type === 'image';

export function createDrafts({ dataDir, loadDomainStore, mutateDomain }) {
  const root = path.join(dataDir, 'drafts');
  const dirOf = (key) => path.join(root, key.replace(/[^\w.-]/g, '_'));
  const under = (dir, p) => { const rel = path.relative(dir, path.resolve(String(p))); return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel); };
  const person = (d, as) => { if (!(d.people || []).some((x) => x.handle === as)) throw err(400, 'INVALID_AS'); return as; };
  const keyOf = (k) => { let key; try { key = decodeURIComponent(k); } catch { throw err(400, 'INVALID_DRAFT_KEY'); } if (!DRAFT_KEY.test(key)) throw err(400, 'INVALID_DRAFT_KEY'); return key; };
  const records = (d) => Object.values(d.drafts || {}).flatMap((m) => Object.values(m || {}));
  const paths = (rec) => (rec?.parts || []).filter(isFilePart).map((p) => same(p.path));
  const rm = (f) => { try { fs.rmSync(f, { force: true }); } catch { /* 잠김 = 다음 시작 때 */ } };
  const rmEmpty = (dir) => { try { fs.rmdirSync(dir); } catch { /* 남은 파일 있음·없음 */ } };

  // 기록 하나 바꾸기 (next = {text, parts} | null). 옛 기록이 가리키던 draft 파일 중 어느 기록도 더는 안 가리키는 것 = 지움
  async function put(as, key, next) {
    let old = null;
    const { domain } = await mutateDomain((d) => {
      const mine = ((d.drafts ||= {})[as] ||= {}); old = mine[key] || null;
      if (next) mine[key] = next; else delete mine[key];
      if (!Object.keys(mine).length) delete d.drafts[as];
      if (!Object.keys(d.drafts).length) delete d.drafts;
    });
    const keep = new Set(records(domain).flatMap(paths));
    for (const p of old?.parts || []) if (isFilePart(p) && under(root, p.path) && !keep.has(same(p.path))) rm(p.path);
    rmEmpty(dirOf(key));
  }
  // 보내기: 이 기록의 draft 파일 조각을 dest(대화 attachments)로 옮기고 경로를 바꾼 조각 목록을 돌려줌 → 기록 지움 (남은 파일도 put이 지움)
  async function take(as, key, parts, dest) {
    const dir = dirOf(key), out = [];
    for (const p of parts) {
      if (!isFilePart(p) || !under(dir, p.path) || !fs.existsSync(p.path)) { out.push(p); continue; }
      fs.mkdirSync(dest, { recursive: true });
      const name = path.basename(p.path), ext = path.extname(name); let to = path.join(dest, name), n = 1;
      while (fs.existsSync(to)) to = path.join(dest, `${path.basename(name, ext)} (${++n})${ext}`);
      try { fs.renameSync(p.path, to); } catch { fs.copyFileSync(p.path, to); rm(p.path); } // 다른 드라이브(작업 폴더를 옮긴 agent) = 복사 뒤 지움
      out.push({ ...p, path: to, name: p.name === name ? path.basename(to) : p.name });
    }
    await put(as, key, null);
    return out;
  }
  // 그 사람의 임시 저장 조각에 있는 경로인지 (파일 주소로 내어 주기의 허용 범위 하나)
  const hasPath = (d, as, p) => Object.values(d.drafts?.[as] || {}).some((rec) => paths(rec).includes(same(p)));
  // 서버 시작 때 한 번: 어느 기록도 안 가리키는 파일 지움
  async function sweep() {
    let dirs; try { dirs = fs.readdirSync(root); } catch { return 0; }
    const keep = new Set(records(await loadDomainStore()).flatMap(paths)); let n = 0;
    for (const name of dirs) {
      const dir = path.join(root, name); let files; try { files = fs.readdirSync(dir); } catch { continue; }
      for (const f of files) if (!keep.has(same(path.join(dir, f)))) { fs.rmSync(path.join(dir, f), { recursive: true, force: true }); n++; }
      rmEmpty(dir);
    }
    return n;
  }

  async function route(req, res, url, { readJsonBody, sendJson }) {
    const m = url.pathname.match(/^\/api\/drafts\/([^/]+)(\/files)?$/);
    if (!m) return false;
    const M = req.method, key = keyOf(m[1]);
    if (M === 'GET' && !m[2]) {
      const d = await loadDomainStore(), as = person(d, url.searchParams.get('as') || '');
      sendJson(res, 200, { ok: true, draft: d.drafts?.[as]?.[key] || null }); return true;
    }
    if (M === 'PUT' && !m[2]) {
      const b = await readJsonBody(req, MSG_BODY_MAX); humanOnly(req, { desktop: false });
      const as = person(await loadDomainStore(), b.as), cp = checkParts(b.parts); if (cp.error) throw err(400, cp.error);
      const text = typeof b.text === 'string' ? b.text.slice(0, TEXT_MAX) : '';
      await put(as, key, text || cp.parts.length ? { text, parts: cp.parts } : null);
      sendJson(res, 200, { ok: true }); return true;
    }
    if (M === 'POST' && m[2]) {
      const b = await readJsonBody(req, 15 * 1024 * 1024); humanOnly(req, { desktop: false });
      person(await loadDomainStore(), b.as);
      const name = String(b.name || '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/^\.+/, '').slice(0, 120) || 'file';
      const buf = Buffer.from(String(b.data || ''), 'base64');
      if (!buf.length) throw err(400, 'EMPTY_FILE');
      if (buf.length > FILE_MAX) throw err(413, 'FILE_TOO_LARGE');
      const dir = dirOf(key); fs.mkdirSync(dir, { recursive: true });
      const ext = path.extname(name); let file = path.join(dir, name), n = 1;
      while (fs.existsSync(file)) file = path.join(dir, `${path.basename(name, ext)} (${++n})${ext}`);
      fs.writeFileSync(file, buf);
      sendJson(res, 200, { ok: true, path: file, name: path.basename(file), size: buf.length, kind: sniffImage(buf) ? 'image' : 'file' }); return true;
    }
    return false;
  }
  return { route, take, hasPath, sweep, dirOf };
}
