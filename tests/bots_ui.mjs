// Bots 화면 시험 (11-25, 그록봇식 봇 목록·대화·상세). 진짜 claude 없음. 실행: node tests/run.mjs bots_ui
import fs from 'node:fs';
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
const fire = (name, detail) => ev(`window.dispatchEvent(new CustomEvent(${JSON.stringify(name)}, { detail: ${JSON.stringify(detail)} })), true`);
const r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
const ME = '@나';
await go(`${BASE}/?mode=agent`);
await ev(`localStorage.clear(); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`);
await go(`${BASE}/?mode=agent`);

// B1 사이드바 [Bots] → 3구역 화면 (목록 · 대화)
await until(`!!document.querySelector('[data-side-bots]')`);
await click('[data-side-bots]');
r.B1_화면열기 = !!(await until(`!!document.querySelector('[data-bots] .bots-side') && !!document.querySelector('[data-bot-new]')`));

// B2 새 봇: 이름·모양·색 → 만들기 → 목록 맨 위 + 그 봇 대화 열림 (입력칸 안내 = "<이름>에게 메시지")
const NAME = '리서치봇' + Date.now().toString(36).slice(-3);
await click('[data-bot-new]');
await until(`!!document.querySelector('[data-bot-dialog]')`);
await ev(`(() => { const i = document.querySelector('[data-bot-name]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ${JSON.stringify(NAME)}); i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
await click('[data-bot-shape="hex"]'); await click('[data-bot-color="teal"]');
await shot('bots_1_new.png');
await click('[data-bot-create]');
const made = await until(`(() => { const it = document.querySelector('[data-bot-item]'); const ta = document.querySelector('[data-bots] textarea'); return it && ta && it.textContent.includes(${JSON.stringify(NAME)}) && it.classList.contains('on') ? { ph: ta.placeholder, hex: !!it.querySelector('.bf-hex'), head: document.querySelector('[data-bot-head]')?.textContent } : null; })()`, 10000);
r.B2_새봇 = !!made && made.ph === `${NAME}에게 메시지` && made.hex && made.head.includes(NAME);
if (!r.B2_새봇) console.log({ made });

// B3 말 걸기 → 대화에 내 글 · 다른 봇 하나 더 만들고 Alt+↑/↓로 오가기 · 다시 오면 같은 대화
await ev(`(() => { const ta = document.querySelector('[data-bots] textarea'); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(ta, '안녕 봇'); ta.dispatchEvent(new Event('input', { bubbles: true })); ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return true; })()`);
const said = await until(`[...document.querySelectorAll('[data-bots] .aw-msgs *')].some((e) => e.textContent === '안녕 봇')`, 8000);
const NAME2 = '메일봇' + Date.now().toString(36).slice(-3);
await api('POST', '/api/agents', { as: ME, name: NAME2, role: '', visibility: 'private' });
await until(`[...document.querySelectorAll('[data-bot-item]')].some((e) => e.textContent.includes(${JSON.stringify(NAME2)}))`, 9000);
const key = (k, o = {}) => ev(`document.querySelector('[data-bots]').dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, bubbles: true, ...${JSON.stringify(o)} })), true`);
const onName = () => ev(`document.querySelector('[data-bot-head]')?.textContent || ''`);
const before = await onName();
await key('ArrowDown', { altKey: true }); await sleep(800);
const moved = await onName();
await key('ArrowUp', { altKey: true }); await sleep(800);
const back = await until(`[...document.querySelectorAll('[data-bots] .aw-msgs *')].some((e) => e.textContent === '안녕 봇')`, 6000);
r.B3_대화_오가기 = !!said && before !== moved && !!back;
if (!r.B3_대화_오가기) console.log({ said, before, moved, back });

// B4 이름 누르면 상세 (루틴·라이브러리) · Ctrl+B 목록 접기 (얼굴만)
await click('[data-bot-head] .bots-name');
const det = await until(`(() => { const d = document.querySelector('[data-bot-details]'); return d && d.textContent.includes('루틴') && d.textContent.includes('라이브러리') ? d.getBoundingClientRect().width : 0; })()`);
await shot('bots_2_details.png');
await key('b', { ctrlKey: true }); await sleep(400);
const side = await ev(`document.querySelector('[data-bots] .bots-side').getBoundingClientRect().width`);
const noSearch = await ev(`!document.querySelector('[data-bots] .bots-search')`);
await shot('bots_3_compact.png');
await key('b', { ctrlKey: true });
r.B4_상세_접기 = det > 200 && side < 80 && noSearch;
if (!r.B4_상세_접기) console.log({ det, side, noSearch });

// B5 앱 전환 메뉴: Bots 자리 (체크됨) · 옛 채팅 앱(acora.chat) 안 보임 · Agent 갔다가 메뉴로 다시 Bots
await click('[data-app-switch]');
const menu = await until(`(() => { const m = document.querySelector('[data-app-menu]'); return m && { on: m.querySelector('[data-app-item="bots"]')?.getAttribute('aria-checked') === 'true', old: !!m.querySelector('[data-app-item="acora.chat"]'), hello: !!m.querySelector('[data-app-item="acora.hello"]') }; })()`);
await click('[data-app-item="agent"]'); await sleep(300);
const inAgent = await ev(`!document.querySelector('[data-bots]')`);
await click('[data-app-switch]'); await click('[data-app-item="bots"]');
const backBots = await until(`!!document.querySelector('[data-bots] .bots-side')`);
r.B5_전환메뉴 = !!menu && menu.on && !menu.old && menu.hello && inAgent && !!backBots;
if (!r.B5_전환메뉴) console.log({ menu, inAgent, backBots });

// B6 Bots 대화에서 workflow(단계 계획): [단계] 편집기가 보임 · 보낸 계획이 단계 카드로 (코드 글이 아니라)
const pane6 = await until(`document.querySelector('[data-bots] textarea[id^="msg-"]')?.id || ''`);
const cid = pane6.slice(4);
await click(`[data-bots] [data-mode="plan"]`);
const edH = await until(`(() => { const e = document.querySelector('[data-bots] [data-plan-editor]'); return e ? e.getBoundingClientRect().height : 0; })()`);
await click(`[data-bots] [data-mode="text"]`);
const sent = await (await fetch(`${BASE}/api/convs/${cid}/plan`, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE }, body: JSON.stringify({ as: ME, plan: { nodes: [{ id: 's1', kind: 'step', items: [{ type: 'query', text: '봇 단계 시험' }] }], edges: [] } }) })).status;
const card = await until(`!!document.querySelector('[data-bots] [data-plan-step]')`);
const raw = await ev(`[...document.querySelectorAll('[data-bots] .aw-msg')].some((e) => e.textContent.includes('[계획 단계'))`);
await shot('bots_4_plan.png');
r.B6_봇_단계계획 = edH > 80 && sent < 300 && !!card && !raw;
if (!r.B6_봇_단계계획) console.log({ pane6, cid, edH, sent, card, raw });

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
