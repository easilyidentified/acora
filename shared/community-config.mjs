// Community 서버 (Supabase) 주소·공개 키. 공개 키(anon)는 앱에 들어가도 되는 키 — 권한은 서버의 행 보안 규칙(supabase/schema.sql)이 막음
// 관리자 키(service_role)는 절대 여기에 넣지 않음. 비우면 Community 화면은 "아직 열리지 않음"
// 개발·시험: 환경변수 ACORA_SUPABASE_URL · ACORA_SUPABASE_ANON_KEY 가 이 값보다 우선
export const COMMUNITY = { url: 'https://ckqvkzeugpkrpqqxfnyw.supabase.co', anonKey: 'sb_publishable_N2T5crqI7BDqFumSQ-URZg_kRT17_dn' }; // anonKey = 공개 키 (sb_publishable_… 또는 옛 anon JWT)
// 공개 저장소 '주인/저장소' (설정 화면 링크 · 새 버전 받는 릴리스 페이지). 새 버전 확인 자체는 package.json build.publish (electron-updater, desktop/updater.cjs)
export const RELEASES = { repo: 'easilyidentified/acora' };
// 익명 사용 통계 (PostHog, docs/specs/telemetry-v0.md). key = 공개 프로젝트 키(phc_…, 쓰기 전용). 비우면 보내지 않음. 켜짐 판단 = desktop/main.cjs 한 곳 (shared/telemetry.cjs decide)
//   시험: 환경변수 ACORA_TELEMETRY_HOST · ACORA_TELEMETRY_KEY가 우선 (설치본은 지움)
export const TELEMETRY = { host: 'https://us.i.posthog.com', key: 'phc_xG5UjC84c3JpNEhSiFKsHCDdEVDaGuhjGAEDdAXhJjGo' }; // PostHog 프로젝트 토큰 (보내기 전용·공개 앱용, 마케팅 사이트와 같은 프로젝트)
