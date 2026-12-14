// 아티팩트 파일 직접 고치기·감시 시험 (v9 S6·S5·S7, claude 안 씀): 서버 4315 + 임시 폴더
// W1 파일을 밖에서 고침 → 곧 DASHBOARD_UPDATED saved · 기록 by 'file' · W2 저장(artifact_save 길) 한 번 = 알림 한 번 (감시가 또 보내지 않음)
// W3 같은 내용 다시 씀 = 알림 없음 · W4 이름 바꿔 폴더 옮김 → 새 경로에서 고쳐도 같은 id · W5 /conv 길 없음(404)
// W6 앱 도구: artifact_read 첫 줄 = 판·파일 경로
// W7 (12-07) 덮어쓰기 = 판(base) 필수: 없음 400 BASE_REQUIRED · 다름 409 ARTIFACT_CHANGED(지금 판) · 파일을 밖에서 바꾼 직후 옛 판 = 거절 (감시가 늦어도) · 맞으면 저장 · 새로 만들기는 판 없음 · artifact_save convId = 사람이 여는 대화일 때만 (Automation 실행 대화·Bots = 없음)
// v19 B2 폴더 실시간 반영 (HOME 감시 하나): W8 기본 비서 저장 = agent 없는 아티팩트 (HOME\artifacts) · 전체 목록 · 데이터 칸 · W9 손으로 폴더 복사 → 1초 안에 목록 (새 id) · 지우면 사라짐
// W10 Automation json을 손으로 넣음 = 꺼진 Automation · 손으로 고침 = 반영 · 지움 = 기록은 남고 workflow 없음 · W11 앱 자신의 쓰기는 ARTIFACTS_UPDATED 없음 · W12 감시가 죽으면 다시 걺 (서버 없이)
// 사용: node tests/artifact_watch_api.mjs
import { spawn } from 'node:child_process';
import osx from '../shared/os.cjs';
import { seedStore, artifactDirOf } from './seed.mjs';
import { createAppTools } from '../server/agents/apptools.mjs';
import { artRev } from '../server/agents/projects.mjs';
import { watchHome } from '../server/artwatch.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-artwatch-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
await seedStore(DIR, { version: 1, people: [{ handle: '@나', name: '나' }] });
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${ok ? '' : detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: path.join(DIR, 'home'), LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0', CLAUDE_BIN: path.join(DIR, 'no-claude'), WORKFLOW_AGENT_MOCK: '1' };
let srvLog = '';
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
srv.stderr.on('data', (d) => { srvLog += d; });
const api = async (method, p, body) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', origin: BASE }, body: body && JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { raw: t }; } return { status: r.status, body: j }; };
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`;
const events = [];
const ctl = new AbortController();
const listen = () => fetch(`${BASE}/api/events?originId=wt&${Q}`, { signal: ctl.signal }).then(async (r) => {
  const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
  for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value);
    let i; while ((i = buf.indexOf('\n\n')) >= 0) { const f = buf.slice(0, i); buf = buf.slice(i + 2); if (f.startsWith('data: ')) events.push(JSON.parse(f.slice(6))); } }
}).catch(() => {});
const savedOf = (id) => events.filter((e) => e.type === 'DASHBOARD_UPDATED' && e.dashboardId === id && e.saved).length;
const meta = async (id) => (await api('GET', `/api/dashboards/${id}?${Q}&meta=1`)).body.dashboard;

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }
  listen(); await sleep(400);
  const ag = (await api('POST', '/api/agents', { as: ME, name: '감시시험', role: '시험', visibility: 'public' })).body.agent;
  const hd = (await api('POST', `/api/projects/${ag.id}/dashboards`, { as: ME, kind: 'html', title: '월별 매출', html: '<h1>하나</h1>' })).body.dashboard;
  await sleep(1200);
  const n0 = savedOf(hd.id); // 만들 때 저장 1번 (감시가 더하지 않음)
  const file = () => path.join(artifactDirOf(DIR, hd.id), 'index.html');

  // W1 밖에서 고침
  fs.writeFileSync(file(), '<h1>둘 (파일에서 고침)</h1>');
  let n1 = n0; for (let t = 0; t < 30 && n1 === n0; t++) { await sleep(100); n1 = savedOf(hd.id); }
  const m1 = await meta(hd.id), raw1 = await (await fetch(`${BASE}/api/dashboards/${hd.id}/raw?${Q}`)).text();
  log('W1 파일 고침 → 3초 안 알림 · by file · 원본 = 파일', n0 === 1 && n1 === 2 && m1?.versions?.[0]?.by === 'file' && raw1.includes('파일에서 고침'), `n0 ${n0} n1 ${n1} by ${m1?.versions?.[0]?.by}`);

  // W2 저장 길 한 번 = 알림 한 번
  const sv = await api('POST', `/api/projects/${ag.id}/dashboards`, { as: ME, kind: 'html', id: hd.id, base: artRev(fs.readFileSync(file(), 'utf8')), html: '<h1>셋 (저장)</h1>' });
  await sleep(1500);
  log('W2 저장 한 번 = 알림 한 번', sv.status === 201 && savedOf(hd.id) === 3, `${sv.status} ${savedOf(hd.id)}`);

  // W3 같은 내용 다시 씀 = 알림 없음
  fs.writeFileSync(file(), '<h1>셋 (저장)</h1>');
  await sleep(1500);
  log('W3 같은 내용 = 알림 없음', savedOf(hd.id) === 3, `${savedOf(hd.id)}`);

  // W4 이름 바꿈 → 폴더 옮김 → 새 경로에서 고쳐도 같은 id
  const before = file();
  await api('PATCH', `/api/dashboards/${hd.id}`, { as: ME, title: '주간 매출' });
  await sleep(1500);
  const after = file(), n4 = savedOf(hd.id);
  fs.writeFileSync(after, '<h1>넷 (옮긴 뒤)</h1>');
  let n5 = n4; for (let t = 0; t < 30 && n5 === n4; t++) { await sleep(100); n5 = savedOf(hd.id); }
  log('W4 이름 바꿈(폴더 옮김) = 알림 없음 · 새 경로 고침 = 같은 id', before !== after && n4 === 3 && n5 === 4, `${path.basename(path.dirname(before))} → ${path.basename(path.dirname(after))} ${n4} ${n5}`);

  // W5 /conv 길 없음
  const cv = await api('POST', `/api/dashboards/${hd.id}/conv`, { as: ME });
  log('W5 아티팩트 전용 대화 길 없음', cv.status === 404, `${cv.status}`);

  // W7 판 확인
  const save = (o) => api('POST', `/api/projects/${ag.id}/dashboards`, { as: ME, kind: 'html', id: hd.id, ...o });
  const r0 = artRev(fs.readFileSync(file(), 'utf8'));
  const noBase = await save({ html: '<h1>판 없음</h1>' }), wrong = await save({ base: 'ffffffffffff', html: '<h1>틀린 판</h1>' });
  fs.writeFileSync(file(), '<h1>밖에서 바꿈</h1>'); // 감시가 기록을 갱신하기 전에 바로 옛 판으로 저장
  const stale = await save({ base: r0, html: '<h1>옛 판으로 덮기</h1>' });
  const r1 = artRev('<h1>밖에서 바꿈</h1>'), okSave = await save({ base: r1, html: '<h1>맞는 판</h1>' });
  const newOne = await api('POST', `/api/projects/${ag.id}/dashboards`, { as: ME, kind: 'html', title: '새것', html: '<h1>새</h1>' });
  log('W7 덮어쓰기 = 판 필수 · 다르면 409(지금 판) · 감시 전에도 거절 · 맞으면 저장 · 새로 만들기는 판 없음',
    noBase.status === 400 && noBase.body.error === 'BASE_REQUIRED' && wrong.status === 409 && wrong.body.error === 'ARTIFACT_CHANGED' && wrong.body.reason === r0
    && stale.status === 409 && stale.body.reason === r1 && okSave.status === 201 && fs.readFileSync(file(), 'utf8') === '<h1>맞는 판</h1>' && newOne.status === 201,
    JSON.stringify({ noBase: [noBase.status, noBase.body.error], wrong: [wrong.status, wrong.body.reason, r0], stale: [stale.status, stale.body.reason, r1], ok: okSave.status, nw: newOne.status }));

  // ---------- v19 B2 ----------
  const HOME = path.join(DIR, 'home'), allArts = async () => (await api('GET', `/api/dashboards?${Q}`)).body.dashboards || [], autos = async () => (await api('GET', `/api/automations?${Q}`)).body.automations || [];
  const typeN = (t) => events.filter((e) => e.type === t).length;
  const within = async (ms, fn) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return Date.now() - t0; if (Date.now() - t0 > ms) return -1; await sleep(50); } };
  // W8 기본 비서 저장 (agent 없음) = HOME\artifacts\<제목> · 전체 목록에 agent 것과 함께 · 보기·데이터 칸·덮어쓰기 같은 길
  const up0 = typeN('ARTIFACTS_UPDATED');
  const hs = await api('POST', '/api/dashboards', { as: ME, kind: 'html', title: '비서 메모', html: '<h1>비서</h1>' }), hid = hs.body.dashboard?.id;
  const hdir = path.join(HOME, 'artifacts', '비서 메모'), all8 = await allArts(), one8 = all8.find((x) => x.id === hid);
  const raw8 = await (await fetch(`${BASE}/api/dashboards/${hid}/raw?${Q}`)).text(), dw8 = await api('POST', `/api/dashboards/${hid}/data`, { as: ME, op: 'add', row: { t: '하나' } }), dr8 = await api('GET', `/api/dashboards/${hid}/data?${Q}`);
  const ow8 = await api('POST', '/api/dashboards', { as: ME, kind: 'html', id: hid, base: artRev('<h1>비서</h1>'), html: '<h1>비서 둘</h1>' });
  log('W8 기본 비서 저장 = agent 없는 아티팩트', hs.status === 201 && fs.existsSync(path.join(hdir, 'meta.json')) && fs.readFileSync(path.join(hdir, 'index.html'), 'utf8') === '<h1>비서 둘</h1>' && one8?.projectId === null && all8.some((x) => x.projectId === ag.id)
    && raw8.includes('비서') && dw8.status === 200 && dr8.body.rows?.length === 1 && ow8.status === 201 && (await meta(hid))?.owner === ME, `${hs.status} ${one8?.projectId} 데이터 ${dw8.status} 덮기 ${ow8.status}`);
  // W9 손으로 폴더 복사 → 1초 안에 목록 (사본 = 새 id, 제목 = 폴더 이름) · index.html만 있는 폴더도 · 지우면 사라짐
  await sleep(800);
  const n9 = (await allArts()).length, cp = path.join(HOME, 'artifacts', '손으로 복사'), src9 = path.join(artifactDirOf(DIR, hd.id));
  fs.mkdirSync(cp); for (const n of fs.readdirSync(src9)) fs.copyFileSync(path.join(src9, n), path.join(cp, n));
  const t9 = await within(1000, async () => (await allArts()).some((x) => x.title === '손으로 복사'));
  const c9 = (await allArts()).find((x) => x.title === '손으로 복사'), bare = path.join(agentDirOf9(), 'artifacts', '맨 폴더');
  fs.mkdirSync(bare); fs.writeFileSync(path.join(bare, 'index.html'), '<h1>맨</h1>');
  const t9b = await within(1000, async () => (await allArts()).some((x) => x.title === '맨 폴더' && x.projectId === ag.id && x.latest === 1));
  const raw9 = c9 ? await (await fetch(`${BASE}/api/dashboards/${c9.id}/raw?${Q}`)).text() : '', up9 = typeN('ARTIFACTS_UPDATED');
  fs.rmSync(cp, { recursive: true, force: true });
  const t9c = await within(1000, async () => !(await allArts()).some((x) => x.title === '손으로 복사'));
  const gone9 = c9 ? (await api('GET', `/api/dashboards/${c9.id}?${Q}&meta=1`)).status : 0;
  log('W9 손으로 폴더 복사 → 1초 안에 목록 · 지우면 사라짐', t9 >= 0 && !!c9 && c9.id !== hd.id && c9.projectId === null && raw9.includes('맞는 판') && t9b >= 0 && t9c >= 0 && gone9 === 404 && (await allArts()).length === n9 + 1
    && JSON.parse(fs.readFileSync(path.join(bare, 'meta.json'), 'utf8')).title === '맨 폴더' && up9 > up0 && (await meta(hd.id))?.title === '주간 매출', `복사 ${t9}ms 맨 폴더 ${t9b}ms 지움 ${t9c}ms ${gone9} 알림 ${up9 - up0}`);
  // W10 Automation 파일: 손으로 넣음 = 꺼진 Automation (전용 대화 생김) · 손으로 고침(제목·언제) = 반영 · 켜짐은 기록 쪽이라 그대로 · 지움 = 기록은 남고 workflow 없음
  const wdir = path.join(HOME, 'automations'), wf10 = path.join(wdir, '손 자동화.json'); fs.mkdirSync(wdir, { recursive: true });
  const plan10 = (at) => ({ nodes: [{ id: 'st', kind: 'start', when: { rules: [{ every: 'day', at }] } }, { id: 'a', kind: 'step', items: [{ type: 'query', text: '뉴스' }] }], edges: [{ from: ['st', 'out'], to: ['a', 'in'] }] });
  const au0 = typeN('AUTOMATIONS_UPDATED');
  fs.writeFileSync(wf10, JSON.stringify({ id: 'AUTO-hand', title: '손 자동화', plan: plan10('09:00') }));
  const t10 = await within(1500, async () => (await autos()).some((x) => x.id === 'AUTO-hand' && x.convId));
  const a10 = (await autos()).find((x) => x.id === 'AUTO-hand');
  const on10 = await api('PUT', '/api/automations/AUTO-hand', { as: ME, enabled: true });
  await sleep(600);
  fs.writeFileSync(wf10, JSON.stringify({ id: 'AUTO-hand', title: '손 자동화 고침', plan: plan10('18:30') }));
  const t10b = await within(1500, async () => (await autos()).some((x) => x.id === 'AUTO-hand' && x.title === '손 자동화 고침' && x.when?.rules?.[0]?.at === '18:30'));
  const b10 = (await autos()).find((x) => x.id === 'AUTO-hand'), files10 = fs.readdirSync(wdir).join();
  await sleep(600);
  fs.rmSync(path.join(wdir, '손 자동화 고침.json'), { force: true }); fs.rmSync(wf10, { force: true });
  const t10c = await within(1500, async () => (await autos()).some((x) => x.id === 'AUTO-hand' && x.plan === null));
  log('W10 Automation 파일 손으로 넣음·고침·지움', t10 >= 0 && a10?.enabled === false && a10.title === '손 자동화' && a10.agentId === null && on10.status === 200 && t10b >= 0 && b10?.enabled === true && !!b10.nextAt
    && new Date(b10.nextAt).getHours() === 18 && files10 === '손 자동화 고침.json' && t10c >= 0 && typeN('AUTOMATIONS_UPDATED') > au0, `넣음 ${t10}ms 고침 ${t10b}ms (${files10} · 다음 ${b10?.nextAt}) 지움 ${t10c}ms`);
  // W11 앱 자신의 쓰기(저장·이름 바꾸기·지우기)는 폴더 다시 읽기 알림(ARTIFACTS_UPDATED)을 내지 않음
  await sleep(800); const up11 = typeN('ARTIFACTS_UPDATED');
  const s11 = await api('POST', `/api/projects/${ag.id}/dashboards`, { as: ME, kind: 'html', title: '앱이 씀', html: '<h1>앱</h1>' });
  await api('PATCH', `/api/dashboards/${s11.body.dashboard.id}`, { as: ME, title: '앱이 바꿈' }); await sleep(600);
  await api('DELETE', `/api/dashboards/${s11.body.dashboard.id}?${Q}`); await api('DELETE', `/api/dashboards/${hid}?${Q}`); await sleep(1200);
  log('W11 앱 자신의 쓰기 = 폴더 알림 없음', s11.status === 201 && typeN('ARTIFACTS_UPDATED') === up11 && !fs.existsSync(hdir) && !(await allArts()).some((x) => x.id === hid), `${typeN('ARTIFACTS_UPDATED') - up11}`);
} catch (e) { log('예외', false, e.stack); }
finally { ctl.abort(); osx.killTree(srv, { wait: true }); }
function agentDirOf9() { const root = path.join(DIR, 'home', 'agents'); return path.join(root, fs.readdirSync(root)[0]); }

// W12 감시가 죽으면 다시 걺 (서버 없이, 가짜 감시): 오류 → 다시 걸기 → 걸 때마다 전체 다시 읽기(onAttach) · 다시 건 감시의 알림이 그대로 옴 · 모르는 agent 폴더·다른 파일은 무시
{
  const made = [], got = { arts: [], autos: [], files: [], attach: 0 }, wdir12 = path.join(DIR, 'w12');
  const fake = (_root, _o, hit) => { const h = {}; const w = { on: (ev, fn) => { h[ev] = fn; }, close: () => { w.closed = true; }, hit, fail: (e) => h.error(e) }; made.push(w); return w; };
  const wt = watchHome({ root: wdir12, watch: fake, wait: 30, retry: 40, log: () => {}, groupAt: (n) => (n === null ? { id: null, wf: 'automations' } : n === '가' ? { id: 'AG-1', wf: 'workflows' } : null),
    onArts: (g) => { got.arts.push(g.join()); }, onFile: (a, n) => { got.files.push(`${a}/${n}`); }, onAutos: (g) => { got.autos.push(g.join()); }, onAttach: () => { got.attach++; } });
  await sleep(20); made[0].fail(new Error('EPERM'));
  await sleep(120);
  const w = made[1]; // 다시 건 감시
  for (const f of ['agents\\가\\artifacts\\표', 'agents/가/artifacts/표/index.html', 'agents/가/artifacts/표/data.json', 'agents/모름/artifacts/x', 'agents/가/files/a.txt', 'artifacts/홈', 'agents/가/workflows/x.json', 'agents/가/automations/y.json', 'automations/z.json', 'automations/z.json.1.2.tmp']) w?.hit('change', f);
  await sleep(120); wt.close();
  log('W12 감시 다시 걸기', made.length === 2 && made[0].closed === true && got.attach === 2 && got.arts.join('|') === 'AG-1,' && got.files.join() === '가/표' && got.autos.join('|') === 'AG-1,', JSON.stringify({ n: made.length, ...got }));
}

// W6 앱 도구 (서버 없이): 경로 줄 · 만든 대화 = 사람이 여는 대화만
{
  const convs = [{ id: 'CV-a', projectId: 'AG-x' }, { id: 'CV-w', projectId: 'AG-x', workflowId: 'AU-1' }, { id: 'CV-b', projectId: 'AG-x', surface: 'bots' }, { id: 'CV-u', projectId: 'AG-x', surface: 'automation' }];
  const got = [];
  const projects = { dashRead: async () => ({ id: 'DB-1', title: '표', html: '<h1>x</h1>', rev: 'abc123def456', file: 'C:\\A\\agents\\x\\artifacts\\표\\index.html' }),
    dashSave: async (_id, _a, o) => { got.push(o.convId); return { id: 'DB-1' }; } };
  const tools = createAppTools({ loadDomainStore: async () => ({ people: [], agents: [], convs }), port: () => PORT, projects });
  const ag = { id: 'AG-x', name: 'x', owner: ME };
  const call = async (convId, name, args) => (await tools(ag, { convId })({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result;
  const rd = await call('CV-a', 'artifact_read', { id: 'DB-1' });
  for (const c of ['CV-a', 'CV-w', 'CV-b', 'CV-u', 'CV-없음']) await call(c, 'artifact_save', { title: 't', html: '<!DOCTYPE html><p>x</p>' });
  log('W6 읽기 첫 줄 경로 · 만든 대화 = 사람이 여는 대화만', rd.content[0].text.split('\n')[0] === '[DB-1] 표 · 판 abc123def456 · 파일 C:\\A\\agents\\x\\artifacts\\표\\index.html' && JSON.stringify(got) === JSON.stringify(['CV-a', null, null, null, null]), `${rd.content[0].text.split('\n')[0]} ${JSON.stringify(got)}`);
}

const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} 통과`);
if (pass !== results.length && srvLog) console.log(srvLog.slice(-1500));
process.exit(pass === results.length ? 0 : 1);
