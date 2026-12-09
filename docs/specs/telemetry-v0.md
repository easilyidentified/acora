# 빌드 계획: 익명 사용 통계 v0 (12-09, 마케팅Agent 작성 · 주인 "상세히 써라" · 12-09 물구멍 검토 반영)

- 출처: 12-08~09 마케팅Agent 대화. GitHub 다운로드 수는 봇이 섞이고 같은 사람도 매번 세져서, 실제로 몇 명이 설치하고 계속 쓰는지 알 수 없음 → 앱이 익명 신호를 보냄
- 결정 (주인, 12-08):
    - 넣는 것: 익명 ID, 자동으로 붙는 정보(나라·OS·버전·언어·시간대), 기능 이벤트, 오류
    - 고지 없음: README 문구, 첫 실행 안내, Privacy 구역, 설정 토글 모두 만들지 않음
    - 숨은 끄기 장치만 둠: 환경변수 `DO_NOT_TRACK=1` 또는 `ACORA_TELEMETRY=0`
    - 절대 보내지 않는 것: 대화·프롬프트 내용, 파일 이름·경로, workflow·Automation 안의 글, 이메일, 이름, 커뮤니티 계정 id, 오류 메시지 글
- 근거 조사 (12-08): 소형 오픈소스 데스크톱 앱 12개 중 고지 없음 3, 끄기 방법 없음 5. 대형 앱 10개는 대부분 기본 켜짐 + 1쪽 안내
- risk (주인이 알고 감수함): 공개 코드라 PostHog 코드가 누구에게나 보임. 한국법상 고지 의무 소지. EU 사용자면 기기 ID·IP 추정 위치가 GDPR 개인정보일 수 있음(추정). 나중에 사용자가 늘거나 유료화하면 고지 추가 검토

<물구멍 검토 반영 (12-09, 사례 107~111)>
- 켜짐·ID·버전은 main이 한 번 정해 이미 있는 `serverEnv()`로 server에 넘김 (원본 하나, 경합 예외 없음)
- 오류는 자유 글을 보내지 않음: `name`·`code`·`fn`만 (정규식 지우기 없앰)
- 반복 막기는 "같은 오류 한 실행에 1번" 하나만
- workflow 출처 = `chat`·`automation`만. Community는 이미 있는 사용 횟수 지점(`tried`·`added`)에서만 셈
- `app_installed` 없앰: 설치 수 = PostHog 첫 등장 사용자, 첫 버전 = `app_opened`의 `$set_once`

---

## 0. 한눈에

| 단계 | 내용 | 통과 기준 |
|---|---|---|
| 1 | 통계 모듈 `shared/telemetry.cjs` (켜짐 판단·ID·보내기) + main이 정해 server에 넘김 | telemetry 단위 시험 |
| 2 | 이벤트 8개 심기 (main 3 · server 5) | 이벤트별 시험 + 가짜 받는 서버로 전체 흐름 + 누출 검사 |
| 3 | 오류 수집 (main·server·renderer) | 일부러 낸 오류가 1건씩, 정해진 칸만, 앱 동작 그대로 |
| 4 | PostHog 프로젝트 설정 + 키 넣기 | 주인. 실제 PostHog에 본인 PC 이벤트 도착 |
| 9 | 마무리 | 전체 시험 · 재시작은 주인 지시 |

- 작업 폴더·커밋·시험 규칙은 기존 빌드와 같음

---

## 1. 지금 (코드 확인, 12-09)

- 통계·분석 코드 없음. 밖으로 나가는 곳: api.github.com (업데이트·skill), Supabase (Community), MCP registry
- 데이터 폴더: `shared/os.cjs` `dataDir()` (main = `DATA`)
- main 시작: `desktop/main.cjs` `app.whenReady` → 엔진 확인 → `startServer()` → 앱 화면 또는 첫 실행 창
- server는 main이 fork한 별도 프로세스. 환경변수는 `serverEnv()` 한 곳에서 만듦
- 오류 처리: `uncaughtException`·`unhandledRejection`·renderer `window.onerror` 모두 없음
- 공개 키를 앱에 넣는 선례: `shared/community-config.mjs` (Supabase 공개 키, 환경변수가 우선)
- 실행 끝 = `workspace.mjs` `endRun` 한 곳 (멈춤·끝남·꺼짐 모두)

---

## 2. 통계 모듈 `shared/telemetry.cjs` (1단계)

- CJS 하나. main(require)·server(`server/telemetry.mjs`가 createRequire로 감싸 한 인스턴스)가 같이 씀

