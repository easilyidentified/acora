---
name: acora-app
description: Acora(윈도우 앱) 안에서 돌아가는 앱을 만들 때 사용. app.json + index.html 패키지, Acora SDK(agent 목록·대화·저장·테마), 격리 iframe(CSP) 제약, 권한 선언, 검사·zip 패키징을 안내한다. 사용자가 "Acora 앱 만들어줘", "acora 앱 패키지", "app.json 작성"을 요청하면 실행.
---

# Acora 앱 만들기

## 언제 쓰나

- 사용자가 Acora 앱(격리 iframe에서 도는 화면 앱)을 새로 만들거나 고칠 때
- 앱은 AI를 따로 갖지 않음. 사용자의 agent에게 SDK로 말을 걸어 씀

## 패키지 구조 (정확히)

```
my-app/
  app.json      선언 (필수, 폴더 맨 위)
  index.html    시작 화면 (entry 기본값)
  assets/...    그림·스크립트·글꼴 (선택, 패키지 안 파일만)
```

- 시작 html 하나에만 SDK가 자동으로 끼워짐 -> `<script src>` 불필요, 한 페이지 앱으로 만들기 (다른 html에는 `Acora` 없음)
- 점(`.`)으로 시작하는 파일·폴더 금지, 파일 1개 5MB, 전체 20MB, 파일 2000개 이하

## app.json 규칙

```json
{
  "id": "me.myapp", "name": "내 앱", "version": "0.1.0",
  "description": "한 줄", "author": "이름", "license": "MIT",
  "entry": "index.html",
  "permissions": [ { "name": "agent.list", "why": "agent 고르기" } ],
  "style": "짧게 답함",
  "network": { "allow": [] }
}
```

- id: 소문자·숫자·하이픈, 점으로 2단 이상, 80자 이하. `acora.*` 금지 (공식 전용)
- version: `1.0.0` 형식 / name: 1~40자 / style: 500자 이하 (agent 말투, 권한은 못 바꿈)
- permissions: 최대 20개. 이름은 `agent.list` `agent.talk` `notify` `net` `data.read` `file.pick` `workflow.run` 중에서. 각각 `why` 1~60자 필수, 중복 금지
- 필요한 권한만 선언 (사용자가 설치 때 보고 동의). `data.read` `file.pick` `workflow.run`은 아직 대응 SDK 함수 없음 -> 쓰지 않기
- network.allow: `https://호스트[:포트]` 최대 10개, 경로·와일드카드·http·localhost·사설망 불가, `net` 권한이 있어야 열림

## SDK 사용 (함수는 전부 Promise, 실패 시 `e.code`)

| 함수 | 권한 | 비고 |
|---|---|---|
| `Acora.app.info()` | 기본 | `{id,name,version,source,permissions}` |
| `Acora.ui.theme()` / `Acora.on('theme', fn)` | 기본 | `{theme, tokens}` 토큰: bg surface surface-2 text muted faint border accent on-accent ok warn err font r-ctl r-md r-card hover selected. `Acora.ui.visible()` = 지금 보이는지 (바로 값) |
| `Acora.ui.toast(text)` | 기본 | 120자 |
| `Acora.storage.get/set/list/remove` | 기본 | JSON 값, 키 200자, 앱 전체 5MB. get은 없으면 null |
| `Acora.agent.list()` | agent.list | `[{id,name,avatar,default,talk}]`. `talk`가 true인 agent에게만 말 걸 수 있음 |
| `Acora.conv.create({agentId,title})` | agent.talk | `{id,...}` |
| `Acora.conv.send(convId,text)` | agent.talk | 1~8000자. 보내기만 함, 답은 이벤트로 |
| `Acora.conv.stop(convId)` / `conv.rename(convId,title)` | agent.talk | stop = 답하는 중인 턴 멈춤 `{stopped}` / rename = 제목 1~80자 |
| `Acora.conv.list({agentId})` / `conv.messages(id)` | agent.talk | 이 앱이 만든 대화만. messages = `{conv,messages,waiting}` |
| `Acora.notify(title,body)` | notify | 보이는 중이면 앱 위 알림, 아니면 윈도우 알림 (앱당 10초 1번) |
| `Acora.on('conv'\|'approval'\|'theme'\|'visibility', fn)` | - | conv: `{convId,working,doing,messageId,title?,message?}` (message = 새·바뀐 글 `{id,authorType,text,createdAt}`) 또는 `{convId,partial}` / approval: `{convId,waiting}` / visibility: `{visible,focused}` |

