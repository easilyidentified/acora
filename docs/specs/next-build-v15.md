# 빌드 v15 계획: 묶음 개수 · Automation 시각(29) · 아티팩트 커넥터(28) · 영어 화면(27) (12-07 상세판 + 물구멍 2·3차 반영, 아직 빌드 안 함 · 1단계는 빠른 묶음 Q2)

- 출처: 할 일 `next-build-v3.md` 7장 27·28·29 + 12-07 묶음 개수 자르기 (사례집 77의 같은 종류)
- 결정 (12-07 주인): D1~D4 모두 기본 안. D2 단서 = 영어 지침은 한국어 원문의 뜻이 그대로 옮겨져야 함 → 4단계 4-4에 옮김 절차·게이트
- 순서 원칙: 작은 것·서로 안 겹치는 것 먼저 병합 → 27은 맨 끝
    - why: 27은 거의 모든 파일의 문장을 사전으로 옮김. 먼저 하면 뒤 갈래마다 충돌 + 새 문장이 사전 밖에 생김

---

## 0. 한눈에

| 단계 | 내용 | 규모 | 갈래 | 통과 기준 |
|---|---|---|---|---|
| 1 | 묶음 개수 자르기 없앰 | S | main 바로 | 엔진 시험 + U6d |
| 2 | Automation 시각 = n8n (29) | M | 갈래 A | plan_engine·automation_api·화면 시험 |
| 3 | 아티팩트가 커넥터 부르기 (28) | M | 갈래 B (2와 동시) | 3-0 진짜 확인 + artifact_mcp_api·화면 시험 |
| 4 | 영어 화면 (27) | L (추정 v12 2~3회분) | 2·3 병합 뒤 혼자 | 기존 시험 그대로 + i18n 시험 + 진짜 Claude 게이트 |
| 5 | 2·3단계 후속 F1~F5 (12-07 결정) | S~M | 갈래 D (4와 동시, 4 끝나기 전 main을 4에 합침) | automation·artifact_mcp 시험 |
| 9 | 마무리 | | main | 전체 시험 · 앱 재시작(묻고) · 릴리스 |

- 갈래마다 작업 폴더 + `npm ci --prefer-offline` (링크 금지). 단계마다 커밋 + dev push
- 시험 규칙 그대로: 4315 · 임시 데이터 · 서버 1 + Edge 1 · 메모리 1.5GB 이하 시작 안 함
- 진짜 claude 호출 = 3-0 (몇 번) · 4-4 게이트 (몇십 번)만

---

## 1단계. 묶음 개수 자르기 없앰

<발견> (12-07, 저장 대화 31개 읽기만 검사)

- 13단계 묶음 1개가 지금 "조각이 너무 많아요 (60개까지)" 오류로 보임
    - why: 단계 1개 = 조각 5개 (번호·제목·설명·칸·줄). 12개로 자른 뒤에도 61 > 60
- 비교 4개 이상 · 숫자 5개 이상 · 그 밖의 상한 넘은 예전 메시지 = 0건 → 오류로 바뀌어 깨지는 예전 메시지 없음

<바꿀 것> → 빠른 묶음 Q2로 먼저 함 (`docs/specs/quick-batch-2026-12-07.md`, 12-07 물구멍 점검 반영안)

- 개수 자르기 7곳 없앰 · 조각 개수 상한(UI_MAX_COMPONENTS) 자체를 없앰 (AI 지침에도 없는 숨은 상한, 16KB·깊이로 충분, 사례 78)
- 비교·숫자 = 있는 Grid 조각으로 줄바꿈, 최대 없음. 최소 2개 오류만 ('비교'의 뜻)
- AI 지침(`server/genui.mjs`) 그대로: "2~8개"·"4개 넘으면 표로" = 쓰임 안내

---

## 2단계. Automation 시각 규칙 = n8n Schedule Trigger (29)

<지금> (코드 대조)

- 형식 `shared/plan.mjs` cleanWhen: `{every:'day',at}` · `{every:'week',days,at}` · `{every:'hours',n}` 중 하나 (start 노드 `when`)
- 예약 `server/automations.mjs` nextAfter: hours = 0시부터 n시간 칸, 24 못 나누면 0시에 다시 셈 · 20초마다 tick · 5분 넘게 늦으면 missed
- 기록: `lastRun {at, planId, status}` 하나. 끝난 결과는 대화의 `conv.run`(지금 것 하나)에만
- 알림: 시작 실패(error·busy)는 이미 OS 알림 감 (`src/status.jsx` autoState → failed → notifyChanges). **missed만 안 감**
    - 12-06 할 일 29의 "error·busy도 알림 없음(추정)"은 틀렸음 → missed만 더함

<n8n 그대로> (master 코드, 12-06 조사)

- 규칙 여러 개 · 하나라도 맞으면 돎 · 규칙마다 따로 셈
- Hours 간격: 'Trigger at Minute'(0~59) · 24를 나누면 0시 기준 · 못 나누면 규칙이 처음 돈 때부터 N시간마다 (staticData에 규칙별 마지막 시, 0시에 안 끊김)

### 2-1. 형식 (`shared/plan.mjs`)

```
when = { rules: [ 규칙, … ] }            // 1개 이상
규칙 = { every:'day',   at:'HH:MM' }
     | { every:'week',  days:[1..7], at:'HH:MM' }
     | { every:'hours', n:1..24, m:0..59 }   // m 없으면 0
```

