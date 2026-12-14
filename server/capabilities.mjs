// 플러그인·지침·도구 = Acora가 주인 (docs/specs/storage-engine-v0.md 3절 · 3-1, P2). 원본은 DATA\capabilities 한 곳, 엔진에는 대화를 열 때 넣어 줌
//
//   capabilities\
//     rules.json    { schema, mode, allow:[], ask:[], deny:[] }   권한 모드(앱 기본값) + 사용자가 더한 허용·묻기·금지 (Claude Code 권한 규칙 문법)
//                   앱 자체 규칙(옛 DENY 목록·AUTO_TOOLS 허용)은 파일에 없고 코드(BASE_RULES)에만 → 파일이 바뀌어도(AI 명령·손·깨짐) 빠지지 않음. 세션을 열 때 합침
//                   경로 표시 {DATA}·{HOME} = 데이터 폴더·사용자 자산 폴더 (넣을 때 '//c/…' 절대형으로 바꿈). Windows 경로 'C:\x'도 '//c/x'로
//                   모드는 옛 settings.json permissionMode에서 한 번 가져옴
//     mcp.json      { schema, servers:{ 이름: {type:'stdio', command, args?, env?} | {type:'http'|'sse', url, headers?}, enabled?, plugin? } }
//                   이름 'acora'는 앱 도구 자리 (못 씀). plugin = 이 서버를 넣은 플러그인 (그 플러그인이 꺼지면 같이 빠짐)
//                   12-01부터 Acora 화면은 여기에 새로 넣지 않음 (커넥터는 엔진 앱에서 관리). 전에 들어온 항목은 지울 때까지 전처럼 세션에 넣음 (Plugins 커넥터 줄 '이전에 Acora에서 추가' [지우기])
//     hooks.json    { schema, items:[{ event:'PreToolUse', matcher?, match?, decision:'allow'|'deny'|'ask', reason? }] }  비어 있으면 아무것도 넣지 않음
//                   스크립트를 돌리지 않는 규칙 훅: matcher = 도구 이름 (Claude 훅 matcher와 같은 뜻, | 로 여럿·정규식), match = 명령·경로 글자 패턴(* = 아무 글자)
//     plugins.json  { schema, items:[{ name, version, description, source, enabled, mcp:[], skills:[], skipped:{hooks, commands, agents}, addedAt }] }  (server/plugins.mjs)
//     skills\<이름>\SKILL.md   스킬 원본 (플러그인에서 꺼낸 것 + 사람이 넣은 것)
//     plugins\<이름>\          전에 받은 플러그인 파일 (전에 들어온 MCP 서버가 가리키는 파일. 12-01부터 새로 만들지 않음, 플러그인을 지우면 같이 지움)
//
// 엔진에 넣기 (P3): 대화 세션마다 forSession() 하나 = 엔진 중립 묶음 {rules, hooks, mcp, skills(배치), argFile …} → 번역기가 엔진 자체 설정으로 바꿈
//   Claude = server/engines/claude/args.mjs (--settings·--mcp-config·--add-dir), 훅 끝점 = server/engines/claude/index.mjs (/hook/claude)
// 사용자 전역 설정(~/.claude, CLAUDE.md)에 쓰지 않음
// 파일은 세션을 열 때마다 다시 읽음 (손으로 고쳐도 다음 대화부터)
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { capsDir, runDir, safeName } from './store/paths.mjs';
import { migrate, SCHEMA } from './store/migrations.mjs';
import { PERM_MODES } from './settings.mjs';
import { AUTO_TOOLS, READONLY_TOOLS } from './agents/apptools.mjs';

