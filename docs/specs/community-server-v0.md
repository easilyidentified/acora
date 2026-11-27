# Community 서버 v0 (2026-11-27, Supabase)

원칙: 서버에는 Community에 올린 workflow와 좋아요만. 대화·agent·메모리·파일·실행·내려받은 사본·Saved는 모두 사용자 PC

## 구조

| 위치 | 내용 |
|---|---|
| PC | 전부 (데이터 폴더). 로그인 토큰 = `<데이터 폴더>/community_auth.json` |
| Supabase | `workflows` 표 (올린 workflow·검수 상태·좋아요 수) · `likes` 표 (기기마다 하나) · 로그인 사용자 |

- 표·권한 규칙: supabase/schema.sql (행 보안 규칙 RLS — 앱에는 공개 키만)
- 앱 쪽: server/wfcommunity.mjs (모든 호출은 PC의 Acora 서버가 함, 화면은 Supabase를 직접 부르지 않음) · src/apps/WfCommunity.jsx
- 주소·공개 키: shared/community-config.mjs (환경변수 ACORA_SUPABASE_URL · ACORA_SUPABASE_ANON_KEY 우선)

## 흐름

- 받기: 목록(공개된 것만) → [다운로드] → PC에 workflow.json (받을 때 규격 다시 검사) → 그 업종 탭
- 좋아요: 로그인 없이. Supabase 익명 로그인 = 기기 신원 하나, workflow마다 하나. 재설치하면 새 기기 (부풀리기 가능, 판매 단계에서 로그인 방식 검토)
- 올리기: 이메일 코드 로그인 → 내가 대화에서 보낸 workflow 고르기 → 제목·설명·업종·시간·작성자 이름 → 검수 대기(pending)
    - 빈칸에 넣었던 값(파일 경로 등)은 비우고 올림. 단계 글은 그대로 (사람이 보고 올림)
    - 이메일은 공개 안 함 (작성자 이름만)
- 검수: 관리자가 Supabase 대시보드 Table Editor → workflows → status를 approved (반려 = rejected + review_note). reviewed = '검수됨' 표시
- 작성자가 고치면 다시 검수 대기 (서버 trigger)

## 처음 설정 (주인이 할 일)

1. Supabase 대시보드 → New project · Region = Northeast Asia (Seoul) · 플랜 Free · DB 비밀번호는 비밀번호 관리자에 저장
2. SQL Editor → supabase/schema.sql 내용을 붙여 넣고 Run
3. Authentication → Sign In / Providers
    - Email 켬 (기본)
    - Allow anonymous sign-ins 켬 (좋아요용)
4. Authentication → Email Templates → Magic Link 본문에 `{{ .Token }}` 넣기 (앱은 링크가 아니라 6자리 코드를 받음)
5. Project Settings → API → Project URL과 anon(public) 키를 Acora에 전달 → shared/community-config.mjs
    - service_role 키는 절대 앱·채팅에 넣지 않음

## limit

- 기본 메일 발송은 시간당 몇 통으로 제한됨 (Supabase 기본 SMTP, 수치 미확인) → 공개 전 외부 메일 서비스 연결 필요
- 무료 플랜은 7일 동안 활동이 없으면 프로젝트가 멈춤 → 공개 때 Pro
- 가짜 서버(tests/fake-supabase.mjs)로만 시험함. 진짜 Supabase의 응답 모양(오류 코드·익명 로그인 본문)은 연결 뒤 확인 필요
- 개인정보 처리방침 (이메일 수집) 공개 전 필요
