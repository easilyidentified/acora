# 엔진 중립 빌드 v1 (11-30 밤 확정) — GPT(Codex)만 쓰는 사람도 막힘 없이

시안: Plugins https://claude.ai/artifact/R2WNkwvmQ9E3qqN2MLTgCu · 사용 중 개선 https://claude.ai/artifact/2BRB7MPGz9ApDUwvirZNoG · 첫 실행 UX https://claude.ai/artifact/ERw1ae9rrfvGWWW1so95mT
앞 설계: [storage-engine-v0.md](storage-engine-v0.md) (엔진 연결층 P3·P4) · [engine-capabilities-p0.md](engine-capabilities-p0.md) (Claude·Codex·OpenCode 비교)
작업 방식: 구현 = Fable 모델, 조사 = 낮은 모델. Orca(stablyai/orca)·openai/codex 코드를 레퍼런스로 근거(파일:줄)를 남긴다. 단계마다 `/물구멍오류탐색` 점검 → 리뷰 → 고침 → 시험 → main 병합 → 앱 재시작

## 1. 줄기와 단계

| 줄기 | 단계 | 할 일 | 끝 기준 |
|---|---|---|---|
| Z 바탕 | Z1 | 화면 API 호출 함수(`src/slots/awUtil.js` api) 한 곳에서 쓰기 요청(PUT·POST·DELETE·PATCH)에 `uiHeaders()`를 자동으로 붙임. 각 호출 자리에 따로 붙인 것은 정리 | 바탕화면 앱 조건(비밀값 필요)에서 Automation 켜기·지금 실행·Bots 켜기 성공 + 쓰기 요청을 훑는 시험 |
| | Z2a | 동작 안 바꾸는 정리: 화면의 엔진 이름은 엔진 목록(`GET /api/engines`의 label)에서 · 설치된 엔진이 없을 때 기본값 = 설치된 첫 엔진(없으면 첫 실행 창) · 엔진 연결층 밖 'claude' 약 150곳을 분류한 표(§3)를 이 문서에 남김 | Claude 인자 골든(`tests/fixtures/claude-args-golden.json`) 동일 + 전체 시험 앞뒤 같음 |
| | Z2b (C1과 함께) | §3 '엔진 동작' 칸을 번역기로 옮김: 권한 규칙 번역(데이터 폴더 보호 = Codex 쓰기 허용 폴더, 못 지키면 그 엔진 대화 시작 안 함) · 병렬 단계 지시 · 도구 이름이 든 지시문 · 외부 도구 이름 풀어 읽기 | 가짜 Codex만 상태로 전체 시험 통과 + Claude 골든 동일 |
| S 시작 | S1 | 시작 입력칸: Composer에 '접힘'(아래 줄 숨김, 늘 접힘 — 쓴 글·칩은 칸에 그대로). 새 탭·첫 화면·agent 페이지 위쪽이 같은 부품. 새 탭 내용 = '무엇을 맡길까요' + 접힌 입력칸 + [agent 만들기] [Workflows 둘러보기]. 보내면 새 대화(새 탭 = 기본 비서, agent 페이지 = 그 agent). 대화 만들기 API가 Mode·엔진·모델·생각 깊이를 함께 받음 (검사 = `/opts`와 같은 함수) | 첫 실행 UX 2·3번 장, 개선 시안 5번 장 |
| | S2 | 엔진 줄: 첫 실행 창(`desktop/onboarding.html`)을 엔진 줄 목록으로. 엔진마다 '찾기·설치·로그인·상태' 약속 하나 (Claude = 지금 `desktop/claude.cjs`를 옮김, Codex = 새로). 하나라도 준비되면 [시작]. 설정에 같은 줄. 시작 조건(`desktop/main.cjs`)도 '엔진 하나라도 준비' | 첫 실행 UX 1·1-a·5번 장 · desktop_smoke 4상태(Claude만·Codex만·둘 다·없음) |
| C GPT | C1 | Codex 번역기 `server/engines/codex/` (app-server): 이벤트 → 공통 약속 · 규칙 → 승인·격리 설정 · 묻는 통로 · 앱 도구 · MCP · 스킬 · 이어 가기 · 멈추기 · 모델 · 사용량 · complete · 가짜 Codex(`tests/fake-codex.mjs`) | 가짜 Codex로 engine_contract 같은 항목 통과 |
| | C2 | Codex 설치·로그인 (S2 엔진 줄) | 상태가 바르게 보임 |
| | C3 | 진짜 Codex 확인 (계정 생기면) | 같은 문장으로 Claude와 같은 결과 |
| P Plugins | Q0 | 확인: `claude plugin list --available --json` 모양 · `claude mcp list` 시간 · enable 뒤 다음 대화 반영 · synced 범위 | 출력 예시를 `tests/fixtures/`에 |
| | Q1 | 사용 중: 엔진 약속에 `inventory()`·`setEnabled()` (Claude = `claude plugin list --json`·`claude mcp list`·`~/.claude/skills`, 켜고 끄기 = `claude plugin enable/disable`) · 합치기·묶기 규칙(Plugins 시안 8번 장) · 화면 1·2·6·7번 장 · 계정 소유(synced·claude.ai 커넥터) = [claude.ai에서 관리 ↗] · 목록은 매번 읽고 연결 상태만 '몇 분 전 확인'과 함께 마지막 결과 | 이 PC 실제 목록이 시안처럼 |
| | Q2 | 둘러보기 + 추가 (엔진 마켓 · MCP 레지스트리 · 앱에 든 추천 커넥터 목록 · Acora 묶음에 추가 · 업데이트 표시) | Plugins 1번 장 |
| | Q3 | 자세히 보기 팝업·전체 화면·계정 커넥터 팝업 · [Ask] (A2 고르기 부품) | Plugins 3·4·6번 장 |
| | Q4 | 권한 탭 (Acora에서 추가한 MCP, 도구별 allow/ask/deny) | Plugins 5번 장 |
| | Q5 | GPT 쪽 inventory·setEnabled · Codex 공식 목록 · '다른 모델에서도 쓰기'(원본 가리키기 `links`) | 두 엔진 라벨 |
| U 개선 | A1 | 복사→붙여넣기: 글 입력칸 Ctrl+V = 인용 칩(`clipToPart`) · 캔버스 Ctrl+V = 노드 덧붙이기(골라진 채, 되돌리기 한 번) · 캔버스 Ctrl+C | 개선 시안 1번 장 |
| | A2 | 'agent → 대화 고르기' 부품 하나 (Ask와 같이) · 붙이는 길(`acora:attach`) 하나에 칩+글 · 조각 종류에 '인용' | 다른 agent 대화에 칩 |
| | A3 | Automation 화면: workflow 전체 + 전용 대화 (아티팩트 보기 배치 재사용) · AI 수정 = 제안 카드 [적용] | 개선 시안 3번 장 |

## 2. 순서

```
Z1 → Z2a (main)
 ├─ wt 1: S1 → A1 → A2
 ├─ wt 2: C1(+Z2b) → C2
 └─ wt 3: Q0 → Q1 → Q2 ∥ Q3 → Q4
그다음: S2 → A3 → Q5 → C3
```

## 3. 'claude' 분류표 (Z2a에서 채움)

| 종류 | 처리 |
|---|---|
| 주석·문서 | 그대로 (뜻이 틀린 것만 고침) |
| 화면 글자 | 엔진 목록 label에서 |
| 기본값 | 엔진이 적힌 대화는 그대로, '없을 때'만 설치된 첫 엔진 |
| 저장된 값 (`by:'claude'`, Mode 'claude', `engines\claude`) | 바꾸지 않음 (내부 이름. 화면 글자만) |
| 엔진 동작 | Z2b에서 번역기로 |

### 3-1. Z2a에서 한 것 (12-01)

- 화면 글자 (고친 뒤 'claude' 글자 없음): 설정 기본 Mode 'Claude Code 설정' → '엔진 기본 설정' · Mode 설명 'Claude가 권한 판단을 맡음' → 'AI가 권한 판단을 맡음' (설정·입력칸 = `MODE_ITEMS` 원본 하나) · 입력칸 Mode 메뉴 아래 줄 = 엔진 목록 label + ' 설정을 따름' (`engineLabel`) · 'Claude 연결 설정' → '엔진 연결 설정' (내 메뉴·설정·트레이) · Workflows 도우미 오류 'Claude가 연결되지 않았어요.' → '엔진이 연결되지 않았어요.' · `server/agents/acora-help.md` 같은 글자 3줄
- 기본값: `pickEngine` 끝 값 = 설치된 첫 엔진(등록 순서), 아무것도 설치 안 됐을 때만 `claude`. `GET /api/engines`에 `default` (화면 AiPick이 안 골랐을 때 보이는 엔진 = 서버가 쓰는 엔진). 엔진이 안 적힌 옛 대화 = claude 그대로
- 저장된 값·엔진 동작: 손대지 않음. 엔진 동작은 아래 표의 Z2b·S2·Q1·Q5 줄에서

### 3-2. 분류 (파일:줄은 12-01 Z2a 뒤 기준)

