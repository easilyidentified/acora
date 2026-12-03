// 가짜 엔진들이 같이 쓰는 도구 인자 본보기 (tests/fake-claude.mjs · tests/fake-codex.mjs). 같은 시험 글(TOOL:·MCP:·ATODO:)에 같은 인자
export const TOOLS = { Write: { file_path: 'C:/tmp/fake.txt', content: 'x' }, Bash: { command: 'rm -rf build', description: '빌드 폴더 지우기' }, mcp__slack__send: { text: 'hi' },
  AskUserQuestion: { questions: [
    { question: '어떤 모양으로 만들까요?', header: '모양', multiSelect: false, options: [{ label: '표 (권장)', description: '행과 열' }, { label: '카드', description: '칸마다 카드' }] },
    { question: '넣을 항목은?', header: '항목', multiSelect: true, options: [{ label: '날짜', description: '' }, { label: '메모', description: '' }, { label: '금액', description: '' }] }] } };
export const MCP_ARGS = { workflow_draft: { title: '시장 조사', plan: { nodes: [{ id: 'a', kind: 'step', name: '자료 모으기', items: [{ type: 'query', text: '시장 규모 찾기' }] }, { id: 'b', kind: 'step', name: '정리', items: [{ type: 'query', text: '표로 정리' }] }], edges: [{ from: ['a', 'out'], to: ['b', 'in'] }] } }, agent_update: { instructions: '주입된 지침' }, automation_create: { title: '제안 시험', when: { every: 'day', at: '08:00' }, plan: { nodes: [{ id: 's', kind: 'start' }, { id: 'a', kind: 'step', name: '뉴스 모으기', items: [{ type: 'query', text: '오늘 뉴스' }] }, { id: 'b', kind: 'step', name: '요약', items: [{ type: 'query', text: '세 줄 요약' }] }], edges: [{ from: ['s', 'out'], to: ['a', 'in'] }, { from: ['a', 'out'], to: ['b', 'in'] }] } } }; // 11-28 C3: Automation = 언제 + workflow
// 11-29 G: 같은 도구를 다른 인자로 부르는 키 (키 → 도구 이름은 MCP_TOOL). 문자열로 준 plan·when · 틀린 when · 스키마에 없는 칸
MCP_ARGS.automation_create_str = { ...MCP_ARGS.automation_create, title: '문자열 시험', plan: JSON.stringify(MCP_ARGS.automation_create.plan), when: JSON.stringify({ every: 'week', days: [1, 3], at: '09:00' }) };
MCP_ARGS.automation_create_badwhen = { ...MCP_ARGS.automation_create, when: { mode: 'daily', at: '08:00' } };
MCP_ARGS.automation_create_unknown = { name: '옛 인자', flow: { steps: ['a'] } };
export const MCP_TOOL = { automation_create_str: 'automation_create', automation_create_badwhen: 'automation_create', automation_create_unknown: 'automation_create' };
// P2 앱 도구: 질문 카드(ask_user, 내장 AskUserQuestion과 같은 질문) · 할 일(todo_set)
MCP_ARGS.ask_user = { questions: TOOLS.AskUserQuestion.questions };
// v6 U7a·U7h: 양식 질문 · 칸 7개(형식 오류) · 기다릴 분(wait)
MCP_ARGS.ask_form = { form: { title: '조사 조건', fields: [{ key: 'topic', label: '주제', type: 'text' }, { key: 'hyp', label: '가설', type: 'long', value: '| 가설 | 근거 |\n|---|---|' }, { key: 'k', label: '분야', type: 'multi', options: ['AI', '로봇'] }], submit: '보내기' } };
MCP_ARGS.ask_form7 = { form: { fields: Array.from({ length: 7 }, (_, i) => ({ key: 'f' + i, label: '칸' + i })) } };
MCP_ARGS.ask_wait = { questions: TOOLS.AskUserQuestion.questions.slice(0, 1), wait: 1 };
Object.assign(MCP_TOOL, { ask_form: 'ask_user', ask_form7: 'ask_user', ask_wait: 'ask_user' });
export const todoArgs = (st) => ({ todos: [{ content: '자료 찾기', status: st[0], activeForm: '자료 찾는 중' }, { content: '표 만들기', status: st[1] }, { content: '정리하기', status: st[2] }] });
// 12-01 E: 대화에서 아티팩트 저장 → 만든 대화(convId)가 적힘
MCP_ARGS.artifact_save = { title: '대화 아티팩트', html: '<!DOCTYPE html><html><body><h1>대화에서 만든 표</h1></body></html>' };
