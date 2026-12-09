# 빠른 묶음 빌드 계획 (12-07, 아직 빌드 안 함)

- 출처: 12-07 미뤄 둔 것 점검 → 설계 없이 끝낼 수 있는 것 7건 → 물구멍 점검(질문 머리 채우기 거둠, 숫자는 지우기, 판 번호는 내용 해시) 뒤 남은 6건
- 갈래 없음: 모두 main에서 차례로. 단계마다 커밋 + dev push
- 쓰시는 앱에 영향이 가는 것은 Q7(화면 빌드·재시작)뿐. Q1~Q6은 이 폴더의 코드·문서만 바꿈 (서버 변경은 재시작 때 반영)

---

## 0. 한눈에

| # | 할 일 | 크기 (추정) | 시험 |
|---|---|---|---|
| Q1 | v15 계획 문서에 물구멍 14건 반영 | 15분 | 없음 (문서) |
| Q2 | 묶음 개수 자르기 없앰 (= v15 1단계, 고친 안) | 1시간 | engine 전체 + genui_engine U6d |
| Q3 | 용어 설명에서 질문 수 숫자 지우기 | 15분 | engine 전체 (terms_check) |
| Q4 | 아티팩트 덮어쓰기에 판(내용 해시) 확인 | 1시간 | api 전체 + engine 전체 |
| Q5 | `.mock-tmp/` 정리 + 마케팅 봇 md | 10분 | 없음 |
| Q6 | 기록: 사례집 82 · 메모 v6 줄 · 할 일 목록 | 5분 | 없음 |
| Q7 | 앱 반영: 화면 빌드 → 전체 시험 → 재시작 (묻고) | 20분 + 시험 시간 | 전체 (engine·api·ui) |

---

## Q1. v15 계획 문서에 물구멍 14건 반영 (`docs/specs/next-build-v15.md`)

| 절 | 고칠 것 |
|---|---|
| 1단계 | 1-2 = 조각 개수 상한(UI_MAX_COMPONENTS) 자체를 없앰 · 1-3 = 비교·숫자는 Grid로 줄바꿈, 최대 없음 → Q2로 이미 함 표시 |
| 2-1 | '같은 규칙 하나로' 지움 |
| 2-2 | anchors 칸 없앰 → runs 줄마다 `rule`(규칙 열쇠), 마지막 시각 = runs에서 찾음. limit: 20개 밖이면 다음 정시부터 |
| 2-3 | lastRun 칸·API 모두 없앰 → 읽는 곳(status.jsx autoState·AutomationsPage·시험)이 runs[0] · 20 = capPlans 상수에서 |
| 3-2 | "권한 요청이 오면" → "권한 요청의 답 원본 = mcpGrant" |
| 3-3 | 도구 이름 대조 지움 (Claude도 안 함). server 표시 이름 → 엔진 이름만 inventory 표 |
| 4-0 | ACORA_LANG 지움 → 시험 임시 데이터 settings.json lang · 영어 시험은 설정 API |
| 4-4-5 | 근거 = "지침 언어 ≠ 사용자 언어" · Claude Code 답 언어 방식 확인을 착수 확인에 |
| 4-4-6 | 맞음/아님 계속 받는 이유 = 답 언어 줄 때문에 한국어로 답할 수 있음 |
| 4-4-7 | `{{t:열쇠}}` 대상 = AI 글 속 화면 이름 전부 (JS 글은 t(), md는 자리 채우기) |
| 4-5 | 코드 grep 열쇠 확인 지움 → 없는 열쇠 = 시험 모드 콘솔 오류, i18n_ui가 0건 확인 |
| 물구멍 표 | 1-2·2-2·2-3 판정 고침 |

---

## Q2. 묶음 개수 자르기 없앰 (`src/genui/expand.js`)

<바꿀 것>

| # | 곳 | 지금 | 바꿈 |
|---|---|---|---|
| 2-1 | bundle() `list(v, n)` | people 20 · gallery 12 · steps 12 · compare rows 12 · chart labels 60·series 8·values 60 | `list(v)` = 배열이면 그대로 (n 인자 없앰) |
| 2-2 | `UI_MAX_COMPONENTS` 상수 + check()의 개수 검사 | AI 지침에도 없는 숨은 상한 60 | 상수·검사 지움. 크기 16KB(UI_MAX_BYTES)·깊이(UI_MAX_DEPTH)는 그대로 |
| 2-3 | compare | root Row + 카드 weight · 3개 넘으면 버림 | root `Grid columns = min(개수, 3)` · 카드 weight 지움 · 2개 미만만 오류 '비교는 2개부터' |
| 2-4 | metrics | root Row + weight · 4개 넘으면 버림 | root `Grid columns = min(개수, 4)` · weight 지움 · 2개 미만만 오류 '숫자 묶음은 2개부터' |
| 2-5 | 맨 위 주석 | | "글·개수를 자르지 않음. 크기 = 16KB · 깊이만" |

