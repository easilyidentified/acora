// App 관리 화면 시험 (CDP, headless Edge, 앱 규격 v0 L4·L5). tests/run.mjs가 띄운 시험 서버(화면 비밀값 UI_SECRET) + 시험 창
//   실행: BASE=http://localhost:4315 CDP_PORT=9338 UI_SECRET=… DATA_DIR=<서버 데이터 폴더> node tests/app_manage_ui.mjs
// U1 목록: 공식 앱 줄·출처 표시·켜기 스위치
// U2 zip 설치: [추가] → 파일 → 검사 → 게시자 신뢰 창 → 권한 동의 창(agent 기본 없음) → 목록에 [zip, 검증 안 됨]
// U3 상세: 권한 스위치·agent 고르기가 서버에 바로 반영 · 활동 기록
// U4 민감 권한 묻는 창이 앱 위에 (호스트가 그림): 이번만 → 통과 · 거절 → 앱이 거절 받음 · 항상 허락 → 다음엔 안 물음
// U5 끄기 → 앱 전환 목록에서 빠짐 · 삭제 → 목록·서버에서 없어짐 · 믿은 게시자 지우기
import fs from 'node:fs';
import path from 'node:path';
const BASE = process.env.BASE || `http://localhost:${process.env.TEST_PORT || 4315}`, DATA = process.env.DATA_DIR, UI_SECRET = process.env.UI_SECRET || '';
if (/:4200\b/.test(BASE)) throw new Error('실서버(4200)에는 실행하지 않음');
if (!DATA) throw new Error('DATA_DIR 필요 (시험 서버 데이터 폴더)');
const pages = await (await fetch(`http://127.0.0.1:${process.env.CDP_PORT || process.env.TEST_CDP || 9338}/json`)).json();
const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let n = 0; const wait = new Map();
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } });
const call = (method, params = {}) => new Promise((r) => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (js) => { const r = await call('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('JS 오류', r.result.exceptionDetails.exception?.description); return r.result?.result?.value; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (js, ms = 10000) => { for (let t = 0; t < ms; t += 200) { const v = await ev(js); if (v) return v; await sleep(200); } return ev(js); };
const untilFn = async (fn, ms = 10000) => { for (let t = 0; t < ms; t += 250) { const v = await fn(); if (v) return v; await sleep(250); } return fn(); };
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const has = (sel) => ev(`!!document.querySelector(${JSON.stringify(sel)})`);
const checked = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? (e.getAttribute('aria-checked') ?? String(e.checked)) : null; })()`);
const setFiles = async (sel, files) => {
  const doc = await call('DOM.getDocument', { depth: 0 });
  const q = await call('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: sel });
  if (!q.result?.nodeId) return false;
  await call('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files });
  return true;
};
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', origin: BASE, 'x-acora-ui': UI_SECRET }, body: body && JSON.stringify(body) }); const j = await r.json().catch(() => ({})); return { status: r.status, ...j }; };
const ME = '@나';
const rpc = (app, method, params = {}) => fetch(BASE + `/api/app-rpc/${app}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json', origin: BASE, 'x-acora-ui': UI_SECRET, 'x-acora-app': app }, body: JSON.stringify({ as: ME, params }) }).then((r) => r.json());
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
const r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });

// 시험 앱 zip (출처 zip, 게시자 ui): 열리자마자 pick.item(data.read)을 부르고 결과 코드를 앱 저장에 남김
function zip(files) {
  const parts = [], cds = []; let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text), nb = Buffer.from(name);
    const loc = Buffer.alloc(30); loc.writeUInt32LE(0x04034b50, 0); loc.writeUInt16LE(0x800, 6); loc.writeUInt32LE(data.length, 18); loc.writeUInt32LE(data.length, 22); loc.writeUInt16LE(nb.length, 26);
    const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(0x800, 8); cd.writeUInt32LE(data.length, 20); cd.writeUInt32LE(data.length, 24); cd.writeUInt16LE(nb.length, 28); cd.writeUInt32LE(off, 42);
    parts.push(loc, nb, data); cds.push(cd, nb); off += 30 + nb.length + data.length;
  }
  const cdb = Buffer.concat(cds), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(cds.length / 2, 8); e.writeUInt16LE(cds.length / 2, 10); e.writeUInt32LE(cdb.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cdb, e]);
}
const APP = 'ui.reader';
const zdir = path.join(DATA, 'ui-zip'); fs.mkdirSync(zdir, { recursive: true });
const ZIP = path.join(zdir, 'reader.zip');
fs.writeFileSync(ZIP, zip({
  'app.json': JSON.stringify({ id: APP, name: '읽기앱', version: '1.0.0', permissions: [{ name: 'data.read', why: '고른 대화 요약' }, { name: 'agent.talk', why: 'agent에게 요약 부탁' }] }),
  'index.html': `<!doctype html><html><head><meta charset="utf-8"></head><body><div id="s">wait</div><script>
Acora.call('pick.item', {}).then(function () { return 'ok'; }, function (e) { return e.code; }).then(function (c) { document.getElementById('s').textContent = c; return Acora.storage.set('r', c + ':' + Date.now()); });
</script></body></html>`,
}));
const ag = (await api('POST', '/api/agents', { as: ME, name: '관리시험' + Date.now().toString(36).slice(-4), role: '시험', visibility: 'public' })).agent;