'claude' 글자가 든 줄 184개 (대소문자 무시, `src`·`server`·`desktop`·`shared`·`server.mjs`, 번역기 `server/engines/claude/` 제외): 주석·문서 58 · 화면 글자 10 · 기본값 8 · 저장된 값 41 · 엔진 동작 67

| 파일:줄 | 종류 | 처리 |
|---|---|---|
| `desktop/claude.cjs`:1·3·4·5·11·12·26·29·33·34·38·39·40·41·46·52·53·55·64·69·72·89·132·153·156·161·163·166 | 엔진 동작 | S2: 찾기·설치·로그인·상태 = 엔진 줄 약속 하나로 옮김 (Claude 것) |
| `desktop/main.cjs`:2·4·6·14·32·45·47·50·86·164·166·167·169·251·257·267·327 | 엔진 동작 | S2: 시작 조건(Claude 준비됨)·서버 환경(CLAUDE_BIN·API 키)을 "엔진 하나라도 준비"로 |
| `desktop/main.cjs`:302 | 저장된 값 | 그대로 (IPC 이름) |
| `desktop/onboarding.html`:51·56·58·80·81·82·114·125·126·127 | 화면 글자 | S2: 첫 실행 창을 엔진 줄 목록으로 (지금은 Claude 전용 글자) |
| `desktop/preload.cjs`:21 | 저장된 값 | 그대로 (openClaudeSetup 함수·IPC 이름) |
| `server.mjs`:267 | 주석·문서 | 그대로 |
| `server/agents/apptools.mjs`:2·32·36·40 | 주석·문서 | 그대로 |
| `server/agents/apptools.mjs`:39·104 | 엔진 동작 | Z2b: 앱 도구 처음부터 싣기 표시(_meta anthropic/alwaysLoad)를 번역기로 |
| `server/agents/apptools.mjs`:55 | 엔진 동작 | Z2b: 지시문 속 엔진 이름 (APP_TOOLS_PERSONA) |
| `server/agents/artifact-guide.md`:3 | 엔진 동작 | Z2b: 엔진에 주는 지침 글 속 엔진 이름 (artifact_guide 도구 답) |
| `server/agents/workspace.mjs`:104·697·709·712 | 저장된 값 | 그대로 (plan.by 'claude') |
| `server/agents/workspace.mjs`:131 | 엔진 동작 | Z2b: groupText 병렬 단계 지시 (서브 agent·Agent 도구)를 번역기로 |
| `server/agents/workspace.mjs`:189 | 저장된 값 | 그대로 (Mode 값 'claude') |
| `server/agents/workspace.mjs`:369·396·416·420·971·1035·1119·1175·1176 | 주석·문서 | 그대로 |
| `server/automations.mjs`:5 | 주석·문서 | 그대로 |
| `server/capabilities.mjs`:4·11 | 엔진 동작 | Z2b: 규칙·훅 글 = Claude 문법 (BASE_RULES·rules.json·hooks.json) → 엔진별 번역 |
| `server/capabilities.mjs`:14·17·18·35·176 | 주석·문서 | 그대로 |
| `server/capabilities.mjs`:47·56 | 저장된 값 | 그대로 (rules.json mode 'claude') |
| `server/engines/engine.mjs`:7·13·37·39·49·50 | 주석·문서 | 그대로 (고르는 순서 설명은 고침) |
| `server/engines/engine.mjs`:53 | 저장된 값 | 그대로 (Mode 값 'claude' = 엔진 기본) |
| `server/engines/engine.mjs`:56 | 기본값 | 고침: pickEngine 끝 값 = 설치된 첫 엔진, 아무것도 없을 때만 DEFAULT_ENGINE. 옛 대화(엔진 안 적힘) = claude 그대로 |
| `server/engines/index.mjs`:5·7 | 기본값 | 그대로 (번역기 등록. 등록 순서 = 설치된 첫 엔진을 고르는 순서) |
| `server/engines/mcp.mjs`:2 | 주석·문서 | 그대로 |
| `server/engines/tools.mjs`:1·3 | 주석·문서 | 그대로 (공통 도구 이름 = Claude Code 도구 이름이라는 약속. Z2b에서 Codex 번역기가 이 이름으로 맞춤) |
| `server/plugins.mjs`:2·7 | 주석·문서 | 그대로 (2번 줄만 뜻 고침: capabilities forSession) |
| `server/plugins.mjs`:6·8·18·50·129·153·165·181·192·193 | 엔진 동작 | 그대로: 받는 플러그인 형식 = Claude Code 플러그인 형식 (Q5에서 Codex 공식 목록 더함) |
| `server/settings.mjs`:2·41 | 주석·문서 | 그대로 |
| `server/settings.mjs`:9 | 저장된 값 | 그대로 (Mode 값 'claude') |
| `server/store/migrations.mjs`:6 | 주석·문서 | 그대로 |
| `server/store/paths.mjs`:1 | 주석·문서 | 그대로 |
| `server/store/repo.mjs`:10 | 저장된 값 | 그대로 (engines\claude\sessions.json 경로) |
| `server/uisecret.mjs`:2 | 주석·문서 | 그대로 |
| `server/wfcommunity.mjs`:91 | 저장된 값 | 그대로 (plan.by 'claude') |
| `server/wfhelper.mjs`:3·30 | 주석·문서 | 그대로 (claudeReady = 안쪽 이름) |
| `server/wfhelper.mjs`:6·71 | 저장된 값 | 그대로 (오류 이름. 글자는 "엔진이 연결되지 않았어요."로 고침) |
| `shared/wfpack.mjs`:62 | 주석·문서 | 그대로 |
| `src/apps/PluginsPage.jsx`:8·10·13 | 주석·문서 | 그대로 |
| `src/apps/PluginsPage.jsx`:17·232·233 | 엔진 동작 | Q1: 계정 소유 커넥터 = 엔진 줄의 [계정에서 관리] (지금은 claude.ai 커넥터 줄 고정) |
| `src/apps/PluginsPage.jsx`:230 | 저장된 값 | 그대로 (선택자 이름) |
| `src/apps/host.js`:146 | 주석·문서 | 그대로 |
| `src/slots/AgentWorkspace.jsx`:85·497·498 | 저장된 값 | 그대로 (Mode 값. 글자는 "엔진 기본 설정"으로 고침) |
| `src/slots/AgentWorkspace.jsx`:106·496·607·653 | 주석·문서 | 그대로 (뜻이 틀린 줄만 고침: Mode 설명) |
| `src/slots/AgentWorkspace.jsx`:339·423·560·591 | 저장된 값 | 그대로 (preload 함수 이름. 글자는 "엔진 연결 설정"으로 고침) |
| `src/slots/AgentWorkspace.jsx`:631 | 주석·문서 | 그대로 |
| `src/slots/AiPick.jsx`:15 | 기본값 | 고침: 안 골랐을 때 = 서버 default(pickEngine), 못 받았을 때만 claude |
| `src/slots/ApprovalCard.jsx`:8·11 | 주석·문서 | 그대로 |
| `src/slots/ApprovalCard.jsx`:16·17 | 엔진 동작 | Z2b: 외부 도구 이름 풀어 읽기 (mcp__claude_ai_… → 서비스·동작)를 번역기 쪽으로 |
| `src/slots/ChatMessage.jsx`:89 | 주석·문서 | 그대로 |
| `src/slots/Composer.jsx`:10·16·59 | 주석·문서 | 그대로 (뜻이 틀린 줄만 고침: Mode 순서) |
| `src/slots/Composer.jsx`:30·61·169 | 저장된 값 | 그대로 (Mode 값. 글자는 엔진 목록 label + " 설정을 따름") |
| `src/slots/Composer.jsx`:42 | 기본값 | 그대로 (엔진이 안 적힌 옛 대화 = claude, 주석 붙임) |
| `src/slots/Plan.jsx`:32·786 | 주석·문서 | 그대로 |
| `src/slots/Plan.jsx`:449·456·527·539·540·541·543·544·619·642·651·656·665·708 | 저장된 값 | 그대로 (plan.by 'claude' = AI가 세운 할 일 · data-by 선택자. 글자는 이미 'AI 할 일') |
| `src/slots/composer.css`:1 | 주석·문서 | 그대로 |
| `src/slots/engines.js`:34·45·46 | 기본값 | 그대로 (목록을 못 받았을 때·시험 고리의 뒤 값 = 옛 데이터 claude) |
| `src/slots/plan.css`:98 | 주석·문서 | 그대로 |
| `src/slots/plan.css`:137 | 저장된 값 | 그대로 (클래스 이름) |

'claude' 글자는 없지만 엔진(Claude)에 맞춘 줄 5개:

| 파일:줄 | 종류 | 처리 |
|---|---|---|
| `server/agents/workspace.mjs`:134 | 엔진 동작 | Z2b: groupText 병렬 단계 지시문 본문 |
| `server/agents/workspace.mjs`:341 | 엔진 동작 | Z2b: Automation 전용 대화 지시문 속 도구 이름 |
| `server/agents/apptools.mjs`:53 | 엔진 동작 | Z2b: 지시문 속 내장 도구 이름 (APP_TOOLS_PERSONA) |
| `server/capabilities.mjs`:44 | 엔진 동작 | Z2b: 앱 자체 규칙 = Claude 규칙 문법 (Bash(…)·Write(…)) → 엔진별 번역 (데이터 폴더 보호) |
| `desktop/main.cjs`:330 | 엔진 동작 | S2: 시작 조건 |

