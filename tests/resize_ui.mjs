// 패널 폭 끌기 화면 시험 (v10 B, ResizeEdge.jsx · CDP headless Edge · run.mjs 화면 서버)
// R1 채팅 옆 패널 (오른쪽 상자 RightBox, K1): 기본 = clamp(380, 대화 칸 46%, 620) · 손잡이 끌면 넓어짐(--pw가 그 탭 [data-pane]에) · 최소 380 · 최대 = 대화 칸 480 이상 남음 · 다시 열어도 그 폭(localStorage acora.panelW) · 두 번 누르면 기본
// R2 왼쪽 메뉴: 끌면 --side-w가 .app-agent에 (맨 위 줄도 같은 값) · 최소 256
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
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
const ME = '@나';
const AG = (await api('POST', '/api/agents', { as: ME, name: '폭' + Date.now().toString(36).slice(-4), role: '' })).agent;
const conv = (await api('POST', '/api/convs', { as: ME, projectId: AG.id })).conv;
const open = () => ev(`window.dispatchEvent(new CustomEvent('mmp:open-conv', { detail: { id: ${JSON.stringify(conv.id)} } })); true`);
const pane = `[data-pane="conv:${conv.id}"]`, panel = `${pane} [data-side-panel]`, btn = `${pane} [data-side-toggle]`;
const W = (sel) => ev(`Math.round(document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect().width || 0)`);
const mouse = (type, x, y, clickCount = 1) => call('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount });
const drag = async (sel, dx) => {
  const c = await ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await mouse('mousePressed', c[0], c[1]); for (let i = 1; i <= 5; i++) await mouse('mouseMoved', c[0] + (dx * i) / 5, c[1]); await mouse('mouseReleased', c[0] + dx, c[1]); await sleep(150);
};
await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.removeItem('acora.panelW'); localStorage.setItem('acora.chatSidePanel', '1'); localStorage.setItem('acora.test', '1'); true`);
await go(`${BASE}/?mode=agent`); await open();
const shown = `!!document.querySelector('${panel}') && !document.querySelector('${panel}').closest('[inert]')`;
if (!(await until(shown))) { await click(btn); await until(shown); }
const h = `${panel} > [data-resize="csp"]`;
const def = await until(`(() => { const w = document.querySelector('${pane}').getBoundingClientRect().width; return Math.round(Math.min(620, Math.max(380, w * 0.46))); })()`);
r.R1_기본_46 = Math.abs((await W(panel)) - def) <= 2;
await drag(h, -100);
r.R1_넓어짐 = Math.abs((await W(panel)) - (def + 100)) <= 4 && await ev(`document.querySelector('${pane}').style.getPropertyValue('--pw') !== ''`);
r.R1_저장 = await ev(`JSON.parse(localStorage.getItem('acora.panelW') || '{}').csp >= ${def + 96}`);
await drag(h, 900);
r.R1_최소380 = Math.abs((await W(panel)) - 380) <= 2;
await drag(h, -3000);
r.R1_최대_대화480 = (await W(`${pane} [data-k~=aw-chat]`)) >= 478 && (await W(panel)) > 600;
await drag(h, 300);
const kept = await W(panel);
await go(`${BASE}/?mode=agent`); await open(); await until(shown);
r.R1_다시열어도 = Math.abs((await W(panel)) - kept) <= 4;
const c = await ev(`(() => { const r = document.querySelector(${JSON.stringify(h)}).getBoundingClientRect(); return [r.left + 3, r.top + 200]; })()`);
await mouse('mousePressed', c[0], c[1], 1); await mouse('mouseReleased', c[0], c[1], 1); await mouse('mousePressed', c[0], c[1], 2); await mouse('mouseReleased', c[0], c[1], 2); await sleep(150);
r.R1_두번누르면기본 = Math.abs((await W(panel)) - def) <= 2 && await ev(`JSON.parse(localStorage.getItem('acora.panelW') || '{}').csp === undefined`);

const sh = `[data-side-menu] > [data-resize="side"]`;
const sw0 = await W('[data-side-menu]');
await drag(sh, 100);
r.R2_메뉴넓어짐 = Math.abs((await W('[data-side-menu]')) - (sw0 + 100)) <= 4 && await ev(`document.querySelector('[data-k~=app-agent]').style.getPropertyValue('--side-w') !== ''`);
await drag(sh, -500);
r.R2_최소 = Math.abs((await W('[data-side-menu]')) - sw0) <= 2;

const bad = Object.entries(r).filter(([, v]) => v !== true);
console.log(r);
console.log(bad.length ? `실패 ${bad.length}: ${bad.map(([k]) => k).join(', ')}` : '모두 통과');
console.log(`${Object.keys(r).length - bad.length}/${Object.keys(r).length} ${bad.length ? 'FAIL' : 'PASS'}`); // run.mjs가 세는 줄
ws.close();
