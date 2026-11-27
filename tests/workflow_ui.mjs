// Workflow 화면 시험 (CDP, headless Edge): 왼쪽 'Workflow ＋' → 탭 · 이름 · 노드 넣기(+ 고르기 창 · 출력 옆 + 자동 연결) · 마우스로 잇기 · 양식 설정 · 저장 · 지금 실행 · 노드 결과·상세(들어온·나간 데이터) · 화면 규칙 · 실행 기록 · 결과 파일 · 알림 · 예약 · 검사 오류 · 예시 Workflow
// 실서버(4200)에 쓰지 말 것. 시험 서버(agent 가짜) + 시험 창을 먼저 띄운 뒤 실행
//   서버: PORT=4315 ACORA_DATA_DIR=<임시 폴더> DIST_DIR=<임시 dist> CLAUDE_BIN=<없는 경로> LLM_PREWARM=0 APP_AUTO_EXIT_MS=0 WORKFLOW_AGENT_MOCK=1 node server.mjs
//   창:   msedge --headless=new --remote-debugging-port=9338 --user-data-dir=<임시> --window-size=1500,950 about:blank
//   실행: BASE=http://localhost:4315 CDP_PORT=9338 [SHOTS=docs/shots/workflow] node tests/workflow_ui.mjs
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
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
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const setVal = (sel, text, proto = 'HTMLInputElement') => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; Object.getOwnPropertyDescriptor(${proto}.prototype, 'value').set.call(e, ${JSON.stringify(text)}); e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const center = (sel) => ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect(); return r && { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
const drag = async (a, b) => { // 실제 마우스로 출력 점 → 입력 점
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: a.x, y: a.y });
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', x: a.x, y: a.y, button: 'left', buttons: 1, clickCount: 1 });
  for (let i = 1; i <= 10; i++) { await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: a.x + ((b.x - a.x) * i) / 10, y: a.y + ((b.y - a.y) * i) / 10, button: 'left', buttons: 1 }); await sleep(25); }
  await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b.x, y: b.y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(200);
};
const connect = async (from, fp, to, tp) => {
  const a = await center(`[data-node="${from}"] .react-flow__handle.source[data-handleid="${fp}"]`), b = await center(`[data-node="${to}"] .react-flow__handle.target[data-handleid="${tp}"]`);
  if (!a || !b) return false; await drag(a, b); return true;
};
const poll = async (fn, ms = 5000) => { for (let t = 0; t < ms; t += 250) { if (await fn()) return true; await sleep(250); } return !!(await fn()); };
const wf = async (id) => (await api('GET', `/api/workflows/${id}?as=%40%EB%82%98`)).workflow;
const r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });
const wf2 = async (name) => { if (!process.env.WF2_SHOTS) return; fs.mkdirSync(process.env.WF2_SHOTS, { recursive: true }); const s = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${process.env.WF2_SHOTS}/${name}`, Buffer.from(s.result.data, 'base64')); };
if (process.env.DEBUG_UI) { ws.addEventListener("message", (m) => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") console.log("PAGE EXC", d.params.exceptionDetails.exception?.description?.slice(0, 600)); if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") console.log("PAGE ERR", JSON.stringify(d.params.args.map((a) => a.value ?? a.description)).slice(0, 600)); }); await call("Runtime.enable"); }

// Workflow는 agent 소속: agent 페이지 '+ Workflow'로 만들고, 그 페이지의 Workflow 줄로 엶 (탭은 그 agent 묶음)
const AG = (await api('POST', '/api/agents', { as: '@나', name: 'WF화면' + Date.now().toString(36).slice(-4), role: '', visibility: 'public' })).agent;
const AG2 = (await api('POST', '/api/agents', { as: '@나', name: 'WF옮길곳' + Date.now().toString(36).slice(-4), role: '', visibility: 'public' })).agent; // 18. agent 옮기기 대상
const openAgent = async (aid) => { await until(`!!document.querySelector('.aw-side [data-project="${aid}"]')`); await click(`.aw-side [data-project="${aid}"]`); await until(`document.querySelector('[data-pane="project:${aid}"]')?.style.display === 'flex' && !!document.querySelector('[data-pane="project:${aid}"] .ag-newwf')`); };
const openWf = async (id) => { const aid = (await wf(id)).agentId; await openAgent(aid); const row = `[data-pane="project:${aid}"] .ag-wfrow[data-wf="${id}"]`; await until(`!!document.querySelector('${row}')`); await click(row);
  await until(`document.querySelector('.aw-tab.on')?.dataset.tab === 'wf:${id}'`); };
const newWfIn = async (aid, prev = []) => { await openAgent(aid); await click(`[data-pane="project:${aid}"] .ag-newwf`);
  return until(`(() => { const t = document.querySelector('.aw-tab.on[data-tab^="wf:"]')?.dataset.tab; return t && !${JSON.stringify(prev)}.includes(t.slice(3)) && document.querySelector('[data-pane="' + t + '"] .wf .fe') && t.slice(3); })()`); };

// 1. agent 페이지 '+ Workflow' → 새 Workflow 탭 (agentId = 그 agent, 탭 띠에 그 agent 탭이 같이 보임, 페이지 목록에 줄 생김)
await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`); // 승인 머리 (바탕화면 앱 preload 대신)
await go(`${BASE}/?mode=agent`);
const wid = await newWfIn(AG.id);
const pane = `[data-pane="wf:${wid}"]`;
r.새Workflow탭 = !!wid && (await wf(wid))?.agentId === AG.id && !!(await until(`document.querySelector('.aw-tab.on')?.dataset.tab === 'wf:${wid}'`)); // 11-27: 지금 탭에서 열림 (agent 페이지 자리에)

// 2. 이름 바꾸기 (머리 입력 → 벗어나면 저장)
await setVal(`${pane} .wf-name`, '결제 실패 파일 저장');
await ev(`document.querySelector('${pane} .wf-name').dispatchEvent(new FocusEvent('focusout', { bubbles: true })); document.querySelector('${pane} .wf-name').blur(); true`);
r.이름저장 = await poll(async () => (await wf(wid))?.name === '결제 실패 파일 저장');

// 3. 단계 넣기 (피커 NodePicker, 규격 wf-step3-picker): 빈 화면 '첫 단계 넣기' → 시작 질문 → 직접 시작. 출력 옆 '+' → 다음 질문(시작 항목 없음) → 넣으면 자동 연결 + 노드 창 열림
const setSel = (sel, v) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(e, ${JSON.stringify(v)}); e.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
const PK = '[data-picker]';
const pickerEsc = () => ev(`(() => { const i = document.querySelector('${PK} input'); if (!i) return false; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return true; })()`);
const pickItem = async (key) => { if (!(await until(`!!document.querySelector('${PK} [data-pick="${key}"]')`))) return false; return click(`${PK} [data-pick="${key}"]`); };
const closeNdv = async () => { await ev(`document.querySelector('${pane} [data-ndv-close]')?.click(); true`); await until(`!document.querySelector('${pane} .fe-ndv')`); };
r.빈화면안내 = !!(await until(`!!document.querySelector('${pane} .fe-empty [data-empty-add]')`));
r.빈화면_문장없음 = await ev(`document.querySelector('${pane} .fe-empty').textContent.trim() === '첫 단계 넣기'`);
await click(`${pane} [data-empty-add]`);
r.시작질문 = !!(await until(`(() => { const p = document.querySelector('${PK}'); return p && p.querySelector('.np-q').textContent === '언제 시작할까요?' && [...p.querySelectorAll('[data-pick]')].map((e) => e.dataset.pick).join(',') === 'manual,daily,weekly,every'; })()`));
await pickItem('manual');
r.고르면_노드창 = !!(await until(`!!document.querySelector('${pane} [data-node="manual1"]') && document.querySelector('${pane} .fe-ndv')?.dataset.ndv === 'manual1' && !document.querySelector('${PK}')`));
await closeNdv();
const plusAdd = async (from, key) => { if (!(await click(`${pane} [data-plus="${from}"]`))) return false; return pickItem(key); };
await click(`${pane} [data-plus="manual1.out"]`);
r.다음질문_시작항목없음 = !!(await until(`(() => { const p = document.querySelector('${PK}'); if (!p) return false; const h = [...p.querySelectorAll('.np-head')].map((e) => e.textContent).join(','); return p.querySelector('.np-q').textContent === '다음에 무엇을 할까요?' && h === 'AI에게 맡기기,가져오기,나누기·정리,PC 명령,저장·보내기' && !p.querySelector('[data-pick="manual"]') && !p.querySelector('[data-pick="more-start"]'); })()`));
await click(`${pane} [data-plus="manual1.out"]`); // 같은 '+' 다시 = 닫기
r.같은플러스_닫기 = !!(await until(`!document.querySelector('${PK}')`));
await plusAdd('manual1.out', 'fetch-sample');
await plusAdd('fetch1.result', 'condition');
r.출력플러스_자동연결 = !!(await until(`document.querySelectorAll('${pane} .react-flow__edge').length === 2`)) && !(await ev(`!!document.querySelector('${pane} [data-plus="manual1.out"]')`));
r.조건_맞음아님 = await ev(`(() => { const t = [...document.querySelectorAll('${pane} [data-node="condition1"] .fe-port.out')].map((e) => e.textContent); return t.join(',') === '맞음,아님'; })()`);
r.노드요약 = await ev(`(() => { const s = (id) => document.querySelector('${pane} [data-node="' + id + '"] .fe-node-s')?.textContent.trim(); return s('manual1') === '실행 버튼으로' && s('fetch1') === '예시: 결제 실패' && s('condition1') === '1건 이상'; })()`);

// 4. 조건을 양식으로 고치기 (어떻게 고르기 · 기준) → 노드 요약이 바뀜
await until(`document.querySelector('${pane} .fe-ndv')?.dataset.ndv === 'condition1'`);
await setSel(`${pane} .fe-ndv [data-field="op"]`, 'gte');
await setVal(`${pane} .fe-ndv [data-field="right"]`, '3');
await ev(`document.querySelector('${pane} .fe-ndv [data-field="right"]').dispatchEvent(new FocusEvent('focusout', { bubbles: true })); true`); // 칸을 벗어날 때 값 정함
r.조건양식 = !!(await until(`document.querySelector('${pane} [data-node="condition1"] .fe-node-s')?.textContent.trim() === '3건 이상'`));
await setVal(`${pane} .fe-ndv [data-field="right"]`, '1');
await ev(`document.querySelector('${pane} .fe-ndv [data-field="right"]').dispatchEvent(new FocusEvent('focusout', { bubbles: true })); true`);
// 양식 검사: '무엇을'(값 칸) 식 보기에서 경로를 깨면 바로 이유가 보임 → 되돌림
r.무엇을_칩 = !!(await until(`document.querySelector('${pane} .fe-ndv [data-field="left"] .vf-chip')?.dataset.raw === '$.length'`));
await click(`${pane} .fe-ndv [data-field="left"] [data-vf-raw-toggle]`);
await until(`!!document.querySelector('${pane} .fe-ndv [data-field="left"] [data-vf-raw]')`);
await setVal(`${pane} .fe-ndv [data-field="left"] [data-vf-raw]`, '$..x');
r.양식검사_즉시 = !!(await until(`(document.querySelector('${pane} [data-node-err]')?.textContent || '').includes('경로 문법 오류')`));
await setVal(`${pane} .fe-ndv [data-field="left"] [data-vf-raw]`, '$.length');
await until(`!document.querySelector('${pane} [data-node-err]')`);
await click(`${pane} .fe-ndv [data-field="left"] [data-vf-raw-toggle]`);

