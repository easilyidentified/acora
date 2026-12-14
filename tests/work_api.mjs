// 작업 폴더 API 시험 (12-02 F1~F5·F11, docs/specs/workfolder-build-v1.md). 진짜 claude 없음: 가짜 claude(tests/fake-claude.mjs)
// 바탕화면 앱 흉내: 화면 비밀값(ACORA_UI_SECRET) + API 출입증(ACORA_API_TOKEN) → 모든 요청에 출입증 머리, 화면 요청은 Origin + X-Acora-UI
// W1 목록: 폴더 먼저·이름 순 · 점 파일 숨김 · 한 단계만 · root {name, abs, custom:false, missing:false} · 주인만 · AI 도구 머리 403
// W2 파일 바이트: Content-Type · Range 206 · 범위 밖 416 · html = CSP sandbox
// W3 밖 경로 거절 400 BAD_PATH: '..' · 절대 경로 · 정션(만들 수 있으면)으로 밖 · 없는 것 404
// W4 ops: mkdir · copy 같은 이름 = '이름 복사본', '이름 복사본 2' · move · rename(이미 있음 409·예약 이름 400) · 폴더를 자기 안으로 400
// W5 내 PC 경로 복사(local): 사람만 (Origin·화면 비밀값 없음 403 · AI 머리 403) · move는 400
// W6 resolve: 메인 출입증 머리만 (화면 쿠키 403 · AI 머리 403) · 확인된 절대 경로 · 없는 것 404 · 밖 400
// W7 작업 폴더 바꾸기 PATCH {folder}: 시스템 폴더·데이터 폴더 안·사용자 폴더·없는 폴더·상대 경로 400 · 사람만 · 바꾸면 목록이 그 폴더 · '' = 기본으로
// W8 폴더 없음 = 조용히 기본 폴더로 안 바꿈: 목록 missing:true · 파일 409 · Agent·Bots 대화 = '작업 폴더를 찾을 수 없어요' · Automation 실행 = 실패 기록 · 예전에 넣은 시스템 폴더도 걸림
// W9 일하는 중 작업 폴더 바꾸기 = 409 AGENT_BUSY (이름 바꾸기와 같은 규칙) · 끝나면 됨
// W10 이상한 요청(?k= 바이트 다름·잘못된 Host)에도 서버가 안 꺼짐
// 사용: node tests/run.mjs work_api   (PORT·TEST_DIR는 run.mjs가 줌)
import { spawn } from 'node:child_process';
import osx from '../shared/os.cjs';
import { seedStore, homeOf, fakeEngineEnv } from './seed.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ENG = (process.env.ENGINES || 'claude').split(',').map((x) => x.trim())[0];
const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-work-api-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
const HOME = homeOf(DIR);
// 데이터 폴더 밖 (내 PC 폴더 흉내): 지정 작업 폴더 · 밖 폴더(정션 대상) · 내 PC 파일
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'acora-work-out-'));
const MINE = path.join(OUT, '내 폴더'), SECRET = path.join(OUT, '밖'), PC = path.join(OUT, 'pc');
for (const d of [MINE, SECRET, PC]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(SECRET, 'secret.txt'), '비밀'); fs.writeFileSync(path.join(PC, '보고서.txt'), '내 PC 글'); fs.mkdirSync(path.join(PC, '묶음')); fs.writeFileSync(path.join(PC, '묶음', '안.txt'), '안');
fs.writeFileSync(path.join(MINE, '지정.txt'), 'x');
const SYS = process.env.SystemRoot || 'C:\\Windows';

