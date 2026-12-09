# 빌드 v17 계획: 앱 언어대로 Community 글 보이기 (12-08, 물구멍 검토 반영 · 사례 100~102)

- 목표: 앱 언어를 바꾸면 Community의 workflow·skill이 그 언어로 보임
- 주인 결정 (12-08)
    - DB에 언어별 글을 둠. 올라온 글의 언어를 알아보고 다른 언어로 번역 (ko → en, en → ko 양쪽)
    - workflow = 하루 1회, 새로 올라오거나 고쳐진 것만 번역
    - skill = 사용자가 올리지 않음. 주인 Automation "skill 매일 50개 추가"(매일 04:00, agent AG-1796301922417-37db)가 DB에 바로 넣음 → 그 뒤 번역 (5단계)
    - 번역 모델 = 가벼운 모델 (Claude = haiku)
    - workflow 실행 내용(pack.plan 단계 글·빈칸 이름·규칙)은 번역 안 함 → 받는 사람마다 실행 내용이 같게
- 범위 밖: skill 본체(SKILL.md, 남의 GitHub 저장소) · 앱 버튼·메뉴 글자 (이미 `shared/i18n/`) · ko·en 밖의 언어 (구조는 열어 둠, 4절)

---

## 0. 한눈에

| 단계 | 내용 | 규모 (추정) | 통과 기준 |
|---|---|---|---|
| 1 | SQL 006: 번역 칸 둘 | S | 대시보드에서 실행 · 옛 앱 목록 그대로 |
| 2 | 번역 함수 하나 (`shared/wftr.mjs`) | M | 가짜 모델로 칸별 언어 판정·형식 검사·물러남 |
| 3 | 번역 도구 `tools/i18n-fill.mjs` (workflow·skill 공통) | S | 가짜 Supabase로 한 바퀴 · 바뀐 것만 고름 |
| 4 | 서버: 앱 언어대로 골라 보내기 | S | wf_catalog_api 새 사례 |
| 5 | skill = 넣는 Automation(04:00) 뒤 05:00에 번역 | 코드 없음 | Automation 시각만 |
| 9 | 마무리 + Automation 제안 | | 전체 시험 · 진짜 실행은 주인 승인 뒤 |

- 예상 소요: 구현 약 2시간 (1단계 15분 · 2단계 50분 · 3단계 30분 · 4단계 30분) · 리뷰 20분 · 시험 40분 (npm test 10분 넘음, 뒤에서) → 합계 약 2시간 50분
- 갈래 하나 (`acora-wt/v17`). 파일: `supabase/006_i18n.sql` · `shared/wftr.mjs` · `tools/i18n-fill.mjs` · `server/wfcommunity.mjs` · `tests/` → 다른 갈래와 안 겹침
- 시험 규칙 그대로: 4300번대 · 임시 데이터 · 서버 1 + Edge 1 · 메모리 1.5GB 이하 시작 안 함 · 진짜 claude 0회 · 진짜 Supabase 0회 (`tests/fake-supabase.mjs`)

---

## 설계 결정

| # | 결정 | why | 기각한 안 |
|---|---|---|---|
| D1 | 원문 칸(title·summary·readme)은 그대로 + 번역 칸. 원문 언어는 저장하지 않고 칸마다 글에서 판정 | 옛 앱(0.3.x)이 원문 칸을 읽음 → 없앨 수 없음. 원문을 두 곳에 두면 한쪽만 고쳐져 어긋남. 원문 언어는 원문에서 바로 나오는 값 → 따로 두면 원본 둘 (검토 사례 100) | ko 칸·en 칸 따로 · 줄마다 `lang` 칸 |
| D2 | 번역은 미리 만들어 DB에 둠 | 보는 사람 요금제·시간 안 씀, 목록이 바로 뜸 | 볼 때마다 실시간 번역 |
| D3 | "바뀐 글" 판정 = 원문 지문(`src`, sha256 앞 16자). 번역 때 저장, 다음 번에 지금 원문 지문과 다르면 다시 번역 | Supabase `updated_at`은 좋아요·써 본 횟수·승인·번역 저장 때도 바뀜 (`schema.sql` `workflows_guard`) → 좋아요 하나에 재번역 | `updated_at` 비교 |
| D4 | 번역 함수·도구는 하나 (`shared/wftr.mjs` · `tools/i18n-fill.mjs`) | 번역 규칙·검사가 한 곳 | 길마다 따로 |
| D5 | 매일 도는 도구가 workflow·skill 둘 다 훑음 (지문 다른 것만) | skill도 주인 Automation이 DB에 바로 넣음 → 같은 길로 처리. 이미 올라간 skill 250개도 첫 회에 채워짐. 지문이 같으면 호출 0회 | skill 추가 Automation에 번역을 붙임 (다른 agent 소속 Automation을 고쳐야 하고 번역 길이 둘이 됨) |
| D6 | 번역 대상 = 카드·패널에 보이는 글: title · summary · readme | 주인 결정 (실행 내용 제외). 카드 그림(map)에는 단계 이름이 없음 (`shared/wfpack.mjs` `packMap` = id·kind·pos만) | pack 전체 |
| D7 | 보이는 곳은 모두 같은 고르기 함수 하나 (Community 목록·패널·Plugins 목록의 Community skill). 바로 써보기(wf-start)만 원문 | 같은 skill이 Community와 Plugins에서 다른 언어로 보이면 안 됨 (검토 사례 101). 실행 내용은 원문 하나 | 화면마다 따로 고르기 |
| D8 | 번역 칸 둘로 나눔: `tr`(제목·요약, 작음) · `tr_readme`(소개 글, 큼) | 목록은 250개 넘게 한 번에 읽음 (v16 측정 91KB) → 목록에 readme 번역이 섞이면 무거워짐 | 칸 하나 (목록마다 readme까지 받음) |
| D9 | 서버는 지문을 다시 검사하지 않음 (도구가 맞춰 둔 값을 믿음) | 원문을 고치는 길 = 관리자뿐 (사용자 update 막힘, `002_security.sql` `revoke update`) + 하루 안에 다시 맞춰짐. 서버 검사는 readme까지 읽어야 해 D8과 부딪힘 | 응답마다 지문 검사 |

