# 화면 다듬기 · 삭제 · agent 파일 · btw 빌드 v2 (12-01 밤 계획)

시안: https://claude.ai/artifact/Qk2nskHUnYLR2svzf67GWm (9~13 삭제·agent 파일) · 채팅 옆 패널 https://claude.ai/artifact/PUrjrL9nDcWUUS8YBnJLcX
요청 원문: sidebar-automation-build-v1.md 8절. 작업 방식: Opus 구현 · 낮은 모델 조사 · 작업 폴더마다 `npm ci --prefer-offline`(링크 금지) · 브랜치는 닿는 시험만, 전체는 병합 뒤 한 번 · 동시 3개까지

## 1. 만들 것 (9건 → 다섯 갈래)

| # | 내용 | 갈래 |
|---|---|---|
| 1 | 맨 위 줄: Acora는 왼쪽, [접기][←][→]는 왼쪽 메뉴 오른쪽 끝에 붙임 (접었을 때는 지금처럼 왼쪽 위 세 버튼) | G1 머리 |
| 2 | 대화 머리 'agent 할당': 작은 버튼으로, 대화 제목 바로 오른쪽 | G1 |
| 3 | 채팅 옆 패널 아이콘: 대화 머리 오른쪽 끝 | G1 |
| 4 | '최근 대화' 누름 = agent 쪽(트리 펼침·강조) 반응 없음 · 진행 불빛은 '최근 대화' 줄에서만 | G1 |
| 5 | 입력칸 아래 아이콘 줄: workflow 모드에서도 넓이 같음 | G2 입력칸 |
| 6 | Mode·모델·생각 깊이 펼침 목록: 열 때 위·아래 남은 공간을 재서 넓은 쪽으로, 넘치면 목록 안 스크롤 | G2 |
| 7 | 삭제: 아티팩트·Automation 화면 오른쪽 위 ⋮ → 삭제 · 밖에서 우클릭(카드·줄·왼쪽 메뉴 줄·Automation 목록) → 새 창에서 열기·삭제 · 확인 창 하나 | G3 삭제 |
| 8 | agent 화면: 2×2 격자(대화·Automation / 아티팩트·파일) · '파일' 칸 = 이미 있는 agent 자료(최대 50개, 10MB, 대화마다 읽음) · 아티팩트 칸 목록/갤러리 전환 | G4 agent 화면 |
| 9 | btw: 채팅 옆 패널 세 번째 탭. 메인이 일하는 중에도 따로 대화. 입력칸 아래 + · workflow · 마이크만 | G5 btw |

## 2. 갈래별 방법 (있는 구조 재사용)

### G1 머리 (src/App.jsx · src/apps/appshell.css · src/slots/AgentWorkspace.jsx ConvPane 머리 · 왼쪽 메뉴 · status.jsx)
- 맨 위 줄 부품은 하나 그대로(B), 배치만: Acora 왼쪽 · 세 버튼 = 메뉴 너비 오른쪽 끝(`margin-left:auto`가 메뉴 너비 안에서). 접힘 때 자리 = 지금 그대로. 창 끌기 규칙(맨 위 줄 맨 끝 렌더·접힘 때 no-drag) 유지
- 대화 머리 = [제목][agent 할당(작게)] ··· [패널 아이콘] 한 줄
- '최근 대화' 누름: 지금 open('conv', id) 뒤 agent 트리를 펼치고 강조하는 연결을 끊음 (agent 아래 대화 줄을 누를 때만 트리 강조)
- 진행 불빛 = '최근 대화' 줄에만 StatusMark. agent 줄·agent 아래 대화 줄·패널 안 대화에서는 뺌 (불빛 그리는 곳 한 곳에서 '어느 목록인가'로)

### G2 입력칸 (src/slots/Composer.jsx · composer.css · 펼침 목록 부품)
- 아이콘 줄 넓이: workflow 모드에서 줄이 줄어드는 원인(칸 넓이 규칙이 모드마다 다름) 찾아 같은 규칙 하나로
- 펼침 목록 자리: 메뉴를 그리는 곳 한 곳(cmp-menu)에서 열 때 버튼 위·아래 남은 높이를 재서 넓은 쪽, 최대 높이 = 그 공간, 넘치면 스크롤. Mode·모델·생각 깊이·+ 메뉴·/ 메뉴 모두 같은 부품이면 다 같이

