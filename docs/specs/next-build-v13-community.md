# 다음 빌드 v13 계획: Community (workflow + skill) — 앱 코드 쪽 (12-04, 아직 빌드 안 함)

방식: 갈래 하나(v13) · 작업 폴더 npm ci(링크 없음) · 닿는 시험만 → 병합 뒤 전체 시험 · 기준 = v0.3.10 (main 133dd25 뒤)
원본 계획: `docs/specs/community-skills-build-v1.md` (마케팅봇 대화 작성, 주인 결정 0절·구조 결정 D1~D10·이름 자리 2절은 그대로 따름). 이 문서 = 그 계획을 12-04 저녁 코드와 대조해 고친 판 + 앱 코드 단계(1~6·9)의 실행 순서. 두 문서가 다르면 이 문서가 우선 (3절에 다른 곳 목록)
맥락: 마케팅봇 대화 "acora 앱 마케팅 입문 전략" — 프롬프트 모음 사이트가 앱 데이터를 읽음 (메모리 acora-marketing-site-community)

주인 결정 (그 대화에서 확정)
- 앱이 중심: 앱 올리기 → Supabase(검수·승인) → 앱 목록 + 사이트. 사이트 → 앱 없음
- Workflows 화면 → Community · 전체 / Workflows / Skills · 유형 7개
- skill = 주인 전담 (사용자 올리기·"올려 주세요" 버튼 = 차후) · workflow = 사용자가 올림
- 올리기 창: 쓰는 skill(등록된 것 + GitHub 찾기) · workflow 블록 그대로 · 프롬프트 블록(사이트에만)
- 도우미·Saved·좋아요·횟수 = skill도
- 역할: 앱 코드 = 이 개발 대화 · skill 등록·사이트(7·8단계) = 마케팅봇 대화 · 착수 = 주인 신호 뒤

진짜 claude 호출: 빌드 중 0회 · 끝난 뒤 실제 확인 1회(승인 받고) · 진짜 Supabase SQL 실행 = 주인

## 1. 원본 계획에서 고친 것 (코드 대조)

| # | 원본 | 코드 | 고친 안 |
|---|---|---|---|
| R1 | 기준 v0.3.9 · v10 빌드 전 | v10·v11 병합, v0.3.10 | 기준 v0.3.10. 원본의 파일:줄 22곳은 지금도 맞음(확인) |
| R2 | 3-4 Community 서버가 `plugins.preview`·`add`를 부르고 token을 화면과 주고받음 | 둘 다 밖으로 안 나옴(`plugins.mjs:392`) · 이미 같은 일을 하는 길이 있음: `catalogPreview`·`catalogAdd(엔진, id)` = 목록에 적힌 GitHub 출처를 받아 넣고 넣은 판을 적어 둠 | 새 길 없음. Community의 skill 목록을 Plugins의 '목록 출처' 하나로 등록(`id:'community'`) → 설치 = `catalogAdd('community', <skill id>)` |
| R3 | `add(…, {key:'community:<id>', rev})` | 기록 모양 = `catalog: {engine, id, rev}` | `{engine:'community', id:'skill.<이름>', rev:<ref>}` (모양 그대로) |
| R4 | [업데이트] = 플러그인 목록의 catalog 칸으로 판정 | `updatesOf`는 엔진 마켓 목록만 봄 | R2로 해결: 판정에 쓰는 목록에 community 출처가 들어감 → `updatesOf` 그대로 · 판정 한 곳 |
| R5 | 저장소에 플러그인이 여럿일 때 규칙 없음 | `catalogPreview` 규칙 = 목록 항목의 name과 같은 것, 하나뿐이면 그것, 아니면 NOT_A_PLUGIN | 같은 규칙. skills 표에 `plugin text`(저장소 안 플러그인 이름, 하나뿐이면 빈칸) 칸 하나 더함 → 등록 도구(7-1)가 채움 |
| R6 | 설치 = preview → install 두 번 | R2 | `POST /api/wf-community/skill-install {as, id}` 한 번 (안에서 catalogAdd → 끝나면 `rpc/skill_tried`). 미리 보기가 필요하면 이미 있는 `POST /api/plugins/contents {key:'cat:community:<id>'}` |
| R7 | 설치됨·새 판 표시를 화면이 플러그인 목록에서 읽음 | — | `GET /api/wf-community`가 skill 줄에 `installed`·`update`를 붙여 줌 (원본 = plugins 모듈 한 곳에서 계산) |
| R8 | 시험: "가짜 저장소" | 시험 서버에는 가짜 GitHub가 없음(화면 시험은 폴더 출처만 씀) | 시험용 환경변수 `ACORA_TEST_GH_DIR` = `owner/repo` → 시험 폴더(이름이 `ACORA_TEST_`라 배포 앱에서는 지워지는 기존 규칙). GitHub 검색도 같은 폴더의 json |
| R9 | 3-7 skill-check가 `plugins.preview(repo)` | 안 나옴 | `plugins.peek(source)` 하나 내보냄 = preview 뒤 `{skills: n}`만 (token 안 줌) |
| R10 | Plugins '둘러보기'에 대한 언급 없음 | 목록 출처는 둘러보기에도 나옴 | community 출처는 둘러보기 목록에서 뺌(둘러보기 = 엔진 마켓). '사용 중'에는 다른 플러그인과 같이 보임 |

