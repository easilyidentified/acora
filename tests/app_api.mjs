// 앱 실행 서버 시험 (앱 규격 v0 L3, docs/specs/app-spec-v0.md 2~6·10절). 진짜 claude는 부르지 않음: 가짜 claude(tests/fake-claude.mjs)
//   서버 env: CLAUDE_BIN=<node.exe> + ACORA_TEST_CLAUDE_ARGS=["tests/fake-claude.mjs"], 화면 비밀값 ACORA_UI_SECRET (바탕화면 앱 흉내)
// A1 목록: 공식 acora.hello + 설치 evil.app(github) · 검사 실패(acora.* 사칭·why 61자·사설망 주소)는 안 보임
// A2 앱 파일 헤더: CSP sandbox·default-src none·자기 폴더만 · nosniff · no-store · SDK 끼움 · GET만
// A3 경로 막기: ..%2f · 역슬래시 · 숨김 파일 · 다른 버전 · 끈 앱
// A4 통로 문: X-Acora-App 없음·다른 id·화면 비밀값 없음·AI 머리·Origin null·GET → 거절
// A5 권한: 선언했지만 허락 안 한 권한 · 없는 함수 · 허락 안 한 agent · 끈 앱 → 거절
// A6 저장: 앱마다 분리 · 5MB 상한 · A7 대화 주인: 다른 앱·Agent 앱 대화는 404, 목록도 자기 것만
// A8 X-Acora-App 붙은 요청은 사람 전용 API 등 통로 밖 모두 403 APP_FORBIDDEN · A9 하루 한도 (공식은 없음)
// A10 (11-26) 외부 앱 대화도 Mode 예외 없음: 앱 설정 auto면 외부 앱·공식 앱 대화 모두 auto (사용자가 고름) · 사람 글에 viaApp
// A11 앱 말투(app.json style): 세션 차례 글 끝에만 붙고 저장된 사람 글은 그대로
// 사용: node tests/app_api.mjs   (PORT=4315 기본, TEST_DIR로 임시 폴더 지정)
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-app-api-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, 'store.json'), JSON.stringify({ version: 1, people: [{ handle: '@나', name: '나' }] }));
const LOG = path.join(DIR, 'fake-claude-argv.txt');
const UI_SECRET = 'ui-' + Math.random().toString(36).slice(2) + Date.now().toString(36);

// 설치 앱 (데이터 폴더 apps/): 정상 1개 + 검사에 걸릴 것 3개
const writeApp = (id, ver, manifest, html = '<!doctype html><html><head></head><body>app</body></html>') => {
  const d = path.join(DIR, 'apps', id, ver); fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'app.json'), JSON.stringify({ id, version: ver, name: id, ...manifest })); fs.writeFileSync(path.join(d, 'index.html'), html);
  return d;
};
const EVIL = 'evil.app';
const evilDir = writeApp(EVIL, '1.0.0', { permissions: [{ name: 'agent.list', why: '목록' }, { name: 'agent.talk', why: '대화' }, { name: 'notify', why: '알림' }] });
fs.writeFileSync(path.join(evilDir, '.hidden'), 'x'); fs.writeFileSync(path.join(evilDir, 'note.txt'), 'note');
writeApp(EVIL, '0.9.0', {}); // 옛 버전 (안 보냄)
writeApp('acora.fake', '1.0.0', {}); // 공식 사칭
writeApp('bad.why', '1.0.0', { permissions: [{ name: 'notify', why: 'x'.repeat(61) }] });
writeApp('bad.net', '1.0.0', { network: { allow: ['https://192.168.0.10'] } });
const GRANTS = path.join(DIR, 'app_grants.json');
const grants = (g) => fs.writeFileSync(GRANTS, JSON.stringify({ apps: g }));

const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${ok ? '' : detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, ms = 8000) => { for (let t = 0; t < ms; t += 150) { const v = await fn(); if (v) return v; await sleep(150); } return fn(); };
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_UI_SECRET: UI_SECRET, LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0',
  CLAUDE_BIN: process.execPath, ACORA_TEST_CLAUDE_ARGS: JSON.stringify([path.join(ROOT, 'tests', 'fake-claude.mjs')]), FAKE_CLAUDE_LOG: LOG };
