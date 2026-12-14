// 새 버전 상태 시험 (v19 B3, desktop/updater.cjs). Electron·인터넷 없음: 가짜 autoUpdater(EventEmitter)를 넣어 상태만 봄
// U1 설치본 아님·다른 OS = off (확인 안 함, 라이브러리도 안 읽음)
// U2 Windows: 확인 → 내려받는 중 → 받아 둠(ready) → install = quitAndInstall(조용히, 다시 열기) · 받기 전 install = 아무것도 안 함
// U3 최신 = latest · U4 확인 실패(오류 알림·거절·결과 없음) = failed ('latest'로 보이지 않음) · 다음 확인이 되면 풀림
// U5 Mac: 내려받기·끌 때 설치 끔 · 새 버전 = available · install 안 함
// U6 받아 둔 뒤의 확인 실패는 ready 그대로 · 겹친 확인 = 한 번 · U7 시작 = 바로 한 번 + 6시간 간격
// U8 package.json: build.publish = github easilyidentified/acora (= shared RELEASES) · electron-updater = dependencies(설치본에 들어감) · 설치 파일 이름 그대로
//   실행: node tests/run.mjs desktop_update
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { RELEASES } from '../shared/community-config.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const { createUpdater, EVERY_MS } = require(path.join(ROOT, 'desktop', 'updater.cjs'));

const r = [];
const ok = (cond, name, extra = '') => { r.push(!!cond); console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : ' ' + extra}`); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// 가짜 autoUpdater: next = 다음 확인이 할 일
const fake = () => { const u = new EventEmitter(); u.calls = 0; u.installs = []; u.next = () => null;
  u.checkForUpdates = async () => { u.calls++; return u.next(u); }; u.quitAndInstall = (...a) => u.installs.push(a); return u; };
const mk = (o = {}) => { const u = fake(), seen = []; let loads = 0; const up = createUpdater({ platform: 'win32', packaged: true, load: () => { loads++; return u; }, onState: (s) => seen.push(s.status + ':' + s.version), log: () => {}, ...o }); return { u, up, seen, loads: () => loads }; };
const found = (v) => (u) => { u.emit('update-available', { version: v }); return { updateInfo: { version: v } }; };
const none = (u) => { u.emit('update-not-available', { version: '0.4.1' }); return { updateInfo: {} }; };
const boom = (u) => { u.emit('error', new Error('net')); throw new Error('net'); };

// U1
for (const [name, o] of [['설치본 아님', { packaged: false }], ['Linux 설치본', { platform: 'linux' }]]) {
  const x = mk(o); const st = await x.up.check(); x.up.start();
  ok(st.status === 'off' && x.up.state().status === 'off' && x.loads() === 0 && x.up.install() === false, `U1 ${name} = off (확인·설치 없음)`, JSON.stringify(st));
}
// U2
{ const x = mk(); x.u.next = found('0.5.0');
  const idle = x.up.state().status, early = x.up.install();
  const st = await x.up.check(), mid = x.up.install();
  x.u.emit('update-downloaded', { version: '0.5.0' });
  const done = x.up.install();
  ok(idle === 'idle' && early === false && same(st, { status: 'downloading', version: '0.5.0' }) && mid === false && x.u.autoDownload === true && x.u.autoInstallOnAppQuit === true
    && same(x.up.state(), { status: 'ready', version: '0.5.0' }) && done === true && same(x.u.installs, [[true, true]]) && same(x.seen, ['downloading:0.5.0', 'ready:0.5.0']), 'U2 Windows: 내려받는 중 → 받아 둠 → 다시 시작해 설치', JSON.stringify([st, x.seen, x.u.installs])); }
// U3
{ const x = mk(); x.u.next = none; const st = await x.up.check(); ok(same(st, { status: 'latest', version: '' }), 'U3 새 버전 없음 = latest', JSON.stringify(st)); }
// U4
{ const x = mk(); x.u.next = boom; const a = await x.up.check();
  x.u.next = () => { throw new Error('x'); }; const b = await x.up.check();
  x.u.next = () => null; const c = await x.up.check();
  x.u.next = none; const d = await x.up.check();
  ok(a.status === 'failed' && b.status === 'failed' && c.status === 'failed' && d.status === 'latest' && same(x.seen, ['failed:', 'latest:']), 'U4 확인 실패 = failed (최신으로 보이지 않음) · 다음 확인이 되면 풀림', JSON.stringify([a, b, c, d, x.seen])); }
{ const y = mk(); y.u.next = () => null; const s = await y.up.check(); ok(s.status === 'failed', 'U4b 결과 없이 끝난 확인 = failed', JSON.stringify(s)); }
// U5
{ const x = mk({ platform: 'darwin' }); x.u.next = found('0.5.0'); const st = await x.up.check();
  ok(same(st, { status: 'available', version: '0.5.0' }) && x.u.autoDownload === false && x.u.autoInstallOnAppQuit === false && x.up.install() === false && !x.u.installs.length, 'U5 Mac: 알림만 (내려받기·설치 없음)', JSON.stringify(st)); }
// U6
{ const x = mk(); x.u.next = found('0.5.0'); await x.up.check(); x.u.emit('update-downloaded', { version: '0.5.0' });
  x.u.next = boom; const st = await x.up.check();
  let go; x.u.next = () => new Promise((res) => { go = res; }); const p1 = x.up.check(), p2 = x.up.check(); await new Promise((res) => setTimeout(res, 10)); const calls = x.u.calls; go({}); await p1;
  ok(same(st, { status: 'ready', version: '0.5.0' }) && p1 === p2 && calls === 3 && x.loads() === 1, 'U6 받아 둔 뒤 확인 실패 = ready 그대로 · 겹친 확인 = 한 번', JSON.stringify([st, calls])); }
// U7
{ const x = mk(); x.u.next = none; const real = globalThis.setInterval; let every = null; globalThis.setInterval = (fn, ms) => { every = ms; return { unref() {} }; };
  try { x.up.start(); x.up.start(); } finally { globalThis.setInterval = real; }
  await new Promise((res) => setTimeout(res, 10));
  ok(x.u.calls === 1 && every === EVERY_MS && EVERY_MS === 6 * 3600 * 1000 && x.up.state().status === 'latest', 'U7 시작 = 바로 한 번 + 6시간마다', `${x.u.calls} ${every}`); }
// U8
{ const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')), b = pkg.build, p = [].concat(b.publish || [])[0] || {};
  ok(p.provider === 'github' && `${p.owner}/${p.repo}` === RELEASES.repo, 'U8a build.publish = GitHub 공개 저장소 (shared RELEASES와 같음)', JSON.stringify(p));
  ok(!!pkg.dependencies?.['electron-updater'] && !pkg.devDependencies?.['electron-updater'] && !b.files.some((f) => /^!.*node_modules/.test(f)), 'U8b electron-updater = dependencies + files가 node_modules를 막지 않음 (설치본에 들어감)');
  ok(b.nsis.perMachine === false && b.nsis.artifactName === 'Acora-Setup-${version}.${ext}' && /--publish never/.test(pkg.scripts.dist) && /--publish never/.test(pkg.scripts['dist:mac']), 'U8c 사용자별 설치 · 설치 파일 이름 그대로 · dist는 올리지 않음(--publish never)'); }

const pass = r.filter(Boolean).length;
console.log(`\n${pass}/${r.length} 통과`);
process.exit(pass === r.length ? 0 : 1);
