// 서버가 대신 여는 외부 주소 막기 (SSRF): 내 PC·사내망·특수 주소 판정 + 실제 접속 주소를 확인하는 GET
// 쓰는 곳: 웹 카드 확인(workspace.mjs /api/webcheck), url 대시보드 주소 검사(projects.mjs)
import net from 'node:net';
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';

// IPv6 글자 → 16비트 8칸 (끝에 IPv4 표기 허용). 형식 오류면 null
function v6groups(h) {
  let s = h;
  const m = s.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/); // 끝의 IPv4 표기 → 16진 2칸
  if (m) { if (!net.isIPv4(m[2])) return null; const p = m[2].split('.').map(Number); s = m[1] + ((p[0] << 8) | p[1]).toString(16) + ':' + ((p[2] << 8) | p[3]).toString(16); }
  const parts = s.split('::'); if (parts.length > 2) return null;
  const head = parts[0] ? parts[0].split(':') : [], rest = parts.length === 2 && parts[1] ? parts[1].split(':') : [];
  const fill = parts.length === 2 ? 8 - head.length - rest.length : 0;
  if (fill < 0 || (parts.length === 1 && head.length !== 8)) return null;
  const g = [...head, ...Array(fill).fill('0'), ...rest].map((x) => (/^[0-9a-f]{1,4}$/.test(x) ? parseInt(x, 16) : NaN));
  return g.some((x) => Number.isNaN(x)) ? null : g;
}
const private4 = (ip) => {
  const [a, b, c] = ip.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
    || (a === 100 && b >= 64 && b <= 127) // CGNAT 100.64/10
    || (a === 192 && b === 0 && c === 0) || (a === 198 && (b === 18 || b === 19)) // IETF 특수·벤치마크
    || a >= 224; // 멀티캐스트 224/4 · 예약 240/4 · 255.255.255.255
};
const v4of = (g, i) => `${g[i] >> 8}.${g[i] & 255}.${g[i + 1] >> 8}.${g[i + 1] & 255}`;
// 사설·특수 주소인지. h = 호스트 이름 또는 IP (대괄호·zone 허용). 일반 도메인 이름은 false (DNS 결과로 다시 확인)
export const privateHost = (h) => {
  h = String(h || '').toLowerCase().trim().replace(/^\[|\]$/g, '').replace(/%.*$/, '').replace(/\.$/, '');
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  const v = net.isIP(h);
  if (v === 4) return private4(h);
  if (v === 6) {
    const g = v6groups(h); if (!g) return true;
    const z = (n) => g.slice(0, n).every((x) => x === 0);
    if (z(8)) return true; // :: 지정 안 됨
    if (z(7) && g[7] === 1) return true; // ::1
    if (z(5) && g[5] === 0xffff) return private4(v4of(g, 6)); // ::ffff:a.b.c.d (IPv4 대응, 16진 표기 포함)
    if (z(6)) return private4(v4of(g, 6)); // ::a.b.c.d (IPv4 호환, 옛 형식)
    if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0)) return private4(v4of(g, 6)); // NAT64 64:ff9b::/96
    if (g[0] === 0x2002) return private4(v4of(g, 1)); // 6to4 2002::/16
    return (g[0] & 0xfe00) === 0xfc00 || (g[0] & 0xffc0) === 0xfe80 || (g[0] & 0xffc0) === 0xfec0 || (g[0] & 0xff00) === 0xff00; // fc00::/7 · fe80::/10 · fec0::/10 · ff00::/8
  }
  return false;
};

const fail = (code, msg) => Object.assign(new Error(msg), { statusCode: code });
// DNS로 찾은 주소를 모두 확인한 뒤 그 주소로 접속 (찾고 나서 다시 찾는 사이에 바뀌는 DNS 재바인딩 방지)
const guardLookup = (resolver) => (host, opts, cb) => {
  resolver(host, { all: true }, (e, list) => {
    if (e) return cb(e);
    const arr = Array.isArray(list) ? list : [{ address: list, family: net.isIP(list) }];
    if (!arr.length || arr.some((a) => privateHost(a.address))) return cb(Object.assign(new Error('PRIVATE_ADDRESS'), { code: 'PRIVATE_ADDRESS' }));
    opts?.all ? cb(null, arr) : cb(null, arr[0].address, arr[0].family);
  });
};

// GET 하나. 넘겨주기(3xx)는 주소마다 다시 검사. 반환 { status, headers, body(Buffer|null), url }
// opts: timeoutMs, maxBytes, headOnly(본문 안 읽음), headers, maxRedirects, resolver(시험용 dns.lookup 대체), httpsOnly
export async function safeGet(url, { timeoutMs = 8000, maxBytes = 1024 * 1024, headOnly = false, headers = {}, maxRedirects = 4, resolver = dns.lookup, httpsOnly = false } = {}) {
  let u; try { u = new URL(String(url || '')); } catch { throw fail(400, 'INVALID_URL'); }
  const deadline = Date.now() + timeoutMs;
  for (let hop = 0; ; hop++) {
    if (!/^https?:$/.test(u.protocol) || (httpsOnly && u.protocol !== 'https:') || u.username || u.password || privateHost(u.hostname)) throw fail(400, 'INVALID_URL'); // httpsOnly: 넘겨주기 뒤 주소도 https만 (플러그인 받기)
    const r = await new Promise((resolve, reject) => {
      const mod = u.protocol === 'https:' ? https : http;
      const req = mod.request(u, { method: 'GET', headers: { 'user-agent': 'acora-fetch/0', ...headers }, lookup: guardLookup(resolver), timeout: Math.max(1, deadline - Date.now()) }, (res) => {
        if (headOnly || (res.statusCode >= 300 && res.statusCode < 400)) { res.resume(); req.destroy(); return resolve({ status: res.statusCode, headers: res.headers, body: null }); }
        const chunks = []; let n = 0;
        res.on('data', (ch) => { n += ch.length; if (n > maxBytes) { req.destroy(); reject(fail(413, 'FETCH_TOO_LARGE')); } else chunks.push(ch); });
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
        res.on('error', reject);
      });
      req.on('timeout', () => { req.destroy(); reject(fail(504, 'FETCH_TIMEOUT')); });
      req.on('error', (e) => reject(e.statusCode ? e : e.code === 'PRIVATE_ADDRESS' ? fail(400, 'INVALID_URL') : e.code === 'ENOTFOUND' ? fail(502, 'DNS_FAILED') : fail(502, 'FETCH_FAILED')));
      req.end();
    });
    const loc = r.headers.location;
    if (r.status >= 300 && r.status < 400 && loc) {
      if (hop >= maxRedirects) throw fail(502, 'TOO_MANY_REDIRECTS');
      u = new URL(loc, u); continue;
    }
    return { ...r, url: u.href };
  }
}
