// 앱 실행 서버 (앱 규격 v0 L3, docs/specs/app-spec-v0.md 2~6절): 앱 목록 · 앱 파일(격리 헤더) · 앱 통로 /api/app-rpc · 앱별 허락·저장·하루 한도
// 앱 위치: 공식 = <저장소>/apps/built/<id>/<version>/ (함께 배포) · 설치 = <데이터 폴더>/apps/<id>/<version>/ (설치 화면은 L5)
// 데이터 폴더 파일
//   app_grants.json  { apps: { <id>: { enabled?, version?(고정), source?('github'|'zip'|'local', 설치 때 기록), permissions?:[이름], agents?:'*'|[agent id],
//                       always?:[민감 권한, 항상 허락], publisher?, path?(내 폴더 앱), origin? } }, publishers: [믿은 게시자] }
//     공식 앱: 선언한 권한 전부 + agent 전체가 기본 (기록에 permissions가 있으면 선언 ∩ 그것). 설치 앱: 선언 ∩ 기록의 permissions, agents 기본 없음
//     버전 고정(L4): 설치 앱은 version에 고정. 더 새 버전 폴더가 있어도 권한이 늘었으면 동의(POST …/update) 전까지 이전 버전 유지, 안 늘었으면 새 버전을 씀
//     network.allow는 net 권한이 허락됐을 때만 CSP에 들어감
//   app_usage.json   { day:'YYYY-MM-DD', counts: { <id>: n } } (conv.send 하루 한도, 공식 앱은 한도 없음)
//   app_storage/<id>.json  앱 전용 저장 (5MB)
//   app_activity.json { items:[{ at, app, type, ... }] } 활동 기록 90일 (install·update·uninstall·enable·disable·grant·agents·trust·untrust·consent·use·limit)
// 매 요청 디스크에서 읽음 (파일이 작고, 설치·시험이 파일을 바꿔도 바로 반영)
// API
//   GET  /api/apps → { apps:[{ id, name, version, icon, source, enabled }] }
//   GET  /api/apps/<id> → { app:{ …목록 칸, entry, url, description, permissions(허락된 것), declared, allow(network.allow) } }
//   GET  /api/apps/<id>/<version>/<경로> 정적 파일만 (켠 앱의 지금 버전만). CSP = 자기 폴더 + network.allow, sandbox allow-scripts. 시작 HTML엔 SDK를 끼움
//   POST /api/app-rpc/<id>/<method> {as, params, ticket?} → { ok, result } · 호스트만 (X-Acora-App = <id> + Acora 화면 요청 uiCaller). 서버가 켜짐·권한·agent 허락·민감 권한 동의를 다시 확인
// 사람 전용 (L4·L5, humanOnly: X-Acora-App 거절 · Origin · 바탕화면이면 화면 비밀값). 읽기(GET)는 server.mjs가 X-Acora-App을 막고, 앱 화면은 CSP로 /api를 못 부름
//   PUT    /api/apps/<id>/grants {enabled?, permissions?, agents?}   켜기·끄기 · 권한 켜고 끄기 · agent 고르기 (바로 반영)
//   DELETE /api/apps/<id>                                             삭제: 앱 파일(내 폴더 앱은 등록만) + 앱 전용 저장. 앱이 만든 대화는 남음
//   POST   /api/apps/<id>/update {version, permissions, agents?}      권한이 는 새 버전에 동의
//   POST   /api/apps/<id>/consent {permission, decision:'once'|'always'|'deny'} → once면 {ticket} (1회용 2분, 호스트만 앎)
//   GET    /api/apps/_/activity[?app=<id>] → { items } (최근 것부터)
//   GET    /api/apps/_/publishers → { publishers } · POST {publisher} 믿음 · DELETE /api/apps/_/publishers/<이름> 지움
//   POST   /api/apps/_/install/check {kind:'zip', fileName, data} | {kind:'github', url} | {kind:'local', path} → 검사 결과 + token (설치 안 함)
//   POST   /api/apps/_/install {token, trust?, permissions, agents} → 설치 (믿지 않은 게시자면 trust:true 필요, 아니면 409 PUBLISHER_UNTRUSTED)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { blockCsp, appBase, originOk, NET_MAX, APP_CSP_EXTRA } from '../shared/blockcsp.mjs';
import { APP_PERMS, APP_METHODS, HOST_METHODS, SENSITIVE_PERMS, PROMPT_PERMS } from '../shared/appRules.mjs';
import { privateHost } from './netguard.mjs';
import { cleanRel, MIME, extOf, STATIC_EXT } from './blockimport.mjs';
import { uiCaller, humanOnly, APP_HEADER } from './uisecret.mjs';
import { fetchGithub, readZipPackage, readLocalFolder, checkPackage } from './appinstall.mjs';
import { t } from '../shared/i18n/index.mjs';
import { convMsgs } from './agents/workspace.mjs'; // 대화 글 = 보는 갈래의 길 (C4)

