# Acora 빌드 계획 v1 (2026-11-26)

이전 계획 docs/specs/workflows-build-plan-v0.md 를 대체. 근거 시안:
- Workflows v3 (비공개 시안)
- 권한 모드·입력칸 (비공개 시안)
- 설계 문서 docs/specs/workflow-gallery-v0.md

원칙
- 권한처럼 책임이 걸린 동작은 Acora가 정의하지 않음. Claude Code 동작을 그대로 통과시키고 UI 도구만 제공
- AI의 일하는 방식(수집 프로그램 등)은 workflow 꾸러미의 내용일 뿐, 앱 규칙이 아님
- 각 단계는 시험 통과로 끝냄. 진짜 Claude 호출은 승인 후

## 단계

### A. 바닥 정리 (1일) — 11-26 완료 (Bots 문제는 재현 안 됨, 시험 B6 추가)
- 추가: Bots 말풍선 (내 말 오른쪽 강조색 · 봇 말 왼쪽 회색, 생성형 UI·카드는 풍선 밖)
- Bots에서 workflow(단계 계획)가 코드로 보이는 문제
- workflow 편집 화면: 오른쪽 위 + 제거 · 빈 화면 연한 안내("더블 클릭으로 단계 추가") · 확인 지점 = 원형 틀 + 깃발, 켜지면 상자 머리에 "확인"
- 일반 마크다운 표 다듬기
- verify: bots_ui·plan_ui·chat_html_ui + Bots 단계 그림 시험 추가

### B. 권한 Mode 3단 (2~3일) — 11-26 완료
- 대화 mode > agent mode > 앱 기본값. Mode = Auto · Manual · Accept edits · Plan (Claude 앱과 같음), 앱 기본값에만 "Claude Code 설정 따름"
- 엔진 정리 (Acora가 만든 예외 제거)
    - Bots 화면의 강제 Auto 제거 (말투 BOTS_NOTE는 유지)
    - 외부 앱 대화 Manual 고정 제거 (사용자가 고름)
    - 승인 카드 [항상 허용](앱 전체 Auto) 제거 → Claude Code가 주는 선택지 그대로 (허용 / 허용+다시 묻지 않음(Claude 제안 규칙) / 거절하고 말하기)
    - Automation 실행 = 그 agent의 mode
    - 모드 변경은 해당 범위 세션만 다시 띄움 (전체 정지 없음)
    - 예약 작업·시작 프로그램 등록 절대 차단(DENY_RULES) → 제거하고 Claude 승인 흐름에 맡김 (원칙 적용, 사용자 이의 시 유지)
- 유지: AI 요청으로 설정 API를 바꾸는 것 차단 (사람만), 말로 하는 요청은 Claude 동작 그대로
- verify: perm_api (3단 해석·범위별 재시작·외부 앱·Automation) · perm_ui (승인 카드 선택지)

### C. 입력칸 재구성 (2~3일) — 11-27 완료
- 배치: `[workflow 아이콘] [입력칸 ↵]` / 아래 줄 `+ · 음성 · Mode ▾ ……… 모델 · 생각 깊이 · 사용량 원`
- workflow 아이콘: 입력칸 왼쪽 끝. 누르면 workflow 편집으로 바뀌고 같은 자리 아이콘이 키보드로 바뀜 → 누르면 다시 글. 기본 = 글 ([글|단계] 제거)
- + 메뉴: 파일·사진 올리기(Ctrl+U) · 명령·스킬(/). 커넥터는 나중
- 공용 부품 하나로 Agent 대화 · 패널 대화 · Bots 모두 사용
- 데이터: Mode(B), 모델·사용량은 Claude Code가 주는 값 표시
- 생각 깊이: Claude Code `--effort <low|medium|high|xhigh|max>` (2.1.332 확인). 기본 = Claude Code 설정(effortLevel). 대화별로 고르고, 바꾸면 Mode처럼 그 대화 세션만 --resume으로 다시 띄움
- 음성: Electron은 브라우저 음성 인식(webkitSpeechRecognition)이 'network' 오류 (Chromium에 Google 음성 키 없음, 오래된 공통 문제). Claude Code의 /voice는 터미널 화면 전용이라 Acora가 쓸 수 없음 → 마이크 버튼 = 입력칸에 커서를 두고 Windows 음성 입력(Win+H, 한국어 지원) 열기. 안 되면 대안: 로컬 Whisper(모델 내려받기·메모리 부담) 또는 유료 음성 API
- verify: 입력칸 시험 (토글 왕복·첨부·/ 메뉴·Mode 메뉴) + 기존 agent_ui·plan_ui·bots_ui

