// 항목 메뉴 · 삭제 확인 창 시험 (12-01 G3, src/slots/ItemMenu.jsx · 시안 9~11·13). CDP · headless Edge. 진짜 claude 없음
//   실행: node tests/run.mjs item_menu_ui
// D1 agent 화면 아티팩트 줄 우클릭 = [새 창에서 열기][삭제(빨강)] · 새 창에서 열기 = 새 탭 (agent 탭 그대로)
// D2 확인 창 = "'이름' 아티팩트 삭제" + 한 줄 · Esc · 바깥 누름 · [취소] = 그대로
// D3 아티팩트 보기 ⋮ = [삭제]만 → 확인 → 서버에서 없어짐 · 탭 닫힘 · 목록에서 빠짐
// D4 갤러리 카드 우클릭 → 삭제 → 없어짐
// D5 agent 화면 Automation 줄 우클릭 → 새 창에서 열기 → Automation 화면 ⋮ ([지금 실행] 오른쪽) → 삭제 → 탭 닫힘 · 줄 빠짐
// D6 Automation 목록 화면 줄 우클릭 → 삭제 → 줄 빠짐
// D7 파일 줄 우클릭 = [삭제]만 → 확인 글 → 없어짐 · 줄의 지우기 아이콘 = 같은 확인 창
// D8 왼쪽 메뉴 대화·agent 줄 우클릭 = [새 창에서 열기]만 (대화·agent 삭제는 화면에 없음) → 새 탭
import fs from 'node:fs';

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
const H = { 'Content-Type': 'application/json', origin: BASE, 'x-acora-ui': process.env.UI_SECRET || '' };
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: H, body: body && JSON.stringify(body) }); const j = await r.json().catch(() => ({})); return { ...j, status: r.status }; };
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.scrollIntoView({ block: 'center' }); e.click(); return true; })()`);
const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const r = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${SHOTS}/${name}`, Buffer.from(r.result.data, 'base64')); };
// 우클릭 (요소 가운데)
const rclick = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect();
  return !e.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: b.left + 20, clientY: b.top + b.height / 2 })); })()`);
// 떠 있는 메뉴: 종류 · 항목 · 창 안 · 삭제 색 = --err
const menuInfo = () => ev(`(() => { const m = document.querySelector('[data-item-menu]'); if (!m) return null; const b = m.getBoundingClientRect(), d = m.querySelector('[data-item-del]');
  const err = getComputedStyle(document.documentElement).getPropertyValue('--err').trim();
  return { kind: m.dataset.itemMenu, items: [...m.querySelectorAll('button')].map((x) => x.textContent.trim()), inside: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight, w: Math.round(b.width), r: getComputedStyle(m).borderRadius,
    red: !d || (() => { const t = document.createElement('i'); t.style.color = err; document.body.appendChild(t); const c = getComputedStyle(t).color; t.remove(); return getComputedStyle(d).color === c; })() }; })()`);
const askInfo = () => ev(`(() => { const a = document.querySelector('[data-del-ask]'); return a && { kind: a.dataset.delAsk, title: a.querySelector('h4').textContent, line: a.querySelector('p').textContent, btns: [...a.querySelectorAll('button')].map((x) => x.textContent), r: getComputedStyle(a).borderRadius }; })()`);
const tabOn = () => ev(`document.querySelector('.aw-tab.on')?.dataset.tab`);
const hasTab = (k) => ev(`!!document.querySelector('[data-tab="${k}"]')`);
await call('Emulation.setDeviceMetricsOverride', { width: 1400, height: 950, deviceScaleFactor: 1, mobile: false });
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`, r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });

