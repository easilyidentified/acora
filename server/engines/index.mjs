// 엔진 연결층 입구: 번역기 등록 + 서버 연결 (setupEngines · enginesRoute). 약속은 engine.mjs
// GET /api/engines → {ok, engines:[{id, label, short, color:{text, dot}(시그니처 색, v19 E), installed, models:[{id, label, desc, efforts}], options:[{key, label}](켜기 칸, 12-02 R9), error?(모델 목록을 못 받은 이유)}]} (고르는 화면용, 모델은 엔진에서 받음. 순서·기본 = GET /api/settings/ai aiOrder)
// GET /api/engines/<id>/info[?fresh=1] → {ok, models, commands, usage, plan, defaults} (입력칸 아래 줄, 엔진 info()) · 못 받으면 {ok:false, error}
//   usage = 그 엔진의 '마지막 사용량' 하나 (engine.mjs lastUsage {session, weekly, at}). fresh = 사용량을 뒤에서 새로 묻기 (기다리지 않음 → 오면 SSE ENGINE_USAGE)
import { register, engines } from './engine.mjs';
import { claudeEngine } from './claude/index.mjs';
import { codexEngine } from './codex/index.mjs';
import { mcpHttpRoute } from './mcp.mjs';

register(claudeEngine);
register(codexEngine); // 등록 순서 = 순서를 안 정했을 때의 엔진 순서 (Claude → Codex, engine.mjs fullOrder)
export * from './engine.mjs';

// ctx = { dataDir, port(), caps } (서버 시작 때 한 번)
export const setupEngines = (ctx) => { for (const e of engines()) e.setup?.(ctx); };

export async function enginesRoute(req, res, url, h) {
  if (url.pathname === '/api/engines' && req.method === 'GET') {
    const list = await Promise.all(engines().map(async (e) => { // 모델 목록을 못 받음 = 그 엔진 줄에 오류 한 줄 (빈 목록으로 숨기지 않음, v19 U5)
      let models = [], error = ''; if (e.installed()) try { models = await e.models(); } catch (err) { error = String(err.reason || err.message || err).slice(0, 200); }
      return { id: e.id, label: e.label, short: e.short || e.label, color: e.color || null, installed: e.installed(), models, options: e.options || [], ...(error ? { error } : {}) };
    }));
    h.sendJson(res, 200, { ok: true, engines: list }); return true;
  }
  const im = url.pathname.match(/^\/api\/engines\/([\w-]+)\/info$/);
  if (im && req.method === 'GET') {
    const e = engines().find((x) => x.id === im[1]);
    if (!e) { h.sendJson(res, 404, { ok: false, error: 'UNKNOWN_ENGINE' }); return true; }
    try { h.sendJson(res, 200, { ok: true, ...(await e.info(url.searchParams.get('fresh') === '1')) }); }
    catch (err) { h.sendJson(res, 200, { ok: false, error: err.message || 'ENGINE_INFO_FAILED' }); }
    return true;
  }
  if (await mcpHttpRoute(req, res, url, h)) return true; // 앱 도구 http MCP 끝점 (/mcp/acora, 세션별 출입증. server/engines/mcp.mjs)
  for (const e of engines()) if (e.route && await e.route(req, res, url, h)) return true;
  return false;
}
