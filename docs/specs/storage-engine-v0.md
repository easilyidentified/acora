# 저장 구조 + 엔진 연결층 v0 (설계, 2026-11-30)

상태: 설계 초안. 착수 전 사용자 확인. 근거: 11-29~30 대화 (확장성 검토, Orca 조사 `scratchpad/orca-research`)

## 0. 결론

- 저장할 것을 세 종류로 나눔: 사용자 자산(보이는 폴더) · 앱 내부 상태(숨은 폴더) · 엔진 상태(엔진별)
- agent = 보이는 폴더 하나 = 공유·서버 실행·내보내기의 단위 (설치 앱의 `app.json` 묶음과 같은 원리)
- 엔진 연결층은 Orca 구조를 그대로 씀: 공통 약속 + 엔진별 번역기 (Claude = stream-json, Codex = app-server, 그 밖 = ACP)
- 설정·지침·도구의 주인은 Acora. 엔진 자체 설정 파일(`CLAUDE.md`, `~/.codex` 등)은 쓰지 않고, 대화를 열 때 넣어 줌
- 기존 데이터는 옮기지 않음 (사용자 결정 11-30: agent·대화·Automation·아티팩트 삭제 가능). 옛 폴더는 `data.old`로 이름만 바꿔 두고 새로 시작

## 1. 원칙

1. 하나의 원본: 지침·workflow·도구 설정은 Acora에 한 벌. 엔진마다 다른 사본을 두지 않음
2. 엔진과 무관: 저장 형식에 엔진 이름이 들어가지 않음 (엔진 상태만 예외, 따로 둠)
3. 사람이 읽는 자산: 사용자 자산은 이름 폴더 + JSON·Markdown. 번호 이름 폴더 금지
4. 자주 바뀌는 것은 숨은 폴더: 대화·메시지·승인 기록처럼 계속 쓰는 것은 동기화 폴더(OneDrive)에 두지 않음
5. 한 파일에 몰지 않음: 대화마다 파일 하나. 바꿀 때 그 파일만 씀 (임시 파일에 쓰고 바꿔치기)
6. 데이터 버전: 모든 묶음에 `schema` 번호. 버전 올림 때 옮기는 절차 한 곳

## 2. 폴더

### 2-1. 사용자 자산 `문서\Acora\` (`ACORA_HOME`)

```
문서\Acora\
  agents\
    <agent 이름>\
      agent.json          { schema, id, name, role, engine?, model?, effort?, permissionMode?, createdAt }
      지침.md              agent 지침 원본 (Acora가 대화마다 넣어 줌)
      memory\             agent 메모리 (Markdown)
      automations\       (v19 B2 전 이름 = workflows. 시작 때 옮김, 버전 agent 3 · state 4)
        <이름>.json        workflow 하나 = 파일 하나. 시작점에 when이 있으면 Automation (켜짐·마지막 실행은 앱 내부 상태)
      artifacts\
        <이름>\           index.html · data.json · meta.json
      files\              agent 작업 폴더 (엔진의 작업 위치 cwd). 만든 보고서·엑셀이 여기 남음
  automations\            agent에 속하지 않은 Automation workflow (v19 B2 전 이름 = workflows)
  artifacts\              agent에 속하지 않은 아티팩트 = 기본 비서가 저장한 것 (v19 B2, 짜임은 agent 폴더 안과 같음)
```

- id는 `agent.json` 안에 고정. 폴더 이름은 표시 이름 (이름을 바꾸면 폴더도 바꿈, 대화는 id로 참조)
- 폴더 이름 규칙: Windows 금지 문자 제거, 같은 이름이면 ` (2)` 붙임
- agent 내보내기·Community 공유 = 이 폴더를 묶은 것 (files·memory 포함 여부는 내보낼 때 고름)
- 서버 실행(유료, 나중) = 이 폴더 하나를 올림

### 2-2. 앱 내부 상태 `%APPDATA%\Acora\` (`ACORA_DATA_DIR`, 지금과 같은 위치)

```
%APPDATA%\Acora\
  state.json              { schema, people, 앱 기본값(engine·model·effort), 앱 AI 설정 } — 작은 것만
  convs\
    <agent id>\
      index.json          대화 목록 (제목·고정·마지막 시각·엔진)
      <conv id>.jsonl     메시지 (한 줄 = 한 메시지, 끝에 덧붙임)
  automations.json        Automation 켜짐·다음 시각·마지막 실행 (workflow 파일 경로로 참조)
  approvals.jsonl         승인 기록
  capabilities\           플러그인 = Acora 주인 (3절)
    mcp.json              외부 도구(MCP) 목록 — 모든 엔진에 같은 것
    rules.json · hooks.json · plugins.json   권한 모드·허용·금지 · 규칙 훅 · 받은 플러그인 (3-2)
    skills\<이름>\SKILL.md · plugins\<이름>\
  apps\ app_storage\ app_grants.json   설치 앱 (지금 구조 유지)
  engines\
    claude\sessions.json  대화 id → Claude 세션 id
    codex\sessions.json   대화 id → Codex thread id
  media\                  첨부 이미지
  cache\
```

