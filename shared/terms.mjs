// Acora 용어 원본 (11-28 S1 · P1, docs/specs/workflow-quote-v0.md 구조 3)
// AI가 보는 글(도구 이름·설명·안내·app_help)은 이 정의를 그대로 쓴다. 정의는 "이것이다"로, 서로의 관계로 (무엇이 아닌지가 아니라)
// 11-28 P1: workflow와 Automation은 뿌리가 같다 — 대상 하나(workflow) + 돌리는 방식 둘(지금 한 번 / 정해진 때 = Automation)
// 화면 글자를 바꾸면 여기도 같이 바꾸고, tests/terms_check.mjs가 옛 이름이 AI 쪽에 남았는지 잡는다

export const TERMS_DEF = {
  workflow: '단계·갈래·병렬로 짠 일의 흐름. 주인이 입력칸 캔버스에 놓고 보내면 Acora가 단계를 하나씩 AI에게 맡겨 한 번 실행한다',
  workflow_resume: '이 대화에서 멈춘 workflow를 멈춘 단계부터 다시 돌린다. 그 뒤 단계도 Acora가 하나씩 이어 보낸다',
  workflow_start: '이 대화에서 workflow 하나를 처음부터 한 번 실행한다 (주인이 [실행]을 누른 것과 같음). 단계는 Acora가 하나씩 이어 보낸다',
  ask_user: '주인에게 질문 카드로 묻고 답을 받는다 (답이 올 때까지 기다림): 객관식 질문 또는 양식 하나(긴 글·표 칸도 됨). 결과를 가르는 선택이나 일을 이어 가는 데 주인만 아는 값만 묻는다',
  todo_set: '이 대화의 할 일 목록을 화면 위 bar에 보여 주고 진행 상태(pending·in_progress·completed)를 고친다. 부를 때마다 목록 전체를 다시 낸다',
  automation: "시작점에 '언제'(매일·매주·N시간마다)가 걸린 workflow. 그때마다 자기 전용 대화에 그 workflow를 그대로(확인 멈춤까지) 보내 채팅과 같은 방식으로 돈다([지금 실행]도 됨). 같은 일을 같은 방식으로 되풀이하게 굳힌 것이고, agent 페이지의 Automation 칸에 저장된다",
};
export const TERMS = [
  { key: 'workflow', name: 'workflow', def: TERMS_DEF.workflow },
  { key: 'automation', name: 'Automation', def: TERMS_DEF.automation },
  { key: 'agent', name: 'agent', def: '지침(항상 지킬 것)·메모리(대화에서 기억한 것)·작업 폴더를 가진 AI. 주인이 업무별로 여러 개 둔다' },
  { key: 'workfolder', name: tAi('term.workfolder'), def: 'agent가 일하는 PC 폴더(지금 작업 디렉터리). 주인도 agent 페이지에서 같은 폴더를 보고 파일을 넣고 옮긴다' },
  { key: 'artifact', name: tAi('term.artifact'), def: 'AI가 만든 결과 화면(HTML 한 장). 대화 옆 패널에 열리고, 저장하면 agent 페이지에 쌓인다' },
  // 화면 버튼 이름도 이 name 그대로 (12-02 R6: 옛 '아티팩트로 저장' → 'agent에 저장', src/slots/ChatMessage.jsx)
  { key: 'artifact_save', name: tAi('term.artifact_save'), def: '대화 답 속 아티팩트를 그 agent 페이지의 아티팩트 칸에 남기는 것(artifact_save 도구). 남긴 아티팩트는 탭에서 열어 보고 고친다' },
];

// Automation = 주인의 workflow 그대로 (11-29 주인 결정: 무인 실행용 특별 규칙 없음 — 확인 멈춤도 남김, 빈칸만 채움)
export const AUTO_AS_IS = 'Automation으로 만들 때는 주인의 workflow를 그대로 쓴다 — 단계·갈래·병렬·확인(멈춤)을 빼거나 바꾸지 않는다. 빈칸(blank)만 채운다';
// 행동으로 가르는 기준 하나: 만들기 = workflow_draft, 정해진 때 돌리기 = automation_create
export const TERMS_RULE = '가르는 기준: workflow를 짜 달라·만들어 달라·고쳐 달라·묶어 달라 = workflow_draft 도구로 완성본을 낸다 (일을 대신 해 버리지 않는다). 매일·매주·자동으로 돌려 달라 = automation_create. 멈춘 workflow를 이어 달라·재개해 달라 = workflow_resume. 짠 workflow를 지금 시작해 달라·돌려 달라 = workflow_start (id로). ' + AUTO_AS_IS + '. 주인이 붙인 workflow(첨부)는 인용이다: 실행하지 않고 대화 재료로 읽는다';