---

## 1단계. SQL 006 (`supabase/006_i18n.sql`)

- 다시 실행해도 됨, 더하기만
- `workflows`·`skills` 둘 다
    - `tr jsonb not null default '{}'` (≤ 16KB): `{"src": "<원문 지문>", "en": {"title": "...", "summary": "..."}, "ko": {...}}`
        - 언어 키에는 그 언어가 아닌 원문 칸의 번역만 있음 (예: 제목은 영어·요약은 한국어인 글 = `ko.title`·`en.summary`)
    - `tr_readme jsonb not null default '{}'` (≤ 400KB): `{"en": "<소개 글>"}` 또는 `{"ko": ...}`
- 사용자 insert에서 세 칸은 비움: 004 `workflows_insert_guard`(이미 created_at 등을 덮어쓰는 곳)에 `new.tr := '{}'; new.tr_readme := '{}';` (사용자가 번역 칸에 임의 글을 못 넣게). 쓰기 = 관리자 키만
- 권한 확인함: workflows·skills 읽기·쓰기 grant가 표 단위 (`schema.sql:84~85`·`003:63`·`005:34`) → 새 칸 grant 따로 필요 없음, 대신 사용자 insert로 번역 칸이 써지므로 위 guard가 꼭 필요
- 옛 앱: 자기 칸만 고르므로 영향 없음

## 2단계. 번역 함수 (`shared/wftr.mjs`)

