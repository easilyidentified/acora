# Community 빌드 계획 v1: Workflows → Community (workflow + skill) · 새 소개 양식 · 사이트 연결 (12-04, 아직 빌드 안 함)

출처: 마케팅봇 대화 12-04 (주인 결정) · 시안 = 그 대화의 "앱 홈·Community 시안", "소개 편집창 시안 2" · 사이트 시안 `5. 운영도구/site-mock/v4`
기준 코드: v0.3.9 (이 문서의 파일·줄 이름은 12-04에 직접 읽고 적음). v10(아직 빌드 안 함)과 닿는 파일이 다름 → v10 뒤에 얹음

## 0. 주인 결정 (확정)

- 앱이 중심, 사이트가 따라감. 흐름 = 앱 편집기 → 올리기 → Supabase(검수·승인) → 앱 목록 + 사이트 페이지 자동 생성. 사이트 → 앱 흐름 없음
- 앱의 Workflows 화면 → Community. 유형 탭 아래 전체 / Workflows / Skills
- skill = 주인 전담 (사용자 올리기 없음, "올려 주세요" 버튼은 나중). workflow = 사용자가 올림
- 유형 탭 = 사이트 유형 포함 (7개: 지금 5 + design 디자인 + video 영상)
- 올리기 창: "쓰는 skill" = 등록된 것에서 찾기 + GitHub에서 찾기 (아무 주소 입력 칸 없음, SKILL.md가 있는 저장소만, 설치는 주인이 등록한 판으로 고정)
- 소개 글: workflow 블록 = 지금처럼 넣기만 · 프롬프트 블록 = 글 상자 하나, 사이트에만 보이고 앱 설명 창에는 안 나옴
- 도우미·Saved = skill도 다룸. skill 카드·패널에도 좋아요 · 사용한 횟수

## 1. 구조 결정 (이 계획이 정한 것, 근거 포함)