- cleanWhen: 옛 모양(규칙 하나) → `{rules:[그것]}` 으로 바꿔 돌려줌. 저장·도구·화면은 새 모양만 씀
    - 옛 저장본: 읽을 때 한 곳에서만 바뀜 → 다음 저장 때 새 모양으로 남음. 옛 lastRun도 같은 자리(2-3, 사례 85)
- WHEN_SCHEMA = `{rules: {type:'array', minItems:1, items:{oneOf:[세 모양]}}}` · WHEN_GUIDE 예 = `{"rules":[{"every":"day","at":"08:00"},{"every":"day","at":"19:00"}]}` · `{"rules":[{"every":"hours","n":3,"m":15}]}`
- whenText: 규칙마다 글 → ' · '로 이음 (예 `매일 08:00 · 매일 19:00`, `3시간마다 :15`)
    - 화면 `src/slots/ProjectPage.jsx`의 자체 whenText(258~264줄)는 지우고 shared 것을 씀 (원본 둘 → 하나)

### 2-2. 다음 시각 (`server/automations.mjs`)

- `nextAfter(when, now, runs)` = 규칙마다 다음 시각 → 가장 이른 것 + 그 규칙 열쇠
- 규칙 열쇠 = `JSON.stringify(규칙)` (고치면 새 규칙 = n8n처럼 새로 셈)
- hours, 24 % n === 0: 0시부터 n시간 칸의 `HH:m`
- hours, 24 % n !== 0: 그 규칙으로 마지막으로 돈 때 = runs에서 `rule`이 같은 첫 줄의 at → 그 + n시간 (now보다 뒤가 될 때까지 n시간씩) · 없으면 다음 정시의 m분
    - (5단계 F1: 보관 7일 → 늘 찾음. 20줄 밖으로 밀리는 한계 없어짐)
- 따로 칸 없음 (사례 79): '언제 돌았나'의 원본 = runs 하나
- tick: nextAt이 지났으면 지금처럼 run/missed (runs 줄에 rule) → nextAt 다시

### 2-3. 실행 기록

- 원본
    - 시작 기록 = `a.runs: [{at, rule, planId|null, status:'started'|'busy'|'error'|'missed', error?}]` 최근 N개 (N = 대화의 plans 상한 상수 capPlans에서, 지금 20)
    - 끝 결과 = 그 plan 기록에: `endRun`이 conv.plans의 그 plan에 `ended {at, status}` 를 씀 (endRun을 부르는 두 곳: planEnd · 서버 재시작) — 5단계 F1에서 실행 줄 runs[].ended로 바뀜, 보관도 7일
- `lastRun` 칸은 저장·API 모두 없앰 → 읽는 곳(`src/status.jsx` autoState · `src/apps/AutomationsPage.jsx` · 시험)이 `runs[0]` 을 읽음. 옛 데이터: Automation을 읽는 정리 함수 한 곳에서 lastRun → runs = [lastRun] (when의 cleanWhen과 같은 방식, 시작 때 따로 옮기지 않음 · 사례 85)
- API: 있는 `GET /api/automations` 줄에 `runs: [{at, status, endedAt?, convId}]` (status = 도는 중이면 conv.run 상태 · 끝났으면 plan.ended.status · 시작 실패면 그것). 새 API 없음
- 화면 `src/slots/AutomationTab.jsx`: 위 띠 아래 '실행 기록' 접힘 목록 (줄 = 시각 · 상태 점 StatusMark · 누르면 그 실행 대화로). 아이콘 + 툴팁만

### 2-4. 놓침 알림

- `src/status.jsx` autoState: `runs[0].status === 'missed'` 도 `{s:'failed', why:'missed'}` (error·busy와 같은 줄)
- 실패 이유별 글 표 하나 `FAILED_TIP = { busy: '실패 · 앞 실행이 아직 도는 중', error: …, missed: '놓침 · 예약 시각에 돌지 못함' }` (NEEDS_TIP과 같은 꼴, 지금 tipOf 안의 busy 글도 이 표로)
    - 툴팁(tipOf)과 OS 알림 본문이 둘 다 이 표를 읽음 = 글 원본 하나 (사례 84). 표에 없는 이유 = 지금 NOTIFY_BODY·TIP 그대로
    - missed 원인은 앱 꺼짐만이 아님(절전 등) → 원인을 단정하지 않는 글

### 2-5. 화면 '언제' (`src/slots/Plan.jsx` WhenPop)

- 팝업 = 규칙 줄 목록. 줄 = [매일|매주|N시간마다] + (시각 | 요일+시각 | n + '몇 분') + 지우기 아이콘
- 아래 [+] 아이콘 (툴팁 '규칙 더하기') · 맨 위 '비움' = 규칙 전부 지움 (= 보낼 때 한 번)
- 시작점 버튼 글 = whenText (길면 말줄임, 전체는 툴팁)
- data-* 이름표: `data-plan-when-rule={i}` · `data-plan-when-add` · `data-plan-when-del={i}` · `data-plan-when-m`

### 2-6. AI 도구

- automation_create·automation_update 스키마 = 새 WHEN_SCHEMA (같은 상수, plan_engine G12가 견줌)
- 도구 오류 '언제 형식이 틀림' + 기대 형식 = 새 WHEN_GUIDE (withShape 그대로)

<안 가져옴>

