# 빌드 v16 계획: 옛 저장 모양 옮기기 · 대화 옆 창 커넥터 · Community 받기 (12-07 밤, 물구멍 검토 반영 · 사례 93~97)

- 출처: 12-07 밤 물구멍 검토 (사례집 91·92) + 주인 지적 3건
    - Automation 두 시각을 AI가 모름 → 주인 판정 = 12-06에 시작해 이어 쓰는 세션이 옛 도구 형식을 씀. 다만 Acora도 [맥락]에 옛 저장 모양을 보냄 (1단계)
    - 아티팩트 허용 띠가 안 보임 → 대화 옆 창이 커넥터·데이터 칸을 중계하지 않음 (2단계)
    - Community skill 250개 중 200개만 보임 + 들어갈 때 로딩 (3·4단계)
- 범위 밖: 도는 workflow의 남은 단계 고치기 (`plan-live-edit-v0.md`, 시안 먼저) · 4-4 AI 지침 영어판 · v15 4·5단계 결정 대기 11건
- v15 9단계(진짜 확인 · v0.4.0)와의 순서: v16을 먼저 병합 → 9단계 진짜 확인을 v15+v16 한 번에 → v0.4.0

---

## 0. 한눈에

| 단계 | 내용 | 규모 (추정) | 갈래 | 통과 기준 |
|---|---|---|---|---|
| 1 | 옛 저장 모양 = 데이터 버전 올리기로 | S | 갈래 A | store_engine · automation_api |
| 2 | 대화 옆 창도 커넥터·데이터 칸 중계 | S~M | 갈래 B | artifact_view_ui · chat_side_panel_ui |
| 3 | Community 받기: 상한 없앰 · 동시에 묻기 | S | 갈래 C | wf_catalog_api |
| 4 | 카드 그리기 시간 재기 → 느릴 때만 [더보기] | 재기 S · 더보기 S | 갈래 C (3 뒤) | 한 번 재기 스크립트 · wf_ui V17(만들 때만) |
| 9 | 마무리 | | main | 전체 시험 · 원본 dist 빌드·재시작은 주인 지시 |

- 갈래마다 작업 폴더(`acora-wt/v16a·v16b·v16c`) + `npm ci --prefer-offline` (링크 금지). 단계마다 커밋 + dev push
- 파일이 안 겹침: A = server/store·automations · B = src/slots 아티팩트 창 · C = server/wfcommunity·WorkflowsPage → 병합 충돌 없음 (추정)
- 시험 규칙 그대로: 4300번대 · 임시 데이터 · 서버 1 + Edge 1 · 메모리 1.5GB 이하 시작 안 함 · 진짜 claude 0회 · 진짜 Supabase 0회 (가짜 tests/fake-supabase.mjs)

---

## 1단계. 옛 저장 모양 = 데이터 버전 올리기로 (사례 91)

<지금>

- v15가 바꾼 저장 모양 두 개를 '읽는 곳'에서 바꿈
    - Automation workflow 시작점 when: 규칙 하나 `{every,at}` → `{rules:[…]}` = `whenOf`·`whenText`·WhenPop이 `cleanWhen`으로 읽을 때
    - 실행 기록: `lastRun` 칸 → `runs` = `server/automations.mjs` `autos()` (71~75줄)
- 그 길을 안 거치는 곳은 옛 모양 그대로: Automation 패널 [맥락](`server/agents/workspace.mjs:760`) · 앱 도구 workflow 읽기(`server/agents/apptools.mjs:201`)가 `d.automations`를 바로 읽음 → AI에게 옛 모양
- 버전 올리기 원본은 이미 있음: `server/store/migrations.mjs` (SCHEMA·MIGRATIONS, 시작 때 repo.load가 한 단계씩 올리고 바뀐 파일만 다시 씀, 시험 S9)

<바꿀 것>

