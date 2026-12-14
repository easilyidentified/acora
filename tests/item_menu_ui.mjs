// 항목 메뉴 · 삭제 확인 창 시험 (12-01 G3, src/slots/ItemMenu.jsx · 시안 9~11·13). CDP · headless Edge. 진짜 claude 없음
//   실행: node tests/run.mjs item_menu_ui
// D1 agent 화면 아티팩트 줄 우클릭 = [새 창에서 열기][이름 바꾸기][삭제(빨강)] (v8 X9) · 새 창에서 열기 = 새 탭 (agent 탭 그대로)
// D2 확인 창 = "'이름'을 삭제할까요?" (시안 RemoveAsk) + 한 줄 · Esc · 바깥 누름 · [취소] = 그대로
// D3 아티팩트 보기 ⋮ = [이름 바꾸기][삭제] → 확인 → 서버에서 없어짐 · 탭 닫힘 · 목록에서 빠짐
// D4 갤러리 카드 우클릭 → 삭제 → 없어짐
// D5 agent 화면 Automation 줄 우클릭(새 창 · 이름 바꾸기 · 삭제) → 새 창에서 열기 → Automation 화면 ⋯ ([지금 실행] · 실행 기록 뒤, S4 C2) → 삭제 → 탭 닫힘 · 줄 빠짐
// D6 Automation 목록 화면 줄 우클릭 → 삭제 → 줄 빠짐
// D7 작업 폴더 줄 우클릭 = 칸의 일(보기·첨부·복사·잘라내기·붙여넣기·이름 바꾸기·새 폴더) · 바탕화면 다리(휴지통) 없으면 삭제 없음 · 있으면 [삭제] → "'이름' 파일 삭제" + '휴지통으로 옮겨요' → 다리로 · Delete 키 = 같은 확인 창 (12-02 F8)
// D8 왼쪽 메뉴 줄 우클릭: 대화 = [다른 agent에 할당 ›][삭제] (새 창 열기 없음) · agent = [새 창에서 열기][삭제] → 새 탭 (12-02 B3a·B3b)
// D9 대화 우클릭 → 다른 agent에 할당 › (agent 목록 · 할당 없음) → 서버 projectId 바뀜 (대화 머리 'agent 할당'과 같은 API)
// D10 대화 머리 ⋮ = 같은 메뉴 → 삭제 → "'제목' 대화 삭제" + 한 줄 → 탭 닫힘 · 줄 빠짐 · 서버에서 없어짐
// D11 agent 줄 우클릭 → 삭제 → 함께 지워지는 개수 줄 · 이름을 써야 [삭제] → 지움 → 줄·탭 빠짐 · 서버에서 없어짐
// D12 agent 화면 ⋮ = [삭제] → 같은 확인 창 → 지움 → 탭 닫힘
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
  const err = getComputedStyle(document.documentElement).getPropertyValue('--a-err').trim();
  return { kind: m.dataset.itemMenu, items: [...m.querySelectorAll('button')].map((x) => x.textContent.trim()), inside: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight, w: Math.round(b.width), r: getComputedStyle(m).borderRadius,
    red: !d || (() => { const t = document.createElement('i'); t.style.color = err; document.body.appendChild(t); const c = getComputedStyle(t).color; t.remove(); return getComputedStyle(d).color === c; })() }; })()`);
const askInfo = () => ev(`(() => { const a = document.querySelector('[data-del-ask]'); return a && { kind: a.dataset.delAsk, title: a.querySelector('h4').textContent, line: a.querySelector('p').textContent, btns: [...a.querySelectorAll('button')].map((x) => x.textContent), r: getComputedStyle(a).borderRadius }; })()`);
const tabOn = () => ev(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab`);
const hasTab = (k) => ev(`!!document.querySelector('[data-tab="${k}"]')`);
await call('Emulation.setDeviceMetricsOverride', { width: 1400, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`, r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });

// 준비: agent · 아티팩트 2 · Automation 2 (제안 → 적용) · 작업 폴더 파일 2 · 대화 1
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
// 작업 폴더에 파일 두기 (사람이 탐색기로 넣은 것과 같음: 디스크에 바로)
const putWork = async (agentId, name) => { const w = await api('GET', `/api/agents/${agentId}/work?${Q}`); if (!w.root?.abs) { console.log('작업 폴더 준비', w); return; } fs.writeFileSync(path.join(w.root.abs, name), '글'); };
for (const f of ['회사 소개.md', '말투.md']) await putWork(ag.id, f);
if (!A1 || !A2 || !U1 || !U2) { console.log('준비 실패', { A1, A2, U1, U2 }); process.exit(1); }
const dashOnSrv = async (id) => (await api('GET', `/api/dashboards/${id}?${Q}&meta=1`)).status === 200;

await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); localStorage.setItem('acora.agentPage.artView', 'list'); true`);
await go(`${BASE}/?mode=agent`);
await until(`!!document.querySelector('[data-k~=aw-side] [data-project="${ag.id}"]')`);
await click(`[data-k~=aw-side] [data-project="${ag.id}"]`);
const pp = `[data-pane="project:${ag.id}"]`;
await until(`!!document.querySelector('${pp} [data-k~=pp-dashrow][data-dash="${A1.id}"]') && !!document.querySelector('${pp} [data-auto="${U1.id}"]')`, 10000);

// D1 아티팩트 줄 우클릭 → 메뉴 → 새 창에서 열기 = 새 탭
const d1prevent = await rclick(`${pp} [data-k~=pp-dashrow][data-dash="${A1.id}"]`);
const m1 = await until(`!!document.querySelector('[data-item-menu]')`, 3000) && await menuInfo();
await shot('item_menu_rightclick.png');
await click('[data-item-menu] [data-item-open]');
const d1tab = await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'dash:${A1.id}'`, 5000);
r.D1_우클릭_메뉴_새탭 = d1prevent === true && m1?.kind === 'artifact' && m1.items.join('|') === '새 창에서 열기|이름 바꾸기|삭제' && m1.inside && m1.w >= 180 && m1.r === '12px' && m1.red
  && !!d1tab && (await hasTab(`project:${ag.id}`)) && !(await ev(`!!document.querySelector('[data-item-menu]')`));
if (!r.D1_우클릭_메뉴_새탭) console.log({ d1prevent, m1, d1tab, on: await tabOn() });

// K4 (12-14 S1 · 시안 ItemMenu): 줄 h-9 14px · 화살표로 이동 · Esc 닫힘 · ⋯ = 가로 점(MoreHorizontal) + 툴팁 '더 보기'
await click(`[data-k~=aw-side] [data-project="${ag.id}"]`);
await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'project:${ag.id}'`, 4000);
await rclick(`${pp} [data-k~=pp-dashrow][data-dash="${A1.id}"]`);
await until(`!!document.querySelector('[data-item-menu]')`, 3000);
const key = async (k, code) => { await call('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: code === 'ArrowDown' ? 40 : 27 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code }); await sleep(150); };
await key('ArrowDown', 'ArrowDown'); await key('ArrowDown', 'ArrowDown');
const k4 = await ev(`(() => { const m = document.querySelector('[data-item-menu]'), b = [...m.querySelectorAll('button')], h = b.find((x) => x.hasAttribute('data-highlighted')); const st = getComputedStyle(b[0]);
  return { idx: b.indexOf(h), h: Math.round(b[0].getBoundingClientRect().height), fs: st.fontSize, focus: document.activeElement === h }; })()`);
await key('Escape', 'Escape');
const k4esc = await until(`!document.querySelector('[data-item-menu]')`, 2000);
const k4more = await ev(`(() => { const b = document.querySelector('[data-pane="dash:${A1.id}"] [data-item-more]'); const c = b && [...b.querySelectorAll('svg circle')]; return !!c && c.length === 3 && c.every((x) => x.getAttribute('cy') === '12') && b.getAttribute('aria-label') === '더 보기' && !b.title; })()`);
r.K4_줄36_화살표_Esc_가로점 = k4?.idx === 1 && k4.focus && k4.h === 36 && k4.fs === '14px' && !!k4esc && k4more;
if (!r.K4_줄36_화살표_Esc_가로점) console.log({ k4, k4esc, k4more });

// D2 확인 창: Esc · 바깥 · [취소] = 그대로
await click(`[data-k~=aw-side] [data-project="${ag.id}"]`);
await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'project:${ag.id}'`, 4000);
const openAsk = async (sel) => { await rclick(sel); await until(`!!document.querySelector('[data-item-menu] [data-item-del]')`, 3000); await click('[data-item-menu] [data-item-del]'); return until(`!!document.querySelector('[data-del-ask]')`, 3000); };
await openAsk(`${pp} [data-k~=pp-dashrow][data-dash="${A2.id}"]`);
const a2 = await askInfo();
await shot('item_menu_confirm.png');
await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), true`);
const esc = await until(`!document.querySelector('[data-del-ask]')`, 3000);
await openAsk(`${pp} [data-k~=pp-dashrow][data-dash="${A2.id}"]`);
await ev(`(() => { const b = document.querySelector('[data-k~=bi-back]'); b.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); return true; })()`);
const outside = await until(`!document.querySelector('[data-del-ask]')`, 3000);
await openAsk(`${pp} [data-k~=pp-dashrow][data-dash="${A2.id}"]`);
await click('[data-del-ask] [data-del-cancel]');
const cancel = await until(`!document.querySelector('[data-del-ask]')`, 3000);
r.D2_확인창_취소 = a2?.kind === 'artifact' && a2.title === "'주간 소식'을 삭제할까요?" && a2.line === '화면과 데이터가 지워짐. 패널 대화는 남음' && a2.btns.join('|') === '취소|삭제' && a2.r === '18px'
  && !!esc && !!outside && !!cancel && (await dashOnSrv(A2.id)) && (await ev(`!!document.querySelector('${pp} [data-dash="${A2.id}"]')`));
if (!r.D2_확인창_취소) console.log({ a2, esc, outside, cancel });

// D3 아티팩트 보기 ⋯ (머리 줄 끝, 뒤엔 옆 창 버튼만 · K1) = 기본 앱에서 보기·내려받기(12-13 T6, html) · 이름 바꾸기·삭제 → 확인 → 없어짐 · 탭 닫힘
await click(`[data-k~=aw-tab][data-tab="dash:${A1.id}"]`);
const dp = `[data-pane="dash:${A1.id}"]`;
const more = await until(`(() => { const b = document.querySelector('${dp} [data-k~=db-bar] [data-item-more]'); const n = b?.nextElementSibling; return b && (!n || n.matches('[data-side-toggle]')) && b.getAttribute('aria-label') === '더 보기'; })()`, 5000);
await click(`${dp} [data-item-more]`);
const m3 = await until(`!!document.querySelector('[data-item-menu]')`, 3000) && await menuInfo();
await shot('item_menu_more_artifact.png');
await click('[data-item-menu] [data-item-del]');
await until(`!!document.querySelector('[data-del-ask="artifact"]')`, 3000);
await click('[data-del-ask] [data-del-ok]');
const d3 = await until(`!document.querySelector('[data-del-ask]') && !document.querySelector('[data-tab="dash:${A1.id}"]')`, 6000);
const d3list = await until(`!document.querySelector('${pp} [data-dash="${A1.id}"]')`, 6000);
r.D3_보기_더보기_삭제_탭닫힘 = !!more && m3?.items.join('|') === '기본 앱에서 보기|내려받기|이름 바꾸기|삭제' && !!d3 && !!d3list && !(await dashOnSrv(A1.id));
if (!r.D3_보기_더보기_삭제_탭닫힘) console.log({ more, m3, d3, d3list, on: await tabOn() });

// D4 갤러리 카드 우클릭 → 삭제
await click(`[data-k~=aw-tab][data-tab="project:${ag.id}"]`);
await click(`${pp} [data-art-viewmode="gallery"]`);
await until(`!!document.querySelector('${pp} [data-k~=csp-card][data-dash="${A2.id}"]')`, 4000);
await openAsk(`${pp} [data-k~=csp-card][data-dash="${A2.id}"]`);
await click('[data-del-ask] [data-del-ok]');
const d4 = await until(`!document.querySelector('[data-del-ask]') && !document.querySelector('${pp} [data-dash="${A2.id}"]')`, 6000);
r.D4_갤러리_카드_삭제 = !!d4 && !(await dashOnSrv(A2.id));
await click(`${pp} [data-art-viewmode="list"]`);

// D5 Automation 줄 우클릭 → 새 창에서 열기 → ⋯ ([지금 실행] · 실행 기록 뒤) → 삭제 → 탭 닫힘 · 줄 빠짐
await rclick(`${pp} [data-auto="${U1.id}"]`);
const m5 = await until(`!!document.querySelector('[data-item-menu="auto"]')`, 3000) && await menuInfo();
await click('[data-item-menu] [data-item-open]');
const ap = `[data-pane="auto:${U1.id}"]`;
const d5tab = await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'auto:${U1.id}' && !!document.querySelector('${ap} [data-item-more]')`, 8000);
const d5pos = await ev(`(() => { const run = document.querySelector('${ap} [data-auto-run]'), h = document.querySelector('${ap} [data-auto-runs-btn]'), m = document.querySelector('${ap} [data-item-more]'); return !!run && !!h && !!m && !!(run.compareDocumentPosition(h) & 4) && !!(h.compareDocumentPosition(m) & 4); })()`);
await click(`${ap} [data-item-more]`);
const m5b = await until(`!!document.querySelector('[data-item-menu="auto"]')`, 3000) && await menuInfo();
await shot('item_menu_more_auto.png');
await click('[data-item-menu] [data-item-del]');
const a5 = await until(`!!document.querySelector('[data-del-ask="auto"]')`, 3000) && await askInfo();
await ev(`(() => { window.__toasts = []; const o = new MutationObserver(() => { const t = document.querySelector('[data-k~=aw-toast]')?.textContent; if (t) window.__toasts.push(t); }); o.observe(document.body, { subtree: true, childList: true, characterData: true }); window.__tobs = o; return true; })()`);
await click('[data-del-ask] [data-del-ok]');
const d5 = await until(`!document.querySelector('[data-del-ask]') && !document.querySelector('[data-tab="auto:${U1.id}"]')`, 6000);
const d5toast = await until(`window.__toasts.at(-1) === "'아침 브리핑' 삭제함"`, 3000);
await click(`[data-k~=aw-tab][data-tab="project:${ag.id}"]`);
const d5row = await until(`!document.querySelector('${pp} [data-auto="${U1.id}"]') && !!document.querySelector('${pp} [data-auto="${U2.id}"]')`, 6000);
r.D5_Automation_줄_새탭_더보기_삭제 = m5?.items.join('|') === '새 창에서 열기|이름 바꾸기|삭제' && !!d5tab && d5pos === true && m5b?.items.join('|') === '삭제'
  && a5?.title === "'아침 브리핑'을 삭제할까요?" && a5.line === '워크플로와 전용 대화가 지워져요'
  && !!d5 && !!d5toast && !!d5row && !(await autos()).some((x) => x.id === U1.id);
if (!r.D5_Automation_줄_새탭_더보기_삭제) console.log({ m5, d5tab, d5pos, m5b, a5, d5, d5toast, d5row, toasts: await ev('window.__toasts') });

// D6 Automation 목록 화면 줄 우클릭 → 삭제
await click('[data-k~=aw-side] [data-side-automations]');
const row6 = `[data-autos-page] [data-autos-row="${U2.id}"]`;
await until(`!!document.querySelector('${row6}')`, 5000);
await rclick(row6);
const m6 = await until(`!!document.querySelector('[data-item-menu="auto"]')`, 3000) && await menuInfo();
await click('[data-item-menu] [data-item-del]');
await until(`!!document.querySelector('[data-del-ask="auto"]')`, 3000);
await click('[data-del-ask] [data-del-ok]');
const d6 = await until(`!document.querySelector('[data-del-ask]') && !document.querySelector('${row6}')`, 6000);
r.D6_Automation_목록_우클릭_삭제 = m6?.items.join('|') === '새 창에서 열기|이름 바꾸기|삭제' && !!d6 && !(await autos()).length;
if (!r.D6_Automation_목록_우클릭_삭제) console.log({ m6, d6 });

// D7 작업 폴더 줄 우클릭 = 칸의 일 · 다리 없으면 삭제 없음 · 다리(가짜 trashWork) 있으면 삭제 → 확인 창 → 다리로 · Delete 키 = 같은 확인 창 (취소)
await click(`[data-k~=aw-side] [data-project="${ag.id}"]`);
const fb = `${pp} [data-box="work"]`;
const wrow = (n) => `${fb} [data-wf-row="${n}"]`;
if (!(await until(`!!document.querySelector('${wrow('회사 소개.md')}')`, 5000))) console.log('작업 폴더 줄 없음', await tabOn(), await ev(`[...document.querySelectorAll('${fb} [data-wf-row]')].map((e) => e.dataset.wfRow).join()`));
await rclick(wrow('회사 소개.md'));
const m7 = await until(`!!document.querySelector('[data-item-menu="file"]')`, 3000) && await menuInfo();
await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), true`);
await until(`!document.querySelector('[data-item-menu]')`, 3000);
await ev(`window.acoraDesktop = { trashWork: async (id, paths) => { window.__trash = [id, paths]; return { ok: true, n: paths.length }; } }; true`); // 바탕화면 휴지통 다리 흉내 (실제 휴지통은 desktop_smoke)
await rclick(wrow('회사 소개.md'));
const m7b = await until(`!!document.querySelector('[data-item-menu="file"] [data-item-del]')`, 3000) && await menuInfo();
await click('[data-item-menu] [data-item-del]');
const a7 = await until(`!!document.querySelector('[data-del-ask="file"]')`, 3000) && await askInfo();
await click('[data-del-ask] [data-del-ok]');
const d7 = await until(`!document.querySelector('[data-del-ask]') && JSON.stringify(window.__trash)`, 6000);
await ev(`document.querySelector('${wrow('말투.md')}').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 })), true`);
await until(`document.querySelector('${wrow('말투.md')}').getAttribute('aria-selected') === 'true'`, 3000);
await ev(`document.querySelector('${fb} [data-k~=wf-list]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })), true`);
const a7b = await until(`!!document.querySelector('[data-del-ask="file"]')`, 3000) && await askInfo();
await click('[data-del-ask] [data-del-cancel]');
await ev(`delete window.acoraDesktop; true`);
r.D7_작업폴더_우클릭_삭제_Delete키_같은창 = m7?.items.join('|') === '미리 보기Space|대화에 첨부|복사Ctrl+C|잘라내기Ctrl+X|붙여넣기Ctrl+V|이름 바꾸기F2|새 폴더' && m7b?.items?.at(-1) === '삭제' && m7b.red
  && a7?.title === "'회사 소개.md'을 삭제할까요?" && a7.line === '휴지통으로 옮겨요' && d7 === JSON.stringify([ag.id, ['회사 소개.md']])
  && a7b?.title === "'말투.md'을 삭제할까요?" && (await ev(`!document.querySelector('[data-del-ask]')`));
