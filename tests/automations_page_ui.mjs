// Automation 화면 (목록) 시험 (12-01 C, CDP · headless Edge). 진짜 claude 없음. tests/run.mjs가 띄운 시험 서버(ACORA_TEST_HOOKS=1) + 시험 창 (dist 서빙)
//   실행: node tests/run.mjs automations_page_ui
// P1 페이지 'automations' = 내 Automation 전부, agent별 묶음 + '소속 없음'(맨 끝) · P2 줄 = 시계·이름·언제·상태 글(꺼짐)·지금 실행·스위치
// P3 전용 대화 = 최근 대화에 Automation 줄로 (누르면 그 Automation 화면 + 오른쪽 상자, 12-14 주인) · P4 스위치 = agent 페이지와 같은 PUT · P5 지금 실행 = 같은 POST run → 상태 글
// P6 줄 → Automation 탭 ('← agent' 버튼 없음) → 맨 위 ← = 목록으로 · P7 새 Automation = SSE로 바로 줄 · P9 갤러리·메뉴 (C6)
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
await until(`!!document.querySelector('[data-k~=aw-side] [data-project="${ag.id}"]')`);
await click('[data-k~=aw-side] [data-side-automations]'); // 12-01 빌드 B: 왼쪽 메뉴 Workflows 아래 Automation 줄
const PG = '[data-pane="page:automations"] [data-autos-page]', row = (a) => `${PG} [data-autos-row="${a.id}"]`;

// P1 묶음
const p1 = await until(`(() => { const p = document.querySelector('${PG}'); if (!p || document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab !== 'page:automations') return false;
  const gs = [...p.querySelectorAll('[data-autos-group]')], g = (k) => p.querySelector('[data-autos-group="' + k + '"]');
  return g('${ag.id}') && g('none') && { last: gs.at(-1).dataset.autosGroup, agName: g('${ag.id}').querySelector('[data-k~=aup-sub]').lastChild.textContent, none: g('none').querySelector('[data-k~=aup-sub]').lastChild.textContent,
    inAg: [...g('${ag.id}').querySelectorAll('[data-autos-row]')].map((e) => e.dataset.autosRow), inNone: [...g('none').querySelectorAll('[data-autos-row]')].map((e) => e.dataset.autosRow) }; })()`, 12000);
r.P1_agent별_묶음_소속없음 = !!p1 && p1.last === 'none' && p1.agName === ag.name && p1.none === '소속 없음' && p1.inAg.length === 2 && p1.inAg.includes(a1.id) && p1.inAg.includes(a2.id) && p1.inNone.includes(a3.id) && !p1.inNone.includes(a1.id);
if (!r.P1_agent별_묶음_소속없음) console.log({ p1, agentIds: [a1.agentId, a2.agentId, a3.agentId], groups: await ev(`[...document.querySelectorAll('${PG} [data-autos-group]')].map((e) => e.dataset.autosGroup)`) });

// P2 줄 모양 (C5 시안): 이름 · workflow 아이콘 띠(RunStrip: 시작 + 단계) · 언제 = 글만 · 상태 글 없음 · 꺼진 줄 = 이름 흐림 · 띠 반투명 · 점 없음 · 묶음 머리 = 얼굴 + 이름(개수 없음)
const p2 = await ev(`(() => { const q = (a, s) => document.querySelector('${PG} [data-autos-row="' + a + '"] ' + s);
  return { name: q('${a1.id}', '[data-k~=aup-name]')?.textContent, when: q('${a1.id}', '[data-auto-when]')?.textContent, run: !!q('${a1.id}', '[data-auto-run]'), sw: q('${a1.id}', '[data-auto-sw]')?.getAttribute('aria-checked'),
    strip: [...document.querySelectorAll('${PG} [data-autos-row="${a1.id}"] [data-run-strip] [data-strip-node]')].map((e) => e.dataset.stripNode).join(), st: !!document.querySelector('${PG} [data-autos-st]'),
    offName: getComputedStyle(q('${a2.id}', '[data-k~=aup-name]')).color !== getComputedStyle(q('${a1.id}', '[data-k~=aup-name]')).color, offStrip: getComputedStyle(q('${a2.id}', '[data-run-strip]')).opacity, offDot: !!q('${a2.id}', '[data-status]'), sw2: q('${a2.id}', '[data-auto-sw]')?.getAttribute('aria-checked'),
    head: document.querySelector('${PG} [data-autos-group="${ag.id}"] [data-k~=aup-sub]')?.textContent, face: !!document.querySelector('${PG} [data-autos-group="${ag.id}"] [data-k~=aup-sub] [data-k~=aw-agav]'), chipFace: !!document.querySelector('${PG} [data-autos-filter="${ag.id}"] [data-k~=aw-agav]') }; })()`);