## 2. 단계 (통과 못 하면 다음으로 안 감)

### 0단계. 착수 확인
- 원본 2절의 grep 다시(terms.mjs·appRules에 "Workflows 화면" 유무) · main 깨끗한지 · 남은 메모리 · 태그 `pre-v13-merge`

### 1단계. 규격 `shared/wfpack.mjs` (원본 1단계 그대로)
- TYPES 7개 · README_HEADS 7절 + README0 원본 · SKILL_REPO·cleanSkills · checkPack이 skills 남김 · SKILL_ID·checkSkill(+ `plugin` 칸) · promptOf·planPrompt
- 시험: wf_catalog_api C1(7개) + 새 항목 5 · wf_upload_ui의 "## 5개" → 7개

### 2단계. DB `supabase/005_community.sql` + `tests/fake-supabase.mjs` (원본 2단계 + R5)
- types_known 7개 · skills 표(+ `plugin text not null default ''`) · skill_likes + 트리거 · skill_tried · 확인 질의
- 가짜 서버: TYPES 7 · skills·skill_likes · rpc/skill_tried · `skills:pack->skills` 읽기 · addSkill
- 통과: 가짜 서버 api 초록 → 주인이 SQL Editor에서 005 실행 → 확인 질의 → 지금 깔린 0.3.10 앱에서 목록·패널·써보기·좋아요 그대로 (여기서 멈추고 주인 확인을 기다림. 3~5단계 코드는 가짜 서버로 먼저 진행 가능)

### 3단계. 서버

| # | 파일 | 무엇 |
|---|---|---|
| 3-1 | `server/plugins.mjs` | `createPlugins({…, sources: () => []})`: 목록 출처 = 엔진들 + sources. `catalogPreview`·`updatesOf`에 쓰는 목록 = 둘 다, 둘러보기 = 엔진만(R10). 내보내기에 `catalogAdd`·`peek`·`installed(engineId)`(= id → {name, update}) 더함 |
| 3-2 | `server.mjs` | wfCommunity ↔ plugins 연결: plugins `sources: () => [wfCommunity.skillSource()]` · wfCommunity에 `plugins: () => plugins` (늦게 묶음, 만드는 순서 그대로) |
| 3-3 | `server/wfcommunity.mjs` | skill 목록 읽기(60초 기억) · `skillSource()` = `{id:'community', label:'Community', installed: () => true, catalog: async () => ({items: skills.map(s => ({id: s.id, name: s.plugin || <저장소 뒤쪽>, source: `${s.repo}@${s.ref}`, rev: s.ref}))})}` |
| 3-4 | 〃 | `GET /api/wf-community` items = workflow + skill 한 목록(`kind`), 좋아요 → 최신 한 번 정렬 · workflow 줄 `skills` · skill 줄 `repo·stars·installed·update` · `LIST_COLS`에 `skills:pack->skills` |
| 3-5 | 〃 | `GET …/skill?as=&id=` (readme, checkSkill) · 좋아요 = 목록의 kind로 표 고름 · Saved·신뢰 그대로 |
| 3-6 | 〃 | `POST …/skill-install {as, id}` humanOnly → `plugins().catalogAdd('community', id)` → `rpc/skill_tried` → `{ok}` · 오류 코드는 plugins 것 그대로 한 줄 |
| 3-7 | 〃 | 올리기: cleanFields·raw·행 body에 skills |
| 3-8 | 〃 | `GET …/skill-search?as=&q=` (GitHub 검색, safeGet, 10분 기억, 한도 넘으면 빈 목록 + 한 줄) · `POST …/skill-check {as, repo}` → `plugins().peek(repo)` skills 0 = 거절 |
| 3-9 | `server/wfhelper.mjs` | SYS·brief(kind·repo·stars)·가짜 답 문구 |
| 3-10 | `server/agents/apptools.mjs` | workflow_upload_draft: 설명(Community · 제목 목록 = README_HEADS에서) · `skills` 인자 · app_help 설명 |