- Grid는 이미 있는 조각 (`src/genui/catalog.jsx`, columns 1~4 · 좁은 칸(560px 이하)은 2열, `genui.css` 48줄) → 새 조각 없음
- AI 지침 `server/genui.mjs` 그대로: "2~3개를 같은 기준으로. 4개 넘으면 표로" · "핵심 숫자 2~4개" = 쓰임 안내
- 깊이: compare = Grid > Card > Column > Table > Text (지금 Row 자리에 Grid, 같은 깊이)

<시험> `tests/genui_engine.mjs`

- U6d (새): gallery 30 · people 30(사진·메모) · chart labels 100·series 10·values 100 → 그대로 · 실제 깨졌던 steps 13개(글 포함) → 오류 없음 · compare 4 → Grid columns 3, 카드 4 · metrics 5 → Grid columns 4, Metric 5 · AI가 쓴 components 100 → 오류 없음 · 16KB 넘음 → '16KB까지' 그대로 · compare 1 → '비교는 2개부터'
- 기존 줄 고침: 28줄 compare 1개 오류 문장
- 화면 시험 `tests/genui_ui.mjs` G7(metrics 2 = `.gu-metric` 2개)은 Grid여도 그대로 통과 예상 → Q7에서 확인

<통과> `node tests/run.mjs engine` 전체

---

## Q3. 용어 설명에서 질문 수 숫자 지우기 (`shared/terms.mjs` 10줄)

- 지금: `객관식 질문(4개·보기 6개까지) 또는 양식 하나(칸 6개까지, 긴 글·표 칸도 됨)`
- 바꿈: `객관식 질문 또는 양식 하나(긴 글·표 칸도 됨)`
    - why: 상한 원본 = 도구 정의 maxItems(ASK_Q_MAX·ASK_OPT_MAX) + 양식 형식 안내(FORM_FORMAT, FORM_FIELDS_MAX) — AI는 이미 거기서 봄. 넘으면 도구 오류로 같은 턴에서 고침
- 골든 파일(`tests/fixtures/*-golden.json`)에는 도구 이름 목록만 있음 (12-07 확인) → 고칠 것 없음

<통과> engine 전체 (terms_check · engine_claude · engine_codex)

---

## Q4. 아티팩트 덮어쓰기에 판 확인 (Claude publish_version base_version과 같은 방식)

<문제> (v9 5절에서 넘긴 것)

- 전체 저장(artifact_save · API 덮어쓰기)은 예전에 읽은 내용으로 덮어쓸 수 있음. 여러 대화·Automation이 같은 아티팩트를 고칠 때, 또는 엔진 Edit로 파일이 바뀐 뒤 같은 대화가 옛 내용으로 전체 저장할 때
- 부분 고치기(엔진 Edit)는 엔진이 이미 막음 → 그대로

<판 = 지금 파일 내용의 해시>

- 원본 = 아티팩트 파일 그 자체. 판 = `sha1(지금 파일 내용)` 앞 12자
    - why: 저장본의 `x.hash`는 파일 감시(fileChanged)가 늦게 갱신할 수 있음 → 비교는 저장 순간 파일을 읽어서. 새 칸·새 번호 없음

<바꿀 것>

| # | 곳 | 내용 |
|---|---|---|
| 4-1 | `server/agents/projects.mjs` dashRead | 돌려줄 때 `rev` = 읽은 html의 sha1 앞 12자 |
| 4-2 | `server/agents/apptools.mjs` artifact_read | 첫 줄 = `[id] 제목 · 판 <rev> · 파일 <경로>` |
| 4-3 | projects.mjs saveHtml | `dashId`가 있으면(덮어쓰기) `base` 필수: 같은 잠금(dataLock) 안에서 지금 파일을 읽어 rev 계산 → 없음 = 400 `BASE_REQUIRED` · 다름 = 409 `ARTIFACT_CHANGED` (지금 rev 붙임). 새로 만들기는 base 없음 |
| 4-4 | apptools artifact_save 스키마 | `base: str('고칠 때 필수: artifact_read 첫 줄의 판')` · 오류 글 = BASE_REQUIRED "고칠 때는 artifact_read로 읽은 판(base)을 같이 준다" · ARTIFACT_CHANGED "그사이 바뀜: artifact_read로 다시 읽고 고친다 (지금 판 <rev>)" → AI가 같은 턴에서 고침 |
| 4-5 | API `POST /api/projects/:id/dashboards {kind:'html', id, base}` | 같은 saveHtml 규칙 하나 (사람·AI 구분 없음). 화면은 덮어쓰기를 안 함(새로 만들기만) → 화면 코드 바꿀 것 없음 |
| 4-6 | 판 계산 함수 | `artRev(html)` 하나를 export (dashRead·saveHtml·시험이 같이 씀). API 응답 칸은 만들지 않음 (사례 83) |

- 그대로: 데이터 칸(Acora.data) 쓰기 · 파일 직접 고침(엔진 Edit) · url 아티팩트

<시험>