### D. 용어 변경 (1일) — 11-27 완료 (AI 안내 글도 같이 바꿈: agent가 화면과 같은 이름으로 말하게. 단계 계획 안쪽 지시 글 [계획 단계 n/N]은 그대로)
- 화면 글자만: 기존 Workflow(자동 실행) → Automation, 단계 계획 → workflow. API·데이터 이름은 그대로
- verify: 옛 글자 0건, 시험 기대값 갱신 후 통과

### E. workflow 꾸러미 규격 + 목록 (1~2일) — 11-27 완료 (shared/wfpack.mjs · server/wfcatalog.mjs · 공식 8개 workflows/make-official.mjs, 시간은 추정 · 시험 wf_catalog_api)
- `workflows/built/<id>/<version>/workflow.json` + 선택 파일(프로그램·결과물 틀). 앱 공식 앱과 같은 배포 방식
- 필드: title · industries · rec · time · setup · 하는 일 선언 · plan · blanks(양식 칸) · result · author · official
- 흐름(11-27 사용자 정정): Community → [다운로드] → 내 PC 목록(Workflows) → [Save] = 고정(pin) → Saved 탭. Saved = 자주 쓰는 것만 고정한 목록, 다운로드 목록과 별개. 다운로드한 것은 그 업종 탭에 공식 workflow와 섞여 보임(별도 다운로드 탭 없음, 11-27 확정)
- Saved(고정)·업종 탭 저장, API GET /api/wf-catalog · PUT /api/wf-saved · PUT /api/wf-tabs
- verify: wf_catalog_api

### F. Workflows 화면 (2~3일) — 11-27 완료 (src/apps/WorkflowsPage.jsx, 사이드바 첫 줄. Community 버튼은 자리만(꺼짐), AI 도우미는 I단계 · 시험 wf_ui)
- 시안 v3: 탭 Saved·추천·업종(+), 카드, 오른쪽 패널(단계·쿼리·시간·결과물 예시·하는 일), 크게 보기, Community 버튼 자리
- verify: wf_ui

### G. 바로 써보기 (2~3일) — 11-27 완료 (WfStart 카드 · 경과/예상 시계. 꾸러미 파일 복사는 스크립트 든 꾸러미가 생길 때(H) · 카드 내용은 agent 세션에 안 들어감: 사람이 채팅으로 답하면 agent는 카드를 모름)
- agent 고르기 → 새 대화/이어서 → agent가 먼저 말 걸기(단계 그림 + 빈칸 양식 + [이대로 시작] [단계 고치기]) → 기존 실행기
- 진행 막대에 단계별 예상 대비 경과 시간
- 꾸러미 파일을 대화 작업 폴더에 놓기
- verify: 가짜 claude 흐름 시험

