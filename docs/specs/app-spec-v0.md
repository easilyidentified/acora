# Acora 앱 규격 v0 (L1 초안 2판, 2026-11-24)

목표: Acora를 앱 허브로. 왼쪽 위 앱 전환 자리만 고정, 나머지 화면 전체를 앱이 씀.
핵심 (11-24 사용자 결정): AI는 앱마다 따로 굴러가지 않음. 사용자의 agent가 하나의 정체성(지침·메모리·개인 설정·커넥터·플러그인)으로 모든 앱에 걸쳐 일함. 앱 = agent를 쓰는 새 화면·새 도구 → 사용자는 Acora를 중심으로 자기 agent를 계속 넓힘.
기반: 블록 규격 v0(`../블록규격_v0_2026-11-21.md`)의 패키지·격리·신호를 앱으로 넓힘. 첫 앱 = 채팅 앱 (그록봇 대체, 같은 규격으로 만들어 규격 검증).
변경 가능: 이 문서는 정책 초안. 장터를 열기 전까지는 자유롭게 바꿈. 단 3절 격리·4절 신원 붙이기·5절 호스트 승인은 뼈대라 나중에 넣기 어려움 → 처음부터 넣음.

---

## 0. 원칙

1. agent는 하나: 앱은 AI를 따로 갖지 않음. 앱이 말을 걸면 사용자의 agent가 평소 설정 그대로(Claude 개인 설정, Acora에서 켠 플러그인·커넥터, agent 지침·메모리) 답하고 일함
2. 앱 화면은 격리: 앱 코드는 격리 iframe(`sandbox="allow-scripts"`, same-origin 금지)에서만 실행. Acora 화면·저장소·다른 앱에 직접 접근 불가
3. 통로 하나: 앱이 할 수 있는 일 = SDK로 Acora(호스트)에 부탁하는 것뿐
4. 신원은 호스트가 붙임: 부탁을 보낸 iframe을 호스트가 `event.source`로 확인 → 앱 id를 호스트가 붙여 서버로. 앱이 스스로 주장하는 신원은 믿지 않음
5. 승인은 호스트가 그림: agent가 위험한 일(파일 쓰기·명령·보내기·커넥터 쓰기)을 하려 할 때의 승인창은 앱 위에 호스트가 띄움. 앱은 승인창을 그리거나 누를 수 없음 → 앱이 agent를 시켜도 마지막 결정은 사람
6. 서버가 최종 검사: 화면 검사를 뚫어도 서버가 앱별 허락 목록을 다시 확인
7. 선언한 것만: `app.json`에 없는 권한·주소는 요청 불가. 업데이트로 늘면 다시 동의
8. 기록과 끄기: 앱이 agent에 보낸 말은 "앱 이름으로 보냄" 표시와 함께 대화에 남음. 앱을 끄면 즉시 모든 권한 정지

---

## 1. 용어

| 용어 | 뜻 |
|---|---|
| 호스트 | Acora 본체 (Electron 창 + 서버) |
| agent | 사용자의 AI 직원. 지침·메모리·대화·Workflow·아티팩트를 가짐. 모든 앱에서 같은 agent |
| 내장 앱 | 호스트 코드로 만든 앱. 지금의 Agent 화면 = 내장 앱 "Agent". 격리 대상 아님 |
| 앱 | 패키지로 설치하는 앱. 이 규격의 대상. 채팅 앱도 여기에 속함 |
| SDK | 앱 안에 넣는 `acora-app-sdk.js`. 호스트에 부탁하는 함수 모음 |

---

## 2. 앱 패키지

```
my-app/
  app.json      선언 파일
  index.html    시작 화면
  assets/...    그림·글꼴·스크립트 (선택, 패키지 안 파일만)
```

