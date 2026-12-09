// 익명 사용 통계 (docs/specs/telemetry-v0.md). main·server가 같이 씀
//   decide() = 켜짐 판단·ID = main 한 곳 → 켜졌으면 cfg를 server에 ACORA_TELEMETRY_CFG로 넘김 (server는 판단하지 않고 받기만)
//   createTelemetry(cfg) = 보내기. cfg가 null이면 아무것도 안 함. 예외를 던지지 않음, 실패는 버림 (재시도·대기열 없음)
//   보내는 값 = 정해진 단어·숫자·참거짓만 (부르는 쪽이 정함). 오류는 name·code·fn만 (메시지 글·스택 없음)
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

// 켜짐 = 키 있음 · 끄기 환경변수 없음 · (설치본 || 시험용 받는 주소). conf = community-config.mjs TELEMETRY {host, key}
function decide({ packaged, dataDir, version, env = process.env, conf = {} }) {
  const key = env.ACORA_TELEMETRY_KEY ?? conf.key ?? '', host = env.ACORA_TELEMETRY_HOST ?? conf.host ?? '';
  if (!key || !host || env.DO_NOT_TRACK === '1' || env.ACORA_TELEMETRY === '0') return null;
  if (!packaged && !env.ACORA_TELEMETRY_HOST) return null; // 개발·시험 실행은 받는 주소를 줄 때만
  const f = path.join(dataDir, 'telemetry.json');
  let id = null;
  try { const j = JSON.parse(fs.readFileSync(f, 'utf8')); if (typeof j.id === 'string' && /^[\w-]{8,64}$/.test(j.id)) id = j.id; } catch {}
  if (!id) { id = crypto.randomUUID(); try { fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(f, JSON.stringify({ id })); } catch { return null; } } // 못 쓰면 끔 (실행마다 다른 ID 막기)
  return { id, host: host.replace(/\/+$/, ''), key, version: String(version || ''), internal: env.ACORA_TELEMETRY_INTERNAL === '1' };
}

const IDENT = /^[\w$.<>]{1,80}$/;
const ident = (v) => (typeof v === 'string' && IDENT.test(v) ? v : '');
const fnOf = (stack) => { const m = String(stack || '').split('\n').map((l) => l.match(/^\s*at (?:async )?([^\s(]+) \(/)).find(Boolean); return m ? ident(m[1]) : ''; };
// 오류 → 보내는 칸 (렌더러가 보낸 값도 같은 검사)
const errFields = (e) => ({ name: ident(e?.name), code: ident(typeof e?.code === 'string' ? e.code : ''), fn: e?.fn !== undefined ? ident(e.fn) : fnOf(e?.stack) });

function createTelemetry(cfg, { lang = () => '', fetchImpl = globalThis.fetch, timeoutMs = 3000 } = {}) {
  if (!cfg || !cfg.id || !cfg.host || !cfg.key) return { on: false, capture() {}, error() {} };
  const seen = new Set();
  let tz = '', locale = '';
  try { const o = Intl.DateTimeFormat().resolvedOptions(); tz = o.timeZone || ''; locale = o.locale || ''; } catch {}
  const base = () => ({ app_version: cfg.version, $os: { win32: 'Windows', darwin: 'Mac OS X', linux: 'Linux' }[process.platform] || process.platform,
    os_release: os.release(), arch: process.arch, locale, timezone: tz, app_lang: String(lang() || ''), is_internal: !!cfg.internal });
  function capture(event, props = {}) {
    try {
      const body = JSON.stringify({ api_key: cfg.key, event, distinct_id: cfg.id, properties: { ...base(), ...props }, timestamp: new Date().toISOString() });
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), timeoutMs);
      t.unref?.();
      Promise.resolve().then(() => fetchImpl(cfg.host + '/i/v0/e/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: ac.signal }))
        .then((r) => r?.body?.cancel?.()).catch(() => {}).finally(() => clearTimeout(t));
    } catch {}
  }
  // 같은 오류(where+name+code+fn)는 한 실행에 1번
  function error(where, e) {
    try { const f = errFields(e), k = [where, f.name, f.code, f.fn].join('|'); if (seen.has(k)) return; seen.add(k); capture('app_error', { where, ...f }); } catch {}
  }
  return { on: true, capture, error };
}

module.exports = { decide, createTelemetry, errFields };
