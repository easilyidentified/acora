// 지우기 시험 (12-02 B3a·E1·B3b, docs/specs/next-build-v3.md 1절). 진짜 claude 없음: 가짜 claude(tests/fake-claude.mjs)
// X1 대화 지우기 = 주인·사람만 (AI 머리·남·없는 것 거절)
// X2 지운 뒤 그 대화 id가 데이터 폴더 어디에도 없음 (글·첨부·사진·승인·제안·엔진 세션 표·run 인자 파일) · 도는 승인 대기 중이어도 · 아티팩트는 남고 convId만 빠짐 · 다른 대화 그대로
// X1r (v19 U8) 대화 이름 바꾸기 = PATCH /api/convs/:id {title}: 주인·사람만 · 60자 · 자동 제목이 안 덮음
// X3 Automation 전용 대화 = 409 CONV_OWNED · 할당도 409
// X4 Automation 지우기(E1) = 전용 대화도 지움 (만든 대화의 기록 글 말고는 id 어디에도 없음) · workflow 파일도 없음
// X5 할당 (항목 메뉴·대화 머리 같은 API): 할당 없음 → agent → 다른 agent → 할당 없음 · 남의 agent 403
// X6 agent 지우기(B3b): 개수(GET …/cascade) = 지우는 것 · 백업 안 함 (12-14 매일·지우기 전 백업 없앰) · 대화·Automation(전용 대화)·아티팩트 · agent 폴더 = home\.deleted · 그 밖 어디에도 id 없음
// 사용: node tests/run.mjs conv_delete_api   (PORT·TEST_DIR는 run.mjs가 줌)
import { spawn } from 'node:child_process';
import osx from '../shared/os.cjs';
import { seedStore, homeOf, fakeEngineEnv } from './seed.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ENG = (process.env.ENGINES || 'claude').split(',').map((x) => x.trim())[0]; // 대화 엔진 = 설치된 첫 엔진 (ENGINES 세 상태 모두)
const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-conv-delete-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
const BACKUPS = path.join(DIR, 'backups'), HOME = homeOf(DIR);