// 준비: agent · 아티팩트 2 · Automation 2 (제안 → 적용) · 파일 2 · 대화 1
const ag = (await api('POST', '/api/agents', { as: ME, name: '지움' + Date.now().toString(36).slice(-5), role: '시험' })).agent;
const page = (t) => `<!doctype html><html><body><h1>${t}</h1></body></html>`;
const A1 = (await api('POST', `/api/projects/${ag.id}/dashboards`, { as: ME, kind: 'html', title: '월별 매출', html: page(1) })).dashboard;
const A2 = (await api('POST', `/api/projects/${ag.id}/dashboards`, { as: ME, kind: 'html', title: '주간 소식', html: page(2) })).dashboard;
const c0 = (await api('POST', '/api/convs', { as: ME, projectId: ag.id })).conv;
const plan = (at) => ({ nodes: [{ id: 'st', kind: 'start', when: { every: 'day', at } }, { id: 'a', kind: 'step', name: '조사', items: [{ type: 'query', text: '날씨' }] }], edges: [{ from: ['st', 'out'], to: ['a', 'in'] }] });
for (const [title, at] of [['아침 브리핑', '07:00'], ['저녁 정리', '19:00']]) {
  const p = await api('POST', '/api/proposals/_test', { as: ME, convId: c0.id, kind: 'automation_create', args: { title, agentId: ag.id, plan: plan(at) }, title: '만들기', lines: [] });
  await api('POST', `/api/proposals/${p.id}/apply`, { as: ME });
}
const autos = async () => (await api('GET', `/api/automations?${Q}&agent=${ag.id}`)).automations || [];
const [U1, U2] = (await autos()).sort((x, y) => x.title.localeCompare(y.title)); // 아침 · 저녁
for (const f of ['회사 소개.md', '말투.md']) { const x = await api('POST', `/api/projects/${ag.id}/files`, { as: ME, name: f, base64: Buffer.from('글').toString('base64') }); if (!x.ok) console.log('파일 준비', x); }
if (!A1 || !A2 || !U1 || !U2) { console.log('준비 실패', { A1, A2, U1, U2 }); process.exit(1); }
const dashOnSrv = async (id) => (await api('GET', `/api/dashboards/${id}?${Q}&meta=1`)).status === 200;

await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); localStorage.setItem('acora.agentPage.artView', 'list'); true`);
await go(`${BASE}/?mode=agent`);
await until(`!!document.querySelector('.aw-side [data-project="${ag.id}"]')`);
await click(`.aw-side [data-project="${ag.id}"]`);
const pp = `[data-pane="project:${ag.id}"]`;
await until(`!!document.querySelector('${pp} .pp-dashrow[data-dash="${A1.id}"]') && !!document.querySelector('${pp} [data-auto="${U1.id}"]')`, 10000);

// D1 아티팩트 줄 우클릭 → 메뉴 → 새 창에서 열기 = 새 탭
const d1prevent = await rclick(`${pp} .pp-dashrow[data-dash="${A1.id}"]`);
const m1 = await until(`!!document.querySelector('[data-item-menu]')`, 3000) && await menuInfo();
await shot('item_menu_rightclick.png');
await click('[data-item-menu] [data-item-open]');
const d1tab = await until(`document.querySelector('.aw-tab.on')?.dataset.tab === 'dash:${A1.id}'`, 5000);
r.D1_우클릭_메뉴_새탭 = d1prevent === true && m1?.kind === 'artifact' && m1.items.join('|') === '새 창에서 열기|삭제' && m1.inside && m1.w === 180 && m1.r === '12px' && m1.red
  && !!d1tab && (await hasTab(`project:${ag.id}`)) && !(await ev(`!!document.querySelector('[data-item-menu]')`));
if (!r.D1_우클릭_메뉴_새탭) console.log({ d1prevent, m1, d1tab, on: await tabOn() });

// D2 확인 창: Esc · 바깥 · [취소] = 그대로
await click(`.aw-side [data-project="${ag.id}"]`);
await until(`document.querySelector('.aw-tab.on')?.dataset.tab === 'project:${ag.id}'`, 4000);
const openAsk = async (sel) => { await rclick(sel); await until(`!!document.querySelector('[data-item-menu] [data-item-del]')`, 3000); await click('[data-item-menu] [data-item-del]'); return until(`!!document.querySelector('[data-del-ask]')`, 3000); };
await openAsk(`${pp} .pp-dashrow[data-dash="${A2.id}"]`);
const a2 = await askInfo();
await shot('item_menu_confirm.png');
await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), true`);
const esc = await until(`!document.querySelector('[data-del-ask]')`, 3000);
await openAsk(`${pp} .pp-dashrow[data-dash="${A2.id}"]`);
await ev(`(() => { const b = document.querySelector('.bi-back'); b.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); return true; })()`);
const outside = await until(`!document.querySelector('[data-del-ask]')`, 3000);
await openAsk(`${pp} .pp-dashrow[data-dash="${A2.id}"]`);
await click('[data-del-ask] [data-del-cancel]');
const cancel = await until(`!document.querySelector('[data-del-ask]')`, 3000);
r.D2_확인창_취소 = a2?.kind === 'artifact' && a2.title === "'주간 소식' 아티팩트 삭제" && a2.line === '화면과 데이터가 지워짐. 패널 대화는 남음' && a2.btns.join('|') === '취소|삭제' && a2.r === '12px'
  && !!esc && !!outside && !!cancel && (await dashOnSrv(A2.id)) && (await ev(`!!document.querySelector('${pp} [data-dash="${A2.id}"]')`));
if (!r.D2_확인창_취소) console.log({ a2, esc, outside, cancel });

