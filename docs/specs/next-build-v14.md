# 빌드 v14: 뒤 작업 하나씩 멈추기 · 대화 글 크기 안의 창 (12-05)

- 출처: 12-04 bgfix 물구멍 점검의 남은 2건 (사례집 71·72)
- 범위: 이 두 가지만. Pickle 메모 수정 1~5·v12는 따로

---

## 1. 뒤 작업 하나씩 멈추기 (사례 72)

<지금>

- 대화 멈춤 버튼에 갈래: 지금 턴이 없고 뒤 작업만 남았으면 세션을 끝냄 → 모든 뒤 작업이 한꺼번에 끊김
- risk: 하나만 멈추려 해도 전부 죽음. Claude에 없는 동작

<Claude가 하는 방식> (claude.exe 2.1.336 확인)

- 멈춤(Esc) = 지금 턴만 끊음. 뒤 작업은 계속 돎
- 뒤 작업은 하나씩 멈춤: SDK control_request `{subtype:'stop_task', task_id}` → 성공이면 그 작업의 task_notification(stopped)과 background_tasks_changed가 옴. 오류 응답도 있음 (`stop_task_refused`, 실행 파일 글자). 모르는 id에는 성공 답 (12-05 진짜 확인)

<바꿀 것>

| # | 곳 | 내용 |
|---|---|---|
| 1-1 | engine.mjs 약속 | 세션 `stopTask?(id) → Promise<boolean>` (선택: 뒤 작업 목록을 내는 엔진만). 결과는 다음 background 이벤트로 옴 |
| 1-2 | claude/session.mjs | stopTask = control_request stop_task. 응답 오류면 false. 기존 `control()`과 같은 길에 응답 대기만 더함 |
| 1-3 | workspace.mjs | stopConv의 '뒤 작업만 남으면 retire' 갈래 지움 → 멈춤 = 지금 턴·대기열만 (Claude와 같음) |
| 1-4 | workspace.mjs | `stopTask(convId, taskId)`: 그 대화에 살아 있는 세션이 있으면 엔진에 그대로 넘김. 멈출 수 있는지는 엔진이 정함 (오류 답 = false, 성공 = 요청 받음). Acora가 id를 미리 거르지 않음 |
| 1-5 | API | 있는 멈춤 길 `POST /api/convs/:id/stop`에 `{task}` 칸 하나: 있으면 그 작업만, 없으면 지금처럼 턴 멈춤 → `{ ok }` |
| 1-6 | 대화 실시간 값 | `bg: [{id, type, description}]` 그대로 보냄 (원본 = p.bg 하나). doing에 넣던 '백그라운드 작업 n개' 글자는 지움 (doing은 다른 진행 글자만), 화면이 'n개'를 셈 |
| 1-7 | 화면 진행 줄 | 지금 턴 없음 + bg 있음 = '백그라운드 작업 n개' 칩 (멈춤 버튼 없음). 누르면 작은 목록: 줄마다 이름 + 멈춤 아이콘 (툴팁 '멈춤') |
| 1-8 | 옆 Sub Agent 패널 | 도는 줄에 같은 멈춤 아이콘 → 같은 API (agent id = task id) |

- 그대로 두는 것: 세션이 끝나면 대화 한 줄 + 다음 말 앞 [알림] (오류·앱 종료로 끝나는 경우의 유일한 수단)
- 모두 멈춤: 바꾸지 않음 (턴·대기열만). 뒤 작업까지 끊는 '전부 멈춤'은 Claude에 없음
- 칩 목록 = 엔진이 준 뒤 작업 전체 (Claude /tasks와 같은 자리, 종류 무관) · 패널 = 있던 하위 agent 줄. 둘 다 같은 멈춤 길(1-5) 하나를 부름 → 새 통로 아님
    - why 패널에도: Claude에서 되는 조작은 Acora에서도 되게 (패널 '읽기만'은 하위 agent에게 말하는 길이 없어서였음, 멈춤은 있음)

<시험>

