// 갈래 화면 시험 (C4 Esc Esc 되돌리기 · C5 다음 말 추천). 진짜 엔진 없음 (화면 서버 = claude 없음 → 답 = 한 줄 오류 글, 갈래 모양은 같음)
// R1 빈 입력칸 Esc Esc → 대화 히스토리 목록 (내 말, 마지막 줄 골라 둠) · 입력칸에 초점 = 위 '대화 히스토리' 글자
// R1b (S3 주인 12-14) Enter·줄 누름 = 대화 안 그 자리로 (잘리지 않음) · 줄 오른쪽 [붙여넣기] = 입력칸에만
// R2 줄 오른쪽 [여기서부터 다시] → 그 말 앞까지만 보임 + 그 말이 입력칸에 → 보냄 → 새 갈래 ‹ 2/2 › → ‹ 누름 = 옛 말·옛 답 (1/2)
// R3 일하는 중 = Esc Esc 해도 목록 없음 (멈추지 않음)
// S1 추천: 빈 칸 흐린 글 + Tab 표시 · 치면 사라짐 · Tab = 그 글로 채움
// 실행: node tests/run.mjs branch_ui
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
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); const j = await r.json().catch(() => ({})); return { status: r.status, ...j }; };
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const fire = (name, detail) => ev(`window.dispatchEvent(new CustomEvent(${JSON.stringify(name)}, { detail: ${JSON.stringify(detail)} })), true`);
const key = (k, opt = {}) => call('Input.dispatchKeyEvent', { type: 'keyDown', key: k, ...(k.length === 1 ? { text: k } : {}), ...opt }).then(() => call('Input.dispatchKeyEvent', { type: 'keyUp', key: k }));
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
await call('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
await call('Emulation.setFocusEmulationEnabled', { enabled: true }); // 창에 초점이 없어도 focus·blur가 실제처럼 (R1 초점 = 위 글자)
await reduceMotionOn(call);
const ME = '@나', r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });
const Q = `as=${encodeURIComponent(ME)}`, view = async (id) => api('GET', `/api/convs/${id}/messages?${Q}`);