### 2-3. 지우는 것

`store.json`, `agent_work`, `dashboards`, `workspace_sessions.json`, 지운 기능의 데이터(`blocks`·`workflows`·`workflow_run`·`workflow_state.json`·`block_runlog.json`·`pins`·`canvases`). 새 구조 첫 실행 때 옛 폴더를 `data.old`로 이름만 바꿈 (사용자가 나중에 지움). `wfTabs`는 Workflows 화면이 쓰는 중이라 남김 (2-4)

### 2-4. P1에서 실제로 만든 것 (11-30, 설계와 다른 점)

- 코드: `server/store/` (paths · repo · migrations). 바깥 약속(`loadDomainStore`·`mutateDomain`)과 API 모양은 그대로, 밑의 저장만 바꿈 → 기존 시험이 회귀 그물
- 메모리 = `memory\` 폴더 (v18: 목차 `MEMORY.md` + 주제 파일, Claude Code auto memory 방식. 엔진이 씀, 폴더 = `autoMemoryDirectory`). 사용자가 올린 자료 = `files\자료\` (Claude `--add-dir`). 작업 폴더 = `files\` (agent.folder를 고르면 그 폴더)
- 기본 비서(agent 없음) 작업 폴더 = `문서\Acora\files\`
- 지운 agent = `문서\Acora\.deleted\<이름> <시각>\`로 옮김 (작업 파일 보존, 앱이 지우지 않음). 아티팩트를 지우면 그 폴더는 지움 (전과 같음)
- workflow 파일 = `{schema, id, title, plan}` (id = Automation id). `automations.json` = `{schema, items:[{id, owner, agentId, convId, enabled, nextAt, runs, createdAt, updatedAt, workflow:'agents/<이름>/workflows/<이름>.json'}]}`. 읽을 때 id로 이음. workflow 파일이 없으면 기록은 지우지 않고 남김 (plan 없음 = 실행 안 됨, 파일을 되살리면 이어짐). v16: 두 파일 schema 2 (workflow 시작점 when = {rules:[…]} · runs = 최근 7일 실행 줄, 옛 lastRun·규칙 하나는 시작 때 server/store/migrations.mjs가 옮김)
- 대화 목록 `index.json` = 대화 기록 전체(계획 plans·실행 run 포함). 글 `.jsonl` 한 줄 = `{schema, …글}`, 고침·지움(`{id,_deleted}`)도 덧붙임 → 읽을 때 id마다 마지막 기록. approvals·proposals도 같은 방식
- `state.json` = 도메인에서 묶음(agents·convs·messages·dashboards·automations·approvals·proposals)을 뺀 나머지 전부 (people · wfSaved · wfTabs …). `wfTabs`는 Workflows 화면이 아직 쓰므로 남김
- `settings.json`(권한 모드·생성형 UI)은 그대로 (state.json으로 합치지 않음). Community에서 받은 workflow는 지금처럼 `데이터 폴더\workflows\<id>\<버전>\` (팩 형식이 달라 사용자 자산 workflows와 섞지 않음, 나중)
- `.old`로 옮기기 = `store.json`이 있고 `state.json`이 없을 때 한 번. agent_work · dashboards · workspace_sessions.json · workflow_state.json · block_runlog.json, store.json은 맨 끝 (중간에 실패하면 다음 시작 때 이어 감). avatars·media·설치 앱·settings.json·바탕화면 앱 파일은 그대로
- 이름 폴더가 다른 프로그램에 잡혀 이름을 못 바꾸면 옛 이름으로 두고 다음 시작 때 맞춤. 사용자가 폴더 이름을 바꿔도 id로 찾아 이어 쓰고 표시 이름으로 다시 맞춤. 앱이 켜진 동안 사라진 폴더는 새로 만들지 않음
- HOME = 처음 정한 곳을 `state.json` `home`에 적고 다음부터 그것 (실행 방식마다 문서 폴더를 다르게 알아도 같은 곳). 바탕화면 앱은 첫 위치만 `ACORA_HOME_DEFAULT`로 넘김, `ACORA_HOME`은 덮어쓰기
- 쓰기 = 계획 → 실행 → 성공해야 이름 자리·쓴 내용 기억 확정. 실패하면 디스크를 다시 읽어 저장소 기억과 서버 메모리를 맞춤. 같은 id 중복은 읽을 때 더 최근 것 하나로 (agent 폴더 사본은 .deleted로). 앞 점 제목은 점을 뗌
- AI 거부 규칙: 데이터 폴더 전체 + `agent.json`·`지침.md`·`workflows` (설정 바꾸기는 제안 → 사람 [적용])
- limit: 앱이 켜진 동안 `지침.md`를 손으로 고치면 다음 시작 때 반영 (대화마다 다시 읽기는 P2). 매 변경마다 도메인 전체를 직렬화해 비교하고, 글이 늘 때마다 그 묶음의 `index.json`(conv.updatedAt)을 다시 씀 (글 수만 개면 느려질 수 있음, 추정 — 대화 기록을 목록·본문으로 나누는 것은 나중)

## 3. 플러그인·지침·도구 = Acora가 주인, 엔진마다 넣어 줌

| 무엇 | 원본 | 엔진에 넣는 방법 |
|---|---|---|
| 지침 | `지침.md` | 대화를 열 때 시스템 지시로 (Claude `--append-system-prompt`, 그 밖 엔진은 그 엔진의 시스템 지시 칸) |
| 메모리 (v18) | `memory\` | 엔진 자체 메모리에 맡김 (Claude = `--settings autoMemoryDirectory`, 엔진 약속 `capabilities().memory`. 없는 엔진 = agent 메모리 없음) |
| 앱 도구 (workflow_draft·automation_*·workflow_resume …) | Acora 내장 MCP | 대화를 열 때 MCP로 연결 |
| 외부 도구 (Notion·Slack …) | `capabilities\mcp.json` | 같은 목록을 엔진별 MCP 설정 형식으로 바꿔 대화마다 넣음 |
| 스킬 | `capabilities\skills\` | 엔진이 스킬을 지원하면 그 경로·옵션으로, 아니면 필요할 때 설명서를 대화에 붙임 |
| 질문 카드·할 일 목록 | (지금 Claude 고유 기능) | Acora 앱 도구로 옮김 (`ask_user`·`todo_set`) → 모든 엔진이 같은 도구를 부름 |
| 권한 모드 3단 · 허용·금지 목록 · 훅 | `capabilities\rules.json` · `hooks.json` | 3-1 (원본 하나, 적용 두 겹) |

- 엔진 자체 설정 파일(사용자 전역 `~/.claude`·`~/.codex`·`CLAUDE.md`)은 쓰지 않음 (Orca 원칙 "belong to the agent"). Acora 설정은 대화마다 인자·환경변수·임시 설정 파일로만 넣음 (Claude `--settings <임시 파일>` 등, 엔진별 확인)
- `claude plugin …` 화면은 없앰. 받은 플러그인은 그 안의 MCP·스킬·훅만 꺼내 `capabilities`에 넣음

### 3-1. 권한·훅 = 원본 하나, 적용 두 겹 (11-30)

- 원본: `capabilities\rules.json` (권한 모드 3단 + 허용·금지 목록) · `capabilities\hooks.json` (자동 동작). 모든 엔진에 같은 것
- 판단 = 정해진 규칙대로 코드가 결정 (AI 아님). 사용자 승인 카드는 지금처럼 권한 모드가 묻게 정한 경우만

| 겹 | 무엇 | 적용 | 왜 |
|---|---|---|---|
| 1. 정해진 규칙 | 권한 모드, 허용·금지 목록 (폴더 밖 수정 금지, 특정 명령 금지 등) | 대화를 열 때 엔진 자체 권한 설정 형식으로 번역해 넣음 → 엔진이 스스로 지킴 | 빠름. Acora가 바빠도 지켜짐. 엔진 샌드박스 유지 |
| 2. 그때그때 판단 | 승인 카드, 스크립트 훅 | 엔진이 Acora에 신호를 보낼 때만 실행: 묻는 통로(Claude `--permission-prompt-tool stdio`, Codex 승인 요청)가 있으면 그것, 없으면 엔진 훅 기능에 'Acora에 알리는 작은 훅' 하나를 넣음 (Orca의 agent-hooks endpoint 방식) | 필요한 순간에만 Acora가 끼어듦 |

- 훅 실행 시점: 대화 시작 · 도구 실행 전(막을 수 있음) · 도구 실행 뒤 · 답 끝 · 대화 끝
- 엔진이 1겹으로 표현 못 하는 규칙은 2겹으로 넘김 → 결과는 모든 엔진에서 같고, 느려지는 곳만 다름. 번역기마다 '1겹 가능 / 2겹으로' 표를 둠
- 엔진 후보 조건: (규칙 번역 가능) 또는 (묻는 통로·훅으로 Acora에 신호 가능). 둘 다 안 되면 후보에서 뺌
- limit: Claude Code·Codex가 자체 설정으로 받는 규칙 종류, Codex 승인 요청 범위는 미확인 → 빌드 2단계 착수 전 표로 확인

### 3-2. P2에서 실제로 만든 것 (11-30, 설계와 다른 점)

- 코드: `server/capabilities.mjs` (원본 읽기·검사·Claude 번역·훅 끝점) · `server/plugins.mjs` (Plugins 화면 서버). 위치 = `store/paths.mjs capsDir`, schema = `migrations.mjs` (rules·mcp·hooks·plugins)
- 폴더: 설계의 mcp.json·skills 외에 `rules.json` · `hooks.json` · `plugins.json`(받은 플러그인 목록·켜짐) · `plugins\<이름>\`(받은 파일, MCP 서버가 `${CLAUDE_PLUGIN_ROOT}`로 가리킴). 엔진에 넘길 때 만드는 것은 `DATA\run\` (긴 `--settings` 파일, 켜진 스킬 묶음)
- rules.json = `{mode, allow, ask, deny}` (리뷰 뒤: 사용자 몫만, 아래 '리뷰 반영'). 권한 모드 앱 기본값도 여기 (옛 `settings.json` permissionMode는 처음 한 번 옮김). 경로 표시 `{DATA}`·`{HOME}` (넣을 때 `//c/…`). 처음 규칙 = 옛 코드 목록 그대로 → 동작 같음 (시험 `caps_engine` K1 골든). 깨진 파일 = 처음 규칙
- Claude에 넣기 = 대화 세션마다 하나 `caps.claude()`: `--settings`(permissions + 훅) · `--mcp-config`(앱 도구 + 켜진 mcp.json, 한 JSON) · `--add-dir DATA\run\skills`. `--allowedTools`·`--disallowedTools`는 같은 원본으로 이행기 동안 유지 (진짜 claude로 `--settings` 동작 확인 = P3 시험 1·2 뒤 뺌). `--settings`는 세션 인자에 한 번만
- 스킬 전달 = `--add-dir` 폴더의 `.claude/skills` (P0 4절 두 길 중). 이유: 이름에 플러그인 이름이 안 붙음 · 읽기 허용이 스킬 사본에만 (capabilities 폴더 자체는 안 엶, mcp.json 비밀값 보호) · 지금도 쓰는 인자. 켜진 스킬만 모아 복사 (끄면 빠짐), 바뀐 때만 다시
- MCP 이름: 사용자 이름 그대로 (규칙 `mcp__<이름>__…`이 읽기 쉬움), `acora`만 못 씀. Codex 번역기(P5)에서는 엔진 쪽에서 `acora_` 접두어 (P0 5절 risk)
- 훅 = 1안 구현: hooks.json에 항목이 있을 때만 `--settings` hooks에 http 훅 하나 → `/hook/claude` (출입증 머리, `allowedEnvVars`). 끝점은 규칙대로 판정만 (스크립트 실행 없음). 지금 시점 = PreToolUse만 (막을 수 있는 것). `allowedHttpHookUrls`는 넣지 않음 (사용자 개인 http 훅을 막을 수 있어서). 시점 늘리기·화면은 나중
- 질문 카드·할 일 = 앱 도구 `ask_user`·`todo_set` (설명 원본 `shared/terms.mjs`). 같은 승인 기록·같은 계획 bar. 답 길 하나 = 승인 기록의 `settle` (Claude 요청이면 control_response, 앱 도구면 그 결과). 내장 AskUserQuestion·TodoWrite는 이행기 동안 받음 → P3에서 허용 목록·처리에서 뺌
- 지침: 세션을 열 때마다 `지침.md`를 읽음 (P1 limit 해소). 다르면 도메인도 맞춰 화면·저장이 같은 글
- 플러그인: Claude 플러그인 형식에서 MCP(plugin.json mcpServers·`.mcp.json`)·스킬만 꺼냄. 훅은 명령 실행형이라 규칙 훅으로 못 바꿈 → 옮기지 않고 개수만 표시 (명령·하위 agent도). 출처 = GitHub(커밋 고정)·https zip·내 폴더, 마켓이면 목록 (같은 저장소 폴더·다른 GitHub 저장소). https만, 실행 없음
- claude.ai 커넥터 줄: Claude 전용 명령에 기대지 않아(웹 설정 열기만) 남김
- 리뷰 반영 (11-30 밤)
    - 앱 자체 규칙(옛 DENY·AUTO_TOOLS)은 코드 `BASE_RULES`에만, rules.json은 사용자 몫 + 모드 → 세션 때 합침. 파일을 비우거나 깨져도 앱 규칙 유지 (설계 '처음 규칙을 파일에 넣음'에서 바꿈: AI가 승인된 명령으로 파일을 고쳐도 기본 금지가 빠지지 않게)
    - 스킬 묶음 = `run\skills\<판>` (해시). 도는 대화가 쓰는 옛 판은 남기고 안 쓰는 판만 지움. `--mcp-config`도 길면 파일
    - 플러그인: 출처 판정 `sourceKind` 한 곳, 마켓 안 다른 저장소는 GitHub만·미리 보기 때 받음, 플러그인 MCP는 `${…}` 남음·사설·http 거부, 명령(stdio) 서버는 꺼진 채로 (서버마다 켬)
    - 질문 카드: 답은 한 번만 (같은 카드 두 번 = 409), 중단·턴 끝에 남은 ask_user 카드는 만료
    - 훅 끝점은 닫힌 쪽 (hooks.json 깨짐·오류 = deny). 서버 무응답 = Claude 비차단 → 꼭 막을 것은 rules.json deny
    - `--strict-mcp-config` 안 넘김 (개인 MCP·claude.ai 커넥터 유지, 11-24 결정)