- Cron 직접 입력: 비개발자 화면 원칙
- 분 비우면 해시 분: n8n 서버 부하 분산용. 내 PC 하나에는 없는 문제
- Error Workflow·자동 재시도·동시 실행·workflow마다 시간대 (12-06 합의)

<시험>

| 시험 | 확인 |
|---|---|
| plan_engine | 옛 when 하나 → rules 1개 · m 범위 밖 거절 · 스키마=검사 견줌(G12) |
| plan_engine (nextAfter) | 08:00·19:00 → 07:00에 08:00, 09:00에 19:00, 20:00에 다음날 08:00 · 3시간 m=15 → 00:15·03:15… · 5시간 마지막 22:00 → 다음날 03:00 (0시 안 끊김) · runs에 그 규칙 없음 → 다음 정시 m · 매주 + 매일 섞임 |
| automation_api | 규칙 2개 저장·_tick으로 두 번 돎 · runs 쌓임(20 상한) · 끝 결과 ended 반영 · missed → runs · 옛 lastRun 데이터 → 읽을 때 runs, 다음 저장에 lastRun 없음 |
| automation_ui | 규칙 줄 더하기·지우기·몇 분 · 실행 기록 목록 · 누르면 대화 |
| status (화면 시험 안) | missed → 상태 점 failed + 알림 고리(acora:test-notify) · 알림 본문 = 툴팁 글(FAILED_TIP) |

<통과> 위 시험 + 기존 Automation·plan 시험 전체

---

## 3단계. 아티팩트가 그 agent의 커넥터 부르기 (28)

<Claude가 하는 방식> (12-07 claude-artifacts describe_capabilities 원문)

- 선언 `capabilities:{mcp:{servers:[{server, tools}]}}` (server = 커넥터 표시 이름) → 보는 사람 허용 → `await claude.use("mcp")` (못 쓰면 `null`)
- 보여 주기 = `watchTool(server, tool, input, handler, {refetchInterval})`: 캐시 먼저, 간격을 줄 때만 다시
- 행동 = `callTool(server, tool, input)` 한 번 → `result.payload`
- 실패 = reject (`tool_error` 등, `retryable` 표시) · 허용·정책 거절은 첫 호출에서 (use()가 아님) · 토큰은 페이지에 안 감

<Acora에서 되는 길> (12-07 claude.exe 제어 요청 목록 확인)

- `{type:'control_request', request:{subtype:'mcp_call', tool:'mcp__<server>__<tool>', arguments}}` = 모델 없이 MCP 도구를 바로 부름
    - server 이름 규칙: 영문·숫자·`_`·`-` 밖 글자는 `_` (예 'claude.ai Google Sheets' → `mcp__claude_ai_Google_Sheets__get_values`)
    - so-what: AI 호출 0. 커넥터 원본·로그인은 엔진 그대로 (맡기기)
- 지금 있는 같은 꼴: `probeMcpStatus` (모델 없는 세션 + mcp_status)

### 3-0. 착수 확인 (진짜 claude, 통과 못 하면 3단계 멈추고 보고)

- 모델 없는 stream-json 세션에서 mcp_call 3번: ① claude.ai 커넥터 읽기 도구 ② 내 MCP(로컬) 도구 ③ 없는 도구
- 기록: 응답 모양(성공·오류 subtype·내용 칸) · 권한 요청(can_use_tool)이 오는지 · 걸린 시간(첫 호출·이어 호출)
- `tests/fixtures/claude-cli/mcp-call*.json` 으로 남김 → 가짜 claude가 같은 모양으로 답함

### 3-1. 엔진 약속 (`server/engines/engine.mjs`)

- 번역기 선택 칸 `callTool?({ agentOpts, server, tool, input }) → Promise<{ payload, isError? }>` (v14 stopTask와 같은 '되는 엔진만' 모양)
    - agentOpts = 그 agent 세션과 같은 것: cwd · engineOpts · caps(forSession) → 같은 커넥터·MCP를 봄
- 없는 엔진(Codex) → 부모 화면이 페이지 도우미를 만들 때 '쓸 수 있음' 값을 넘기지 않음 → use('mcp') = 바로 null (3-6). 서버 `ENGINE_NO_MCP` 는 직접 부른 요청을 막는 안전망

### 3-2. Claude 번역기 (`server/engines/claude/session.mjs`)

- `toolHost(key, argv, cwd)`: agent마다 모델 없는 세션 하나 재사용
    - argv = probeArgv + 그 agent의 caps 인자 (args.mjs capsArgs, 대화 세션과 같은 만들기)
    - 열쇠 = agent id + argv 해시 (설정이 바뀌면 새 세션) · 5분 쉬면 닫음 · 앱 끌 때 닫음
    - 요청마다 request_id → 답 맞춤 · 60초 넘으면 `timeout`
- 권한 요청(can_use_tool)의 답 원본 = 허용 기록 mcpGrant (3-4): 선언·허용된 도구만 allow, 나머지 deny. Claude도 보는 사람의 허용이 곧 권한. 요청이 오는지는 3-0에서 기록

### 3-3. 선언 원본 (`server/agents/projects.mjs` 아티팩트 저장본)

- `x.mcp = { servers:[{ server, tools:[이름…] }] }` 한 곳 (html 판과 따로, Claude 선언과 같음)
- 앱 도구 `artifact_declare { id, mcp }` (apptools.mjs): Claude declare_capabilities와 같은 자리. 도구 이름은 대조하지 않음 (Claude도 안 함, 사례 80) → 없는 도구는 부를 때 엔진 오류 그대로. server 표시 이름 → 엔진 서버 이름만 inventory 표(connectors[].name ↔ server 칸)에서 읽음 (추정 매칭 없음), 표에 없으면 부를 때 server_not_connected (선언 때는 대조 안 함)