if (!r.D7_작업폴더_우클릭_삭제_Delete키_같은창) console.log({ m7, m7b, a7, d7, a7b });

// D8 왼쪽 메뉴 줄: 대화 = 할당·삭제 (새 창 없음) · agent = 새 창에서 열기·삭제 → 새 탭 (지금 탭 그대로)
const before = await tabOn();
await until(`!!document.querySelector('[data-k~=aw-side] [data-conv="${c0.id}"]')`, 4000);
await rclick(`[data-k~=aw-side] [data-conv="${c0.id}"]`);
const m8 = await until(`!!document.querySelector('[data-item-menu="conv"]')`, 3000) && await menuInfo();
await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), true`);
await until(`!document.querySelector('[data-item-menu]')`, 2000);
await rclick(`[data-k~=aw-side] [data-project="${ag.id}"]`);
const m8b = await until(`!!document.querySelector('[data-item-menu="agent"]')`, 3000) && await menuInfo();
await click('[data-item-menu] [data-item-open]');
const d8 = await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'project:${ag.id}'`, 4000);
const m8esc = await until(`!document.querySelector('[data-item-menu]')`, 2000);
r.D8_왼쪽메뉴_대화_할당삭제_agent_새창삭제 = m8?.items.join('|') === '이름 바꾸기|다른 에이전트에 할당|한도 풀렸을 때전체 설정 (자동 시작)|삭제' && m8.red && !!d8 && before === `project:${ag.id}` && (await hasTab(before)) && m8b?.items.join('|') === '새 창에서 열기|삭제' && !!m8esc;
if (!r.D8_왼쪽메뉴_대화_할당삭제_agent_새창삭제) console.log({ m8, d8, before, m8b, m8esc });

