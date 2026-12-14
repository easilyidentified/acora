// 대화 속 요소 → 아티팩트로 저장 시험 (T5 V6, CDP headless Edge). 설계 docs/specs/ai-elements-design-v0.md 5절
// 저장 = 보통 HTML 아티팩트 (요소 JSON + /lib/acora-ui.js) → 목록에 뜸(source) → 열면 같은 요소(선 차트 svg · 표 정렬 · 할 일 체크) → 체크는 Acora.data (다시 열어도 그대로)
// · T5 V7 더 많은 요소(차트 7 + 달력·칸반·이름·값·탭·접기·꼬리표)도 아티팩트 안에서 그림 · 칸반 옮긴 것 = Acora.data (닫고 다시 열어도)
// · 대화 상자 '저장됨' = 목록의 source 하나 → 누르면 그 아티팩트 창 · 아티팩트를 지우면 '저장됨'이 사라짐 · plain 상자(할 일 묶음)는 저장 단추 없음 · 아티팩트 안 = 저장 단추·보내기 단추 없음 · 테마 밝음·어두움
// 실서버(4200)에 쓰지 말 것. tests/run.mjs가 띄운 시험 서버 + 시험 창 (dist 서빙: 먼저 npx vite build → dist/lib/acora-ui.js)
//   실행: BASE=http://localhost:4315 CDP_PORT=9338 [SHOTS=…] node tests/viz_save_ui.mjs
import fs from 'node:fs';
import { reduceMotionOn } from './reduce-motion.mjs';
const BASE = process.env.BASE || `http://localhost:${process.env.TEST_PORT || 4315}`, SHOTS = process.env.SHOTS;
if (/:4200\b/.test(BASE) || /:4310\b/.test(BASE)) throw new Error('실서버(4200)·앱(4310)에는 실행하지 않음');
const pages = await (await fetch(`http://127.0.0.1:${process.env.CDP_PORT || process.env.TEST_CDP || 9338}/json`)).json();
const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let n = 0; const wait = new Map(), frames = new Map(); // sessionId → url (격리 iframe이 별도 프로세스면 따로 붙음)
ws.addEventListener('message', (m) => {
  const d = JSON.parse(m.data);
  if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); }
  if (d.method === 'Target.attachedToTarget' && d.params.targetInfo.type === 'iframe') frames.set(d.params.sessionId, { tid: d.params.targetInfo.targetId, url: d.params.targetInfo.url });
  if (d.method === 'Target.detachedFromTarget') frames.delete(d.params.sessionId);
  if (d.method === 'Target.targetInfoChanged') for (const v of frames.values()) if (v.tid === d.params.targetInfo.targetId) v.url = d.params.targetInfo.url;
});
const call = (method, params = {}, sessionId) => new Promise((r) => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
const ev = async (js) => { const r = await call('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('JS 오류', r.result.exceptionDetails.exception?.description); return r.result?.result?.value; };
// 아티팩트 iframe 안에서 실행 (별도 프로세스면 그 세션, 아니면 그 틀의 격리 세계 — DOM·이벤트는 같음)
async function frameEv(part, js) {
  for (const [s, { url: u }] of frames) if (u.includes(part)) { const r = await call('Runtime.evaluate', { expression: js, returnByValue: true }, s); if (r.result?.result) return r.result.result.value; }
  const tree = (await call('Page.getFrameTree')).result?.frameTree;
  const find = (t) => (t?.frame?.url?.includes(part) ? t.frame : (t?.childFrames || []).map(find).find(Boolean));
  const f = find(tree); if (!f) return undefined;
  const w = (await call('Page.createIsolatedWorld', { frameId: f.id, worldName: 'acora-test' })).result; if (!w) return undefined;
  return (await call('Runtime.evaluate', { expression: js, contextId: w.executionContextId, returnByValue: true })).result?.result?.value;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 10000) => { for (let t = 0; t < ms; t += 250) { const v = await fn(); if (v) return v; await sleep(250); } return fn(); };
const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const r = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${SHOTS}/${name}`, Buffer.from(r.result.data, 'base64')); };
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const hover = async (sel) => { const p = await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return { x: b.left + 40, y: b.top + 40 }; })()`); if (p) await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y, button: 'none' }); await sleep(400); };
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call);
await call('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });

// 준비: agent · 대화 · 요소 글 셋 (선 차트 묶음 · 표+할 일 조각 직접 배치(Column = save 상자) · 할 일 묶음(plain 상자))
const ME = '@나', meQ = encodeURIComponent(ME);
const AG = (await api('POST', '/api/agents', { as: ME, name: '요소저장' + Date.now().toString(36).slice(-4), role: '', visibility: 'public' })).agent;
const conv = (await api('POST', '/api/convs', { as: ME, projectId: AG.id })).conv;
r.준비 = !!AG && !!conv;
if (!r.준비) process.exit(1);
const ui = (o) => ['```ui', JSON.stringify(o), '```'].join('\n');
const LINE = { bundle: 'chart', kind: 'line', title: '방문 추이', labels: ['1월', '2월', '3월'], series: [{ name: '방문', values: [3, 7, 5] }] };
const MIX = { components: [{ id: 'root', component: 'Column', children: ['tb', 'ck'] },
  { id: 'tb', component: 'SortTable', title: '결제', columns: ['어디', '금액'], rows: [['가', 30], ['나', 10], ['다', 20]] },
  { id: 'ck', component: 'Checklist', title: '할 일', items: ['한도 확인', '구독 정리'] }] };
const TODO = { bundle: 'checklist', title: '이번 주', items: ['하나', '둘'] };
const ch = (id, kind, labels, series) => ({ id, component: 'Chart', kind, labels, series });
const NEW = { components: [{ id: 'root', component: 'Column', children: ['kb', 'tb', 'ac', 'ca', 'kv', 'bd', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7'] },
  { id: 'kb', component: 'Kanban', columns: [{ title: '할 일', items: ['견적'] }, { title: '끝', items: [] }] },
  { id: 'tb', component: 'Tabs', labels: ['A', 'B'], children: ['t1', 't2'] }, { id: 't1', component: 'Text', text: '가' }, { id: 't2', component: 'Text', text: '나' },
  { id: 'ac', component: 'Accordion', labels: ['질문'], children: ['a1'] }, { id: 'a1', component: 'Text', text: '답' },
  { id: 'ca', component: 'Calendar', month: '2026-12', events: [{ date: '2026-12-16', title: '마감' }] }, { id: 'kv', component: 'KeyValue', items: [['상대', '가나']] }, { id: 'bd', component: 'Badges', items: ['A', 'B'] },
  ch('c1', 'area', ['a', 'b'], [{ name: 's', values: [1, 2] }]), ch('c2', 'radar', ['a', 'b', 'c'], [{ name: 's', values: [1, 2, 3] }]), ch('c3', 'combo', ['a', 'b'], [{ name: 'x', values: [1, 2] }, { name: 'y', values: [3, 1] }]),
  ch('c4', 'funnel', ['a', 'b'], [{ name: '', values: [5, 2] }]), ch('c5', 'treemap', ['a', 'b'], [{ name: '', values: [5, 2] }]), ch('c6', 'scatter', ['p', 'q'], [{ name: 'x', values: [1, 2] }, { name: 'y', values: [2, 1] }]),
  ch('c7', 'heatmap', ['a', 'b'], [{ name: 'r', values: [1, 2] }])] };
const msgs = { MV1: ['추이예요.', ui(LINE)].join('\n'), MV2: ui(MIX), MV3: ui(TODO), MV4: ui(NEW) };

await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.setItem('acora.test', '1'); true`);
await go(`${BASE}/?mode=agent`);
await ev(`window.dispatchEvent(new CustomEvent('mmp:open-conv', { detail: { id: ${JSON.stringify(conv.id)} } })); true`);
const pane = `[data-pane="conv:${conv.id}"]`;
r.대화탭 = !!(await until(() => ev(`document.querySelector('${pane}')?.style.display === 'flex'`)));
for (const [id, text] of Object.entries(msgs)) await ev(`window.dispatchEvent(new CustomEvent('acora:test-msg', { detail: { convId: ${JSON.stringify(conv.id)}, msg: { id: '${id}', authorType: 'agent', author: 'AI', text: ${JSON.stringify(text)}, steps: [] } } })); true`);
const b1 = `${pane} [data-msg="MV1"] [data-viz-box]`, b2 = `${pane} [data-msg="MV2"] [data-viz-box]`, m3 = `${pane} [data-msg="MV3"]`;
r.요소표시 = !!(await until(() => ev(`!!document.querySelector('${b1} [data-chart-line]') && !!document.querySelector('${b2} [data-el=checklist]') && !!document.querySelector('${m3} [data-el=checklist]')`)));

// 1. 저장 전: save 상자 = 저장 단추(저장됨 아님) · plain 상자 = 저장 단추 없음
r.저장단추 = await ev(`!!document.querySelector('${b1} [data-viz-save]:not([data-viz-saved])') && !!document.querySelector('${b2} [data-viz-save]:not([data-viz-saved])') && !document.querySelector('${m3} [data-viz-save]')`);
await hover(b1); await shot('1_chat_before_save.png');

// 1b. 대화에서 먼저 고친 값(할 일 둘째 체크)은 저장 때 아티팩트로 같이 감 (12-14 주인: 보이는 그대로 저장)
await click(`${b2} [data-check-item="1"]`);
r.대화_체크 = !!(await until(() => ev(`document.querySelector('${b2} [data-check-item="1"]')?.getAttribute('aria-checked') === 'true'`)));

// 2. 저장 → 목록에 뜸 (source · 제목 = 요소 제목, 없으면 기본 이름) → 대화 상자 '저장됨'
await click(`${b1} [data-viz-save]`); await click(`${b2} [data-viz-save]`);
r.저장됨표시 = !!(await until(() => ev(`!!document.querySelector('${b1} [data-viz-saved]') && !!document.querySelector('${b2} [data-viz-saved]')`)));
const arr = (await api('GET', `/api/dashboards?as=${meQ}`)).dashboards || [];
const A1 = arr.find((x) => x.source?.msgId === 'MV1'), A2 = arr.find((x) => x.source?.msgId === 'MV2');
r.목록_source = !!A1 && !!A2 && A1.source.convId === conv.id && A1.source.index === 1 && A2.source.index === 0 && A1.kind === 'html' && A1.title === '방문 추이' && A2.title === '화면 요소';
if (!r.목록_source) console.log(arr);
const html = (await api('GET', `/api/dashboards/${A1?.id}?as=${meQ}`)).html || '';
r.보통HTML = html.includes('/lib/acora-ui.js') && html.includes('id="acora-el"');
await hover(b1); await shot('2_chat_after_save.png');

// 3. '저장됨' 누름 → 그 아티팩트 창 (결과 카드와 같은 길) → 같은 요소: 표 정렬 · 할 일 체크 · 저장 단추·보내기 단추 없음
await click(`${b2} [data-viz-saved]`);
const win2 = `[data-dash-win="${A2?.id}"]`, raw2 = `/api/dashboards/${A2?.id}/raw`;
r.창열림 = !!(await until(() => ev(`!!document.querySelector('${win2} iframe')`)));
r.아티팩트_그림 = !!(await until(() => frameEv(raw2, `!!document.querySelector('[data-el=table]') && !!document.querySelector('[data-check-item]')`), 15000));
r.대화값_옮겨짐 = await frameEv(raw2, `document.querySelector('[data-check-item="1"]')?.getAttribute('aria-checked') === 'true' && document.querySelector('[data-check-item="0"]')?.getAttribute('aria-checked') === 'false'`);
const col0 = `[...document.querySelectorAll('[data-table-row]')].map((tr) => tr.cells[1].textContent).join(',')`;
const before = await frameEv(raw2, col0);
await frameEv(raw2, `document.querySelector('[data-sort-col="1"]').click(); true`);
const after = await until(() => frameEv(raw2, `(() => { const v = ${col0}; return v !== ${JSON.stringify(before)} ? v : null; })()`));
r.표정렬 = before === '30,10,20' && after === '10,20,30';
await frameEv(raw2, `document.querySelector('[data-check-item="0"]').click(); true`);
r.체크 = !!(await until(() => frameEv(raw2, `document.querySelector('[data-check-item="0"]')?.getAttribute('aria-checked') === 'true'`)));
r.아티팩트안_단추없음 = await frameEv(raw2, `!document.querySelector('[data-viz-save]') && [...document.querySelectorAll('[data-el-send]')].every((b) => !b.offsetParent)`);
const data = await until(async () => { const d = await api('GET', `/api/dashboards/${A2?.id}/data?as=${meQ}`); const row = (d.rows || []).find((x) => x.key === 'el'); return row?.state?.ok?.['0'] === true ? d : null; });
r.데이터칸에_남음 = !!data && data.rows.filter((x) => x.key === 'el').length === 1;

// 4. 테마: 아티팩트 = 앱 테마 (<html data-theme>) · 바탕 = 토큰 box
const theme0 = await ev(`document.documentElement.dataset.theme || ''`);
const bgs = {};
for (const th of ['light', 'dark']) {
  await ev(`${th === 'light' ? `document.documentElement.dataset.theme = 'light'` : 'delete document.documentElement.dataset.theme'}; true`);
  bgs[th] = await until(() => frameEv(raw2, `(() => { if (document.documentElement.dataset.theme !== '${th}' || !document.querySelector('[data-check-item]')) return null;
    const p = document.createElement('div'); p.style.background = 'var(--a-box)'; document.body.appendChild(p); const c = getComputedStyle(p).backgroundColor; p.remove();
    return getComputedStyle(document.body).backgroundColor === c && c !== 'rgba(0, 0, 0, 0)' ? c : null; })()`), 15000);
  await sleep(600); await shot(`3_artifact_${th}.png`);
}
r.테마_밝음어두움 = !!bgs.light && !!bgs.dark && bgs.light !== bgs.dark;
if (!r.테마_밝음어두움) console.log(bgs);
await ev(`${theme0 ? `document.documentElement.dataset.theme = '${theme0}'` : 'delete document.documentElement.dataset.theme'}; true`);

// 5. 닫고 다시 열기 → 체크 그대로 (Acora.data)
await click(`${win2} [data-art-back]`);
await until(() => ev(`!document.querySelector('${win2}')`));
await click(`${b2} [data-viz-saved]`);
r.다시열어도_체크 = !!(await until(() => frameEv(raw2, `document.querySelector('[data-check-item="0"]')?.getAttribute('aria-checked') === 'true' && document.querySelector('[data-check-item="1"]')?.getAttribute('aria-checked') === 'true'`), 15000));

// 6. 선 차트 아티팩트 = svg 선 그림
await click(`${b1} [data-viz-saved]`);
r.차트_svg = !!(await until(() => frameEv(`/api/dashboards/${A1?.id}/raw`, `(() => { const s = document.querySelector('svg[data-chart-line]'); return !!s && s.querySelectorAll('path').length > 0 && s.getBoundingClientRect().height > 40; })()`), 15000));
await sleep(400); await shot('4_artifact_chart.png');

// 7. 아티팩트를 지우면 '저장됨'이 사라짐 (목록 하나가 원본)
const del = await api('DELETE', `/api/dashboards/${A2?.id}?as=${meQ}`);
r.지우면_저장됨사라짐 = del.status === 200 && !!(await until(() => ev(`!document.querySelector('${b2} [data-viz-saved]') && !!document.querySelector('${b2} [data-viz-save]') && !!document.querySelector('${b1} [data-viz-saved]')`)));

// 8. T5 V7 더 많은 요소: 저장 → 아티팩트 안에서 모두 그림 · 칸반 옮기기 → 닫고 다시 열어도 그대로 (Acora.data)
const b4 = `${pane} [data-msg="MV4"] [data-viz-box]`;
await click(`${b4} [data-viz-save]`);
const A4 = await until(async () => ((await api('GET', `/api/dashboards?as=${meQ}`)).dashboards || []).find((x) => x.source?.msgId === 'MV4'));
await until(() => ev(`!!document.querySelector('${b4} [data-viz-saved]')`)); await click(`${b4} [data-viz-saved]`);
const raw4 = `/api/dashboards/${A4?.id}/raw`, win4 = `[data-dash-win="${A4?.id}"]`;
const in4 = await until(() => frameEv(raw4, `(() => { const k = [...document.querySelectorAll('[data-chart-kind]')].map((e) => e.dataset.chartKind).join(), e = [...document.querySelectorAll('[data-el]')].map((x) => x.dataset.el).join();
  return k.split(',').length === 7 && !document.querySelector('[data-viz-broken]') ? { k, e } : null; })()`), 15000);
r.새요소_아티팩트안_그림 = in4?.k === 'area,radar,combo,funnel,treemap,scatter,heatmap' && in4.e === 'kanban,tabs,accordion,calendar,key-value,badges';
if (!r.새요소_아티팩트안_그림) console.log({ in4 });
await frameEv(raw4, `document.querySelector('[data-kan-move="right"]').click(); true`);
await sleep(900); await shot('5_artifact_new.png');
await click(`${win4} [data-art-back]`); await until(() => ev(`!document.querySelector('${win4}')`));
await click(`${b4} [data-viz-saved]`);
r.칸반_아티팩트_다시열어도 = !!(await until(() => frameEv(raw4, `document.querySelector('[data-kan-col="1"] [data-kan-card]')?.dataset.kanCard === '견적' && !document.querySelector('[data-kan-col="0"] [data-kan-card]')`), 15000));

console.log(r);
const bad = Object.entries(r).filter(([, v]) => v !== true);
console.log(bad.length ? `실패 ${bad.length}: ${bad.map(([k]) => k).join(', ')}` : '모두 통과');
console.log(`${Object.keys(r).length - bad.length}/${Object.keys(r).length} ${bad.length ? 'FAIL' : 'PASS'}`);
ws.close();
process.exit(bad.length ? 1 : 0);
