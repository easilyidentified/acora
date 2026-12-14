// 첨부 미리보기 화면 시험 (v10 D, PartCard → FileViewer · 첨부 바이트 주소 /api/convs/:id/parts/file)
// P1 보낸 글의 파일 조각 누르면 보기 창 · P3 (v11) 보내기 전 입력칸 칩도 (글 내용 그대로) · Esc 닫힘 · P2 파일이 없어지면 한 줄 오류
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
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const r = {};
await call('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
const ME = '@나';
const conv = (await api('POST', '/api/convs', { as: ME })).conv; // 기본 비서 대화 (작업 폴더 없음)
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acora-part-')); // 첨부 = PC 어디든 절대 경로 (작업 폴더 밖)
const up = { path: path.join(dir, '메모.txt') }, up2 = { path: path.join(dir, '지울.txt') };
fs.writeFileSync(up.path, '첨부 미리보기 글'); fs.writeFileSync(up2.path, '곧 지움');
const mr = await api('POST', `/api/convs/${conv.id}/messages`, { as: ME, text: '봐 줘', parts: [{ type: 'file', path: up.path }, { type: 'file', path: up2.path }] }), m = mr.message;
if (!m) console.log('글 실패', JSON.stringify(mr));
await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`); // 사람 전용 API (입력칸 올리기)
await go(`${BASE}/?mode=agent`);
await ev(`window.dispatchEvent(new CustomEvent('mmp:open-conv', { detail: { id: ${JSON.stringify(conv.id)} } })); true`);
const card = (n) => `[data-msg="${m.id}"] [data-part-open]:nth-of-type(${n})`;
r.카드 = !!(await until(`document.querySelectorAll('[data-msg="${m.id}"] [data-part-open]').length === 2`));
await click(`[data-msg="${m.id}"] [data-part-open]`);
r.P1_보기창_글 = !!(await until(`document.querySelector('[data-viewer="text"] [data-k~=fv-pre]')?.textContent === '첨부 미리보기 글'`));
r.P1_첨부버튼없음 = await ev(`!document.querySelector('[data-viewer-attach]') && !document.querySelector('[data-viewer-prev]')`);
await ev(`document.querySelector('[data-k~=fv]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true`);
r.P1_Esc닫힘 = !!(await until(`!document.querySelector('[data-viewer-back]')`));
fs.rmSync(up2.path, { force: true });
await ev(`document.querySelectorAll('[data-msg="${m.id}"] [data-part-open]')[1].click(); true`);
r.P2_없으면_오류 = !!(await until(`document.querySelectorAll('[data-msg="${m.id}"] [data-part-err]').length === 1 && !document.querySelector('[data-viewer-back]')`));
// P3 (v11) 보내기 전 입력칸 칩: 올린 파일 칩 누르면 같은 보기 창
const setFiles = async (sel, files) => { await call('DOM.enable'); const doc = await call('DOM.getDocument', { depth: -1 }); const q = await call('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: sel }); if (!q.result?.nodeId) return false; await call('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files }); return true; };
const pane = `[data-pane="conv:${conv.id}"]`, up3 = path.join(dir, 'chip.txt'); fs.writeFileSync(up3, '칩 미리보기 글');
r.P3_올림 = await setFiles(`${pane} input[type="file"]`, [up3]) && !!(await until(`!!document.querySelector('${pane} [data-cmp-attach] [data-part-open]')`));
await click(`${pane} [data-cmp-attach] [data-part-open]`);
r.P3_칩_보기창 = !!(await until(`document.querySelector('[data-viewer="text"] [data-k~=fv-pre]')?.textContent === '칩 미리보기 글'`));
await ev(`document.querySelector('[data-k~=fv]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true`);
r.P3_닫힘_칩그대로 = !!(await until(`!document.querySelector('[data-viewer-back]') && !!document.querySelector('${pane} [data-cmp-attach] [data-part]')`));
const bad = Object.entries(r).filter(([, v]) => v !== true);
console.log(r);
console.log(bad.length ? `실패 ${bad.length}: ${bad.map(([k]) => k).join(', ')}` : '모두 통과');
console.log(`${Object.keys(r).length - bad.length}/${Object.keys(r).length} ${bad.length ? 'FAIL' : 'PASS'}`); // run.mjs가 세는 줄
ws.close();