### 3-4. 허용

- 원본 = 저장본 `x.mcpGrant = { sig, at }` · sig = 선언의 해시. 선언이 바뀌면 sig가 달라져 다시 물음
- 화면 `src/slots/DashboardTab.jsx`: 허용 전 첫 호출 → 위 띠에 한 줄 = 커넥터 아이콘 + '서버 · 도구' 이름들 + [허용] [거절] (설명 글 없음, 툴팁 '이 아티팩트가 이 도구를 씀')
    - 거절 = 이번 보기 동안 `not_granted` (다시 열면 다시 물음)
- 허용 API = 있는 `PATCH /api/dashboards/:id` 에 `{grantMcp:true}` (새 길 안 냄, 사람만 = humanOnly)

### 3-5. 다리

- 페이지 → 부모: 있는 Acora.data postMessage 모양에 op 하나 `{acoraData:1, req, op:'mcp', server, tool, input}`
- 부모(DashboardTab 중계) → `POST /api/dashboards/:id/mcp {as, server, tool, input}`
- 서버: 주인 · html · 선언 안 · 허용됨 확인 → 3-1 callTool → `{payload, isError}` · 오류 코드 = `not_declared` · `not_granted` · `server_not_connected` · `tool_error` · `timeout` · `ENGINE_NO_MCP`
- CSP 그대로 (페이지는 밖으로 직접 안 나감)

### 3-6. 페이지 도우미 (`shared/artifactData.mjs` dataScript에 더함)

- `window.claude = { use(name) }` — Claude 모양 그대로 (D3)
    - `use('mcp')` → 보기 화면(live)이고 부모가 '쓸 수 있음'(엔진이 callTool을 가짐)을 넘겼으면 `{ callTool, watchTool, server(name) }`, 아니면 null · 다른 이름(db·room 등) → null (Claude: 모르는 이름 = null)
    - use()는 다음 차례(microtask 뒤)에 풀림 (Claude: 첫 실행 안에서 안 풀림)
- callTool(server, tool, input) → `{ payload }` · 실패 reject `{code, retryable}`
- watchTool(server, tool, input, handler, {refetchInterval}) → 부모 쪽 캐시(아티팩트+도구+입력 열쇠, storedAt) 먼저 `{type:'data', result, cache:{storedAt}}` → refetchInterval 있을 때만 다시 · 실패 `{type:'error', error}` · 돌려받은 함수로 멈춤
- 읽기 전용 화면(보드 칸·기본 앱에서 보기·대화 속 미저장 블록) → null (Acora.data와 같은 구분)

### 3-7. 안내

- `server/agents/artifact-guide/`에 주제 `mcp` = 위 Claude describe_capabilities mcp 원문 그대로 + Acora 차이 한 줄(선언 = artifact_declare)
- AI 지침의 아티팩트 줄: "커넥터 데이터를 실시간으로 보여 줄 아티팩트 = mcp 선언 + use('mcp'), AI가 정리해 쌓을 것 = Automation + 데이터 칸" (두 길의 쓰임 구분)

<그대로>

- Automation → artifact_data_write → Acora.data.onChange 길 (AI가 정리·판단해서 쌓는 일)

<시험>

| 시험 | 확인 |
|---|---|
| fake-claude | control_request mcp_call → fixtures 모양 답 · 없는 도구 → 오류 답 |
| engine_claude | toolHost 재사용(두 번 불러도 프로세스 1개) · 5분 뒤 닫힘(가짜 시계) · 요청 id 맞춤 |
| artifact_mcp_api (새) | 선언 없음 → not_declared · 허용 전 → not_granted · PATCH grantMcp 뒤 → payload · 선언 밖 도구 → not_declared · 선언 바꿈 → 다시 not_granted · Codex agent → 도우미 use('mcp') null · 직접 POST → ENGINE_NO_MCP · 주인 아님 → 403 |
| apptools (question_api 꼴) | artifact_declare 없는 서버 이름 → 그대로 저장 · 부를 때 server_not_connected (선언 때 대조 없음, 사례 80) |
| artifact_view_ui | use('mcp') 첫 호출 → 허용 띠 → [허용] → 페이지 글이 payload로 바뀜 · watch refetchInterval로 두 번 · 읽기 전용 화면 null |

<통과> 3-0 기록 + 위 시험 + 기존 artifact 시험 전체

---

## 4단계. 영어 화면 (27)

<지금> (12-07 셈: 주석 뺀, 한글 있는 줄)

| 곳 | 줄 | 많은 파일 |
|---|---|---|
| src | 1,158 | Plan.jsx 135 · AgentWorkspace.jsx 112 · Settings.jsx 65 · WorkFolder 47 · Composer 46 |
| server | 725 | apptools.mjs 142 · workspace.mjs 107 · acora-help.md 93 · plugins 42 · wfcommunity 37 |
| shared | 135 | wfpack 46 · plan 42 · terms 20 |
| desktop | 89 | main.cjs 21 · preload 20 · engine-rows 18 |
| 날짜·음성 'ko-KR' | 6곳 | LimitLine · ChatMessage(음성) · artifactTheme · awUtil 등 |

