# 왼쪽 메뉴 · Automation · 커넥터 도구 · 지도 · Mac · 채팅 옆 패널 빌드 v1 (12-01 확정 · 물구멍 점검 2차 반영)

시안: https://claude.ai/artifact/Qk2nskHUnYLR2svzf67GWm (1~3 커넥터 · 4~8 왼쪽 메뉴·Automation) · 채팅 옆 패널 https://claude.ai/artifact/PUrjrL9nDcWUUS8YBnJLcX ('고친 시안' 줄)
작업 방식: 구현 = Fable, 조사 = 낮은 모델. 단계마다 물구멍 점검 → 리뷰 → 시험 → main 병합 → 앱 재시작. 공통 규칙 = 앞 빌드(engine-neutral-build-v1.md)와 같음

## 1. 만들 것

| # | 내용 | 줄기 |
|---|---|---|
| 1 | 커넥터 창: 연결된 커넥터에 '도구' 칸 (엔진이 알려 준 도구 이름 그대로) | A |
| 2 | 플러그인이 준 커넥터의 설명 = 그 플러그인 설명 | A |
| 3 | 왼쪽 메뉴: App·Bots 줄 빼기 · Acora 드롭다운 = Agent · Bots만 · App 관리 화면은 아카이브 | B |
| 4 | 맨 위 한 줄 = [Acora ▾] [메뉴 접기] [←] [→] · Agent·Bots 화면이 같은 부품 (Bots 화면 ← → 위치 오류 같이 풀림) | B |
| 5 | 메뉴 접기: 접으면 메뉴 전부 숨김 + 왼쪽 위 [펼치기][←][→]만 · 펼치기에 마우스 = 메뉴가 본문 위에 떠서 보임 + 툴팁 'Ctrl+B' · 누르면 고정 · 상태 기억 · Ctrl+B | B |
| 6 | Workflows 아래 'Automation' 줄 → Automation 화면 (내 것 전부, agent별 묶음 + '소속 없음', 줄마다 언제·상태·지금 실행·켜기) | C |
| 7 | Automation 전용 대화 = 대화 목록(최근 대화·agent 아래)에 안 나옴, Automation 화면 오른쪽에서만 | C |
| 8 | Automation 화면 위 띠의 '← agent' 버튼 빼기 (뒤로 = 맨 위 ←) | C |
| 9 | 반복 고리가 있을 때 지도(미니맵)가 꼬임, 세로 보기에서 심함 | D |
| 10 | Mac에서도 쓰기: 엔진 찾기·설치·로그인 · 데이터 폴더 · 단축키(Cmd) · 창 버튼 자리 · 메뉴 막대 · 음성 입력 · .dmg | M |
| 11 | 채팅 옆 패널: 대화 오른쪽 위 아이콘으로 열고 닫음 · 탭 'Sub Agent' (위 3줄 + 제목 줄 '대화 · <이름> · <종류> · <상태>' + 고른 하위 agent의 대화 그대로, 읽기만) · 탭 '아티팩트' (이 대화 + 이 agent, 목록/갤러리, 누르면 패널 안 보기, 크게 = 아티팩트 탭) | E |

- 확인만: Automation 화면 오른쪽 입력칸은 이미 일반 대화와 같은 Composer (PanelChat → Composer). 바꿀 것 없음

## 2. 줄기별 방법 (있는 구조 재사용)

### A. 커넥터 도구 · 플러그인 설명 (server/engines · server/pluginlist.mjs · src/apps/PluginDetail.jsx)
- 원본 = Claude 공식 control_request `mcp_status` (2-1절). init의 `tools`는 도구 이름 앞부분 규칙이 공개 안 돼 안 씀
    - 번역기(server/engines/claude/session.mjs)가 턴이 끝날 때 `mcp_status`를 묻고 공통 이벤트 `mcp_status {servers:[{name, status, tools:[{name, description}]}]}`로 냄 (번역기 한 곳)
    - 엔진 공통 약속(engine.mjs)에 그 이벤트 칸. Codex는 app-server에 같은 것이 있으면 같은 칸 (refs/codex로 확인), 없으면 안 냄