// 5. 맞음 쪽에 파일 저장 → 알림 ('+'), 알림2는 빈 바탕 더블클릭(왼쪽 아래, 왼쪽에 노드 없음 → 연결 없음) → 아님 쪽은 마우스로 잇기
const dbl = async (x, y) => { for (const c of [1, 2]) { await call('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: c }); await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: c }); } await sleep(200); };
await plusAdd('condition1.true', 'save.file');
await plusAdd('file1.out', 'notify');
await closeNdv();
await click(`${pane} .react-flow__pane`); await sleep(150);
await click(`${pane} [data-zoom="fit"]`); await sleep(500);
r.전체보기_최소배율 = await ev(`(() => { const m = document.querySelector('${pane} .react-flow__viewport').style.transform, z = parseFloat(m.split('scale(')[1]); return z >= 0.6; })()`);
const m1 = await ev(`(() => { const r = document.querySelector('${pane} [data-node="manual1"]').getBoundingClientRect(), c = document.querySelector('${pane} .fe-canvas').getBoundingClientRect(); return { x: Math.max(c.left + 60, r.left - 40), y: Math.min(c.bottom - 60, r.bottom + 150) }; })()`);
await dbl(m1.x, m1.y);
r.더블클릭_시작있으면다음질문 = !!(await until(`document.querySelector('${PK} .np-q')?.textContent === '다음에 무엇을 할까요?'`));
await pickItem('notify');
await until(`!!document.querySelector('${pane} [data-node="notify2"]')`);
r.더블클릭_왼쪽노드없음_연결없음 = await ev(`document.querySelectorAll('${pane} .react-flow__edge').length === 4`);
await closeNdv();
r.마우스로잇기 = (await connect('condition1', 'false', 'notify2', 'in')) && !!(await until(`document.querySelectorAll('${pane} .react-flow__edge').length === 5`));
// 알림 내용: 값 칸 + '값 넣기' 목록 → 식 보기에서 글 고침
await click(`${pane} [data-node="notify1"]`);
await until(`!!document.querySelector('${pane} .fe-ndv [data-field="message"] [data-vf]')`);
await click(`${pane} .fe-ndv [data-field="message"] [data-vf-add]`);
r.값넣기목록 = !!(await until(`!!document.querySelector('${pane} .fe-ndv [data-field="message"] [data-vf-pick="{{$}}"]')`));
await click(`${pane} .fe-ndv [data-field="message"] [data-vf-add]`);
await click(`${pane} .fe-ndv [data-field="message"] [data-vf-raw-toggle]`);
await until(`!!document.querySelector('${pane} .fe-ndv [data-field="message"] [data-vf-raw]')`);
await setVal(`${pane} .fe-ndv [data-field="message"] [data-vf-raw]`, '파일 저장됨: {{$.name}}', 'HTMLTextAreaElement');
await click(`${pane} .fe-ndv [data-field="message"] [data-vf-raw-toggle]`);
r.설정적용_칩 = !!(await until(`document.querySelector('${pane} [data-node="notify1"] .fe-node-s')?.textContent.includes('파일 저장됨') && document.querySelector('${pane} .fe-ndv [data-field="message"] .vf-chip')?.dataset.raw === '{{$.name}}'`));
r.도움문구없음 = await ev(`(() => { const t = document.querySelector('${pane} .fe-ndv [data-col="set"]').innerText; return !/예:|\\{\\{노드|값 \\(식\\)|\\$\\.경로/.test(t) && !document.querySelector('${pane} .nf-note') && !document.querySelector('${pane} [data-help]') && !document.querySelector('${pane} .fe-say'); })()`);
await closeNdv();

// 6. 저장 → 서버 연결도 (형식 그대로) · 저장 버튼에 잠깐 체크 (초록 글 줄 없음)
await click(`${pane} .fe-save`);
r.저장표시 = !!(await until(`!!document.querySelector('${pane} .fe-save[data-saved]')`)) && !(await ev(`!!document.querySelector('${pane} .fe-msg')`));
const saved = (await api('GET', `/api/workflows/${wid}?as=%40%EB%82%98`)).workflow;
const cond = saved.flow.nodes.find((x) => x.id === 'condition1');
r.저장 = saved.flow.nodes.length === 6 && saved.flow.edges.length === 5 && saved.flow.nodes.find((x) => x.id === 'notify1').config.message === '파일 저장됨: {{$.name}}'
  && cond.config.op === 'gte' && cond.config.right === 1 && cond.config.left === '$.length'
  && saved.flow.edges.some((e) => e.from.join('.') === 'condition1.true' && e.to.join('.') === 'file1.in') && saved.flow.edges.some((e) => e.from.join('.') === 'condition1.false' && e.to.join('.') === 'notify2.in');

// 7. 지금 실행 → 노드마다 결과 표시 (성공 · 건너뜀) · 알림 토스트
await click(`${pane} .wf-run`);
r.노드결과표시 = !!(await until(`!!document.querySelector('${pane} [data-node="notify1"] [data-badge="ok"]') && !!document.querySelector('${pane} [data-node="notify2"] [data-badge="skipped"]') && !!document.querySelector('${pane} [data-node="fetch1"] [data-badge="ok"]')`, 10000));
const toast = await until(`[...document.querySelectorAll('.aw-toast')].map((e) => e.textContent).find((t) => /파일 저장됨/.test(t))`, 4000);
r.알림토스트 = /파일 저장됨: \d{8}-\d{6}-결과\.csv/.test(toast || '');
// 처음 보기: 다 안 들어가면 배율 1.0 + 시작 노드를 왼쪽에 (실행 기록 → 편집기로 다시 열어 확인)
const mainBody = `${pane} [data-flow-editor="${wid}"] > .fe-body`;
await click(`${pane} .wf-view-runs`); await until(`!document.querySelector('${mainBody}')`);
await click(`${pane} .wf-view-edit`); await until(`!!document.querySelector('${pane} [data-node="manual1"]')`); await sleep(500);
r.처음보기_배율1 = await ev(`(() => { const m = document.querySelector('${mainBody} .react-flow__viewport').style.transform, z = parseFloat(m.split('scale(')[1]); const c = document.querySelector('${mainBody} .fe-canvas').getBoundingClientRect(), t = document.querySelector('${mainBody} [data-node="manual1"]').getBoundingClientRect(); const all = [...document.querySelectorAll('${mainBody} .fe-node')].every((n) => { const b = n.getBoundingClientRect(); return b.left >= c.left && b.right <= c.right && b.top >= c.top && b.bottom <= c.bottom; }); return (Math.abs(z - 1) < 0.01 && t.left > c.left && t.left < c.left + 200) || (z >= 0.85 && z <= 1 && all); })()`);
await click(`${pane} .react-flow__pane`); await sleep(200);
await shot('1_editor_overview.png');
await wf2('2_canvas_summaries.png');

// 8. 큰 노드 창: 누르면 열림(3칸: 받은 것·하는 일·내놓은 것) · 내놓은 것 = 표 + 복사 · 조건 → 받은 것 표 · 원본 보기 전환 · Esc로 닫힘
const ndv = `${pane} .fe-ndv`;
const wf1 = async (name) => { if (!process.env.WF1_SHOTS) return; fs.mkdirSync(process.env.WF1_SHOTS, { recursive: true }); const s = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${process.env.WF1_SHOTS}/${name}`, Buffer.from(s.result.data, 'base64')); };
await click(`${pane} [data-node="fetch1"]`);
r.노드창_3칸 = !!(await until(`(() => { const h = [...document.querySelectorAll('${ndv} .fe-ndv-ch > span:first-of-type')].map((e) => e.textContent); return h.join(',') === '받은 것,하는 일,내놓은 것' && !document.querySelector('${pane} .fe-side'); })()`));
r.내놓은것_표 = !!(await until(`(() => { const t = document.querySelector('${ndv} [data-col="out"] .fe-table'); return t && t.querySelectorAll('tbody tr').length === 2 && !!document.querySelector('${ndv} [data-col="out"] [data-copy]'); })()`));
await shot('3_node_detail.png');
await click(`${ndv} [data-col="out"] [data-view="raw"]`);
r.원본보기 = !!(await until(`(document.querySelector('${ndv} [data-col="out"] .fe-ndv-raw')?.textContent || '').includes('"customerId"')`));
await click(`${pane} [data-node="condition1"]`);
r.받은것 = !!(await until(`!!document.querySelector('${ndv}[data-ndv="condition1"] [data-col="in"] .fe-table') && document.querySelector('${ndv} [data-col="out"] .wf-st.ok')?.textContent === '성공'`));
const key = async (k, code, vk) => { await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk }); await sleep(250); };
r.머리_노드id없음 = await ev(`!document.querySelector('${ndv} .fe-ndv-h').textContent.includes('condition1') && document.querySelector('${ndv} .fe-ndv-h b').title === 'condition1'`);
// 창이 열린 채 Delete·Backspace (창 안 버튼에 포커스) → 노드가 지워지지 않음
await ev(`document.querySelector('${ndv} [data-col="in"] [data-copy]').focus(); true`);
await key('Delete', 'Delete', 46); await key('Backspace', 'Backspace', 8);
r.창열림_Delete무시 = await ev(`!!document.querySelector('${pane} [data-node="condition1"]') && document.querySelector('${ndv}')?.dataset.ndv === 'condition1'`);
await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); true`);
r.Esc닫기 = !!(await until(`!document.querySelector('${ndv}')`));
// 고급 편집(아이콘 버튼): 적용 안 한 고침이 있으면 X 한 번은 막고 알림, 두 번째에 닫힘
await click(`${pane} [data-node="condition1"]`);
await until(`document.querySelector('${ndv}')?.dataset.ndv === 'condition1'`);
r.고급편집_아이콘 = await ev(`(() => { const b = document.querySelector('${ndv} [data-json]'); return b.title === '고급 편집' && b.textContent.trim() === '' && !!b.querySelector('svg'); })()`);
await click(`${ndv} [data-json]`);
await until(`!!document.querySelector('${ndv} .fe-text')`);
await setVal(`${ndv} .fe-text`, '{ "left": "$.length", "op": "gte", "right": 5 }', 'HTMLTextAreaElement');
await click(`${ndv} [data-ndv-close]`); await sleep(200);
const guard1 = await ev(`!!document.querySelector('${ndv}') && (document.querySelector('${ndv} .nf-err')?.textContent || '').includes('적용 안 한')`);
await click(`${ndv} [data-ndv-close]`);
r.고급편집_닫기확인 = guard1 && !!(await until(`!document.querySelector('${ndv}')`)) && (await ev(`document.querySelector('${pane} [data-node="condition1"] .fe-node-s')?.textContent.trim()`)) === '1건 이상';

// 8b. 이 단계만 실행: 새 노드(칸 정리)를 알림 뒤에 → 창이 바로 열리고 받은 것·내놓은 것은 비어 있음(받을 칸 이름만 흐리게, 실행 버튼·문장 없음) → 실행하면 채워짐 + 칸 머리 '마지막 실행 · HH:MM' (기록에는 안 남음)
const runsN = (await api('GET', `/api/workflows/${wid}/runs?as=%40%EB%82%98`)).runs.length;
await plusAdd('notify1.out', 'map');
r.빈칸_받을칸이름 = !!(await until(`(() => { if (document.querySelector('${ndv}')?.dataset.ndv !== 'map1') return false; const k = [...document.querySelectorAll('${ndv} [data-col="in"] [data-empty-names] span')].map((e) => e.textContent); return k.includes('sent') && k.includes('message') && !document.querySelector('${ndv} [data-empty-run]') && !document.querySelector('${ndv} [data-when]'); })()`));
r.빈칸_문장없음 = await ev(`(() => { const o = document.querySelector('${ndv} [data-col="out"] .fe-ndv-cb'), names = [...o.querySelectorAll('[data-empty-names] span')].map((e) => e.textContent).join(''); return (!!o.querySelector('[data-empty]') || !!names) && o.textContent.trim() === names; })()`);
await wf1('1_panel_empty.png');
await click(`${ndv} [data-run-step]`);
r.단계실행_채움 = !!(await until(`(() => { const o = document.querySelector('${ndv} [data-col="out"]'), i = document.querySelector('${ndv} [data-col="in"]'); return o?.querySelector('.fe-kv .fe-kv-k')?.textContent === 'text' && !!i?.querySelector('.fe-kv') && !!o.querySelector('.wf-st.ok'); })()`, 10000))
  && (await api('GET', `/api/workflows/${wid}/runs?as=%40%EB%82%98`)).runs.length === runsN;
r.단계실행_칸머리시각 = await ev(`['in', 'out'].every((k) => /^마지막 실행 · \\d\\d:\\d\\d$/.test(document.querySelector('${ndv} [data-col="' + k + '"] [data-when]')?.textContent || ''))`);
await wf1('2_panel_run_ok.png');
r.칸정리_미리보기_실행값 = await ev(`(document.querySelector('${ndv} [data-map-preview] td')?.textContent || '').includes('파일 저장됨')`);

// 8c. 받은 것 줄 끌어 놓기 → 칩 · Ctrl+Z / Ctrl+Y (map1 창, 받은 것 = 알림 출력 {sent, message})
const keyMod = async (code, key, vk, modifiers) => { await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, modifiers }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, modifiers }); await sleep(200); };
await until(`document.querySelector('${ndv}')?.dataset.ndv === 'map1'`);
const vfMap = `${ndv} [data-map-row="0"] .vf`;
r.받은것_끌수있음 = await ev(`(() => { const row = [...document.querySelectorAll('${ndv} [data-col="in"] .fe-kv-r')].find((e) => e.querySelector('.fe-kv-k')?.textContent === 'message'); return !!row && row.draggable && row.dataset.dragPath === '$.message'; })()`);
r.끌어놓기_칩 = await ev(`(() => {
  const row = [...document.querySelectorAll('${ndv} [data-col="in"] .fe-kv-r')].find((e) => e.querySelector('.fe-kv-k')?.textContent === 'message');
  const box = document.querySelector('${vfMap}'), ed = box.querySelector('[data-vf-ed]'), rc = ed.getBoundingClientRect();
  const dt = new DataTransfer();
  row.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
  const at = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: rc.right - 4, clientY: rc.top + rc.height / 2 };
  box.dispatchEvent(new DragEvent('dragover', at)); box.dispatchEvent(new DragEvent('drop', at));
  return true;
})()`) && !!(await until(`[...document.querySelectorAll('${vfMap} .vf-chip')].map((e) => e.dataset.raw).sort().join(',') === '{{$.message}},{{$}}'`));
r.고친뒤_받은것유지_미리보기 = !!(await until(`!!document.querySelector('${ndv} [data-col="in"] .fe-kv') && (document.querySelector('${ndv} [data-map-preview] td')?.textContent || '').includes('파일 저장됨') && !document.querySelector('${pane} [data-node="map1"] [data-badge]')`));
await wf2('3_panel_chips.png');
await ev(`document.querySelector('${vfMap} [data-vf-ed]').focus(); true`);
await keyMod('KeyZ', 'z', 90, 2);
r.되돌리기 = !!(await until(`[...document.querySelectorAll('${vfMap} .vf-chip')].map((e) => e.dataset.raw).join(',') === '{{$}}'`));
await ev(`document.querySelector('${vfMap} [data-vf-ed]').focus(); true`);
await keyMod('KeyY', 'y', 89, 2);
r.다시하기 = !!(await until(`document.querySelectorAll('${vfMap} .vf-chip').length === 2`));
await click(`${vfMap} [data-vf-raw-toggle]`);
r.끌어놓기_저장글 = !!(await until(`(() => { const v = document.querySelector('${vfMap} [data-vf-raw]')?.value; return v === '{{$}}{{$.message}}' || v === '{{$.message}}{{$}}'; })()`));
await click(`${vfMap} [data-vf-raw-toggle]`);
// 실패: 가져오기 경로를 없는 칸으로 → 이 단계만 실행 → 내놓은 것 맨 위 빨간 한 문장 + 접힌 '자세히'(원문) → 경로 되돌림
await click(`${pane} [data-node="fetch1"]`);
await until(`document.querySelector('${ndv}')?.dataset.ndv === 'fetch1'`);
await click(`${ndv} [data-more]`); await until(`!!document.querySelector('${ndv} [data-field="path"] [data-pf-box]')`);
// 경로·만 남기기 = 칩 칸 ('$' 문법 안 보임). 만 남기기: 예시 데이터 칸 나무에서 고름 → 칩 → 비우기
r.가져오기_경로칩 = await ev(`(() => { const t = document.querySelector('${ndv} [data-field="path"]').textContent + document.querySelector('${ndv} [data-field="pick"]').textContent; return !t.includes('$') && [...document.querySelectorAll('${ndv} [data-field="path"] [data-pf-chip]')].map((e) => e.textContent).join(',') === '결제 실패' && !document.querySelector('${ndv} [data-field="pick"] input'); })()`);
await click(`${ndv} [data-field="pick"] [data-pf-box]`);
await until(`!!document.querySelector('${ndv} [data-field="pick"] [data-pf-pick="$[0]"]')`);
// 칸 고르기 목록이 열린 채 Esc → 목록만 닫힘 (창은 열린 채)
await key('Escape', 'Escape', 27);
r.Esc_목록만닫힘 = await ev(`!!document.querySelector('${ndv}') && !document.querySelector('${ndv} [data-pf-menu]')`);
await click(`${ndv} [data-field="pick"] [data-pf-box]`);
await until(`!!document.querySelector('${ndv} [data-field="pick"] [data-pf-pick="$[0]"]')`);
await click(`${ndv} [data-field="pick"] [data-pf-pick="$[0]"]`);
const pickChip = await until(`[...document.querySelectorAll('${ndv} [data-field="pick"] [data-pf-chip]')].map((e) => e.textContent).join(',') === '1번째'`);
await click(`${ndv} [data-field="pick"] [data-pf-clear]`);
r.만남기기_칩고르기 = !!pickChip && !!(await until(`!document.querySelector('${ndv} [data-field="pick"] [data-pf-chip]') && !document.querySelector('${ndv} [data-field="pick"] [data-pf-clear]')`));
// 없는 경로(고급 편집으로 넣음) → 칩이 경고 색 · '$' 없음
await click(`${ndv} [data-json]`); await until(`!!document.querySelector('${ndv} .fe-text')`);
await setVal(`${ndv} .fe-text`, '{ "mode": "sample", "path": "$.없는칸" }', 'HTMLTextAreaElement');
await click(`${ndv} .fe-apply`); await sleep(150);
await click(`${ndv} [data-json]`); await until(`!document.querySelector('${ndv} .fe-text')`);
await click(`${ndv} [data-more]`); await until(`!!document.querySelector('${ndv} [data-field="path"] [data-pf-box]')`);
r.없는경로_경고칩 = await ev(`(() => { const c = document.querySelector('${ndv} [data-field="path"] .pf-chip.miss'); return c?.textContent === '없는칸' && !document.querySelector('${ndv} [data-field="path"]').textContent.includes('$') && getComputedStyle(c).color === 'rgb(253, 176, 34)'; })()`);
await click(`${ndv} [data-run-step]`);
r.실패_빨간문장 = !!(await until(`(() => { const e = document.querySelector('${ndv} [data-col="out"] [data-err-line]'); const d = document.querySelector('${ndv} [data-col="out"] details.fe-ndv-more'); return e?.textContent === '그 경로에 값이 없어요.' && getComputedStyle(e).color === 'rgb(249, 112, 102)' && d && !d.open && d.textContent.includes('PATH_NOT_FOUND'); })()`, 10000));
await wf1('3_panel_run_error.png');
await click(`${ndv} [data-field="path"] [data-pf-box]`);
await until(`!!document.querySelector('${ndv} [data-field="path"] [data-pf-pick="$.failedPayments"]')`);
await click(`${ndv} [data-field="path"] [data-pf-pick="$.failedPayments"]`);
r.설정바꾸면_옛결과지움 = !!(await until(`!document.querySelector('${ndv} [data-col="out"] [data-err-line]') && !!document.querySelector('${ndv} [data-col="out"] .fe-table')`));
await click(`${ndv} [data-ndv-close]`);
r.X닫기 = !!(await until(`!document.querySelector('${ndv}')`));