## 4. 결정 (물구멍 점검 반영)

- 시작 입력칸은 늘 접힘 (예외 없음)
- 대화 전 Mode·모델 = 대화 만들 때 함께 (임시 저장소 없음)
- Automation 화면 AI 수정 = 제안 카드 [적용] (AI가 편집기를 직접 고치는 통로 없음)
- 칩·글은 붙이는 길 하나
- 계정 소유 = 계정에서 관리 (조건부 아님)
- 저장된 값 이름은 바꾸지 않음

## 5. 시험

- 엔진 바꿔 가며 전체 시험: 가짜 Claude만 / 가짜 Codex만 / 둘 다 (C1에서 추가)
- 진짜 호출: Claude는 Q4 한 번, Codex는 C3 한 번
- 메모리 1.5GB 이하면 화면 시험 시작 안 함. 동시 작업 폴더는 TEST_PORT·TEST_CDP를 달리 하고 화면 전체 시험은 병합 때 한 줄로

## 6. 단계별 만든 것

### S1 만든 것 (12-01)

- 접힘 = `Composer`의 `fold` (새 부품 아님). 아래 줄은 입력칸 안에 초점이 있을 때만, 초점이 다른 곳으로 가거나 바깥을 누르면 늘 접힘 (글·칩은 칸에 그대로)
- 시작 입력칸 = `src/slots/StartComposer.jsx` 하나: 새 탭(`blank`) · 첫 화면(탭 없음) · agent 페이지 위쪽(옛 '새 대화' 글 칸 + 시작 버튼 자리). 새 탭·첫 화면 = `StartScreen`('무엇을 맡길까요' + 입력칸 + [agent 만들기] [Workflows 둘러보기])
- 보내기 = `AgentWorkspace.startConv` 한 길: 대화 만들기(고른 값 함께) → 탭 열기 → 첫 글(조각 포함) 또는 workflow. 새 탭·첫 화면 = 기본 비서(projectId 없음), agent 페이지 = 그 agent
- 대화 전 고른 값 = StartComposer state에만 (임시 저장소 없음). `POST /api/convs`가 `permMode·engine·model·effort`를 받음. 검사 = `checkMode`·`checkOpts` (PUT `/mode`·`/opts`와 같은 함수, 사본 없음)
- 대화 전 보이는 기본값 = `GET /api/convs/defaults` (서버가 대화를 만들 때 쓰는 `engineFor`·`aiOpts` 그대로 → 화면에 같은 계산을 두지 않음)
- 대화 전 붙인 파일 = 칩으로 들고 있다가 보낼 때 그 대화에 올림 (`uploadPart`, 대화 화면 올리기와 같은 함수)
- 시험: `composer_ui` S1 5개 · `perm_api` P23 · `tabs_ui`·`shell_nav_ui`·`agent_ui` 기대값(빈 화면 → 시작 화면)

### A1 만든 것 (12-01)

- 클립보드 형식은 그대로 하나: `partToClip` 글 ↔ `clipToPart` (조각 검사 KINDS를 다시 거침). 새 형식·새 통로 없음
- 글 입력칸 Ctrl+V (`Composer` onPaste): 파일 = 올리기(옛 그대로) · 조각 글 = 칩(`addPart`, `acora:attach`와 같은 함수) · 그 밖 = 보통 붙여넣기. 시작 입력칸도 같음
- 캔버스 Ctrl+V (`Plan.jsx` Editor onPaste): workflow 조각이면 `pasteInto`(= `pastePlanDraft`가 쓰던 덧붙이기 계산을 함수로 뺀 것, 둘이 같이 씀)로 오른쪽에 덧붙임 → `apply` 한 번 = 되돌리기 한 번, 붙인 노드가 골라짐. 빈 캔버스면 그대로 놓음. 글 칸에서는 가로채지 않음
- 캔버스 Ctrl+C: 고른 노드 + 그 사이 화살표 → `selPlan` → `partToClip` → `copyText`(바탕화면 앱 다리). 조각 검사가 '시작점에서 다 닿음'을 요구하므로 복사할 때 시작점을 붙여 머리 노드에 이음 (붙여넣을 때 덧붙이기가 그 시작점을 뺌). 글이 하나도 없는 노드만 고르면 복사 안 함 (조각 검사 탈락)
- 시험: `plan_list_ui` I19·I20 · `composer_ui` A1

### A2 만든 것 (12-01)

- 고르기 부품 = `src/slots/ConvPicker.jsx` 하나: 기본 비서 + 내 agent 줄 → 펼치면 [새 대화] + 최근 대화 8개. `onPick({agentId|null, convId|null})`. body에 창 기준 자리로 그림 (스크롤 칸에 안 잘림). Q3 [Ask]가 그대로 씀
- 넘기기 = `attachTo(ME, target, [{part?, text?}])` (같은 파일): 대화 열기(새 대화면 만들기) → 붙이는 길 `acora:attach` 하나로 입력칸에. 보내지 않음
- 붙이는 길 `acora:attach {convId, part?, text?}`: 조각 = 칩, 글 = 입력 글 (`Composer`). 막 연 대화처럼 입력칸이 아직 안 떠 있으면 Composer가 들고 있다가 뜰 때 받음 (같은 이벤트, 새 통로 없음)
- 조각 종류 `quote` (`shared/parts.mjs` KINDS): `{type:'quote', text, source?}` · 검사·상한(조각 크기 안전선)·복사 칸은 다른 종류와 같은 칸 · 미리보기 `PartCard` · AI에게는 `<quote source="…">` 묶음 (`partsToAI`, 참고 자료로 읽으라는 말 포함, 글 속 닫는 표시는 무력화)
- 채팅 글 ⋯ 메뉴(없던 것, 새로): 글 위에 마우스를 올리면 글 아래 ⋯ → [다른 대화로] → 고르기. 글 = 인용 조각(출처 = 글쓴이), 그 글에 붙은 조각도 함께. 대화 화면(`ConvPane`: agent 대화·Bots) 공통 — 아티팩트 패널 대화(`PanelChat`)는 글 그리기가 따로라 아직 없음
- 시험: `parts_engine` E8 · `parts_ui` P9·P10
### P Plugins — Q1~Q4 만든 것 (12-01)

Q0 확인 결과(Claude Code 2.1.332)를 따름. 출력 예시 = `tests/fixtures/claude-cli/` (가짜 claude가 그대로 답함)

#### Q1 사용 중

- 엔진 약속(`server/engines/engine.mjs`): `inventory({fresh})` · `setEnabled(kind, id, on)` · `short`(화면 라벨) · `account {label, url}`(계정 소유를 관리하는 곳)
- Claude(`server/engines/claude/inventory.mjs`): 플러그인 = `claude plugin list --json` 매번 · 안에 든 스킬·명령·훅 개수 = installPath 폴더 (읽기는 `inspectPlugin` 하나) · 스킬 = 설정 폴더 `skills/`(개인 제작) · `skills/synced/`(계정) · MCP·계정 커넥터 = `claude mcp list` 글을 뒤에서 돌려 마지막 결과(`checkedAt`, `DATA\engines\claude\mcp-status.json`), 5분 지나면 다시. 못 읽은 줄은 그 줄만 `unknown`
- 켜고 끄기 = 원본 하나: 엔진 것 = `claude plugin enable|disable <id> --json -s user` · Acora 것 = capabilities. 한 요청 `set-enabled {targets, on}` (목록의 `toggle` 그대로). 옛 `plugin-enable`·`mcp-enable` 요청은 없앰
- 정한 것
    - 계정 소유(scope synced · claude.ai 커넥터 · synced 스킬) = 스위치 없음, [claude.ai에서 관리] (조건부 아님. CLI는 synced도 받지만 쓰지 않음)
    - 엔진에 켜고 끄는 명령이 없는 것(개인 제작 스킬 · 내 MCP) = 스위치 없음. 설정 파일을 손으로 고치지 않음
    - 엔진 플러그인이 준 MCP 줄의 스위치 = 그 플러그인 스위치 (툴팁에 '플러그인 전체'). 플러그인 스킬 줄은 스위치 없이 묶음 머리에 하나
    - 엔진에 든 것(`@builtin`)은 목록에 안 넣음 (보여 줄 내용 없음)
    - 상태 이름: 로그인 필요 · 시작 안 됨(명령 서버) · 연결 안 됨(주소 서버) · 설정 안 됨(주소 없는 플러그인 서버) · 승인 대기 · 꺼짐
- 합치기(`server/pluginlist.mjs mergeInUse`): 같은 플러그인(이름@마켓)·같은 원본 폴더 스킬·같은 계정 서비스 = 한 줄에 엔진 라벨 여럿, 이름만 같으면 따로. `GET /api/plugins/inuse`
- 화면(`src/apps/PluginsPage.jsx`): 사용 중 = 커넥터 · 스킬(개인 제작 · 플러그인 묶음, 접힘) · 탭 전체/커넥터/스킬 · 엔진 고르기·라벨은 설치된 엔진이 둘 이상일 때만 · 작은 스위치 24x12 · 꺼진 줄 흐림 · 'n분 전 확인'

