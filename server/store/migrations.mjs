// 데이터 버전 (docs/specs/storage-engine-v0.md 1절 6): 모든 묶음 파일에 schema 번호. 버전을 올릴 때 옮기는 절차는 여기 한 곳
// 종류(kind): state · agent · artifact · workflow · automations · convs (대화 목록) · message (대화 글 한 줄) · approval · proposal
//   + capabilities\ (P2, server/capabilities.mjs): rules · mcp · hooks · plugins · links
// 올리는 법: SCHEMA[kind]를 올리고 MIGRATIONS[kind][새 번호] = (옛 것) => 새 것 을 더함. 시작 때 repo.load가 차례로 돌리고 바뀐 파일만 다시 씀
export const SCHEMA = { state: 2, agent: 1, artifact: 1, workflow: 1, automations: 1, convs: 1, message: 1, approval: 1, proposal: 1, rules: 1, mcp: 1, hooks: 1, plugins: 1, links: 1 };
export const MIGRATIONS = { // 예: { agent: { 2: (a) => ({ ...a, engine: a.engine || 'claude' }) } }
  state: { 2: ({ appAi, ...s }) => s }, // v3 S5: 앱 AI 줄 없앰 → 앱 AI는 기본 엔진을 따름. 옛 appAi는 지움 (숨은 설정이 남지 않게)
};

// obj.schema가 낮으면 한 단계씩 올림. → { value, changed }. 앱보다 새 버전 파일은 그대로 읽음 (쓰면 schema는 지금 앱 번호)
export function migrate(kind, obj, table = MIGRATIONS, schema = SCHEMA) {
  const want = schema[kind] || 1;
  let v = Number.isInteger(obj?.schema) ? obj.schema : 1, value = obj, changed = false;
  if (v > want) console.error(`[store] ${kind} schema ${v} > 앱 ${want}: 새 버전 앱이 쓴 파일`);
  while (v < want) { v++; const f = table[kind]?.[v]; if (f) value = f(value); changed = true; }
  return { value, changed };
}
