// 대화가 보이는 화면 (conv.surface, 없으면 agent). 대화 목록은 '같은 화면 것만' 한 규칙 (12-01 C)
//   agent = 기본 agent 앱 · bots = Bots 화면 · automation = Automation 전용 대화 (Automation 화면 오른쪽에서만)
// 따로 둔 까닭: workspace.mjs·apptools.mjs·projects.mjs가 같이 읽음 (서로 불러오는 고리 없이)
export const SURFACES = ['agent', 'bots', 'automation'];
export function surfaceOf(c) { return c?.surface || 'agent'; }
