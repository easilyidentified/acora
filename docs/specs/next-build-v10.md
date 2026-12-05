# 다음 빌드 v10 계획: Supabase 학습 아티팩트 · 아티팩트·옆 패널 마무리 (12-04, 아직 빌드 안 함)

방식: 갈래 하나(v10) · 작업 폴더 npm ci(링크 없음) · 닿는 시험만 → 병합 뒤 전체 시험 · v0.3.9 위에 얹음
출처: 사용자 12-04 대화 · pickle-notes idea-memo.md 'Acora 수정·개발 메모' 1~5 · 로컬 todo(next-build-v3.md 7절 21번)

12-04 사용자 결정
- 순서 = Supabase 학습 아티팩트 먼저 → 앱 빌드 6건
- 학습 아티팩트 = 설계 그대로 (색 = Acora 톤, Supabase 초록·로고 안 씀)
- 좌우 패널 = 최소치는 두고 넓힐 수 있게
- 단계 펼치기 = Claude 앱처럼 (보낸 내용 · 결과 · 중간 말)

미룸 (이유)
- Ollama 연결: 실제 로컬 모델로 도구 호출 1회 확인 먼저 (도구 사용이 약하면 workflow 품질 문제)
- 도는 중 안 돈 단계 고치기 (v3 14번): 구조 설계 따로
- Codex 아티팩트 폴더 (v9 5절): codex 설치 필요
- 아티팩트 전체 저장에 판 번호(base) (v9 5절): 다음 계획
- pickle 메모 1(세션 식별·훅·mod): 무엇인지 사용자 답 대기 · 메모 4(자동 반영): 0단계에서 어떤 경우인지 재현 후 C절에 합침

## 1. 항목

### L. Supabase 학습 아티팩트 (앱 코드 아님, claude.ai 아티팩트)

| # | 무엇 | 어떻게 |
|---|---|---|
| L1 | 전체 메시지 | 첫 줄 = "Supabase = Acora Community가 쓰는 남의 컴퓨터. 가운데 데이터베이스 하나 + 그 앞 관문 + 둘레 서비스" |
| L2 | 1층 전체 지도 | 노선도 그림: Acora 앱 → 앱 서버 → 관문 → Auth · 데이터 API · Storage → 가운데 Postgres(표 workflows·likes·profiles, 문지기 RLS). 화살표에 이름. 칸 누르면 2층 그 칸 |
| L3 | 2층 지금 쓰는 것 | Auth(이메일 코드 · 좋아요용 익명 · 토큰 갱신·로그아웃) · Database(표 3 · 함수 wf_tried · 트리거 insert guard) · RLS(표마다 규칙) · Storage(wf-media) · 대시보드(SQL Editor · Table Editor · 검수 승인) · 지금 알아야 할 것(무료 플랜 1주 미사용 멈춤 · 메일 · 90일 안 되살리기 · 한도) |
| L4 | 흐름 재생 | "workflow 하나 올리기" 6단계: 로그인 → 닉네임 확인 → 트리거 검사 → 검수 대기 → 내가 승인 → 공개. 단계마다 지도 위 그 경로에 표시가 움직임 |
| L5 | 규칙 시험기 | 신원 4(로그인 안 함 · 좋아요용 익명 · 이메일 로그인한 나 · 남) × 표 3 × 행동(읽기·쓰기·고치기·지우기) → 허용/거절 + 근거 규칙 SQL 한 줄. 규칙 = 우리 SQL 4개(schema·002·003·004)에서만, 화면에 '기준: 004까지 (12-04)' 한 줄 (아티팩트는 SQL을 못 읽는 사본 → 기준을 밝힘) |
| L6 | 대시보드 할 일 카드 | 검수 승인 · 닉네임 표 보기 · 역할 바꿔 규칙 확인 · 프로젝트 멈춤 되살리기. 카드마다 메뉴 경로(영어 메뉴 이름 그대로, 0단계에서 실제 대시보드를 보고 적음. 짐작으로 안 씀) + 복사 SQL + 확인하는 법 |
| L7 | 3층 나머지 | Realtime · Edge Functions · Webhooks · Branching · Backups · Logs · 소셜 로그인·MFA · Vector · 요금제 (한 줄씩, 펼치기만) |
| L8 | 사실 출처 | 우리 SQL 4개 + server/wfcommunity.mjs + Supabase 공식 문서(Architecture · Pausing). 키·이메일·프로젝트 주소 안 넣음 |
| L9 | 디자인 | 아티팩트 지침(design·diagrams) · 노트북 = 왼쪽 지도 / 오른쪽 지금 단계, 휴대폰 = 지도 → 설명 · 다 만든 뒤 web-design-guidelines 점검 1회 |