const ME = '@나', t0 = '2026-12-01T00:00:00.000Z', AW = 'AG-work-1', AM = 'AG-miss-1', AS = 'AG-sys-1';
await seedStore(DIR, {
  people: [{ handle: ME, name: '나' }, { handle: '@동료', name: '동료' }],
  agents: [{ id: AW, name: '작업봇', owner: ME, role: '', folder: '', visibility: 'public', createdAt: t0 },
    { id: AM, name: '없음봇', owner: ME, role: '', folder: path.join(OUT, '사라진 폴더'), visibility: 'public', createdAt: t0 },
    { id: AS, name: '시스템봇', owner: ME, role: '', folder: SYS, visibility: 'public', createdAt: t0 }], // 예전에 API로 넣어 둔 값 (지금은 저장 때 막힘): 쓸 때도 같은 검사
});
const UI_SECRET = 'ui-' + Math.random().toString(36).slice(2), TOKEN = 'tok-' + Math.random().toString(36).slice(2);
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${ok ? '' : detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, ms = 10000) => { for (let t = 0; t < ms; t += 150) { const v = await fn(); if (v) return v; await sleep(150); } return fn(); };
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: HOME, ACORA_BACKUP_DIR: path.join(DIR, 'backups'), ACORA_UI_SECRET: UI_SECRET, ACORA_API_TOKEN: TOKEN, ACORA_TEST_HOOKS: '1', LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0', ...fakeEngineEnv(ROOT) };
delete env.AGENT_PERMISSION_MODE; delete env.WORKFLOW_AGENT_MOCK;
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
let srvLog = ''; srv.stderr.on('data', (d) => { srvLog += d; });
const T = { 'x-acora-token': TOKEN }, H = { origin: BASE, 'x-acora-ui': UI_SECRET };
const api = async (method, p, body, headers = {}) => {
  const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...T, ...headers }, body: body && JSON.stringify(body) });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { text: t }; }
  return { status: r.status, headers: r.headers, body: j };
};
const Q = `as=${encodeURIComponent(ME)}`, enc = encodeURIComponent;
const ls = (id, p = '', h) => api('GET', `/api/agents/${id}/work?${Q}&path=${enc(p)}`, null, h);
const ops = (id, b, h = H) => api('POST', `/api/agents/${id}/work/ops`, { as: ME, ...b }, h);
const msgs = async (id) => (await api('GET', `/api/convs/${id}/messages?${Q}`)).body.messages || [];
const failedMsg = async (id) => poll(async () => (await msgs(id)).find((m) => m.authorType === 'agent'));
const plan = { nodes: [{ id: 'st', kind: 'start', when: { every: 'day', at: '08:00' } }, { id: 'a', kind: 'step', items: [{ type: 'query', text: '뉴스' }] }], edges: [{ from: ['st', 'out'], to: ['a', 'in'] }] };
let junction = null;

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info', { headers: T })).ok) break; } catch {} await sleep(250); }

  // W1 목록
  const r0 = await ls(AW), WORK = r0.body.root?.abs;
  fs.writeFileSync(path.join(WORK, 'b.txt'), '안녕하세요'); fs.writeFileSync(path.join(WORK, 'A.md'), '# 글'); fs.writeFileSync(path.join(WORK, '.숨김'), 'x');
  fs.mkdirSync(path.join(WORK, '폴더', '속'), { recursive: true }); fs.writeFileSync(path.join(WORK, '폴더', 'c.txt'), 'c'); fs.mkdirSync(path.join(WORK, '.git'));
  fs.writeFileSync(path.join(WORK, 'page.html'), '<script>alert(1)</script>');
  const r1 = await ls(AW), r1b = await ls(AW, '폴더'), mate = await api('GET', `/api/agents/${AW}/work?as=${enc('@동료')}`), ai = await ls(AW, '', { 'x-agent-id': AW });
  const names = (r) => (r.body.items || []).map((x) => x.name).join(',');
  log('W1 목록: 폴더 먼저·이름 순 · 점 파일 숨김 · 한 단계 · root · 주인만 · AI 403', r0.status === 200 && WORK === path.join(HOME, 'agents', '작업봇', 'files') && r0.body.root.name === '작업봇' && r0.body.root.custom === false && r0.body.root.missing === false
    && names(r1) === '폴더,A.md,b.txt,page.html' && r1.body.items.find((x) => x.name === 'b.txt').size === 15 && r1.body.items[0].dir === true && !Number.isNaN(Date.parse(r1.body.items[1].mtime)) && r1.body.path === ''
    && names(r1b) === '속,c.txt' && r1b.body.path === '폴더' && mate.status === 403 && ai.status === 403, JSON.stringify({ r0: r0.body, r1: r1.body, r1b: names(r1b), mate: mate.status, ai: ai.status }));

  // W2 파일 바이트
  const f1 = await fetch(`${BASE}/api/agents/${AW}/work/file?${Q}&path=b.txt`, { headers: T }), f1t = Buffer.from(await f1.arrayBuffer()).toString();
  const f2 = await fetch(`${BASE}/api/agents/${AW}/work/file?${Q}&path=b.txt`, { headers: { ...T, range: 'bytes=3-5' } }), f2t = Buffer.from(await f2.arrayBuffer());
  const f3 = await fetch(`${BASE}/api/agents/${AW}/work/file?${Q}&path=b.txt`, { headers: { ...T, range: 'bytes=99-' } }); await f3.arrayBuffer();
  const f4 = await fetch(`${BASE}/api/agents/${AW}/work/file?${Q}&path=page.html`, { headers: T }); await f4.arrayBuffer();
  const f5 = await fetch(`${BASE}/api/agents/${AW}/work/file?${Q}&path=${enc('폴더/c.txt')}`, { headers: T }), f5t = await f5.text();
  log('W2 파일: 종류·Range 206·416·html sandbox', f1.status === 200 && f1t === '안녕하세요' && /text\/plain/.test(f1.headers.get('content-type')) && f1.headers.get('accept-ranges') === 'bytes'
    && f2.status === 206 && f2.headers.get('content-range') === 'bytes 3-5/15' && f2t.toString() === '녕' && f3.status === 416 && /^sandbox/.test(f4.headers.get('content-security-policy') || '') && f4.headers.get('x-content-type-options') === 'nosniff'
    && f5.status === 200 && f5t === 'c', `${f1.status} ${f2.status} ${f2.headers.get('content-range')} ${f3.status} ${f4.headers.get('content-security-policy')} ${f5.status}`);

  // W3 밖 경로
  try { junction = path.join(WORK, '바로가기'); fs.symlinkSync(SECRET, junction, 'junction'); } catch { junction = null; }
  const bad = [await ls(AW, '..'), await ls(AW, '폴더/../..'), await ls(AW, SYS), await ls(AW, '/Windows'), await ls(AW, 'C:secret')];
  const fBad = await api('GET', `/api/agents/${AW}/work/file?${Q}&path=${enc('../agent.json')}`), fNone = await api('GET', `/api/agents/${AW}/work/file?${Q}&path=없는.txt`);
  const jb = junction ? [await ls(AW, '바로가기'), await api('GET', `/api/agents/${AW}/work/file?${Q}&path=${enc('바로가기/secret.txt')}`), await ops(AW, { op: 'copy', from: [{ path: '바로가기/secret.txt' }], to: '' }), await ops(AW, { op: 'copy', from: [{ path: 'b.txt' }], to: '바로가기' })] : [];
  log(`W3 밖 경로 400 BAD_PATH (정션 ${junction ? '있음' : '못 만듦'}) · 없는 것 404`, [...bad, fBad, ...jb].every((x) => x.status === 400 && x.body.error === 'BAD_PATH') && fNone.status === 404 && fs.readdirSync(SECRET).join() === 'secret.txt',
    JSON.stringify([...bad, fBad, ...jb].map((x) => `${x.status} ${x.body.error}`)) + ` 없음 ${fNone.status}`);

  // W4 ops
  const m1 = await ops(AW, { op: 'mkdir', to: '' }), m2 = await ops(AW, { op: 'mkdir', to: '' }), m3 = await ops(AW, { op: 'mkdir', to: '폴더', name: '보고' });
  const c1 = await ops(AW, { op: 'copy', from: [{ path: 'b.txt' }], to: '' }), c2 = await ops(AW, { op: 'copy', from: [{ path: 'b.txt' }, { path: '폴더' }], to: '' });
  const cSelf = await ops(AW, { op: 'copy', from: [{ path: '폴더' }], to: '폴더/속' });
  const mv = await ops(AW, { op: 'move', from: [{ path: 'b 복사본.txt' }], to: '폴더' }), mvSame = await ops(AW, { op: 'move', from: [{ path: 'A.md' }], to: '' });
  const rn = await ops(AW, { op: 'rename', from: [{ path: 'b 복사본 2.txt' }], name: 'd.txt' }), rnTaken = await ops(AW, { op: 'rename', from: [{ path: 'd.txt' }], name: 'A.md' });
  const rnBad = await ops(AW, { op: 'rename', from: [{ path: 'd.txt' }], name: 'con' }), rnRoot = await ops(AW, { op: 'rename', from: [{ path: '' }], name: 'x' }), badOp = await ops(AW, { op: 'delete', from: [{ path: 'd.txt' }] });
  const ex = (p) => fs.existsSync(path.join(WORK, p));
  log('W4 ops: mkdir·복사본 이름·move·rename·자기 안으로 400', m1.body.items?.[0]?.name === '새 폴더' && m2.body.items?.[0]?.name === '새 폴더 복사본' && m3.body.items?.[0]?.path === '폴더/보고'
    && c1.body.items?.[0]?.name === 'b 복사본.txt' && c2.body.items?.map((x) => x.name).join() === 'b 복사본 2.txt,폴더 복사본' && ex('폴더 복사본/속') && ex('폴더 복사본/c.txt')
    && cSelf.status === 400 && cSelf.body.error === 'BAD_PATH' && mv.body.items?.[0]?.path === '폴더/b 복사본.txt' && !ex('b 복사본.txt') && ex('폴더/b 복사본.txt') && mvSame.body.items?.[0]?.path === 'A.md'
    && rn.body.items?.[0]?.path === 'd.txt' && ex('d.txt') && rnTaken.status === 409 && rnTaken.body.error === 'NAME_TAKEN' && rnBad.status === 400 && rnBad.body.error === 'INVALID_NAME' && rnRoot.status === 400 && badOp.status === 400,
    JSON.stringify({ m1: m1.body, m2: m2.body, c1: c1.body, c2: c2.body, cSelf: cSelf.status, mv: mv.body, rn: rn.body, rnTaken: rnTaken.status, rnBad: rnBad.status, rnRoot: rnRoot.status, badOp: badOp.status }));

  // W5 내 PC 경로 복사 (사람만)
  const l1 = await ops(AW, { op: 'copy', from: [{ local: path.join(PC, '보고서.txt') }, { local: path.join(PC, '묶음') }], to: '폴더' });
  const lNoUi = await ops(AW, { op: 'copy', from: [{ local: path.join(PC, '보고서.txt') }], to: '' }, { origin: BASE }), lNoOrigin = await ops(AW, { op: 'copy', from: [{ local: path.join(PC, '보고서.txt') }], to: '' }, {});
  const lAi = await ops(AW, { op: 'copy', from: [{ local: path.join(PC, '보고서.txt') }], to: '' }, { ...H, 'x-agent-id': AW }), lMove = await ops(AW, { op: 'move', from: [{ local: path.join(PC, '보고서.txt') }], to: '' });
  const lRel = await ops(AW, { op: 'copy', from: [{ local: '상대/경로.txt' }], to: '' });
  log('W5 내 PC 경로 복사: 사람만 · move 400', l1.status === 200 && l1.body.items?.map((x) => x.path).join() === '폴더/보고서.txt,폴더/묶음' && fs.readFileSync(path.join(WORK, '폴더', '묶음', '안.txt'), 'utf8') === '안' && fs.existsSync(path.join(PC, '보고서.txt'))
    && [lNoUi, lNoOrigin, lAi].every((x) => x.status === 403) && lMove.status === 400 && lMove.body.error === 'BAD_FROM' && lRel.status === 400 && !ex('보고서.txt'),
    JSON.stringify({ l1: l1.body, noUi: lNoUi.status, noOrigin: lNoOrigin.status, ai: lAi.status, move: lMove.status, rel: lRel.status }));

  // W6 resolve (바탕화면 메인)
  const rs = (p, h) => fetch(`${BASE}/api/agents/${AW}/work/resolve?path=${enc(p)}`, { headers: h }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));
  const v1 = await rs('폴더/c.txt', T), v0 = await rs('', T), vCookie = await rs('폴더/c.txt', { cookie: `acora_t=${TOKEN}` }), vAi = await rs('폴더/c.txt', { ...T, 'x-agent-id': AW });
  const vNone = await rs('없는.txt', T), vOut = await rs('../agent.json', T);
  log('W6 resolve: 메인 출입증만 · 절대 경로 · 404·400', v1.status === 200 && v1.body.abs === fs.realpathSync(path.join(WORK, '폴더', 'c.txt')) && v0.body.abs === fs.realpathSync(WORK) && vCookie.status === 403 && vAi.status === 403
    && vNone.status === 404 && vOut.status === 400, JSON.stringify({ v1, v0: v0.status, vCookie: vCookie.status, vAi: vAi.status, vNone: vNone.status, vOut: vOut.status }));

  // W7 작업 폴더 바꾸기
  const pf = (folder, h = H) => api('PATCH', `/api/agents/${AW}`, { as: ME, folder }, h);
  const sysR = [await pf(SYS), await pf(DIR), await pf(os.homedir()), await pf(path.parse(SYS).root)];
  const noneR = await pf(path.join(OUT, '없음')), relR = await pf('상대\\폴더'), noHuman = await pf(MINE, {});
  const okR = await pf(MINE), r7 = await ls(AW), back = await pf(''), r7b = await ls(AW);
  log('W7 폴더 바꾸기: 시스템·데이터·사용자·드라이브 400 SYSTEM_FOLDER · 없음·상대 400 · 사람만 · 바꾸면 그 폴더 · 기본으로', sysR.every((x) => x.status === 400 && x.body.error === 'SYSTEM_FOLDER' && !!x.body.reason)
    && noneR.status === 400 && noneR.body.error === 'FOLDER_NOT_FOUND' && relR.status === 400 && relR.body.error === 'INVALID_PATH' && noHuman.status === 403
    && okR.status === 200 && okR.body.agent.folder === path.resolve(MINE) && r7.body.root.custom === true && r7.body.root.abs === path.resolve(MINE) && r7.body.root.name === '내 폴더' && names(r7) === '지정.txt'
    && back.status === 200 && back.body.agent.folder === '' && r7b.body.root.abs === WORK && r7b.body.root.custom === false,
    JSON.stringify({ sys: sysR.map((x) => `${x.status} ${x.body.error}`), none: noneR.body.error, rel: relR.body.error, noHuman: noHuman.status, ok: okR.status, r7: r7.body.root, back: back.status, r7b: r7b.body.root }));

  // W8 폴더 없음
  const r8 = await ls(AM), r8s = await ls(AS), f8 = await api('GET', `/api/agents/${AM}/work/file?${Q}&path=a.txt`), o8 = await ops(AM, { op: 'mkdir', to: '' });
  const cA = (await api('POST', '/api/convs', { as: ME, projectId: AM })).body.conv, cB = (await api('POST', '/api/convs', { as: ME, projectId: AM, surface: 'bots' })).body.conv, cS = (await api('POST', '/api/convs', { as: ME, projectId: AS })).body.conv;
  await api('POST', `/api/convs/${cA.id}/messages`, { as: ME, text: '안녕' }); await api('POST', `/api/convs/${cB.id}/messages`, { as: ME, text: '안녕', surface: 'bots' }); await api('POST', `/api/convs/${cS.id}/messages`, { as: ME, text: '안녕' });
  const [mA, mB, mS] = [await failedMsg(cA.id), await failedMsg(cB.id), await failedMsg(cS.id)];
  const pr = (await api('POST', '/api/proposals/_test', { as: ME, convId: cA.id, kind: 'automation_create', args: { title: '없는 폴더 아침', agentId: AM, plan }, title: '만들기', lines: [] })).body;
  await api('POST', `/api/proposals/${pr.id}/apply`, { as: ME }, H);
  const U = ((await api('GET', `/api/automations?${Q}`)).body.automations || []).find((x) => x.title === '없는 폴더 아침');
  const run8 = U ? await api('POST', `/api/automations/${U.id}/run`, { as: ME }, H) : { status: 0 };
  const mU = U && await failedMsg(U.convId);
  const U2 = await poll(async () => ((await api('GET', `/api/automations?${Q}`)).body.automations || []).find((x) => x.id === U?.id && x.runs?.[0]?.status === 'stopped'));
  const isMiss = (m) => m?.text === '작업 폴더를 찾을 수 없어요' && m.failed === true;
  log('W8 폴더 없음: missing·409 · Agent·Bots·Automation 같은 한 줄 오류 · 예전 시스템 폴더 값도', r8.status === 200 && r8.body.root.missing === true && r8.body.items.length === 0 && r8.body.root.custom === true && r8s.body.root?.missing === true
    && f8.status === 409 && f8.body.error === 'WORK_FOLDER_MISSING' && o8.status === 409 && isMiss(mA) && isMiss(mB) && isMiss(mS) && run8.status === 200 && isMiss(mU) && !!U2 && !fs.existsSync(path.join(OUT, '사라진 폴더')),
    JSON.stringify({ r8: r8.body, r8s: r8s.body.root, f8: f8.status, o8: o8.status, mA, mB, mS, run8: run8.status, mU, U2: U2?.runs?.[0] }));

  // W9 일하는 중 = 409
  const cW = (await api('POST', '/api/convs', { as: ME, projectId: AW })).body.conv;
  await api('POST', `/api/convs/${cW.id}/messages`, { as: ME, text: 'SLOW:2500 오래 걸리는 일' });
  await poll(async () => (await api('GET', `/api/projects/${AW}?${Q}`)).body.convs?.find((c) => c.id === cW.id)?.working);
  const busy = await pf(MINE), sameBusy = await pf('');
  await poll(async () => (await msgs(cW.id)).some((m) => m.authorType === 'agent' && /가짜 답/.test(m.text)), 15000);
  await poll(async () => !(await api('GET', `/api/projects/${AW}?${Q}`)).body.convs?.find((c) => c.id === cW.id)?.working);
  const after = await pf(MINE);
  log('W9 일하는 중 폴더 바꾸기 409 AGENT_BUSY · 같은 값은 통과 · 끝나면 됨', busy.status === 409 && busy.body.error === 'AGENT_BUSY' && busy.body.reason === '일하는 중에는 작업 폴더를 바꿀 수 없어요.' && sameBusy.status === 200 && after.status === 200 && after.body.agent.folder === path.resolve(MINE),
    JSON.stringify({ busy: busy.body, same: sameBusy.status, after: after.status }));

  // W10 이상한 요청 하나로 서버가 꺼지지 않음 (점검 G1): ?k= 글자 64개·바이트 128 · 잘못된 Host · 그 뒤에도 답함
  const { default: http } = await import('node:http');
  const rawGet = (p, host) => new Promise((res) => { const rq = http.request({ host: '127.0.0.1', port: PORT, path: p, headers: { Host: host } }, (r) => { r.resume(); r.on('end', () => res(r.statusCode)); }); rq.on('error', () => res(0)); rq.end(); });
  const kBad = await rawGet(`/api/dashboards/a/raw?k=${encodeURIComponent('é'.repeat(64))}`, `127.0.0.1:${PORT}`), hBad = await rawGet('/', '[');
  const alive = await api('GET', `/api/projects/${AW}?${Q}`);
  log('W10 이상한 k·Host = 거절, 서버 살아 있음', kBad === 401 && hBad >= 400 && alive.status === 200, JSON.stringify({ kBad, hBad, alive: alive.status }));
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  osx.killTree(srv, { wait: true });
  if (junction) try { fs.unlinkSync(junction); } catch { try { fs.rmdirSync(junction); } catch {} } // 정션은 링크만 지움 (대상 폴더를 따라 들어가지 않게, 다른 정리보다 먼저)
  try { if (!junction || !fs.existsSync(junction)) fs.rmSync(OUT, { recursive: true, force: true }); } catch {}
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
