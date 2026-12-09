# 빌드 v18 계획: agent 메모리 = Claude Code 방식 (12-08, 주인 "claude 방식으로 바꿀 것" · 물구멍 검토 반영 · 사례 103~106)

- 출처: 12-08 주인 질문 "꼭 50KB로 제한해야 하나? claude는 어떻게 하나?" → Claude 방식으로 결정 → 물구멍 검토 4건 + 표현 1건 반영
- 원칙: Claude가 하는 대로 (memory `follow-claude-practice` · `no-crippling-engine-features`: 엔진에서 되는 건 줄이지 않고, 안 되는 건 더하지 않음)
- 결정 (12-08 주인 "반영하고 빌드"): 기본 비서 메모리 = 없음 그대로 · Codex = 엔진 메모리 칸으로 판단 (G5)

---

## 0. 한눈에

| 단계 | 내용 | 규모 (추정) | 통과 기준 |
|---|---|---|---|
| 0 | 진짜 Claude 확인 G1~G4 + Codex 문서 G5 | S | 끝남 (아래 결과) |
| 1 | 엔진 약속 `memory` 칸 · Claude = `autoMemoryDirectory` · 앞 2,000자·`memory_*` 도구 없앰 | S | engine_claude · engine_contract · project_flow · caps |
| 2 | 옛 메모리 = 데이터 버전 한 번 (agent schema 2) | S | store_engine |
| 3 | 화면: 메모리 칸 = 파일 목록 + 보기·편집, 50KB 없앰, [폴더 열기] | S~M | agent_ui |
| 9 | 마무리 | | 전체 시험 · 재시작은 주인 지시 |

- 작업 폴더 `acora-wt/v18` 하나 + `npm ci --prefer-offline`. 단계마다 커밋 + dev push
- 시험 규칙 그대로. 진짜 claude는 0단계만 (haiku 4번)

---

## 1. 지금 (코드 확인)

- agent 메모리 = 파일 하나 `문서\Acora\agents\<이름>\memory\MEMORY.md` (`server/store/repo.mjs:371` agentPaths)
- 쓰기 50KB 상한 (`server/agents/projects.mjs:12` MEM_MAX). 화면도 같은 오류 (`src/slots/AgentProfile.jsx:186`)
- 대화마다 앞 2,000자를 시스템 맥락에 붙임 (`projects.mjs:25` projNote → `workspace.mjs:427`)
- AI는 앱 도구 `memory_read`·`memory_write`로만 다룸 (`apptools.mjs:116`)
- 실제 크기 (12-08): 마케팅Agent 47KB·297줄(상한에 닿아 AI가 `archive-2026-12-08.md`로 복사해 둠) · workflows관리봇 31KB · 바지사장 22KB

## 2. Claude Code 방식 (공식 문서 code.claude.com/docs/en/memory)

| 항목 | Claude Code |
|---|---|
| 구조 | 폴더 하나 = 목차 `MEMORY.md`(한 줄에 기억 하나) + 주제별 파일 |
| 시작 때 넣는 양 | `MEMORY.md` 앞 200줄 또는 25KB 중 먼저 닿는 쪽 |
| 주제별 파일 | 시작 때 안 넣음. 필요할 때 보통 파일 도구로 읽음 |
| 쓰기 | 보통 파일 도구. 전체 용량 상한 없음 |
| 폴더 위치 | `autoMemoryDirectory` (절대 경로, `--settings`로도) |
| 끄기 | `autoMemoryEnabled: false` |

---

## 0단계 결과 (12-08, claude 2.1.337 · haiku · Acora와 같은 `-p` stream-json · `--settings` 파일)

| # | 확인 | 결과 |
|---|---|---|
| G1 | `--settings`의 `autoMemoryDirectory`를 `-p` 세션에서 따름 | 통과: 그 폴더 MEMORY.md의 표식(PELICAN-42)을 답함 |
| G2 | Claude Code 기본 동작: "기억해" → 그 폴더에 씀, 묻는지 | 통과: `--permission-mode default`인데도 승인 없이 주제 파일 + 목차 줄을 씀 (작업 폴더 밖 읽기 Glob은 거절됨 = 메모리 폴더 쓰기만 엔진이 허용). 파일 머리 = name·description·metadata(type 등) |
| G3 | 300줄 목차 | 통과: 시작 맥락에 "WARNING: MEMORY.md is 301 lines (limit: 200). Only part of it was loaded … move detail into topic files." |
| G4 | `autoMemoryEnabled: false` | 통과: 같은 표식을 모름(NONE) |
| G5 | Codex 메모리 (문서 developers.openai.com/codex/memories) | 있음, 다만 사용자 하나 단위 (`CODEX_HOME` 아래 memories, 기본 꺼짐, `[features] memories`). agent 폴더를 따로 줄 칸 없음 → agent 메모리 = 없음 (엔진 자체 메모리는 사용자 설정 그대로, 건드리지 않음) |

- G2 결과 = 규칙: 메모리 폴더 쓰기는 Claude Code 기본과 같게 둠 (Acora 규칙에 더하거나 빼는 것 없음. 기본 금지 규칙은 설정 파일 쓰기뿐이라 겹치지 않음, `server/capabilities.mjs:46`)

