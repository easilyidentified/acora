// 플러그인 화면 서버 (P2, docs/specs/storage-engine-v0.md 3절): 받은 플러그인에서 스킬만 꺼내 Acora 원본(DATA\capabilities)에 넣음
// 이 파일은 엔진 전용 명령을 부르지 않음 (엔진 쪽 목록·켜고 끄기는 번역기 inventory·setEnabled). 넣은 것은 대화 세션마다 server/capabilities.mjs forSession()이 엔진 번역기에 넘김
// 커넥터(계정 커넥터·MCP)는 Acora가 관리하지 않음 (12-01 단순화): 엔진이 알려 준 것을 보여 주기만 하고, 연결·추가·켜고 끄기·도구 권한은 엔진 앱에서 (도구별 허용 = 대화 승인 카드 '다시 묻지 않음')
//   전에 Acora에서 추가한 MCP(capabilities\mcp.json에 남은 것: 손으로 넣은 서버 · 플러그인에서 들어온 서버)는 말없이 지우지 않음: 커넥터 줄에 '이전에 Acora에서 추가' + [지우기] (mcp-remove). 지울 때까지 대화에는 전처럼 들어감
//
// 출처 (모두 사람이 적음): GitHub owner/repo · https://github.com/owner/repo[/tree/<ref>/<폴더>] · https zip 주소 · 내 PC 폴더 전체 경로
//   받기는 https만 (넘겨주기 뒤도). GitHub는 커밋 고정 zip. 받은 내용은 믿지 않음: 파일로 옮기기만 하고 아무것도 실행하지 않음 (설치 스크립트·훅 명령 안 돌림)
//   마켓(.claude-plugin/marketplace.json)이면 그 안 플러그인 목록 (같은 저장소 폴더 · 다른 GitHub 저장소)
// 플러그인 하나에서 꺼내는 것 (Claude Code 플러그인 형식)
//   스킬 : skills\<폴더>\SKILL.md (+ plugin.json skills 경로) → capabilities\skills\<폴더>\
//   MCP(plugin.json mcpServers · .mcp.json)·훅·명령(commands)·하위 agent(agents) = 옮기지 않음 → 이름·개수만 보여 줌 (미리 보기 mcp · skipped). MCP는 '커넥터 · 엔진에서'
//
// API (바꾸기·불러오기는 사람 전용 + 바탕화면 앱만, 앱 요청 거절)
//   GET  /api/plugins                       → { ok, plugins:[{name, version, description, source, enabled, mcp, skills, skipped, addedAt}], mcp:[{name, type, target, plugin, enabled}](전에 추가한 것), skills:[{name, dir, description, plugin, enabled}] }
//   GET  /api/plugins/inuse[?fresh=1]         → { ok, engines:[{id, label, installed, account, error, checkedAt, checking}], items, plugins }  '사용 중' 한 벌 = 엔진마다 읽은 것 + 위 목록 (server/pluginlist.mjs mergeInUse)
//   GET  /api/plugins/browse?q=&kind=all|connector|skill&limit=&fresh=1 → { ok, items, total, refreshing, error(목록을 못 받은 이유 한 줄, 없으면 '') }  '둘러보기' = 엔진 마켓(번역기 catalog) + 공식 MCP 레지스트리(server/mcpregistry.mjs, 알려 주기만) + 추천 커넥터(shared/connectors.json), 이미 쓰는 것은 뺌 (server/pluginlist.mjs browseList)
//   POST /api/plugins/preview {source}      → { ok, token, items:[{name, version, description, mcp:[{name,type,target}], skills:[{name,description}], skipped, remote?, error?}] } (10분 기억)
//   POST /api/plugins/contents {key 'cat:<엔진>:<이름@마켓>'} → { ok, item }  둘러보기 플러그인 안에 든 것 (자세히 보기): 출처를 받아 미리 보기와 같은 요약. 10분 안에 [추가]하면 다시 받지 않음
//   POST /api/plugins/action {action, …}    → { ok }
//     plugin-add {token, name} · plugin-remove {name} (전에 그 플러그인에서 들어온 MCP도 같이 빠짐) · mcp-remove {name} (전에 Acora에서 추가한 MCP 지우기. 플러그인에서 들어온 것도 됨)
//     catalog-add {key 'cat:<엔진>:<이름@마켓>'}  둘러보기의 플러그인 추가·새 판으로 올리기 = 그 목록에 적힌 GitHub 출처를 받아 위 plugin-add와 같은 길로 (스킬만 Acora에, 모든 엔진에서 씀). 넣은 판(rev)을 plugins.json catalog에 적어 '업데이트' 표시에 씀
//     skill-link {path, engine, on}  다른 모델에서도 쓰기 = 한 엔진의 개인 제작 스킬 폴더를 다른 엔진 대화에서도 (사본 없음: capabilities links에 원본 자리만. 목록의 link 그대로)
//     set-enabled {targets:[{target, kind, id}], on}  켜고 끄기 = 그 항목의 원본에 적음 (목록의 toggle 그대로): target 'acora' = capabilities (kind plugin) · target 엔진 id = 번역기 setEnabled (엔진 자체 설정)
//   마켓 안 다른 저장소 항목은 GitHub만, 미리 보기 때 받아 내용을 보여 줌 (resolveRemotes, 출처 판정은 sourceKind 한 곳)
//   바꾸는 일은 한 번에 하나 (대기열). 활동 기록 plugins_activity.json (최근 500)
// 목록 출처 (v13): 엔진 마켓 말고도 같은 약속({id, label, catalog() → {items}})을 지키는 출처를 sources로 받음 = Community의 skill 목록 (server/wfcommunity.mjs skillSource)
//   둘러보기·자세히 보기·catalog-add·'업데이트' 판정이 엔진 마켓과 같은 길. 출처가 added(id)를 주면 넣은 뒤 부름 (설치 횟수)
//   스킬 하나짜리 저장소 (맨 위에 SKILL.md, skills\ 폴더 없음) = 그 저장소 전체가 스킬 하나
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { readZip } from './blockimport.mjs';
import { parseGithub, systemFolder } from './appinstall.mjs';
import { safeGet, privateHost } from './netguard.mjs';
import { humanOnly } from './uisecret.mjs';
import { validMcpName, skillMeta } from './capabilities.mjs';
import { mergeInUse, browseList, updatesOf } from './pluginlist.mjs';
import { createRegistry } from './mcpregistry.mjs';
import { t } from '../shared/i18n/index.mjs';

