// 아티팩트 재료 시험 (Claude 안 씀): /lib/ 내장 재료 CORS·형식 · artifact_guide 앱 도구(대화·Workflow 읽기 전용) · themeHtml (옛 L5 연결도 Automation 저장 단계는 11-28 제거)
// L5 대화 메시지 속 아티팩트 raw 길 (12-02 R6): GET /api/convs/:id/messages/:mid/art/:i/raw = 저장본 /raw와 같은 응답 (CSP·?pick=1 고르기 스크립트·?theme) · 주인만 · 아티팩트 아닌 조각·없는 번호·사람 글·다른 대화 글 = 404 · 주소 모양 하나 (shared/rawpath.cjs)
// 사용: node tests/artifact_lib_api.mjs   (PORT=4315 기본, 정적 파일은 public/ 을 그대로 씀 → vite build 없이)
import { spawn } from 'node:child_process';
import osx from '../shared/os.cjs';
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
const CV = 'CONV-art-1', CO = 'CONV-art-2', t0 = new Date().toISOString(), ART_HTML = '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><h1 id="v">판정</h1></body></html>';
await seedStore(DIR, ({ version: 1, people: [{ handle: '@나', name: '나' }, { handle: '@남', name: '남' }],
  convs: [{ id: CV, title: '결과', projectId: null, owner: '@나', engine: 'claude', createdAt: t0, updatedAt: t0 }, { id: CO, title: '남의 것', projectId: null, owner: '@남', engine: 'claude', createdAt: t0, updatedAt: t0 }],
  messages: [{ id: 'MSG-h1', channelId: 'conv:' + CV, author: '@나', authorType: 'human', text: ['```artifact title="사람"', '<p>x</p>', '```'].join('\n'), createdAt: t0 },
    { id: 'MSG-a1', channelId: 'conv:' + CV, author: 'AI', authorType: 'agent', text: ['결과입니다', '', '```artifact title="결과지"', ART_HTML, '```', '끝'].join('\n'), createdAt: t0 },
    { id: 'MSG-o1', channelId: 'conv:' + CO, author: 'AI', authorType: 'agent', text: ['```artifact title="남"', '<p>남</p>', '```'].join('\n'), createdAt: t0 }] }));
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ME = '@나';

