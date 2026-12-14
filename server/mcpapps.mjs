// MCP 앱 서버 쪽 (docs/specs/mcp-apps-v0.md): 서버 찾기 · ui:// 화면 읽기 · 앱이 부르는 도구 검사 · 중계 페이지
// 화면이 주는 것은 "어느 대화의 어느 단계"뿐. 서버·주소는 그 단계에 저장된 것만 씀 (workspace.mjs 라우트가 단계를 찾아 넘김)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createMcpPool } from './mcpclient.mjs';
import { cleanCsp, PROXY_CSP, APP_SANDBOX, MSG_MAX } from '../shared/mcpapp.mjs';
import { mcpRule } from './engines/claude/args.mjs';

const HTML_MAX = 4 * 1024 * 1024, RESULT_MAX = 4 * 1024 * 1024;
const fail = (status, code, reason) => Object.assign(new Error(code), { statusCode: status, ...(reason ? { reason: String(reason).slice(0, 300) } : {}) });
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^﻿/, '')); } catch { return null; } };
const norm = (p) => path.resolve(p).replace(/\\/g, '/').toLowerCase();

// 서버 이름(단계 이름의 서버 칸) → 설정. 엔진 도구 이름은 이름을 바꾼 모양(mcpRule)일 수 있어 둘 다 비교
// 차례: Acora mcp.json → Claude local(projects[작업 폴더]) → 작업 폴더 .mcp.json → Claude user
export function findServer(name, { acora = {}, cwd = '', configDir = process.env.CLAUDE_CONFIG_DIR } = {}) {
  const same = (n) => n === name || mcpRule(n) === `mcp__${name}`;
  const pick = (o) => { const k = Object.keys(o || {}).find(same); return k ? o[k] : null; };
  const g = readJson(configDir ? path.join(configDir, '.claude.json') : path.join(os.homedir(), '.claude.json')) || {};
  const local = cwd && Object.entries(g.projects || {}).find(([p]) => norm(p) === norm(cwd))?.[1]?.mcpServers;
  return pick(acora) || pick(local) || (cwd && pick(readJson(path.join(cwd, '.mcp.json'))?.mcpServers)) || pick(g.mcpServers) || null;
}

