// Claude Code 번역기 (공통 약속 = server/engines/engine.mjs). 연결 = stream-json (session.mjs) · 1겹 = --settings·--mcp-config·--add-dir (args.mjs) · 2겹 = can_use_tool + http 훅 (아래 hookRoute)
// 1겹/2겹 표 (docs/specs/engine-capabilities-p0.md 1·2·6절): 규칙 종류는 전부 1겹 (모드·allow/ask/deny·경로·명령·MCP·도메인). 훅(hooks.json)은 2겹 = http 훅 → /hook/claude
import crypto from 'node:crypto';
import { CLAUDE_BIN, installed } from './bin.mjs';
import { startSession, createToolHosts, toolArgv } from './session.mjs';
import { createClaudeInfo } from './info.mjs';
import { complete } from './complete.mjs';
import { createClaudeInventory, splitMcp } from './inventory.mjs';
import { HOOK_PATH, HOOK_HEADER, hookAnswer, CLAUDE_OPTIONS, mcpRule } from './args.mjs';
import { hookDecision } from '../../capabilities.mjs';
import { t } from '../../../shared/i18n/index.mjs';

let ctx = { port: () => 0, dataDir: null, caps: null };
const info = createClaudeInfo({ dataDir: () => ctx.dataDir });
const inv = createClaudeInventory({ dataDir: () => ctx.dataDir, engineOpts: async () => (await ctx.engineOpts?.('claude')) || {} });
// 커넥터 도구 바로 부르기 (v15 3단계, session.mjs createToolHosts). 표시 이름 → 서버 이름 = inventory와 같은 표(splitMcp connectors[].name ↔ server), 추정 매칭 없음
//   host:<이름> (12-07, Claude 선언과 같음) = 이 기기의 MCP 서버 그 이름 그대로 (같은 표의 mcp[].server: Acora에 더한 것 · Claude Code 설정의 것)
const toolHosts = createToolHosts({ serverOf: (servers, name) => { const t = splitMcp(servers); return name.startsWith('host:') ? t.mcp.find((m) => m.server === name.slice(5))?.server : t.connectors.find((c) => c.name === name)?.server; } });

// 훅 끝점: Claude Code가 http 훅으로 부름 (출입증 머리 = caps.token). 판정만 하고 아무것도 바꾸지 않음
//   닫힌 쪽으로 실패: hooks.json이 깨졌거나 판정 중 오류면 deny (훅이 등록된 대화에서 규칙을 못 읽은 채 통과시키지 않음)
//   limit: Acora 서버가 아예 응답하지 않으면 Claude http 훅은 비차단 (Claude 쪽 동작). 꼭 막을 것은 rules.json deny에 (1겹, 엔진이 스스로 지킴)
async function hookRoute(req, res, url, { readJsonBody, sendJson }) {
  if (url.pathname !== HOOK_PATH || !ctx.caps) return false;
  const got = Buffer.from(String(req.headers[HOOK_HEADER] || '')), want = Buffer.from(ctx.caps.token);
  if (req.method !== 'POST' || got.length !== want.length || !crypto.timingSafeEqual(got, want)) { sendJson(res, 403, { ok: false, error: 'BAD_HOOK_TOKEN' }); return true; }
  let ans;
  try {
    const ev = await readJsonBody(req, 256 * 1024), h = ctx.caps.hooks();
    ans = h.broken ? hookAnswer({ event: ev?.hook_event_name || 'PreToolUse', decision: 'deny', reason: 'Acora 훅 규칙(hooks.json)을 읽지 못해 막음' })
      : hookAnswer(hookDecision(h, { event: ev?.hook_event_name, tool: ev?.tool_name, input: ev?.tool_input }));
  } catch (e) { ans = hookAnswer({ event: 'PreToolUse', decision: 'deny', reason: `Acora 훅 판정 오류로 막음: ${String(e.message || e).slice(0, 100)}` }); }
  sendJson(res, 200, ans);
  return true;
}

export const claudeEngine = {
  id: 'claude', label: 'Claude Code', short: 'Claude', bin: CLAUDE_BIN,
  color: { text: '#EE9A7D', dot: '#D97757' }, // 시그니처 색 (시안 wf-node-v1: 칩 글자 · 메뉴 점)
  historyMax: 60000, // 넘겨받는 기록 글자 수 (맥락 20만 토큰의 절반쯤: 한글 1자 ≈ 1~2토큰으로 어림, 추정)
  account: { label: 'claude.ai', url: 'https://claude.ai/settings/connectors' }, // 계정 소유(계정 커넥터·계정에서 온 플러그인·스킬)를 관리하는 곳
  mcpManage: { url: 'https://code.claude.com/docs/en/mcp', get title() { return t('claudeEngine.mcpManageTitle'); } }, // 내 MCP·플러그인 MCP는 앱 화면이 없음 → 안내 문서
  inventory: (o) => inv.inventory(o),
  setEnabled: (kind, id, on) => inv.setEnabled(kind, id, on),
  catalog: (o) => inv.catalog(o),
  noteMcpStatus: (servers) => inv.noteMcpStatus(servers),
  mcpRule, // 서버 이름 → 그 서버 통째 권한 규칙 (커넥터 끄기, v19 U2)
  options: CLAUDE_OPTIONS, // 켜기 칸 (12-02 R9): 설정 'AI 엔진' Claude 줄 스위치 → args.mjs optionArgs
  setup(c) { ctx = { ...ctx, ...c }; },
  start: (opts) => startSession(opts, ctx),
  callTool: ({ agentOpts: o, server, tool, input, denied }) => toolHosts.call({ key: o.agentId, argv: toolArgv(o), cwd: o.cwd, server, tool, input, denied }),
  quit: () => toolHosts.closeAll(),
  models: () => info.models(),
  info: (fresh) => info.get(fresh),
  fastModel: 'haiku',
  installed,
  status: async () => ({ installed: installed(), ...(installed() ? await info.status() : {}) }),
  capabilities: () => ({ rules: ['mode', 'allow', 'ask', 'deny', 'path', 'command', 'mcp', 'domain'], ask: true, hooks: ['PreToolUse'], mcp: true, skills: true, live: ['model', 'effort', 'mode'], parallelSubagents: true, memory: true, side: true }),
  // 지시문 속 엔진 낱말 (engine.mjs PHRASES): Claude Code 도구 이름 (Z2b 전 공통 지시문에 있던 글 그대로)
  phrases: { self: 'Claude', webTools: '웹 검색(WebSearch)·웹 페이지 읽기(WebFetch)', cmdNote: '명령 도구(Bash·PowerShell)를 부를 때 description은 주인이 화면에서 읽는 쉬운 한국어 한 줄로 쓴다 (무엇을 하려는지, 명령어 그대로 쓰지 않음).',
    builtins: 'AskUserQuestion·TodoWrite 대신 이 둘을 쓴다.', subagent: '서브 agent(Agent 도구)', background: '백그라운드(run_in_background)', readFile: 'Read로 읽음' },
  complete,
  async route(req, res, url, h) { return hookRoute(req, res, url, h); },
};