- P3 진짜 시험 결과 (11-30, Claude Code 2.1.332, 임시 폴더, 번역기 인자 그대로. 1~3은 haiku, 5는 기본 모델. 원자료 scratchpad `p3/real_*.json`)

| # | 확인 | 결과 | 근거 |
|---|---|---|---|
| 1 | `--settings` `permissions.deny`만으로 DATA 쓰기 막힘 = 옛 인자(`--disallowedTools` 같이)와 같은 결과 | 통과 | acceptEdits에서 `Write(DATA\probe-1.txt)` → 두 판 모두 도구 결과 `File is in a directory that is denied by your permission settings.`, 승인 요청 0, 파일 없음 |
| 1b | `--settings` `permissions.allow`만으로 앱 도구 자동 허용 (`--allowedTools` 없이) | 통과 | manual에서 `mcp__acora__app_help` 승인 요청 없이 실행·결과 받음 |
| 2 | auto 모드에서 `permissions.ask` 규칙 → 승인 요청 (`can_use_tool`) | 통과 | rules.json ask `Bash(echo acora-ask*)` → `echo acora-ask-probe`가 `permission_request`(Bash)로 옴, 거절 → 도구 결과 '시험: 거절' |
| 3 | `--settings` 안 http 훅이 실제로 돌고 deny가 도구를 막음 | 통과 | hooks.json `PreToolUse` Bash `*acora-hook*` deny → 끝점 1번 불림(`PreToolUse`·`Bash`, 출입증 머리 맞음), 도구 결과 `PreToolUse:Bash hook error: P3 훅 시험: 막음`, 승인 요청 0 |
| 4 | control `initialize` 응답 `models[]` | 통과 | 14개: default · opus(Opus 5.5) · fable(Fable 5.2) · sonnet(Sonnet 5.5) · haiku(Haiku 5.5) · claude-fable-5-1 · claude-haiku-4-5-20251001(생각 깊이 없음) · claude-sonnet-5 · claude-opus-5 · claude-fable-5 · claude-opus-4-8 · 4-7 · 4-6 · claude-sonnet-4-6. 칸 = value·displayName·description·supportsEffort·supportedEffortLevels |
| 5 | 시키면 AI가 `ask_user`·`todo_set`을 씀 (내장 있음 / 끔) | 통과 | 내장 있음 2번: 2/2 `todo_set`→`ask_user`→`todo_set`…, 내장 `AskUserQuestion`·`TodoWrite` 0번 · 내장을 `--settings` deny로 끔 1번: 그대로 `todo_set`·`ask_user` |
| 평가 | workflow_eval `--n 3` · 중단→재개(workflow_resume) · 쉰 뒤 이어 가기(`--resume`) | 통과 | workflow 3/3 workflow_draft · 2단계 중단 → 독립 질문 → '재개해' → workflow_resume 1번, a·b·c 끝(15초) · 세션이 쉬어 끝난 뒤 같은 sid로 이어 가 앞 말 기억('보라고래') |