#### Q2 둘러보기

- 엔진 약속 `catalog({fresh})`: Claude = `claude plugin list --available --json` + `claude plugin marketplace list --json`(마켓 → 저장소). 하루 캐시(`DATA\engines\claude\catalog.json`), 낡았으면 뒤에서. 항목 출처를 GitHub 주소 글로 바꿈 (GitHub 아니면 추가 못 함)
- 공식 MCP 레지스트리(`server/mcpregistry.mjs`): 최대 5쪽 · 8초 제한 · 하루 캐시(`DATA\plugins_registry.json`) · `ACORA_MCP_REGISTRY_URL`(빈 값 = 안 받음). https 주소가 있고 키·변수가 필요 없는 최신 서버만
- 추천 커넥터 `shared/connectors.json` 20개 (이름·설명). 연결 주소 = 번역기 `account.url` (서비스 전용 주소를 알면 `links`)
- `GET /api/plugins/browse?q&kind&limit` (`browseList`): 이미 쓰는 것 뺌 · 순서 = 공식 마켓(많이 받은 순, 수는 화면에 안 보냄)·추천 커넥터·레지스트리 번갈아, 다른 마켓은 뒤
- [추가]: 플러그인 = `catalog-add {key}` → GitHub 출처를 받아 기존 plugin-add 길 (MCP·스킬만 Acora에) + 넣은 판(`catalog {engine, id, rev}`) 기록 · MCP = 기존 `mcp-add`
- 업데이트: 넣은 판과 목록의 판(버전 또는 커밋)이 다르면 묶음 머리에 [업데이트] → 같은 `catalog-add` (켜짐 상태 유지). 자동 업데이트 설정 없음

#### Q3 자세히 보기

- 줄·카드를 누르면 가까이 작은 창(360px, 바탕 가림 없음, Esc·바깥·스크롤로 닫힘) → [전체 화면] (개요 탭: 설명 · 들어 있는 것(MCP·주소·스킬·엔진 전용 개수) · 옆 칸 출처·쓰는 곳·버전·링크) ↔ [창으로]
- 내용 한 벌 `detailOf()` (`src/apps/PluginDetail.jsx`): 사용 중 줄 · 플러그인 묶음 · 둘러보기 카드가 같은 모양
- 계정 커넥터 창: 설명 = 추천 목록 · 엔진마다 연결 상태 · [연결] (계정 화면, 바깥 브라우저). 권한 탭 없음
- 둘러보기 플러그인의 '들어 있는 것' = 열 때 받아 옴 (`POST /api/plugins/contents`, 사람 전용). 10분 안에 [추가]하면 다시 받지 않음
- 분류·예시·같은 분류 = 자료에 없어 안 넣음. [Ask] = 자리만 (`[data-pg-ask-slot]`, 고르기 부품 A2가 채움)

#### Q4 권한 탭

- 12-01 단순화로 없앰 (아래 'Plugins 단순화 만든 것'). 아래는 그때 만든 것의 기록
- Acora에서 추가한 MCP 서버만. `server/mcpclient.mjs` = initialize → tools/list(여러 쪽)만 하고 끊음 (stdio · http, 15초 제한. sse 옛 방식은 안 읽음)
- `POST /api/plugins/tools {name, fresh?}` (사람 전용): 켜진 서버만 붙음 (명령 서버 실행 = 사람이 켠 것만) · http는 붙기 전 주소 검사 · 목록은 기억, [새로 읽기]만 다시 붙음 · 연결 결과(로그인 필요·실패)는 사용 중 줄 상태로
- 권한 = `tool-perm {server, tools, perm}` → `capabilities.moveRules` → rules.json allow·ask·deny의 `mcp__<서버>__<도구>` (다른 규칙·모드는 그대로). 규칙 없음 = 승인 필요로 보임
- 화면: 읽기만 하는 도구(`annotations.readOnlyHint`) · 바꾸는 도구, 도구마다·묶음마다 고르기(섞임 표시)

#### 남긴 것

- 엔진 쪽 개인 제작 스킬·내 MCP 켜고 끄기 (엔진 명령 없음) · '다른 모델에서도 쓰기' 점선 라벨(Q5) · 둘러보기의 엔진 고르기 · 서비스별 커넥터 연결 주소 · 도구 이름에 `.` 등이 든 MCP 도구의 권한
- Windows에서 `.cmd` 명령(npx 등) MCP 서버 도구 읽기 = 셸로 한 번 더 시도 (인자에 특수 글자가 있으면 실패할 수 있음)
- 진짜 Claude 확인(§5) 안 함: 시험은 모두 가짜

### R1 만든 것 (12-01) — Plugins를 main에 맞춤

- main(S1·A1·A2·C1·Z2b)을 w-plugins에 병합. 충돌 = README 파일 목록 · 이 문서 §6 · `tests/plugins_api.mjs` 환경 (둘 다 살림: `fakeEngineEnv` + 가짜 claude 설정 폴더)
- Plugins 약속을 안 쓴 엔진 = 그 엔진에서 온 항목 없음: `engine.mjs register()`가 `inventory`·`catalog`(빈 목록)·`setEnabled`(거절)를 채움. 규칙은 그 한 곳, `server/plugins.mjs`의 '있으면' 검사 4곳은 뺌
- 점검하며 고친 것: 여러 엔진에 있는 같은 플러그인의 MCP 줄 = 한 엔진에서 꺼져 있으면 꺼짐으로 (플러그인 줄과 같은 규칙)
- 시험: engine 11 · api 20 · ui 28 모두 통과, Claude 골든(engine_claude) 그대로

### R4 만든 것 (12-01) — api 시험을 엔진을 바꿔 가며 (§7-3의 7개)

- 공통 창 `tests/engine-view.mjs`: 가짜 엔진이 받은 것을 그 엔진의 번역으로 되읽어 같은 모양(세션)으로 — Claude = 실행 인자(`--permission-mode`·`--settings`·`--mcp-config`·`--add-dir`) · Codex = `thread/start`·`skills/extraRoots/set`·`turn/start` 칸 (모드는 `config.mjs MODE_TABLE`을 거꾸로)
    - 세션 = `mode`(null = 엔진 기본)·`model`·`effort`·`system`·`mcp`·`appTools`·`skillDirs`·`protects(폴더)`·`allows(도구)`·`blocks(도구)` · `live()` = 도는 세션에 반영된 바꾸기 (Claude 바로 · Codex 다음 턴 칸 → 시험이 한 턴 더 보냄)
    - 가짜 codex 기록에 `pid` (프로세스 하나 = 대화 하나)
- 엔진마다 다른 것만 표로 가름: 골든(Claude `claudeSettings` · Codex `translateRules`) · 고를 모델 · '다시 묻지 않음' 제안 글 · 입력칸 정보 · 내장 할 일(Claude 꺼짐 · Codex 같은 bar) · 훅(통로 있음 = http 훅 · 없음 = 승인 요청 때 같은 판정) · 백그라운드 표시(Claude만)
- 병렬 묶음(plan_api P15·P18·P19 · resume_api R6) = `capabilities().parallelSubagents`로 가름: 되면 한 턴 묶음, 아니면 같은 계획을 하나씩 차례로 (합치는 단계는 뒤 그대로)
- 세 가지로 돌림: `ENGINES=claude`(기본) · `ENGINES=codex` · `ENGINES=claude,codex`(둘 다 설치, 기본 엔진 = Claude) — `tests/seed.mjs fakeEngineEnv`. 세 가지 모두 api 20개 통과
- 찾아 고친 것 (엔진 동작): Codex 대화의 처음 생각 깊이가 엔진에 안 갔음 → 첫 턴 칸에 실음 (`codex/session.mjs`)
- 약속 시험: `engine_contract` E13 = Plugins 약속 없는 엔진의 빈 목록·거절 (R1 규칙)

### R5 만든 것 (12-01) — Plugins 마무리 (Q5 몫 포함)

- [Ask] (`src/apps/PluginDetail.jsx`): 링크(저장소·홈페이지)가 있는 항목의 작은 창·전체 화면에 버튼 → `ConvPicker`(A2) → `attachTo(ME, 고른 곳, [{text}])` = 그 대화를 열고 입력칸에 `<링크> 이게 뭐야? 설치는 어떻게 해?` (붙이는 길 `acora:attach` 그대로, 보내지 않음). 링크가 없는 항목(계정 커넥터 등)은 버튼 없음
- Codex 쪽 목록 (`server/engines/codex/inventory.mjs`, 근거 = refs/codex 소스. 진짜 Codex 확인 = 아래 남긴 것)
    - inventory: 플러그인 = `codex plugin list --json` 매번 · 안에 든 것 = `<CODEX_HOME>/plugins/cache/<마켓>/<이름>/<판>` (읽기는 `inspectPlugin` 하나, 정보 파일 자리만 `.codex-plugin/plugin.json`) · 스킬 = `~/.agents/skills` + `<CODEX_HOME>/skills` · MCP = `codex mcp list --json`을 뒤에서 (마지막 결과 + `checkedAt`, 5분). 상태 = 로그인 필요(`not_logged_in`)만, 나머지는 모름 (이 명령은 연결을 확인하지 않음) · 엔진 설정에서 꺼 둔 내 MCP = 꺼짐 표시 (`mcp[].enabled`)
    - setEnabled(plugin): 엔진 명령이 없음 → `config.toml`의 `[plugins."이름@마켓"] enabled` 한 줄만 (`tomlSetPluginEnabled`: 주석·순서·줄 끝 그대로, 표가 없으면 끝에 더함). 같은 플러그인이 다른 꼴(점 열쇠·한 줄 표)로 적혀 있으면 안 고치고 한 줄 오류. 쓴 뒤 목록을 다시 읽어 안 먹었으면 되돌림
    - catalog: `codex plugin list --available --json` (하루 캐시). 출처가 GitHub(`git`·`git-subdir`)인 것만 추가 가능. 설명·받은 수는 엔진이 안 줌
    - 계정 소유·계정 커넥터 = Codex에는 없음 (`account` 없음 → [계정에서 관리] 없음, 추천 커넥터도 계정 화면이 있는 엔진에만)
