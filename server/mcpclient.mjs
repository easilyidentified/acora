// 작은 MCP 클라이언트 (MCP 앱 v0, docs/specs/mcp-apps-v0.md 2절): Acora가 MCP 서버에 직접 붙어 ui:// 화면 읽기·앱이 부르는 도구 전달
// 전송 = stdio(줄마다 JSON-RPC) · http(Streamable HTTP: POST 하나 → JSON 또는 SSE 답, Mcp-Session-Id 유지). OAuth·옛 sse 전송은 없음 (한 줄 실패)
// 연결 = 설정 지문마다 하나, 처음 쓸 때 열고 IDLE_MS 쉬면 닫음
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import osx from '../shared/os.cjs';

const PROTO = '2025-06-18', IDLE_MS = 5 * 60_000, MAX = 8 * 1024 * 1024;
const fail = (code, msg) => Object.assign(new Error(String(msg || code).slice(0, 300)), { code });
// ${VAR} · ${VAR:-기본} (Claude Code .mcp.json과 같은 풀기)
const expand = (v, env) => (typeof v === 'string' ? v.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)(?::-([^}]*))?\}/g, (_, k, d) => env[k] ?? d ?? '') : v);
const expandAll = (o, env) => (Array.isArray(o) ? o.map((x) => expand(x, env)) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, x]) => [k, expand(x, env)])) : expand(o, env));
// Windows: npx 같은 .cmd는 셸 없이 못 띄움 → 셸로 다시 (인자는 따옴표로 감쌈)
const q = (s) => (/[\s"&|<>^()%!]/.test(s) ? `"${String(s).replace(/"/g, '""')}"` : s);

function stdio(cfg, env) {
  const args = expandAll(cfg.args || [], env), opts = { cwd: cfg.cwd || undefined, env: { ...env, ...expandAll(cfg.env || {}, env) }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true };
  const cmd = expand(cfg.command, env);
  let child;
  try { child = spawn(cmd, args, opts); } catch (e) { if (process.platform !== 'win32') throw e; child = null; }
  const viaShell = () => spawn([cmd, ...args].map(q).join(' '), [], { ...opts, shell: true });
  if (!child) child = viaShell();
  return new Promise((resolve, reject) => {
    let started = false;
    const wire = (c) => {
      const waits = new Map(); let buf = '', dead = null;
      c.stdout.setEncoding('utf8');
      c.stdout.on('data', (d) => {
        buf += d; if (buf.length > MAX) { buf = ''; return; }
        for (let i; (i = buf.indexOf('\n')) >= 0;) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); let m; try { m = JSON.parse(line); } catch { continue; } const w = m && waits.get(m.id); if (w) { waits.delete(m.id); w(m); } }
      });
      c.stderr.on('data', () => {}); c.stdin.on('error', () => {});
      c.on('exit', () => { dead = fail('closed', 'MCP 서버가 끝남'); for (const w of waits.values()) w({ error: { message: dead.message } }); waits.clear(); });
      return {
        send: (msg) => new Promise((res) => { if (dead) { res({ error: { message: dead.message } }); return; } if (msg.id !== undefined) waits.set(msg.id, res); c.stdin.write(JSON.stringify(msg) + '\n'); if (msg.id === undefined) res(null); }),
        close: () => { try { c.stdin.end(); } catch {} osx.killTree(c); },
      };
    };
    const ok = (c) => c.once('spawn', () => { started = true; resolve(wire(c)); });
    child.once('error', (e) => {
      if (started) return;
      if (process.platform === 'win32' && (e.code === 'ENOENT' || e.code === 'EINVAL')) { const c = viaShell(); ok(c); c.once('error', (e2) => reject(fail('spawn', e2.code || e2.message))); }
      else reject(fail('spawn', e.code || e.message));
    });
    ok(child);
  });
}

async function http(cfg, env) {
  const url = expand(cfg.url, env), headers = expandAll(cfg.headers || {}, env); let sid = '';
  return {
    send: async (msg) => {
      const r = await fetch(url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30_000),
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': PROTO, ...(sid ? { 'mcp-session-id': sid } : {}), ...headers }, body: JSON.stringify(msg) });
      if (r.headers.get('mcp-session-id')) sid = r.headers.get('mcp-session-id');
      if (r.status === 401 || r.status === 403) throw fail('auth', `HTTP ${r.status}`);
      if (msg.id === undefined) return null;
      if (!r.ok) throw fail('http', `HTTP ${r.status}`);
      const text = await r.text(); if (text.length > MAX) throw fail('too_big', '답이 너무 큼');
      if (!/event-stream/.test(r.headers.get('content-type') || '')) return JSON.parse(text);
      for (const ev of text.split(/\r?\n\r?\n/)) { const d = ev.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n'); try { const m = JSON.parse(d); if (m?.id === msg.id) return m; } catch {} }
      throw fail('http', '답 없음');
    },
    close: () => {},
  };
}

// 서버 설정 {type?, command, args, env, cwd} | {type:'http', url, headers} → 연결 {request(method, params, ms)}. 처음에 initialize 한 번
export function createMcpPool({ env = process.env, idleMs = IDLE_MS } = {}) {
  const pool = new Map(); // 지문 → {ready: Promise<{send, close}>, timer}
  const key = (cfg) => crypto.createHash('sha1').update(JSON.stringify(cfg)).digest('hex');
  async function open(cfg) {
    const type = cfg.type || (cfg.url ? 'http' : 'stdio');
    if (type === 'sse') throw fail('transport', '옛 sse 전송은 지원 안 함');
    const t = type === 'http' ? await http(cfg, env) : type === 'stdio' && cfg.command ? await stdio(cfg, env) : null;
    if (!t) throw fail('transport', `모르는 전송 ${type}`);
    let n = 0; const id = () => `a${++n}`;
    const call = async (method, params, ms = 30_000) => {
      let timer; const r = await Promise.race([t.send({ jsonrpc: '2.0', id: id(), method, params }), new Promise((_, no) => { timer = setTimeout(() => no(fail('timeout', `${method} 시간 초과`)), ms); })]).finally(() => clearTimeout(timer));
      if (r?.error) throw fail('rpc', r.error.message || 'MCP 오류');
      return r?.result;
    };
    const init = await call('initialize', { protocolVersion: PROTO, capabilities: {}, clientInfo: { name: 'acora', version: '1' } }, 20_000);
    await t.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    return { call, close: t.close, info: init?.serverInfo };
  }
  async function conn(cfg) {
    const k = key(cfg); let c = pool.get(k);
    if (!c) { c = { ready: open(cfg) }; pool.set(k, c); c.ready.catch(() => pool.delete(k)); }
    clearTimeout(c.timer); c.timer = setTimeout(() => { pool.delete(k); c.ready.then((x) => x.close(), () => {}); }, idleMs); c.timer.unref?.();
    return c.ready;
  }
  return {
    request: async (cfg, method, params, ms) => { const c = await conn(cfg); try { return await c.call(method, params, ms); } catch (e) { if (e.code === 'closed') pool.delete(key(cfg)); throw e; } },
    closeAll: () => { for (const c of pool.values()) { clearTimeout(c.timer); c.ready.then((x) => x.close(), () => {}); } pool.clear(); },
  };
}
