# 프로젝트 → agent 개편 (11-22) — 통합용 메모

사용자 결정: 화면의 '프로젝트' = 'agent'. Workflow는 agent 소속, agent 화면 안에서 만듦. (11-22 저녁 갱신) 보드도 agent 소속, 왼쪽 보드 칸 없음 → docs/specs/batch-e-u-html.md 기존 Workflow는 시작 때 '기본agent'로 이전.

## 서버 계약 (agent 1, 구현됨)
- `POST /api/workflows {as, name?, flow?, enabled?, agentId?}` → workflow.agentId. agentId 없으면 주인 기본 agent(없으면 생성). 400 INVALID_AGENT · 404 AGENT_NOT_FOUND · 403 NOT_AGENT_OWNER
- `GET /api/workflows?as=&agent=ID` 필터, 요약에 agentId. `PUT /api/workflows/:id {agentId}` 옮기기
- agent/save.dashboard 노드 config.projectId 비면 소속 agent로 채움
- `PATCH /api/agents/:id {as, name|role|...}` 이름 바꾸기: 400 INVALID_AGENT_NAME · 409 AGENT_NAME_TAKEN (reason 한국어)
- `POST /api/agents` 이름 비우면 '새agent', '새agent2'…
- 사진: `POST /api/agents/:id/avatar {as, dataUrl}` → {avatarV,url}; `GET /api/agents/:id/avatar?v=`; `DELETE ...?as=`. png/jpeg/gif/webp, 5MB. avatarV: /api/projects(목록·상세)에 숫자|null, /api/org는 있을 때만
- agent 지우기: 쓰는 Workflow 있으면 409 AGENT_HAS_WORKFLOWS, 소속 보드 있으면 409 AGENT_HAS_BOARDS
- 시작 때 `workflows.migrate()`: agentId 없는 Workflow → 노드 projectId가 가리키는 agent 하나, 아니면 '기본agent'(autoDefault)
- 자료 내려받기: `GET /api/projects/:id/files/:name?as=` (agent 5)

## 화면 부품
- `AgentProfile.jsx` (agent 2): props {agent(+avatarUrl), as, initialTab?, onClose, onChanged}. 탭 지침/메모리/자료/공유, 클래스 `ap-`
- `ProjectPage.jsx` + `agentPage.css` (agent 3): 클래스 `ag-`. 머리(사진·이름·설명 바로 고치기·agent profile 버튼), 입력칸, 좌 대화 / 우 Workflow(+ Workflow → POST agentId → onOpenWf), 대시보드 구역. 오른쪽 패널 제거. Instructions/Memory/Files/Share named export는 AgentProfile이 안 쓰면 죽은 코드
- `AgentWorkspace.jsx` (agent 4): '+' 메뉴(새 대화/새 agent/보드 만들기, data-new), 섹션별 + 제거, 'Workflow' 섹션 제거, 종은 위 Acora 줄, agent 줄 사진(.aw-agav), 새 agent·새 보드 바로 생성. ProjectPage에 `onOpenWf={(id)=>open('wf',id,{g:t.id})}` (`onNewWf` 선택)
    - 메인 결정: 위의 큰 '새 대화' 버튼(.aw-newbtn)은 되살림 (사용자 요청은 항목별 + 제거였음)
- 문구 (agent 5): AI 지침·도구 설명·nodeCatalog('AI 직원' → 'agent')·NodeForm 등. 남은 '프로젝트': server/workflows.mjs 4,78,84,97,103,230,231,241 → 바꾸고 shared/workflow.mjs:173 옛 문구 처리 제거

## 시험 선택자 변경
- project_ui: 47 `.pp-side`→`.ag-split`; 98 `.pp-side button`→`.ag-adddash`; 107/109 `.pp-side .pp-dashrow`→`.ag-dashsec .pp-dashrow`; 72 모서리 목록의 `.pp-ta`·`.aw-newbtn` 정리
- workflow_ui: `.aw-newwf`, 사이드바 `[data-wf]` 없음 → agent 탭(`[data-project=ID]`) 열고 `.ag-newwf` 또는 `.ag-wfrow[data-wf]`; 새 탭 확인 `.aw-tab.on[data-tab^="wf:"]`. 종 `.aw-wf-bell` 유지(위 줄)
- grid_board: `.aw-newboard`/`.aw-boardname` 없음 → `.aw-plus` → `[data-new="board"]` (이름 '새 보드'); 149 `button[title="프로젝트에서 열기"]`→"agent에서 열기"
- 문구 기대값: wfchat_api 49,75 / workflow_engine 146 / workflow_api 81 → '내 agent가 아님/아니에요'
- 새 선택자: `.ag-av`, `.ag-prof`, `.ag-inl.ag-name`, `input.ag-inl-in.ag-name`, `.ag-err`, `.ag-wfs`, `.ag-newwf`, `.ag-wfrow[data-wf]`, `.ag-sw`, `.ag-dot`, `.ag-dashsec`, `[data-new=conv|agent|board]`, `.aw-agav`
- risk: agentId 없이 만든 Workflow가 '기본agent'를 만들어 agent 개수를 세는 시험이 달라질 수 있음

## 11-22 저녁 갱신 (묶음 E+/U/채팅 HTML 통합)
- agent 화면: `.ag-split` → `.ag-grid > .ag-box[data-box=conv|wf|artifact|board]` (2x2). '대시보드' 구역 → '아티팩트' 칸 (`[data-box=artifact]`)
- '+' 메뉴: `[data-new=conv|agent]`만 (`[data-new=board]` 제거). 보드는 agent 화면 보드 칸 '+'
- 왼쪽: 보드 칸 없음. 고정만 `.aw-pinned .aw-pinrow[data-pin="wf:ID|board:ID"]`
- 보드 머리: `.gb-pin` 고정 · `.gb-move` agent 옮기기. Workflow 머리: `[data-pin]` · `[data-move]` → `[data-move-to=ID]`
- 채팅: 오른쪽 패널 제거. 글 = `ChatMessage` (`.aw-msg[data-msg=ID]`, `.cm-art`, `.cm-link[data-acora="wf:ID"]`)
- 기본 보드('운영 보드') 자동 생성 없음. 보드 마지막 하나도 지울 수 있음 (LAST_CANVAS 없음)