// 8d. 노드를 고른 뒤 오른쪽 빈 곳 더블클릭 → 다음 질문 → 조건 나누기 → 누른 자리에 노드 + 고른 노드에서 자동 연결 · Tab(캔버스 초점) → 피커
await click(`${pane} [data-node="notify2"]`);
await until(`document.querySelector('${ndv}')?.dataset.ndv === 'notify2'`);
await closeNdv();
const pt = await ev(`(() => { const r = document.querySelector('${pane} [data-node="notify2"]').getBoundingClientRect(), c = document.querySelector('${pane} .fe-canvas').getBoundingClientRect(); return { x: Math.round(Math.min(c.right - 140, r.right + 170)), y: Math.round(Math.min(c.bottom - 60, r.top + r.height / 2 + 40)) }; })()`);
await dbl(pt.x, pt.y);
r.더블클릭_자리에피커 = !!(await until(`(() => { const p = document.querySelector('${PK}'); if (!p) return false; const b = p.getBoundingClientRect(); return p.querySelector('.np-q').textContent === '다음에 무엇을 할까요?' && Math.abs(b.left - Math.min(${pt.x}, innerWidth - 288)) < 3 && (Math.abs(b.top - ${pt.y}) < 3 || Math.abs(b.bottom - ${pt.y}) < 3); })()`));
await pickItem('condition');
r.더블클릭_자동연결 = !!(await until(`!!document.querySelector('${pane} [data-node="condition2"]') && !!document.querySelector('${pane} .react-flow__edge[data-id*="notify2.out-condition2.in"]')`))
  && await ev(`(() => { const b = document.querySelector('${pane} [data-node="condition2"]').getBoundingClientRect(); return Math.abs(b.left + b.width / 2 - ${pt.x}) < 25 && Math.abs(b.top + 30 - ${pt.y}) < 25; })()`);
