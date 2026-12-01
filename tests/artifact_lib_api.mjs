// 아티팩트 재료 시험 (Claude 안 씀): /lib/ 내장 재료 CORS·형식 · artifact_guide 앱 도구(대화·Workflow 읽기 전용) · themeHtml (옛 L5 연결도 Automation 저장 단계는 11-28 제거)
// 사용: node tests/artifact_lib_api.mjs   (PORT=4315 기본, 정적 파일은 public/ 을 그대로 씀 → vite build 없이)
import { spawn, execSync } from 'node:child_process';
import { seedStore } from './seed.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAppTools, READONLY_TOOLS, appToolsPersona } from '../server/agents/apptools.mjs';
const APP_TOOLS_PERSONA = appToolsPersona(); // 지시문 속 엔진 낱말 = 기본 글 (엔진별 글은 번역기 phrases)
import { themeHtml, dataPage } from '../shared/artifactTheme.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || PORT === 4310) throw new Error('실서버 포트 금지');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-artifact-lib-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
await seedStore(DIR, ({ version: 1, people: [{ handle: '@나', name: '나' }] }));
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ME = '@나';

// L1 앱 도구: 전체·읽기 전용 둘 다 artifact_guide (artifact_save는 읽기 전용에 없음) · 지침 본문 · 세션 허용 목록 · 지침 한 줄
const tools = createAppTools({ loadDomainStore: async () => ({ people: [], agents: [] }), port: () => PORT, projects: {} });
const ag = { id: 'PJ-x', name: 'x', owner: ME };
const list = async (o) => (await tools(ag, o)({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).result.tools.map((t) => t.name);
const call = async (o) => (await tools(ag, o)({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'artifact_guide', arguments: {} } })).result;
const full = await list(), ro = await list({ readOnly: true }), g1 = await call(), g2 = await call({ readOnly: true });
const allow = READONLY_TOOLS.map((t) => 'mcp__acora__' + t); // 읽기 전용 대화 허용 = 이 목록 (server/capabilities.mjs claude readOnly)
log('L1 artifact_guide 도구', full.includes('artifact_guide') && ro.includes('artifact_guide') && !ro.includes('artifact_save') && !g1.isError && !g2.isError
  && g1.content[0].text.includes('/lib/acora-artifact.css') && g1.content[0].text.includes('사용자') && allow.includes('mcp__acora__artifact_guide') && APP_TOOLS_PERSONA.includes('artifact_guide'),
  `전체 ${full.length} 읽기 ${ro.join(',')} 본문 ${g1.content[0].text.length}자`);

// L2 themeHtml: 있는 <html>에 넣음(기존 값 바꿈) · 없으면 감쌈(DOCTYPE 앞 유지) · 모르는 값 = dark
const t1 = themeHtml('<!DOCTYPE html><html lang="ko" data-theme="dark"><body>a</body></html>', 'light');
const t2 = themeHtml('<!doctype html><p>b</p>', 'dark'), t3 = themeHtml('<p>c</p>', '?');
log('L2 themeHtml', t1 === '<!DOCTYPE html><html lang="ko" data-theme="light"><body>a</body></html>' && t2 === '<!doctype html><html data-theme="dark"><p>b</p></html>' && t3 === '<!DOCTYPE html><html data-theme="dark"><p>c</p></html>', `${t1} | ${t2} | ${t3}`);

// L3 dataPage: 객체 배열 → 표(숫자 칸 오른쪽) · 글 → 글 그대로(이스케이프) · 기본 스타일 링크
const d1 = dataPage('표', [{ 이름: '가', 금액: 1000 }, { 이름: '<b>', 금액: 2 }]), d2 = dataPage('글', '그냥 글 <x>');
log('L3 dataPage', d1.includes('<table>') && d1.includes('<th class="num">금액</th>') && d1.includes('1,000') && d1.includes('&lt;b&gt;') && d1.includes('href="/lib/acora-artifact.css"')
  && !d2.includes('<table>') && d2.includes('그냥 글 &lt;x&gt;'), '');

const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: path.join(DIR, 'home'), DIST_DIR: path.join(ROOT, 'public'),
  LLM_PREWARM: '0', CLAUDE_BIN: path.join(DIR, 'no-claude.exe'), APP_AUTO_EXIT_MS: '0', WORKFLOW_AGENT_MOCK: '1' } });
let srvLog = ''; srv.stderr.on('data', (d) => { srvLog += d; });
try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }

  // L4 /lib/ 재료: 200 · 형식 · Access-Control-Allow-Origin * (/lib/ 밖은 없음) · css가 가리키는 글꼴 파일 모두 있음 · 라이선스 파일
  const css = await fetch(BASE + '/lib/acora-artifact.css'), cssText = await css.text();
  const fonts = [...cssText.matchAll(/url\(\.\/(fonts\/[^)]+)\)/g)].map((m) => m[1]);
  const heads = await Promise.all(['acora-chart.js', 'acora-icons.js', 'chart.umd.js', ...fonts, 'fonts/Pretendard.LICENSE.txt', 'icons.LICENSE.txt'].map(async (f) => { const r = await fetch(BASE + '/lib/' + f); await r.arrayBuffer(); return { f, s: r.status, t: r.headers.get('content-type'), c: r.headers.get('access-control-allow-origin') }; }));
  const apiR = await fetch(BASE + '/api/app/info');
  const bad = heads.filter((h) => h.s !== 200 || h.c !== '*');
  log('L4 /lib/ CORS·형식', css.status === 200 && css.headers.get('access-control-allow-origin') === '*' && /text\/css/.test(css.headers.get('content-type')) && fonts.length >= 3 && !bad.length
    && heads.filter((h) => h.f.endsWith('.woff2')).every((h) => h.t === 'font/woff2') && /javascript/.test(heads[0].t) && !apiR.headers.get('access-control-allow-origin')
    && cssText.includes(':root[data-theme=light]'), `글꼴 ${fonts.length} 문제 ${bad.map((h) => `${h.f}:${h.s}/${h.c}`).join(' ') || '-'}`);

} finally {
  try { execSync(`taskkill /pid ${srv.pid} /T /F`, { stdio: 'ignore' }); } catch {}
  if (results.includes(false) && srvLog) console.log('[srv]', srvLog.slice(-1500));
}
const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} 통과`);
process.exit(pass === results.length ? 0 : 1);
