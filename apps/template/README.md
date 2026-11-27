# Acora 앱 템플릿

이 폴더를 통째로 복사해서 시작하세요. agent 목록 보기 · 질문 보내기 · 답 보기 · 저장 예제가 들어 있습니다.

## 고칠 곳 3단계

1. `app.json`: `id`(`내이름.앱이름`, 소문자·숫자·점·하이픈), `name`, `description`, `author`를 바꿉니다. 안 쓰는 권한은 지웁니다 (각 권한엔 `why` 필수, 60자 이하).
2. `index.html`: 화면과 동작을 바꿉니다. Acora와 주고받는 것은 `Acora.*` 함수뿐입니다.
3. 검사 후 설치: `node apps/tools/check-app.mjs 내폴더` 통과 확인, 그 뒤 Acora의 App 관리에서 "내 폴더"로 설치(개발 모드)하고, 고칠 때마다 앱을 새로고침합니다.

자세한 설명: `docs/apps/` (시작하기 · app.json · SDK · 권한과 보안 · 올리기)
