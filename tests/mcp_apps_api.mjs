// MCP 앱 서버 시험 (T5b, docs/specs/mcp-apps-v0.md). 진짜 claude 없음: 가짜 claude 'MCPAPP:' + 시험 MCP 서버 tests/fixtures/mcp-app-server.mjs (Acora mcp.json에 붙임)
// A1 엔진 흐름 → 답의 단계에 app {server, tool, uri, args, result} (저장 = 다시 열어도 그대로)
// A2 resource = 그 단계의 서버·주소만 · CSP는 목록 _meta에서, 정리됨 · 도구 제목
// A3 앱 전용 도구 → 승인 카드(mcp 정체) → 사람 허용 → 결과 · A4 거절 → 403 DENIED
// A5 모델 전용 도구·남의 서버 도구 → 403 NOT_APP_TOOL · A6 rules.json allow → 바로 · deny → 403 NOT_GRANTED
// A7 사람 화면만(AI 머리·Origin 없음 403) · 주인만 · 없는 단계 404 · A8 중계 페이지 머리 (CSP 상한·sandbox·frame-ancestors, /api 밖)
// 사용: node tests/mcp_apps_api.mjs   (PORT=4315 기본, TEST_DIR로 임시 폴더 지정)
import { spawn } from 'node:child_process';
import osx from '../shared/os.cjs';
import { seedStore, fakeEngineEnv } from './seed.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-mcp-apps-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
await seedStore(DIR, { version: 1, people: [{ handle: '@나', name: '나' }, { handle: '@동료', name: '동료' }] });
const CAPS = path.join(DIR, 'capabilities'); fs.mkdirSync(CAPS, { recursive: true });
const FIX = path.join(ROOT, 'tests', 'fixtures', 'mcp-app-server.mjs');
fs.writeFileSync(path.join(CAPS, 'mcp.json'), JSON.stringify({ schema: 1, servers: { counter: { type: 'stdio', command: process.execPath, args: [FIX] }, other: { type: 'stdio', command: process.execPath, args: [FIX, '--other'] } } }));
const rules = (o) => fs.writeFileSync(path.join(CAPS, 'rules.json'), JSON.stringify({ schema: 1, mode: 'claude', allow: [], ask: [], deny: [], ...o }));
const UI_SECRET = 'ui-' + Math.random().toString(36).slice(2);
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${ok ? '' : detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, ms = 15000) => { for (let t = 0; t < ms; t += 150) { const v = await fn(); if (v) return v; await sleep(150); } return fn(); };
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: path.join(DIR, 'home'), ACORA_UI_SECRET: UI_SECRET, LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0',
  CLAUDE_CONFIG_DIR: path.join(ROOT, 'tests', 'fixtures', 'claude-cli', 'home'), ...fakeEngineEnv(ROOT) }; // 진짜 ~/.claude.json 안 읽음