| 파일 | 바꿈 |
|---|---|
| `server/store/migrations.mjs` | `SCHEMA.workflow` 1→2 · `SCHEMA.automations` 1→2 · MIGRATIONS 두 줄 (아래) |
| `server/automations.mjs` `autos()` | lastRun → runs 줄 지움. 7일 지난 줄 지우기(보관 규칙)는 그대로 |
| 주석 | `cleanWhen`·`whenOf`의 '옛 모양도 읽음' = 저장본이 아니라 밖에서 오는 입력(이어 쓰는 세션의 옛 도구 형식 · 옛 제안 카드 · 옛 초안)을 받는 일로 고쳐 적음 |

- `MIGRATIONS.workflow[2]` = plan의 시작점 when만: `cleanWhen(when)`이 객체면 그것으로 바꿈. null(언제 없음)·틀린 모양 = 그대로 (지우지 않음 → checkPlan이 쓸 때 거름)
- `MIGRATIONS.automations[2]` = items마다: `lastRun` 칸이 있으면 `runs = runs || (lastRun ? [lastRun] : [])`, lastRun 지움
- 저장 파일 위치: workflow 종류 = Automation의 workflow 파일(`workflows\<이름>.json`)만 (repo.mjs 174·321줄) → 다른 저장본 영향 없음

<그대로 두는 것 · 이유>

- `cleanWhen`이 옛 모양 입력을 받아 주는 것: 이어 쓰는 Claude 세션은 처음 받은 옛 도구 형식으로 부름 (12-07 주인 판정, 엔진 쪽 사실 = 맡기기). 받는 함수가 하나라 따로 규칙 없음
- 옛 제안 카드(proposals.jsonl)·초안(wf_drafts): 적용·보내기 때 checkAuto·checkPlan이 새 모양으로 바꿈 → 옮기지 않음

<시험>

| 시험 | 확인 |
|---|---|
| store_engine (새 S23) | 옛 workflow 파일(schema 1, when 규칙 하나) + 옛 automations.json(lastRun) → load → 메모리·파일 모두 rules·runs, 두 파일 schema 2, 바뀐 파일만 다시 씀 |
| automation_api A15 고침 | '읽을 때 새 모양' → '서버 시작 뒤 파일이 이미 새 모양' (저장 요청 없이 파일 확인) |
| automation_api A12 더함 | 옛 모양으로 시작한 Automation의 [맥락] 글에 `"rules"`가 있고 `"when":{"every"`가 없음 |

---

## 2단계. 대화 옆 창도 커넥터·데이터 칸 중계

<지금>

- 저장한 아티팩트를 여는 화면 둘
    - agent 아티팩트 탭 `src/slots/DashboardTab.jsx`: /raw?data=live + 중계(데이터 칸 get·add·update·remove · 커넥터 mcp · SSE DASHBOARD_DATA 알림) + 허용 띠
    - 대화 옆 창 `src/slots/ArtWindow.jsx` DashWindow: /raw만 → 페이지에 `claude.use('mcp')` = null · Acora.data = 읽기 사본 → 띠 없음
- 3단계(v15) 계획이 아티팩트 탭만 적고 같은 종류(대화 옆 창)를 안 봄
- Claude: 아티팩트는 어디서 열든 같은 페이지가 같은 방식으로 돎 (보는 사람 허용 = 첫 호출)

<바꿀 것>

| 파일 | 바꿈 |
|---|---|
| 새 `src/slots/artRelay.jsx` | DashboardTab의 중계를 그대로 옮김: `useArtRelay({ id, ME, frame, on, dash, reload, flash })` → `{ ask, answer }` + `GrantBand({ dash, ask, answer })` (띠 마크업·`data-av-grant` 고리 그대로) |
| `DashboardTab.jsx` | 중계·띠 코드를 지우고 위 둘을 씀 · `on` = html 아티팩트 (주인 조건 뺌, 사례 97) · raw의 `data=live`도 html이면 늘 |
| `ArtWindow.jsx` DashWindow | `on = html 아티팩트` · raw에 `&data=live` (pick은 지금처럼 고칠 수 있을 때만) · 창 머리 아래 `GrantBand` |