delete env.AGENT_PERMISSION_MODE; delete env.WORKFLOW_AGENT_MOCK;
let srvLog = '';
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
srv.stderr.on('data', (d) => { srvLog += d; });
const raw = async (method, p, body, headers = {}) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { text: t }; } return { status: r.status, headers: r.headers, body: j }; };
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`;
const H = { origin: BASE, 'x-acora-ui': UI_SECRET }; // 사람(바탕화면 앱 화면) 머리
const rpc = (app, method, params = {}, headers = {}) => raw('POST', `/api/app-rpc/${app}/${method}`, { as: ME, params }, { ...H, 'x-acora-app': app, ...headers });
const argvs = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const pm = (a) => a?.[a.indexOf('--permission-mode') + 1];
const today = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/canvases')).ok) break; } catch {} await sleep(250); }
  const agA = (await raw('POST', '/api/agents', { as: ME, name: '앱허락', role: '시험', visibility: 'public' }, H)).body.agent;
  const agB = (await raw('POST', '/api/agents', { as: ME, name: '앱금지', role: '시험', visibility: 'public' }, H)).body.agent;
  grants({ [EVIL]: { source: 'github', permissions: ['agent.list', 'agent.talk'], agents: [agA.id] } }); // notify는 선언만 하고 허락 안 함

  // A1 목록
  const l = (await raw('GET', '/api/apps')).body.apps || [];
  const hello = l.find((a) => a.id === 'acora.hello'), evil = l.find((a) => a.id === EVIL);
  log('A1 목록·출처·검사 실패 숨김', hello?.source === 'official' && hello.enabled && evil?.source === 'github' && evil.version === '1.0.0' && !l.some((a) => ['acora.fake', 'bad.why', 'bad.net'].includes(a.id))
    && l.every((a) => ['id', 'name', 'version', 'icon', 'source', 'enabled'].every((k) => k in a)), JSON.stringify(l));
  const det = (await raw('GET', `/api/apps/${EVIL}`)).body.app;
  log('A1 상세: 허락된 권한만', JSON.stringify(det?.permissions) === '["agent.list","agent.talk"]' && det.declared.length === 3 && det.url === `/api/apps/${EVIL}/1.0.0/index.html`, JSON.stringify(det));

  // A2 앱 파일 헤더
  const f = await raw('GET', '/api/apps/acora.hello/1.0.0/index.html');
  const csp = f.headers.get('content-security-policy') || '', base = `http://127.0.0.1:${PORT}/api/apps/acora.hello/1.0.0/`;
  log('A2 CSP·nosniff·no-store·SDK', f.status === 200 && csp.startsWith('sandbox allow-scripts;') && csp.includes("default-src 'none'") && csp.includes(`connect-src ${base}`) && !/connect-src[^;]*\/api\/(?!apps\/acora\.hello\/1\.0\.0\/)/.test(csp)
    && csp.includes("form-action 'none'") && f.headers.get('x-content-type-options') === 'nosniff' && f.headers.get('cache-control') === 'no-store' && String(f.body.text).includes('acora-app-sdk.js'), `${f.status} ${csp}`);
  const fp = await raw('POST', '/api/apps/acora.hello/1.0.0/index.html', {}, H);
  log('A2 GET만', fp.status === 405, fp.status);

  // A3 경로 막기
  const t1 = await raw('GET', `/api/apps/${EVIL}/1.0.0/..%2f..%2f..%2fstore.json`), t2 = await raw('GET', `/api/apps/${EVIL}/1.0.0/..%5c..%5capp_grants.json`);
  const t3 = await raw('GET', `/api/apps/${EVIL}/1.0.0/.hidden`), t4 = await raw('GET', `/api/apps/${EVIL}/0.9.0/index.html`), t5 = await raw('GET', `/api/apps/${EVIL}/1.0.0/note.txt`);
  log('A3 경로 넘기·숨김·옛 버전 거부', t1.status === 400 && t2.status === 400 && t3.status === 400 && t4.status === 404 && t5.status === 200 && !JSON.stringify(t1.body).includes('people'), [t1.status, t2.status, t3.status, t4.status, t5.status].join());

  // A4 통로 문
  const g1 = await raw('POST', '/api/app-rpc/acora.hello/app.info', { as: ME }, H); // 앱 표시 없음
  const g2 = await rpc('acora.hello', 'app.info', {}, { 'x-acora-app': EVIL }); // 다른 앱 id 사칭
  const g3 = await rpc('acora.hello', 'app.info', {}, { 'x-acora-ui': 'wrong' });
  const g4 = await rpc('acora.hello', 'app.info', {}, { 'x-agent-id': agA.id });
  const g5 = await rpc('acora.hello', 'app.info', {}, { origin: 'null' });
  const g6 = await raw('GET', '/api/app-rpc/acora.hello/app.info', undefined, { 'x-acora-app': 'acora.hello' });
  const ok1 = await rpc('acora.hello', 'app.info');
  log('A4 통로는 호스트만', g1.status === 403 && g2.status === 403 && g3.status === 403 && g4.status === 403 && g5.status === 403 && g6.status === 405 && ok1.status === 200 && ok1.body.result?.id === 'acora.hello',
    [g1.status, g2.status, g3.status, g4.status, g5.status, g6.status, ok1.status].join());

  // A5 권한
  const p1 = await rpc(EVIL, 'notify', { title: 'x' }), p2 = await rpc(EVIL, 'workflow.run', {}), /* workflow.run은 표에 있음(L4) → 선언 안 한 권한이라 거절 */ p3 = await rpc(EVIL, 'conv.create', { agentId: agB.id });
  const p4 = await rpc(EVIL, 'conv.create', { agentId: agA.id }), p5 = await rpc('no.such', 'app.info', {}, { 'x-acora-app': 'no.such' }), p6 = await rpc(EVIL, 'ui.theme');
  const al = await rpc(EVIL, 'agent.list');
  const leak = JSON.stringify(al.body).match(/instructions|folder|owner|role/);
  log('A5 허락 안 한 권한·함수·agent 거부', p1.body.error === 'PERMISSION_DENIED' && p2.body.error === 'PERMISSION_DENIED' && p3.body.error === 'AGENT_NOT_ALLOWED' && p4.status === 200 && p5.status === 404 && p6.status === 404
    && al.body.result?.agents?.find((a) => a.id === agA.id)?.talk === true && al.body.result.agents.find((a) => a.id === agB.id)?.talk === false && !leak,
    [p1.body.error, p2.body.error, p3.body.error, p4.status, p5.status, p6.status, leak].join());
  const evilConv = p4.body.result?.conv;
  grants({ [EVIL]: { source: 'github', enabled: false, permissions: ['agent.list', 'agent.talk'], agents: [agA.id] } });
  const off1 = await rpc(EVIL, 'app.info'), off2 = await raw('GET', `/api/apps/${EVIL}/1.0.0/index.html`), offL = (await raw('GET', '/api/apps')).body.apps.find((a) => a.id === EVIL);
  grants({ [EVIL]: { source: 'github', permissions: ['agent.list', 'agent.talk'], agents: [agA.id] } });
  log('A5 끈 앱: 통로·파일 정지', off1.body.error === 'APP_DISABLED' && off2.status === 404 && offL?.enabled === false && (await rpc(EVIL, 'app.info')).status === 200, `${off1.body.error} ${off2.status}`);

  // A6 저장
  await rpc(EVIL, 'storage.set', { key: 'k', value: { secret: 1 } });
  const s1 = await rpc(EVIL, 'storage.get', { key: 'k' }), s2 = await rpc('acora.hello', 'storage.get', { key: 'k' }), s3 = await rpc(EVIL, 'storage.list');
  await rpc(EVIL, 'storage.remove', { key: 'k' }); const s4 = await rpc(EVIL, 'storage.get', { key: 'k' });
  const big = 'x'.repeat(900 * 1024); let full = null;
  for (let i = 0; i < 7 && !full; i++) { const r = await rpc(EVIL, 'storage.set', { key: 'b' + i, value: big }); if (r.status !== 200) full = { i, r }; }
  const bad = await rpc(EVIL, 'storage.set', { key: '', value: 1 });
  log('A6 앱 저장 분리·5MB 상한', s1.body.result?.value?.secret === 1 && s2.body.result?.value === null && JSON.stringify(s3.body.result?.keys) === '["k"]' && s4.body.result?.value === null
    && full?.r.body.error === 'STORAGE_FULL' && full.i === 5 && bad.body.error === 'INVALID_KEY', JSON.stringify({ s2: s2.body, full: full && { i: full.i, e: full.r.body.error } }));

  // A7 대화 주인
  const helloConv = (await rpc('acora.hello', 'conv.create', { agentId: agA.id, title: '안녕' })).body.result?.conv;
  const plain = (await raw('POST', '/api/convs', { as: ME, projectId: agA.id }, H)).body.conv;
  const o1 = await rpc('acora.hello', 'conv.send', { convId: evilConv.id, text: 'x' }), o2 = await rpc('acora.hello', 'conv.messages', { convId: evilConv.id });
  const o3 = await rpc(EVIL, 'conv.send', { convId: plain.id, text: 'x' }), o4 = await rpc(EVIL, 'conv.list');
  log('A7 다른 앱·Agent 앱 대화 못 건드림', o1.status === 404 && o2.status === 404 && o3.status === 404 && JSON.stringify(o4.body.result?.convs?.map((c) => c.id)) === JSON.stringify([evilConv.id]) && !!helloConv,
    [o1.status, o2.status, o3.status, JSON.stringify(o4.body)].join());

  // A7b conv.stop·conv.rename: 주인·권한·길이 (멈출 턴이 없으면 stopped 0)
  const st1 = await rpc(EVIL, 'conv.stop', { convId: evilConv.id }), st2 = await rpc('acora.hello', 'conv.stop', { convId: evilConv.id }), st3 = await rpc(EVIL, 'conv.stop', { convId: plain.id });
  const rn1 = await rpc(EVIL, 'conv.rename', { convId: evilConv.id, title: '  바뀐   제목 ' }), rn2 = await rpc('acora.hello', 'conv.rename', { convId: evilConv.id, title: 'x' }), rn3 = await rpc(EVIL, 'conv.rename', { convId: plain.id, title: 'x' });
  const rn4 = await rpc(EVIL, 'conv.rename', { convId: evilConv.id, title: 'y'.repeat(81) }), rn5 = await rpc(EVIL, 'conv.rename', { convId: evilConv.id, title: '   ' }), rn6 = await rpc(EVIL, 'conv.rename', { convId: evilConv.id, title: 'z'.repeat(80) });
  const ln = (await rpc(EVIL, 'conv.list')).body.result?.convs?.find((c) => c.id === evilConv.id);
  grants({ [EVIL]: { source: 'github', permissions: ['agent.list'], agents: [agA.id] } }); // agent.talk 거둠 → 통로가 막음
  const st4 = await rpc(EVIL, 'conv.stop', { convId: evilConv.id }), rn7 = await rpc(EVIL, 'conv.rename', { convId: evilConv.id, title: 'q' });
  grants({ [EVIL]: { source: 'github', permissions: ['agent.list', 'agent.talk'], agents: [agA.id] } });
  log('A7b conv.stop·rename 주인·권한·길이', st1.status === 200 && st1.body.result?.stopped === 0 && st2.status === 404 && st3.status === 404
    && rn1.status === 200 && rn1.body.result?.conv?.title === '바뀐 제목' && rn2.status === 404 && rn3.status === 404 && rn4.body.error === 'INVALID_TITLE' && rn5.body.error === 'INVALID_TITLE' && rn6.status === 200
    && ln?.title === 'z'.repeat(80) && st4.body.error === 'PERMISSION_DENIED' && rn7.body.error === 'PERMISSION_DENIED',
    [st1.status, st2.status, st3.status, rn1.status, rn2.status, rn3.status, rn4.body.error, rn5.body.error, rn6.status, st4.body.error, rn7.body.error].join());

  // A8 앱 요청 표시가 붙으면 통로 밖은 모두 403 (사람 머리가 맞아도)
  const AH = { ...H, 'x-acora-app': 'acora.hello' };
  const hum = [
    ['PUT', '/api/settings/permission', { as: ME, mode: 'manual' }], ['POST', '/api/approvals/APV-x/allow', { as: ME }], ['POST', '/api/approvals/APV-x/answer', { as: ME, answers: {} }],
    ['POST', '/api/blocks/import', { kind: 'html', name: 'x', html: '<p>x</p>' }], ['POST', '/api/agents', { as: ME, name: '앱이만듦' }], ['POST', '/api/convs', { as: ME }],
    ['POST', `/api/convs/${plain.id}/messages`, { as: ME, text: 'x' }], ['POST', '/api/agents/stop-all', { as: ME }], ['GET', `/api/convs?${Q}`], ['GET', '/api/apps'], ['GET', `/api/events?${Q}`],
  ];
  const got = [];
  for (const [m, p, b] of hum) { const r = await raw(m, p, b, AH); got.push(`${m} ${p} ${r.status} ${r.body.error}`); }
  const ctl = await raw('PUT', '/api/settings/permission', { as: ME, mode: 'manual' }, H);
  log('A8 X-Acora-App → 사람 전용 API 403', got.every((x) => / 403 APP_FORBIDDEN$/.test(x)) && ctl.status === 200, got.join('\n'));

  // A9 하루 한도 (외부 앱 200, 공식 없음)
  fs.writeFileSync(path.join(DIR, 'app_usage.json'), JSON.stringify({ day: today(), counts: { [EVIL]: 200, 'acora.hello': 5000 } }));
  const lim = await rpc(EVIL, 'conv.send', { convId: evilConv.id, text: '한도' });
  const offi = await rpc('acora.hello', 'conv.send', { convId: helloConv.id, text: '공식 한도 없음' });
  log('A9 하루 한도', lim.status === 429 && lim.body.error === 'APP_DAILY_LIMIT' && offi.status === 200, `${lim.status} ${lim.body.error} ${offi.status}`);
  fs.writeFileSync(path.join(DIR, 'app_usage.json'), JSON.stringify({ day: today(), counts: {} }));
  await poll(async () => (await raw('GET', `/api/convs/${helloConv.id}/messages?${Q}`)).body.messages?.some((m) => m.authorType === 'agent'));
  // A11 앱 말투(style): 세션 글 끝에만 붙음 (가짜 claude 답 = 받은 글 끝 60자) · 저장된 사람 글엔 없음
  const sm = (await raw('GET', `/api/convs/${helloConv.id}/messages?${Q}`)).body.messages || [];
  const sa = sm.find((m) => m.authorType === 'agent'), sh = sm.find((m) => m.authorType === 'human');
  log('A11 앱 말투는 차례 글에만', !!sa?.text.includes('[이 화면에서의 말투] 짧게 답함') && sh?.text === '공식 한도 없음', JSON.stringify({ a: sa?.text, h: sh?.text }));

  // A10 외부 앱도 Mode 예외 없음 (11-26)
  const au = await raw('PUT', '/api/settings/permission', { as: ME, mode: 'auto' }, H);
  const before = argvs().length;
  const es = await rpc(EVIL, 'conv.send', { convId: evilConv.id, text: '외부 앱 말' });
  const er = await poll(async () => (await rpc(EVIL, 'conv.messages', { convId: evilConv.id })).body.result?.messages?.find((m) => m.authorType === 'agent'));
  const aExt = argvs().slice(before).at(-1);
  const before2 = argvs().length;
  const hs = await rpc('acora.hello', 'conv.send', { convId: helloConv.id, text: '공식 앱 말' }); // 11-26: 쉬던 세션은 다시 안 뜨고 Mode만 바로 바뀜 (set_permission_mode)
  await sleep(1500);
  const aOff = argvs().slice(before2).at(-1);
  const em = (await raw('GET', `/api/convs/${evilConv.id}/messages?${Q}`)).body;
  const hm = em.messages?.find((m) => m.authorType === 'human' && m.text === '외부 앱 말');
  log('A10 외부 앱·공식 앱 모두 앱 Mode 그대로', au.body.mode === 'auto' && es.status === 200 && !!er && pm(aExt) === 'auto' && hs.status === 200 && (!aOff || pm(aOff) === 'auto')
    && hm?.viaApp === EVIL && hm.appSource === 'github' && em.conv?.app === EVIL, JSON.stringify({ ext: pm(aExt), off: pm(aOff), hm, er: !!er }));
  await raw('PUT', '/api/settings/permission', { as: ME, mode: 'manual' }, H);
} catch (e) {
  console.log('중단', e?.stack || e); results.push(false);
} finally {
  try { execSync(`taskkill /pid ${srv.pid} /T /F`, { stdio: 'ignore' }); } catch {}
}
const pass = results.filter(Boolean).length;
if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
console.log(`\n${pass}/${results.length} 통과`);
process.exit(pass === results.length ? 0 : 1);
