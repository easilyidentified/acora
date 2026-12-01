// 앱 관리·설치 서버 시험 (앱 규격 v0 L4·L5, 5·7·8절). 진짜 claude 없음 (CLAUDE_BIN=없는 경로, conv.send는 한도 거절 경로만)
//   서버 env: 화면 비밀값 ACORA_UI_SECRET (바탕화면 앱 흉내 → 내 폴더 설치 가능)
// M1 앱 머리(X-Acora-App)·Origin 없음·화면 비밀값 틀림 → 관리 API 모두 거절
// M2 zip 설치: 검사(설치 안 함) → 믿지 않은 게시자 409 → trust로 설치 · 게시자 목록 · 같은 버전 409
// M3 패키지 검사: acora.* · app.json 없음 · 파일 5MB 넘음 · why 61자 · html 경고
// M4 권한 켜고 끄기·agent 고르기가 서버 통로에 바로 반영 · M5 끈 앱 통로·파일 정지
// M6 민감 권한 동의: 표 없으면 CONSENT_REQUIRED · 이번만(1회용) · 다른 앱 표 거부 · 항상 허락 · 권한 다시 켜면 다시 물음
// M7 권한이 는 새 버전은 동의 전까지 이전 버전 유지 (안 는 버전은 바로 씀) · 동의하면 바뀜
// M8 내 폴더: 바로 반영 · 정적 파일만 · 시스템 폴더·데이터 폴더·상대 경로 거부
// M9 삭제: 파일·앱 저장 지움, 앱 대화는 남음 · 내 폴더 앱은 폴더 그대로 · 공식 앱은 삭제 불가
// M10 하루 한도 넘음 기록 1번 · M11 활동 기록 종류·앱별 거르기 · 게시자 믿음 지우면 다시 물음
// 사용: node tests/app_manage_api.mjs   (PORT=4315 기본, TEST_DIR로 임시 폴더 지정)
import { spawn, execSync } from 'node:child_process';
import { seedStore } from './seed.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-app-manage-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
await seedStore(DIR, ({ version: 1, people: [{ handle: '@나', name: '나' }] }));
const LOCAL = fs.mkdtempSync(path.join(os.tmpdir(), 'acora-app-local-')); // 데이터 폴더 밖 개발 폴더
const UI_SECRET = 'ui-' + Math.random().toString(36).slice(2) + Date.now().toString(36);

const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${ok ? '' : detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: path.join(DIR, 'home'), ACORA_UI_SECRET: UI_SECRET, LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0', CLAUDE_BIN: path.join(DIR, 'no-claude.exe'), WORKFLOW_AGENT_MOCK: '1' };
let srvLog = '';
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
srv.stderr.on('data', (d) => { srvLog += d; });
const raw = async (method, p, body, headers = {}) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { text: t }; } return { status: r.status, body: j }; };
const ME = '@나';
const H = { origin: BASE, 'x-acora-ui': UI_SECRET }; // 사람(바탕화면 앱 화면)
const hum = (method, p, body) => raw(method, p, body, H);
const rpc = (app, method, params = {}, extra = {}) => raw('POST', `/api/app-rpc/${app}/${method}`, { as: ME, params, ...extra }, { ...H, 'x-acora-app': app });
const detail = async (id) => (await raw('GET', `/api/apps/${id}`)).body.app;
const acts = async (id) => (await raw('GET', `/api/apps/_/activity${id ? `?app=${id}` : ''}`)).body.items || [];

