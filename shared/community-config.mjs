// Community 서버 (Supabase) 주소·공개 키. 공개 키(anon)는 앱에 들어가도 되는 키 — 권한은 서버의 행 보안 규칙(supabase/schema.sql)이 막음
// 관리자 키(service_role)는 절대 여기에 넣지 않음. 비우면 Community 화면은 "아직 열리지 않음"
// 개발·시험: 환경변수 ACORA_SUPABASE_URL · ACORA_SUPABASE_ANON_KEY 가 이 값보다 우선
export const COMMUNITY = { url: 'https://ckqvkzeugpkrpqqxfnyw.supabase.co', anonKey: 'sb_publishable_N2T5crqI7BDqFumSQ-URZg_kRT17_dn' }; // anonKey = 공개 키 (sb_publishable_… 또는 옛 anon JWT)
// 새 버전 알림 (server/update.mjs): GitHub Releases 저장소 '주인/저장소'. 비우면 확인 안 함. 환경변수 ACORA_RELEASES_REPO가 우선
export const RELEASES = { repo: 'easilyidentified/acora' };
