// 앱 전용 도구 묶음 = MCP 서버 (JSON-RPC, 엔진 중립). tools = [{name, description, inputSchema}], call(name, args) → 문자열 | {content:[…]}
// 번역기가 엔진에 맞게 연결: Claude = type sdk 서버 + control_request mcp_message (server/engines/claude/session.mjs). (P3에서 server/agents/claude.mjs에서 옮김)
import crypto from 'node:crypto';

export function mcpServer(tools, call) {
  return async (msg) => {
    if (msg.id === undefined) return {}; // 알림
    const ok = (result) => ({ jsonrpc: '2.0', id: msg.id, result });
    if (msg.method === 'initialize') return ok({ protocolVersion: msg.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'acora', version: '1' } });
    if (msg.method === 'tools/list') return ok({ tools });
    if (msg.method === 'tools/call') {
      try { const r = await call(msg.params.name, msg.params.arguments || {}); return ok({ content: Array.isArray(r?.content) ? r.content : [{ type: 'text', text: String(r) }] }); } // call이 {content:[...]}를 주면 그대로 (image 등)
      catch (err) { return ok({ content: [{ type: 'text', text: err.message }], isError: true }); }
    }
    return { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'unknown method' } };
  };
}

// ---------- 두 번째 전송: 같은 처리기를 이 서버의 http MCP 끝점으로 (도구 원본은 하나, 전송만 둘) ----------
// 프로세스 안 통로가 없는 엔진용 (Codex = thread config mcp_servers.acora.url + http_headers). POST 한 번 = JSON-RPC 글 하나 → JSON 답 (알림은 202, 스트림 없음)
// 출입증 = 세션마다 새 값 (머리 X-Acora-Mcp). 세션이 끝나면 닫음 → 그 값으로는 더 못 부름. /api 밖 (화면 출입증·Origin 검사와 별개, 이 PC 안에서만 열림)

export const MCP_HTTP_PATH = '/mcp/acora', MCP_HTTP_HEADER = 'X-Acora-Mcp';
const open = new Map(); // 출입증 → 처리기 (msg → 답)
export function mcpHttpOpen(handler) { const token = crypto.randomBytes(24).toString('hex'); open.set(token, handler); return { token, close: () => open.delete(token) }; }
export async function mcpHttpRoute(req, res, url, { readJsonBody, sendJson }) {
  if (url.pathname !== MCP_HTTP_PATH) return false;
  const handler = open.get(String(req.headers[MCP_HTTP_HEADER.toLowerCase()] || ''));
  if (!handler) { sendJson(res, 403, { ok: false, error: 'BAD_MCP_TOKEN' }); return true; }
  if (req.method !== 'POST') { res.writeHead(405, { Allow: 'POST' }); res.end(); return true; } // 서버가 먼저 보내는 스트림(GET) 없음
  let msg; try { msg = await readJsonBody(req, 8 * 1024 * 1024); } catch { sendJson(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }); return true; }
  const one = async (m) => { try { return await handler(m); } catch (e) { return { jsonrpc: '2.0', id: m?.id ?? null, error: { code: -32603, message: String(e?.message || e) } }; } };
  const list = Array.isArray(msg) ? msg : [msg], out = (await Promise.all(list.map(one))).filter((r, i) => list[i]?.id !== undefined);
  if (!out.length) { res.writeHead(202); res.end(); return true; }
  sendJson(res, 200, Array.isArray(msg) ? out : out[0]);
  return true;
}
