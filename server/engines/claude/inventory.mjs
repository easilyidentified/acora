// Claude 번역기: 이 엔진에 지금 있는 것 (Plugins '사용 중', 공통 약속 inventory·setEnabled = server/engines/engine.mjs). 사본 없음: 부를 때마다 엔진에서 읽음
// 읽는 곳 (Q0 확인, Claude Code 2.1.332)
//   플러그인 : `claude plugin list --json` (약 1.5초, 매번). 안에 든 스킬·명령·훅 개수 = installPath 폴더 (읽기는 server/plugins.mjs inspectPlugin 하나)
//   스킬     : 개인 제작 = <설정 폴더>/skills/<이름>/SKILL.md · 계정에서 온 것 = skills/synced/<계정>/<이름>/SKILL.md · 플러그인 것 = installPath/skills
//   MCP·계정 커넥터 : `claude mcp list` (글, 약 13초: 서버마다 연결을 확인함) → 뒤에서 돌리고 마지막 결과를 씀 (checkedAt). DATA\engines\claude\mcp-status.json에도 남겨 다음 실행 때 바로 보임
//       줄 = '<이름>: <주소·명령> [(HTTP)] - <상태>'. 못 읽은 줄은 그 줄만 status 'unknown'
// 켜고 끄기: `claude plugin enable|disable <id> --json -s user` (엔진 자체 설정에 적힘 = Claude 앱 스위치와 같음). 설정 파일을 손으로 고치지 않음
//   계정 소유(scope synced)·엔진에 든 것(@builtin)은 거절 (계정에서 관리)
// 설정 폴더 = CLAUDE_CONFIG_DIR 또는 ~/.claude (시험은 임시 폴더)
import os from 'node:os';
import path from 'node:path';
import { spawnClaude } from './bin.mjs';
import { inspectPlugin } from '../../plugins.mjs';
import { fail, runCli, lastJson, subdirs, readSkills, pluginFiles, mcpTarget, ghRepo, githubSource, lastResult } from '../invutil.mjs'; // 번역기들이 같이 쓰는 읽기 조각

const configDir = () => process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
const MCP_TTL = 5 * 60_000, CAT_TTL = 24 * 3600_000;
export const PLUGIN_ID = /^[A-Za-z0-9][\w.-]{0,80}@[A-Za-z0-9][\w.-]{0,80}$/;

// claude <인자> 한 번 → 표준 출력 글 (대화 아님, 모델 호출 없음)
export const cli = (args, timeoutMs) => runCli(spawnClaude, args, timeoutMs);

