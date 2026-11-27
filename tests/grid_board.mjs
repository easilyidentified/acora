// 격자 보드 화면 시험 (CDP, headless Edge). react-grid-layout 칸 추가·옮기기·크기·저장·복원·SSE·12칸 상한·옛 자유 캔버스 숨김(데이터 그대로)
// 실서버(4200)에 쓰지 말 것: 시험 서버 + 시험 창을 먼저 띄운 뒤 실행 (tests/project_ui.mjs 머리말과 같은 방식)
//   실행: BASE=http://localhost:4315 CDP_PORT=9338 STORE=<시험 서버 저장소 사본 경로> [SHOTS=docs/shots/grid] node tests/grid_board.mjs
import fs from 'node:fs';
const BASE = process.env.BASE || `http://localhost:${process.env.TEST_PORT || 4315}`, SHOTS = process.env.SHOTS;
if (/:4200\b/.test(BASE)) throw new Error('실서버(4200)에는 실행하지 않음');
const pages = await (await fetch(`http://127.0.0.1:${process.env.CDP_PORT || process.env.TEST_CDP || 9338}/json`)).json();
const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let n = 0; const wait = new Map();
let failUrl = null; // 이 문자열이 든 요청은 500으로 답함 (Fetch 가로채기)
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); }
  if (d.method === 'Fetch.requestPaused') { const { requestId, request } = d.params;
    ws.send(JSON.stringify({ id: ++n, method: failUrl && request.url.includes(failUrl) ? 'Fetch.fulfillRequest' : 'Fetch.continueRequest',
      params: failUrl && request.url.includes(failUrl) ? { requestId, responseCode: 500, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from('{"ok":false,"error":"BOOM"}').toString('base64') } : { requestId } })); } });