### G3 삭제 (AutomationTab.jsx · 아티팩트 보기(DashboardTab.jsx 등) · ProjectPage.jsx · AutomationsPage.jsx · AgentWorkspace.jsx 왼쪽 메뉴 · 새 부품 하나)
- 서버 삭제는 이미 있음: DELETE /api/automations/:id · 아티팩트 DELETE (projects.mjs) · agent 자료 DELETE. 새 API 없음 (확인 창 글에 '무엇이 지워지는지'만 서버가 이미 아는 대로)
- 화면 부품 하나: '항목 메뉴'(⋮ 버튼과 우클릭이 같은 목록을 씀: 새 창에서 열기 · 삭제) + '삭제 확인 창' 하나. 항목 종류(아티팩트·Automation·파일·대화)마다 다른 것은 열기·삭제 함수만
- '새 창에서 열기' = 이미 있는 새 탭 열기(Ctrl+클릭과 같은 길)
- 왼쪽 메뉴 대화 줄 우클릭 = 대화 삭제가 이미 있는지 확인, 있으면 같은 부품으로

### G4 agent 화면 (ProjectPage.jsx · agentPage.css · AgentProfile.jsx)
- '파일' 칸 = 이미 있는 agent 자료 API(GET/POST/DELETE /api/projects/:id/files, 최대 50개·10MB, 대화마다 --add-dir로 읽음). 새 저장소 없음
- 자료를 다루는 화면을 두 곳 두지 않음: agent 프로필 창의 '자료' 탭은 빼고 agent 화면 '파일' 칸으로 (12-01 사용자 확정, 프로필 = 지침·메모리·공유)
- 네 칸 = CSS grid 2×2 (윗줄 머리 높이 맞음). 아티팩트 칸 목록/갤러리 = 채팅 옆 패널 아티팩트 탭과 같은 카드·전환 부품 재사용, 고른 보기 기억
- 파일 넣기 = [+] · 끌어다 놓기. 개수 'n / 50'

### G5 btw (ChatSidePanel.jsx · 서버 대화 · 엔진 번역기)
- 원칙 (12-01 사용자): btw는 새로 만드는 기능이 아니라 Claude Code의 `/btw`를 쉽게 쓰게 하는 입구일 뿐. Claude가 하는 그대로
- 0단계 조사(낮은 모델): Claude Code `/btw`가 무엇을 하는지 (메인 맥락을 아는가 · 도구를 쓰는가 · 기록에 남는가 · headless stream-json에서 되는가). 결과대로 '그대로' 따름
- 기본 안 (조사 전): btw = 메인 대화의 맥락을 아는 별도 대화. 메인이 일하는 중에도 바로 답함(메인 대기열과 따로). 그 대화 기록은 btw 탭에만
    - 맥락 가져오는 길은 엔진의 공식 기능만 (예: Claude `--resume <세션> --fork-session`, Codex thread fork). 공식 길이 없으면 맥락 없이 따로 대화로 하고 그렇게 적음
- 입력칸 = Composer 그대로, 버튼만 + · workflow · 마이크 (Sub Agent 탭 때와 같은 방식)

## 3-1. 추가 (12-01 밤 사용자)
| # | 내용 | 갈래 |
|---|---|---|
| 10 | 메뉴 접힘 때 '나를 기다리는 대화' = [메뉴 펼치기] 아이콘에 불빛 (배지 원본 하나 그대로) | G1 |
| 11 | 간단히 보기: workflow 캔버스·Automation 화면에 눈 아이콘 → 앱 AI(가벼운 모델)가 노드마다 몇 단어 요약, 그래프 그대로 · 보기 전용 · 판마다 한 번 만들어 저장 · 다시 누르면 원래 | G6 |
| 12 | 앱 데이터 백업: 하루 한 번 자동(앱이 켜져 있을 때) · 최근 7개 보관 · 설정에 마지막 백업 시각·[지금 백업]·[백업 폴더 열기] · 대상 = 데이터 폴더(Chromium 캐시 electron/·임시 run/ 제외) + agent 홈(Documents/Acora) · 링크는 따라가지 않음 · 복원은 이번에는 안내만(앱 끄고 폴더 복사) | G7 |

## 3-2. 나중에 (12-01 밤 사용자, 아직 안 함)
- 다른 대화로 보내기를 AI가: 사람이 '다른 대화로 보내 줘'라고 말하면 AI가 알아서 보냄 (사람이 직접 하는 메뉴는 없어도 됨). 지금 있는 '다른 대화로' 길(붙이기 이벤트·고르기 부품)을 앱 도구로 열어 주는 방식 검토
- 훅: 엔진 중립 빌드의 처음 목표(플러그인·설정·훅을 엔진 상관없이 같게) 중 훅 부분 미완. 남은 todo 전체 목록과 함께 정리