- artifact_watch_api 또는 project_flow에 묶음 추가: read 첫 줄에 판 · base 없이 덮어쓰기 → BASE_REQUIRED · 틀린 base → ARTIFACT_CHANGED(지금 판) · 맞는 base → 저장 · 파일을 직접 바꾼 뒤 옛 base → ARTIFACT_CHANGED (감시가 늦어도)
- 기존 시험의 덮어쓰기 호출에 base 더함: artifact_data_api 143줄 · artifact_view_ui 116·127·181줄 (122줄 = 404 그대로) · 그 밖은 착수 때 grep (`kind: 'html', id`)
- 시험의 base = GET이 이미 주는 html → artRev(html)

<통과> api 전체 + engine 전체

---

## Q5. 정리

- `.mock-tmp/`
    - 옮김: `files.html`(작업 폴더 칸 시안) · `handoff.html` · `motion.html` → `docs/mockups/` (기준 시안 ui-v2.html과 같은 곳)
    - 주석 경로 고침: `src/slots/WorkFolder.jsx` 12줄 · `src/slots/workFolder.css` 1줄
    - 지움: `gen2.py` · `gen3.py` · `gen4.py` · `chk.mjs` (12-01~03 시안 만들 때 쓴 일회용 스크립트. 지우기 전 내용을 보고 시안 html이 그것 없이 열리는지 확인)
- 마케팅 봇 md `docs/marketing/community-skill-rules-for-marketing-bot.md`: 보낼 일 없음 (12-07 주인) → 아래 '정할 것' 기본 안 = 지움

---

## Q6. 기록

- 사례집 82·83: 12-07 물구멍 점검 때 이미 더함
- `src/slots/QuestionCard.jsx` 34줄 주석 "머리(단계 이름)" → "머리(AI가 쓴 짧은 이름)" (Q6 커밋)
- 메모 v6 줄 "질문 카드 머리(단계 이름) 서버가 안 채움(작음)" → 안 하기로 함
- `next-build-v3.md` 7장: 끝난 것 표시 없음 (이번 묶음은 v3 항목이 아님)

---

## Q7. 앱 반영 (시작 전 묻기)

1. 남은 메모리 확인 (1.5GB 이하면 시작 안 함)
2. main에서 `npx vite build` → 이 순간부터 쓰시는 앱 화면이 새 dist를 읽음 (창 새로 고침 또는 재시작 때)
3. `node tests/run.mjs` (engine · api · ui 전체, 4315 · 임시 데이터) → 실패하면 고치고 다시. 실패 목록은 그대로 보고
4. 앱 재시작 (묻고) → 서버 변경(어제 `111a5d6` 양식·질문 카드 + Q3·Q4) 반영
5. 진짜 확인
    - 어제 경매 양식 대화: 제목이 끝까지 보임
    - 13단계 묶음 대화: 오류 없이 13단계
    - 아티팩트 하나를 AI에게 고쳐 달라고 해서 저장됨 (판 확인을 거침)

---

## 정할 것 (기본 안 = 그대로면 이것으로 감)

| # | 축 | 기본 안 | why: 결론이 바뀌는 이유 |
|---|---|---|---|
| E1 | 마케팅 봇 md | 지움 | 남기면 Supabase 규칙의 사본이 하나 더 생김 (원본 = `supabase/005_community.sql`) |

---

## 물구멍 점검 (계획 단계)

| 항목 | 점검 | 판정 |
|---|---|---|
| Q2 Grid로 바꿈 | 새 조각·새 규칙인가 → 있는 Grid 조각, 줄바꿈은 화면이 함 | 구조에 맞음 |
| Q2 최소 2개 오류 남김 | 이 경우에만인가 → '비교'의 뜻(둘 이상), 화면 모양 상한 아님 | 구조에 맞음 |
| Q3 숫자 지우기 | 상한을 말로 알릴 곳이 사라지나 → 도구 정의·양식 형식 안내가 원본 | 구조에 맞음 |
| Q4 판 = 파일 해시 | 새 번호 칸인가 → 아님, 저장 순간 파일에서 계산 · x.hash는 비교에 안 씀(감시 지연) | 구조에 맞음 |
| Q4 base 필수 범위 | 조건부 규칙인가 → '덮어쓰기면 필수' 하나, 사람·AI 같은 규칙 | 구조에 맞음 |
| Q5 시안 옮김 | 시안 원본 위치 둘(.mock-tmp · docs/mockups) → 하나로 | 구조에 맞음 |

## 위험 · 한계

- risk Q4: 엔진 Edit 직후 같은 대화가 전체 저장을 부르면 409가 늘어남 → AI가 다시 읽고 저장하는 왕복 1번 (Claude 아티팩트와 같은 동작)
- risk Q7: 화면 빌드 순간부터 쓰시는 앱 화면이 바뀜 → 시작 전 묻기
- limit: Q2의 화면 모양(Grid 줄바꿈)은 화면 시험·실제 화면에서만 확인됨 (Q7)
