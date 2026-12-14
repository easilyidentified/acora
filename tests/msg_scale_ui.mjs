// 대화 글 크기(테마 --msg-scale = .aw-msgs zoom) 안에서 뜨는 화면 단위 창 (v14 2절, docs/specs/next-build-v14.md). CDP · headless Edge, 진짜 claude 없음
//   실행: node tests/run.mjs msg_scale_ui
// Z1 사진 크게 보기(.gu-zoom) · Z2 인용 보기(.part-view): 글자 크기 1.3배에서도 겹침창 = 화면 그대로 (1배일 때와 같은 자리·크기), 안의 내용이 화면 안
import fs from 'node:fs';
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
const until = async (js, ms = 8000) => { for (let t = 0; t < ms; t += 200) { const v = await ev(js); if (v) return v; await sleep(200); } return ev(js); };
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return r.json().catch(() => ({})); };
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const fire = (name, detail) => ev(`window.dispatchEvent(new CustomEvent(${JSON.stringify(name)}, { detail: ${JSON.stringify(detail)} })), true`);
const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const r = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${SHOTS}/${name}`, Buffer.from(r.result.data, 'base64')); };
const W = 1400, H = 950;
await call('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call);
const ME = '@나', r = {};

const conv = (await api('POST', '/api/convs', { as: ME })).conv;
await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`);
await go(`${BASE}/?mode=agent`);
await fire('mmp:open-conv', { id: conv.id });
const pane = `[data-pane="conv:${conv.id}"]`;
await until(`document.querySelector('${pane}')?.style.display === 'flex'`); await sleep(500);
await fire('acora:test-msg', { convId: conv.id, msg: { id: 'IMG', authorType: 'agent', author: 'AI', text: '사진: ![김](media:mzoomscale1)' } }); // 이 시험만 쓰는 번호 (없는 사진 = 출처 줄 없음): 다른 화면 시험(genui_ui)이 같은 서버에 넣은 사진을 쓰면 출처 줄이 늦게 붙어 잰 자리가 달라짐
await fire('acora:test-msg', { convId: conv.id, msg: { id: 'QT', authorType: 'human', author: ME, text: '이거 봐 줘', parts: [{ type: 'quote', text: Array.from({ length: 80 }, (_, i) => `${i + 1}. 오늘 부산은 맑고 낮 최고 18도`).join('\n'), source: '날씨봇' }] } });
await until(`!!document.querySelector('${pane} [data-msg="IMG"] img') && !!document.querySelector('${pane} [data-msg="QT"] [data-part="quote"]')`);

// 겹침창 상자(화면 좌표)와 안 내용 상자. 열기 = 누름, 닫기 = Esc
const box = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const b = e.getBoundingClientRect(); return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }; })()`;
const probe = async (open, dlg, inner) => {
  await ev(`(() => { const e = document.querySelector(${JSON.stringify(open)}); e.scrollIntoView({ block: 'center' }); e.click(); return true; })()`);
  const d = await until(box(dlg), 3000); // 창은 body에 (대화 밖)
  await until(`(() => { const e = document.querySelector(${JSON.stringify(`${dlg} ${inner}`)}); return !!e && (e.tagName !== 'IMG' || e.complete); })()`, 3000); // 사진은 다 읽은 뒤(없는 사진 = 깨진 그림 상자) 잼: 읽기 전 0x0 / 뒤 아이콘 크기 섞임 (12-13 Z1)
  const i = await ev(box(`${dlg} ${inner}`));
  await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); true`); await sleep(300);
  return { d, i };
};
const cases = { Z1_사진_크게: [`${pane} [data-msg="IMG"] img`, '[data-img-zoom]', 'img'], Z2_인용_보기: [`${pane} [data-msg="QT"] [data-part="quote"]`, '[data-part-view]', '[data-k~=part-view-b]'] };
const scale = (s) => ev(`document.documentElement.style.setProperty('--msg-scale', '${s}'), true`);
for (const [k, c] of Object.entries(cases)) {
  await scale(1); const a = await probe(...c);
  await scale(1.3); const b = await probe(...c);
  if (k === 'Z2_인용_보기') { await ev(`document.querySelector(${JSON.stringify(c[0])}).click(), true`); await sleep(300); await shot('msg_scale_quote.png'); await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); true`); await sleep(300); }
  await scale(1);
  const same = (p, q) => p && q && Math.abs(p.x - q.x) <= 2 && Math.abs(p.y - q.y) <= 2 && Math.abs(p.w - q.w) <= 2 && Math.abs(p.h - q.h) <= 2;
  const inside = (x) => x && x.x >= 0 && x.y >= 0 && x.x + x.w <= W && x.y + x.h <= H;
  r[k] = same(a.d, b.d) && same(a.i, b.i) && inside(b.d) && inside(b.i);
  if (!r[k]) console.log(k, JSON.stringify({ a, b }));
}

ws.close();
const keys = Object.keys(r), ok = keys.filter((k) => r[k]);
for (const k of keys) console.log(`${r[k] ? 'PASS' : 'FAIL'} ${k}`);
console.log(`\n${ok.length}/${keys.length} 통과`);
process.exit(ok.length === keys.length ? 0 : 1);
