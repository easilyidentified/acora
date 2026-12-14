// Codex 번역기 (공통 약속 = server/engines/engine.mjs). 연결 = `codex app-server` 줄 단위 JSON (bin.mjs · session.mjs) · 1겹 = 스레드 설정(권한 프로필·MCP·스킬, config.mjs) · 2겹 = 승인 요청 (규칙이 정한 것은 번역기가 답하고 나머지는 승인 카드)
// 계획·근거·진짜 Codex로만 확인되는 것: docs/specs/engine-neutral-build-v1.md C1
// 1겹/2겹: 모드·폴더 통째 금지·MCP 도구 허용/금지 = 1겹 (Codex가 스스로 지킴) · 명령 패턴·파일 패턴 = 2겹 (승인 요청 때만) · 훅(hooks.json) = 통로 없음
import { codexBin, installed } from './bin.mjs';
import { startSession } from './session.mjs';
import { createCodexInfo } from './info.mjs';
import { complete } from './complete.mjs';
import { createCodexInventory } from './inventory.mjs';
import { t } from '../../../shared/i18n/index.mjs';

let ctx = { port: () => 0, dataDir: null, caps: null };
const info = createCodexInfo({ dataDir: () => ctx.dataDir });
const inv = createCodexInventory({ dataDir: () => ctx.dataDir });

export const codexEngine = {
  id: 'codex', label: 'Codex (GPT)', short: 'Codex', get bin() { return codexBin(); },
  color: { text: '#3FC59D', dot: '#10A37F' }, // 시그니처 색 (시안 wf-node-v1: 칩 글자 · 메뉴 점)
  historyMax: 80000, // 넘겨받는 기록 글자 수 (맥락 27만 토큰의 절반쯤: 한글 1자 ≈ 1~2토큰으로 어림, 추정)
  // Plugins: 이 엔진에 있는 것 · 켜고 끄기(config.toml 한 줄) · 마켓 목록 (inventory.mjs). 계정 소유 항목을 관리하는 곳(account)은 없음 (계정 커넥터 목록을 주는 명령이 없음)
  mcpManage: { url: 'https://developers.openai.com/codex/mcp', get title() { return t('codexEngine.mcpManageTitle'); } },
  inventory: (o) => inv.inventory(o),
  setEnabled: (kind, id, on) => inv.setEnabled(kind, id, on),
  catalog: (o) => inv.catalog(o),
  noteMcpStatus: (servers) => inv.noteMcpStatus(servers),
  setup(c) { ctx = { ...ctx, ...c }; },
  start: (opts) => startSession(opts, ctx),
  models: () => info.models(),
  info: (fresh) => info.get(fresh),
  get fastModel() { return info.fastModel(); },
  installed,
  status: async () => ({ installed: installed(), ...(installed() ? await info.status() : {}) }),
  capabilities: () => ({ rules: ['mode', 'path', 'mcp'], ask: true, hooks: [], mcp: true, skills: true, live: ['model', 'effort', 'mode'], parallelSubagents: false, memory: false, side: false }), // side: app-server에 곁 질문 요청 없음 (openai/codex main common.rs 요청 목록, 12-01 G5)
  complete,
};