await closeNdv();
await ev(`document.querySelector('${pane} .fe-canvas').focus(); true`);
await keyMod('Tab', 'Tab', 9, 0);
r.Tab_피커 = !!(await until(`document.querySelector('${PK} .np-q')?.textContent === '다음에 무엇을 할까요?' && document.activeElement === document.querySelector('${PK} input')`));
await wf2('1_picker_next.png');
await setVal(`${PK} input`, '엑셀');
r.피커찾기 = !!(await until(`[...document.querySelectorAll('${PK} [data-pick]')].map((e) => e.dataset.pick).join(',') === 'save.file'`));
await pickerEsc(); await pickerEsc();
r.피커Esc닫기 = !!(await until(`!document.querySelector('${PK}')`));

// 9. 화면 규칙 (고르기 창 열린 상태): 이모지 없음 · 모서리 4px 이하 · 밝은 테마에서도 노드가 토큰 색
await click(`${pane} .react-flow__pane`); await sleep(150);
await click(`${pane} [data-plus-canvas]`); await until(`!!document.querySelector('${PK}')`);
await shot('2_picker.png');
const rules = () => ev(`(() => {
  const root = document.querySelector('${pane}'), emoji = [], round = [];
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let t; (t = w.nextNode());) if (/\\p{Extended_Pictographic}/u.test(t.nodeValue)) emoji.push(t.nodeValue.trim().slice(0, 30));
  for (const e of root.querySelectorAll('.fe-node, .fe-picker, .fe-plus, .fe-plus-canvas, .fe-zoom, .fe-badge, .fe-ic, button, input, textarea, select')) {
    if (!e.getClientRects().length) continue;
    const cs = getComputedStyle(e); if ([cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomLeftRadius, cs.borderBottomRightRadius].some((x) => parseFloat(x) > 12)) round.push(e.className || e.tagName);
  }
  return { emoji, round: [...new Set(round)], bg: getComputedStyle(root.querySelector('.fe-node')).backgroundColor };
})()`);
const dark = await rules();
await ev(`document.documentElement.dataset.theme = 'light'; true`); await sleep(150);
const light = await rules();
await ev(`delete document.documentElement.dataset.theme; true`);
r.화면규칙 = !dark.emoji.length && !dark.round.length && !light.round.length && dark.bg === 'rgb(43, 43, 46)' /* 11-27 다크 밝힘 --surface #2b2b2e */ && light.bg === 'rgb(255, 255, 255)';
if (!r.화면규칙) console.log('화면규칙', dark, light);
await pickerEsc();

// 10. 실행 기록 (RunHistory): 실패 실행 하나 만들기(API로 경로를 잠깐 깸 → 실행 → 되돌림) → 목록 · 실패 실행 = 빨간 한 문장 · 읽기 전용 연결도 실패 노드 빨강 · 편집기에서 고치기 · 성공 실행 단계 · 결과 파일
const good = (await wf(wid)).flow;
const broken = { ...good, nodes: good.nodes.map((n) => (n.id === 'fetch1' ? { ...n, config: { ...n.config, path: '$.없는칸' } } : n)) };
await api('PUT', `/api/workflows/${wid}`, { as: '@나', flow: broken });
const failRun = (await api('POST', `/api/workflows/${wid}/run`, { as: '@나', wait: true })).run;
// 실패 알림 토스트: 쉬운 말 + 단계 이름 (노드 id·오류 코드 없음). 글은 서버(server/workflows.mjs 실패 알림)가 만듦. '실행 실패'로 찾음 (Workflow 이름 '결제 실패'의 앞 알림 토스트와 헷갈리지 않게)
const failToast = (await until(`[...document.querySelectorAll('.aw-toast')].map((e) => e.textContent).find((t) => t.includes('실행 실패')) || ''`, 4000)) || '';
r.실패토스트_쉬운말 = failToast.includes('그 경로에 값이 없어요') && failToast.includes('가져오기') && !/[A-Z]{3,}_[A-Z]|fetch1/.test(failToast);
if (!r.실패토스트_쉬운말) console.log('실패 토스트', failToast);
await api('PUT', `/api/workflows/${wid}`, { as: '@나', flow: good });
// 편집기에 저장 안 한 편집(8b의 map1)이 있어 서버 연결도 바뀜은 덮지 않고 패널에 한 줄 ([가]) → 덮어쓰기 = 서버 것(6단계)
r.서버바뀜_한줄 = !!(await until(`!!document.querySelector('${pane} [data-wf-conflict] [data-wf-overwrite]')`)) && (await ev(`!!document.querySelector('${pane} [data-node="map1"]')`));
await click(`${pane} [data-wf-overwrite]`);
r.서버바뀜_덮어쓰기 = !!(await until(`!document.querySelector('${pane} [data-wf-conflict]') && !document.querySelector('${pane} [data-node="map1"]') && !!document.querySelector('${pane} [data-node="fetch1"]')`, 6000));
await click(`${pane} .wf-view-runs`);
r.실행기록_전환 = !!(await until(`!document.querySelector('${mainBody}') && !!document.querySelector('${pane} .wf-foot .rh')`));
r.실행기록_목록 = !!(await until(`(() => { const rows = [...document.querySelectorAll('${pane} .rh-row')]; return rows.length === 2 && rows[0].classList.contains('error') && rows[1].classList.contains('ok') && rows[0].dataset.run === '${failRun.id}'; })()`, 10000));
await click(`${pane} .rh-row.error`);
r.실패실행_빨간문장 = !!(await until(`(() => { const e = document.querySelector('${pane} .rh-io [data-err-line]'); return e?.textContent === '그 경로에 값이 없어요.' && document.querySelector('${pane} .rh-step.on')?.dataset.step === 'fetch1'; })()`));
r.읽기전용_실패노드 = !!(await until(`!!document.querySelector('${pane} .rh-canvas .fe-ro [data-node="fetch1"].st-error') && !document.querySelector('${pane} .rh-canvas [data-plus]') && !document.querySelector('${pane} .rh-canvas [data-plus-canvas]')`));
// 읽기 전용 연결도: 큰 칸(360px 이상) · 글자가 읽히는 배율(0.6 이상) · 실패 노드가 칸 안에 보임
r.실행기록_연결도크기 = !!(await until(`(() => { const c = document.querySelector('${pane} .rh-canvas')?.getBoundingClientRect(), vp = document.querySelector('${pane} .rh-canvas .react-flow__viewport'), f = document.querySelector('${pane} .rh-canvas [data-node="fetch1"]')?.getBoundingClientRect(); if (!c || !vp || !f) return false; const z = parseFloat(vp.style.transform.split('scale(')[1]); return c.height >= 360 && z >= 0.6 && f.left >= c.left && f.right <= c.right && f.top >= c.top && f.bottom <= c.bottom; })()`));
if (!r.실행기록_연결도크기) console.log('연결도 크기', await ev(`(() => { const c = document.querySelector('${pane} .rh-canvas')?.getBoundingClientRect(); return { h: c?.height, t: document.querySelector('${pane} .rh-canvas .react-flow__viewport')?.style.transform }; })()`));
await wf2('4_run_history_failed.png');
await click(`${pane} .rh-debug`);
r.편집기에서고치기 = !!(await until(`!!document.querySelector('${mainBody}') && !!document.querySelector('${pane} [data-debug-run]') && !!document.querySelector('${pane} [data-node="fetch1"] [data-badge="error"]')`));
await click(`${pane} [data-node="fetch1"]`);
r.고치기_노드창채움 = !!(await until(`document.querySelector('${ndv} [data-col="out"] [data-err-line]')?.textContent === '그 경로에 값이 없어요.' && !!document.querySelector('${ndv} [data-col="in"] .fe-kv')`));
await closeNdv();
await click(`${pane} [data-debug-run] .wf-debug-x`);
r.고치기_해제 = !!(await until(`!document.querySelector('${pane} [data-debug-run]') && !!document.querySelector('${pane} [data-node="fetch1"] [data-badge="error"]')`)); // 마지막 실행 = 실패한 것
await click(`${pane} .wf-view-runs`);
await until(`!!document.querySelector('${pane} .rh-row.ok')`);
await click(`${pane} .rh-row.ok`);
r.성공실행_단계 = !!(await until(`document.querySelectorAll('${pane} .rh-step').length === 5 && !document.querySelector('${pane} .rh-io [data-err-line]') && !!document.querySelector('${pane} .rh-io[data-io="out"]')`));
await click(`${pane} .rh-debug`);
r.고치기_성공실행 = !!(await until(`!!document.querySelector('${pane} [data-debug-run]') && !!document.querySelector('${pane} [data-node="fetch1"] [data-badge="ok"]')`));
await click(`${pane} [data-debug-run] .wf-debug-x`);
await click(`${pane} .wf-view-runs`); await until(`!!document.querySelector('${pane} .wf-filesbtn')`);
await click(`${pane} .wf-filesbtn`);
r.결과파일 = !!(await until(`(() => { const a = document.querySelector('${pane} .wf-file'); return a && /\\.csv$/.test(a.getAttribute('download')) && a.href.includes('/api/workflows/${wid}/files/'); })()`));
await click(`${pane} .wf-runsbtn`);

// 11. 알림 목록 (왼쪽 '알림')
// 11-27: 알림 종은 화면에서 뺌 (코드 보관) → 서버 알림 목록만 확인
r.알림목록 = ((await api('GET', `/api/workflows/notices?as=${encodeURIComponent('@나')}`)).notices || []).some((n) => String(n.text).includes('파일 저장됨'));

// 12. 예약 켜기 토글
await click(`${pane} .wf-toggle input`);
r.예약켜기 = await poll(async () => (await wf(wid)).enabled === true);

// 13. 검사 오류: 편집기로 돌아가 agent 노드를 넣고 할 일(prompt)을 비움 → 양식에 바로 이유 · 저장 거부 → 서버 연결도는 그대로
await click(`${pane} .wf-view-edit`);
await until(`!!document.querySelector('${pane} [data-node="notify2"]')`);
await plusAdd('notify2.out', 'agent');
{ const f = `${pane} .fe-ndv [data-field="prompt"]`; await until(`!!document.querySelector('${f} [data-vf-raw-toggle]')`);
  await click(`${f} [data-vf-raw-toggle]`); await until(`!!document.querySelector('${f} [data-vf-raw]')`); await setVal(`${f} [data-vf-raw]`, '', 'HTMLTextAreaElement'); await click(`${f} [data-vf-raw-toggle]`); }
// 빈 agent는 이 Workflow의 agent로 채워 보므로 남는 오류는 지시 글(prompt)
const inlineErr = !!(await until(`(() => { const t = document.querySelector('${pane} [data-node-err]')?.textContent || ''; return t.includes('prompt') && !t.includes('projectId'); })()`));
await click(`${pane} .fe-save`);
r.검사오류표시 = inlineErr && !!(await until(`document.querySelector('${pane} .fe-msg.fe-err')?.textContent.includes('prompt')`)) && (await api('GET', `/api/workflows/${wid}?as=%40%EB%82%98`)).workflow.flow.nodes.length === 6;
if (!r.검사오류표시) console.log('검사오류', { inlineErr, nodeErr: await ev(`document.querySelector('${pane} [data-node-err]')?.textContent`), msg: await ev(`document.querySelector('${pane} .fe-msg')?.textContent`), n: (await api('GET', `/api/workflows/${wid}?as=%40%EB%82%98`)).workflow.flow.nodes.length });