- 결정 (시험 뒤)
    - 이행기 `--allowedTools`·`--disallowedTools` 뺌 (1·1b): 규칙은 `--settings` 하나
    - Claude 내장 `AskUserQuestion`·`TodoWrite`를 앱 도구가 있는 세션에서 끔 (5): 번역기 `REPLACED_BUILTINS` → `--settings` deny. 번역기의 질문·할 일 이벤트 매핑도 뺌 (공통 이벤트 `question`·`todo`는 내장을 쓰는 엔진용으로 남김)
- limit: 5는 한 문장·3번뿐 (표본 작음, 추정: 지시문이 '이 둘을 쓴다'고 해서). `--add-dir` 스킬 headless 읽기, 사용자 MCP `--mcp-config` 합치기는 아직 진짜 claude로 확인 안 함. Acora가 꺼져 있으면 http 훅은 비차단 (꼭 막을 것은 rules.json deny)

## 4. 엔진 연결층 (Orca 구조)

### 4-1. 공통 약속 (`server/engines/engine.mjs`)

```
start({ convId, cwd, system, mcp, skills, model, effort, mode, resume? }) → 세션
세션.send(글 | 단계)          세션.interrupt()          세션.close()
세션.on(event)  event = session_start | text | tool_use | tool_result | todo | question | permission_request | turn_end | error | usage
start 때 rules → 엔진 자체 설정으로 번역 (1겹)
세션.on('ask') ← 엔진이 신호를 보낼 때만: 규칙·훅으로 즉시 허락·거절, 권한 모드가 정한 경우만 승인 카드 (2겹)
capabilities() → { rules: 1겹 가능 목록, ask: 신호 통로 있음/없음, mcp, skills }
models() → [{ id, label, efforts }]    (엔진이 알려 주는 목록, 고정 목록 아님)
login() · status() → 설치·로그인 상태
```