- 시험: wf_catalog_api 새 항목(한 목록 kind 둘 · skill 전체 · 좋아요 두 표 · 설치 → 사용 중 목록에 보임·횟수 +1·installed · ref 바뀜 → update · 플러그인 여럿 저장소(plugin 칸) · skill 0개 거절 · 검색 · 한도) · plugins_api(sources가 둘러보기에 안 나옴 · updatesOf) · terms_check T8 · engine_codex X10a(지시문에 엔진 이름 없음)
- 골든: 도구 이름은 안 늘어남(인자만) → claude·codex 골든·K1 그대로인지 확인만

### 4단계. 올리기 창 (원본 4단계 그대로)
- `WfUpload.jsx` README0 · "쓰는 skill" 칸(등록된 것 → 구분선 → GitHub 찾기, 칩 8개, 등록 안 된 것 툴팁) · `MdEditor.jsx` prompt 넣기·글 상자 위젯(planPrompt 미리 채움) · workflow 블록 툴팁 · `ChatMessage.jsx` 소개 렌더러 한 곳에서 ```prompt 안 그림
- 시험: wf_upload_ui(7절 · 칩 넣고 빼기 · prompt 글이 올린 readme에) · wf_ui(패널·크게 보기에 prompt 안 보임)

### 5단계. Community 화면 (원본 5단계, 5-7만 R6·R7로)
- 이름(원본 2-1 표) · 전체/Workflows/Skills · `SkillCard.jsx` · skill 패널(쓰는 workflow · readme · [설치]) · workflow 패널(숫자 줄 · 쓰는 skill 칩) · [설치] = withTrust → skill-install 한 번, `installed` = [설치됨], `update` = [업데이트] · 도우미(skill 카드 줄) · 홈·왼쪽 줄 · 홈 추천 카드 없음
- 시험: wf_ui(3갈래 · 카드/패널 · 서로 이동 · Saved 둘 다 · 좋아요 · 설치 뒤 Plugins 사용 중에 보임) · sidebar_new_ui · composer_ui · icon_button_ui · automations_page_ui · wf_account_ui
- caution: 설치는 사람 전용 API → 화면 시험에 화면 비밀값(`acora.uiSecret`) 넣기 (v11에서 겪음)

### 6단계. 안내 글·문서
- `server/agents/acora-help.md` · README 초안 세 줄 · 주석(원본 2-3) · `docs/specs/community-server-v0.md`에 skills 표 · 원본 계획 문서 머리에 "앱 코드 쪽은 v13 문서가 우선" 한 줄(마케팅봇 대화에 알림)

### 9단계. 마무리
1. 전체 시험 → main 병합 → dev push
2. 앱 재시작 = 물어보고
3. 실제 확인(주인과): 0.3.10으로 옛 앱 확인(2단계) · 새 앱 Community 눈으로 · skill 하나 [설치] → 새 대화에서 불림(진짜 claude 1회, 승인 뒤) — skill 데이터는 마케팅봇 7단계 뒤
4. 릴리스 v0.3.11 = 따로 결정

## 3. 마케팅봇 대화에 알릴 것 (원본과 달라진 약속)

- skills 표에 `plugin` 칸 (등록 도구가 저장소 안 플러그인 이름을 적음, 하나뿐이면 빈칸)
- 등록 도구의 "skill 0개면 거절" 검사 = `server/plugins.mjs`의 같은 함수(inspect·discover)
- 설치 API 모양: skill-preview 없음, skill-install 한 번
- 사이트 생성기가 읽는 것은 그대로 (`workflows`·`skills`·`profiles`·Storage)

## 4. 순서·겹침

- 1 → 2(가짜 서버) → 3 → 4 → 5 → 6 → 9. 갈래 둘로 나누지 않음(혼자 차례대로, 원본의 A·B 동시 진행 안 씀)
- v12와 겹침: 소셜 로그인(S)이 `wfcommunity.mjs`·`WfUpload.jsx`·`fake-supabase.mjs`·`wf_account_ui`·`wf_catalog_api`를 같이 만짐 → v13 먼저, v12는 그 뒤. v12의 대화 열기(M)는 안 겹침
- 예상 소요(추정): 1단계 0.5h · 2단계 1h(+주인 SQL) · 3단계 3h · 4단계 2h · 5단계 3.5h · 6단계 0.5h · 9단계 1h = 약 11~12h

## 5. 물구멍 점검

- 고친 것(1절): R2·R6 = 새 통로(따로 설치 길) → 있는 목록 출처 구조 재사용 · R4·R7 = 판정 두 곳 → 한 곳 · R5 = 추정(저장소에 플러그인 하나라고 가정) → 있는 규칙 + 칸
- 구조에 맞음: 유형·양식·skill 규격 = wfpack 한 원본 · skill 좋아요·횟수 = workflow와 같은 모양 · 신뢰 문 재사용 · prompt 블록 = workflow 블록과 같은 방식 · 내부 이름 유지
- 지켜볼 것
    - R8 시험 환경변수 = 시험만을 위한 갈래. 대신 진짜 코드 길(catalogAdd)은 그대로 지나가게 fetchGh 한 곳에서만 바꿈
    - R10 둘러보기에서 빼는 것 = 출처 종류에 따른 갈림 하나. 근거: 둘러보기는 엔진 마켓 화면, Community skill은 Community 화면이 원본

## 6. 위험·한계

- 옛 앱(0.3.8~0.3.10)이 깨지면 안 됨 → DB는 더하기만, 2단계에서 깔린 앱으로 확인
- GitHub 검색 로그인 없이 분당 10회
- 프롬프트 블록은 화면에서만 숨김(Supabase 공개 데이터)
- skill 실제 데이터가 없으면 5단계 눈 확인은 가짜 서버로만 가능
- 열린 결정(원본에서 답 없음): 올리기 아이콘 workflow 전용(기본 = 예) · "내 PC에서 하는 일" 절(기본 = 7절에 없음) · skill 사용 횟수 = 설치 횟수(기본 = 예)

## 7. 물구멍 점검 2차 (12-04, 위 절보다 이 절이 우선)

| # | 고칠 곳 | 왜 | 고친 안 |
|---|---|---|---|
| P1 | 계획 문서 둘 + "다르면 이 문서가 우선" · 이 문서가 "원본 N단계 그대로"로 원본에 기댐 | 원본 둘 + 조건부 규칙: 같은 빌드를 두 문서가 설명 | 앱 코드(1~6·9단계)의 원본 = 이 문서 하나. 0단계에서 원본의 1·2·4·5단계 표를 이 문서로 옮겨 적어 혼자 읽히게 하고, 원본에는 그 단계 자리에 "v13 문서로 옮김" 한 줄만 (원본은 주인 결정 0절·7·8단계의 원본으로 남음). 원본 고치기 = 마케팅봇 대화 몫 → 주인 확인 뒤 알림 |
| P2 | R10 community 출처만 둘러보기에서 뺌 | 이 경우에만: 재사용한다면서 바로 예외를 더함. 둘러보기는 이미 여러 출처(엔진 마켓 · MCP 레지스트리 · 추천 커넥터)를 한 벌로 보여 주는 화면 | 예외 없음. 목록 출처는 모두 같은 대접 → Community skill이 Plugins 둘러보기에도 나옴(출처 이름 'Community'). 주인이 원하지 않으면 그때 R2 자체(목록 출처로 얹기)를 다시 봄 |
| P3 | R5 `plugin` 칸이 비면 "저장소 뒤쪽 이름"으로 맞춤 | 추정 매칭 + 있으면 쓰고 없으면 | 추정 없음. 등록 도구가 등록 때 같은 검사 함수로 찾은 플러그인 이름을 늘 적음 → `plugin text not null`, 목록 항목 name = 그 값 |
| P4 | R8 모듈 안에서 환경변수로 가짜 GitHub 갈림 | 이 경우에만: 진짜 코드에 시험용 갈래 | 모듈은 그대로. 이미 있는 주입 자리 사용: `createPlugins({fetchGh})`(주석 "시험은 가짜") · GitHub 검색도 `createWfCommunity({searchGh})`로 주입. 환경변수를 읽어 가짜를 넣는 곳 = `server.mjs` 한 곳 |

표현 바로잡기
- R7 `installed`·`update`: 60초 기억하는 Supabase 목록에 섞어 두지 않음. 응답을 만들 때마다 plugins 모듈에서 읽어 붙임 (기억하는 것 = 서버 사본뿐)
- 기록 칸 `catalog.engine`에 'community'가 들어감: 이름은 engine이지만 뜻 = 목록 출처 id. 칸 이름은 두고(옛 기록 유지) 주석·변수 이름을 '출처'로
- "사용한 횟수" = 실제로는 [설치]·[업데이트]를 누른 횟수. 화면 글자를 "설치"로 할지 주인 확인 (기본 = 설치)
