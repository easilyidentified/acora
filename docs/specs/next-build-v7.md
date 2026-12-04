# 다음 빌드 v7 계획: Workflows 하나 (Community 합침) · 소개 창 · 올리기 (12-03, 아직 빌드 안 함)

시안: https://claude.ai/artifact/TcwvmUaYwP8QVSMDP6sN2x (보드 1 · 1-1~1-3 작성 창 · 2 패널 · 3 · 3-1 크게 보기 · 4 Workflows 탭 · 5 · 5-1 신뢰 확인)
방식: Opus 구현 · 작업 폴더마다 npm ci(링크 없음) · 갈래는 닿는 시험만 · 병합 뒤 전체 시험 하나씩 · 끝나면 v0.3.9
전제: v6 병합 끝남(e35c6e3) → Plan.jsx · 읽기 전용 캔버스 재사용 가능

12-03 사용자 결정 (1판 고침)
- 업종은 없앰 (옛 키 바꿈 없음). 작업 유형이 새 칸
- 기존 workflow 모두 지움 (공식 8개 포함)
- 저장수 = [바로 써보기] → [이어서]·[새 대화]를 누른 횟수 (사람·기기 수 아님)
- 신뢰 확인 = [바로 써보기]·우클릭 복사 둘 다 + '이 workflow에 대해 다시 묻지 않음'
- 첨부에 zip 안 받음
- Community를 없애고 Workflows 하나로 합침 (받기·설치 없음, 정할 것 0 확정)

## 0. 지금 코드와 시안의 차이 (코드 확인, 12-03)

