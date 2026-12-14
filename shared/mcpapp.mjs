// MCP 앱 (docs/specs/mcp-apps-v0.md): 번역기·서버·화면이 같이 쓰는 작은 규칙 한 곳
export const APP_MAX = 128 * 1024; // 단계에 저장하는 app 한 개 상한 (JSON 글자 수)
export const APP_SANDBOX = 'allow-scripts allow-forms'; // 바깥(중계)·안(앱) iframe 같은 값. allow-same-origin 없음
export const MSG_MAX = 1024 * 1024; // 앱 ↔ 호스트 메시지 하나 상한

// 도구 결과의 _meta → ui:// 주소 (규격 _meta.ui.resourceUri, 옛 평평한 키 ui/resourceUri)
export const appUri = (meta) => { const u = meta?.ui?.resourceUri ?? meta?.['ui/resourceUri']; return typeof u === 'string' && /^ui:\/\/\S{1,500}$/.test(u) ? u : ''; };
// 엔진 도구 결과 → tool_result 이벤트의 app (ui 주소가 없으면 null)
export const appOfResult = (r) => { const uri = appUri(r?._meta); return uri ? { uri, ...(Array.isArray(r.content) ? { content: r.content } : typeof r.content === 'string' ? { content: [{ type: 'text', text: r.content }] } : {}), ...(r.structuredContent !== undefined ? { structuredContent: r.structuredContent } : {}), ...(r._meta ? { meta: r._meta } : {}) } : null; };

// 앱 CSP = 리소스 _meta.ui.csp에서만, 좁히기만. 'self'는 넣지 않음 (여기서 self = Acora 서버)
const host = /^https:\/\/(\*\.)?[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:\d{1,5})?$/i;
const okDomain = (s, ws) => typeof s === 'string' && (host.test(s) || (ws && host.test(s.replace(/^wss:/i, 'https:'))));
const list = (c, k, ws = false) => (Array.isArray(c?.[k]) ? c[k].filter((s) => okDomain(s, ws)).slice(0, 20) : []);
export function cleanCsp(c) { return { resourceDomains: list(c, 'resourceDomains'), connectDomains: list(c, 'connectDomains', true), frameDomains: list(c, 'frameDomains'), baseUriDomains: list(c, 'baseUriDomains') }; }
export function appCsp(c) {
  const x = cleanCsp(c), r = x.resourceDomains.join(' '), j = (a, none) => (a.length ? a.join(' ') : none);
  return ["default-src 'none'", `script-src 'unsafe-inline' ${r}`, `style-src 'unsafe-inline' ${r}`, `img-src data: blob: ${r}`, `font-src data: ${r}`, `media-src data: blob: ${r}`,
    `connect-src ${j(x.connectDomains, "'none'")}`, `frame-src ${j(x.frameDomains, "'none'")}`, `base-uri ${j(x.baseUriDomains, "'none'")}`, "form-action 'none'", "object-src 'none'"].map((s) => s.trim()).join('; ');
}
// 중계 페이지 응답 CSP = 상한 (안 iframe srcdoc이 물려받음 → 앱 CSP가 그 안에서 좁힘). 이 PC 주소·http 없음
export const PROXY_CSP = (frameAncestors) => ["default-src 'none'", "script-src 'unsafe-inline' https:", "style-src 'unsafe-inline' https:", 'img-src data: blob: https:', 'font-src data: https:',
  'media-src data: blob: https:', 'connect-src https: wss:', 'frame-src https:', 'base-uri https:', "form-action 'none'", "object-src 'none'", `frame-ancestors ${frameAncestors}`, `sandbox ${APP_SANDBOX}`].join('; ');