r.P2_줄 = !!p2 && p2.name === a1.title && p2.when === '매일 7:00' && p2.run && p2.sw === 'true' && p2.strip === 'st,a' && !p2.st && p2.offName && p2.offStrip === '0.5' && !p2.offDot && p2.sw2 === 'false' && p2.head === ag.name.slice(0, 1) + ag.name && p2.face && p2.chipFace;
if (!r.P2_줄) console.log({ p2 });
await shot('automations_page.png');

// P3 전용 대화 = 최근 대화에 Automation 줄 (12-14 주인): 누르면 그 Automation 화면, 오른쪽 상자 열림 · 그 대화
const p3 = await until(`!!document.querySelector('[data-k~=aw-side] [data-conv="${cA.id}"]') && document.querySelector('[data-k~=aw-side] [data-conv="${a3.convId}"]')?.dataset.convAuto === '${a3.id}'`, 5000);
await ev(`localStorage.setItem('acora.autoPanel', '0'); true`);
await click(`[data-k~=aw-side] [data-conv="${a3.convId}"]`);
const p3b = await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'auto:${a3.id}' && document.querySelector('[data-pane="auto:${a3.id}"] [data-av-panel] [data-pc]')?.dataset.conv === '${a3.convId}' && !document.querySelector('[data-pane="auto:${a3.id}"] [data-av-panel]').closest('[inert]')
  && document.querySelector('[data-k~=aw-side] [data-conv="${a3.convId}"]').matches('[data-k~=on]')`, 5000);
r.P3_전용_대화_최근_목록 = !!p3 && !!p3b;
if (!r.P3_전용_대화_최근_목록) console.log({ p3, p3b });
await click('[data-nav="back"]'); await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'page:automations'`, 4000);

// P4 스위치 (PUT enabled)
await click(`${row(a2)} [data-auto-sw]`);
let x4 = null; for (let i = 0; i < 40; i++) { x4 = await getA(a2.id); if (x4?.enabled) break; await sleep(200); }
const p4 = await until(`document.querySelector('${row(a2)} [data-auto-sw]')?.getAttribute('aria-checked') === 'true' && getComputedStyle(document.querySelector('${row(a2)} [data-run-strip]')).opacity === '1'`, 5000);
r.P4_스위치 = x4?.enabled === true && !!p4;

// P5 지금 실행 (POST run) → 기록에 한 줄 (상태 글 없음, 점만)
await click(`${row(a1)} [data-auto-run]`);
let x5 = null; for (let i = 0; i < 40; i++) { x5 = await getA(a1.id); if (x5?.runs?.[0]?.at) break; await sleep(200); }
r.P5_지금_실행 = !!x5?.runs?.[0]?.at && (await ev(`!document.querySelector('${row(a1)} [data-autos-st]')`));
// 돈 뒤 = 최근 대화 맨 위로 와도 됨 (Automation 줄)
r.P5b_실행_뒤_최근_줄 = !!(await until(`document.querySelector('[data-k~=aw-side] [data-conv="${a1.convId}"]')?.dataset.convAuto === '${a1.id}'`, 5000));

// P6 줄 → Automation 탭 ('← agent' 없음) → 맨 위 ← = 목록
await click(row(a3));
const AP = `[data-pane="auto:${a3.id}"]`;
const p6 = await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'auto:${a3.id}' && !!document.querySelector('${AP} [data-auto-run]') && !document.querySelector('${AP} [data-auto-back]')`, 8000);
await click('[data-nav="back"]');
const p6b = await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'page:automations' && !!document.querySelector('${row(a3)}')`, 5000);
r.P6_줄_탭_뒤로 = !!p6 && !!p6b;

// P9 (C6) 갤러리: 알약 토글 → 카드(표지 = workflow 그림 · 제목 · 언제 · ▷ · 스위치) · 꺼진 카드 표지 흐림 · 다시 리스트 · 메뉴 = 새 창 · 이름 바꾸기 · 삭제
await api('PUT', `/api/automations/${a2.id}`, { as: ME, enabled: false });
await click(`${PG} [data-view-mode="gallery"]`);
const p9 = await until(`(() => { const c = document.querySelector('${PG} [data-autos-card="${a1.id}"]'), c2 = document.querySelector('${PG} [data-autos-card="${a2.id}"]'); return !!c && !!c2 && document.querySelector('${PG} [data-view-mode="gallery"]').getAttribute('aria-checked') === 'true' && getComputedStyle(c2.firstElementChild).opacity === '0.6'
  && { mini: !!c.querySelector('[data-wf-mini]'), when: c.querySelector('[data-auto-when]')?.textContent, run: !!c.querySelector('[data-auto-run]'), sw: !!c.querySelector('[data-auto-sw]'), off: getComputedStyle(c2.firstElementChild).opacity, cols: getComputedStyle(c.parentElement).display }; })()`, 5000);