| 시안 | 지금 | 바꿀 곳 |
|---|---|---|
| 작업 유형 5개 고정 탭 | 업종 8개 + (+) 팝업으로 탭 고름 (wfTabs) | shared/wfpack.mjs INDUSTRIES · server/wfcatalog.mjs · WorkflowsPage 탭 |
| 공식 workflow 없음 | workflows/built 8개 + rec·rank·official·measured 칸 | 폴더 · wfcatalog 공식 경로 · checkPack |
| 카드 = 지도 + 유형·제목·설명·시간·닉네임 + ♥·저장수 | MiniGraph(일렬 점) · 설정 칩 · 다운로드 아이콘 · Verified | WorkflowsPage Card |
| 카드 지도 = 캔버스 미니맵 | Community 목록 = step_names만 | wfcommunity list · Supabase 칸 |
| 패널·크게 보기 = md 소개 하나 | Detail(칸 고정) | Detail → 소개 렌더 |
| 사진 · 넘겨 보기 · html · workflow 캔버스 블록 | MdImage = media: 만 · 넘겨 보기 없음 · ```artifact 있음 | ChatMessage AiText |
| [바로 써보기] → 신뢰 확인 → agent 고르기(+독립 대화) | Community = [다운로드] → 신뢰 확인 · 고르기 창에 독립 대화 없음 · wf-try가 agentId 없으면 무시 | WorkflowsPage · AgentWorkspace wf-try |
| 카드 우클릭 'workflow 바로 복사' (신뢰 확인 거침) | 카드 메뉴 없음 | ItemMenu(있는 부품) |
| 올리기 = 3열 고르기 + 칸 + 카드 미리보기 + md 편집기 + 임시 저장 | 대화에서 보낸 workflow 목록(최근 30) · 제목·설명·업종·시간 범위·작성자 이름 | WfUpload 전부 |
| 시간 = '~n분' 또는 '요청에 따라 다름' | {min, max} 범위만 | wfpack time · Supabase |

## 1. 만들 것

| # | 내용 | 방법 (있는 구조 재사용) |
|---|---|---|
| W1 | 업종 없앰 → 작업 유형 | 원본 하나 shared/wfpack.mjs `TYPES = [research 리서치, marketing 마케팅, sales 영업·고객, ops 운영, dev 툴·개발·데이터]`, 꾸러미 칸 `types`(industries 칸 삭제). 탭 = Saved · 추천 · 5개 고정 → wfTabs·DEFAULT_TABS·PUT /api/wf-tabs·(+) 팝업 삭제. Workflow 도우미(server/wfhelper.mjs)도 TYPES·timeText로 |
| W0 | Community → Workflows 하나 (시안 2·4) | 화면 하나 = 서버(Supabase) 목록. 머리 = Workflows · 올리기 · 도우미 (Community 전환 단추·모드 없음). 탭 = Saved · 추천(♥순 전체) · 5유형. Saved = 내가 고정한 id 목록(이 PC, 지금 wf-saved API 그대로). 패널 머리 = 닉네임 · ♥ · Saved 고정 · 크게 보기. 삭제: mode local/comm · 다운로드 API·받은 꾸러미 폴더 읽기·지우기 단추 · wfcatalog 목록(→ wfcommunity 목록 하나) · 도우미 scope 둘(→ 하나) · 'Community에 올리기' → 'workflow 올리기' |
| W1b | 기존 workflow 지움 | workflows/built 폴더 · 공식 읽기 경로(wfcatalog) · checkPack의 official·rec·rank·measured 칸 · timeTip 삭제. Supabase 기존 행 = W15 SQL에서 지움. 이 PC에 받아 둔 옛 꾸러미 = 정할 것 1 |
| W2 | 시간 한 값 | 꾸러미 `time` = 분 숫자 하나 또는 null(= 요청에 따라 다름). 범위(min·max) 없앰. 표기 원본 timeText 하나: null → '요청에 따라 다름' · 그 밖 → `~{n}분` |
| W3 | 카드 | Card 다시 씀: 지도 · 작업 유형 · 제목 · 한 줄 설명 · 시계+시간 · 닉네임 · ♥ · 저장수(테두리 없음). 지움: MiniGraph · 설정 칩 · 카드 다운로드 아이콘 · Verified(카드·패널 머리, 서버 `reviewed` 칸은 남김) |
| W4 | 카드 지도 = PlanMap | PlanMap에 카드 모양 하나 추가(테두리·바탕 없음, 150×24에 맞춤, 회색 #8e8e96, 시작 = 원). 목록 = 새 칸 `map`(nodes id·kind·pos + edges, 글 없음)을 올릴 때 적음 (제목·설명 칸과 같은 함수) |
| W5 | 저장수 = 시작 횟수 | [이어서]·[새 대화]를 누를 때마다 +1 (사람·기기 구분 없음). Supabase 칸 `tries` + 함수 `wf_tried(id)`(공개된 행만 +1, 로그인 없이 부름). 세는 곳 = 서버 wf-start 한 곳 (패널·크게 보기·도우미 어느 입구든 같이 셈). 실패해도 시작은 그대로 |
| W6 | 소개 = md 하나 | 꾸러미에 `readme`(md, ≤ 200KB). Detail 삭제, 패널·크게 보기 = `<ChatMessage>`와 같은 AiText 렌더 (옛 칸으로 글을 만드는 길 없음 = 옛 꾸러미가 없으므로) |
| W7 | 렌더러에 더할 것 3개 (AiText 한 곳) | ① 넘겨 보기: 문단 안이 그림 2개 이상뿐이면 좌우 넘김(있는 확대 보기 useZoom) ② 주소 종류 표 하나(urlTransform·MdImage·링크가 같이 읽음): `media:` = 지금 그대로 · `draft:<이름>` = 올리기 전 초안 파일(편집기 라이브 모드) · `community:<key>` = Storage를 서버가 받아 흘려보냄(PC 저장 없음). 그림 = 그림 판정 media.mjs 재사용, SVG 거절 · 그림 아닌 링크(첨부) = 내려받기(Content-Disposition attachment) ③ ```workflow 블록: 패널 = PlanMap 썸네일 + [캔버스 펼치기] → 크게 보기 · 크게 보기 = 읽기 전용 캔버스(ProposalCard CardCanvas readOnly). 소개 밖(대화)은 코드 블록 그대로 |
| W8 | 신뢰 확인 = 작은 창 (시안 5 · 5-1, VS Code 확장 '게시자 신뢰' 방식) | TrustDialog를 작은 확인 창으로 바꿈(지시 전체 보여 주기 삭제 = 소개·패널에서 이미 봄): 제목 '이 사용자와 workflow를 신뢰하시나요?' · 닉네임 · workflow 이름 · [이 workflow에 대해 다시 묻지 않음](기본 꺼짐) · 취소 · [신뢰하고 써보기] 또는 [신뢰하고 복사]. 기억 = 사람별 workflow 설정 자리(도메인 저장소 `wfTrust[사람]` = id 목록, Saved의 wfSaved 옆) 하나. 판(version)은 보지 않음 = 올린 사람이 고치는 길이 없음(002_security.sql update 권한 회수, 새로 올리면 새 id). 문 하나 `withTrust(x, 할 일)`을 모든 입구(패널·크게 보기·우클릭·도우미)가 씀. 소개 속 workflow 캔버스 = [실행]·[복사] 없는 CardCanvas readOnly (문을 피할 길 없음) |
| W9 | [바로 써보기] (패널·크게 보기 같은 부품) | 패널 아래 = 꽉 찬 단추 · 크게 보기 = 아래 줄 고정 꽉 찬 단추. 누름 → 신뢰 확인(W8) → Picker. Picker 맨 아래 구분선 + '독립 대화' 줄(이어서 = 가장 최근 독립 대화 · 새 대화). [이어서]·[새 대화] → wf-try → wf-start가 서버에서 꾸러미를 읽어 대화에 그대로 실음 (PC에 설치 없음). wf-try 조건 `!agentId` 삭제 → newConv(null)이 독립 대화(있는 함수). 패널 [다운로드]·[업데이트] 삭제 |
| W10 | 카드 우클릭 'workflow 바로 복사' | 있는 ItemMenu(menuProps)에 종류 `workflow`, acts 하나 = 복사. 누름 → 신뢰 확인(W8, 같은 기억) → 전체 꾸러미(/pack) → partToClip({type:'workflow', title, plan}) + copyText → 입력칸(칩)·캔버스(Ctrl+V)에 이미 붙음 |
| W11 | 올리기: workflow 고르기 3열 | agent(AgentAv) + 독립 대화 → 대화(최신순·시간) → 'workflow(최신순)'(IconFlow·시간·단계 수·[보기]). 고른 줄 = 바탕색만. [보기] = 읽기 전용 캔버스 팝업(W7 ③ 부품, 머리 = 아이콘·이름·X). 서버 drafts: projectId·plan 포함, 30개 상한 삭제 |
| W12 | 올리기: 칸 · 카드 미리보기 | 제목 · 한 줄 설명 · 평균 소요 시간(`~ [n] 분` + '요청에 따라 다름') · 닉네임 · 작업 유형 칩. 오른쪽 = W3 Card 그대로. 아래 [임시 저장][올리기] 줄 고정 |
| W13 | 올리기: md 편집기 | CodeMirror 6 추가(@codemirror/state·view·commands·language·lang-markdown). 기본 글 = `##` 5개(활용 목적 · 특징 · 결과물 미리보기 · 단계 상세 · 내 PC에서 하는 일), 지울 수 있음, 앱 검사 없음. 소스 모드 = 줄 번호 + 흐린 표시. '라이브 모드' 켜기·끄기(st-sw) = 커서 없는 줄의 표시 숨김 + 그림·```artifact·```workflow는 W7 렌더. 툴바 4묶음(글자 / 구조 / 블록 / 넣기) = 선택 감싸기·줄 앞 붙이기 명령. 그림·첨부 = 고르기·붙여넣기·끌어 놓기 → 초안 폴더 `wf_drafts/<planId>/` 한 곳 (그림 판정 = media.mjs 함수, 첨부 = 허용 형식) → `draft:<이름>` |
| W14 | 임시 저장 | 내 PC만: `<데이터 폴더>/wf_drafts/<planId>/draft.json` {칸, readme} + 같은 폴더의 그림·첨부. 같은 workflow를 다시 고르면 이어 씀. 올리면 지움 |
| W15 | 올리기 서버 | upload 칸: title·summary·types·time(n\|null)·author·readme. 서버가: readme 안 `draft:` 그림·첨부 → Storage `wf-media/<사용자>/<id>/<n>.<ext>` → `community:<key>`로 바꿈 · pack.readme · map · types 칸. step_names는 안 씀(칸은 남음, W16). '내가 올린 것' 목록 그대로 |
| W16 | Supabase (사람이 대시보드 SQL 한 번) | `supabase/003_readme.sql`: 기존 행 모두 지움 → types text[](5개 키만) · map jsonb · time_min null 허용 · industries·time_max·step_names 칸은 남김 (0.3.8 앱 목록 조회가 이 칸을 고름, 지우면 옛 앱 Community 오류) · tries int + wf_tried 함수 · pack 상한 pack_small 64KB(002_security.sql) → 1MB · Storage 버킷 wf-media(읽기 공개, 쓰기 = 로그인한 사람의 자기 폴더, 10MB, 형식 = 그림·pdf·xlsx·csv·docx·pptx, zip 없음). fake-supabase.mjs도 같은 만큼 |

