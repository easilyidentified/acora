// Automation 화면 (목록) 시험 (12-01 C, CDP · headless Edge). 진짜 claude 없음. tests/run.mjs가 띄운 시험 서버(ACORA_TEST_HOOKS=1) + 시험 창 (dist 서빙)
//   실행: node tests/run.mjs automations_page_ui
// P1 페이지 'automations' = 내 Automation 전부, agent별 묶음 + '소속 없음'(맨 끝) · P2 줄 = 시계·이름·언제·상태 글(꺼짐)·지금 실행·스위치
// P3 전용 대화는 왼쪽 대화 목록에 없음 · P4 스위치 = agent 페이지와 같은 PUT · P5 지금 실행 = 같은 POST run → 상태 글
// P6 줄 → Automation 탭 ('← agent' 버튼 없음) → 맨 위 ← = 목록으로 · P7 새 Automation = SSE로 바로 줄
// P8 전용 대화 상태는 상태판에 그대로 (승인 기다림 = 줄 점) · 알림 누름 = 그 Automation 화면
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
const H = { 'Content-Type': 'application/json', origin: BASE, 'x-acora-ui': process.env.UI_SECRET || '' }; // 사람 전용 API (적용·켜기)
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: H, body: body && JSON.stringify(body) }); return r.json().catch(() => ({})); };
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.scrollIntoView({ block: 'center' }); e.click(); return true; })()`);
const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const r = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${SHOTS}/${name}`, Buffer.from(r.result.data, 'base64')); };
await call('Emulation.setDeviceMetricsOverride', { width: 1400, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`, r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });

// 준비: agent 소속 2개(하나는 꺼짐) + 소속 없음 1개 (제안 → 적용, 진짜와 같은 길)
const tag = Date.now().toString(36).slice(-5);
const ag = (await api('POST', '/api/agents', { as: ME, name: '목록' + tag, role: '시험' })).agent;
const cA = (await api('POST', '/api/convs', { as: ME, projectId: ag.id })).conv, cN = (await api('POST', '/api/convs', { as: ME })).conv;
const plan = (at) => ({ nodes: [{ id: 'st', kind: 'start', when: { every: 'day', at } }, { id: 'a', kind: 'step', name: '조사', items: [{ type: 'query', text: '뉴스' }] }], edges: [{ from: ['st', 'out'], to: ['a', 'in'] }] });
const make = async (conv, title, at) => {
  const p = await api('POST', '/api/proposals/_test', { as: ME, convId: conv.id, kind: 'automation_create', args: { title, plan: plan(at), ...(conv.projectId ? { agentId: conv.projectId } : {}) }, title: '만들기', lines: [] });
  await api('POST', `/api/proposals/${p.id}/apply`, { as: ME });
  return ((await api('GET', `/api/automations?${Q}`)).automations || []).find((a) => a.title === title);
};
const a1 = await make(cA, '아침 요약' + tag, '07:00'), a2 = await make(cA, '저녁 정리' + tag, '19:00'), a3 = await make(cN, '혼자 도는' + tag, '09:00');
if (!a1 || !a2 || !a3) { console.log('준비 실패', { a1, a2, a3 }); process.exit(1); }
await api('PUT', `/api/automations/${a2.id}`, { as: ME, enabled: false });
const getA = async (id) => ((await api('GET', `/api/automations?${Q}`)).automations || []).find((a) => a.id === id);

await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`);
await go(`${BASE}/?mode=agent`);
await until(`!!document.querySelector('.aw-side [data-project="${ag.id}"]')`);
await click('.aw-side [data-side-automations]'); // 12-01 빌드 B: 왼쪽 메뉴 Workflows 아래 Automation 줄
const PG = '[data-pane="page:automations"] [data-autos-page]', row = (a) => `${PG} [data-autos-row="${a.id}"]`;

// P1 묶음
const p1 = await until(`(() => { const p = document.querySelector('${PG}'); if (!p || document.querySelector('.aw-tab.on')?.dataset.tab !== 'page:automations') return false;
  const gs = [...p.querySelectorAll('[data-autos-group]')], g = (k) => p.querySelector('[data-autos-group="' + k + '"]');
  return g('${ag.id}') && g('none') && { last: gs.at(-1).dataset.autosGroup, agName: g('${ag.id}').querySelector('.aup-sub').firstChild.textContent, none: g('none').querySelector('.aup-sub').firstChild.textContent,
    inAg: [...g('${ag.id}').querySelectorAll('[data-autos-row]')].map((e) => e.dataset.autosRow), inNone: [...g('none').querySelectorAll('[data-autos-row]')].map((e) => e.dataset.autosRow) }; })()`, 12000);
r.P1_agent별_묶음_소속없음 = !!p1 && p1.last === 'none' && p1.agName === ag.name && p1.none === '소속 없음' && p1.inAg.length === 2 && p1.inAg.includes(a1.id) && p1.inAg.includes(a2.id) && p1.inNone.includes(a3.id) && !p1.inNone.includes(a1.id);
if (!r.P1_agent별_묶음_소속없음) console.log({ p1, agentIds: [a1.agentId, a2.agentId, a3.agentId], groups: await ev(`[...document.querySelectorAll('${PG} [data-autos-group]')].map((e) => e.dataset.autosGroup)`) });

// P2 줄 모양
const p2 = await ev(`(() => { const q = (a, s) => document.querySelector('${PG} [data-autos-row="' + a + '"] ' + s);
  return { ic: !!q('${a1.id}', '.aup-ic svg'), name: q('${a1.id}', '.aup-name')?.textContent, when: q('${a1.id}', '[data-auto-when]')?.textContent, run: !!q('${a1.id}', '[data-auto-run]'), sw: q('${a1.id}', '[data-auto-sw]')?.getAttribute('aria-checked'),
    off: q('${a2.id}', '[data-autos-st]')?.dataset.autosSt, offText: q('${a2.id}', '[data-autos-st]')?.textContent, sw2: q('${a2.id}', '[data-auto-sw]')?.getAttribute('aria-checked'), st1: !!q('${a1.id}', '[data-autos-st]') }; })()`);
r.P2_줄 = !!p2 && p2.ic && p2.name === a1.title && /^매일 07:00 · 다음 /.test(p2.when) && p2.run && p2.sw === 'true' && p2.off === 'off' && p2.offText === '꺼짐' && p2.sw2 === 'false' && !p2.st1;
if (!r.P2_줄) console.log({ p2 });
await shot('automations_page.png');

// P3 전용 대화는 왼쪽 목록에 없음 (보통 대화는 있음)
const p3 = await until(`!!document.querySelector('.aw-side [data-conv="${cA.id}"]')`, 5000);
const p3b = await ev(`[${JSON.stringify([a1.convId, a2.convId, a3.convId])}].flat().every((id) => !document.querySelector('.aw-side [data-conv="' + id + '"]'))`);
r.P3_전용_대화_목록에_없음 = !!p3 && p3b === true;

// P4 스위치 (PUT enabled)
await click(`${row(a2)} [data-auto-sw]`);
let x4 = null; for (let i = 0; i < 40; i++) { x4 = await getA(a2.id); if (x4?.enabled) break; await sleep(200); }
const p4 = await until(`document.querySelector('${row(a2)} [data-auto-sw]')?.getAttribute('aria-checked') === 'true' && !document.querySelector('${row(a2)} [data-autos-st="off"]')`, 5000);
r.P4_스위치 = x4?.enabled === true && !!p4;

// P5 지금 실행 (POST run) → 상태 글 (실행 중 또는 마지막 실행)
await click(`${row(a1)} [data-auto-run]`);
let x5 = null; for (let i = 0; i < 40; i++) { x5 = await getA(a1.id); if (x5?.runs?.[0]?.at) break; await sleep(200); }
const p5 = await until(`['running', 'last'].includes(document.querySelector('${row(a1)} [data-autos-st]')?.dataset.autosSt)`, 8000);
r.P5_지금_실행 = !!x5?.runs?.[0]?.at && !!p5;
// 돈 뒤에도 전용 대화는 목록에 없음
await sleep(800);
r.P5b_실행_뒤_숨김 = await ev(`!document.querySelector('.aw-side [data-conv="${a1.convId}"]')`);

// P6 줄 → Automation 탭 ('← agent' 없음) → 맨 위 ← = 목록
await click(row(a3));
const AP = `[data-pane="auto:${a3.id}"]`;
const p6 = await until(`document.querySelector('.aw-tab.on')?.dataset.tab === 'auto:${a3.id}' && !!document.querySelector('${AP} [data-auto-run]') && !document.querySelector('${AP} [data-auto-back]')`, 8000);
await click('[data-nav="back"]');
const p6b = await until(`document.querySelector('.aw-tab.on')?.dataset.tab === 'page:automations' && !!document.querySelector('${row(a3)}')`, 5000);
r.P6_줄_탭_뒤로 = !!p6 && !!p6b;

// P7 새 Automation → SSE로 바로 줄
const a4 = await make(cA, '새로 생긴' + tag, '10:00');
r.P7_바로_줄 = !!a4 && !!(await until(`!!document.querySelector('${PG} [data-autos-group="${ag.id}"] [data-autos-row="${a4.id}"]')`, 6000));

// P8 상태판 재료 = 목록 + 전용 대화 (시험 고리로 승인 기다림)
await ev(`window.dispatchEvent(new CustomEvent('acora:test-convs', { detail: { patch: { '${a3.convId}': { pending: 1, pendingAt: new Date().toISOString() } } } })); true`);
const p8 = await until(`document.querySelector('${row(a3)} [data-status]')?.dataset.status === 'needs'`, 5000);
await ev(`window.dispatchEvent(new CustomEvent('acora:test-notify-click', { detail: { convId: '${a3.convId}' } })); true`);
const p8b = await until(`document.querySelector('.aw-tab.on')?.dataset.tab === 'auto:${a3.id}'`, 5000);
r.P8_상태판_알림 = !!p8 && !!p8b;
if (!r.P8_상태판_알림) console.log({ p8, p8b, st: await ev(`[...document.querySelectorAll('${PG} [data-autos-row] [data-status]')].map((e) => e.closest('[data-autos-row]').dataset.autosRow + ':' + e.dataset.status)`), tab: await ev(`document.querySelector('.aw-tab.on')?.dataset.tab`), list: (await api('GET', `/api/convs?${Q}&surface=automation`)).convs?.map((c) => c.id), want: a3.convId });

ws.close();
const keys = Object.keys(r), ok = keys.filter((k) => r[k]);
for (const k of keys) console.log(`${r[k] ? 'PASS' : 'FAIL'} ${k}`);
console.log(`\n${ok.length}/${keys.length} 통과`);
process.exit(ok.length === keys.length ? 0 : 1);