export const termName = (k) => TERMS.find((t) => t.key === k)?.name || k; // AI에게 가는 글 (한국어 고정)
export const termLabel = (k) => t(`term.${k}`); // 화면 (지금 언어). 이름 원본 = 사전 term.<key>
// 한국어 화면 이름 (12-14 주인 결정, docs/mockups/app-v3/SCENE9.md 7·11): 주인이 화면 이름으로 말해도 같은 것으로 알아듣게 둘 다
const SCREEN_NAMES = '한국어 화면 이름: 워크플로(workflow) · 자동화(Automation) · 에이전트(agent) · 스킬(skill) · 커뮤니티(Community) · 라이브러리(Artifacts 화면) · 플러그인(Plugins)';
export const glossary = () => ['용어 (Acora에서 쓰는 뜻):', ...TERMS.map((t) => `- ${t.name}: ${t.def}`), SCREEN_NAMES, TERMS_RULE].join('\n');

// 단계 답변 형식 (12-02 T7): 노드 칸 answer (값 목록 shared/plan.mjs ANSWERS). 화면 이름(name)·단계 글에 붙는 지시(line)가 이 한 곳. 칸 없음 = 그냥 답변하기 = 지시 없음
//   12-14 주인: 짧게 = 필요한 말만 (보충 파일 없음, 다음 단계·다른 엔진은 그 글로 이어받음) · 옛 '생략'(none) = 읽을 때 짧게 · 병렬 묶음 안 노드 = 그냥 고정 (inParallel)
export const ANSWER = {
  '': { get name() { return t('answer.plain'); }, line: '' },
  short: { get name() { return t('answer.short'); }, line: '답변 형식: 필요한 말만 짧게 쓴다.' },
};
export const answerOf = (node) => ANSWER[node?.answer === 'none' ? 'short' : node?.answer] || ANSWER[''];
const ANSWER_GUIDE = `answer = 단계(step)의 답변 형식: ${ANSWERS.map((k) => `${k} ${tAi(`answer.${k}`)}`).join(' · ')} (없으면 ${tAi('answer.plain')})`;

// workflow 형식 설명 하나 (workflow_draft·automation_create 도구 설명). 규격 검사는 shared/plan.mjs checkPlan
import { WHEN_GUIDE, ANSWERS, itemDefs } from './plan.mjs';
import { t, tAi } from './i18n/index.mjs';
// 칸 태그 뜻 (v6 U8): 원본 ITEM_DEFS 한 줄씩 + 칸 자리 규칙
const ITEM_GUIDE = `항목 type (칸 태그): ${itemDefs(tAi).map((d) => `${d.type} ${d.name} = ${d.desc}`).join(' · ')}. blank는 label 필수, optional true = 빈칸(선택: 비워도 시작) · 없으면 빈칸(필수: 주인이 채워야 시작). 칸은 그것을 쓰는 단계에 둔다 (결과물 정의·판정 기준을 첫 단계에 몰지 않음)`;
export const PLAN_GUIDE = 'plan 형식: {"nodes":[{"id":"s","kind":"start"},{"id":"a","kind":"step","name":"자료 모으기","items":[{"type":"query","text":"할 일"},{"type":"blank","label":"주인이 채울 칸","text":""}]},{"id":"b","kind":"branch","name":"충분한가","items":[{"type":"query","text":"조건"}]},{"id":"c","kind":"step","name":"정리","pause":true,"items":[{"type":"query","text":"할 일"}]}],"edges":[{"from":["s","out"],"to":["a","in"]},{"from":["a","out"],"to":["b","in"]},{"from":["b","yes"],"to":["c","in"]},{"from":["b","no"],"to":["a","in"]}]}. kind start = 시작점(꼭 하나, 단계 아님, 출구 out만, 들어오는 화살표 없음). step = 단계, branch = 갈래(출구 yes·no, 조건은 query). 모든 출구(start·step의 out, branch의 yes·no)는 여러 노드로 이을 수 있고 그 노드들은 병렬로 돈다. 모든 노드는 시작점에서 화살표로 닿아야 한다 (안 닿으면 오류). pause true = 그 단계 뒤 주인 확인. ' + ANSWER_GUIDE + '. ' + ITEM_GUIDE + '. id는 영문·숫자. 시작점 when = 언제 (Automation만, ' + WHEN_GUIDE + ')';

// AI가 보는 앱 도구의 옛 이름 → 지금 이름 (11-28 S1). 옛 이름은 저장된 제안·옛 세션을 읽을 때만 받는다
export const LEGACY_TOOLS = {
  workflow_list: 'automation_list', workflow_create: 'automation_create', workflow_update: 'automation_update',
  create_project: 'agent_create', update_project: 'agent_update',
  dashboard_list: 'artifact_list', dashboard_read: 'artifact_read', dashboard_save: 'artifact_save', dashboard_add_url: 'artifact_add_url',
};
export const toolName = (n) => LEGACY_TOOLS[n] || n;