// 깔아 둘 것: agent 하나 · 지울 대화(글·처리된 승인·제안·그 대화가 만든 아티팩트) · 남길 대화
const ME = '@나', t0 = '2026-12-01T00:00:00.000Z', AG = 'AG-del-1', CA = 'CONV-del-a', CK = 'CONV-keep-1';
await seedStore(DIR, {
  people: [{ handle: ME, name: '나' }, { handle: '@동료', name: '동료' }],
  agents: [{ id: AG, name: '지움봇', owner: ME, role: '', folder: '', visibility: 'public', createdAt: t0 }],
  convs: [{ id: CA, title: '지울 대화', projectId: AG, owner: ME, engine: ENG, createdAt: t0, updatedAt: t0 }, { id: CK, title: '남길 대화', projectId: AG, owner: ME, engine: ENG, createdAt: t0, updatedAt: t0 }],
  messages: [{ id: 'MSG-a1', channelId: 'conv:' + CA, author: '나', authorType: 'human', text: '옛 글', createdAt: t0 }, { id: 'MSG-k1', channelId: 'conv:' + CK, author: '나', authorType: 'human', text: '남는 글', createdAt: t0 }],
  approvals: [{ id: 'APV-old', convId: CA, channelId: 'conv:' + CA, owner: ME, tool: 'Write', status: 'allowed', createdAt: t0, resolvedAt: t0 }],
  proposals: [{ id: 'PROP-old', owner: ME, agentId: AG, convId: CA, kind: 'agent_update', args: {}, title: '옛 제안', lines: [], status: 'rejected', createdAt: t0 }],
  dashboards: [{ id: 'DB-del-1', projectId: AG, title: '남는 아티팩트', kind: 'url', url: 'https://example.com', convId: CA, versions: [], views: 0, createdAt: t0, updatedAt: t0 }],
});
const UI_SECRET = 'ui-' + Math.random().toString(36).slice(2);
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, ms = 10000) => { for (let t = 0; t < ms; t += 150) { const v = await fn(); if (v) return v; await sleep(150); } return fn(); };
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: HOME, ACORA_BACKUP_DIR: BACKUPS, ACORA_UI_SECRET: UI_SECRET, ACORA_TEST_HOOKS: '1', LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0', ...fakeEngineEnv(ROOT) };
delete env.AGENT_PERMISSION_MODE; delete env.WORKFLOW_AGENT_MOCK;
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
let srvLog = ''; srv.stderr.on('data', (d) => { srvLog += d; });
const api = async (method, p, body, headers = {}) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
const Q = `as=${encodeURIComponent(ME)}`, H = { origin: BASE, 'x-acora-ui': UI_SECRET };
const msgs = async (id) => api('GET', `/api/convs/${id}/messages?${Q}`);
// 데이터 폴더 전체(파일 이름 + 내용)에서 글자 찾기. skip = 빼는 폴더 (백업 · 지운 agent 폴더 보관함)
function findIn(root, needles, skip = []) {
  const hits = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name); if (skip.some((s) => path.resolve(s) === path.resolve(p))) continue;
      for (const n of needles) if (e.name.includes(n)) hits.push(`${n} @name ${path.relative(root, p)}`);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) { const t = fs.readFileSync(p, 'latin1'); for (const n of needles) if (t.includes(n)) hits.push(`${n} @ ${path.relative(root, p)}`); }
    }
  };
  walk(root); return hits;
}
const plan = { nodes: [{ id: 'st', kind: 'start', when: { every: 'day', at: '08:00' } }, { id: 'a', kind: 'step', items: [{ type: 'query', text: '뉴스' }] }], edges: [{ from: ['st', 'out'], to: ['a', 'in'] }] };
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const makeAuto = async (convId, agentId, title) => {
  const pr = (await api('POST', '/api/proposals/_test', { as: ME, convId, kind: 'automation_create', args: { title, agentId, plan }, title: '만들기', lines: [] })).body;
  await api('POST', `/api/proposals/${pr.id}/apply`, { as: ME }, H);
  return ((await api('GET', `/api/automations?${Q}`)).body.automations || []).find((x) => x.title === title);
};

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }

  // 준비: 대화 A에 말 → 세션 표 · 첨부 사진 · 제안 · 도는 승인 대기 (TOOL:Write)
  await api('POST', `/api/convs/${CA}/messages`, { as: ME, text: '안녕' });
  await poll(async () => (await msgs(CA)).body.messages?.some((m) => /가짜 답/.test(m.text)));
  const up = await api('POST', `/api/convs/${CA}/files`, { as: ME, name: '사진.png', data: PNG }, H);
  await api('POST', '/api/proposals/_test', { as: ME, convId: CA, kind: 'agent_update', args: { role: 'x' }, title: '새 제안', lines: [] });
  await api('POST', `/api/convs/${CA}/messages`, { as: ME, text: 'TOOL:Write' });
  const pend = await poll(async () => (await msgs(CA)).body.approvals?.some((a) => a.status === 'pending'));
  const before = findIn(DIR, [CA], [BACKUPS]);
  const sessHas = fs.readFileSync(path.join(DIR, 'engines', ENG, 'sessions.json'), 'utf8').includes(CA);

  // X1 주인·사람만
  const x1a = await api('DELETE', `/api/convs/${CA}`, { as: ME }); // 사람 머리 없음
  const x1b = await api('DELETE', `/api/convs/${CA}`, { as: '@동료' }, H);
  const x1c = await api('DELETE', '/api/convs/CONV-none', { as: ME }, H);
  const x1d = await api('DELETE', `/api/convs/${CA}`, { as: ME }, { ...H, 'x-agent-id': AG });
  log('X1 주인·사람만', x1a.status === 403 && x1b.status === 403 && x1c.status === 404 && x1d.status === 403 && (await msgs(CA)).status === 200, `${x1a.status} ${x1b.status} ${x1c.status} ${x1d.status}`);
  {
  // X1r (v19 U8) 대화 이름 바꾸기 = 주인·사람만 · 1~60자 · 직접 붙인 이름은 첫 말의 자동 제목이 덮지 않음
  const rn = (id, body, h = H) => api('PATCH', `/api/convs/${id}`, body, h);
  const r1 = [await rn(CK, { as: ME, title: '새 이름' }, {}), await rn(CK, { as: '@동료', title: '새 이름' }), await rn(CK, { as: ME, title: '새 이름' }, { ...H, 'x-agent-id': AG }), await rn(CK, { as: ME, title: '   ' }), await rn('CONV-none', { as: ME, title: '새 이름' })].map((x) => x.status);
  const r2 = await rn(CK, { as: ME, title: '  ' + '가'.repeat(70) + '  ' });
  const nc = (await api('POST', '/api/convs', { as: ME }, H)).body.conv, r3 = await rn(nc.id, { as: ME, title: '내가 붙인 이름' });
  await api('POST', `/api/convs/${nc.id}/messages`, { as: ME, text: '첫 말은 제목이 되지 않음' }, H);
  for (let i = 0; i < 40 && !((await msgs(nc.id)).body.messages || []).some((m) => m.authorType === 'agent'); i++) await sleep(250);
  await sleep(600);
  const afterR = (await msgs(nc.id)).body.conv;
  log('X1r 대화 이름 바꾸기: 주인·사람만 · 빈 이름 400 · 60자 · 자동 제목이 안 덮음', r1.join() === '403,403,403,400,404' && r2.status === 200 && r2.body.conv?.title === '가'.repeat(60) && r3.status === 200 && afterR?.title === '내가 붙인 이름' && !('autoTitle' in afterR), `${r1.join()} ${r2.status} ${r2.body.conv?.title?.length} ${afterR?.title}`);
  await api('DELETE', `/api/convs/${nc.id}`, { as: ME }, H);
  }

  // X2 지움 → 어디에도 없음
  const x2 = await api('DELETE', `/api/convs/${CA}`, { as: ME }, H);
  await sleep(800); // 세션 끝·표 쓰기
  const after = findIn(DIR, [CA], [BACKUPS]);
  const db = (await api('GET', `/api/dashboards/DB-del-1?${Q}&meta=1`)).body.dashboard;
  const keep = await msgs(CK), list = ((await api('GET', `/api/convs?${Q}`)).body.convs || []).map((c) => c.id);
  log('X2 지운 대화 id가 어디에도 없음 · 아티팩트 남음(convId 없음) · 다른 대화 그대로', up.status === 200 && !!pend && sessHas && before.length > 3 && x2.status === 200 && !after.length
    && (await msgs(CA)).status === 404 && db?.title === '남는 아티팩트' && !db.convId && keep.status === 200 && keep.body.messages.some((m) => m.id === 'MSG-k1') && list.includes(CK) && !list.includes(CA),
    `${x2.status} 전 ${before.length}곳 · 뒤 ${JSON.stringify(after)} · db ${JSON.stringify(db?.convId)}`);

  // X3 Automation 전용 대화 = 409 (지우기·할당)
  const U = await makeAuto(CK, AG, '아침 뉴스');
  const x3 = await api('DELETE', `/api/convs/${U.convId}`, { as: ME }, H), x3b = await api('POST', `/api/convs/${U.convId}/assign`, { as: ME, agentId: null });
  log('X3 Automation 전용 대화 = 409', x3.status === 409 && x3.body.error === 'CONV_OWNED' && x3b.status === 409 && (await msgs(U.convId)).status === 200, `${x3.status} ${x3.body.error} ${x3b.status}`);

  // X4 Automation 지우기 = 전용 대화도
  await api('POST', `/api/automations/${U.id}/run`, { as: ME }, H); // 도는 중에 지워도
  const wfBefore = findIn(HOME, [U.id]).length;
  const x4 = await api('DELETE', `/api/automations/${U.id}`, { as: ME }, H);
  await sleep(800);
  // 남는 곳 = 만든 대화(CK)의 기록뿐: 그 대화의 글·제안 결과 글에 '만듦: <id>'가 적혀 있음 (다른 대화의 기록 글은 고치지 않음)
  const propLines = fs.readFileSync(path.join(DIR, 'proposals.jsonl'), 'utf8').split('\n').filter((l) => l.includes(U.convId) || l.includes(U.id));
  const x4hits = [...findIn(DIR, [U.convId, U.id], [BACKUPS, path.join(DIR, 'convs', AG, CK + '.jsonl'), path.join(DIR, 'proposals.jsonl')]), ...propLines.filter((l) => JSON.parse(l).convId !== CK)];
  log('X4 Automation 지우기 = 전용 대화·workflow 파일도', x4.status === 200 && wfBefore > 0 && !x4hits.length && (await msgs(U.convId)).status === 404, `${x4.status} ${JSON.stringify(x4hits)}`);

  // X5 할당: 없음 → agent → 다른 agent → 없음 · 남의 agent 403
  const AG2 = (await api('POST', '/api/agents', { as: ME, name: '둘째봇' })).body.agent;
  const OTH = (await api('POST', '/api/agents', { as: '@동료', name: '남의봇' })).body.agent;
  const cb = (await api('POST', '/api/convs', { as: ME })).body.conv;
  const pid = async () => (await msgs(cb.id)).body.conv?.projectId || null;
  const s1 = await api('POST', `/api/convs/${cb.id}/assign`, { as: ME, agentId: AG }), p1 = await pid();
  const s2 = await api('POST', `/api/convs/${cb.id}/assign`, { as: ME, agentId: AG2.id }), p2 = await pid();
  const s3 = await api('POST', `/api/convs/${cb.id}/assign`, { as: ME, agentId: AG2.id });
  const s4 = await api('POST', `/api/convs/${cb.id}/assign`, { as: ME, agentId: OTH.id });
  const s5 = await api('POST', `/api/convs/${cb.id}/assign`, { as: ME, agentId: null }), p5 = await pid();
  log('X5 할당 · 바꾸기 · 할당 없음', s1.status === 200 && p1 === AG && s2.status === 200 && p2 === AG2.id && s3.status === 200 && s4.status === 403 && s5.status === 200 && p5 === null,
    `${s1.status} ${p1} ${s2.status} ${p2} ${s3.status} ${s4.status} ${s5.status} ${p5}`);

  // X6 agent 지우기: 개수 · 백업 · 딸린 것 · 폴더 .deleted · 그 밖 어디에도 없음
  const X = (await api('POST', '/api/agents', { as: ME, name: '통째봇' })).body.agent;
  const c1 = (await api('POST', '/api/convs', { as: ME, projectId: X.id })).body.conv, c2 = (await api('POST', '/api/convs', { as: ME, projectId: X.id, surface: 'bots' })).body.conv;
  await api('POST', `/api/convs/${c1.id}/messages`, { as: ME, text: '안녕' });
  await poll(async () => (await msgs(c1.id)).body.messages?.some((m) => /가짜 답/.test(m.text)));
  const XU = await makeAuto(c1.id, X.id, '저녁 정리');
  const art = (await api('POST', `/api/projects/${X.id}/dashboards`, { as: ME, kind: 'html', title: '통째 아티팩트', html: '<!doctype html><p>x</p>' })).body.dashboard;
  const localDir = path.join(DIR, 'local'); fs.mkdirSync(localDir, { recursive: true }); fs.writeFileSync(path.join(localDir, '자료.md'), '글');
  await api('POST', `/api/agents/${X.id}/work/ops`, { as: ME, op: 'copy', from: [{ local: path.join(localDir, '자료.md') }], to: '' }, H); // 기본 작업 폴더(agent 폴더 안 files)에 파일 하나 (12-02 F3)
  const cnt = (await api('GET', `/api/agents/${X.id}/cascade?${Q}`)).body, cntO = await api('GET', `/api/agents/${X.id}/cascade?as=${encodeURIComponent('@동료')}`);
  const bkN = () => { try { return fs.readdirSync(BACKUPS).filter((n) => /^\d{4}-/.test(n)).length; } catch { return 0; } }, bk0 = bkN();
  const ids = [X.id, c1.id, c2.id, XU.id, XU.convId, art.id];
  const x6 = await api('DELETE', `/api/agents/${X.id}?${Q}`, { as: ME }, H);
  await sleep(1000);
  const bk1 = bkN();
  const bin = fs.readdirSync(path.join(HOME, '.deleted')).filter((n) => n.startsWith('통째봇'));
  const x6hits = findIn(DIR, ids, [BACKUPS, path.join(HOME, '.deleted')]);
  const autosLeft = ((await api('GET', `/api/automations?${Q}`)).body.automations || []).filter((a) => a.agentId === X.id).length;
  log('X6 agent 지우기 = 개수대로 · 백업 없음 · 딸린 것 · 폴더 .deleted', cnt.convs === 2 && cnt.automations === 1 && cnt.artifacts === 1 && cnt.files === 1 && cntO.status === 404 && x6.status === 200
    && bk1 === bk0 && bin.length === 1 && fs.existsSync(path.join(HOME, '.deleted', bin[0], 'files', '자료.md')) && !x6hits.length && !autosLeft && (await msgs(c1.id)).status === 404,
    `${JSON.stringify(cnt)} ${cntO.status} ${x6.status} 백업 ${bk0}→${bk1} 보관 ${bin} 남음 ${JSON.stringify(x6hits)}`);
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  osx.killTree(srv, { wait: true });
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-2000));
  process.exit(pass === results.length ? 0 : 1);
}