### 4-0. 바탕

- 언어 원본 = 앱 설정 `settings.json` `lang: 'ko'|'en'` 하나 (1인 PC 앱이라 서버·화면·desktop이 같은 값)
    - 없으면 OS 언어 (ko로 시작하면 ko, 아니면 en) · 시험은 임시 데이터의 settings.json에 `lang:'ko'` (실제 사용자와 같은 길, 시험용 환경변수 없음 · 사례 81). 영어 시험은 설정 API로 바꿈
- 사전 `shared/i18n/ko.mjs` · `en.mjs` = `{ 'plan.when.add': '규칙 더하기', … }` · `t(key, vars)` (`{n}` 채움) · `fmtDate/fmtTime/fmtNum` (Intl, 같은 lang)
- 열쇠 이름 = `<곳>.<무엇>` (예 `auto.run.now`, `err.PLAN_RUNNING`)
- 서버 오류: 지금처럼 코드(`PLAN_RUNNING`) + 사람 글은 t(`err.<코드>`) — 화면에 보이는 글만

### 4-1. 한국어 그대로 옮기기 (src · server · shared · desktop)

- ko 사전 값 = 지금 문장 글자 그대로 → **기존 시험(한국어 글자로 찾음)이 그대로 통과 = 옮기다 바뀐 것 없음의 증거**
- 파일 묶음별로 옮김 → 묶음마다 기존 시험 전체 통과 후 다음
    - ① src/slots ② src/apps·genui·widgets ③ server(화면에 보이는 것) ④ shared ⑤ desktop
- AI에게 가는 글(지침·도구 설명·도구 오류·계획 단계 글)은 여기서 안 옮김 → 4-4
- 1~3단계에서 새로 생긴 문장 포함

### 4-2. 영어 사전 채우기

- 용어표 먼저 (주인 확인, 10~20개): Automation · workflow · agent · 아티팩트 → artifact · 주인 → owner · 빈칸(필수/선택) → blank (required/optional) · 갈래 → branch · 단계 → step · 시작점 → start · 확인(멈춤) → pause · Community · 커넥터 → connector …
- en 값 = AI가 채움 (화면 원칙 그대로: 짧은 라벨, 설명은 툴팁)
- 날짜·숫자·음성: fmtDate 등 + 음성 `lang` = `ko-KR`|`en-US`

### 4-3. 설정 · 앱 밖

- 설정 > 화면 '언어' 줄 (한국어 · English). 바꾸면 화면 다시 그림 + desktop 메뉴 다시 만듦. AI 지침은 바꾸지 않음(4-4 한 벌)
- 이번 아님: Community 소개글(Supabase) · README · 마케팅 사이트

### 4-4. AI 지침 영어 한 벌 (D2: 뜻 그대로)

<대상 목록> (먼저 전부 적음 = `docs/i18n/ai-text-ko-en.md` 표: 파일 · 열쇠 · 한국어 원문 · 영어)

- server/agents/workspace.mjs persona·Automation 전용 지시 · apptools.mjs 도구 설명·스키마 description·도구 오류 · shared/terms.mjs · server/genui.mjs · engine.mjs PHRASES · 계획 턴 글(stepText·groupText·judgeText·planBody) · wfhelper 지시 · acora-help.md
- 원문이 영어인 것(artifact-guide = Claude 원문)은 그대로

<옮김 절차>

1. 낱말 고정: 4-2 용어표 + 지시 세기 표 (반드시 → must · 금지/하지 않는다 → never · 기본 → default · ~해도 됨 → may · 한 줄로 → in one line)
2. 숫자·형식은 다시 쓰지 않음: 상한·형식 예는 지금처럼 상수(ASK_Q_MAX·WHEN_GUIDE 등)에서 끼움 → 옮김에서 숫자가 틀릴 수 없음
3. 줄 단위로 옮김: 원문 1줄 = 영어 1줄 (규칙을 합치거나 쪼개지 않음) → 표에서 줄끼리 견줌
4. 되옮김 검사: 원문을 못 본 새 하위 agent가 영어 → 한국어로 되옮김 → 원문과 줄마다 견줌 → 뜻이 다른 줄(조건·대상·세기·예외 빠짐)을 고침, 0줄이 될 때까지
5. 답 언어 한 줄 추가: "Reply in the language the owner writes in; if unclear, use the app language ({lang})"
    - why: 지침 언어(영어) ≠ 사용자 언어 — 이 사실을 지침에 적음. Claude Code가 답 언어를 어떻게 정하는지(추정: 설정 항목) 착수 때 먼저 확인해 같은 방식이면 따름
6. 계획 턴 글의 갈래 답: parseChoice가 이미 yes/no를 받음 → 영어 지시 "answer yes or no on the first line". 맞음/아님도 계속 받음 (5의 답 언어 줄 때문에 AI가 한국어로 '맞음'이라고 답할 수 있음)
7. AI 글 속 화면 이름 전부 (acora-help.md·도구 설명의 [적용]·'지금 실행' 등): JS 글은 t(열쇠), md 파일은 `{{t:열쇠}}` 자리 → 읽을 때 지금 언어 사전에서 채움 (라벨 원본 = 사전 하나)

<게이트> (통과 못 하면 4-4 병합 안 함)

