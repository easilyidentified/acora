// 탐색·입력칸 시험 (CDP, headless Edge): 마지막 탭 닫으면 빈 화면 · 입력칸 구성·높이(1~10줄) · 탭별 뒤로/앞으로 (Obsidian 방식)
// 실서버(4200)에 쓰지 말 것. tests/run.mjs가 띄운 시험 서버 + 시험 창에서 실행
//   실행: BASE=http://localhost:4315 CDP_PORT=9338 node tests/shell_nav_ui.mjs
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
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const type = (sel, text) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); const w = e.closest('[data-lmd]')?.cmView; if (w) { w.dispatch({ changes: { from: 0, to: w.state.doc.length, insert: ${JSON.stringify(text)} } }); return true; } const proto = e instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(e, ${JSON.stringify(text)}); e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const clickMod = (sel, mod = {}) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...${JSON.stringify(mod)} })); return true; })()`);
const tabs = () => ev(`[...document.querySelectorAll('[data-k~=aw-tab]')].map((t) => t.dataset.tab)`);
const onTab = () => ev(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab || ''`);
const navOff = (w) => ev(`document.querySelector('[data-nav="${w}"]').disabled`);
const fresh = async () => { await ev(`localStorage.removeItem('acora.tabs.v2'); true`); await go(`${BASE}/?mode=agent`); await until(`!!document.querySelector('[data-k~=aw-side] [data-k~=aw-newbtn]')`); };
const r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });

// 준비: 대화 3개 + agent 1개
const A = (await api('POST', '/api/convs', { as: '@나' })).conv.id, B = (await api('POST', '/api/convs', { as: '@나' })).conv.id, C = (await api('POST', '/api/convs', { as: '@나' })).conv.id;
const ag = (await api('POST', '/api/agents', { as: '@나', name: '이동시험', role: '', visibility: 'public' })).agent.id;
await go(`${BASE}/?mode=agent`);
await fresh();
await until(`!!document.querySelector('[data-conv="${C}"]') && !!document.querySelector('[data-project="${ag}"]')`);