### 4-2. 번역기

| 엔진 | 연결 방식 | 상태 |
|---|---|---|
| Claude Code | stream-json (지금 `claude.mjs`를 옮김) | 1단계 |
| Codex CLI | `codex app-server` (JSON-RPC) | 2단계 |
| 그 밖 (OpenCode·Gemini …) | ACP + 엔진별 작은 차이 파일 | 나중 |

### 4-3. 고르는 순서

대화 → agent(`agent.json`의 engine·model) → 앱 기본값(`state.json`). 공통 AI(제목·Workflows 도우미)는 `state.json`의 앱 AI 설정만 봄

- 엔진은 대화를 시작할 때 정하고 그 대화 안에서는 고정 (대화 기록 형식이 엔진마다 다름)
- 바꾸고 싶으면 Hand Off: 새 대화 + 앞 대화 요약을 넘김
- workflow 실행·Automation: 그 대화의 엔진으로 돎. workflow 단계별 엔진 지정은 나중

### 4-4. Orca에서 그대로 가져오는 것

- 모델 목록은 엔진에서 받아 옴, 대화 시작 전에만 바꿈
- 엔진별 사용량 (한도 %·초기화 시각, 80% 경고)
- 상태 4종: 작업 중 / 나를 기다림(주황) / 끝남(초록) / 실패(빨강) — 대화 목록·workflow 노드·Automation 목록 공통
- 알림 2단계: 나를 기다릴 때만 OS 알림