- 같이 쓰는 조각 `server/engines/invutil.mjs`: 엔진 명령 한 번 · 폴더 읽기 · GitHub 주소 글 · '마지막으로 받은 것 + 뒤에서 새로'(`lastResult`). Claude 목록(`claude/inventory.mjs`)도 이것을 씀 (원본 하나)
- 다른 모델에서도 쓰기: 저장 = `capabilities\links.json` `{kind:'skill', path, engines}` (원본 폴더 자리만, 사본 없음) · 요청 `skill-link {path, engine, on}` (목록의 `link` 그대로: 엔진이 알려 준 개인 제작 스킬 · 그 스킬이 없는 설치된 엔진만. 사람 전용)
    - 엔진에 넣기 = 기존 스킬 묶음 길: `caps.forSession({engine})` → `skills(배치)`가 그 엔진으로 가리킨 스킬을 원본에서 읽어 묶음에 같이 (Claude `--add-dir` · Codex `skills/extraRoots/set` 그대로). 원본을 고치면 다음 대화부터 새 판
    - 화면: 개인 제작 스킬 줄 … 메뉴 '<엔진>에서도 쓰기' (가리키는 중 = 체크) · 그 엔진 라벨 점선. 설치된 엔진이 하나면 메뉴·라벨 없음
    - 정한 것: 폴더 정션(바로 가기)으로 잇지 않음 — 묶음을 지울 때 원본까지 지워질 수 있음 (worktree 정션 사고와 같은 꼴). 대상 = 개인 제작 스킬만 (계정·플러그인 스킬은 계정·플러그인 쪽에서)
- 시험: `engine_codex` X11a~d (config.toml 한 줄·목록·켜고 끄기·마켓, 임시 CODEX_HOME) · `caps_engine` K25 (link·묶음) · `plugins_api` H1c~H3c(Codex)·H7(둘 다: 한 벌·가리키기 → Codex 세션 묶음) · `plugins_ui` U15·U16 · 가짜 codex `plugin list`·`mcp list` (`tests/fixtures/codex-cli`)
- 남긴 것
    - 진짜 Codex로 확인할 것 (C3 때 §7-4 점검표와 같이): `plugin list --json`·`mcp list --json`의 실제 출력 · 받은 플러그인 폴더 자리 · `[plugins."id"] enabled`가 바로 먹는지 · `auth_status` 낱말 · `mcp list`가 플러그인이 준 서버도 내는지
    - Codex의 내 MCP 켜고 끄기(`mcp_servers.<이름>.enabled`)·개인 스킬 켜고 끄기(`skills/config/write`) · ChatGPT 쪽 플러그인(remote)의 계정 표시 · Codex 마켓의 내 PC 폴더 출처(마켓 저장소 안 폴더)를 GitHub 주소로 바꾸기
    - 가리킨 스킬의 판 = SKILL.md 고친 시각만 봄 (딸린 파일만 고치면 다음 판이 안 생김, Acora 스킬과 같은 한계)
    - `server/plugins.mjs`의 `caps.syncSkills()` 3곳은 배치 없이 불러 로그에 '스킬 모으기 실패'만 남김 (전부터 있던 것, 동작 영향 없음)

### 반복 상한 만든 것 (12-01)

- workflow 반복(되돌아가는 화살표) 상한 = `LOOP_MAX` 10 (`server/agents/workspace.mjs` `planAdvance` 한 곳). 되돌아간 횟수 = `run.loops {되돌아간 노드 id: n}`, 같은 노드로 10번을 넘게 되돌아가려 하면 기록 없이 `run.error` '반복이 10번을 넘어 멈췄어요' + 중단 (자리 = 방금 끝난 노드)
- [재개](`resumePlan`)는 `run.loops`를 지움 = 멈춘 노드부터 다시, 또 10번. 시험: `plan_engine` G15 · `plan_api` P21. 12-01 F: 상한 = 설정값 `plan.loopMax` (기본 10, `sidebar-automation-build-v1.md` 7절 F)

### A3 만든 것 (12-01)

- 화면 = `src/slots/AutomationTab.jsx` (탭 kind `auto`: 이름표·복원·뒤로/앞으로는 다른 탭과 같은 길). agent 페이지 Automation 줄 → 이 탭 (옛: 전용 대화 탭)
- 배치 = 아티팩트 보기 그대로 (`.db`·`.av-body`·`.av-panel`): 왼쪽 = `PlanEditor` 전체 (초안 `auto:<id>`) · 오른쪽 = `PanelChat` `fixed`(= 그 Automation 전용 대화 하나로 고정, 대화 기록 버튼 없음)
- 위 띠: agent로 · 이름 · 상태 · 언제(저장된 것) · 스위치 · [지금 실행] — agent 페이지 줄과 같은 API
- [저장] = `PUT /api/automations/:id {plan}` → 제안 [적용]과 같은 `update`·`checkAuto` (새 길 없음, 사람만). [되돌리기] = 저장된 것으로 (`loadPlanDraft`)
- 도는 실행 = 보낼 때 대화에 복사된 plan (`startPlan`) → 저장해도 그대로, 다음 실행부터 새 workflow (원래 그랬음, 시험으로 고정)
- AI 수정 = 제안 카드만: 패널이 보내는 맥락 `ctx {kind:'automation', id}` → 세션에 id + 지금 저장된 workflow (`ctxNote`) → `automation_update` 제안 → 카드 [적용]. `PanelChat`도 제안 카드(`ProposalCard`)를 그림 (전에는 대화 화면만)
- 캔버스 = 저장 안 한 내 초안. 저장된 것이 바뀌면(적용 등) 캔버스는 저장된 것을 따름 — 그때 저장 안 한 초안은 버려짐. 판정 = 마지막으로 맞춘 저장본 표시 `acora.autoBase.<id>` (탭을 닫은 사이 바뀐 것도 잡음)
- 편집기에 `onPlan`(그림이 바뀔 때)·`draftPlan`(plan을 편집기 모양으로) 추가 = [저장] 켜짐 판정용
- 시험: `automation_ui` U1~U9 · `automation_api` A11(실행 중 저장)·A12(패널 맥락) · `project_ui` 줄 → 화면
- 남긴 것: 위 띠의 언제 = 보기만 (바꾸기는 시작점 시계 → [저장]) · 좁은 패널의 제안 카드 편집기는 넓은 workflow가 다 안 들어옴 (카드의 크게 보기로 봄) · main 병합 뒤 engine·api·ui 전체 통과, Claude 인자 골든 동일

### S2 · C2 만든 것 (12-01)

- 엔진 줄 약속 = `desktop/engines/<id>.cjs`의 `setup(ctx)` 하나: `{id, label, mark, docsUrl, find(), status() → {installed, version, loggedIn, account, apiKey, error}, installer({ready, onChange}) → {start, state}, login(), apiKey?: {save, clear}, serverEnv(), sig(), stop?()}`. 목록·준비됨 판정 = `desktop/engines/index.cjs` (`createEngines` · `anyReady`). `main.cjs`에는 엔진 이름이 없음
    - Claude = 옛 `desktop/claude.cjs`를 `desktop/engines/claude.cjs`로 옮김 (찾기·상태·설치·로그인 함수 그대로, 끝에 약속 묶음만 더함. API 키 저장·서버 환경·바뀜 표시는 `main.cjs`에서 이리로). 더한 것 하나 = 상태에 요금제 이름(`auth status` JSON의 `subscriptionType`, 있으면 'Claude Max'처럼 보임 — 진짜 출력으로는 확인 안 함)
    - Codex = `desktop/engines/codex.cjs` 새로: 찾기(`CODEX_BIN` → 공식 설치 위치 → npm 네이티브 codex.exe → PATH의 codex.exe → 셔임 codex.cmd는 '쓸 수 없는 설치') · 상태(`codex login status` 종료 코드만, 글은 stderr·stdout 모두 읽어 'ChatGPT'/'API 키' 표시에만) · 설치(공식 `irm https://chatgpt.com/codex/install.ps1 | iex`를 창 없이, 출력은 기록에. 실패하면 npm이 있을 때 `npm install -g @openai/codex`. 10분 제한, 앱이 띄운 프로세스만 종료) · 로그인(`codex login`을 창 없이 띄워 둠, 10분 뒤·앱 종료 때 정리) · API 키(`codex login --with-api-key`에 stdin으로만 [C]cli/src/main.rs:529-532·login.rs:349-379, 보관은 Codex가 함. 지우기 = `codex logout`)
    - Codex 실행 파일 후보 = `shared/codex-bin.cjs` 하나 (서버 번역기 `server/engines/codex/bin.mjs`와 같이 씀). 서버는 못 찾았으면 부를 때마다 다시 찾으므로(C1) Codex 설치 뒤 서버를 다시 띄우지 않음. Claude 위치·API 키는 전처럼 서버 환경으로 넘기고 바뀌면 서버(자식)를 다시 띄움