const log = (...a) => console.error('[capabilities]', ...a);
export const ACORA_MCP = 'acora'; // 앱 도구 MCP 이름 (mcp__acora__<도구>)
export const HOOK_EVENTS = ['PreToolUse']; // 지금 넣는 시점 (막을 수 있는 것). 대화 시작·도구 뒤·답 끝은 나중
const INLINE_MAX = 8000; // --settings·--mcp-config를 명령줄에 바로 넣는 상한 (Windows 명령줄 32KB, 지시문이 이미 큼). 넘으면 run 폴더 파일로
const ARG_FILES = ['settings', 'mcp', 'system']; // run 아래 대화별 인자 파일 종류
const mcpRule = (t) => `mcp__${ACORA_MCP}__${t}`;

// ---------- 앱 자체 규칙 (코드에만, P2 전 server/agents/claude.mjs에 있던 목록 그대로) ----------
// 명령 글자 차단(옛 금지 1: *localhost*/api/*)은 없앰 (v19 A4): 127.1·[::1]·PC 이름·스크립트 파일로 돌아가므로 경계가 아니었고 남의 localhost 서버까지 막음
//   경계 = 서버의 문 두 개 (server/uisecret.mjs): API 출입증(/api 전체, AI가 실행한 명령은 값을 몰라 401) + 화면 비밀값(humanOnly, 사람만 하는 쓰기)
// 금지: 앱 설정 파일을 AI가 파일 도구(Write·Edit)로 고치기 — 데이터 폴더 전체(capabilities\* rules·mcp·hooks·plugins, 대화별 Mode·settings·automations …) + 사용자 자산 중 설정(agent.json·지침.md·automations)
//   (보안 규칙 2: 바꾸기는 제안 → 사람 [적용]). limit: 승인된 Bash·PowerShell 명령으로 파일을 쓰는 것은 못 막음 (전과 같음) — 그래도 앱 자체 규칙은 코드라 안 빠짐
// 허용: 앱 안에서 읽거나 보이는 결과만 만드는 앱 도구 (apptools AUTO_TOOLS, 보안 규칙 1). 도구가 늘면 코드와 함께 늚 (파일에 얼려 두지 않음)
const SETTINGS_FILES = [...['~/AppData/Roaming/Acora/data', '**/Acora/data', '{DATA}'].map((d) => `${d}/**`),
  ...['**/Acora', '{HOME}'].flatMap((h) => [`${h}/agents/*/agent.json`, `${h}/agents/*/지침.md`, `${h}/agents/*/automations/**`, `${h}/automations/**`])];
export const BASE_RULES = Object.freeze({ allow: AUTO_TOOLS.map(mcpRule), ask: [],
  deny: SETTINGS_FILES.flatMap((f) => [`Write(${f})`, `Edit(${f})`]) });
// 경로 표기 한 곳 (Claude Code 권한 규칙 문법, code.claude.com/docs/en/permissions): 절대 경로 = '//' + 루트부터 · '/x' = 설정 위치 기준(절대 아님) · '~/' = 홈
//   rulePath: 이 PC 절대 경로 → 규칙 경로. Windows C:\x → //c/x (드라이브 소문자) · Mac·Linux /Users/x → //Users/x (12-01 M2: 전에는 Mac에서 ///sers/… 로 깨짐)
//   osPath: 규칙 경로 → 이 PC 절대 경로 (Codex 번역기). //c/x → C:/x (win32) · //x → /x (그 밖) · Windows 경로 C:\x 그대로 · 절대가 아니면 null
const DRIVE = /^[A-Za-z]:[\\/]/;
export const rulePath = (p) => { const s = DRIVE.test(p) ? p : path.resolve(p); return DRIVE.test(s) ? '//' + s[0].toLowerCase() + s.slice(2).replace(/\\/g, '/') : '/' + s; };
export function osPath(p, { platform = process.platform, homedir = os.homedir() } = {}) {
  p = String(p);
  if (p === '~' || p.startsWith('~/')) return homedir + p.slice(1);
  if (DRIVE.test(p)) return p;
  if (!p.startsWith('//')) return null;
  if (platform !== 'win32') return p.slice(1);
  const m = p.match(/^\/\/([A-Za-z])(\/.*)?$/); return m ? `${m[1].toUpperCase()}:${m[2] || '/'}` : null;
}
// rules.json 처음 = 사용자 몫만 (빈 목록 + 모드)
export const userRulesSeed = (mode = 'claude') => ({ mode: PERM_MODES.includes(mode) ? mode : 'claude', allow: [], ask: [], deny: [] });
// 세션에 넣는 규칙 = 앱 자체 + 사용자 몫 (같은 규칙은 한 번)
export const mergeRules = (user) => ({ mode: user.mode, ...Object.fromEntries(['allow', 'ask', 'deny'].map((k) => [k, [...new Set([...BASE_RULES[k], ...(user[k] || [])])]])) });

