# 다음 빌드 v12 계획: Community 소셜 로그인 · AI가 대화를 엶 (12-04, 아직 빌드 안 함)

방식: 갈래 하나(v12) · 작업 폴더 npm ci(링크 없음) · 닿는 시험만 → 병합 뒤 전체 시험 · v0.3.10 위에 얹음
출처: 사용자 12-04 대화 · pickle-notes idea-memo.md 아이디어 4 · 'Acora 수정·개발 메모' 1

12-04 사용자 결정
- 소셜 로그인 = Supabase가 기본으로 지원하는 공급자만 (네이버 등 custom 공급자 안 함)
- 대화끼리 = 메시지 통로가 아니라 AI가 대화를 여는 앱 행동 (herdr 방식)
- 화면 = A안: 자동으로 열지 않음. 목록 + 보낸 대화에 남는 링크
- 거둔 것: conv_send · 꺼진 대화 깨우기 (사례집 62 · 63)

진짜 claude 호출: 빌드 중 0회. 끝난 뒤 실제 확인 1~2회 (승인 받고)

## 1. 단계

### 1단계 S. Community 소셜 로그인

| # | 무엇 | 파일 | 어떻게 |
|---|---|---|---|
| S0 | 사용자 준비 | (계정) | 공급자마다 OAuth 앱 만들기 → Supabase Auth > Providers 켜기 → URL Configuration > Redirect URLs에 `http://127.0.0.1:4310/api/wf-community/oauth/callback/**` |
| S1 | 공급자 목록 | server/wfcommunity.mjs | `providers()` = `GET /auth/v1/settings`의 external에서 true인 것 중 email·phone·anonymous 뺀 이름. 10분 기억(실패 = 빈 목록, 이메일 로그인은 그대로). `GET /api/wf-community` 응답에 `providers` 칸 |
| S2 | 시작 | server/wfcommunity.mjs | `POST /api/wf-community/oauth {as, provider}` · provider ∉ providers() = 400 BAD_PROVIDER · verifier = randomBytes(32) base64url · challenge = sha256(verifier) base64url · state = randomBytes(16) hex · 메모리 표 `oauth: Map state → {as, verifier, at}` (10분 지난 것 그때그때 지움, 최대 20개) · 응답 `{url}` = `<Supabase>/auth/v1/authorize?provider=&redirect_to=<origin>/api/wf-community/oauth/callback/<state>&code_challenge=&code_challenge_method=s256` · origin = `http://127.0.0.1:<PORT>` |
| S3 | 돌아옴 | server/wfcommunity.mjs · server.mjs | `GET /api/wf-community/oauth/callback/<state>?code=` · 표에서 꺼내며 지움(없음 = "로그인 시간이 지났어요. 앱에서 다시 눌러 주세요") · `?error_description` = 그 글 한 줄 · `POST /auth/v1/token?grant_type=pkce {auth_code, code_verifier}` → setSess(as, 'email', s) → broadcastSse `WF_COMMUNITY_LOGIN {as}` → HTML 한 장(글 한 줄, 외부 자원 없음, 값은 escape) |
| S4 | 예외 한 곳 | server.mjs | 이 GET은 읽기 요청이라 쓰기 규칙(JSON + 같은 출처)에 안 걸림. 대신 상태를 바꾸는 유일한 GET → 주석 한 곳에 근거: verifier는 서버 메모리에만 · state 한 번 · 10분. Host 검사(127.0.0.1·localhost)는 그대로 통과 |
| S5 | 세션 뜻 | server/wfcommunity.mjs | 저장 열쇠 'email' 그대로 = "로그인한 계정". 문구 '이메일로 로그인해 주세요' → '로그인해 주세요' (4곳 안팎). me.email 없으면 '' |
| S6 | 화면 | src/apps/WfUpload.jsx · wf css | email 단계: 코드 받기 아래 공급자 버튼 줄 `[data-wfc-oauth=<이름>]` (아이콘 + title=이름. google·github·kakao·apple·discord 등 단색 모양 5~6개, 그 밖 = 열쇠 아이콘) · 누름 → POST → `window.open(url)` (데스크톱 = 시스템 브라우저, 기존 처리) → 그 버튼 기다림 · SSE WF_COMMUNITY_LOGIN(내 as) → 목록 다시 읽고 닉네임 있으면 onDone, 없으면 nick 단계 · providers 빈 목록 = 줄 없음 |
| S7 | 계정 표시 | src/apps (계정 칸) | me.email '' 이면 닉네임만 (빈 괄호·빈 줄 없게) |

