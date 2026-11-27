# Workflow 대화 기록 (wf-chat)

- 목적: '말로 만들기' 한 줄 → Workflow마다 이어지는 대화. 대화 기록 저장, AI 답마다 연결도 초안을 붙일 수 있고 사용자가 '적용'
- 상태: 서버·화면 모두 구현 완료 (2026-11-22)
- 코드: `server/wfchat.mjs` · 화면 `src/slots/WorkflowChat.jsx` · 시험: `tests/wfchat_api.mjs` (`tests/run.mjs` API 묶음에 등록됨)
- 권한: Workflow 주인만 (`as`, `server/workflows.mjs`와 같은 오류 코드)

---

## API

| 방법 | 경로 | 본문 / 쿼리 | 성공 |
|---|---|---|---|
| GET | `/api/workflows/:id/chat` | `?as=` | 200 `{ok, messages}` |
| POST | `/api/workflows/:id/chat` | `{as, text}` (1~2000자) | 200 `{ok, message}` (AI 답 1개) |
| DELETE | `/api/workflows/:id/chat` | `?as=` | 200 `{ok}` |

<오류> — 모두 `{ok:false, error:<코드>, reason:<한국어 한 문장>}` (server.mjs 공통 catch가 보냄)

| 상태 | error | 언제 |
|---|---|---|
| 400 | INVALID_ID | id가 `[A-Za-z0-9_-]{1,80}`이 아님 |
| 400 | INVALID_AS | 없는 사람 |
| 400 | INVALID_TEXT | 빈 말, 2000자 초과 |
| 403 | NOT_OWNER | 남의 Workflow |
| 404 | WORKFLOW_NOT_FOUND | 없는 Workflow. AI 답을 기다리는 동안 지워졌으면 reason "답을 만드는 동안 Workflow가 지워졌어요." (대화 파일 안 만듦) |
| 409 | CHAT_BUSY | 같은 Workflow에 AI가 답하는 중 (보내기·지우기) |
| 503 | CLAUDE_UNAVAILABLE | 가짜 모드가 아닌데 CLAUDE_BIN 파일이 없음. reason "Claude가 연결되지 않았어요." 기록에 아무것도 남기지 않음 (사용자 말도 저장 전에 거절) |
| 502 | CHAT_FAILED | AI 호출 실패. 이때도 `message`(error:true)가 기록에 남음 → 사용자 말과 짝이 맞음 |

- 쓰기 규칙: server.mjs 미들웨어 그대로 (JSON + 같은 출처, 다른 출처 403 BAD_ORIGIN)

<POST 처리 순서>

0. claude 연결 확인 (가짜 모드 제외): 없으면 503, 아무것도 저장 안 함
    - why: AI를 부를 수조차 없는 상태 → 짝 맞출 대화 자체를 만들지 않음. 화면은 입력한 말을 입력칸에 그대로 두고 안내만
1. 사용자 말 저장 (먼저 저장 → AI 호출 실패(502)해도 말은 남고 error 답과 짝)
2. 모델 호출: 지금 저장된 연결도 + 내 agent 목록 + 예시 데이터 모양 + 최근 20개 말 + 새 말
    - 출력 형식: `{"reply":"<짧은 한국어>","flow":<연결도 전체 또는 null>}`
    - 모델: `callModel({model:'sonnet'})`, 180초
3. 초안 검사 = '말로 만들기'와 같은 규칙: `validateWorkflow` + agent·save.dashboard는 내 agent만 + fetch는 sample만 + 트리거 1개 이상
    - 떨어지면 이유를 붙여 1번 더. 또 떨어지면 답 글만 + `draftError`
4. AI 답 저장 후 반환
    - 저장 직전 Workflow를 다시 읽어 주인·존재 확인 (쓰기 줄 안에서). 지워졌으면 404, 아무것도 쓰지 않음
    - 초안은 새로 읽은 agent 목록으로 다시 검사. 답을 기다리는 동안 agent가 지워져 떨어지면 `draft` 대신 `draftError`
    - why: 모델 호출이 몇 분 걸릴 수 있음 → 요청 시작 때 읽은 자료는 낡을 수 있음

<가짜 모드>

- 조건: `WORKFLOW_AGENT_MOCK=1`일 때만 (시험 전용)
- 답: `[가짜 답] "<말 앞 40자>" 요청을 받았어요. ...` + `mock:true`
- 초안: 지금 연결도 + 알림 노드 `note<k>`(message = 사용자 말), 첫 트리거에서 화살표. 트리거가 없으면 `go`(수동) 추가. 같은 검사를 거침
- 실제 사용자는 가짜 답을 받지 않음: claude가 없으면 503 CLAUDE_UNAVAILABLE

---

## 저장 형식

- 위치: `<데이터 폴더>\wfchat\<workflowId>.json`
- 쓰기: 임시 파일 → rename (workflow_state.json과 같은 방식), Workflow마다 줄 세움
- 최대: 최근 200개 (`WFCHAT_MAX`로 바꿈, 시험은 10). 넘으면 오래된 것부터 지움