- 켜는 조건 = 두 화면 모두 "html이면 켬" 하나 (사례 97)
- 판단 원본 = 서버: `/raw`가 주인이고 data=live일 때만 live·mcp를 줌 (projects.mjs 356줄). 화면은 '열어 둠'만 정함 → 주인이 아니면 서버가 읽기 사본만 줌
- 띠 모양·글·툴팁 = 지금 사전 열쇠(`dashboardTab.*`) 그대로. CSS `.av-grant`는 artifactView.css (ArtTools가 이미 불러옴 → 대화 옆 창에도 있음)
- watchTool 캐시 = 창마다 메모리 (지금 탭과 같음, 창을 닫으면 사라짐)
- null 그대로인 곳: 대화 옆 작은 미리보기(ChatSidePanel, 보기 전용) · 저장 안 한 대화 속 블록(선언 자리 없음)

<시험> (artifact_view_ui)

| 고리 | 확인 |
|---|---|
| W_창_허용띠 | 선언된 아티팩트를 대화 옆 창으로 염 → 첫 호출 → 창에 띠(서버·도구 이름) → [허용] → 페이지 글이 payload로 |
| W_창_데이터칸 | 대화 옆 창 iframe에서 Acora.data.add → 데이터 칸에 줄 · 다른 곳에서 바꾸면 창 문서가 change 받음 |
| W_창_거절 | [거절] → not_granted, 창을 다시 열면 다시 물음 |
| 기존 커넥터_* · 데이터_* | 아티팩트 탭 동작 그대로 (옮긴 뒤 회귀) |

---

## 3단계. Community 받기: 상한 없앰 · 동시에 묻기 (사례 92)

<잰 것> (12-07 밤, 진짜 Supabase에 같은 요청)

| 요청 | 크기 | 시간 |
|---|---|---|
| 1줄 | 0KB | 131~156ms |
| skill 200 | 72.6KB | 121~272ms |
| skill 250 전부 | 91.2KB | 150~295ms |
| workflow 2 (첫 연결) | 3.6KB | 1,297ms → 이후 76~160ms |

- so-what: 로딩 = 주고받는 횟수 (화면 열 때 차례로 5~7번 × 약 150ms). 양은 아님

### 3-1. 상한 없앰 (`server/wfcommunity.mjs` list)

- `limit=200` 두 곳 → 쪽 읽기 함수 하나 `readAll(table, cols, page)`: `order=id.asc&limit=<page>` + 둘째 쪽부터 `id=gt.<앞 쪽 마지막 id>` (keyset), 덜 찬 쪽이 오면 끝 (사례 93)
    - why keyset: 좋아요·최신 순으로 건너뛰며 읽으면 읽는 사이 순위가 바뀐 줄이 겹치거나 빠짐. id 순 = 바뀌지 않음 → 겹침·빠짐 없음 (그사이 새로 들어온 줄은 다음 1분 캐시에)
    - 좋아요 → 최신 정렬 = 이미 있는 `list()`의 정렬 한 곳 (서버 정렬 안 씀)
- 쪽 크기 = 한 응답 상한 `BODY_MAX` 2MB ÷ 한 줄 최대 크기 (사례 94, 평균 어림 아님)
    - workflow 줄 최대 약 18KB: 지도 노드 41개(줄당 약 90B) + 화살표 120개(약 110B) + 제목·요약(한글 3B × 160자) + skills → 2MB ÷ 18KB ≈ 110 → **100줄**
    - skill 줄 최대 1KB 아래 (제목 40·요약 120자·저장소·종류) → 2,000 → Supabase 한 번 최대 1,000줄(기본값) → **1,000줄**
    - 상수 = `PAGE = { workflows: 100, skills: 1000 }` + 계산 근거 주석
- 화면·목록 모양 그대로 (한 목록, 1분 캐시)
- limit: 수천 개가 되면 쪽 수만큼 차례로 읽음 (5,000개 ≈ 10번 ≈ 1.5초, 추정). 그때 = 거르기·찾기를 서버(Supabase)로 옮기는 별도 설계

### 3-2. 동시에 묻기 (`GET /api/wf-community`, 232~244줄)