const ROOT = path.resolve(import.meta.dirname, '..');
const OFFICIAL_DIR = path.join(ROOT, 'apps', 'built');
const SDK_FILE = path.join(ROOT, 'apps', 'sdk', 'acora-app-sdk.js');
export const APP_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*)+$/; // 소문자·숫자·하이픈, 점으로 2단 이상
export const APP_VERSION = /^\d{1,6}\.\d{1,6}\.\d{1,6}$/;
export const STORAGE_MAX = 5 * 1024 * 1024, DAILY_SEND_MAX = 200;
const FILE_MAX = 5 * 1024 * 1024, TEXT_MAX = 8000, KEY_MAX = 200;
const ACT_DAYS = 90, ACT_MAX = 5000, TICKET_MS = 120000, STAGE_MS = 30 * 60000;
const safeJs = (x) => String(x).replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
const semver = (v) => v.split('.').map(Number);
const newer = (a, b) => { const x = semver(a), y = semver(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };

// app.json 검사 (설치 화면 L5도 씀). 통과하면 정리한 선언, 아니면 { error }
export function checkManifest(m, { official = false, id = null, version = null } = {}) {
  const bad = (why) => ({ error: why });
  if (!m || typeof m !== 'object' || Array.isArray(m)) return bad(t('apps.err.manifestNotObject'));
  if (typeof m.id !== 'string' || m.id.length > 80 || !APP_ID.test(m.id)) return bad(t('apps.err.idFormat'));
  if (id && m.id !== id) return bad(t('apps.err.idFolderMismatch'));
  if (!official && /^acora\./.test(m.id)) return bad(t('apps.err.acoraReserved'));
  if (typeof m.version !== 'string' || !APP_VERSION.test(m.version)) return bad(t('apps.err.versionFormat'));
  if (version && m.version !== version) return bad(t('apps.err.versionFolderMismatch'));
  const name = typeof m.name === 'string' ? m.name.trim() : '';
  if (!name || name.length > 40) return bad(t('apps.err.nameLength'));
  const entry = m.entry === undefined ? 'index.html' : cleanRel(m.entry);
  if (!entry || !/\.html?$/i.test(entry)) return bad(t('apps.err.entryHtml'));
  const icon = m.icon === undefined || m.icon === '' ? '' : cleanRel(m.icon);
  if (icon === null) return bad(t('apps.err.iconPath'));
  const perms = m.permissions === undefined ? [] : m.permissions;
  if (!Array.isArray(perms) || perms.length > 20) return bad(t('apps.err.permissionsList'));
  const permissions = [];
  for (const p of perms) {
    if (!p || !APP_PERMS.includes(p.name)) return bad(t('apps.err.unknownPermission', { name: String(p?.name).slice(0, 40) }));
    const why = typeof p.why === 'string' ? p.why.trim() : '';
    if (!why || [...why].length > 60) return bad(t('apps.err.permissionWhy', { name: p.name }));
    if (permissions.some((x) => x.name === p.name)) return bad(t('apps.err.permissionDuplicate', { name: p.name }));
    permissions.push({ name: p.name, why });
  }
  if (m.style !== undefined && (typeof m.style !== 'string' || [...m.style].length > 500)) return bad(t('apps.err.styleLength'));
  const allow = m.network?.allow === undefined ? [] : m.network.allow;
  if (!Array.isArray(allow) || allow.length > NET_MAX) return bad(t('apps.err.networkAllowCount', { NET_MAX }));
  for (const o of allow) if (!originOk(o) || privateHost(new URL(o).hostname)) return bad(t('apps.err.networkAllowAddress', { o: String(o).slice(0, 80) }));
  return { id: m.id, name, version: m.version, entry, icon, permissions, allow: [...allow],
    description: typeof m.description === 'string' ? m.description.slice(0, 300) : '', style: m.style || '', author: typeof m.author === 'string' ? m.author.slice(0, 80) : '' };
}

export function createApps({ loadDomainStore, dataDir, workspace }) {
  const instDir = path.join(dataDir, 'apps');
  const grantsFile = path.join(dataDir, 'app_grants.json'), usageFile = path.join(dataDir, 'app_usage.json'), storeDir = path.join(dataDir, 'app_storage');
  const actFile = path.join(dataDir, 'app_activity.json'), stageDir = path.join(instDir, '.staging'); // '.staging'은 앱 id 형식이 아니라 목록에 안 잡힘
  const err = (code, msg, reason) => Object.assign(new Error(msg), { statusCode: code, ...(reason ? { reason } : {}) });
  const readJson = (f, dflt) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) ?? dflt; } catch { return dflt; } };
  const writeJson = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); const tmp = `${f}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(v)); fs.renameSync(tmp, f); };
  const warned = new Set(); const warn = (k, why) => { if (!warned.has(k)) { warned.add(k); console.error(`[apps] ${k} 건너뜀: ${why}`); } };
  try { fs.rmSync(stageDir, { recursive: true, force: true }); } catch { /* 지난 실행의 임시 보관 */ }

  // ---------- 허락 기록 (읽고 고치고 쓰기는 한 번에, 중간에 await 없음) ----------
  const readG = () => { const g = readJson(grantsFile, {}); return { ...(g && typeof g === 'object' ? g : {}), apps: g?.apps && typeof g.apps === 'object' ? g.apps : {}, publishers: Array.isArray(g?.publishers) ? g.publishers.filter((x) => typeof x === 'string') : [] }; };
  const editG = (fn) => { const G = readG(); const r = fn(G); writeJson(grantsFile, G); return r; };
  const editGrant = (id, fn) => editG((G) => { const g = G.apps[id] && typeof G.apps[id] === 'object' ? G.apps[id] : {}; const r = fn(g, G); G.apps[id] = g; return r; });

  // ---------- 활동 기록 (90일, 최근 5000개) ----------
  function logAct(app, type, extra = {}) {
    const cut = Date.now() - ACT_DAYS * 864e5, cur = readJson(actFile, {});
    const items = (Array.isArray(cur?.items) ? cur.items : []).filter((x) => x && Date.parse(x.at) >= cut);
    items.push({ at: new Date().toISOString(), app, type, ...extra });
    writeJson(actFile, { items: items.slice(-ACT_MAX) });
  }
  const readAct = (app) => { const cut = Date.now() - ACT_DAYS * 864e5, cur = readJson(actFile, {}); return (Array.isArray(cur?.items) ? cur.items : []).filter((x) => x && Date.parse(x.at) >= cut && (!app || x.app === app)).reverse(); };

  // 한 폴더의 앱들: id → { versions: { ver: 선언 }, dir }
  function scan(root, official) {
    const out = new Map();
    let ids = []; try { ids = fs.readdirSync(root); } catch { return out; }
    for (const id of ids) {
      if (!APP_ID.test(id)) continue;
      let vers = []; try { vers = fs.readdirSync(path.join(root, id)); } catch { continue; }
      for (const v of vers) {
        if (!APP_VERSION.test(v)) continue;
        const dir = path.join(root, id, v), raw = readJson(path.join(dir, 'app.json'), null); if (!raw) continue;
        const m = checkManifest(raw, { official, id, version: v });
        if (m.error) { warn(`${id}@${v}`, m.error); continue; }
        const e = out.get(id) || { versions: {}, root }; e.versions[v] = m; out.set(id, e);
      }
    }
    return out;
  }
  const names = (m) => m.permissions.map((p) => p.name);
  const maxVer = (vs) => vs.reduce((a, b) => (newer(b, a) ? b : a));
  // 지금 쓰는 앱 목록 (허락 반영). 같은 id면 공식 → 내 폴더 앱 → 설치 앱 순
  function all() {
    const G = readG(), grants = G.apps, out = new Map();
    const add = (id, m, dir, official, g, extra = {}) => {
      const declared = names(m);
      const source = official ? 'official' : ['github', 'zip', 'local'].includes(g?.source) ? g.source : 'local';
      const permissions = official && !Array.isArray(g?.permissions) ? declared : declared.filter((n) => Array.isArray(g?.permissions) && g.permissions.includes(n));
      const agents = g?.agents === '*' || (official && g?.agents === undefined) ? '*' : Array.isArray(g?.agents) ? g.agents.filter((x) => typeof x === 'string') : [];
      const publisher = official ? 'acora' : (typeof g?.publisher === 'string' && g.publisher) || id.split('.')[0];
      out.set(id, { ...m, declared: m.permissions, network: m.allow, allow: permissions.includes('net') ? m.allow : [], source, enabled: g?.enabled !== false, permissions, agents, dir,
        always: Array.isArray(g?.always) ? g.always.filter((p) => PROMPT_PERMS.includes(p) && permissions.includes(p)) : [], publisher, trusted: official || G.publishers.includes(publisher),
        origin: g?.origin && typeof g.origin === 'object' ? g.origin : null, update: null, localPath: null, ...extra });
    };
    const gOf = (id) => (grants[id] && typeof grants[id] === 'object' ? grants[id] : null);
    for (const [id, e] of scan(OFFICIAL_DIR, true)) { const v = maxVer(Object.keys(e.versions)); add(id, e.versions[v], path.join(OFFICIAL_DIR, id, v), true, gOf(id)); }
    // 내 폴더 앱 (개발 모드): 복사 없이 그 폴더에서 바로 읽음. 버전은 그 폴더 app.json
    for (const [id, g] of Object.entries(grants)) {
      if (out.has(id) || !APP_ID.test(id) || g?.source !== 'local' || typeof g.path !== 'string') continue;
      const raw = readJson(path.join(g.path, 'app.json'), null); if (!raw) { warn(`${id}(내 폴더)`, 'app.json 없음'); continue; }
      const m = checkManifest(raw, { id }); if (m.error) { warn(`${id}(내 폴더)`, m.error); continue; }
      add(id, m, g.path, false, g, { localPath: g.path });
    }
    for (const [id, e] of scan(instDir, false)) {
      if (out.has(id)) continue;
      const g = gOf(id), vers = Object.keys(e.versions), newest = maxVer(vers);
      let ver = newest, update = null;
      if (g?.version && e.versions[g.version]) { // 고정 버전보다 새 것 중 권한이 안 는 것만 바로 씀
        const base = names(e.versions[g.version]);
        ver = maxVer(vers.filter((v) => !newer(g.version, v) && names(e.versions[v]).every((n) => base.includes(n))));
        if (ver !== newest) update = { version: newest, added: names(e.versions[newest]).filter((n) => !base.includes(n)), declared: e.versions[newest].permissions };
      }
      add(id, e.versions[ver], path.join(instDir, id, ver), false, g, { update });
    }
    return out;
  }
  const pub = (a) => ({ id: a.id, name: a.name, version: a.version, icon: a.icon ? `/api/apps/${a.id}/${a.version}/${a.icon}` : '', source: a.source, enabled: a.enabled });
  const agentOk = (a, agentId) => a.agents === '*' || a.agents.includes(agentId);

  // ---------- 앱 파일 ----------
  let sdkText = null;
  const sdk = () => (sdkText ??= fs.readFileSync(SDK_FILE, 'utf8'));
  // 시작 HTML의 <head> 바로 뒤에 SDK를 끼움 (앱 코드보다 먼저). 파일은 그대로, 보낼 때만
  const inject = (html) => {
    const tag = `<script>/* acora-app-sdk.js */\n${safeJs(sdk())}\n</script>`;
    const m = html.match(/<head(\s[^>]*)?>/i) || html.match(/<html(\s[^>]*)?>/i) || html.match(/^\s*<!doctype[^>]*>/i);
    return m ? html.slice(0, m.index + m[0].length) + tag + html.slice(m.index + m[0].length) : tag + html;
  };
  function serveFile(req, res, id, ver, rest) {
    const a = all().get(id);
    if (!a || !a.enabled || a.version !== ver) throw err(404, 'APP_NOT_FOUND'); // 끈 앱·지금 버전이 아닌 폴더는 안 보냄
    let rel; try { rel = cleanRel(rest.split('/').map(decodeURIComponent).join('/')); } catch { rel = null; }
    if (!rel) throw err(400, 'INVALID_PATH');
    if (a.localPath && (!STATIC_EXT.has(extOf(rel)) || rel.split('/').includes('node_modules'))) throw err(404, 'FILE_NOT_FOUND'); // 내 폴더 앱: 정적 파일만 (설치 앱은 설치 때 이미 고름)
    let real; try { real = fs.realpathSync(path.join(a.dir, ...rel.split('/'))); } catch { throw err(404, 'FILE_NOT_FOUND'); }
    const st = fs.statSync(real);
    if (!real.startsWith(fs.realpathSync(a.dir) + path.sep) || !st.isFile()) throw err(404, 'FILE_NOT_FOUND'); // 바로가기로 밖을 가리켜도 거부
    if (st.size > FILE_MAX) throw err(413, 'FILE_TOO_LARGE');
    const base = appBase(`http://${req.headers.host}`, id, ver);
    const headers = { 'Content-Type': MIME[extOf(rel)] || 'application/octet-stream', 'Content-Security-Policy': `${blockCsp({ base, allow: a.allow, sandbox: true })}; ${APP_CSP_EXTRA}`,
      'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', 'Referrer-Policy': 'same-origin', Vary: 'Origin, Referer' };
    // 격리 iframe은 출처 'null' → 모듈 스크립트·fetch로 자기 파일을 읽을 때만 CORS 허락 (같은 앱 폴더에서 온 요청만, 블록과 같은 규칙)
    if (req.headers.origin === 'null' && String(req.headers.referer || '').startsWith(base)) headers['Access-Control-Allow-Origin'] = 'null';
    let body = fs.readFileSync(real);
    if (rel === a.entry) body = Buffer.from(inject(body.toString('utf8')));
    res.writeHead(200, headers); res.end(req.method === 'HEAD' ? undefined : body);
  }

  // ---------- 앱 전용 저장 (앱마다 파일 1개, 쓰기는 앱마다 한 줄로) ----------
  const storeFile = (id) => path.join(storeDir, `${id}.json`); // id는 APP_ID 검사를 통과한 값만
  const locks = new Map();
  const withStore = (id, fn) => {
    const next = (locks.get(id) || Promise.resolve()).then(() => { const s = readJson(storeFile(id), {}); return fn(s && typeof s === 'object' && !Array.isArray(s) ? s : {}); });
    locks.set(id, next.catch(() => {})); return next;
  };
  const key = (k) => { if (typeof k !== 'string' || !k || k.length > KEY_MAX) throw err(400, 'INVALID_KEY'); return k; };

  // ---------- 하루 한도 (conv.send) ----------
  const today = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
  function countSend(a) {
    if (a.source === 'official') return;
    const u = readJson(usageFile, {}), day = today(), counts = u.day === day && u.counts && typeof u.counts === 'object' ? u.counts : {};
    if ((counts[a.id] || 0) >= DAILY_SEND_MAX) {
      if (counts[a.id] === DAILY_SEND_MAX) { counts[a.id]++; writeJson(usageFile, { day, counts }); logAct(a.id, 'limit', { limit: DAILY_SEND_MAX }); } // 처음 넘을 때 한 번만 기록
      throw err(429, 'APP_DAILY_LIMIT', t('apps.err.dailyLimit', { DAILY_SEND_MAX }));
    }
    counts[a.id] = (counts[a.id] || 0) + 1; writeJson(usageFile, { day, counts });
  }

  // ---------- 통로 함수 (권한·켜짐은 부르기 전에 확인) ----------
  const person = (d, as) => { if (typeof as !== 'string' || !(d.people || []).some((x) => x.handle === as)) throw err(400, 'INVALID_AS'); return as; };
  const myAgent = (d, as, id) => { const ag = (d.agents || []).find((x) => x.id === id && x.owner === as); if (!ag) throw err(404, 'AGENT_NOT_FOUND'); return ag; };
  // 이 앱이 만든 이 사람의 대화만 (다른 대화는 없는 것과 같게 404)
  const appConv = (d, a, as, id) => { const c = (d.convs || []).find((x) => x.id === id && x.app === a.id && x.owner === as); if (!c) throw err(404, 'CONV_NOT_FOUND'); return c; };
  const convOut = (c) => ({ id: c.id, title: c.title, agentId: c.projectId || null, createdAt: c.createdAt, updatedAt: c.updatedAt, working: !!workspace.convWorking?.(c.id) });
  const RPC = {
    'app.info': (a) => ({ id: a.id, name: a.name, version: a.version, source: a.source, permissions: a.permissions }),
    'storage.get': (a, p) => withStore(a.id, (s) => ({ value: Object.hasOwn(s, key(p.key)) ? s[p.key] : null })),
    'storage.list': (a) => withStore(a.id, (s) => ({ keys: Object.keys(s) })),
    'storage.set': (a, p) => withStore(a.id, (s) => {
      key(p.key); if (p.value === undefined) throw err(400, 'INVALID_VALUE');
      const next = { ...s, [p.key]: p.value }, text = JSON.stringify(next);
      if (Buffer.byteLength(text) > STORAGE_MAX) throw err(413, 'STORAGE_FULL', t('apps.err.storageFull'));
      writeJson(storeFile(a.id), next); return { ok: true };
    }),
    'storage.remove': (a, p) => withStore(a.id, (s) => { key(p.key); if (Object.hasOwn(s, p.key)) { delete s[p.key]; writeJson(storeFile(a.id), s); } return { ok: true }; }),
    // 이름·사진 버전만 (지침·메모리·폴더는 안 줌). talk = 이 앱이 말을 걸 수 있는 agent인지
    'agent.list': (a, p, { d, as }) => ({ agents: (d.agents || []).filter((x) => x.owner === as).map((x) => ({ id: x.id, name: x.name, avatar: x.avatarV ? `/api/agents/${x.id}/avatar?v=${x.avatarV}` : null, default: !!x.autoDefault, talk: a.permissions.includes('agent.talk') && agentOk(a, x.id) })) }),
    'conv.create': async (a, p, { d, as }) => {
      const ag = myAgent(d, as, p.agentId);
      if (!agentOk(a, ag.id)) throw err(403, 'AGENT_NOT_ALLOWED', t('apps.err.agentNotAllowed'));
      const title = (typeof p.title === 'string' && p.title.replace(/\s+/g, ' ').trim().slice(0, 60)) || a.name;
      return { conv: convOut(await workspace.newConv(as, ag.id, title, { app: a.id, appSource: a.source })) };
    },
    'conv.send': async (a, p, { d, as }) => {
      const c = appConv(d, a, as, p.convId);
      if (!c.projectId || !agentOk(a, c.projectId)) throw err(403, 'AGENT_NOT_ALLOWED', t('apps.err.agentNotAllowed')); // 만든 뒤 허락을 거뒀으면 막음
      const text = typeof p.text === 'string' ? p.text.trim() : '';
      if (!text || text.length > TEXT_MAX) throw err(400, 'INVALID_TEXT');
      countSend(a);
      const m = await workspace.appSay(c, text, as, a);
      return { messageId: m.id };
    },
    'conv.list': (a, p, { d, as }) => ({ convs: (d.convs || []).filter((c) => c.app === a.id && c.owner === as && (!p.agentId || c.projectId === p.agentId)).sort((x, y) => y.updatedAt.localeCompare(x.updatedAt)).map(convOut) }),
    // 글·승인 대기 여부만 (승인 내용은 호스트 화면에만)
    'conv.messages': (a, p, { d, as }) => {
      const c = appConv(d, a, as, p.convId);
      const messages = convMsgs(d, c).map((m) => ({ id: m.id, authorType: m.authorType === 'human' ? 'human' : 'agent', author: m.author, text: m.text, createdAt: m.createdAt, ...(m.viaApp ? { viaApp: m.viaApp } : {}) }));
      return { conv: convOut(c), messages, waiting: (d.approvals || []).some((x) => x.convId === c.id && x.status === 'pending') };
    },
    // 답하는 중인 턴 멈춤 (이 앱이 만든 이 사람의 대화만, 화면 멈추기와 같은 경로). stopped: 1=멈춤 0=할 일 없음
    'conv.stop': (a, p, { d, as }) => { const c = appConv(d, a, as, p.convId); return { stopped: workspace.stopByConv?.(c.id) ? 1 : 0 }; },
    // 제목 바꾸기 (80자 이하, 이 앱 대화만)
    'conv.rename': async (a, p, { d, as }) => {
      const c = appConv(d, a, as, p.convId);
      const title = typeof p.title === 'string' ? p.title.replace(/\s+/g, ' ').trim() : '';
      if (!title || title.length > 80) throw err(400, 'INVALID_TITLE');
      return { conv: convOut(await workspace.renameConv(c.id, title) || c) };
    },
    // 검사만 하고 글자를 잘라 돌려줌. 보여 주기(앱 위 알림·윈도우 알림)는 호스트가 함
    notify: (a, p) => ({ title: String(p.title ?? '').slice(0, 60), body: String(p.body ?? '').slice(0, 200) }),
  };

  // ---------- 사람 전용: 허락 바꾸기 · 삭제 · 업데이트 동의 · 민감 권한 동의 ----------
  const cleanAgents = (v) => {
    if (v === '*') return '*';
    if (!Array.isArray(v) || v.length > 200 || v.some((x) => typeof x !== 'string' || x.length > 80)) throw err(400, 'INVALID_AGENTS');
    return [...new Set(v)];
  };
  const pickPerms = (declared, v) => { if (!Array.isArray(v)) throw err(400, 'INVALID_PERMISSIONS'); return declared.filter((n) => v.includes(n)); };
  const detail = (a) => ({ ...pub(a), entry: a.entry, url: `/api/apps/${a.id}/${a.version}/${a.entry.split('/').map(encodeURIComponent).join('/')}`, description: a.description, author: a.author,
    permissions: a.permissions, declared: a.declared, allow: a.allow, network: a.network, agents: a.agents, always: a.always, publisher: a.publisher, trusted: a.trusted,
    update: a.update, origin: a.origin, ...(a.localPath ? { path: a.localPath } : {}) });
  function putGrants(a, b) {
    editGrant(a.id, (g) => {
      if (typeof b.enabled === 'boolean' && b.enabled !== a.enabled) { g.enabled = b.enabled; logAct(a.id, b.enabled ? 'enable' : 'disable'); }
      if (b.permissions !== undefined) {
        const next = pickPerms(a.declared.map((x) => x.name), b.permissions), added = next.filter((n) => !a.permissions.includes(n)), removed = a.permissions.filter((n) => !next.includes(n));
        g.permissions = next; if (Array.isArray(g.always)) g.always = g.always.filter((p) => next.includes(p));
        if (added.length || removed.length) logAct(a.id, 'grant', { added, removed });
      }
      if (b.agents !== undefined) { g.agents = cleanAgents(b.agents); if (JSON.stringify(g.agents) !== JSON.stringify(a.agents)) logAct(a.id, 'agents', { agents: g.agents }); }
    });
  }
  function uninstall(id) {
    const a = all().get(id), g = readG().apps[id];
    if (!a && !g) throw err(404, 'APP_NOT_FOUND');
    if (a?.source === 'official') throw err(400, 'OFFICIAL_APP', t('apps.err.officialOffOnly'));
    if (!a?.localPath && !g?.path) fs.rmSync(path.join(instDir, id), { recursive: true, force: true }); // id는 APP_ID 형식만 (경로 넘기 없음). 내 폴더 앱은 그 폴더를 지우지 않음
    fs.rmSync(storeFile(id), { force: true });
    editG((G) => { delete G.apps[id]; });
    const u = readJson(usageFile, {}); if (u?.counts?.[id] !== undefined) { delete u.counts[id]; writeJson(usageFile, u); }
    logAct(id, 'uninstall', { version: a?.version });
  }
  const tickets = new Map(); // ticket → { app, perm, exp } · 1회용
  function consent(a, b) {
    const perm = b.permission;
    if (!PROMPT_PERMS.includes(perm) || !a.permissions.includes(perm)) throw err(400, 'INVALID_PERMISSION');
    if (!['once', 'always', 'deny'].includes(b.decision)) throw err(400, 'INVALID_DECISION');
    logAct(a.id, 'consent', { permission: perm, decision: b.decision });
    if (b.decision === 'always') editGrant(a.id, (g) => { g.always = [...new Set([...(Array.isArray(g.always) ? g.always : []), perm])]; });
    if (b.decision !== 'once') return {};
    const now = Date.now(); for (const [k, t] of tickets) if (t.exp < now) tickets.delete(k);
    const ticket = crypto.randomBytes(18).toString('hex'); tickets.set(ticket, { app: a.id, perm, exp: now + TICKET_MS });
    return { ticket };
  }
  const takeTicket = (t, app, perm) => { const x = typeof t === 'string' && tickets.get(t); if (!x || x.app !== app || x.perm !== perm || x.exp < Date.now()) return false; tickets.delete(t); return true; };

  // ---------- 설치: 검사(임시 보관) → 사람 동의 → 설치 ----------
  const stages = new Map(); // token → { manifest, source, publisher, dir?(임시 폴더) | path?(내 폴더), origin, at }
  const dropStage = (t) => { const s = stages.get(t); stages.delete(t); if (s?.dir) fs.rmSync(s.dir, { recursive: true, force: true }); };
  async function installCheck(b, req) {
    for (const [t, s] of stages) if (Date.now() - s.at > STAGE_MS) dropStage(t);
    let pkg, source, publisher = null, origin;
    if (b.kind === 'zip') { pkg = readZipPackage(b.data); source = 'zip'; origin = { kind: 'zip', fileName: String(b.fileName || '').slice(0, 120) }; }
    else if (b.kind === 'github') { pkg = await fetchGithub(b.url); source = 'github'; publisher = pkg.publisher; origin = pkg.origin; }
    else if (b.kind === 'local') {
      humanOnly(req, { desktop: true }); // 내 폴더는 바탕화면 앱에서만
      pkg = readLocalFolder(b.path, { forbid: [ROOT, dataDir] }); source = 'local'; origin = { kind: 'local' };
    } else throw err(400, 'INVALID_KIND');
    const { manifest: m, warnings, license } = checkPackage(pkg, checkManifest);
    publisher ||= m.id.split('.')[0];
    const cur = all().get(m.id);
    if (cur?.source === 'official' || fs.existsSync(path.join(OFFICIAL_DIR, m.id))) throw err(409, 'OFFICIAL_ID', t('apps.err.officialId'));
    if (cur && !newer(m.version, cur.version) && !(source === 'local' && cur.localPath)) throw err(409, 'APP_EXISTS', t('apps.err.versionExists', { version: cur.version }));
    const token = crypto.randomBytes(18).toString('hex'), st = { manifest: m, source, publisher, origin, at: Date.now() };
    if (source === 'local') st.path = pkg.dir;
    else { // 임시 폴더에 풀어 둠 (동의 전엔 앱 목록에 안 잡힘)
      st.dir = path.join(stageDir, token);
      for (const f of pkg.files) { const t = path.join(st.dir, ...f.rel.split('/')); fs.mkdirSync(path.dirname(t), { recursive: true }); fs.writeFileSync(t, f.data); }
    }
    stages.set(token, st);
    const G = readG();
    return { token, source, publisher, trusted: G.publishers.includes(publisher), warnings, license, files: pkg.files.length, origin,
      app: { id: m.id, name: m.name, version: m.version, description: m.description, author: m.author, permissions: m.permissions, network: m.allow },
      existing: cur ? { version: cur.version, source: cur.source, permissions: cur.permissions, agents: cur.agents } : null,
      added: cur ? names(m).filter((n) => !cur.declared.some((p) => p.name === n)) : names(m) };
  }
  function install(b, req) {
    const st = typeof b.token === 'string' && stages.get(b.token);
    if (!st) throw err(410, 'STAGE_EXPIRED', t('apps.err.stageExpired'));
    if (st.source === 'local') humanOnly(req, { desktop: true });
    const m = st.manifest, cur = all().get(m.id);
    if (cur && !newer(m.version, cur.version) && !(st.source === 'local' && cur.localPath)) throw err(409, 'APP_EXISTS', t('apps.err.versionExists', { version: cur.version }));
    const trusted = readG().publishers.includes(st.publisher);
    if (!trusted && b.trust !== true) throw err(409, 'PUBLISHER_UNTRUSTED', t('apps.err.publisherUntrusted'));
    const permissions = pickPerms(names(m), b.permissions), agents = cleanAgents(b.agents ?? []);
    if (st.dir) {
      const dst = path.join(instDir, m.id, m.version);
      if (fs.existsSync(dst)) throw err(409, 'APP_EXISTS');
      fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.renameSync(st.dir, dst);
    }
    stages.delete(b.token);
    editG((G) => {
      if (!trusted) G.publishers.push(st.publisher);
      const old = G.apps[m.id] && typeof G.apps[m.id] === 'object' ? G.apps[m.id] : {};
      G.apps[m.id] = { enabled: old.enabled !== false, source: st.source, publisher: st.publisher, permissions, agents, origin: st.origin,
        ...(st.source === 'local' ? { path: st.path } : { version: m.version }), ...(Array.isArray(old.always) ? { always: old.always.filter((p) => permissions.includes(p)) } : {}) };
    });
    if (!trusted) logAct(null, 'trust', { publisher: st.publisher });
    logAct(m.id, cur ? 'update' : 'install', { version: m.version, ...(cur ? { from: cur.version } : {}), source: st.source, permissions, agents });
    return { app: detail(all().get(m.id)) };
  }

  async function route(req, res, url, { readJsonBody, sendJson }) {
    const p = url.pathname, M = req.method;
    if (!p.startsWith('/api/apps') && !p.startsWith('/api/app-rpc/')) return false;
    if (p === '/api/apps' && M === 'GET') { sendJson(res, 200, { ok: true, apps: [...all().values()].map(pub).sort((x, y) => x.name.localeCompare(y.name)) }); return true; }
    // '_'는 앱 id 형식이 아님 → 앱 관리 API 자리
    if (p === '/api/apps/_/activity' && M === 'GET') { const id = url.searchParams.get('app'); sendJson(res, 200, { ok: true, items: readAct(id || null) }); return true; }
    if (p === '/api/apps/_/publishers') {
      if (M === 'GET') { sendJson(res, 200, { ok: true, publishers: readG().publishers }); return true; }
      if (M !== 'POST') throw err(405, 'METHOD_NOT_ALLOWED');
      humanOnly(req);
      const b = await readJsonBody(req), name = typeof b.publisher === 'string' ? b.publisher.trim().toLowerCase() : '';
      if (!/^[\w.-]{1,100}$/.test(name)) throw err(400, 'INVALID_PUBLISHER');
      const fresh = editG((G) => { if (G.publishers.includes(name)) return false; G.publishers.push(name); return true; });
      if (fresh) logAct(null, 'trust', { publisher: name });
      sendJson(res, 200, { ok: true, publishers: readG().publishers }); return true;
    }
    const pm = p.match(/^\/api\/apps\/_\/publishers\/([^/]+)$/);
    if (pm) {
      if (M !== 'DELETE') throw err(405, 'METHOD_NOT_ALLOWED');
      humanOnly(req);
      let name; try { name = decodeURIComponent(pm[1]).toLowerCase(); } catch { throw err(400, 'INVALID_PUBLISHER'); }
      const had = editG((G) => { const n = G.publishers.length; G.publishers = G.publishers.filter((x) => x !== name); return G.publishers.length !== n; });
      if (had) logAct(null, 'untrust', { publisher: name });
      sendJson(res, 200, { ok: true, publishers: readG().publishers }); return true;
    }
    if (p === '/api/apps/_/install/check' || p === '/api/apps/_/install') {
      if (M !== 'POST') throw err(405, 'METHOD_NOT_ALLOWED');
      humanOnly(req);
      const b = await readJsonBody(req, 30 * 1024 * 1024); // zip(base64) 20MB
      const check = p.endsWith('/check');
      sendJson(res, check ? 200 : 201, { ok: true, ...(check ? await installCheck(b, req) : install(b, req)) }); return true;
    }
    if (p.startsWith('/api/apps/_/')) throw err(404, 'NOT_FOUND');
    const one = p.match(/^\/api\/apps\/([^/]+)$/);
    if (one && M === 'GET') {
      const a = all().get(one[1]); if (!a) throw err(404, 'APP_NOT_FOUND');
      sendJson(res, 200, { ok: true, app: detail(a) });
      return true;
    }
    if (one && M === 'DELETE') {
      humanOnly(req);
      if (!APP_ID.test(one[1])) throw err(404, 'APP_NOT_FOUND');
      uninstall(one[1]); sendJson(res, 200, { ok: true }); return true;
    }
    const act = p.match(/^\/api\/apps\/([^/]+)\/(grants|update|consent)$/);
    if (act) {
      if (M !== (act[2] === 'grants' ? 'PUT' : 'POST')) throw err(405, 'METHOD_NOT_ALLOWED');
      humanOnly(req);
      const a = all().get(act[1]); if (!a) throw err(404, 'APP_NOT_FOUND');
      const b = await readJsonBody(req);
      if (act[2] === 'grants') { putGrants(a, b); sendJson(res, 200, { ok: true, app: detail(all().get(a.id)) }); return true; }
      if (act[2] === 'consent') { sendJson(res, 200, { ok: true, ...consent(a, b) }); return true; }
      // 업데이트 동의: 권한이 는 새 버전으로 바꿈
      if (!a.update || (b.version !== undefined && b.version !== a.update.version)) throw err(409, 'NO_UPDATE');
      const u = a.update, permissions = pickPerms(u.declared.map((x) => x.name), b.permissions);
      editGrant(a.id, (g) => { g.version = u.version; g.permissions = permissions; if (b.agents !== undefined) g.agents = cleanAgents(b.agents); });
      logAct(a.id, 'update', { version: u.version, from: a.version, permissions });
      sendJson(res, 200, { ok: true, app: detail(all().get(a.id)) }); return true;
    }
    const fm = p.match(/^\/api\/apps\/([^/]+)\/([^/]+)\/(.+)$/);
    if (fm) {
      if (M !== 'GET' && M !== 'HEAD') throw err(405, 'METHOD_NOT_ALLOWED');
      serveFile(req, res, fm[1], fm[2], fm[3]); return true;
    }
    const rm = p.match(/^\/api\/app-rpc\/([^/]+)\/([^/]+)$/);
    if (rm) {
      if (M !== 'POST') throw err(405, 'METHOD_NOT_ALLOWED');
      uiCaller(req); // Acora 화면만 (AI 도구 머리·Origin 없음 거절, 바탕화면 앱이면 화면 비밀값까지)
      if (req.headers[APP_HEADER] !== rm[1]) throw err(403, 'APP_MISMATCH'); // 앱 id는 호스트가 붙인 것만
      const a = all().get(rm[1]); if (!a) throw err(404, 'APP_NOT_FOUND');
      if (!a.enabled) throw err(403, 'APP_DISABLED');
      const method = rm[2];
      if (!Object.hasOwn(APP_METHODS, method) || HOST_METHODS.includes(method)) throw err(404, 'METHOD_NOT_FOUND');
      const need = APP_METHODS[method];
      if (need && !a.permissions.includes(need)) throw err(403, 'PERMISSION_DENIED');
      const b = await readJsonBody(req), d = await loadDomainStore(), as = person(d, b.as);
      // 외부 앱의 민감 권한 첫 사용: 호스트 창에서 사람이 [이번만]을 눌러 받은 1회용 표가 있어야 함 ([항상 허락]이면 always에 기록)
      if (need && PROMPT_PERMS.includes(need) && a.source !== 'official' && !a.always.includes(need) && !takeTicket(b.ticket, a.id, need)) throw err(403, 'CONSENT_REQUIRED', t('apps.err.consentRequired'));
      if (!Object.hasOwn(RPC, method)) throw err(501, 'NOT_IMPLEMENTED'); // 표에는 있지만 아직 만들지 않은 함수 (pick.* · workflow.run)
      const params = b.params && typeof b.params === 'object' && !Array.isArray(b.params) ? b.params : {};
      const result = await RPC[method](a, params, { d, as });
      if (SENSITIVE_PERMS.includes(need) && !['conv.list', 'conv.messages'].includes(method)) logAct(a.id, 'use', { method }); // 읽기만 하는 것은 빼고 기록
      sendJson(res, 200, { ok: true, result });
      return true;
    }
    return false;
  }
  return { route, list: () => [...all().values()].map(pub), checkManifest };
}