모든 부탁은 30초 안에 답이 없으면 `Error('TIMEOUT')`. `Acora.call(method,params,{timeout:ms})`로 바꿀 수 있음.

패턴
```js
Acora.ui.theme().then(apply); Acora.on('theme', apply);          // 테마 토큰 -> CSS 변수
const conv = await Acora.conv.create({ agentId, title: '내 앱' });
await Acora.conv.send(conv.id, text);
Acora.on('conv', e => { if (e.convId === conv.id) { if (e.partial !== undefined) showPartial(e.partial); else if (e.message) add(e.message); else if (e.messageId) Acora.conv.messages(conv.id).then(show); } });  // message 없을 때만 다시 읽기
```

- 오류는 사용자에게 한 줄로 보여 주기 (`e.message`). 주요 코드: PERMISSION_DENIED, AGENT_NOT_ALLOWED, APP_DAILY_LIMIT, STORAGE_FULL

## CSP·격리 제약 (어기면 화면이 안 됨)

- 실행 환경: `sandbox="allow-scripts"`, same-origin 아님
- 외부 접속 금지: CDN 스크립트·글꼴·이미지 금지. 라이브러리는 패키지 안에 파일로 넣기 (`script-src`는 자기 폴더 + inline만)
- 서버 API(`/api/...`) 직접 호출 금지, 통로는 SDK뿐
- 네트워크가 꼭 필요하면 `network.allow` + `net` 권한 선언 (그 출처만 열림)
- 금지: `window.open`·팝업, `top`/`parent` 조작·이동, 다운로드, `<form>` 제출 (버튼 click·Enter keydown으로 처리), `alert/confirm/prompt` (toast 사용)
- `localStorage`·`sessionStorage`·쿠키 의존 금지 -> `Acora.storage`
- 승인 창은 앱이 못 그림 (호스트가 위에 띄움). 앱은 `approval` 이벤트로 "대기 중" 표시만

## 디자인 규칙

- 이모지 금지 (아이콘은 SVG)
- 색·모서리는 테마 토큰만 (`var(--bg)` `var(--surface)` `var(--text)` `var(--muted)` `var(--border)` `var(--accent)` `var(--on-accent)`). 하드코딩 색은 기본값(토큰 도착 전)까지만
- 모서리 6/8/12px (`--r-ctl` `--r-md` `--r-card`)
- 직관적으로: 작은 글씨 설명 문장 대신 아이콘 하나로 의미 전달, 설명은 `title` 툴팁, 오류만 한 줄 문장
- 다크·라이트 모두 확인 (`theme` 이벤트 처리 필수)

## 자기 검증 체크리스트

- [ ] `node apps/tools/check-app.mjs <폴더>` 오류 0개 (경고는 하나씩 확인)
- [ ] app.json: id 형식, acora.* 아님, 모든 권한에 why(60자 이하), 코드가 쓰는 SDK 함수의 권한이 선언돼 있음
- [ ] 안 쓰는 권한 없음
- [ ] 외부 URL·CDN·localStorage·window.open·form·alert 없음
- [ ] 테마 토큰으로 색 지정 + theme 이벤트 처리
- [ ] 이모지 없음
- [ ] 오류·빈 상태(agent 없음, 권한 없음)가 화면에 보임
- [ ] 파일 5MB·전체 20MB 이하, 점 파일 없음

## zip으로 묶기

- 폴더 맨 위에 `app.json`이 오게 (한 겹 감싸지 않기)
- Windows PowerShell: `Compress-Archive -Path .\my-app\* -DestinationPath my-app.zip`
- 시험은 Acora App 관리의 "내 폴더"(개발 모드)로 설치해 고치고 새로고침. 설치 화면 동작은 문서 `docs/apps/` 참고