// 저장 방식 zip
function zip(files) {
  const parts = [], cds = []; let off = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content), nb = Buffer.from(name);
    const loc = Buffer.alloc(30); loc.writeUInt32LE(0x04034b50, 0); loc.writeUInt16LE(0x800, 6); loc.writeUInt32LE(data.length, 18); loc.writeUInt32LE(data.length, 22); loc.writeUInt16LE(nb.length, 26);
    const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(0x800, 8); cd.writeUInt32LE(data.length, 20); cd.writeUInt32LE(data.length, 24); cd.writeUInt16LE(nb.length, 28); cd.writeUInt32LE(off, 42);
    parts.push(loc, nb, data); cds.push(cd, nb); off += 30 + nb.length + data.length;
  }
  const cdb = Buffer.concat(cds), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(cds.length / 2, 8); e.writeUInt16LE(cds.length / 2, 10); e.writeUInt32LE(cdb.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cdb, e]).toString('base64');
}
const HTML = '<!doctype html><html><head></head><body>app</body></html>';
const man = (id, o = {}) => JSON.stringify({ id, name: id, version: '1.0.0', ...o });
const P = (...names) => names.map((name) => ({ name, why: name + ' 이유' }));
const check = (files, extra = {}) => hum('POST', '/api/apps/_/install/check', { kind: 'zip', fileName: 'a.zip', data: zip(files), ...extra });
async function installZip(id, o, grant = {}) {
  const c = await check({ 'app.json': man(id, o), 'index.html': HTML });
  const i = await hum('POST', '/api/apps/_/install', { token: c.body.token, trust: true, permissions: grant.permissions || [], agents: grant.agents || [] });
  return { c, i };
}

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }
  const agA = (await raw('POST', '/api/agents', { as: ME, name: '허락', role: '시험', visibility: 'public' }, H)).body.agent;
  const agB = (await raw('POST', '/api/agents', { as: ME, name: '금지', role: '시험', visibility: 'public' }, H)).body.agent;

  // M2 zip 설치
  const c1 = await check({ 'pub/app.json': man('zed.notes', { permissions: P('agent.list', 'notify', 'agent.talk') }), 'pub/index.html': HTML, 'pub/x.exe': 'MZ' });
  const before = (await raw('GET', '/api/apps')).body.apps.some((a) => a.id === 'zed.notes');
  const i0 = await hum('POST', '/api/apps/_/install', { token: c1.body.token, permissions: ['agent.list'], agents: [] });
  const i1 = await hum('POST', '/api/apps/_/install', { token: c1.body.token, trust: true, permissions: ['agent.list', 'agent.talk'], agents: [] });
  const list = (await raw('GET', '/api/apps')).body.apps;
  const pubs = (await raw('GET', '/api/apps/_/publishers')).body.publishers;
  const file = await raw('GET', '/api/apps/zed.notes/1.0.0/index.html');
  const again = await check({ 'app.json': man('zed.notes'), 'index.html': HTML });
  log('M2 zip 설치: 검사·게시자 신뢰·설치', c1.status === 200 && c1.body.trusted === false && c1.body.publisher === 'zed' && c1.body.source === 'zip' && c1.body.app.permissions.length === 3
    && c1.body.warnings.some((w) => /1개/.test(w)) && !before && i0.status === 409 && i0.body.error === 'PUBLISHER_UNTRUSTED' && i1.status === 201
    && JSON.stringify(i1.body.app.permissions) === '["agent.list","agent.talk"]' && list.find((a) => a.id === 'zed.notes')?.source === 'zip' && pubs.includes('zed') && file.status === 200
    && again.status === 409 && again.body.error === 'APP_EXISTS', JSON.stringify({ c1: c1.body.error || c1.body.trusted, i0: i0.status, i1: i1.body, again: again.body.error, file: file.status }));

  // M1 앱 머리·Origin 없음·비밀값 틀림
  const targets = [['PUT', '/api/apps/zed.notes/grants', { enabled: false }], ['DELETE', '/api/apps/zed.notes'], ['POST', '/api/apps/zed.notes/consent', { permission: 'data.read', decision: 'always' }],
    ['POST', '/api/apps/zed.notes/update', { permissions: [] }], ['POST', '/api/apps/_/install/check', { kind: 'zip', data: '' }], ['POST', '/api/apps/_/install', { token: 'x' }],
    ['POST', '/api/apps/_/publishers', { publisher: 'evil' }], ['DELETE', '/api/apps/_/publishers/zed'], ['GET', '/api/apps/zed.notes'], ['GET', '/api/apps/_/activity']];
  const got = [];
  for (const [m, p, b] of targets) {
    const a = await raw(m, p, b, { ...H, 'x-acora-app': 'zed.notes' });
    const n = m === 'GET' ? { status: 403 } : await raw(m, p, b, { 'x-acora-ui': UI_SECRET });
    const w = m === 'GET' ? { status: 403 } : await raw(m, p, b, { origin: BASE, 'x-acora-ui': 'wrong' });
    got.push(`${m} ${p} ${a.status}/${a.body.error} ${n.status} ${w.status}`);
  }
  const still = await detail('zed.notes');
  log('M1 관리 API는 사람만 (앱 머리·Origin 없음·비밀값 틀림 거절)', got.every((x) => / 403\/APP_FORBIDDEN 403 403$/.test(x)) && still?.enabled === true && (await raw('GET', '/api/apps/_/publishers')).body.publishers.includes('zed'), got.join('\n'));

  // M3 패키지 검사
  const k1 = await check({ 'app.json': man('acora.fake'), 'index.html': HTML });
  const k2 = await check({ 'index.html': HTML });
  const k3 = await check({ 'app.json': man('big.app'), 'index.html': HTML, 'big.png': Buffer.alloc(5 * 1024 * 1024 + 10) });
  const k4 = await check({ 'app.json': man('why.app', { permissions: [{ name: 'notify', why: 'x'.repeat(61) }] }), 'index.html': HTML });
  const k5 = await check({ 'app.json': man('warn.app'), 'index.html': '<html><head><script src="/abs.js"></script></head></html>' });
  const k6 = await check({ 'app.json': man('noentry.app', { entry: 'main.html' }), 'index.html': HTML });
  log('M3 패키지 검사', k1.status === 422 && /acora/.test(k1.body.reason) && k2.body.error === 'NO_MANIFEST' && k3.status === 413 && k3.body.error === 'FILE_TOO_LARGE' && k4.body.error === 'INVALID_MANIFEST'
    && k5.status === 200 && k5.body.warnings.length > 0 && k6.body.error === 'NO_ENTRY', [k1.status, k2.body.error, k3.body.error, k4.body.error, k5.body.warnings?.length, k6.body.error].join());

  // M4 권한·agent 바로 반영
  const n1 = await rpc('zed.notes', 'notify', { title: 'x' });
  const t1 = await rpc('zed.notes', 'conv.create', { agentId: agA.id });
  await hum('PUT', '/api/apps/zed.notes/grants', { permissions: ['agent.talk', 'notify'], agents: [agA.id] });
  const n2 = await rpc('zed.notes', 'notify', { title: 'x' }), l2 = await rpc('zed.notes', 'agent.list');
  const t2 = await rpc('zed.notes', 'conv.create', { agentId: agA.id, title: '앱 대화' }), t3 = await rpc('zed.notes', 'conv.create', { agentId: agB.id });
  const g4 = await hum('PUT', '/api/apps/zed.notes/grants', { agents: '*' });
  const t4 = await rpc('zed.notes', 'conv.create', { agentId: agB.id });
  const bad = await hum('PUT', '/api/apps/zed.notes/grants', { agents: 'some' });
  log('M4 권한 켜고 끄기·agent 고르기 바로 반영', n1.body.error === 'PERMISSION_DENIED' && t1.body.error === 'AGENT_NOT_ALLOWED' && n2.status === 200 && l2.body.error === 'PERMISSION_DENIED'
    && t2.status === 200 && t3.body.error === 'AGENT_NOT_ALLOWED' && g4.body.app?.agents === '*' && t4.status === 200 && bad.status === 400,
    [n1.body.error, t1.body.error, n2.status, l2.body.error, t2.status, t3.body.error, t4.status, bad.status].join());
  const appConv = t2.body.result?.conv;

  // M5 끄기
  await hum('PUT', '/api/apps/zed.notes/grants', { enabled: false });
  const o1 = await rpc('zed.notes', 'app.info'), o2 = await raw('GET', '/api/apps/zed.notes/1.0.0/index.html');
  await hum('PUT', '/api/apps/zed.notes/grants', { enabled: true });
  const o3 = await rpc('zed.notes', 'app.info');
  log('M5 끈 앱: 통로·파일 정지, 켜면 다시', o1.body.error === 'APP_DISABLED' && o2.status === 404 && o3.status === 200, [o1.body.error, o2.status, o3.status].join());

  // M6 민감 권한 동의 (외부 앱, data.read)
  await installZip('zed.reader', { permissions: P('data.read', 'workflow.run') }, { permissions: ['data.read', 'workflow.run'] });
  await installZip('zed.other', { permissions: P('data.read') }, { permissions: ['data.read'] });
  const s1 = await rpc('zed.reader', 'pick.item');
  const once = (await hum('POST', '/api/apps/zed.reader/consent', { permission: 'data.read', decision: 'once' })).body.ticket;
  const s2 = await rpc('zed.other', 'pick.item', {}, { ticket: once }); // 다른 앱 표
  const s3 = await rpc('zed.reader', 'pick.item', {}, { ticket: once });
  const s4 = await rpc('zed.reader', 'pick.item', {}, { ticket: once }); // 1회용
  const wf = await rpc('zed.reader', 'workflow.run', {}, { ticket: (await hum('POST', '/api/apps/zed.reader/consent', { permission: 'data.read', decision: 'once' })).body.ticket }); // 다른 권한 표
  const dn = await hum('POST', '/api/apps/zed.reader/consent', { permission: 'data.read', decision: 'deny' });
  await hum('POST', '/api/apps/zed.reader/consent', { permission: 'data.read', decision: 'always' });
  const s5 = await rpc('zed.reader', 'pick.item'), alw = (await detail('zed.reader')).always;
  await hum('PUT', '/api/apps/zed.reader/grants', { permissions: ['workflow.run'] });
  await hum('PUT', '/api/apps/zed.reader/grants', { permissions: ['workflow.run', 'data.read'] });
  const s6 = await rpc('zed.reader', 'pick.item');
  const offi = await rpc('acora.hello', 'app.info');
  const badc = await hum('POST', '/api/apps/zed.reader/consent', { permission: 'agent.talk', decision: 'once' });
  log('M6 민감 권한 동의 (이번만·항상·거절·다시 물음)', s1.body.error === 'CONSENT_REQUIRED' && typeof once === 'string' && s2.body.error === 'CONSENT_REQUIRED' && s3.status === 501
    && s4.body.error === 'CONSENT_REQUIRED' && wf.body.error === 'CONSENT_REQUIRED' && dn.status === 200 && s5.status === 501 && JSON.stringify(alw) === '["data.read"]' && s6.body.error === 'CONSENT_REQUIRED'
    && offi.status === 200 && badc.status === 400, [s1.body.error, s2.body.error, s3.status, s4.body.error, wf.body.error, s5.status, JSON.stringify(alw), s6.body.error, badc.status].join());

  // M7 권한이 는 새 버전: 동의 전까지 이전 버전
  const vdir = (v) => path.join(DIR, 'apps', 'zed.notes', v);
  for (const [v, perms] of [['1.1.0', P('agent.list', 'notify', 'agent.talk')], ['2.0.0', P('agent.list', 'notify', 'agent.talk', 'data.read')]]) {
    fs.mkdirSync(vdir(v), { recursive: true }); fs.writeFileSync(path.join(vdir(v), 'app.json'), man('zed.notes', { version: v, permissions: perms })); fs.writeFileSync(path.join(vdir(v), 'index.html'), HTML.replace('app', 'v' + v));
  }
  const u1 = await detail('zed.notes'), uf = await raw('GET', '/api/apps/zed.notes/2.0.0/index.html'), uf2 = await raw('GET', '/api/apps/zed.notes/1.1.0/index.html');
  const ub = await hum('POST', '/api/apps/zed.notes/update', { version: '3.0.0', permissions: [] });
  const u2 = await hum('POST', '/api/apps/zed.notes/update', { version: '2.0.0', permissions: ['agent.talk', 'data.read'] });
  const uf3 = await raw('GET', '/api/apps/zed.notes/2.0.0/index.html');
  log('M7 권한 늘면 동의 전까지 이전 버전', u1.version === '1.1.0' && u1.update?.version === '2.0.0' && JSON.stringify(u1.update.added) === '["data.read"]' && uf.status === 404 && uf2.status === 200
    && ub.status === 409 && u2.status === 200 && u2.body.app.version === '2.0.0' && JSON.stringify(u2.body.app.permissions) === '["agent.talk","data.read"]' && !u2.body.app.update && uf3.status === 200,
    JSON.stringify({ u1: [u1.version, u1.update], uf: uf.status, ub: ub.status, u2: u2.body.app && [u2.body.app.version, u2.body.app.permissions] }));
  // 설치 경로로 온 업데이트: 검사 결과에 새 권한 표시
  const up = await check({ 'app.json': man('zed.notes', { version: '3.0.0', permissions: P('agent.talk', 'data.read', 'file.pick') }), 'index.html': HTML });
  log('M7 설치로 온 업데이트: 새 권한 표시', up.status === 200 && up.body.existing?.version === '2.0.0' && JSON.stringify(up.body.added) === '["file.pick"]' && up.body.trusted === true, JSON.stringify(up.body));

  // M8 내 폴더
  fs.writeFileSync(path.join(LOCAL, 'app.json'), man('me.dev', { permissions: P('notify') })); fs.writeFileSync(path.join(LOCAL, 'index.html'), HTML); fs.writeFileSync(path.join(LOCAL, 'tool.exe'), 'MZ');
  const lc = await hum('POST', '/api/apps/_/install/check', { kind: 'local', path: LOCAL });
  const li = await hum('POST', '/api/apps/_/install', { token: lc.body.token, trust: true, permissions: ['notify'], agents: [] });
  fs.writeFileSync(path.join(LOCAL, 'index.html'), HTML.replace('app', 'live-edit'));
  const lf = await raw('GET', '/api/apps/me.dev/1.0.0/index.html'), lx = await raw('GET', '/api/apps/me.dev/1.0.0/tool.exe');
  const ls1 = await hum('POST', '/api/apps/_/install/check', { kind: 'local', path: process.platform === 'win32' ? process.env.SystemRoot || 'C:\\Windows' : '/usr' }); // 그 운영체제의 시스템 폴더 (12-01 M2)
  fs.mkdirSync(path.join(DIR, 'devapp'), { recursive: true }); fs.writeFileSync(path.join(DIR, 'devapp', 'app.json'), man('in.data')); fs.writeFileSync(path.join(DIR, 'devapp', 'index.html'), HTML);
  const ls2 = await hum('POST', '/api/apps/_/install/check', { kind: 'local', path: path.join(DIR, 'devapp') });
  const ls3 = await hum('POST', '/api/apps/_/install/check', { kind: 'local', path: 'relative\\dir' });
  const ls4 = await hum('POST', '/api/apps/_/install/check', { kind: 'local', path: ROOT });
  const ld = await detail('me.dev');
  log('M8 내 폴더: 바로 반영·정적만·시스템 폴더 거부', lc.status === 200 && li.status === 201 && ld?.source === 'local' && !!ld.path && String(lf.body.text).includes('live-edit') && lx.status === 404
    && ls1.body.error === 'SYSTEM_FOLDER' && ls2.body.error === 'SYSTEM_FOLDER' && ls3.body.error === 'INVALID_PATH' && ls4.body.error === 'SYSTEM_FOLDER',
    [lc.status, li.status, ld?.source, lf.status, lx.status, ls1.body.error, ls2.body.error, ls3.body.error, ls4.body.error].join());

  // M10 하루 한도 넘음 기록 (처음 한 번만)
  const today = (() => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; })();
  fs.writeFileSync(path.join(DIR, 'app_usage.json'), JSON.stringify({ day: today, counts: { 'zed.notes': 200 } }));
  const q1 = await rpc('zed.notes', 'conv.send', { convId: appConv.id, text: 'x' }), q2 = await rpc('zed.notes', 'conv.send', { convId: appConv.id, text: 'y' });
  const lim = (await acts('zed.notes')).filter((x) => x.type === 'limit');
  log('M10 하루 한도 넘음 기록 1번', q1.status === 429 && q2.status === 429 && lim.length === 1, `${q1.status} ${q2.status} ${lim.length}`);

  // M9 삭제
  await rpc('zed.notes', 'storage.set', { key: 'k', value: 1 });
  const sf = path.join(DIR, 'app_storage', 'zed.notes.json'), hadStore = fs.existsSync(sf);
  const d1 = await hum('DELETE', '/api/apps/zed.notes');
  const gone = !(await raw('GET', '/api/apps')).body.apps.some((a) => a.id === 'zed.notes') && !fs.existsSync(path.join(DIR, 'apps', 'zed.notes')) && !fs.existsSync(sf);
  const convs = (await raw('GET', `/api/convs?as=${encodeURIComponent(ME)}`)).body.convs || [];
  const r9 = await rpc('zed.notes', 'app.info');
  const d2 = await hum('DELETE', '/api/apps/me.dev'), d3 = await hum('DELETE', '/api/apps/acora.hello'), d4 = await hum('DELETE', '/api/apps/zed.notes');
  log('M9 삭제: 파일·저장 지움, 대화 남음, 내 폴더 그대로, 공식 불가', hadStore && d1.status === 200 && gone && convs.some((c) => c.id === appConv.id) && r9.status === 404
    && d2.status === 200 && fs.existsSync(path.join(LOCAL, 'app.json')) && !(await detail('me.dev')) && d3.status === 400 && d4.status === 404,
    JSON.stringify({ hadStore, d1: d1.status, gone, conv: convs.some((c) => c.id === appConv.id), r9: r9.status, d2: d2.status, d3: d3.status, d4: d4.status }));

  // M11 활동 기록 · 게시자 믿음 지우기
  const all = await acts(), types = new Set(all.map((x) => x.type)), mine = await acts('zed.reader');
  const want = ['install', 'trust', 'grant', 'agents', 'disable', 'enable', 'consent', 'use', 'update', 'uninstall', 'limit'];
  const un = await hum('DELETE', '/api/apps/_/publishers/zed');
  const c11 = await check({ 'app.json': man('zed.third'), 'index.html': HTML });
  const all2 = await acts();
  log('M11 활동 기록 종류·앱별·게시자 믿음 지움', want.every((t) => types.has(t)) && mine.length > 0 && mine.every((x) => x.app === 'zed.reader') && Date.parse(all[0].at) >= Date.parse(all.at(-1).at)
    && all.some((x) => x.type === 'consent' && x.decision === 'deny') && !un.body.publishers.includes('zed') && c11.body.trusted === false && all2.some((x) => x.type === 'untrust' && x.publisher === 'zed'),
    JSON.stringify({ miss: want.filter((t) => !types.has(t)), un: un.body.publishers, c11: c11.body.trusted }));
} catch (e) {
  console.log('중단', e?.stack || e); results.push(false);
} finally {
  try { execSync(`taskkill /pid ${srv.pid} /T /F`, { stdio: 'ignore' }); } catch {}
  fs.rmSync(LOCAL, { recursive: true, force: true });
}
const pass = results.filter(Boolean).length;
if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
console.log(`\n${pass}/${results.length} 통과`);
process.exit(pass === results.length ? 0 : 1);
