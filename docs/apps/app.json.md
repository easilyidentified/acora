# app.json 설명

기준 코드: `server/apps.mjs`의 `checkManifest`. 설치·로딩 때 같은 검사를 거칩니다.

## 필드

| 필드 | 필수 | 규칙 |
|---|---|---|
| `id` | 필수 | 80자 이하. 소문자·숫자·하이픈, 점으로 2단 이상 (`me.myapp`). `acora.*`는 공식 앱만 |
| `name` | 필수 | 1~40자 (앞뒤 공백 제거 후) |
| `version` | 필수 | `숫자.숫자.숫자` (각 1~6자리, 예 `1.0.0`) |
| `entry` | 선택 | 시작 html. 기본 `index.html`. 패키지 안 `.html`·`.htm` 파일 |
| `icon` | 선택 | 패키지 안 이미지 경로 (예 `assets/icon.svg`). 비우면 아이콘 없음 |
| `permissions` | 선택 | 최대 20개. `{ "name", "why" }` 목록 |
| `style` | 선택 | 문자열 500자 이하. 이 앱에서 agent가 답하는 말투 |
| `network.allow` | 선택 | https 출처 최대 10개. `net` 권한이 허락돼야 실제로 열림 |
| `description` | 선택 | 앞 300자만 사용 |
| `author` | 선택 | 앞 80자만 사용 |
| `license`, `minAcora` | 선택 | 현재 서버가 검사하지 않음 (기록용) |

경로 규칙 (`entry`·`icon`): 300자 이하, `/`로 시작 금지, `..`·`.`·점으로 시작하는 이름 금지, 빈 칸 금지, 글자 `\ : * ? " < > | # %` 금지.

## 권한 이름

`agent.list` · `agent.talk` · `notify` · `net` · `data.read` · `file.pick` · `workflow.run`

- 각 권한: `why` 필수, 1~60자, 같은 권한 두 번 금지
- `data.read`·`file.pick`·`workflow.run`: 이름만 있고 아직 대응하는 SDK 함수 없음 (규격 4절 예정)

## network.allow

- 형식: `https://호스트[:포트]`. 경로·와일드카드·`http://` 불가
- 내 PC(localhost)·사설망·특수 주소 거부
- `net` 권한이 없으면 목록이 있어도 접속 안 열림
- 열리는 범위: 스크립트·스타일·이미지·글꼴·미디어·connect(fetch) 전부 그 출처 허용

## style

- agent 지침 뒤에 "이 화면에서의 말투"로만 붙음. agent의 정체성·지침·권한은 못 바꿈

## 오류 메시지와 뜻

| 메시지 | 뜻 |
|---|---|
| app.json이 객체가 아님 | 최상위가 `{ }`가 아님 |
| id 형식 (소문자·숫자·점·하이픈, 2단 이상) | `MyApp`, `myapp`(점 없음), 80자 초과 등 |
| id가 폴더 이름과 다름 | 설치 폴더 `<id>/<version>/`와 app.json 불일치 (개발 검사기는 생략) |
| acora.* 는 공식 앱만 | 공식 아닌 앱이 `acora.`로 시작 |
| version 형식 (1.0.0) | `1.0`, `v1.0.0` 등 |
| version이 폴더 이름과 다름 | 설치 폴더 이름과 불일치 |
| name 1~40자 | 이름 비었거나 40자 초과 |
| entry는 패키지 안 html | html이 아니거나 경로 규칙 위반 |
| icon 경로 | 경로 규칙 위반 |
| permissions 목록 | 배열이 아니거나 20개 초과 |
| 모르는 권한 X | 위 7개 외 이름 |
| 권한 X: why 1~60자 | 이유 없음 또는 60자 초과 |
| 권한 X 중복 | 같은 권한 반복 |
| style 500자 이하 | 문자열이 아니거나 초과 |
| network.allow 10곳 이하 | 배열이 아니거나 초과 |
| network.allow 주소 X (https 출처만, 내 PC·사설망 거부) | 형식 위반 또는 사설 주소 |

## 패키지 한도

- 패키지 전체 20MB, 파일 1개 5MB (앱 파일 제공 한도), 파일 수 2000개 이하 (zip 가져오기 기준)
- 점(`.`)으로 시작하는 파일·폴더는 제공되지 않음
- 심볼릭 링크로 패키지 밖을 가리키면 거부

## 예

```json
{
  "id": "me.myapp",
  "name": "내 앱",
  "version": "0.1.0",
  "description": "한 줄 설명",
  "author": "내 이름",
  "entry": "index.html",
  "permissions": [
    { "name": "agent.list", "why": "말을 걸 agent 고르기" },
    { "name": "agent.talk", "why": "고른 agent에게 질문하고 답 받기" }
  ],
  "style": "짧게 답함",
  "network": { "allow": [] }
}
```