## 3. 순서 · 병렬
- 1차 (동시 3): G2 입력칸 · G4 agent 화면 · G5 btw(0단계 조사 먼저)
- 2차 (동시 2): G1 머리 · G3 삭제 (둘 다 AgentWorkspace.jsx — G1 먼저 병합, G3은 그 위에서. G3은 G4의 agent 화면 위에 우클릭을 얹으므로 G4 뒤)
- 병합 뒤: engine · api 세 상태 · ui 전체 · desktop_smoke · 앱 재시작. 원하면 v0.3.1 릴리스(Windows + Mac 자동)

## 4. 물구멍 점검
| 걱정 | 판단 |
|---|---|
| ⋮ 메뉴와 우클릭 메뉴를 따로 만듦 = 원본 둘? | 항목 메뉴 부품 하나를 두 입구가 같이 씀 |
| 화면마다 삭제 확인을 따로 | 확인 창 하나, 글만 항목이 줌 |
| agent 파일용 새 저장소? | 없음. 이미 있는 agent 자료(50개·add-dir) 그대로 |
| 자료 화면 두 곳 | 프로필 창 탭을 agent 화면으로 옮김 |
| 불빛을 줄마다 끄는 예외 | 불빛 그리는 곳 한 곳에서 '최근 대화 목록만' |
| 펼침 목록마다 위치 보정 | 메뉴 부품 한 곳에서 공간 재기 |
| btw용 새 맥락 복사 통로 | 엔진 공식 기능(세션 갈래)만, 없으면 맥락 없음으로 명시 |

## 4-1. 추가로 발견 (12-01 Mac 빌드 서버 엔진 시험)
- Mac에서 엔진 시험 일부 실패 (참고용 단계라 빌드는 됨): store_engine S4 agent 이름 바꾸기(한글 이름 → 파일 이름) · caps_engine K1·K5·K11·K14 (규칙 경로 변환·rules.json). Mac 파일 이름(한글 정규화·대소문자)이나 Windows 전제 시험일 수 있음 → 갈래 M2로 조사·수정 (Mac 실제 동작에 닿을 수 있어 친구 시험 전에 확인 권장)

## 5. 위험 · 확인 못 한 것
- btw: headless에서 /btw가 안 되면 '세션 갈래'로 흉내 → Claude와 동작이 조금 다를 수 있음 (조사로 확인)
- 삭제는 되돌릴 수 없음 (확인 창 하나로 막음)
- 예상: 1차 1.5~2시간 · 2차 1~1.5시간 · 병합·전체 시험 1시간 → 3.5~4.5시간 (추정)

## 6. 만든 것

### G4
- agent 화면 칸 = CSS grid 2×2: 윗줄 대화 · Automation, 아랫줄 아티팩트 · 파일 (줄마다 머리 높이 같음, 좁으면 1열 4칸)
- 파일 칸 `src/slots/AgentFiles.jsx` = agent 자료 그대로 (새 저장소·API 없음). 머리 '파일 n / 50' · [+] (툴팁) · 칸에 끌어다 놓기 · 줄 `[data-file]` = 종류 · 이름 · 크기 · 내려받기 · 지우기(한 번 더 확인)
- agent 프로필 창 '자료' 탭 뺌 (코드·CSS 정리). 프로필 = 지침 · 메모리 · Mode·모델 · 공유
- 아티팩트 칸 목록/갤러리 = 채팅 옆 패널 부품을 내보내 같이 씀 (`ChatSidePanel.jsx` `useArtView`·`ArtViewToggle`·`ArtCard`), 기억 키 `acora.agentPage.artView`. 줄·카드 = 요소 하나 `[data-dash]` (G3 우클릭 자리)
- 시험: `project_ui` 1b·1c·1d(4칸·머리 높이)·5b(갤러리·기억) · `agent_ui` 4b(파일 올리기·끌기·지우기·개수)·5(프로필 자료 탭 없음)

### G2 입력칸
- 아이콘 줄 넓이: 원인 = workflow 모드만 아래 줄을 760px로 다시 묶는 규칙(`.cmp.cmp-plan .cmp-bar`). 그 규칙을 지움 → 아래 줄은 두 모드 모두 입력칸 상자 넓이 (대화 화면 workflow 모드에서는 상자와 함께 1100px까지 넓어지고 workflow 아이콘은 + 바로 오른쪽)
- 펼침 목록 자리: `Composer.jsx` useLayoutEffect 한 곳이 열린 `.cmp-menu` 전부(+ · / · Mode · 모델 · 생각 깊이 · 사용량)를 잼. 붙은 줄의 위·아래 보이는 높이(창 ∩ overflow로 잘라 내는 조상) 중 넓은 쪽 → `data-side=up|down`, `--cmp-room` = 그 높이 − 14px → CSS `max-height` + `overflow:auto` (항목은 줄지 않음)
- 시험 composer_ui 19/19 (새 4: G2_아이콘줄_넓이 · G2_목록_위로 · G2_목록_최대높이_스크롤(창 높이 330) · G2_목록_아래로(agent 화면)) · engine · plan_input_ui · card_editor_ui · chat_side_panel_ui 통과