// 14. 예시 Workflow (스크립트로 넣음) → 열기 → 지금 실행 (agent 가짜) → 실행 기록
if (!(await api("GET", "/api/projects?as=%40%EB%82%98")).mine?.length) { const c = await api("POST", "/api/agents", { as: "@나", name: "Workflow시험", role: "예시 Workflow", visibility: "public" }); if (!c.agent) console.log("프로젝트 만들기 실패", JSON.stringify(c).slice(0, 300)); } // 혼자 돌릴 때도 예시가 쓸 프로젝트
const out = execFileSync(process.execPath, [path.join(import.meta.dirname, '..', 'blocks', 'sample', 'workflow_example.mjs')], { env: { ...process.env, BASE } }).toString();
const ex = JSON.parse(out.trim().split('\n').pop());
await openWf(ex.id);
const pex = `[data-pane="wf:${ex.id}"]`;
await until(`document.querySelectorAll('${pex} .fe-node').length === 7`);
await click(`${pex} .wf-run`);
await until(`document.querySelectorAll('${pex} [data-badge]').length >= 6`, 10000);
await click(`${pex} .wf-view-runs`);
r.예시실행 = !!(await until(`(() => { const row = document.querySelector('${pex} .rh-row'); return row && row.classList.contains('ok') && document.querySelectorAll('${pex} .rh-step').length === 6; })()`, 10000));

// 14b. 실행 지우기 (머리 아이콘): 캔버스 성공/실패 표시 · 노드 창의 마지막 실행 데이터가 사라짐 → 실행 기록은 그대로 · 다시 열어도 그대로 → 새 실행이면 다시 보임
await click(`${pex} .wf-view-edit`);
const exNode = await until(`[...document.querySelectorAll('${pex} .fe-node')].find((n) => n.querySelector('[data-badge="ok"]') && !/\\bfe-trigger-/.test(n.className))?.dataset.node`); // 시작 단계 아닌 성공 노드
await click(`${pex} [data-node="${exNode}"]`);
r.칸머리_마지막실행시각 = !!(await until(`/^마지막 실행 · \\d\\d:\\d\\d$/.test(document.querySelector('${pex} .fe-ndv [data-col="out"] [data-when]')?.textContent || '')`));
await ev(`document.querySelector('${pex} [data-ndv-close]')?.click(); true`); await until(`!document.querySelector('${pex} .fe-ndv')`);
r.실행지우기_아이콘 = await ev(`(() => { const b = document.querySelector('${pex} [data-clear-runs]'); return !!b && b.title === '실행 지우기' && b.textContent.trim() === '' && !!b.querySelector('svg') && !document.querySelector('${pex} .wf-del'); })()`);
await click(`${pex} [data-clear-runs]`);
const clearedView = async () => !!(await until(`!document.querySelector('${pex} [data-badge]')`)) && (await click(`${pex} [data-node="${exNode}"]`))
  && !!(await until(`(() => { const o = document.querySelector('${pex} .fe-ndv [data-col="out"]'); return !!o && !o.querySelector('.fe-kv, .fe-table, .fe-pre, [data-when]') && !document.querySelector('${pex} .fe-ndv [data-col="in"] [data-when]'); })()`))
  && (await ev(`(() => { document.querySelector('${pex} [data-ndv-close]')?.click(); return true; })()`));
r.실행지우기_화면만 = await clearedView() && !!JSON.parse((await ev(`localStorage.getItem('acora.wfCleared')`)) || '{}')[ex.id]
  && (await api('GET', `/api/workflows/${ex.id}/runs?as=%40%EB%82%98`)).runs.length >= 1;
await click(`${pex} .wf-view-runs`); await click(`${pex} .wf-view-edit`); await until(`!!document.querySelector('${pex} [data-node="${exNode}"]')`); await sleep(300);
r.실행지우기_다시열어도 = await clearedView();
await click(`${pex} .wf-run`);
r.실행지우기_새실행보임 = !!(await until(`document.querySelectorAll('${pex} [data-badge]').length >= 6`, 10000));

// 14c. Workflow 지우기 = agent 화면 목록 줄 '…' → 지우기 → 그 줄에서 확인 (취소하면 그대로) → 서버에서 지워지고 열린 탭 닫힘
const exAg = (await wf(ex.id)).agentId, exRow = `[data-pane="project:${exAg}"] .ag-wfrow[data-wf="${ex.id}"]`;
await openAgent(exAg); await until(`!!document.querySelector('${exRow}')`);
await click(`${exRow} [data-wf-more]`);
r.지우기_메뉴 = !!(await until(`!!document.querySelector('${exRow} [data-wf-del]')`)) && (await ev(`document.querySelector('.aw-tab.on')?.dataset.tab === 'project:${exAg}'`)); // '…'는 줄 열기 안 함
await click(`${exRow} [data-wf-del]`);
const askOk = !!(await until(`!!document.querySelector('${exRow}[data-wf-ask] [data-wf-del-yes]') && !document.querySelector('.aw-modal, [data-pane="project:${exAg}"] [role="dialog"]')`));
await click(`${exRow} [data-wf-del-no]`);
r.지우기_취소 = askOk && !!(await until(`!!document.querySelector('${exRow}:not([data-wf-ask]) [data-wf-more]')`)) && !!(await wf(ex.id));
await click(`${exRow} [data-wf-more]`); await until(`!!document.querySelector('${exRow} [data-wf-del]')`);
await click(`${exRow} [data-wf-del]`); await until(`!!document.querySelector('${exRow} [data-wf-del-yes]')`);
await click(`${exRow} [data-wf-del-yes]`);
r.지우기_인라인확인 = await poll(async () => (await api('GET', `/api/workflows/${ex.id}?as=%40%EB%82%98`)).status === 404)
  && !!(await until(`!document.querySelector('${exRow}') && !document.querySelector('.aw-tabs [data-tab="wf:${ex.id}"]')`));

// 15. 오른쪽 대화 = 이 Workflow agent의 일반 대화 (PanelChat, docs/specs/batch-night-1.md [가]). claude 없음 → 답은 '작업 중 종료'여도 됨
//     빈 Workflow → 패널 열림 → 보내기 → 이 agent 대화가 생기고 대화 목록·최근 대화에 보임 · 저장된 글에는 맥락이 안 붙음
//     시계 버튼 → 이 agent 대화 목록 → 골라 바꾸기(기억) · 새 대화
//     저장 안 한 편집 중 서버 연결도가 바뀜(AI의 workflow_update 흉내 = API PUT) → 덮지 않고 패널에 '덮어쓰기 / 취소' 한 줄
const cid = await newWfIn(AG.id, [wid, ex.id]);
const pc = `[data-pane="wf:${cid}"]`, ME_Q = 'as=%40%EB%82%98';
if (!(await ev(`!!document.querySelector('${pc} [data-wf-chat]')`))) await click(`${pc} [data-chat-toggle]`);
r.대화칸 = !!(await until(`!!document.querySelector('${pc} [data-wf-chat] [data-pc-input]:not([disabled])') && !document.querySelector('${pc} .fe-say')`));
const say = async (t) => { await setVal(`${pc} [data-pc-input]`, t, 'HTMLTextAreaElement'); await click(`${pc} [data-pc-send]`); };
const convIds0 = ((await api('GET', `/api/convs?${ME_Q}`)).convs || []).map((c) => c.id);
await say('결제 실패를 알려줘');
const pconv = await until(`document.querySelector('${pc} [data-pc]')?.dataset.conv || ''`, 6000);
const made = ((await api('GET', `/api/convs?${ME_Q}`)).convs || []).find((c) => c.id === pconv);
let human = null;
await poll(async () => { human = ((await api('GET', `/api/convs/${pconv}/messages?${ME_Q}`)).messages || []).find((m) => m.authorType === 'human'); return !!human; });
r.패널대화_agent대화 = !!made && !convIds0.includes(pconv) && made.projectId === AG.id && !made.workflowId && !!(await until(`!!document.querySelector('${pc} [data-pc] [data-msg]')`));
r.패널대화_최근대화에보임 = !!(await until(`[...document.querySelectorAll('.aw-side .aw-convrow')].some((e) => e.textContent.includes(${JSON.stringify(made?.title || '-')}))`));
r.맥락_글에없음 = human?.text === '결제 실패를 알려줘' && !(await ev(`document.querySelector('${pc} [data-pc]').textContent.includes('[맥락]')`));
// 히스토리: 이 agent 대화만 · 고르면 바뀌고 기억 · 새 대화
const other = (await api('POST', '/api/convs', { as: '@나', projectId: AG.id })).conv;
const plain = (await api('POST', '/api/convs', { as: '@나' })).conv; // agent 없는 대화는 목록에 없음
await click(`${pc} [data-pc-history]`);
// 11-24: 이 패널에서 시작한 대화(pconv)가 먼저 보이고, 다른 대화(other·origin 없음)는 '모든 채팅 보기'를 펼쳐야 보임
r.히스토리_먼저 = !!(await until(`!!document.querySelector('${pc} [data-pc-list] [data-pc-conv="${pconv}"]') && !document.querySelector('${pc} [data-pc-list] [data-pc-conv="${other.id}"]') && !!document.querySelector('${pc} [data-pc-all]')`));
await click(`${pc} [data-pc-all]`);
r.히스토리_목록 = !!(await until(`!!document.querySelector('${pc} [data-pc-list] [data-pc-conv="${pconv}"]') && !!document.querySelector('${pc} [data-pc-list] [data-pc-conv="${other.id}"]') && !!document.querySelector('${pc} [data-pc-new]')`))
  && !(await ev(`!!document.querySelector('${pc} [data-pc-conv="${plain.id}"]')`));
await click(`${pc} [data-pc-conv="${other.id}"]`);
r.히스토리_바꾸기 = !!(await until(`document.querySelector('${pc} [data-pc]')?.dataset.conv === '${other.id}' && !document.querySelector('${pc} [data-pc-list]') && !document.querySelector('${pc} [data-pc] [data-msg]')`))
  && (await ev(`localStorage.getItem('acora.panelConv.wf.${cid}')`)) === other.id;
await click(`${pc} [data-pc-history]`); await until(`!!document.querySelector('${pc} [data-pc-new]')`);
await click(`${pc} [data-pc-new]`);
r.히스토리_새대화 = !!(await until(`document.querySelector('${pc} [data-pc]')?.dataset.conv === '' && !document.querySelector('${pc} [data-pc-list]')`));
await click(`${pc} [data-pc-history]`); await until(`!!document.querySelector('${pc} [data-pc-conv="${pconv}"]')`);
await click(`${pc} [data-pc-conv="${pconv}"]`);
r.히스토리_되돌아가기 = !!(await until(`document.querySelector('${pc} [data-pc]')?.dataset.conv === '${pconv}' && !!document.querySelector('${pc} [data-pc] [data-msg]')`));
// 서버 연결도 바뀜: 저장 안 한 편집 없음 → 바로 반영 / 있음 → 한 줄 · 취소(내 편집 유지) · 덮어쓰기(서버 것)
const srvFlow = (n) => ({ nodes: [{ id: 'go', type: 'trigger.manual', config: {} }, { id: n, type: 'notify', config: { message: n } }], edges: [{ from: ['go', 'out'], to: [n, 'in'] }] });
await api('PUT', `/api/workflows/${cid}`, { as: '@나', flow: srvFlow('note1') });
r.바뀜_편집없음_바로반영 = !!(await until(`!!document.querySelector('${pc} [data-node="note1"]') && !document.querySelector('${pc} [data-wf-conflict]')`, 6000));
await click(`${pc} [data-plus="note1.out"]`); await pickItem('map');
await until(`document.querySelector('${pc} .fe-ndv')?.dataset.ndv === 'map1'`);
await ev(`document.querySelector('${pc} [data-ndv-close]')?.click(); true`);
await api('PUT', `/api/workflows/${cid}`, { as: '@나', flow: srvFlow('note2') });
r.바뀜_한줄 = !!(await until(`!!document.querySelector('${pc} [data-wf-chat] [data-wf-conflict] [data-wf-overwrite]') && !!document.querySelector('${pc} [data-wf-keep]')`))
  && (await ev(`!!document.querySelector('${pc} [data-node="map1"]') && !document.querySelector('${pc} [data-node="note2"]')`));
