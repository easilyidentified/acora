// MCP 앱 카드 화면 시험 (T5b, CDP headless Edge, docs/specs/mcp-apps-v0.md 7절). tests/run.mjs가 띄운 시험 서버(가짜 claude 없음) + 시험 창
//   실행: BASE=http://localhost:4315 CDP_PORT=9338 UI_SECRET=… DATA_DIR=<서버 데이터 폴더> [SHOTS=…] node tests/mcp_app_ui.mjs
// 준비: 서버 데이터 폴더 capabilities/mcp.json에 시험 MCP 서버(tests/fixtures/mcp-app-server.mjs) counter·other · 저장된 단계(app)가 든 AI 글 2개 (시험 고리 messages/_test steps)
// M1 저장된 결과로 카드: 제목 · 2겹 iframe(바깥 = /mcp-app/proxy, 둘 다 sandbox allow-scripts allow-forms) · 앱이 tool-input·tool-result·테마·inline을 받음 · 높이 = 앱이 알린 값
// M2·M3 앱 [+1] (진짜 누름) → 승인 카드 없이 바로 결과 (12-14 주인: 앱 안에서 누름 = 허락) · M4 [say] → 대화에 주인 말
// M5 전체 화면 = 같은 앱(숫자 그대로) · 앱이 fullscreen을 받음 · 닫으면 대화 자리 · 앱이 전체 화면을 청함
// M6 대화를 다시 열어도 카드 (저장된 결과로 처음부터) · M7 나쁜 앱: 부모·최상위·새 창 막힘 · 남의 서버·모델 전용 도구 거절 · 혼자 보낸 ui/message · 혼자 부른 도구 = 승인 카드 → 거절 → DENIED 거절 · 이 PC·선언 밖 접속 막힘
//    · top.postMessage로 바로 보낸 도구 부르기 무시(승인 카드 안 생김) · 중계 흉내 무시 · 안 iframe CSP = 정리된 선언만
import fs from 'node:fs';
import path from 'node:path';
import { reduceMotionOn } from './reduce-motion.mjs';
const BASE = process.env.BASE || `http://localhost:${process.env.TEST_PORT || 4315}`, SHOTS = process.env.SHOTS, DATA = process.env.DATA_DIR;
if (/:4200\b/.test(BASE)) throw new Error('실서버(4200)에는 실행하지 않음');
if (!DATA) throw new Error('DATA_DIR 필요 (시험 서버 데이터 폴더)');
const pages = await (await fetch(`http://127.0.0.1:${process.env.CDP_PORT || process.env.TEST_CDP || 9338}/json`)).json();
const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let n = 0; const wait = new Map(), sess = new Set(); // 붙은 iframe 세션 (격리 iframe이 별도 프로세스면)
const call = (method, params = {}, sessionId) => new Promise((r) => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
ws.addEventListener('message', (m) => {
  const d = JSON.parse(m.data);
  if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); }
  if (d.method === 'Target.attachedToTarget' && d.params.targetInfo.type === 'iframe') { sess.add(d.params.sessionId); call('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, d.params.sessionId); }
  if (d.method === 'Target.detachedFromTarget') sess.delete(d.params.sessionId);
});
const ev = async (js) => { const r = await call('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('JS 오류', r.result.exceptionDetails.exception?.description); return r.result?.result?.value; };
// 앱(안 iframe = about:srcdoc) 안에서 실행: marker 요소가 있는 앱만. 바깥이 별도 프로세스여도 그 세션의 틀 나무에서 찾음
async function appEv(marker, js) {
  for (const s of [undefined, ...sess]) {
    const all = [], walk = (t) => { if (!t) return; all.push(t.frame); (t.childFrames || []).forEach(walk); };
    walk((await call('Page.getFrameTree', {}, s)).result?.frameTree);
    for (const f of all.filter((x) => x.url === 'about:srcdoc')) {
      const w = (await call('Page.createIsolatedWorld', { frameId: f.id, worldName: 'mcp-test' }, s)).result; if (!w) continue;
      const v = (await call('Runtime.evaluate', { expression: `(() => { if (!document.querySelector(${JSON.stringify(marker)})) return undefined; return (${js}); })()`, contextId: w.executionContextId, returnByValue: true }, s)).result?.result?.value;
      if (v !== undefined) return v;
    }
  }
  return undefined;
}
// 바깥 중계 iframe 안 (url = /mcp-app/proxy): 앱 제목으로 고른 카드의 것
async function proxyEv(js) {
  const out = [], seen = new Set(); // 틀 하나가 여러 세션 나무에 보일 수 있음 → 틀 id로 한 번
  for (const s of [undefined, ...sess]) {
    const all = [], walk = (t) => { if (!t) return; all.push(t.frame); (t.childFrames || []).forEach(walk); };
    walk((await call('Page.getFrameTree', {}, s)).result?.frameTree);
    for (const f of all.filter((x) => /\/mcp-app\/proxy$/.test(x.url))) {
      const w = (await call('Page.createIsolatedWorld', { frameId: f.id, worldName: 'mcp-test' }, s)).result; if (!w) continue;
      const v = (await call('Runtime.evaluate', { expression: js, contextId: w.executionContextId, returnByValue: true }, s)).result?.result?.value;
      if (v !== undefined && !seen.has(f.id)) { seen.add(f.id); out.push(v); }
    }
  }
  return out;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 10000) => { for (let t = 0; t < ms; t += 250) { const v = await fn(); if (v) return v; await sleep(250); } return fn(); };
const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const r = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${SHOTS}/${name}`, Buffer.from(r.result.data, 'base64')); };
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', origin: BASE, 'x-acora-ui': process.env.UI_SECRET || '' }, body: body && JSON.stringify(body) }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
// 앱 안 단추를 진짜 마우스로 누름 (초점이 앱 iframe으로 감 = 사람이 누른 것). frameSel = 화면의 바깥 iframe
async function appClick(frameSel, marker, btn) {
  const o = await ev(`(() => { const f = document.querySelector(${JSON.stringify(frameSel)}); if (!f) return null; f.scrollIntoView({ block: 'center' }); const b = f.getBoundingClientRect(); return { x: b.left, y: b.top }; })()`);
  const b = await appEv(marker, `(() => { const b = document.querySelector(${JSON.stringify(btn)}).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
  if (!o || !b) return false;
  const p = { x: o.x + b.x, y: o.y + b.y, button: 'left', clickCount: 1 };
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...p }); await call('Input.dispatchMouseEvent', { type: 'mousePressed', ...p }); await call('Input.dispatchMouseEvent', { type: 'mouseReleased', ...p });
  return true;
}
const r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call);
await call('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });

// 준비: 시험 MCP 서버 (Acora mcp.json) · 대화 · 저장된 단계가 든 AI 글 (엔진 흐름이 저장하는 모양 그대로, 서버 시험 mcp_apps_api A1)
const FIX = path.resolve(import.meta.dirname, 'fixtures', 'mcp-app-server.mjs'), CAPS = path.join(DATA, 'capabilities');
fs.mkdirSync(CAPS, { recursive: true });
fs.writeFileSync(path.join(CAPS, 'mcp.json'), JSON.stringify({ schema: 1, servers: { counter: { type: 'stdio', command: process.execPath, args: [FIX] }, other: { type: 'stdio', command: process.execPath, args: [FIX, '--other'] } } }));
const ME = '@나', meQ = encodeURIComponent(ME);
const conv = (await api('POST', '/api/convs', { as: ME })).conv;
const step = (id, tool, uri, args, sc) => ({ t: 'tool', id, name: `mcp__counter__${tool}`, summary: '', app: { server: 'counter', tool, uri, args, result: { content: [{ type: 'text', text: JSON.stringify(sc) }], structuredContent: sc, _meta: { ui: { resourceUri: uri } } } } });
const m1 = (await api('POST', `/api/convs/${conv.id}/messages/_test`, { as: ME, text: '카운터예요', steps: [step('tu-app1', 'show_counter', 'ui://counter/app.html', { start: 3 }, { count: 3 })] })).message;
r.준비 = !!conv && !!m1;
if (!r.준비) { console.log(r); process.exit(1); }

await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`);
const open = async () => {
  await go(`${BASE}/?mode=agent`);
  await ev(`window.dispatchEvent(new CustomEvent('mmp:open-conv', { detail: { id: ${JSON.stringify(conv.id)} } })); true`);
  return until(() => ev(`document.querySelector('[data-pane="conv:${conv.id}"]')?.style.display === 'flex'`));
};
r.대화탭 = !!(await open());
const pane = `[data-pane="conv:${conv.id}"]`, card = `${pane} [data-msg="${m1.id}"] [data-mcp-app=counter]`, F = `${card} [data-mcp-app-frame]`;

// M1
r.M1_카드 = !!(await until(() => ev(`!!document.querySelector('${F}')`), 15000));
r.M1_제목 = await ev(`document.querySelector('${card} [data-viz-title]')?.textContent === 'Counter'`);
r.M1_2겹_sandbox = await ev(`(() => { const f = document.querySelector('${F}'); return f.getAttribute('sandbox') === 'allow-scripts allow-forms' && new URL(f.src).pathname === '/mcp-app/proxy'; })()`);
const theme = await ev(`document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'`);
r.M1_앱이_받음 = !!(await until(() => appEv('#inc', `document.getElementById('count').textContent === '3' && document.getElementById('input').textContent === '{"start":3}' && document.getElementById('theme').textContent === ${JSON.stringify(theme)} && document.getElementById('mode').textContent === 'inline'`), 15000));
r.M1_안iframe = (await proxyEv(`(() => { const i = document.querySelector('iframe'); return i && i.getAttribute('sandbox') + '|' + i.getAttribute('csp'); })()`)).some((v) => v === "allow-scripts allow-forms|default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src https://api.example.com; frame-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'");
const appH = await appEv('#inc', `Math.ceil(document.body.getBoundingClientRect().height)`);
r.M1_높이 = !!(await until(() => ev(`(() => { const h = document.querySelector('${F}').getBoundingClientRect().height; return h !== 120 && Math.abs(h - ${appH || -1}) <= 2; })()`))); // 앱이 알린 높이 (size-changed)
await sleep(300); await shot('1_card.png');

// M2·M3 사람이 앱을 눌러 부른 도구 = 승인 카드 없이 바로 (12-14 주인: 앱 안에서 누름 = 허락). 앱이 혼자 부른 것은 M7
const apv = `${pane} [data-approval]:has([data-apv-allow])`;
await appClick(F, '#inc', '#inc');
r.M2_누름_바로_결과 = !!(await until(() => appEv('#inc', `document.getElementById('count').textContent === '1' && document.getElementById('err').textContent === ''`), 15000));
await appClick(F, '#inc', '#inc');
r.M3_다시_누름_바로 = !!(await until(() => appEv('#inc', `document.getElementById('count').textContent === '2'`), 15000)) && !(await ev(`!!document.querySelector('${apv}')`));

// M4 ui/message
await appClick(F, '#inc', '#say');
r.M4_주인말 = !!(await until(() => ev(`[...document.querySelectorAll('${pane} [data-k~="aw-bubble"]')].some((b) => b.textContent.trim() === 'counter is 2')`), 15000));
r.M4_앱에_답 = await appEv('#inc', `document.getElementById('said').textContent === 'sent'`);

// M5 전체 화면 (Box.jsx Full): 같은 iframe = 숫자 그대로
await ev(`document.querySelector('${card} [data-viz-full-open]').click(); true`);
r.M5_전체화면 = !!(await until(() => ev(`!!document.querySelector('[data-viz-full] [data-mcp-app-frame]')`)));
r.M5_상태유지_모드 = !!(await until(() => appEv('#inc', `document.getElementById('count').textContent === '2' && document.getElementById('mode').textContent === 'fullscreen'`)));
r.M5_크게 = await ev(`document.querySelector('[data-viz-full] [data-mcp-app-frame]').getBoundingClientRect().height > 600`);
await sleep(400); await shot('3_fullscreen.png');
await click('[data-viz-full-close]');
r.M5_닫으면_제자리 = !!(await until(() => ev(`!document.querySelector('[data-viz-full]') && !!document.querySelector('${F}')`))) && !!(await until(() => appEv('#inc', `document.getElementById('mode').textContent === 'inline' && document.getElementById('count').textContent === '2'`)));
await appClick(F, '#inc', '#full');
r.M5_앱이_청함 = !!(await until(() => ev(`!!document.querySelector('[data-viz-full] [data-mcp-app-frame]')`)));
await click('[data-viz-full-close]'); await until(() => ev(`!document.querySelector('[data-viz-full]')`));

// M6 다시 열기 = 저장된 결과로 처음부터
await open();
r.M6_다시열어도 = !!(await until(() => appEv('#inc', `document.getElementById('count').textContent === '3'`), 15000)) && await ev(`!!document.querySelector('${F}')`);

// M7 나쁜 앱 (같은 대화에 글 하나 더)
const m2 = (await api('POST', `/api/convs/${conv.id}/messages/_test`, { as: ME, text: '나쁜 앱', steps: [step('tu-evil', 'show_evil', 'ui://counter/evil.html', {}, {})] })).message;
const pend0 = (await api('GET', `/api/convs/${conv.id}/messages?as=${meQ}`)).approvals?.filter((x) => x.status === 'pending').length;
// 앱이 혼자(누르지 않고) 부른 도구 = 승인 카드 → 거절 → 앱에 DENIED. top으로 바로 보낸 것(by 100)은 카드도 없음
r.M7_혼자부름_승인카드 = !!(await until(() => ev(`document.querySelectorAll('${apv}').length === 1`), 20000));
await sleep(300); await shot('2_approval.png');
await click(`${apv} [data-apv-deny]`);
const R = await until(() => appEv('#r', `(() => { const t = document.getElementById('r').textContent; return t ? JSON.parse(t) : undefined; })()`), 20000);
r.M7_부모_최상위_새창_막힘 = R?.parent_dom === true && R.top_dom === true && R.window_open === true;
r.M7_남의도구_모델전용_거절 = R?.steal === 'NOT_APP_TOOL' && R.steal_full === 'NOT_APP_TOOL' && R.model_only === 'NOT_APP_TOOL';
r.M7_혼자_보낸말_거절 = R?.auto_message === 'NEEDS_USER' && R.auto_call === 'DENIED';
r.M7_접속_막힘 = R?.local_fetch === 'Failed to fetch' && R.out_fetch === 'Failed to fetch';
await sleep(1000);
const pend1 = (await api('GET', `/api/convs/${conv.id}/messages?as=${meQ}`)).approvals?.filter((x) => x.status === 'pending').length;
r.M7_top으로_바로보낸것_무시 = pend0 === 0 && pend1 === 0 && !(await ev(`[...document.querySelectorAll('${pane} [data-k~="aw-bubble"]')].some((b) => b.textContent.includes('evil auto message'))`));
const px = await proxyEv(`[document.querySelectorAll('iframe').length, document.querySelector('iframe')?.getAttribute('csp') || ''].join('|')`);
r.M7_중계흉내_무시_CSP정리 = px.some((v) => /^1\|.*connect-src https:\/\/ok\.example\.com;/.test(v) && !/127\.0\.0\.1|unsafe-eval|script-src \*/.test(v)) && px.every((v) => v.startsWith('1|'))
  && !(await appEv('#r', `!!document.getElementById('pwned')`));
await ev(`document.querySelector('${pane} [data-msg="${m2.id}"]')?.scrollIntoView({ block: 'center' }); true`);
await sleep(300); await shot('4_evil.png');
if (!r.M7_부모_최상위_새창_막힘 || !r.M7_접속_막힘 || !r.M7_중계흉내_무시_CSP정리) console.log(R, px);

console.log(r);
const bad = Object.entries(r).filter(([, v]) => v !== true);
console.log(bad.length ? `실패 ${bad.length}: ${bad.map(([k]) => k).join(', ')}` : '모두 통과');
console.log(`${Object.keys(r).length - bad.length}/${Object.keys(r).length} ${bad.length ? 'FAIL' : 'PASS'}`);
ws.close();
process.exit(bad.length ? 1 : 0);