### A. 옆 패널 기본 탭 = btw (pickle 메모 3)

| # | 무엇 | 어떻게 |
|---|---|---|
| A1 | 기본값 | ChatSidePanel.jsx 212줄 `useState('agents')` → `'btw'` (탭 순서는 이미 btw · 아티팩트 · Sub Agent) |

### B. 좌우 패널 크기 조절 (12-04 사용자)

| # | 무엇 | 어떻게 |
|---|---|---|
| B1 | 대상 = 같은 종류 셋 | 왼쪽 메뉴 `.aw-side`(--side-w 252px) · 채팅 옆 패널 `.csp`(--panel-w 400px) · 아티팩트 패널 `.aw-artpanel`(48%, 최소 420px) |
| B2 | 부품 하나 | 새 ResizeEdge({cssVar, min, side, key}): 경계선 4px 손잡이 · 끌면 그 변수 값 바꿈 · 두 번 누르면 기본값 · 키보드 ←→ (aria 'separator') |
| B3 | 최소·최대 | 최소 = 지금 폭 · 최대 = 가운데 대화 칸이 480px 아래로 줄지 않는 데까지 (창 크기가 바뀌면 다시 맞춤) |
| B4 | 기억 | 이 PC localStorage 한 열쇠에 셋 다 px로 (`acora.panelW`). 저장값이 없으면 CSS 기본(252px · 400px · 48%) |

### C. 크게 보기 = 같은 창 (pickle 메모 5 · 4)

| # | 무엇 | 어떻게 |
|---|---|---|
| C1 | 원인 | 크게 보기 = 별도 덮개 부품 BigView(ChatMessage.jsx 79줄): 도구가 [닫기]뿐, 파일이 바뀌어도 다시 안 그림 |
| C2 | 구조 | 크게 보기를 따로 그리지 않음 → 지금 아티팩트 창(ArtWindow·ArtifactBlock)을 '크게' 상태로 화면 가운데에 띄움 (같은 부품 = 도구 줄·메모·AI 패널·자동 반영이 그대로 따라옴) |
| C3 | BigView | 쓰는 곳 2곳(ArtWindow 87줄 · ChatMessage 153줄)이 '크게' 상태로 바뀌면 BigView 지움 |
| C4 | 자동 반영 (메모 4) | 저장본 = 파일 감시(v9 S6)가 크게 보기에도 닿음(C2로 해결) · 답 안 블록 = 지금 정체가 '글 id:순번'이라 고친 블록(새 답)은 남남 → 옆 창이 옛 블록에 머묾 |
| C5 | 답 안 블록 정체 | 블록에 id 속성 하나 (```artifact id="…" title="…"```, Claude 아티팩트 identifier와 같은 방식). 같은 id = 같은 아티팩트 → 옆 창·크게 보기는 그 id의 가장 새 블록을 그림. 제목이 같다고 같은 것으로 보지 않음 · id 없는 옛 블록 = 지금처럼 글 id:순번. 지시(apptools)에 '고칠 때 같은 id' 한 줄 |

### D. 첨부 미리보기 (pickle 메모 2)

| # | 무엇 | 어떻게 |
|---|---|---|
| D1 | 지금 | PartCard: 붙여넣은 글(quote)만 눌러서 열림. 파일·그림은 반응 없음 |
| D2 | 보기 창 하나 | 작업 폴더 보기 창 FileViewer(그림·PDF·표·md·글·영상·소리)를 그대로 씀. 새 보기 창 안 만듦. 입력 = 바이트 주소 하나로 바꿈 (지금 agentId + 작업 폴더 path) |
| D3 | 첨부 바이트 주소 | 첨부 조각(file·image)은 PC 어디든 절대 경로(shared/parts.mjs) · 기본 비서는 작업 폴더가 없음 → 새 주소 `GET /api/convs/:id/parts/file?msg=&i=` = 그 글에 적힌 그 경로만 내어 줌 (아무 경로나 받지 않음). 작업 폴더 파일은 지금 work/file 주소 그대로 |
| D4 | 같은 종류 | 내 말의 첨부 · 입력칸의 첨부 칩 · btw 입력칸 모두 PartCard 한 곳 |