### H. 결과물 틀 + 공식 workflow (4~5일) — 11-27 결과물 틀 완료, 실측 1회차 일부 (docs/specs/wf-measure-2026-11-27.md)
- 결과물 틀 = 꾸러미 result.ex (대화 글 형식 예시: ```ui 묶음·표). 패널 '결과물 예시'에 실제 화면 요소로 보임 + 바로 써보기 때 끝 단계에 '결과물 틀' 레퍼런스로 붙음 (shared/wfpack.mjs planWithResult). 공식 8개 모두
- 실측: 4개 1회 (45초~147초, 표기 범위 안), 4개는 메모리 부족으로 못 함. 카드 시간은 3회 뒤 교체 (time.measured)
- 결과물 틀(A2UI 묶음) 6종, 공식 workflow: 설정 없는 3개(회의록→할 일, 문서 요약, 폴더 구조) → 금융 3개(D1 필요)
- 실측(진짜 Claude, 승인): 각 3회 → 시간 표기 교체, 품질 점검표 통과한 것만 배포
- verify: 측정 기록 문서

### H2. agent가 Acora 화면을 설명할 수 있게 (반나절, H 뒤 — 화면이 자리 잡은 다음) — 11-27 먼저 완료 (server/agents/acora-help.md + 읽기 도구 app_help, 주제·본문 낱말 찾기)
- 11-26 사용자 보고: agent가 '단계'의 깃발 아이콘 뜻을 모름 (화면을 볼 수 없고 설명 자료가 없음)
- 방식 (Claude Code가 자기 문서로 답하는 것과 같음): 짧은 Acora 사용 안내 문서 + 앱 도구 `app_help(주제)`로 필요할 때만 읽음 (지시문에 통째로 넣지 않음)
- 화면을 바꿀 때 안내 문서도 같이 고치는 규칙

### I. Workflow 도우미 (2일, 여유 있으면 첫 배포) — 11-27 완료 (server/wfhelper.mjs · src/apps/WfHelper.jsx)
- 검색칸 옆 반짝이 아이콘 → 작은 대화창. 독립 AI(haiku, D4) 하나, 사람마다 기록 하나로 이어짐
- AI는 목록에서 고르고 설명만 (JSON {reply, picks}). 고른 것 = 카드 → 사람이 [열기]·저장·[바로 써보기]. AI에게 쓰기 도구 없음
- verify: wf_catalog_api C12 (가짜 답) · wf_ui U9

### J. Community (첫 배포 뒤): 읽기 전용 목록 → 올리기·star → 판매 — 11-27 9a(읽기 전용 목록 + 내려받기)만 완료 (server/wfcommunity.mjs · src/apps/WfCommunity.jsx)
- 11-27 오후 변경: 목록 원본 = Supabase (주인 결정: GitHub 대신, 서버에는 올린 workflow·좋아요만, 나머지는 PC). 설계·설정 순서 docs/specs/community-server-v0.md · 표 supabase/schema.sql
- 좋아요(기기 익명 신원) · 올리기(이메일 코드 로그인 → 대화에서 보낸 workflow → 검수 대기) 추가. 가짜 Supabase(tests/fake-supabase.mjs)로 시험
- 받는 것은 workflow.json 하나만 (프로그램 든 꾸러미는 검수 체계 전까지 안 받음). checkPack 통과·목록과 id·version 일치만 저장. 옛 버전 정리. 받은 것만 지우기
- 화면: 오른쪽 위 Community 버튼 → 별도 화면(업종 거르기·찾기·검수됨 표시·다운로드/받음/업데이트) · 업종 탭 아래 'Community에서 더 보기' · 패널 휴지통(받은 것만)
- 남음: 진짜 Supabase 연결 확인 · '대화 → workflow 만들기'(AI 정리) · 9c 판매
- verify: wf_catalog_api C13·C14 · wf_ui U10·U11
### K. 배포 준비 (첫 배포 직전): 설치본에 apps/ 포함, 자동 업데이트, 공개 전 점검(AGPL·저장소 정리)

## 순서·기간
- A → B → C → D → E → F → G → H (→ I)
- why: 입력칸(C)이 Mode(B)를 보여 주고, 바로 써보기(G)가 입력칸의 workflow 전환(C)과 꾸러미(E)를 씀
- 추정 A~H 약 15~21일, I +2일 (1인 기준)

## 결정 (11-26 확정)
- D1 DART 키 = 첫 실행 양식에 키 칸 (H의 금융 3개)
- DENY_RULES = 제거 (B)

## 나중에 (11-27 사용자 요청, 순서 미정)
- agent 뇌(2nd brain): agent 프로필 → 자료를 PC의 실제 agent 폴더 구조로 보여 주고 Obsidian 그래프 뷰처럼 연결 그림으로. 올리기 버튼 옆 brain graph 버튼 + 옆에 작게 '2nd brain 작동 중'. 기본 상태는 [2nd brain 작동시키기] → GitHub의 second brain 스킬 내려받기 (조사 필요). 그러면 자료 50개 제한 없앰
- workflow·Automation 편집 화면에 전체 구조를 작게 보여 주는 미니맵 (Supabase Schema Visualizer 오른쪽 아래처럼)