- 엔진 줄 부품 = `desktop/engine-rows.js` + `engine-rows.css` 하나 (엔진 이름 없음, 목록·상태는 메인 프로세스가 줌). 첫 실행 창(`desktop/onboarding.html`: 'Acora 시작' + 줄 + [시작])과 설정 'AI 엔진'(`AgentWorkspace.jsx` EngineSettings)이 같이 씀. 줄 상태 `data-state`: checking 찾는 중 · missing 이 PC에 없음 [설치] · installing 설치 중 · login 로그인 필요 [로그인] · ready 연결됨 · error 한 줄 오류 + [다시 시도]. ⋯ 메뉴 = API 키로 쓰기(지우기) · 다시 확인 · 공식 설치 문서. 설명 문단 없음 (설치 기록·버전은 툴팁)
- 다리 = `acora:engines:*` 한 벌 (status · recheck · install · login · saveKey · clearKey · openDocs + 설치 진행 알림). 첫 실행 창(`window.acora`)과 앱 화면(`window.acoraDesktop.engines`)이 같은 통로, 메인 프로세스가 보낸 창·주소를 확인. 상태에 위치·키 없음. 옛 `acora:status`·`acora:install`·… 과 `acora:app:openClaudeSetup`은 없앰 → 엔진 줄 창 열기 = `acora:app:openEngineSetup` (내 메뉴 · 트레이 · 앱 메뉴가 같은 창). §3-2 표의 `desktop/preload.cjs`:21 '그대로(openClaudeSetup)'는 이 단계에서 이름을 바꿈 (저장되는 값이 아니라 실행 중에만 쓰는 통로 이름)
- 시작 조건(`main.cjs`): 준비된 엔진(설치 + 로그인 또는 API 키)이 하나라도 있으면 앱 화면, 없으면 첫 실행 창. 엔진 확인이 실패해도 앱은 열림(첫 실행 창). 첫 실행 창은 스스로 넘어가지 않고 [시작]을 눌러야 넘어감 (다른 엔진도 더할 수 있게). 앱 화면이 첫 실행 창으로 되돌아가는 길은 사람이 연 경우뿐 → 되풀이 없음
- 앱 화면(설정)에서 바꾼 것의 반영: 설치 끝 · API 키 저장/지우기 · '다시 확인' 뒤에만, 서버 환경이 실제로 바뀌었을 때만 서버(자식)를 다시 띄우고 화면을 새로 불러옴 (그때 돌던 대화는 끊김 — 옛 '엔진 연결 설정 → Acora 열기'와 같은 동작). 설정을 여는 것만으로는 다시 띄우지 않음
- 시험: `tests/desktop_engines.mjs` 45개 (engine 묶음, Electron 없음: Codex 로그인 판정 = 종료 코드 + stderr · 찾기 순서 = 서버와 같음 · API 키 stdin · 설치 4갈래 · Claude 상태 전과 같음 · 4상태 준비됨 판정) · `tests/desktop_smoke.mjs` (Electron, 가짜 CLI `tests/desktop_fakes.mjs`: 줄 상태·설치·로그인·API 키·설정 줄·키 지우기 뒤 서버 다시 시작 한 번 · 시작 조건 4상태 × 2번). 포트 = `DESKTOP_PORT`·`DESKTOP_CDP`
- Orca와 견줌 (탐지·로그인, [O] = stablyai/orca `src/`)
    | | Orca | Acora | 왜 다름 |
    |---|---|---|---|
    | 찾기 | PATH + 설치 폴더들(`~\.local\bin` · `AppData\Local\Programs\OpenAI\Codex\bin` · `AppData\Roaming\npm` · pnpm · Yarn · volta · asdf · fnm · mise) [O]shared/shell/command-resolution/node-cli-command-resolution.ts:125-145 · 로그인 셸 PATH를 먼저 들여옴 | 정해진 후보(공식 설치 위치 · npm 전역 · PATH)만. pnpm·Yarn·volta 폴더 없음 · 셸 PATH 들여오기 없음 | Acora 서버는 셸 없이 `.exe`를 바로 띄움 → `.cmd` 셔임만 있는 설치는 못 씀. 그런 설치는 줄에 '쓸 수 없는 설치'로 보이고 [설치](공식)로 풀림 |
    | 받는 실행 파일 | `.cmd`·`.exe`·`.bat`·확장자 없음 (터미널로 띄움) | `.exe`만 (셔임은 찾되 준비 안 됨) | 위와 같음 |
    | 로그인 판정 | `claude auth status` · `codex login status` 종료 코드만 [O]main/environment-doctor/environment-doctor.ts:28-34 | 같음. 글은 표시(요금제·'ChatGPT'·'API 키')에만. Claude 옛 버전은 로그인 파일이 있는지만 (전부터) | 글이 바뀌어도 판정은 같게 (D1d·D3c 시험) |
    | Codex 로그인 명령 | `codex login` (원격·점검 안내는 `--device-auth`) [O]shared/agent-session/lifecycle/launch/agent-session-setup-commands.ts:17-23 | `codex login` (창 없이, 브라우저가 열림) | 내 PC 앱이라 브라우저가 있음. 브라우저가 안 열리는 PC용 기기 코드 길은 없음 (C3에서 확인) |
    | 설치 | 같은 PowerShell 한 줄을 보이는 터미널에서 [O]같은 파일:211-231 · npm은 업데이트에만 | 같은 한 줄을 창 없이 + 출력 기록, 실패하면 npm | 비개발자용: 터미널을 열지 않음 (Claude 설치와 같은 방식) |
    | 다시 확인 | 사람이 누른 '다시 확인' + 고르는 화면을 열 때. 폴링 없음 [O]main/preflight/workspace-agent-detection.ts:196-214 | 창·설정을 열 때 + ⋯ '다시 확인' + 로그인 버튼을 누른 뒤에만 3초마다(5분까지) | 로그인을 마치면 스스로 넘어가게 (전부터 Claude가 그랬음) |
    | 버전 하한 | `--version`으로 너무 옛 CLI 거절 [O]main/agent-launch/preflight/agent-cli-version-probe.ts | 없음 | C3(진짜 Codex 확인) 때 필요하면 |
- 진짜로만 확인되는 것 (C3 점검표에 더함): 공식 설치 스크립트가 창 없이 끝까지 도는지 · `codex login`이 콘솔 없이도 브라우저를 여는지 · `codex login status`·`--with-api-key`·`logout`의 실제 종료 코드 · Claude `auth status`의 `subscriptionType` 칸

### Plugins 단순화 만든 것 (12-01) — 커넥터는 엔진 앱에서 관리

- 정한 것: 커넥터(계정 커넥터 · MCP)는 Acora가 관리하지 않음. Acora는 엔진이 알려 준 것을 보여 주기만 하고, 연결·추가·켜고 끄기·도구 권한은 엔진 앱에서
    - why: Acora가 커넥터를 따로 넣고·끄고·권한을 매기면 엔진 것과 원본이 둘 (같은 서비스 겹침 · 로그인은 엔진만 됨 · 규칙 위에 규칙)
    - 위 Q1(커넥터 묶기·MCP 줄 스위치) · Q2(레지스트리 MCP [추가]) · Q3(계정 커넥터 창) · Q4(권한 탭) 가운데 커넥터 부분은 이 절로 바뀜. 플러그인·스킬(묶음 스위치 · 스킬 전문 · 다른 모델에서도 쓰기)은 그대로
- 커넥터 줄 = 엔진이 알려 준 그대로 (`server/pluginlist.mjs mergeInUse`): 엔진마다·항목마다 한 줄 (같은 서비스·같은 주소도 묶거나 숨기지 않음) · 스위치 없음 · 상태 = 엔진 값 ('설정 안 됨' 포함)
    - 출처 글: `<계정> 계정` · `<플러그인> 플러그인` · `내 MCP`
    - 한 가지 일 [<엔진>에서 관리] (바깥 브라우저): 계정 커넥터·계정 플러그인의 MCP = 번역기 `account.url` · 내 MCP·플러그인 MCP = 번역기 `mcpManage {url, title}` (엔진 앱에 화면이 없어 안내 문서: Claude = code.claude.com/docs/en/mcp · Codex = developers.openai.com/codex/mcp). 번역기가 안 주면 버튼 없음