### E. 단계 펼치기 (12-04 사용자, Claude 앱처럼)

| # | 무엇 | 어떻게 |
|---|---|---|
| E1 | 지금 | 답의 단계 = "도구 · 요약" 글 줄만 저장(workspace.mjs 501줄 stepOf). 도구 결과는 엔진이 {id, isError}만 넘김(engine.mjs 54줄 '아직 안 씀') · 중간 말은 마지막 글만 남기고 버림 |
| E2 | 저장 형식 | msg.steps = 차례대로 [{t:'text', text} \| {t:'tool', id, name, summary, input, result, err}]. 옛 글자 줄 steps도 그대로 읽음(한 줄 표시) |
| E3 | 결과 받기 | 엔진 공통 이벤트 tool_result에 `text`(앞부분) 더함: claude session.mjs 79줄(resultText 있음) · codex session.mjs 95줄 |
| E4 | 크기 | 단계 하나 input·result 각 4KB까지(넘으면 자르고 '…') · 한 답 전체 64KB까지 (넘으면 뒤 단계는 요약만). 전체 원문은 엔진 기록에 있음 → 따로 안 둠 |
| E5 | 화면 | 머리줄 = 요약("웹 검색 3번 · 명령 2개", 도구 이름 = 있는 toolWord 한 곳) · 펼치면 차례대로: 중간 말(흐린 글) · 단계 줄(누르면 보낸 내용 / 결과, 코드 상자 = v9 복사 단추 그대로) · 실패 단계 = 실패 표시 |
| E6 | 답하는 중 | 도는 중(CONV_UPDATED steps)과 저장(msg.steps)이 E2 한 형식 → 같은 부품으로 하나씩 쌓임 |
| E7 | 같은 종류 | 대화 · Sub Agent 패널 · Bots 화면 모두 ChatMessage Steps 한 곳 |
| E8 | 가리기 | 결과에 비밀값이 보일 수 있음 → 엔진 화면(Claude 앱)과 같게 그대로 보여 줌. 이 PC 데이터 폴더에만 저장(밖으로 안 나감) |

### F. 사용량 값 틀림 (v3 21번 · v6 U1)

| # | 무엇 | 어떻게 |
|---|---|---|
| F1 | 원인(추정) | '마지막 사용량' 한 칸에 두 길이 씀: get_usage(info.mjs 36줄 utilization = 퍼센트 0~100) · 대화 중 rate_limit_event(session.mjs 126줄 utilization) → 후자가 0~1 비율이면 70%가 0.7%로 보임 |
| F2 | 확인 | 0단계: 진짜 claude 1회(짧은 질문) stream-json에서 rate_limit_event 원문 utilization 값 기록 → get_usage 값과 비교 |
| F3 | 고침 | 단위가 다르면 session.mjs 그 한 곳에서 퍼센트로 바꿔 냄 (원본 = 엔진 이벤트 공통 형식 percent 0~100) |

0단계 결과 (12-04)
- L 학습 아티팩트 게시: https://claude.ai/artifact/VQHLDjsnM1eL895nj91Cvs (비공개). 메뉴 이름 = 대시보드 왼쪽 메뉴 실측(Table Editor · SQL Editor · Database · Authentication · Storage · Edge Functions · Realtime · Advisors · Observability · Logs · Integrations · Project Settings)
- F2 진짜 claude 1회(haiku, 짧은 질문): rate_limit_event에 맨 위 utilization 없음. 창별 값 = rate_limit_info.unifiedWindows.seven_day.utilization 0.07 (0~1 비율, 주간 7%). 옛 코드는 맨 위 utilization을 퍼센트로 읽음 → 값 없음/비율 그대로 = 0.7% 같은 틀린 값. 시험의 맨 위 utilization 81은 짐작으로 만든 모양이었음 → 실측 모양으로 바꿈
- C4 (코드로 확인): 저장본 옆 창은 DASHBOARD_UPDATED로 다시 읽음(됨) · 크게 보기(BigView src=/raw)는 다시 안 읽음 · 답 안 블록은 정체가 '글 id:순번' → 고친 블록(새 답)을 옆 창이 안 따라감. C2·C5 그대로
- 시험 C1 골든(engine_claude)은 main에서도 따로 돌리면 실패(훅 출입증 env) → v10과 무관, 5단계 전체 시험에서 다시 봄

