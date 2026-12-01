// 대화 조각 화면 시험 (11-28 S3, CDP · headless Edge). 진짜 claude 없음. tests/run.mjs가 띄운 시험 서버 + 시험 창 (dist 서빙)
//   실행: node tests/run.mjs parts_ui
// P1 workflow 조각이 입력칸 칩(작은 그림)으로 · P2 사진 올리기 = 썸네일 · P3 보내면 글 + 조각, 말풍선 위 미리보기, 칩 비움
// P4 옛 글 "첨부:" = 파일 미리보기 + 글만 말풍선 · P5 agent 답의 workflow 부품 → [가져오기] = 캔버스에 놓임(실행 안 함) · P6 다시 가져오기 = 덧붙임(id 겹침 없음) · P7 [복사] = 클립보드에 workflow 조각
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { clipToPart } from '../shared/parts.mjs';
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
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return r.json().catch(() => ({})); };
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const fire = (name, detail) => ev(`window.dispatchEvent(new CustomEvent(${JSON.stringify(name)}, { detail: ${JSON.stringify(detail)} })), true`);
await call('Emulation.setDeviceMetricsOverride', { width: 1400, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)
const shot = async (name) => { if (!process.env.SHOTS) return; fs.mkdirSync(process.env.SHOTS, { recursive: true }); const s = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(process.env.SHOTS, name), Buffer.from(s.result.data, 'base64')); };
const ME = '@나', r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });
const plan = (n, p = 's') => ({ nodes: Array.from({ length: n }, (_, i) => ({ id: p + i, kind: 'step', name: '단계' + i, items: [{ type: 'query', text: `할 일 ${i}` }] })), edges: Array.from({ length: n - 1 }, (_, i) => ({ from: [p + i, 'out'], to: [p + (i + 1), 'in'] })) });

