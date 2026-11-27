# SDK 설명

앱 시작 html(`entry`)에는 서버가 SDK를 자동으로 끼워 줍니다. `<script src>` 없이 바로 `Acora`를 쓰면 됩니다.

- 끼워지는 파일은 `entry` 하나뿐. 다른 html에서는 `Acora`가 없음 (한 페이지 앱으로 만들기)
- 모든 함수는 Promise를 돌려줌. 실패하면 `Error` (`e.code` = 오류 코드, `e.message` = 사용자에게 보일 이유 또는 코드)
- 앱이 보내는 id·이름은 믿지 않음. 신원은 호스트가 붙임
- 부탁은 30초 안에 답이 없으면 `Error('TIMEOUT')` (`e.code = 'TIMEOUT'`). `Acora.call(method, params, { timeout: ms })`로 바꿈, `conv.send(convId, text, { timeout: ms })`도 같음 (`send`는 큐에 넣을 때까지만 기다려 보통 빠름)

## 기본 (권한 없이 사용)

| 함수 | 반환 | 내용 |
|---|---|---|
| `Acora.app.info()` | `{ id, name, version, source, permissions }` | 자기 정보. `source` = official/github/local, `permissions` = 실제 허락된 권한 이름 |
| `Acora.ui.theme()` | `{ theme: 'dark' 또는 'light', tokens }` | 지금 테마. tokens: `bg surface surface-2 text muted faint border accent on-accent ok warn err font r-ctl r-md r-card hover selected` (`hover` = 마우스 올린 줄, `selected` = 고른 목록 줄) |
| `Acora.ui.visible()` | `true`/`false` (바로 값, Promise 아님) | 앱이 지금 보이는지 (앱 전환으로 숨기거나 창이 가려지면 `false`). 초기값 `true`, `visibility` 이벤트로 갱신 |
| `Acora.ui.toast(text)` | `{ ok: true }` | 앱 위 짧은 알림 (120자까지) |
| `Acora.storage.get(key)` | 값 또는 `null` | 앱 전용 저장 읽기 |
| `Acora.storage.set(key, value)` | `{ ok: true }` | 저장. value = JSON으로 되는 값 (`undefined` 불가) |
| `Acora.storage.list()` | `['키', ...]` | 저장된 키 |
| `Acora.storage.remove(key)` | `{ ok: true }` | 지우기 (없어도 성공) |

- 저장 한도: 키 1~200자, 앱 전체 5MB, 앱마다 분리 (다른 앱은 못 봄)

## agent (권한 `agent.list`)

| 함수 | 반환 |
|---|---|
| `Acora.agent.list()` | `[{ id, name, avatar, default, talk }]` |

- `avatar`: `data:` 주소 또는 `null` (서버 주소는 CSP로 막혀 호스트가 바꿔 줌)
- `default`: 기본 agent
- `talk`: 이 앱이 말을 걸 수 있는지 (`agent.talk` 권한 + 그 agent 허락 둘 다 필요)
- agent의 지침·메모리는 주지 않음

## 대화 (권한 `agent.talk`)

| 함수 | 반환 | 내용 |
|---|---|---|
| `Acora.conv.create({ agentId, title })` | `{ id, title, agentId, createdAt, updatedAt, working }` | 대화 만들기. title 60자까지, 비우면 앱 이름 |
| `Acora.conv.send(convId, text)` | `{ messageId }` | 말 보내기. text 1~8000자 |
| `Acora.conv.list({ agentId })` | `[대화...]` | 이 앱이 만든 대화만, 최근 순. agentId 생략하면 전부 |
| `Acora.conv.stop(convId)` | `{ stopped }` | 답하는 중인 턴 멈추기 (`1` = 멈춤, `0` = 멈출 게 없음). 대기 중인 말은 그대로 |
| `Acora.conv.rename(convId, title)` | 대화 | 제목 바꾸기. 1~80자 (아니면 `INVALID_TITLE`). 직접 붙인 제목은 자동 제목이 덮지 않음 |
| `Acora.conv.messages(convId)` | `{ conv, messages, waiting }` | messages = `[{ id, authorType('human' 또는 'agent'), author, text, createdAt, viaApp? }]`, `waiting` = 승인 대기 중 여부 |