## 2. 물구멍 점검 (계획 작성 때)

| 냄새 후보 | 판단 |
|---|---|
| C 크게 보기에 도구를 따로 붙이기 | 새 통로 → 거둠. 같은 창을 '크게' 상태로 (C2) |
| D 첨부용 보기 창 새로 | 새 통로 → 거둠. FileViewer 그대로 (D2) |
| B 패널마다 끌기 코드 | 버전마다 추가 → 부품 하나 ResizeEdge (B2) |
| E 결과 전체를 Acora에 사본 | 원본 둘 → 앞부분만, 원문은 엔진 기록 (E4) |
| F 화면에서 0.7을 70으로 고치기 | 이 경우에만 → 엔진 이벤트 한 곳에서 단위 맞춤 (F3) |
| A 기본 탭 설정 칸 만들기 | 안 시킨 기능 → 기본값만 바꿈 |
| C4 답 안 블록을 제목으로 따라가기 | 추정 매칭 → 블록 id (C5, 사례 60) |
| D3 옛 첨부가 안 열리면 기본 앱만 | 조건부 규칙 → 조각 바이트 주소 하나 (사례 61) |
| E8 결과에서 비밀값 가리기 | 없는 문제 → 엔진 화면과 같게, 이 PC에만 |

## 3. 시험

- 가짜 엔진(WORKFLOW_AGENT_MOCK=1) · 포트 4315 · 임시 데이터 폴더 · 서버 1 + headless Edge 1 · 메모리 1.5GB 이하면 시작 안 함
- 진짜 claude = F2 1회만 (사용자 확인 뒤)
- 새 시험: panel_resize_ui(B) · art_big_ui(C) · part_preview_ui(D) · steps_ui(E, 가짜 엔진이 도구·결과·중간 말 냄) · usage_api(F 단위)
- 고칠 시험: btw_ui·chat_side_panel_ui(A 기본 탭) · artifact_view_ui·ext_art_ui(C BigView 선택자) · plan_bar_ui(E 단계 표시)

## 4. 단계별 빌드 (단계마다 커밋 · 그 단계 시험만)

### 0단계 학습 아티팩트 + 확인 (2.5시간)
- guide(intent) → L1~L9로 아티팩트 1장 작성·게시(비공개) → 링크 전달. 커밋 없음(앱 밖)
- 확인 3건: C4 자동 반영 안 되는 경우 재현(저장본·답 안 블록) · L6 대시보드 메뉴 이름 · F2 rate_limit 단위(진짜 claude 1회, 사용자 확인 뒤)
- 계획 문서에 '0단계 결과' 추가 · 커밋 "v10 0 확인 결과"

### 1단계 작은 것 A·F (45분)
- A1 · F3 · 시험 btw_ui·chat_side_panel_ui 고침 + usage_api
- 커밋 "v10 1 옆 패널 기본 btw · 사용량 단위"

### 2단계 패널 크기 B (1.5시간)
- ResizeEdge 부품 + 3곳 · panel_resize_ui (끌기 · 최소 · 최대 · 두 번 누르면 기본 · 다시 열어도 기억)
- 커밋 "v10 2 좌우 패널 크기 조절"

### 3단계 크게 보기·미리보기 C·D (2시간)
- C2·C3·C5 · D2~D4 · art_big_ui(크게 상태에서 메모·AI 패널·파일 바뀌면 다시 그림 · 같은 id 새 블록이면 옆 창이 따라감) · part_preview_ui(작업 폴더 밖 첨부 · 기본 비서 대화 · 남의 경로 거절)
- 커밋 "v10 3 크게 보기 = 같은 창 · 첨부 미리보기"