- 지금 차례: 이메일 세션 → 목록(+작성자 이름) → 좋아요 세션 → 좋아요 → 설치 상태 → 내 글 → 닉네임
- 바꿈: 서로 기다릴 필요 없는 것을 한 번에
    1. 세션 둘(이메일 · 좋아요)을 동시에 (파일 읽기, 만료 때만 새로 받기)
    2. 그다음 동시에: 목록 · 좋아요 · 설치 상태 · 내 글 · 닉네임
        - 빌드 때 고침: 설치 상태는 목록 바로 뒤에 (새 판 판정 `installedFrom`이 방금 받은 목록을 읽음 → 동시에 하면 옛 목록으로 판정, C18이 잡음). 주고받기 없음 = 차례 수 그대로
- 오류 처리 그대로: 목록 실패만 `error` 한 줄, 나머지 실패는 빈 값
- 기대: 차례 5~7번 → 2~3번 (약 0.3~0.5초, 추정). 첫 연결 1.3초는 남음
    - 남는 차례: 작성자 이름(profiles)은 목록을 받은 뒤에만 물을 수 있음 (목록 1분 캐시 안이면 생략)

<시험> (wf_catalog_api + tests/fake-supabase.mjs)

| 고리 | 확인 |
|---|---|
| fake-supabase | `limit`·`order=id.asc`·`id=gt.` 받기 + 한 번 최대 1,000줄 (진짜 기본값과 같게) + 요청마다 시작·끝 시각 기록(`FK.log`) |
| C22 상한 없음 | skill 1,050 + workflow 103 → 목록 1,153줄 · 겹침 없음 · 순서 = 좋아요 → 최신 · skill 2쪽·workflow 2쪽 읽음 |
| C23 동시에 | 가짜 기록에서 좋아요·내 글·닉네임 요청이 목록 요청의 답보다 먼저 시작됨 (시간 기준 아님, 사례 95) |
| 기존 C2·C15·C17 | 한 목록·좋아요·설치 상태 그대로 |

---

## 4단계. 카드 그리기 시간 재기 → 느릴 때만 [더보기]

<결정 임계값 (재기 전에 정함)>

- 잴 것: Community 탭을 누름 → 카드가 다 그려짐 (다음 그림 두 번 뒤) 까지, 가짜 서버(받는 시간 0에 가깝게)
- 기준: skill 1,000 + workflow 50에서 200ms 이하 = [더보기] 안 만듦 · 넘으면 만듦
    - why: 화면 반응이 바로로 느껴지는 범위 약 0.1~0.2초 (추정). 지금 250개는 이 기준 안일 가능성 (추정)
- 재는 법: 한 번 재는 스크립트 (`tests/out/`에 결과, 시험 묶음에 안 넣음 · 사례 95). 250 · 1,000 두 크기 결과를 이 문서 4절에 적음

<잰 결과> (12-07 밤, headless Edge · 가짜 서버 · 7번 가운데값 · `tests/out/measure_community_render.mjs`)

| 크기 | Community 누름 → 다 그려짐 | 탭 바꿈 (받기 없음 = 그리기만) |
|---|---|---|
| skill 250 + workflow 50 (카드 300) | 550ms (529~705) | 415ms (360~525) |
| skill 1,000 + workflow 50 (카드 1,050) | 2,171ms (1,810~2,903) | 1,700ms (1,462~1,740) |
| [더보기] 뒤 · 1,000 + 50 (카드 60) | 282ms (220~376) | 83ms (39~118) |

- 판정: 1,050장 2,171ms > 200ms → [더보기] 만듦 (V17). 지금 크기(250)도 기준 밖이었음 (추정 빗나감)
- caution: [더보기] 뒤에도 '누름 → 다 그려짐'은 200ms 위 = 화면 열기 + 목록 받기(1,050줄) 몫. 카드 그리기만은 83ms
- limit: headless Edge(GPU 끔) 값. 진짜 앱 창 값은 9단계 진짜 확인에서

<넘어서 만듦: [더보기]>

| 파일 | 바꿈 |
|---|---|
| `src/apps/WorkflowsPage.jsx` | 그리는 수 `shown` (처음 60) · 거른 목록 `list.slice(0, shown)` · 끝에 [더보기] 버튼(글 = 사전 `common.more`, 아이콘 없음) → +60 · 탭·종류가 바뀌면 60으로 |
| 그대로 | 거르기·개수·Saved·쓰는 skill·이 skill을 쓰는 workflow·설치 상태 = 전체 목록 (서버에서 나눠 받지 않음) |