// L1 앱 도구: 전체·읽기 전용 둘 다 artifact_guide (artifact_save는 읽기 전용에 없음) · 지침 본문 · 세션 허용 목록 · 지침 한 줄
const tools = createAppTools({ loadDomainStore: async () => ({ people: [], agents: [] }), port: () => PORT, projects: {} });
const ag = { id: 'PJ-x', name: 'x', owner: ME };
const list = async (o) => (await tools(ag, o)({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).result.tools.map((t) => t.name);
const call = async (o, args = {}) => (await tools(ag, o)({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'artifact_guide', arguments: args } })).result;
const full = await list(), ro = await list({ readOnly: true }), g1 = await call(), g2 = await call({ readOnly: true }, { topic: 'pages' });
const allow = READONLY_TOOLS.map((t) => 'mcp__acora__' + t); // 읽기 전용 대화 허용 = 이 목록 (server/capabilities.mjs claude readOnly)
log('L1 artifact_guide 도구', full.includes('artifact_guide') && ro.includes('artifact_guide') && !ro.includes('artifact_save') && !g1.isError && !g2.isError
  && g1.content[0].text.includes('diagrams') && g2.content[0].text.includes('cdnjs.cloudflare.com') && allow.includes('mcp__acora__artifact_guide') && APP_TOOLS_PERSONA.includes('artifact_guide'),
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

  // L5 대화 메시지 속 아티팩트 raw 길
  const raw = (cv, mid, i, q = '') => fetch(`${BASE}/api/convs/${cv}/messages/${mid}/art/${i}/raw?as=${encodeURIComponent('@나')}${q}`);
  const a = await raw(CV, 'MSG-a1', 1), aText = await a.text(), csp = a.headers.get('content-security-policy') || '';
  const pk = await (await raw(CV, 'MSG-a1', 1, '&pick=1&theme=light')).text();
  const other = await fetch(`${BASE}/api/convs/${CV}/messages/MSG-a1/art/1/raw?as=${encodeURIComponent('@남')}`);
  const nf = await Promise.all([raw(CV, 'MSG-a1', 0), raw(CV, 'MSG-a1', 9), raw(CV, 'MSG-h1', 0), raw(CV, 'MSG-o1', 0), raw(CO, 'MSG-o1', 0)]);
  const nfJ = await Promise.all(nf.map((x) => x.json().catch(() => ({}))));
  const { RAW_PATH } = (await import('../shared/rawpath.cjs')).default;
  const shapes = ['/api/dashboards/DB-1/raw', `/api/convs/${CV}/messages/MSG-a1/art/1/raw`].every((x) => RAW_PATH.test(x))
    && !['/api/convs/x/messages/y/art/z/raw', '/api/convs/x/messages/y/raw', '/api/convs/x/messages/y/art/1/raw/x', '/api/dashboards/../raw/x', '/api/convs/x/messages/y/art/1234/raw'].some((x) => RAW_PATH.test(x));
  log('L5 메시지 속 아티팩트 raw: 같은 CSP·sandbox · 원본 그대로(고르기 없음) · pick=1 = 고르기 스크립트(</html> 앞)·theme · 주인만(403) · 아티팩트 아닌 조각·없는 번호·사람 글·다른 대화 = 404 · 주소 모양 하나',
    a.status === 200 && /text\/html/.test(a.headers.get('content-type') || '') && /sandbox allow-scripts/.test(csp) && csp.includes('connect-src https://fonts.gstatic.com') && aText.includes('<h1 id="v">판정</h1>') && !aText.includes('acoraPick')
    && pk.includes('acoraPickReady') && pk.lastIndexOf('acoraPickReady') < pk.toLowerCase().lastIndexOf('</html>') && /data-theme="light"/.test(pk)
    && other.status === 403 && nf.every((x) => x.status === 404 || x.status === 403) && nfJ.slice(0, 4).every((j) => j.error === 'ARTIFACT_NOT_FOUND') && nf[4].status === 403 && shapes,
    `${a.status} ${csp.slice(0, 60)} | ${other.status} | ${nf.map((x) => x.status).join(',')} ${nfJ.map((j) => j.error).join(',')} | 모양 ${shapes}`);

  // L6 요소 출처 source (T5 V6): 새로 만들 때 적음 → 목록·한 개 읽기에 그대로 · 덮어써도 그대로 · 모양이 다르면 400 INVALID_SOURCE (아티팩트 안 생김)
  const post = async (body) => { const x = await fetch(BASE + '/api/dashboards', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ as: ME, kind: 'html', title: '요소', html: ART_HTML, ...body }) }); return { status: x.status, ...(await x.json().catch(() => ({}))) }; };
  const SRC = { convId: CV, msgId: 'MSG-a1', index: 2 };
  const s1 = await post({ source: SRC });
  const ls = (await (await fetch(`${BASE}/api/dashboards?as=${encodeURIComponent(ME)}`)).json()).dashboards || [];
  const one = await (await fetch(`${BASE}/api/dashboards/${s1.dashboard?.id}?as=${encodeURIComponent(ME)}`)).json();
  const ow = await post({ id: s1.dashboard?.id, base: (await import('../server/agents/projects.mjs')).artRev(ART_HTML), source: { convId: 'x', msgId: 'y', index: 0 } });
  const plain = await post({});
  const bads = [ 'x', [], { convId: CV, msgId: 'M' }, { convId: CV, msgId: 'M', index: -1 }, { convId: CV, msgId: 'M', index: 1.5 }, { convId: CV, msgId: 'M', index: '1' }, { convId: '', msgId: 'M', index: 0 },
    { convId: 'c'.repeat(81), msgId: 'M', index: 0 }, { convId: CV, msgId: 'M', index: 0, extra: 1 }, { convId: CV, msgId: 'M', index: 10000 } ];
  const before = ls.length, bres = await Promise.all(bads.map((source) => post({ source })));
  const after = ((await (await fetch(`${BASE}/api/dashboards?as=${encodeURIComponent(ME)}`)).json()).dashboards || []).length;
  const same = (s) => JSON.stringify(s) === JSON.stringify(SRC);
  log('L6 요소 출처 source: 저장·목록·읽기 · 덮어써도 그대로 · 없으면 null · 모양 틀림 = 400 INVALID_SOURCE',
    s1.status === 201 && same(s1.dashboard?.source) && same(ls.find((x) => x.id === s1.dashboard.id)?.source) && same(one.dashboard?.source) && ow.status === 201 && same(ow.dashboard?.source)
    && plain.status === 201 && plain.dashboard?.source === null && bres.every((x) => x.status === 400 && x.error === 'INVALID_SOURCE') && after === before + 1,
    `${s1.status} ${JSON.stringify(s1.dashboard?.source)} | 덮어씀 ${ow.status} ${JSON.stringify(ow.dashboard?.source)} | 틀림 ${bres.map((x) => `${x.status}:${x.error}`).join(',')} | 개수 ${before}→${after}`);
} finally {
  osx.killTree(srv, { wait: true });
  if (results.includes(false) && srvLog) console.log('[srv]', srvLog.slice(-1500));
}
const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} 통과`);
process.exit(pass === results.length ? 0 : 1);