### G5
- 0단계 조사 (12-01, claude 2.1.333, 빈 임시 폴더 · haiku 진짜 2회)
    - 문서(code.claude.com interactive-mode '/btw'): 지금 대화(내 글·답·도구 결과)를 보고 답 · 도구 없음 · 대화 기록에 안 남음 · 메인이 일하는 중에도 따로 · 한 번 답 (이어 묻기 = 다시 /btw) · 앞 곁 질문 최근 20개를 다시 줌. VS Code 확장은 overlay 대신 패널 (이어 물음)
    - headless stream-json에서 사람 글 `/btw …` = 안 됨: 합성 답 `"/btw isn't available in this environment."` (assistant model `<synthetic>` + result num_turns 0)
    - SDK가 쓰는 길 = `control_request {subtype:'side_question', question, history?:[{question, response}]}` (CLI 안 `askSideQuestion`. 공개 문서 Query 목록에는 없음)
        - 진행 줄 `{type:'system', subtype:'control_request_progress', request_id, status:'started'}` → 답 `{type:'control_response', response:{subtype:'success', request_id, response:{response:'…', synthetic:false}}}`
        - 메인 턴이 도는 중에 보냄 → 메인 답보다 먼저 옴 (맥락 앎: 앞 턴의 비밀 낱말을 답함) · history 넣으면 앞 곁 질문을 앎 · result·replay·대화 기록 없음
        - 실패 = `subtype:'error', error` · 답 없음 = `response:null` (CLI 600초 제한)
    - Codex: app-server 요청 목록(openai/codex main common.rs)에 곁 질문 없음 → btw 탭 한 줄 '이 엔진은 btw 없음'
- 만든 것 (흉내·세션 갈래 없음: Claude가 SDK에 주는 길 그대로)
    - 엔진: 세션 `side(question, history)` · `capabilities().side` (Claude true · Codex false) · 번역기 `translate`가 그 요청 id 답만 `side(id, {text, synthetic}|{error})` (`sideAnswer`, 한 곳) · 세션이 끝나면 기다리던 것 = '세션 끝남'
    - 서버: `conv.btw` 하나 (최근 50개, 엔진에 앞 질문 20개) · `GET/POST /api/convs/:id/btw` (주인만, 조각 = 메인 말과 같은 `partsToAI`) · 세션이 없으면 메인과 같은 세션을 띄움 · 서버 재시작 때 기다리던 것 = failed · 대화 목록·GET messages에는 없음
    - 화면: 채팅 옆 패널 세 번째 탭 `btw` (툴팁만 설명) · 질문 → 도는 점 → 답 · 입력칸 = Composer `lite` (+ · workflow · 마이크. Mode·모델·생각 깊이·사용량·/ 명령 없음, 붙이기 길은 메인만) · workflow = workflow 조각으로 질문
- 시험: `engine_claude` C2q(진짜 줄 tests/fixtures/claude-btw.jsonl)·C3q · `btw_api` 5 (Codex 상태 1) · `btw_ui` 10 · `chat_side_panel_ui`·`composer_ui` 그대로
- 남김·위험
    - `side_question`은 CLI의 SDK 통로 (공개 문서 Query 목록에 없음) → Claude 판이 바뀌면 모양 확인 (번역기 `sideAnswer` 한 곳)
    - 쉬던 대화(세션 없음)에서 이어 가기로 띄운 직후 첫 곁 질문이 맥락을 보는지는 진짜로 못 봄 (가짜 claude만). 새 세션(이어 갈 것 없음) = 맥락 없음 (Claude와 같음)
    - 곁 질문 기록 지우기(Claude `x`)는 안 만듦

