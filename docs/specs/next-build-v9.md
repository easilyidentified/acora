# 다음 빌드 v9 계획: 아티팩트 = Claude와 같게 · Workflows 계정·닉네임 · 올리기 고침 (12-04, 아직 빌드 안 함)

시안(계정·닉네임): https://claude.ai/artifact/Cg36V5Lrej7bPfYqgoosCo (보드 1 이메일 · 2 코드 · 3 닉네임 · 3-1 이미 쓰는 이름 · 4 올리기 창 · 5 설정 > 계정)
방식: 갈래 하나 · 작업 폴더 npm ci(링크 없음) · 닿는 시험만 → 병합 뒤 전체 시험 · v8 위에 얹음 (0.3.9 미출시 → v9까지 묶어 출시)
전제: v8 병합 끝남(e9c151b) · Supabase 003 실행 끝남

12-04 사용자 결정
- 아티팩트 인터넷 끊김 격리 원칙 없앰. 접속 허용 = Claude 아티팩트와 같은 목록
- 아티팩트 지침 = Claude 지침 4주제(pages·design·editorial·diagrams) 영문 원문 그대로. 기존 한국어 지침은 지움
- 인터넷 없을 때 대비(/lib 재료 안내)는 두지 않음 = 구멍 막기 (사례집 47)
- 닉네임 = 계정에 하나 (가입 때 정함, 설정에서 바꿈). workflow마다 적는 칸 없음
- 익명 없음 (문제가 생기면 올린 사람을 특정해야 함)
- 로그아웃 = 설정 > 계정에만 (올리기 창 계정 칩 = 설정 > 계정으로 감)
- 편집기 Ctrl+U 밑줄 넣음 (`<u>`)
- 임시 저장 = 자동

## 1. 항목

### A. 아티팩트 = Claude와 같게

| # | 무엇 | 어떻게 |
|---|---|---|
| A1 | 접속 허용 | `shared/blockcsp.mjs` artifactCsp 한 곳: script-src = cdnjs.cloudflare.com · cdn.jsdelivr.net/npm/ · cdn.jsdelivr.net/pyodide/ · cdn.jsdelivr.net/gh/python-visualization/ · unpkg.com · cdn.tailwindcss.com · code.jquery.com · cdn.plot.ly · style-src fonts.googleapis.com · font-src fonts.gstatic.com · img·media = data: blob: · connect-src = fonts.gstatic.com만 (실측 12-04: Claude 아티팩트에서 cdnjs 스크립트 = 됨, fetch cdnjs·jsdelivr npm·jsdelivr pyodide·unpkg·example.com = 막힘, fetch fonts.gstatic = 200, 바깥 이미지 = 막힘) · form-action 막음. `/lib/`는 그대로 허용 (A4). connect-src는 빌드 첫 단계에 Claude 아티팩트에서 실측(시험 페이지가 CDN fetch 성공 여부를 화면에 씀)한 결과 그대로. 시험: artifactCsp의 호스트가 pages.md 원문에 모두 있는지 (사본 어긋남 감지) |
| A2 | 지침 원문 | `server/agents/artifact-guide/{pages,design,editorial,diagrams}.md` = Claude 원문 그대로 (맨 위 한 줄 = 가져온 날짜). `artifact_guide({topic})` = Claude guide와 같은 주제 이름. topic 없으면 주제 목록. `artifact-guide.md`(한국어) 삭제 |
| A3 | Acora 고유 사실 | 지침 원문에 끼우지 않음. 도구 설명·시스템 지시(apptools.mjs)에만: artifact_save · Acora.data(저장한 아티팩트만) · artifact_check(한 번 보기). "인터넷 막힘·/lib" 문장 삭제 |
| A4 | /lib | 서버는 계속 내어 줌 = 저장된 아티팩트 57개가 참조하는 데이터. 지침·도구 설명에서는 안내하지 않음 |
| A5 | 갱신 절차 | 원본은 `-p`에서 못 읽음 → 대화형 Claude Code 세션에서 guide 4주제를 다시 받아 덮어쓰기 한 가지 (README 개발 절에 한 줄) |

### B. Workflows 계정·닉네임

| # | 무엇 | 어떻게 |
|---|---|---|
| B1 | 닉네임 원본 하나 | Supabase 새 표 `profiles(id = auth.users.id, nickname)`. 같은 이름 금지(대소문자 무시, 유일 색인) · 2~20자 · Acora·공식·Claude·Anthropic 같은 이름 금지(002 규칙 재사용). 읽기 공개(nickname만), 쓰기 = 자기 행만 |
| B2 | 목록 이름 | 서버가 workflows를 읽은 뒤 그 author_id들로 profiles를 한 번 더 읽어 붙임 (복사 없음 → 바꾸면 모든 workflow에 바로. FK·PostgREST 연결 기능에 기대지 않음 = 닉네임 없는 옛 작성자 행이 있어도 됨, 점검 12-04 3차). `author_name` 칸은 안 씀(0.3.8 목록 호환 때문에 칸은 남김, 옛 앱에는 이름 빈칸). 꾸러미 `pack.author`·임시 저장 fields.author·cleanFields author도 삭제 → 받기·패널도 profiles에서 읽음 (점검 12-04) |
| B3 | 올리기 막음 | insert guard: profiles 행이 없으면 거절 ('닉네임을 먼저 정해 주세요') |
| B4 | 가입 화면 | 시안 1~3: 이메일 → 코드 6칸 → 닉네임(닉네임이 없는 계정 = 서버 me.nickname 없음. 로그인 직후든 이미 로그인된 상태에서 올리기를 누를 때든 같은 단계, 점검 12-04 2차) (아바타·카드 미리보기 실시간). 오류 = 서버 오류 코드대로 한 줄: 같은 이름 = '이미 쓰는 닉네임이에요.' · 금지 이름 = '쓸 수 없는 닉네임이에요.' (점검 12-04) |
| B5 | 올리기 창 | 닉네임 칸 삭제 · 이메일 줄 → 계정 칩(아바타 + 닉네임) = 누르면 설정 > 계정 · 로그아웃 없음 |
| B6 | 설정 > 계정 | 'Community 계정' 줄 → 닉네임 [바꾸기] · 이메일(자물쇠, 나만 보임) · 로그아웃. 내가 올린 것 목록은 올리기 창에 이미 있음 → 설정에 다시 두지 않음 (점검 12-04) |
| B7 | 남은 이메일 | 올린 1건의 author_name(이메일) 비움 (SQL 004에 포함) |

### C. 편집기 = Obsidian처럼

