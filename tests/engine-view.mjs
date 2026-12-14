// 엔진이 받은 것을 읽는 공통 창 (R4): 가짜 엔진의 기록을 그 엔진의 번역으로 되읽어 같은 모양(세션)으로 줌 → api 시험이 엔진을 바꿔도 같은 뜻을 봄
//   Claude = 실행 인자 (--permission-mode · --settings · --mcp-config · --add-dir …, 번역 = server/engines/claude/args.mjs)
//   Codex  = thread/start·resume · skills/extraRoots/set · turn/start 칸 (번역 = server/engines/codex/config.mjs MODE_TABLE·PROFILE)
// 엔진 고르기: ENGINES=claude(기본) | codex | claude,codex (tests/seed.mjs fakeEngineEnv). 시험 대화의 엔진 = 준비된 첫 엔진 (등록 순서 Claude → Codex, fakeEngineEnv가 준비됨도 넘김)
// 세션 = { engine, resumed, mode(Acora 모드 | null = 엔진 기본), model, effort, system(지시문), mcp{이름 → {url|command, headers}}, appTools(앱 도구 서버가 있음),
//          servers{이름 → 그 엔진 형식 그대로}, skillDirs[스킬 폴더들의 부모], protects(폴더) 쓰기 금지가 엔진 설정에 있음, allows(도구)·blocks(도구) = 규칙이 1겹으로 번역된 것 (MCP 도구 이름 mcp__서버__도구), raw }
// live() = 도는 세션에 반영된 바꾸기 ['plan', 'effort:high', 'model:x' …]. Claude = 바로 (제어 요청) · Codex = 다음 턴 칸 (onTurn = true → 시험이 한 턴 더 보내고 봄)
import fs from 'node:fs';
import path from 'node:path';
import { MODE_TABLE, PROFILE } from '../server/engines/codex/config.mjs';
import { rulePath } from '../server/capabilities.mjs';
import { claudeEngine } from '../server/engines/claude/index.mjs';
import { codexEngine } from '../server/engines/codex/index.mjs';

export const ENGINES = (process.env.ENGINES || 'claude').split(',').map((s) => s.trim()).filter(Boolean);
export const ENGINE = ['claude', 'codex'].find((e) => ENGINES.includes(e)) || 'claude';
const ADAPTER = { claude: claudeEngine, codex: codexEngine };
export const CAPS = ADAPTER[ENGINE].capabilities(); // 그 엔진이 스스로 밝힌 것 (parallelSubagents · hooks …)

