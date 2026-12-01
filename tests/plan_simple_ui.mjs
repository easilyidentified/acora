// 간단히 보기 화면 시험 (12-01 G6, Plan.jsx SimpleNode·눈 버튼, CDP · headless Edge). 진짜 claude 없음: 시험 서버 WORKFLOW_AGENT_MOCK=1 → 요약 = '[가짜] ' + 이름 앞 6자
//   실행: node tests/run.mjs plan_simple_ui   (SHOTS=폴더 → 화면 사진)
// G1 눈 → 같은 노드 수·같은 화살표, 글만 짧은 이름표 · 보기 전용(글 칸·전구 없음, ro) · 눈 켜짐
// G2 다시 눈 → 원래 노드(글 그대로)·같은 화살표 · G3 목록 보기로 넘기면 원래로 (눈은 캔버스 보기만)
// G4 만드는 중 = 눈 안 도는 고리 · 실패 = 한 줄 오류 · 원래 보기 그대로 (창 안 fetch 가짜)
import fs from 'node:fs';
import path from 'node:path';
import { reduceMotionOn } from './reduce-motion.mjs';

const BASE = process.env.BASE || `http://localhost:${process.env.TEST_PORT || 4315}`;
if (/:4200\b/.test(BASE)) throw new Error('실서버(4200)에는 실행하지 않음');
const SHOTS = process.env.SHOTS || '';
const pages = await (await fetch(`http://127.0.0.1:${process.env.CDP_PORT || process.env.TEST_CDP || 9338}/json`)).json();
const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let n = 0; const wait = new Map();
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } });
const call = (method, params = {}) => new Promise((r) => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (js) => { const r = await call('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) console.log('JS 오류', r.result.exceptionDetails.exception?.description); return r.result.result?.value; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (js, ms = 6000) => { for (let t = 0; t < ms; t += 200) { const v = await ev(js); if (v) return v; await sleep(200); } return ev(js); };
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return r.json().catch(() => ({})); };
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const fire = (name, detail) => ev(`window.dispatchEvent(new CustomEvent(${JSON.stringify(name)}, { detail: ${JSON.stringify(detail)} })), true`);
const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const s = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(SHOTS, name), Buffer.from(s.result.data, 'base64')); };
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)
const ME = '@나', r = {};
const cleanup = () => ev(`localStorage.removeItem('acora.planView'), true`);
process.on('unhandledRejection', async (e) => { console.log('중단', e?.stack || e); console.log(r); await cleanup(); process.exit(1); });

// 시작 → a → (b1|b2 병렬) → q 갈래 (맞음 → d, 아님 → a)
const S = (id, name, text) => ({ id, kind: 'step', name, items: [{ type: 'query', text }] });
const PLAN = { nodes: [{ id: 'st', kind: 'start' }, S('a', '자료 모으기', '이번 주 뉴스 모으기'), S('b1', '국내 기사 정리', '국내 기사'), S('b2', '해외 기사 정리', '해외 기사'),
  { id: 'q', kind: 'branch', name: '충분한가', items: [{ type: 'query', text: '자료가 충분한가' }] }, S('d', '보고서 쓰기', '보고서 한 장')],
  edges: [['st', 'out', 'a'], ['a', 'out', 'b1'], ['a', 'out', 'b2'], ['b1', 'out', 'q'], ['b2', 'out', 'q'], ['q', 'yes', 'd'], ['q', 'no', 'a']].map(([a, p, b]) => ({ from: [a, p], to: [b, 'in'] })) };

const conv = (await api('POST', '/api/convs', { as: ME })).conv;
await go(`${BASE}/?mode=agent`);
await ev(`localStorage.clear(); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`);
await go(`${BASE}/?mode=agent`);
await fire('mmp:open-conv', { id: conv.id });
const pane = `[data-pane="conv:${conv.id}"]`, ed = `${pane} [data-plan-editor]`, EYE = `${ed} [data-plan-simple]`;
await until(`document.querySelector('${pane}')?.style.display === 'flex'`); await sleep(500);
await ev(`(() => { const d = { title: 't', plan: ${JSON.stringify(PLAN)}, handled: false }; document.querySelector('${pane} [data-mode-toggle]').dispatchEvent(new CustomEvent('acora-wf-import', { bubbles: true, detail: d })); return d.handled; })()`);
await until(`document.querySelectorAll('${ed} [data-plan-node]').length === 5`); await sleep(700);
const edgeIds = () => ev(`[...document.querySelectorAll('${ed} .react-flow__edge')].map((e) => (e.getAttribute('data-testid') || '').replace('rf__edge-', '')).sort().join(',')`);
const texts = () => ev(`[...document.querySelectorAll('${ed} [data-plan-node] [data-plan-text]')].map((e) => e.value).join('|')`);
const e0 = await edgeIds(), t0 = await texts();

