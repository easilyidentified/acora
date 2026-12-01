// Codex 번역기: 공통 약속 start(opts) → thread/start·thread/resume·turn/start 칸 (순수 함수, 시험 engine_codex 골든)
// 근거 (refs/codex @7caec30, refs/orca): thread 칸 app-server-protocol/src/protocol/v2/thread.rs:64-160 · 권한 프로필 config/src/permissions_toml.rs:112-120 · MCP 칸 config/src/mcp_types.rs:397-472
//   Orca 모드 표 shared/agent-launch/permissions/codex-permission-policy.ts:21-45 · 앱 도구 = thread config mcp_servers.* (main/bots/bot-tools-codex.ts:25-47)
// 1겹 (Codex가 스스로 지킴): 모드 → 승인 정책 + 권한 프로필 · 폴더 통째 금지(Write·Edit(<폴더>/**)) → 프로필 filesystem deny · MCP 도구 허용·금지 → mcp_servers.<이름>.tools·disabled_tools
// 2겹 (승인 요청이 왔을 때 번역기가 규칙대로 답함, session.mjs): 명령 패턴·파일 패턴 허용·금지. 승인 없이 격리 안에서 도는 명령에는 닿지 않음 (limit)
// 사용자 설정(~/.codex/config.toml)에 쓰지 않음: 모두 스레드 설정(config)으로
import path from 'node:path';
import os from 'node:os';
import { resolveMode } from '../engine.mjs';
import { ACORA_MCP } from '../../capabilities.mjs';
import { MCP_HTTP_PATH, MCP_HTTP_HEADER } from '../mcp.mjs';

export const SKILLS_SUB = 'skills'; // 스킬 묶음 안 배치 (skills/extraRoots/set에 넘기는 폴더)
export const PROFILE = { ro: 'acora_ro', ws: 'acora_ws' }; // 권한 프로필 id (읽기 전용 · 작업 폴더 쓰기). 둘 다 데이터 폴더 금지를 가짐
// Acora 모드 → Codex. acceptEdits = 가장 가까운 좁은 쪽 (작업 폴더 안 편집은 묻지 않고, 밖·명령은 물음. Codex에 '편집만 허용' 모드는 없음)
//   plan = 읽기 전용 + 협업 모드 plan (turn/start collaborationMode). 모르는 값 = manual (넓히지 않음)
export const MODE_TABLE = Object.freeze({
  manual: { approvalPolicy: 'on-request', approvalsReviewer: 'user', profile: PROFILE.ro },
  auto: { approvalPolicy: 'on-request', approvalsReviewer: 'auto_review', profile: PROFILE.ws },
  acceptEdits: { approvalPolicy: 'on-request', approvalsReviewer: 'user', profile: PROFILE.ws },
  plan: { approvalPolicy: 'on-request', approvalsReviewer: 'user', profile: PROFILE.ro, plan: true },
});
// Acora 'claude'(= 엔진 기본) → null (권한 칸을 안 넘김). 그 밖 = 표 (없는 값은 manual)
export const permOf = (mode) => { const m = resolveMode(mode); return m ? MODE_TABLE[m] || MODE_TABLE.manual : null; };
const permFields = (p) => (p ? { approvalPolicy: p.approvalPolicy, approvalsReviewer: p.approvalsReviewer, permissions: p.profile } : {});