const lines = (f) => { try { return fs.readFileSync(f, 'utf8').trim().split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
const norm = (p) => path.resolve(String(p)).toLowerCase();
const mcpTool = (name) => { const m = String(name).match(/^mcp__(.+?)__(.+)$/); return m ? { server: m[1], tool: m[2] } : null; };

// ---------- Claude ----------
const argOf = (a, k) => (a.includes(k) ? a[a.indexOf(k) + 1] : null);
const jsonArg = (a, k) => { const v = argOf(a, k); if (!v) return {}; try { return JSON.parse(v); } catch {} try { return JSON.parse(fs.readFileSync(v, 'utf8')); } catch { return {}; } };
function claudeSession(a) {
  const perms = jsonArg(a, '--settings').permissions || {}, servers = jsonArg(a, '--mcp-config').mcpServers || {};
  const roots = a.flatMap((x, i) => (x === '--add-dir' ? [a[i + 1]] : []));
  const dirRule = (dir) => `${rulePath(dir)}/**`.toLowerCase(); // 규칙 경로 표기 원본 (Windows //c/x · Mac //var/x, 전에는 Mac에서 ///var/x로 어긋남)
  return { engine: 'claude', resumed: a.includes('--resume'), mode: argOf(a, '--permission-mode'), model: argOf(a, '--model'), effort: argOf(a, '--effort'), system: (() => { const f = argOf(a, '--append-system-prompt-file'); try { return f ? fs.readFileSync(f, 'utf8') : ''; } catch { return ''; } })(),
    mcp: Object.fromEntries(Object.entries(servers).map(([n, s]) => [n, { ...(s.url ? { url: s.url } : {}), ...(s.command ? { command: s.command } : {}), headers: s.headers || {} }])),
    appTools: servers.acora?.type === 'sdk', servers,
    skillDirs: roots.map((r) => path.join(r, '.claude', 'skills')).filter((d) => fs.existsSync(d)),
    protects: (dir) => ['Write', 'Edit'].every((t) => (perms.deny || []).some((r) => r.toLowerCase() === `${t.toLowerCase()}(${dirRule(dir)})`)),
    allows: (tool) => (perms.allow || []).includes(tool), blocks: (tool) => (perms.deny || []).includes(tool), rules: perms, raw: a };
}

// ---------- Codex ----------
function codexSession(ls) {
  const open = ls.filter((l) => l.method === 'thread/start' || l.method === 'thread/resume').at(-1), p = open.params, cfg = p.config || {}, turns = ls.filter((l) => l.method === 'turn/start').map((l) => l.params);
  const fit = Object.entries(MODE_TABLE).filter(([, t]) => t.approvalPolicy === p.approvalPolicy && t.profile === p.permissions && (t.approvalsReviewer === p.approvalsReviewer || (t.approvalsReviewer === 'auto_review' && ls.some((l) => l.method === 'thread/start' && l.params.approvalsReviewer === 'auto_review'))));
  const plan = turns[0]?.collaborationMode?.mode === 'plan';
  const servers = {};
  for (const [k, v] of Object.entries(cfg)) { const m = k.match(/^mcp_servers\.([^.]+)\.(.+)$/); if (m) (servers[m[1]] ||= {})[m[2]] = v; }
  const fsOf = (id) => Object.fromEntries(Object.entries(cfg[`permissions.${id}`]?.filesystem || {}).map(([d, v]) => [norm(d), v]));
  return { engine: 'codex', resumed: open.method === 'thread/resume', mode: p.approvalPolicy ? (fit.find(([, t]) => !!t.plan === plan) || fit[0] || ['?'])[0] : null, model: p.model || null, effort: turns[0]?.effort || null, system: p.developerInstructions || '',
    mcp: Object.fromEntries(Object.entries(servers).map(([n, s]) => [n, { ...(s.url ? { url: s.url } : {}), ...(s.command ? { command: s.command } : {}), headers: s.http_headers || {} }])),
    appTools: /\/mcp\/acora$/.test(servers.acora?.url || ''), servers,
    skillDirs: ls.filter((l) => l.method === 'skills/extraRoots/set').flatMap((l) => l.params.extraRoots || []),
    protects: (dir) => Object.values(PROFILE).every((id) => fsOf(id)[norm(dir)] === 'deny'),
    allows: (tool) => { const t = mcpTool(tool), s = t && servers[t.server]; return !!s && (s.default_tools_approval_mode === 'approve' || s.tools?.[t.tool]?.approval_mode === 'approve'); },
    blocks: (tool) => { const t = mcpTool(tool); return !!t && (!servers[t.server] || (servers[t.server].disabled_tools || []).includes(t.tool)); }, rules: cfg, raw: p, turns };
}
// 턴 칸 → 반영된 바꾸기 (첫 턴은 세션 시작 값이라 뺌)
const turnChanges = (t) => {
  const fit = Object.entries(MODE_TABLE).filter(([, v]) => v.approvalPolicy === t.approvalPolicy && v.profile === t.permissions && v.approvalsReviewer === t.approvalsReviewer), plan = t.collaborationMode?.mode === 'plan';
  return [...(t.approvalPolicy ? [(fit.find(([, v]) => !!v.plan === plan) || fit[0] || ['?'])[0]] : []), ...(t.model ? [`model:${t.model}`] : []), ...(t.effort ? [`effort:${t.effort}`] : [])];
};

// file = 기록 파일 자리 (Claude = file · Codex = file + '.codex'). env = 시험 서버 환경에 더할 것 · engine = 읽을 엔진 (기본 = 시험 대화의 엔진. 둘 다 설치했을 때 다른 엔진 대화를 보려면 따로 하나 더)
export function engineView(file, engine = ENGINE) {
  const codexLog = file + '.codex';
  const codexProcs = () => { const by = new Map(); for (const l of lines(codexLog)) { if (!by.has(l.pid)) by.set(l.pid, []); by.get(l.pid).push(l); } return [...by.values()].filter((ls) => ls.some((l) => l.method === 'thread/start' || l.method === 'thread/resume')); };
  const sessions = engine === 'codex' ? () => codexProcs().map(codexSession) : () => lines(file).filter((a) => a.includes('--permission-prompt-tool')).map(claudeSession);
  const live = engine === 'codex' ? () => codexProcs().flatMap((ls) => ls.filter((l) => l.method === 'turn/start').slice(1).flatMap((l) => turnChanges(l.params)))
    : () => lines(file + '.mode').map((l) => l.mode);
  return { engine, caps: ADAPTER[engine].capabilities(), onTurn: engine === 'codex', env: { FAKE_CLAUDE_LOG: file, FAKE_CODEX_LOG: codexLog }, sessions, live, count: () => sessions().length, last: () => sessions().at(-1) || null };
}