await go(`${BASE}/?mode=agent`);
await ev(`localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(UI_SECRET)}); localStorage.removeItem('acora.test-apps');
  Object.keys(localStorage).filter((k) => k.startsWith('acora.app.last.')).forEach((k) => localStorage.removeItem(k)); true`);
await go(`${BASE}/?mode=agent`);
const openManage = async () => { await until(`!!document.querySelector('[data-app-switch]')`); await click('[data-app-switch]'); await until(`!!document.querySelector('[data-app-manage]')`); await click('[data-app-manage]'); };

// U1 목록
await openManage();
const u1 = await until(`(() => { const row = document.querySelector('[data-app-manage-list] [data-app-row="acora.hello"]'); return row && { h1: document.querySelector('[data-pane="page:apps"] h1')?.textContent.trim(),
  badge: row.querySelector('[data-source]')?.textContent.trim(), sw: row.querySelector('[data-app-toggle]')?.getAttribute('aria-checked'), add: !!document.querySelector('[data-app-add]') }; })()`);
r.U1_목록 = u1?.h1 === 'App' && u1.badge === 'Acora 공식' && u1.sw === 'true' && u1.add;
if (!r.U1_목록) console.log({ u1 });

// U2 zip 설치: 게시자 신뢰 → 권한 동의
await click('[data-app-add]');
await until(`!!document.querySelector('[data-install] [data-install-file]')`);
await setFiles('[data-install-file]', [ZIP]);
await until(`!document.querySelector('[data-install-check]')?.disabled`);
await click('[data-install-check]');
const trust = await until(`(() => { const d = document.querySelector('[data-trust]'); return d && { pub: d.getAttribute('data-trust'), badge: d.querySelector('[data-source]')?.textContent.trim() }; })()`);
await click('[data-trust-ok]');
const consent = await until(`(() => { const d = document.querySelector('[data-consent="${APP}"]'); return d && { perms: [...d.querySelectorAll('[data-consent-perm]')].map((x) => x.getAttribute('data-consent-perm') + ':' + x.checked).join(','),
  why: d.textContent.includes('고른 대화 요약'), all: d.querySelector('[data-agent="*"]')?.checked, any: [...d.querySelectorAll('[data-agent]')].some((x) => x.checked) }; })()`);
await click('[data-consent-ok]');
const row = await until(`(() => { const e = document.querySelector('[data-app-row="${APP}"]'); return !document.querySelector('[data-consent]') && e && e.querySelector('[data-source]')?.textContent.trim(); })()`);
const srv2 = (await api('GET', `/api/apps/${APP}`)).app, pubs2 = (await api('GET', '/api/apps/_/publishers')).publishers;
r.U2_zip설치_신뢰_동의 = trust?.pub === 'ui' && trust.badge === 'zip, 검증 안 됨' && consent?.perms === 'data.read:true,agent.talk:true' && consent.why && consent.all === false && consent.any === false
  && row === 'zip, 검증 안 됨' && JSON.stringify(srv2?.permissions) === '["data.read","agent.talk"]' && Array.isArray(srv2.agents) && srv2.agents.length === 0 && pubs2.includes('ui');
if (!r.U2_zip설치_신뢰_동의) console.log({ trust, consent, row, srv2, pubs2 });

// U3 상세: 권한 스위치·agent 고르기
await click(`[data-app-row="${APP}"]`);
await until(`!!document.querySelector('[data-app-detail="${APP}"] [data-perm-toggle="data.read"]')`);
await click('[data-perm-toggle="data.read"]');
const off = await until(`document.querySelector('[data-perm-toggle="data.read"]')?.getAttribute('aria-checked') === 'false'`);
const srv3a = (await api('GET', `/api/apps/${APP}`)).app.permissions;
await click('[data-perm-toggle="data.read"]');
await until(`document.querySelector('[data-perm-toggle="data.read"]')?.getAttribute('aria-checked') === 'true'`);
await until(`!!document.querySelector('[data-app-detail] [data-agent="${ag.id}"]')`);
await click(`[data-app-detail] [data-agent="${ag.id}"]`);
const srv3b = await untilFn(async () => { const a = (await api('GET', `/api/apps/${APP}`)).app; return Array.isArray(a.agents) && a.agents.includes(ag.id) && a; });
const actsUi = await until(`(() => { const t = [...document.querySelectorAll('[data-activity]')].map((x) => x.getAttribute('data-activity')); return t.includes('grant') && t.includes('agents') && t.includes('install') && t.join(','); })()`);
r.U3_상세_권한_agent_바로반영 = off === true && !srv3a.includes('data.read') && !!srv3b && srv3b.permissions.includes('data.read') && !!actsUi;
if (!r.U3_상세_권한_agent_바로반영) console.log({ off, srv3a, srv3b, actsUi });