await wf2('5_panel_conflict.png');
await click(`${pc} [data-wf-keep]`);
r.바뀜_취소_내편집유지 = !!(await until(`!document.querySelector('${pc} [data-wf-conflict]')`)) && (await ev(`!!document.querySelector('${pc} [data-node="map1"]')`));
await api('PUT', `/api/workflows/${cid}`, { as: '@나', flow: srvFlow('note3') });
await until(`!!document.querySelector('${pc} [data-wf-overwrite]')`);
await click(`${pc} [data-wf-overwrite]`);
r.바뀜_덮어쓰기 = !!(await until(`!document.querySelector('${pc} [data-wf-conflict]') && !document.querySelector('${pc} [data-node="map1"]') && !!document.querySelector('${pc} [data-node="note3"]')`, 6000));


// 16. 하는 일 = 빈칸 채우기 문장: 종류마다 문장이 보이고, 빈칸을 고치면 config가 바뀌고, 저장 → 다시 열기에도 그대로 · 칸 정리 미리 보기 = 계산한 값
const pid = (await api('GET', '/api/projects?as=%40%EB%82%98')).mine[0].id;
const allFlow = { nodes: [
  { id: 's', type: 'trigger.schedule', config: { mode: 'daily', at: '09:00' } }, { id: 'go', type: 'trigger.manual', config: {} },
  { id: 'g', type: 'fetch', config: { mode: 'sample', path: '$.failedPayments' } }, { id: 'm', type: 'map', config: { map: { title: '$[0].name' } } },
  { id: 'c', type: 'condition', config: { left: '$.length', op: 'gt', right: 0 } }, { id: 'a', type: 'agent', config: { projectId: pid, prompt: '요약: {{$}}' } },
  { id: 'd', type: 'save.dashboard', config: { projectId: pid, title: 'T' } }, { id: 'f', type: 'save.file', config: { format: 'csv', name: 'r' } }, { id: 'n', type: 'notify', config: { message: 'x' } }],
  edges: [{ from: ['s', 'out'], to: ['g', 'run'] }, { from: ['go', 'out'], to: ['g', 'run'] }, { from: ['g', 'result'], to: ['m', 'in'] }, { from: ['g', 'result'], to: ['c', 'in'] }, { from: ['c', 'true'], to: ['a', 'in'] },
    { from: ['a', 'out'], to: ['d', 'in'] }, { from: ['d', 'out'], to: ['f', 'in'] }, { from: ['f', 'out'], to: ['n', 'in'] }] };
