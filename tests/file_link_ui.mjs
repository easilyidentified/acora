// 이 PC 위치 링크 시험 (v9 K): file:///… = 위치 칩 → 바탕화면 앱 다리 revealPath(주소 그대로) · 없는 위치 = 한 줄 · 다른 컴퓨터 주소(file://host/) = 링크 아님 · 브라우저 = 글자
// 다리는 흉내(Page.addScriptToEvaluateOnNewDocument). 경로 검사 자체는 desktop_smoke·메인 localOf
import fs from 'node:fs';
import { reduceMotionOn } from './reduce-motion.mjs';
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
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)

const ME = '@나';
const AG = (await api('POST', '/api/agents', { as: ME, name: 'loc' + Date.now().toString(36).slice(-4), role: '', visibility: 'public' })).agent;
const conv = (await api('POST', '/api/convs', { as: ME, projectId: AG.id })).conv;
const OK = 'file:///C:/Users/me/My%20Docs', MISS = 'file:///C:/missing/x.txt';
const BAD = 'file:///C:/a/50%off.png'; // 깨진 % (점검 G1: 그리는 중 decodeURI 오류 = 화면 전체 꺼짐)
const TEXT = `폴더 [내 문서](${OK}) · 파일 [없는 것](${MISS}) · 남의 PC [공유](file://server/share/a.txt) · 깨진 [반값](${BAD}) · [아티](acora:artifact/%E0/x)`;
const open = async () => {
  await go(`${BASE}/?mode=agent`);
  await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`);
  await go(`${BASE}/?mode=agent`);
  await ev(`window.dispatchEvent(new CustomEvent('mmp:open-conv', { detail: { id: ${JSON.stringify(conv.id)} } })); true`);
  await until(`document.querySelector('[data-pane="conv:${conv.id}"]')?.style.display === 'flex'`);
  await ev(`window.dispatchEvent(new CustomEvent('acora:test-msg', { detail: { convId: ${JSON.stringify(conv.id)}, msg: { id: 'FL1', authorType: 'agent', author: 'AI', text: ${JSON.stringify(TEXT)}, steps: [] } } })); true`);
  return until(`!!document.querySelector('[data-msg="FL1"] [data-k~=cm-md]')`);
};
const M = '[data-msg="FL1"] [data-k~=cm-md]';
// 브라우저 (다리 없음) = 글자만
await open();
r.브라우저_글자 = await ev(`(() => { const m = document.querySelector('${M}'); return m.querySelectorAll('[data-file-loc=""]').length === 3 && !m.querySelector('a[data-file-loc]') && m.textContent.includes('내 문서'); })()`);
// 바탕화면 앱 다리 흉내
const { identifier } = (await call('Page.addScriptToEvaluateOnNewDocument', { source: `window.acoraDesktop = { revealPath: (u) => { (window.__rev = window.__rev || []).push(u); return Promise.resolve(!u.includes('missing')); } };` })).result;
await open();
r.칩 = await ev(`(() => { const a = document.querySelector('${M} a[data-file-loc="${OK}"]'); return !!a && !!a.querySelector('svg') && a.textContent === '내 문서'; })()`);
r.깨진퍼센트_화면유지 = await ev(`[...document.querySelectorAll('${M} a[data-file-loc]')].some((a) => a.textContent === '반값')`);
r.남의PC_링크아님 = await ev(`![...document.querySelectorAll('${M} a')].some((a) => /server/.test(a.getAttribute('href') || '')) && document.querySelector('${M}').textContent.includes('공유')`);
await ev(`document.querySelector('${M} a[data-file-loc="${OK}"]').click(), true`);
r.누르면_다리 = !!(await until(`(window.__rev || [])[0] === ${JSON.stringify(OK)} && !document.querySelector('${M} [data-file-loc-miss]') && location.href.startsWith('http')`, 3000));
await ev(`document.querySelector('${M} a[data-file-loc="${MISS}"]').click(), true`);
r.없는위치_한줄 = !!(await until(`document.querySelector('${M} a[data-file-loc="${MISS}"] [data-file-loc-miss]')?.textContent === '찾을 수 없는 위치'`, 3000));
await shot('file_link.png');
await call('Page.removeScriptToEvaluateOnNewDocument', { identifier });

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