- 기존 엔진·API 시험: 지침 글을 견주던 시험은 영어 글로 고침 (tests/fake-claude.mjs의 '계획 단계' 등 글 읽기 포함, 목록은 착수 때 grep)
- 진짜 Claude 한국어 장면 6개 × 2번, 바꾸기 전·후 견줌
    - ① 질문 카드(ask_user) ② workflow 제안 ③ Automation 만들기(8시·19시) ④ 생성형 UI(genui_eval 일반·추가 세트 점수) ⑤ 아티팩트 저장 + mcp 선언 ⑥ 계획 실행 갈래 판단
    - 기준: 답 언어 한국어 · 부른 도구와 인자 모양 같음 · genui_eval 점수가 전보다 낮지 않음
- 영어 장면 2개(영어로 말 걸기) → 영어로 답

### 4-5. 시험

| 시험 | 확인 |
|---|---|
| 기존 전체 | 시험 데이터 lang = ko 로 그대로 통과 (4-1 증거) |
| i18n_engine (새) | ko·en 열쇠가 같음 · `{n}` 자리 같음 · 없는 열쇠 = t()가 열쇠를 그대로 보이고 시험 모드 콘솔 오류 → i18n_ui가 그 오류 0건 확인 (코드 grep 안 씀, 동적 열쇠 못 잡음) |
| i18n_ui (새) | lang=en 으로 주요 화면 10곳(첫 화면·대화·설정·Automation·Plugins·Workflows·Community·아티팩트 보기·workflow 편집기·질문 카드)에서 화면 글 + title·aria-label·placeholder 에 한글 0자 (시험 데이터는 영어) |
| desktop_smoke | lang=en 메뉴 글 |

<통과> 위 전부 + 4-4 게이트

---

## 5단계. 2·3단계 후속 F1~F5 (12-07 주인 결정 · 물구멍 4차 사례 86~88 · 5차 89·90 반영)

<결정>

- 실행 기록 보관 = 7일 (20줄 → 7일, n8n의 기간 보관과 같은 꼴)
- 결정 대기 2·5·6·7 고침, 1·3·4 그대로

| # | 내용 | 규모 | 곳 |
|---|---|---|---|
| F1 | 실행 기록 7일 + 끝 결과를 실행 줄로 | S~M | automations.mjs · workspace.mjs endRun · shared/plan.mjs |
| F2 | 실행 기록 줄 누름 → 그 실행 위치로 | S | automations.mjs API · status.jsx openConv · AgentWorkspace · Plan.jsx hit |
| F3 | 로컬 MCP `host:<이름>` | S | claude/index.mjs serverOf · mcp.md |
| F4 | 사용자의 금지 규칙을 아티팩트 호출에도 | S | projects.mjs /mcp · capabilities 규칙 읽기 |
| F5 | 허용 = 본 선언의 판으로 | S~M | DashboardTab 띠 · projects.mjs PATCH |

### F1. 실행 기록 7일

- 보관: runs = 최근 7일 (`RUNS_DAYS = 7`, at 기준). 개수 상한 없음 → PLANS_MAX와 끊음 (PLANS_MAX는 대화의 계획 기록 상한으로만 남음)
    - 지우는 곳 = Automation 읽기 한 곳 `autos()` (옛 lastRun 바꾸는 자리, 사례 85) → 꺼 둔 Automation의 옛 줄도 같이 지워짐
- 끝 결과 원본 = 실행 줄 `runs[].ended {at, status}` 하나
    - why: 계획 기록은 대화마다 20개라 7일(1시간마다면 168번)을 못 담음. 7일치 계획 사본을 남기면 agent index.json이 수백 KB씩 커짐 (계획 하나 1~5KB, 12-07 실측)
    - how: endRun이 부르는 두 곳(planEnd · 서버 재시작)이 모두 mutateDomain 안 = d.automations와 같은 저장소. Automation 쪽이 만들 때 `workspace.onRunEnd(fn)`로 함수를 등록 → endRun이 같은 쓰기 안에서 `fn(d, conv, planId, status)` 를 부름 → 그 대화의 Automation 줄(planId 같은 것)에 ended. workspace는 Automation 저장 모양을 모름
    - 2단계의 plan.ended는 지움 (릴리스 전 · 원본 둘 방지, 사례 79)
- 도는 중 상태 = 지금처럼 conv.run (끝나면 ended)
- 따라오는 것: 24 못 나누는 N시간의 '마지막 실행 찾기'가 7일 안에서 늘 찾음 → 2-2 limit(20줄 밖으로 밀림) 없어짐
- 화면 목록: 줄이 많아질 수 있음 → 목록 높이 상한 + 스크롤 (글자·줄은 자르지 않음)
- AI 도구 automation_list: 7일 실행 기록 전부 (결정 3 그대로)

### F2. 실행 기록 줄 → 그 실행 위치

- API 줄에 `planId` (runs에 이미 있는 값, 지금은 API가 버림 · 사례 86)
- `openConv(convId, {planId})` → 있는 'mmp:open-conv' 이벤트에 planId → 대화가 열린 뒤 그 plan의 첫 단계 말풍선 `[data-plan-id]`로 스크롤 + 깜빡임 (Plan.jsx hit 재사용)
- 그 말풍선이 없으면(대화를 지움 등) 대화만 열림 = 지금 동작
- planId 없는 줄(놓침·도는 중 겹침·시작 실패) = 누름 없음 (상태 점 + 툴팁만)

### F3. 로컬 MCP `host:<이름>`

