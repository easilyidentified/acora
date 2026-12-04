// 블록 격리 규칙 (블록규격 3절): 서버 응답 헤더와 화면 iframe csp 속성이 같은 문자열을 쓰게 한 곳에 둠
// 기본 = 인터넷 끊김. 블록은 자기 패키지 폴더(base)의 파일만 읽음. 사용자가 허용한 https 주소(network.allow)만 더함
export const NET_MAX = 10;
// 허용 주소 형식: https://호스트[:포트] (경로·와일드카드 없음). 사설망 판정은 서버(netguard)가 저장 때
export const originOk = (o) => typeof o === 'string' && /^https:\/\/[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(:\d{1,5})?$/i.test(o);
export const allowOf = (m) => (Array.isArray(m?.network?.allow) ? m.network.allow.filter(originOk).slice(0, NET_MAX) : []);
// base = 'http://호스트/api/blocks/<id>/<version>/' (끝 / = 그 폴더 아래만). sandbox: 응답 헤더에만 붙임 (iframe csp 속성엔 안 씀)
export function blockCsp({ base, allow = [], sandbox = false }) {
  const net = allow.filter(originOk).join(' ');
  const src = (...xs) => [...xs, base, net].filter(Boolean).join(' ');
  return [
    sandbox && 'sandbox allow-scripts',
    "default-src 'none'",
    `script-src ${src("'unsafe-inline'", "'wasm-unsafe-eval'")}`,
    `style-src ${src("'unsafe-inline'")}`,
    `img-src ${src('data:', 'blob:')}`,
    `font-src ${src('data:')}`,
    `media-src ${src('data:', 'blob:')}`,
    `connect-src ${src()}`,
  ].filter(Boolean).join('; ');
}
// 블록 파일 주소의 폴더 부분 (id·version은 [\w.-]만이라 그대로 씀)
export const blockBase = (origin, ref) => { const [id, ver] = String(ref).split('@'); return `${origin}/api/blocks/${id}/${ver}/`; };
// 아티팩트(AI가 만든 단일 HTML) 규칙 = Claude 아티팩트와 같은 접속 (v9 A1): 지침 원문(server/agents/artifact-guide/pages.md "What a page may load")의 호스트만
//   + 앱 내장 라이브러리(origin/lib/, 저장된 옛 아티팩트가 참조 · 지침에는 안내 안 함, A4). connect-src = Claude 실측(12-04: fetch는 fonts.gstatic만 됨)
// 채팅 속 iframe(srcdoc의 meta + iframe csp 속성)·서버 /raw 응답 헤더(sandbox: true)·확인 창이 같은 문자열을 씀. origin = 'http://127.0.0.1:포트'
export const ARTIFACT_HOSTS = {
  script: ['https://cdnjs.cloudflare.com', 'https://cdn.jsdelivr.net/npm/', 'https://cdn.jsdelivr.net/pyodide/', 'https://cdn.jsdelivr.net/gh/python-visualization/', 'https://unpkg.com', 'https://cdn.tailwindcss.com', 'https://code.jquery.com', 'https://cdn.plot.ly'],
  style: ['https://fonts.googleapis.com'],
  font: ['https://fonts.gstatic.com'],
  connect: ['https://fonts.gstatic.com'],
};
export function artifactCsp(origin, { sandbox = false } = {}) {
  const lib = `${origin}/lib/`, H = ARTIFACT_HOSTS;
  return [
    sandbox && 'sandbox allow-scripts',
    "default-src 'none'",
    `script-src 'unsafe-inline' ${lib} ${H.script.join(' ')}`,
    `style-src 'unsafe-inline' ${lib} ${H.style.join(' ')}`,
    `img-src data: blob: ${lib}`,
    `font-src data: ${lib} ${H.font.join(' ')}`,
    'media-src data: blob:',
    `connect-src ${H.connect.join(' ')}`,
    "form-action 'none'",
  ].filter(Boolean).join('; ');
}
// 앱 파일 주소의 폴더 부분 (앱 규격 3절, id·version은 검사된 값). 앱 CSP = blockCsp({ base: appBase(…), allow: network.allow }) + 응답 헤더에만 아래 추가 제한
export const appBase = (origin, id, ver) => `${origin}/api/apps/${id}/${ver}/`;
export const APP_CSP_EXTRA = "form-action 'none'; base-uri 'none'; frame-ancestors 'self'";
