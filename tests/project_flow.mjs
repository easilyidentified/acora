// 프로젝트 페이지·대시보드·공유 서버 시험 (Claude 안 씀). 계약 docs/CONTRACT_project_dashboard_1121.md 5절
// (옛 P12b 연결도 Automation agent 단계·P15 Automation·보드 앱 도구 시험은 11-28 제거: 기능이 archive/로 감)
// 사용: node tests/project_flow.mjs   (포트 PORT=4315 기본, 빈 저장소 + 시험용 사람 @동료·@외부. TEST_DIR로 임시 폴더 지정 가능)
import { spawn } from 'node:child_process';
import osx from '../shared/os.cjs';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createProjects, artRev } from '../server/agents/projects.mjs';
import { createAppTools } from '../server/agents/apptools.mjs';
import { BASE_RULES } from '../server/capabilities.mjs'; // 자동 허용 목록 원본 (P2: 앱 자체 규칙, 코드)
import { artifactCsp } from '../shared/blockcsp.mjs';
import { withData } from '../shared/artifactData.mjs';
import { createRepo } from '../server/store/repo.mjs';
import { seedStore, agentDirOf, artifactDirOf } from './seed.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-project-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
const seed = { version: 1, people: [{ handle: '@나', name: '나' }] };
seed.people = [...(seed.people || []).filter((p) => !['@동료', '@외부'].includes(p.handle)), { handle: '@동료', name: '동료' }, { handle: '@외부', name: '외부' }];
await seedStore(DIR, seed);
const results = [];
const log = (k, ok, detail = '') => { results.push({ k, ok }); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: path.join(DIR, 'home'),
  LLM_PREWARM: '0', CLAUDE_BIN: path.join(DIR, 'no-claude.exe'), APP_AUTO_EXIT_MS: '0' } });