// D9 대화 우클릭 → 다른 agent에 할당 › → agent → 할당 없음
const c9 = (await api('POST', '/api/convs', { as: ME })).conv;
const pidOf = async (id) => (await api('GET', `/api/convs/${id}/messages?${Q}`)).conv?.projectId || null;
const waitPid = async (id, want) => { for (let i = 0; i < 30; i++) { if ((await pidOf(id)) === want) return true; await sleep(200); } return false; };
const subOf = () => ev(`(() => { const s = document.querySelector('[data-assign-sub]'); if (!s) return null; const b = s.getBoundingClientRect(), m = document.querySelector('[data-item-menu]').getBoundingClientRect();
  return { picks: [...s.querySelectorAll('[data-assign-pick]')].map((x) => [x.dataset.assignPick, x.textContent.trim()]), beside: b.left >= m.right - 1 || b.right <= m.left + 1, r: getComputedStyle(s).borderRadius }; })()`);
const openAssign = async (sel) => { await rclick(sel); await until(`!!document.querySelector('[data-item-menu="conv"] [data-item-assign]')`, 3000); await click('[data-item-menu] [data-item-assign]'); return until(`!!document.querySelector('[data-assign-sub]')`, 3000) && subOf(); };
await until(`!!document.querySelector('[data-k~=aw-side] [data-conv="${c9.id}"]')`, 5000);
const s9 = await openAssign(`[data-k~=aw-side] [data-conv="${c9.id}"]`);
await shot('item_menu_conv_assign.png');
await click(`[data-assign-sub] [data-assign-pick="${ag.id}"]`);
const p9 = await waitPid(c9.id, ag.id);
await sleep(500);
const s9b = await openAssign(`[data-k~=aw-side] [data-conv="${c9.id}"]`);
await click('[data-assign-sub] [data-assign-pick=""]');
const p9b = await waitPid(c9.id, null);
r.D9_대화_할당_하위메뉴 = !!s9 && s9.picks.some(([id, nm]) => id === ag.id && nm === ag.name) && !s9.picks.some(([id]) => id === '') && s9.beside && s9.r === '12px' && p9
  && !!s9b && !s9b.picks.some(([id]) => id === ag.id) && s9b.picks.at(-1)?.[1] === '할당 없음' && p9b;