await shot('automations_gallery.png');
await click(`${PG} [data-autos-card="${a1.id}"] [data-item-more]`);
const p9m = await until(`(() => { const m = document.querySelector('[data-item-menu="auto"]'); return m && { open: !!m.querySelector('[data-item-open]'), rename: !!m.querySelector('[data-item-act="rename"]'), del: !!m.querySelector('[data-item-del]') }; })()`, 3000);
await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
await click(`${PG} [data-view-mode="list"]`);
const p9b = await until(`!document.querySelector('${PG} [data-autos-card]') && !!document.querySelector('${row(a1)}')`, 3000);
r.P9_갤러리_메뉴 = !!p9 && p9.mini && p9.when === '매일 7:00' && p9.run && p9.sw && p9.off === '0.6' && p9.cols === 'grid' && !!p9m && p9m.open && p9m.rename && p9m.del && !!p9b;
if (!r.P9_갤러리_메뉴) console.log({ p9, p9m, p9b });

// P7 새 Automation → SSE로 바로 줄
const a4 = await make(cA, '새로 생긴' + tag, '10:00');
r.P7_바로_줄 = !!a4 && !!(await until(`!!document.querySelector('${PG} [data-autos-group="${ag.id}"] [data-autos-row="${a4.id}"]')`, 6000));

// P8 상태판 재료 = 목록 + 전용 대화 (시험 고리로 승인 기다림)
await ev(`window.dispatchEvent(new CustomEvent('acora:test-convs', { detail: { patch: { '${a3.convId}': { pending: 1, pendingAt: new Date().toISOString() } } } })); true`);
const p8 = await until(`document.querySelector('${row(a3)} [data-status]')?.dataset.status === 'needs'`, 5000);
await ev(`window.dispatchEvent(new CustomEvent('acora:test-notify-click', { detail: { convId: '${a3.convId}' } })); true`);
const p8b = await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'auto:${a3.id}'`, 5000);
r.P8_상태판_알림 = !!p8 && !!p8b;
if (!r.P8_상태판_알림) console.log({ p8, p8b, st: await ev(`[...document.querySelectorAll('${PG} [data-autos-row] [data-status]')].map((e) => e.closest('[data-autos-row]').dataset.autosRow + ':' + e.dataset.status)`), tab: await ev(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab`), list: (await api('GET', `/api/convs?${Q}&surface=automation`)).convs?.map((c) => c.id), want: a3.convId });