시험 (1단계)
- tests/fake-supabase.mjs: `/auth/v1/settings {external:{email:true, google:true, github:false, kakao:true}}` · `/auth/v1/authorize` → 302 `redirect_to?code=<c>` (challenge 기억, `?deny=1`이면 error_description) · `/auth/v1/token?grant_type=pkce` → sha256(verifier) = challenge일 때만 세션, 코드 한 번만 · 이메일 없는 사용자(kakao)
- tests/wf_catalog_api.mjs (또는 새 wf_oauth_api.mjs): O1 providers = google·kakao · O2 없는·꺼진 공급자 400 · O3 시작 → authorize → 콜백 → me·SSE · O4 state 틀림·두 번째 사용 = 오류 장 · O5 10분 지남(시계 주입) · O6 verifier 불일치 거절 · O7 kakao = me.email '' · 닉네임 흐름 · O8 이메일 코드 로그인 그대로
- tests/wf_account_ui.mjs: U1 버튼 = providers만 · U2 누르면 open 요청 주소 · U3 SSE 뒤 nick 단계 · U4 providers 없음 = 줄 없음

### 2단계 M. AI가 대화를 엶 — 서버

| # | 무엇 | 파일 | 어떻게 |
|---|---|---|---|
| M1 | 도구 정의 | server/agents/apptools.mjs | `conv_list {agent?}` · `conv_open {text, agent?, conv?}` · `conv_read {conv, wait?}` 설명은 terms.mjs 뜻 한 줄씩(4,096자 제한 시험 T8). AUTO_TOOLS에 conv_list·conv_read (읽기) · conv_open은 안 넣음 = 권한 모드를 따름 (수동 = 승인 카드, 자동 = 바로). READONLY_TOOLS에는 셋 다 안 넣음 |
| M2 | workspace 창구 | server/agents/workspace.mjs → server.mjs setTools | createAppTools에 `convs: {list, open, read}` 넘김 (propose·show·start와 같은 방식) |
| M3 | list | workspace.mjs | 주인 대화 중 일반 대화만(옛 workflow 전용·Automation 전용 대화 뺌 = 화면 목록과 같은 거름) · 최근 50개 · `{id, title, agent 이름, state: working|waiting|idle, updatedAt}` · agent 주면 그 agent 것만. 상태 원본 = 기존 procs(busy·pending) |
| M4 | open | workspace.mjs | 대상 풀이: conv 있음 = ownConv(같은 주인) · 자기 대화 = 거절 · 전용 대화 = 거절 / conv 없음 = agent(id, 없으면 지금 대화의 agent, 기본 비서면 기본 비서)로 newConv(owner, projectId) → `say(conv, text, owner, undefined, '', {viaConv: 보낸 대화 id})` · 결과 글 = `대화 id · 제목 · 링크 acora:conv/<id>` · text 빈 글·32KB 넘음 = 거절 · 기다리지 않음 |
| M5 | 일하는 대화에 넣기 | workspace.mjs | 사람이 일하는 대화에 말했을 때와 같은 처리(say → run의 기존 차례 기다림) 그대로. 따로 규칙 없음 — 빌드 첫날 사람 경로가 실제로 어떻게 되는지 시험으로 고정 |
| M6 | read | workspace.mjs | ownConv · `{state, title, messages: 최근 사람·AI 글 10개(글만, 조각은 이름 한 줄, 단계 뺌)}` · 전체 16KB 상한(뒤에서부터 채움, 자르기 = 단계와 같은 clip) · wait: 그 대화가 쉴 때까지(기존 턴 끝 신호에 걸음) 최대 10분, 넘으면 state 그대로 돌려줌 · 보낸 대화가 중단되면 기다림도 끝 |
| M7 | viaConv | workspace.mjs (say extra) · 메시지 API | 글에 `viaConv` 한 칸 저장(viaApp과 같은 자리). 읽기 API가 `viaConvTitle` 붙여 줌(대화가 지워졌으면 없음) |
| M8 | AI에게 알림 | apptools.mjs 지시 한 줄 | "다른 agent에게 맡기거나 새 대화로 나눌 일 = conv_open. 연 대화는 답에 링크로 적는다" (엔진 이름 없이, X10a 시험 규칙) |