const fw = (await api('POST', '/api/workflows', { as: '@나', name: '문장 시험', flow: allFlow })).workflow;
await openWf(fw.id);
const pf = `[data-pane="wf:${fw.id}"]`, nf = `${pf} .fe-ndv`;
await until(`document.querySelectorAll('${pf} .fe-node').length === 9`);
const openN = async (id) => { await ev(`document.querySelector('${pf} [data-ndv-close]')?.click(); true`); await click(`${pf} [data-node="${id}"]`); return until(`document.querySelector('${nf}')?.dataset.ndv === '${id}'`); };
const setText = () => ev(`document.querySelector('${nf} [data-col="set"]').innerText.replace(/\\s+/g, ' ')`);
// 16-0. 고치지 않고 열고 닫기: 모든 칸에 초점 → 벗어남 → 닫기 → 저장 → config 그대로 (값이 저절로 바뀌지 않음)
const before = Object.fromEntries((await wf(fw.id)).flow.nodes.map((n) => [n.id, n.config]));
for (const id of Object.keys(before)) {
  await openN(id);
  await ev(`(() => { for (const e of document.querySelectorAll('${nf} [data-col="set"] input, ${nf} [data-col="set"] select, ${nf} [data-col="set"] [data-vf-ed]')) { e.focus(); e.blur(); } return true; })()`);
  await sleep(100);
}
await ev(`document.querySelector('${pf} [data-ndv-close]')?.click(); true`);
await click(`${pf} .fe-save`); await until(`!!document.querySelector('${pf} .fe-save[data-saved]')`);
const after = Object.fromEntries((await wf(fw.id)).flow.nodes.map((n) => [n.id, n.config]));
r.열고닫기_config그대로 = JSON.stringify(before) === JSON.stringify(after);
if (!r.열고닫기_config그대로) console.log('왕복', JSON.stringify(before), JSON.stringify(after));
const SENT = { s: ['에 시작'], go: ['실행 버튼을 누르면 시작'], g: ['에서 가져오기'], m: ['←'], c: ['개수', '가', '보다 크면', '맞음 →', '아님 →'], a: ['에게 맡기기'], d: ['을(를)', '의', '화면 덮어쓰기', '제목'], f: ['을(를)', '로 저장,', '이름'], n: ['알림:'] };
const sentBad = [];
for (const [id, words] of Object.entries(SENT)) { await openN(id); const t = await setText(); if (!words.every((w) => t.includes(w)) || /JSON|\{\{/.test(t)) sentBad.push(`${id}: ${t}`); }
r.문장_종류마다 = !sentBad.length;
if (sentBad.length) console.log('문장', sentBad);
await openN('s'); await setSel(`${nf} [data-field="mode"]`, 'every'); await until(`!!document.querySelector('${nf} [data-field="hours"]')`); await setVal(`${nf} [data-field="hours"]`, '4');
const sEvery = await setText();
await openN('g'); await setSel(`${nf} [data-field="path-pick"]`, '$.customers');
await openN('c'); await setSel(`${nf} [data-field="op"]`, 'lt'); await setVal(`${nf} [data-field="right"]`, '5'); await ev(`document.querySelector('${nf} [data-field="right"]').dispatchEvent(new FocusEvent('focusout', { bubbles: true })); true`);
await wf2('7_form_condition.png');
await openN('a'); await click(`${nf} [data-more]`); await until(`!!document.querySelector('${nf} [data-field="timeoutSec"]')`); await setVal(`${nf} [data-field="timeoutSec"]`, '30');
await wf2('8_form_agent.png');
await openN('d'); await setVal(`${nf} [data-field="title"]`, 'Q');
await openN('f'); await setSel(`${nf} [data-field="format"]`, 'json'); await setVal(`${nf} [data-field="name"]`, 'out2');
// 칸 정리: 이름 바꾸고 이 단계만 실행 → 미리 보기 = 받은 값으로 계산한 값 (= 내놓은 것)
await openN('m'); await setVal(`${nf} [data-map-row="0"] [data-field="map-name"]`, '이름');
await click(`${nf} [data-run-step]`);
r.칸정리_미리보기 = !!(await until(`(() => { const th = document.querySelector('${nf} [data-map-preview] th')?.textContent, td = document.querySelector('${nf} [data-map-preview] td')?.textContent; const o = [...document.querySelectorAll('${nf} [data-col="out"] .fe-kv-r')].find((e) => e.querySelector('.fe-kv-k')?.textContent === '이름'); return th === '이름' && td === '김예시' && o?.querySelector('.fe-kv-v')?.textContent === '김예시'; })()`, 10000));
await wf2('6_form_map.png');
await ev(`document.querySelector('${pf} [data-ndv-close]')?.click(); true`);
await click(`${pf} .fe-save`);
await until(`!!document.querySelector('${pf} .fe-save[data-saved]')`);
await poll(async () => (await wf(fw.id)).flow.nodes.find((n) => n.id === 'f').config.name === 'out2', 6000);
if (await ev(`!!document.querySelector('${pf} .fe-msg')`)) console.log('저장 글', await ev(`document.querySelector('${pf} .fe-msg').textContent`));
const sv = Object.fromEntries((await wf(fw.id)).flow.nodes.map((n) => [n.id, n.config]));
r.빈칸_config = sEvery.includes('시간마다 시작') && sv.s.mode === 'every' && sv.s.hours === 4 && sv.g.path === '$.customers' && sv.c.op === 'lt' && sv.c.right === 5 && sv.a.timeoutSec === 30
  && sv.d.title === 'Q' && sv.f.format === 'json' && sv.f.name === 'out2' && JSON.stringify(sv.m.map) === '{"이름":"$[0].name"}';
if (!r.빈칸_config) console.log('빈칸 config', JSON.stringify(sv));
await go(`${BASE}/?mode=agent`);
await openWf(fw.id);
await until(`document.querySelectorAll('${pf} .fe-node').length === 9`);
await openN('s');
const rt1 = await ev(`document.querySelector('${nf} [data-field="mode"]').value === 'every' && document.querySelector('${nf} [data-field="hours"]').value === '4'`);
await openN('f');
r.저장후_다시열기 = rt1 && await ev(`document.querySelector('${nf} [data-field="format"]').value === 'json' && document.querySelector('${nf} [data-field="format"]').selectedOptions[0].textContent === '데이터 파일' && document.querySelector('${nf} [data-field="name"]').value === 'out2'`);


// 17. 리뷰 고침 확인
const cfgOf = async () => { await click(`${nf} [data-json]`); await until(`!!document.querySelector('${nf} .fe-text')`); const t = await ev(`document.querySelector('${nf} .fe-text').value`); await click(`${nf} [data-json]`); await until(`!document.querySelector('${nf} .fe-text')`); return JSON.parse(t); };
// 1 칸 정리: 겹친 이름 → 빨간 테두리 + 이유, 닫기 한 번 막음 · 저장 막음 → 두 번째 X는 닫힘, config는 그대로
await openN('m');
await click(`${nf} [data-map-add]`);
await setVal(`${nf} [data-map-row="1"] [data-field="map-name"]`, '이름');
r.칸이름_겹침표시 = !!(await until(`(() => { const e = document.querySelector('${nf} [data-map-row="1"] [data-field="map-name"]'); return e?.classList.contains('bad') && e.title === '같은 이름이 있음'; })()`));
await click(`${pf} .fe-save`);
const saveBlocked = !!(await until(`(document.querySelector('${pf} .fe-msg.fe-err')?.textContent || '').includes('저장 안 됨')`));
await click(`${nf} [data-ndv-close]`);
const guard = !!(await until(`(document.querySelector('${nf} [data-close-guard]')?.textContent || '').includes('같은 이름') && !!document.querySelector('${nf}')`));
await click(`${nf} [data-ndv-close]`);
r.칸이름_닫기저장막음 = saveBlocked && guard && !!(await until(`!document.querySelector('${nf}') && !document.querySelector('${pf} .fe-msg')`)) && JSON.stringify((await wf(fw.id)).flow.nodes.find((n) => n.id === 'm').config.map) === '{"이름":"$[0].name"}';
// 2 칸 순서: 숫자 같은 이름("2024" · "1")을 넣고 닫았다 다시 열어도 넣은 순서 그대로 · 5 줄을 지워도 다른 줄의 값 칸은 그대로(같은 칸)
await openN('m');
while (await ev(`document.querySelectorAll('${nf} [data-map-row]').length > 1`)) { await click(`${nf} [data-map-row="1"] .nf-x`); await sleep(80); } // 겹친 이름 시험에서 남은 칸 정리 (이름이 겹치기 전 '칸2'는 반영돼 있었음)
await click(`${nf} [data-map-add]`); await setVal(`${nf} [data-map-row="1"] [data-field="map-name"]`, '2024');
await click(`${nf} [data-map-add]`); await setVal(`${nf} [data-map-row="2"] [data-field="map-name"]`, '1');
await openN('c'); await openN('m');
r.칸순서_유지 = await ev(`[...document.querySelectorAll('${nf} [data-field="map-name"]')].map((e) => e.value).join(',') === '이름,2024,1'`);
if (!r.칸순서_유지) console.log('칸순서', await ev(`[...document.querySelectorAll('${nf} [data-field="map-name"]')].map((e) => e.value).join(',')`), JSON.stringify((await cfgOf()).map));
await ev(`window.__vf2 = document.querySelector('${nf} [data-map-row="2"] .vf'); true`);
await click(`${nf} [data-map-row="1"] .nf-x`);
r.줄지움_칸유지 = !!(await until(`document.querySelectorAll('${nf} [data-map-row]').length === 2 && document.querySelector('${nf} [data-map-row="1"] .vf') === window.__vf2`));
// 3 기준 값: 초점만 주고 벗어나면 그대로 · 007·1e3·true = 글 · 12 = 숫자 · "12" = 글(따옴표 유지)
await openN('c');
const c0 = (await cfgOf()).right;
await ev(`(() => { const e = document.querySelector('${nf} [data-field="right"]'); e.focus(); e.blur(); return true; })()`);
const c1 = (await cfgOf()).right;
const setRight = async (t) => { await setVal(`${nf} [data-field="right"]`, t); await ev(`document.querySelector('${nf} [data-field="right"]').dispatchEvent(new FocusEvent('focusout', { bubbles: true })); true`); await sleep(100); return (await cfgOf()).right; };
const rv = [await setRight('007'), await setRight('1e3'), await setRight('true'), await setRight('12'), await setRight('"12"')];
const shownQ = await ev(`document.querySelector('${nf} [data-field="right"]').value`);
r.기준값_규칙 = c0 === 5 && c1 === 5 && JSON.stringify(rv) === JSON.stringify(['007', '1e3', 'true', 12, '12']) && shownQ === '"12"';
if (!r.기준값_규칙) console.log('기준값', c0, c1, JSON.stringify(rv), shownQ);
// 조건 문장: 조사(받은 것 · 개수 → '가', 기준 12 → '와 같으면'), 어떻게 고르기는 같은 줄, 맞음/아님 길 표시
await setSel(`${nf} [data-field="op"]`, 'eq');
r.조건_조사_한줄 = await ev(`(() => { const t = document.querySelector('${nf} .nf-cond').innerText.replace(/\\s+/g, ' '); const op = document.querySelector('${nf} [data-field="op"]'), l = document.querySelector('${nf} [data-field="left"]'); return t.includes('개수') && / 가 /.test(' ' + t + ' ') && op.selectedOptions[0].textContent === '와 같으면' && Math.abs(op.getBoundingClientRect().top - document.querySelector('${nf} [data-field="right"]').getBoundingClientRect().top) < 4 && document.querySelector('${nf} .nf-ports').textContent === '맞음 →아님 →'; })()`);
await wf2('7_form_condition.png');
// 4 정해진 시간: 방식을 바꿨다 돌아오면 앞 값 그대로 · 빈 간격 = 빨간 테두리, 저장 값은 그대로
await openN('s');
await setSel(`${nf} [data-field="mode"]`, 'daily'); await until(`!!document.querySelector('${nf} [data-field="at"]')`);
await setVal(`${nf} [data-field="at"]`, '07:30');
await setSel(`${nf} [data-field="mode"]`, 'every'); await until(`!!document.querySelector('${nf} [data-field="hours"]')`);
const h1 = await ev(`document.querySelector('${nf} [data-field="hours"]').value`);
await setSel(`${nf} [data-field="mode"]`, 'daily'); await until(`!!document.querySelector('${nf} [data-field="at"]')`);
const a1 = await ev(`document.querySelector('${nf} [data-field="at"]').value`);
await setSel(`${nf} [data-field="mode"]`, 'every'); await until(`!!document.querySelector('${nf} [data-field="hours"]')`);
await setVal(`${nf} [data-field="hours"]`, '');
const emptyBad = await ev(`document.querySelector('${nf} [data-field="hours"]').classList.contains('bad')`);
r.시간_방식기억_빈칸 = h1 === '4' && a1 === '07:30' && emptyBad && (await cfgOf()).hours === 4;
// 매주: 요일 칩 고르기 (월 기본 → 수 추가 → 마지막 하나는 못 끔), 시각 유지
await setSel(`${nf} [data-field="mode"]`, 'weekly'); await until(`!!document.querySelector('${nf} [data-field="days"]')`);
await click(`${nf} [data-day="3"]`); await until(`(document.querySelector('${nf} [data-day="3"]')||{}).getAttribute && document.querySelector('${nf} [data-day="3"]').getAttribute('aria-pressed') === 'true'`);
const wc1 = await cfgOf(); await click(`${nf} [data-day="1"]`); await click(`${nf} [data-day="3"]`);
const wc2 = await cfgOf();
r.매주_요일칩 = wc1.mode === 'weekly' && JSON.stringify(wc1.days) === '[1,3]' && /^\d\d:\d\d$/.test(wc1.at) && JSON.stringify(wc2.days) === '[3]';
await setSel(`${nf} [data-field="mode"]`, 'every'); await until(`!!document.querySelector('${nf} [data-field="hours"]')`);
// 가져오기: 인터넷 주소 ↔ 예시 데이터를 바꿔도 각자 값 기억
await openN('g');
await setSel(`${nf} [data-field="mode"]`, 'http'); await until(`!!document.querySelector('${nf} [data-field="url"] [data-vf-raw-toggle]')`);
await click(`${nf} [data-field="url"] [data-vf-raw-toggle]`); await setVal(`${nf} [data-field="url"] [data-vf-raw]`, 'https://x.example/a'); await click(`${nf} [data-field="url"] [data-vf-raw-toggle]`);
await setSel(`${nf} [data-field="mode"]`, 'sample'); await until(`!!document.querySelector('${nf} [data-field="path-pick"]')`);
const p1 = await ev(`document.querySelector('${nf} [data-field="path-pick"]').value`);
await setSel(`${nf} [data-field="mode"]`, 'http'); await until(`!!document.querySelector('${nf} [data-field="url"]')`);
r.가져오기_방식기억 = p1 === '$.customers' && (await cfgOf()).url === 'https://x.example/a';
// 6 값 칸에 밖의 것을 놓기: 태그(data-raw)는 무시하고 보통 글만
await openN('n');
await ev(`(() => { const box = document.querySelector('${nf} [data-field="message"] .vf'), ed = box.querySelector('[data-vf-ed]'), rc = ed.getBoundingClientRect(); const dt = new DataTransfer(); dt.setData('text/html', '<span data-raw="{{$.evil}}">악성</span>'); dt.setData('text/plain', '안녕'); const at = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: rc.right - 4, clientY: rc.top + 10 }; box.dispatchEvent(new DragEvent('dragover', at)); box.dispatchEvent(new DragEvent('drop', at)); return true; })()`);
await sleep(200);
const msg6 = (await cfgOf()).message;
r.밖의것놓기_글만 = msg6 === 'x안녕' && !(await ev(`[...document.querySelectorAll('${nf} [data-raw]')].some((e) => e.dataset.raw.includes('evil'))`));
if (!r.밖의것놓기_글만) console.log('놓기', msg6);
// 7 피커: 보기 바꾸면 닫힘 · 더블클릭 뒤 세 번째 누름은 무시 · 노드에 초점이 있으면 Tab은 보통 이동
await ev(`document.querySelector('${pf} [data-ndv-close]')?.click(); true`);
await click(`${pf} [data-plus-canvas]`); await until(`!!document.querySelector('${PK}')`);
await click(`${pf} .wf-view-runs`); await sleep(200);
const gone1 = await ev(`!document.querySelector('${PK}')`);
await click(`${pf} .wf-view-edit`); await sleep(300);
r.피커_보기바꾸면닫힘 = gone1 && await ev(`!document.querySelector('${PK}')`);
const ep = await ev(`(() => { const c = document.querySelector('${pf} .fe-canvas').getBoundingClientRect(); return { x: Math.round(c.left + 90), y: Math.round(c.bottom - 90) }; })()`);
for (const cc of [1, 2, 3]) { await call('Input.dispatchMouseEvent', { type: 'mousePressed', x: ep.x, y: ep.y, button: 'left', buttons: 1, clickCount: cc }); await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: ep.x, y: ep.y, button: 'left', buttons: 0, clickCount: cc }); }
await sleep(250);
r.피커_세번누름유지 = await ev(`!!document.querySelector('${PK}')`);
await pickerEsc(); await until(`!document.querySelector('${PK}')`);
await ev(`document.querySelector('${pf} .react-flow__node[data-id="go"]').focus(); true`);
await keyMod('Tab', 'Tab', 9, 0);
r.노드초점_Tab보통 = await ev(`!document.querySelector('${PK}')`);
// 10 알림 요약: 칩은 이름으로 · 목록 첫 줄 칩 이름에 '1번째' 없음 (풍선에 '첫 줄')
await openN('n'); await click(`${nf} [data-field="message"] [data-vf-raw-toggle]`); await setVal(`${nf} [data-field="message"] [data-vf-raw]`, '결제 {{$.text}}', 'HTMLTextAreaElement'); await click(`${nf} [data-field="message"] [data-vf-raw-toggle]`);
r.알림요약_칩이름 = !!(await until(`document.querySelector('${pf} [data-node="n"] .fe-node-s')?.textContent.trim() === '결제 받은 것 · 글'`));
await openN('m');
r.칩이름_첫줄 = await ev(`(() => { const c = document.querySelector('${nf} [data-map-row="0"] .vf-chip'); return c && c.textContent.trim() === '받은 것 · 이름' && c.title.startsWith('첫 줄'); })()`);


// 18. 명령 실행 단계 · 승인 · 결과 보기 · 칸 정리 섞인 미리 보기 · 머리의 고정·agent 옮기기
const cmdText = "Write-Output hello; [Console]::Error.WriteLine('oops')"; // 서버는 PowerShell로 실행
const cf = (await api('POST', '/api/workflows', { as: '@나', name: '명령 시험', agentId: AG.id, flow: { nodes: [
  { id: 'go', type: 'trigger.manual', config: {} }, { id: 'cmd1', type: 'command', config: { cmd: cmdText } },
  { id: 'g', type: 'fetch', config: { mode: 'sample', path: '$.failedPayments' } }, { id: 'm', type: 'map', config: { map: { t: '값: {{$[0]}}' } } }],
  edges: [{ from: ['go', 'out'], to: ['cmd1', 'in'] }, { from: ['go', 'out'], to: ['g', 'run'] }, { from: ['g', 'result'], to: ['m', 'in'] }] } })).workflow;