// U9 (v19 · C4/Q8) [만들기] = 저장 안 된 초안 화면: 이름 빈 칸 · [저장]은 이름을 넣어야 나옴 · 오른쪽 = 대화 칸(아직 대화 없음) · 닫으면 Automation 안 남음 · [저장] 실패 = 오류 한 줄
//   초안 대화: 첫 말 = 일반 대화 (최근 대화에 일반 줄) → 이름 + workflow → [저장] = 그 대화가 이 Automation의 대화 (최근 줄이 Automation 줄로)
{
  const type = (sel, v) => ev(`(() => { const i = document.querySelector(${JSON.stringify(sel)}); if (!i) return false; const w = i.closest('[data-lmd]')?.cmView; if (w) { w.dispatch({ changes: { from: 0, to: w.state.doc.length, insert: ${JSON.stringify(v)} } }); return true; } Object.getOwnPropertyDescriptor(i instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set.call(i, ${JSON.stringify(v)}); i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await ev(`window.dispatchEvent(new CustomEvent('acora:open-page', { detail: { page: 'automations' } })); true`);
  await until(`!!document.querySelector('${PG} [data-autos-new]')`, 5000);
  const cnt = async () => ((await api('GET', `/api/automations?${Q}`)).automations || []).length, n0 = await cnt();
  await ev(`localStorage.setItem('acora.autoPanel', '1'); true`);
  await click(`${PG} [data-autos-new]`);
  const D = '[data-auto-tab="new"]';
  const d0 = await until(`(() => { const d = document.querySelector('${D}'); return d && d.offsetParent !== null && { name: d.querySelector('[data-auto-name]').value, when: !!d.querySelector('[data-auto-when]'), save: !!d.querySelector('[data-auto-create]'), chat: d.querySelector('[data-av-panel] [data-pc]')?.dataset.conv, inert: !!d.querySelector('[data-av-panel]')?.closest('[inert]'), ed: !!d.querySelector('[data-plan-editor]'), tab: document.querySelector('[data-k~=aw-tab][data-k~=on]')?.textContent }; })()`, 5000);
  await type(`${D} [data-auto-name]`, '손으로 만든 것' + tag); await until(`!!document.querySelector('${D} [data-auto-create]')`, 3000); await click(`${D} [data-auto-create]`); // 언제·단계가 없는 그림 = 서버 검사 오류 한 줄
  const err1 = await until(`document.querySelector('${D} [data-auto-err]')?.textContent`, 5000), n1 = await cnt();
  await click('[data-k~=aw-tab][data-k~=on] [data-k~=x]'); // 안 저장하고 닫음
  const closed = await until(`!document.querySelector('${D}')`, 4000), left = await ev(`Object.keys(JSON.parse(localStorage.getItem('acora.planDrafts.v1') || '{}')).includes('auto:new')`);
  // 그림은 이 PC 초안 저장에 넣어 둠 (편집기가 여는 길 그대로) → [만들기] → 오른쪽에 첫 말 → 이름 → [저장]
  await ev(`(() => { const all = JSON.parse(localStorage.getItem('acora.planDrafts.v1') || '{}'); all['auto:new'] = { plan: ${JSON.stringify(plan('05:45'))}, at: Date.now() }; localStorage.setItem('acora.planDrafts.v1', JSON.stringify(all)); return true; })()`);
  await ev(`window.dispatchEvent(new CustomEvent('acora:open-page', { detail: { page: 'automations' } })); true`); await until(`!!document.querySelector('${PG} [data-autos-new]')`, 5000);
  await click(`${PG} [data-autos-new]`);
  const start2 = await until(`!!document.querySelector('${D} [data-plan-editor] [data-plan-start] [data-k~=pl-when][data-k~=set]') && document.querySelector('${D} [data-av-panel] [data-pc]')?.dataset.conv === ''`, 6000);
  await type(`${D} [data-av-panel] [data-pc-input]`, '매일 아침 뉴스 요약 자동화를 만들자'); await click(`${D} [data-av-panel] [data-pc-send]`);
  const conv2 = await until(`document.querySelector('${D} [data-av-panel] [data-pc]')?.dataset.conv || ''`, 6000);
  const plain2 = conv2 && await until(`(() => { const e = document.querySelector('[data-k~=aw-side] [data-conv="${conv2}"]'); return !!e && !e.dataset.convAuto; })()`, 5000);
  await shot('autos_u9_draft.png');
  await type(`${D} [data-auto-name]`, '손으로 만든 것' + tag); await until(`!!document.querySelector('${D} [data-auto-create]')`, 3000); await click(`${D} [data-auto-create]`);
  const made = await until(`(() => { const t = document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab || ''; return /^auto:AUTO-/.test(t) && !document.querySelector('${D}') && t; })()`, 8000);
  const got = ((await api('GET', `/api/automations?${Q}`)).automations || []).find((a) => a.title === '손으로 만든 것' + tag);
  const kept2 = made && await until(`document.querySelector('[data-pane="${made}"] [data-av-panel] [data-pc]')?.dataset.conv === '${conv2}' && document.querySelector('[data-k~=aw-side] [data-conv="${conv2}"]')?.dataset.convAuto === '${got?.id}'`, 6000);
  r.U9_만들기_초안_저장 = !!d0 && d0.name === '' && !d0.when && !d0.save && d0.chat === '' && !d0.inert && d0.ed && !!err1 && n1 === n0 && !!closed && !left && !!start2 && !!made && made === `auto:${got?.id}` && got?.when?.rules?.[0]?.at === '05:45' && (await cnt()) === n0 + 1;
  r.U9b_초안_대화_이어짐 = !!conv2 && !!plain2 && got?.convId === conv2 && !!kept2;
  if (!r.U9_만들기_초안_저장 || !r.U9b_초안_대화_이어짐) console.log({ d0, err1, n0, n1, closed, left, start2, conv2, plain2, made, got, kept2 });
}

ws.close();
const keys = Object.keys(r), ok = keys.filter((k) => r[k]);
for (const k of keys) console.log(`${r[k] ? 'PASS' : 'FAIL'} ${k}`);
console.log(`\n${ok.length}/${keys.length} 통과`);
process.exit(ok.length === keys.length ? 0 : 1);
