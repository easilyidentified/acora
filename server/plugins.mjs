// 플러그인 화면 서버: 이 PC의 Claude Code(개인 설정)에 깔린 플러그인·마켓·MCP 서버·개인 스킬을 Claude Code CLI로 보고 바꿈
// Acora agent는 개인 설정을 그대로 쓰므로 여기서 바꾼 것은 Acora agent와 Acora 밖 Claude Code 모두에 적용됨
//
// 기대는 CLI (Claude Code 2.1.331에서 --help로 확인, 11-25). 모두 인자 배열로 실행 (셸 안 씀), stdin 없음(확인 질문이 필요한 일은 CLI가 거절)
//   읽기
//     claude plugin list --json                       → [{ id:'name@market', version, scope:'user'|'project'|'local'|'synced', enabled, installPath, mcpServers? }]
//     claude plugin list --available --json           → { installed:[…], available:[{ pluginId, name, description, marketplaceName, installCount }] } (약 2.5MB)
//     claude plugin marketplace list --json           → [{ name, source:'github'|'git'|…, repo?|url?|path?, installLocation }]
//     claude mcp list                                 → 글 (json 없음). 줄 '이름: 대상 - 상태' · 상태 ✔ Connected / ✘ Failed… / ! Needs authentication / ⊘ Disabled… / ⏸ Pending… / - Not configured
//                                                       이름 'claude.ai …' = claude.ai 커넥터, 'plugin:<플러그인>:<서버>' = 플러그인이 넣은 서버. 상태 확인 때문에 10~20초 걸림
//   바꾸기
//     claude plugin enable <name@market> · claude plugin disable <name@market>
//     claude plugin install <name@market> -s user     (-y 안 붙임: 마켓이 선언한 명령 실행형 설치는 CLI가 거절하게 둠)
//     claude plugin uninstall <name@market> [-s user|project|local]
//     claude plugin marketplace add <owner/repo | https git 주소>   (기본 user 범위)
//     claude plugin marketplace remove <이름>
//     claude mcp add --transport http|sse -s user <이름> <https 주소>   (stdio 명령 서버는 추가 안 함)
//     claude mcp remove <이름>   (범위 안 주면 그 이름이 있는 범위에서 지움)
// 개인 스킬: CLI 목록 명령이 없어 <CLAUDE_CONFIG_DIR | ~/.claude>/skills/*/SKILL.md 를 읽기만 함
//
// API
//   GET  /api/plugins[?refresh=1]        → { ok, plugins:{items}|{error}, marketplaces:{…}, mcp:{…}, skills:{…}, busy, at } (10초 기억, 칸마다 오류 따로)
//   GET  /api/plugins/available?q=&market= → { ok, items:[{ id, name, description, marketplace, installCount }] } (최대 50, 깔린 것 뺌, 60초 기억)
//   GET  /api/plugins/activity           → { ok, items, busy } (최근 것부터, busy = 대기열에 있는 바꾸기 수)
//   POST /api/plugins/action {action, …} → { ok } · 사람 전용 + 바탕화면 앱만 (humanOnly desktop) · 앱 요청(X-Acora-App)은 server.mjs와 humanOnly 둘 다에서 거절
//     action: plugin-enable|plugin-disable|plugin-uninstall {id, scope?} · plugin-install {id} · marketplace-add {source} · marketplace-remove {name}
//             mcp-add {name, url, transport} · mcp-remove {name}
//   바꾸는 일은 한 번에 하나 (대기열). 끝나면 기억 비움 + 활동 기록(plugins_activity.json, 최근 500개)
// 시험: CLAUDE_BIN=node + ACORA_TEST_CLAUDE_ARGS=["tests/fake-claude.mjs"] (server/agents/claude.mjs TEST_ARGS) → 진짜 설정은 안 건드림
import { spawn, execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import dns from 'node:dns';
import { CLAUDE_BIN, TEST_ARGS, claudeEnv } from './agents/claude.mjs';
import { humanOnly } from './uisecret.mjs';
import { privateHost } from './netguard.mjs';

const fail = (code, msg, reason) => Object.assign(new Error(msg), { statusCode: code, ...(reason ? { reason } : {}) });
const LIST_TTL = 10_000, AVAIL_TTL = 60_000;
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;
// 한 줄 오류 (CLI 글에서 의미 있는 첫 줄)
const oneLine = (t) => String(t || '').replace(ANSI, '').split(/\r?\n/).map((s) => s.trim()).find((s) => s && !/^Checking /.test(s))?.slice(0, 200) || '';

// ---------- 입력 검사 (셸 글자·경로·옵션 흉내 막기) ----------
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
export const validPluginId = (s) => typeof s === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}@[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(s);
export const validMarketName = (s) => typeof s === 'string' && NAME.test(s);
export const validMcpName = (s) => typeof s === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(s);
const SAFE_URL = /^[A-Za-z0-9:/._~%@+=,-]+$/; // 공백·따옴표·;&|`$<>\^(){}[]*?!# 없음 (쿼리·조각 없음)
const SEG = /^[A-Za-z0-9._~-]+$/;
const httpsOk = (s, max = 500) => {
  if (typeof s !== 'string' || s.length > max || !SAFE_URL.test(s) || !/^https:\/\//i.test(s)) return null;
  let u; try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash || privateHost(u.hostname)) return null;
  return u;
};
// 마켓 출처: GitHub owner/repo 또는 https git 주소 (내 PC 경로·사설 주소·셸 글자 거부)
export function validMarketSource(s) {
  if (typeof s !== 'string') return false;
  s = s.trim();
  const gh = s.match(/^([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})$/);
  if (gh) return !/^\.+$/.test(gh[2]);
  const u = httpsOk(s);
  if (!u) return false;
  const segs = u.pathname.replace(/\/$/, '').split('/').slice(1);
  return segs.length >= 2 && segs.every((x) => SEG.test(x) && !/^\.+$/.test(x));
}
// MCP 주소: https만, 이 PC·사내망 주소 거부 (이름이면 DNS 결과도 확인. 못 찾으면 통과 — 연결은 Claude Code가 함)
export async function checkMcpUrl(s, resolver = dns.promises.lookup) {
  const u = httpsOk(s);
  if (!u) return false;
  if (/^[\d.]+$/.test(u.hostname) || u.hostname.startsWith('[')) return true; // IP 글자는 privateHost로 이미 확인
  try { const list = await resolver(u.hostname, { all: true }); return !list.some((a) => privateHost(a.address)); } catch { return true; }
}

// ---------- CLI 실행 ----------
// 인자 배열로만 (셸 없음). 시간 제한·출력 상한. 끝나면 { code, out, err }. 실행 파일 없음 → CLAUDE_NOT_FOUND
function runCli(args, { cwd, timeoutMs = 30_000, maxBytes = 512 * 1024 } = {}) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(CLAUDE_BIN, [...TEST_ARGS, ...args], { cwd, env: { ...claudeEnv(), NO_COLOR: '1', FORCE_COLOR: '0' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, shell: false });
    } catch (e) { reject(fail(502, e.code === 'ENOENT' ? 'CLAUDE_NOT_FOUND' : 'CLI_FAILED')); return; }
    let out = [], err = '', n = 0, done = false;
    const kill = () => { try { execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], () => {}); } catch { child.kill(); } };
    const end = (f) => { if (done) return; done = true; clearTimeout(timer); f(); };
    const timer = setTimeout(() => { kill(); end(() => reject(fail(504, 'CLI_TIMEOUT', 'Claude Code가 응답하지 않아요.'))); }, timeoutMs);
    child.stdout.on('data', (d) => { n += d.length; if (n > maxBytes) { kill(); end(() => reject(fail(502, 'CLI_OUTPUT_TOO_LARGE'))); } else out.push(d); });
    child.stderr.on('data', (d) => { err = (err + d).slice(-4000); });
    child.on('error', (e) => end(() => reject(fail(502, e.code === 'ENOENT' ? 'CLAUDE_NOT_FOUND' : 'CLI_FAILED', e.code === 'ENOENT' ? 'Claude Code를 찾지 못했어요.' : undefined))));
    child.on('close', (code) => end(() => resolve({ code, out: Buffer.concat(out).toString('utf8').replace(ANSI, ''), err: err.replace(ANSI, '') })));
  });
}
const parseJson = (t) => { const s = t.trim(); try { return JSON.parse(s); } catch { /* 앞에 다른 줄이 있으면 첫 [ 또는 { 부터 */ }
  const i = s.search(/^[[{]/m); if (i < 0) throw fail(502, 'CLI_BAD_OUTPUT'); return JSON.parse(s.slice(i)); };

// ---------- 목록 해석 ----------
const readSmall = (f, max = 64 * 1024) => { try { const st = fs.statSync(f); return st.isFile() && st.size <= max ? fs.readFileSync(f, 'utf8') : ''; } catch { return ''; } };
// 플러그인 설명·스킬 이름: 설치 폴더의 .claude-plugin/plugin.json · skills/*/ (읽기만, 절대 경로일 때만)
function pluginExtra(installPath) {
  if (typeof installPath !== 'string' || !path.isAbsolute(installPath)) return {};
  let meta = {}; try { meta = JSON.parse(readSmall(path.join(installPath, '.claude-plugin', 'plugin.json')) || '{}'); } catch { /* 없음 */ }
  let skills = []; try { skills = fs.readdirSync(path.join(installPath, 'skills'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).slice(0, 100); } catch { /* 없음 */ }
  return { description: typeof meta.description === 'string' ? meta.description.slice(0, 300) : '', skills };
}
export function parsePlugins(text) {
  let arr;
  try { arr = parseJson(text); } catch { arr = parsePluginText(text); }
  if (arr && !Array.isArray(arr) && Array.isArray(arr.installed)) arr = arr.installed;
  if (!Array.isArray(arr)) throw fail(502, 'CLI_BAD_OUTPUT');
  return arr.filter((p) => p && typeof p.id === 'string').map((p) => {
    const at = p.id.lastIndexOf('@');
    return { id: p.id, name: at > 0 ? p.id.slice(0, at) : p.id, marketplace: at > 0 ? p.id.slice(at + 1) : '', version: String(p.version || ''), scope: String(p.scope || ''),
      enabled: p.enabled !== false, synced: p.scope === 'synced', mcpServers: Object.keys(p.mcpServers || {}), ...pluginExtra(p.installPath) };
  });
}
// --json이 안 될 때: '❯ id' 줄 + 'Version:' · 'Scope:' · 'Status: ✔ enabled|✘ disabled'
function parsePluginText(text) {
  const list = []; let cur = null;
  for (const raw of String(text).split(/\r?\n/)) {
    const l = raw.trim(), m = l.match(/^[❯>*-]\s+(\S+@\S+)$/);
    if (m) { cur = { id: m[1], enabled: true }; list.push(cur); continue; }
    if (!cur) continue;
    const kv = l.match(/^(Version|Scope|Status):\s*(.*)$/);
    if (kv?.[1] === 'Version') cur.version = kv[2];
    else if (kv?.[1] === 'Scope') cur.scope = kv[2];
    else if (kv?.[1] === 'Status') cur.enabled = !/disabled/i.test(kv[2]);
  }
  return list;
}
export function parseMarketplaces(text) {
  const arr = parseJson(text);
  if (!Array.isArray(arr)) throw fail(502, 'CLI_BAD_OUTPUT');
  return arr.filter((m) => m && typeof m.name === 'string').map((m) => ({ name: m.name, source: String(m.source || ''), target: String(m.repo || m.url || m.path || '') }));
}
// 명령 줄의 비밀값 가리기 (--api-key x · TOKEN=x · Bearer x)
const redact = (s) => s.replace(/(--?[\w-]*(?:key|token|secret|password|auth)[\w-]*[= ])(\S+)/gi, '$1***')
  .replace(/\b([A-Z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD)[A-Z0-9_]*=)\S+/g, '$1***').replace(/(Bearer\s+)\S+/gi, '$1***');
const STATUS = [[/Needs authentication/i, 'auth'], [/^✔/, 'ok'], [/^✘/, 'fail'], [/^⊘/, 'off'], [/^⏸/, 'pending'], [/Not configured/i, 'unset']];
export function parseMcp(text) {
  const items = [];
  for (const raw of String(text).replace(ANSI, '').split(/\r?\n/)) {
    const l = raw.trim();
    const m = l.match(/^(.+?): (.*) - ([✔✘!⊘⏸-] .*)$/u);
    if (!m) continue;
    const [, name, tgt, st] = m;
    const source = name.startsWith('claude.ai ') ? 'claudeai' : name.startsWith('plugin:') ? 'plugin' : 'config';
    let target = tgt.trim(), transport = 'stdio';
    const tm = target.match(/\s*\((HTTP|SSE|WS|STDIO)\)$/i);
    if (tm) { transport = tm[1].toLowerCase(); target = target.slice(0, tm.index).trim(); } else if (/^https?:\/\//i.test(target)) transport = 'http';
    if (source === 'claudeai') transport = 'claudeai';
    items.push({ name, target: redact(target).slice(0, 300), transport, source, status: (STATUS.find(([r]) => r.test(st)) || [, 'warn'])[1], statusText: st.replace(/,?\s*"request_id".*$/, '').slice(0, 160), removable: source === 'config' });
  }
  return items;
}
// 개인 스킬: <설정 폴더>/skills/<이름>/SKILL.md 앞머리(name·description)
function listSkills() {
  const dir = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'skills');
  let ds = []; try { ds = fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  return ds.filter((d) => d.isDirectory()).slice(0, 300).flatMap((d) => {
    const md = readSmall(path.join(dir, d.name, 'SKILL.md'), 256 * 1024);
    if (!md) return [];
    const fm = (md.match(/^---\r?\n([\s\S]*?)\r?\n---/) || [, ''])[1];
    const get = (k) => (fm.match(new RegExp(`^${k}:\\s*(.*)$`, 'm')) || [, ''])[1].trim().replace(/^["']|["']$/g, '');
    return [{ name: get('name') || d.name, description: get('description').slice(0, 300), source: 'personal' }];
  });
}

// ---------- 모듈 ----------
export function createPlugins({ dataDir }) {
  const actFile = path.join(dataDir, 'plugins_activity.json');
  const cwd = path.join(dataDir, 'claude-cli'); // 빈 폴더에서 실행 (owner/repo가 내 PC 폴더로 해석되지 않게, 프로젝트 범위 설정 안 섞이게)
  const ensureCwd = () => { try { fs.mkdirSync(cwd, { recursive: true }); } catch { /* 아래 실행이 오류를 냄 */ } return cwd; };
  let cache = null, cacheAt = 0, loading = null, avail = null, availAt = 0, availLoading = null;
  let queue = Promise.resolve(), busy = 0;

  const section = async (fn) => { try { return { items: await fn() }; } catch (e) { return { error: e.reason || e.message || 'CLI_FAILED' }; } };
  const cliOk = async (args, opt) => {
    const r = await runCli(args, { cwd: ensureCwd(), ...opt });
    if (r.code !== 0) throw fail(502, 'CLI_FAILED', oneLine(r.err) || oneLine(r.out) || 'Claude Code 명령이 실패했어요.');
    return r.out;
  };
  async function load() {
    const [plugins, marketplaces, mcp, skills] = await Promise.all([
      section(async () => parsePlugins(await cliOk(['plugin', 'list', '--json']))),
      section(async () => parseMarketplaces(await cliOk(['plugin', 'marketplace', 'list', '--json']))),
      section(async () => parseMcp(await cliOk(['mcp', 'list'], { timeoutMs: 60_000 }))),
      section(async () => listSkills()),
    ]);
    return { plugins, marketplaces, mcp, skills, at: new Date().toISOString() };
  }
  function list(refresh) {
    if (!refresh && cache && Date.now() - cacheAt < LIST_TTL) return Promise.resolve(cache);
    return (loading ||= load().then((v) => { cache = v; cacheAt = Date.now(); return v; }).finally(() => { loading = null; }));
  }
  function available() {
    if (avail && Date.now() - availAt < AVAIL_TTL) return Promise.resolve(avail);
    return (availLoading ||= cliOk(['plugin', 'list', '--available', '--json'], { timeoutMs: 60_000, maxBytes: 16 * 1024 * 1024 }).then((t) => {
      const j = parseJson(t), arr = Array.isArray(j?.available) ? j.available : [];
      avail = arr.filter((p) => p && typeof p.pluginId === 'string').map((p) => ({ id: p.pluginId, name: String(p.name || p.pluginId.split('@')[0]), description: String(p.description || '').slice(0, 300),
        marketplace: String(p.marketplaceName || p.pluginId.split('@')[1] || ''), installCount: +p.installCount || 0 }));
      availAt = Date.now(); return avail;
    }).finally(() => { availLoading = null; }));
  }

  // 활동 기록
  const readAct = () => { try { const j = JSON.parse(fs.readFileSync(actFile, 'utf8')); return Array.isArray(j.items) ? j.items : []; } catch { return []; } };
  function addAct(x) {
    const items = [...readAct(), { at: new Date().toISOString(), ...x }].slice(-500);
    try { fs.mkdirSync(dataDir, { recursive: true }); const tmp = `${actFile}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify({ items }, null, 1)); fs.renameSync(tmp, actFile); } catch (e) { console.error('[plugins] 활동 기록', e.message); }
  }

  // 요청 → CLI 인자 (검사 실패는 400, CLI는 부르지 않음)
  async function argsOf(b) {
    const scope = ['user', 'project', 'local'].includes(b.scope) ? b.scope : null;
    switch (b.action) {
      case 'plugin-enable': case 'plugin-disable':
        if (!validPluginId(b.id)) throw fail(400, 'INVALID_PLUGIN');
        return { target: b.id, args: ['plugin', b.action === 'plugin-enable' ? 'enable' : 'disable', b.id] };
      case 'plugin-install':
        if (!validPluginId(b.id)) throw fail(400, 'INVALID_PLUGIN', '이름@마켓 형식이어야 해요.');
        return { target: b.id, args: ['plugin', 'install', b.id, '-s', 'user'], timeoutMs: 180_000 };
      case 'plugin-uninstall':
        if (!validPluginId(b.id)) throw fail(400, 'INVALID_PLUGIN');
        return { target: b.id, args: ['plugin', 'uninstall', b.id, ...(scope ? ['-s', scope] : [])] };
      case 'marketplace-add':
        if (!validMarketSource(b.source)) throw fail(400, 'INVALID_SOURCE', 'owner/repo 또는 https 주소여야 해요.');
        return { target: b.source.trim(), args: ['plugin', 'marketplace', 'add', b.source.trim()], timeoutMs: 180_000 };
      case 'marketplace-remove':
        if (!validMarketName(b.name)) throw fail(400, 'INVALID_NAME');
        return { target: b.name, args: ['plugin', 'marketplace', 'remove', b.name] };
      case 'mcp-add': {
        if (!validMcpName(b.name)) throw fail(400, 'INVALID_NAME', '이름은 영문·숫자·-·_ 만 돼요.');
        const t = b.transport === 'sse' ? 'sse' : b.transport === 'http' || b.transport === undefined ? 'http' : null;
        if (!t) throw fail(400, 'INVALID_TRANSPORT');
        if (!(await checkMcpUrl(b.url))) throw fail(400, 'INVALID_URL', 'https 공개 주소만 돼요.');
        return { target: `${b.name} ${b.url}`, args: ['mcp', 'add', '--transport', t, '-s', 'user', b.name, b.url], timeoutMs: 60_000 };
      }
      case 'mcp-remove':
        if (!validMcpName(b.name)) throw fail(400, 'INVALID_NAME');
        return { target: b.name, args: ['mcp', 'remove', b.name] };
      default: throw fail(400, 'INVALID_ACTION');
    }
  }
  // 한 번에 하나: 앞 일이 끝나야 다음 CLI를 띄움
  function enqueue(job) {
    busy++;
    const p = queue.then(job);
    queue = p.catch(() => {}).finally(() => { busy--; });
    return p;
  }

  async function route(req, res, url, { readJsonBody, sendJson }) {
    const p = url.pathname;
    if (!p.startsWith('/api/plugins')) return false;
    if (p === '/api/plugins' && req.method === 'GET') {
      const v = await list(url.searchParams.get('refresh') === '1');
      sendJson(res, 200, { ok: true, ...v, busy }); return true;
    }
    if (p === '/api/plugins/available' && req.method === 'GET') {
      const q = String(url.searchParams.get('q') || '').toLowerCase().slice(0, 100), mk = url.searchParams.get('market') || '';
      let all; try { all = await available(); } catch (e) { sendJson(res, 200, { ok: true, items: [], error: e.reason || e.message }); return true; }
      const have = new Set(((await list(false)).plugins.items || []).map((x) => x.id));
      const items = all.filter((x) => !have.has(x.id) && (!mk || x.marketplace === mk) && (!q || x.name.toLowerCase().includes(q) || x.description.toLowerCase().includes(q)))
        .sort((a, b) => b.installCount - a.installCount).slice(0, 50);
      sendJson(res, 200, { ok: true, items }); return true;
    }
    if (p === '/api/plugins/activity' && req.method === 'GET') { sendJson(res, 200, { ok: true, items: readAct().slice().reverse().slice(0, 200), busy }); return true; }
    if (p === '/api/plugins/action' && req.method === 'POST') {
      humanOnly(req, { desktop: true }); // 사람·바탕화면 앱 화면만 (AI 도구·앱·Origin 없는 요청·일반 서버 모드 거절)
      const b = await readJsonBody(req, 16 * 1024);
      const { target, args, timeoutMs } = await argsOf(b || {});
      try {
        await enqueue(() => cliOk(args, { timeoutMs: timeoutMs || 90_000 }));
      } catch (e) {
        addAct({ action: b.action, target, ok: false, error: e.reason || e.message });
        cache = null; throw e;
      }
      addAct({ action: b.action, target, ok: true });
      cache = null; avail = null; // 다음 목록은 새로 읽음
      sendJson(res, 200, { ok: true }); return true;
    }
    return false;
  }
  return { route };
}
