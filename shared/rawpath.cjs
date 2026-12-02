// 아티팩트 '기본 앱에서 보기' 주소 모양 하나 (12-02 R6): 서버 출입 열쇠 검사(server/uisecret.mjs apiAllowed k)와 바탕화면 메인 다리(desktop/main.cjs openArtifact)가 같이 씀
//   저장본 /api/dashboards/<id>/raw · 대화 메시지 속 아티팩트 /api/convs/<대화 id>/messages/<글 id>/art/<조각 번호>/raw (주인만, 같은 CSP·같은 고르기 스크립트)
const RAW_PATH = /^\/api\/(?:dashboards\/[\w.-]{1,80}|convs\/[\w.-]{1,80}\/messages\/[\w.-]{1,80}\/art\/\d{1,3})\/raw$/;
module.exports = { RAW_PATH };