### 4-5. 가져오지 않는 것

터미널 화면·worktree·diff/PR 흐름 · 권한 확인 생략 기본값 · 엔진 40개 나열 · 전체 계정 일괄 전환 · 주 에이전트가 다른 엔진을 띄우는 협업

### 4-6. P3에서 실제로 만든 것 (11-30, 설계와 다른 점)

- 코드: `server/engines/engine.mjs` (약속·이벤트 이름·MODES·등록·`pickEngine`) · `index.mjs` (등록·`setupEngines`·`GET /api/engines`) · `tools.mjs` (공통 도구 이름 = Claude Code 도구 이름, 승인 경고·무엇) · `mcp.mjs` (앱 도구 MCP 처리기) · `claude/` (args·session·info·complete·bin·index)
- 옮긴 것: `server/agents/claude.mjs` → `claude/bin`·`args`·`session` + `tools.mjs`·`mcp.mjs` (지움) · `server/claudeinfo.mjs` → `claude/info` (지움) · `server/ai/llm.mjs` 본문 → `claude/complete` (llm.mjs는 앞단) · `capabilities.mjs`의 `claude()`·`claudeSettings`·`claudeHooks`·`expandRule`·`hookAnswer`·훅 끝점 → `claude/args`·`claude/index` · workspace `onMsg`(stream-json 읽기) → `claude/session translate` + workspace `onEvent`(공통 이벤트)
- 약속에 더한 것 (4-1 밑그림에서): 이벤트 `turn_start`(내 턴 시작, 턴 맞추기)·`message_start`(부분 답 비움)·`request_cancel`(엔진이 요청을 거둠)·`exit` · `turn_end.foreign`(남의 턴) · 세션 `respond`·`setModel`·`setEffort`·`setMode`(바로 반영 여부를 돌려줌)·`state`(이어 가기, Acora는 그대로 저장)
- capabilities는 엔진 중립 묶음 `forSession({readOnly, convId})` = `{rules(경로 표시 그대로), hooks, hookToken, mcp, skills(배치), argFile, dataDir, home}` → 번역기가 엔진 형식으로. 스킬 묶음 배치(`.claude/skills`)는 번역기가 정함 (판 해시에 배치 포함). 훅 판정 입력도 중립 `{event, tool, input}`
- 엔진 고르기: `conv.engine`을 만들 때 적음 (newConv·아티팩트 대화. agent.engine → 앱 기본값 `d.engine` = state.json → claude). 옛 대화 = claude. 세션 상태 `engines\<id>\sessions.json`
- `models()`: `initialize` `models[]` → `{id, label, desc, efforts}`, 받은 목록은 `engines\claude\models.json`에 남겨 claude를 못 띄우면 그것 (없으면 [])
- 공통 AI: `callModel` = `getEngine(APP_AI_ENGINE).complete` (앱 AI 설정은 P4). 쓰지 않던 `prewarm` 내보내기는 지움 (미리 켜 두기 자체는 complete 안에 그대로)
- 동작 차이 (의도): 이행기 플래그 뺌 · Claude 내장 질문·할 일 끔 (3-2 시험 결과) · 같은 assistant 글 안 도구 여러 개 = 도구마다 화면 알림 한 번 (전: 글마다 한 번, 끝 상태 같음) · 세션 인자 `--add-dir`(대시보드·agent 자료)이 `--model`·`--effort` 앞으로 (CLI에 같은 뜻)
- 리뷰 반영 (11-30)
    - 엔진 고르기: 설치 안 된 엔진은 건너뜀 (대화를 만들 때). 대화에 고정된 엔진이 설치 안 됨 = 보낼 때 한 줄 오류 '이 대화의 엔진(…)이 설치되어 있지 않아요' · 모르는 엔진 = 다른 엔진으로 바꾸지 않고 오류 (UNKNOWN_ENGINE, 서버 로그)
    - 세션 표 `engines\<id>\sessions.json`은 엔진마다 처음 쓸 때 읽음 (나중에 등록한 엔진도) · 상태가 바뀔 때만 씀 (이어 간 세션의 init마다 쓰지 않음, 번역기는 state를 새 객체로 바꿔 session_start)
    - 닫힌 쪽: Claude 번역기는 caps 없이 start하면 오류 (규칙 없이 안 띄움)
    - 답·제안·질문도 공통 모양: 답 `{behavior, answers?, remember?, message?}` → 번역기가 엔진 형식 (Claude `updatedInput`·`updatedPermissions`) · 승인 제안 `suggestion {label, opaque}` (Acora는 label만 보이고 opaque를 그대로 돌려줌) · 질문 `question {questions[]}` = ask_user와 같은 모양 · 앱 도구 이름 `appTool`·`appToolName` (tools.mjs)
    - Claude 번역기가 `tool_result`(tool_use id 짝)·`error`(못 띄움)도 냄. `usage`·`tool_result`는 workspace가 아직 안 씀 (사용량 표시 P4·P5)
    - Automation 전용 대화 지시문에 '질문하지 말고 가장 무난한 가정으로 진행' (내장 질문을 끈 뒤 옛 거절 안내를 대신)
    - 이름은 그대로 두고 주석만: 권한 모드 값 'claude'(= 엔진 기본) · 계획 표시 `by:'claude'`(= AI가 세움) · `/api/claude/info` → P4 화면 때 바꿈
