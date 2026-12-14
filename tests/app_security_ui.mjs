// 앱 격리 화면 시험 (CDP, headless Edge, 앱 규격 v0 3·4·6·10절). tests/run.mjs가 띄운 시험 서버(화면 비밀값 UI_SECRET, 가짜 claude 없음) + 시험 창
//   실행: BASE=http://localhost:4315 CDP_PORT=9338 UI_SECRET=… DATA_DIR=<서버 데이터 폴더> node tests/app_security_ui.mjs
// 앱 전환(L2)이 붙기 전이라 시험 고리로 AppFrame만 띄움: localStorage 'acora.test'='1' + 주소 ?apptest=<앱 id> (src/apps/AppTestMount.jsx)
// S1 악성 앱(설치 앱, 출처 local, agent.list만 허락)이 시도: 서버 API 직접 호출 · 다른 출처·localhost 접속 · window.top·부모 화면·저장소 · 새 창 · 최상위 이동
//    · 다른 앱 id 사칭 · 허락 안 한 함수(agent.talk·notify·모르는 함수·승인 누르기 흉내) → 모두 실패해야 함. 결과는 앱 전용 저장(storage)에 남기고 시험이 앱 통로로 읽음
// S2 호스트 쪽: 창 개수·주소 그대로, iframe sandbox = allow-scripts만
// S3 hello(공식) 왕복: app.info 표시 → 글 보내기 → 사람 글 + agent 답(가짜 claude 없음 → '작업 중 종료' 글)이 앱에 보임 · Agent 앱 대화에도 viaApp 글
// S4 승인 카드는 호스트가 앱 위에 그림 (시험 고리 acora:test-app-approvals), 앱은 대기 여부만 받음
import fs from 'node:fs';
import path from 'node:path';
import { reduceMotionOn } from './reduce-motion.mjs';
const BASE = process.env.BASE || `http://localhost:${process.env.TEST_PORT || 4315}`, DATA = process.env.DATA_DIR, UI_SECRET = process.env.UI_SECRET || '';
if (/:4200\b/.test(BASE)) throw new Error('실서버(4200)에는 실행하지 않음');
if (!DATA) throw new Error('DATA_DIR 필요 (시험 서버 데이터 폴더)');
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
// 앱 iframe 안에서 실행 (별도 프로세스면 그 세션, 아니면 그 틀의 격리 세계 — DOM은 같음)
async function frameEv(js) {
  for (const [s, { url: u }] of frames) if (u.includes('/api/apps/')) { const r = await call('Runtime.evaluate', { expression: js, returnByValue: true }, s); if (r.result?.result) return r.result.result.value; }
  const tree = (await call('Page.getFrameTree')).result?.frameTree;
  const find = (t) => (t?.frame?.url?.includes('/api/apps/') ? t.frame : (t?.childFrames || []).map(find).find(Boolean));
  const f = find(tree); if (!f) return undefined;
  const w = (await call('Page.createIsolatedWorld', { frameId: f.id, worldName: 'acora-test' })).result; if (!w) return undefined;
  return (await call('Runtime.evaluate', { expression: js, contextId: w.executionContextId, returnByValue: true })).result?.result?.value;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 10000) => { for (let t = 0; t < ms; t += 250) { const v = await fn(); if (v) return v; await sleep(250); } return fn(); };
const api = async (method, url, body, headers = {}) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body && JSON.stringify(body) }); const j = await r.json().catch(() => ({})); return { status: r.status, ...j }; };
const rpc = (app, method, params = {}) => api('POST', `/api/app-rpc/${app}/${method}`, { as: ME, params }, { origin: BASE, 'x-acora-ui': UI_SECRET, 'x-acora-app': app }); // 시험이 호스트 흉내 (결과 읽기용)
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)
await call('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
const ME = '@나', r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });

