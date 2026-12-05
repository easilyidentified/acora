// 뒤에서 도는 작업 화면 (v14 1절, docs/specs/next-build-v14.md). CDP · headless Edge, 진짜 claude 없음: 실시간 값 = 시험 고리 'acora:test-live' {bg, turn} · 하위 agent = POST …/agents/_test
//   실행: node tests/run.mjs bg_tasks_ui
// B1 턴 없음 + bg = '백그라운드 작업 n개' 칩 · 진행 줄·멈춤 버튼 없음 (Claude Esc = 턴만)
// B2 칩 누름 → 줄마다 이름(없으면 종류) + 멈춤 → 대화 멈춤 길 POST /api/convs/:id/stop {task}
// B3 턴이 돌면 진행 줄·멈춤 버튼 + 칩 같이
// B4 옆 Sub Agent 패널: 도는 하위 agent 머리 줄 멈춤 → 같은 길 {task: agent id}
import { reduceMotionOn } from './reduce-motion.mjs';

const BASE = process.env.BASE || `http://localhost:${process.env.TEST_PORT || 4315}`;
if (/:4200\b/.test(BASE)) throw new Error('실서버(4200)에는 실행하지 않음');
const pages = await (await fetch(`http://127.0.0.1:${process.env.CDP_PORT || process.env.TEST_CDP || 9338}/json`)).json();
const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let n = 0; const wait = new Map();
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } });
const call = (method, params = {}) => new Promise((r) => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (js) => { const r = await call('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) console.log('JS 오류', r.result.exceptionDetails.exception?.description); return r.result.result?.value; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (js, ms = 8000) => { for (let t = 0; t < ms; t += 200) { const v = await ev(js); if (v) return v; await sleep(200); } return ev(js); };
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return r.json().catch(() => ({})); };
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const fire = (name, detail) => ev(`window.dispatchEvent(new CustomEvent(${JSON.stringify(name)}, { detail: ${JSON.stringify(detail)} })), true`);
const shot = async (name) => { const d = process.env.SHOTS; if (!d) return; (await import('node:fs')).mkdirSync(d, { recursive: true }); const r = await call('Page.captureScreenshot', { format: 'png' }); (await import('node:fs')).writeFileSync(d + '/' + name, Buffer.from(r.result.data, 'base64')); };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
await call('Emulation.setDeviceMetricsOverride', { width: 1400, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call);
const ME = '@나', r = {};

const conv = (await api('POST', '/api/convs', { as: ME })).conv;
await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.removeItem('acora.chatSidePanel'); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`);
await go(`${BASE}/?mode=agent`);
await fire('mmp:open-conv', { id: conv.id });
const pane = `[data-pane="conv:${conv.id}"]`;
await until(`document.querySelector('${pane}')?.style.display === 'flex'`); await sleep(500);
// 멈춤 요청 기록 (화면이 보낸 길·몸통)
await ev(`(() => { window.__stops = []; const f = window.fetch; window.fetch = (u, o) => { if (/\\/stop$/.test(String(u))) window.__stops.push({ u: String(u), b: JSON.parse(o?.body || '{}') }); return f(u, o); }; return true; })()`);
const stops = () => ev('window.__stops');

// B1 턴 없음 + 뒤 작업 2개
const BG = [{ id: 'w1', type: 'local_workflow', description: '글 191개 쓰기' }, { id: 'b1', type: 'local_bash', description: '' }];
await fire('acora:test-live', { convId: conv.id, working: true, steps: [], bg: BG, turn: '' });
const b1 = await until(`(() => { const c = document.querySelector('${pane} [data-bg-chip]'); return c && { t: c.textContent, live: !!document.querySelector('${pane} [data-live]'), stop: !!document.querySelector('${pane} [data-stop]') }; })()`);
r.B1_칩_멈춤버튼없음 = b1?.t === '백그라운드 작업 2개' && !b1.live && !b1.stop;
if (!r.B1_칩_멈춤버튼없음) console.log('B1', b1);

// B2 목록 → 하나 멈춤
await click(`${pane} [data-bg-chip]`);
const b2 = await until(`(() => { const l = document.querySelectorAll('${pane} [data-bg-list] [data-bg-task]'); return l.length === 2 && [...l].map((x) => x.querySelector('span').textContent); })()`);
await shot('bg_tasks_list.png');
await click(`${pane} [data-bg-stop="w1"]`);
const s2 = await until(`window.__stops.length === 1 && window.__stops`);
r.B2_목록_하나멈춤 = JSON.stringify(b2) === JSON.stringify(['글 191개 쓰기', '명령']) && s2?.[0]?.u.endsWith(`/api/convs/${conv.id}/stop`) && s2[0].b.task === 'w1' && s2[0].b.as === ME;
if (!r.B2_목록_하나멈춤) console.log('B2', b2, s2);

// B3 턴이 돌면 진행 줄·멈춤 버튼 + 칩
await fire('acora:test-live', { convId: conv.id, working: true, doing: '찾는 중', bg: BG, turn: 'T1' });
r.B3_턴_진행줄_멈춤버튼 = !!(await until(`!!document.querySelector('${pane} [data-live]') && !!document.querySelector('${pane} [data-stop]') && !!document.querySelector('${pane} [data-bg-chip]')`));
await fire('acora:test-live', { convId: conv.id, working: false, bg: [], turn: '' });
r.B3_끝_칩없음 = !!(await until(`!document.querySelector('${pane} [data-bg-chip]') && !document.querySelector('${pane} [data-live]')`));

// B4 옆 패널 도는 하위 agent 멈춤
await api('POST', `/api/convs/${conv.id}/agents/_test`, { as: ME, events: [['agent_start', { id: 't1', toolUseId: 'tu1', type: 'general-purpose', description: '경쟁사 조사', prompt: '조사해 줘', background: true }]] });
await click(`${pane} [data-side-toggle]`);
await until(`!!document.querySelector('${pane} [data-side-panel]')`);
await click(`${pane} [data-side-tab="agents"]`);
const b4 = await until(`!!document.querySelector('${pane} [data-side-panel] [data-agent-stop="t1"]')`);
await click(`${pane} [data-side-panel] [data-agent-stop="t1"]`);
await shot('bg_tasks_panel.png');
const s4 = await until(`window.__stops.length === 2 && window.__stops[1]`);
r.B4_패널_멈춤 = !!b4 && s4?.b?.task === 't1';
if (!r.B4_패널_멈춤) console.log('B4', b4, s4);
await api('POST', `/api/convs/${conv.id}/agents/_test`, { as: ME, events: [['agent_end', { id: 't1', status: 'done', summary: '' }]] });
r.B4_끝나면_멈춤없음 = !!(await until(`!document.querySelector('${pane} [data-side-panel] [data-agent-stop]')`));
await click(`${pane} [data-side-toggle]`);

ws.close();
const keys = Object.keys(r), ok = keys.filter((k) => r[k]);
for (const k of keys) console.log(`${r[k] ? 'PASS' : 'FAIL'} ${k}`);
console.log(`\n${ok.length}/${keys.length} 통과`);
process.exit(ok.length === keys.length ? 0 : 1);