if (!r.D9_대화_할당_하위메뉴) console.log({ s9, p9, s9b, p9b });

// U8 (v19) 대화 ⋮ → 이름 바꾸기: 아티팩트와 같은 창 (60자) → 왼쪽 줄 이름이 바뀜 · 서버 title · autoTitle 없음
await rclick(`[data-k~=aw-side] [data-conv="${c9.id}"]`); await until(`!!document.querySelector('[data-item-menu="conv"] [data-item-act="rename"]')`, 3000);
await click('[data-item-menu] [data-item-act="rename"]');
const rnAsk = await until(`(() => { const i = document.querySelector('[data-rename-ask="conv"] [data-rename-input]'); return i && { max: i.maxLength }; })()`, 3000);
await ev(`(() => { const i = document.querySelector('[data-rename-input]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, '직접 붙인 이름'); i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
await click('[data-rename-ok]');
const rnRow = await until(`!document.querySelector('[data-rename-ask]') && (document.querySelector('[data-k~=aw-side] [data-conv="${c9.id}"]')?.textContent || '').includes('직접 붙인 이름')`, 5000);
const rnConv = (await api('GET', `/api/convs/${c9.id}/messages?${Q}`)).conv;
r.U8_대화_이름_바꾸기 = rnAsk?.max === 60 && !!rnRow && rnConv?.title === '직접 붙인 이름' && !('autoTitle' in rnConv);
if (!r.U8_대화_이름_바꾸기) console.log({ rnAsk, rnRow, rnConv });

// D9l 대화 ⋮ → 한도 풀렸을 때 › (v5 S3): 지금 값 = 오른쪽 흐린 글 · 고른 것에 체크 · 대화 값이 전체 값을 이김 · 전체 설정 따름 = 대화 값 지움
const limOf = () => ev(`(() => { const s = document.querySelector('[data-limit-sub]'); return s && { picks: [...s.querySelectorAll('[data-limit-set]')].map((x) => [x.dataset.limitSet, x.getAttribute('aria-checked'), x.textContent.trim()]),
  val: document.querySelector('[data-item-menu] [data-item-limit] [data-k~=im-val]')?.textContent }; })()`);
const openLimit = async () => { await rclick(`[data-k~=aw-side] [data-conv="${c9.id}"]`); await until(`!!document.querySelector('[data-item-menu="conv"] [data-item-limit]')`, 3000); await click('[data-item-menu] [data-item-limit]'); return until(`!!document.querySelector('[data-limit-sub]')`, 3000) && limOf(); };
const limConv = async () => (await api('GET', `/api/convs/${c9.id}/messages?${Q}`)).conv?.limitResume ?? null;
const waitLim = async (want) => { for (let i = 0; i < 30; i++) { if ((await limConv()) === want) return true; await sleep(200); } return false; };
const l9 = await openLimit();
await shot('item_menu_conv_limit.png');
await click('[data-limit-sub] [data-limit-set="stop"]');
const l9a = await waitLim('stop'); await sleep(400);
const l9b = await openLimit();
await click('[data-limit-sub] [data-limit-set=""]');
const l9c = await waitLim(null); await sleep(400);
r.D9l_대화_한도_하위메뉴 = l9?.val === '전체 설정 (자동 시작)' && l9.picks.map((x) => x[0]).join() === ',auto,stop' && l9.picks[0][1] === 'true' && l9.picks[0][2] === '전체 설정 따름자동 시작'
  && l9a && l9b?.val === '멈춤' && l9b.picks.find((x) => x[0] === 'stop')?.[1] === 'true' && l9b.picks[0][1] === 'false' && l9c;
if (!r.D9l_대화_한도_하위메뉴) console.log({ l9, l9a, l9b, l9c });

// D10 대화 머리 ⋮ → 삭제 → 탭 닫힘 · 줄 빠짐 · 서버에서 없어짐
await click(`[data-k~=aw-side] [data-conv="${c9.id}"]`);
const cp = `[data-pane="conv:${c9.id}"]`;
await until(`!!document.querySelector('${cp} [data-k~=aw-chat-head] [data-item-more]')`, 5000);
await click(`${cp} [data-k~=aw-chat-head] [data-item-more]`);
const m10 = await until(`!!document.querySelector('[data-item-menu="conv"]')`, 3000) && await menuInfo();
await click('[data-item-menu] [data-item-del]');
const a10 = await until(`!!document.querySelector('[data-del-ask="conv"]')`, 3000) && await askInfo();
await shot('item_menu_conv_delete.png');
await click('[data-del-ask] [data-del-ok]');
const d10 = await until(`!document.querySelector('[data-del-ask]') && !document.querySelector('[data-tab="conv:${c9.id}"]') && !document.querySelector('[data-k~=aw-side] [data-conv="${c9.id}"]')`, 6000);
const g10 = (await api('GET', `/api/convs/${c9.id}/messages?${Q}`)).status;
r.D10_대화_머리_더보기_삭제 = m10?.items.join('|') === '이름 바꾸기|다른 에이전트에 할당|한도 풀렸을 때전체 설정 (자동 시작)|삭제' && a10?.title === "'직접 붙인 이름'을 삭제할까요?" && a10.line === '메시지와 첨부가 지워져요. 이 대화에서 만든 아티팩트는 남아요' && !!d10 && g10 === 404;
if (!r.D10_대화_머리_더보기_삭제) console.log({ m10, a10, d10, g10 });

// D11 agent 줄 우클릭 → 삭제 → 개수 줄 · 이름 입력해야 [삭제]
const typeName = (v) => ev(`(() => { const i = document.querySelector('[data-del-name]'); if (!i) return false; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${JSON.stringify(v)}); i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const okOff = () => ev(`document.querySelector('[data-del-ask] [data-del-ok]')?.disabled`);
const partsOf = () => ev(`[...document.querySelectorAll('[data-del-parts] li')].map((x) => x.textContent.trim())`);
const ag11 = (await api('POST', '/api/agents', { as: ME, name: '지울봇' + Date.now().toString(36).slice(-4), role: '' })).agent;
const c11 = (await api('POST', '/api/convs', { as: ME, projectId: ag11.id })).conv;
await api('POST', `/api/projects/${ag11.id}/dashboards`, { as: ME, kind: 'html', title: '지울 표', html: page(3) });
await putWork(ag11.id, '메모.md');
await until(`!!document.querySelector('[data-k~=aw-side] [data-conv="${c11.id}"]')`, 5000);
await click(`[data-k~=aw-side] [data-conv="${c11.id}"]`);
await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'conv:${c11.id}'`, 4000);
await rclick(`[data-k~=aw-side] [data-project="${ag11.id}"]`);
await until(`!!document.querySelector('[data-item-menu="agent"] [data-item-del]')`, 3000);
await click('[data-item-menu] [data-item-del]');
const a11 = await until(`!!document.querySelector('[data-del-ask="agent"] [data-del-parts]')`, 4000) && await askInfo();
const p11 = await partsOf(), off0 = await okOff();
await typeName(ag11.name.slice(0, -1)); const off1 = await okOff();
await typeName(ag11.name); const off2 = await okOff();
await shot('item_menu_agent_delete.png');
await click('[data-del-ask] [data-del-ok]');
const d11 = await until(`!document.querySelector('[data-del-ask]') && !document.querySelector('[data-k~=aw-side] [data-project="${ag11.id}"]') && !document.querySelector('[data-tab="conv:${c11.id}"]')`, 10000);
const g11 = (await api('GET', `/api/org?${Q}`)).agents?.some((a) => a.id === ag11.id), g11c = (await api('GET', `/api/convs/${c11.id}/messages?${Q}`)).status;
r.D11_agent_삭제_개수_이름입력 = a11?.title === `'${ag11.name}'을 삭제할까요?` && a11.line === '함께 지워져요' && p11.join('|') === '대화 1개|아티팩트 1개|파일 1개 · 지침 · 메모리'
  && off0 === true && off1 === true && off2 === false && !!d11 && g11 === false && g11c === 404;
if (!r.D11_agent_삭제_개수_이름입력) console.log({ a11, p11, off0, off1, off2, d11, g11, g11c });

// D12 agent 화면 ⋮ = 삭제 → 이름 입력 → 지움 → 탭 닫힘
const ag12 = (await api('POST', '/api/agents', { as: ME, name: '화면봇' + Date.now().toString(36).slice(-4), role: '' })).agent;
await until(`!!document.querySelector('[data-k~=aw-side] [data-project="${ag12.id}"]')`, 5000);
await click(`[data-k~=aw-side] [data-project="${ag12.id}"]`);
const pp12 = `[data-pane="project:${ag12.id}"]`;
await until(`!!document.querySelector('${pp12} [data-k~=ag-head] [data-item-more]')`, 5000);
await click(`${pp12} [data-k~=ag-head] [data-item-more]`);
const m12 = await until(`!!document.querySelector('[data-item-menu="agent"]')`, 3000) && await menuInfo();
await click('[data-item-menu] [data-item-del]');
await until(`!!document.querySelector('[data-del-ask="agent"] [data-del-parts]')`, 4000);
const p12 = await partsOf();
await typeName(ag12.name);
await click('[data-del-ask] [data-del-ok]');
const d12 = await until(`!document.querySelector('[data-del-ask]') && !document.querySelector('[data-tab="project:${ag12.id}"]') && !document.querySelector('[data-k~=aw-side] [data-project="${ag12.id}"]')`, 10000);
r.D12_agent_화면_더보기_삭제 = m12?.items.join('|') === '삭제' && p12.join('|') === '지침 · 메모리' && !!d12;
if (!r.D12_agent_화면_더보기_삭제) console.log({ m12, p12, d12 });

ws.close();
const keys = Object.keys(r), ok = keys.filter((k) => r[k]);
for (const k of keys) console.log(`${r[k] ? 'PASS' : 'FAIL'} ${k}`);
console.log(`\n${ok.length}/${keys.length} 통과`);
process.exit(ok.length === keys.length ? 0 : 1);