if (!cf) console.log('명령 Workflow 만들기 실패');
else {
  await openWf(cf.id);
  const pq = `[data-pane="wf:${cf.id}"]`, nq = `${pq} .fe-ndv`;
  await until(`document.querySelectorAll('${pq} .fe-node').length === 4`);
  r.명령_캔버스_승인필요 = !!(await until(`document.querySelector('${pq} [data-node="cmd1"] [data-approval="need"]')?.textContent === '승인 필요' && document.querySelector('${pq} [data-node="cmd1"] .fe-node-s')?.textContent.trim().startsWith('Write-Output hello')`));
  await click(`${pq} [data-node="cmd1"]`); await until(`document.querySelector('${nq}')?.dataset.ndv === 'cmd1'`);
  const ct = await ev(`document.querySelector('${nq} [data-col="set"]').innerText.replace(/\s+/g, ' ')`);
  const mono = await ev(`/Consolas|mono/i.test(getComputedStyle(document.querySelector('${nq} [data-field="cmd"] textarea')).fontFamily) && document.querySelector('${nq} [data-field="cmd"] textarea').value === ${JSON.stringify(cmdText)}`);
  await click(`${nq} [data-more]`);
  r.명령_문장 = ct.includes('실행') && !/\{\{|\$\./.test(ct) && mono && !!(await until(`!!document.querySelector('${nq} [data-field="cwd"]') && document.querySelector('${nq} [data-field="timeoutSec"]')?.placeholder === '120'`));
  if (!r.명령_문장) console.log('명령 문장', ct, mono);
  // 승인: '승인' → 그 자리에 정확한 명령 → 확인 → 승인됨 (canvas 칩 사라짐, 서버에 저장)
  r.명령_패널_승인필요 = !!(await until(`!!document.querySelector('${nq} [data-approval="need"]') && !!document.querySelector('${nq} [data-approve]')`));
  await click(`${nq} [data-approve]`);
  const boxCmd = await until(`document.querySelector('${nq} [data-approve-box] [data-approve-cmd]')?.textContent`);
  await click(`${nq} [data-approve-yes]`);
  r.명령_승인흐름 = boxCmd === cmdText && !!(await until(`!!document.querySelector('${nq} [data-approval="ok"]') && !document.querySelector('${pq} [data-node="cmd1"] [data-approval]')`, 6000))
    && (await wf(cf.id)).approval?.cmd1?.ok === true; // 서버: { ok, at } | false
  if (!r.명령_승인흐름) console.log('승인', boxCmd, JSON.stringify((await wf(cf.id))?.approval));
  // 명령을 고치면 다시 '승인 필요', 되돌리면 승인됨
  await setVal(`${nq} [data-field="cmd"] textarea`, 'Write-Output changed', 'HTMLTextAreaElement');
  const again = !!(await until(`!!document.querySelector('${nq} [data-approval="need"]') && !!document.querySelector('${pq} [data-node="cmd1"] [data-approval="need"]')`));
  await setVal(`${nq} [data-field="cmd"] textarea`, cmdText, 'HTMLTextAreaElement');
  r.명령_바꾸면_다시승인 = again && !!(await until(`!!document.querySelector('${nq} [data-approval="ok"]')`));
  // 따로 띄우는 명령(Start-Process 등) = 승인 확인 칸에 경고 한 줄. 평범한 명령엔 없음
  await setVal(`${nq} [data-field="cmd"] textarea`, 'Start-Process notepad', 'HTMLTextAreaElement');
  await until(`!!document.querySelector('${nq} [data-approve]')`); await click(`${nq} [data-approve]`);
  const warnTxt = await until(`document.querySelector('${nq} [data-approve-box] [data-approve-warn]')?.textContent`);
  await click(`${nq} [data-approve-no]`);
  await setVal(`${nq} [data-field="cmd"] textarea`, 'Write-Output plain', 'HTMLTextAreaElement');
  await until(`!!document.querySelector('${nq} [data-approve]')`); await click(`${nq} [data-approve]`);
  await until(`!!document.querySelector('${nq} [data-approve-box]')`);
  const noWarn = !(await ev(`!!document.querySelector('${nq} [data-approve-warn]')`));
  await click(`${nq} [data-approve-no]`);
  await setVal(`${nq} [data-field="cmd"] textarea`, cmdText, 'HTMLTextAreaElement');
  r.명령_따로띄움_경고 = warnTxt === '따로 띄우는 프로그램은 시간 초과 때 같이 꺼지지 않을 수 있어요.' && noWarn && !!(await until(`!!document.querySelector('${nq} [data-approval="ok"]')`));
  if (!r.명령_따로띄움_경고) console.log('경고', warnTxt, noWarn);
  // 결과: 코드 칩 + 출력 글 + 오류 글(경고 색)
  await click(`${nq} [data-run-step]`);
  r.명령_결과보기 = !!(await until(`(() => { const o = document.querySelector('${nq} [data-col="out"] [data-cmd-out]'); if (!o) return false; const so = o.querySelector('[data-stdout]'), se = o.querySelector('[data-stderr]'); return o.querySelector('[data-exit="0"]')?.textContent === '코드 0' && so?.textContent.includes('hello') && se?.textContent.includes('oops') && getComputedStyle(se).color === 'rgb(253, 176, 34)'; })()`, 15000));
  if (!r.명령_결과보기) console.log('명령 결과', await ev(`document.querySelector('${nq} [data-col="out"]')?.innerText.slice(0, 300)`));
  await wf2('9_command.png');
  // 칸 정리: 글 + 값이 섞이면 객체를 '이름: 값'으로 (JSON 글 아님)
  await click(`${pq} [data-node="m"]`); await until(`document.querySelector('${nq}')?.dataset.ndv === 'm'`);
  await click(`${nq} [data-run-step]`);
  r.칸정리_섞인미리보기 = !!(await until(`(() => { const t = document.querySelector('${nq} [data-map-preview] td')?.textContent || ''; return t.startsWith('값: ') && t.includes('name: ') && !t.includes('{'); })()`, 10000));
  if (!r.칸정리_섞인미리보기) console.log('섞인 미리 보기', await ev(`document.querySelector('${nq} [data-map-preview] td')?.textContent`));
  await ev(`document.querySelector('${pq} [data-ndv-close]')?.click(); true`);
  // 고정: 아이콘 → 눌림 + 서버 pins에 있음 → 다시 누르면 풀림
  const pinsHas = async () => ((await api('GET', '/api/pins?as=%40%EB%82%98')).pins || []).some((x) => x.kind === 'wf' && x.id === cf.id);
  await click(`${pq} [data-pin]`);
  const pinOn = !!(await until(`document.querySelector('${pq} [data-pin]')?.getAttribute('aria-pressed') === 'true'`)) && await poll(pinsHas);
  await click(`${pq} [data-pin]`);
  r.고정_토글 = pinOn && !!(await until(`document.querySelector('${pq} [data-pin]')?.getAttribute('aria-pressed') === 'false'`)) && await poll(async () => !(await pinsHas()));
  // agent 옮기기: 메뉴(지금 agent 없음) → 고르면 서버 agentId가 바뀌고 탭은 그대로
  await click(`${pq} [data-move]`);
  const menuOk = !!(await until(`!!document.querySelector('${pq} [data-move-menu] [data-move-to="${AG2.id}"]') && !document.querySelector('${pq} [data-move-menu] [data-move-to="${AG.id}"]')`));
  await click(`${pq} [data-move-to="${AG2.id}"]`);
  r.agent옮기기 = menuOk && await poll(async () => (await wf(cf.id)).agentId === AG2.id) && !(await ev(`!!document.querySelector('${pq} [data-move-menu]')`))
    && !!(await until(`[...document.querySelectorAll('.aw-toast')].some((e) => e.textContent.includes('옮겼어요'))`, 3000));
}

// 19. 실행 중인 노드 표시: 느린 가짜 agent 단계가 도는 동안 st-running, 끝나면 성공 배지 (프롬프트의 [mock-ms:2500] = 가짜 agent 지연)
const rw = (await api('POST', '/api/workflows', { as: '@나', name: '진행 시험', agentId: AG.id, flow: { nodes: [
  { id: 'go', type: 'trigger.manual', config: {} }, { id: 'ag', type: 'agent', config: { projectId: AG.id, prompt: '한 줄로 답해요 [mock-ms:2500]' } }],
  edges: [{ from: ['go', 'out'], to: ['ag', 'in'] }] } })).workflow;
if (!rw) console.log('진행 Workflow 만들기 실패');
else {
  await openWf(rw.id);
  const rq = `[data-pane="wf:${rw.id}"]`;
  await until(`document.querySelectorAll('${rq} .fe-node').length === 2`);
  await api('POST', `/api/workflows/${rw.id}/run`, { as: '@나' });
  r.진행_도는노드 = !!(await until(`document.querySelector('${rq} [data-node="ag"]')?.classList.contains('st-running')`, 4000));
  r.진행_끝난노드 = !!(await until(`!document.querySelector('${rq} [data-node="ag"]')?.classList.contains('st-running') && !!document.querySelector('${rq} [data-node="ag"] [data-badge="ok"]')`, 8000));
  // 20. 11-25 단축키: 노드 고르고 Ctrl+→ = 같은 종류 새 단계가 이어짐 · Ctrl+↓ = 복제 + 같은 앞 화살표 (병렬 갈래) · 잇는 점 16px
  const nb = await ev(`(() => { const b = document.querySelector('${rq} [data-node="ag"] .fe-node-t').getBoundingClientRect(); return { x: b.left + 20, y: b.top + 10 }; })()`);
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', x: nb.x, y: nb.y, button: 'left', buttons: 1, clickCount: 1 }); await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: nb.x, y: nb.y, button: 'left', buttons: 0, clickCount: 1 }); await sleep(300);
  await ev(`document.querySelector('${rq} [data-ndv-close]')?.click(); true`); await sleep(200);
  await keyMod('ArrowRight', 'ArrowRight', 39, 2);
  const kr = await until(`document.querySelectorAll('${rq} .fe-node').length === 3 && document.querySelectorAll('${rq} .react-flow__edge').length === 2 && !!document.querySelector('${rq} [data-node="agent1"]')`, 3000);
  await ev(`document.querySelector('${rq} [data-ndv-close]')?.click(); true`); await sleep(200);
  const nb2 = await ev(`(() => { const b = document.querySelector('${rq} [data-node="agent1"] .fe-node-t').getBoundingClientRect(); return { x: b.left + 20, y: b.top + 10 }; })()`);
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', x: nb2.x, y: nb2.y, button: 'left', buttons: 1, clickCount: 1 }); await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: nb2.x, y: nb2.y, button: 'left', buttons: 0, clickCount: 1 }); await sleep(300);
  await ev(`document.querySelector('${rq} [data-ndv-close]')?.click(); true`); await sleep(200);
  await keyMod('ArrowDown', 'ArrowDown', 40, 2);
  const kd = await until(`document.querySelectorAll('${rq} .fe-node').length === 4 && document.querySelectorAll('${rq} .react-flow__edge').length === 3`, 3000);
  const hs = await ev(`document.querySelector('${rq} .react-flow__handle').getBoundingClientRect().width`);
  r.단축키_이어짐_병렬 = !!kr && !!kd && hs >= 16;
  if (!r.단축키_이어짐_병렬) console.log({ kr, kd, hs, n: await ev(`[...document.querySelectorAll('${rq} .fe-node')].map((e) => e.dataset.node).join()`) });
}

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