// G1 눈 → 같은 그래프, 글만 짧게, 보기 전용
const eye0 = await ev(`(() => { const b = document.querySelector('${EYE}'); return b && { tip: b.title, pressed: b.getAttribute('aria-pressed'), txt: b.textContent.trim() }; })()`);
await click(EYE);
const g1 = await until(`(() => { const ns = [...document.querySelectorAll('${ed} [data-plan-simple-node]')]; if (ns.length !== 5) return false;
  return { labels: Object.fromEntries(ns.map((x) => [x.dataset.planNode, x.querySelector('[data-plan-simple-label]').textContent])), all: document.querySelectorAll('${ed} [data-plan-node]').length,
    fields: document.querySelectorAll('${ed} [data-plan-text], ${ed} [data-plan-name]').length, ro: document.querySelector('${ed}').classList.contains('ro'), keys: !!document.querySelector('${ed} [data-plan-keys]'),
    pressed: document.querySelector('${EYE}').getAttribute('aria-pressed'), tip: document.querySelector('${ed} [data-plan-simple-node="a"]')?.title || document.querySelector('${ed} [data-plan-node="a"]').title }; })()`, 8000);
const e1 = await edgeIds();
r.G1_눈_같은그래프_짧은글_보기전용 = !!g1 && g1.all === 5 && g1.labels.a === '[가짜] 자료 모으기' && g1.labels.b1 === '[가짜] 국내 기사' && g1.labels.q === '[가짜] 충분한가' && g1.fields === 0 && g1.ro && !g1.keys && g1.pressed === 'true' && e1 === e0 && e0.split(',').length === 7
  && eye0?.tip === '간단히 보기' && eye0.pressed === 'false' && eye0.txt === '';
if (!r.G1_눈_같은그래프_짧은글_보기전용) console.log({ eye0, g1, e0, e1 });
await shot('plan_simple_on.png');

// G2 다시 눈 → 원래
await click(EYE);
const g2 = await until(`document.querySelectorAll('${ed} [data-plan-simple-node]').length === 0 && document.querySelectorAll('${ed} [data-plan-node] [data-plan-text]').length === 5 && !document.querySelector('${ed}').classList.contains('ro')`);
r.G2_다시_눈_원래 = !!g2 && (await texts()) === t0 && (await edgeIds()) === e0 && (await ev(`document.querySelector('${EYE}').getAttribute('aria-pressed')`)) === 'false';
if (!r.G2_다시_눈_원래) console.log({ g2, t: await texts(), t0 });

// G3 간단히 보기 중 목록 보기로 → 원래로, 목록 보기엔 눈 없음 → 캔버스로 돌아와도 원래 보기
await click(EYE); await until(`document.querySelectorAll('${ed} [data-plan-simple-node]').length === 5`);
await click(`${ed} [data-plan-view="list"]`);
const g3a = await until(`!!document.querySelector('${ed} [data-plan-list]') && !document.querySelector('${ed} [data-plan-simple]')`);
await click(`${ed} [data-plan-view="canvas"]`);
const g3b = await until(`document.querySelectorAll('${ed} [data-plan-node] [data-plan-text]').length === 5 && document.querySelectorAll('${ed} [data-plan-simple-node]').length === 0`);
r.G3_목록보기_넘기면_원래 = !!g3a && !!g3b;
if (!r.G3_목록보기_넘기면_원래) console.log({ g3a, g3b });

// G4 만드는 중 도는 고리 → 실패 한 줄 · 원래 보기 그대로 (글을 바꿔 새 판 = 서버 저장 없음 · 창 안 fetch를 느린 502로)
await ev(`(() => { const f = window.fetch; window.__f = f; window.fetch = (u, o) => String(u).includes('/api/plan/simplify')
  ? new Promise((ok) => setTimeout(() => ok(new Response(JSON.stringify({ ok: false, error: 'SIMPLIFY_FAILED', reason: 'AI가 요약하지 못했어요. 잠시 뒤 다시 눌러 주세요.' }), { status: 502, headers: { 'content-type': 'application/json' } })), 1200)) : f(u, o); return true; })()`);
await click(EYE);
const spin = await until(`!!document.querySelector('${EYE} .st-working')`, 1000);
const g4 = await until(`(() => { const e = document.querySelector('${ed} [data-plan-simple-err]'); return e && !document.querySelector('${EYE} .st-working') && { text: e.textContent, h: e.getBoundingClientRect().height,
  normal: document.querySelectorAll('${ed} [data-plan-node] [data-plan-text]').length, simple: document.querySelectorAll('${ed} [data-plan-simple-node]').length, pressed: document.querySelector('${EYE}').getAttribute('aria-pressed') }; })()`, 5000);
r.G4_도는고리_실패_한줄_원래보기 = !!spin && !!g4 && g4.text === 'AI가 요약하지 못했어요. 잠시 뒤 다시 눌러 주세요.' && g4.h < 40 && g4.normal === 5 && g4.simple === 0 && g4.pressed === 'false';
if (!r.G4_도는고리_실패_한줄_원래보기) console.log({ spin, g4 });
await shot('plan_simple_err.png');
await ev(`window.fetch = window.__f, true`);

await cleanup();
ws.close();
const keys = Object.keys(r), ok = keys.filter((k) => r[k]);
for (const k of keys) console.log(`${r[k] ? 'PASS' : 'FAIL'} ${k}`);
console.log(`\n${ok.length}/${keys.length} 통과`);
process.exit(ok.length === keys.length ? 0 : 1);