// ---------- 규칙 (Claude 규칙 문법 = 중립 원본, server/capabilities.mjs) ----------
const FILE_TOOLS = ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'], CMD_TOOLS = ['Bash', 'PowerShell'];
const norm = (p) => String(p).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
const esc = (s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
// 규칙 속 경로 → 절대 경로 ({DATA}·{HOME}·~·//c/x·C:\x). 절대가 아니면 null
function absOf(pat, x) {
  let p = String(pat).replaceAll('{DATA}', x.dataDir || '{DATA}').replaceAll('{HOME}', x.home || '{HOME}');
  if (p === '~' || p.startsWith('~/')) p = os.homedir() + p.slice(1);
  const m = p.match(/^\/\/([A-Za-z])\/(.*)$/); if (m) p = `${m[1]}:/${m[2]}`;
  return /^[A-Za-z]:[\\/]/.test(p) ? p : null;
}
// 경로 패턴 → 정규식 (** = 아무 깊이, * = 한 칸). 상대 패턴은 작업 폴더 기준
function pathRe(pat, x) {
  const abs = absOf(pat, x), src = norm(abs || (/^\*\*/.test(pat) ? pat : `${x.cwd || ''}/${String(pat).replace(/^\.?\//, '')}`));
  const one = (s) => s.split('*').map(esc).join('[^/]*');
  return new RegExp('^' + src.split('**').map(one).join('.*').replace(/\.\*\//g, '(?:.*/)?').replace(/\/\.\*$/, '(?:/.*)?') + '$');
}
// 명령 패턴: 'npm test:*' = 그 말로 시작 · * = 아무 글자
const cmdRe = (pat, flags) => new RegExp('^' + (pat.endsWith(':*') ? esc(pat.slice(0, -2)) + '(?:\\s[\\s\\S]*)?' : pat.split('*').map(esc).join('[\\s\\S]*')) + '$', flags);
const COMPOUND = /[;&|<>`\n]|\$\(/; // 이어 붙인 명령은 허용 규칙으로 통과시키지 않음 (좁은 쪽)

// rules = {allow, ask, deny} → { fsDeny[절대 폴더], mcp(서버) → {approve[], disabled[], all}, judge(tool, input) → 'deny'|'ask'|'allow'|null, soft[1겹으로 못 옮긴 금지 규칙] }
//   judge 입력: 명령 {command} · 파일 {paths[]} · MCP = 도구 이름만. 순서 deny > ask > allow (Claude와 같음)
export function translateRules(rules, x) {
  const P = { allow: [], ask: [], deny: [] };
  for (const k of Object.keys(P)) for (const r of rules?.[k] || []) { const m = String(r).match(/^([A-Za-z][\w-]*)(?:\(([\s\S]*)\))?$/); if (m) P[k].push({ tool: m[1], pat: m[2] ?? null, src: String(r) }); }
  const dirOf = (r) => { const pat = String(r.pat ?? '').replace(/\\/g, '/'); if (!FILE_TOOLS.includes(r.tool) || !pat.endsWith('/**')) return null; const a = absOf(pat.slice(0, -3), x); return a && !a.includes('*') ? path.resolve(a) : null; };
  const fsDeny = [...new Set(P.deny.map(dirOf).filter(Boolean))];
  const mcpOf = (r) => { const m = r.tool.match(/^mcp__(.+?)(?:__(.+))?$/); return m ? { server: m[1], tool: m[2] && m[2] !== '*' ? m[2] : null } : null; };
  const mcp = (server) => {
    const pick = (k) => P[k].map(mcpOf).filter((m) => m && m.server === server);
    const a = pick('allow'), d = pick('deny'), q = pick('ask');
    return { approve: [...new Set(a.map((m) => m.tool).filter((t) => t && !q.some((m) => !m.tool || m.tool === t)))], disabled: [...new Set(d.map((m) => m.tool).filter(Boolean))],
      all: d.some((m) => !m.tool) ? 'deny' : a.some((m) => !m.tool) && !q.length ? 'approve' : null };
  };
  const hit = (r, k, tool, input) => {
    if (CMD_TOOLS.includes(tool)) { // 명령: Bash·PowerShell 규칙을 같은 셸 명령 규칙으로 봄
      if (!CMD_TOOLS.includes(r.tool)) return false;
      const c = String(input?.command || '');
      if (k === 'allow' && COMPOUND.test(c)) return false;
      return r.pat === null || cmdRe(r.pat, k === 'allow' ? '' : 'i').test(c);
    }
    if (FILE_TOOLS.includes(tool)) {
      if (!FILE_TOOLS.includes(r.tool)) return false;
      const ps = (input?.paths || []).map(norm), re = r.pat === null ? null : pathRe(r.pat, x);
      return ps.length ? ps[k === 'allow' ? 'every' : 'some']((p) => !re || re.test(p)) : r.pat === null;
    }
    const m = mcpOf(r), t = mcpOf({ tool: String(tool || '') });
    return !!m && !!t && m.server === t.server && (!m.tool || m.tool === t.tool);
  };
  const judge = (tool, input) => ['deny', 'ask', 'allow'].find((k) => P[k].some((r) => hit(r, k, tool, input))) || null;
  const soft = P.deny.filter((r) => !dirOf(r) && !mcpOf(r)).map((r) => r.src);
  return { fsDeny, mcp, judge, soft };
}

// ---------- 스레드·턴 칸 ----------
// caps.mcp 서버 하나 → mcp_servers.<이름> 칸
const serverConf = (s) => (s.url ? { url: s.url, ...(s.headers ? { http_headers: s.headers } : {}) } : { command: s.command, ...(s.args ? { args: s.args } : {}), ...(s.env ? { env: s.env } : {}), ...(s.cwd ? { cwd: s.cwd } : {}) });
// o = 공통 약속 start opts · x = { port, mcpToken(앱 도구 http 출입증), skillsRoot }
// → { start, resume(threadId), turn(now), perm, rules, skillRoots }  now = {mode?, model?, effort?, threadModel?, wasPlan?} (도는 중 바뀐 값만)
export function buildThread(o, x = {}) {
  const c = o.caps, rules = translateRules(c.rules, { dataDir: c.dataDir, home: c.home, cwd: o.cwd });
  const files = Object.fromEntries([...rules.fsDeny.map((p) => [p, 'deny']), ...(x.skillsRoot ? [[x.skillsRoot, 'read']] : [])]); // 스킬 묶음은 데이터 폴더 안 → 읽기만 다시 엶
  const config = { [`permissions.${PROFILE.ro}`]: { extends: ':read-only', filesystem: files }, [`permissions.${PROFILE.ws}`]: { extends: ':workspace', filesystem: files } };
  const servers = { ...c.mcp, ...(o.appTools ? { [ACORA_MCP]: { url: `http://127.0.0.1:${x.port}${MCP_HTTP_PATH}`, headers: { [MCP_HTTP_HEADER]: x.mcpToken } } } : {}) }; // 앱 도구 자리(acora)는 사용자 서버가 못 씀 (capabilities validMcpName)
  for (const [name, s] of Object.entries(servers)) {
    const r = rules.mcp(name); if (r.all === 'deny') continue;
    const conf = { ...serverConf(s), default_tools_approval_mode: r.all === 'approve' ? 'approve' : 'prompt', // 허용 규칙에 없는 도구 = 물음 (Mode의 승인 검토자가 판단)
      ...(r.approve.length ? { tools: Object.fromEntries(r.approve.map((t) => [t, { approval_mode: 'approve' }])) } : {}), ...(r.disabled.length ? { disabled_tools: r.disabled } : {}) };
    for (const [k, v] of Object.entries(conf)) config[`mcp_servers.${name}.${k}`] = v;
  }
  const perm = permOf(o.mode), base = { cwd: o.cwd, ...permFields(perm), config };
  const turn = (now = {}) => {
    const p = now.mode === undefined ? null : permOf(now.mode), plan = !!(now.mode === undefined ? perm : p)?.plan;
    return { ...(now.model ? { model: now.model } : {}), ...(now.effort ? { effort: now.effort } : {}), ...permFields(p),
      ...(plan || now.wasPlan ? { collaborationMode: { mode: plan ? 'plan' : 'default', settings: { model: now.model || now.threadModel || '', reasoning_effort: now.effort || null, developer_instructions: null } } } : {}) };
  };
  return { perm, rules, turn,
    start: { ...base, ...(o.model ? { model: o.model } : {}), developerInstructions: o.system || '', threadSource: 'user' }, // system = 개발자 지시로 덧붙임 (baseInstructions는 기본 지시를 교체하므로 안 씀)
    resume: (threadId) => ({ threadId, excludeTurns: true, ...base, ...(o.model ? { model: o.model } : {}) }), // 권한 칸은 이어 갈 때도 다시 넘김 (저장된 정책을 따르지 않게). 지시는 처음 것이 유지됨
    skillRoots: x.skillsRoot ? [path.join(x.skillsRoot, SKILLS_SUB)] : [] };
}

// 데이터 폴더 보호 확인 (thread/start·resume 응답). 못 지키면 한 줄 이유 (= 시작 안 함), 지키면 ''
//   프로필을 넘긴 모드: 응답 activePermissionProfile.id가 우리 프로필이어야 함 (thread.rs:225-230). 아니면 프로필이 안 먹은 것
//   엔진 기본(권한 칸 안 넘김): 응답 sandbox가 전체 쓰기면 못 지킴 · 작업 폴더 쓰기면 데이터 폴더가 쓰기 폴더 안에 없어야 함
export function protectionProblem(resp, { perm, dataDir, cwd }) {
  if (perm) return resp?.activePermissionProfile?.id === perm.profile ? '' : '데이터 폴더 보호(권한 프로필)를 적용하지 못해 시작하지 않았어요.';
  const sb = resp?.sandbox, inside = (root) => { const r = norm(root || ''), d = norm(dataDir || ''); return !!r && !!d && (d === r || d.startsWith(r + '/')); };
  if (!sb || (sb.type !== 'readOnly' && sb.type !== 'workspaceWrite')) return '엔진 기본 설정이 모든 폴더 쓰기를 허용해 데이터 폴더를 지킬 수 없어요. Mode를 바꿔 주세요.';
  if (sb.type === 'workspaceWrite' && [resp.cwd || cwd, ...(sb.writableRoots || []), ...(sb.excludeTmpdirEnvVar ? [] : [os.tmpdir()])].some(inside)) return '엔진 기본 설정의 쓰기 폴더 안에 데이터 폴더가 있어 지킬 수 없어요. Mode를 바꿔 주세요.';
  return '';
}