const call = (method, params = {}) => new Promise((r) => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (js) => { const r = await call('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) console.log('JS 오류', r.result.exceptionDetails.exception?.description); return r.result.result?.value; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (js, ms = 8000) => { for (let t = 0; t < ms; t += 200) { const v = await ev(js); if (v) return v; await sleep(200); } return ev(js); };
const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const r = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${SHOTS}/${name}`, Buffer.from(r.result.data, 'base64')); };
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); const j = await r.json().catch(() => ({})); return Array.isArray(j) ? j : { status: r.status, ...j }; };
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const type = (sel, text) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, ${JSON.stringify(text)}); e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const enter = (sel) => ev(`document.querySelector(${JSON.stringify(sel)}).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`);
const rect = (sel) => ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect(); return r && { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
// 실제 마우스 입력으로 끌기 (react-draggable이 받는 mousedown → mousemove → mouseup)
const dragBy = async (x, y, dx, dy) => {
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  for (let i = 1; i <= 12; i++) { await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + (dx * i) / 12, y: y + (dy * i) / 12, button: 'left', buttons: 1 }); await sleep(30); }
  await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x + dx, y: y + dy, button: 'left', buttons: 0, clickCount: 1 });
};
const board = async (id) => (await api('GET', '/api/canvases')).canvases.find((c) => c.id === id);
const tiles = async (id) => (await board(id)).nodes.filter((x) => x.kind === 'dash');
// 보드 열기: 왼쪽 보드 목록이 없어졌으므로 앱 이벤트(채팅 링크와 같은 길)로 엶 → 주인 agent 묶음 탭
const openBoard = async (id) => { await ev(`window.dispatchEvent(new CustomEvent('mmp:open-board', { detail: { id: '${id}' } })); true`); return until(`document.querySelector('.aw-tab.on')?.dataset.tab === 'canvas:${id}'`); };
const r = {};

// 준비: 시험 프로젝트 + html 대시보드 2개
const pname = '보드시험' + Date.now().toString(36).slice(-4);
const pj = (await api('POST', '/api/agents', { as: '@나', name: pname, role: '보드 시험', visibility: 'public' })).agent;
const mk = (title, color) => api('POST', `/api/projects/${pj.id}/dashboards`, { as: '@나', kind: 'html', title,
  html: `<!doctype html><meta charset="utf-8"><body style="margin:0;font:14px sans-serif;padding:14px;background:${color}"><h3 style="margin:0 0 8px">${title}</h3><p id="js"></p><script>document.getElementById("js").textContent="스크립트 실행됨"</script>` });
const d1 = (await mk('매출 현황', '#f0faf6')).dashboard, d2 = (await mk('가입자 추이', '#f5f7ff')).dashboard;
r.준비 = !!pj && !!d1 && !!d2;
if (!r.준비) { console.log({ pj, d1, d2 }); process.exit(1); }
const readStore = () => JSON.parse(fs.readFileSync(process.env.STORE, 'utf8'));
const freeform = readStore().canvases.filter((c) => !c.mode); // 옛 자유 캔버스: 화면·목록에 안 보여야 하고 저장소엔 남아야 함

// 1. agent 페이지 보드 칸 '+' → '새 보드'로 바로 생김(그 agent 소속) → 머리 이름 눌러 바로 고치기 → 격자 보드 2개
await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); true`);
await go(`${BASE}/?mode=agent`);
await until(`!!document.querySelector('.aw-side [data-project="${pj.id}"]')`);
const ppane = `[data-pane="project:${pj.id}"]`;
const newBoard = async (name) => {
  const prev = await ev(`document.querySelector('.aw-tab.on')?.dataset.tab || ''`);
  await click(`.aw-side [data-project="${pj.id}"]`);
  await until(`!!document.querySelector('${ppane} [data-box="board"] .ag-newboard')`);
  await click(`${ppane} [data-box="board"] .ag-newboard`);
  const tab = await until(`(() => { const t = document.querySelector('.aw-tab.on')?.dataset.tab; return t && t !== '${prev}' && t.startsWith('canvas:') && document.querySelector('[data-pane="' + t + '"] .gb') && t.slice(7); })()`);
  const pn = `[data-pane="canvas:${tab}"]`;
  const dv = await until(`document.querySelector('${pn} .ag-inl.gb-name')?.textContent`);
  if (name) {
    await click(`${pn} .ag-inl.gb-name`);
    await until(`!!document.querySelector('${pn} input.ag-inl-in.gb-name')`);
    await type(`${pn} input.ag-inl-in.gb-name`, name);
    await enter(`${pn} input.ag-inl-in.gb-name`);
    await until(`(document.querySelector('${pn} .ag-inl.gb-name')?.textContent || '') === ${JSON.stringify(name)}`);
  }
  return { dv, id: tab };
};
const A = await newBoard('운영 대시보드'), B = await newBoard('');
const bA = await board(A.id), bB = await board(B.id);
r.보드만들기 = /^새 보드( [0-9]+)?$/.test(A.dv) && bA?.mode === 'grid' && bA.name === '운영 대시보드' && bB?.mode === 'grid' && /^새 보드( [0-9]+)?$/.test(bB.name) && bB.name === B.dv; // 기본 이름: 겹치면 '새 보드 2' …
if (!r.보드만들기) console.log({ A, B, bA: bA?.name, bB: bB?.name });
// 1a. agent 안에서 만든 보드 = 그 agent 소속(agentId) · 탭은 그 agent 묶음 · agent 페이지 보드 칸에 보임 · 왼쪽에 보드 목록 없음
await click(`.aw-side [data-project="${pj.id}"]`);
r.보드_agent소속 = bA?.agentId === pj.id && bB?.agentId === pj.id
  && !!(await until(`!!document.querySelector('${ppane} [data-box="board"] .ag-boardrow[data-canvas="${A.id}"]') && !!document.querySelector('${ppane} [data-box="board"] .ag-boardrow[data-canvas="${B.id}"]')`))
  && !(await ev(`!!document.querySelector('.aw-side [data-canvas]') || [...document.querySelectorAll('.aw-side .aw-cap')].some((e) => e.textContent.trim() === '보드') || !!document.querySelector('[data-new="board"]')`));
if (!r.보드_agent소속) console.log({ bA, bB });
await click(`${ppane} .ag-boardrow[data-canvas="${B.id}"]`);
await until(`document.querySelector('.aw-tab.on')?.dataset.tab === 'canvas:${B.id}'`);
// 보드 이름 바로 고치기: 빈 이름 → 빨간 한 줄, Esc → 원래대로 (서버 이름 그대로)
{
  const pn = `[data-pane="canvas:${B.id}"]`;
  await click(`${pn} .ag-inl.gb-name`);
  await until(`!!document.querySelector('${pn} input.ag-inl-in.gb-name')`);
  await type(`${pn} input.ag-inl-in.gb-name`, '   ');
  await enter(`${pn} input.ag-inl-in.gb-name`);
  const er = await until(`document.querySelector('${pn} .ag-err')?.textContent`);
  await shot('0_board_rename_error.png');
  await ev(`document.querySelector('${pn} input.ag-inl-in.gb-name').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  const back = await until(`document.querySelector('${pn} .ag-inl.gb-name')?.textContent`);
  r.보드이름_오류 = !!er && back === B.dv && (await board(B.id)).name === B.dv;
  if (!r.보드이름_오류) console.log({ er, back });
}
// 빈 보드 안내
r.빈보드안내 = !!(await until(`!!document.querySelector('[data-pane="canvas:${B.id}"] .gb-empty')`));
await shot('1_empty_board.png');

// 2. 보드 A: ＋ 칸 추가 → 고르기 ("프로젝트 · 제목") → 칸 2개 (4×3, 아래에 붙음)
await openBoard(A.id);
const paneA = `[data-pane="canvas:${A.id}"]`;
const pickAdd = async (dash) => {
  await click(`${paneA} .gb-add`);
  await until(`!!document.querySelector('${paneA} .gb-pick [data-dash="${dash.id}"]')`);
  const label = await ev(`document.querySelector('${paneA} .gb-pick [data-dash="${dash.id}"]').textContent`);
  await click(`${paneA} .gb-pick [data-dash="${dash.id}"]`);
  return label;
};
await click(`${paneA} .gb-add`);
await until(`!!document.querySelector('${paneA} .gb-pick [data-dash]')`);
await shot('2_picker.png');
await click(`${paneA} .gb-add`); // 닫기
const label = await pickAdd(d1); await pickAdd(d2);
await until(`document.querySelectorAll('${paneA} .gb-tile').length === 2`);
await sleep(800);
let ts = await tiles(A.id);
const t1 = ts.find((x) => x.data.dashboardId === d1.id), t2 = ts.find((x) => x.data.dashboardId === d2.id);
r.칸추가 = label.includes(`${pname} · 매출 현황`) && ts.length === 2 && t1?.w === 4 && t1?.h === 3 && t2?.y === 3 && t2?.x === 0;
if (!r.칸추가) console.log({ label, ts });
const fr = await until(`(() => { const f = document.querySelector('${paneA} [data-tile="${t1.id}"] iframe'); return f && { sb: f.getAttribute('sandbox'), src: f.getAttribute('src') }; })()`);
const head = await ev(`document.querySelector('${paneA} [data-tile="${t1.id}"] .gb-head').textContent`);
r.칸본문 = fr?.sb === 'allow-scripts' && fr.src.includes(`/api/dashboards/${d1.id}/raw`) && head.includes('매출 현황') && head.includes(pname);
// 추가된 대시보드는 고르기에서 막힘
await click(`${paneA} .gb-add`);
r.중복막힘 = !!(await until(`document.querySelector('${paneA} .gb-pick [data-dash="${d1.id}"]')?.disabled === true`));
await click(`${paneA} .gb-add`);

// 3. 옮기기: 칸 2 머리를 오른쪽 위로 끌기 → x ≥ 4
const h2 = await rect(`${paneA} [data-tile="${t2.id}"] .gb-head`);
await dragBy(h2.x + 40, h2.y + 10, 520, -260);
await sleep(1200);
ts = await tiles(A.id);
const m2 = ts.find((x) => x.id === t2.id);
r.옮기기저장 = m2.x >= 4 && m2.y === 0;
if (!r.옮기기저장) console.log('move', ts);

// 4. 크기: 칸 1 오른쪽 아래 모서리 끌기 → w·h 커짐
await ev(`document.querySelector('${paneA} [data-tile="${t1.id}"]').dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); true`);
const hd = await rect(`${paneA} [data-tile="${t1.id}"] .react-resizable-handle-se`);
await dragBy(hd.x + hd.w / 2, hd.y + hd.h / 2, 0, 190);
await sleep(1200);
ts = await tiles(A.id);
const s1 = ts.find((x) => x.id === t1.id);
r.크기저장 = !!hd && s1.h >= 5 && s1.w === 4;
if (!r.크기저장) console.log('resize', hd, ts);
await shot('3_board_tiles.png');

// 5. 새로고침 → 보드 탭 복원 + 배치 그대로 (화면이 배치를 바꿔 저장하지 않음)
const before = JSON.stringify((await tiles(A.id)).map(({ id, x, y, w, h }) => ({ id, x, y, w, h })));
await go(`${BASE}/?mode=agent`);
await until(`document.querySelectorAll('${paneA} .gb-tile iframe').length === 2`);
await sleep(1500);
const after = JSON.stringify((await tiles(A.id)).map(({ id, x, y, w, h }) => ({ id, x, y, w, h })));
const tall = await ev(`(() => { const a = document.querySelector('${paneA} [data-tile="${t1.id}"]').getBoundingClientRect(), b = document.querySelector('${paneA} [data-tile="${t2.id}"]').getBoundingClientRect(); return a.height > b.height + 100 && b.left > a.right; })()`);
r.복원 = before === after && (await ev(`document.querySelector('.aw-tab.on')?.dataset.tab`)) === `canvas:${A.id}` && !!tall;
if (!r.복원) console.log({ before, after, tall });

// 6. SSE: 대시보드 제목 변경(DASHBOARD_UPDATED) → 칸 머리·본문 새로고침 / 삭제 → "볼 수 없어요"
await ev(`document.querySelector('${paneA} [data-tile="${t1.id}"] iframe').dataset.old = '1'; true`);
await api('PATCH', `/api/dashboards/${d1.id}`, { as: '@나', title: '매출 현황 (갱신)' });
r.SSE_새로고침 = !!(await until(`(() => { const t = document.querySelector('${paneA} [data-tile="${t1.id}"]'); return t.querySelector('.gb-head').textContent.includes('(갱신)') && !t.querySelector('iframe').dataset.old; })()`));
await api('DELETE', `/api/dashboards/${d2.id}?as=%40나`);
r.볼수없음 = !!(await until(`document.querySelector('${paneA} [data-tile="${t2.id}"] .gb-note')?.textContent === '볼 수 없어요'`));

// 6b. 403/404 아닌 오류(500) → "불러오지 못했어요" + ↻ 보임 → 오류가 풀리면 ↻로 복구
failUrl = `/api/dashboards/${d1.id}?`;
await call('Fetch.enable', { patterns: [{ urlPattern: '*/api/dashboards/*' }] });
await click(`${paneA} [data-tile="${t1.id}"] .gb-head button[title="새로고침"]`);
const errShown = !!(await until(`(document.querySelector('${paneA} [data-tile="${t1.id}"] .gb-note')?.textContent || '').includes('불러오지 못했어요') && !!document.querySelector('${paneA} [data-tile="${t1.id}"] .gb-head button[title="새로고침"]')`));
await shot('6_tile_error.png');
failUrl = null; await call('Fetch.disable');
await click(`${paneA} [data-tile="${t1.id}"] .gb-head button[title="새로고침"]`);
r.오류후복구 = errShown && !!(await until(`!!document.querySelector('${paneA} [data-tile="${t1.id}"] iframe')`));
if (!r.오류후복구) console.log({ errShown });

// 7. agent에서 열기 → project 탭
await click(`${paneA} [data-tile="${t1.id}"] .gb-head button[title="agent에서 열기"]`);
r.프로젝트열기 = !!(await until(`document.querySelector('.aw-tab.on')?.dataset.tab === 'project:${pj.id}'`));
await openBoard(A.id);

// 8. 빼기 → 칸 사라지고 저장
await click(`${paneA} [data-tile="${t2.id}"] .gb-head button[title="보드에서 빼기"]`);
await until(`document.querySelectorAll('${paneA} .gb-tile').length === 1`); await sleep(800);
r.빼기 = (await tiles(A.id)).length === 1;

// 9. 12칸 상한: API로 11칸 더 → 화면에서 13번째 막힘 (안내) + 서버도 12에서 멈춤
const more = Array.from({ length: 11 }, (_, i) => ({ op: 'add', node: { id: `X${i}-${Date.now()}`, kind: 'dash', x: (i % 3) * 4, y: 20 + Math.floor(i / 3) * 3, w: 4, h: 3, data: { dashboardId: d1.id } } }));
await api('POST', `/api/canvases/${A.id}/ops`, { ops: more, originId: 'test' });
await until(`document.querySelectorAll('${paneA} .gb-tile').length === 12`);
await click(`${paneA} .gb-add`);
const toast = await until(`document.querySelector('.aw-toast')?.textContent`);
const noPick = await ev(`!document.querySelector('${paneA} .gb-pick')`);
await api('POST', `/api/canvases/${A.id}/ops`, { ops: [{ op: 'add', node: { id: 'X13', kind: 'dash', x: 0, y: 99, w: 4, h: 3, data: { dashboardId: d1.id } } }], originId: 'test' });
r.상한12 = /12개까지/.test(toast || '') && noPick && (await tiles(A.id)).length === 12;
await shot('4_limit_12.png');

// 10. 없는 대시보드 칸 → "볼 수 없어요" (보드 B)
await api('POST', `/api/canvases/${B.id}/ops`, { ops: [{ op: 'add', node: { id: 'GONE', kind: 'dash', x: 0, y: 0, w: 4, h: 3, data: { dashboardId: 'DB-nope' } } }], originId: 'test' });
await openBoard(B.id);
r.없는아티팩트 = !!(await until(`document.querySelector('[data-pane="canvas:${B.id}"] [data-tile="GONE"] .gb-note')?.textContent === '볼 수 없어요'`));

// 10b. 고정: 보드 머리 핀 → 왼쪽 'Pinned'에 (이름 + agent 이름) → 눌러 열기 → 해제하면 사라짐
const paneB = `[data-pane="canvas:${B.id}"]`;
const pin0 = await ev(`document.querySelector('${paneB} .gb-pin')?.title`);
await click(`${paneB} .gb-pin`);
const pinRow = await until(`(() => { const e = document.querySelector('.aw-side .aw-pinned [data-pin="board:${B.id}"]'); return e && e.textContent; })()`);
const pinApi = ((await api('GET', '/api/pins?as=%40나')).pins || []).some((x) => x.kind === 'board' && x.id === B.id);
const pin1 = await ev(`document.querySelector('${paneB} .gb-pin')?.title`);
const capP = await ev(`document.querySelector('.aw-side .aw-pinned .aw-cap')?.textContent.trim()`);
await openBoard(A.id);
await click(`.aw-side [data-pin="board:${B.id}"]`);
const pinOpen = !!(await until(`document.querySelector('.aw-tab.on')?.dataset.tab === 'canvas:${B.id}'`));
await click(`${paneB} .gb-pin`);
const unpinned = !!(await until(`!document.querySelector('.aw-side [data-pin="board:${B.id}"]')`)) && !((await api('GET', '/api/pins?as=%40나')).pins || []).some((x) => x.kind === 'board' && x.id === B.id);
r.고정_Pinned = pin0 === '고정' && pin1 === '고정 해제' && !!pinRow && pinRow.includes(bB.name) && pinRow.includes(pname) && pinApi && capP === 'Pinned' && pinOpen && unpinned;
if (!r.고정_Pinned) console.log({ pin0, pin1, pinRow, pinApi, capP, pinOpen, unpinned });
// 10c. API로 고정해도(다른 창·AI) SSE로 바로 보임
await api('PUT', '/api/pins', { as: '@나', kind: 'board', id: A.id, pinned: true });
r.고정_SSE = !!(await until(`!!document.querySelector('.aw-side [data-pin="board:${A.id}"]')`));
await api('PUT', '/api/pins', { as: '@나', kind: 'board', id: A.id, pinned: false });
r.고정_SSE = r.고정_SSE && !!(await until(`!document.querySelector('.aw-side [data-pin="board:${A.id}"]')`));

// 10d. agent 옮기기: 보드 머리 → 내 agent 고르기 → agentId 바뀜 · 탭이 새 agent 묶음으로 · 두 agent 페이지 보드 칸 갱신
const other = (await api('POST', '/api/agents', { as: '@나', name: '옮김' + Date.now().toString(36).slice(-4), role: '', visibility: 'public' })).agent;
await go(`${BASE}/?mode=agent`); // 새 agent가 목록에 들어오게
await openBoard(B.id);
await click(`${paneB} .gb-move`);
await until(`!!document.querySelector('${paneB} .gb-movemenu [data-agent="${other.id}"]')`);
const curDisabled = await ev(`document.querySelector('${paneB} .gb-movemenu [data-agent="${pj.id}"]')?.disabled === true`);
await click(`${paneB} .gb-movemenu [data-agent="${other.id}"]`);
await sleep(800);
const movedB = await board(B.id);
const tabMoved = !!(await until(`document.querySelector('.aw-tab.on')?.dataset.tab === 'canvas:${B.id}' && !document.querySelector('.aw-tabs [data-tab="project:${pj.id}"]')`));
await ev(`document.querySelector('.aw-side [data-project="${other.id}"]').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true })), true`); // 새 탭 (11-27: 기본은 지금 탭)
const inOther = !!(await until(`!!document.querySelector('[data-pane="project:${other.id}"] .ag-boardrow[data-canvas="${B.id}"]') && !!document.querySelector('.aw-tabs [data-tab="canvas:${B.id}"]')`));
await click(`.aw-side [data-project="${pj.id}"]`);
const goneFromPj = !!(await until(`!document.querySelector('${ppane} .ag-boardrow[data-canvas="${B.id}"]')`));
r.보드_agent옮기기 = curDisabled && movedB?.agentId === other.id && tabMoved && inOther && goneFromPj;
if (!r.보드_agent옮기기) console.log({ curDisabled, movedB: movedB?.agentId, tabMoved, inOther, goneFromPj });
await shot('7_board_moved.png');

// 11. 옛 자유 캔버스: 탭·Pinned에 없음 (복원 탭에 있어도 버림), 저장소에는 그대로. 왼쪽에 '캔버스' 묶음 없음
if (freeform.length) {
  const all = (await ev(`localStorage.getItem('acora.tabs.v2')`)) || '{}';
  const t = JSON.parse(all); t['@나'] = { tabs: [{ kind: 'canvas', id: freeform[0].id }, { kind: 'canvas', id: A.id }], active: `canvas:${freeform[0].id}` };
  await ev(`localStorage.setItem('acora.tabs.v2', ${JSON.stringify(JSON.stringify(t))}); true`);
  await go(`${BASE}/?mode=agent`);
  await until(`!!document.querySelector('[data-tab="canvas:${A.id}"]')`);
  await sleep(800);
  const ids = freeform.map((c) => c.id);
  const inList = await ev(`${JSON.stringify(ids)}.some((id) => document.querySelector('[data-canvas="' + id + '"]') || document.querySelector('[data-pin="board:' + id + '"]') || document.querySelector('[data-tab="canvas:' + id + '"]'))`);
  const cap = await ev(`[...document.querySelectorAll('.aw-side .aw-cap')].map((e) => e.textContent.trim())`);
  const kept = readStore().canvases.filter((c) => !c.mode);
  r.옛캔버스_숨김_데이터그대로 = !inList && JSON.stringify(kept) === JSON.stringify(freeform) && !cap.some((c) => c.startsWith('캔버스'))
    && !(await ev(`!!document.querySelector('.aw-canvas, .aw-node, .aw-pin')`));
  if (!r.옛캔버스_숨김_데이터그대로) console.log({ inList, cap, kept: kept.length });
  await shot('5_freeform_hidden.png');
} else r.옛캔버스_숨김_데이터그대로 = false;

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