## 2. 물구멍 점검

| 걱정 | 판단 |
|---|---|
| 업종·공식 꾸러미를 남겨 둔 채 유형을 덧붙임 | 업종·공식 칸·폴더 삭제, 원본은 TYPES 하나 (W1·W1b) |
| 패널·크게 보기·편집기 라이브 모드가 따로 그림 | AiText 하나 (W6·W7·W13) |
| 카드용 그래프를 따로 그림 | PlanMap에 모양 하나 (W4) |
| workflow 보기 팝업·크게 보기 캔버스·소개 블록이 따로 | 읽기 전용 캔버스 하나 (W7 ③·W11) |
| 신뢰 확인을 써보기·복사가 따로 | TrustDialog 하나 + 기억 파일 하나, 단추 글만 다름 (W8) |
| 우클릭 메뉴를 카드 전용으로 | ItemMenu 종류 하나 + acts (W10) |
| 복사를 새 형식으로 | partToClip 그대로 (W10) |
| 독립 대화를 위해 시작 길을 따로 | wf-try 조건 한 줄 + newConv(null) (W9) |
| 저장수를 다른 칸(좋아요·받기)에 얹음 | tries 칸 하나 (W5) |
| 그림을 Supabase 주소로 화면에서 바로 읽음 | 같은 출처 서버 길 하나 (W7 ②) |
| 그림 주소 종류마다 화면 처리 | 주소 종류 표 하나 (W7 ②) |
| 시간 표기가 곳마다 | timeText 하나 (W2) |
| (점검 12-03) 시간 = vary + 자리 채움 숫자 | 숫자 하나 또는 null (W2) |
| (점검 12-03) 저장수를 단추마다 셈 → 도우미 입구 빠짐 | wf-start 한 곳 (W5) |
| (점검 12-03) 신뢰 = 기억 파일 + '받은 판' 둘 | 기억 파일 하나, 문 함수 하나 (W8) |
| (점검 12-03) 바로 써보기가 몰래 받기(설치) | 설치 없이 대화에 실음 (W9, 정할 것 0) |
| (점검 12-03) 그림 = media/, 첨부 = 자리 없음 | 초안 폴더 하나 (W13·W14) |
| (점검 12-03) 옛 꾸러미 폴더를 지움 | 안 읽으면 끝, 사람 파일은 안 지움 (정할 것 1) |
| (점검 12-03) 도우미(WfHelper)가 업종·시간 범위를 읽음 | 같은 원본(TYPES·timeText)으로 바꿈 (W1) |
| 카드 미리보기를 올리기 창용으로 | Card 그대로 (W12) |
| (점검 12-03 2차) 신뢰 기억을 새 파일로 | 사람별 설정 자리(wfSaved 옆) 하나 (W8) |
| (점검 12-03 2차) 신뢰를 판마다 다시 물음 | 고치는 길이 없어 생기지 않는 경우 → id만 (W8) |
| (점검 12-03 2차) community: 그림만 처리 → 편집기 draft: 그림·첨부 링크 빠짐 | 주소 종류 표 하나 (W7 ②) |