시험 (2단계)
- tests/conv_tools_api.mjs (새, 가짜 엔진): C1 list 내 것만·전용 대화 빠짐·상태 · C2 open 새 대화 같은 agent · C3 다른 agent = 그 agent의 cwd·지침으로 세션 시작(starts 기록) · C4 기존 쉬는 대화 = 이어 열림(resume) · C5 일하는 대화 = 사람 경로와 같은 결과 · C6 viaConv 저장·viaConvTitle · C7 남의 대화·남의 agent·없는 id·자기 대화·전용 대화 거절 · C8 read 글·상한 · C9 wait 끝남 / 10분(시계 주입) / 보낸 쪽 중단 · C10 수동 모드 = conv_open 승인 카드, 자동 모드 = 바로
- 골든: tests/fixtures/claude-args-golden.json · codex-thread-golden.json · caps_engine K1 (AUTO에 2개 더함) · engine_codex X10a(지시문에 엔진 이름 없음) · terms_check T8

### 3단계 M. 화면 (A안)

| # | 무엇 | 파일 | 어떻게 |
|---|---|---|---|
| V1 | 보낸 대화 칩 | src/slots/ChatMessage.jsx · chatMessage.css | 사람 글의 기존 via 줄(`cm-via`)에 viaConv일 때 = 대화 아이콘 + 보낸 대화 제목, 누르면 openConv(viaConv). `[data-via-conv=<id>]` · 제목 없음(지워짐) = 아이콘만, 안 눌림 |
| V2 | 대화 링크 | src/slots/ChatMessage.jsx | 주소 종류 `acora:conv/<id>` 더함(지금 acora:artifact 하나) → 한 줄 칩(제목, 누르면 openConv). 모르는 id = 글 그대로 |
| V3 | 도구 이름 | src/slots/ApprovalCard.jsx TOOL_WORD | conv_list '대화 목록' · conv_open '대화 열기' · conv_read '대화 읽기'. 승인 카드 본문 = "○○ agent에게 새 대화: <글 첫 줄>" / "<대화 제목>에: <글 첫 줄>" (toolWhat) |
| V4 | 목록 | (바꿀 것 없음) | 새 대화는 CONVS_UPDATED로 왼쪽 목록에 생기고 일하는 중 표시·안 읽음 점·알림은 기존대로. 자동으로 열지 않음 |

시험 (3단계)
- tests/chat_html_ui.mjs 또는 새 conv_open_ui.mjs: V1 칩 보임·누르면 그 대화 · 지워진 대화 = 안 눌림 · V2 링크 칩·누름 · V3 승인 카드 문장 · V4 목록에 생김·화면은 안 바뀜

### 4단계 마무리

1. 닿는 시험 전부 → main 병합(되돌리기 태그 pre-v12-merge) → 전체 시험 → dev push
2. 문서: 이 파일에 결과 절 · README(공개용 초안)에 두 기능 한 줄씩
3. 앱 재시작 = 물어보고
4. 실제 확인 (사용자와): S0 뒤 로그인 한 번 · "○○ agent에게 새 대화로 맡겨" 한 번(진짜 claude 승인 뒤) → 기록
5. 릴리스 v0.3.11 = 따로 결정

## 2. 미룸 (이번 빌드 아님)

- M0 관문(진짜 claude 약 2회): Claude 자체 세션 메시지가 Acora 세션에 닿는지 · `--name` 반영 · mod 훅
- 닿으면 그때: 세션 이름 = 대화 제목 · 받은 엔진 메시지 기록 · 열린 대화 세션 유지. conv_open(기존 대화)과 길이 둘이 되는지 다시 점검
- B안: 옆 패널에 '이 대화가 연 대화' 탭 (원본 = viaConv, A 위에 얹을 수 있음)
- 네이버 로그인 (Supabase 기본 공급자 아님)

## 3. 물구멍 점검 (계획 단계)

- 구조에 맞음
    - 공급자 목록 = Supabase 한 원본 · 브라우저 열기 = 기존 바깥 주소 처리 · 세션 = 기존 자리
    - 대화 열기 = 사람 행동과 같은 길(newConv · say) · 새 글 종류 없음 · 상태로 갈리는 규칙 없음(M5)
    - via = 기존 via 줄 · 링크 = 기존 acora: 주소 종류에 하나 · 도구 창구 = propose·show·start와 같은 방식
    - 대상 = id로만
