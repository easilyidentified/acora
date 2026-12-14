// 영어 화면 시험 (v15 4-5, CDP headless Edge). 자기 서버 1개 + Edge 1개를 띄우고 끔 (시험 데이터가 영어여야 해서 다른 화면 시험과 데이터를 같이 쓰지 않음)
// L1 설정 '언어' 줄: 처음 = 한국어(시험 데이터 settings.json lang ko) → English 누름 → 창이 다시 그려짐 · <html lang="en"> · 서버 lang = en · settings.json에 적힘
// L2~L11 주요 화면 10곳: 화면 글 + title·aria-label·placeholder·alt 에 한글 0자
//   첫 화면 · 대화 · 설정(범주 전부) · Automation · Plugins · Workflows(Community) · Community 올리기 창 · 아티팩트 보기 · workflow 편집기 · 질문 카드
// L12 없는 열쇠 콘솔 오류([i18n]) 0건 (shared/i18n t())
// L13 한국어로 되돌림 → <html lang="ko"> · 설정 창 이름이 한국어
// L14 설정 'AI 엔진' 엔진 줄: 영어 글에서도 모델·생각 깊이 칸·이름이 안 잘림 (tests/eng-fit.mjs)
//   실행: TEST_PORT=4320 TEST_CDP=9343 node tests/i18n_ui.mjs   (dist 필요: npx vite build)
import { startFakeSupabase } from './fake-supabase.mjs';
import { seedStore, homeOf } from './seed.mjs';
import { reduceMotionOn } from './reduce-motion.mjs';
import { engFit } from './eng-fit.mjs';
import osx from '../shared/os.cjs';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.TEST_PORT || 4315), CDP = +(process.env.TEST_CDP || 9338), BASE = `http://localhost:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
if (!fs.existsSync(path.join(ROOT, 'dist', 'index.html'))) throw new Error('dist 없음: 먼저 npx vite build');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'acora-i18n-ui-'));
const UI_SECRET = 'ui-test-' + Math.random().toString(36).slice(2), ME = '@나'; // '@나' = 사용자 id (데이터, 화면 글 아님)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const kids = new Set();
const stop = () => { for (const c of kids) osx.killTree(c, { wait: true }); kids.clear(); };
process.on('exit', stop);
const r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); stop(); process.exit(1); });

await seedStore(DIR, { people: [{ handle: ME, name: 'Me' }] }); // settings.json lang = ko (tests/seed.mjs seedLang)
const FK = await startFakeSupabase(PORT + 2);
const UID = '11111111-2222-3333-4444-555555555555'; FK.profiles.set(UID, 'insight_lab');
const plan = { nodes: [{ id: 's', kind: 'start', items: [], pos: { x: 0, y: 0 } }, { id: 'a', kind: 'step', name: 'Collect', items: [{ type: 'blank', label: 'Topic', text: '' }, { type: 'query', text: 'Find three sources' }], pos: { x: 120, y: 0 } },
  { id: 'b', kind: 'branch', name: 'Enough?', items: [{ type: 'query', text: 'Are the sources enough' }], pos: { x: 450, y: 0 } }, { id: 'c', kind: 'step', name: 'Report', pause: true, items: [{ type: 'query', text: 'Write a short report' }], pos: { x: 780, y: 0 } }],
  edges: [['s', 'out', 'a'], ['a', 'out', 'b'], ['b', 'yes', 'c'], ['b', 'no', 'a']].map(([f, o, t]) => ({ from: [f, o], to: [t, 'in'] })) };
FK.seed({ id: 'lab.source-check', version: '1.0.0', title: 'Source check', summary: 'Check a claim before you use it', types: ['research'], time_min: 10, time_max: 20, author_id: UID, reviewed: true, likes: 2, tries: 5,
  map: { nodes: plan.nodes.map((n) => ({ id: n.id, kind: n.kind, pos: n.pos })), edges: plan.edges },
  pack: { id: 'lab.source-check', version: '1.0.0', title: 'Source check', summary: 'Check a claim before you use it', types: ['research'], time: { min: 10, max: 20 }, plan, readme: '## Purpose\nCheck a claim before you use it' } }, UID);

const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: homeOf(DIR), ACORA_BACKUP_DIR: path.join(DIR, 'backups'),
  CLAUDE_BIN: path.join(DIR, 'no-claude.exe'), CODEX_BIN: path.join(DIR, 'no-codex.exe'), LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0', WORKFLOW_AGENT_MOCK: '1', ACORA_TEST_HOOKS: '1', ACORA_UI_SECRET: UI_SECRET,
  ACORA_SUPABASE_URL: FK.url, ACORA_SUPABASE_ANON_KEY: FK.key, ACORA_MCP_REGISTRY_URL: '' } });
kids.add(srv); let srvLog = ''; srv.stderr.on('data', (d) => { srvLog += d; });
for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }
const edgeExe = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
const edge = spawn(edgeExe, ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${path.join(DIR, 'edge')}`, '--window-size=1500,950', '--no-first-run', '--disable-gpu', '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--renderer-process-limit=3', 'about:blank'], { stdio: 'ignore' });
kids.add(edge);
let pages = null; for (let i = 0; i < 60; i++) { try { pages = await (await fetch(`http://127.0.0.1:${CDP}/json`)).json(); break; } catch {} await sleep(250); }