### M2 Mac 엔진 시험 실패 (12-01)
- 근거: GitHub macOS 실행 46653535384 · 46658597476(engine) · 46658604974(api). engine 묶음은 실행기 메모리 확인(PowerShell)이 5초 뒤 죽어 store·caps 뒤 파일은 Mac에서 아직 안 돎
- 진짜 버그 (앱 코드)
    - 권한 규칙 경로: Mac에서 {DATA}·{HOME} → `///sers/…`로 깨짐 → 데이터 폴더·설정 파일 쓰기 금지가 Claude에 안 먹음 (caps K1·K11·K14). 원본 한 곳 `server/capabilities.mjs` rulePath(`//Users/…`, Claude 문서 규칙)·osPath(Codex 번역기, 전에는 드라이브 경로만 → Mac 금지 폴더 없음)
    - 저장소 다시 읽는 순서: APFS readdir = 해시 순 → agent 순서가 바뀌어 S4가 남의 폴더 이름을 바꿈. `server/store/repo.mjs` dirs·jsonFiles 이름순 (NTFS 순서와 같음)
    - 플러그인 폴더 출처: 드라이브 경로만 받음 → Mac 폴더 못 불러옴 (K12 INVALID_SOURCE 중단). `server/plugins.mjs` sourceKind `/…` 받음, `//서버` 거부
- 시험 쪽 (Windows 전제): `tests/run.mjs` 남은 메모리 Mac vm_stat·Linux os.freemem, 끝내기 SIGKILL · caps K1 골든 식·K5b(운영체제 넣어 확인)·K12/K16 시스템 폴더·Mac 경로 · app_manage M8 시스템 폴더 `/usr` · store S5 순서
- 한글 이름 정규화(NFC/NFD)·대소문자는 원인 아님 (S3 대소문자 구분 통과, 경로 글자 그대로)
- Windows: engine 13파일 전부 통과 · Claude 인자 골든 그대로. Mac은 다시 돌려 확인 (engine · api)

### G1 머리
- 맨 위 줄: 메뉴 너비 = `.app-agent`의 `--side-w` 하나 (252px + `--aw-inset-left`) → Agent `.aw-side` · Bots `.bots` 첫 칸 · 맨 위 줄이 같이 씀 (Bots 메뉴 280 → 252, Mac은 여백만큼 넓어짐). 펼침 때 맨 위 줄 = 메뉴 너비, [접기]에 `margin-left:auto` → [접기][←][→]는 메뉴 오른쪽 끝. 새 버전·배지는 Acora 뒤로 (DOM 순서만). 접힘·peek = 지금 그대로. 맨 위 줄 맨 끝 렌더·접힘 때 no-drag 그대로
- 접힘 때 기다림 표시: 숫자 배지(펼침 때만) 대신 [펼치기] 아이콘에 needs 색 점 `[data-needs-dot]` + 툴팁 '· 나를 기다리는 대화 n개'. 같은 `waiting`(App.jsx) 하나만 읽음, 새 셈 없음
- 대화 머리: `.aw-asg-wrap`의 `margin-left:auto` 뺌 → [제목][agent 할당(24px, 12px 글)] ··· [패널 아이콘] (패널 아이콘만 `margin-left:auto`). 할당 목록은 버튼 왼쪽 기준으로 열림
- '최근 대화' 누름 = `open('conv', id, { side: 'recent' })` → 탭에 연 자리 기록. 트리 자동 펼침(`activeConvProj`)·agent 아래 줄 강조는 `side !== 'recent'`일 때만. agent 아래 줄 누름 = `side: 'tree'` (지금 그대로 펼침·강조)
- 진행 불빛: 대화 불빛은 '최근 대화' 줄에서만 그림 (agent 줄 `worst`·agent 아래 줄·agent 화면 대화 목록의 StatusMark 뺌, 쓰지 않게 된 `RANK`·`worst` 정리). 상태판(board)·배지·OS 알림·Automation 줄 불빛은 그대로
- 시험: `app_shell_ui` 1b(세 버튼 메뉴 끝)·1c(Mac 여백 76px)·Bots 메뉴 너비·세 버튼 같은 자리 · `status_ui` 접힘 점(기다림 0 = 없음 · 2 = 점·툴팁·배지 숨음) · `project_ui` 7d-0(머리 순서·한 줄·패널 끝) · `status_ui` 불빛 최근 대화 줄만 · agent 화면 대화 불빛 없음 · 15(최근 대화 누름 = 트리 반응 없음, agent 아래 줄 누름 = 강조)

