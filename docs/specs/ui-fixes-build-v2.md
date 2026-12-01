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