const CURATED = (() => { try { return JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'shared', 'connectors.json'), 'utf8')).items || []; } catch { return []; } })(); // 추천 커넥터 (앱과 함께 배포)

const fail = (code, msg, reason) => Object.assign(new Error(msg), { statusCode: code, ...(reason ? { reason } : {}) });
const PKG_MAX = 30 * 1024 * 1024, FILES_MAX = 3000, PREVIEW_TTL = 10 * 60_000;
export const validPluginName = (s) => typeof s === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(s);

// ---------- 입력 검사 ----------
const SAFE_URL = /^[A-Za-z0-9:/._~%@+=,-]+$/;
const httpsOk = (s, max = 500) => {
  if (typeof s !== 'string' || s.length > max || !SAFE_URL.test(s) || !/^https:\/\//i.test(s)) return null;
  let u; try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash || privateHost(u.hostname)) return null;
  return u;
};
// 패키지 안 경로: 빈 칸·..·절대·역슬래시·제어 문자·Windows 예약 이름(CON·NUL·COM1 …)·끝 점/공백 거부 (앞 점은 허용: .claude-plugin · .mcp.json)
const RESERVED = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\..*)?$/i;
const segOk = (x) => !!x && x !== '.' && x !== '..' && !RESERVED.test(x) && !/[. ]$/.test(x);
export const relOk = (r) => typeof r === 'string' && r.length > 0 && r.length <= 300 && !/[\\\x00-\x1f:*?"<>|]/.test(r) && !r.startsWith('/') && r.split('/').every(segOk);
const SKIP = /(^|\/)(\.git|node_modules)(\/|$)/;
const joinRel = (...ps) => ps.filter(Boolean).join('/').split('/').filter((x) => x && x !== '.').join('/');

// ---------- 받기 → 패키지 files: Map(rel → Buffer) ----------
function addFile(files, rel, data, size) {
  if (!relOk(rel) || SKIP.test(rel)) return;
  if (files.size >= FILES_MAX) throw fail(413, 'TOO_MANY_FILES', t('plugins.err.tooManyFiles', { FILES_MAX }));
  files.total = (files.total || 0) + size; if (files.total > PKG_MAX) throw fail(413, 'PACKAGE_TOO_LARGE', t('plugins.err.tooLarge'));
  files.set(rel, data);
}
function fromZip(buf, sub = '') {
  const entries = readZip(buf, { totalMax: 4 * 1024 * 1024 * 1024 }), tops = new Set(entries.map((e) => e.name.split('/')[0]));
  const root = tops.size === 1 && entries.every((e) => e.name.includes('/')) ? [...tops][0] + '/' : '';
  const pre = root + (sub ? sub.replace(/\/?$/, '/') : ''), files = new Map();
  for (const e of entries) if (e.name.startsWith(pre)) { const rel = e.name.slice(pre.length); if (relOk(rel) && !SKIP.test(rel)) addFile(files, rel, e.get(), e.size); }
  if (!files.size) throw fail(404, 'EMPTY_PACKAGE', t('plugins.err.emptyPackage'));
  return files;
}
function fromFolder(p, forbid) {
  let real; try { real = fs.realpathSync(p); } catch { throw fail(404, 'FOLDER_NOT_FOUND', t('plugins.err.folderNotFound')); }
  if (!fs.statSync(real).isDirectory()) throw fail(400, 'NOT_A_FOLDER', t('plugins.err.notAFolder'));
  if (systemFolder(real, forbid)) throw fail(400, 'SYSTEM_FOLDER', t('plugins.err.systemFolder'));
  const files = new Map();
  const walk = (dir, pre) => {
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = pre + d.name;
      if (d.isSymbolicLink() || SKIP.test(rel)) continue; // 바로가기·정션은 따라가지 않음
      if (d.isDirectory()) walk(path.join(dir, d.name), rel + '/');
      else if (d.isFile() && relOk(rel)) { const f = path.join(dir, d.name); addFile(files, rel, fs.readFileSync(f), fs.statSync(f).size); }
    }
  };
  walk(real, '');
  return files;
}
async function fromGithub(input) {
  const { owner, repo, ref, sub } = parseGithub(input);
  const c = await safeGet(`https://api.github.com/repos/${owner}/${repo}/commits/${ref || 'HEAD'}`, { timeoutMs: 20000, maxBytes: 64 * 1024, headers: { accept: 'application/vnd.github.sha' }, httpsOnly: true });
  if (c.status === 404 || c.status === 422) throw fail(404, 'GITHUB_NOT_FOUND', t('plugins.err.repoNotFound'));
  if (c.status !== 200) throw fail(502, `UPSTREAM_${c.status}`, t('plugins.err.githubNoResponse'));
  const sha = c.body.toString('utf8').trim(); if (!/^[0-9a-f]{40}$/.test(sha)) throw fail(502, 'GITHUB_SHA');
  const r = await safeGet(`https://codeload.github.com/${owner}/${repo}/zip/${sha}`, { timeoutMs: 120000, maxBytes: 100 * 1024 * 1024, httpsOnly: true })
    .catch((e) => { throw e.message === 'FETCH_TOO_LARGE' ? fail(413, 'PACKAGE_TOO_LARGE', t('plugins.err.repoTooLarge')) : e; });
  if (r.status !== 200) throw fail(502, `UPSTREAM_${r.status}`, t('plugins.err.downloadFailed'));
  return { files: fromZip(r.body, sub), source: `github:${owner}/${repo}${sub ? '/' + sub : ''}@${sha.slice(0, 12)}` };
}
// 출처 종류 판정 한 곳 → 'folder'(이 PC 절대 경로만: 드라이브 C:\… · Mac·Linux /…, \\서버\공유·//서버 거부) | 'github'(owner/repo·https://github.com/…, parseGithub 통과) | 'zip'(https …zip) | null
export function sourceKind(input) {
  const s = String(input || '').trim();
  if (!s || s.length > 500) return null;
  if (/^[A-Za-z]:[\\/]/.test(s) || /^\/(?![\\/])/.test(s)) return 'folder';
  if (/^[\w.-]+\/[\w.-]+(\/[\w./-]*)?(@[\w./-]+)?$/.test(s) || /^https:\/\/(www\.)?github\.com\//i.test(s)) { try { const g = parseGithub(s); return [g.owner, g.repo].some((x) => /^\.+$/.test(x)) ? null : 'github'; } catch { return null; } } // owner·repo가 점뿐(..)이면 거부
  const u = httpsOk(s); return u && /\.zip$/i.test(u.pathname) ? 'zip' : null;
}
// GitHub만 받기 (마켓 안 다른 저장소 항목: 패키지 속 글이 고른 출처라 GitHub 말고는 절대 안 감)
export const fetchGithubOnly = (repo) => (sourceKind(repo) === 'github' ? fromGithub(String(repo).trim()) : Promise.reject(fail(422, 'INVALID_SOURCE', t('plugins.err.notGithubSource'))));
// 출처 글(사람이 적음) → { files, source }
export async function fetchSource(input, { forbid = [] } = {}) {
  const s = String(input || '').trim(), kind = sourceKind(s);
  if (kind === 'folder') return { files: fromFolder(s, forbid), source: s };
  if (kind === 'github') return fromGithub(s);
  if (kind !== 'zip') throw fail(400, 'INVALID_SOURCE', t('plugins.err.sourceHint'));
  const u = httpsOk(s);
  const r = await safeGet(u.href, { timeoutMs: 120000, maxBytes: PKG_MAX, httpsOnly: true }).catch((e) => { throw e.message === 'FETCH_TOO_LARGE' ? fail(413, 'PACKAGE_TOO_LARGE', t('plugins.err.tooLarge')) : e; });
  if (r.status !== 200) throw fail(502, `UPSTREAM_${r.status}`, t('plugins.err.downloadFailed'));
  return { files: fromZip(r.body), source: u.href };
}

// ---------- 패키지 읽기 ----------
const json = (files, rel) => { const b = files.get(rel); if (!b) return null; try { return JSON.parse(b.toString('utf8').replace(/^﻿/, '')); } catch { return null; } };
const under = (files, base) => [...files.keys()].filter((k) => !base || k.startsWith(base + '/'));
const childDirs = (files, dir) => [...new Set(under(files, dir).map((k) => k.slice(dir ? dir.length + 1 : 0).split('/')).filter((p) => p.length > 1).map((p) => p[0]))];
const mdCount = (files, dir) => under(files, dir).filter((k) => /\.md$/i.test(k) && k.slice(dir.length + 1).split('/').length === 1).length;
const serverTarget = (x) => (x?.url ? String(x.url) : [x?.command, ...(Array.isArray(x?.args) ? x.args : [])].filter(Boolean).join(' ')).slice(0, 200);
// 플러그인 하나 (base = 패키지 안 폴더, '' = 맨 위) → 요약 + 꺼낼 것
export function inspectPlugin(files, base = '', entry = null, fallback = 'plugin') {
  const pj = json(files, joinRel(base, '.claude-plugin/plugin.json')) || {};
  const name = String(pj.name || entry?.name || fallback);
  // MCP: plugin.json mcpServers(묶음·경로) → 마켓 항목 mcpServers → .mcp.json ({mcpServers} 또는 맨 묶음)
  let mcpRaw = pj.mcpServers ?? entry?.mcpServers ?? json(files, joinRel(base, '.mcp.json'));
  if (typeof mcpRaw === 'string') mcpRaw = relOk(joinRel(base, mcpRaw)) ? json(files, joinRel(base, mcpRaw)) : null;
  if (mcpRaw?.mcpServers) mcpRaw = mcpRaw.mcpServers;
  const mcp = mcpRaw && typeof mcpRaw === 'object' && !Array.isArray(mcpRaw) ? Object.entries(mcpRaw).slice(0, 50) : [];
  // 스킬: skills\<폴더>\SKILL.md + plugin.json skills (경로 하나·여럿: 스킬 폴더 또는 스킬 폴더들의 부모)
  const skillDirs = new Set();
  const scan = (dir) => { if (files.has(joinRel(dir, 'SKILL.md'))) skillDirs.add(dir); else for (const c of childDirs(files, dir)) if (files.has(joinRel(dir, c, 'SKILL.md'))) skillDirs.add(joinRel(dir, c)); };
  scan(joinRel(base, 'skills'));
  for (const sp of [pj.skills].flat().filter((x) => typeof x === 'string')) if (relOk(joinRel(base, sp))) scan(joinRel(base, sp));
  if (!skillDirs.size && files.has(joinRel(base, 'SKILL.md'))) skillDirs.add(base); // 스킬 하나짜리 저장소: 맨 위 SKILL.md = 폴더 전체가 스킬 (폴더 이름 = 스킬 이름, 못 쓰는 글자면 플러그인 이름)
  const skills = [...skillDirs].slice(0, 100).map((d) => { const m = skillMeta(files.get(joinRel(d, 'SKILL.md')).toString('utf8')), dir = d === base ? [m.name, name].find(validPluginName) || 'skill' : d.split('/').pop(); return { dir, from: d, name: m.name || dir, description: m.description }; });
  // 옮기지 않는 것: 훅(명령 실행) · 명령 · 하위 agent
  const hk = pj.hooks && typeof pj.hooks === 'object' ? pj.hooks : json(files, joinRel(base, typeof pj.hooks === 'string' ? pj.hooks : 'hooks/hooks.json'));
  const hooks = Object.values(hk?.hooks || hk || {}).flat().reduce((n, g) => n + (Array.isArray(g?.hooks) ? g.hooks.length : 0), 0);
  const skipped = { hooks, commands: mdCount(files, joinRel(base, 'commands')), agents: mdCount(files, joinRel(base, 'agents')) };
  const looks = Object.keys(pj).length > 0 || mcp.length > 0 || skills.length > 0;
  return { name, version: String(pj.version || entry?.version || ''), description: String(pj.description || entry?.description || '').slice(0, 300), base, mcp, skills, skipped, looks };
}
const summary = (p) => ({ name: p.name, version: p.version, description: p.description, mcp: p.mcp.map(([n, x]) => ({ name: n, type: x?.type || (x?.url ? 'http' : 'stdio'), target: serverTarget(x) })),
  skills: p.skills.map((s) => ({ name: s.name, description: s.description })), skipped: p.skipped, ...(p.remote ? { remote: p.remote } : {}), ...(p.error ? { error: p.error } : {}) });
// 패키지 → 플러그인 목록 (마켓이면 여럿)
export function discover(files, fallback = 'plugin') {
  const mk = json(files, '.claude-plugin/marketplace.json');
  if (mk && Array.isArray(mk.plugins)) {
    const root = typeof mk.metadata?.pluginRoot === 'string' ? mk.metadata.pluginRoot : '';
    return mk.plugins.filter((e) => e && typeof e.name === 'string').slice(0, 200).map((e) => {
      const src = e.source, empty = inspectPlugin(new Map(), '', e, e.name);
      if (typeof src === 'string') { const base = joinRel(root, src); return base === '' || relOk(base) ? inspectPlugin(files, base, e, e.name) : { ...empty, error: t('plugins.err.pathError') }; }
      const cand = src?.source === 'github' ? src.repo : src?.source === 'url' ? String(src.url || '').replace(/\.git$/, '') : null;
      const gh = typeof cand === 'string' && sourceKind(cand) === 'github' ? cand.trim() : null; // 내 PC 경로·\\서버·http 등은 여기서 끝 (fetchSource로 안 감)
      return { ...empty, ...(gh ? { remote: gh } : { error: t('plugins.err.unsupportedSource') }) };
    });
  }
  const one = inspectPlugin(files, '', null, fallback);
  if (!one.looks) throw fail(422, 'NOT_A_PLUGIN', t('plugins.err.notAPlugin'));
  return [one];
}
// 마켓 안 다른 저장소 항목: 미리 보기 때 받아서 실제 MCP 명령·스킬을 보여 줌 (fetchGh = fetchGithubOnly, 시험은 가짜). 한 번에 max개까지
export async function resolveRemotes(items, fetchGh = fetchGithubOnly, max = 10) {
  let n = 0; const out = [];
  for (const it of items) {
    if (!it.remote || it.error) { out.push(it); continue; }
    if (n++ >= max) { out.push({ ...it, error: t('plugins.err.manyOtherRepos') }); continue; }
    try {
      const r = await fetchGh(it.remote), x = inspectPlugin(r.files, '', null, it.name);
      out.push(x.looks ? { ...x, name: it.name, remote: it.remote, files: r.files, source: r.source } : { ...it, error: t('plugins.err.pluginNotFound') });
    } catch (e) { out.push({ ...it, error: e.reason || e.message }); }
  }
  return out;
}
// 패키지 안 폴더(from) 파일들 → 디스크 폴더(to)
const writeTree = (files, from, to) => { const pre = from ? from + '/' : ''; for (const [rel, data] of files) if (rel.startsWith(pre)) { const t = path.join(to, ...rel.slice(pre.length).split('/')); fs.mkdirSync(path.dirname(t), { recursive: true }); fs.writeFileSync(t, data); } };

// ---------- 모듈 ----------
// engines() = 등록된 번역기들 (server.mjs가 넘김. 이 파일은 엔진 연결층을 들이지 않음: 번역기가 inspectPlugin을 씀)
// fetchGh = GitHub에서만 받기 (둘러보기 추가·마켓 안 다른 저장소. 시험은 가짜)
// engineOpts() = 엔진 켜기 칸 값 전부 {<엔진>: {<칸>: true}} · setOption(엔진, 칸, on) = 그 값을 바꾸는 한 곳 (workspace.setEngineOpts, 설정 화면과 같은 값) · onChange() = 능력이 바뀜 → 쉬는 세션 다시 띄움 (workspace.capsChanged, v19 U2)
export function createPlugins({ dataDir, caps, engines = () => [], sources = () => [], fetchGh = fetchGithubOnly, registry = createRegistry({ dataDir }), engineOpts = async () => ({}), setOption = null, onChange = () => {} }) {
  const actFile = path.join(dataDir, 'plugins_activity.json');
  const pluginsDir = path.join(caps.dir, 'plugins');
  const previews = new Map(); // token → { files, items, source, at }
  let queue = Promise.resolve();
  const enqueue = (job) => { const p = queue.then(job); queue = p.catch(() => {}); return p; };
  const readAct = () => { try { const j = JSON.parse(fs.readFileSync(actFile, 'utf8')); return Array.isArray(j.items) ? j.items : []; } catch { return []; } };
  function addAct(x) {
    const items = [...readAct(), { at: new Date().toISOString(), ...x }].slice(-500);
    try { const tmp = `${actFile}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify({ items }, null, 1)); fs.renameSync(tmp, actFile); } catch (e) { console.error('[plugins] 활동 기록', e.message); }
  }
  const mcpFile = () => { const o = caps.read('mcp.json', 'mcp'); return o && !o.broken && o.servers && typeof o.servers === 'object' ? o.servers : {}; };
  const saveMcp = (servers) => caps.writeJson('mcp.json', 'mcp', { servers });
  const savePlugins = (items) => caps.writeJson('plugins.json', 'plugins', { items });

  function list() {
    const ps = caps.plugins(), on = new Map(ps.map((p) => [p.name, p.enabled !== false]));
    return {
      plugins: ps.map((p) => ({ name: p.name, version: p.version || '', description: p.description || '', source: p.source || '', enabled: p.enabled !== false, mcp: p.mcp || [], skills: p.skills || [], skipped: p.skipped || {}, addedAt: p.addedAt, catalog: p.catalog || null })),
      mcp: Object.entries(caps.mcp()).map(([name, s]) => ({ name, type: s.type, target: serverTarget(s).replaceAll(pluginsDir, '…'), plugin: s.plugin || null, enabled: s.enabled !== false && (!s.plugin || on.get(s.plugin) === true) })), // 전에 Acora에서 추가한 것 (enabled = 실제로 대화에 들어감)
      skills: caps.skills().map((s) => ({ name: s.name, dir: s.dir, description: s.description, plugin: s.plugin, enabled: s.enabled })),
    };
  }

  // '사용 중' 한 벌. 엔진 하나가 실패해도 나머지는 보임 (그 엔진 줄에 오류 한 줄)
  async function inUse({ fresh = false } = {}) {
    const eo = await engineOpts();
    const engs = await Promise.all(engines().map(async (e) => {
      const installed = !!e.installed(), base = { id: e.id, label: e.short || e.label, installed, account: e.account || null, mcpManage: e.mcpManage || null, caps: installed ? e.capabilities() : {}, inv: null, options: e.options || [], opts: eo?.[e.id] || {}, rule: e.mcpRule };
      if (!installed) return base;
      try { const inv = await e.inventory({ fresh }); return { ...base, inv, error: inv.error || '' }; } catch (err) { return { ...base, error: String(err.reason || err.message).slice(0, 200) }; }
    }));
    const acora = list();
    return mergeInUse({ acora, engines: engs, updates: updatesOf(acora.plugins, await catalogs()), curated: CURATED, links: caps.links(), off: caps.serverOff });
  }
  // 화면이 '사용 중'과 '둘러보기'를 같이 읽을 때 엔진 명령을 두 번 돌리지 않게 잠깐 기억 (바꾸면 지움)
  let memo = null;
  const inUseOnce = (opts) => (memo = { at: Date.now(), p: inUse(opts) }).p;
  const inUseRecent = () => (memo && Date.now() - memo.at < 3000 ? memo.p : inUseOnce());
  // 목록들 = 엔진 마켓(번역기 catalog = 마지막으로 받은 것, 낡았으면 뒤에서 새로) + 그 밖의 목록 출처(sources)
  const catOf = async (e, fresh = false) => ({ engine: { id: e.id, label: e.short || e.label }, ...(await e.catalog({ fresh }).catch((err) => ({ items: [], refreshing: false, error: String(err.reason || err.message).slice(0, 200) }))) }); // 못 읽음 = 오류 한 줄 (빈 목록으로 숨기지 않음, v19 U5)
  const listers = () => [...engines().filter((e) => e.installed()), ...sources()];
  const catalogs = (fresh = false) => Promise.all(listers().map((e) => catOf(e, fresh)));
  // 목록 출처 하나에서 넣은 것: Map(목록 id → {name, update}) = Community 화면의 [설치됨]·[업데이트]. 판정은 '사용 중'과 같은 updatesOf
  async function installedFrom(srcId) {
    const ps = list().plugins.filter((p) => p.catalog?.engine === srcId), up = updatesOf(ps, await Promise.all(listers().filter((e) => e.id === srcId).map((e) => catOf(e))));
    return new Map(ps.map((p) => [p.catalog.id, { name: p.name, update: up.has(p.name) }]));
  }
  // 저장소 하나에 스킬이 몇 개 들었는지만 (Community 올리기 창 '쓰는 skill' = SKILL.md 있는 저장소만). GitHub만 받고, 넣지 않음
  async function peek(repo) {
    try { const pkg = await fetchGh(repo); return { skills: (await resolveRemotes(discover(pkg.files, path.basename(String(repo))), fetchGh)).reduce((n, x) => n + (x.error ? 0 : x.skills.length), 0) }; }
    catch (e) { if (e.message === 'NOT_A_PLUGIN') return { skills: 0 }; throw e; }
  }
  async function browse({ q = '', kind = 'all', limit = 12, fresh = false } = {}) {
    const [cats, inuse] = await Promise.all([catalogs(fresh), inUseRecent()]), reg = registry.list({ fresh });
    const errors = [...cats.filter((c) => c.error).map((c) => `${c.engine.label}: ${c.error}`), ...(reg.error ? [`MCP Registry: ${reg.error}`] : [])];
    return { ...browseList({ catalogs: cats, registry: reg.items, curated: CURATED, inuse, q, kind, limit }), refreshing: reg.refreshing || cats.some((c) => c.refreshing), error: errors.join(' · ') };
  }
  // 둘러보기의 플러그인 하나 받아 보기: 목록에 적힌 출처가 GitHub일 때만, 받는 길은 미리 보기와 같음. 같은 판을 10분 안에 다시 찾으면 받은 것을 씀 (자세히 보기 → [추가])
  const catSeen = new Map(); // '<엔진>:<id>' → { token, name, rev }
  async function catalogPreview(engineId, id) {
    const e = [...engines(), ...sources()].find((x) => x.id === engineId), it = e && (await e.catalog()).items.find((x) => x.id === id);
    if (!it) throw fail(404, 'CATALOG_NOT_FOUND', t('plugins.err.notInCatalog'));
    if (!it.source || sourceKind(it.source) !== 'github') throw fail(422, 'PLUGIN_UNSUPPORTED', t('plugins.err.githubOnly'));
    const k = `${engineId}:${id}`, c = catSeen.get(k), kept = c && c.rev === it.rev && previews.get(c.token);
    if (kept && Date.now() - kept.at < PREVIEW_TTL) return { it, token: c.token, item: summary(kept.items.find((x) => x.name === c.name)) };
    const pv = await preview(it.source, fetchGh);
    const item = pv.items.find((x) => x.name === it.name) || (pv.items.length === 1 ? pv.items[0] : null);
    if (!item) throw fail(422, 'NOT_A_PLUGIN', t('plugins.err.pluginNotFound'));
    for (const [kk, v] of catSeen) if (!previews.has(v.token)) catSeen.delete(kk);
    catSeen.set(k, { token: pv.token, name: item.name, rev: it.rev });
    return { it, token: pv.token, item };
  }
  // 넣기 (새 판으로 올리기도 같음): 넣는 길은 plugin-add와 같음 + 넣은 판을 적어 둠
  async function catalogAdd(engineId, id) {
    const { it, token, item } = await catalogPreview(engineId, id);
    const out = await add(token, item.name, { engine: engineId, id, rev: it.rev || '' }); // catalog.engine = 목록 출처 id (엔진 id 또는 sources의 id)
    sources().find((x) => x.id === engineId)?.added?.(id);
    return out;
  }
  const catKey = (key) => { const m = typeof key === 'string' && key.length <= 300 && key.match(/^cat:([\w-]+):(.+)$/); if (!m) throw fail(400, 'INVALID_KEY'); return m; };

  // fetch = 출처 글 → {files, source} (기본: 사람이 적은 출처 fetchSource. 둘러보기 추가는 GitHub만)
  async function preview(source, fetch = (s) => fetchSource(s, { forbid: [dataDir] })) {
    const pkg = await fetch(source);
    const items = await resolveRemotes(discover(pkg.files, path.basename(String(source).replace(/[\\/]+$/, '')).replace(/@.*$/, '') || 'plugin'), fetchGh);
    const token = crypto.randomBytes(12).toString('hex'), now = Date.now();
    for (const [k, v] of previews) if (now - v.at > PREVIEW_TTL) previews.delete(k);
    while (previews.size >= 5) previews.delete(previews.keys().next().value);
    previews.set(token, { files: pkg.files, items, source: pkg.source, at: now });
    return { token, items: items.map(summary) };
  }

  // 플러그인 넣기 = 스킬만 (같은 이름이 있으면 새 판으로 바꿈, 켜짐 상태 유지). 이름이 겹치는 스킬(다른 주인)이 있으면 아무것도 쓰지 않고 오류
  //   플러그인의 MCP는 넣지 않음 (커넥터는 엔진에서) → 개수만 skipped.mcp. 전에 이 플러그인으로 들어온 MCP(mcp.json)·그 파일(plugins\<이름>\)은 건드리지 않음 (지우기는 커넥터 줄에서)
  async function add(token, name, catalog = null) {
    const pv = previews.get(token); if (!pv) throw fail(410, 'PREVIEW_EXPIRED', t('plugins.err.previewExpired'));
    const it = pv.items.find((x) => x.name === name); if (!it) throw fail(404, 'PLUGIN_NOT_FOUND');
    if (it.error) throw fail(422, 'PLUGIN_UNSUPPORTED', it.error);
    const files = it.files || pv.files, source = it.source || pv.source; // 다른 저장소 항목 = 미리 보기 때 받은 것 (여기서 새로 받지 않음)
    if (!validPluginName(it.name)) throw fail(422, 'INVALID_PLUGIN', t('plugins.err.invalidPluginName'));
    const plugins = caps.plugins(), prev = plugins.find((p) => p.name === it.name);
    const skillOwner = new Map(plugins.flatMap((p) => (p.skills || []).map((s) => [s, p.name])));
    for (const s of it.skills) {
      if (!relOk(s.dir) || s.dir.startsWith('.')) throw fail(422, 'INVALID_SKILL', t('plugins.err.invalidSkillDir', { dir: s.dir.slice(0, 40) }));
      if (fs.existsSync(path.join(caps.skillsDir, s.dir)) && skillOwner.get(s.dir) !== it.name) throw fail(409, 'SKILL_NAME_TAKEN', t('plugins.err.skillNameTaken', { dir: s.dir }));
    }
    // 스킬 → skills\<폴더>\ (옛 판에만 있던 스킬은 지움)
    for (const old of prev?.skills || []) if (relOk(old) && !it.skills.some((s) => s.dir === old)) fs.rmSync(path.join(caps.skillsDir, old), { recursive: true, force: true });
    for (const s of it.skills) { const sd = path.join(caps.skillsDir, s.dir); fs.rmSync(sd, { recursive: true, force: true }); writeTree(files, s.from, sd); }
    const item = { name: it.name, version: it.version, description: it.description, source, enabled: prev ? prev.enabled !== false : true,
      mcp: Object.entries(mcpFile()).filter(([, s]) => s.plugin === it.name).map(([n]) => n), skills: it.skills.map((s) => s.dir), skipped: { ...it.skipped, ...(it.mcp.length ? { mcp: it.mcp.length } : {}) }, addedAt: new Date().toISOString(), ...(catalog ? { catalog } : {}) };
    savePlugins([...plugins.filter((p) => p.name !== it.name), item]);
    return item;
  }
  function remove(name) {
    const plugins = caps.plugins(), p = plugins.find((x) => x.name === name); if (!p) throw fail(404, 'PLUGIN_NOT_FOUND');
    const servers = mcpFile(); for (const [n, s] of Object.entries(servers)) if (s.plugin === name) delete servers[n];
    saveMcp(servers);
    for (const s of p.skills || []) if (relOk(s)) fs.rmSync(path.join(caps.skillsDir, s), { recursive: true, force: true });
    fs.rmSync(path.join(pluginsDir, name), { recursive: true, force: true });
    savePlugins(plugins.filter((x) => x.name !== name));
  }
  // 전에 Acora에서 추가한 MCP 지우기 (플러그인에서 들어온 것이면 그 플러그인의 mcp 목록에서도 뺌)
  function removeMcp(name) {
    const s = mcpFile(), owner = s[name]?.plugin; if (!s[name]) throw fail(404, 'MCP_NOT_FOUND');
    delete s[name]; saveMcp(s);
    if (owner) savePlugins(caps.plugins().map((p) => (p.name === owner ? { ...p, mcp: (p.mcp || []).filter((n) => n !== name) } : p)));
  }
  // 켜고 끄기 대상 하나 → 할 일 (검사 실패는 400)
  function enabler(t, on) {
    if (t?.target === 'acora') {
      if (t.kind === 'plugin' && validPluginName(t.id)) return () => toggle(t.id, on);
      throw fail(400, 'INVALID_TARGET');
    }
    const e = engines().find((x) => x.id === t?.target);
    if (!e || typeof t.kind !== 'string' || typeof t.id !== 'string' || t.id.length > 200) throw fail(400, 'INVALID_TARGET');
    // 커넥터 = 그 서버 통째 금지 규칙 (엔진 자체 설정은 안 바꿈) · 켜기 칸 = 앱 설정 engineOpts (설정 화면 스위치와 같은 값) — v19 U2
    if (t.kind === 'connector') { const rule = (e.mcpRule || ((s) => `mcp__${s}`))(t.id); return () => caps.setServerOff(rule, !on); }
    if (t.kind === 'option') { if (!setOption || !(e.options || []).some((o) => o.key === t.id)) throw fail(400, 'INVALID_TARGET'); return () => setOption(e.id, t.id, on); }
    return () => e.setEnabled(t.kind, t.id, on);
  }
  function toggle(name, on) {
    const plugins = caps.plugins(); if (!plugins.some((x) => x.name === name)) throw fail(404, 'PLUGIN_NOT_FOUND');
    savePlugins(plugins.map((x) => (x.name === name ? { ...x, enabled: on } : x)));
  }

  // 요청 → 할 일 (검사 실패는 400, 아무것도 안 바꿈)
  async function act(b) {
    memo = null;
    switch (b.action) {
      case 'plugin-add':
        if (typeof b.token !== 'string' || !validPluginName(b.name)) throw fail(400, 'INVALID_PLUGIN');
        return { target: b.name, run: () => add(b.token, b.name) };
      case 'catalog-add': {
        const m = catKey(b.key);
        return { target: b.key, run: () => catalogAdd(m[1], m[2]) };
      }
      case 'skill-link': { // 대상 = 지금 목록의 link 그대로 (엔진이 알려 준 개인 제작 스킬 폴더 · 그 스킬이 없는 설치된 엔진). 아무 폴더나 가리키지 못함
        const it = typeof b.path === 'string' && typeof b.on === 'boolean' ? (await inUse()).items.find((x) => x.link && x.link.path === b.path) : null;
        if (!it || !it.link.engines.some((e) => e.id === b.engine)) throw fail(400, 'INVALID_TARGET');
        return { target: `${b.on ? 'on' : 'off'} ${b.engine} ${it.name}`.slice(0, 300), run: () => caps.setLink({ path: it.link.path, engine: b.engine, on: b.on }) };
      }
      case 'set-enabled': {
        if (!Array.isArray(b.targets) || !b.targets.length || b.targets.length > 8 || typeof b.on !== 'boolean') throw fail(400, 'INVALID_TARGET');
        const jobs = b.targets.map((t) => enabler(t, b.on));
        return { target: `${b.on ? 'on' : 'off'} ${b.targets.map((t) => `${t.target}:${t.kind}:${t.id}`).join(' ')}`.slice(0, 300), run: async () => { for (const j of jobs) await j(); } };
      }
      case 'plugin-remove':
        if (!validPluginName(b.name)) throw fail(400, 'INVALID_PLUGIN');
        return { target: b.name, run: () => remove(b.name) };
      case 'mcp-remove':
        if (!validMcpName(b.name)) throw fail(400, 'INVALID_NAME');
        return { target: b.name, run: () => removeMcp(b.name) };
      default: throw fail(400, 'INVALID_ACTION');
    }
  }

  async function route(req, res, url, { readJsonBody, sendJson }) {
    const p = url.pathname;
    if (!p.startsWith('/api/plugins')) return false;
    if (p === '/api/plugins' && req.method === 'GET') { sendJson(res, 200, { ok: true, ...list() }); return true; }
    const sp = url.searchParams;
    if (p === '/api/plugins/inuse' && req.method === 'GET') { sendJson(res, 200, { ok: true, ...(await inUseOnce({ fresh: sp.get('fresh') === '1' })) }); return true; }
    // 스킬 전문 (자세히 보기 개요): GET /api/plugins/skill-text?key= → { ok, text } · '사용 중' 목록에 있는 스킬 줄의 폴더만 (아무 경로나 읽지 않음), SKILL.md 512KB까지
    if (p === '/api/plugins/skill-text' && req.method === 'GET') {
      const it = (await inUseRecent()).items.find((x) => x.key === sp.get('key') && x.kind === 'skill' && x.path);
      if (!it) { sendJson(res, 404, { ok: false, error: 'SKILL_NOT_FOUND' }); return true; }
      try {
        const f = path.join(it.path, 'SKILL.md'), st = fs.statSync(f);
        if (st.size > 512 * 1024) { sendJson(res, 200, { ok: false, error: t('plugins.err.skillMdTooLarge') }); return true; }
        sendJson(res, 200, { ok: true, text: fs.readFileSync(f, 'utf8').replace(/^﻿/, '').replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '') });
      } catch { sendJson(res, 200, { ok: false, error: t('plugins.err.skillMdUnread') }); }
      return true;
    }
    if (p === '/api/plugins/browse' && req.method === 'GET') {
      const kind = ['connector', 'skill'].includes(sp.get('kind')) ? sp.get('kind') : 'all';
      sendJson(res, 200, { ok: true, ...(await browse({ q: (sp.get('q') || '').slice(0, 100), kind, limit: +sp.get('limit') || 12, fresh: sp.get('fresh') === '1' })) }); return true;
    }
    if (p === '/api/plugins/preview' && req.method === 'POST') {
      humanOnly(req, { desktop: true }); // 받기·내 폴더 읽기 = 사람·바탕화면 앱 화면만
      const b = await readJsonBody(req, 16 * 1024);
      sendJson(res, 200, { ok: true, ...(await preview(b?.source)) }); return true;
    }
    if (p === '/api/plugins/contents' && req.method === 'POST') {
      humanOnly(req, { desktop: true }); // 받기 = 사람·바탕화면 앱 화면만 (미리 보기와 같음)
      const m = catKey(((await readJsonBody(req, 16 * 1024)) || {}).key);
      sendJson(res, 200, { ok: true, item: (await enqueue(() => catalogPreview(m[1], m[2]))).item }); return true;
    }
    if (p === '/api/plugins/action' && req.method === 'POST') {
      humanOnly(req, { desktop: true });
      const b = (await readJsonBody(req, 16 * 1024)) || {};
      const { target, run } = await act(b);
      try { await enqueue(run); } catch (e) { addAct({ action: b.action, target, ok: false, error: e.reason || e.message }); throw e; }
      memo = null; // 바꾸는 사이에 읽은 '사용 중'은 버림
      caps.touch(); onChange(); // 능력 묶음이 바뀜 → 지문이 달라져 쉬는 세션은 바로, 일하는 세션은 답 뒤에 다시 뜸 (v19 U2, 길 하나)
      addAct({ action: b.action, target, ok: true });
      sendJson(res, 200, { ok: true }); return true;
    }
    return false;
  }
  // 안내서의 능력 절 (v19 U1): 손으로 쓰지 않고 '사용 중' 목록(화면과 같은 원본)에서 만듦 → app_help가 붙임
  async function help() {
    const u = await inUseRecent(), eng = (it) => u.engines.find((e) => e.id === it.engines[0])?.label || it.engines[0];
    const st = (it) => (!it.on ? '꺼짐' : it.status === 'auth' ? '켜짐 · 로그인 필요' : it.status === 'failed' ? '켜짐 · 연결 안 됨' : '켜짐');
    const opts = u.items.filter((x) => x.origin === 'option'), conns = u.items.filter((x) => x.kind === 'connector' && x.origin !== 'option'), skills = u.items.filter((x) => x.kind === 'skill' && x.on);
    return ['## 커넥터 · 능력 켜기',
      '- 켜고 끄는 곳 (같은 값): 입력칸 + 메뉴의 Connectors 줄 스위치 · 왼쪽 Plugins 화면 줄 스위치' + (opts.length ? ` · ${opts.map((o) => o.name).join('·')}은 설정 > AI 엔진에도 같은 스위치` : ''),
      '- 바꾸면: 쉬는 대화는 바로, 일하는 대화는 그 답이 끝난 뒤 다음 말부터 (대화 맥락은 이어짐). 꺼진 것은 그 대화의 도구 목록에 없음',
      ...opts.map((o) => `- ${o.name} (${eng(o)} 켜기 칸): ${st(o)}`),
      `- 커넥터 ${conns.length}개${conns.length ? ': ' + conns.slice(0, 60).map((c) => `${c.name} (${st(c)})`).join(' · ') : ''}`,
      `- skill ${skills.length}개${skills.length ? ': ' + skills.slice(0, 80).map((s) => s.name).join(' · ') : ''} (입력칸 + 메뉴에서 누르면 입력칸에 칩으로 붙음)`,
      '- 계정 커넥터 추가·로그인 = 입력칸 + 메뉴 [계정에서 추가] (claude.ai가 기본 브라우저로 열림). 앱 밖에서 바꾼 것은 새 대화부터'].join('\n');
  }
  return { route, list, inUse, browse, act, catalogPreview, installedFrom, peek, help };
}