## 1단계. 엔진 약속 `memory` 칸 · Claude에 맡김

- 엔진 약속(`server/engines/engine.mjs`) `capabilities().memory` = 이 엔진이 agent 메모리 폴더를 직접 다룸 → start(opts)에 `memoryDir`
    - Claude = true · Codex = false (G5)
- 규칙 하나 (`claudeSettings`): `memoryDir`가 있으면 `autoMemoryDirectory: memoryDir`, 없으면 `autoMemoryEnabled: false`
    - agent 대화만 `memoryDir`을 받음. 기본 비서·제목 요약(complete)·커넥터 부르기 세션은 안 받음 → 꺼짐
- `workspace.mjs`: agent 대화이고 엔진 `memory`면 `memoryDir = agentPaths(id).memDir` 넘김. 엔진 이름 분기 없음
- 없앰 (원본 하나 = 엔진):
    - `projNote` (앞 2,000자) · PROJECT_PERSONA의 '메모리' 낱말
    - 앱 도구 `memory_read`·`memory_write` (+ AUTO_TOOLS·READONLY_TOOLS·진행 한 줄 글·i18n)
- 시험 (가짜 claude): agent 대화 `--settings`에 그 agent memDir · 기본 비서 = false · 시스템 맥락에 메모리 글 없음 · 도구 목록에 memory_* 없음 · Codex start에 memoryDir 없음

## 2단계. 옛 메모리 = 데이터 버전 한 번 (사례 106)

- `migrations.mjs` SCHEMA agent 1 → 2. 옮김은 파일 일이라 repo.load의 치우기 목록(`st.cleanup`, 이미 trash·unlink)에 `memIndex` 하나 더함
- agent.json schema가 1인 agent만, 한 번:
    - `memory\MEMORY.md`가 있고 비어 있지 않으면 → `old-memory.md`로 이름 바꿈 (겹치면 `old-memory-2.md` …), 머리에 name·description·type 줄
    - 새 `MEMORY.md` = 폴더의 `.md` 파일마다 한 줄 `- [이름](파일) — 설명` (옛 것 설명 = "v18 전 메모리 한 파일, 주제별로 나눠 옮길 것")
    - 내용은 판단하지 않음. 나누기·정리는 그 뒤 agent(LLM)가 G3 안내대로
- 시험: store_engine (schema 1 + 큰 MEMORY.md → 옮김 · 목차 줄 · 두 번 안 함 · 빈 파일은 그대로)

## 3단계. 화면: 메모리 칸

| 지금 | 바꿈 |
|---|---|
| MEMORY.md 하나 보기·편집, 50KB 넘으면 오류 | 파일 목록(MEMORY.md 맨 위) → 고르면 보기, [편집]은 그 파일만 · 50KB 오류 없앰 · [폴더 열기] (앱 창에서만, 기존 `revealPath`) |

- API: `GET /api/projects/:id/memory` = `{ dir, files:[{name, size, updatedAt}] }` · `GET|PUT .../memory/<파일>` = `{ name, text, updatedAt }`
    - 파일 이름 = 메모리 폴더 바로 안 `.md`만 (`..`·하위 폴더·다른 확장자 거절). 지우기는 [폴더 열기]로 (이번에 안 만듦)
- 시험: agent_ui (목록 · 파일 바꿔 보기 · 편집 저장 · 50KB 넘는 글 저장됨) · project_flow (이름 규칙 거절)

## 9단계. 마무리

- 병합 → 전체 시험 → 커밋·dev push
- 주인 지시 때: 백업 → dist 빌드 → 재시작 → 진짜 확인 (마케팅Agent 메모리 폴더에 `old-memory.md` + 목차 · 프로필 메모리 칸 · "기억해" 한 번 → 주제 파일 생김)

## 물구멍 점검 (계획 단계, 반영 끝)

- 원본 하나: 메모리 폴더 하나 · 넣는 양·쓰기·안내 = Claude Code. Acora는 폴더 위치만
- 엔진 분기 = 엔진 약속 칸 하나 (`parallelSubagents`·`side`와 같은 방식)
- 엔진에 없는 것은 더하지 않음: Codex agent 메모리 없음
- 옛 모양 데이터 = 데이터 버전 한 번 (읽는 곳마다 바꾸지 않음, 사람 기억에 기대지 않음)
- 안 만든 것: 크기 상한 · 지우기 버튼 · Codex용 목차 넣기

## 위험 · 한계

- risk: Claude Code가 이 동작을 바꾸면 Acora 메모리도 따라 바뀜 (맡긴 대가). 엔진 버전 올림 때 G1~G4 다시
- risk: Codex로 쓰던 agent는 메모리를 잃음 → 지금 agent.json에 엔진 칸이 없어 모두 Claude로 추정 (실사용 영향 없음, 추정)
- limit: 옮기기는 agent.json(schema 2)을 먼저 쓰고 치우기에서 옮김 → 그 사이 꺼지면 다시 하지 않음 (옛 MEMORY.md는 그대로 남아 잃는 것은 없음)
- limit: 공유 agent의 메모리는 주인 PC에만 (지금과 같음)