### G7 앱 데이터 백업
- 서버 `server/backup.mjs` 하나: 대상 = 데이터 폴더(맨 위 `electron/`·`run/` 제외, 안에 든 백업 폴더·HOME 제외) + agent 홈 → `<데이터 폴더 옆 backups>\<YYYY-MM-DD_HHMM>\{data,home}` (같은 분 두 번째 = `-2`)
    - 링크(심볼릭·정션) = lstat로 보고 건너뜀 (안으로 안 들어감) · 지우기도 링크는 링크만 (`rmSafe`)
    - 임시 이름 `.tmp-<이름>`에 다 쓴 뒤 이름 바꿈 · 사라짐·잠김·권한 파일 = 건너뛰고 셈(skipped) · 디스크 가득 등 그 밖 = 임시 폴더 지우고 실패 · 끊긴 임시 폴더는 다음 백업 때 정리
    - 최근 7개: 이름 모양 + 표시 파일 `.acora-backup`이 있는 폴더만 지움
    - 자동: 서버 시작 때 + 1시간마다 확인, 마지막이 24시간 전이면 (마지막 시각 = `backups\last.json`, 데이터 폴더 아님) · 한 번에 하나
- 자리 원본 한 곳 = `shared/os.cjs backupDir` (서버 `paths.mjs backupDir`·바탕화면 앱 같이 씀). `ACORA_BACKUP_DIR` = 시험용 덮어쓰기 (run.mjs가 시험 폴더 안으로 → 시험 서버 시작 백업이 %TEMP%에 안 쌓임)
- API `GET /api/backup` → `{ok, last, count, dir}` · `POST` (humanOnly) → `{ok, at, skipped}`
- 화면: 설정 '반복 상한' 아래 '백업' 줄 = 마지막 시각(없으면 '없음') · [지금 백업] · [백업 폴더 열기](바탕화면 앱만) · 툴팁만
    - 폴더 열기 다리: 열기용 다리가 없어 새로 하나 `acoraDesktop.openBackups()` (인자 없음, 메인이 `backupDir`을 만들어 `shell.openPath`) · 브라우저 = 버튼 없음
- 복원: 안 만듦. README 한 줄 (앱 끄고 data → 데이터 폴더, home → 문서\Acora 복사)
- 시험: `backup_api` 9 (K0 자리 · K1 제외 · K2 정션 안 따라감·대상 그대로 · K3 7개·남의 폴더 그대로·지울 때 정션 · K4 실패 반쪽 없음·잠긴 파일 · K5 가짜 시계 24시간 · K6 서버 시작 백업·GET·POST 사람만) · `backup_ui` 3 · engine · composer_ui·btw_api·project_flow 그대로
- 남김·위험: 바탕화면 앱 [백업 폴더 열기]는 진짜 Electron으로 안 눌러 봄 (desktop_smoke는 병합 뒤) · 백업에 데이터 폴더의 로그인 정보 파일(community_auth.json 등)도 같이 복사 (같은 PC 같은 사용자 폴더) · 사용자 자산이 커지면(파일 많음) 하루 한 번 전체 복사 시간·용량이 늚 (지금 ≈ 6MB)

### G6
- 눈 = 편집기 하나(`Plan.jsx` Editor)의 오른쪽 위 도구 줄 → 입력칸 캔버스·대화 속 카드·Automation 화면 모두 같은 버튼 (화면별 따로 없음). 툴팁 '간단히 보기'만
- 그림 = 같은 React Flow 그래프(노드·화살표·갈래·병렬·되돌아감 그대로) · 노드만 `SimpleNode`(번호 + 짧은 이름표, 원래 글은 툴팁) · 보기 전용(만드는 중 포함 고치기 막음 → 요약과 그림이 안 어긋남). 세 번째 그리기 부품 없음
- 목록 보기: 눈 없음 · 목록으로 넘기면 원래 보기로 (가장 단순·일관: 짧은 이름표는 그래프 보기용)
- 서버 `server/plansimple.mjs` `POST /api/plan/simplify {as, plan}` → `{labels:{nodeId}, cached}` · 앱 AI(`server/ai/llm.mjs`, 엔진 연결층) 1회 구조화 출력 · 사람만(humanOnly, desktop 아님) · 엔진 없음 503 · 실패 502 한 줄(저장 안 함)
- 원본 하나: 데이터 폴더 `plan-simple.json` {판 키: {labels, at}} 최근 300개. 판 키 = 시작점 뺀 노드 id·종류·이름·항목 글 sha1 (자리·화살표 제외). plan 복사 없음 · 같은 판 = AI 안 부름 · 같은 판 동시 요청 = 1회
- 시험: `plan_simple_api` 7 (같은 판 안 부름·글 바뀜 새로·동시 1회·실패 저장 안 함·사람만) · `plan_simple_ui` 4 (눈 → 같은 노드 수·화살표·보기 전용 · 다시 → 원래 · 목록 넘김 · 도는 고리·실패 한 줄). 가짜 claude 구조화 호출 기록 `FAKE_CLAUDE_LOG.schema` 추가
- 남김: 이름표 글자 수(12자 이내 요청·16자 자름)는 진짜 haiku로 못 봄 · 판 키에 노드 id가 들어가 같은 글이라도 id가 다르면(붙여넣기 등) 다시 부름

