# 다음 빌드 v8 계획: 바깥 주소 아티팩트 (claude.ai 아티팩트 등) (12-03, 아직 빌드 안 함)

시안: https://claude.ai/artifact/DwhAft17Zp8P4gmKDFJ8j4 (보드 1 대화 카드 · 2 옆 창 · 3 채팅 옆 창 목록 · 4 agent 칸 + 우클릭 · 5 탭)
방식: 갈래 하나(작음) · 작업 폴더 npm ci(링크 없음) · 닿는 시험만 → 병합 뒤 전체 시험 · v7 릴리스(0.3.9) 뒤에 얹음
전제: v7 병합 끝남(47e729c)

12-03 사용자 결정
- 붙여 넣는 html 블록(```artifact)은 그대로 둠 (직접 만드는 경우가 늘 있음)
- claude.ai 아티팩트 = 바깥 주소(url) 아티팩트 하나로. 여는 곳 = 기본 브라우저
- 등록 = 있는 도구 artifact_add_url 하나 (서버가 커넥터 도구 결과를 엿보는 장치 없음, 사례집 43)
- 우클릭 = 열기·링크 복사 | 이름 바꾸기·목록에서 빼기 | 앱에서 원본 이름 바꾸기·앱에서 원본 제거하기 (둘 다 원본 사이트를 기본 브라우저로 엶)

## 0. 지금 코드와 시안의 차이 (코드 확인, 12-03)

| 시안 | 지금 | 바꿀 곳 |
|---|---|---|
| 같은 주소 다시 추가 = 그 항목 갱신 | 늘 새 항목 | server/agents/projects.mjs addUrl |
| AI가 바깥 결과물을 만들면 칸에 넣고 답에 링크 | 지시는 artifact_save만 (apptools.mjs 67줄) | apptools.mjs 지시·도구 설명 |
| 대화 카드 = 지구 + 주소 이름 + ↗ | acora: 링크 = 차트 아이콘 + '열기' (종류 모름) | ChatMessage a 렌더 |
| 대화에서 누름 = 옆 창 "앱 안에서 열 수 없는 페이지" + [기본 브라우저에서 열기] | acora: 링크 = 탭으로 엶 · ArtWindow는 html만 | AgentWorkspace onOpen · ArtWindow |
| 탭 = 같은 화면 | DashboardTab: webcheck 결과로 iframe 또는 "이 사이트는 여기서 띄울 수 없어요" | DashboardTab |
| 목록 = 지구 + 주소 이름 | ChatSidePanel 지구만 · ProjectPage '외부 주소' 글 | 두 목록 줄 |
| 우클릭 3묶음 | artItem = 새 창에서 열기 · 삭제 | ItemMenu artItem · KINDS |
| 이름 바꾸기 | 서버 PATCH title 있음, 부르는 화면 없음 | 메뉴 act |

## 1. 항목

| # | 무엇 | 어떻게 |
|---|---|---|
| X1 | 같은 주소 = 같은 항목 | addUrl: 이 agent에 같은 url(정규화한 href)이 있으면 새로 만들지 않고 그 항목을 돌려줌 (updatedAt만). 제목은 덮어쓰지 않음 = Acora 이름은 사람이 바꾼 것(X10)이 주인. 주소가 곧 정체 (커넥터 구분 없음) |
| X2 | AI 지시 | 도구 설명 + 지시 한 줄: 바깥 사이트에 결과물(claude.ai 아티팩트·문서·디자인)을 만들었으면 artifact_add_url로 넣고, 답에 `[제목](acora:artifact/<agent id>/<id>)` 링크. artifact_save 링크 줄과 같은 문장에 합침 (규칙 하나) |
| X3 | 주소 이름 원본 하나 | `hostOf(url)` (www. 뺀 호스트) 한 함수 → 카드·목록 두 곳·옆 창 머리가 같이 씀 |
| X4 | 바깥 주소 보기 부품 하나 | `UrlView({title, url})` = 지금 DashboardTab의 규칙 그대로 옮김: /api/webcheck가 띄울 수 있다면 iframe, 아니면 "앱 안에서 열 수 없는 페이지" + [기본 브라우저에서 열기] (옛 글 "이 사이트는 여기서 띄울 수 없어요 / 새 창으로 열기"를 이것으로). 옆 창(X6)과 탭(X7)이 같이 씀. claude.ai는 띄울 수 없는 쪽 |
| X5 | 대화 카드 | acora:artifact 링크가 이미 있는 GET /api/dashboards/:id?meta=1로 종류를 읽음 (한 번, 메시지 안 캐시) → url 종류 = 지구 + hostOf + ↗, html = 지금 그대로. 못 읽음(지워짐) = 지금 모양 그대로 |
| X6 | 대화에서 열기 = 옆 창 (종류 무관) | 대화 안의 저장 아티팩트(acora: 링크 카드·채팅 옆 창 목록) → 모두 ArtWindow에 {dash} 넘김. html = 저장본 raw 길(ArtifactBlock src, 이미 있음) · url = 머리(지구·제목·호스트·↗·링크 복사·닫기) + UrlView. 대화 밖(agent 칸·사이드바)은 지금처럼 탭 |
| X7 | 탭 | DashboardTab url 종류 = UrlView (규칙은 그대로, 부품만 X4로 옮김) |
| X8 | 목록 줄 | ChatSidePanel csp-ar · ProjectPage pp-dashrow: url 종류 = 지구 + hostOf ('외부 주소' 글 삭제) |
| X9 | 우클릭 | artItem이 종류를 보고 acts를 만듦: url = [열기 ↗ · 링크 복사] · [이름 바꾸기 · 목록에서 빼기] · [앱에서 원본 이름 바꾸기 ↗ · 앱에서 원본 제거하기 ↗]. html = 지금 메뉴 + 이름 바꾸기 |
| X10 | 이름 바꾸기 | 메뉴 act → 작은 입력 창 → PATCH /api/dashboards/:id {title}. html·url 같은 길 (Acora 이름만) |
| X11 | 목록에서 빼기 | 메뉴 가운데 묶음에 와야 하므로 act로 두고, 있는 확인 창 열기(useAskDelete)를 부름. 항목 종류는 `artifact` 그대로 (탭 닫기 TAB_OF가 종류로 찾음). 확인 창 글은 KINDS.artifact 한 곳에 아티팩트 종류별(html·url) 글: url = 단추 '목록에서 빼기' · '원본은 그대로'. 삭제 길·서버 removeDash 하나 |
| X12 | 앱에서 원본 … | 둘 다 url을 기본 브라우저로 엶 (열기와 같은 함수). 글만 다름, 툴팁 '원본 사이트를 기본 브라우저로 엽니다' |

## 2. 물구멍 점검 (계획 작성 때)

| 냄새 후보 | 판단 |
|---|---|
| claude.ai만 위한 모양·감시 | 없음: url 종류 하나, 호스트 이름만 표시 (X3·X8) |
| 원본 둘 (제목) | Acora 제목 = 책갈피 이름. 원본 제목은 claude.ai가 주인, Acora는 따라가지 않음 (앱에서 원본 이름 바꾸기 = 그쪽 화면을 엶) |
| 열 수 없음 화면이 옆 창·탭에 따로 | 부품 하나 ExtOpen (X4) |
| 삭제 확인 창을 url용으로 새로 | KINDS 한 곳에 종류 하나 더함 (X11) |
| 대화 카드가 종류를 추정 | 서버 기록(meta)을 읽음, 주소 모양으로 추정 안 함 (X5) |
| webcheck 결과에 따라 iframe/글 | 데이터(사이트 응답 머리)로 가르는 원래 규칙이라 그대로 둠. 1판의 "iframe 없앰"은 안 시킨 기능 빼기였음 (점검 12-03) |
| (점검 12-03) 대화 링크를 종류마다 다른 곳에서 엶 (url = 옆 창, html = 탭) | 조건부 규칙 → 대화 안 저장 아티팩트는 종류 무관 옆 창 하나 (X6, 맥락 중심 UX) |
| (점검 12-03) 같은 주소 다시 넣으면 제목 덮어씀 | Acora 이름 주인 둘(AI·사람) → 덮어쓰지 않음 (X1) |
| (점검 12-03) 확인 창 글 때문에 새 항목 종류 link | 탭 닫기(TAB_OF) 누락 → 종류 artifact 그대로, 글만 KINDS 한 곳 (X11) |

## 3. 시험

- 서버 (artifact_data_api 또는 project_flow에 더함): 같은 url 두 번 = 항목 1개·제목 갱신 · PATCH title · DELETE url 항목
- 화면 새 시험 `ext_art_ui` (가짜 엔진, 서버로 url 항목 만들어 둠)
    - 대화 acora: 링크 → 지구·호스트 카드 → 누르면 옆 창 ExtOpen, [기본 브라우저에서 열기] = window.open 가로채 주소 확인
    - 채팅 옆 창 목록 줄 = 지구·호스트 → 옆 창
    - agent 칸 줄 우클릭 = 메뉴 6개·구분선 2개 순서 · 링크 복사 = 클립보드 · 이름 바꾸기 → 목록 이름 바뀜 · 목록에서 빼기 → 확인 창 글 '원본은 그대로' → 사라짐 · 원본 두 항목 = 같은 주소 엶
    - 탭으로 열기 = 같은 UrlView (claude.ai 가짜 주소 = 띄울 수 없음 쪽) · 띄울 수 있는 가짜 주소 = iframe
    - 대화의 html 저장본 링크 → 옆 창 (탭 안 열림) · 같은 주소 다시 추가 = 사람이 바꾼 이름 유지
- 다시 돌릴 것: item_menu_ui · chat_html_ui · plan_list_ui(목록 줄) · engine

## 4. 정할 것 (기본 안)

1. 대화 안 저장 아티팩트 링크 = 종류 무관 옆 창 (기본, 점검으로 바꿈). 지금은 탭으로 열림 → 대화에서 저장본을 누르면 옆 창으로 바뀜
2. 앱에서 원본 두 항목은 Acora에서 만든 바깥 주소 모두에 보임 (Figma 등). claude.ai만으로 좁히지 않음

## 5. 남는 것

- claude.ai에서 원본을 지워도 Acora 목록은 모름 → 목록에서 빼기로 정리
- Codex agent는 claude.ai 아티팩트를 만들 수 없음 (html 아티팩트는 그대로)