// ---------- 검사 (손으로 고친 파일도 읽음: 틀린 항목만 빼고 오류 목록) ----------
// 규칙 문법의 원본 = 엔진 (Claude Code 권한 규칙). Acora는 다시 검사하지 않음: 한 줄 비지 않은 글자열이면 통과 (mcp__github__* 등), 해석은 엔진 · Codex 번역기는 아는 모양만 옮김 (v19 A6)
const RULE = /^.*\S.*$/;
const strMap = (o) => o && typeof o === 'object' && !Array.isArray(o) && Object.values(o).every((v) => typeof v === 'string');
export function checkRules(o) {
  const errors = [], src = o && typeof o === 'object' ? o : (errors.push('rules.json 형식 오류'), {});
  const mode = PERM_MODES.includes(src.mode) ? src.mode : (src.mode !== undefined && errors.push(`모르는 mode: ${src.mode}`), 'claude');
  const list = (k) => { if (src[k] === undefined) return []; if (!Array.isArray(src[k])) { errors.push(`${k}는 목록이어야 함`); return []; }
    return src[k].filter((r) => { const ok = typeof r === 'string' && r.length <= 500 && RULE.test(r); if (!ok) errors.push(`${k} 규칙 오류: ${String(r).slice(0, 80)}`); return ok; }).slice(0, 1000); };
  return { value: { mode, allow: list('allow'), ask: list('ask'), deny: list('deny') }, errors };
}
export const validMcpName = (s) => typeof s === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(s) && s.toLowerCase() !== ACORA_MCP;
export function checkServer(x) {
  if (!x || typeof x !== 'object') return { error: '형식 오류' };
  const type = x.type || (x.url ? 'http' : 'stdio'), meta = { ...(x.enabled === false ? { enabled: false } : {}), ...(typeof x.plugin === 'string' ? { plugin: x.plugin } : {}) };
  if (type === 'stdio') {
    if (typeof x.command !== 'string' || !x.command.trim() || x.command.length > 500) return { error: 'command 필요' };
    if (x.args !== undefined && !(Array.isArray(x.args) && x.args.length <= 100 && x.args.every((a) => typeof a === 'string'))) return { error: 'args는 글 목록' };
    if (x.env !== undefined && !strMap(x.env)) return { error: 'env는 글 값 묶음' };
    if (x.cwd !== undefined && typeof x.cwd !== 'string') return { error: 'cwd는 글' };
    return { server: { type, command: x.command, ...(x.args ? { args: x.args } : {}), ...(x.env ? { env: x.env } : {}), ...(x.cwd ? { cwd: x.cwd } : {}), ...meta } };
  }
  if (type === 'http' || type === 'sse') {
    if (typeof x.url !== 'string' || !/^https?:\/\/[^\s]+$/i.test(x.url) || x.url.length > 1000) return { error: 'url은 http(s) 주소' };
    if (x.headers !== undefined && !strMap(x.headers)) return { error: 'headers는 글 값 묶음' };
    return { server: { type, url: x.url, ...(x.headers ? { headers: x.headers } : {}), ...meta } };
  }
  return { error: `모르는 type: ${type}` };
}
export function checkMcp(o) {
  const errors = [], value = {}, servers = o?.servers && typeof o.servers === 'object' ? o.servers : (o !== undefined && errors.push('mcp.json 형식 오류 (servers)'), {});
  for (const [name, x] of Object.entries(servers)) {
    if (!validMcpName(name)) { errors.push(`MCP 이름 오류: ${name.slice(0, 64)}${name.toLowerCase() === ACORA_MCP ? ' (앱 도구 자리)' : ''}`); continue; }
    const r = checkServer(x); if (r.error) errors.push(`${name}: ${r.error}`); else value[name] = r.server;
  }
  return { value, errors };
}
const matcherRe = (m) => new RegExp(`^(?:${m})$`);
export function checkHooks(o) {
  const errors = [], raw = Array.isArray(o?.items) ? o.items : (o !== undefined && errors.push('hooks.json 형식 오류 (items)'), []);
  const value = raw.filter((h, i) => {
    const bad = !h || typeof h !== 'object' ? '형식 오류' : !HOOK_EVENTS.includes(h.event) ? `지원하지 않는 시점 ${h.event} (${HOOK_EVENTS.join('·')})` : !['allow', 'deny', 'ask'].includes(h.decision) ? 'decision은 allow·deny·ask'
      : h.matcher !== undefined && (typeof h.matcher !== 'string' || (() => { try { matcherRe(h.matcher); return false; } catch { return true; } })()) ? 'matcher 오류'
      : h.match !== undefined && typeof h.match !== 'string' ? 'match는 글' : h.reason !== undefined && typeof h.reason !== 'string' ? 'reason은 글' : null;
    if (bad) errors.push(`훅 ${i + 1}: ${bad}`);
    return !bad;
  }).slice(0, 200).map((h) => ({ event: h.event, decision: h.decision, ...(h.matcher ? { matcher: h.matcher } : {}), ...(h.match ? { match: h.match } : {}), ...(h.reason ? { reason: h.reason.slice(0, 300) } : {}) }));
  return { value, errors };
}