- 없앤 것: 권한 탭 (화면 `Perms` · `POST /api/plugins/tools` · `tool-perm` · `server/mcpclient.mjs` · `capabilities.moveRules`) · MCP 넣기 (`mcp-add` · MCP 서버 추가 창 · 플러그인 MCP 가져오기 `pluginServer`·`checkMcpUrl`) · Acora MCP 스위치 (`set-enabled` target acora kind mcp) · 계정 커넥터 한 줄 묶기(`conn[]`) · [서버 열기]
    - 도구별 허용 = 대화 승인 카드 '다시 묻지 않음' (전과 같음, 바꾼 것 없음)
- 플러그인 넣기 = 스킬만 (`plugin-add`·`catalog-add`): 플러그인의 MCP는 넣지 않고 개수만 (`skipped.mcp`) → 들어 있는 것에 '커넥터 · 엔진에서'. 받은 파일 사본(`capabilities\plugins\<이름>\`)도 더 만들지 않음
- 둘러보기: 레지스트리 MCP = 알려 주기만 (`addable: false`), 카드·창의 [열기] = 저장소 링크, 없으면 그 서버 주소의 사이트. `server/mcpregistry.mjs`는 목록용으로 남김 (넣을 이름·방식 칸은 뺌)
- 전에 Acora에서 추가한 MCP (`capabilities\mcp.json`에 남은 것: 손으로 넣은 서버 · 플러그인에서 들어온 서버): 말없이 지우지 않음
    - 커넥터 줄 '이전에 Acora에서 추가' + [지우기] (확인 창 → `mcp-remove`, 플러그인에서 들어온 것도 됨. 그 플러그인의 `mcp` 목록에서도 빠짐)
    - 지울 때까지 대화 세션에는 전처럼 들어감 (`forSession` 그대로: 켜진 것만, 그 플러그인이 꺼지면 빠짐). 꺼진 채 들어온 명령 서버는 켤 길이 없음 → 지우고 엔진에서 추가
    - 플러그인을 지우면 그 플러그인에서 들어온 MCP·파일도 같이 빠짐 (전과 같음)
- 시험: `caps_engine` K18(전에 추가한 MCP)·K20(커넥터 줄)·K22(스킬만)·K23 (K24 없앰) · `plugins_api` G1~G10·H1~H6 (옛 데이터를 파일로 심음) · `plugins_ui` U9(지우기)·U10~U13 (U6·U14 없앰)
- 남긴 것
    - 엔진 안내 주소 둘은 문서 주소 (엔진 앱에 MCP 화면이 생기면 번역기 `mcpManage`만 바꿈) · Codex 문서 주소는 진짜로 열어 확인 안 함
    - `rules.json`에 권한 탭으로 넣었던 `mcp__<서버>__<도구>` 규칙은 그대로 남음 (허용·금지로 계속 먹음. 고치려면 파일에서)
    - 레지스트리 목록 거르기(주소만으로 쓰는 서버만)는 그대로 둠

## 7. C1 · Z2b에서 만든 것 (12-01)

근거 표기: [C] = openai/codex @7caec30 `codex-rs/` · [O] = stablyai/orca `src/` (조사 문서 codex-integration·neutral-patterns의 파일:줄). 진짜 Codex는 한 번도 부르지 않음 → 아래 6-4가 C3 점검표

### 7-1. Z2b: 엔진 동작을 번역기로 (§3 '엔진 동작' 줄)

| §3 줄 | 옮긴 곳 | 방식 |
|---|---|---|
| `workspace.mjs` groupText·planMap 병렬 지시 | `capabilities().parallelSubagents` + `engine.mjs PHRASES` | Claude(true) = 전과 같은 한 턴 묶음 (글자 그대로). 아닌 엔진 = `planPick(plan, run, 1)` → 준비된 단계를 하나씩 차례로 (같은 대화, 단계마다 한 턴. 합치는 단계는 그 뒤. run·planAfter 구조 그대로) |
| `workspace.mjs` Automation 전용 글 · 명령 설명 줄(DESC_NOTE) · 아티팩트 패널 글 | `PHRASES` webTools·cmdNote·readFile | 기본 = 뜻으로 쓴 글, Claude 번역기 `phrases`가 자기 도구 이름 (전과 글자 그대로) |
| `apptools.mjs` APP_TOOLS_PERSONA (내장 도구 이름·엔진 이름) | `appToolsPersona(ph)` + `PHRASES` builtins·self | 같음 |
| `apptools.mjs` 도구 `_meta anthropic/alwaysLoad` | `claude/args.mjs alwaysLoad` | Claude 세션의 tools/list 답에 붙임 (도구 원본에는 엔진 표시 없음) |
| `ApprovalCard.jsx` `mcp__claude_ai_…` 풀어 읽기 | 번역기가 `mcp {server, tool}`를 tool_use·permission_request에 실음 (`tools.mjs mcpIdentity`) | Claude 번역기가 `claude_ai_`·`plugin_<이름>_` 머리를 뺌. 승인 기록 `mcp`·단계 글 = 그 정체. mcp가 없는 옛 기록은 공통 이름 `mcp__<서버>__<도구>`에서 (머리가 그대로 보임) |
| `capabilities.mjs` BASE_RULES·rules.json (Claude 규칙 문법) | 원본은 그대로 (중립 원본), 번역은 번역기마다 | Claude = 전과 같음 (`--settings`) · Codex = 6-2 |
| `engine.mjs` EFFORTS (Claude 값 목록) | 엔진들이 쓰는 이름 모두 (`isEffort`) | Codex `none`·`minimal`·`ultra`·`persistent` 더함. 모델별로 받는 값은 엔진의 모델 목록이 줌 |

- 남긴 것: `artifact-guide.md` 3번 줄 (기준의 출처 설명 'claude.ai 아티팩트 수준', 도구 이름 지시가 아님 → 그대로) · `capabilities.mjs` hooks.json (Claude = http 훅 그대로, Codex = 훅 통로 없음 → 승인 요청 때만 같은 판정 `makeJudge`)
- Claude 인자 골든 동일 (engine_claude 6/6), engine·api 전체 통과

### 7-2. C1: Codex 번역기 `server/engines/codex/`

- 연결: `codex app-server` stdio 줄 단위 JSON, `jsonrpc` 칸 없음 [C]app-server-protocol/src/rpc.rs:1-65 · initialize `{clientInfo, capabilities:{experimentalApi:true}}` → `initialized` · 프로세스 하나 = 대화 하나 · 끝 = 입력 닫기 → 1.5초 뒤 `taskkill /T /F` [O]main/codex/app-server/codex-app-server-process-tree-kill.ts:17-47
- 실행 파일: `CODEX_BIN` → `%LOCALAPPDATA%\Programs\OpenAI\Codex\bin\codex.exe` → npm `@openai/codex-win32-x64\vendor\…\codex.exe` → PATH의 codex.exe (셔임 .cmd는 안 씀)
- 권한 모드 표 (`config.mjs MODE_TABLE`, [O]shared/agent-launch/permissions/codex-permission-policy.ts:21-45):

| Acora | approvalPolicy | approvalsReviewer | 권한 프로필 |
|---|---|---|---|
| manual | on-request | user | `acora_ro` (extends `:read-only`) |
| auto | on-request | auto_review (모르는 버전이면 user로 다시) | `acora_ws` (extends `:workspace`) |
| acceptEdits | on-request | user | `acora_ws` — 가장 가까운 좁은 쪽 (작업 폴더 안 편집은 안 묻고 밖·명령은 물음) |
| plan | on-request | user | `acora_ro` + turn/start `collaborationMode plan` |
| claude (엔진 기본) | 안 넘김 | 안 넘김 | 안 넘김 |
| 모르는 값 | manual과 같음 | | (never·전체 쓰기는 표에 없음) |

- 데이터 폴더 보호: 금지 규칙 `Write·Edit(<폴더>/**)` → thread config `permissions.acora_ro|acora_ws.filesystem {"<절대 폴더>": "deny"}` [C]config/src/permissions_toml.rs:112-120 + thread/start `permissions` [C]v2/thread.rs:99-102
    - 확인 = 응답 `activePermissionProfile.id`가 우리 프로필인지 [C]thread.rs:225-230. 아니면 시작 안 함 (대화에 한 줄 + 세션 끝, 이어 가기 정보 지움). 엔진 기본 Mode = 응답 `sandbox`가 전체 쓰기(dangerFullAccess·externalSandbox)이거나 쓰기 폴더·임시 폴더 안에 데이터 폴더가 있으면 시작 안 함
    - limit: 프로토콜에 '써 보고 실패 확인'을 안전하게 할 길이 없음 → 확인은 '프로필이 적용됐다는 응답'까지. 실제로 막히는지는 6-4
    - caution: Codex `deny`는 읽기도 막음 (Acora 규칙은 쓰기 금지) → 좁은 쪽. 스킬 묶음(데이터 폴더 안 `run\skills\<판>`)만 `read`로 다시 엶
- 규칙 번역 (`translateRules`): 1겹 = 폴더 통째 금지 · MCP 도구 허용(`tools.<도구>.approval_mode approve`)·금지(`disabled_tools`)·금지 서버(뺌), 그 밖의 도구 = `prompt` [C]config/src/mcp_types.rs:29-35,397-472 · 2겹 = 승인 요청 때 명령·파일 패턴 판정 (금지 > 묻기 > 허용, 이어 붙인 명령은 허용 규칙으로 통과 안 함) + hooks.json 같은 판정
    - limit: 2겹은 Codex가 승인을 물을 때만 닿음. 격리 안에서 승인 없이 도는 명령(예: auto에서 작업 폴더 안 명령)에는 명령 패턴 금지(앱 API 부르기 금지)가 닿지 않음 → 그 경계는 전과 같이 서버의 화면 비밀값·API 출입증
- 앱 도구: 같은 MCP 처리기를 `POST /mcp/acora`로도 엶 (`mcp.mjs mcpHttpOpen`, 세션별 출입증 머리 `X-Acora-Mcp`, 세션이 끝나면 닫힘) → thread config `mcp_servers.acora.url`·`http_headers` [O]main/bots/bot-tools-codex.ts:25-47. 모델이 보는 이름 `mcp__acora__<도구>` [C]codex-mcp/src/mcp/mod.rs:73,89-92. dynamicTools 안 씀
- 이벤트: thread 응답 → session_start{threadId} (첫 턴에서 started) · 내 글 되울림(clientId) 또는 turn/start 응답 → turn_start · agentMessage → message_start·text · commandExecution → Bash|PowerShell · fileChange → Write|Edit · mcpToolCall → `mcp__서버__도구` + mcp · webSearch → WebSearch · turn/plan/updated → todo · tokenUsage·rateLimits(분 값으로 5시간/주 구분 [O]codex-rate-limit-window-classification.ts:1-3) → usage · turn/completed → turn_end{cost null} · 다른 threadId(하위 agent) 알림은 버림
- 승인: 명령·파일(경로는 앞 item/started에서)·MCP(elicitation `codex_approval_kind mcp_tool_call`) → permission_request · requestUserInput → question · 답 = accept / acceptForSession(또는 받은 접두 규칙 제안) / decline (cancel은 턴을 끊으므로 안 씀 [C]core/src/mcp_tool_call.rs:2504-2505) · 그 밖의 서버 요청은 안전한 기본 답 [O]codex-server-request-disposition.ts:27-82
    - limit: 거절 사유 글을 전할 칸이 없음 (Claude와 다름)
- 이어 가기: thread/resume (권한 칸 다시 넘김, excludeTurns) · `no rollout found` = 새 스레드 · `already has an active writer` = 한 줄 안내 + 이어 가기 정보 유지 [O]thread-open.ts:36-60,150-175
- 도는 세션: 모델·생각 깊이·Mode = 다음 turn/start 칸 (도는 턴에는 안 닿음). 엔진 기본 Mode로/에서 바꾸기 = 세션을 다시 띄움
- 스킬: `skills/extraRoots/set` [C]v2/plugin.rs:41-48 (묶음 = `DATA\run\skills\<판>\skills`)
- models·info: 짧은 app-server(`-c approval_policy=never -c features.plugins=false`)로 model/list·account/read·account/rateLimits/read·config/read · status = `codex login status` 종료 코드 [O]main/environment-doctor/environment-doctor.ts:28-34 · complete = `codex exec --json --ephemeral -s read-only` (지시문은 글 앞에, 형식은 엄격한 형식으로 바꿔 `--output-schema`) · fastModel = 목록의 mini·nano 모델, 없으면 엔진 기본
- 가짜 Codex `tests/fake-codex.mjs` (조사 문서 14절 대본 + 가짜 claude와 같은 열쇠말) · 시험 `tests/engine_codex.mjs` 24개 · 골든 `tests/fixtures/codex-thread-golden.json`

### 7-3. 가짜 Codex만 설치된 상태로 api 전체 (`ENGINES=codex node tests/run.mjs api`)

- 모두 통과 13: project_flow · agent_avatar_api · wf_catalog_api · artifact_lib_api · artifact_check_api · question_api · artifact_data_api · panel_conv_api · queue_api · automation_api · brief_api · app_manage_api · parts_api
- 엔진마다 다른 항목만 실패 7 (엔진 중립 실패 없음):

| 시험 | 실패 항목 | 왜 엔진마다 다른가 |
|---|---|---|
| perm_api | P1에서 멈춤 (0/1) | Claude 실행 인자(`--permission-mode`·`--settings`)·`set_permission_mode` 기록·Claude 제안 글을 봄. Codex 짝 = engine_codex X2·X7b·X7d·X10d |
| caps_api | 처음에서 멈춤 (0/1) | `--settings`·`--mcp-config` 인자를 봄. Codex 짝 = X1·X3·X8 |
| plugins_api | G7 (9/10) | 세션 인자(`--mcp-config`·`--add-dir`)를 봄 |
| proposal_api | 인자 기록 읽기 (4/5) | 자동 허용 목록을 `--settings`에서 봄. Codex 짝 = X3 |
| app_api | A10 (14/15) | `--permission-mode` 인자를 봄 |
| plan_api | P15, P18 뒤 (15/17) | 병렬 묶음 한 턴 = parallelSubagents 엔진만. Codex 짝 = X10c (하나씩 차례로) |
| resume_api | R6 (묶음 확인 대기) | 같음 (pausedGroup) |

- so-what: 이 7개를 엔진 중립 시험으로 나누는 일(인자 대신 '엔진이 받은 모드·규칙'을 읽는 공통 창) = 다음 단계 후보. 지금은 엔진별 짝 시험으로 같은 뜻을 봄

### 7-4. 진짜 Codex로만 확인되는 것 (C3 점검표, 영향 큰 순)

- thread config로 넣은 `permissions.<id>` 프로필이 먹는지 (응답 `activePermissionProfile.id`) · Windows 격리에서 `deny` 폴더가 실제로 막히는지 · `extends ":read-only"|":workspace"` 이름 · 안 먹으면 = 모든 대화가 '시작 안 함'으로 닫힘 (안전하지만 못 씀) → 대안: Acora 전용 설정 층에 프로필
- Windows 격리 미설정(`windowsSandbox/readiness` notConfigured)일 때 thread/start 동작 · 설정에 UAC가 뜨는지
- Codex의 http MCP 클라이언트가 우리 끝점(JSON 한 번 답, 알림 202, GET 405, 세션 id 없음)과 붙는지 · `http_headers`가 실리는지 · `tools.<도구>.approval_mode`가 스레드 설정에서 먹는지 · MCP 도구가 tool_search 뒤로 미뤄져 모델이 앱 도구를 못 찾는 일은 없는지
- `approvalsReviewer: auto_review`가 있는 버전인지 · `collaborationMode plan`의 실제 동작 (settings.model 필수 여부)
- `clientUserMessageId` 되울림(`userMessage.clientId`)과 turn/start 응답 순서 · 0.148 미만 차이 (하한 권고 0.148)
- Windows에서 셸이 PowerShell인지 (도구 이름 Bash|PowerShell 판별은 명령 글 앞부분) · `commandExecution` 승인 요청의 `command` 모양
- `codex exec`: `--output-schema` 엄격한 형식 요구 · stdin `-` · `--ephemeral`에서 로그인 유지 · 작은 모델 이름 (fastModel 고르기)
- `skills/extraRoots/set`으로 넣은 폴더의 스킬이 보이는지 (deny 폴더 안의 read 예외 포함)
- 사용자 `~/.codex/config.toml`의 같은 이름 MCP 서버와 병합되는 경우 (이름 `acora`·사용자 서버 이름)
- 한도 알림의 실제 모양 (limitId·창 분 값) · API 키 로그인일 때 info
- 같은 문장으로 Claude와 같은 결과가 나오는지 (지시문 = 뜻으로 쓴 글, 앱 도구 사용률)

## 8. 나중에 (12-01 추가)

- 간단히 보기 (workflow 캔버스·Automation 화면 공통): 눈 아이콘 → 앱 AI(가벼운 모델)가 노드마다 몇 단어 요약 → 알고리즘 도식처럼 보기 전용. 그래프(노드·화살표·갈래·병렬)는 그대로, 글만 짧게. 요약은 workflow 판마다 한 번 만들어 저장(같은 판이면 다시 안 부름). 다시 누르면 원래 보기
- 계정 커넥터·계정 플러그인에 스위치가 없는 이유 안내 (12-01 사용자: 나중에 안내 문구)
- 채팅 옆 패널 (채팅 오른쪽 위 아이콘으로 열고 닫음, 12-01 사용자): ① 하위 agent 탭 = 위에 하위 agent 줄 최대 3개(넘으면 스크롤) + 아래에 고른 하위 agent의 대화 그대로, 읽기만 (Claude가 하는 대로: headless에서 하위 agent에게 말할 길 없음, 12-01 사용자) — 빌드는 sidebar-automation-build-v1.md E ② 아티팩트 탭 = 이 대화 + 이 agent의 아티팩트, 목록/갤러리 전환, 누르면 패널 안 전체 보기 ③ 왼쪽 메뉴도 닫기(버튼 한 줄만 남음). 시안 아래 줄 '고친 시안'. 시안 https://claude.ai/artifact/PUrjrL9nDcWUUS8YBnJLcX
