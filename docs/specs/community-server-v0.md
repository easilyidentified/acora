# Community 서버 v0 (2026-11-27, Supabase)

원칙: 서버에는 올린 workflow(소개 글의 그림·첨부 포함)와 좋아요·써 본 횟수만. 대화·agent·메모리·파일·실행·Saved·신뢰 기억·임시 저장은 모두 사용자 PC
(v7 12-03: Community 화면은 없어지고 Workflows 목록 하나 = 이 서버. 받기·설치 없음. 약속 = docs/specs/next-build-v7.md 5절)
(v13 12-04: 화면 이름 = Community, 목록 하나에 workflow + skill. skill은 주인이 등록하고 앱은 읽기·좋아요·설치 횟수만. 계획 = docs/specs/next-build-v13-community.md)

## 구조

| 위치 | 내용 |
|---|---|
| PC | 전부 (데이터 폴더). 로그인 토큰 = `<데이터 폴더>/community_auth.json` |
| Supabase | `workflows` 표 (올린 workflow·검수 상태·좋아요 수) · `likes` 표 (기기마다 하나) · 로그인 사용자 |

- 표·권한 규칙: supabase/schema.sql (행 보안 규칙 RLS — 앱에는 공개 키만)
- 앱 쪽: server/wfcommunity.mjs (모든 호출은 PC의 Acora 서버가 함, 화면은 Supabase를 직접 부르지 않음 · 그림·첨부도 서버가 받아 흘려보냄)
- 주소·공개 키: shared/community-config.mjs (환경변수 ACORA_SUPABASE_URL · ACORA_SUPABASE_ANON_KEY 우선)

## 흐름

- 쓰기: 목록(공개된 것만, 카드 정보) → 패널(꾸러미 전체, 규격 다시 검사) → [바로 써보기] → 서버에서 읽어 대화에 실음 (PC에 저장 안 함) · 시작마다 rpc wf_tried로 써 본 횟수 +1
- 좋아요: 로그인 없이. Supabase 익명 로그인 = 기기 신원 하나, workflow마다 하나. 재설치하면 새 기기 (부풀리기 가능, 판매 단계에서 로그인 방식 검토)
- 올리기: 이메일 코드 로그인 → 내가 대화에서 보낸 workflow 고르기 → 제목·설명·작업 유형·시간·닉네임·소개 글(md) → 소개 속 그림·첨부를 Storage wf-media/<사용자 id>/<꾸러미 id>/ 에 올림 → 검수 대기(pending)
    - 빈칸에 넣었던 값(파일 경로 등)은 비우고 올림. 단계 글은 그대로 (사람이 보고 올림)
    - 이메일은 공개 안 함 (작성자 이름만)
- 검수: 관리자가 Supabase 대시보드 Table Editor → workflows → status를 approved (반려 = rejected + review_note). reviewed = '검수됨' 표시
- 올린 뒤 고치기 없음 (002_security.sql). 고치려면 지우고 새로 올림 (새 id)

## skill (v13, supabase/005_community.sql)

| 표·함수 | 내용 |
|---|---|
| `skills` | id `skill.<이름>` · repo `owner/repo`(소문자, 하나뿐) · ref(커밋 40자) · plugin(그 저장소에서 넣을 플러그인 이름, 필수) · title · summary · types · readme · stars · likes · tries · status |
| `skill_likes` | likes와 같은 모양 (기기마다 하나) |
| `skill_tried(sk_id)` | 설치 횟수 +1 |

- 쓰기 = 관리자만 (행 보안 규칙에 쓰기 정책 없음). 앱은 공개된(approved) 줄 읽기 · 좋아요 · 설치 횟수만
- 규격 = shared/wfpack.mjs `checkSkill` (목록·전체 읽을 때마다 다시 검사, 어긋난 줄은 안 보임)
- 목록 = workflows + skills를 서버(server/wfcommunity.mjs)가 한 줄로 합침 (kind, 좋아요 → 최신). skills를 못 읽으면 workflow만
- 설치 = Plugins의 목록 출처 길 그대로: `POST /api/plugins/action {action:'catalog-add', key:'cat:community:<skill id>'}` → 등록된 ref의 저장소를 받아 plugin 이름의 것만 넣음 → 넣은 판 기록(catalog.rev) → skill_tried
    - 설치됨·새 판 = 넣은 판 기록과 등록된 ref를 견줌 (목록 응답마다 계산, 따로 저장 안 함)
    - 저장소 맨 위에 SKILL.md만 있는 저장소 = 스킬 하나로 받음 (Plugins의 다른 출처도 같음)
- workflow가 쓰는 skill = 꾸러미 `skills` (저장소 이름 목록, 최대 8개) 한 곳에만. 등록된 skill의 repo와 맞으면 화면에서 이어짐
- 올리기 창의 GitHub 찾기 = GitHub 공개 검색 (로그인 없음, 10분 기억, 한도면 빈 목록 + 한 줄)

## 처음 설정 (주인이 할 일)

1. Supabase 대시보드 → New project · Region = Northeast Asia (Seoul) · 플랜 Free · DB 비밀번호는 비밀번호 관리자에 저장
2. SQL Editor → supabase/schema.sql → 002_security.sql → 003_readme.sql → 004 → 005_community.sql 차례로 붙여 넣고 Run
3. Authentication → Sign In / Providers
    - Email 켬 (기본)
    - Allow anonymous sign-ins 켬 (좋아요용)
    - Email → Email OTP Length = 6 (앱 코드 칸이 6칸 `src/apps/WfUpload.jsx` CODE_N. 8이면 메일 코드를 다 못 넣음, 12-11 버그)
4. Authentication → Email Templates → Magic Link 본문에 `{{ .Token }}` 넣기 (앱은 링크가 아니라 6자리 코드를 받음)
5. Project Settings → API → Project URL과 anon(public) 키를 Acora에 전달 → shared/community-config.mjs
    - service_role 키는 절대 앱·채팅에 넣지 않음

## limit

- 기본 메일 발송은 시간당 몇 통으로 제한됨 (Supabase 기본 SMTP, 수치 미확인) → 공개 전 외부 메일 서비스 연결 필요
- 무료 플랜은 7일 동안 활동이 없으면 프로젝트가 멈춤 → 공개 때 Pro
- 가짜 서버(tests/fake-supabase.mjs)로만 시험함. 진짜 Supabase의 응답 모양(오류 코드·익명 로그인 본문)은 연결 뒤 확인 필요
- 개인정보 처리방침 (이메일 수집) 공개 전 필요