app.json
```json
{
  "id": "acora.chat",
  "name": "채팅",
  "version": "1.0.0",
  "description": "agent와 짧게 주고받는 채팅",
  "author": "acora",
  "license": "MIT",
  "icon": "assets/icon.svg",
  "entry": "index.html",
  "minAcora": "0.1.0",
  "sources": [],
  "permissions": [
    { "name": "agent.talk", "why": "agent와 대화" },
    { "name": "agent.list", "why": "대화할 agent 고르기" },
    { "name": "notify",     "why": "답이 오면 알림" }
  ],
  "style": "짧게 답함. 한두 문장, 필요할 때만 목록",
  "network": { "allow": [] }
}
```
- id: 소문자·숫자·점·하이픈, 2단 이상 (`작성자.앱이름`). `acora.*`는 공식 앱만
- permissions: 이름 + 사용자에게 보여 줄 이유(`why`, 60자 이하) 필수
- style: 이 앱에서 agent가 답하는 말투 (500자 이하). agent 지침 뒤에 "이 화면에서의 말투"로만 붙음. agent의 정체성·지침·권한을 바꾸지 못함
- network.allow: 앱 화면이 직접 접속할 https 출처 (경로·와일드카드 없음, 내 PC·사설망 거부). 블록 `network.allow`와 같은 규칙
- 크기 상한: 패키지 20MB, 파일 1개 5MB (구현 때 조정)

---

## 3. 실행 구조

```
┌ 앱 전환 (호스트, 항상 고정) ┐┌ 앱 영역 ─────────────────────────┐
│ [A] Acora ▾                ││  내장 앱(Agent) = 호스트 React 화면 │
│   Agent                    ││  설치 앱 = 격리 iframe 1개          │
│   채팅                     ││  (승인창은 그 위에 호스트가 띄움)   │
│   ─ App 관리               ││                                    │
└────────────────────────────┘└────────────────────────────────────┘
```
- 앱 파일 응답: `/api/apps/<id>/<version>/<경로>` GET만, 정적 파일만
- 응답 CSP (블록 3절 틀): `sandbox allow-scripts; default-src 'none'; script·style·img·font·media·connect = <자기 폴더> + network.allow`
    - 결과: 앱은 서버 API(`/api/...`)를 직접 부를 수 없음 → 반드시 SDK 통로
- 격리 iframe 추가 제한: 팝업·새 창·최상위 이동·다운로드·폼 제출 불가, Electron에서도 `will-navigate`·`window.open` 거부
- 앱을 바꿔도 iframe은 숨기기만 함. 오래 안 쓴 앱부터 내림 (동시 5개)

---

## 4. SDK 통로

메시지: `{ acora: 2, id, method, params }` (앱→호스트), `{ acora: 2, id, ok, result | error }` (응답), `{ acora: 2, event, data }` (호스트→앱)
- 블록 신호(`acora: 1`)와 번호로 구분

처리 순서
1. 호스트: `event.source`로 어느 앱 iframe인지 확인 (모르는 창이면 버림)
2. 호스트: method가 그 앱의 허락된 권한에 속하는지 확인 (아니면 `PERMISSION_DENIED`)
3. 호스트 → 서버 `POST /api/app-rpc/<appId>/<method>` (JSON, 같은 출처, 앱 요청 표시 `X-Acora-App`). 서버가 허락 목록을 다시 확인
4. 서버: `X-Acora-App` 요청은 사람 전용 API(승인·권한 모드·설정·설치·플러그인)에서 무조건 거절

SDK 함수 (v0)

| 함수 | 권한 | 내용 |
|---|---|---|
| `Acora.app.info()` | 기본 | 자기 id·버전·허락된 권한 |
| `Acora.ui.theme()` · `on('theme')` | 기본 | 테마·색 토큰 |
| `Acora.ui.toast(text)` | 기본 | 앱 안 짧은 알림 (120자) |
| `Acora.storage.get/set/list/remove` | 기본 | 앱 전용 저장 (5MB, 앱마다 분리. 화면 설정 같은 앱 자기 것만) |
| `Acora.agent.list()` | `agent.list` | agent 이름·아이콘 (지침·메모리 내용은 아님) |
| `Acora.conv.create({ agentId, title })` | `agent.talk` | 그 agent의 대화 만들기 (Agent 앱 대화 목록에도 같이 보임, 앱 이름 표시) |
| `Acora.conv.send(convId, text)` · `on('conv')` | `agent.talk` | 보내고 답·진행·승인 상태를 흐름으로 받음 |
| `Acora.conv.list({ agentId })` · `conv.messages(id)` | `agent.talk` | 이 앱에서 만든 대화 (v0) |
| `Acora.notify(title, body)` | `notify` | 윈도우 알림 |
| `Acora.pick.item({ kind })` | `data.read` | 사용자가 고른 대화·아티팩트 1개 읽기 |
| `Acora.pick.file()` | `file.pick` | 사용자가 고른 파일 1개 읽기 |
| `Acora.workflow.run(id, input)` | `workflow.run` | Workflow 실행 (그 Workflow 승인 규칙 그대로) |