- 시험: `engine_contract` 13 (가짜 엔진 번역기로 workspace 끝까지 + 설치 안 됨·모르는 엔진·나중 등록) · `engine_claude` 6 (P3 전 인자 골든·공통 답 변환·닫힌 쪽 `tests/fixtures/claude-args-golden.json`, 이벤트 번역, 가짜 claude 세션, models 캐시) · `caps_api` A10

### 4-7. P4에서 만든 것 (11-30)

- 저장: agent 기본값 `agent.ai {engine, model?, effort?}` (agent.json) · 앱 기본값 `ai` · 앱 AI `appAi {engine, model?}` (state.json). 옛 `agent.engine`·`d.engine` 칸은 쓰지 않음 (옛 데이터는 data.old로 옮겨 옮기기 장치 없음)
- 고르는 순서 `aiOpts(engine, conv, agent.ai, d.ai)`: 대화 → agent → 앱 → 엔진 기본. 기본값은 그 엔진 것일 때만 (다른 엔진의 모델 이름을 넘기지 않음). 엔진 = 만들 때 agent → 앱 → claude, 첫 말 전에만 바꿈 (`409 ENGINE_LOCKED`), 바꾸면 모델·깊이 비움
- API: `PUT /api/convs/:id/opts {engine?, model?, effort?}` · `PUT /api/agents/:id/ai` · `GET/PUT /api/settings/ai` (사람만, SSE `SETTINGS_UPDATED {ai, appAi}`) · `GET /api/engines/<id>/info` (공통 `info()`, 옛 `/api/claude/info` 지움) · 대화 보기에 `conv.aiBase`(고르지 않았을 때 쓰는 값)
- 공통 AI: `callModel` = 앱 AI 설정의 엔진 (설치 안 됐으면 기본) · 모델 = 고른 것 또는 엔진 `fastModel` (부르는 쪽의 'haiku' 고정 지움)
- 바뀌면: 쉬는 세션은 끝내고 다음 말부터 새 값, 일하는 세션은 이 턴 뒤 (기존 `arm`)
- 화면: 입력칸 모델 메뉴 = [엔진 (설치 둘 이상 · 첫 말 전)] + '엔진 이름 · 모델' + 기본 따르기 · agent 프로필 'Mode·모델' 탭 · 설정 '기본 모델'·'앱 AI' (`AiPick.jsx`, 목록 = `GET /api/engines`, `engines.js` 한 곳)
- 남긴 것: 권한 모드 값 'claude'(= 엔진 기본)는 이름 그대로 (rules.json에 저장된 값) · 사용량 표시는 엔진 info의 usage 그대로 (Codex는 P5)
- 시험: `engine_contract` E12 (저장·순서·aiBase·잠금·공통 AI) · `perm_api` P22 (가짜 claude: 엔진 목록·앱 기본값 → `--model`·`--effort`) · `composer_ui` K8 · `agent_ui` 프로필 기본모델

## 5. Orca 개념 ↔ Acora

| Orca | Acora |
|---|---|
| 프로젝트(저장소) | agent 폴더 |
| worktree (작업마다 파일 격리) | 대화 (파일 격리 없음, agent 폴더 공유) |
| 에이전트 세션 (터미널 또는 구조화 채팅) | 대화 = 엔진 세션 하나 (Acora 화면, 구조화 채팅만) |
| Settings → Integrations → MCP | `capabilities\mcp.json` |
| 에이전트별 스킬 경로 번역 | 번역기 안 스킬 전달 |
| 상태 감지 hook + 터미널 제목 | 구조화 이벤트만 (터미널 없음) |
| 계정 칩 | 엔진별 로그인 상태 (계정 여러 개는 나중) |

## 6. 빌드 계획 (11-30)

순서: P0 확인 → P1 저장 구조 → (P2 ∥ P6) → P3 → (P4 ∥ P5). 각 단계는 시험 통과 + 커밋 + 앱 재시작으로 닫음. 추정 합계 4~5주