<시험> (wf_ui)

| 고리 | 확인 |
|---|---|
| V17 더보기 (만들 때만) | 1,050개 → 카드 60 · 개수 1,050 · [더보기] → 120 · 탭 바꿈 → 60 · 61번째 뒤 항목도 Saved에 보임 |

---

## 9단계. 마무리

1. 갈래 A·B·C 병합 → 전체 시험(엔진·API·화면·desktop)
2. 원본 dist 빌드·앱 재시작 = 주인 지시 때만 (재시작 직전 있는 백업 한 번)
3. 재시작 뒤 진짜 확인 (v15 9단계와 한 번에)
    - Automation 데이터 파일이 새 모양으로 바뀌었는지 (옛 '사이트 posthog 데이터 대시보드')
    - 대화 옆 창에서 '이번 주 데스크' → 띠 → [허용] → 일정·메일
    - Community 들어가는 시간 (재시작 직후 첫 번 · 두 번째) · skill 250개 다 보임
4. v0.4.0 릴리스 (v15와 함께, Acora-Setup.exe 같이)

---

## 물구멍 점검 (계획 단계)

| 항목 | 질문 | 판정 |
|---|---|---|
| 1 MIGRATIONS | 새 길인가 → 있는 버전 올리기 원본에 얹음 | 구조에 맞음 |
| 1 cleanWhen 남김 | 조건부 예외인가 → 밖에서 오는 입력을 받는 함수 하나 (저장본 규칙 아님) | 구조에 맞음 |
| 2 artRelay | 새 통로인가 → 있는 중계를 옮겨 두 화면이 같이 씀. 판단은 서버 /raw 하나 | 구조에 맞음 |
| 2 미리보기 null | 같은 종류 빠짐인가 → 보기 전용·선언 없음, Claude도 보는 화면에서만 | 구조에 맞음 |
| 3 쪽 크기 | (2차) 평균 2줄로 어림 → 줄 크기 상한에서 계산 (사례 94) | 고침 |
| 3 쪽 읽기 | (2차) offset + 좋아요순 + 겹침 지우기 = 빠짐은 못 막음 → id keyset (사례 93) | 고침 |
| 3 시험 C23 | (2차) 시간 기준 → 요청 겹침 기록 (사례 95) | 고침 |
| 4 재기 | (2차) 실패 없는 시험 → 한 번 재기 스크립트 (사례 95) | 고침 |
| 2 켜는 조건 | (2차) 탭·창 조건이 다름 → html 하나, 판단은 서버 (사례 97) | 고침 |
| 위험 1 백업 | (2차) 이 경우에만 복사 → 있는 백업 (사례 96) | 고침 |
| 4 [더보기] | 없는 문제인가 → 재서 기준을 넘을 때만 | 사례 92 반영 |
| 직전 목록 먼저 보여 주기 | 원본 둘 (서버 캐시 옆 사본) | 거둠 (사례 92) |

## 위험 · 한계

- risk 1: 1단계 첫 실행 때 저장 파일을 다시 씀 → 쓰기 실패 시 기존 S19(디스크로 맞춤) 규칙 그대로. 재시작 직전 있는 백업 한 번 (`POST /api/backup`, 사례 96)
- risk 2: 2단계로 대화 옆 창에서도 데이터 칸 쓰기가 됨 = 아티팩트 탭과 같은 권한 (주인만, 서버가 정함)
- limit: 이어 쓰는 세션이 옛 도구 형식을 쓰는 것은 Claude Code 동작. Acora에서 바꾸지 않음 (새 대화는 새 형식)
- limit: 3단계 기대 시간은 가짜 지연으로만 확인. 진짜는 9단계에서 잼
- limit: 줄 최대 크기는 Acora가 올릴 때 거르는 상한(packMap) 기준. DB에 직접 넣은 줄이 더 크면 응답 상한 오류 한 줄(기존 responseTooLarge)로 드러남