### G3 삭제
- 부품 하나 `src/slots/ItemMenu.jsx` (+ `itemMenu.css`): `ItemMenuHost`(AgentWorkspace가 감쌈) = 떠 있는 항목 메뉴 + 삭제 확인 창 하나. 입구 셋이 같은 것을 씀: 우클릭 `useItemMenu()(item)` · 보기 화면 ⋮ `ItemMore` · 파일 줄 지우기 아이콘 `useAskDelete()` (확인 창 바로)
    - 항목 = `{kind, id, name, open?, remove?}`. 종류마다 다른 것은 만드는 함수 세 개(`artItem`·`autoItem`·`fileItem`)의 열기·삭제뿐, 이름·없어지는 것 글은 `KINDS` 한 곳. open 없으면 메뉴에 삭제만, remove 없으면 열기만
    - [새 창에서 열기] = `open(kind, id, extra, nw=true)` (Ctrl+클릭과 같은 길, `openDash`·`openAuto`에 nw 인자) · 지운 뒤 `onRemoved` = 그 항목 탭 닫기, 목록은 이미 있는 SSE(DASHBOARD_UPDATED · AUTOMATIONS_UPDATED)·파일 칸 다시 읽기
- 자리: 아티팩트 보기 머리 끝 ⋮(주인만) · Automation 화면 [지금 실행] 오른쪽 ⋮ (⋮ 메뉴 = 삭제만) · 우클릭 = agent 화면 아티팩트 줄·갤러리 카드 `[data-dash]`(주인만 삭제) · Automation 줄 · 파일 줄 · Automation 목록 줄 · 왼쪽 메뉴 agent·대화 줄
- 확인 창 글 = 서버가 지우는 것 그대로: 아티팩트 '화면과 데이터가 지워짐. 패널 대화는 남음'(DELETE가 기록·폴더만, 패널 대화 남김) · Automation '예약 실행이 멈추고 workflow가 지워짐. 전용 대화 기록은 남음'(`remove`는 automations 기록만 지움, 시안의 '전용 대화가 지워져요'와 다름) · 파일 '이 agent의 모든 대화에서 빠짐'
- 새 API 없음. 대화 삭제 API 없음 → 왼쪽 메뉴 대화 줄은 [새 창에서 열기]만. agent DELETE(`/api/agents/:id`)는 서버에 있지만 그 agent의 Automation·아티팩트·대화를 정리하지 않음(registry 주석) → 화면에 안 붙임 (판단 필요)
- AgentFiles 자기 확인 줄(지우기·취소)·쓰지 않게 된 CSS(`.ag-frow.ask`·`.ag-frow .aw-btn`·`.ag-danger`) 뺌. 줄 지우기 아이콘은 남기고 같은 확인 창으로
- 같이 고침: AutomationTab·DashboardTab = 탭이 닫힌 뒤 늦게 온 응답 버림 (지운 직후 '열 수 없는 …이라 탭을 닫았어요'가 '삭제함' 알림을 덮던 것)
- 시험 `item_menu_ui` 8/8 (D1 우클릭 메뉴·새 탭 · D2 확인 창 Esc·바깥·취소 · D3 아티팩트 ⋮ 삭제·탭 닫힘 · D4 갤러리 카드 · D5 Automation 줄 새 탭 → ⋮ 삭제 · D6 Automation 목록 · D7 파일 우클릭·아이콘 같은 창 · D8 왼쪽 메뉴 새 창만) · `agent_ui` 4b 확인 창으로 바꿈

### M3 Mac api 시험 실패 (12-01)
- 근거: GitHub macOS api 실행 46661880521 (공개 사본 fab4691). 22파일 중 project_flow·artifact_check_api·queue_api만 통과, 로그에 EADDRINUSE 35번
- 원인 하나 (시험 쪽, Windows 전제): 시험이 서버를 `taskkill`로 끔 → Mac엔 없어 조용히 실패 → 앞 시험 서버가 4315에 남음 → 다음 시험 서버는 못 뜨고 시험이 남의 서버(다른 화면 비밀값·데이터 폴더)에 붙음
    - HUMAN_ONLY·403 'Acora 화면에서만' = 비밀값이 다른 서버 · ENOENT avatars·home/.deleted = 다른 데이터 폴더 · /lib/ 500 = DIST_DIR 다른 서버 · fetch failed = 남은 서버가 사라진 틈
    - 앱 버그 아님: 사람 확인(server/uisecret.mjs)·preload·Origin·쿠키에 운영체제 갈래 없음. 정적 파일 /lib/ 경로 처리도 path.resolve·isSafeSubPath (역슬래시 전제 없음)