// 1. 마지막 탭을 닫으면 빈 화면 (다른 프로젝트의 보이지 않는 탭으로 튀지 않음)
await click(`[data-conv="${A}"]`); await until(`!!document.querySelector('[data-k~=aw-tab][data-k~=on]')`);
await clickMod(`[data-project="${ag}"]`, { ctrlKey: true }); // 새 탭 = agent 페이지 (다른 묶음 → 탭 줄에는 이것만 보임)
await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'project:${ag}'`);
const seg = await ev(`document.querySelectorAll('[data-k~=aw-tab]').length`);
await click('[data-k~=aw-tab][data-k~=on] [data-k~=x]'); await sleep(400);
const e1 = await ev(`({ on: document.querySelectorAll('[data-k~=aw-tab][data-k~=on]').length, empty: document.querySelector('[data-k~=aw-main] > [data-start] h1')?.textContent || '' })`);
r.마지막탭_닫으면_빈화면 = seg === 1 && e1.on === 0 && e1.empty === '무엇을 맡길까요'; // 탭 없음 = 시작 화면 (S1)
if (!r.마지막탭_닫으면_빈화면) console.log({ seg, e1 });
// 탭 하나만 열고 닫아도 빈 화면
await fresh(); await click(`[data-conv="${A}"]`); await until(`!!document.querySelector('[data-k~=aw-tab][data-k~=on]')`); await click('[data-k~=aw-tab][data-k~=on] [data-k~=x]'); await sleep(400);
r.한개_닫으면_빈화면 = (await ev(`!document.querySelector('[data-k~=aw-tab]') && !!document.querySelector('[data-k~=aw-main] > [data-start]')`)) === true;

// 2. 입력칸: 라벨 줄 없음 · 자리 글 · 글/단계 전환이 아래 줄 왼쪽 · 높이 1줄 시작 → 10줄까지 → 안에서 스크롤
await fresh(); await click(`[data-conv="${A}"]`);
const pn = `[data-pane="conv:${A}"]`, ta = `${pn} [data-k~=aw-composer] [data-lmd]`; // 글 칸 = CodeMirror (C3): 높이·스크롤 = [data-lmd] 칸
await until(`!!document.querySelector('${ta}')`);
// 11-27 입력칸(Composer, 사용자 정정): 위 [입력칸][보내기] · 아래 줄 [+][workflow][음성] …… [Mode][모델]… — workflow 전환은 아래 줄 + 오른쪽
const comp = await ev(`(() => { const c = document.querySelector('${pn} [data-k~=aw-composer]'), t = c.querySelector('[data-lmd]'), w = document.querySelector('${pn} [data-composer]'), m = w.querySelector('[data-k~=cmp-bar] [data-mode-toggle]'), pl = w.querySelector('[data-cmp-plus]');
  return { label: !!c.querySelector('.aw-composer-l') || /에게$/.test(c.textContent), ph: t.querySelector('.cm-content').getAttribute('aria-placeholder'), inB: !!m && m.getBoundingClientRect().top >= t.getBoundingClientRect().bottom, left: m && pl ? pl.getBoundingClientRect().right <= m.getBoundingClientRect().left + 1 : false, barW: w.querySelector('[data-k~=cmp-bar]').getBoundingClientRect().width }; })()`);
const lines = (k) => Array.from({ length: k }, (_, i) => '줄' + (i + 1)).join('\n');
const metr = async (k) => { await type(ta, lines(k)); await sleep(150); return ev(`(() => { const t = document.querySelector('${ta}'), c = document.querySelector('${pn} [data-k~=aw-composer]'); return { h: t.clientHeight, sh: t.scrollHeight, top: c.getBoundingClientRect().top, lh: parseFloat(getComputedStyle(t).lineHeight) }; })()`); };
const m1 = await metr(1), m3 = await metr(3), m10 = await metr(10), m12 = await metr(12);
const near = (a, b) => Math.abs(a - b) <= 2;
r.입력칸_구성 = !comp.label && comp.ph === '무엇이든 맡기세요' && comp.inB && comp.left;
if (!r.입력칸_구성) console.log({ comp });
r.입력칸_높이 = near(m1.h, m1.lh) && m3.h > m1.h && near(m3.h, m3.lh * 3) && near(m10.h, m10.lh * 10) && near(m12.h, m10.h) && m12.sh > m12.h && m3.top < m1.top && m10.top < m3.top;
if (!r.입력칸_높이) console.log({ m1, m3, m10, m12 });
await type(ta, '');
// workflow 모드에서도 전환 버튼이 같은 자리(아래 줄)에 키보드로
await click(`${pn} [data-mode="plan"]`); await until(`!!document.querySelector('${pn} [data-plan-editor]')`);
const pm = await ev(`(() => { const w = document.querySelector('${pn} [data-composer]'), m = w.querySelector('[data-k~=cmp-bar] [data-mode-toggle]'); return { ok: !!m && m.dataset.mode === 'text' && m.getAttribute('aria-pressed') === 'true', barW: w.querySelector('[data-k~=cmp-bar]').getBoundingClientRect().width, boxW: w.querySelector('[data-k~=cmp-box]').getBoundingClientRect().width }; })()`);
r.단계모드_전환_아래줄 = pm.ok && Math.abs(pm.barW - comp.barW) <= 2; // 아래 줄 넓이 = 두 모드 같음 (12-02 T1: workflow 상자만 넓어짐)
if (!r.단계모드_전환_아래줄) console.log({ pm, barW: comp.barW });
await click(`${pn} [data-mode="text"]`);

// 3. 탭별 뒤로/앞으로: 목록에서 열면 지금 탭 내용이 바뀌고 그 탭 기록에 쌓임. Ctrl+클릭만 새 탭
await fresh(); await click(`[data-conv="${A}"]`); await until(`!!document.querySelector('[data-k~=aw-tab][data-k~=on]')`);
const n0 = [await navOff('back'), await navOff('fwd')];
await click(`[data-conv="${B}"]`); await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'conv:${B}'`);
const t1 = await tabs(), n1 = [await navOff('back'), await navOff('fwd')];
await click('[data-nav="back"]'); await sleep(300);
const t2 = await tabs(), on2 = await onTab(), n2 = [await navOff('back'), await navOff('fwd')];
await click('[data-nav="fwd"]'); await sleep(300);
const on3 = await onTab();
r.탭_내용_바뀜 = n0[0] && n0[1] && t1.length === 1 && t1[0] === `conv:${B}` && !n1[0] && n1[1];
r.뒤로_앞으로 = t2.length === 1 && on2 === `conv:${A}` && n2[0] === true && n2[1] === false && on3 === `conv:${B}`;
if (!r.탭_내용_바뀜 || !r.뒤로_앞으로) console.log({ n0, t1, n1, t2, on2, n2, on3 });
// Ctrl+클릭 = 새 탭 (그 탭 기록은 비어 있음) · 다른 탭 기록은 그대로 · 이미 열린 것은 그 탭으로
await clickMod(`[data-conv="${C}"]`, { ctrlKey: true }); await until(`document.querySelectorAll('[data-k~=aw-tab]').length === 2`);
const t4 = await tabs(), n4 = [await navOff('back'), await navOff('fwd')];
await click(`[data-tab="conv:${B}"]`); await sleep(200);
const n5 = [await navOff('back'), await navOff('fwd')]; // B 탭은 A에서 왔음 → 뒤로 가능 (C 탭으로 가지 않음)
await click('[data-nav="back"]'); await sleep(300);
const t6 = await tabs(), on6 = await onTab();
await click(`[data-conv="${C}"]`); await sleep(300); // 이미 다른 탭에 열림 → 그 탭으로 이동, 탭 수 그대로
const t7 = await tabs(), on7 = await onTab();
r.새탭_분리 = t4.length === 2 && n4[0] && n4[1] && !n5[0] && t6.length === 2 && on6 === `conv:${A}` && t6.includes(`conv:${C}`) && t7.length === 2 && on7 === `conv:${C}`;
if (!r.새탭_분리) console.log({ t4, n4, n5, t6, on6, t7, on7 });
// 탭을 닫으면 기록도 사라짐: A 탭을 닫고 C 탭에서 A를 열면 C 탭 기록 = C → A, 뒤로 = C (탭 1개)
await click(`[data-tab="conv:${A}"] [data-k~=x]`); await sleep(300);
await click(`[data-conv="${A}"]`); await sleep(300);
await click('[data-nav="back"]'); await sleep(300);
r.닫으면_기록_삭제 = (await tabs()).length === 1 && (await onTab()) === `conv:${C}`;
if (!r.닫으면_기록_삭제) console.log({ t: await tabs(), on: await onTab() });

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