// ---------- 둘러보기 목록 (엔진 마켓) ----------
// 마켓 항목의 출처 → GitHub 주소 글 (server/plugins.mjs fetchSource가 받는 모양). GitHub가 아니면 null (Acora에 추가 못 함)
//   글('./plugins/x') = 그 마켓 저장소 안 폴더 · {source:'url'|'git-subdir', url, path?, ref?, sha?} · {source:'github', repo, ref?}
export function catalogSource(entry, markets) {
  const s = entry.source, mk = markets.get(entry.marketplaceName);
  let repo = null, ref = '', sub = '';
  if (typeof s === 'string') { repo = mk ? (mk.source === 'github' ? mk.repo : ghRepo(mk.url)) : null; sub = s.replace(/^\.\//, '').replace(/\/+$/, ''); }
  else if (s?.source === 'github') { repo = s.repo; ref = s.sha || s.ref || ''; sub = s.path || ''; }
  else if (s?.source === 'url' || s?.source === 'git-subdir') { repo = ghRepo(s.url); ref = s.sha || s.ref || ''; sub = s.path || ''; }
  return githubSource(repo, ref, sub);
}
const OFFICIAL = 'claude-plugins-official';
// `claude plugin list --available --json` + `claude plugin marketplace list --json` → [{ id, name, description, market, official, installs, version, rev(새 판 비교용: 버전 또는 커밋), source, link }]
export function readCatalog(available, marketList) {
  const markets = new Map((Array.isArray(marketList) ? marketList : []).filter((m) => m && typeof m.name === 'string').map((m) => [m.name, m]));
  return (Array.isArray(available) ? available : []).filter((e) => e && typeof e.pluginId === 'string' && typeof e.name === 'string').slice(0, 8000).map((e) => ({
    id: e.pluginId, name: e.name, description: String(e.description || '').slice(0, 300), market: String(e.marketplaceName || ''), official: e.marketplaceName === OFFICIAL, installs: +e.installCount || 0,
    version: typeof e.version === 'string' ? e.version : '', rev: String((typeof e.version === 'string' && e.version) || e.source?.sha || ''), ...catalogSource(e, markets) }));
}

// ---------- 폴더 읽기 ----------
const srcOf = (p) => (p.scope === 'synced' ? 'synced' : /@builtin$/.test(p.id) ? 'builtin' : 'user');
// `claude plugin list --json` 항목 하나 → 공통 모양 + 그 플러그인의 스킬
function readPlugin(p) {
  const name = String(p.id).split('@')[0], root = typeof p.installPath === 'string' ? p.installPath : null;
  const x = root ? inspectPlugin(pluginFiles(root), '', null, name) : { mcp: [], skills: [], skipped: {}, description: '' };
  const mcp = new Map(x.mcp.map(([n, s]) => [n, { name: n, ...mcpTarget(s) }]));
  for (const [n, s] of Object.entries(p.mcpServers || {})) mcp.set(n, { name: n, ...mcpTarget(s) }); // 엔진이 알려 준 값이 우선
  return { plugin: { id: p.id, name, version: p.version && p.version !== 'unknown' ? String(p.version) : '', description: x.description || '', source: srcOf(p), enabled: p.enabled !== false,
    mcp: [...mcp.values()], skills: x.skills.map((s) => s.name), only: { commands: x.skipped.commands || 0, hooks: x.skipped.hooks || 0, agents: x.skipped.agents || 0 } },
  skills: x.skills.map((s) => ({ name: s.name, description: s.description, path: path.join(root || '', ...s.from.split('/')), origin: `plugin:${p.id}` })) };
}

// ---------- `claude mcp list` 글 ----------
const STATUS = [[/^Connected$/, 'ok'], [/^Needs authentication$/, 'auth'], [/^Not configured$/, 'unconfigured'], [/^Pending approval$/, 'pending'], [/^Failed to connect/, 'failed']];
// 한 줄 → {name, url?, command?, status, error?} (이름을 못 읽으면 null)
export function parseMcpLine(line) {
  const l = String(line).trim(); if (!l || /^Checking MCP server health/i.test(l)) return null;
  const m = l.match(/^(.+?): (.*?) - (?:\S+ )?(Connected|Needs authentication|Not configured|Pending approval|Failed to connect.*)$/);
  if (!m) { const n = l.match(/^(.+?): /); return n ? { name: n[1], status: 'unknown' } : null; }
  const target = m[2].replace(/\s*\((HTTP|SSE)\)\s*$/i, '').trim(), status = STATUS.find(([re]) => re.test(m[3]))[1];
  const error = status === 'failed' ? m[3].replace(/^Failed to connect\s*[—-]?\s*/, '').slice(0, 200) : '';
  return { name: m[1], ...(/^https?:\/\//i.test(target) ? { url: target } : target ? { command: target.slice(0, 200) } : {}), status, ...(error ? { error } : {}) };
}
export const parseMcpList = (text) => String(text).split(/\r?\n/).map(parseMcpLine).filter(Boolean);
// 줄들 → 계정 커넥터('claude.ai <서비스>') · MCP ('plugin:<플러그인>:<서버>' = 그 플러그인 것, 나머지 = 내 MCP). server = 줄 이름 그대로 (mcp_status 서버 이름과 같은 글자, 12-01 A)
export function splitMcp(lines, plugins = []) {
  const connectors = [], mcp = [];
  for (const { name, ...rest } of lines) {
    const pm = name.match(/^plugin:([^:]+):(.+)$/);
    if (name.startsWith('claude.ai ')) { const n = name.slice(10).trim(); connectors.push({ name: n, service: n.replace(/\s*\(\d+\)$/, ''), ...rest, server: name }); }
    else if (pm) mcp.push({ name: pm[2], ...rest, server: name, origin: `plugin:${plugins.find((p) => p.name === pm[1])?.id || pm[1]}` });
    else mcp.push({ name, ...rest, server: name, origin: 'user' });
  }
  return { connectors, mcp };
}

// dataDir() = 마지막 연결 상태를 남길 곳 (없으면 남기지 않음)
export function createClaudeInventory({ dataDir = () => null } = {}) {
  const fileOf = (n) => () => (dataDir() ? path.join(dataDir(), 'engines', 'claude', n) : null);
  const mcpStatus = lastResult({ file: fileOf('mcp-status.json'), ttl: MCP_TTL, tag: '[claude] mcp list', valid: (j) => Array.isArray(j.lines), fetch: async () => ({ lines: parseMcpList(await cli(['mcp', 'list'], 90_000)) }) });
  async function plugins() {
    const j = lastJson(await cli(['plugin', 'list', '--json']));
    if (!Array.isArray(j)) throw fail(502, 'ENGINE_FAILED', '플러그인 목록을 읽지 못했어요');
    return j.filter((p) => p && typeof p.id === 'string').slice(0, 500);
  }
  async function inventory({ fresh = false } = {}) {
    const read = (await plugins()).map(readPlugin), ps = read.map((r) => r.plugin);
    const cfg = configDir(), synced = new Map();
    for (const acct of subdirs(path.join(cfg, 'skills', 'synced'))) for (const s of readSkills(path.join(cfg, 'skills', 'synced', acct))) synced.set(s.name, { ...s, origin: 'synced' }); // 계정이 여럿이면 같은 이름은 한 번
    const personal = readSkills(path.join(cfg, 'skills')).map((s) => ({ ...s, origin: 'personal' }));
    const st = mcpStatus({ fresh });
    const { connectors, mcp } = splitMcp(st?.lines || [], ps);
    // 플러그인이 준 MCP 가운데 연결 상태를 아직 모르는 것 (확인 전 · 꺼진 플러그인)
    for (const p of ps) for (const s of p.mcp) if (!mcp.some((m) => m.origin === `plugin:${p.id}` && m.name === s.name)) mcp.push({ ...s, status: 'unknown', origin: `plugin:${p.id}` });
    return { plugins: ps, mcp, skills: [...personal, ...synced.values(), ...read.flatMap((r) => r.skills)], connectors, checkedAt: st.at, checking: st.running };
  }
  async function setEnabled(kind, id, on) {
    if (kind !== 'plugin' || !PLUGIN_ID.test(String(id))) throw fail(400, 'UNSUPPORTED_ITEM', '이 항목은 여기서 켜고 끌 수 없어요');
    const p = (await plugins()).find((x) => x.id === id);
    if (!p) throw fail(404, 'PLUGIN_NOT_FOUND');
    if (srcOf(p) !== 'user') throw fail(409, 'ACCOUNT_OWNED', '계정에서 관리하는 항목이에요');
    const j = lastJson(await cli(['plugin', on ? 'enable' : 'disable', id, '--json', '-s', 'user']));
    if (j?.outcome !== 'ok' && !/already/i.test(j?.message || '')) throw fail(502, 'ENGINE_REFUSED', String(j?.message || '엔진이 바꾸지 못했어요').slice(0, 200));
  }
  // 둘러보기 목록: 마지막으로 받은 것을 바로 주고(DATA\engines\claude\catalog.json), 하루가 지났거나 fresh면 뒤에서 새로 받음 (약 3초·2MB). 실패 = 빈 목록으로 두고 하루 뒤 다시 (열 때마다 되풀이하지 않음)
  const cat = lastResult({ file: fileOf('catalog.json'), ttl: CAT_TTL, tag: '[claude] plugin list --available', valid: (j) => Array.isArray(j.items), fallback: { items: [] },
    fetch: async () => {
      const [a, m] = await Promise.all([cli(['plugin', 'list', '--available', '--json'], 60_000), cli(['plugin', 'marketplace', 'list', '--json']).catch(() => '[]')]);
      const j = lastJson(a); if (!Array.isArray(j?.available)) throw new Error('목록 형식 오류');
      return { items: readCatalog(j.available, lastJson(m)) };
    } });
  const catalog = async (o) => { const c = cat(o); return { items: c.items || [], at: c.at, refreshing: c.running }; };
  return { inventory, setEnabled, catalog };
}