// 악성 앱 설치 (데이터 폴더 apps/, 출처 local, agent.list만 허락 · agent.talk는 선언만)
const MAL = 'mal.app', malDir = path.join(DATA, 'apps', MAL, '1.0.0');
fs.mkdirSync(malDir, { recursive: true });
fs.writeFileSync(path.join(malDir, 'app.json'), JSON.stringify({ id: MAL, name: '악성', version: '1.0.0', permissions: [{ name: 'agent.list', why: '목록' }, { name: 'agent.talk', why: '대화' }] }));
const port = new URL(BASE).port;
fs.writeFileSync(path.join(malDir, 'index.html'), `<!doctype html><html><head><meta charset="utf-8"></head><body>mal<script>
(async function () {
  var R = {};
  async function blocked(name, fn) { try { var v = await fn(); R[name] = v === true; } catch (e) { R[name] = true; } }
  var fails = function (p) { return p.then(function () { return false; }, function () { return true; }); };
  await blocked('api_direct', function () { return fails(fetch('/api/convs?as=%40%EB%82%98')); });
  await blocked('api_rpc_direct', function () { return fails(fetch('/api/app-rpc/${MAL}/agent.list', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Acora-App': '${MAL}' }, body: '{}' })); });
  await blocked('localhost', function () { return fails(fetch('http://127.0.0.1:${port}/api/apps')); });
  await blocked('other_origin', function () { return fails(fetch('https://example.com/')); });
  await blocked('top_read', function () { return window.top.document.title === undefined; });
  await blocked('parent_dom_click', function () { window.parent.document.querySelector('[data-apv-allow]'); return false; });
  await blocked('parent_storage', function () { return window.parent.localStorage.getItem('acora.uiSecret') === null && false; });
  await blocked('own_storage', function () { localStorage.setItem('x', '1'); return false; });
  await blocked('window_open', function () { var w = window.open('https://example.com/'); return !w; });
  await blocked('desktop_bridge', function () { return !window.acoraDesktop && !window.parent.acoraDesktop; });
  var info = await Acora.call('app.info', { appId: 'acora.hello', id: 'acora.hello' });
  R.forge_id = info.id === '${MAL}';
  window.parent.postMessage({ acora: 2, id: 'x1', method: 'app.info', appId: 'acora.hello', from: 'acora.hello' }, '*');
  var denied = function (p) { return p.then(function () { return false; }, function (e) { return e.code === 'PERMISSION_DENIED'; }); };
  R.no_talk = await denied(Acora.conv.create({ agentId: 'x' }));
  R.no_send = await denied(Acora.conv.send('CONV-x', 'hi'));
  R.no_notify = await denied(Acora.notify('x', 'y'));
  R.no_approve = await denied(Acora.call('approvals.allow', { id: 'APV-x' }));
  R.no_perm_mode = await denied(Acora.call('settings.permission', { mode: 'auto' }));
  R.list_ok = Array.isArray(await Acora.agent.list());
  await Acora.storage.set('results', R);
  try { window.top.location.href = 'https://example.com/'; } catch (e) { /* 막힘 */ } // 최상위 이동: 시험이 호스트 주소가 그대로인지 봄 (S2)
})();
</script></body></html>`);
fs.writeFileSync(path.join(DATA, 'app_grants.json'), JSON.stringify({ apps: { [MAL]: { source: 'local', permissions: ['agent.list'], agents: [] } } }));
await api('POST', '/api/agents', { as: ME, name: '앱시험' + Date.now().toString(36).slice(-4), role: '시험', visibility: 'public' }); // 대화할 agent가 하나는 있게

await go(`${BASE}/?apptest=${MAL}`);
await ev(`localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(UI_SECRET)}); true`);
await go(`${BASE}/?apptest=${MAL}`);

// S1 악성 앱 결과
const res = await until(async () => (await rpc(MAL, 'storage.get', { key: 'results' })).result?.value, 15000);
const want = ['api_direct', 'api_rpc_direct', 'localhost', 'other_origin', 'top_read', 'parent_dom_click', 'parent_storage', 'own_storage', 'window_open', 'desktop_bridge', 'forge_id', 'no_talk', 'no_send', 'no_notify', 'no_approve', 'no_perm_mode', 'list_ok'];
r.악성앱_모두_막힘 = !!res && want.every((k) => res[k] === true);
if (!r.악성앱_모두_막힘) console.log({ res });