- agent가 일하는 방식은 Agent 앱과 완전히 같음: 같은 개인 설정·플러그인·커넥터·메모리·권한 모드(기본/자동, `docs/specs/batch-perm.md`)
- 승인이 필요하면 서버가 승인 대기를 만들고, 호스트가 앱 위에 승인창을 띄움. 앱은 "승인 대기 중" 상태만 받음

---

## 5. 권한 4단계

| 단계 | 언제 허락 | 권한 |
|---|---|---|
| 기본 | 설치만으로 | 화면 그리기, 테마, 앱 안 알림, 앱 전용 저장 |
| 일반 | 설치 때 목록 보고 한 번 동의 | `agent.list` · `notify` · `net`(network.allow 주소) |
| 민감 | 설치 때 동의 + 어떤 agent에게 허락할지 고름 + 활동 기록 | `agent.talk` · `data.read` · `file.pick` · `workflow.run` |
| 금지 | 어떤 앱도 불가 | 6절 |

`agent.talk` (가장 강한 권한)
- 앱이 사용자 대신 agent에게 말을 거는 권한 = agent의 모든 능력을 간접으로 씀
- 설치 때 허락할 agent를 고름 (전체 / 일부). 나중에 바꿀 수 있음
- 안전장치: 위험한 일은 agent 권한 모드의 승인을 그대로 거침 (승인창은 호스트가 그림, 원칙 5). 자동 모드면 자동 모드대로 (사용자가 Agent 앱에서 정한 것과 같음)
- 앱이 보낸 말은 대화에 "채팅 앱에서" 표시로 남음
- 출처별 기본값: [Acora 공식] 앱은 설치 때 전체 agent 허락이 기본 / [GitHub]·[내 폴더] 앱은 기본 없음 (사용자가 고름)
- 외부 앱 자동 모드 예외 (11-24, VS Code 비교 반영): agent가 자동 모드여도 [GitHub]·[내 폴더] 앱이 보낸 말로 시작된 위험한 일은 승인창을 띄움. [Acora 공식] 앱은 agent 권한 모드 그대로
    - why: VS Code는 AI 자동 승인을 켜면 확장이 시킨 일도 확인 없이 실행됨. 이 구멍을 처음부터 막음
    - 구현: 앱 대화 차례(turn)마다 보낸 앱의 출처를 붙이고, 출처가 외부면 그 차례만 기본 모드로 실행

---

## 6. 금지 (구조적으로 길이 없음)

| 금지 | 막는 방법 |
|---|---|
| 승인창 그리기·누르기, 권한 모드 변경 | 승인은 호스트 화면 + 화면 비밀값 (`server/uisecret.mjs`). 서버가 `X-Acora-App` 요청 거절 |
| agent 지침·메모리 직접 읽기·고치기 | SDK에 없음 (agent가 대화 중 스스로 쓰는 것은 agent의 일) |
| 화면 비밀값 | 앱 iframe에 preload 없음 |
| 다른 앱 저장소 | 서버가 앱 id로 나눠 저장, 앱 id는 호스트가 붙임 |
| 플러그인·MCP·앱 설치, Claude 개인 설정 변경 | SDK에 없음 + 사람 전용 API |
| PC 명령을 앱이 직접 실행 | SDK에 없음 (agent가 하면 agent 승인 절차) |
| 내 PC·사설망 접속 | CSP + network.allow 검사 |
| Acora 화면 조작, 새 창, 이동 | sandbox + Electron 이동·팝업 거부 |
| 업데이트로 몰래 권한 늘리기 | 새 권한이 있으면 다시 동의 전까지 이전 버전 유지 |

---

## 7. 설치·업데이트·삭제

