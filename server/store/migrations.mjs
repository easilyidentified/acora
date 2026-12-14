// 데이터 버전 (docs/specs/storage-engine-v0.md 1절 6): 모든 묶음 파일에 schema 번호. 버전을 올릴 때 옮기는 절차는 여기 한 곳
// 종류(kind): state · agent · artifact · workflow · automations · convs (대화 목록) · message (대화 글 한 줄) · approval · proposal
//   + capabilities\ (P2, server/capabilities.mjs): rules · mcp · hooks · plugins · links
// 올리는 법: SCHEMA[kind]를 올리고 MIGRATIONS[kind][새 번호] = (옛 것) => 새 것 을 더함. 시작 때 repo.load가 차례로 돌리고 바뀐 파일만 다시 씀
import { cleanWhen } from '../../shared/plan.mjs';
// 시작점들의 언제를 지금 모양으로 (틀린 모양은 그대로 = 쓸 때 checkPlan이 거름)
const whenNew = (plan) => (plan?.nodes ? { ...plan, nodes: plan.nodes.map((n) => { const c = n.kind === 'start' && n.when ? cleanWhen(n.when) : undefined; return c ? { ...n, when: c } : n; }) } : plan);

export const SCHEMA = { state: 4, agent: 3, artifact: 1, workflow: 3, automations: 2, convs: 3, message: 1, approval: 1, proposal: 1, rules: 1, mcp: 1, hooks: 1, plugins: 1, links: 1 };
export const MIGRATIONS = { // 예: { agent: { 2: (a) => ({ ...a, engine: a.engine || 'claude' }) } }
  state: {
    2: ({ appAi, ...s }) => s,
    // v19 B1: 기본 엔진 한 줄(ai) → 엔진 순서(aiOrder). 옛 기본 엔진이 첫 줄, 나머지 엔진은 읽을 때 등록 순서로 뒤에 붙음 (server/engines/engine.mjs fullOrder)
    3: ({ ai, ...s }) => ({ ...s, ...(ai?.engine ? { aiOrder: [ai] } : {}) }),
    4: (s) => s, // v19 B2: HOME 바로 아래 workflows → automations (폴더 일 = repo.load moveOld, 아래 WF_SINCE)
  },
  // v18 2단계: agent 메모리 = Claude Code 방식(목차 MEMORY.md + 주제 파일). agent.json 칸은 그대로, 메모리 파일 옮김은 파일 일이라 repo.load 치우기(memIndex)가 schema 1 agent에 한 번
  agent: { 2: (a) => a, 3: (a) => a }, // 3 = v19 B2: agent 폴더 안 workflows → automations (폴더 일 = repo.load moveOld) // v3 S5: 앱 AI 줄 없앰 → 앱 AI는 기본 엔진을 따름. 옛 appAi는 지움 (숨은 설정이 남지 않게)
  // v16 1단계: 시작점 when 규칙 하나 {every,at} → {rules:[…]}. 언제 없음(null)·틀린 모양은 그대로 둠 (지우지 않음 → 쓸 때 checkPlan이 거름)
  // 12-13 v3: N시간마다 {every:'hours', n, m} → {every:'interval', minutes: n×60, m} (cleanWhen이 바꿔 읽음 → 시작점마다 다시 씀)
  workflow: { 2: (w) => { const s = w.plan?.nodes?.find((n) => n.kind === 'start'), c = s && cleanWhen(s.when); if (c) s.when = c; return w; }, 3: (w) => ({ ...w, plan: whenNew(w.plan) }) },
  // v16 1단계: 실행 기록 lastRun 칸 → runs (최근 것이 앞)
  // W2 (docs/specs/workflow-control-v0.md): 대화의 AI 알림 = 대기열 하나 notices[]. 옛 bgLost(끊긴 뒤 작업) → 그 안 한 종류
  convs: { 2: (f) => ({ ...f, convs: (f.convs || []).map((c) => { if (!('bgLost' in c)) return c; const { bgLost, ...x } = c; return { ...x, notices: [...(x.notices || []), ...(bgLost?.length ? [{ kind: 'bg', tasks: bgLost }] : [])] }; }) }), 3: (f) => ({ ...f, convs: (f.convs || []).map((c) => (Array.isArray(c.plans) ? { ...c, plans: c.plans.map(whenNew) } : c)) }) }, // 3 = 12-13 v3 언제 새 모양 (대화 속 workflow)
  automations: { 2: (f) => ({ ...f, items: (f.items || []).map((a) => { if (!('lastRun' in a)) return a; const { lastRun, ...x } = a; return { ...x, runs: x.runs || (lastRun ? [lastRun] : []) }; }) }) },
};

// obj.schema가 낮으면 한 단계씩 올림. → { value, changed }. 앱보다 새 버전 파일은 그대로 읽음 (쓰면 schema는 지금 앱 번호)
export function migrate(kind, obj, table = MIGRATIONS, schema = SCHEMA) {
  const want = schema[kind] || 1;
  let v = Number.isInteger(obj?.schema) ? obj.schema : 1, value = obj, changed = false;
  if (v > want) console.error(`[store] ${kind} schema ${v} > 앱 ${want}: 새 버전 앱이 쓴 파일`);
  while (v < want) { v++; const f = table[kind]?.[v]; if (f) value = f(value); changed = true; }
  return { value, changed };
}

// v19 B2: Automation workflow 폴더 이름 = 그 묶음의 데이터 버전이 정함 (agent 폴더 = agent.json · HOME 바로 아래 = state.json). 이 번호부터 automations, 그 전 = workflows
//   옮기기(이름 바꾸기)에 실패한 묶음은 옛 번호로 남아 옛 이름을 계속 쓰고 다음 시작 때 다시 (두 이름을 다 찾아보지 않음)
export const WF_SINCE = { agent: 3, state: 4 };
export const wfFolder = (old) => (old ? 'workflows' : 'automations');