- 고침: 시험 서버 끄기 원본 = `shared/os.cjs` killTree에 `wait` (Windows = taskkill 끝날 때까지 · 그 밖 = SIGKILL). 시험 23곳 taskkill 직접 부름 · run.mjs killAll → 이것 하나. desktop_platform M7b
- 연쇄에 가려 있던 것 (Mac 실제 동작 미리 점검)
    - 앱 버그: 시스템·데이터 폴더 거부(`server/appinstall.mjs` systemFolder, 플러그인·앱 설치 공용)가 고른 폴더만 실제 경로 → Mac 임시 폴더 `/var`→`/private/var` 같은 바로가기면 데이터 폴더 거부가 빠짐. 비교하는 쪽도 실제 경로
    - 시험: plugins G6 시스템 폴더 `C:\Windows` → 그 운영체제 것(Mac `/usr`, app_manage M8과 같음)
    - 시험 흔들림: backup_api K6 자동 백업 기다림 = 개수 + last.json (Windows에서 한 번 실패로 발견)
- 시험 (Windows): engine 13파일 · api 25파일 전부 통과. desktop_smoke는 Windows 전용(Electron exe·taskkill WM_CLOSE) 그대로
- Mac 다시 돌려 확인: api 전체. Mac 서버 SIGKILL은 서버만 끝내 가짜 claude 자식은 잠시 남을 수 있음(포트는 안 잡음)

### M4 Mac 남은 시험 실패 (12-01)
- 근거: GitHub macOS engine 실행 46667460771 (engine_claude 10/11 · engine_codex 28/30 · desktop_engines 0/0 · desktop_platform 31/35) · api 실행 46667469217 (perm_api P1 · caps_api A1·A9 · backup_api K0)
- 앱 코드 고침 2곳 (나머지는 시험의 Windows 전제)
    - `shared/os.cjs` killTree(win32, wait): taskkill이 없거나 실패하면 그 프로세스만 끝냄 (안 기다리는 쪽과 같음). M7b
    - 시험 전용 가짜 설치 스크립트 띄우기 한 곳 = `desktop/engines/util.cjs` testScript (Windows cmd.exe · 그 밖 /bin/sh + 프로세스 묶음). 전에는 claude·codex 설치기 둘 다 cmd.exe 고정
- desktop_engines 시작에서 죽음: 가짜 설치(cmd.exe) ENOENT → 설치 실패 → `fs.rmSync(codex.cmd)` 예외. 가짜 CLI도 .cmd뿐이라 D3 전부 실행 실패
    - 가짜 CLI = 운영체제별 (`tests/desktop_fakes.mjs`: Windows .cmd · Mac 실행 권한 있는 sh 껍데기) · 가짜 설치 = .cmd / .sh
    - D2 자리 = 그 운영체제의 공식 설치 위치·npm 네이티브·PATH (서버 codexBin과 같은지도 그대로). Windows만: D2b·D2c·D2d(셔임·확장자 없는 npm 스크립트) · D4j(.cmd claude) — Mac 쪽 같은 약속은 desktop_platform M5
- 골든 (C1·X1·X3): 고정본 = Windows에서 만듦 → 경로 구분자는 견주지 않음 · 규칙 속 임시 폴더 = rulePath 그대로 · 금지 폴더 입력 = 이 PC 절대 경로 표기 (Mac `//acora-secret`, 전에는 `C:\secret`이 Mac에서 상대 경로)
- desktop_platform: M1f 서버 DATA_DIR = 이 PC 기본 자리 (Windows만 옛 자리와 견줌) · M3d 기본값 = 이 PC · M8a navigator.platform 흉내 (Node 21+ navigator = 이 PC)
- api: Claude 보호 판정(`tests/engine-view.mjs`) = rulePath (전에는 Mac에서 `///var/…`) · K0 절대 경로 = 이 PC 루트
- plan_simple_api 엔진 중립: 가짜 codex도 구조화 출력이면 `FAKE_CODEX_LOG.schema` 기록 → AI 횟수 = 두 기록의 합 (ENGINES=codex S1~S5)
- 시험 (Windows): engine 13파일 전부 통과 · plan_simple_api·perm_api·caps_api·backup_api 세 상태(기본·codex·claude,codex) 통과
- Mac 다시 돌려 확인: engine 전체 · api 전체. 확인 못 한 것: Mac 러너에 진짜 claude·codex가 PATH·Homebrew에 있으면 desktop_engines D5(없음 판정)가 흔들림