const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
await new Promise((res) => ws.addEventListener('open', res));
let n = 0; const wait = new Map(), missing = [];
ws.addEventListener('message', (m) => {
  const d = JSON.parse(m.data);
  if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); }
  if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') { const s = d.params.args.map((a) => a.value ?? a.description ?? '').join(' '); if (s.includes('[i18n]')) missing.push(s); }
});
const call = (method, params = {}) => new Promise((res) => { const id = ++n; wait.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (js) => { const x = await call('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (x.result.exceptionDetails) console.log('JS 오류', x.result.exceptionDetails.exception?.description); return x.result.result?.value; };
const until = async (js, ms = 8000) => { for (let t = 0; t < ms; t += 200) { const v = await ev(js); if (v) return v; await sleep(200); } return ev(js); };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const fire = (name, detail) => ev(`window.dispatchEvent(new CustomEvent(${JSON.stringify(name)}, { detail: ${JSON.stringify(detail)} })), true`);
await call('Runtime.enable'); await call('Page.enable');
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call);
const go = async (url) => { await call('Page.navigate', { url }); await sleep(2500); };
const H = { 'Content-Type': 'application/json', origin: BASE, 'x-acora-ui': UI_SECRET };
const api = async (method, url, body) => { const x = await fetch(BASE + url, { method, headers: H, body: body && JSON.stringify(body) }); return x.json().catch(() => ({})); };

// 화면에 보이는 글 + title·aria-label·placeholder·alt 의 한글 (언어 고르기의 '한국어'는 그 언어 이름이라 뺌 · 아티팩트 iframe 안은 시험 데이터)
const SCAN = `(() => { const KO = /[가-힣ㄱ-ㅎㅏ-ㅣ]/, out = [], skip = (e) => !!e.closest('[data-lang-pick], script, style, noscript');
  const shown = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let x;
  while ((x = w.nextNode())) { const p = x.parentElement; if (p && KO.test(x.nodeValue) && !skip(p) && shown(p)) out.push('글: ' + x.nodeValue.trim().slice(0, 50)); }
  for (const e of document.querySelectorAll('[title], [aria-label], [placeholder], [alt]')) { if (skip(e) || !shown(e)) continue; for (const a of ['title', 'aria-label', 'placeholder', 'alt']) { const v = e.getAttribute(a); if (v && KO.test(v)) out.push(a + ': ' + v.slice(0, 50)); } }
  return [...new Set(out)]; })()`;
const SHOTS = process.env.SHOTS || '';
const scan = async (name, ready = true) => { await sleep(700); const f = await ev(SCAN); r[name] = !!ready && Array.isArray(f) && f.length === 0; if (!r[name]) console.log(name, { ready: !!ready }, f);
  if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); const x = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(x.result.data, 'base64')); } };

// 시험 데이터 (영어)
const AG = (await api('POST', '/api/agents', { as: ME, name: 'Researcher', role: 'Research helper', visibility: 'public' })).agent;
const HD = (await api('POST', `/api/projects/${AG.id}/dashboards`, { as: ME, kind: 'html', title: 'Monthly sales', html: '<!DOCTYPE html><html><body><h1>Monthly sales</h1><p>Total 120</p></body></html>' })).dashboard;
const conv = (await api('POST', '/api/convs', { as: ME, projectId: AG.id })).conv;
await api('POST', `/api/convs/${conv.id}/messages/_test`, { as: ME, text: ['Here is the result.', '', '| Month | Sales |', '|---|---|', '| Jan | 120 |', '', '```artifact title="Result sheet"', '<p>Result</p>', '```'].join('\n') });
const conv2 = (await api('POST', '/api/convs', { as: ME, projectId: AG.id })).conv; // 제안 카드는 열어 보지 않는 대화에: 카드의 결과 글(만듦: …)은 도구가 AI에게 돌려준 글이라 한국어 그대로 (4-4)
const prop = await api('POST', '/api/proposals/_test', { as: ME, convId: conv2.id, kind: 'automation_create', args: { title: 'Morning brief', agentId: AG.id, plan: { nodes: [{ id: 's', kind: 'start', items: [], when: { rules: [{ every: 'day', at: '08:00' }, { every: 'week', days: [1, 3], at: '19:00' }] } }, { id: 'a', kind: 'step', name: 'Brief', items: [{ type: 'query', text: 'Summarize the news' }] }], edges: [{ from: ['s', 'out'], to: ['a', 'in'] }] } }, title: 'Create', lines: [] });
await api('POST', `/api/proposals/${prop.id}/apply`, { as: ME });