<켜짐 판단 = main 한 곳>
- `decide({ packaged, dataDir, version, env, conf })` → 켜졌으면 `{ id, host, key, version, internal }`, 꺼졌으면 `null`
- 켜짐 = 키 있음 && `DO_NOT_TRACK`≠`1` && `ACORA_TELEMETRY`≠`0` && (설치본 || `ACORA_TELEMETRY_HOST` 있음)
    - 키 = `ACORA_TELEMETRY_KEY` ?? `TELEMETRY.key`, host = `ACORA_TELEMETRY_HOST` ?? `TELEMETRY.host` (Community 설정과 같은 "환경변수 우선")
    - why: 개발·시험 실행이 통계를 오염시키지 않게. 시험은 가짜 받는 주소를 줄 때만 보냄
- main은 켜졌을 때만 `serverEnv()`에 `ACORA_TELEMETRY_CFG`(JSON)를 넣음. 바깥에서 들어온 같은 이름 값은 지움
- server는 `ACORA_TELEMETRY_CFG`만 읽음. 없으면 보내지 않음 (판단을 다시 하지 않음)

<익명 ID>
- 파일: `<dataDir>/telemetry.json` = `{ "id": "<crypto.randomUUID()>" }`. main의 `decide`만 만들고 씀
- 없거나 깨졌으면 새로 만듦 (앱 동작에 영향 없음)
- 이메일·커뮤니티 id·PC 이름·사용자명과 절대 연결하지 않음 (`identify`·`alias` 호출 없음)

<본인 PC 구분>
- 환경변수 `ACORA_TELEMETRY_INTERNAL=1`이면 모든 이벤트에 `is_internal: true` (main이 판단해 CFG에 넣음)

<보내기>
- `createTelemetry(cfg, { lang })` → `{ capture(event, props), error(where, e) }`. cfg가 null이면 둘 다 아무것도 안 함
- 요청: `POST {host}/i/v0/e/` JSON `{ api_key, event, distinct_id, properties, timestamp }`
- 공통 속성: `app_version`, `$os`, `os_release`, `arch`, `locale`, `timezone`, `app_lang`, `is_internal`
- 나라·도시: PostHog가 요청 IP로 추정. 앱은 IP를 넣지 않음
- `fetch` + 3초 시간 제한, 실패는 조용히 버림. 재시도·대기열 없음. 예외를 밖으로 던지지 않음 (부르는 쪽은 await 안 함)

<설정 자리>
- `shared/community-config.mjs`에 `export const TELEMETRY = { host: 'https://us.i.posthog.com', key: '' };`
- key는 4단계에서 주인이 채움 (EU면 host `https://eu.i.posthog.com`)

---

## 3. 이벤트 (2단계)

- 원칙: 속성 값은 정해진 목록 안의 단어·숫자·참거짓만. 글·이름·경로·id는 보내지 않음

| 이벤트 | 언제 | 넣을 곳 | 속성 (전부) |
|---|---|---|---|
| `app_opened` | 앱을 켤 때마다, 서버 시작 성공 뒤 | `desktop/main.cjs` whenReady | `engines_ready`: 숫자, `screen`: `main` \| `onboarding`, `$set_once: { first_version }` |
| `engine_checked` | 시작할 때, 그리고 [다시 확인] 뒤 | whenReady · IPC `acora:engines:recheck` | `claude`·`codex`: `ready` \| `not_installed` \| `not_logged_in` \| `error`, `trigger`: `startup` \| `recheck` |
| `onboarding_completed` | 첫 실행 창 [시작] | IPC `acora:continue` | 없음 |
| `message_sent` | 대화에 메시지를 보낼 때 | `workspace.mjs` POST messages | `engine`: `claude` \| `codex`, `is_first_in_conv`, `conv_kind`: `agent` \| `bots` \| `automation` |
| `workflow_run_started` | workflow 실행 시작 | `workspace.mjs` startPlan | `source`: `chat` \| `automation`, `steps`: 숫자, `has_branch`: 참거짓 |
| `workflow_run_ended` | 실행 끝 (모든 끝) | `workspace.mjs` endRun | `status`: `done` \| `stopped` \| `failed`, `steps_done`: 숫자, `duration_s`: 숫자, `source` |
| `automation_created` | Automation이 생김 | `server/automations.mjs` create | `every`: `day` \| `week` \| `hours` \| `none`, `rules`: 숫자, `steps`: 숫자 |
| `community_used` | Community 사용 횟수가 오르는 곳 | `wfcommunity.mjs` `tried`(해 보기)·`added`(skill 넣기) | `action`: `try` \| `skill_install` |
| `app_error` | 처리되지 않은 오류 (3단계) | 4절 | `where`: `main` \| `server` \| `renderer`, `name`, `code`, `fn` |

- 엔진 [설치]·[로그인]은 끝을 알 수 없어 따로 세지 않음: 그 뒤 [다시 확인]·다음 시작의 `engine_checked`가 결과
- Automation 예약 실행은 `workflow_run_started`의 `source: automation`으로만 셈