```json
{
  "workflowId": "WF-...",
  "messages": [
    { "id": "M-...", "role": "user", "text": "매주 월요일로 바꿔", "at": "2026-11-22T..." },
    { "id": "M-...", "role": "assistant", "text": "...", "draft": { "nodes": [], "edges": [] }, "baseAt": "2026-11-22T...", "at": "..." },
    { "id": "M-...", "role": "assistant", "text": "...", "draftError": "초안이 검사를 통과하지 못했어요: ...", "at": "..." },
    { "id": "M-...", "role": "assistant", "text": "AI가 답하지 못했어요. ...", "error": true, "at": "..." }
  ]
}
```

- `draft`: 검사 통과한 연결도 전체 (validateWorkflow가 정리한 모양). 저장된 Workflow는 바꾸지 않음
- `baseAt`: `draft`가 있는 AI 말에만. 요청을 시작할 때 Workflow의 마지막 저장 시각(`workflow.updatedAt`, 만들기·PUT 때 갱신)
    - so-what: 화면은 적용 전 `baseAt !== 지금 workflow.updatedAt`이면 '이 초안은 그 뒤 저장한 내용을 모름' 경고
- `mock`: 가짜 모드 답에만 true

---

## server.mjs 연결 (구현 완료)

```js
import { createWfChat } from './server/wfchat.mjs';                       // 1. import (맨 위)
let wfchat = null;                                                          // 2. 모듈 변수 (workflows 옆)
wfchat ||= createWfChat({ dataDir: DATA_DIR, loadDomainStore, blocks });   // 3. createAppServer 안, workflows ||= ... 다음 줄
if (await wfchat.route(req, res, url, { readJsonBody: (r) => readJsonBody(r, 64 * 1024), sendJson })) return; // 4. workflows.route 줄 바로 위
```

- caution: 4번은 반드시 `workflows.route`보다 위
    - why: `workflows.route`는 `/api/workflows`로 시작하면 POST 본문을 먼저 읽어 버림 → 뒤에 두면 본문이 비어 wfchat이 못 읽음 (그 뒤 경로가 안 맞아 false 반환)
- Workflow 지울 때 대화 파일도 지움: `createWorkflows({..., onDelete: (id) => wfchat?.drop(id)})` (Workflow DELETE가 도메인에서 지운 뒤 부름)
    - `drop`은 그 Workflow의 쓰기 줄 뒤에 세워 지움 → 쓰던 것이 끝난 뒤 지움
- 시험 등록: `tests/run.mjs`의 `API` 배열에 `'wfchat_api'` 있음 (완료)

---

## 화면 (UI) — 구현됨, 만든 그대로

- 위치: 편집기 안 탭이 아니라 편집기 밖 오른쪽 pane (`WorkflowTab`의 `aside`). 머리의 '대화' 버튼으로 열고 닫음, 열림 상태는 localStorage `acora.wfChat`
    - why: 초안 적용으로 편집기를 다시 그려도 대화가 그대로 남음
- 아래 목록은 계획 항목 대비 구현 표시. [x] 구현, [ ] 보류

- [x] Workflow 편집 화면의 '대화' (Workflow마다 자기 기록)
    - 열 때 GET → 말 목록 (사용자 오른쪽, AI 왼쪽), 맨 아래로 스크롤
    - 입력칸 + 보내기. 보내는 동안 입력 잠금 + 점 세 개 '답을 만드는 중' (409 CHAT_BUSY도 같은 안내)
    - 실패(502): 기록에 남은 error 말을 흐린 색으로 표시, 다시 보내기는 사용자가 직접
    - 503 CLAUDE_UNAVAILABLE: 입력한 말은 입력칸에 그대로 두고 (임시로 보인 말은 되돌림) 'Claude가 연결되지 않았어요' + 'Claude 연결' 버튼 (`onOpenClaudeSetup`이 있을 때만 보임)
    - 409 CHAT_BUSY·그 밖 실패(네트워크 등)도 같은 방식: 말은 입력칸에 되돌리고 사유 한 줄
- [x] 초안이 있는 AI 말: '적용' 버튼 (초안 카드: 노드 아이콘 줄)
    - how: `PUT /api/workflows/:id {as, flow: message.draft}` → 편집 화면 연결도 새로 고침
    - 저장 안 한 편집이 있으면 (`isDirty()`) 모달 없이 그 카드 안에서 '덮어쓰기 / 취소' 한 번 더 확인 (인라인 확인)
    - 적용한 말에는 '적용됨' 표시 (화면 상태만, 서버에 기록 안 함)
- [x] `draftError` 있는 말: 답 글 + 작은 글씨로 이유, 적용 버튼 없음
- [x] 기록 지우기: pane 머리의 휴지통 → '대화 지우기' 확인 → DELETE (답하는 중엔 비활성)
- [x] 기존 '말로 만들기'(`POST /api/workflows/draft`)는 새 Workflow 만들 때 그대로 둠. 만든 뒤 고치기는 대화 탭
- [x] 규칙: 이모지 금지, 모서리 4px 이하, Obsidian Minimal 테마

---

## limit

- 실제 claude 호출 미검증: 모델이 `{"reply","flow"}` 형식을 지키는지, 답 길이·품질은 실제 시험 필요
- 지시문(SYS)은 `server/workflows.mjs`의 DRAFT_SYS 노드 설명을 복사·축약한 것 → 노드 종류가 바뀌면 두 곳을 함께 고쳐야 함 (나중에 DRAFT_SYS를 export해 공유 권장)
- 요일 예약(`매주 월요일`)은 trigger.schedule에 없음 → AI가 '없음'으로 답하도록 지시만 함
