// 채팅 위젯 화면 시험 (CDP, headless Edge): ```widget JSON → 앱 부품 (chart·table·image) · 오류면 코드 + 한 줄 오류
// · 바깥 주소 이미지는 그리지 않고 이름만 · 코드 보기 · 옛 workflow 위젯·'보드에 올리기'는 11-28 제거 (옛 글의 workflow 위젯 = 모르는 종류 오류)
// 실서버(4200)에 쓰지 말 것. tests/run.mjs가 띄운 시험 서버(가짜 claude) + 시험 창에서 실행 (dist 서빙: 쓰기 API가 같은 출처여야 함)
//   실행: BASE=http://localhost:4315 CDP_PORT=9338 [SHOTS=docs/shots/widget] node tests/widget_ui.mjs
// 시험 고리: localStorage 'acora.test' === '1' + window 'acora:test-msg' {convId, msg} (AgentWorkspace ConvPane)
import fs from 'node:fs';
import path from 'node:path';
import { reduceMotionOn } from './reduce-motion.mjs';
const BASE = process.env.BASE || `http://localhost:${process.env.TEST_PORT || 4315}`, SHOTS = process.env.SHOTS;
if (/:4200\b/.test(BASE) || /:4310\b/.test(BASE)) throw new Error('실서버(4200)·앱(4310)에는 실행하지 않음');
const pages = await (await fetch(`http://127.0.0.1:${process.env.CDP_PORT || process.env.TEST_CDP || 9338}/json`)).json();
const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let n = 0; const wait = new Map();
const reqs = []; // 창이 보낸 요청 주소 (바깥 이미지 요청이 없는지)
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } if (d.method === 'Network.requestWillBeSent') reqs.push(d.params.request.url); });
const call = (method, params = {}) => new Promise((r) => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (js) => { const r = await call('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) console.log('JS 오류', r.result.exceptionDetails.exception?.description); return r.result.result?.value; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (js, ms = 8000) => { for (let t = 0; t < ms; t += 200) { const v = await ev(js); if (v) return v; await sleep(200); } return ev(js); };
const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const r = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${SHOTS}/${name}`, Buffer.from(r.result.data, 'base64')); };
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)
await call('Network.enable');

// 준비: agent · 대화 · 자료 그림 1장
const ME = '@나';
const AG = (await api('POST', '/api/agents', { as: ME, name: '위젯' + Date.now().toString(36).slice(-4), role: '', visibility: 'public' })).agent;
const conv = (await api('POST', '/api/convs', { as: ME, projectId: AG.id })).conv;
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
// 옛 자료 그림 = 작업 폴더 '자료' 폴더에 그대로 있는 파일 (12-02 F11: 옛 자료 API 없앰, 옛 글의 링크는 작업 폴더 파일 API로 읽음)
const up = await api('GET', `/api/agents/${AG.id}/work?as=${encodeURIComponent(ME)}`);
if (up.root?.abs) { fs.mkdirSync(path.join(up.root.abs, '자료'), { recursive: true }); fs.writeFileSync(path.join(up.root.abs, '자료', 'dot.png'), Buffer.from(PNG, 'base64')); }
r.준비 = !!AG && !!conv && !!up.root?.abs;
if (!r.준비) { console.log({ AG, conv, up }); process.exit(1); }

const fence = (o) => ['```widget', typeof o === 'string' ? o : JSON.stringify(o, null, 1), '```'].join('\n');
const CHART = { type: 'chart', title: '월별 매출', data: { kind: 'bar', labels: ['1월', '2월', '3월'], series: [{ name: '매출', values: [3, 5, 4] }, { name: '비용', values: [2, 2, 3] }] } };
const TABLE = { type: 'table', title: '거래처', data: { columns: ['이름', '지역', '금액'], rows: [['가나상사', '서울', 1200], ['다라무역', '부산', 900]] } };
const FLOW = { type: 'workflow', data: { id: 'WF-old' } }; // 옛 글의 연결도 위젯
const IMG = { type: 'image', title: '자료 그림', data: { src: `/api/projects/${AG.id}/files/dot.png` } };
const EXT = { type: 'image', title: '바깥 그림', data: { src: 'https://example.com/cat.png' } };
const msgs = {
  MW1: ['위젯 넷이에요.', fence(CHART), '', fence(TABLE), '', fence(FLOW), '', fence(IMG)].join('\n'),
  MW2: ['바깥 그림', fence(EXT)].join('\n'),
  MW3: ['틀린 것', fence('{"type":"chart", data: oops}'), '', fence({ type: 'map', data: { x: 1 } }), '', '```json', '{"type":"chart"}', '```'].join('\n'),
};

await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.setItem('acora.test', '1'); true`);
await go(`${BASE}/?mode=agent`);
await ev(`window.dispatchEvent(new CustomEvent('mmp:open-conv', { detail: { id: ${JSON.stringify(conv.id)} } })); true`);
const pane = `[data-pane="conv:${conv.id}"]`;
r.대화탭 = !!(await until(`document.querySelector('${pane}')?.style.display === 'flex'`));
for (const [id, text] of Object.entries(msgs)) await ev(`window.dispatchEvent(new CustomEvent('acora:test-msg', { detail: { convId: ${JSON.stringify(conv.id)}, msg: { id: '${id}', authorType: 'agent', author: 'AI', text: ${JSON.stringify(text)}, steps: [] } } })); true`);
const m1 = `${pane} [data-msg="MW1"]`, m2 = `${pane} [data-msg="MW2"]`, m3 = `${pane} [data-msg="MW3"]`;
r.글표시 = !!(await until(`!!document.querySelector('${m3}')`));

// 1. chart: 앱 Chart.js로 canvas에 그림 (iframe 아님) + 제목
const chart = `${m1} .cm-wg[data-widget="chart"]`;
r.차트 = !!(await until(`(() => { const c = document.querySelector('${chart} canvas[data-drawn="1"]'); return !!c && c.getBoundingClientRect().height > 100; })()`, 10000));
r.차트iframe없음 = await ev(`!document.querySelector('${chart} iframe')`);
r.차트제목 = await ev(`document.querySelector('${chart} .cm-art-title')?.textContent === '월별 매출'`);
// 2. table: 머리 3칸 · 줄 2개 · 숫자 오른쪽 정렬·천 단위
const table = `${m1} .cm-wg[data-widget="table"]`;
r.표 = await ev(`document.querySelectorAll('${table} thead th').length === 3 && document.querySelectorAll('${table} tbody tr').length === 2`);
r.표숫자 = await ev(`(() => { const td = document.querySelector('${table} tbody tr td.n'); return !!td && td.textContent === '1,200'; })()`);
// 3. 옛 workflow 위젯(연결도 Automation, 11-28 제거): 모르는 종류 → 코드 + 한 줄 오류 (그림·열기 없음)
r.옛연결도_오류 = await ev(`(() => { const e = document.querySelector('${m1} [data-widget-error]'); return !!e && e.querySelector('.cm-art-err').textContent.includes('모르는 위젯 종류: workflow') && !document.querySelector('${m1} [data-wf-node], ${m1} [data-wg-openwf]'); })()`);
// 4. image: 앱 안 파일은 그림 (옛 자료 링크 → 작업 폴더 '자료' 폴더 파일)
const img = `${m1} .cm-wg[data-widget="image"]`;
r.이미지 = !!(await until(`(() => { const i = document.querySelector('${img} img'); return !!i && i.complete && i.naturalWidth === 1 && i.getAttribute('src').startsWith('/api/agents/${AG.id}/work/file?'); })()`));
await shot('1_widgets.png');
// 5. 바깥 주소 이미지: 그리지 않고 이름만, 요청도 없음
const ext = `${m2} .cm-wg[data-widget="image"]`;
r.바깥이미지막힘 = !!(await until(`!!document.querySelector('${ext} [data-widget-blocked]') && !document.querySelector('${ext} img') && document.querySelector('${ext} [data-widget-blocked]').textContent.includes('cat.png')`));
r.바깥요청없음 = !reqs.some((u) => u.includes('example.com'));
// 6. 오류: JSON 오류·모르는 종류 → 코드 그대로 + 한 줄 오류. 다른 언어 펜스는 그대로 코드
r.오류2개 = await ev(`document.querySelectorAll('${m3} [data-widget-error]').length === 2`);
r.JSON오류 = await ev(`(() => { const e = document.querySelectorAll('${m3} [data-widget-error]')[0]; return !!e && e.querySelector('.cm-art-err').textContent.includes('JSON 형식 오류') && e.querySelector('.cm-art-code').textContent.includes('data: oops'); })()`);
r.종류오류 = await ev(`(() => { const e = document.querySelectorAll('${m3} [data-widget-error]')[1]; return !!e && e.querySelector('.cm-art-err').textContent.includes('모르는 위젯 종류: map') && e.querySelector('.cm-art-code').textContent.includes('"map"'); })()`);
r.json펜스그대로 = await ev(`!!document.querySelector('${m3} .cm-md pre code') && document.querySelectorAll('${m3} .cm-wg').length === 2`);
await shot('2_errors.png');
// 6-1. 테마 전달: ```artifact srcdoc의 <html data-theme> = 앱 테마, 앱 테마를 바꾸면 다시 그림
await ev(`window.dispatchEvent(new CustomEvent('acora:test-msg', { detail: { convId: ${JSON.stringify(conv.id)}, msg: { id: 'MW4', authorType: 'agent', author: 'AI', text: ${JSON.stringify('```artifact title="테마"\n<!DOCTYPE html><html><body>t</body></html>\n```')}, steps: [] } } })); true`);
const art = `${pane} [data-msg="MW4"] .cm-art-frame`;
const theme0 = await ev(`document.documentElement.dataset.theme || ''`);
await ev(`delete document.documentElement.dataset.theme; true`);
r.테마어두움 = !!(await until(`(document.querySelector('${art}')?.getAttribute('srcdoc') || '').includes('data-theme="dark"')`));
await ev(`document.documentElement.dataset.theme = 'light'; true`);
r.테마밝음 = !!(await until(`(document.querySelector('${art}')?.getAttribute('srcdoc') || '').includes('data-theme="light"')`));
await ev(`${theme0 ? `document.documentElement.dataset.theme = '${theme0}'` : 'delete document.documentElement.dataset.theme'}; true`);
// 7. 코드 보기 토글
await click(`${chart} [data-wg-code]`);
r.코드보기 = !!(await until(`(document.querySelector('${chart} .cm-art-code')?.textContent || '').includes('"kind": "bar"') && !document.querySelector('${chart} canvas')`));
await click(`${chart} [data-wg-code]`);
r.코드닫기 = !!(await until(`!!document.querySelector('${chart} canvas[data-drawn="1"]')`, 10000));
// 8. '보드에 올리기' 없음 (보드 제거, 11-28)
r.보드버튼없음 = await ev(`!document.querySelector('${pane} [data-wg-board], ${pane} [data-wg-added]')`);
// 9. (v4 R3) 도구 줄 자리 = 늘 위젯 칸 안: 카드 = 위 머리 · 생성형 UI(bare) = 칸 안 아래 → 앞 메시지와 겹치지 않음 (마우스를 올려 보일 때도)
await ev(`window.dispatchEvent(new CustomEvent('acora:test-msg', { detail: { convId: ${JSON.stringify(conv.id)}, msg: { id: 'MW5', authorType: 'human', author: '나', text: '앞 메시지' } } })); true`);
await ev(`window.dispatchEvent(new CustomEvent('acora:test-msg', { detail: { convId: ${JSON.stringify(conv.id)}, msg: { id: 'MW6', authorType: 'agent', author: 'AI', text: ${JSON.stringify(['```ui', JSON.stringify({ bundle: 'metrics', items: [{ label: '게시물', value: '412' }] }), '```'].join('\n'))}, steps: [] } } })); true`);
const m6 = `${pane} [data-msg="MW6"]`;
await until(`!!document.querySelector('${m6} .cm-wg.bare [data-wg-code]')`);
const w6 = await ev(`(() => { const e = document.querySelector('${m6}'); e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return { x: b.left + 40, y: b.top + 10 }; })()`);
await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: w6.x, y: w6.y, button: 'none' });
const bar9 = await until(`(() => { const box = document.querySelector('${m6} .cm-wg.bare'), bar = box.querySelector(':scope > [data-wg-bar]'), prev = document.querySelector('${pane} [data-msg="MW5"]');
  if (+getComputedStyle(bar).opacity !== 1) return null; const r = (e) => e.getBoundingClientRect(), b = r(bar), x = r(box), p = r(prev);
  return { last: box.lastElementChild === bar, inside: b.top >= x.top - 0.5 && b.bottom <= x.bottom + 0.5, belowPrev: b.top >= p.bottom, belowBody: b.top >= r(box.firstElementChild).bottom - 0.5 }; })()`, 3000);
const card9 = await ev(`(() => { const box = document.querySelector('${chart}'), bar = box.querySelector(':scope > [data-wg-bar]'); return box.firstElementChild === bar && bar.getBoundingClientRect().top >= box.getBoundingClientRect().top; })()`);
await shot('3_bar_place.png');
r.도구줄_칸안 = !!bar9 && bar9.last && bar9.inside && bar9.belowPrev && bar9.belowBody && card9;
if (!r.도구줄_칸안) console.log({ bar9, card9 });

console.log(r);
const bad = Object.entries(r).filter(([, v]) => v !== true);
console.log(bad.length ? `실패 ${bad.length}: ${bad.map(([k]) => k).join(', ')}` : '모두 통과');
console.log(`${Object.keys(r).length - bad.length}/${Object.keys(r).length} ${bad.length ? 'FAIL' : 'PASS'}`); // run.mjs가 세는 줄
ws.close();
process.exit(bad.length ? 1 : 0);