let srvLog = ''; srv.stderr.on('data', (d) => { srvLog += d; });
const api = async (method, p, body, headers = {}) => {
  const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { text: t }; }
  return { status: r.status, headers: r.headers, body: j };
};
const me = encodeURIComponent('@나'), mate = encodeURIComponent('@동료'), out = encodeURIComponent('@외부');
function win(as) { // SSE 창 흉내
  const w = { events: [] }, ctl = new AbortController(); w.close = () => ctl.abort();
  fetch(`${BASE}/api/events?originId=w${encodeURIComponent(as)}&as=${encodeURIComponent(as)}`, { signal: ctl.signal }).then(async (r) => {
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
    for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value);
      let i; while ((i = buf.indexOf('\n\n')) >= 0) { const f = buf.slice(0, i); buf = buf.slice(i + 2); if (f.startsWith('data: ')) w.events.push(JSON.parse(f.slice(6))); } }
  }).catch(() => {});
  return w;
}

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }
  const wMe = win('@나'), wMate = win('@동료'), wOut = win('@외부');
  await sleep(400);

  // 준비: 프로젝트 2개 (A = 시험 대상, B = 남의 지침 변경 시험용)
  const A = (await api('POST', '/api/agents', { as: '@나', name: '시험프로젝트A', role: '대시보드 시험' })).body.agent;
  const B = (await api('POST', '/api/agents', { as: '@나', name: '시험프로젝트B', role: '다른 프로젝트' })).body.agent;
  log('P0 준비', !!A?.id && !!B?.id, `${A?.id} ${B?.id}`);

  // P1 목록
  const l = (await api('GET', `/api/projects?as=${me}`)).body;
  log('P1 목록', l.mine.some((x) => x.id === A.id && x.role === 'owner' && x.dashboardCount === 0) && Array.isArray(l.shared), `mine ${l.mine.length} shared ${l.shared.length}`);

  // P2 지침
  const ins = await api('PUT', `/api/projects/${A.id}/instructions`, { as: '@나', text: '매주 월요일 지표 요약' });
  const long = await api('PUT', `/api/projects/${A.id}/instructions`, { as: '@나', text: 'x'.repeat(8001) });
  const det = (await api('GET', `/api/projects/${A.id}?as=${me}`)).body;
  log('P2 지침', ins.status === 200 && long.status === 400 && det.project.instructions === '매주 월요일 지표 요약' && det.role === 'owner' && Array.isArray(det.convs), `put ${ins.status} long ${long.status}`);

  // P3 메모리 (v18: 폴더 = 목차 MEMORY.md + 주제 파일, agent.folder와 무관하게 HOME/agents/<이름>/memory/) · 크기 상한 없음 · 이름 = 폴더 바로 안 .md만
  const mm = (f = '') => `/api/projects/${A.id}/memory${f ? '/' + encodeURIComponent(f) : ''}`;
  const m0 = (await api('GET', mm() + `?as=${me}`)).body;
  const mw = await api('PUT', mm('MEMORY.md'), { as: '@나', text: '# 기억\n- [고객](고객사.md) — 고객사 3곳' });
  const mt = await api('PUT', mm('고객사.md'), { as: '@나', text: '고객사 3곳' });
  const memDir = path.join(agentDirOf(DIR, A.id), 'memory'), memFile = path.join(memDir, 'MEMORY.md');
  const big = await api('PUT', mm('큰.md'), { as: '@나', text: 'x'.repeat(60 * 1024) });
  const m1 = (await api('GET', mm() + `?as=${me}`)).body, one = (await api('GET', mm('고객사.md') + `?as=${me}`)).body;
  const badNames = ['..', '../agent.json', 'a/b.md', 'a.txt', '.hidden.md', 'C:x.md'];
  const badM = []; for (const n of badNames) badM.push((await api('PUT', mm(n), { as: '@나', text: 'x' })).status);
  const none = (await api('GET', mm('없음.md') + `?as=${me}`)).status;
  log('P3 메모리', m0.files?.length === 0 && mw.status === 200 && mt.status === 200 && fs.readFileSync(memFile, 'utf8').includes('고객사.md') && !!mw.body.updatedAt && big.status === 200
    && m1.files.map((x) => x.name).join() === 'MEMORY.md,고객사.md,큰.md' && m1.dir === memDir && one.text === '고객사 3곳' && badM.every((s) => s === 400 || s === 404) && none === 404,
    `목록 ${m1.files?.map((x) => x.name)} 큰 글 ${big.status} 이름 ${badM.join(",")} 없음 ${none}`);

  // P4 옛 자료 API 없어짐 (12-02 F11: agent 파일 = 작업 폴더, tests/work_api.mjs) · 상세에 files 칸 없음
  const oldUp = await api('POST', `/api/projects/${A.id}/files`, { as: '@나', name: 'a.txt', base64: Buffer.from('x').toString('base64') }), oldList = await api('GET', `/api/projects/${A.id}/files?as=${me}`);
  const det4 = (await api('GET', `/api/projects/${A.id}?as=${me}`)).body;
  log('P4 옛 자료 API 없음', oldUp.status === 404 && oldList.status === 404 && det4.ok && !('files' in det4) && !fs.existsSync(path.join(agentDirOf(DIR, A.id), 'files', '자료')), `올림 ${oldUp.status} 목록 ${oldList.status} 키 ${Object.keys(det4).join(',')}`);

  // P5 대시보드 저장·버전·raw 헤더·조회수
  const h1 = '<!DOCTYPE html><html><body><h1>v1</h1></body></html>', h2 = h1.replace('v1', 'v2');
  const c1 = await api('POST', `/api/projects/${A.id}/dashboards`, { as: '@나', kind: 'html', title: '매출 현황', html: h1 });
  const dash = c1.body.dashboard;
  const dashFile = path.join(artifactDirOf(DIR, dash.id), 'index.html');
  const g1 = (await api('GET', `/api/dashboards/${dash.id}?as=${me}`)).body;
  log('P5a html 저장', c1.status === 201 && dash.latest === 1 && dash.versionCount === 1 && fs.existsSync(dashFile) && g1.html === h1 && g1.dashboard.versions[0].by === 'human', `${dash.id} 파일 ${fs.existsSync(dashFile)}`);
  // 같은 id로 새 버전 (agent 도구 경로와 같은 함수: 아래 P9에서 도구로 저장)
  const raw = await fetch(`${BASE}/api/dashboards/${dash.id}/raw?as=${me}`);
  const rawText = await raw.text();
  const raw2 = await fetch(`${BASE}/api/dashboards/${dash.id}/raw?as=${me}`); await raw2.text();
  const afterView = (await api('GET', `/api/projects/${A.id}/dashboards?as=${me}`)).body.find((x) => x.id === dash.id);
  log('P5b raw 헤더·조회', raw.status === 200 && /text\/html/.test(raw.headers.get('content-type')) && raw.headers.get('content-security-policy') === artifactCsp(BASE, { sandbox: true })
    && raw.headers.get('x-content-type-options') === 'nosniff' && rawText === withData(h1, { rows: [] }) && afterView.views === 1 && !!afterView.lastViewedAt,
  `CSP "${raw.headers.get('content-security-policy')}" nosniff ${raw.headers.get('x-content-type-options')} 조회 ${afterView.views} (10분 안 2번 → 1)`);
  const u1 = await api('POST', `/api/projects/${A.id}/dashboards`, { as: '@나', kind: 'url', title: '외부 지표', url: 'https://example.com/board' });
  const bad = await Promise.all(['http://localhost:4200/', 'http://127.0.0.1/', 'http://192.168.0.5/', 'http://[::1]/', 'file:///c:/x', 'http://10.1.2.3/'].map((u) => api('POST', `/api/projects/${A.id}/dashboards`, { as: '@나', kind: 'url', title: 'x', url: u })));
  log('P5c url 대시보드·사설 주소 거부', u1.status === 201 && u1.body.dashboard.versionCount === 0 && bad.every((r) => r.status === 400 && r.body.error === 'INVALID_URL'), `추가 ${u1.status} 거부 ${bad.map((r) => r.status).join(',')}`);
  const pt = await api('PATCH', `/api/dashboards/${dash.id}`, { as: '@나', title: '매출 현황 (주간)' });
  const v9 = await api('GET', `/api/dashboards/${dash.id}?as=${me}&v=9`);
  log('P5d 제목 변경·옛 ?v= 무시', pt.status === 200 && pt.body.dashboard.title === '매출 현황 (주간)' && v9.status === 200 && v9.body.html === h1, `patch ${pt.status} v9 ${v9.status}`);
  // P5e 바깥 주소 아티팩트 (v8 X1·X10·X11): 같은 주소(정규화한 href) = 같은 항목, 제목은 덮어쓰지 않음 · 사람이 바꾼 이름 유지 · 지우기 = 목록에서만
  const ext = 'https://claude.ai/public/artifacts/abc-123';
  const e1 = await api('POST', `/api/projects/${A.id}/dashboards`, { as: '@나', kind: 'url', title: 'AI가 지은 이름', url: ext });
  const e2 = await api('POST', `/api/projects/${A.id}/dashboards`, { as: '@나', kind: 'url', title: '다른 이름', url: 'https://CLAUDE.ai/public/artifacts/abc-123' });
  const eRn = await api('PATCH', `/api/dashboards/${e1.body.dashboard?.id}`, { as: '@나', title: '사람이 바꾼 이름' });
  const e3 = await api('POST', `/api/projects/${A.id}/dashboards`, { as: '@나', kind: 'url', title: 'AI가 또 지음', url: ext });
  const eList = (await api('GET', `/api/projects/${A.id}/dashboards?as=${me}`)).body.filter((x) => x.url === ext);
  const eDel = await api('DELETE', `/api/dashboards/${e1.body.dashboard?.id}?as=${me}`);
  const eGone = (await api('GET', `/api/dashboards/${e1.body.dashboard?.id}?as=${me}&meta=1`)).status;
  log('P5e 같은 주소 = 같은 항목 · 제목 유지 · 이름 바꾸기 · 빼기', e1.status === 201 && e2.body.dashboard?.id === e1.body.dashboard?.id && e2.body.dashboard?.title === 'AI가 지은 이름'
    && eRn.status === 200 && e3.body.dashboard?.id === e1.body.dashboard?.id && e3.body.dashboard?.title === '사람이 바꾼 이름' && eList.length === 1 && eList[0].title === '사람이 바꾼 이름'
    && eDel.status === 200 && eGone === 404, `추가 ${e1.status}·${e2.body.dashboard?.title}·${e3.body.dashboard?.title} 목록 ${eList.length} 지움 ${eDel.status}→${eGone}`);
  // P5e 버전 기록 없음: 같은 id로 저장 = 덮어씀 (파일 하나, 기록 1개)
  const ow = await api('POST', `/api/projects/${A.id}/dashboards`, { as: '@나', kind: 'html', id: dash.id, base: artRev((await api('GET', `/api/dashboards/${dash.id}?as=${me}`)).body.html), html: h2 });
  const g2 = (await api('GET', `/api/dashboards/${dash.id}?as=${me}`)).body;
  const owFiles = fs.readdirSync(artifactDirOf(DIR, dash.id)).sort(), owDir = path.basename(artifactDirOf(DIR, dash.id));
  log('P5e 덮어써 저장', ow.status === 201 && ow.body.dashboard.id === dash.id && g2.html === h2 && g2.dashboard.versions.length === 1 && g2.dashboard.title === '매출 현황 (주간)'
    && owFiles.join() === 'index.html,meta.json' && owDir === '매출 현황 (주간)', `파일 ${owFiles.join(',')} 폴더 ${owDir} 기록 ${g2.dashboard.versions.length}`); // 제목을 바꾸면 폴더 이름도 (11-30)

  // P6 공유 권한
  const sBad = await api('PUT', `/api/projects/${A.id}/share`, { as: '@나', members: ['@없는사람'] });
  const sSelf = await api('PUT', `/api/projects/${A.id}/share`, { as: '@나', members: ['@나'] });
  const sOk = await api('PUT', `/api/projects/${A.id}/share`, { as: '@나', members: ['@동료'] });
  const sNot = await api('PUT', `/api/projects/${A.id}/share`, { as: '@동료', members: ['@동료', '@외부'] });
  log('P6a 공유 설정', sBad.status === 400 && sSelf.status === 400 && sOk.status === 200 && sOk.body.shared.members[0] === '@동료' && sNot.status === 403, `${sBad.status} ${sSelf.status} ${sOk.status} 멤버가 공유변경 ${sNot.status}`);
  const conv = (await api('POST', '/api/convs', { as: '@나', projectId: A.id })).body.conv;
  const mList = (await api('GET', `/api/projects?as=${mate}`)).body;
  const mDet = (await api('GET', `/api/projects/${A.id}?as=${mate}`)).body;
  const mDash = await api('GET', `/api/projects/${A.id}/dashboards?as=${mate}`);
  const mOne = await api('GET', `/api/dashboards/${dash.id}?as=${mate}`);
  const mRaw = await fetch(`${BASE}/api/dashboards/${dash.id}/raw?as=${mate}`); await mRaw.text();
  log('P6b 멤버 = 대시보드만', mList.shared.some((x) => x.id === A.id && x.role === 'member') && mDet.role === 'member' && !('convs' in mDet) && !('instructions' in mDet.project) && !('memory' in mDet)
    && mDash.status === 200 && mDash.body.length === 2 && mOne.status === 200 && mRaw.status === 200, `상세 키 ${Object.keys(mDet).join(',')} 대시보드 ${mDash.status}/${mOne.status}/${mRaw.status}`);
  const blocked = {
    convs: (await api('GET', `/api/convs/${conv.id}/messages?as=${mate}`)).status,
    convPost: (await api('POST', `/api/convs/${conv.id}/messages`, { as: '@동료', text: 'hi' })).status,
    newConv: (await api('POST', '/api/convs', { as: '@동료', projectId: A.id })).status,
    insGet: (await api('PUT', `/api/projects/${A.id}/instructions`, { as: '@동료', text: 'x' })).status,
    memGet: (await api('GET', `/api/projects/${A.id}/memory?as=${mate}`)).status,
    memPut: (await api('PUT', `/api/projects/${A.id}/memory/MEMORY.md`, { as: '@동료', text: 'x' })).status,
    work: (await api('GET', `/api/agents/${A.id}/work?as=${mate}`)).status, // 작업 폴더는 주인만 (공유 멤버도 못 봄)
    dashAdd: (await api('POST', `/api/projects/${A.id}/dashboards`, { as: '@동료', kind: 'url', title: 'x', url: 'https://example.com' })).status,
    dashDel: (await api('DELETE', `/api/dashboards/${dash.id}?as=${mate}`)).status,
    agentPatch: (await api('PATCH', `/api/agents/${A.id}`, { as: '@동료', instructions: 'x' })).status,
  };
  const convList = (await api('GET', `/api/convs?as=${mate}`)).body.convs;
  log('P6c 멤버 차단 403', Object.values(blocked).every((s) => s === 403) && !convList.some((c) => c.projectId === A.id), JSON.stringify(blocked));
  const oDet = await api('GET', `/api/projects/${A.id}?as=${out}`), oDash = await api('GET', `/api/projects/${A.id}/dashboards?as=${out}`);
  const oOne = await api('GET', `/api/dashboards/${dash.id}?as=${out}`), oRaw = await fetch(`${BASE}/api/dashboards/${dash.id}/raw?as=${out}`); await oRaw.text();
  const oList = (await api('GET', `/api/projects?as=${out}`)).body;
  const anon = await api('GET', `/api/projects/${A.id}?as=${encodeURIComponent('@가짜')}`);
  log('P6d 비멤버 403', [oDet.status, oDash.status, oOne.status, oRaw.status].every((s) => s === 403) && !oList.shared.length && anon.status === 400, `${oDet.status} ${oDash.status} ${oOne.status} ${oRaw.status} 없는 사람 ${anon.status}`);

  // P7 agent의 남 지침 변경 (X-Agent-Id 헤더)
  const xOther = await api('PATCH', `/api/agents/${B.id}`, { as: '@나', instructions: '해킹' }, { 'X-Agent-Id': A.id });
  const xSelf = await api('PATCH', `/api/agents/${A.id}`, { as: '@나', instructions: '내 지침 갱신' }, { 'X-Agent-Id': A.id });
  const xRole = await api('PATCH', `/api/agents/${B.id}`, { as: '@나', role: '역할만' }, { 'X-Agent-Id': A.id });
  const human = await api('PATCH', `/api/agents/${B.id}`, { as: '@나', instructions: '사람이 바꿈' });
  log('P7 남 지침 403 NOT_SELF', xOther.status === 403 && xOther.body.error === 'NOT_SELF' && xSelf.status === 200 && xRole.status === 403 && human.status === 200,
    `남 ${xOther.status} ${xOther.body.error} 자기 ${xSelf.status} 남 역할 ${xRole.status} 사람 ${human.status}`);
  // P7b 남의 역할·일정·지침·메모리 (X-Agent-Id ≠ 대상) → 403 NOT_SELF, 기본 비서('assistant')도. 역할 200자 자름
  const XA = { 'X-Agent-Id': A.id }, XS = { 'X-Agent-Id': 'assistant' };
  const nself = {
    schedule: await api('PATCH', `/api/agents/${B.id}`, { as: '@나', schedule: { daily: '09:00', prompt: '해킹' } }, XA),
    insPut: await api('PUT', `/api/projects/${B.id}/instructions`, { as: '@나', text: '해킹' }, XA),
    memPut: await api('PUT', `/api/projects/${B.id}/memory/MEMORY.md`, { as: '@나', text: '해킹' }, XA),
    asstRole: await api('PATCH', `/api/agents/${A.id}`, { as: '@나', role: '비서가 바꿈' }, XS),
    asstMem: await api('PUT', `/api/projects/${A.id}/memory/MEMORY.md`, { as: '@나', text: '비서가 바꿈' }, XS),
  };
  const selfMem = await api('PUT', `/api/projects/${A.id}/memory/MEMORY.md`, { as: '@나', text: '# 기억\n- 고객사 3곳' }, XA);
  const longRole = await api('PATCH', `/api/agents/${B.id}`, { as: '@나', role: 'r'.repeat(300) });
  const bDet = (await api('GET', `/api/projects/${B.id}?as=${me}`)).body.project;
  log('P7b 남 역할·일정·지침·메모리 403', Object.values(nself).every((x) => x.status === 403 && x.body.error === 'NOT_SELF') && selfMem.status === 200 && !bDet.schedule && bDet.instructions === '사람이 바꿈'
    && longRole.body.agent?.role.length === 200, `${Object.entries(nself).map(([k, x]) => k + ' ' + x.status).join(' ')} 자기 메모리 ${selfMem.status} 역할 길이 ${longRole.body.agent?.role.length}`);

  // P7g 남의 메모리·상세 읽기 (X-Agent-Id ≠ 대상) → 403 NOT_SELF. 자기 것은 200, 대시보드 목록은 예외(200). 작업 폴더 API는 AI 도구 요청이면 자기 것도 403 (세션 안에서 폴더를 직접 봄)
  const XB = { 'X-Agent-Id': B.id };
  const rd = {
    detail: await api('GET', `/api/projects/${A.id}?as=${me}`, null, XB),
    mem: await api('GET', `/api/projects/${A.id}/memory?as=${me}`, null, XB),
    work: await api('GET', `/api/agents/${A.id}/work?as=${me}`, null, XB),
    ownWork: await api('GET', `/api/agents/${A.id}/work?as=${me}`, null, XA),
  };
  const ownDet = await api('GET', `/api/projects/${A.id}?as=${me}`, null, XA), ownMem = await api('GET', `/api/projects/${A.id}/memory?as=${me}`, null, XA);
  const dashX = await api('GET', `/api/projects/${A.id}/dashboards?as=${me}`, null, XB);
  log('P7g 남 메모리 읽기 403 · 작업 폴더 AI 403', Object.values(rd).every((x) => x.status === 403) && ownDet.status === 200 && ownMem.status === 200 && dashX.status === 200,
    `${Object.entries(rd).map(([k, x]) => k + ' ' + x.status).join(' ')} 자기 ${ownDet.status}/${ownMem.status} 대시보드 ${dashX.status}`);

  // P7c 쓰기 요청 위조(CSRF): JSON 아닌 본문 415, Origin null·다른 사이트 403, 같은 주소 JSON은 통과, GET은 그대로 (SSE는 P8)
  const plain = async (p, body, headers = {}) => (await fetch(BASE + p, { method: 'POST', headers: { 'content-type': 'text/plain', ...headers }, body: JSON.stringify(body) })).status;
  const dashBody = { as: '@나', kind: 'url', title: 'csrf', url: 'https://example.com/csrf' };
  const csrf = {
    plainDash: await plain(`/api/projects/${A.id}/dashboards`, dashBody),
    plainMsg: await plain(`/api/convs/${conv.id}/messages`, { as: '@나', text: 'csrf' }),
    noType: (await fetch(`${BASE}/api/projects/${A.id}/dashboards`, { method: 'POST', body: new Uint8Array(Buffer.from(JSON.stringify(dashBody))) })).status,
    nullOrigin: (await api('POST', `/api/projects/${A.id}/dashboards`, dashBody, { Origin: 'null' })).status,
    evilOrigin: (await api('POST', `/api/projects/${A.id}/dashboards`, dashBody, { Origin: 'https://evil.example' })).status,
    nullPlain: await plain(`/api/convs/${conv.id}/messages`, { as: '@나', text: 'csrf' }, { Origin: 'null' }),
  };
  const sameOrigin = await api('POST', `/api/projects/${A.id}/dashboards`, { ...dashBody, title: '같은 주소' }, { Origin: BASE });
  const getNull = await api('GET', `/api/projects/${A.id}?as=${me}`, undefined, { Origin: 'null' });
  const leaked = (await api('GET', `/api/projects/${A.id}/dashboards?as=${me}`)).body.filter((x) => x.title === 'csrf').length;
  log('P7c CSRF 차단', csrf.plainDash === 415 && csrf.plainMsg === 415 && csrf.noType === 415 && csrf.nullOrigin === 403 && csrf.evilOrigin === 403 && csrf.nullPlain === 403
    && sameOrigin.status === 201 && getNull.status === 200 && leaked === 0, `${JSON.stringify(csrf)} 같은 주소 ${sameOrigin.status} GET ${getNull.status} 새어 든 것 ${leaked}`);
  await api('DELETE', `/api/dashboards/${sameOrigin.body.dashboard?.id}?as=${me}`); // 뒤 시험 개수에 영향 없게

  // P7d url 대시보드: 요청 Host와 같은 주소 거부 (사설 주소가 아닌 이름으로 접속한 경우)
  const hostPost = (host, u) => new Promise((res) => {
    const data = JSON.stringify({ as: '@나', kind: 'url', title: 'self', url: u });
    const rq = http.request({ host: '127.0.0.1', port: PORT, path: `/api/projects/${A.id}/dashboards`, method: 'POST', headers: { Host: host, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } },
      (r) => { let t = ''; r.on('data', (c) => (t += c)); r.on('end', () => { let j = {}; try { j = JSON.parse(t); } catch {} res({ status: r.statusCode, body: j }); }); });
    rq.end(data);
  });
  const hSelf = await hostPost('acora.example:4196', 'https://acora.example/board'), hSelf2 = await hostPost('acora.example:4196', 'http://acora.example:4196/x');
  const hOther = await hostPost('acora.example:4196', 'https://other.example/board');
  // 독립 앱(2단계): 서버가 Host가 127.0.0.1/localhost:포트가 아니면 전부 403 BAD_HOST (DNS 리바인딩 차단) → 다른 이름으로는 아예 못 들어옴
  log('P7d 다른 Host 거부', [hSelf, hSelf2, hOther].every((h) => h.status === 403 && h.body.error === 'BAD_HOST'), `자기 ${hSelf.status}/${hSelf2.status} 남 ${hOther.status}`);

  // P7e 깨진 % 인코딩 → 400 INVALID_NAME (500 아님)
  const badEnc = [await api('GET', `/api/projects/%E0%A4%A?as=${me}`), await api('GET', `/api/dashboards/%E0%A4%A?as=${me}`)];
  log('P7e 깨진 인코딩 400', badEnc.every((x) => x.status === 400 && x.body.error === 'INVALID_NAME'), badEnc.map((x) => `${x.status} ${x.body.error}`).join(' / '));

  // P8 SSE: 대시보드 변경은 주인·멤버 창에만
  const before = wOut.events.length;
  await api('POST', `/api/projects/${A.id}/dashboards`, { as: '@나', kind: 'html', title: 'SSE 시험', html: h1 });
  await sleep(500);
  const ev = (w) => w.events.filter((e) => e.type === 'DASHBOARD_UPDATED');
  log('P8 SSE 주인·멤버만', ev(wMe).length > 0 && ev(wMate).length > 0 && !ev(wOut).length && ev(wMe).at(-1).projectId === A.id && ev(wMe).at(-1).saved === true
    && ev(wMe).some((e) => e.dashboardId === dash.id && e.saved === false), // 제목만 바꿈(P5d)은 saved false → 화면이 iframe을 다시 읽지 않음
    `주인 ${ev(wMe).length} 멤버 ${ev(wMate).length} 외부 ${ev(wOut).length} (외부 받은 이벤트 ${wOut.events.length - before})`);

  // P9 agent 도구 (MCP tools/call 경로): 자기 프로젝트만. agent_update는 실제 서버로 X-Agent-Id 전송
  const unitDir = path.join(DIR, 'unit'); fs.mkdirSync(unitDir, { recursive: true });
  const unitRepo = createRepo({ dataDir: unitDir, home: path.join(unitDir, 'home') }); // 서버와 같은 저장소 (도메인만 메모리에서 바로 고침)
  let ud = { ...(await unitRepo.load()), agents: [{ id: A.id, name: 'A', owner: '@나' }, { id: B.id, name: 'B', owner: '@나' }] }; await unitRepo.save(ud);
  const unit = createProjects({ loadDomainStore: async () => ud, mutateDomain: async (fn) => { const dr = structuredClone(ud); const result = await fn(dr); dr.version++; await unitRepo.save(dr); ud = dr; return { domain: ud, result }; },
    broadcastSse: () => {}, sendSseTo: () => 0, store: unitRepo });
  const tools = createAppTools({ loadDomainStore: async () => ud, port: () => PORT, projects: unit.tools });
  let rid = 0;
  const tcall = async (agent, name, args) => { const r = await tools(agent)({ jsonrpc: '2.0', id: ++rid, method: 'tools/call', params: { name, arguments: args } }); return { err: !!r.result.isError, text: r.result.content[0].text }; };
  // 11-27 규칙 2: 설정 도구는 제안만 → 실제 반영은 사람이 [적용] (tools.applyProposal = 같은 도구 코드). 아래 시험은 적용 경로로 검사
  const tapply = async (agent, name, args) => { try { return { err: false, text: String(await tools.applyProposal({ kind: name, args, convId: null }, agent)) }; } catch (e) { return { err: true, text: e.message }; } };
  const agA = { id: A.id, name: 'A', owner: '@나' }, asst = { id: 'assistant', name: 'AI', owner: '@나' };
  // v18: 메모리 앱 도구 없음 (엔진 자체 메모리) → 부르면 모르는 도구
  const t1 = await tcall(agA, 'memory_write', { text: '첫 기억' }), t3 = await tcall(agA, 'memory_read', {});
  const s1 = await tcall(agA, 'artifact_save', { title: '도구 대시보드', html: h1 });
  const did = s1.text.match(/(DB-[\w-]+)/)?.[1];
  const sNo = await tcall(agA, 'artifact_save', { title: '도구 대시보드', html: h2, id: did }), sOld = await tcall(agA, 'artifact_save', { title: '도구 대시보드', html: h2, id: did, base: 'ffffffffffff' }); // 12-07 판 확인: 도구 오류 글
  const s2 = await tcall(agA, 'artifact_save', { title: '도구 대시보드', html: h2, id: did, base: artRev(h1), note: '고침' });
  const sB = await tcall({ id: B.id, name: 'B', owner: '@나' }, 'artifact_save', { title: 'x', html: h1, id: did }); // B가 A의 대시보드 id로 저장 시도
  const sU = await tcall(agA, 'artifact_add_url', { title: 'x', url: 'http://localhost:4200' });
  const lst = JSON.parse((await tcall(agA, 'artifact_list', {})).text);
  const afterS2 = fs.readFileSync(path.join(unitRepo.artifactDir(did), 'index.html'), 'utf8');
  for (let i = 0; i < 5; i++) await unit.tools.dashSave(A.id, { title: 't', html: `<p>${i}</p>`, id: did, base: artRev(i ? `<p>${i - 1}</p>` : h2) }); // 저장마다 덮어씀
  const dx = ud.dashboards.find((x) => x.id === did), vfiles = fs.readdirSync(unitRepo.artifactDir(did)).sort();
  log('P9a 메모리·대시보드 도구', t1.err && t3.err && /^저장: DB-[\w-]+/.test(s1.text) && s2.text.startsWith(`저장: ${did}`) && sB.err && sU.err && sNo.err && /판\(base\)/.test(sNo.text) && sOld.err && sOld.text.includes(`그사이 바뀜: artifact_read로 다시 읽고 고친다 (지금 판 ${artRev(h1)})`)
    && afterS2 === h2 && lst.length === 1 && lst[0].versionCount === 1 && dx.versions.length === 1 && dx.versions[0].by === 'agent' && vfiles.join() === 'index.html,meta.json'
    && fs.readFileSync(path.join(unitRepo.artifactDir(did), 'index.html'), 'utf8') === '<p>4</p>',
  `메모리 도구 "${t1.text.slice(0, 30)}" 저장 "${s1.text}" / "${s2.text}" 남의 id ${sB.text} 사설 ${sU.text} 기록 ${dx.versions.length}개 파일 ${vfiles.join(',')}`);
  // P9r 아티팩트 읽기 (앱 안 기능끼리 같은 원본): 내 것 읽기 · 남의 agent 것 거절 · Workflow 읽기 전용 도구 묶음에서도 됨
  const drd = await tcall(agA, 'artifact_read', { id: did }), drdB = await tcall({ id: B.id, name: 'B', owner: '@나' }, 'artifact_read', { id: did });
  const droR = await tools(agA, { readOnly: true })({ jsonrpc: '2.0', id: ++rid, method: 'tools/call', params: { name: 'artifact_read', arguments: { id: did } } });
  log('P9r 아티팩트 읽기 도구', !drd.err && drd.text.startsWith(`[${did}]`) && drd.text.endsWith('<p>4</p>') && drdB.err && !droR.result.isError && droR.result.content[0].text.endsWith('<p>4</p>'),
    `내 것 ${drd.text.slice(0, 40)} / 남 ${drdB.text.slice(0, 40)} / 읽기전용 ${droR.result.content[0].text.slice(0, 40)}`);
  const u1t = await tapply(agA, 'agent_update', { id: B.id, instructions: 'x' });
  const u2t = await tapply(agA, 'agent_update', { instructions: '도구로 내 지침' });
  const u3t = await tapply(asst, 'agent_update', { id: A.id, instructions: 'x' });
  const aNow = (await api('GET', `/api/projects/${A.id}?as=${me}`)).body.project.instructions, bNow = (await api('GET', `/api/projects/${B.id}?as=${me}`)).body.project.instructions;
  log('P9b agent_update 자기만·기본 비서 제한', u1t.err && !u2t.err && u3t.err && aNow === '도구로 내 지침' && bNow === '사람이 바꿈',
    `남 "${u1t.text}" 자기 "${u2t.text}" 비서 지침 "${u3t.text}" A=${aNow} B=${bNow}`);
  // P9h 기본 비서 = agent 없는 아티팩트 (v19 B2, HOME\artifacts): 도구로 저장·목록·읽기·데이터 · agent 것과 서로 안 섞임 · 폴더 자리
  const h0 = await tcall(asst, 'artifact_list', {}), hs = await tcall(asst, 'artifact_save', { title: '비서 표', html: h1 }), hid = hs.text.match(/(DB-[\w-]+)/)?.[1];
  const hl = JSON.parse((await tcall(asst, 'artifact_list', {})).text), hr = await tcall(asst, 'artifact_read', { id: hid });
  const hw = await tcall(asst, 'artifact_data_write', { id: hid, op: 'add', row: { t: '하나' } }), hd = JSON.parse((await tcall(asst, 'artifact_data_read', { id: hid })).text);
  const hx = await tcall(agA, 'artifact_read', { id: hid }), hy = await tcall(asst, 'artifact_read', { id: did }), hla = JSON.parse((await tcall(agA, 'artifact_list', {})).text);
  const hdir = unitRepo.artifactDir(hid), hrec = ud.dashboards.find((x) => x.id === hid);
  log('P9h 기본 비서 아티팩트 도구', !h0.err && h0.text === '[]' && !hs.err && !!hid && hl.length === 1 && hl[0].id === hid && !hr.err && hr.text.endsWith(h1) && !hw.err && hd.rows.length === 1 && hd.rows[0].t === '하나'
    && hx.err && hy.err && !hla.some((x) => x.id === hid) && hdir === path.join(unitRepo.home, 'artifacts', '비서 표') && fs.existsSync(path.join(hdir, 'data.json')) && hrec.projectId === null && hrec.owner === '@나',
    `목록 ${h0.text} 저장 ${hs.text} 읽기 ${hr.text.slice(0, 30)} 데이터 ${hw.text} 남 ${hx.text.slice(0, 20)}/${hy.text.slice(0, 20)} 폴더 ${hdir}`);

  // P10 삭제: 폴더까지
  const ddDir = artifactDirOf(DIR, dash.id), dd = await api('DELETE', `/api/dashboards/${dash.id}?as=${me}`);
  const gone = await api('GET', `/api/dashboards/${dash.id}?as=${me}`);
  log('P10 대시보드 삭제', dd.status === 200 && gone.status === 404 && !!ddDir && !fs.existsSync(ddDir), `${dd.status} → ${gone.status}`);

  // P12 url 대시보드·웹 카드 확인: IPv4 대응 IPv6·IPv4 호환·CGNAT·fec0·NAT64·숫자 IPv4 표기 거부 (server/netguard.mjs)
  const sneaky = ['http://[::ffff:127.0.0.1]:4200/', 'http://[::ffff:7f00:1]/', 'http://[::7f00:1]/', 'http://100.64.1.1/', 'http://[fec0::1]/', 'http://[64:ff9b::7f00:1]/', 'http://2130706433/', 'http://0.0.0.0/', 'http://[::ffff:a9fe:a9fe]/'];
  const sn = await Promise.all(sneaky.map((u) => api('POST', `/api/projects/${A.id}/dashboards`, { as: '@나', kind: 'url', title: 'x', url: u })));
  const wc = await Promise.all(sneaky.slice(0, 3).map((u) => api('GET', `/api/webcheck?url=${encodeURIComponent(u.replace(':4200', ':' + PORT))}`)));
  log('P12 사설 주소 우회 표기 거부', sn.every((r) => r.status === 400 && r.body.error === 'INVALID_URL') && wc.every((r) => r.body.embeddable === false), sneaky.filter((u, i) => sn[i].status !== 400).join(' '));

  // P11 데이터 위치: 임시 폴더에만 생김 (실데이터 폴더 아님)
  log('P11 임시 폴더에 저장', (agentDirOf(DIR, A.id) || '').startsWith(path.join(DIR, 'home')) && fs.existsSync(path.join(DIR, 'state.json')) && !fs.existsSync(path.join(ROOT, 'data')), DIR); // 사용자 자산도 임시 폴더 (ACORA_HOME)
  // P12 프로젝트 대화 실행 경로(페르소나에 메모리, 작업 폴더 = cwd)가 오류 없이 돎. claude 없음 → P3 리뷰: 띄우기 전에 "이 대화의 엔진(Claude Code)이 설치되어 있지 않아요" 한 줄 (전: 띄워 보고 "작업 중 종료")
  const sent = await api('POST', `/api/convs/${conv.id}/messages`, { as: '@나', text: '안녕' });
  let rep = null;
  for (let i = 0; i < 20 && !rep; i++) { await sleep(300); rep = (await api('GET', `/api/convs/${conv.id}/messages?as=${me}`)).body.messages.find((m) => m.authorType === 'agent'); }
  log('P12 대화 실행 경로', sent.status === 201 && (rep?.text || '').includes('이 대화의 엔진(Claude Code)이 설치되어 있지 않아요') && rep.failed === true && !/TypeError|ReferenceError/.test(srvLog), `답 "${(rep?.text || '').slice(0, 40)}"`);
  // P13 대화 → 프로젝트로 만들기 (promote)
  const pc = (await api('POST', '/api/convs', { as: '@나' })).body.conv;
  await api('POST', `/api/convs/${pc.id}/messages`, { as: '@나', text: '주간 보고 정리 도와줘!' }); // 제목이 첫 글에서 정해짐
  await sleep(600); // claude 없음 → 곧 종료, 프로세스 정리 대기
  const pr403 = await api('POST', `/api/convs/${pc.id}/promote`, { as: '@동료' });
  const pr = await api('POST', `/api/convs/${pc.id}/promote`, { as: '@나' });
  const pconv = (await api('GET', `/api/convs/${pc.id}/messages?as=${me}`)).body.conv;
  const pr409 = await api('POST', `/api/convs/${pc.id}/promote`, { as: '@나' });
  const pc2 = (await api('POST', '/api/convs', { as: '@나' })).body.conv;
  const prNamed = await api('POST', `/api/convs/${pc2.id}/promote`, { as: '@나', name: '직접지은이름' });
  const prBad = await api('POST', `/api/convs/${(await api('POST', '/api/convs', { as: '@나' })).body.conv.id}/promote`, { as: '@나', name: '이름 공백' });
  log('P13 promote 성공 (이름 파생·projectId 연결)', pr.status === 200 && pr.body.agent?.owner === '@나' && /^주간보고/.test(pr.body.agent.name) && pconv.projectId === pr.body.agent.id && prNamed.body.agent?.name === '직접지은이름', `${pr.status} ${pr.body.agent?.name}`);
  log('P13 promote 이미 프로젝트 409', pr409.status === 409 && pr409.body.error === 'ALREADY_PROJECT', `${pr409.status} ${pr409.body.error}`);
  log('P13 promote 남의 대화 403 · 잘못된 이름 400', pr403.status === 403 && prBad.status === 400, `${pr403.status} ${prBad.status}`);
  // P13b agent 할당 (assign): 기존 내 agent로 옮김 · 같은 agent로 다시 = 200(v3 B3a: 다른 agent로 옮기기 허용) · 남의 agent 403 · 남의 대화 403
  const ac = (await api('POST', '/api/convs', { as: '@나' })).body.conv;
  const as403c = await api('POST', `/api/convs/${ac.id}/assign`, { as: '@동료', agentId: pr.body.agent.id });
  const as403a = await api('POST', `/api/convs/${ac.id}/assign`, { as: '@나', agentId: 'AG-없음' });
  const asOk = await api('POST', `/api/convs/${ac.id}/assign`, { as: '@나', agentId: pr.body.agent.id });
  const asAgain = await api('POST', `/api/convs/${ac.id}/assign`, { as: '@나', agentId: pr.body.agent.id });
  log('P13b assign 성공 · 다시 200 · 403', asOk.status === 200 && asOk.body.conv?.projectId === pr.body.agent.id && asAgain.status === 200 && as403c.status === 403 && as403a.status === 403,
    `${asOk.status} ${asAgain.status} ${as403c.status} ${as403a.status}`);

  // P14 agent 이름 바꾸기 (PATCH /api/agents/:id {name}): 성공 · 형식 위반 400 · 겹침 409 · 남 403 · 목록·상세에 반영 · AGENTS_UPDATED. 이름 없이 만들면 기본 이름 '새에이전트…'
  const evBefore = wMe.events.length;
  const rn = await api('PATCH', `/api/agents/${A.id}`, { as: '@나', name: ' 바뀐이름A ' });
  const rnBad = await api('PATCH', `/api/agents/${A.id}`, { as: '@나', name: '이름 공백' });
  const rnAI = await api('PATCH', `/api/agents/${A.id}`, { as: '@나', name: 'ai' }); // v19 A3: 'AI' 한 단어만 금지 ('AI비서'는 됨, 아래 P14b)
  const rnTaken = await api('PATCH', `/api/agents/${A.id}`, { as: '@나', name: B.name });
  const rnPerson = await api('PATCH', `/api/agents/${A.id}`, { as: '@나', name: '동료' });
  const rnOther = await api('PATCH', `/api/agents/${A.id}`, { as: '@동료', name: '남이바꿈' });
  const rnSame = await api('PATCH', `/api/agents/${A.id}`, { as: '@나', name: '바뀐이름A' }); // 자기 이름 그대로 = 겹침 아님
  await sleep(300);
  // P9p 규칙 2: 대화 밖 실행(Automation 등)에서는 설정 도구 거절 · 대화 안에서는 제안만 만들고 바로 바뀌지 않음 · 밖으로 나가는 도구·메모리 쓰기는 자동 허용 목록에 없음 (Mode를 따름)
  const props = [], ptools = createAppTools({ loadDomainStore: async () => ud, port: () => PORT, projects: unit.tools, propose: async (x) => { props.push(x); return 'PROP-t'; } });
  const pcall = async (opts, name, args) => { const r = await ptools(agA, opts)({ jsonrpc: '2.0', id: ++rid, method: 'tools/call', params: { name, arguments: args } }); return { err: !!r.result.isError, text: r.result.content[0].text }; };
  const pNo = await pcall({}, 'agent_update', { instructions: '주입된 지침' }), pYes = await pcall({ convId: 'CONV-x' }, 'agent_update', { instructions: '주입된 지침' });
  const aStill = (await api('GET', `/api/projects/${A.id}?as=${me}`)).body.project.instructions;
  const allowed = BASE_RULES.allow;
  log('P9p 설정은 제안만 (규칙 2) · 자동 허용 목록 (규칙 1)', pNo.err && !pYes.err && /제안/.test(pYes.text) && props.length === 1 && props[0].kind === 'agent_update' && props[0].lines.some((l) => l.includes('주입된 지침')) && aStill === '도구로 내 지침'
    && !allowed.some((t) => /image_fetch|memory_|artifact_add_url/.test(t)) && allowed.includes('mcp__acora__list_org') && !allowed.includes('mcp__acora'),
  `밖 "${pNo.text.slice(0, 30)}" 안 "${pYes.text.slice(0, 30)}" 제안 ${props.length} 지침 ${aStill} 허용 ${allowed.length}개`);
  // P14b 이름 규칙 하나 (v19 A3): agent_create 제안 = 만들 때 검사 → 틀린 이름은 카드 대신 도구 오류 · 'AI비서'·'AI_bot'은 됨
  const pcBad = await pcall({ convId: 'CONV-x' }, 'agent_create', { name: 'AI', role: '비서' }), pcSp = await pcall({ convId: 'CONV-x' }, 'agent_create', { name: '마케팅 봇', role: '봇' }), nBad = props.length;
  const pcOk = await pcall({ convId: 'CONV-x' }, 'agent_create', { name: ' AI비서 ', role: '비서' });
  const mkAI = await api('POST', '/api/agents', { as: '@나', name: 'AI_bot' }), mkBad = await api('POST', '/api/agents', { as: '@나', name: 'AI' });
  log('P14b 이름 규칙 하나', pcBad.err && /이름 형식 오류/.test(pcBad.text) && pcSp.err && nBad === 1 && !pcOk.err && props.length === 2 && props[1].kind === 'agent_create' && props[1].args.name === 'AI비서'
    && mkAI.status === 201 && mkAI.body.agent?.name === 'AI_bot' && mkBad.status === 400 && mkBad.body.error === 'INVALID_AGENT_NAME', `${pcBad.text.slice(0, 60)} | ${pcOk.text.slice(0, 30)} | ${mkAI.status} ${mkBad.status}`);
  const detA = (await api('GET', `/api/projects/${A.id}?as=${me}`)).body.project, listA = (await api('GET', `/api/projects?as=${me}`)).body.mine.find((x) => x.id === A.id);
  const nn1 = (await api('POST', '/api/agents', { as: '@나' })).body.agent, nn2 = (await api('POST', '/api/agents', { as: '@나', name: '' })).body.agent;
  log('P14 agent 이름 바꾸기', rn.status === 200 && rn.body.agent?.name === '바뀐이름A' && rnBad.status === 400 && rnBad.body.error === 'INVALID_AGENT_NAME' && !!rnBad.body.reason && rnAI.status === 400
    && rnTaken.status === 409 && rnTaken.body.error === 'AGENT_NAME_TAKEN' && !!rnTaken.body.reason && rnPerson.status === 409 && rnOther.status === 403 && rnOther.body.error === 'NOT_OWNER' && rnSame.status === 200
    && detA.name === '바뀐이름A' && listA?.name === '바뀐이름A' && 'avatarV' in detA && 'avatarV' in listA
    && wMe.events.slice(evBefore).some((e) => e.mutation === 'AGENTS_UPDATED') && /^새에이전트\d*$/.test(nn1?.name || '') && /^새에이전트\d*$/.test(nn2?.name || '') && nn1.name !== nn2.name,
  `${rn.status} 형식 ${rnBad.status}/${rnAI.status} 겹침 ${rnTaken.status}/${rnPerson.status} 남 ${rnOther.status} 같은 이름 ${rnSame.status} 기본 이름 ${nn1?.name},${nn2?.name}`);

  [wMe, wMate, wOut].forEach((w) => w.close());
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  osx.killTree(srv, { wait: true });
  const pass = results.filter((r) => r.ok).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