| # | 무엇 | 어떻게 |
|---|---|---|
| C1 | 켜고 끄기 | MdEditor `wrap` → 문서 구조(lezer 구문 나무)로 그 자리가 이미 굵게·기울임·취소선·코드인지 봄 → 있으면 기호 뺌, 없으면 붙임. 글자 비교로 추측하지 않음 |
| C2 | Ctrl+U | `<u>…</u>` 켜고 끄기 (같은 함수) · 툴바에 밑줄 단추 |
| C3 | 밑줄 보이기 | md 화면 설정 한 곳(D1)에서 html 중 `<u>`만 받음. 다른 html은 지금처럼. 편집기 라이브 모드도 `<u>` 표시를 숨기고 밑줄로 (점검 12-04) |

### D. ~ 하나에 취소선 (앱 전체)

| # | 무엇 | 어떻게 |
|---|---|---|
| D1 | md 설정 한 곳 | `src/md.js` (새): `MD_PLUGINS = [[remarkGfm, { singleTilde: false }], 밑줄]`. 대화·생성형 UI 2곳·플러그인·agent 소개 5곳이 이것만 씀 → `~~글~~`만 취소선. 편집기(lezer)는 원래 `~~`만 인식 (코드 확인 12-04) → 고칠 것 없음 |

### E. 평균 소요 시간 = 분~분

| # | 무엇 | 어떻게 |
|---|---|---|
| E1 | 형식 | pack `time = {min, max}`(둘 다 선택, 1~600, min ≤ max) 또는 null(요청에 따라 다름). `timeOf` 한 곳. Supabase `time_min`·`time_max` 칸 그대로 |
| E2 | 보이는 글 | 한 함수: 25~40분 · ~40분 · 25분~ · 요청에 따라 다름. 카드·패널·미리보기가 같이 씀 |
| E3 | 입력 | [ ] ~ [ ] 분 + [요청에 따라 다름] |
| E4 | 올린 1건 | time 40 → {max: 40} (예전 화면 '~40분'과 같은 뜻). 칸(time_min·time_max)과 pack.time 둘 다 (SQL 004) |

### F. 올리기 목록 = 대화 속 workflow

| # | 무엇 | 어떻게 |
|---|---|---|
| F1 | 규칙 하나 | 목록 = 대화의 plans 전부 (AI가 만든 판 포함). 올라갈 모양(지금 올릴 때 빈칸을 비우는 함수 그대로)이 같은 판은 한 줄 = 가장 먼저 만든 판 |
| F3 | 있는 임시 저장 | 이 PC에 1개(wf_drafts/PLAN-1796288961805-6967). 5단계에서 합쳐지는 판이면 남는 판 id로 한 번 옮김 (규칙 없음, 일회 정리) |
| F2 | 결과 | AI가 만든 workflow는 실행 전에도 보임 · 빈칸만 채워 시작한 판은 원본 줄로 합쳐짐 · 단계를 고친 판은 따로 보임 |

### G. 채팅에서 올리기 양식 채우기

| # | 무엇 | 어떻게 |
|---|---|---|
| G1 | 앱 도구 | `workflow_upload_draft({planId, title, summary, types, time, readme})` → 있는 임시 저장(PUT draft)에 씀 (새 저장소 없음). planId = 이 대화의 workflow (F1 목록). 임시 저장에 판 번호 rev: PUT은 base rev를 받고 다르면 409 → 열린 창은 최신을 다시 읽음 (AI·자동 저장이 서로 덮지 않게, 점검 12-04) |
| G2 | 카드 | 대화에 [올리기 창 열기] 카드 → 그 workflow가 골라지고 채워진 창. 올리기는 사람이 누름 (AI가 직접 올리지 않음) |
| G3 | 지시 | 도구 설명: 사람이 올리고 싶다고 할 때만. 소개 글 기본 ## 5개 형식 |

### H. 자동 임시 저장

| # | 무엇 | 어떻게 |
|---|---|---|
| H1 | 저장 | 사람이 고칠 때(edit)만 1.5초 뒤 있는 PUT draft (고르기만 해서 채워진 칸은 저장 안 함, 점검 12-04 2차) · 창 닫을 때 한 번 더 |
| H2 | 화면 | [임시 저장] 단추 삭제 → 아래 줄 '저장됨 14:20' (실패 = 오류 한 줄) |

### I. 코드 상자 복사