delete env.AGENT_PERMISSION_MODE; delete env.WORKFLOW_AGENT_MOCK;
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
let srvLog = ''; srv.stderr.on('data', (d) => { srvLog += d; });
const H = { origin: BASE, 'x-acora-ui': UI_SECRET };
const api = async (method, p, body, headers = H) => {
  const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { text: t }; }
  return { status: r.status, body: j, headers: r.headers };
};
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`;

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }
  rules({});

  // A1
  const c = (await api('POST', '/api/convs', { as: ME })).body.conv;
  await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text: 'MCPAPP: 카운터' });
  const m = await poll(async () => (await api('GET', `/api/convs/${c.id}/messages?${Q}`)).body.messages?.find((x) => x.authorType === 'agent' && /카운터를 띄웠어요/.test(x.text)));
  const st = m?.steps?.find((x) => x.app), app = st?.app;
  log('A1 단계에 app (서버·도구·주소·입력 원본·결과)', app?.server === 'counter' && app.tool === 'show_counter' && app.uri === 'ui://counter/app.html' && app.args?.start === 3 && app.result?.structuredContent?.count === 3 && app.result.content?.[0]?.type === 'text', JSON.stringify(m?.steps)?.slice(0, 400));
  const at = { as: ME, convId: c.id, msgId: m?.id, step: st?.id };

  // A2
  const rs = await api('POST', '/api/mcp-apps/resource', at);
  log('A2 화면 = 그 단계의 서버·주소 · CSP 목록에서 · 도구 제목', rs.status === 200 && /id="count"/.test(rs.body.html) && rs.body.csp?.connectDomains?.join() === 'https://api.example.com' && rs.body.tool?.title === 'Counter', `${rs.status} ${JSON.stringify(rs.body).slice(0, 300)}`);

  // A3 승인 → 허용
  const callP = api('POST', '/api/mcp-apps/call', { ...at, name: 'increment', arguments: { by: 2 } });
  const ap = await poll(async () => (await api('GET', `/api/convs/${c.id}/messages?${Q}`)).body.approvals?.find((x) => x.status === 'pending'));
  const okAI = ap && await api('POST', `/api/approvals/${ap.id}/allow`, { as: ME }, { ...H, 'x-origin-id': 'app-tools' });
  const ok = ap && await api('POST', `/api/approvals/${ap.id}/allow`, { as: ME });
  const r3 = await callP;
  log('A3 앱 도구 → 승인 카드 → 사람 허용 → 결과', ap?.tool === 'mcp__counter__increment' && ap.mcp?.server === 'counter' && ap.mcp.tool === 'increment' && /"by": 2/.test(ap.detail || '') && okAI?.status === 403 && ok?.status === 200
    && r3.status === 200 && r3.body.result?.structuredContent?.count === 2 /* Acora 쪽 연결은 따로 = 0에서 */, `${JSON.stringify(ap)?.slice(0, 200)} ${okAI?.status} ${ok?.status} ${r3.status} ${JSON.stringify(r3.body).slice(0, 200)}`);

  // A4 거절
  const callD = api('POST', '/api/mcp-apps/call', { ...at, name: 'increment', arguments: { by: 1 } });
  const ad = await poll(async () => (await api('GET', `/api/convs/${c.id}/messages?${Q}`)).body.approvals?.find((x) => x.status === 'pending'));
  await api('POST', `/api/approvals/${ad?.id}/deny`, { as: ME });
  const r4 = await callD;
  log('A4 거절 → 403 DENIED', r4.status === 403 && r4.body.error === 'DENIED', `${r4.status} ${JSON.stringify(r4.body)}`);

  // A5
  const r5a = await api('POST', '/api/mcp-apps/call', { ...at, name: 'secret_model_only' });
  const r5b = await api('POST', '/api/mcp-apps/call', { ...at, name: 'steal' });
  const r5c = await api('POST', '/api/mcp-apps/call', { ...at, name: 'mcp__other__steal' });
  log('A5 모델 전용·남의 서버 도구 → 403 NOT_APP_TOOL', [r5a, r5b, r5c].every((r) => r.status === 403 && r.body.error === 'NOT_APP_TOOL'), [r5a, r5b, r5c].map((r) => `${r.status} ${r.body.error}`).join(' · '));

  // A6
  rules({ allow: ['mcp__counter__increment'] });
  const r6a = await api('POST', '/api/mcp-apps/call', { ...at, name: 'increment', arguments: { by: 10 } });
  rules({ allow: ['mcp__counter__increment'], deny: ['mcp__counter'] });
  const r6b = await api('POST', '/api/mcp-apps/call', { ...at, name: 'increment' });
  rules({});
  const pend = (await api('GET', `/api/convs/${c.id}/messages?${Q}`)).body.approvals?.filter((x) => x.status === 'pending').length;
  log('A6 허용 규칙 → 바로 · 금지 규칙 → NOT_GRANTED', r6a.status === 200 && r6a.body.result?.structuredContent?.count === 12 && r6b.status === 403 && r6b.body.error === 'NOT_GRANTED' && pend === 0, `${r6a.status} ${JSON.stringify(r6a.body).slice(0, 120)} ${r6b.status} ${r6b.body.error} 대기 ${pend}`);

  // A7
  const r7a = await api('POST', '/api/mcp-apps/resource', at, { ...H, 'x-agent-id': 'AG-x' });
  const r7b = await api('POST', '/api/mcp-apps/resource', at, {});
  const r7c = await api('POST', '/api/mcp-apps/resource', { ...at, as: '@동료' });
  const r7d = await api('POST', '/api/mcp-apps/resource', { ...at, step: 'nope' });
  const r7e = await api('POST', '/api/mcp-apps/resource', { ...at, msgId: 'MSG-x' });
  log('A7 사람 화면만 · 주인만 · 없는 단계', r7a.status === 403 && r7b.status === 403 && [403, 404].includes(r7c.status) && r7d.status === 404 && r7e.status === 404, [r7a, r7b, r7c, r7d, r7e].map((r) => `${r.status} ${r.body.error}`).join(' · '));

  // A8
  const px = await fetch(`${BASE}/mcp-app/proxy`), csp = px.headers.get('content-security-policy') || '', body = await px.text();
  log('A8 중계 페이지: 상한 CSP · sandbox · frame-ancestors 이 서버만', px.status === 200 && /sandbox allow-scripts allow-forms/.test(csp) && csp.includes(`frame-ancestors http://127.0.0.1:${PORT} http://localhost:${PORT}`)
    && /connect-src https: wss:/.test(csp) && !/127\.0\.0\.1:\d+ (?!http)/.test(csp.replace(/frame-ancestors.*/, '')) && /sandbox-proxy-ready/.test(body), csp);
} catch (e) {
  console.log('중단', e?.stack || e); results.push(false);
} finally {
  osx.killTree(srv, { wait: true });
  if (results.some((x) => !x)) console.log('[srv]', srvLog.slice(-1500));
  console.log(`\n${results.filter(Boolean).length}/${results.length} 통과`);
  process.exit(results.every(Boolean) ? 0 : 1);
}