const conv = (await api('POST', '/api/convs', { as: ME })).conv;
await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`);
await go(`${BASE}/?mode=agent`);
await fire('mmp:open-conv', { id: conv.id });
const pane = `[data-pane="conv:${conv.id}"]`, C = `${pane} [data-composer]`;
await until(`document.querySelector('${pane}')?.style.display === 'flex'`); await sleep(500);

// P1
await fire('acora:attach', { convId: conv.id, part: { type: 'workflow', title: '리서치', plan: plan(2) } });
const p1 = await until(`(() => { const c = document.querySelector('${C} [data-cmp-attach] [data-part="workflow"]'); return c && c.querySelectorAll('[data-wf-mini-node]').length === 2 && c.textContent.includes('리서치'); })()`);
r.P1_workflow_칩 = !!p1;

// P2
const png = path.join(os.tmpdir(), `점 ${Date.now()}.png`);
fs.writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
await call('DOM.enable');
const doc = await call('DOM.getDocument', { depth: -1 });
const q = await call('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: `${C} input[type=file]` });
await call('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files: [png] });
const p2 = await until(`(() => { const i = document.querySelector('${C} [data-part="image"] img'); return i && i.complete && i.naturalWidth > 0; })()`);
r.P2_사진_썸네일 = !!p2;

// P3
await ev(`(() => { const t = document.querySelector('${C} textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, '이것들 봐 줘'); t.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
await click(`${C} .aw-send`);
let sent = null; for (let i = 0; i < 30 && !sent; i++) { const d = await api('GET', `/api/convs/${conv.id}/messages?as=${encodeURIComponent(ME)}`); sent = (d.messages || []).find((m) => m.authorType === 'human' && m.text === '이것들 봐 줘'); if (!sent) await sleep(200); }
const p3 = sent && await until(`(() => { const m = document.querySelector('${pane} [data-msg="${sent.id}"]'); if (!m) return false; const i = m.querySelector('[data-part="image"] img');
  return !!i && i.naturalWidth > 0 && !!m.querySelector('[data-part="workflow"] [data-wf-mini]') && m.querySelector('.aw-bubble')?.textContent === '이것들 봐 줘' && !document.querySelector('${C} [data-cmp-attach]'); })()`);
r.P3_보내기_조각 = !!p3 && sent.parts.map((p) => p.type).join() === 'workflow,image' && !!sent.parts[1].media;
if (!r.P3_보내기_조각) console.log({ sent });

// P4
await fire('acora:test-msg', { convId: conv.id, msg: { id: 'LEG', authorType: 'human', author: ME, text: '보고서\n\n첨부:\n- C:/x/a.pdf' } });
r.P4_옛_첨부 = !!(await until(`(() => { const m = document.querySelector('${pane} [data-msg="LEG"]'); return m && m.querySelector('[data-part="file"]')?.textContent.includes('a.pdf') && m.querySelector('.aw-bubble')?.textContent === '보고서'; })()`));

// P5
const ui = JSON.stringify({ bundle: 'workflow', title: '경쟁사 리포트', plan: plan(3, 'w') });
await fire('acora:test-msg', { convId: conv.id, msg: { id: 'WFM', authorType: 'agent', author: 'AI', text: '이렇게 묶으면 됩니다.\n\n```ui\n' + ui + '\n```' } });
const b5 = `${pane} [data-msg="WFM"] [data-ui-workflow]`;
const shown = await until(`document.querySelectorAll('${b5} [data-plan-node], ${b5} [data-wf-mini-node]').length === 3`); // 11-29 C6: 화면 안 = 편집기, 멀면 작은 그림
await click(`${b5} [data-wf-import]`);
const ed = `${pane} [data-plan-editor]`;
const p5 = await until(`document.querySelectorAll('${ed} [data-plan-node]').length === 3 && document.querySelector('${b5} .gu-wf-st')?.textContent === '캔버스에 넣었어요'`);
const runs = (await api('GET', `/api/convs/${conv.id}/messages?as=${encodeURIComponent(ME)}`)).conv?.run;
r.P5_가져오기_캔버스 = !!shown && !!p5 && !runs;

// P6
await click(`${b5} [data-wf-import]`);
const p6 = await until(`(() => { const ids = [...document.querySelectorAll('${ed} [data-plan-node]')].map((e) => e.dataset.planNode); return ids.length === 6 && new Set(ids).size === 6; })()`);
r.P6_다시_가져오기_덧붙임 = !!p6;

// P7
await call('Browser.grantPermissions', { origin: new URL(BASE).origin, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
await call('Page.bringToFront');
await click(`${b5} [data-wf-copy]`);
await until(`document.querySelector('${b5} .gu-wf-st')?.textContent === '복사했어요'`, 3000);
const clip = await ev(`navigator.clipboard.readText().catch((e) => 'ERR ' + e.message)`);
const part = clipToPart(clip);
r.P7_복사 = part?.type === 'workflow' && part.title === '경쟁사 리포트' && part.plan.nodes.length === 4; // + 시작점 (11-28 C1)
if (!r.P7_복사) console.log({ clip: String(clip).slice(0, 120) });

// P8 agent 글의 workflow 조각 (workflow_draft 도구 결과, P1) → 같은 카드 · 가져오기 = 캔버스 (이미 6개 → 덧붙여 8개)
await fire('acora:test-msg', { convId: conv.id, msg: { id: 'WFP', authorType: 'agent', author: 'AI', text: '', parts: [{ type: 'workflow', title: '조각 workflow', plan: plan(2, 'q') }] } });
const b8 = `${pane} [data-msg="WFP"] [data-ui-workflow]`;
const s8 = await until(`document.querySelectorAll('${b8} [data-plan-node], ${b8} [data-wf-mini-node]').length === 2`);
await click(`${b8} [data-wf-import]`);
r.P8_조각_workflow_가져오기 = !!s8 && !!(await until(`document.querySelectorAll('${ed} [data-plan-node]').length === 8`));

// P9 (A2) 글 ⋯ [다른 대화로] → 'agent → 대화' 고르기 → 그 agent [새 대화] = 새 대화가 열리고 입력칸에 인용 칩 (보내지 않음)
const ag9 = (await api('POST', '/api/agents', { as: ME, name: '인용시험', role: '', visibility: 'public' })).agent;
const old9 = (await api('POST', '/api/convs', { as: ME, projectId: ag9.id })).conv;
await fire('acora:test-msg', { convId: conv.id, msg: { id: 'QT1', authorType: 'agent', author: '날씨봇', text: '오늘 부산은 맑고 낮 최고 18도' } });
await until(`!!document.querySelector('${pane} [data-msg="QT1"] [data-msg-more]')`);
const noLive = await ev(`!document.querySelector('${pane} [data-partial] [data-msg-more]')`);
await click(`${pane} [data-msg="QT1"] [data-msg-more]`);
await until(`!!document.querySelector('[data-msg-forward]')`);
const menu9 = await ev(`[...document.querySelectorAll('.cm-more-menu button')].map((b) => b.textContent).join('|')`);
await click('[data-msg-forward]');
const rows9 = await until(`(() => { const p = document.querySelector('[data-conv-picker]'); const a = p && [...p.querySelectorAll('[data-pick-agent]')].map((b) => b.dataset.pickAgent + ':' + b.textContent); return a && a.length >= 2 && a.join('|'); })()`);
await click(`[data-conv-picker] [data-pick-agent="${ag9.id}"]`);
const sub9 = await until(`(() => { const p = document.querySelector('[data-conv-picker]'); return p?.querySelector('[data-pick-new]') && { n: !!p.querySelector('[data-pick-new]'), old: !!p.querySelector('[data-pick-conv="${old9.id}"]'), here: !!p.querySelector('[data-pick-conv="${conv.id}"]') }; })()`);
await shot('parts_9_picker.png');
const n9 = ((await api('GET', `/api/convs?as=${encodeURIComponent(ME)}`)).convs || []).filter((c) => c.projectId === ag9.id).length;
await click('[data-conv-picker] [data-pick-new]');
const new9 = await (async () => { for (let i = 0; i < 40; i++) { const c = ((await api('GET', `/api/convs?as=${encodeURIComponent(ME)}`)).convs || []).find((x) => x.projectId === ag9.id && x.id !== old9.id); if (c) return c; await sleep(200); } return null; })();
const C9 = `[data-pane="conv:${new9?.id}"] [data-composer]`;
const chip9 = new9 && await until(`(() => { const on = document.querySelector('.aw-tab.on')?.dataset.tab === 'conv:${new9.id}', c = document.querySelector('${C9} [data-cmp-attach] [data-part="quote"]'); return on && c && { text: c.textContent, n: document.querySelectorAll('${C9} [data-part]').length, picker: !!document.querySelector('[data-conv-picker]') }; })()`);
await shot('parts_9_quote.png');
const msgs9 = new9 ? (await api('GET', `/api/convs/${new9.id}/messages?as=${encodeURIComponent(ME)}`)).messages || [] : null;
r.P9_다른대화로_인용칩 = noLive && menu9 === '다른 대화로' && String(rows9).startsWith('default:기본 비서') && String(rows9).includes(`${ag9.id}:인용시험`) && sub9?.old && !sub9.here && n9 === 1 && !!new9
  && /오늘 부산은 맑고/.test(chip9?.text || '') && /날씨봇/.test(chip9.text) && chip9.n === 1 && !chip9.picker && msgs9?.length === 0;
if (!r.P9_다른대화로_인용칩) console.log({ noLive, menu9, rows9, sub9, n9, new9: new9?.id, chip9, msgs9: msgs9?.length });
// P10 붙이는 길 하나에 글도: 'acora:attach' {convId, part, text} → 칩 + 입력 글 (Ask가 쓸 길) · 이미 있는 대화로 넘기기 · 보내면 인용 조각 + 글
await fire('acora:attach', { convId: new9?.id, part: { type: 'quote', text: '둘째 인용', source: '플러그인' }, text: '이거 설명해 줘' });
const t10 = await until(`document.querySelector('${C9} textarea')?.value === '이거 설명해 줘' && document.querySelectorAll('${C9} [data-part="quote"]').length === 2`);
await click(`${C9} .aw-send`);
const sent10 = new9 && await (async () => { for (let i = 0; i < 25; i++) { const m = ((await api('GET', `/api/convs/${new9.id}/messages?as=${encodeURIComponent(ME)}`)).messages || []).find((x) => x.authorType === 'human'); if (m) return m; await sleep(200); } return null; })();
const bub10 = await until(`document.querySelectorAll('[data-pane="conv:${new9?.id}"] .aw-msg.me [data-part="quote"]').length === 2`);
r.P10_붙이는길_칩과_글 = !!t10 && sent10?.text === '이거 설명해 줘' && sent10.parts?.map((p) => p.type + ':' + (p.source || '')).join() === 'quote:날씨봇,quote:플러그인' && !!bub10;
if (!r.P10_붙이는길_칩과_글) console.log({ t10, sent10, bub10 });

ws.close();
const keys = Object.keys(r), ok = keys.filter((k) => r[k]);
for (const k of keys) console.log(`${r[k] ? 'PASS' : 'FAIL'} ${k}`);
console.log(`\n${ok.length}/${keys.length} 통과`);
process.exit(ok.length === keys.length ? 0 : 1);