- Claude 원문 그대로: server = 커넥터 표시 이름 또는 `host:<이름>` (내 기기의 MCP, 앱에서만)
- `host:X` → 엔진에 붙은 로컬 MCP 서버 X 그대로 (`mcp__X__도구`, Acora에 더한 것 · Claude Code 설정의 것 모두. 3-0에서 부르기 확인) · 없으면 server_not_connected
- 안내 mcp.md의 Acora 문단에서 'host: 없음' 지움 (사례 88)

### F4. 금지 규칙을 아티팩트 호출에도

- 원본 = 사용자 규칙 rules.json의 deny (Claude Code 권한 문법, 대화 세션이 쓰는 것과 같은 merge 결과) · hooks.json의 PreToolUse decision 'deny'
- 서버 /mcp: 허용 확인 다음, 부르기 전에 `mcp__<server>__<tool>`을 그 규칙에 대 봄 → 맞으면 거절 `not_granted` (Claude 코드 그대로)
- 대 보는 함수 (12-07 확인해 확정, 사례 89)
    - 훅: 있는 `hookDecision(items, {event:'PreToolUse', tool, input})` 그대로 · decision 'deny'만
    - rules deny: 규칙을 MCP 이름에 대 보는 함수가 아직 없음 → Claude 권한 문법의 MCP 꼴만 보는 함수 하나 `mcpRuleHit(rule, name)`: `mcp__서버`(그 서버 전부) · `mcp__서버__도구` · `*` 포함 꼴. Bash(...) 등 다른 꼴은 MCP 이름과 안 맞음
- 허용 띠를 띄울지 = 서버 사실: /mcp 답에 `needsGrant: true` (선언됐는데 아직 허용 안 됨일 때만). 화면은 코드가 아니라 이 값으로 띠를 띄움 (사례 90)
- 새 규칙 아님: 모든 MCP 호출 길이 같은 규칙을 따름 (mcp_call은 엔진이 규칙을 안 보는 길이라 서버가 봄)

### F5. 허용 = 본 선언의 판

- 띠 = 선언 전체 (서버마다 아이콘 · 서버 · 도구들) + [허용] [거절]. 지금은 부른 도구 하나만 보임
- [허용] = `PATCH {grantMcp: <본 선언의 sig>}` → 서버가 지금 선언 sig와 비교, 다르면 409 `MCP_CHANGED` → 띠가 새 선언으로 다시 그려져 다시 물음 (아티팩트 판 base와 같은 방식, 사례 87)
- GET 대시보드에 `mcpSig` (띠가 본 선언의 판) — 화면이 실제로 쓰는 칸 (사례 83과 다름: 시험용 아님)

<시험>

| 시험 | 확인 |
|---|---|
| plan_engine | nextAfter: 24 못 나누는 규칙이 7일 안 마지막 실행에서 셈 |
| automation_api | 8일 전 줄 지워짐(꺼 둔 Automation도 읽을 때) · 7일 안 줄 남음 · 끝나면 그 줄 ended · plan.ended 없음 · API 줄 planId |
| automation_ui | 줄 누름 → 그 plan 첫 단계로 스크롤(pl-hit) · planId 없는 줄 누름 없음 · 목록 스크롤 |
| artifact_mcp_api | host:X → 붙인 MCP 부름(가짜 claude) · 없는 host → server_not_connected · 허용 전 → not_granted + needsGrant · deny 규칙(서버 전부·도구·*)·훅 deny 맞음 → not_granted, needsGrant 없음 · PATCH 옛 sig → 409 MCP_CHANGED · 맞는 sig → 허용 |
| artifact_view_ui | 띠에 선언 전체 · 허용 중 선언 바뀜 → 다시 물음 |

<순서>

1. main에서 작업 폴더 v15d로 F1~F5 → 닿는 시험 + engine → main 병합
2. 4단계(v15c)가 끝나기 전에 main을 v15c에 합쳐, F에서 생긴 화면 글도 사전으로 옮김
3. 9단계 마무리

<물구멍 점검>

| 항목 | 점검 | 판정 |
|---|---|---|
| F1 끝 결과를 실행 줄로 | 원본 둘인가 → plan.ended를 지우고 실행 줄 하나 · 같은 저장소 같은 쓰기 | 구조에 맞음 |
| F1 7일 | 개수 상한을 기간으로 = n8n과 같은 꼴, 기간 하나만 | 구조에 맞음 |
| F2 | 새 통로인가 → 있는 open-conv 이벤트 + 있는 hit | 구조에 맞음 |
| F3 | Claude 원문 그대로 | 구조에 맞음 |
| F4 | 새 규칙·예외인가 → 사용자 규칙 원본을 그대로 읽음. 엔진이 안 보는 길만 서버가 봄 | 구조에 맞음 · limit: rules·hooks의 ask는 허용 띠가 같은 역할이라 따로 안 함 |
| F4 대 보는 함수 | (5차) '있으면 그것, 없으면' = 조건부 → 확인해 확정 (사례 89) | 고침 |
| F4 띠 갈림 | (5차) 같은 코드에 두 뜻 → 서버 사실 needsGrant (사례 90) | 고침 |
| F1 끝 결과 쓰기 | (5차) workspace가 Automation 모양을 앎 → onRunEnd 등록 | 고침 |
| F1 지우는 때 | (5차) 새 실행 때만이면 꺼 둔 것의 옛 줄 남음 → 읽기 한 곳 | 고침 |
| F5 | 시험용 칸인가 → 띠가 실제로 씀 | 구조에 맞음 |