## 3. 갈래 · 시험

| 갈래 | 건 | 닿는 시험 |
|---|---|---|
| Z1 원본 · 서버 | W1 · W1b · W2 · W5 · W8 기억 · W7 ② · W11·W14·W15 서버 · W16 | wf_catalog_api(유형 5·업종·탭 API 없음·공식 없음·time null) · 가짜 Supabase(types·map·tries·Storage 올림·community: 바꿈·img 길·SVG 거절·zip 거절) · 신뢰 기억(id, 사람별) · draft: 파일 길 |
| Z2 Workflows 화면 | W3 · W4 · W6 화면 · W7 ①③ · W8 창 · W9 · W10 | wf_ui(탭 7·카드 칸·Verified 없음·지도·[바로 써보기] → 신뢰 창 → 고르기 → 독립 대화 줄 → 시작·tries +1·'다시 묻지 않음' 뒤 바로 고르기·크게 보기 고정 줄) · item_menu_ui(우클릭 → 신뢰 창 → 복사 → 입력칸 칩) · chat 렌더(넘겨 보기·대화의 ```workflow = 코드) |
| Z3 올리기 창 | W11 · W12 · W13 · W14 화면 | 새 wf_upload_ui(3열 고르기·바탕색 선택·[보기] 팝업 X·칸 → 카드 미리보기·기본 제목 5·라이브 모드·툴바·그림 붙여넣기 → draft:·임시 저장 이어 쓰기·올리기 → 가짜 Supabase에 readme·map·types) |

- Z1 먼저(약속 = 꾸러미 칸·API 모양) → Z2·Z3 동시 → 병합 → 전체 시험(engine · api 3상태 · ui · desktop) → 앱 재시작(대화 중이면 묻기) → W16 SQL은 사용자 실행 뒤 실제 Community 확인 → v0.3.9
- 위험: W13 라이브 모드가 가장 큼 → 소스 모드·툴바 먼저, 라이브 모드 다음
- 공식 workflow가 없어져 첫 화면 Workflows가 빔 → 첫 workflow를 올려야 보임 (빌드 뒤 사용자 작업)
- 0.3.8 앱: 새 꾸러미(time 숫자 하나·types)는 옛 검사에 걸려 받지 못함 → 옛 앱은 목록만, 새 판 알림으로 넘어감
- 예상 4~5시간 (추정)

## 4. 정할 것 (기본 안)

0. (확정 12-03) Community 없앰 → W0
1. 이 PC에 받아 둔 옛 꾸러미(`<데이터 폴더>/workflows/`) = 읽지 않음 (지우지 않음)
2. 카드 셈 아이콘 = 재생(써 본 횟수). 책갈피는 Saved 고정에 씀 (같은 아이콘이 두 뜻이 되지 않게)
3. 유형 키 이름: research · marketing · sales · ops · dev
4. ```workflow 블록 = 소개 안에서만 캔버스, 대화에서는 코드로 보임
5. Verified = 화면에서 삭제, 서버 `reviewed` 칸은 남김

## 5. 약속 (Z1이 정함, 12-03)

Z2(Workflows 화면)·Z3(올리기 창)는 이 약속만 보고 만든다. 서버 = `server/wfcommunity.mjs` (목록 하나·Saved·신뢰·올리기·파일 길) · `server/agents/workspace.mjs` wf-start · 원본 = `shared/wfpack.mjs`. 시험 = `tests/wf_catalog_api.mjs` (가짜 Supabase `tests/fake-supabase.mjs`)

### 5-1. 공유 원본 `shared/wfpack.mjs`

| 내보내기 | 모양 |
|---|---|
| `TYPES` | `[['research','리서치'],['marketing','마케팅'],['sales','영업·고객'],['ops','운영'],['dev','툴·개발·데이터']]` (탭·카드·올리기 칩 순서 그대로) · `TYPE_KEYS` · `cleanTypes(v)` = 아는 키만·중복 없음 |
| `timeText(t)` | 인자 = 분 숫자 하나 (꾸러미가 아님). 정수 → `~{n}분` · 그 밖(null 등) → `요청에 따라 다름`. 쓰는 곳: 카드·패널·올리기 미리보기·바로 써보기 카드(`timeText(w.time)`)·도우미 |
| `timeOf(v)` | 올리기 칸 검사: `null`·없음 → `null` · 1~600 → 정수 · 그 밖 → `false` |
| `packMap(plan)` | 카드 지도 `{nodes:[{id, kind, pos:{x,y}}], edges:[{from:[id,'out'\|'yes'\|'no'], to:[id,'in']}]}` (글 없음). 목록 카드는 이미 `map`을 가짐. 올리기 미리보기 카드 = `packMap(고른 plan)` |
| `checkPack` · `packBlanks` · `PACK_ID` · `README_MAX`(200KB, 바이트) · `PACK_MAX`(1MB) | 꾸러미 검사·빈칸 목록 (그대로) |
| 주소 종류 표 `ADDR` · `addrOf(src)` | `addrOf('media:…' \| 'draft:…' \| 'community:…')` → `{kind, value, url, ext, image}` 또는 `null`(모르는 주소 = 그리지 않음). `url` = 같은 출처 서버 길. `image` false = 첨부 → 링크(내려받기). urlTransform·MdImage·링크·편집기가 이것 하나만 읽음 |
| `WF_FILES` (확장자 → mime) · `WF_IMAGES` · `WF_FILE_MAX`(10MB) | 넣을 수 있는 파일: png·jpg·gif·webp·pdf·csv·xlsx·docx·pptx (zip·SVG 없음). 화면 고르기 창 `accept`용 |
| `DRAFT_NAME` · `PLAN_ID` · `ADDR_IN_TEXT` | 초안 파일 이름 · planId 형식 · 글 속 주소 찾기 (전역 정규식) |
| 없앰 | `INDUSTRIES` · `IND_KEYS` · `DEFAULT_TABS` · `timeTip` · `planWithResult` · `RESULT_HEAD` · `EX_MAX` |
| 그대로 | `partToClip(part)` (`shared/parts.mjs`) — 복사 = `partToClip({type:'workflow', title, plan})` + `copyText` |

주소 모양 (한 곳 = 위 표)

| 주소 | 뜻 | 서버 길 |
|---|---|---|
| `media:<id>` | AI가 받은 사진 (그대로) | `GET /api/media/<id>` |
| `draft:<planId>/<이름>` | 올리기 전 초안 파일 `<데이터 폴더>/wf_drafts/<planId>/<이름>` | `GET /api/wf-file/draft/<planId>/<이름>` |
| `community:<사용자 id>/<꾸러미 id>/<n>.<확장자>` | 올린 파일 (Storage `wf-media`, 서버가 받아 흘려보냄, PC 저장 없음) | `GET /api/wf-file/community/<key>` |

- 파일 길 응답: 그림 = `Content-Disposition: inline` · 첨부 = `attachment; filename="<이름>"` · 앞 바이트가 확장자와 다르면 415 `WF_FILE_TYPE` · 없음 404 `WF_FILE_NOT_FOUND`. as 없음 (`<img>`가 부름, media:와 같음)
- 계획과 다른 점: 초안 주소에 planId를 넣음 (`draft:<이름>` → `draft:<planId>/<이름>`). 주소 하나로 길이 정해져 렌더러에 planId를 따로 넘기지 않아도 됨

### 5-2. 모양

- 카드 (목록 `items[]`): `{id, version, title, summary, types:[키], time: 분|null, author, reviewed, likes, liked, tries, map}` (꾸러미 글·소개는 없음)
- 꾸러미 (`pack`): `{id, version, title, summary, types, time: 분|null, plan:{nodes, edges}, author, readme}` (readme = 소개 md, 그림·첨부는 `community:` 주소)
- 바로 써보기 카드 글: `msg.wfStart = {id, version, title, summary, time, plan}` (`unit` 없음, 결과물 틀 없음)

### 5-3. API (쓰기 = JSON + 같은 출처)

| 메서드 · 길 | 보냄 | 받음 · 오류 |
|---|---|---|
| `GET /api/wf-community?as=[&fresh=1]` | | `{ok, on, items:[카드], saved:[id], trusted:[id], me:{email}\|null, mine:[{id, title, status, note}], error?}` · 순서 = ♥ → 최신 (추천 탭 = 이 순서 그대로) · 서버 꺼짐 `on:false, items:[]` (saved·trusted는 있음) · 목록 1분 저장 (fresh=1 = 새로) |
| `GET /api/wf-community/pack?as=&id=` | | `{ok, pack}` · 없음·대기 404 `WF_PACK_NOT_FOUND` · 규격 위반 422 `WF_PACK_INVALID` · 서버 꺼짐 503 `COMMUNITY_OFF` |
| `PUT /api/wf-saved` | `{as, id, saved: bool}` | `{ok, saved, trusted}` · id 형식·값 400 (있는지는 안 봄) |
| `PUT /api/wf-trust` | `{as, id, trusted: bool}` | `{ok, saved, trusted}` ('이 workflow에 대해 다시 묻지 않음' 켜고 [신뢰하고 …]를 누를 때 true) |
| SSE `WF_CATALOG_UPDATED` | | `{as, saved, trusted}` (그 사람 창에만) |
| `POST /api/convs/:id/wf-start` | `{as, id, trust?: true}` | 201 `{ok, message}` (msg.wfStart) · 신뢰 안 함 409 `WF_UNTRUSTED` (trust:true도 아니고 trusted 목록에도 없음) · 404·422·503 위와 같음 · 남의 대화 403. 써 본 횟수 +1은 서버가 여기서 셈 (화면이 따로 부르지 않음) · 독립 대화 = `POST /api/convs {as}` (projectId 없음)로 만든 대화에 그대로 |
| `POST /api/wf-community/like` | `{as, id, liked}` | `{ok, liked, likes}` |
| `POST /api/wf-community/login` · `/verify` · `/logout` | `{as, email}` · `{as, email, code}` · `{as}` | 그대로 |
| `GET /api/wf-community/drafts?as=` | | `{ok, drafts:[{convId, convTitle, projectId: agent id\|null(독립 대화), planId, at, steps:[이름], plan:{nodes, edges}}]}` 최신순, 상한 없음. 3열 고르기 = projectId로 묶음 → convId → planId |
| `GET /api/wf-community/draft?as=&planId=` | | `{ok, draft: {fields:{title, summary, types, time, author}, readme, files:[이름]} \| null}` (같은 workflow를 다시 고르면 이어 씀) · 남의 것 404 `DRAFT_NOT_FOUND` |
| `PUT /api/wf-community/draft` | `{as, planId, fields, readme}` | `{ok}` · readme 200KB 넘음 400 `INVALID_README` |
| `POST /api/wf-community/draft/file` | `{as, planId, name: 원래 파일 이름, data: base64}` | `{ok, addr:'draft:<planId>/<이름>', name, image}` · 그림 판정 = 앞 바이트 (png를 .jpg로 줘도 png) · 허용 형식 아님(SVG·zip 등) 415 `WF_FILE_TYPE` · 10MB 넘음 413 `WF_FILE_TOO_LARGE` · 붙여넣기·끌어 놓기·고르기 모두 이 길 하나 |
| `POST /api/wf-community/upload` | `{as, convId, planId, title, summary, types, time: 분\|null, author, readme}` | `{ok, id, status:'pending'}` · 로그인 없음 401 `LOGIN_REQUIRED` · 제목 400 `INVALID_TITLE` · 시간 400 `INVALID_TIME` · 소개 속 없는 초안 파일 400 `DRAFT_FILE_NOT_FOUND` · 너무 큼 400 `WF_PACK_TOO_LARGE`. 서버가 소개 속 `draft:` 파일을 올리고 `community:`로 바꿈, map·types를 적음, 빈칸 값은 비움. 성공하면 초안 폴더를 지움 |
| `GET /api/wf-helper?as=` · `POST {as, text}` | | 그대로, 목록 하나 (scope 없음, 보내도 무시) |
| 없앰 | | `GET /api/wf-catalog` · `PUT /api/wf-tabs` · `POST /api/wf-community/download` · `DELETE /api/wf-community/<id>` (모두 404) |

### 5-4. Supabase (사용자가 대시보드에서 한 번)

- `supabase/003_readme.sql`: 기존 행 지움 · `types text[]`(5개 키만) · `map jsonb` · `time_min`·`time_max` null 허용 · `tries` + `wf_tried(wf_id)` (security definer, 공개된 것만, anon 호출) · insert guard에 tries 0 · `pack_small` 1MB · 버킷 `wf-media` (공개 읽기 · 로그인한 사람의 자기 폴더에만 올림·지움 · 10MB · 그림·pdf·csv·xlsx·docx·pptx). `industries`·`time_max`·`step_names` 칸은 남김 (0.3.8 앱)
- 실행 전까지 진짜 서버의 새 칸이 없어 목록·올리기가 실패함 → 빌드 병합 뒤 SQL 실행, 그다음 실제 확인