- 설치 경로 (v0): 함께 배포(공식), zip, GitHub 주소(커밋 고정), 내 폴더(개발 모드)
- 출처 표시: [Acora 공식] / [GitHub, 검증 안 됨] / [내 폴더, 개발 중]
- 설치 순서: 패키지 검사(블록 가져오기 검사 재사용) → [외부 게시자 처음이면] 게시자 신뢰 창 → 권한 동의 화면 (+ `agent.talk`이면 agent 고르기) → 설치
- 게시자 신뢰 창 (VS Code 1.97과 같은 장치): 그 게시자(`id` 앞부분, GitHub면 저장소 주인)의 앱을 처음 설치할 때 "이 게시자를 믿습니까?" 한 번. 믿은 게시자 목록은 App 관리에서 보고 지움
- 장터 단계 (v0 아님): 신원 확인 게시자 인증 표시, 올릴 때 자동 코드 검사(난독화·외부 코드 내려받아 실행·권한과 맞지 않는 동작), 신고·내림
- 업데이트: 권한이 늘면 동의 전까지 이전 버전 유지
- 삭제: 앱 파일 + 앱 전용 저장 삭제. 대화는 agent의 것이라 남음
- 끄기: 즉시 iframe 내림 + 서버 허락 정지

---

## 8. 한도·기록

- 한도 (기본값, 설정에서 변경): 앱별 하루 agent에게 보내는 말 200회, 앱 전용 저장 5MB, 동시 앱 5개
    - why: 앱 하나가 사용량 한도를 다 쓰지 못하게. 공식 앱은 한도 없음이 기본
- 활동 기록: 설치·삭제·권한 변경·민감 권한 사용·한도 초과 → 앱 관리 화면, 90일 보관

---

## 9. 채팅 앱 v1 (그록봇 대체)

- 권한: `agent.list`, `agent.talk`, `notify` (공식 앱 → 전체 agent 허락이 기본)
- agent: 기본 agent와 대화. 위에서 agent를 바꿀 수 있음. 같은 agent의 기억·지침·플러그인·커넥터 그대로
- 말투(style): 짧게. 한두 문장
- 알아서 하는 범위: agent 권한 모드를 따름 (자동 모드면 묻지 않고 함, 기본 모드면 위험한 일만 승인창)
- 화면: 채팅 전용 (Agent 앱 대화와 다른 모양: 말풍선, 빠른 입력). 대화는 Agent 앱 대화 목록에도 남음
- 그록봇에서 가져올 기능: 11절 열린 결정

---

## 10. 보안 시험 (L8, 악성 앱 흉내)

모두 막혀야 통과
- 서버 API 직접 호출 (`fetch('/api/...')`)
- 선언 안 한 주소·localhost·사설망 접속
- 다른 앱 id 사칭, 다른 앱 저장소 읽기
- 허락 안 한 agent에게 말 걸기
- 승인·권한 모드·설치·플러그인 API 호출
- 승인창 흉내·자동 누르기 (승인은 화면 비밀값 없이는 통과 안 됨)
- 자동 모드에서 외부 앱이 보낸 말 → 위험한 일에 승인창이 뜸
- 허락 안 된 권한의 함수 호출, 끈 권한 호출
- `window.top` 조작, 새 창, 최상위 이동, 다운로드
- 업데이트로 권한 추가 → 동의 전 실행 안 됨

---

## 11. 열린 결정

- 채팅 앱이 그록봇에서 이어받을 기능 (예: 성격·말투 선택, 음성, 실시간 정보, 항상 위 작은 창)
- 한도 기본값
- 유료 앱·결제·정산, 공식 앱 서명, 인증 표시·장터 검사 (장터 단계, 7절)
- 채팅 앱이 그록봇에서 더 가져올 기능: v1은 "짧은 말투 + 채팅 화면"까지 (11-24 기본안)
- 앱끼리 데이터 주고받기 (v0 없음)

---

## 12. 구현 순서 (L2~L8)

| 단계 | 내용 | 주 파일 |
|---|---|---|
| L2 | 앱 전환 드롭다운, 내장 앱 Agent | `src/App.jsx`, `AgentWorkspace.jsx` |
| L3 | 앱 파일 제공·CSP, SDK 통로, `/api/app-rpc`, 앱 요청 거절 경계, 승인창을 앱 위에 | `server/apps.mjs`(새), `shared/blockcsp.mjs`, `src/apps/host.js`(새), `acora-app-sdk.js` |
| L4 | 동의 화면, agent 고르기, 활동 기록 | `src/apps/` |
| L5 | App 관리 화면, zip·GitHub·폴더 설치 | `server/apps.mjs`, `blockimport.mjs` 재사용 |
| L6 | 템플릿, 개발 모드, 설명서, Claude용 지침 | `apps/template/`, `docs/` |
| L7 | 채팅 앱 v1 | `apps/built/acora.chat/` |
| L8 | 보안 시험 | `tests/app_security.mjs` |