// 화면 중계 페이지 (2겹 iframe의 바깥, 출처 없음). 부모 = 호스트(ancestorOrigins[0])만 · 안 iframe = 앱만 · sandbox-* 는 앱 쪽에서 오면 버림
const PROXY_HTML = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;overflow:hidden;background:transparent}iframe{display:block;border:0;width:100%;height:100%}</style>
<script>(function(){var host=location.ancestorOrigins&&location.ancestorOrigins[0];if(!host)return;var inner=null,MAX=${MSG_MAX},SB=${JSON.stringify(APP_SANDBOX)};
function sb(m){return typeof m.method==='string'&&m.method.indexOf('ui/notifications/sandbox-')===0}
function big(m){try{return JSON.stringify(m).length>MAX}catch(e){return true}}
addEventListener('message',function(e){var m=e.data;if(!m||typeof m!=='object'||m.jsonrpc!=='2.0'||big(m))return;
if(e.source===parent&&e.origin===host){if(sb(m)){if(m.method==='ui/notifications/sandbox-resource-ready'&&!inner&&m.params&&typeof m.params.html==='string')build(m.params)}else if(inner)inner.contentWindow.postMessage(m,'*');return}
if(inner&&e.source===inner.contentWindow&&!sb(m))parent.postMessage(m,host)});
function build(p){var csp=String(p.csp||"default-src 'none'");inner=document.createElement('iframe');inner.setAttribute('sandbox',SB);inner.setAttribute('csp',csp);
var meta='<meta http-equiv="Content-Security-Policy" content="'+csp.replace(/"/g,'&quot;')+'">';inner.srcdoc=p.html.replace(/^(\\s*<!doctype[^>]*>)?/i,function(d){return d+meta});document.body.appendChild(inner)}
parent.postMessage({jsonrpc:'2.0',method:'ui/notifications/sandbox-proxy-ready',params:{}},host)})();</script><body></body>`;
export const PROXY_PATH = '/mcp-app/proxy';
export function proxyRoute(req, res, url, port) {
  if (url.pathname !== PROXY_PATH || req.method !== 'GET') return false;
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'Content-Security-Policy': PROXY_CSP(`http://127.0.0.1:${port} http://localhost:${port}`), 'X-Content-Type-Options': 'nosniff' });
  res.end(PROXY_HTML);
  return true;
}

// app = 단계의 app {server, tool, uri}. cfg(caps·작업 폴더) → 연결
export function createMcpApps({ caps, pool = createMcpPool() }) {
  const cfgOf = (app, cwd) => {
    const c = findServer(app.server, { acora: caps.activeMcp(), cwd });
    if (!c) throw fail(409, 'SERVER_NOT_FOUND', `MCP server not found: ${app.server}`);
    return c;
  };
  const rpc = async (cfg, method, params, ms) => {
    try { return await pool.request(cfg, method, params, ms); } catch (e) { throw fail(e.code === 'timeout' ? 504 : 502, 'MCP_FAILED', e.message); }
  };
  const toolList = async (cfg) => { const r = await rpc(cfg, 'tools/list', {}); return Array.isArray(r?.tools) ? r.tools : []; };
  // ui:// 화면: contents[]의 html(text 또는 base64 blob) + _meta.ui (없으면 resources/list의 것) + 그 도구 정의(제목용)
  async function resource(app, cwd) {
    const cfg = cfgOf(app, cwd);
    const r = await rpc(cfg, 'resources/read', { uri: app.uri });
    const c = (Array.isArray(r?.contents) ? r.contents : []).find((x) => x?.uri === app.uri) || r?.contents?.[0];
    const html = typeof c?.text === 'string' ? c.text : typeof c?.blob === 'string' ? Buffer.from(c.blob, 'base64').toString('utf8') : null;
    if (html == null || !/^text\/html/i.test(String(c.mimeType || 'text/html'))) throw fail(502, 'NOT_HTML');
    if (html.length > HTML_MAX) throw fail(413, 'TOO_BIG');
    let ui = c._meta?.ui;
    if (!ui) { try { const l = await rpc(cfg, 'resources/list', {}); ui = (l?.resources || []).find((x) => x?.uri === app.uri)?._meta?.ui; } catch { /* 목록 없음 = 기본 CSP */ } }
    const tool = (await toolList(cfg).catch(() => [])).find((x) => x?.name === app.tool);
    return { html, csp: cleanCsp(ui?.csp), ...(tool ? { tool: { name: tool.name, ...(tool.title || tool.annotations?.title ? { title: String(tool.title || tool.annotations.title).slice(0, 120) } : {}), inputSchema: tool.inputSchema || { type: 'object' } } } : {}) };
  }
  // 앱이 부르는 도구: 그 서버에 있고 visibility에 'app'이 있는 것만 (규격: 기본 [model, app]). 부르기는 권한 판정 뒤 (workspace)
  async function appTool(app, name, cwd) {
    const cfg = cfgOf(app, cwd), tool = (await toolList(cfg)).find((x) => x?.name === name);
    const vis = tool?._meta?.ui?.visibility;
    if (!tool || (Array.isArray(vis) && !vis.includes('app'))) throw fail(403, 'NOT_APP_TOOL');
    return { cfg, tool };
  }
  async function call(cfg, name, args) {
    const r = await rpc(cfg, 'tools/call', { name, arguments: args }, 30_000);
    if (JSON.stringify(r ?? null).length > RESULT_MAX) throw fail(413, 'TOO_BIG');
    return r;
  }
  return { resource, appTool, call, closeAll: () => pool.closeAll() };
}
