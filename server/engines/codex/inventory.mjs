// Codex 번역기: 이 엔진에 지금 있는 것 (Plugins '사용 중'·'둘러보기', 공통 약속 inventory·setEnabled·catalog = server/engines/engine.mjs). 사본 없음: 부를 때마다 엔진에서 읽음
// 읽는 곳 (refs/codex @7caec30, 진짜 Codex로 확인한 것은 아님 → docs/specs/engine-neutral-build-v1.md R5 남긴 것)
//   플러그인 : `codex plugin list --json` → {installed:[{pluginId, name, marketplaceName, version, enabled, source}]} (cli/src/plugin_cmd.rs:480-527). 매번
//              안에 든 스킬·MCP·훅 개수 = <CODEX_HOME>/plugins/cache/<마켓>/<이름>/<판>/ (.codex-plugin/plugin.json · .mcp.json · skills/, core-plugins/src/loader_tests.rs:69-84). 읽기는 server/plugins.mjs inspectPlugin 하나
//   스킬     : 개인 제작 = ~/.agents/skills/<이름>/SKILL.md · <CODEX_HOME>/skills/<이름>/SKILL.md (ext/skills/src/host_roots.rs:109-178)
//   MCP      : `codex mcp list --json` → [{name, enabled, transport{type, command, args | url}, auth_status}] (cli/src/mcp_cmd.rs:718-745). 로그인 상태를 알아보느라 느릴 수 있어 뒤에서 돌리고 마지막 결과 (checkedAt)
//              '마지막 결과 파일' 하나 = DATA\engines\codex\mcp-status.json {at, servers}. 대화 세션의 mcpServerStatus/list(mcp_status → noteMcpStatus)도 같은 파일을 덮어씀 (상태·도구). 칸이 없는 쪽은 앞 결과의 것을 이어 씀 (invutil keepKnown)
//              상태: auth_status not_logged_in = 로그인 필요, 그 밖 = 모름 (이 명령은 연결을 확인하지 않음)
//   계정 커넥터 : 목록 명령 없음 → 없음
// 켜고 끄기: 엔진 명령이 없음 (plugin enable/disable 없음) → <CODEX_HOME>/config.toml `[plugins."이름@마켓"] enabled = true|false` 그 한 줄만 고침 (config/src/types.rs:1201-1210, 나머지 글은 그대로 = tomlSetPluginEnabled)
// 둘러보기: `codex plugin list --available --json` → available[] (설명·받은 수는 없음). 출처가 GitHub인 것만 Acora에 추가 가능
// 설정 폴더 = CODEX_HOME 또는 ~/.codex (시험은 임시 폴더)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnCodex } from './bin.mjs';
import { inspectPlugin } from '../../plugins.mjs';
import { fail, runCli, lastJson, subdirs, readSkills, pluginFiles, mcpTarget, ghRepo, githubSource, lastResult, keepKnown } from '../invutil.mjs';
import { t } from '../../../shared/i18n/index.mjs';

const codexHome = () => process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
const MCP_TTL = 5 * 60_000, CAT_TTL = 24 * 3600_000;
export const PLUGIN_ID = /^[A-Za-z0-9][\w.-]{0,80}@[A-Za-z0-9][\w.-]{0,80}$/;
const OFFICIAL = 'openai-curated'; // core-plugins/src/lib.rs:47
const cli = (args, ms) => runCli(spawnCodex, args, ms);