| # | 무엇 | 어떻게 |
|---|---|---|
| I1 | 복사 단추 | 코드 상자 오른쪽 위 복사 아이콘 (Claude 앱처럼) → 상자 글 그대로 클립보드 · 누르면 체크 1.5초 |
| I2 | 한 곳 | D1 md 설정 모듈이 `pre` 부품도 같이 내보냄 → 대화·생성형 UI·플러그인·agent 소개·workflow 소개가 모두 같은 코드 상자 (workflow 소개의 빈 ```workflow 블록은 지금처럼 따로) |

### J. 입력 중인 글 자동 저장

| # | 무엇 | 어떻게 |
|---|---|---|
| J1 | 원인 | 입력 글이 대화 화면 부품 상태(useState)에만 있음 → 다른 페이지로 가면 부품이 사라지며 지워짐 |
| J2 | 저장 | Composer 안 한 곳: 이 PC localStorage에 입력칸별 글 · 바꿀 때 저장 · 보내면 지움. 열쇠 = 입력칸 정체 = 있는 붙이는 길 열쇠(slot = convId 또는 attachKey) + 곁 입력칸이면 'btw:' (대화 칸과 btw 칸이 같은 convId를 씀, 점검 12-04 3차) → 대화·시작·btw 세 칸이 저절로 같이 |

### K. 위치로 가는 단추 (링크)

| # | 무엇 | 어떻게 |
|---|---|---|
| K1 | 구분 기준 | 단추 = 가는 곳이 있는 주소. 웹 주소(기본 브라우저, 있음) · Acora 항목 acora:artifact 등(있음) · PC의 파일·폴더(새로, 작업 폴더 밖도). 단추 없음 = 명령·코드 → 코드 상자 + 복사(I). 엔진(Claude Code)이 PC 어디든 보므로 Acora도 줄이지 않음 (12-04 사용자 지적) |
| K2 | PC 경로 링크 | 표준 `file:///C:/…` 링크 → urlTransform이 file: 을 남기고 a 부품이 파일 링크 칩(폴더·파일 아이콘 + 이름). 누름 = 새 IPC `revealPath(abs)`: 있으면 폴더 = 열기, 파일 = 고른 채 탐색기. 없으면 '찾을 수 없는 위치' 한 줄. 받는 주소 = 호스트가 빈 file 주소(file:///…) 하나 → fileURLToPath로 경로 (Windows C:\… · Mac /Users/… 둘 다). 호스트가 있는 file://다른컴퓨터/… 와 \\…·//… 경로는 거절 (탐색기가 그 컴퓨터에 로그인 정보를 보낼 수 있음, 점검 12-04 2·3차). 파일 실행은 안 함 (AI가 만든 링크로 프로그램이 실행되지 않게) |
| K3 | 한 곳 | 있는 revealWork = 작업 폴더 경로 풀기 + 같은 revealPath (열기 함수 하나) |
| K4 | 지시 | 시스템 지시의 링크 문장(acora:artifact)과 같은 문장에: PC 파일·폴더를 알려 줄 때는 file:/// 링크 (규칙 하나). 글 속 경로 모양을 추측해 링크로 바꾸지 않음 |

### L. 켜짐 색 규칙 하나 (12-03 미뤄 둔 질문 포함)

| # | 무엇 | 어떻게 |
|---|---|---|
| L1 | 원인 | 눌린 상태(aria-pressed + .on) 하나에 성격이 다른 단추가 섞임: 왼쪽 메뉴는 접혔을 때, 오른쪽 패널은 열렸을 때 칠해져 뜻이 반대 |
| L2 | 규칙 | 보이는 것·크기만 바꾸는 단추 = 색 없음, aria-expanded (화면이 이미 상태를 보여 줌). 고른 것·켜 둔 모드·항목 상태 = 색 있음, aria-pressed |
| L3 | 색 없앰 | 왼쪽 메뉴 data-side-fold · 오른쪽 패널 data-side-toggle · 아티팩트 AI 패널 data-panel-toggle · 설정 aw-me · 크게/작게 data-big-btn·data-plan-full·data-prop-big·data-wf-big · 진행 줄 손잡이 .pl-fold (테두리·접힘 경고색도 없앰, .ib로 = 12-03 질문 답) |
| L4 | 색 유지 | 목록/갤러리 · 입력칸 workflow 모드 · 간단히 보기 data-plan-simple · 메모 모드 · 위젯 코드 보기 · 읽어 주기 중 · Saved 저장·좋아요 · 여기서 확인(pause) · 질문 카드 고른 답 · 옆 창에 열린 아티팩트 카드 · 작업 유형 칩 |
| L5 | 한 곳 | agent.css .ib 켜짐 규칙은 aria-pressed만 칠함 (.on 클래스로 칠하지 않음) → 단추 쪽은 속성만 고름 |

### M. 긴 글 붙여넣기 = 첨부

| # | 무엇 | 어떻게 |
|---|---|---|
| M1 | 기준 | 붙여넣은 글이 기준 크기 이상이면 입력 글 대신 첨부 칩. 기준 = 0단계에서 claude.ai 입력칸에 붙여넣어(보내지 않음) 첨부로 바뀌는 크기를 실측한 값 하나 (shared/parts.mjs 상수). 실측 12-04 = 글자 수 4096 이상 (4095 = 입력 글, 줄 수는 따로 기준 없음: 468줄·4101자에서 바뀜) |
| M2 | 조각 | 새 종류 없음: 있는 quote 조각 {text, source: '붙여넣은 글'} (붙이는 길 acora:attach 그대로) → 칩 미리보기·AI에게 펼치기·복사가 이미 있음. 칩을 누르면 글 전체 보기 |
| M3 | 상한 | 조각 상한 PART_BYTES_MAX(256KB) 그대로. 넘으면 오류 한 줄 |
| M4 | 같은 종류 | 대화 칸·시작 칸·곁 입력칸(btw) 모두 Composer 한 곳의 붙여넣기 처리 |

### N. 맨 아래로 단추 + 답하는 중 표시

| # | 무엇 | 어떻게 |
|---|---|---|
| N1 | 단추 | useStickToBottom이 '아래에 붙어 있음'을 상태로 내보냄 → 떨어져 있으면 입력칸 위 가운데 둥근 ↓ 단추 (Claude처럼). 누르면 toBottom |
| N2 | 답하는 중 | 같은 단추 하나: 떨어져 있고 AI가 답하는 중이면 ↓ 대신 움직이는 점 3개 (누르면 똑같이 맨 아래). prefers-reduced-motion = 움직임 없는 점 |
| N3 | 같은 종류 | 이 훅을 쓰는 3곳(대화 · Sub Agent · btw) 모두 같은 부품 JumpBottom |

### P. agent 페이지 첫 입력칸 넓이 (v6 U3)

| # | 무엇 | 어떻게 |
|---|---|---|
| P1 | 넓이 | 원본 = composer.css --cmp-w·--cmp-plan-w 한 곳. agent 페이지(.pp-new)에서만 두 값을 열 넓이로 → 아이콘 줄도 같이 벌어짐, workflow를 켜도 넓이·아이콘 자리 그대로. 대화 탭 760 그대로 (v6 계획 그대로) |

### Q. 옛 첨부 경로 읽는 곳 확인 (v6 U6 ②)

| # | 무엇 | 어떻게 |
|---|---|---|
| Q1 | 확인 | 옛 첨부 경로 바꾸기 attPath는 AI에게 펼칠 때(workspace.mjs 244줄) 한 곳에만 걸림 → 조각 path를 읽는 다른 곳(PartCard 미리보기·복사·열기)을 모두 찾아 같은 함수를 거치게. 바꿀 곳이 없으면 시험만. 결과 12-04: 조각 path를 읽는 곳 = AI에게 펼칠 때 한 곳뿐(화면은 media 번호·이름만, path는 툴팁) → 바꿀 곳 없음, plan_engine G18·parts_api K10이 이미 시험 |

### R. 데이터 폴더 [열기]

| # | 무엇 | 어떻게 |
|---|---|---|
| R1 | 단추 | 설정 > 데이터 폴더 줄에 [열기] → K와 같은 메인 함수 revealAbs (화면은 경로를 주지 않음: 백업 폴더 열기처럼 메인이 아는 데이터 폴더, 다리 openData) (바탕화면 앱 다리만, 브라우저 모드는 단추 없음 = 백업 줄과 같은 규칙) |

### S. 아티팩트 창·고치기 (12-04 사용자)

원인(확인)
- 버튼 차이: ArtWindow.jsx 26줄이 저장한 것 = DashWindow(도구 = 기본 앱에서 보기·닫기만), 답 안 블록 = BlockWindow(크게 보기·메모·AI 패널)로 가름
- 움직임 다시 돎: AgentWorkspace.jsx 689줄 `key={panel.key}` = 아티팩트를 바꿀 때마다 창 전체를 새로 만듦 → shell.css 140~141 들어오는 움직임이 다시 돎
- 버벅임(추정): 들어오는 움직임 = margin-right 애니메이션 → 매 프레임 대화 칸 전체 다시 배치
- 빈 '아티팩트' 대화: 아티팩트 탭 AI 패널이 기억한 대화가 없으면 열자마자 POST /api/dashboards/:id/conv(workspace.mjs dashConv)로 만듦
- 큰 아티팩트를 AI가 못 고침: artifact_read = HTML 전체 한 번에(Claude Code 도구 결과 약 25k 토큰에서 잘림) · artifact_save = 고친 전체를 도구 입력으로(출력 길이 한도). 서버 상한 2MB는 걸리지 않음
- 우회로 생긴 문제: 마케팅봇이 아티팩트 파일을 직접 덮어씀 → 버전 v1 빈 화면 · 화면 알림 없음
- 뿌리(물구멍 점검 12-04 4차): 엔진(Claude Code Read·Edit)은 큰 파일도 나눠 읽고 일부만 고칠 수 있음. 막은 것은 Acora 지시("고친 HTML 전체를 artifact_save로")와, 파일이 바뀌어도 Acora가 모르는 것(기록·알림 없음) 두 가지

| # | 무엇 | 어떻게 |
|---|---|---|
| S1 | 저장한 것도 대화 옆 창에서 고침 | DashWindow 도구 줄 = ArtTools [크게 보기][기본 앱에서 보기][메모][AI 패널][닫기] ([agent에 저장]만 없음) · 메모·AI 패널 조건 하나 = 이 대화의 agent가 그 아티팩트의 agent이고 주인(dashboard.projectId === 대화 agentId · mineIds). 다른 agent 것·기본 비서 대화 = 보기 도구만(고칠 agent가 없음) · iframe = /raw?pick=1 · AI 패널 = BlockWindow와 같은 FixComposer · 보내기 = 이 대화에 글 + ctx {kind:'artifact', id} (HTML 인용 조각 없음) · 서버는 이미 있는 ctxNote가 맥락을 붙임 · 바뀌면 S6 알림 → 창이 다시 읽음 |
| S2 | 크게 보기 부품 하나 | ChatMessage ArtifactBlock 안 cm-big 덮개를 BigView({title, srcdoc\|src})로 꺼냄 → 블록(srcdoc)·저장한 것(/raw 주소)이 같이 씀 |
| S3 | 움직임은 처음 열 때만 | AgentWorkspace: 바깥 칸 `.aw-artpanel`(오른쪽에서 들어옴) + 바로 아래 `.aw-artbody`(본문 m-panel-body)는 panel이 있는 동안 그대로(key 없음) · 그 안의 ArtWindow만 key={panel.key}로 바뀜 = 움직임 없이 화면만 바뀜 · ArtWindow 두 창은 바깥 칸을 그리지 않음(지금 각자 그리는 `aw-artpanel aw-artwin` 삭제) · shell.css `.aw-artpanel > *` 규칙이 .aw-artbody에만 걸림 · 닫았다 다시 열면 다시 움직임 |
| S4 | 열 때 버벅임 | 4-2단계 준비의 실측 3 결과대로. 배치가 원인이면 m-panel-in = translate(패널만 오른쪽에서) · 대화 칸 폭은 한 번에 바뀜. .csp·.av-panel·.aw-artpanel 같은 규칙 하나(shell.css 140~141). 배치가 원인이 아니면 그 원인만 고치고 이 표에 적음 |
| S5 | '아티팩트' 전용 대화 없앰 | 아티팩트 탭 PanelChat 대화 고르는 순서 하나 = 기억한 대화 → 만든 대화(dashboard.convId) → 새 대화('' = 첫 말을 보낼 때 생김). 기억·만든 대화가 지워졌거나 다른 agent 것이면 다음 차례로 (PanelChat 107줄 pick('') 대신 같은 순서를 다시 탐) · convId는 저장할 때 원본에서 정함: artifact_save는 사람이 여는 대화(surface agent·workflowId 없음)일 때만 convId를 적음 (Automation 실행 대화에서 만든 것 = 없음) · 기존 데이터: Automation 대화를 가리키는 convId가 있으면 그 칸만 지움(일회, 4-2단계 준비에서 개수 확인) · 삭제: DashboardTab dashConv · projects.mjs `/conv` 길 · workspace.mjs dashConv·dashNote·conv.dashboardId 때 addDirs (폴더 접근은 S6이 agent 전체로) · 남김: PanelChat 144줄 옛 dashboardId 대화 정렬 · projects.mjs 348줄 · 이미 있는 '아티팩트' 대화는 지우지 않음 |
| S6 | 고치기 = 엔진 자기 도구로 파일을 | 아티팩트 파일(agents\\<이름>\\artifacts\\<제목>\\index.html)이 원본. AI는 엔진의 읽기·고치기 도구로 그 파일을 직접 고침(새 도구 없음) · 세션마다 그 agent의 artifacts 폴더를 addDirs에 넣음(대화 종류 무관 한 규칙. 기본 비서 = 없음) · Codex 엔진도 addDirs를 받게(엔진 계약에 있는데 Codex만 안 씀 = 같은 종류 누락, codex 실행 인자 --add-dir 지원 확인) · 서버 감시: repo.mjs agentsRoot를 fs.watch(recursive) → */artifacts/*/index.html 바뀜 → 0.5초 모아서 → 내용 해시가 기록한 해시와 다르면 stamp(versions·updatedAt·by 'file') + DASHBOARD_UPDATED {saved} · saveHtml도 같은 stamp(해시 기록) → 자기 쓰기는 감시가 무시 · 사람이 편집기로 고친 것도 같은 길 |
| S7 | artifact_read에 경로 | 돌려주는 첫 줄에 파일 경로 한 줄 더함(`[id] 제목 · 파일 <경로>`) · 나눠 읽기 입력은 만들지 않음(엔진 읽기 도구가 함) · 내용이 길면 지금처럼 엔진이 자름 → 그때 AI는 경로로 엔진 읽기 도구를 씀 |
| S8 | 도구 설명·지시 | apptools.mjs(A3에서 고치는 곳)·ctxNote 같은 문장 하나: 저장한 아티팩트 고치기 = 그 파일을 엔진 도구로 일부만 고침 · 새로 만들 때·전부 새로 쓸 때만 artifact_save · ctxNote가 그 아티팩트 경로를 매번 줌(이름을 바꾸면 폴더가 옮겨지므로 매번 지금 경로) · "파일을 직접 쓰지 마라" 문장 없음 |
| S9 | '<agent> agent' 묶음 | 고칠 것 없음(확인): 이 대화에서 저장한 것은 '이 대화', agent 묶음은 나머지만. 마케팅봇은 저장한 것이 사이트 시안 1개 → agent 묶음이 비어서 숨음 |

4-2단계 준비 결과 (12-04)
- S4 실측 (headless Edge, 1500px, 긴 답 50개 대화, 움직임 켬): margin-right 움직임으로 열기 = 배치 10회 124~176ms · 긴 프레임 2~5 · 최대 233ms / translate(패널만)로 열기 = 배치 5회 60~76ms · 최대 117~183ms / 이미 열린 창에서 바꾸기(S3 뒤, 움직임 없음) = 배치 4회 66~76ms (iframe 새로 읽기 몫). → 원인 = 배치 맞음, m-panel-in = translate 하나로 (.csp·.av-panel·.aw-artpanel 같은 규칙)
- S5: Automation 대화를 가리키는 아티팩트 convId = 0개 (실데이터 5개 중 convId 4개, 모두 사람이 여는 agent 대화) → 일회 정리 안 함
- S6: 이 PC에 codex 없음 → --add-dir 지원 확인 못 함. Codex 번역기는 실행 인자가 아니라 app-server 스레드 설정(권한 프로필 filesystem)이라 같은 값을 넣으려면 쓰기 허용 값 확인이 필요 → 5. 남는 것

5단계 결과 (12-04)
- F1 'AI가 만든 판' = AI가 대화에 보여 준 workflow 조각(workflow_draft, 글 id-w번호). AI 할 일 목록(todo, by claude)은 workflow가 아니라 넣지 않음
- F3: 이 PC 임시 저장 PLAN-1796288961805-6967 = 새 규칙에서도 자기 줄의 대표(같은 모양의 더 이른 판 없음) → 옮기지 않음. 실데이터는 읽기만
- 임시 저장 PUT에 base가 없으면 0으로 봄 → 6단계 전 옛 창은 두 번째 저장부터 409 (6단계에서 base를 보냄)
- 닉네임 규칙 원본 = shared/wfpack.mjs nickOf (2~20자·금지 이름, 004 SQL과 같은 글자)

6·7단계 결과 (12-04)
- 코드 첫 칸 포커스 = autoFocus (setTimeout 포커스는 창이 포커스 없을 때 빠짐)
- 카드 미리보기의 작성자 = 지금 닉네임 (가입 단계 안 미리보기 카드는 넣지 않음: 닉네임 단계 아바타 글자만)
- 004 실서버 실행 끝: 올린 1건 author_name '' · time_min null · time_max 40 · pack.time {max:40} · profiles 규칙 3개
- SQL 편집기 Untitled query는 지우지 않음 (대시보드 개인 저장 질의, 데이터 아님)

## 2. 물구멍 점검 (계획 작성 때)

| 냄새 후보 | 판단 |
|---|---|
| 인터넷 없을 때 /lib 대비 | 구멍 막기였음 → 거둠. /lib 서빙은 저장 데이터 호환 (A4) |
| 지침 원문에 Acora 줄 끼우기 | 원본 둘 → Acora 사실은 도구 설명에만 (A3) |
| 닉네임을 workflow에 복사 | 원본 둘 → profiles 하나, 연결로 읽음 (B2) |
| ~ 문제를 화면마다 설정 | 버전마다 추가 → md 설정 한 곳 (D1) |
| 켜고 끄기를 글자 비교로 | 추정 매칭 → 구문 나무 (C1) |
| 밑줄 위해 html 전부 허용 | 안 시킨 기능·보안 → `<u>`만 (C3) |
| AI 판·빈칸 판을 따로 예외 처리 | 조건부 규칙 → 목록 규칙 하나 (F1) |
| 채팅 양식용 저장소 새로 | 새 통로 → 임시 저장 재사용 (G1) |
| 자동 저장 + 수동 단추 둘 | 원본 둘 → 자동 하나 (H2) |
| (점검 12-04) 닉네임을 profiles로 옮기면서 pack.author·임시 저장 author를 남김 | 원본 둘 누락 → 모두 삭제, profiles에서 읽음 (B2) |
| (점검 12-04) AI 도구와 자동 저장이 같은 임시 저장을 씀 | 서로 덮음 → rev + 409 (G1) |
| (점검 12-04) connect-src를 추측으로 정함 | 원본(Claude)에서 실측 (A1) |
| (점검 12-04) 금지 이름을 '이미 쓰는' 글로 | 말과 실제 다름 → 오류 코드대로 (B4) |
| 코드 복사를 대화 화면에만 | 화면마다 추가 → md 모듈 pre 하나 (I2) |
| 입력 글 저장을 대화 칸만 | 같은 종류 누락 → 시작 칸도 같은 함수 (J2) |
| (점검 12-04) 작업 폴더만 링크 | 엔진이 되는 것을 줄임(사례 no-crippling) → PC 경로 전부, 실행만 안 함 (K1·K2) |
| 오른쪽 단추만 색 끔 | 같은 종류를 한 규칙으로: 보이기·크기 단추 전부 (L2·L3) |
| (12-04) 올리기 창에서만 [agent에 저장]·캔버스 단추 숨기기 | 이 경우에만·없는 문제 → 안 함 (사례 53) |
| (12-04) 대화 기록 사람 글 두 번 | 확인 결과 버그 아님: 중단·한도 뒤 사람이 다시 보낸 글 (14:03→14:11, 15:34:36→15:34:53) → 할 일 없음 |
| (점검 12-04 2차) 닉네임 단계를 처음 가입 때만 | 이미 로그인된 계정 빠짐 → 닉네임 없음이면 언제나 (B4) |
| (점검 12-04 2차) file:// 아무 주소나 | 네트워크 주소 = 로그인 정보 유출 → PC 드라이브 경로만 (K2) |
| 긴 글 첨부용 새 조각 종류 | 새 통로 → 있는 quote 조각 (M2) |
| 첨부 기준 크기를 어림으로 | 추정 → claude.ai 실측 값 하나 (M1) |
| 맨 아래 단추를 대화 화면에만 | 같은 종류 누락 → 훅 쓰는 3곳 같은 부품 (N3) |
| 답하는 중 표시를 별도 부품으로 | 원본 둘 → 단추 하나의 두 모양 (N2) |
| (점검 12-04 3차) 입력 글 저장을 화면 두 곳에서 따로 | btw 칸 빠짐·같은 convId 열쇠 충돌 → Composer 안 한 곳, 입력칸 정체 열쇠 (J2) |
| (점검 12-04 3차) 파일 링크 = 드라이브 경로만 | Windows에서만 통함 → 호스트 빈 file 주소 하나 (K2) |
| (점검 12-04 3차) 닉네임을 FK 연결로 읽음 | 닉네임 없는 옛 작성자 행에서 FK 실패·연결 기능 의존 → 두 번 읽기 (B2) |
| (점검 12-04) 설정에 올린 수 줄 | 안 시킨 기능·같은 목록 둘 → 뺌 (B6) |
| 저장한 아티팩트 창에 고치기 길을 새로 | 새 통로 → 아티팩트 탭의 ctx 맥락 그대로 (S1) |
| 저장한 것도 HTML 전체를 인용 조각으로 | 큰 아티팩트에서 256KB에 걸림 → id만 넘김 (S1) |
| 크게 보기를 저장한 창에 따로 그림 | 원본 둘 → BigView 하나 (S2) |
| (점검 12-04 4차) 부분 고치기 도구 artifact_edit·나눠 읽기 새로 | 새 통로: 엔진 Read·Edit가 이미 함 → 거둠. 파일이 원본, 엔진 도구로 고침 (S6·S7) |
| (점검 12-04 4차) "아티팩트 파일을 직접 쓰지 않음" 지시 | 말로 막기: 뿌리 = 파일이 바뀌어도 Acora가 모름 → 파일 감시로 기록·알림 (S6·S8) |
| (점검 12-04 4차) 처음 대화 판정 convUsable을 읽을 때 계산 | 원본이 아닌 곳에서 걸러냄 → 저장할 때 convId를 적을지 정함 (S5) |
| (점검 12-04 4차) 지운 대화면 새 대화, 처음이면 만든 대화 | 조건부 규칙 → 고르는 순서 하나를 다시 탐 (S5) |
| (점검 12-04 4차) 고치기 도구 조건 = 주인이면 | 말과 실제 다름: 다른 agent 아티팩트는 이 대화 agent가 못 고침 → 같은 agent일 때 (S1) |
| (점검 12-04 4차) 폴더 접근을 아티팩트 전용 대화에만 | 이 경우에만 → agent 세션 전체에 artifacts 폴더 하나, Codex도 (S6) |
| 그림 든 아티팩트만 데이터 칸으로 그림 옮기기 | 이번 한 번의 우회. 구조 = S6·S7로 크기와 무관하게 고침. 사이트 시안은 그대로 둠 |
| 빈 '아티팩트' 대화를 목록에서만 숨기기 | 증상 가리기 → 만드는 길 자체를 없앰, 맥락은 ctx 하나 (S5) |
| 아티팩트 창에서만 움직임 끄기 | 같은 종류 누락 → 세 패널 같은 규칙 (S4) |

## 3. 시험

- 서버: artifactCsp 문자열 · artifact_guide topic 4개 원문 일치 · drafts 목록(AI 판 보임, 빈칸 판 합쳐짐, 고친 판 따로) · time {min,max} 검사·글 · workflow_upload_draft → draft 읽기
- 화면: md_editor_ui(Ctrl+I 두 번 = 원래대로, ***굵게기울임*** 안에서 Ctrl+I, Ctrl+U) · chat_md(`10~20분` 줄 없음, `~~글~~` 줄) · wf_upload_ui(계정 칩·닉네임 칸 없음·시간 두 칸·자동 저장) · 가입 3단계(가짜 Supabase)
- 화면(I~L): 코드 상자 복사 = 클립보드 글 · 입력 글 → 다른 페이지 → 돌아옴 = 그대로, 보내면 빔 · file:/// 링크 → revealPath 호출 경로(가짜 다리) · 없는 경로 = 오류 한 줄 · 패널 단추 3개 aria-expanded·바탕색 없음
- 화면(M·N): 기준 이상 붙여넣기 = quote 칩(입력 글 빔) · 미만 = 입력 글 · 위로 스크롤 = ↓ 단추, 누르면 맨 아래·단추 사라짐 · 답하는 중 = 점 3개
- 다시 돌릴 것: chat_html_ui · artifact 관련 · wf_upload_ui · plan_list_ui · engine
- Supabase: SQL 004 (profiles · insert guard · author_name 비움 · time 옮김) → 대시보드에서 실행 (Chrome)

## 4. 단계별 빌드 (단계마다 커밋 · 그 단계 시험만 · 메모리 1.5GB 이하면 시험 시작 안 함)

### 0단계 준비 (45분)
- 갈래 v9 · 작업 폴더 ../acora-wt/v9 · npm ci --prefer-offline (링크 금지)
- 실측 1 (A1): 이 세션 claude-artifacts로 시험 페이지 하나 → cdnjs·jsdelivr·unpkg에 fetch·스크립트 불러오기 결과를 화면 글로 → Chrome으로 읽음 → connect-src 값 정함 → 시험 페이지 삭제(사용자 확인)
- 실측 2 (M1): claude.ai 입력칸에 크기 다른 글을 붙여넣기만(보내지 않음) → 첨부로 바뀌는 기준이 글자 수인지 줄 수인지와 그 값 → PASTE_ATTACH {단위, 값} 하나
- 실측 값 둘을 이 문서 A1·M1에 적고 커밋

### 1단계 화면 공통: md 모듈 · 코드 복사 · 켜짐 색 (1.5시간)
- 새 src/md.js: MD_PLUGINS(remark-gfm singleTilde:false + `<u>` 짝 플러그인) · CodeBlock(pre + 복사 단추) · mdComponents(base) 내보냄
- 교체 5곳: ChatMessage AiText · genui/UiBlock(2) · genui/MdField · apps/PluginDetail · slots/AgentProfile (빈 ```workflow 소개 블록은 ChatMessage가 CodeBlock 앞에서 가름)
- L: agent.css 켜짐 = aria-pressed만 · L3 단추들 aria-expanded로 · .pl-fold → .ib (plan.css 테두리·경고색 삭제)
- 시험: 새 md_ui(`10~20분` 줄 없음 · `~~a~~` 줄 · `<u>a</u>` 밑줄 · `<b>` 글자 그대로 · 코드 복사 = 클립보드) · icon_button_ui · plan_bar_ui · shell_nav_ui · chat_side_panel_ui · artifact_view_ui 고침
- 커밋 "v9 1 md 모듈·코드 복사·켜짐 색 규칙"

### 2단계 편집기 (1시간)
- MdEditor: toggleMark(마크) = syntaxTree로 커서·선택이 든 Emphasis·StrongEmphasis·Strikethrough·InlineCode·HTMLTag(u) 노드 찾기 → 있으면 표시 문자 삭제, 없으면 감쌈. ***굵게기울임*** 안 Ctrl+I = 기울임만 뺌
- Ctrl+U · 툴바 밑줄 단추 · 라이브 모드: `<u>`·`</u>` 숨기고 사이 밑줄 장식
- 시험: wf_upload_ui에 편집기 경우 더함 (Ctrl+I 두 번 = 원래 글 · 선택 없이 Ctrl+B = ** ** 사이 커서 · Ctrl+U 두 번 · 라이브 모드 밑줄)
- 커밋 "v9 2 편집기 켜고 끄기·밑줄"

### 3단계 입력칸·스크롤·링크 (2.5시간)
- J: 새 src/slots/useComposerDraft.js (localStorage 'acora.drafts' {열쇠: 글}) → Composer 안에서 부름 (열쇠 = (lite ? 'btw:' : '') + slot) · 처음 뜰 때 저장된 글을 setText · 보내기 성공 때 지움
- M: Composer 붙여넣기 = 글 크기 ≥ PASTE_ATTACH(shared/parts.mjs) → quote 조각 {source:'붙여넣은 글'} · PART_BYTES_MAX 넘으면 오류 한 줄 · PartCard quote 칩 누르면 전체 보기 (있으면 그대로)
- N: useStickToBottom이 [ref, toBottom, stuck] 반환 → 새 JumpBottom({stuck, working, onClick}) · 대화·Sub Agent·btw 3곳
- P: composer.css .pp-new 넓이
- K: desktop/main.cjs ipc acora:app:revealPath(fileUrl) = 호스트 빈 file 주소만 → fileURLToPath (UNC·호스트 있음 거절, Windows·Mac 같은 규칙) · 있으면 폴더 openPath·파일 showItemInFolder · 없으면 false · revealWork = resolveWork 뒤 같은 함수 · preload에 다리 하나 · ChatMessage urlTransform이 file: 남김 → FileLoc 칩(폴더·파일 아이콘 + 이름, 없으면 '찾을 수 없는 위치')
- R: Settings DataDirRow [열기] = revealPath
- Q: attPath 읽는 곳 찾기 → 고치거나 시험만
- K4: apptools.mjs 링크 문장에 file:/// 한 줄
- 시험: composer_ui(입력 글 → 다른 페이지 → 돌아옴 · 보내면 빔 · 긴 글 붙여넣기 = 칩) · chat_scroll_ui(↓ 단추·점 3개·누르면 사라짐) · 새 file_link_ui(가짜 다리: 경로 넘김 · UNC 거절 · 없음 글) · settings_ui(열기) · parts_api(옛 경로) · desktop_smoke(revealPath 다리 있음)
- 커밋 "v9 3 입력 글 저장·긴 글 첨부·맨 아래 단추·파일 링크·데이터 폴더 열기"

### 4단계 아티팩트 (1시간)
- shared/blockcsp.mjs artifactCsp = A1 목록 + 실측 connect-src · /lib/ 유지
- server/agents/artifact-guide/ 4파일 원문 (0단계 이 세션 guide 결과 그대로, 맨 위 가져온 날짜) · artifact_guide({topic}) · 옛 artifact-guide.md 삭제 · README 개발 절 갱신 절차 한 줄
- apptools.mjs: 인터넷 막힘·/lib 문장 삭제, Acora 사실(artifact_save·Acora.data·artifact_check)만
- (확인 12-04) 앱 화면(index.html)에는 CSP가 없음 → srcdoc이 물려받는 규칙 없음. 아티팩트 규칙은 iframe csp 속성·문서 안 meta·/raw 머리·확인 창(desktop main.cjs chk.csp)이 모두 artifactCsp 하나를 읽는지만 봄
- 시험: 새 artifact_csp_api(문자열 · 호스트 ⊂ pages.md 원문) · artifact_lib_api(/lib 계속 나옴) · chat_html_ui · artifact_check_api · genui_engine(지침 도구 주제)
- 커밋 "v9 4 아티팩트 = Claude와 같은 접속·지침"

### 4-2단계 아티팩트 창·고치기 (3.5시간)

준비 (0단계가 이미 끝난 뒤 더한 항목이라 여기서)
- 실측 3 (S4): 시험 서버(4315) + 대화 하나(긴 메시지 50개 시드) + Chrome 성능 기록 → 아티팩트 창 열기 1회 → Layout·Recalculate Style·Paint 시간과 긴 프레임 수 → S4 칸에 적음. 같은 기록으로 이미 열린 상태에서 다른 아티팩트 열기 1회(S3 전후 비교용)
- 확인 (S5·S6): Automation 대화를 가리키는 아티팩트 convId 개수 · 설치된 codex의 --add-dir 지원 여부
- 결과를 S4·S5·S6 칸에 적음

서버 (1.5시간)
- projects.mjs: stamp(x, html, by) 하나 = 해시(sha1) 기록 · versions [{v:1, at, by, note}] · updatedAt → saveHtml이 씀 (해시는 도메인 기록 x.hash, 옛 것은 없음 = 첫 감시 때 채움)
- 새 server/artwatch.mjs: fs.watch(store agentsRoot, {recursive}) → 경로가 `<agent>/artifacts/<이름>/index.html`이면 → store 역참조로 아티팩트 id → 0.5초 모음 → 파일 해시 ≠ x.hash면 stamp(by 'file') + after(saved) · 감시 실패(지원 안 함) = 로그 한 줄, 기능은 saveHtml 길만 · 서버 시작·종료에 붙임
- workspace.mjs spawnProc: agent가 있으면 addDirs에 그 agent artifacts 폴더(store.agentDir + 'artifacts', 없으면 만듦) · 420줄 dashNote 줄 삭제 · dashFolder·dashNote·dashConv 삭제 · createWorkspace 반환에서 dashConv 뺌 · ctxNote artifact 문장 = S8 + 지금 경로(store.artifactDir)
- engines/codex: addDirs → 실행 인자(--add-dir, 4-2단계 준비에서 설치된 codex 버전 지원 확인. 없으면 이 줄만 빼고 5. 남는 것에 적음)
- apptools.mjs: artifact_read 첫 줄에 경로 · artifact_save 저장할 때 convId = 사람이 여는 대화일 때만(S5) · S8 문장
- projects.mjs: `/conv` 길 삭제(정규식 `(\/raw|\/data)?`)
- 시험(서버): 새 artifact_watch_api = 파일을 밖에서 고침 → 1초 안에 DASHBOARD_UPDATED saved · versions by 'file' / saveHtml 한 번 = 알림 한 번(감시가 또 보내지 않음) / 같은 내용 다시 씀 = 알림 없음 / 이름 바꿔 폴더 옮김 → 새 경로에서 고쳐도 같은 id · panel_conv_api = /conv 길 404 · 아티팩트 탭 열기만 해서는 대화 안 생김 · Automation 대화에서 저장 = convId 없음 · engine_claude(add-dir 인자에 artifacts 폴더) · engine_codex(지원 시)

화면 (2시간)
- ChatMessage.jsx: cm-big 덮개 → BigView({title, srcdoc, src, csp}) 내보냄, ArtifactBlock이 씀
- ArtWindow.jsx DashWindow: props에 canFix·agentId·convId·conv·onFix 받음 · ai = canFix && b.projectId === agentId && kind html · iframe src = raw(ai ? '&pick=1' : '') · ref frame · usePick · mode 'memo'|'fix' (BlockWindow와 같은 상태) · ArtTools big(BigView src=raw) out memo fix close · send = onFix(body, parts, {kind:'artifact', id}) · MemoBox·FixComposer 그대로
- ArtWindow 두 창: 바깥 `aw-artpanel aw-artwin` div 삭제, 안쪽만 그림
- AgentWorkspace.jsx 689줄: `{panel && <div className="aw-artpanel aw-artwin"><div className="aw-artbody"><ArtWindow key={panel.key} … canFix={!!agentId && mineIds.has(agentId)} /></div></div>}` · fix(t, parts, ctx) → post(t, parts, ctx) → 보낼 몸에 ctx · fixFor는 ctx 없을 때(블록)만 설정
- shell.css 140~141: `.aw-artpanel > *` → `.aw-artpanel > .aw-artbody` (csp·av-panel 규칙은 그대로, S4에서 같이 바꿈) · artifactView.css .aw-artbody = flex 1·세로 칸
- S4: 실측 결과대로 shell.css 112줄 m-panel-in 한 곳
- DashboardTab.jsx: dashConv 삭제 · fallback = () => Promise.resolve(b.convId || '')
- PanelChat.jsx: 대화 고르기 = 기억 → fallback → '' 한 함수(resolve) · 107줄 지워진·다른 agent 대화 = pick('') 대신 기억을 지우고 resolve 다시
- 시험(화면): artifact_view_ui에 더함 = 대화 옆 창에서 저장한 것 열기 → 도구 5개 · 메모 → 요소 고름 → 보낸 글 몸에 ctx {artifact, id} · AI 패널 보내기 같음 · 큰 HTML(300KB)도 보내기 됨(인용 없음) · 다른 agent의 아티팩트 = 메모·AI 패널 없음 · 크게 보기 = /raw iframe / 다른 아티팩트로 바꾸기 → .aw-artpanel 같은 요소(바뀌기 전 표시 속성 유지) · 닫고 다시 열기 = 새 요소 / 아티팩트 탭 열기 → 대화 수 그대로 · 만든 대화가 있는 아티팩트 = 그 대화 글이 패널에 보임 · 없는 것 = 빈 새 대화 · motion_ui·chat_side_panel_ui 다시 돌림

다시 돌릴 것: artifact_check_api · artifact_data_api · chat_html_ui · ext_art_ui · project_ui · desktop_smoke
커밋 "v9 4-2 아티팩트 창 고치기·파일 직접 고치기와 감시·전용 대화 없앰·창 움직임"

### 5단계 올리기 서버 (1.5시간)
- shared/wfpack.mjs: time {min,max}|null · timeOf · timeText 한 함수 · author 칸 삭제
- server/wfcommunity.mjs: drafts = F1 규칙(올릴 모양 함수 하나로 같은 판 묶음, 대표 = 가장 먼저) · 임시 저장 rev(PUT base rev, 다르면 409) · cleanFields author 삭제 · 목록·패널·받기 = author_id로 profiles 한 번 더 읽어 이름 (이름 없음 = 빈칸) · me에 nickname · 닉네임 정하기 POST /api/wf-community/nickname (오류 코드 NICK_TAKEN·NICK_RESERVED)
- F3: wf_drafts 1개 대표 판 확인 → 필요하면 옮김
- apptools.mjs: workflow_upload_draft 도구 (임시 저장 쓰기 → 대화 카드 msg.wfUpload {planId})
- 시험: fake-supabase에 profiles·연결 더함 · wf_catalog_api · 새 wf_drafts_api(AI 판 보임 · 빈칸 판 합침 · 고친 판 따로 · rev 409 · 도구 → 임시 저장) · 시간 검사
- 커밋 "v9 5 올리기 서버: 시간 범위·목록 규칙·임시 저장 rev·AI 양식 도구·닉네임 API"

### 6단계 계정·올리기 화면 (1.5시간)
- WfUpload: CommunityLogin → 3단계(이메일 · 코드 6칸 · 닉네임) = 닉네임 없음이면 언제나 · 계정 칩(누르면 설정 > 계정) · 닉네임 칸 삭제 · 시간 두 칸 · 자동 저장(edit만, 1.5초 · 닫을 때) + '저장됨 hh:mm' · [임시 저장] 삭제 · 409 = 최신 다시 읽기
- Settings 계정: 닉네임 [바꾸기] · 이메일(자물쇠) · 로그아웃
- ChatMessage: msg.wfUpload 카드 [올리기 창 열기] → Workflows 화면 + 그 판 골라진 올리기 창
- WfCard·WorkflowsPage: 이름 = nickname · 시간 = timeText
- 시험: wf_upload_ui 고침 · 새 wf_account_ui(가짜 Supabase: 가입 3단계 · 이미 쓰는 이름 · 금지 이름 · 로그인돼 있고 닉네임 없음 → 닉네임 단계) · wf_ui
- 커밋 "v9 6 계정·닉네임 화면·올리기 창 자동 저장·채팅 올리기 카드"

### 7단계 Supabase (30분)
- supabase/004_profiles.sql: profiles 표·유일 색인(lower)·금지 이름 check·RLS(읽기 공개 nickname, 쓰기 자기 행) · FK 없음(B2) · insert guard(profiles 없으면 거절) · 올린 1건 author_name 비움 · time 40 → time_min null·time_max 40 + pack.time {max:40}
- 대시보드 SQL 편집기에서 실행 (Chrome) → 확인 select · 남은 Untitled query 2개 삭제
- 커밋 "v9 7 Supabase 004"

### 8단계 마무리 (1시간)
- main에 병합 · 전체 시험 (메모리 확인 후) · 앱 재시작
- 사용자 확인 뒤: v0.3.9 릴리스 (Acora-Setup.exe 같이 · Mac CI 확인)

| 합계 | 약 13.5시간 (추정) |
|---|---|

## 5. 남는 것

- (S6) Codex 엔진에 아티팩트 폴더 넘기기: 번역기 buildThread 권한 프로필 filesystem에 쓰기 허용으로 넣는 값(refs/codex permissions_toml)을 확인한 뒤. 지금은 Codex 대화에서 AI가 아티팩트 파일을 직접 고치지 못하고 artifact_save로 저장
- Claude 지침이 바뀌면 사본이 어긋남 → A5 절차로만 갱신
- (기존 문제, v9 밖) artifact_save 전체 저장은 오래전에 읽은 내용으로 덮어쓸 수 있음. 부분 고치기는 엔진 Edit가 읽은 뒤 바뀐 파일을 거절해서 보호됨 → 전체 저장에 판 번호(base) 넣기는 다음 계획에서