- 예외 하나: S3 콜백 GET (S4)
- 지켜볼 것
    - conv_open을 AUTO에 안 넣은 것 = workflow_start(AUTO)와 다름. 근거: workflow_start는 주인이 이미 본 workflow를 이 대화에서 돌림, conv_open은 다른 agent의 권한으로 새 일을 시작. 쓰다가 번거로우면 사용자 규칙(rules.json)으로 허용 가능
    - M8 지시 한 줄이 '말로 막기'가 되지 않게: 링크가 답에 없어도 목록·via 칩으로 찾을 수 있음(지시는 편의)

## 4. 위험 · 한계

- AI가 연 대화가 또 대화를 열 수 있음: 상한 없음(Claude·herdr에 없음). 보이는 곳 = 목록의 일하는 중·알림·대화마다 중단·기존 사용량 한도
- 동시에 도는 세션 수만큼 메모리 (세션 하나 크기 안 잼)
- Acora 앱·PC가 꺼져 있으면 열 수 없음 → 원격 실행기 범위
- 공급자가 이메일을 안 주면 이메일 로그인 계정과 다른 사용자가 됨 (닉네임 따로)
- Redirect URL은 포트 4310 고정: 다른 포트로 띄운 앱에서는 소셜 로그인 안 됨 (시험은 가짜 Supabase)

## 5. 물구멍 점검 2차 (12-04, 위 표보다 이 절이 우선)

| # | 고칠 곳 | 왜 | 고친 안 |
|---|---|---|---|
| P1 | M1 conv_open만 AUTO_TOOLS에서 뺌 | 이 경우에만: 앱 도구는 모두 앱 자체 허용, workflow_start도 '주인이 누른 것과 같음'으로 허용 | conv_open도 AUTO_TOOLS. 연 대화가 하는 일은 그 대화의 권한 모드가 다룸 (C10 시험 = 자동 허용 확인으로 바꿈) |
| P2 | M8 지시 한 줄 + V2 `acora:conv` 링크 | 말로 막기: 보낸 대화에 남는 연결이 AI의 글에 달림 + 주소 종류 하나 더 | 도구 → 카드(이미 있는 길: workflow_upload_draft → show 카드). conv_open이 보낸 대화에 '연 대화' 카드 글 하나(제목 · agent, 누르면 이동). M8 · V2 지움 |
| P3 | M7 `viaConv` 칸 | 버전마다 추가: 이미 viaApp·appSource가 있고 종류가 늘 때마다 칸이 늚 | 보낸 곳 형식 하나 `from: {kind:'app'|'conv', id, source?}`. 새 글은 from만 씀 · 옛 viaApp은 읽을 때 한 곳에서 같은 모양으로(옛 글 읽기 함수, shared) · 화면 via 줄은 from만 봄. 규모: workspace say · 메시지 읽기 · ChatMessage via 줄 · 앱 채팅 시험 |
| P4 | S6 공급자 아이콘 5~6개 표 | 원본 둘 + 버전마다 추가: 'Supabase 한 원본'이라면서 앱에 공급자 이름 표 | 아이콘 표 없음. 버튼 = 공급자 이름 글자(Supabase가 준 이름, 첫 글자 대문자) + 공용 아이콘 하나 |
| P5 | M4 글 32KB · M6 10개·16KB | 원본 둘: 사람 글·단계에 이미 크기 규칙이 있는데 새 숫자 | open의 글 = 사람이 대화에 보내는 글과 같은 검사 한 곳 · read 크기 = 단계 자르기 상수(STEPS_MAX) 그대로 |
| P6 | S2 표 최대 20개 | 없는 문제: 10분 뒤 지워지는 표, 이 PC에서만 접속 | 상한 지움 |

표현 바로잡기
- "포트 4310 고정"은 틀림: 데스크톱은 4310이 쓰이는 중이면 아무 포트로 뜸(desktop/main.cjs 51줄) → Redirect URLs를 `http://127.0.0.1:*/api/wf-community/oauth/callback/**`로 (포트 자리 `*`). 착수 전 확인 1건: Supabase가 포트 자리 `*`를 받는지. 안 받으면 4310 한 줄 + 다른 포트에서는 버튼 누를 때 한 줄 오류
- S5 저장 열쇠 'email' = 이름과 뜻이 다름: 열쇠는 두고(옛 로그인 유지) 코드에서 이름 하나(`ACCOUNT = 'email'`)로만 부름