const open = async () => {
  await go(`${BASE}/?mode=agent`);
  await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(UI_SECRET)}); true`);
  await go(`${BASE}/?mode=agent`);
  return until(`!!document.querySelector('[data-k~=aw-side-foot] [data-k~=aw-me]')`);
};
const openSettings = async (cat) => { await click('[data-k~=aw-side-foot] [data-k~=aw-me]').then(() => until(`!!document.querySelector('[data-acct-settings]')`)).then(() => click('[data-acct-settings]')); await until(`!!document.querySelector('[data-set-cat="${cat}"]')`); await click(`[data-set-cat="${cat}"]`); await sleep(400); };

// L1 설정 '언어' 줄
await open();
await openSettings('look');
const l0 = await until(`(() => { const s = document.querySelector('[data-set-row="lang"]'); return s && { name: s.querySelector('[data-k~=st-k]')?.textContent, on: s.querySelector('[data-lang-pick][aria-checked="true"]')?.dataset.langPick, opts: [...s.querySelectorAll('[data-lang-pick]')].map((b) => b.textContent).join('|'), html: document.documentElement.lang }; })()`);
await click('[data-lang-pick="en"]');
const l1 = await until(`document.documentElement.lang === 'en' && !!document.querySelector('[data-k~=aw-side-foot] [data-k~=aw-me]')`, 12000);
const saved = JSON.parse(fs.readFileSync(path.join(DIR, 'settings.json'), 'utf8')).lang;
r.L1_언어_줄 = l0?.name === '언어' && l0.on === 'ko' && l0.opts === '한국어|English' && l0.html === 'ko' && !!l1 && (await api('GET', '/api/settings/lang')).lang === 'en' && saved === 'en';
if (!r.L1_언어_줄) console.log({ l0, l1, saved });

// L2 첫 화면
await open();
await scan('L2_첫_화면');

// L3 대화 (표·아티팩트 카드·입력칸 · + 메뉴)
await fire('mmp:open-conv', { id: conv.id });
const pane = `[data-pane="conv:${conv.id}"]`;
const c3 = await until(`document.querySelector('${pane}')?.style.display === 'flex' && !!document.querySelector('${pane} table') && !!document.querySelector('${pane} .cm-content')`);
await scan('L3_대화', c3);

// L9 workflow 편집기 (입력칸 → workflow)
await click(`${pane} [data-mode="plan"]`);
const c9 = await until(`!!document.querySelector('${pane} .react-flow__pane')`);
await scan('L9_workflow_편집기', c9);
await click(`${pane} [data-mode="text"]`);

// L10 질문 카드 (객관식 + 양식)
const QS = [{ question: 'Which layout?', header: 'Layout', multiSelect: false, options: [{ label: 'Table', description: 'Rows and columns' }, { label: 'Cards', description: 'One card each' }] }];
await fire('acora:test-live', { convId: conv.id, approvals: [{ id: 'APV-q1', status: 'pending', tool: 'mcp__acora__ask_user', what: QS[0].question, questions: QS, convId: conv.id, createdAt: new Date().toISOString() }] });
const c10 = await until(`[...document.querySelectorAll('${pane} button')].some((b) => b.textContent.includes('Cards'))`, 5000);
await scan('L10_질문_카드', c10);
await fire('acora:test-live', { convId: conv.id, approvals: [] });

// L8 아티팩트 보기 (agent 페이지 → 아티팩트 줄 → 보기 탭)
await until(`!!document.querySelector('[data-k~=aw-side] [data-project="${AG.id}"]')`);
await click(`[data-k~=aw-side] [data-project="${AG.id}"]`);
const pp = `[data-pane="project:${AG.id}"]`;
const c8a = await until(`!!document.querySelector('${pp} [data-k~=pp-dashrow]')`);
await scan('L8a_agent_페이지', c8a);
await click(`${pp} [data-k~=pp-dashrow]`);
const c8 = await until(`!!document.querySelector('[data-pane="dash:${HD.id}"] iframe')`);
await scan('L8_아티팩트_보기', c8);

// L5 Automation
await click('[data-k~=aw-side] [data-side-automations]');
const c5 = await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'page:automations' && document.body.textContent.includes('Morning brief')`);
await scan('L5_Automation', c5);