// D3 아티팩트 보기 ⋮ = 삭제만 → 확인 → 없어짐 · 탭 닫힘
await click(`.aw-tab[data-tab="dash:${A1.id}"]`);
const dp = `[data-pane="dash:${A1.id}"]`;
const more = await until(`(() => { const b = document.querySelector('${dp} .db-bar [data-item-more]'); return b && b === b.parentElement.lastElementChild && b.title === '더 보기'; })()`, 5000);
await click(`${dp} [data-item-more]`);
const m3 = await until(`!!document.querySelector('[data-item-menu]')`, 3000) && await menuInfo();
await shot('item_menu_more_artifact.png');
await click('[data-item-menu] [data-item-del]');
await until(`!!document.querySelector('[data-del-ask="artifact"]')`, 3000);
await click('[data-del-ask] [data-del-ok]');
const d3 = await until(`!document.querySelector('[data-del-ask]') && !document.querySelector('[data-tab="dash:${A1.id}"]')`, 6000);
const d3list = await until(`!document.querySelector('${pp} [data-dash="${A1.id}"]')`, 6000);
r.D3_보기_더보기_삭제_탭닫힘 = !!more && m3?.items.join('|') === '삭제' && !!d3 && !!d3list && !(await dashOnSrv(A1.id));
if (!r.D3_보기_더보기_삭제_탭닫힘) console.log({ more, m3, d3, d3list, on: await tabOn() });

// D4 갤러리 카드 우클릭 → 삭제
await click(`.aw-tab[data-tab="project:${ag.id}"]`);
await click(`${pp} [data-art-viewmode="gallery"]`);
await until(`!!document.querySelector('${pp} .csp-card[data-dash="${A2.id}"]')`, 4000);
await openAsk(`${pp} .csp-card[data-dash="${A2.id}"]`);
await click('[data-del-ask] [data-del-ok]');
const d4 = await until(`!document.querySelector('[data-del-ask]') && !document.querySelector('${pp} [data-dash="${A2.id}"]')`, 6000);
r.D4_갤러리_카드_삭제 = !!d4 && !(await dashOnSrv(A2.id));
await click(`${pp} [data-art-viewmode="list"]`);

// D5 Automation 줄 우클릭 → 새 창에서 열기 → ⋮ ([지금 실행] 오른쪽) → 삭제 → 탭 닫힘 · 줄 빠짐
await rclick(`${pp} [data-auto="${U1.id}"]`);
const m5 = await until(`!!document.querySelector('[data-item-menu="auto"]')`, 3000) && await menuInfo();
await click('[data-item-menu] [data-item-open]');
const ap = `[data-pane="auto:${U1.id}"]`;
const d5tab = await until(`document.querySelector('.aw-tab.on')?.dataset.tab === 'auto:${U1.id}' && !!document.querySelector('${ap} [data-item-more]')`, 8000);
const d5pos = await ev(`document.querySelector('${ap} [data-auto-run]')?.nextElementSibling?.matches('[data-item-more]')`);
await click(`${ap} [data-item-more]`);
const m5b = await until(`!!document.querySelector('[data-item-menu="auto"]')`, 3000) && await menuInfo();
await shot('item_menu_more_auto.png');
await click('[data-item-menu] [data-item-del]');
const a5 = await until(`!!document.querySelector('[data-del-ask="auto"]')`, 3000) && await askInfo();
await ev(`(() => { window.__toasts = []; const o = new MutationObserver(() => { const t = document.querySelector('.aw-toast')?.textContent; if (t) window.__toasts.push(t); }); o.observe(document.body, { subtree: true, childList: true, characterData: true }); window.__tobs = o; return true; })()`);
await click('[data-del-ask] [data-del-ok]');
const d5 = await until(`!document.querySelector('[data-del-ask]') && !document.querySelector('[data-tab="auto:${U1.id}"]')`, 6000);
const d5toast = await until(`window.__toasts.at(-1) === "'아침 브리핑' 삭제함"`, 3000);
await click(`.aw-tab[data-tab="project:${ag.id}"]`);
const d5row = await until(`!document.querySelector('${pp} [data-auto="${U1.id}"]') && !!document.querySelector('${pp} [data-auto="${U2.id}"]')`, 6000);
r.D5_Automation_줄_새탭_더보기_삭제 = m5?.items.join('|') === '새 창에서 열기|삭제' && !!d5tab && d5pos === true && m5b?.items.join('|') === '삭제'
  && a5?.title === "'아침 브리핑' Automation 삭제" && a5.line === '예약 실행이 멈추고 workflow가 지워짐. 전용 대화 기록은 남음'
  && !!d5 && !!d5toast && !!d5row && !(await autos()).some((x) => x.id === U1.id);
if (!r.D5_Automation_줄_새탭_더보기_삭제) console.log({ m5, d5tab, d5pos, m5b, a5, d5, d5toast, d5row, toasts: await ev('window.__toasts') });