- 대화는 Agent 앱 대화 목록에도 "앱 이름으로 보냄" 표시와 함께 보임
- 이 앱이 만든 대화만 읽고 보낼 수 있음 (다른 대화는 `CONV_NOT_FOUND`)
- `send`는 보내기만 함. 답은 `conv` 이벤트의 `message`로 바로 받음 (빈틈이 있을 때만 `messages`로 다시 읽기)
- 위험한 일은 agent 권한 모드의 승인 창을 거침 (창은 호스트가 그림, 앱은 "대기 중"만 앎). 자동 모드여도 외부 앱(github·내 폴더)이 보낸 말의 위험한 일은 승인 창이 뜸

## 알림 (권한 `notify`)

| 함수 | 반환 | 내용 |
|---|---|---|
| `Acora.notify(title, body)` | `{ title, body }` | title 60자·body 200자까지. 앱이 보이고 창에 초점이 있으면 앱 위 알림, 아니면 윈도우 알림 (앱마다 10초에 1번, 그 사이 것은 버림) |

## 이벤트: `Acora.on(name, fn)`

반환값 = 구독 해제 함수. 호스트가 앱에 보냄.

| 이름 | data | 언제 |
|---|---|---|
| `theme` | `ui.theme()`와 같은 모양 | 테마가 바뀔 때 |
| `conv` | `{ convId, working, doing, messageId, title?, message? }` | 이 앱 대화의 진행·새 글. `working=false`면 끝. `message` = 새·바뀐 글 `{ id, authorType, text, createdAt }`, `title` = 지금 대화 제목. `messageId`만 있고 `message`가 없으면 글이 지워졌거나 못 실어 온 것 → `messages`로 다시 읽기 |
| `conv` | `{ convId, partial }` | 답이 만들어지는 중 (누적 글) |
| `visibility` | `{ visible, focused }` | 앱 전환으로 보임·숨김이 바뀌거나 창 초점이 바뀔 때 (`visible` = 앱이 보임, `focused` = Acora 창에 초점) |
| `approval` | `{ convId, waiting }` | 승인 대기 시작·끝. 승인 내용은 앱에 안 줌 |

- `conv`는 두 모양이 같은 이름으로 옴: `data.partial !== undefined`인지로 구분

## 낮은 층: `Acora.call(method, params)`

위 함수들이 부르는 통로. `method`는 `conv.send` 같은 이름. 표에 없는 이름은 `PERMISSION_DENIED`.

## 오류 코드

| 코드 | 뜻 |
|---|---|
| `PERMISSION_DENIED` | app.json에 없거나 사용자가 허락 안 한 기능, 또는 모르는 함수 |
| `RATE_LIMITED` | 1초에 50번 넘게 부탁함 |
| `METHOD_NOT_FOUND` | 서버에 없는 함수 |
| `APP_DISABLED` · `APP_NOT_FOUND` | 앱이 꺼짐·없음 |
| `INVALID_KEY` | 저장 키가 비었거나 200자 초과 |
| `INVALID_VALUE` | `undefined`를 저장하려 함 |
| `STORAGE_FULL` | 앱 저장 5MB 초과 |
| `AGENT_NOT_FOUND` | 없는 agent id |
| `AGENT_NOT_ALLOWED` | 허락 안 받은 agent (만든 뒤 허락을 거둔 경우 포함) |
| `CONV_NOT_FOUND` | 이 앱이 만들지 않은 대화 |
| `INVALID_TITLE` | `conv.rename` 제목이 비었거나 80자 초과 |
| `TIMEOUT` | 30초 안에 호스트 답이 없음 (SDK가 냄) |
| `INVALID_TEXT` | 빈 글 또는 8000자 초과 |
| `APP_DAILY_LIMIT` | 공식 외 앱의 하루 agent 전송 200번 초과 |

## 아직 없는 것 (규격 4절에 있으나 구현 전)

`Acora.pick.item` · `Acora.pick.file` · `Acora.workflow.run` (권한 이름 `data.read` `file.pick` `workflow.run`만 먼저 있음)

## 쓰는 패턴

```js
// 테마
Acora.ui.theme().then(apply); Acora.on('theme', apply);
// 말 걸고 답 받기
const conv = await Acora.conv.create({ agentId, title: '내 앱' });
await Acora.conv.send(conv.id, '안녕');
Acora.on('conv', (e) => { if (e.convId !== conv.id) return; if (e.message) add(e.message); else if (e.messageId) Acora.conv.messages(conv.id).then(show); });
// 멈추기 · 제목 바꾸기 · 보일 때만 갱신
await Acora.conv.stop(conv.id); await Acora.conv.rename(conv.id, '새 제목');
Acora.on('visibility', (e) => { if (e.visible) refreshIfStale(); });
```