// ---------- 훅 판정 (규칙대로, AI 아님) ----------
const glob = (p) => new RegExp('^' + p.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$', 'is');
const primary = (i = {}) => String(i.command ?? i.file_path ?? i.notebook_path ?? i.path ?? i.url ?? i.pattern ?? i.query ?? JSON.stringify(i ?? {}));
// ev = 엔진 중립 훅 입력 {event, tool(공통 도구 이름), input} (번역기가 엔진 훅 입력을 바꿔 넘김). 처음 맞는 항목 (없으면 null = 의견 없음, 평소 흐름)
export function hookDecision(items, ev) {
  return items.find((h) => h.event === ev?.event && (!h.matcher || h.matcher === '*' || matcherRe(h.matcher).test(String(ev.tool || '')))
    && (!h.match || glob(h.match).test(primary(ev.input)))) || null;
}

// 규칙 한 줄(Claude Code 권한 문법)이 MCP 도구 이름 name(mcp__서버__도구)에 맞는지 (12-07: 엔진이 규칙을 안 보는 길 = 아티팩트의 커넥터 부르기가 씀)
//   MCP 꼴만: mcp__서버 (그 서버 전부) · mcp__서버__도구 · * 포함 꼴. 다른 꼴(Bash(...) 등)은 안 맞음
export const mcpRuleHit = (rule, name) => { const r = String(rule); return r.startsWith('mcp__') && (r === name || name.startsWith(r + '__') || (r.includes('*') && glob(r).test(name))); };

// SKILL.md 앞머리 name·description
export function skillMeta(md) {
  const fm = (String(md).match(/^---\r?\n([\s\S]*?)\r?\n---/) || [, ''])[1];
  const get = (k) => (fm.match(new RegExp(`^${k}:\\s*(.*)$`, 'm')) || [, ''])[1].trim().replace(/^["']|["']$/g, '');
  return { name: get('name'), description: get('description').slice(0, 300) };
}

// ---------- 모듈 ----------
export function createCapabilities({ dataDir, home }) {
  const dir = capsDir(dataDir), run = runDir(dataDir), skillsDir = path.join(dir, 'skills'), skillsRoot = path.join(run, 'skills');
  const token = crypto.randomBytes(24).toString('hex'); // 훅 끝점 출입증 (서버 실행마다 새로, 대화 세션 env에만. 번역기 훅 끝점이 확인)
  const file = (n) => path.join(dir, n);
  const writeJson = (n, kind, obj) => {
    fs.mkdirSync(dir, { recursive: true });
    const f = file(n), tmp = `${f}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(stamp(kind, obj), null, 2) + '\n');
    fs.renameSync(tmp, f);
  };
  const said = new Set(); // 같은 오류는 한 번만 로그
  const warn = (errs) => { for (const e of errs) if (!said.has(e)) { said.add(e); log(e); } };
  // 읽기: 없으면 null, 깨졌으면 오류 + null. schema가 낮으면 올려서 다시 씀
  function read(n, kind) {
    let t; try { t = fs.readFileSync(file(n), 'utf8'); } catch { return null; }
    let o; try { o = JSON.parse(t.replace(/^\uFEFF/, '')); } catch { warn([`${n} 깨짐 (JSON)`]); return { broken: true }; }
    const r = migrate(kind, o); if (r.changed) { try { writeJson(n, kind, unstamp(r.value)); } catch (e) { log(n, e.message); } }
    return unstamp(r.value);
  }

  // 처음 만들기 (있는 파일은 그대로). rules.json의 mode는 옛 settings.json permissionMode에서 한 번
  // run\settings·run\mcp(대화별 긴 인자 파일)는 서버가 켜질 때 비움 (그때 도는 세션 없음, 이어 가는 대화도 띄울 때 새로 만듦)
  function ensure() {
    fs.mkdirSync(skillsDir, { recursive: true });
    if (!fs.existsSync(file('rules.json'))) {
      let old; try { old = JSON.parse(fs.readFileSync(path.join(dataDir, 'settings.json'), 'utf8')).permissionMode; } catch {}
      writeJson('rules.json', 'rules', userRulesSeed(old));
    }
    if (!fs.existsSync(file('mcp.json'))) writeJson('mcp.json', 'mcp', { servers: {} });
    if (!fs.existsSync(file('hooks.json'))) writeJson('hooks.json', 'hooks', { items: [] });
    if (!fs.existsSync(file('plugins.json'))) writeJson('plugins.json', 'plugins', { items: [] });
    if (!fs.existsSync(file('links.json'))) writeJson('links.json', 'links', { items: [] });
    for (const k of ARG_FILES) fs.rmSync(path.join(run, k), { recursive: true, force: true });
  }
  ensure();

  // 사용자 몫 규칙 (깨지면 빈 몫 = 앱 자체 규칙만, 안전한 쪽)
  const userRules = () => { const o = read('rules.json', 'rules'); if (!o || o.broken) return userRulesSeed(); const r = checkRules(o); warn(r.errors); return r.value; };
  const rules = () => mergeRules(userRules()); // 세션에 넣는 합친 규칙
  // 모드 바꾸기: 깨진 파일은 덮기 전에 .bad-<시각>으로 남기고 로그 (사용자 규칙을 말없이 잃지 않게)
  const setMode = (mode) => {
    const o = read('rules.json', 'rules');
    if (o?.broken) { const bad = file(`rules.json.bad-${Date.now()}`); try { fs.copyFileSync(file('rules.json'), bad); log('깨진 rules.json을 남김:', bad); } catch (e) { log('깨진 rules.json 남기기 실패', e.message); } }
    writeJson('rules.json', 'rules', { ...(o && !o.broken ? o : userRulesSeed()), mode });
  };
  // 커넥터 끄기 (v19 U2) = 그 서버 통째 금지 규칙 하나 (rules.json deny 'mcp__<서버>', Claude Code 권한 규칙 문법 그대로 = 있는 구조). 켜기 = 그 규칙을 뺌
  //   rule = 번역기가 준 그 서버의 도구 이름 머리 (mcp__<서버>). 앱 도구 자리(mcp__acora)는 못 끔
  const serverOff = (rule) => userRules().deny.includes(rule);
  const setServerOff = (rule, off) => {
    if (typeof rule !== 'string' || !/^mcp__[A-Za-z0-9_-]{1,120}$/.test(rule) || rule === mcpRule('').slice(0, -2)) throw Object.assign(new Error('INVALID_TARGET'), { statusCode: 400 });
    const o = read('rules.json', 'rules'); if (o?.broken) throw Object.assign(new Error('RULES_BROKEN'), { statusCode: 409 });
    const cur = o || userRulesSeed(), deny = (Array.isArray(cur.deny) ? cur.deny : []).filter((r) => r !== rule);
    writeJson('rules.json', 'rules', { ...cur, deny: off ? [...deny, rule] : deny });
  };
  const mcp = () => { const o = read('mcp.json', 'mcp'); if (!o || o.broken) return {}; const r = checkMcp(o); warn(r.errors); return r.value; };
  const hooks = () => { const o = read('hooks.json', 'hooks'); if (!o) return []; if (o.broken) return Object.assign([], { broken: true }); const r = checkHooks(o); warn(r.errors); return r.value; }; // 깨짐 = broken 표시 (끝점은 닫힌 쪽으로)
  const plugins = () => { const o = read('plugins.json', 'plugins'); return Array.isArray(o?.items) ? o.items.filter((p) => p && typeof p.name === 'string') : []; };
  const pluginOn = (list = plugins()) => { const on = new Map(list.map((p) => [p.name, p.enabled !== false])); return (name) => !name || on.get(name) === true; };
  const activeMcp = () => { const on = pluginOn(); return Object.fromEntries(Object.entries(mcp()).filter(([, s]) => s.enabled !== false && on(s.plugin))); };
  // 스킬 목록: skills\<폴더>\SKILL.md. plugin = 그 스킬을 넣은 플러그인 (plugins.json skills), enabled = 플러그인이 켜짐 (사람이 넣은 스킬은 늘 켜짐)
  function skills() {
    const list = plugins(), owner = new Map(list.flatMap((p) => (p.skills || []).map((s) => [s, p.name]))), on = pluginOn(list);
    let ds = []; try { ds = fs.readdirSync(skillsDir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.')); } catch {}
    return ds.slice(0, 500).flatMap((d) => {
      const f = path.join(skillsDir, d.name, 'SKILL.md'); let md, st; try { st = fs.statSync(f); if (st.size > 256 * 1024) return []; md = fs.readFileSync(f, 'utf8'); } catch { return []; }
      const m = skillMeta(md), plugin = owner.get(d.name) || null;
      return [{ dir: d.name, name: m.name || d.name, description: m.description, plugin, enabled: on(plugin), mtime: st.mtimeMs }];
    });
  }
  // 가리키기 (links.json, R5 '다른 모델에서도 쓰기'): 한 엔진의 스킬 폴더를 다른 엔진 대화에서도 씀. 사본을 두지 않고 원본 폴더 자리만 적음 {kind:'skill', path, engines:[같이 쓸 엔진]}
  //   세션을 열 때마다 원본에서 읽어 그 엔진의 스킬 묶음(syncSkills)에 같이 넣음 → 원본을 고치면 다음 대화부터 그대로
  const linkKey = (p) => path.resolve(String(p)).toLowerCase();
  const links = () => { const o = read('links.json', 'links'); return (Array.isArray(o?.items) ? o.items : []).filter((l) => l && l.kind === 'skill' && typeof l.path === 'string' && path.isAbsolute(l.path) && Array.isArray(l.engines)).map((l) => ({ kind: 'skill', path: l.path, engines: l.engines.filter((e) => typeof e === 'string') })); };
  function setLink({ path: p, engine, on }) {
    const all = links(), cur = all.find((l) => linkKey(l.path) === linkKey(p)), engs = new Set(cur?.engines || []);
    if (on) engs.add(engine); else engs.delete(engine);
    writeJson('links.json', 'links', { items: [...all.filter((l) => l !== cur), ...(engs.size ? [{ kind: 'skill', path: cur?.path || path.resolve(p), engines: [...engs] }] : [])] });
  }
  // 이 엔진에 같이 넣을 가리킨 스킬: 원본 폴더가 지금 있고 SKILL.md가 읽히는 것만 [{dir(폴더 이름), from(원본 폴더), mtime}]
  const linkedSkills = (engine) => (engine ? links().filter((l) => l.engines.includes(engine)) : []).flatMap((l) => {
    try { const st = fs.statSync(path.join(l.path, 'SKILL.md')); return st.isFile() && st.size <= 256 * 1024 ? [{ dir: path.basename(l.path), from: l.path, mtime: st.mtimeMs }] : []; } catch { return []; }
  });
  // 켜진 스킬을 run\skills\<판>\<sub>\<폴더>로 모음 (sub = 엔진이 스킬을 읽는 배치, Claude '.claude/skills'). 판 = 배치 + 켜진 스킬(폴더·고친 시각)의 해시 → 같은 모양이면 그 판을 그대로 씀
  //   engine = 이 묶음을 받을 엔진: 그 엔진으로 가리킨 스킬(links)도 같이 (이름이 Acora 스킬과 같으면 Acora 것만)
  //   새 판을 만들 때 옛 판은 지우되, 도는 대화가 쓰는 판(liveRoots, workspace가 알려 줌)은 남김 → 다른 대화의 스킬 폴더가 갑자기 사라지지 않음
  //   켜진 스킬이 없으면 null (인자 안 넣음 = 지금과 같음)
  let liveRoots = () => [];
  const useLive = (fn) => { liveRoots = fn; };
  function syncSkills(sub, engine) {
    const own = skills().filter((s) => s.enabled), taken = new Set(own.map((s) => s.dir.toLowerCase())), linked = linkedSkills(engine).filter((l) => !taken.has(l.dir.toLowerCase()) && taken.add(l.dir.toLowerCase()));
    const on = [...own.map((s) => ({ dir: s.dir, from: path.join(skillsDir, s.dir), mtime: s.mtime })), ...linked]; if (!on.length) { pruneSkills(null); return null; }
    const ver = crypto.createHash('sha1').update(JSON.stringify([sub, own.map((s) => [s.dir, s.mtime]), ...(linked.length ? [linked.map((l) => [l.from, l.mtime])] : [])])).digest('hex').slice(0, 12), root = path.join(skillsRoot, ver);
    if (!fs.existsSync(path.join(root, '.ok'))) {
      try {
        const tmp = `${root}.tmp-${process.pid}`; fs.rmSync(tmp, { recursive: true, force: true });
        for (const s of on) fs.cpSync(s.from, path.join(tmp, sub, s.dir), { recursive: true, dereference: false, filter: (src) => !fs.lstatSync(src).isSymbolicLink() });
        fs.writeFileSync(path.join(tmp, '.ok'), ver); fs.rmSync(root, { recursive: true, force: true }); fs.renameSync(tmp, root);
      } catch (e) { log('스킬 모으기 실패', e.code || e.message); return null; }
    }
    pruneSkills(root);
    return root;
  }
  function pruneSkills(keep) {
    const live = new Set([keep, ...liveRoots()].filter(Boolean).map((p) => path.resolve(p)));
    let ds = []; try { ds = fs.readdirSync(skillsRoot); } catch { return; }
    for (const d of ds) { const p = path.resolve(skillsRoot, d); if (!live.has(p)) try { fs.rmSync(p, { recursive: true, force: true }); } catch { /* 쓰는 중이면 다음에 */ } }
  }
  // 능력 묶음 지문 (v19 U2): 세션에 넣는 것(규칙·MCP·스킬·훅)의 모양 + 엔진 쪽 바꾸기 횟수(rev). 떠 있는 세션의 지문과 다르면 그 세션은 옛 묶음 → workspace가 쉴 때 다시 띄움 (켜기 칸 optsKey와 같은 길)
  //   rev = Acora가 엔진 자체 설정을 바꾼 횟수 (플러그인 켜기·끄기 등, server/plugins.mjs가 올림). 엔진 밖(claude.ai 웹)에서 바꾼 것은 새 세션부터 (감시 없음)
  let rev = 0;
  const touch = () => { rev++; };
  const fingerprint = (engine = null) => crypto.createHash('sha1').update(JSON.stringify([rev, userRules(), activeMcp(), (() => { const h = hooks(); return h.broken ? 'broken' : h; })(),
    skills().filter((s) => s.enabled).map((s) => [s.dir, s.mtime]), linkedSkills(engine).map((l) => [l.from, l.mtime])])).digest('hex').slice(0, 16);
  // 인자 → run\<종류>\<대화>.json. settings만 짧으면 명령줄에 그대로 (점검 G3: mcp = env·headers에 토큰 → 명령줄은 다른 프로세스가 읽음 · system = 지침 길이 제한 없음 → Windows 명령줄 32K 넘음)
  const argOrFile = (kind, convId, text) => {
    if (kind === 'settings' && text.length <= INLINE_MAX) return text;
    const f = path.join(run, kind, safeName(convId, 'conv') + '.json'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f;
  };
  const dropConv = (convId) => { for (const k of ARG_FILES) fs.rmSync(path.join(run, k, safeName(convId, 'conv') + '.json'), { force: true }); }; // 대화를 지우면

  // 대화 세션 하나에 넣을 것 (엔진 중립, 번역기 start opts.caps). 세션을 열 때마다 파일을 다시 읽음
  //   rules = 앱 자체 + 사용자 몫 (경로 표시 {DATA}·{HOME} 그대로, dataDir·home으로 번역기가 바꿈) · hooks = hooks.json 항목 (깨짐 = 없음, 끝점은 닫힌 쪽) · hookToken = 훅 끝점 출입증
  //   mcp = 켜진 사용자 MCP 서버 (enabled·plugin 표시 뺌) · skills(sub) = 켜진 스킬 묶음 폴더 (없으면 null) · argFile(종류, 글) = 긴 인자 → run\<종류>\<대화>.json
  // readOnly(옛 Workflow 전용 대화) = 허용은 읽기 앱 도구만, 사용자 MCP·스킬 없음 (지금과 같음) · engine = 이 대화의 엔진 (그 엔진으로 가리킨 스킬을 묶음에 같이)
  function forSession({ readOnly = false, convId = 'conv', engine = null } = {}) {
    const h = hooks(), r = rules(), ro = READONLY_TOOLS.map(mcpRule);
    return { rules: { ...r, allow: readOnly ? r.allow.filter((x) => ro.includes(x)) : r.allow }, hooks: h.broken ? [] : h, hookToken: token, dataDir, home,
      mcp: readOnly ? {} : Object.fromEntries(Object.entries(activeMcp()).map(([k, { enabled: _e, plugin: _p, ...v }]) => [k, v])),
      skills: readOnly ? null : (sub) => syncSkills(sub, engine), argFile: (kind, text) => argOrFile(kind, convId, text) };
  }

  return { dir, skillsDir, file, read, writeJson, ensure, rules, userRules, setMode, serverOff, setServerOff, fingerprint, touch, mcp, activeMcp, hooks, plugins, skills, links, setLink, syncSkills, useLive, dropConv, forSession, token };
}
const stamp = (kind, o) => ({ schema: SCHEMA[kind] || 1, ...o });
const unstamp = ({ schema: _s, ...o }) => o;