// D6 Automation 목록 화면 줄 우클릭 → 삭제
await click('.aw-side [data-side-automations]');
const row6 = `[data-autos-page] [data-autos-row="${U2.id}"]`;
await until(`!!document.querySelector('${row6}')`, 5000);
await rclick(row6);
const m6 = await until(`!!document.querySelector('[data-item-menu="auto"]')`, 3000) && await menuInfo();
await click('[data-item-menu] [data-item-del]');
await until(`!!document.querySelector('[data-del-ask="auto"]')`, 3000);
await click('[data-del-ask] [data-del-ok]');
const d6 = await until(`!document.querySelector('[data-del-ask]') && !document.querySelector('${row6}')`, 6000);
r.D6_Automation_목록_우클릭_삭제 = m6?.items.join('|') === '새 창에서 열기|삭제' && !!d6 && !(await autos()).length;
if (!r.D6_Automation_목록_우클릭_삭제) console.log({ m6, d6 });

// D7 파일 줄 우클릭 = 삭제만 → 없어짐 · 지우기 아이콘 = 같은 확인 창 (취소)
await click(`.aw-side [data-project="${ag.id}"]`);
const fb = `${pp} [data-box="files"]`;
if (!(await until(`!!document.querySelector('${fb} [data-file="회사 소개.md"]')`, 5000))) console.log('파일 줄 없음', await tabOn(), await ev(`[...document.querySelectorAll('${fb} [data-file]')].map((e) => e.dataset.file).join()`));
await rclick(`${fb} [data-file="회사 소개.md"]`);
const m7 = await until(`!!document.querySelector('[data-item-menu="file"]')`, 3000) && await menuInfo();
await click('[data-item-menu] [data-item-del]');
const a7 = await until(`!!document.querySelector('[data-del-ask="file"]')`, 3000) && await askInfo();
await click('[data-del-ask] [data-del-ok]');
const d7 = await until(`!document.querySelector('[data-del-ask]') && !document.querySelector('${fb} [data-file="회사 소개.md"]') && document.querySelector('${fb} [data-files-count]')?.textContent.trim() === '1 / 50'`, 6000);
await ev(`document.querySelector('${fb} [data-file="말투.md"] button[title="지우기"]').click(), true`);
const a7b = await until(`!!document.querySelector('[data-del-ask="file"]')`, 3000) && await askInfo();
await click('[data-del-ask] [data-del-cancel]');
const files = ((await api('GET', `/api/projects/${ag.id}?${Q}`)).files || []).map((f) => f.name).join();
r.D7_파일_우클릭_삭제_아이콘_같은창 = m7?.items.join('|') === '삭제' && a7?.title === "'회사 소개.md' 파일 삭제" && a7.line === '이 agent의 모든 대화에서 빠짐' && !!d7
  && a7b?.title === "'말투.md' 파일 삭제" && files === '말투.md' && (await ev(`!document.querySelector('[data-del-ask]')`));
if (!r.D7_파일_우클릭_삭제_아이콘_같은창) console.log({ m7, a7, d7, a7b, files });

// D8 왼쪽 메뉴 줄: 새 창에서 열기만 → 새 탭 (지금 탭 그대로)
const before = await tabOn();
await until(`!!document.querySelector('.aw-side [data-conv="${c0.id}"]')`, 4000);
await rclick(`.aw-side [data-conv="${c0.id}"]`);
const m8 = await until(`!!document.querySelector('[data-item-menu="conv"]')`, 3000) && await menuInfo();
await click('[data-item-menu] [data-item-open]');
const d8 = await until(`document.querySelector('.aw-tab.on')?.dataset.tab === 'conv:${c0.id}'`, 4000);
await rclick(`.aw-side [data-project="${ag.id}"]`);
const m8b = await until(`!!document.querySelector('[data-item-menu="agent"]')`, 3000) && await menuInfo();
await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), true`);
const m8esc = await until(`!document.querySelector('[data-item-menu]')`, 2000);
r.D8_왼쪽메뉴_새창만 = m8?.items.join('|') === '새 창에서 열기' && !!d8 && before === `project:${ag.id}` && (await hasTab(before)) && m8b?.items.join('|') === '새 창에서 열기' && !!m8esc;
if (!r.D8_왼쪽메뉴_새창만) console.log({ m8, d8, before, m8b, m8esc });

ws.close();
const keys = Object.keys(r), ok = keys.filter((k) => r[k]);
for (const k of keys) console.log(`${r[k] ? 'PASS' : 'FAIL'} ${k}`);
console.log(`\n${ok.length}/${keys.length} 통과`);
process.exit(ok.length === keys.length ? 0 : 1);