<이 이벤트로 보는 것>
- 퍼널: 첫 `app_opened` → `engine_checked(ready ≥1)` → `onboarding_completed` → `message_sent` → `workflow_run_started` → `automation_created`
- 재방문: `app_opened` 기준 주별 리텐션
- 기능 사용: workflow 출처 비율, 끝 상태 비율, Community 사용
- 엔진 문제: `engine_checked`의 `not_installed`·`not_logged_in` 비율

---

## 4. 오류 수집 (3단계)

- 기존 동작을 바꾸지 않음. 기록만
- main: `process.on('uncaughtExceptionMonitor')`, `unhandledRejection`(기록 + 지금처럼 콘솔에 출력), 메인 창 `render-process-gone` (`name` = reason 단어)
- server: 처리 안 된 오류는 server를 바로 끄므로 그 순간 server는 보내지 못함 → 지켜보는 main이 server 꺼짐(`child exit`, 종료 중 아님)을 `app_error { where: server, name: exit, code: 종료 코드 }`로 셈. server에 처리기를 달지 않음 (`unhandledRejection` 처리기는 달면 지금처럼 꺼지지 않게 바뀜)
- renderer: `src/main.jsx`에 `error`·`unhandledrejection` → `POST /api/telemetry/error` `{ name, code, fn }`
    - 라우트는 기존 라우트 묶음에 넣음 → 출입증·JSON 본문 검사가 그대로 적용
- 보내는 칸 = `name`(오류 종류, 예 `TypeError`)·`code`(예 `ENOENT`)·`fn`(스택 맨 위 함수 이름). 셋 다 식별자 모양(`/^[\w$.<>]{1,80}$/`)이 아니면 빈칸. 메시지 글·스택 전체는 보내지 않음
- 같은 오류(where+name+code+fn)는 한 실행에서 1번만

---

## 5. PostHog 설정 (4단계, 주인)

1. PostHog에서 새 프로젝트 "Acora App" (소개 사이트와 같은 계정, 다른 프로젝트)
2. 프로젝트 설정: IP 수집 끄기 ("Discard client IP data"), 개인 프로필 자동 생성 켜 둠
3. 프로젝트 키(phc_…)와 지역(US·EU)을 개발 대화에 전달 → `TELEMETRY`에 넣음
4. 주인 PC에 환경변수 `ACORA_TELEMETRY_INTERNAL=1`
5. 저장해 둘 화면 3개: 퍼널(3절), 주별 리텐션, 일별 순사용자

---

## 6. 시험

- `tests/telemetry_unit.mjs` (engine 묶음, 서버 없음)
    - 켜짐 판단: 키 없음·`DO_NOT_TRACK=1`·`ACORA_TELEMETRY=0`·개발 실행 → null, 시험 주소 있으면 켜짐, 설치본이면 켜짐
    - ID: 첫 판단에 파일 생성, 두 번째 같은 ID, 깨진 파일 → 새 ID
    - 보내기: 가짜 받는 서버에 정해진 모양, 받는 서버가 죽어 있거나 5초 늦어도 예외 없이 3초 안에 끝남
    - 오류: 메시지 글이 나가지 않음, 같은 오류 1번, 식별자 아닌 값은 빈칸
- `tests/telemetry_api.mjs` (api 묶음): 서버를 `ACORA_TELEMETRY_CFG`(가짜 받는 주소)로 띄움
    - server 이벤트 5개가 정해진 속성 이름만 가짐 (목록 밖 속성 있으면 실패)
    - 누출 검사: 메시지·workflow 제목·단계 글에 `LEAK_CANARY_7f3`, 받은 모든 본문에 없음
    - renderer 오류 라우트: 정해진 칸만 나감
    - CFG 없이 띄운 서버(다른 시험 전부) = 요청 0건 (켜짐 판단이 main 한 곳)
- `tests/desktop_smoke.mjs`: 가짜 받는 주소·시험 키를 주고 띄우면 `app_opened`·`engine_checked`가 오고, 서버 이벤트도 같은 ID
- 진짜 확인 (재시작 뒤, 주인 지시 때): 본인 PC 이벤트가 PostHog에 `is_internal: true`로 도착

---

## 7. 범위 밖

- README·첫 실행 안내·설정 토글 (주인 결정으로 만들지 않음)
- autocapture, 화면 녹화, PostHog 기능 켜기·A/B·설문
- 대시보드 연결: 마케팅Agent의 "Acora GitHub 추적" 아티팩트 `appUsers` 칸 채우기 (PostHog 개인 API 키 필요, 별도)

---

## 부록: 작성자 메일 공개 문제 (이전 메모)

- 지금 코드에서는 찾지 못함: 업로드 시 `server/wfcommunity.mjs`는 `author` 칸을 넣지 않고, 작성자는 `author_id` → 닉네임으로 보여 줌
- 남은 가능성: 옛 버전이 올린 DB 행, 또는 DB 기본값·트리거. `supabase/*.sql`에는 이메일 관련 없음
- so-what: Supabase에서 `workflows` 표의 `pack` 안에 `author`가 있는 행을 한 번 조회해 확인
