# P0 확인 보고: 엔진별 규칙 번역(1겹) · 묻는 통로/훅(2겹) (2026-11-30)

- 범위: Claude Code(로컬 2.1.332 + code.claude.com/docs) · Codex app-server(openai/codex @8b2a4a4, 2026-11-29) · OpenCode v2 ACP(anomalyco/opencode, v2.4.2) · Orca(stablyai/orca @cc18af5)
- 실행·설치 없음. 문서·소스만 읽은 결과. 원본 사본: `scratchpad\p0\{claude,codex,acp}\`
- 표기: C: = openai/codex 저장소, O: = stablyai/orca 저장소. 추정 = 소스·문서에 직접 문장 없음

===

## 0. 결론

- 세 엔진 모두 후보 조건 통과: (규칙 번역 가능) 또는 (묻는 통로·훅으로 Acora에 신호 가능)
    - Claude Code: 1겹·2겹 모두 완전. `--settings` 하나로 규칙·훅을 대화마다 넣음, 전역 파일 안 씀
    - Codex: 1겹 부분(모드·샌드박스·MCP 승인은 됨, 도구 이름 허용·금지 목록은 안 됨) + 2겹 됨(명령·파일 변경·MCP 승인 요청, 훅 14종)
    - OpenCode: 1겹 가장 풍부(패턴 규칙) + 2겹 됨(request_permission, 플러그인). 단 Windows에서 session/new가 멈추는 버그가 열려 있음
- 두 번째 엔진 = Codex 유지 권고
    - why: Windows 실사용 사례(Orca), 대화별 설정 칸이 타입으로 정해짐, model/list·사용량 API, 앱 도구를 프로세스 안에서 처리(dynamicTools)
    - risk: 핵심 칸 다수가 experimental, acceptEdits에 해당하는 모드 없음, 웹 검색·파일 읽기는 묻지 않음
- Claude P3: 지금 인자는 그대로 두고 `--settings <임시 JSON>` 하나에 rules.json(permissions)·hooks.json(http 훅)을 번역해 넣음 → 동작 변화 0 가능

---

## 1. 대화별 권한 규칙 (1겹)

| 규칙 종류 | Claude Code | Codex app-server | OpenCode v2 (ACP) |
|---|---|---|---|
| 권한 모드 | `--permission-mode` default·acceptEdits·plan·auto·dontAsk·bypassPermissions → 가능 | `approvalPolicy`(untrusted·on-request·never·granular) + `sandbox`(read-only·workspace-write·danger-full-access) → 부분 (acceptEdits 없음) | configOptions `mode` = agent(build·plan) → 부분 |
| 도구 허용·금지 목록 | `permissions.allow/ask/deny` (`Bash(…)`, `PowerShell(…)`, `WebFetch(domain:…)`, `mcp__srv__tool`, `Agent(x)`) → 가능 | MCP만: `mcp_servers.<id>.enabled_tools/disabled_tools`, `tools.<t>.approval_mode` auto·prompt·writes·approve. 내장 도구는 `web_search=disabled`, `features.*` 켜고 끄기 → 부분 | `permissions:[{action, resource, effect: allow/ask/deny}]` (read·edit·shell·webfetch·websearch·skill·`<srv>_<tool>` …) → 가능 |
| 경로 제한 | `Read/Edit(//c/abs/**)`, `additionalDirectories` → 가능 | `sandboxPolicy.workspaceWrite.writableRoots`, permissions 프로필 filesystem read/write/deny(experimental) → 부분 (읽기 금지는 프로필만) | `external_directory` + edit/read 경로 패턴 → 가능 |
| 명령 패턴 | `Bash(git push *)` 와일드카드 → 가능 | execpolicy `prefix_rule(pattern, decision=allow/prompt/forbidden)` — 규칙 파일만, 대화별 경로 칸 없음 → 부분 | shell 패턴 `"git status *"`, 복합 명령 분해 검사 → 가능 |
| 네트워크 | WebFetch 도메인 규칙 (sandbox network는 Windows 미지원) | `networkAccess`, permissions 프로필 network.domains | webfetch 패턴 |
| 넣는 방법 | `--settings <파일 또는 JSON>` (명령줄 단계, user·project보다 위) | `thread/start` 타입 칸 + `config:{점.키: 값}` + `codex -c k=v app-server` + `turn/start` 덮어쓰기. 규칙 파일은 임시 `CODEX_HOME/rules/`만 | env `OPENCODE_CONFIG_CONTENT`(인라인 JSON) / `OPENCODE_CONFIG`(파일) / `OPENCODE_CONFIG_DIR` — 프로세스 단위 |
| 판정 | 가능 | 부분 | 가능 (실측 전) |

<Claude Code 근거>
- `--settings` 대상 키: permissions.allow/ask/deny/additionalDirectories/defaultMode, hooks, env, sandbox, allowedHttpHookUrls 등 Scope "Any file" 키 전부
    - src: https://code.claude.com/docs/en/settings#change-a-setting-for-one-session , https://code.claude.com/docs/en/settings-reference#settings-index
- 우선순위: managed > 명령줄(`--settings`) > local > project > user. 목록은 모든 단계를 합침, deny는 어느 단계든 이김
    - src: https://code.claude.com/docs/en/settings#settings-precedence , https://code.claude.com/docs/en/permissions#settings-precedence
    - caution: 덮어쓰기 아님. 사용자 `~/.claude` 의 allow도 합쳐짐 (11-24 결정 "agent 대화는 개인 설정 그대로"와 일치)
- 평가 순서: deny → ask → allow, 처음 맞는 규칙. 도구 이름만 쓴 deny는 도구를 맥락에서 아예 뺌
    - src: https://code.claude.com/docs/en/permissions#manage-permissions
- 경로 규칙: `//abs`, `~/`, `/path`(설정 출처 기준: 파일이면 그 파일 폴더, 인라인이면 작업 폴더), `./path`. Windows `C:\x` → `/c/x`
    - src: https://code.claude.com/docs/en/permissions#how-path-patterns-match
    - so-what: 번역기는 `//c/…` 절대형만 씀 (기준점 혼동 제거)
- MCP allow는 서버 이름 고정형만(`mcp__srv__*`), `mcp__*` allow는 무시
    - src: https://code.claude.com/docs/en/permissions#mcp
- sandbox: Windows 원본에서는 동작 안 함(WSL2만)
    - src: https://code.claude.com/docs/en/sandboxing
    - so-what: Acora에서 실질 경계 = 권한 규칙 + 훅

<Codex 근거>
- approvalPolicy·sandbox·sandboxPolicy 형태: C:`codex-rs/app-server-protocol/src/protocol/v2/shared.rs:229-245, 358-362`, C:`v2/permissions.rs:541-570`
- thread/start 칸(approvalPolicy·approvalsReviewer·sandbox·permissions·config·developerInstructions·dynamicTools): C:`v2/thread.rs:64-160`
- turn/start 덮어쓰기(이 턴과 이후 턴): C:`v2/turn.rs:181ff`
- `-c`는 `app-server` 앞에: C:`codex-rs/cli/src/main.rs:1291-1380`, O:`src/main/codex/structured/launch/codex-structured-launch-resolution.ts:216`
    - caution: `-c` 키는 점마다 쪼갬 → 점이 든 키는 인라인 테이블로 (O:`codex-structured-orca-hooks-off.ts:12-16`)
- MCP 도구 승인 모드 의미: C:`codex-rs/core/src/mcp_tool_call.rs:2805-2832` (auto = readOnlyHint 없으면 물음)
- execpolicy: https://learn.chatgpt.com/docs/agent-configuration/rules (developers.openai.com에서 308 이동). 설정 단계 폴더의 `rules/`만 읽음: C:`codex-rs/core/src/exec_policy.rs:61-63, 750-770`
    - 추정: `-c`·thread config 단계는 실제 폴더가 없어 규칙 파일 못 넣음
    - risk: 임시 `CODEX_HOME`은 로그인 정보(auth)도 같은 폴더라 함께 옮겨야 함 (추정, config-advanced 문서의 CODEX_HOME 내용 기준)
- "Codex has no edits-only mode": O:`src/shared/agent-launch/permissions/codex-permission-policy.ts:21-47`

<OpenCode 근거>
- v2 `permissions` 배열, 마지막 매칭이 이김, 매칭 없으면 ask, 기본값 전부 allow(`.env` 읽기만 ask): opencode `services/site/src/docs/content/permissions.mdx`
- env 주입 경로·우선순위: opencode `packages/cli/src/server-process.ts:122-134`, `packages/core/src/config.ts:300-397`
- caution: env는 프로세스 단위, `opencode acp` 하나가 여러 세션 처리 → 규칙이 다르면 대화마다 프로세스 따로, 또는 플러그인 `ctx.session.update({permissions})` (`build/plugins/server.mdx` "Permissions")
- limit: CONTENT 단계 deny가 프로젝트 규칙 뒤에 붙어 이기는지 미확인

---

## 2. 묻는 통로 (2겹)

| 항목 | Claude Code | Codex app-server | OpenCode v2 (ACP) |
|---|---|---|---|
| 통로 | stream-json `control_request` `can_use_tool` (`--permission-prompt-tool stdio`) | 서버→앱 요청 6종 | `session/request_permission` |
| 언제 | 훅·deny·ask·모드·allow가 정하지 못한 호출만 + AskUserQuestion·requiresUserInteraction MCP 도구는 항상 | 샌드박스 밖 명령, read-only에서 파일 변경, MCP 도구(승인 모드 따라), request_permissions 도구 | 규칙이 `ask`인 모든 action (MCP·하위 세션 포함) |
| 묻지 않는 것 | allow 규칙·모드가 허락한 호출 (→ PreToolUse 훅으로 봐야 함) | 샌드박스 안 명령, 파일 읽기, 호스팅 웹 검색 (추정: 요청 종류 없음) | allow 규칙 (기본값이 전부 allow) |
| 요청 모양 | `{tool_name, input, permission_suggestions, blocked_path, decision_reason, tool_use_id, …}` | `item/commandExecution/requestApproval {threadId, turnId, itemId, command, cwd, reason, proposedExecpolicyAmendment, …}` · `item/fileChange/requestApproval {…, grantRoot}` · `item/permissions/requestApproval` · `item/tool/requestUserInput {questions[]}` · `mcpServer/elicitation/request {serverName, _meta.codex_approval_kind:"mcp_tool_call"}` · `item/tool/call` | `{sessionId, toolCall, options:[{optionId, name, kind}]}` |
| 답 모양 | `{behavior:"allow", updatedInput?, updatedPermissions?}` / `{behavior:"deny", message, interrupt?}` | `{decision: accept·acceptForSession·decline·cancel·{acceptWithExecpolicyAmendment}}`, elicitation `{action: accept·decline·cancel}` | `{outcome:{outcome:"selected", optionId}}` / `{outcome:"cancelled"}`. 옵션 once·always·reject (reject_always 없음) |
| 외부 끝점 부르는 훅 | 있음: `type:"http"` 훅이 이벤트 JSON을 URL로 POST. 또는 제어 통로 `hook_callback` | 있음: command 훅(curl 등)만, http 훅 형식은 확인 못 함 | 있음: 플러그인(JS)에서 fetch (추정, 실행 안 함) |

<근거>
- Claude 평가 6단계·항상 묻는 도구: https://code.claude.com/docs/en/agent-sdk/permissions#how-permissions-are-evaluated
- Claude 요청·답 형태: https://code.claude.com/docs/en/agent-sdk/typescript#canusetool , #permissionresult
- Claude `updatedPermissions` 기록 위치 session·localSettings·projectSettings·userSettings: https://code.claude.com/docs/en/hooks#permission-update-entries
    - so-what: Acora가 "다시 묻지 않음"을 쓸 때 `destination:"session"`만 → 사용자 파일 안 건드림
- Claude 재연결 시 미해결 요청 재전송(`pending_permission_requests`): https://code.claude.com/docs/en/agent-sdk/typescript#sdkcontrolinitializeresponse
- limit: `--permission-prompt-tool stdio` 값 자체는 공식 문서에 없음 (SDK 내부 값, Acora는 이미 실사용 중)
- Codex 요청 6종: C:`app-server-protocol/src/protocol/common.rs:1952-1996`, 명령 승인 C:`v2/item.rs:71-88, 1692-1768`, 파일 변경 C:`item.rs:120-129, 1775-1795`, MCP 승인 경로 C:`core/src/mcp_tool_call.rs:1643-1985`
    - decline = 턴 계속, cancel = 턴도 중단
    - Orca 처리: O:`codex-server-request-disposition.ts:31-80`, MCP 승인 감지 O:`prompts/codex-mcp-tool-approval.ts:6-40`
    - caution: Codex 'ask' 모드에서 쓰기를 모두 묻게 하려면 sandbox=read-only 필요 (O:`codex-permission-policy.ts`)
- ACP 형태·"The Agent MAY request permission"(의무 아님): agentclientprotocol `docs/protocol/v1/tool-calls.mdx:135-252`
- OpenCode가 모든 permission.asked를 ACP로 보냄: opencode `packages/cli/src/acp/turn.ts`, `permission.ts`. always = 프로젝트 단위 영구 allow 저장 (permissions.mdx "Approvals")
    - so-what: Acora는 always 옵션을 쓰지 않고 once·reject만 답 (원본 하나 유지)

---

## 3. 훅

| 항목 | Claude Code | Codex | OpenCode v2 |
|---|---|---|---|
| 도구 실행 전 (막기) | PreToolUse: `permissionDecision` allow·deny·ask·defer, exit 2 | PreToolUse: deny·exit 2 (ask 미지원). 범위: Bash·exec_command·apply_patch·MCP, 호스팅 도구 제외 | `ctx.tool.hook("execute.before")` throw로 막음, `ctx.permission.hook("evaluate")`로 allow·ask·deny |
| 승인 직전 | PermissionRequest (호스트 묻기와 동시, 먼저 정한 쪽) | PermissionRequest: allow·deny, 안 정하면 보통 묻기 | (evaluate가 겸함) |
| 도구 실행 뒤 | PostToolUse, PostToolUseFailure, PostToolBatch | PostToolUse (결과 대체만) | `execute.after` (결과 수정) |
| 대화 시작·끝 | SessionStart, SessionEnd | SessionStart, SessionEnd | `ctx.event.subscribe()` 관찰만 |
| 답 끝 | Stop (막으면 계속 일함) | Stop | session idle 이벤트 관찰 |
| 기타 | UserPromptSubmit, PreCompact, Notification 등 30여 종 | UserPromptSubmit, Interrupt, Pre/PostModelRequest 등 14종 | session `prompt`·`context`(시스템 지시 주입), shell `create.before` |
| 훅 형식 | command · http · mcp_tool · prompt · agent | command (`commandWindows` 있음) | JS 플러그인 |
| 대화별 넣기 | `--settings`의 hooks (추정: 문서 표에 `--settings` 없음, Scope=Any file과 Orca 시험 fixture가 근거) · 제어 통로 initialize hooks | `-c`(SessionFlags 단계) 가능. 단 신뢰(`hooks.state` 해시) 또는 `--dangerously-bypass-hook-trust` 필요 | config `plugins:["절대 경로"]` 또는 `OPENCODE_CONFIG_DIR/plugins/` (프로세스 단위) |

<근거>
- Claude 이벤트·형식·http 응답 해석·`onFailure`·`allowedHttpHookUrls`: https://code.claude.com/docs/en/hooks#hook-events , #hook-handler-fields , #http-response-handling , #limit-http-hooks
- Claude PreToolUse allow로도 deny·ask 규칙은 못 넘음: https://code.claude.com/docs/en/permissions#precedence-among-rules-hooks-and-mods
- Claude 제어 통로 훅(`initialize.hooks` → `hook_callback`): https://code.claude.com/docs/en/agent-sdk/typescript#sdkcontrolinitializeresponse , 와이어 형태는 claude-agent-sdk-python `_internal/query.py:345-385, 695-710`
    - risk: 와이어 형태는 문서에 없는 SDK 내부 계약 → 바뀔 수 있음
- Codex 훅: https://learn.chatgpt.com/docs/hooks , SessionFlags 출처 C:`codex-rs/hooks/src/engine/discovery.rs:1072-1109`, 신뢰 생략 플래그 C:`codex-rs/utils/cli/src/shared_options.rs:61-64`
    - limit: 그 플래그가 `app-server` 하위 명령에 연결되는지 미확인
    - risk: Store판 PowerShell에서 훅 실행이 전부 실패 (openai/codex#47810, Orca 주석)
- OpenCode 훅 v1→v2 이름: opencode `build/plugins/migrate-v1.mdx`, `build/plugins/server.mdx`. `experimental.hook`(file_edited 등)은 찾지 못함 (제거 추정)
- Orca 방식 = Acora 원칙과 반대: Claude는 전역 `~/.claude/settings.json`에 command 훅을 써 넣음(O:`src/main/claude/hooks/hook-settings.ts`), Codex는 `~/.codex/hooks.json`에 씀(O:`src/main/codex/hooks/reconciliation/codex-real-home-hooks-json.ts`). 훅 스크립트는 curl로 `http://127.0.0.1:$ORCA_AGENT_HOOK_PORT/hook/<engine>` POST + 토큰 헤더(O:`src/main/agent-hooks/installation/scripts/hook-post-command.ts`)
    - so-what: 끝점·토큰 구조만 가져오고 설치 위치는 대화별 인자로 바꿈. PermissionRequest 서버 대기 122초·훅 timeout 130초 값 참고(O:`src/main/agent-hooks/server/claude-permission-hook-hold.ts`)

---

## 4. MCP · 스킬 · 시스템 지시 · 모델 · 이어 가기 · 중단 · 사용량 · Windows

| 항목 | Claude Code | Codex app-server | OpenCode v2 (ACP) |
|---|---|---|---|
| 사용자 MCP 대화별 | `--mcp-config` + `--strict-mcp-config` | `-c`/thread config `mcp_servers.<id>.command/args/env` 또는 `.url/http_headers` (사용자 서버에 합쳐짐, 같은 이름 충돌 주의) | session/new `mcpServers` (stdio·http, sse 거부). risk: 실제 범위는 디렉터리 단위 |
| Acora 앱 도구 (프로세스 안) | `type:"sdk"` 서버 + `mcp_message` (지금 방식) | `thread/start.dynamicTools` → `item/tool/call` 답 `{contentItems, success}` (experimental) | 없음 → Acora가 stdio·http MCP 서버를 띄워 넘김 |
| 스킬 | `--add-dir <폴더>` 안 `.claude/skills/`, `--plugin-dir` | `skills/extraRoots/set {extraRoots}` RPC, 또는 `.agents/skills` | config `skills:[경로]` (Orca 방식), `/skillid` |
| 시스템 지시 | `--append-system-prompt[-file]` / `--system-prompt` (실행 중 변경 불가) | `developerInstructions`(덧붙임) / `baseInstructions`(교체). 이어 가기 땐 처음 것 유지 | ACP로 못 넣음(capability 미광고). config `instructions` 또는 `OPENCODE_CONFIG_DIR/AGENTS.md`(Orca), 플러그인 `context` 훅 |
| 모델 목록 | 제어 `initialize` 응답 `models[]` (value·displayName·supportedEffortLevels) | `model/list` (id·displayName·supportedReasoningEfforts·defaultReasoningEffort·isDefault) | session/new 응답 configOptions의 model·effort. 세션 전 조회 없음(#65632) |
| 이어 가기 | `--resume <id>`, `--session-id`, `--fork-session`. `-p` resume은 권한 모드 복원 안 함 | `thread/resume`, `thread/fork` (같은 덮어쓰기 칸) | session/load(재생)·resume·fork |
| 중단 | 제어 `interrupt` (`cancel_queued`) | `turn/interrupt {threadId, turnId}`, `turn/steer` | `session/cancel` (대기 승인은 cancelled로 답해야 함) |
| 사용량·한도 | result `total_cost_usd`·`usage`, stream `rate_limit_event`(utilization·resetsAt) | `account/rateLimits/read`(primary·secondary usedPercent·resetsAt), `thread/tokenUsage/updated`, `account/rateLimits/updated` | `usage_update{used,size,cost}`, 오류 `provider.rate-limit` + `retryAfterMs` (한도 % 없음) |
| Windows | 지원 (sandbox만 미지원) | 지원 + 자체 Windows 샌드박스(elevated·unelevated·mxc), Orca 실사용 | 바이너리 있음. ACP session/new 멈춤 #64686(open, high), 드라이브 루트 오류 #62551(open) |

<근거>
- Claude: https://code.claude.com/docs/en/cli-reference#cli-flags , https://code.claude.com/docs/en/skills#load-skills-from-a-directory-outside-the-project , https://code.claude.com/docs/en/agent-sdk/typescript#modelinfo , #sdkratelimitevent , #sdkcontrolinterruptresponse
- Codex: MCP 형식 C:`codex-rs/config/src/mcp_types.rs:658-690`, Orca 충돌 회피 O:`src/main/bots/bot-tools-codex.ts:25-50`, dynamicTools C:`codex-rs/protocol/src/dynamic_tools.rs:13-43` + C:`item.rs:1807-1840`, 스킬 C:`codex-rs/ext/skills/src/host_roots.rs:109-178`, model C:`v2/model.rs:55-195`, resume C:`thread.rs:380, 576`, interrupt C:`turn.rs:374-377`, 한도 C:`v2/account.rs:371-921`, 이어 가기 지시 유지 O:`codex-structured-thread-open.ts:105`
- OpenCode: capabilities opencode `packages/cli/src/acp/service.ts`, MCP 등록 `sessions.ts`, 모델 `config-option.ts`, usage `turn.ts`·`translate.ts`, Windows 이슈 #64686·#62551, Orca 지시 주입 O:`src/main/opencode/opencode-instructions-config-dir.ts`

---

## 5. 판정: 엔진 후보 조건 (3-1)

| 엔진 | 규칙 번역 (1겹) | 신호 통로 (2겹) | 판정 |
|---|---|---|---|
| Claude Code | 가능 (모드·allow/ask/deny·경로·명령·MCP·도메인) | 가능 (can_use_tool + http 훅·hook_callback) | 통과 |
| Codex | 부분 (모드·샌드박스·쓰기 폴더·MCP 도구별 승인·내장 도구 끄기 / 도구 이름 목록·대화별 명령 규칙 파일 안 됨) | 가능 (명령·파일 변경·MCP 승인 요청 + PreToolUse 훅) | 통과 |
| OpenCode v2 | 가능 (패턴 규칙, 단 프로세스 단위) | 가능 (request_permission + 플러그인) | 조건은 통과, Windows 동작 미확인 |

<Codex에서 1겹으로 못 하는 규칙 → 2겹 처리>
- 명령 금지 패턴 (예: `*localhost*/api/*`)
    - how 1: sandbox=read-only로 모든 쓰기·네트워크 명령이 승인 요청을 거치게 → Acora가 commandExecution 요청을 규칙으로 즉시 decline (manual 모드에 적합)
    - how 2: workspace-write(auto)에서는 샌드박스 안 명령을 묻지 않음 → PreToolUse 훅 필요 (신뢰 생략 플래그 미확인 = 최대 미검증 항목)
- acceptEdits: 대응 모드 없음
    - how: read-only + Acora가 fileChange 요청 중 작업 폴더 안 경로는 자동 accept, 명령은 카드 (추정: 2겹으로 정확히 재현)
- Acora 모드 대응안 (Orca 대응표 기반 추정)

| Acora 모드 | approvalPolicy | sandbox | 2겹 |
|---|---|---|---|
| manual | on-request | read-only | 모든 요청 = 규칙 → 카드 |
| acceptEdits | on-request | read-only | 폴더 안 fileChange 자동 accept |
| auto | on-request | workspace-write + approvalsReviewer auto_review | 샌드박스 밖만 요청 |
| plan | never | read-only | (쓰기 실패) limit: Codex 계획 모드 칸 미확인 |

<두 번째 엔진 = Codex 권고>
- why
    - Windows: Orca가 app-server를 Windows에서 실사용 (O:`codex-app-server-session.ts:103` windowsHide, Windows job 파일). OpenCode는 ACP 시작 자체가 Windows에서 멈추는 버그 open
    - 대화별 설정이 프로세스가 아니라 thread 단위 칸 → Acora "대화 = 세션" 구조와 맞음. OpenCode는 env가 프로세스 단위
    - 앱 도구: dynamicTools = 지금 Claude의 `type:"sdk"` 서버와 같은 "프로세스 안 처리" 구조. OpenCode는 별도 MCP 서버를 띄워야 함
    - 모델 목록·한도 %: 전용 API 있음 (Acora 4-4 "사용량 80% 경고"에 필요한 usedPercent·resetsAt). OpenCode는 한도 % 없음
- risk
    - experimental 칸 의존: dynamicTools, requestUserInput, permissions 프로필, granular 승인 → 버전 고정 + 시작 시 initialize capabilities 확인
    - 웹 검색·파일 읽기는 묻지 않음 → manual 모드도 `web_search="disabled"` 또는 "허용"으로 고정해야 함 (Claude와 동작 차이 발생 지점)
    - 훅 신뢰: 대화별 훅이 신뢰 해시나 생략 플래그 없이는 안 돎. Store판 PowerShell 훅 실패(#47810)
    - 사용자 MCP와 합쳐짐: `-c mcp_servers.*`는 사용자 config.toml 서버에 더해짐, 같은 이름 충돌 시 스레드 전체 깨짐 → 이름 접두어(`acora_`) 필수
    - 임시 CODEX_HOME 쓰면 로그인 정보 이동 문제 → 쓰지 않는 쪽 권고, 규칙은 thread 칸 + 2겹으로
- OpenCode로 바꾸는 조건 (kill-switch)
    - 진짜 Codex P5 평가에서 승인 요청이 안 오거나(read-only + on-request) dynamicTools가 Windows에서 안 돌면 → OpenCode, 단 #64686 해결 버전 확인이 선행

---

## 6. Claude 쪽 P3 계획 (동작 변화 0)

<유지하는 인자 (지금 그대로)>
- `-p --output-format stream-json --input-format stream-json --verbose --replay-user-messages --include-partial-messages`
- `--permission-prompt-tool stdio` (2겹 승인 카드 통로)
- `--permission-mode <auto|manual|acceptEdits|plan>` / 'claude'면 생략 (`claude.mjs` permMode)
    - caution: `-p --resume`은 저장된 모드를 복원하지 않음 → 지금처럼 띄울 때마다 넘김 (https://code.claude.com/docs/en/cli-reference#cli-flags)
- `--append-system-prompt`, `--mcp-config` (sdk acora), `--model`, `--effort`, `--add-dir`, `--resume`/`--session-id`

<새로 넣는 것: `--settings` 하나 (대화마다)>
- 형태: 인라인 JSON 문자열 (지금 `llm.mjs` ISOLATE_ARGS와 같은 방식). 32KB 명령줄 한도 넘으면 `%APPDATA%\Acora\data\run\<convId>.settings.json` 임시 파일로
    - caution: 대화 세션 인자에 `--settings`가 두 번 들어가지 않게 한 곳에서 합침 (두 번 줄 때 동작 미확인)
- 번역표 (rules.json → settings)

| rules.json | `--settings` 키 | 비고 |
|---|---|---|
| 금지 목록 (지금 `DENY_RULES`: localhost API 명령, Acora 설정 파일 쓰기) | `permissions.deny` | `--disallowedTools`와 같은 효과, 원본만 rules.json으로 옮김. 이행기엔 둘 다 둬도 무해 (deny 합쳐짐) |
| 허용 목록 (지금 `AUTO_TOOLS` `--allowedTools mcp__acora__…`) | `permissions.allow` (`mcp__acora__<tool>` 정확한 이름) | `mcp__*` 같은 와일드카드 allow는 무시됨 |
| "항상 묻기" 규칙 (새로) | `permissions.ask` | auto·acceptEdits 모드에서도 카드로 옴 |
| 폴더 밖 수정 금지 | `permissions.deny: ["Edit(//c/**)"]` + `allow: ["Edit(//c/<agent폴더>/**)"]` 식은 불가 (deny가 이김) → `Edit` 경로는 ask로, 또는 PreToolUse 훅 | 추정: 폴더 밖 금지는 "deny + 예외"가 안 되므로 2겹(훅)으로 |
| 읽기 허용 폴더 | `permissions.additionalDirectories` | 지금 `--add-dir`과 같음 (스킬 폴더 로드 효과 때문에 `--add-dir` 유지) |
| 권한 모드 | 지금처럼 `--permission-mode` (settings `defaultMode`로 옮기지 않음) | 'claude' = 사용자 defaultMode 따름 유지 |

- 경로는 `//c/…` 절대형만 생성 (`/path`는 설정 출처 기준이라 혼동)

<훅 (hooks.json → 2겹)>
- 원칙: hooks.json에 항목이 있을 때만 그 이벤트를 등록 (없으면 지금과 완전히 같음)
- 1안 (권고): `--settings`의 `hooks`에 `type:"http"` 훅 하나 → `http://127.0.0.1:<Acora 포트>/hook/claude`
    - `allowedHttpHookUrls`에 그 URL 하나, 토큰 헤더 `X-Acora-Hook: $ACORA_HOOK_TOKEN` + `allowedEnvVars`, 토큰은 대화 프로세스 env에만 (claudeEnv)
    - Acora 서버: 끝점에서 hooks.json 스크립트 실행 → PreToolUse면 `hookSpecificOutput.permissionDecision` 반환
    - `onFailure`: PreToolUse 금지 훅은 `"block"` (Acora가 죽으면 막힘), 알림성 훅은 기본값(비차단)
    - why: 공식 문서 기능, 스크립트·셸 불필요(Windows 셸 문제 없음)
    - caution: 지금 `DENY_CMDS`는 AI가 명령으로 localhost API를 부르는 것만 막음. 훅 끝점은 Claude Code 본체가 부르므로 영향 없음. 단 끝점은 화면 비밀값과 별개 토큰으로 지킴 (AI가 env를 읽어 끝점을 부르는 경우 대비: 끝점은 판정만 하고 설정을 바꾸지 않게)
- 2안: 제어 통로 `initialize` 요청에 `hooks` → `control_request hook_callback`에 답 (포트·토큰 불필요)
    - risk: 와이어 형태가 문서에 없음. 1안이 막힐 때만
- 묻기와의 관계: 승인 카드는 지금처럼 `can_use_tool`. 훅이 판정한 호출은 카드까지 안 옴 (순서: 훅 → deny → ask → 모드 → allow → can_use_tool)
- "다시 묻지 않음"을 Acora가 반영할 때 `updatedPermissions`의 destination은 `"session"`만

<모델·사용량>
- `models()`: 제어 `{type:"control_request", request:{subtype:"initialize"}}` 응답의 `models[]` → value·displayName·supportedEffortLevels. 고정 목록 대체
    - limit: SDK 없이 stream-json에서 initialize를 직접 보낸 적 없음 → P3 첫 진짜 시험 항목
- 사용량: `rate_limit_event`(utilization·resetsAt) 읽기 추가, result의 `total_cost_usd`는 지금처럼

<P3 시험 항목 (진짜 claude 최소 호출)>
1. `--settings`의 `permissions.deny`가 `--disallowedTools`와 같은 결과 → verify: localhost API 명령 거부
2. `permissions.ask` 규칙이 auto 모드에서 can_use_tool로 옴 → verify: 승인 카드 생성
3. http 훅이 `--settings`로 돎 (문서 표에 없는 부분) → verify: 끝점 수신 + deny 반환 시 도구 막힘
4. initialize 응답 `models[]` 수신
5. 기존 시험 전부 + workflow_eval·재개 확인

---

## 7. limit (확인 못 한 것, 영향 큰 순)

- Codex: `--dangerously-bypass-hook-trust`가 `app-server`에 연결되는지 / thread config `hooks.*`가 `-c`와 같은 단계인지 → auto 모드 명령 금지 규칙의 성립 여부
- Codex: `ToolCallMcpElicitation` 설정 키·기본값 (MCP 승인이 elicitation으로 올지 requestUserInput으로 올지)
- Codex: `"untrusted"` 승인 정책이 app-server에서 동작하는지 (프로토콜엔 있고 config 문서엔 미지원)
- Claude: `--settings` hooks·allow가 폴더 신뢰 대기를 받는지, `--settings` 두 번 줄 때 합쳐지는지
- Claude: `--setting-sources`에서 user를 빼면 user deny도 빠지는지 (sandbox 문서로 추정)
- OpenCode: v2.4.x Windows에서 session/new 동작, CONTENT deny 우선 여부, `instructions` 반영 여부(Orca 주석과 문서 충돌)
- 공통: 진짜 엔진 실측 없음 (시험 금지 조건)