| 단계 | 할 일 | 끝났다는 기준 | 규모 (추정) |
|---|---|---|---|
| P0 확인 | Claude Code: 대화별 설정 파일(`--settings`)로 받는 규칙 종류, 훅으로 Acora에 신호 보내기 · Codex app-server: MCP 넣기, 승인 요청 범위, 샌드박스, 모델 목록, 대화 이어 가기, 스킬 (Orca 코드 `src/main/codex/app-server/*`·`src/main/claude/*` 참고) | 엔진별 '1겹 가능 / 2겹으로 / 안 됨' 표. Codex가 후보 조건(3-1)을 못 넘으면 두 번째 엔진을 OpenCode(ACP)로 바꿈 | 반나절 |
| P1 저장 구조 | `ACORA_HOME`(문서\Acora) · agent 묶음 읽기·쓰기 한 곳(이름 폴더, id 고정, 이름 바꾸면 폴더도) · 대화 = 파일 하나(`.jsonl` + `index.json`, 임시 파일에 쓰고 바꿔치기) · Automation = workflow 파일 + `automations.json` · 아티팩트를 agent 폴더로 · 데이터 버전 장치 · 첫 실행에 옛 폴더 → `data.old` · 지운 기능의 저장 코드 정리 | 화면·API 모양은 그대로, 기존 시험 전부 통과 + 새 엔진 시험(이름 규칙·같은 이름·이름 바꾸기·덧붙여 쓰기 중 꺼짐·버전 올림) | 3~4일 |
| P2 Acora가 주인 (11-30 완료, 3-2) | `capabilities\`(mcp.json·skills·rules.json·hooks.json) · Plugins 화면 = 받은 플러그인에서 MCP·스킬·훅만 꺼내 넣기 · 질문 카드·할 일을 앱 도구(`ask_user`·`todo_set`)로 · 지침 = `지침.md` + memory를 대화마다 넣기 | 화면 동작 그대로(질문 카드·할 일 시험 통과), Claude 전용 명령(`claude plugin`) 의존 0 | 2~3일 |
| P6 상태·알림 (P2와 동시) | 상태 4종(작업 중·나를 기다림·끝남·실패)을 대화 목록·workflow 노드·Automation 목록에 · 알림 2단계 · '나를 기다림' 배지 | 화면 시험 | 1~2일 |
| P3 엔진 연결층 + Claude (11-30 완료, 3-2·4-6) | `server/engines/engine.mjs` 공통 약속 · Claude 번역기(지금 `claude.mjs`·`workspace.mjs`의 Claude 글 읽기를 옮김) · rules → 대화별 설정 파일(1겹) · 묻는 통로 → `ask`(2겹) · 훅 실행기 · 공통 AI(`llm.mjs`)도 연결층 경유 · `models()`를 Claude에서 받아 옴 | 동작 변화 0: 기존 시험 전부 + 진짜 Claude 평가(workflow_eval, 재개 확인) 통과 | 3~4일 |
| P4 모델 고르기 (11-30 완료, 4-7) | agent 설정에 기본 엔진·모델 · 입력칸 메뉴 = 엔진 > 모델 > 생각 깊이 (목록은 엔진에서) · 앱 기본값 · 앱 AI 설정 | 화면 시험: 대화 → agent → 앱 순서, 대화 시작 뒤 엔진 잠금 | 1~2일 |
| P5 Codex 번역기 | app-server 연결 · 이벤트 번역 · 규칙 번역 · 묻는 통로 · MCP·스킬 넣기 · 대화 이어 가기 · 사용량 · 시험용 가짜 Codex | 가짜 Codex로 전체 시험 + 진짜 Codex 평가(workflow_eval 같은 문장) | 1~2주 |
| (나중) | 훅 설정 화면 · Hand Off · workflow 단계별 엔진 · 계정 여러 개 · ACP 엔진 | | |

- 병렬: P1은 모든 것의 바탕이라 혼자. P2·P6은 겹치는 파일이 적어 worktree 둘로 동시. P3은 `workspace.mjs`를 크게 바꾸므로 혼자. P4·P5는 동시
- 시험 원칙: 단계마다 새 기능 시험 추가 → 엔진·API·화면 전체 → 실제 사용 확인(앱 조작 캡처). 진짜 모델 호출은 P3·P5 평가에서만
- risk: P1·P3은 거의 모든 서버 코드를 건드림 → 단계 안에서도 작은 커밋, 기존 시험을 회귀 그물로 씀
- 필요한 것 (사용자): P5 진짜 시험에 Codex 설치·로그인(ChatGPT 구독 또는 OpenAI 키)

## 7. 정할 것 / 미확인

- 사용자 자산 위치 `문서\Acora` 기본값 + 설정에서 바꾸기 (OneDrive 동기화 폴더면 경고)
- 대화·메시지를 보이는 폴더에 둘지: 기본 숨김 (자주 바뀜, 동기화 충돌)
- Codex app-server의 MCP·스킬·권한 요청 형식 (Orca 코드 `src/main/codex/app-server/*`로 확인 예정)
- 엔진이 모든 도구 실행 전에 묻는 통로를 주는지 (훅·권한의 필수 조건), Hand Off 때 넘길 요약의 형식