- engine_claude: stopTask → stop_task 줄을 씀 · 오류 응답 → false
- 가짜 claude: control_request stop_task → task_notification stopped + background_tasks_changed (남은 목록)
- engine_contract E15 고침: 멈춤 버튼은 뒤 작업을 안 끊음 · stop {task} 하나 → 그것만 빠짐 · 엔진 오류 답 → false · 세션 없음 → false
- 화면 시험 (status_ui 또는 chat_side_panel_ui에 더함): 칩 → 목록 → 하나 멈춤 → n-1개

---

## 2. 대화 글 크기 안의 창 (사례 71)

<지금>

- 글자 크기 = `.aw-msgs`에 CSS zoom. 그 안에서 화면 좌표를 쓰는 것은 배율만큼 어긋남
- 캔버스만 되돌림 (plan.css). 같은 원인을 가진 다른 것은 안 봄

<후보> 대화 글 안에서 뜨고, body로 나가지 않는(createPortal 없음) 화면 단위 창

| 후보 | 파일 | 모양 |
|---|---|---|
| 사진 크게 보기 | src/genui/Zoom.jsx `.gu-zoom` | 화면 전체 겹침 (fixed, inset) |
| 인용·첨부 보기 | src/slots/PartCard.jsx `.part-view` | 화면 전체 겹침 (fixed, inset 0) |
| 그 밖 | ChatMessage 아래 fixed·좌표 쓰는 것 | 점검 단계에서 전수 |

<순서> 기각형: 1단계가 '어긋남 없음'이면 코드 안 고치고 시험만 남김

1. 점검 시험 먼저 (`tests/msg_scale_ui.mjs`): --msg-scale 1.3에서 후보마다 열어 봄
    - 겹침창: 상자 = 화면(창 크기)과 같은가, 가운데 내용이 화면 안인가
    - 메뉴·팝업: 누른 자리 근처인가 (1배일 때와 차이 3px 안)
2. 하나라도 어긋나면 같은 종류 전체(대화 글 안에서 뜨는 화면 단위 창)를 고침: 이미 있는 길 = createPortal로 body에 그림 (FileViewer·ConvPicker·Settings와 같음)
    - why: 화면 단위 창은 대화 확대와 무관해야 함. 배율 되돌림을 창마다 붙이는 것보다 '대화 밖에 그린다' 하나가 같은 종류 전체에 통함
    - 캔버스는 대화 글 안에 놓이는 것(창 아님)이라 지금 되돌림 유지
3. 규칙 한 줄을 agent.css `.aw-msgs` 주석에: 화면 단위 창은 portal

- limit: 겹침창이 zoom 안에서 실제로 어긋나는지는 아직 안 봄 (1단계가 판정)

---

## 3. 순서·규모

| 단계 | 내용 | 예상 |
|---|---|---|
| A | 2-1 점검 시험 (결과에 따라 2-2) | 1~2시간 |
| B | 1-1~1-5 엔진·서버 + 시험 | 2시간 |
| C | 1-6~1-9 화면 + 화면 시험 | 2시간 |
| D | 전체 엔진·API 시험 + 관련 화면 시험 묶음, main 병합·dev push | 1시간 |

- A와 B는 서로 안 닿음 → 병렬 가능
- 진짜 claude 확인 1회 (12-05, Claude Code 2.1.336 · haiku · 약 0.04달러): 앱 밖에서 stream-json 세션 하나
    - 백그라운드 명령 → background_tasks_changed [local_bash] · stop_task → task_updated killed → task_notification stopped → background_tasks_changed [] → 성공 답
    - 모르는 id → 성공 답만 (목록 그대로)
    - Workflow → task_started {task_type:'local_workflow', workflow_name, prompt = 스크립트} · 목록에 workflow + 그 안 agent가 띄운 명령(owned_by_subagent) · 끝나면 task_notification completed → 목록 빔
    - limit: 도는 Workflow 자체를 stop_task로 멈추는 것은 Workflow가 먼저 끝나 못 봄 (같은 명령) · 앱 화면에서 누르는 확인은 화면 비밀값 때문에 시험 서버로만