| # | 결정 | 근거 (코드에서 확인) | 버린 안 |
|---|---|---|---|
| D1 | skill = 새 표 `skills` (workflows 표에 kind 칸으로 섞지 않음) | 이미 깔린 0.3.8·0.3.9 앱은 workflows 행을 모두 workflow로 읽음: 목록(`LIST_COLS`) → 패널 `fullPack` → `checkPack`이 "plan 단계 1~40개"로 거절 → 옛 앱에 깨진 카드가 뜸 | 한 표 + kind 칸 |
| D2 | skill의 id = 주인이 등록할 때 정하는 이름 `skill.<이름>` (`PACK_ID` 모양). 저장소 `owner/repo`는 그 skill의 속성(`repo` 칸, 겹침 금지). 저장소에서 id를 계산하지 않음 | 계산하면 `a/b-c`와 `a-b/c`가 같은 id가 됨 (점검 #1). id가 `PACK_ID`를 지나므로 Saved(`wfSaved`)·신뢰(`wfTrust`)·그림 주소(`community:`)를 그대로 씀. workflow id는 `u<8자>.w…`라 겹치지 않음 | 저장소 → id 계산 함수 · 별도 저장 목록 |
| D3 | workflow가 쓰는 skill = 꾸러미 `skills: ['owner/repo', …]` 한 곳. 표에 칸을 따로 만들지 않고 목록을 읽을 때 꾸러미에서 꺼냄 (`select=…,skills:pack->skills`) | 등록 안 된 저장소를 골라도 같은 칸. 주인이 그 저장소를 등록하면 연결이 생김 → '요청 대기' 상태가 따로 없음. 화면은 등록된 것만 보여 줌. 칸을 따로 두면 같은 사실이 두 곳 (점검 #2) | workflows 표 `skills` 칸 · `skillRequests` 칸 |
| D4 | skill [설치] = 지금 있는 플러그인 설치 함수 그대로 (`server/plugins.mjs` preview → add). 부르는 곳은 Community 서버 한 곳: 저장소·고정 판은 서버가 `skills` 표에서 읽고, 설치가 끝난 그 자리에서 횟수 +1 | GitHub 커밋 고정 zip · 스킬 파일만 옮김 · 실행 없음 · 사람 전용(`humanOnly`). 화면이 저장소 이름을 지어 보내거나 횟수를 따로 알리는 길을 두지 않음 (점검 #3. 써 본 횟수가 `wf-start` 한 곳에서 세는 것과 같은 모양) | 새 설치 코드 · 화면이 세 번 부르기 |
| D5 | [설치]에 agent 고르기 없음 (시안 수정) | 넣은 skill은 `server/capabilities.mjs forSession()`으로 모든 대화·모든 엔진에 들어감. agent별 설치라는 개념이 앱에 없음 | 시안의 agent 고르기 |
| D6 | skill 소개 = workflow와 같은 md 한 덩이(`readme`, `##` 절) + 같은 Storage(`wf-media`) | 앱 패널은 같은 렌더러(`ChatMessage`), 사이트는 같은 `##` 나누기. 사이트 시안의 절(이럴 때 쓰세요 · 결과 예시 · 작동 방식 · 쓰는 법)이 그대로 `##` 제목이 됨 | 절마다 칸 |
| D7 | 프롬프트 블록 = 소개 글 속 ` ```prompt ` 블록 (칸 따로 없음) | ` ```workflow ` 블록과 같은 방식 (`MdEditor.jsx` 81·138줄, `ChatMessage.jsx` 195줄). 꾸러미 규격·DB 그대로. 옛 앱에서는 코드 블록으로 보임 (비밀 아님, 허용) | 꾸러미 `prompt` 칸 |
| D8 | 내부 이름은 그대로: 주소 `/api/wf-community…`, 표 `workflows`, 화면 id `page:workflows`, 파일 이름 `Wf*`, `data-wf-*`, 저장 자리 `wfSaved`·`wfhelper/` | 화면 글자만 바뀜. 내부 이름을 바꾸면 열린 탭 기억·시험 selector 17개 파일이 같이 깨짐 | 전부 개명 |
| D9 | skill 쓰기 = 주인 PC의 등록 도구 (관리자 키는 환경변수, 앱·저장소에 안 넣음). `skills` 표에는 쓰기 규칙을 만들지 않음 | `shared/community-config.mjs` 머리: service_role은 앱에 절대 안 넣음 | 앱 안 관리자 화면 |
| D10 | DB 변경은 더하기만 (칸·표·함수 추가, 제약 넓히기) | Supabase 하나를 모든 설치 버전이 같이 씀. 0.3.8은 `industries·time_max·step_names`를 아직 고름 (003 머리 주석) | 칸 지우기·이름 바꾸기 |

## 2. 이름이 박힌 자리 (전수, 12-04 grep)

### 2-1. 화면 글자 "Workflows" → "Community"

| 파일:줄 | 지금 | 바꿈 |
|---|---|---|
| `src/apps/WorkflowsPage.jsx:153` | `<h1>…Workflows` | Community |
| `src/apps/WorkflowsPage.jsx:155` | title·aria "workflow 올리기" | 그대로 (workflow만 올림) |
| `src/apps/WorkflowsPage.jsx:157` | "Workflow 도우미" (title·aria) | "Community 도우미" |
| `src/apps/WorkflowsPage.jsx:170` | "Workflows 목록이 아직 열리지 않았어요" | "Community가 아직 열리지 않았어요" |
| `src/apps/WorkflowsPage.jsx:173-174` | "저장한 workflow가 여기에 모여요" · "이 유형 workflow 없음" | "저장한 workflow와 skill이 여기에 모여요" · "이 유형은 아직 없음" |
| `src/apps/WfHelper.jsx:33-34` | "Workflow 도우미" (aria·제목) | "Community 도우미" |
| `src/slots/AgentWorkspace.jsx:49` | `PAGES = { workflows: 'Workflows', … }` (탭 제목) | 값만 'Community' (키 workflows 그대로) |
| `src/slots/AgentWorkspace.jsx:404` | 왼쪽 줄 글자 (`data-side-workflows`) | Community |
| `src/slots/StartComposer.jsx:48` | "Workflows 둘러보기" (`data-start-workflows`) | "Community 둘러보기" |
| `src/slots/Settings.jsx:289` | 'Community 계정' · tip 'workflow를 올리고 받을 때만' | 그대로 (이미 Community) |
| `src/slots/Settings.jsx:302` | tip "…Workflows 도우미도 이 엔진" | "…Community 도우미도 이 엔진" |

### 2-2. AI가 읽는 글 (도구 설명·안내·시스템 글)

| 파일:줄 | 지금 | 바꿈 |
|---|---|---|
| `server/agents/apptools.mjs:85` | `workflow_upload_draft` 설명 "Workflows(공유 목록)에 올릴 양식 채우기 … 기본 형식 = ## 제목 5개(…)" | "Community(공유 목록)에 workflow를 올릴 양식 채우기 …" · 제목 목록은 `README_HEADS`에서 자동 (3-1) · `skills` 인자 추가 |
| `server/agents/apptools.mjs:86` | `types` enum = `TYPE_KEYS` | 자동으로 7개가 됨 (고칠 것 없음, 확인만) |
| `server/agents/apptools.mjs:125` | `app_help` 설명 "…Automation·Workflows 등" | "…Automation·Community 등" |
| `server/agents/acora-help.md:9, 63, 69-76` | "Workflows(나침반 아이콘)" · "## Workflows 화면" · "Workflow 도우미" | Community로 다시 씀 + skill 카드·[설치]·전체/Workflows/Skills 설명 추가. `app_help` topic 이름에 "Workflows"가 쓰이면 옛 이름도 찾아지게 둠 |
| `server/wfhelper.mjs:18-24` | `SYS` "'Workflow 도우미'… workflow 목록에서…" | 3-5 |
| 이 대화 agent들의 시스템 글 (용어 설명) | "workflow 올리기" 관련 문구 | 앱이 넣는 글(`shared/terms.mjs`·`appRules.mjs`)에 "Workflows 화면"이 있으면 같이 (빌드 0단계에서 grep 확인) |

### 2-3. 주석·문서 (동작 무관, 같은 커밋에서)

`README.md:20, 297, 336` · `server/wfcommunity.mjs:1` · `server/agents/workspace.mjs:1075, 1344` · `src/slots/MdEditor.jsx:18, 100` · `src/slots/ChatMessage.jsx:33, 293` · `shared/wfpack.mjs:11`

### 2-4. 시험

`tests/wf_catalog_api.mjs:78` (C1이 `TYPES` 5개 문자열을 그대로 비교 → 7개로) · `tests/fake-supabase.mjs:8` (`TYPES` 5개 + skills 표·skill_likes·rpc 추가) · `tests/wf_ui.mjs` · `tests/wf_upload_ui.mjs` ("기본 ## 5개" 확인) · `tests/sidebar_new_ui.mjs` · `tests/composer_ui.mjs` · `tests/icon_button_ui.mjs` · `tests/automations_page_ui.mjs` · `tests/wf_account_ui.mjs` · `tests/wf_drafts_api.mjs` · `tests/run.mjs:138-144` (가짜 서버에 넣는 예시 행)

## 3. 단계 (각 단계 = 통과 기준이 있고, 통과 못 하면 다음으로 안 감)

### 1단계. 규격 (`shared/wfpack.mjs`) — 서버·화면·시험이 같이 읽는 원본

| # | 무엇 | 어떻게 |
|---|---|---|
| 1-1 | 유형 7개 | `TYPES`에 `['design', '디자인'], ['video', '영상']` 추가. `TYPE_KEYS`·`cleanTypes`·탭·칩·도구 enum은 따라옴 |
| 1-2 | 기본 소개 양식 | `README_HEADS` → `['결과물', '작동 방식', '프롬프트 만들기', '왜 이 방법인가', '내 상황에 맞게 쓰기', '쓰기 전에', '참고']`. 블록이 미리 들어간 기본 글 `README0` 원본을 여기로 옮김 (`작동 방식` 아래 빈 ` ```workflow `, `프롬프트 만들기` 아래 빈 ` ```prompt `). 지금은 `WfUpload.jsx:26`이 제목만 이어 붙임 |
| 1-3 | 쓰는 skill | `SKILL_REPO = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/` · `cleanSkills(v)` (소문자로, 중복 없이, 8개까지) · `checkPack` 돌려주는 값에 `skills` 추가 (지금은 모르는 칸을 버림 → 꼭 넣어야 올라감) |
| 1-4 | skill 규격 | `SKILL_ID = /^skill\.[a-z0-9]+(?:-[a-z0-9]+)*$/` · `checkSkill(row)` = id·repo(`SKILL_REPO`)·ref(커밋 40자)·title 1~40·summary ≤120·types·readme ≤ `README_MAX` |
| 1-5 | 프롬프트 | `promptOf(readme)` = ` ```prompt ` 블록 글 (사이트 생성기·시험용) · `planPrompt(plan)` = 단계 그림 → 채팅용 프롬프트 글 (빈칸 = `{{칸 이름}}`). 지금 사이트 시안 `v4/index.html` 안에만 있는 변환을 여기로 옮겨 올리기 창과 사이트가 같이 씀 (점검 #6) |

통과: `node tests/run.mjs api`의 wf_catalog_api가 새 C1(7개) + 새 항목(skills 통과·잘못된 repo 버림·`checkSkill`·`planPrompt`가 빈칸을 `{{칸 이름}}`으로 냄)으로 초록

### 2단계. DB (`supabase/005_community.sql`, 더하기만) + 가짜 서버

| # | 무엇 | SQL |
|---|---|---|
| 2-1 | 유형 넓히기 | `types_known` 다시 만들기: 7개 키 |
| 2-2 | workflow의 skill | 칸 추가 없음 (D3). 꾸러미 안 `skills`는 앱 `checkPack`이 검사 (다른 꾸러미 칸과 같음) |
| 2-3 | skills 표 | `id text pk`(`skill.<이름>`) · `repo text unique not null` · `ref text not null`(등록한 커밋 40자) · `title` · `summary` · `types text[]`(같은 7개) · `readme text`(≤200KB) · `stars int` + `stars_at`(GitHub 값의 사본, 고치는 곳 = 등록 도구 하나) · `likes int default 0` · `tries int default 0` · `status`(`approved`만 공개, 기본 `pending`) · `created_at`·`updated_at`. RLS 켬: 읽기 = `status = 'approved'` 누구나 · 쓰기 규칙 없음 (= 관리자 키만) · `grant select … to anon, authenticated` |
| 2-4 | skill 좋아요 | `skill_likes(skill_id → skills.id, user_id, pk 둘)` + 규칙 3개(내 것 읽기·공개된 것에 넣기·내 것 지우기) + 집계 트리거 `skill_likes_count` (`likes`·`likes_count`와 같은 모양, security definer, search_path '') |
| 2-5 | 설치 횟수 | `skill_tried(sk_id text)` (`wf_tried`와 같은 모양, approved만 +1, anon·authenticated 실행 허용) |
| 2-6 | 확인 질의 | 파일 끝 주석: 칸·규칙·함수가 생겼는지 |

- 옛 앱 영향 (확인함): 0.3.8·0.3.9는 `workflows`에서 자기 `LIST_COLS`만 고름 → 새 칸 무해. `types`에 design·video가 든 행은 옛 `cleanTypes`가 버림 → 옛 앱에서는 "추천"에만 보임 (깨지지 않음). `skills` 표는 옛 앱이 읽지 않음
- `tests/fake-supabase.mjs`: `TYPES` 7개 · `skills`·`skill_likes` 표 · `rpc/skill_tried` · `select`의 `skills:pack->skills` 읽기 · 시험용 `addSkill(row)`

통과: 가짜 서버로 api 시험 초록 → 진짜 Supabase에 005 실행(주인이 SQL Editor에서) → 확인 질의 결과가 주석과 같음 → 지금 깔린 0.3.9 앱에서 목록·패널·바로 써보기·좋아요가 전과 같음

### 3단계. 서버 (`server/wfcommunity.mjs`)

| # | 무엇 | 어떻게 |
|---|---|---|
| 3-1 | 목록 하나 | `GET /api/wf-community`의 `items` = workflow + skill 한 목록, 항목마다 `kind:'workflow'|'skill'` (좋아요 → 최신으로 서버가 한 번 정렬). workflow 줄에 `skills:['owner/repo']`, skill 줄에 `repo·stars`. 화면과 앱 서버는 같이 배포되므로 따로 두 목록으로 나눌 이유가 없음 (점검 #4). `LIST_COLS`에 `skills:pack->skills` · skill = `/rest/v1/skills?select=id,repo,ref,title,summary,types,stars,likes,tries&status=eq.approved` (같은 60초 기억) |
| 3-2 | skill 전체 | `GET /api/wf-community/skill?as=&id=` → `{ok, skill}` (readme 포함, `checkSkill`) |
| 3-3 | 좋아요 | `POST /api/wf-community/like {as, id, liked}` 그대로. 어느 표인지는 서버가 목록에서 그 id의 `kind`로 정함 (화면이 kind를 보내지 않음) |
| 3-4 | 설치 | `POST /api/wf-community/skill-preview {as, id}` → 서버가 표의 `repo@ref`로 `plugins.preview` → `{ok, token, skills:[이름]}` · `POST /api/wf-community/skill-install {as, id, token}` → `plugins.add(token, name, {key:'community:<id>', rev: ref})` → `rpc/skill_tried` → `{ok}`. 둘 다 `humanOnly`. 설치됨·새 판 표시는 플러그인 목록의 `catalog` 칸(지금 '업데이트' 표시가 쓰는 자리)을 그대로 읽음 |
| 3-5 | Saved·신뢰 | `/api/wf-saved`·`/api/wf-trust` 그대로 (id가 `PACK_ID`를 지남, D2) |
| 3-6 | 올리기 | `cleanFields`에 `skills: cleanSkills(f?.skills)` · upload의 `raw`와 행 body에 `skills` · `aiDraft`·`writeDraft`는 `cleanFields`를 지나므로 따라옴 |
| 3-7 | GitHub에서 찾기 | `GET /api/wf-community/skill-search?as=&q=` → `{ok, github:[{repo, description, stars}]}` = `https://api.github.com/search/repositories?q=<q>+skill+in:name,description,topics&per_page=8` (`server/netguard.mjs safeGet`, 주소 고정, 10분 기억). 등록된 skill 찾기는 화면이 이미 받은 목록에서 (서버 길 없음). 고를 때 `POST /api/wf-community/skill-check {as, repo}` → `plugins.preview(repo)`로 skill이 1개 이상인지 확인, 0개면 거절 (12-04 합의 'SKILL.md 있는 저장소만'. 찾은 결과마다가 아니라 고른 것 하나만 확인 → 한도 문제 없음) |
| 3-8 | 도우미 목록 | `createWfHelper`의 `packs` = 3-1의 한 목록 그대로 (고칠 것 없음, 확인만) |

- limit: GitHub 검색 API는 로그인 없이 분당 10회. 넘으면 `github: []` + 한 줄 오류, 등록된 것 찾기는 계속 됨

통과: wf_catalog_api에 새 항목 = 한 목록에 kind 둘·skill 전체·좋아요 ±1(두 표)·설치(가짜 저장소) 뒤 플러그인 목록에 보이고 횟수 +1·올린 꾸러미에 skills 남음·잘못된 repo 버려짐·skill 없는 저장소 거절·검색(가짜 GitHub 답)

### 4단계. 올리기 창 (`src/apps/WfUpload.jsx`, `src/slots/MdEditor.jsx`, `src/slots/ChatMessage.jsx`)

| # | 무엇 | 어떻게 |
|---|---|---|
| 4-1 | 기본 양식 | `README0` = 1-2의 원본. 이미 임시 저장이 있는 초안은 건드리지 않음 (새로 여는 것만) |
| 4-2 | "쓰는 skill" 칸 | 작업 유형 칩 아래. 찾기 칸 → 펼침 = 등록된 skill → 구분선 → GitHub에서 찾기 (3-7). 고르면 칩(`owner/repo`, X로 빼기). 등록 안 된 저장소 칩 툴팁 = "검토 뒤 연결됩니다". 8개까지 |
| 4-3 | 프롬프트 블록 | `MdEditor.jsx:81` 옆에 `prompt` 넣기 단추 · `:138` 조건에 `lang === 'prompt'` → 위젯 = 글 상자(textarea) 하나. 넣을 때(기본 양식 포함) `planPrompt(고른 workflow)` 글이 미리 채워져 있고 작성자가 고침. 사이트는 블록 글만 보여 줌 (비었을 때 대신 만들어 주는 규칙 없음, 점검 #6). 툴팁 "사이트에서만 보입니다. 앱 설명 창에는 나오지 않습니다" |
| 4-4 | workflow 블록 | 지금 그대로. 툴팁만 추가 "사이트에는 단계 도식으로 바뀌어 올라갑니다" |
| 4-5 | 앱 설명 창에서 숨김 | `ChatMessage.jsx`의 소개 글 블록 처리 한 곳(195줄 근처, `wf`가 있을 때 ` ```workflow `를 바꿔 그리는 자리)에 ` ```prompt ` = 그리지 않음을 더함. 패널·크게 보기·도우미가 모두 이 렌더러를 지남 (화면마다 글을 잘라 내지 않음, 점검 #5) |
| 4-6 | AI 도구 | `workflow_upload_draft`에 `skills` 인자 (`owner/repo` 목록) · 설명 글 2-2 |

통과: wf_upload_ui = 새 기본 7절 · skill 칩 넣고 빼기 · 프롬프트 글 상자에 쓴 글이 올린 꾸러미 readme의 ` ```prompt ` 블록에 있음 · wf_ui = 패널·크게 보기에 그 글이 안 보임

### 5단계. Community 화면 (`src/apps/WorkflowsPage.jsx`, `WfCard.jsx`, `WfHelper.jsx`, `workflows.css`, 새 `SkillCard.jsx`)

| # | 무엇 | 어떻게 |
|---|---|---|
| 5-1 | 이름 | 2-1 표 전부 |
| 5-2 | 묶음 | 서버가 준 한 목록(3-1)을 그대로 씀 · 탭 거르기는 지금 식 그대로 · 탭 줄 아래 전체 / Workflows / Skills (`[data-wf-kind=all|workflow|skill]`, 숫자 = 지금 탭 안 개수, 탭 바꾸면 전체로) |
| 5-3 | 정렬 | 서버 순서 그대로 (좋아요 → 최신). Saved = 저장한 순서 |
| 5-4 | skill 카드 | `SkillCard.jsx`: 윗칸 = 이름(저장소 뒤쪽) + `owner/repo` · 유형 · 제목 · 한 줄 · 아래 줄 = 주인 이름 · 별 · 좋아요 · 설치 횟수. "전체"일 때만 Workflow / Skill 표시 |
| 5-5 | skill 패널 | 머리 = `owner/repo` · 좋아요 · 저장 · 크게 보기 / 제목 / 숫자 줄 / "이 skill을 쓰는 workflow"(= `items`에서 `skills`에 이 repo가 든 것, 누르면 그 workflow) / 소개(readme, 같은 렌더러) / 아래 [설치] |
| 5-6 | workflow 패널 | 숫자 줄 추가(소요 시간 · 좋아요 · 써 본 횟수) · "쓰는 skill" 칩 = `skills` 중 등록된 것만, 누르면 그 skill |
| 5-7 | [설치] | 3-4. 지금 있는 신뢰 문 `withTrust(x, '설치', run)` → skill-preview → skill-install. 이미 넣은 것 = [설치됨](비활성), 등록 판이 바뀌었으면 [업데이트] — 둘 다 플러그인 목록의 `catalog` 칸으로 판정. 오류(`SKILL_NAME_TAKEN` 등)는 한 줄 |
| 5-8 | 신뢰 문 | workflow·skill 모두 같은 `withTrust`·`TrustAsk`·`wfTrust` (창을 새로 만들지 않음, 점검 #7). skill은 작성자 자리에 저장소 주인 이름 |
| 5-9 | 도우미 | `server/wfhelper.mjs`: `SYS`를 "Community 도우미, workflow와 skill 목록" 으로 · `brief`에 `kind`, skill은 `repo`·`stars` · picks는 두 종류 id · 가짜 답 문구 · 안내 문장(skill = [설치]) / `WfHelper.jsx`: 고른 것이 skill이면 skill 카드 줄 + [열기]·[저장]·[설치] |
| 5-10 | 홈·왼쪽 줄 | 2-1의 `StartComposer.jsx:48` · `AgentWorkspace.jsx:49, 404` |
| 5-11 | 홈 추천 카드 3장 | 넣지 않음 (요청에 없던 것을 시안에 덧붙였음, 점검 #8). 홈은 버튼 이름만 바뀜. 주인이 원하면 따로 |

통과: wf_ui 새 항목 = 3갈래 거르기 · skill 카드/패널 · 서로 이동(skill ↔ workflow) · Saved에 둘 다 · 좋아요 · [설치](가짜 저장소) 뒤 Plugins 목록에 보임 + 횟수 +1 / sidebar_new_ui·composer_ui·icon_button_ui 초록 / 앱을 띄워 눈으로 1회

### 6단계. 안내 글·문서

`server/agents/acora-help.md` (2-2) · `README.md` 세 줄 · 2-3 주석 · `docs/specs/community-server-v0.md`에 skills 표 한 절

통과: 대화에서 "Community 화면이 뭐야"·"skill 어떻게 설치해"를 물었을 때 `app_help`가 새 글을 돌려줌 (가짜 엔진 시험 + 진짜 1회)

### 7단계. skill 등록 도구 + 실제 데이터 (앱 밖, 주인 PC)

| # | 무엇 | 어떻게 |
|---|---|---|
| 7-1 | 등록 도구 | `tools/skill-push.mjs <skill 폴더>`: `skill.json`(id·repo·title·summary·types) + `readme.md` + 그림 → `server/plugins.mjs`의 같은 함수로 저장소를 받아 skill이 0개면 거절 · 그때의 커밋을 `ref`로 · 그림을 `wf-media/<주인 id>/<skill id>/<n>.<확장자>`로 올리고 readme 주소를 `community:`로 · `skills` 표 upsert. `--stars` = 등록된 모든 skill의 별 수만 다시 읽어 고침 (사이트 만들기 Automation이 같이 돌림). 관리자 키 = 환경변수 `ACORA_SUPABASE_SERVICE_KEY` (없으면 멈춤), 저장소에 적지 않음 |
| 7-2 | 5개 옮기기 | 사이트 시안 `v4/data/sec/*.json`·`media/skills/*` → skill 폴더 5개(`##` 절 md) → 7-1 |
| 7-3 | workflow 1개 | ACH+SIFT를 앱 올리기 창으로 직접 올림 (새 양식·프롬프트 블록 포함) → 주인이 승인 |

통과: 새 앱 Community에 workflow 1 + skill 5가 시안과 같은 자리에 보임 · skill 하나 [설치] → 새 대화에서 그 skill이 불림

### 8단계. 사이트 생성기 (`5. 운영도구/site-mock` → 실제 사이트)

- 읽기: Supabase REST (공개 키) = `workflows`(approved, pack) · `skills`(approved) · `profiles` · Storage 공개 주소
- 만들기: 소개 글을 `##`로 나눔 · ` ```workflow ` → 단계 도식 · ` ```prompt ` → 프롬프트 만들기(`{{칸 이름}}` = 빈칸 양식 + 복사). 블록이 없으면 그 절은 글만 · workflow 페이지의 "쓰는 skill" · skill 페이지의 "이 skill을 쓰는 workflow" · `catalog.md`
- 지금 시안의 제목 맞추기("결과물" 글자 비교)는 블록 읽기로 바꿈
- 돌리기: Acora Automation (운영체제 예약 작업 금지). 하루 1회 + [지금 실행]

통과: DB에 workflow 1개를 더 승인 → 다음 실행 뒤 사이트에 그 페이지가 생기고 skill 페이지에 역방향 링크가 붙음

### 9단계. 공개

전체 시험(`engine` · `api` · `ui` · `desktop_smoke`) → 버전 올림 → 공개 미러 → 릴리스 (HANDOFF_2026-12-03.md "해 온 방식") → 사이트 호스팅 연결

## 4. 순서·갈래

- 1 → 2는 차례대로 (원본). 그 뒤 갈래 둘 동시 가능: A = 3·4 (서버 + 올리기 창: `wfcommunity.mjs`·`WfUpload.jsx`·`MdEditor.jsx`·`apptools.mjs`) / B = 5 (화면: `WorkflowsPage.jsx`·`WfCard.jsx`·`WfHelper.jsx`·`wfhelper.mjs`·`workflows.css`·`AgentWorkspace.jsx`·`StartComposer.jsx`). 겹치는 줄 = `WorkflowsPage.jsx:112` 하나 (4-5) → B가 맡음. B는 3-1~3-4의 답 모양을 이 문서대로 믿고 가짜 서버로 진행
- 7-1·7-2(등록 도구·skill 글 옮기기)와 8(사이트 생성기)은 앱 코드와 파일이 안 겹침 → 처음부터 따로 진행 가능 (단 2단계 통과 뒤 실제 DB에 넣음)
- 6은 5 뒤, 9는 맨 끝

## 5. 위험 (구조에서 오는 것)

| 위험 | 어디서 | 막는 법 |
|---|---|---|
| 옛 앱이 깨짐 | DB를 같이 씀 | D1·D10. 2단계 통과 기준에 "깔린 0.3.9로 확인" |
| skill 이름 충돌로 설치 실패 | `plugins.mjs:277` `SKILL_NAME_TAKEN` (다른 플러그인이 같은 폴더 이름) | 5-7에서 한 줄 오류로 보여 줌. 덮어쓰지 않음 |
| 저장소가 플러그인 모양이 아님 | `plugins.mjs:166` `NOT_A_PLUGIN` | 7-1 등록 도구가 등록 전에 preview와 같은 검사를 돌려 skill이 0개면 등록 거절 |
| 저장소 내용이 등록 뒤 바뀜 | 저장소는 남의 것 | 설치는 `skills.ref`(주인이 등록한 커밋)만 받음. 새 판은 주인이 다시 등록해야 나감 |
| GitHub 검색 한도 | 로그인 없는 호출 | 3-7 limit. 등록된 것 찾기는 한도와 무관 |
| 프롬프트 블록이 옛 앱에 보임 | D7 | 허용 (비밀 아님). 새 앱은 숨김 |
| 사이트와 앱이 유형을 따로 가짐 | 사이트 시안 `skills.js`의 types | 사이트 생성기도 `shared/wfpack.mjs TYPES`를 읽음 (한 원본) |

## 6. 0단계: 주인 결정 (12-04 확정)

- 앱 코드 빌드 = 개발 대화. 주인이 신호를 주면 이 문서를 넘김 (그 전에는 넘기지 않음). 마케팅봇 대화는 skill 등록·사이트(7·8단계)
- 사이트 다시 만들기 = 하루 1회 + [지금 실행]

## 7. 물구멍 점검 (12-04, 위 표에 반영함)

| # | 처음 안 | 왜 구멍 막기였나 | 고친 안 |
|---|---|---|---|
| 1 | 저장소 이름에서 skill id를 계산 (`skillIdOf`) | 추정 매칭: 글자를 바꿔 끼우면 다른 저장소가 같은 id | id는 등록할 때 정한 이름, 저장소는 속성 (D2) |
| 2 | workflows 표에 `skills` 칸 추가 | 원본 둘: 꾸러미 안과 칸에 같은 사실 | 꾸러미 한 곳, 읽을 때 꺼냄 (D3) |
| 3 | 화면이 플러그인 설치 API를 부르고, 끝나면 횟수 API를 따로 부름 | 새 통로 + 화면이 저장소 이름을 지어 보냄 | 서버 한 곳이 표에서 저장소·판을 읽어 설치하고 그 자리에서 셈 (D4, 3-4) |
| 4 | 답에 `items`(workflow)와 `skills`를 따로, 화면·도우미·Saved가 각자 합침 | 없는 문제(옛 화면과의 약속)를 막으려던 것. 화면과 서버는 같이 나감 | 한 목록 + kind (3-1) |
| 5 | 패널 한 곳에서 `stripPrompt`로 글을 잘라 냄 | 이 경우에만: 소개 글을 그리는 다른 자리가 생기면 또 잘라야 함 | 소개 글 렌더러 한 곳에서 prompt 블록을 안 그림 (4-5) |
| 6 | 프롬프트 블록이 비면 사이트가 자동으로 만들어 줌 (Q4) | 조건부 규칙 + 변환 코드가 사이트에만 있음 | 변환을 규격 원본으로 옮기고, 블록을 넣을 때 미리 채움. 사이트는 블록 글만 (1-5, 4-3) |
| 7 | skill 설치용 확인 창을 새로 | 새 통로: 같은 역할의 신뢰 문이 있음 | `withTrust` 재사용 (5-8) |
| 8 | 홈 추천 카드 3장 | 안 시킨 기능 | 뺌 (5-11) |
| 9 | 별 수를 등록 때 한 번 적고 끝 | 사본인데 고치는 곳이 없음 | 사본임을 밝히고(`stars_at`) 고치는 곳 하나 = 등록 도구 `--stars` (2-3, 7-1) |
| 10 | Q2(SKILL.md 확인 안 함)·Q3(판 고정 여부)를 물음 | 이미 합의한 것을 다시 조건으로 열어 둠 | 합의대로 확정: 고른 저장소만 확인 · 등록한 판으로 고정 (3-7, 2-3) |

점검했고 그대로 둔 것
- skills 표 분리(D1) → 좋아요 표·횟수 함수가 종류마다 하나씩: 종류가 늘 때마다 더해야 하는 모양이지만, 한 표로 합치면 깔린 옛 앱이 깨짐. 종류는 둘로 고정
- 제목·한 줄·유형이 꾸러미와 표 칸 양쪽에 있음: 지금 구조(카드용 칸)이고 올린 뒤 고치기가 막혀 있어 어긋날 수 없음
- 내부 이름 유지(D8): 화면 글자와 내부 이름이 다른 것은 표시 이름의 원본이 하나(`PAGES`)라 문제없음
- 프롬프트 블록을 소개 글 안에 둠(D7): workflow 블록과 같은 방식, 칸을 늘리지 않음