// U4 민감 권한 묻는 창 (앱 위, 호스트가 그림)
const openApp = async () => { await click('[data-app-switch]'); await until(`!!document.querySelector('[data-app-item="${APP}"]')`); await click(`[data-app-item="${APP}"]`); };
const result = async () => (await rpc(APP, 'storage.get', { key: 'r' })).result?.value || '';
const prompt = (ms) => until(`(() => { const p = document.querySelector('[data-app-view="${APP}"] .appf [data-app-prompt="data.read"]'); return p && !!document.querySelector('[data-app-view="${APP}"] iframe[data-app-frame]') && p.textContent.includes('고른 대화 요약') && p.querySelectorAll('[data-prompt]').length === 3; })()`, ms);
await openApp();
const p1 = await prompt();
const before1 = await result();
await click('[data-prompt="once"]');
const once = await untilFn(async () => { const v = await result(); return v !== before1 && v.startsWith('NOT_IMPLEMENTED') && v; }); // 동의 통과 → 서버까지 감 (pick.item은 아직 501)
await go(`${BASE}/?mode=agent`); // 마지막 앱으로 다시 열림
const p2 = await prompt();
await click('[data-prompt="deny"]');
const deny = await untilFn(async () => { const v = await result(); return v.startsWith('PERMISSION_DENIED') && v; });
await go(`${BASE}/?mode=agent`);
const p3 = await prompt();
await click('[data-prompt="always"]');
const always = await untilFn(async () => { const v = await result(); return v !== deny && v.startsWith('NOT_IMPLEMENTED') && v; });
await go(`${BASE}/?mode=agent`);
const after = await untilFn(async () => { const v = await result(); return v !== always && v; });
const noPrompt = !(await has('[data-app-prompt]'));
const cons = ((await api('GET', `/api/apps/_/activity?app=${APP}`)).items || []).filter((x) => x.type === 'consent').map((x) => x.decision);
r.U4_민감권한_창_앱위에 = !!p1 && !!once && !!p2 && !!deny && !!p3 && !!always && String(after).startsWith('NOT_IMPLEMENTED') && noPrompt && ['once', 'deny', 'always'].every((d) => cons.includes(d));
if (!r.U4_민감권한_창_앱위에) console.log({ p1, once, p2, deny, p3, always, after, noPrompt, cons });

// U5 끄기 → 전환 목록에서 빠짐 · 삭제 · 믿은 게시자 지우기
await openManage();
await until(`!!document.querySelector('[data-app-row="${APP}"] [data-app-toggle]')`);
await click(`[data-app-row="${APP}"] [data-app-toggle]`);
await untilFn(async () => (await api('GET', `/api/apps/${APP}`)).app?.enabled === false);
await click('[data-app-switch]');
const menuOff = await until(`!!document.querySelector('[data-app-menu]') && !document.querySelector('[data-app-item="${APP}"]')`);
await click('[data-app-switch]');
await click(`[data-app-row="${APP}"]`);
await until(`!!document.querySelector('[data-app-detail="${APP}"] [data-app-uninstall]')`);
await click('[data-app-uninstall]');
await until(`!!document.querySelector('[data-app-uninstall-yes]')`);
await click('[data-app-uninstall-yes]');
const goneUi = await until(`!!document.querySelector('[data-app-manage-list]') && !document.querySelector('[data-app-row="${APP}"]')`);
const goneSrv = (await api('GET', `/api/apps/${APP}`)).status === 404 && !fs.existsSync(path.join(DATA, 'apps', APP)) && !fs.existsSync(path.join(DATA, 'app_storage', `${APP}.json`));
await until(`!!document.querySelector('[data-publisher="ui"] [data-publisher-remove]')`);
await click('[data-publisher="ui"] [data-publisher-remove]');
const pubGone = await until(`!document.querySelector('[data-publisher="ui"]')`);
r.U5_끄기_삭제_게시자지움 = !!menuOff && !!goneUi && goneSrv && !!pubGone && !(await api('GET', '/api/apps/_/publishers')).publishers.includes('ui');
if (!r.U5_끄기_삭제_게시자지움) console.log({ menuOff, goneUi, goneSrv, pubGone });

await ev(`localStorage.removeItem('acora.test'); Object.keys(localStorage).filter((k) => k.startsWith('acora.app.last.')).forEach((k) => localStorage.removeItem(k)); true`);
ws.close();
console.log(r);
const ok = Object.values(r).filter(Boolean).length, total = Object.keys(r).length;
console.log(`${ok}/${total}`, ok === total ? 'PASS' : 'FAIL');
process.exit(ok === total ? 0 : 1);
