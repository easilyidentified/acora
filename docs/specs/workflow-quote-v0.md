# workflow 인용 v0 (2026-11-28, 3판: 구조로 다시 씀)

근거: 11-28 '보유 종목 아침 브리핑' 대화 진단 + 사용자 결정. 키워드 effective = 과금 지점
3판 변경: 사례별 부품(전용 형식·전용 칩·상한 예외·문구 땜질)을 걷어내고, 같은 종류의 문제를 한 번에 푸는 구조 4개로 다시 짬

## 증상 → 같은 뿌리

| 증상 (11-28까지 나온 것) | 뿌리 |
|---|---|
| workflow 첨부가 안 됨 · 사진이 [Image #3] 글로만 보임 · agent가 workflow를 돌려줄 길이 없음 · 긴 인용이 8000자에 막힘 · 복붙 통로 없음 | 대화 글이 '글 한 덩어리'뿐. 글이 아닌 것을 담을 그릇(조각)이 없음 |
| "workflow 만들어 줘" → Automation · `create_project`가 실제로는 agent | 용어 원본이 없음. 화면 글자만 바꾸고 AI가 보는 이름·설명은 따로 남아 어긋남 (D단계) |
| Automation 제안이 바로 저장처럼 보임 | 사람 확인 카드가 '제목 + 글 줄'뿐. 무엇이 어떻게 바뀌는지 보여 주는 공통 형식이 없음 |

## 구조 1. 대화 조각 (바탕)

- 대화 글 = 순서 있는 조각 목록. 사람 글·agent 글 모두
- 조각 종류: 글 · 사진 · 파일 · workflow · UI 부품(생성형 UI, 이미 있음)
- 조각 종류마다 네 가지를 정하면 끝 (새 종류가 생겨도 같은 네 칸만 채움)

| 칸 | 뜻 | 사진 | 파일 | workflow |
|---|---|---|---|---|
| 저장 | 대화 기록에 남는 모양 | 파일 경로 | 파일 경로 | plan JSON (참조) |
| 미리보기 | 입력칸 칩·말풍선에 보이는 모양 | 썸네일 | 이름 + 종류 | 작은 그림 + 제목 |
| AI에게 | 보낼 때 펼치는 글 | 경로 (Claude Code가 읽음) | 경로 | `<workflow>` 단계 읽기 글 + plan JSON |
| 복사 | 클립보드 모양 | 사진 | 경로 | 표시가 붙은 plan JSON |

- 이 구조가 한 번에 푸는 것
    - 첨부·인용: workflow 칩 = 조각 하나. 여러 개도 같음
    - 사진 미리보기: 같은 칸(미리보기)을 채우면 됨
    - agent가 workflow를 돌려줌: agent 글도 조각 목록 → workflow 조각 = 생성형 UI의 Workflow 부품 (catalog에 조각 하나). 아티팩트·전용 형식 없음
    - 길이: 상한은 조각 종류마다 (글 8000자는 글 조각에만). 사용자 쪽 길이 제한 없음, 이상한 요청만 막는 안전선
    - 복붙·가져오기: 조각의 '복사' 칸 + 붙여넣기 대상(아래). 가져오기 = workflow 조각을 캔버스에 붙여넣기
- 근거: generative-ui-v0가 이미 "대화 저장을 글 + 부품 + 글 순서 목록으로" 바꿔야 한다고 적어 둠 (117행) → 그 일을 이번에 함

## 구조 2. 붙여넣기 대상

- 붙는 곳 2개 × 조각 종류
    - 입력칸(글 모드): 모든 조각 → 칩
    - 캔버스(workflow 모드): workflow 조각 → 비었으면 그대로, 있으면 오른쪽에 덧붙임(id 새로). 다른 조각은 안 붙음
- 들어오는 길: Workflows·Community [가져오기] · agent 부품 [가져오기]·[복사] · 지난 프롬프트 · Ctrl+C/V · [이 workflow에 관해 대화하기](캔버스 → 입력칸 칩)
- 실행은 사람만: 캔버스 보내기

## 구조 3. 용어·이름 원본 하나

- 원본 하나(용어 사전)에 정의 → 화면 글자 · agent 안내 글 · 도구 설명 · acora-help.md가 여기서 가져오거나, 시험이 어긋남을 잡음
- 정의는 "이것이다"로

| 용어 | 정의 | 언제 도나 |
|---|---|---|
| workflow | 단계 그림으로 쓴 지시. 사람이 입력칸 캔버스에 놓고 보내면 그 대화에서 한 번 실행 | 사람이 보낼 때 한 번 |
| Automation | 정해진 때 앱이 대화 없이 혼자 돌리는 연결도 | 매일·매주·N시간마다·[지금 실행] |
| agent | 지침·메모리를 가진 AI | — |

- AI가 보는 이름도 원본을 따름: `workflow_create/update` → `automation_create/update`, `create_project/update_project` → `agent_create/agent_update` (같은 종류의 어긋남 2건). 저장된 옛 이름은 읽을 때만 받음
- 시험: AI가 보는 글(도구 이름·설명·안내)에 옛 뜻으로 쓰인 낱말이 있으면 실패

## 구조 4. 사람 확인 카드 하나

- 모든 설정 제안(agent 만들기·지침·Automation)이 같은 카드: 제목 "~할까요?" + 무엇이 → 어떻게 바뀌는지 미리보기 + [적용] [거절]
- 미리보기는 종류마다 (구조 1과 같은 방식): 지침 = 바뀐 글 비교, Automation = 언제 + 연결도 그림, agent = 이름·역할·지침

## Automation 개편 (11-28 결정: 나중에 함, 이번 S1~S5 순서는 그대로)

- 방향: Automation = workflow와 뿌리가 같고 체계성이 더해진 것. 핵심 = 재현 가능성 (같은 입력이면 같은 방식으로 다시 돎)
- 아래는 결정 전 검토 메모

- workflow 그림(plan)과 Automation 연결도(n8n식)는 서로 다른 그래프 형식 두 개 → 사람도 AI도 둘을 헷갈리는 바탕
- 안: Automation = 언제(트리거) + workflow 하나 + 결과 보내기. 그러면 "workflow를 만든 뒤 [Automation으로]"가 자연스럽고 광고 장면(경쟁사 레이더 → 매주)과도 맞음
- risk: Automation의 명령 실행·조건·저장 단계 등 기존 기능을 workflow 그림이 다 담는지 미확인. 큰 변경

## 단계 (각 단계 = 시험 통과로 끝)

| 단계 | 내용 | 규모 (추정) |
|---|---|---|
| S1 | 구조 3: 용어 원본 + AI가 보는 이름 바꾸기 + 어긋남 시험 + app_help 오류 원인 — 11-28 완료 (shared/terms.mjs · tests/terms_check.mjs) | 1일 |
| S2 | 구조 1 바탕: 대화 조각 저장 형식, 조각별 상한, 옛 글 읽기 — 11-28 서버 완료 (shared/parts.mjs · workspace partsToAI · tests/parts_api.mjs). 사람 글 = text + parts. agent 글의 조각은 지금처럼 글 속 묶음(생성형 UI)으로 둠. 화면은 S3 | 2일 |
| S3 | 구조 1 조각 종류: 사진(썸네일) · 파일 · workflow(칩·AI에게·복사) · Workflow 부품(catalog) — 11-28 완료: shared/plan.mjs(규격·배치 하나) · PartCard·WorkflowMini · 사진=앱 사진 저장소 번호 · genui workflow 묶음(시각화 끔이어도) · 가져오기=캔버스 붙여넣기(덧붙임 포함, S4 일부 앞당김) · 옛 "첨부:" 글도 미리보기. 시험 parts_engine·parts_api K7·parts_ui | 2~3일 |
| S4 | 구조 2: 붙여넣기 대상 (입력칸·캔버스) + 가져오기 개명·캔버스에 놓기 + [이 workflow에 관해 대화하기] | 1~2일 |
| S5 | 구조 4: 제안 카드 공통 미리보기 | 1일 |

- verify: S1 낱말 시험·proposal_api · S2 대화 API(옛 글 호환) · S3 composer_ui·genui_engine·genui_ui · S4 wf_ui·plan_input_ui · S5 proposal_api·perm_ui
- 순서 이유: S1은 지금 실사용 혼란이라 먼저(독립). S2가 S3·S4의 바탕

## 나중에 (Community 고도화 때)

- 유료 workflow: 조각의 '복사' 칸을 막음. '실제 workflow'와 '설명 창에 보일 workflow'를 따로 적는 구조 (보일 정도는 판매자가 정함)
- '내 판으로 저장'

## limit

- 대화 저장 형식을 바꾸는 범위(옛 대화 호환, Bots·패널 대화·Automation 결과)는 S2 시작 때 코드로 확인
- LLM이 큰 workflow를 형식에 맞게 쓰는지 미검증 → S3에서 가짜 → 진짜 1회(승인 후)

## P1·P2 (11-28 실사용 실패 뒤)

- 진단: "시장 조사를 위한 workflow 짜줘" → 주기 질문 후 바로 조사. R1 옛 대화 맥락(Workflow = 예약 실행) · R2 workflow에 행동 수단 없음(보여 주기 형식에만 있음) · R3 개인 CLAUDE.md 규칙이 앱 지시보다 셈
- P1 (구현): workflow = 도구 `workflow_draft` (행동은 도구로). 결과 = agent 글의 workflow 조각(msg.parts) → WorkflowCard [가져오기] [복사]. 실행·저장 없음, 자동 허용
    - 용어는 관계로: workflow = 단계·갈래·병렬로 짠 일의 흐름 / Automation = 정해진 때 자동으로 돌게 한 workflow
    - 형식 설명 원본 하나 = shared/terms.mjs PLAN_GUIDE (도구 설명). 생성형 UI 지시문에서 workflow 묶음은 뺌 (만드는 통로 하나), 화면은 옛 글 호환으로 계속 그림
- P2: tests/workflow_eval.mjs (진짜 Claude, run.mjs 밖) — workflow 10문장 · Automation 5문장, 문장마다 새 agent. 기준: workflow 8/10 이상 workflow_draft → 이름 유지

- P2 결과 (11-28, 진짜 Claude 15회, 메모리 부족으로 6번 나눠 실행, tests/out/workflow_eval_2026-11-28.txt): workflow 9/10 workflow_draft → 이름 workflow 유지. 실패 1 = "신규 거래처 실사" 글로만 답(원인 미확인). Automation 5문장 모두 workflow_draft 안 고름(혼동 없음). 다만 automation_create 1/5 · 질문 카드 1 · 글 3 (1건은 "이 workflow를 못 찾음" = 맞는 반응, 2건 이유 미확인) → Automation 쪽 행동은 Automation 개편 때 다시 봄

## 다음 계획 (11-28 저녁, "시장 조사 워크플로우 설계" 대화 진단)

- 증상 1: 대화 속 workflow가 읽기 전용 그림 → 고치려면 캔버스로 옮겨야 함
- 증상 2: Automation 제안이 대화에서 안 보임 → "여기서 먼저 보여줘"에 AI가 조사를 실행해 버림 (사람이 중단)
- 증상 3: 12노드 workflow를 Automation으로 만들자 'AI 조사' 한 단계로 뭉개짐 (갈래·멈춤·병렬 사라짐). 예약 켜기 값도 도구 입력에 없음
- 뿌리: 그래프 형식 둘(workflow plan / Automation 연결도) · 편집기 둘(입력칸 캔버스 / Automation 화면) · 대화에는 보기 전용뿐 → 같은 대상을 같은 화면으로 못 봄
- 단계
    - Q1 버그: automation_create 입력에 enabled 칸 (설명에만 있고 형식에 없음)
    - Q2 편집기 하나를 어디서나: PlanEditor를 대화 카드 안에 그대로 (보일 때만 띄움). 카드 = 편집 + [실행] [가져오기] [복사]. 실행 = 이 대화에서 그 판으로 바로
    - Q3 제안 카드 미리보기 (구조 4): Automation 제안 = 언제 + 연결도 그림(FlowEditor readOnly 재사용) + "만들까요?"
    - Q4 Automation = 언제 + workflow (개편 1단계): 연결도에 'workflow' 노드(plan을 그대로 담아 같은 단계 실행기로 돎) → 변환 때 구조 보존 = 재현성. Automation 화면도 같은 PlanEditor로 그 노드를 편집
    - Q5 용어: '보여 줘' = 대화에 그림·카드로 보여 주기(실행 아님)를 용어 원본 규칙에 + workflow_eval에 "먼저 보여줘" 문장

## 빌드 계획 v2 (11-28 밤, 사용자 결정 반영)

결정: Automation = 시작점에 '언제'가 걸린 workflow (별도 대상 없음) · 무인용 예외 규칙 없음 · 연결도 Automation·보드·블록 삭제(코드 archive/) · agent 페이지 = 왼쪽 대화 / 오른쪽 위 Automation / 오른쪽 아래 아티팩트

| 단계 | 내용 | 확인 | 규모 |
|---|---|---|---|
| C1 규격 | 시작 노드(점) 하나 · 모든 출구 여러 화살표 = 병렬 · 시작점에서 안 닿는 노드 = 오류 · 말없이 지우지 않음 · 옛 workflow는 읽을 때 시작점 붙임 · AI 형식 설명 갱신 | 규격 시험 · 계획 실행 시험(시작 병렬·갈래 뒤 병렬·합류) · 공식 8개 | 1일 |
| C2 편집기·실행기 | 빈 캔버스에 시작점(왼쪽 1/3, 못 지움) · 갈래 출구 여러 갈래 · 실행은 시작점에서 출발 | 편집기·실행 화면 시험 | 1일 |
| C3 언제 = Automation | 시작점 설정 칸(비움·매일·매주·N시간마다) · 예약 걸린 workflow = Automation, 정해진 때 그 workflow의 전용 대화로 보냄 (채팅과 같은 실행기) · 예약 계산은 옛 코드에서 떼어 씀 · AI 도구 automation_create = 언제 + workflow | 예약 시험(가짜 시계) · 실행 시험 | 1.5~2일 |
| C4 제거 | 연결도 Automation·보드·블록·Pinned·'보드에 올리기' 제거, 코드 archive/, 사용자 데이터 아카이브(지우기 전 확인) · 안내·용어·시험 정리 | 남은 시험 전체 | 1.5~2일 |
| C5 agent 페이지 | 왼쪽 대화 / 오른쪽 위 Automation / 오른쪽 아래 아티팩트 | 화면 시험 | 반나절 |
| C6 대화 카드 편집 | 대화 속 workflow = 같은 편집기(보일 때만 띄움) + [실행] [가져오기] [복사] | 화면 시험 | 1~2일 |
| C7 제안 카드·용어 | Automation 제안 = "만들까요?" + 언제 + workflow 그림 · "보여 줘 = 실행 아님" 용어 원본 · workflow_eval에 문장 추가 | 진짜 Claude 시험(승인) | 1일 |

- 순서 이유: 규격(C1)이 바탕 → 새 Automation(C3)을 먼저 세워 예약 공백 없이 옛 것을 지움(C4) → 화면(C5·C6) → AI 행동(C7)
- 단계마다 시험 통과 후 커밋. C4는 사용자 데이터 아카이브 확인 후