- `langOf(text)`: 칸 하나의 언어. 한글이 있으면 `'ko'`, 없으면 `'en'`. 칸마다 따로 판정 (제목은 영어·소개 글은 한국어인 글도 칸별로 맞게 번역, 검토 사례 100)
- `srcOf({title, summary, readme})`: 원문 지문
- `translate(row, to, call)`: 한 글 번역. `call` = 모델 부르기 (도구가 넘김 → 시험은 가짜)
    - 모델 = `server/engines/claude/complete.mjs` `complete({model:'haiku', schema})`, 한 글에 한 번
    - 지시: 마크다운 구조·코드 블록·표·주소(`community:`·https)·`{{빈칸}}`은 그대로, 문장만 번역
    - readme는 늘 제목(##) 단위로 나눠, 한 번 호출 분량을 모델 출력 상한에서 계산한 크기까지 묶음 (어림 숫자 대신 `complete.mjs` 출력 상한 기준, 시험 = 상한 200KB 글 · 검토 사례 102)
- `sameShape(a, b)`: 코드 블록 수 · `{{…}}` 목록 · `community:` 주소 목록 · 제목 수가 같은지
    - 다르면 1번 다시 → 또 다르면 그 글은 번역 안 함 (원문으로 보임) + 결과에 표시
- risk: haiku가 긴 readme에서 형식을 깨뜨림 (추정) → `sameShape`로 막고 원문으로 물러남

## 3단계. 번역 도구 (`tools/i18n-fill.mjs`)

- 실행: `node tools/i18n-fill.mjs <keys.env> [--dry] [--id <id>]`
- 쓰기 권한 (착수 때 확인해 바꿈): 관리자 키는 쓰지 않음. skill 추가가 이미 쓰는 길 = `rpc/push_skills(tok, rows)` + `credentials/keys.env` `SKILL_PUSH_TOKEN`(DB엔 sha256만) → 같은 토큰으로 `rpc/push_tr(tok, kind, rows)` 하나 추가 (006), 번역 두 칸만 씀. 읽기 = 공개 키 (공개된 줄만)
- 흐름
    - workflows·skills 공개된(approved) 줄 읽기 (검수 대기 글은 승인된 다음 날 번역)
    - 줄마다: 저장된 `tr.src`가 지금 원문 지문과 같으면 건너뜀 → 아니면 칸마다 언어 판정 → 다른 언어로 번역
    - 동시에 2개까지 번역 → `tr`·`tr_readme` 한 번에 저장
    - 실패한 줄은 `tr`를 안 씀 → 다음 날 다시 시도 (실패 목록은 요약에 남음)
    - 마지막에 한 줄 요약: 번역 n · 건너뜀 n · 실패 n(id 목록)
- `--dry` = 대상 수·예상 호출 수만 출력, 쓰기 없음

## 4단계. 서버 (`server/wfcommunity.mjs`)

- `LIST_COLS`·`SKILL_COLS`에 `tr` 추가. 패널(fullPack·fullSkill)만 `tr_readme`도 읽음
- 고르기 함수 하나 `pick(row, lang)`: 칸마다 `tr[lang][칸] ?? 원문` · readme = `tr_readme[lang] ?? 원문`. 쓰는 곳 = 보이는 곳 전부 (D7)
    - 목록 GET: title · summary
    - 패널: `/api/wf-community/pack` 응답의 readme · `/api/wf-community/skill` → readme (`fullPack` 자체는 안 바꿈 → `startPack`은 원문)
    - Plugins 목록 출처(`skillSource` catalog): name은 플러그인 이름 그대로 · description = 고른 summary
- 캐시: `list()`는 번역째 기억, 고르기는 응답 때 → 언어를 바꿔도 캐시 그대로
- 언어를 바꾼 뒤 다시 불러오기: 이미 됨 (`src/boot.js`: SSE `SETTINGS_UPDATED {lang}` → 창을 다시 그림 → 목록 다시 요청). 시험으로 확인만

## 5단계. skill 번역 = 넣는 Automation 바로 뒤에 매일 번역

- 코드 변경 없음. 번역 Automation 시각을 skill 추가(04:00, 약 20분) 뒤 · 사이트 다시 만들기(06:00) 앞인 05:00로 둠
    - 결과: 새 skill 50개가 사이트·앱에 보이기 전에 번역됨
    - why: skill 추가 Automation(다른 agent 소속)을 고치지 않음 → 번역 길이 하나 (D4·D5)
- 확인함: skill 추가는 `5. 운영도구/skill-collect/daily/push.py` → `rpc/push_skills` (토큰). 번역 도구도 같은 keys.env·토큰
- risk: skill 추가가 1시간 넘게 걸린 날은 그날 새 skill이 다음 날 번역됨 (최대 하루 늦음, 원문으로는 보임)

## 9. 마무리

- 시험 (가짜만)
    - wftr: 한글 글 → en · 영어 글 → ko · 형식 깨진 응답 → 다시 1번 → 원문 유지
    - i18n-fill: 지문 같음 → 호출 0회 · 원문 바뀜 → 다시 번역 · 좋아요만 바뀜 → 호출 0회 · 제목 영어·소개 글 한국어 → 칸별로 반대 언어 · 200KB readme → 나눠 번역
    - wf_catalog_api: en 앱 + ko 원문 → 번역본 · ko 앱 + ko 원문 → 원문 · en 앱 + 번역 없음 → 원문 · 바로 써보기는 늘 원문 · Plugins 목록 Community skill 설명도 같은 언어
- 진짜 실행 (주인 승인 필요, 이 순서)
    1. Supabase 대시보드에서 006 실행 (앱 배포보다 먼저: 칸이 없으면 목록 읽기 실패)
    2. `i18n-fill --dry`로 대상 수 확인 (skill 250 + workflow 전부, 첫 회만 큼)
    3. 실제 실행 (진짜 haiku 호출 + 진짜 DB 쓰기)
    4. 앱 언어를 en·ko로 바꿔 목록·패널 눈으로 확인
- Automation 제안 (automation_create, 주인이 [적용]): 매일 05:00 `node tools/i18n-fill.mjs` 실행 · 결과 한 줄 요약 보고 · 실패 id 있으면 알림
- 릴리스: 서버 바뀜이 있으므로 다음 판에 포함

---

## 4절 참고: 언어를 더 늘릴 때

- DB 칸은 그대로. `tr`·`tr_readme` 안에 언어 키 하나 추가 (예 `"ja"`)
- 바꿀 곳: `langOf` 판정(한글 유무 → 언어 판정으로 바꿔야 함, 3개 언어부터는 글자만으로 못 가름) · 도구의 번역 대상 목록 · `shared/i18n/`의 앱 언어 목록
- 비용: 언어 하나마다 번역 호출이 글 수만큼 늘어남

## 남은 결정

- 없음. 구현 중 readme 나눔 기준(30KB)만 실제 글 크기를 보고 조정
