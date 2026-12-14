// 공용 마크다운 화면 시험 (v9 D1·I·C3): ~ 하나 = 글자 · ~~ = 취소선 · <u> = 밑줄 · 다른 HTML = 글자 · 코드 상자 복사 단추
// 실행: tests/run.mjs ui md_ui (서버 4315 + headless Edge 9338, 가짜 엔진)
import fs from 'node:fs';
import { reduceMotionOn } from './reduce-motion.mjs';
const BASE = process.env.BASE || `http://localhost:${process.env.TEST_PORT || 4315}`, SHOTS = process.env.SHOTS;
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
const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const r = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${SHOTS}/${name}`, Buffer.from(r.result.data, 'base64')); };
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)

const ME = '@나';
const AG = (await api('POST', '/api/agents', { as: ME, name: 'md' + Date.now().toString(36).slice(-4), role: '', visibility: 'public' })).agent;
const conv = (await api('POST', '/api/convs', { as: ME, projectId: AG.id })).conv;
const TEXT = ['소요 10~20분, 취소 ~~지움~~, 밑줄 <u>강조</u>, 굵게 **<u>둘</u>**, 태그 <b>그대로</b>', '', '```js', 'const a = 1;', 'console.log(a);', '```'].join('\n');
await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`);
await go(`${BASE}/?mode=agent`);
await ev(`window.dispatchEvent(new CustomEvent('mmp:open-conv', { detail: { id: ${JSON.stringify(conv.id)} } })); true`);
const pane = `[data-pane="conv:${conv.id}"]`;
await until(`document.querySelector('${pane}')?.style.display === 'flex'`);
await ev(`window.dispatchEvent(new CustomEvent('acora:test-msg', { detail: { convId: ${JSON.stringify(conv.id)}, msg: { id: 'MD1', authorType: 'agent', author: 'AI', text: ${JSON.stringify(TEXT)}, steps: [] } } })); true`);
const msg = `${pane} [data-msg="MD1"] [data-k~=cm-md]`;
r.글표시 = !!(await until(`!!document.querySelector('${msg}')`));
const md = await ev(`(() => { const m = document.querySelector('${msg}'); return { dels: [...m.querySelectorAll('del')].map((e) => e.textContent), us: [...m.querySelectorAll('u')].map((e) => e.textContent), strongU: !!m.querySelector('strong u'), text: m.textContent, b: !!m.querySelector('b') }; })()`);
r.물결하나_글자 = md.text.includes('10~20분') && !md.dels.includes('20분') && !md.dels.some((d) => d.includes('20'));
r.물결둘_취소선 = md.dels.length === 1 && md.dels[0] === '지움';
r.밑줄 = md.us.includes('강조') && md.strongU;
r.다른HTML_글자 = !md.b && md.text.includes('<b>그대로</b>');
// 코드 상자 복사: 단추 하나 · 누르면 코드 글 그대로 클립보드 (브라우저 클립보드를 가로채 확인)
await ev(`window.__clip = null; navigator.clipboard.writeText = async (t) => { window.__clip = t; }; true`);
r.복사단추 = await ev(`document.querySelectorAll('${msg} [data-code-block] [data-code-copy]').length === 1`);
await click(`${msg} [data-code-copy]`);
r.복사됨 = (await until(`window.__clip`, 3000)) === 'const a = 1;\nconsole.log(a);';
r.복사표시 = !!(await until(`document.querySelector('${msg} [data-code-copy]')?.getAttribute('aria-label') === '복사함'`, 2000));
await shot('md_1.png');

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