// 대화 하나: 내 말 둘 (답 = 엔진 없음 한 줄)
const conv = (await api('POST', '/api/convs', { as: ME })).conv;
for (const text of ['첫 말', '둘째 말']) {
  await api('POST', `/api/convs/${conv.id}/messages`, { as: ME, text });
  for (let i = 0; i < 40; i++) { const v = await view(conv.id); if (!v.working && v.messages.at(-1)?.authorType === 'agent') break; await sleep(200); }
}
const [h1, a1, h2, a2] = (await view(conv.id)).messages;
await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.removeItem('acora.app.last.${ME}'); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`);
await go(`${BASE}/?mode=agent`);
await fire('mmp:open-conv', { id: conv.id });
const pane = `[data-pane="conv:${conv.id}"]`, C = `${pane} [data-composer]`, T = `${C} .cm-content`;
await until(`document.querySelector('${pane}')?.style.display === 'flex' && document.querySelectorAll('${pane} [data-msg]').length === 4`);
const val = () => ev(`document.querySelector('${T}').closest('[data-lmd]').cmView.state.doc.toString()`);
const SHOWN = `[...document.querySelectorAll('${pane} [data-msgs] [data-msg]')].map((e) => e.dataset.msg).join()`, shown = () => ev(SHOWN);

// R1 Esc Esc → 목록 · 초점 = 위 글자
await ev(`document.querySelector('${T}').focus(), true`);
const label = await until(`!!document.querySelector('${C} [data-cmp-history]')`, 3000);
await key('Escape'); await key('Escape');
const list = await until(`(() => { const l = document.querySelector('${C} [data-cmp-hist-list]'); if (!l) return null; const it = [...l.querySelectorAll('[data-hist-item]')]; return { ids: it.map((e) => e.dataset.histItem).join(), sel: it.findIndex((e) => e.getAttribute('aria-selected') === 'true') }; })()`, 3000);
r.R1_EscEsc_목록 = !!label && list?.ids === [h1.id, h2.id].join() && list.sel === 1;
if (!r.R1_EscEsc_목록) console.log({ label, list, ids: [h1, a1, h2, a2].map((m) => m?.authorType), active: await ev(`document.activeElement?.className`) });

// R1b Enter = 그 자리로 (h2 테) · 다시 열고 첫 줄 [붙여넣기] = 입력칸에 그 말 (잘림 없음)
const all = [h1.id, a1.id, h2.id, a2.id].join();
await key('Enter');
const went = await until(`!document.querySelector('${C} [data-cmp-hist-list]') && !!document.querySelector('${pane} [data-msg="${h2.id}"][data-hit]') && ${SHOWN} === ${JSON.stringify(all)}`, 3000);
await ev(`document.querySelector('${T}').focus(), true`); await key('Escape'); await key('Escape');
await until(`!!document.querySelector('${C} [data-cmp-hist-list] [aria-selected="true"] [data-hist-paste]')`, 3000);
const two0 = await ev(`(() => { const s = document.querySelector('${C} [data-cmp-hist-list] [aria-selected="true"]'); return s.querySelectorAll('button').length; })()`);
await key('ArrowUp');
await until(`document.querySelector('${C} [data-cmp-hist-list] [aria-selected="true"]')?.dataset.histItem === '${h1.id}'`, 2000);
await click(`${C} [data-cmp-hist-list] [aria-selected="true"] [data-hist-paste]`);
const pasted = await until(`!document.querySelector('${C} [data-cmp-hist-list]') && ${SHOWN} === ${JSON.stringify(all)}`, 3000) && (await val());
r.R1b_누름_그자리_붙여넣기 = !!went && two0 === 2 && pasted === '첫 말';
if (!r.R1b_누름_그자리_붙여넣기) console.log({ went, two0, pasted, shown: await shown() });

// R2 [여기서부터 다시] → 그 앞까지 + 입력칸 → 보냄 → ‹ 2/2 › → ‹ = 옛 말·옛 답
await ev(`((w) => { w.dispatch({ changes: { from: 0, to: w.state.doc.length, insert: '' } }); w.focus(); return true; })(document.querySelector('${T}').closest('[data-lmd]').cmView)`);
await key('Escape'); await key('Escape');
await until(`!!document.querySelector('${C} [data-cmp-hist-list] [aria-selected="true"] [data-hist-rewind]')`, 3000);
await click(`${C} [data-cmp-hist-list] [aria-selected="true"] [data-hist-rewind]`);
const cut = await until(`${SHOWN} === ${JSON.stringify([h1.id, a1.id].join())} && !document.querySelector('${C} [data-cmp-hist-list]')`, 3000);
const filled = (await val()) === '둘째 말';
await ev(`((w) => { w.dispatch({ changes: { from: 0, to: w.state.doc.length, insert: '둘째 말 고침' }, selection: { anchor: 7 } }); w.focus(); return true; })(document.querySelector('${T}').closest('[data-lmd]').cmView)`); await key('Enter');
const two = await until(`(() => { const b = document.querySelector('${pane} [data-msg-branch]'); return b?.dataset.msgBranch === '2/2' && !document.querySelector('${pane} [data-msg="${h2.id}"]') && b; })() && true`, 6000);
const v2 = (await view(conv.id)).messages, h2b = v2[2];
await ev(`document.querySelector('${pane} [data-msg-branch] [data-branch-prev]').click(), true`);
const back = await until(`document.querySelector('${pane} [data-msg-branch]')?.dataset.msgBranch === '1/2' && !!document.querySelector('${pane} [data-msg="${h2.id}"]') && !!document.querySelector('${pane} [data-msg="${a2.id}"]') && !document.querySelector('${pane} [data-msg="${h2b.id}"]')`, 5000);
await ev(`document.querySelector('${pane} [data-msg-branch] [data-branch-next]').click(), true`);
const fwd = await until(`document.querySelector('${pane} [data-msg-branch]')?.dataset.msgBranch === '2/2' && !!document.querySelector('${pane} [data-msg="${h2b.id}"]')`, 5000);
r.R2_고름_보냄_갈래_넘기기 = !!cut && filled && !!two && h2b.text === '둘째 말 고침' && !!back && !!fwd;
if (!r.R2_고름_보냄_갈래_넘기기) console.log({ cut, filled, two, h2b, back, fwd, shown: await shown() });

// R3 일하는 중 = 목록 없음
await fire('acora:test-live', { convId: conv.id, working: true });
await ev(`document.querySelector('${T}').focus(), true`); await key('Escape'); await key('Escape'); await sleep(400);
const none = !(await ev(`!!document.querySelector('${C} [data-cmp-hist-list]')`)) && !(await ev(`!!document.querySelector('${C} [data-cmp-history]')`));
await fire('acora:test-live', { convId: conv.id, working: false });
r.R3_일하는중_목록없음 = none;

// S1 추천: 흐린 글 · 치면 사라짐 · Tab = 채움
await fire('acora:test-live', { convId: conv.id, suggest: '표로 정리해 줘' });
const ghost = await until(`document.querySelector('${C} [data-cmp-suggest]')?.textContent`, 3000);
await ev(`document.querySelector('${T}').focus(), true`); await call('Input.insertText', { text: '가' });
const hid = await until(`!document.querySelector('${C} [data-cmp-suggest]')`, 2000);
await key('Backspace'); await until(`!!document.querySelector('${C} [data-cmp-suggest]')`, 2000);
await key('Tab');
const tab = await until(`document.querySelector('${T}').closest('[data-lmd]').cmView.state.doc.toString() === '표로 정리해 줘' && !document.querySelector('${C} [data-cmp-suggest]')`, 2000);
r.S1_추천_흐린글_Tab = ghost === '표로 정리해 줘Tab' && !!hid && !!tab;
if (!r.S1_추천_흐린글_Tab) console.log({ ghost, hid, tab, v: await val() });

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