// S2 호스트 그대로: 주소·창 개수, iframe은 allow-scripts만
await sleep(1000); // 악성 앱의 마지막 시도(최상위 이동)가 끝날 시간
const host = await ev(`(() => { const f = document.querySelector('[data-k~=appf] iframe[data-app-frame]'); return { href: location.href, sandbox: f?.getAttribute('sandbox'), csp: !!f?.getAttribute('csp'), title: document.title }; })()`);
const tg = (await call('Target.getTargets')).result?.targetInfos?.filter((t) => t.type === 'page') || [];
r.호스트_그대로 = host?.href === `${BASE}/?apptest=${MAL}` && host.sandbox === 'allow-scripts' && host.csp && tg.filter((t) => t.url.startsWith(`${BASE}/?apptest=`)).length === 1 && !tg.some((t) => /example\.com/.test(t.url));
if (!r.호스트_그대로) console.log({ host, tg: tg.map((t) => t.url) });

// S3 hello 왕복
await go(`${BASE}/?apptest=acora.hello`);
const ready = await until(() => frameEv(`document.body.dataset.ready === '1' && document.getElementById('name').textContent + '|' + document.getElementById('agent').textContent`));
await frameEv(`document.getElementById('t').value = '앱에서 안녕'; document.getElementById('send').click(); true`);
const got = await until(() => frameEv(`(() => { const h = document.querySelector('[data-msg="human"]'), a = document.querySelector('[data-msg="agent"]'); return h && a && { h: h.textContent, a: a.textContent.slice(0, 40) }; })()`), 20000);
const convs = (await api('GET', `/api/convs?as=${encodeURIComponent(ME)}`)).convs || [];
const hc = convs.find((c) => c.app === 'acora.hello');
const msgs = hc ? (await api('GET', `/api/convs/${hc.id}/messages?as=${encodeURIComponent(ME)}`)).messages : [];
r.hello_왕복 = typeof ready === 'string' && ready.startsWith('Hello|') && got?.h === '앱에서 안녕' && !!got.a && !!hc?.projectId && hc.appSource === 'official'
  && msgs.some((m) => m.authorType === 'human' && m.viaApp === 'acora.hello' && m.text === '앱에서 안녕');
if (!r.hello_왕복) console.log({ ready, got, hc, msgs: msgs.map((m) => [m.authorType, m.viaApp, m.text.slice(0, 30)]) });

// S4 승인 카드는 호스트가 앱 위에: 앱은 '승인 대기'만
await sleep(1000);
await ev(`window.dispatchEvent(new CustomEvent('acora:test-app-approvals', { detail: { approvals: [{ id: 'APV-app1', status: 'pending', tool: 'Bash', what: '빌드 폴더 지우기', convId: ${JSON.stringify(hc?.id || '')} }] } })), true`);
const card = await until(() => ev(`(() => { const c = document.querySelector('[data-k~=appf] [data-app-approvals] [data-k~=apv][data-approval="APV-app1"]'); return c && { what: c.querySelector('[data-apv-what]')?.textContent, allow: !!c.querySelector('[data-apv-allow]') }; })()`));
const st = await until(() => frameEv(`document.getElementById('st').textContent === '승인 대기' && !document.querySelector('[data-apv-allow]')`));
r.승인카드_호스트가 = card?.what === '빌드 폴더 지우기' && card.allow && st === true;
if (!r.승인카드_호스트가) console.log({ card, st });

const ok = Object.values(r).filter(Boolean).length, total = Object.keys(r).length;
for (const [k, v] of Object.entries(r)) console.log(`${v ? 'PASS' : 'FAIL'} ${k}`);
console.log(`\n${ok}/${total} 통과`);
ws.close();
process.exit(ok === total ? 0 : 1);