// L6 Plugins
await click('[data-k~=aw-side] [data-side-plugins]');
const c6 = await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'page:plugins'`);
await sleep(1500);
await scan('L6_Plugins', c6);

// L7 Workflows (Community 목록) + 올리기 창
await click('[data-k~=aw-side] [data-side-workflows]');
await until(`(document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab || '').startsWith('page:')`);
const c7 = await until(`!!document.querySelector('[data-workflows-page]') && document.body.textContent.includes('Source check')`);
await scan('L7_Workflows_Community', c7);
if (await click('[data-wf-upload]')) { await sleep(1000); const c7b = await ev(`document.querySelectorAll('[role=dialog], [data-k~=wfu], [data-wf-up-win], [data-wfu]').length > 0`); await scan('L7b_Community_올리기', c7b); await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), true`); } else r.L7b_Community_올리기 = false;

// L4 설정 (범주 전부)
await open();
await click('[data-k~=aw-side-foot] [data-k~=aw-me]').then(() => until(`!!document.querySelector('[data-acct-settings]')`)).then(() => click('[data-acct-settings]'));
await until(`!!document.querySelector('[data-set-cat]')`);
const cats = await ev(`[...document.querySelectorAll('[data-set-cat]')].map((b) => b.dataset.setCat)`);
let setOk = cats.length >= 5;
for (const c of cats) { await click(`[data-set-cat="${c}"]`); await sleep(500); const f = await ev(SCAN); if (f.length) { setOk = false; console.log('L4 설정', c, f); } }
r.L4_설정 = setOk;

// L14 설정 'AI 엔진' 엔진 줄 (바탕화면 앱 다리 흉내, settings_ui W8과 같은 모양): 영어 글에서도 모델·생각 깊이 칸·이름이 안 잘림 · 한글 0자
{
  const ST = [{ id: 'claude', label: 'Claude Code', mark: 'C', installed: true, ready: true, loggedIn: true }, { id: 'codex', label: 'Codex (GPT)', mark: 'G', installed: true, ready: false }];
  const MODELS = [{ id: 'default', label: 'Default', efforts: ['low', 'medium'] }, { id: 'sonnet', label: 'Sonnet', efforts: ['low', 'medium'] }];
  const P = '[data-set-pane="ai"] [data-engine-settings]';
  await click('[data-set-cat="look"]'); await sleep(300);
  await ev(`window.__eng = { st: ${JSON.stringify(ST)} }; window.acoraDesktop = { engines: { status: async () => window.__eng.st, recheck: async () => window.__eng.st, install: async () => null, login: async () => false, saveKey: async () => ({ ok: true }), clearKey: async () => ({ ok: true }), openDocs: () => {}, onInstall: () => {} } }; true`);
  await click('[data-set-cat="ai"]');
  const ENGS = ST.map((x) => ({ id: x.id, label: x.label, installed: true, models: MODELS, options: [] }));
  let rows = false; // 엔진 목록 = 시험 고리로 넣음. 서버 목록이 늦게 와서 덮으면 다시 넣음
  for (let i = 0; i < 10 && !rows; i++) { await fire('acora:test-engines', ENGS); rows = await until(`document.querySelectorAll('${P} [data-engine] .eng-slot [data-ai-model]').length === 2 && document.querySelectorAll('${P} [data-engine] .eng-slot [data-ai-effort]').length === 2`, 1000); }
  const fit = await ev(engFit(P)), ko = await ev(SCAN);
  if (process.env.SHOTS) { fs.mkdirSync(process.env.SHOTS, { recursive: true }); fs.writeFileSync(path.join(process.env.SHOTS, 'i18n_engines.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); }
  await ev('delete window.acoraDesktop; delete window.__eng; true');
  r.L14_엔진_줄_안_잘림 = !!rows && fit === '' && ko.length === 0;
  if (!r.L14_엔진_줄_안_잘림) console.log('L14', { rows, fit, ko });
}

// L12 없는 열쇠 0건
r.L12_없는_열쇠_0건 = missing.length === 0;
if (missing.length) console.log([...new Set(missing)]);

// L13 한국어로 되돌림
await click('[data-set-cat="look"]'); await until(`!!document.querySelector('[data-lang-pick="ko"]')`);
await click('[data-lang-pick="ko"]');
const back = await until(`document.documentElement.lang === 'ko' && !!document.querySelector('[data-k~=aw-side-foot] [data-k~=aw-me]')`, 12000);
await openSettings('look');
r.L13_한국어로 = !!back && (await until(`document.querySelector('[data-set-row="lang"] [data-k~=st-k]')?.textContent === '언어'`)) === true;

ws.close(); stop(); await FK.close();
const pass = Object.values(r).filter(Boolean).length, all = Object.keys(r).length;
console.log(r);
if (pass !== all && srvLog) console.log('[srv]', srvLog.slice(-800));
console.log(`\n${pass}/${all} 통과`);
process.exit(pass === all ? 0 : 1);