- 저장 = 엔진별 '마지막으로 본 도구' 하나 (서버 이름 → 도구 이름들, 본 시각). 새 세션마다 덮어씀. 따로 서버에 접속하지 않음
- 도구 ↔ 커넥터 줄 = mcp_status의 서버 이름 = 커넥터 줄 이름 (0단계에서 글자 그대로 같음 확인). '정확히 같음'만 (추정 매칭 금지, 12-01 점검 #1)
    - 0단계에서 확인: init `mcp_servers[].name` · 도구 이름 `mcp__<이름>__…` · `claude mcp list` 줄 이름이 서로 어떤 관계인지
    - 같은 이름이거나 Claude가 공개한 정해진 바꾸기 규칙이 있으면 그 규칙 하나를 번역기에 둠. 없으면 도구 칸을 만들지 않음 (이름이 비슷하면 같다고 치지 않음)
- 보여 주는 범위 = 지금 엔진이 목록에 내는 커넥터 줄에만 (목록에서 빠진 서버의 옛 도구는 안 보임)
- 화면: 들어 있는 것 아래 '도구 n' 칩 (많으면 +n → 모두) · 이름표 툴팁 '<엔진>이 마지막 대화에서 알려 준 도구'. 도구가 없으면 칸 없음
- 플러그인 커넥터 줄 description = 엔진 플러그인 정보의 description (mergeInUse에서 이미 가진 값)

### B. 왼쪽 메뉴 · 맨 위 줄 · 접기 (src/App.jsx · src/slots/AgentWorkspace.jsx · src/apps/AppSwitcher.jsx · css)
- 맨 위 줄 부품 하나 (Acora 드롭다운 + 접기 + ← →): App.jsx가 만들어 Agent·Bots 둘 다 같은 자리에 꽂음 (지금 Bots는 app-head, Agent는 aw-ws에 따로 → 위치 다름의 원인)
- 접기 상태 = 앱 설정 하나 (localStorage, 화면마다 따로 두지 않음). Agent·Bots 화면이 같이 따름
- 떠서 보이기 = 같은 메뉴(aside)를 겹쳐 그림 (복사본 없음). 마우스가 메뉴·버튼을 벗어나면 닫힘
- 드롭다운: Agent · Bots만 (설치한 앱 목록도 안 보임)
- App 관리 = 아카이브 (12-01 사용자: 필요 없는 기능): 화면 `src/apps/AppManage.jsx`·`appManage.css` → `archive/app-manage/` (`git mv`), 왼쪽 메뉴 App 줄·페이지 'apps' 연결·드롭다운 '앱 관리' 삭제, 그 화면만 보던 시험 부분도 아카이브. archive/README.md 표에 한 줄
    - 서버의 앱 실행·설치 코드(server/apps.mjs·appinstall.mjs)와 사용자 데이터는 그대로 (App은 나중에 다시 넣음)

### C. Automation 화면 · 전용 대화 숨김 (server/automations.mjs · server/agents/workspace.mjs · src/apps/AutomationsPage.jsx 새로 · AutomationTab.jsx)
- 전용 대화 숨김 = 이미 있는 대화 칸 `surface` 재사용 (지금 'bots'만 있음 → 'automation' 더함). 대화 목록 거르기(workspace.mjs:874)를 'surface가 같은 것만'으로 일반화. 새 숨김 규칙 없음
    - 만들 때 surface 'automation' (automations.mjs:73·111 newConv)
    - 옛 데이터: 서버 시작 때 한 번, automations[].convId가 가리키는 대화에 surface 'automation' (지우지 않음)
- Automation 화면 = 페이지 'automations' (Workflows·Plugins와 같은 page 탭). 목록 = 이미 있는 GET /api/automations (agent 없으면 '소속 없음'). 켜기·지금 실행 = agent 페이지 Automation 줄과 같은 API
- 줄 누르면 지금 있는 AutomationTab (kind 'auto'). 위 띠 '← agent' 버튼 삭제
- AgentWorkspace.jsx: C는 PAGES 등록·렌더 줄만, 왼쪽 메뉴 줄은 B가 넣음 (data-side-automations → open('page','automations'))

### D. 지도 (src/slots/PlanMap.jsx)
- 원인: 지도는 모든 화살표를 '앞으로 가는 곡선'으로만 그림 + 세로 지도는 캔버스 자리의 x·y를 맞바꿈 → 옆 화면(캔버스: 되돌아가는 길은 노드 아래로 · 목록: 줄 순서)과 다른 그림
- 고침: 지도가 옆 화면과 같은 원본으로 그림
    - 캔버스 지도 = 편집기와 같은 길 계산 `edgePath.js edgeRoute` (되돌아가는 길 포함)
    - 세로 지도 = 목록 보기와 같은 줄 순서 (`planRows`/`planOrder`), 되돌아가는 화살표는 목록의 '되돌아감' 표시처럼 옆으로 돌아 올라감. '가로 4배' 처리 삭제

### M. Mac (desktop/engines/*.cjs · shared/codex-bin.cjs · server/engines/*/bin.mjs · server/store/paths.mjs · desktop/main.cjs · package.json build)
- 원칙: 운영체제 차이는 '찾기·설치·로그인 후보' 같은 원본 한 곳에서만 나눔 (process.platform 분기를 화면·서버 곳곳에 흩지 않음)
- 엔진 찾기·설치·로그인
    - Claude: 공식 `curl -fsSL https://claude.ai/install.sh | bash` · 위치 `~/.local/bin/claude` · npm 전역 · `which` (근거: Claude Code 설치 문서, Orca 찾기 코드)
    - Codex: 공식 설치 스크립트(mac) · npm 꾸러미 안 darwin 네이티브 파일 · `which` (근거: refs/codex 설치 스크립트·npm 꾸러미 구조)
    - Windows 전용 처리(.cmd 셔임 · where.exe · PowerShell · 파일 잠김 안내)는 Windows일 때만
- 데이터 폴더: Electron 기본 사용자 폴더 기준 (`%APPDATA%\Acora` · `~/Library/Application Support/Acora`). ACORA_DATA_DIR 그대로
- 단축키: Ctrl ↔ Cmd (Electron `CmdOrCtrl` · 화면은 `metaKey || ctrlKey`). 툴팁 글자도 Mac이면 ⌘
- 창: Mac = `titleBarStyle: 'hiddenInset'` + 맨 위 줄 왼쪽에 창 버튼 자리 (B의 맨 위 줄 부품에 칸 하나, Windows는 0)
- 트레이 → Mac 메뉴 막대 (같은 메뉴), 창을 닫아도 Dock에서 다시 열기
- 음성 입력: Windows만 지금처럼. Mac은 버튼 숨김 (Mac 받아쓰기는 사용자가 키로 켬)
- 설치 파일: electron-builder mac 대상 `.dmg` (arm64·x64). 서명·공증은 Apple 개발자 계정이 생기면 (없으면 '확인되지 않은 개발자' 경고 — README에 여는 법 한 줄)
- 시험 기기 대신: GitHub Actions macOS 실행기 (engine · api · desktop_smoke 가짜 엔진 + .dmg). `caution` 이 저장소는 원격이 없음 → 공개 저장소에 작업 파일을 올리고 돌리는 일 = 바깥으로 나가는 일이라 사용자 허락 뒤에만. 허락 전까지는 Windows에서 Mac 분기 단위 시험만
- 진짜 설치·로그인은 Mac 기기가 생기면 C3처럼 점검표로
- 확인 못 한 것: 진짜 Mac에서 설치·로그인·창 · Codex mac 설치 위치

### E. 채팅 옆 패널 (server/engines/claude/session.mjs · codex/session.mjs · engine.mjs · workspace.mjs · src/slots 새 ChatSidePanel.jsx · ConvPane)
- 근거 조사 (12-01, Claude Agent SDK 문서 · Codex app-server 문서. `limit` CLI stream-json이 SDK와 같은 줄을 내는지는 미확인)
    - Claude 하위 agent 신호: `system` task_started {task_id, tool_use_id, description, task_type:'local_agent'} · task_progress {usage:{total_tokens, tool_uses, duration_ms}, last_tool_name} · task_updated {patch.status} · task_notification (백그라운드 끝) · Agent(옛 Task) tool_use 입력 {subagent_type, description, prompt} · 끝 = 그 tool_use의 tool_result
    - 하위 agent의 말: assistant·user 메시지에 parent_tool_use_id·agent_id (= task_id). 글자 흐름(stream_event)은 안 옴 → 완성된 메시지 단위로만. 앞 하위 agent는 글·생각 블록이 기본으로 빠짐 (도구 호출이 오는지는 미확인)
    - Claude가 남기는 파일 `~/.claude/projects/<프로젝트>/<세션>/subagents/agent-<id>.jsonl` = 자리는 문서에 있지만 줄 형식은 약속 아님 → 쓰지 않음 (12-01 점검 #2, 사례 13과 같은 이유)
    - 하위 agent에게 사람이 바로 말 걸기 = 길 없음 (headless). 공식 길 = 메인 agent가 SendMessage로 전함 (끝난 하위 agent도 다시 깨움)
    - Codex: collabAgentToolCall 항목 (spawnAgent·sendInput 등, 자식 = 별도 thread). 자식 thread에 바로 넣기는 미확인 → 메인이 sendInput
- 0단계 확인 (진짜 Claude 한 번, 가장 싼 모델, 사용자 허락 뒤): 앞·뒤 하위 agent 하나씩 띄워 stream-json 원본 줄 저장 → 위 미확인 3가지(SDK와 같은 줄인지 · 하위 agent 도구 호출이 오는지 · 글 전달 옵션 플래그) 확정. 결과로 아래 '대화 원본' 고름
- 하위 agent 목록·상태 = 번역기가 공통 이벤트로 (`agent_start {id, type, description, prompt}` · `agent_update {status, usage, lastTool}` · `agent_end {status, summary}`), 대화 실행 기록(conv)에 하위 agent 칸 하나로 저장. Claude·Codex 같은 칸
- 하위 agent 대화 = 원본 하나 = 엔진 stream (번역기가 parent_tool_use_id·agent_id 붙은 완성 메시지를 공통 메시지 모양으로, 대화 기록에 하위 agent별로 저장)
    - 0단계 확인: CLI에 하위 agent 글을 넘겨받는 공개 옵션(SDK forwardSubagentText에 해당)이 있으면 켬
    - 없으면 stream이 주는 것(도구 호출·결과·끝 요약)만 보여 줌. 파일로 메우지 않음
- 말 걸기 없음 = Claude가 하는 대로 (headless에서 사람이 하위 agent에게 바로 말할 길 없음 → 패널은 읽기만. 하위 agent에게는 메인 agent만 말함, 12-01 사용자)
- 아티팩트 탭 = 원본 그대로
    - 이 대화 = 아티팩트를 저장할 때 그 대화 id를 아티팩트에 적음 (artifact_save가 이미 아는 값, 원본에서 한 번 · 12-01 점검 #3) → 목록 = 그 대화 id로 거름. 대화 답 안 artifact 블록(저장 안 한 것)은 그 메시지에서 바로 (ChatMessage와 같은 해석)
    - 옛 아티팩트(대화 id 없음) = '이 agent' 쪽에만 보임
    - 이 agent = 이미 있는 GET /api/projects/:id/dashboards
    - 갤러리 미리보기 = 아티팩트 보기와 같은 격리 iframe을 작게 (보일 때만 그림) · 목록/갤러리 고른 것은 기억
    - 누르면 패널 안 보기 = 지금 아티팩트 보기 부품 재사용 · [크게] = 지금 아티팩트 탭 열기
- 패널 열고 닫기 = 대화 머리 오른쪽 위 아이콘 하나, 하위 agent가 돌면 점. 열림 상태 기억 (앱 하나)
- 없앨 것 없음 (지금 대화 화면에 오른쪽 패널 없음)

## 2-1. 0단계 결과 (12-01, Claude Code 2.1.333, haiku 1번 + 모델 안 부르는 상태 조회 2번)
- 도구 원본 = 공식 control_request `mcp_status` (모델 호출 없음): 응답 `mcpServers[{name, status, tools:[{name, description}], serverInfo, scope, source, config}]`
    - 서버 이름 = `claude mcp list`·init `mcp_servers`와 글자 그대로 같음 ('claude.ai Slack', 'plugin:productivity:gmail') → 커넥터 줄과 정확히 같은 이름으로 짝지음 (추정 없음)
    - 도구 이름 앞부분(`mcp__claude_ai_Higgsfield_2__`)은 서버 이름을 바꾼 꼴이고 규칙이 공개 안 됨 → 쓰지 않음
    - 막 시작했을 때는 pending → 대화 세션에서 턴이 끝난 뒤(서버가 붙은 뒤) `mcp_status`를 물어 '마지막으로 본 것'으로 저장
- 하위 agent 신호 (stream-json에 그대로 옴)
    - `system/task_started` {task_id, tool_use_id, description, subagent_type, prompt, is_backgrounded, spawn_depth, task_type:'local_agent'} · `task_updated` {patch:{status, end_time}} · `task_notification` {status, summary, usage:{total_tokens, tool_uses, duration_ms}} · `background_tasks_changed`
    - 하위 agent 메시지 = assistant·user에 `parent_tool_use_id`(= Agent tool_use id) + `agent_id`(= task_id) + subagent_type
    - CLI 플래그 `--forward-subagent-text` 있음 → 켜면 하위 agent 글·생각도 옴 (E는 이 플래그를 켬, Claude 인자 골든 바뀜 = 의도된 변경)
    - 하위 agent가 기본으로 백그라운드로 돎 (is_backgrounded true, Agent 결과 = 'Async agent launched')
- 원본 기록: 작업 PC 임시 폴더 acora-step0/ (raw.jsonl · status2.jsonl). 시험 고정 데이터는 이 모양을 본떠 새로 씀 (개인 경로·세션 id·계정 커넥터 이름 넣지 않음)

## 3. 사용자 조건 (12-01)
- 0단계 진짜 Claude 호출 1번: 허락
- Mac 시험용 GitHub 저장소에 작업 파일 올리기: 지금은 안 함 (Windows에서 Mac 분기 단위 시험만)
- Acora 드롭다운 = Agent · Bots만, App 관리 = 아카이브

## 4. 순서 · 병렬
- A · B · C · D · M · E 동시에 (E는 0단계 확인 결과를 받은 뒤 대화 원본 부분 시작) (각자 worktree, 포트 10씩 띄움). M과 B는 창 버튼 자리에서 만남 → B가 맨 위 줄 부품에 '왼쪽 여백' 칸을 두고, M이 Mac일 때 값을 채움. 겹치는 파일 = AgentWorkspace.jsx (B: 왼쪽 메뉴·머리 줄 / C: PAGES·렌더 줄) → 병합 순서 C → B → M. A와 E는 같은 번역기 파일(session.mjs)의 다른 곳 → A 먼저, E는 A 위에서
- 동시에 도는 구현 agent는 3개까지 (12-01 병합 뒤 화면 시험이 메모리 629MB로 멈춘 적 있음): 1차 = C · D · A(+0단계) / 2차 = B · M · E. 화면 시험은 자기 파일만 중간에, 전체 ui는 병합 뒤 한 번
- E도 AgentWorkspace.jsx(ConvPane 머리 아이콘)를 고침 → 병합 순서 C → B → E · M
- 병합 뒤: engine · api 세 상태 · ui 전체 · 앱 재시작

## 5. 물구멍 점검
| 걱정 | 판단 |
|---|---|
| 도구 목록을 Acora가 따로 들고 있음 = 원본 둘? | 엔진이 알려 준 값을 마지막 것 하나만 보여 줌 (덮어씀, Acora가 고치지 않음). 툴팁으로 '마지막 대화 기준' 표시. 서버 접속 없음 |
| Automation 대화만 숨기는 예외? | 기존 surface 칸 재사용. 거르기를 surface 일반 규칙으로 바꿈 (bots도 같은 길) |
| 뒤로 버튼 빼기 → 돌아갈 길 사라짐? | 맨 위 ← 하나로 모음 (탭 기록). Automation 화면에서 열면 ←로 돌아감 |
| 지도 고리만 고치는 예외? | 고리용 분기 없이, 지도를 옆 화면과 같은 원본(길 계산·줄 순서)으로 그림 |
| App 관리 = 지우기? | 아카이브(기존 archive/ 방식, 되살릴 길 README). 서버 앱 코드·데이터 그대로 |
| 하위 agent 대화를 stream과 파일 두 곳에서? | stream 하나만. 파일(형식 약속 없음)은 쓰지 않음 — 처음 안의 '없으면 파일'은 조건부 규칙 + 비공개 기대였음, 고침 |
| 도구 ↔ 커넥터 이름 짝짓기 | 정확히 같은 이름 또는 공개 규칙 하나만. 비슷한 이름 짝짓기 금지 — 처음 안은 추정 매칭, 고침 |
| '이 대화 아티팩트' = 메시지 안 링크 읽기 | AI가 링크를 안 쓰면 빠짐 = 간접 원본. 저장할 때 대화 id를 적는 것으로 고침 |
| 하위 agent에게 말 거는 길? | 만들지 않음. Claude도 headless에서는 없음 → 읽기만 |
| Mac 분기를 곳곳에? | 엔진 후보·설치 명령·데이터 폴더 = 원본 한 곳씩에서만 나눔. 화면은 단축키 글자·창 버튼 자리 두 곳 |

## 6. 위험 · 확인 못 한 것
- `caution` 펼침 때 [메뉴 접기]는 Acora 오른쪽, 접으면 맨 왼쪽 → 자리가 바뀜 (사용자 선택. 불편하면 Claude처럼 세 버튼을 맨 앞으로)
- Codex가 세션 시작 때 도구 목록을 주는지 미확인 → 없으면 Codex 커넥터는 도구 칸 없음
- Ctrl+B가 다른 단축키와 겹치는지 (입력칸 굵게 등 없음, 확인 필요)
- Mac은 진짜 기기 없이 문서·참고 코드·GitHub macOS 실행기로만 확인 → 설치·로그인은 실제와 다를 수 있음
- 진짜 Claude 호출 1번 필요 (0단계, 사용자 허락): 하위 agent 신호 모양 · 하위 agent 글 넘겨받는 옵션 · 도구 이름과 커넥터 이름의 관계
- 하위 agent 글을 넘겨받는 옵션이 CLI에 없으면 Sub Agent 대화는 도구 호출·결과·요약만 보임
- 예상: 줄기마다 1~1.5시간 (M 2~3시간, E 3~4시간), 병합·전체 시험·재시작 1시간 → 5~6시간 (추정)

## 7. 만든 것

### D
- 지도 = 옆 보기와 같은 원본 (`src/slots/PlanMap.jsx`)
    - 캔버스 지도: 화살표 = 편집기와 같은 `edgePath.js edgeRoute` (되돌아가는 길 노드 아래로 · 꺾는 점 포함), 원래 단위로 계산 후 줄임 (선 굵기 그대로)
    - 세로 지도: 자리 = `planRows.js mapRows` (목록과 같은 위→아래 순서, 병렬·갈래는 옆으로, 안 이은 노드 맨 아래). 화살표 = 같은 `edgeRoute`를 (흐름 방향, 옆) 자리로 계산해 맞바꿔 그림 → 앞으로 = 아래로, 되돌아감 = 한쪽 옆으로 돌아 올라감. '가로 4배' 삭제
    - 누름·끌기: 캔버스 = 그 자리 · 세로 = 가장 가까운 노드의 캔버스 가운데 → 목록이 그 노드 길을 고름 (`choiceFor` 그대로)
- 줄(깊이) 계산 한 곳: `shared/plan.mjs planCols` (캔버스 배치 `layoutPlan`과 세로 지도가 같이 씀)
- 선택자 추가: `[data-map-edge=id][data-back]`
- 시험: `plan_ops_engine` L7 (세로 지도 순서 = 목록 줄 순서 · 반복 · 병렬 · 안 이은 노드) · `plan_list_ui` I21a·b·c (반복 workflow: 캔버스 지도 되돌아감만 노드 아래 · 세로 지도 목록 순서·앞 화살표 아래로·되돌아감만 오른쪽 옆 · 세로 지도 누름 = 그 노드)

### C (12-01, 브랜치 w-c)
- 전용 대화 숨김 = `surface` 한 규칙: `workspace.mjs` `SURFACES`(agent·bots·automation)·`surfaceOf`. `GET /api/convs?surface=` 같은 화면 것만 · agent 페이지 대화(`projects.mjs`) · 매일 일정 대화 고르기 · 보낸 화면(`via`) 모두 이것
    - 전용 대화 만들 때 `surface 'automation'` (`automations.mjs` create·run) · 옛 데이터 = 서버 시작 때 한 번 (`automations[].convId`, 이미 그렇면 안 씀, 지우지 않음)
    - Automation 화면 패널에서 보낸 말 = `via 'automation'` (`PanelChat via`) → 일반 대화로 바뀌지 않음
    - 상태판·배지·본 시각 재료 = 대화 목록 + `surface=automation` 목록 (같은 GET). 알림·배지로 전용 대화를 열면 그 Automation 화면
- Automation 목록 화면: `src/apps/AutomationsPage.jsx` + `automations.css`, 페이지 `automations` (PAGES 등록·렌더 줄만, 왼쪽 메뉴 줄은 B)
- AutomationTab '← agent' 버튼·관련 props·`.au-back` 삭제 (뒤로 = 맨 위 ←)
- 시험: `conv_surface_api` 4 (새) · `automations_page_ui` 9 (새) · `automation_ui` U1·U8 고침 (U8 = 맨 위 ←)
- `caution` 매일 일정(agent.schedule)이 고르는 대화도 같은 규칙 → 전에는 Bots 대화도 골랐으나 이제 agent 화면 대화만

### A. 커넥터 도구 · 플러그인 설명 (12-01, 브랜치 w-a)
- 공통 이벤트 `mcp_status {servers:[{name, status, tools:[{name, description}]}]}` (engine.mjs EVENTS 맨 끝). status 낱말 = inventory와 같음 (ok·auth·failed·pending·unknown)
    - Claude 번역기: 턴 끝(result)마다 `control_request mcp_status` (요청 id 'mcp_status_<시각>') → 그 id의 성공 답만 번역 (`mcpServersOf`). 다른 id·실패·늦은 답 = 조용히 버림, 시간 제한 없음 (다음 턴이 새로 물음). can_use_tool·mcp_message와 겹치지 않음 (control_response만 읽음)
    - Codex 번역기: 턴 끝마다 app-server `mcpServerStatus/list {threadId, detail:'toolsAndAuthOnly', limit:100}` (근거 openai/codex main 494c43b common.rs:1369 · v2/mcp.rs:48-122. refs/codex 폴더는 이 PC에 없어 GitHub 소스로 확인). 실패·30초 = 조용히. runtimeStatus 없는 옛 판 = 'unknown'
- 저장 = engine.mjs `noteMcpStatus`·`mcpSeen` (엔진별 마지막 것 하나, 통째로 덮어씀, 메모리만 → 앱을 다시 켜면 다음 턴까지 도구 칸 없음). workspace onEvent 한 줄이 넣고 plugins.mjs가 읽음 (server.mjs가 mcpSeen을 넘김)
- 짝짓기 = inventory 줄에 `server` (엔진 MCP 목록 줄 이름 그대로: Claude `claude.ai Gmail`·`plugin:kit:web`·`chrome`, Codex 설정 이름). mergeInUse가 같은 엔진 seen에서 이름이 글자 그대로 같은 서버의 도구만 `tools`로. 엔진 목록에 없는 서버·줄 이름만 같은 서버는 무시. Acora에서 추가한 MCP 줄은 도구 없음
- 플러그인이 준 커넥터 줄 description = 그 엔진 플러그인 description
- 화면 PluginDetail: 들어 있는 것 아래 '도구 n' (툴팁 '<엔진>가/이 마지막 대화에서 알려 준 도구') + 고정폭 칩 8개 (툴팁 = 도구 설명) + [+n] → 같은 칸에서 모두 (max-height 132px 스크롤). 도구 없으면 칸 없음. 작은 창·전체 화면 같음
- 시험: engine_claude C2c·C3 · engine_codex X7m · plugins_api H1t(Claude)·H1ct(Codex) · plugins_ui U13t. 가짜 claude·codex가 mcp_status·mcpServerStatus/list에 답함. Claude 인자 골든 그대로

### B (12-01, 브랜치 w-b)
- 맨 위 줄 부품 하나: `src/App.jsx`가 `[data-side-head]` [Acora ▾][메뉴 접기 `data-side-fold`][← `data-nav=back`][→ `data-nav=fwd`] (+ 새 버전 · 배지)를 만들어 창 왼쪽 위에 고정(`appshell.css .app-head`). 두 화면의 메뉴 맨 위 `.app-head-sp`(44px)가 자리만 비움 → Agent·Bots 같은 자리 (옛 `.aw-ws`·Bots 위 띠 `.app-head` 삭제)
    - 배지: Agent가 수·누름을 navRef(`waiting`·`jump`)로 알리고 맨 위 줄에 하나 (Bots 화면에서도 보임)
    - 왼쪽 여백 칸 = `:root`의 `--aw-inset-left` (기본 0). M이 Mac일 때 채움. 접었을 때 본문 왼쪽 비움 = `--app-head-folded` (여백 + 104px)
    - Bots: 위 띠가 없어져 `.bots-head`가 창 끌기 자리 + 창 버튼 자리 비움, 상세 칸은 `--tb` 아래부터
- 드롭다운 = Agent · Bots만. 왼쪽 메뉴: App·Bots 줄 삭제, Workflows 아래 Automation 줄(`data-side-automations`, 시계) → 화면 `automations` (C)
- App 관리 아카이브: `src/apps/AppManage.jsx` → `archive/app-manage/`, PAGES `apps`·드롭다운 '앱 관리'·설치 앱 목록·설치 앱 띄우기(App.jsx `/api/apps`·AppFrame·시험 고리 `acora.test-apps`) 삭제. 보내는 곳이 없어진 `acora:open-page` 이벤트도 삭제. archive/README 표·되살리는 법
    - `appManage.css`는 Plugins 화면이 같이 써서 그대로 (계획의 git mv 대상에서 뺌). 서버 앱 코드·AppFrame(AppTestMount 시험)·데이터 그대로
- 메뉴 접기: 앱 설정 하나 `acora.side.folded`, `.app-agent[data-side=open|closed|peek]` 한 곳 CSS로 화면마다 하나인 메뉴(`[data-side-menu]`)를 숨기거나 띄움(fixed, 그림자, 모서리 12) — 복사본 없음. Ctrl+B(Mac ⌘B, `navigator.platform`), 입력·글 편집 중엔 안 함. Bots 전용 '얼굴만 접기'(Ctrl+B) 삭제 (단축키 하나 = 뜻 하나, 레일 없음)
- 시험: `app_shell_ui` 24 (새로: 한 줄 순서 · 위 띠 없음 · Agent·Bots 버튼 x 같음 · 드롭다운 · 마지막 화면 · 접기·떠서 보기·고정·Ctrl+B·입력 중 안 함·기억·Bots 같이) · `sidebar_new_ui`·`bots_ui`(B1 드롭다운으로, B4 Ctrl+B = 앱 메뉴 접기, B5 Agent·Bots만)·`status_ui` 12·`agent_ui`·`automations_page_ui`(Automation 줄로 엶) 고침. 옛 `app_shell_ui`·`app_manage_ui` → `archive/tests/`
- `caution` 접었을 때 배지·새 버전 버튼도 숨김 (시안: [펼치기][←][→]만). 기다리는 대화 알림은 OS 알림·대화 목록 점으로 남음


### M (12-01, 브랜치 w-m)
- 운영체제 차이 = 원본 한 곳씩. 화면·서버 곳곳에 process.platform 분기 없음
    - `shared/os.cjs` 새로: `dataDir` (Windows `%APPDATA%\Acora\data` 전과 같음 · Mac `~/Library/Application Support/Acora/data` · Linux XDG, `ACORA_DATA_DIR` 우선 — 서버 `paths.mjs`·바탕화면 `main.cjs`가 같이 씀) · `binDirs` (Homebrew, [O]system-cli-install-dirs.ts:13-21) · `hydratePath` (로그인 셸 `$SHELL -ilc`로 PATH 한 번, [O]shell-path-probe.ts:32-35 · hydrate-shell-path.ts:14·64-65·71-95, Windows는 아무것도 안 함) · `killTree` (Windows taskkill /T /F 그대로, 그 밖 프로세스 묶음)
    - 엔진 후보: `shared/claude-bin.cjs` 새로 (서버 `bin.mjs` 기본값 + 엔진 줄) · `shared/codex-bin.cjs`에 Mac 줄 (install.sh `~/.local/bin/codex` · npm `codex-darwin-arm64|x64/vendor/<triple>/bin/codex`, codex.js:17-24·28-69·80-94). Windows 목록은 글자까지 같음 (시험 M2c·M3d)
    - 설치 명령: 엔진 모듈 안 함수 하나 (`claude.installCommand` · `codex.installSteps`). Mac = `bash -lc` 공식 curl 한 줄 (Codex는 npm이 PATH에 있으면 npm 자리) · where.exe·셔임·PowerShell·잠김 대기는 win32만
    - 창·트레이·메뉴·화면 능력: `main.cjs` `DESK` 한 곳 → preload가 `--acora-caps`를 받아 `--aw-inset-left`·`platform-<이름>` 클래스·`voiceType`(Windows만) 결정. CSS 규칙 하나 `.aw-ws, .app-head { padding-left: calc(6px + var(--aw-inset-left, 0px)) }` (B가 맨 위 줄 부품을 바꾸면 그 왼쪽 칸에 같은 변수만 쓰면 됨)
    - 단축키: `src/slots/keys.js` (`modKey` = Ctrl 또는 Cmd 전과 같음 · `kbd('Ctrl+S')` → Mac '⌘S' · `modLabel`). 저장·봇·첨부·계획 단축키 글자를 바꿈. B의 Ctrl+B 툴팁도 `kbd`로
    - Mac 앱 관례: 창 닫기 = 숨김, Dock `activate` = 다시 열기, ⌘Q = 완전 종료(기존 before-quit 길), 편집 메뉴 역할(⌘C·⌘V), 메뉴 막대 아이콘 = 트레이와 같은 메뉴
- 설치 파일: `package.json build.mac` dmg (arm64·x64) · productivity · `identity: null`(서명 없음) · `npm run dist:mac`. Mac 빌드는 안 돌림. `build/icon.icns` 없음, `icon.png` 256px → .dmg·Dock 아이콘은 Electron 기본 (512px 이상 png 또는 icns가 있으면 그것)
- GitHub Actions macOS 실행기: 만들지 않음 (3절 사용자 조건). 돌린다면 = `macos-14`(arm64)·`macos-13`(x64)에서 `npm ci` → `node tests/run.mjs engine` · `api` 세 상태 → `npx vite build && npm run dist:mac`. `desktop_smoke`는 지금 Windows 전용(가짜 CLI .cmd · taskkill · PowerShell 메모리 확인)이라 Mac용 가짜 CLI(셸 스크립트)가 먼저 필요
- 시험: `tests/desktop_platform.mjs` 33개 새로 (engine 묶음) · `desktop_smoke` 한 줄 더 (Windows 창 버튼 자리 0, 여백 그대로)
- 진짜 Mac에서만 확인되는 것 (C3식 점검표)
    - [ ] .dmg 열기: 오른쪽 클릭 → 열기로 '확인되지 않은 개발자' 넘김 · arm64/x64 각각 실행
    - [ ] 데이터 폴더가 `~/Library/Application Support/Acora/data`에 생기고 다시 켜도 같은 곳 · 문서 폴더 `~/Documents/Acora`
    - [ ] Dock·Finder에서 연 앱이 셸 PATH를 들여오는지 (zsh `.zprofile`·`.zshrc`, nvm·Homebrew 사용자) · 셸 시작이 10초 넘는 경우
    - [ ] Claude: 엔진 줄 [설치] = `bash -lc` curl 한 줄이 창 없이 끝까지 · `~/.local/bin/claude` 바로 찾음 · Homebrew cask(`/opt/homebrew/bin/claude`) 설치본 찾음
    - [ ] Claude 로그인: `claude auth login`을 창 없이 띄웠을 때 브라우저가 열리고 끝나면 스스로 끝나는지 (붙여 넣을 코드를 묻는 경우가 있으면 Windows처럼 Terminal 창 필요)
    - [ ] Codex: install.sh가 터미널 없이 도는지 (PATH 묻는 질문이 있는지) · `~/.local/bin/codex` · npm 전역(`/opt/homebrew/lib/node_modules/...`) 실제 위치 · `codex login` 창 없이 브라우저
    - [ ] 창: 신호등 버튼 위치(x16·y16)가 44px 맨 위 줄 가운데인지 · 76px 비움이 버튼과 겹치지 않는지 · 전체 화면에서 비움이 남는지 (전체 화면이면 버튼이 사라져 76px이 빔 — 필요하면 `enter-full-screen` 때 caps 갱신)
    - [ ] 메뉴 막대 아이콘 크기·어두운 메뉴 막대에서 보이는지 (템플릿 이미지 아님) · Dock 클릭 = 창 다시 열기 · ⌘Q · 로그인 항목('컴퓨터 켤 때 시작': Mac은 `--hidden` 인자가 안 가 창이 보이며 시작)
    - [ ] ⌘S·⌘U·⌘→·⌘Z·⌘B 동작과 툴팁 글자 '⌘' · 편집 메뉴로 ⌘C·⌘V·⌘A
    - [ ] 서버 종료: 3초 안에 안 끝날 때 묶음 끝내기가 claude·codex 자식까지 정리하는지 (서버는 detached가 아니라 그 프로세스만 SIGKILL → 자식이 남을 수 있음)

### E. 채팅 옆 패널 (12-01, 브랜치 w-e)
- 원본 하나씩: 하위 agent = 엔진 stream → 번역기 공통 이벤트 `agent_start·agent_update·agent_end·agent_message` (engine.mjs EVENTS 맨 끝) → 대화 기록 `conv.agents` · 아티팩트 '이 대화' = `dashboards[].convId` + 답 안 artifact 블록
    - Claude 번역기: `system task_started`(task_type local_agent만)·`task_progress`·`task_updated`(patch.status)·`task_notification`(summary·usage) + `parent_tool_use_id`·`agent_id` 붙은 완성 메시지 → 덩이 [글 · 도구(공통 이름 + 무엇 한 줄) · 결과(600자)] (생각 뺌). Agent tool_use 입력은 task_started에 같이 와서 안 읽음. 모르는 하위 agent의 것 = 버림. 최상위 번역은 그대로 (시험이 같은 줄에서 확인)
    - Claude 인자: `--include-partial-messages` 뒤 `--forward-subagent-text` → 골든 `tests/fixtures/claude-args-golden.json` 네 경우에 같은 자리로 넣음 (의도된 변경)
    - Codex 번역기: `collabAgentToolCall` spawnAgent `receiverThreadIds` = 하위 agent (id = 스레드, 종류 ''), `agentsStates` (어느 collab 항목이든) running → update · completed/errored/interrupted/shutdown → end(message = 요약). 대화 = 그 스레드의 `item/completed` (답 글·도구 항목). 사람 글(= 지시)은 prompt로 이미 있어 안 실음
    - workspace `agentEvent`: conv.agents 한 칸 (대화마다 30 · 덩이 200), SSE `CONV_UPDATED {agents:true}`. 세션 끝·서버 시작 = 도는 것 stopped. `GET /api/convs/:id/agents` (주인만). 대화 목록·messages의 conv에서는 뺌
    - 아티팩트: `apptools` artifact_save·artifact_add_url → `projects.dashSave/dashAddUrl(id, a, {convId})` → 새 아티팩트에만 `convId` (덮어써도 그대로) · `dashSum.convId`
- 화면 `src/slots/ChatSidePanel.jsx` + `chatSidePanel.css` (시안 '고친 시안' 모양), ConvPane은 머리 아이콘·패널 자리·SSE 조건 한 줄만. 아이콘 `IconPanelR` 하나 추가 (있는 것 중 패널 모양 없음). 갤러리 미리보기 srcdoc = `ChatMessage useArtSrcdoc` (ArtifactBlock과 같은 것으로 묶음)
- 시험: `engine_claude` C2s (고정 데이터 `tests/fixtures/claude-subagent.jsonl` = 0단계 줄 본뜸, 개인 경로·세션 id 없음) · `engine_codex` X4s · `conv_agents_api` A1~A4 (세 상태) · `chat_side_panel_ui` P1~P4. 가짜 claude·codex `SUBAGENT:<n>`(+`SUBRUN`)
- `limit` Claude가 앞(포그라운드) 하위 agent에도 task_updated를 내는지 미확인 (0단계는 백그라운드만). 안 내면 세션이 끝날 때까지 '도는 중'으로 보임 → 진짜 한 번 확인 필요. task_progress 모양은 SDK 문서 기준 (0단계 줄에 없음)
- `limit` Codex 하위 스레드 항목이 같은 연결로 오는지 = 이 번역기의 앞 주석(섞여 옴) 기준, 진짜 Codex로 미확인. 안 오면 목록·상태만 (대화 칸 빔)
- `caution` 큰 아티팩트 패널(`.aw-artpanel`, 48%)과 옆 패널이 함께 열리면 대화 칸이 좁아짐 (둘 다 열 때만)

### F (12-01 사용자 요청, 브랜치 w-f)

- workflow 반복 상한 = 설정값: state.json `plan.loopMax` (기본 `LOOP_MAX` 10, 1~100 정수). `GET/PUT /api/settings/plan` (PUT 사람만, SSE `SETTINGS_UPDATED {plan}`). `planAdvance(..., loopMax)` 순수 그대로, `planAfter`가 매번 저장값을 읽어 넘김. 오류 글 = `loopError(n)` '반복이 n번을 넘어 멈췄어요'
- 설정 화면: 앱 AI 아래 '반복 상한' 숫자 칸(`[data-loop-max]`, 툴팁만). 바꾸면 바로 저장
- 왼쪽 아래 내 상자(`.aw-me`) = 설정 열기·닫기 버튼 하나. ⋮·메뉴 삭제 ('엔진 연결 설정'은 설정 안 AI 엔진에 있음). '모든 AI 멈춤' 삭제 (화면 · `POST /api/agents/stop-all` · 시험 P12 · app_api 사람 전용 목록). 자동 모드 방패는 그대로
- 시험: `plan_engine` G15b (상한 인자 3) · `plan_api` P21a (설정 기본·검사·사람만) · P21 (상한 3으로 3번 뒤 멈춤) · `composer_ui` K8b (설정 줄·상자 메뉴 없음). 설정을 메뉴로 열던 시험(composer·genui·perm·status·desktop_smoke)은 상자 클릭으로

## 8. 다음에 고칠 것 (12-01 밤 사용자, 아직 안 함)
- 맨 위 줄: [접기][←][→]를 왼쪽 메뉴의 오른쪽 끝으로 붙임 (Acora는 왼쪽 그대로)
- 대화 머리 'agent 할당' 버튼: 작은 디자인으로, 대화 제목 바로 오른쪽에 붙임
- 채팅 옆 패널 아이콘: 대화 머리 오른쪽 끝에 붙임
- 최근 대화 누름 = agent 쪽(트리 펼침·강조)은 반응 없음. 진행 불빛은 '최근 대화'에서만 (agent 줄·agent 아래 대화 줄에는 안 켬)
- 입력칸 아래 아이콘 줄: workflow 모드에서 좁아짐 → 넓이 같게
- 입력칸 Mode·모델·생각 깊이 펼침 목록이 위로 길어 가려짐 → 열 때 남은 공간을 재서 위/아래 중 넓은 쪽으로, 넘치면 그 안에서 스크롤 (메뉴 부품 한 곳)
- 삭제 (시안 9~11·13): 아티팩트·Automation 화면 오른쪽 위 ⋮ → 삭제 · 밖에서 우클릭(카드·줄) → 새 창에서 열기·삭제 · 확인 창 하나
- agent 파일 (시안 12): agent마다 기본으로 주는 파일 칸 (최대 50개, Claude 프로젝트 파일처럼) = 지금 아티팩트 자리, 아티팩트는 대화 아래로 + agent 화면 아티팩트 칸에 목록/갤러리 전환(새로, 고른 보기 기억)
- btw (12-01 사용자): 채팅 옆 패널 세 번째 탭 'btw'. 메인 대화가 일하는 중(대기열이 걸려 있을 때)에도 여기서 따로 자유롭게 대화. 입력칸 아래는 + · workflow · 마이크만. 만들기 전 확인: Claude Code의 /btw(일하는 중 옆 질문)가 어떻게 동작하는지 그대로 따름