### 4단계 단계 펼치기 E (2.5시간)
- 서버 E2~E4 · 화면 E5~E7 · steps_ui · plan_bar_ui
- 커밋 "v10 4 단계 펼치기 (보낸 내용·결과·중간 말)"

### 5단계 마무리 (1시간)
- 되돌리기 태그 pre-v10-merge · main 병합 · 전체 시험(메모리 확인) · 앱 재시작
- 사용자 확인 뒤: v0.3.10 릴리스 (Acora-Setup.exe 같이 · Mac CI 확인 · 공개 내보내기 전에 main 폴더 미커밋 파일 확인)

| 합계 | 약 10시간 (추정) |
|---|---|

## 4b. 1~4단계 결과 (12-04)

| 단계 | 커밋 | 한 것 | 계획과 다른 점 |
|---|---|---|---|
| 1 | 00ca864 | 옆 패널 기본 btw · rate_limit 창별 unifiedWindows 0~1 → 퍼센트 (session.mjs 한 곳) | 시험 모양을 실측 모양으로 바꿈 |
| 2 | b73b19e | ResizeEdge 한 부품: 왼쪽 메뉴(--side-w, .app-agent) · 채팅 옆 패널 · 아티팩트 패널(--art-w) · 아티팩트/Automation 탭 AI 패널 · resize_ui 9/9 | 시험 이름 resize_ui (계획 panel_resize_ui) |
| 3a | b046039 | 크게 보기 = 바깥 칸 data-art-big (panel.big) · BigView·cm-big 지움 · 블록 id (splitArtifacts·artifactBlock·지시 2곳) | art_big_ui 대신 artifact_view_ui 11b에 5건 |
| 3b | fe67526 | GET /api/convs/:id/parts/file (msgParts 같은 i · attPath · sendFileAt 공용) · FileViewer 입력 = url · PartCard 파일·그림 → 보기 창 · part_preview_ui 5/5 · parts_api K11 | 입력칸(보내기 전) 칩은 안 열림: 글이 없어 '그 글의 경로' 규칙 밖. 필요하면 '그 대화 첨부 폴더 안' 규칙 하나 |
| 4 | a6dcff4 | steps = {t:'text'} \| {t:'tool', id, name, summary, input, result, err} · tool_result text (Claude resultText · Codex resultOf) · addStep·stepResult 4KB/64KB · 답 글은 단계에서 뺌 · StepList(끝난 답·LiveLine) · CodeBox 공용 · 머리줄 도구별 횟수 | Sub Agent 패널은 원래 agent_message 블록(글·도구·결과)이라 그대로 · steps_ui 대신 chat_html_ui 9a 4건 · engine_contract E3 |

- main에서도 실패하는 시험 (v10과 무관): engine_claude C1 · engine_codex X1·X10a · engine_contract E12b·E14

## 5. 남는 것

- 위 '미룸' 5건
- [완료 v11 e4b3e48 · v0.3.10] 입력칸(보내기 전) 첨부 칩 미리보기 (12-04 사용자): 보낸 글처럼 눌러서 보기 창. 그림 칩도
    - 한 일: 같은 첨부 주소에 ?path= (그 대화 작업 폴더 안 전체 = 작업 폴더 칸이 읽는 범위, 첨부 폴더 포함). 작업 폴더에서 붙인 칩도 같은 주소로 됨 (work/file로 나누지 않음)
    - 지금 막힌 이유: 바이트 주소가 '그 글에 적힌 경로'라 보내기 전엔 글이 없음
    - 구조안 후보: 같은 주소에 '그 대화 첨부 폴더(.acora/<대화>/attachments) 안' 규칙 하나 (입력칸 첨부는 늘 여기로 올라감) · PartCard·FileViewer 그대로
    - 확인할 것: 작업 폴더 칸 '대화에 첨부'처럼 첨부 폴더 밖 경로가 칩이 되는 길 → 그 길은 work/file 주소로 (원본 하나씩)
- pickle 아이디어 1(AI가 잘 읽는 사이트) = 마케팅 사이트 일 · 2(송장 자동화) = Workflows 갤러리 예시 (앱 코드 아님)