// ---------- config.toml 한 줄 고치기 ----------
// `[plugins."<id>"]` 표의 enabled 값만 바꿈. 표가 없으면 끝에 그 표를 더함. 나머지 글(주석·순서·줄 끝)은 그대로
//   못 고치는 모양 (같은 플러그인이 표 머리가 아닌 다른 꼴로 적힘: 점 열쇠 `"id".enabled = …` · 한 줄 표 `"id" = { … }`) → null (엔진 설정을 추측으로 고치지 않음)
export function tomlSetPluginEnabled(text, id, on) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n', lines = text.split(/\r?\n/), q = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const head = new RegExp(`^\\s*\\[\\s*plugins\\s*\\.\\s*(?:"${q}"|'${q}')\\s*\\]\\s*(?:#.*)?$`), anyHead = /^\s*\[/;
  const at = lines.findIndex((l) => head.test(l)), val = `enabled = ${on ? 'true' : 'false'}`;
  if (at < 0) {
    if (new RegExp(`(?:"${q}"|'${q}')\\s*(?:\\.|=)`).test(text)) return null;
    const body = text.replace(/(?:\r?\n)+$/, '');
    return `${body}${body ? eol + eol : ''}[plugins."${id}"]${eol}${val}${eol}`;
  }
  let end = lines.findIndex((l, i) => i > at && anyHead.test(l)); if (end < 0) end = lines.length;
  const k = lines.findIndex((l, i) => i > at && i < end && /^\s*enabled\s*=/.test(l));
  if (k >= 0) lines[k] = lines[k].replace(/^(\s*)enabled\s*=\s*[^#\r\n]*?(\s*(?:#.*)?)$/, (_, a, b) => `${a}${val}${b}`);
  else lines.splice(at + 1, 0, val);
  return lines.join(eol);
}

// ---------- 목록 읽기 ----------
// 받은 플러그인 폴더: plugins/cache/<마켓>/<이름>/<판> (판 = 목록의 version, 없으면 그 아래 첫 폴더)
function pluginRoot(p) {
  const base = path.join(codexHome(), 'plugins', 'cache', String(p.marketplaceName || ''), String(p.name || ''));
  const vs = subdirs(base); if (!vs.length) return null;
  return path.join(base, typeof p.version === 'string' && vs.includes(p.version) ? p.version : vs[0]);
}
// `codex plugin list --json` 항목 하나 → 공통 모양 + 그 플러그인의 스킬
function readPlugin(p) {
  const name = String(p.name || String(p.pluginId).split('@')[0]), root = pluginRoot(p);
  const x = root ? inspectPlugin(pluginFiles(root, ['.codex-plugin/plugin.json', 'plugin.json'], ['.mcp.json', 'mcp.json']), '', null, name) : { mcp: [], skills: [], skipped: {}, description: '' };
  return { plugin: { id: p.pluginId, name, version: typeof p.version === 'string' && p.version !== 'local' ? p.version : '', description: x.description || '', source: 'user', enabled: p.enabled !== false,
    mcp: x.mcp.map(([n, s]) => ({ name: n, ...mcpTarget(s) })), skills: x.skills.map((s) => s.name), only: { commands: x.skipped.commands || 0, hooks: x.skipped.hooks || 0, agents: x.skipped.agents || 0 } },
  skills: x.skills.map((s) => ({ name: s.name, description: s.description, path: path.join(root || '', ...s.from.split('/')), origin: `plugin:${p.pluginId}` })) };
}
// `codex mcp list --json` 항목 → {name, url?|command?, status, enabled}
export function readMcpList(list) {
  return (Array.isArray(list) ? list : []).filter((m) => m && typeof m.name === 'string').slice(0, 500).map((m) => {
    const t = m.transport || {};
    return { name: m.name, ...mcpTarget(t.type === 'stdio' ? t : { url: t.url }), status: /^not.?logged.?in$/i.test(String(m.auth_status || '')) ? 'auth' : 'unknown', enabled: m.enabled !== false };
  });
}
// 마켓 항목의 출처 → GitHub 주소 글 ({source:'git', url, ref?, sha?} · {source:'git-subdir', url, path, …}). 내 PC 폴더·npm·ChatGPT 쪽 플러그인은 null
export function catalogSource(entry) {
  const s = entry?.source || {};
  return s.source === 'git' || s.source === 'git-subdir' ? githubSource(ghRepo(s.url), s.sha || s.ref || '', s.source === 'git-subdir' ? String(s.path || '').replace(/^\.\//, '').replace(/\/+$/, '') : '') : { source: null, link: null };
}
// `codex plugin list --available --json`의 available → [{ id, name, description, market, official, installs, version, rev, source, link }]
export function readCatalog(available) {
  return (Array.isArray(available) ? available : []).filter((e) => e && typeof e.pluginId === 'string' && typeof e.name === 'string' && e.installPolicy !== 'NOT_AVAILABLE').slice(0, 8000).map((e) => ({
    id: e.pluginId, name: e.name, description: '', market: String(e.marketplaceName || ''), official: e.marketplaceName === OFFICIAL, installs: 0,
    version: typeof e.version === 'string' ? e.version : '', rev: String((typeof e.version === 'string' && e.version) || e.source?.sha || ''), ...catalogSource(e) }));
}

// dataDir() = 마지막 결과를 남길 곳 (없으면 남기지 않음)
export function createCodexInventory({ dataDir = () => null } = {}) {
  const fileOf = (n) => () => (dataDir() ? path.join(dataDir(), 'engines', 'codex', n) : null);
  const mcpStatus = lastResult({ file: fileOf('mcp-status.json'), ttl: MCP_TTL, tag: '[codex] mcp list', valid: (j) => Array.isArray(j.servers),
    fetch: async (prev) => { const j = lastJson(await cli(['mcp', 'list', '--json'], 90_000)); if (!Array.isArray(j)) throw new Error('목록 형식 오류'); return { servers: keepKnown(prev?.servers, readMcpList(j)) }; } });
  const noteMcpStatus = (servers) => { mcpStatus.put((prev) => ({ servers: keepKnown(prev?.servers, servers) })); };
  async function plugins() {
    const j = lastJson(await cli(['plugin', 'list', '--json']));
    if (!Array.isArray(j?.installed)) throw fail(502, 'ENGINE_FAILED', t('codexInventory.err.pluginListUnread'));
    return j.installed.filter((p) => p && typeof p.pluginId === 'string' && PLUGIN_ID.test(p.pluginId)).slice(0, 500);
  }
  async function inventory({ fresh = false } = {}) {
    const read = (await plugins()).map(readPlugin), ps = read.map((r) => r.plugin);
    const seen = new Set(), personal = [path.join(os.homedir(), '.agents', 'skills'), path.join(codexHome(), 'skills')].flatMap((d) => readSkills(d)).filter((s) => !seen.has(s.name) && seen.add(s.name)).map((s) => ({ ...s, origin: 'personal' })); // 같은 이름은 앞 폴더 것 (엔진이 읽는 순서)
    const st = mcpStatus({ fresh });
    // MCP 줄의 주인: 켜진 플러그인이 준 서버 이름과 같으면 그 플러그인 것 (엔진 안에서 서버 이름은 하나), 나머지 = 내 MCP
    const owner = new Map(ps.flatMap((p) => p.mcp.map((s) => [s.name, p])));
    const mcp = (st.servers || []).map((m) => ({ ...m, server: m.name, origin: owner.has(m.name) ? `plugin:${owner.get(m.name).id}` : 'user' }));
    for (const p of ps) for (const s of p.mcp) if (!mcp.some((m) => m.name === s.name)) mcp.push({ ...s, status: 'unknown', origin: `plugin:${p.id}` }); // 확인 전 · 꺼진 플러그인
    return { plugins: ps, mcp, skills: [...personal, ...read.flatMap((r) => r.skills)], connectors: [], checkedAt: st.at, checking: st.running, error: st.error || '' }; // error = 연결 상태 확인이 실패한 이유 (목록은 마지막 결과 그대로)
  }
  async function setEnabled(kind, id, on) {
    if (kind !== 'plugin' || !PLUGIN_ID.test(String(id))) throw fail(400, 'UNSUPPORTED_ITEM', t('codexInventory.err.cannotToggle'));
    if (!(await plugins()).some((x) => x.pluginId === id)) throw fail(404, 'PLUGIN_NOT_FOUND');
    const f = path.join(codexHome(), 'config.toml');
    let text = ''; try { text = fs.readFileSync(f, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw fail(502, 'ENGINE_REFUSED', t('codexInventory.err.configUnread')); }
    const next = tomlSetPluginEnabled(text, id, !!on);
    if (next === null) throw fail(409, 'ENGINE_REFUSED', t('codexInventory.err.pluginLineNotEditable'));
    const had = fs.existsSync(f), put = (t) => { const tmp = `${f}.${process.pid}.acora.tmp`; fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(tmp, t); fs.renameSync(tmp, f); };
    if (next !== text) put(next);
    if ((await plugins()).find((x) => x.pluginId === id)?.enabled !== !!on) { // 엔진이 그 값을 따르지 않음 (다른 설정 층이 덮어씀 등) → 고친 줄을 되돌리고 알림
      if (next !== text) { if (had) put(text); else fs.rmSync(f, { force: true }); }
      throw fail(502, 'ENGINE_REFUSED', t('codexInventory.err.engineIgnoredChange'));
    }
  }
  const cat = lastResult({ file: fileOf('catalog.json'), ttl: CAT_TTL, tag: '[codex] plugin list --available', valid: (j) => Array.isArray(j.items), fallback: { items: [] }, // 실패 = 빈 목록으로 두고 하루 뒤 다시
    fetch: async () => { const j = lastJson(await cli(['plugin', 'list', '--available', '--json'], 60_000)); if (!Array.isArray(j?.available)) throw new Error('목록 형식 오류'); return { items: readCatalog(j.available) }; } });
  const catalog = async (o) => { const c = cat(o); return { items: c.items || [], at: c.at, refreshing: c.running, error: c.error || '' }; };
  return { inventory, setEnabled, catalog, noteMcpStatus };
}
