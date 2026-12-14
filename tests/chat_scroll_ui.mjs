// 대화 스크롤 따라가기 시험 (v4 R1, CDP · headless Edge). 진짜 claude 없음: 글·흘려보내는 답은 시험 고리(acora:test-msg · acora:test-live)로 넣음
// 실서버(4200)에 쓰지 말 것. tests/run.mjs가 띄운 시험 서버 + 시험 창에서 실행 (dist 서빙)
//   실행: node tests/run.mjs chat_scroll_ui
// 항목 (src/slots/useStickToBottom.js, 대화 탭·PanelChat·옆 패널이 같이 씀):
//   S1 처음 = 맨 아래 · S2 맨 아래면 흘려보내는 답을 따라감 · S3 위로 올리면 흘려보내도 안 끌려감 · S4 맨 아래로 내리면 다시 따라감 · S5 내가 보내면 맨 아래로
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
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return r.json().catch(() => ({})); };
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const fire = (name, detail) => ev(`window.dispatchEvent(new CustomEvent(${JSON.stringify(name)}, { detail: ${JSON.stringify(detail)} })), true`);
await call('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)
const ME = '@나', r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });

const conv = (await api('POST', '/api/convs', { as: ME })).conv;
await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`);
await go(`${BASE}/?mode=agent`);
await fire('mmp:open-conv', { id: conv.id });
const pane = `[data-pane="conv:${conv.id}"]`, SC = `document.querySelector('${pane} [data-k~=aw-msgs-scroll]')`;
await until(`document.querySelector('${pane}')?.style.display === 'flex'`); await sleep(500);
const gap = () => ev(`(() => { const s = ${SC}; return Math.round(s.scrollHeight - s.scrollTop - s.clientHeight); })()`);
const top = () => ev(`Math.round(${SC}.scrollTop)`);
const lines = (k, from = 0) => Array.from({ length: k }, (_, i) => `- 흘려보내는 줄 ${from + i + 1}`).join('\n');
const live = (d) => fire('acora:test-live', { convId: conv.id, ...d });

// 글 20개 (넘치게)
for (let i = 0; i < 20; i++) await fire('acora:test-msg', { convId: conv.id, msg: { id: `S${i}`, authorType: i % 2 ? 'agent' : 'human', author: i % 2 ? 'AI' : ME, text: `글 ${i}\n\n${'내용 줄입니다. '.repeat(20)}` } });
await until(`!!document.querySelector('${pane} [data-msg="S19"]')`); await sleep(300);
const g1 = await gap(), over = await ev(`${SC}.scrollHeight > ${SC}.clientHeight * 2`);
r.S1_처음_맨아래 = over && g1 <= 2;
if (!r.S1_처음_맨아래) console.log({ g1, over });

// S2 맨 아래: 흘려보내는 답이 자라면 따라감
await live({ working: true, steps: [], partial: lines(5) });
await until(`(document.querySelector('${pane} [data-partial]')?.textContent || '').includes('줄 5')`);
await live({ partial: lines(30) }); await until(`(document.querySelector('${pane} [data-partial]')?.textContent || '').includes('줄 30')`); await sleep(200);
const g2 = await gap();
r.S2_맨아래면_따라감 = g2 <= 2;
if (!r.S2_맨아래면_따라감) console.log({ g2 });

// S3 위로 올리면: 답이 더 와도 그 자리 그대로 (끌려 내려가지 않음)
await ev(`${SC}.scrollTop = 200; true`); await sleep(300);
const t3a = await top();
for (const k of [45, 60, 80]) { await live({ partial: lines(k) }); await until(`(document.querySelector('${pane} [data-partial]')?.textContent || '').includes('줄 ${k}')`); await sleep(150); }
const t3b = await top(), g3 = await gap();
await shot('scroll_1_up.png');
r.S3_위로_올리면_안끌려감 = t3a === 200 && Math.abs(t3b - 200) <= 2 && g3 > 500;
if (!r.S3_위로_올리면_안끌려감) console.log({ t3a, t3b, g3 });
// S6a (v9 N) 위로 올린 채 답하는 중 = 맨 아래로 단추가 점 3개
r.S6a_위면_단추_답중점 = !!(await until(`document.querySelector('${pane} [data-jump-bottom]')?.dataset.working === '1' && !!document.querySelector('${pane} [data-jump-bottom]').querySelector('[data-jump-dots]')`, 3000));
// S6d (12-13 T0) Tailwind 부품이 토큰을 읽음: 단추 바탕 = --a-box · 둥근 모양 · 그림자 있음
r.S6d_단추_토큰 = await ev(`(() => { const b = document.querySelector('${pane} [data-jump-bottom]'), p = document.createElement('div'); p.style.background = 'var(--a-box)'; document.body.append(p); const want = getComputedStyle(p).backgroundColor; p.remove(); const s = getComputedStyle(b); return s.backgroundColor === want && parseFloat(s.borderTopLeftRadius) >= 16 && s.boxShadow !== 'none'; })()`);

// S4 맨 아래로 내리면 다시 따라감
await ev(`(() => { const s = ${SC}; s.scrollTop = s.scrollHeight; })(), true`); await sleep(300);
await live({ partial: lines(110) }); await until(`(document.querySelector('${pane} [data-partial]')?.textContent || '').includes('줄 110')`); await sleep(200);
const g4 = await gap();
r.S4_맨아래로_다시_따라감 = g4 <= 2;
if (!r.S4_맨아래로_다시_따라감) console.log({ g4 });
r.S6b_맨아래면_단추없음 = !!(await until(`!document.querySelector('${pane} [data-jump-bottom]')`, 3000));
await live({ working: false });

// S6c (v9 N) 답이 끝난 뒤 위로 = ↓ 단추 · 누르면 맨 아래 · 단추 사라짐
await ev(`${SC}.scrollTop = 0; true`); await sleep(300);
const j6 = await until(`document.querySelector('${pane} [data-jump-bottom]')?.dataset.working === '0' && !!document.querySelector('${pane} [data-jump-bottom]').querySelector('svg')`, 3000);
await ev(`document.querySelector('${pane} [data-jump-bottom]').click(), true`); await sleep(300);
const g6 = await gap(), j6b = await until(`!document.querySelector('${pane} [data-jump-bottom]')`, 2000);
r.S6c_단추누르면_맨아래 = !!j6 && g6 <= 2 && !!j6b;
if (!r.S6c_단추누르면_맨아래) console.log({ j6, g6, j6b });

// S5 위로 올린 채 내가 보내면 맨 아래로 (보낸 글이 보임)
await ev(`${SC}.scrollTop = 0; true`); await sleep(300);
const t5a = await top();
await ev(`document.querySelector('${pane} [data-composer] .cm-content').focus(), true`);
await call('Input.insertText', { text: '스크롤 시험 보냄' });
await ev(`document.querySelector('${pane} [data-k~=aw-send]').click(), true`);
const sent = await until(`[...document.querySelectorAll('${pane} [data-k~=aw-msg][data-k~=me]')].some((m) => m.textContent.includes('스크롤 시험 보냄'))`);
await sleep(400);
const g5 = await gap();
r.S5_보내면_맨아래 = t5a === 0 && !!sent && g5 <= 2;
if (!r.S5_보내면_맨아래) console.log({ t5a, sent, g5 });

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