---

## 9단계. 마무리

1. main에서 `npx vite build` (이때부터 쓰시는 앱 화면에 영향 → 그 전에 묻기) → 전체 시험(엔진·API·화면)
2. 앱 재시작 (묻고) → 진짜 확인: 13단계 대화 · 8시·19시 Automation 하나 · 시트 아티팩트 하나 · 언어 바꾸기
3. acora-help.md · README (완성 상태로, 영어 화면 언급) · 릴리스 v0.4.0 (Acora-Setup.exe 같이 올림)

---

## 물구멍 점검 (계획 단계)

| 항목 | 점검 | 판정 |
|---|---|---|
| 1-2 조각 상한 | (12-07 2차) '묶음이면 건너뜀' 갈림 = 이 경우에만 + 없는 문제 → 상한 자체를 없앰 · 비교·숫자 최대 오류도 거둠 → Grid 줄바꿈 (사례 78) | 고침 |
| 2-1 옛 when | 두 모양을 끌고 가는가 → cleanWhen 한 곳에서 바꿔 읽음, 저장은 새 모양만 | 구조에 맞음 |
| 2-1 whenText 화면 사본 | ProjectPage 자체 whenText = 원본 둘 → shared 하나로 | 고침 포함 |
| 2-2 anchors | (12-07 2차) 원본 둘: runs와 같은 사실 → runs[].rule에서 찾음 (사례 79) | 고침 |
| 2-3 실행 기록 | 시작 = Automation(runs), 끝 = plan 기록(ended), 사실마다 한 곳. (12-07 2차) API의 lastRun = runs[0] 사본 → 없앰, 읽는 곳이 runs[0] (사례 79) | 고침 |
| 2-4 놓침 알림 | 새 알림 길 → 있는 autoState 한 줄 | 구조에 맞음 |
| 2-4 놓침 글 | (12-07 3차) 툴팁에 missed 갈래 + 알림 본문만 missed 별도 = 이 경우에만·원본 둘 → 이유별 글 표 하나(FAILED_TIP)를 툴팁·알림이 읽음 (사례 84) | 고침 |
| 2-1·2-3 옛 저장 모양 | (12-07 3차) when은 읽을 때, lastRun은 시작 때 = 같은 종류 두 방식 → 둘 다 읽을 때 한 곳 (사례 85) | 고침 |
| 3-1·3-6 Codex null | (12-07 3차) 오류 시점(부를 때)과 null 시점(use) 어긋남 → 부모가 도우미 만들 때 넘김 | 고침 |
| 3-3 시험 줄 | (12-07 3차) 본문 '선언 때 대조 안 함'과 시험 '틀린 서버 오류'가 어긋남 → 시험을 본문에 맞춤 | 고침 |
| 3-5 다리 | 새 통로 → 있는 Acora.data postMessage op 하나 · 허용은 있는 PATCH | 구조에 맞음 |
| 3-3 server 이름 바꾸기 | 이름 추정 매칭인가 → inventory의 server 칸에서 읽음 | 구조에 맞음 |
| 3-3 도구 이름 대조 | (12-07 2차) 안 시킨 기능 + Claude와 다름 + 낡을 수 있는 목록 → 대조 없음 (사례 80) | 고침 |
| 4-0·4-5 시험 | (12-07 2차) 시험용 환경변수(사례 70과 같음) · 코드 grep 열쇠 확인(추정) → settings.json · 콘솔 오류 0건 (사례 81) | 고침 |
| 3-2 mcp_call | 비공개 기대 냄새: Claude Code 제어 요청, Agent SDK 공개 문서 확인 안 함 | 3-0 게이트 · limit |
| 4-1 ko 사전 = 지금 글자 | 시험을 피하는 층인가 → 기존 시험이 옮김의 증거가 됨, en 빠짐은 i18n_ui가 잡음 | 구조에 맞음 |
| 4-4 acora-help 라벨 | 안내 글에 라벨을 다시 적으면 원본 둘 → `{{t:열쇠}}` | 구조에 맞음 |
| 4-4 답 언어 줄 | 말로 막기인가 → 지침 언어 ≠ 사용자 언어가 바탕 사실이라 지침에 적는 것이 맞는 자리, 게이트로 확인 | 구조에 맞음 |

---

## 위험 · 한계

- risk 3: mcp_call이 엔진 판 올림에서 바뀌면 28이 멈춤 → 페이지에 null (Claude와 같은 설계라 페이지가 죽지 않음). 3-0 fixtures가 바뀜을 시험으로 드러냄
- risk 3: 커넥터 도구가 쓰기 도구여도 선언·허용되면 부름 (Claude와 같음). 허용 띠에 도구 이름이 그대로 보임
- risk 4: 지침 영어화로 한국어 말투·도구 쓰임이 바뀔 수 있음 → 4-4 게이트
- limit: ```ui 묶음·조각 오류가 AI에게 안 감 (화면에만). 이번 범위 밖
- limit: 27 규모는 한글 줄 수 기준 추정. 서버 글 중 화면에 보이는 것의 비율은 착수 때 셈
- limit: 3-0 전에는 can_use_tool이 오는지, 로컬 MCP도 되는지 모름
- limit: watchTool 캐시를 메모리에만 둘지 저장할지 = Claude 쪽 동작 확인 안 함. 이번은 부모 화면 메모리(보기를 닫으면 사라짐)
