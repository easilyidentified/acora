// 프로젝트 페이지·대시보드·공유 서버 시험 (Claude 안 씀). 계약 docs/CONTRACT_project_dashboard_1121.md 5절
// + P15 앱 도구 workflow_*·board_* (AI가 Workflow·보드를 Acora 안에 만듦)
// 사용: node tests/project_flow.mjs   (포트 PORT=4315 기본, 빈 저장소 + 시험용 사람 @동료·@외부. TEST_DIR로 임시 폴더 지정 가능)
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createProjects } from '../server/agents/projects.mjs';
import { createAppTools, APP_MCP_ARGS } from '../server/agents/apptools.mjs';
import { artifactCsp } from '../shared/blockcsp.mjs';
import { withData } from '../shared/artifactData.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-project-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
const STORE = path.join(DIR, 'store.json');
const seed = { version: 1, people: [{ handle: '@나', name: '나' }] };
seed.people = [...(seed.people || []).filter((p) => !['@동료', '@외부'].includes(p.handle)), { handle: '@동료', name: '동료' }, { handle: '@외부', name: '외부' }];
fs.writeFileSync(STORE, JSON.stringify(seed));
const results = [];
const log = (k, ok, detail = '') => { results.push({ k, ok }); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR,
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
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/canvases')).ok) break; } catch {} await sleep(250); }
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

  // P3 메모리 (agent.folder와 무관하게 <dataDir>/agent_work/<id>/MEMORY.md)
  const m0 = (await api('GET', `/api/projects/${A.id}/memory?as=${me}`)).body;
  const mw = await api('PUT', `/api/projects/${A.id}/memory`, { as: '@나', text: '# 기억\n- 고객사 3곳' });
  const memFile = path.join(DIR, 'agent_work', A.id, 'MEMORY.md');
  const big = await api('PUT', `/api/projects/${A.id}/memory`, { as: '@나', text: 'x'.repeat(50 * 1024 + 1) });
  log('P3 메모리', m0.text === '' && mw.status === 200 && fs.readFileSync(memFile, 'utf8').includes('고객사 3곳') && !!mw.body.updatedAt && big.status === 400, `파일 ${memFile} 큰 글 ${big.status}`);

  // P4 자료 파일
  const up = await api('POST', `/api/projects/${A.id}/files`, { as: '@나', name: '../../evil/보고서.txt', base64: Buffer.from('안녕').toString('base64') });
  const fl = (await api('GET', `/api/projects/${A.id}/files?as=${me}`)).body;
  const ctxFile = path.join(DIR, 'agent_work', A.id, 'context', '보고서.txt');
  const del = await api('DELETE', `/api/projects/${A.id}/files/${encodeURIComponent('보고서.txt')}?as=${me}`);
  const del2 = await api('DELETE', `/api/projects/${A.id}/files/${encodeURIComponent('보고서.txt')}?as=${me}`);
  log('P4 자료', up.status === 201 && fl.length === 1 && fl[0].name === '보고서.txt' && fl[0].size === 6 && del.status === 200 && del2.status === 404 && !fs.existsSync(ctxFile),
    `올림 ${up.status} 이름 ${fl[0]?.name} 삭제 ${del.status}/${del2.status}`);
  await api('POST', `/api/projects/${A.id}/files`, { as: '@나', name: '자료.md', base64: Buffer.from('# 자료').toString('base64') }); // 다시 올려 둠 (멤버 403 확인용)

  // P5 대시보드 저장·버전·raw 헤더·조회수
  const h1 = '<!DOCTYPE html><html><body><h1>v1</h1></body></html>', h2 = h1.replace('v1', 'v2');
  const c1 = await api('POST', `/api/projects/${A.id}/dashboards`, { as: '@나', kind: 'html', title: '매출 현황', html: h1 });
  const dash = c1.body.dashboard;
  const dashFile = path.join(DIR, 'dashboards', dash.id, 'v1.html');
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
  // P5e 버전 기록 없음: 같은 id로 저장 = 덮어씀 (파일 하나, 기록 1개)
  const ow = await api('POST', `/api/projects/${A.id}/dashboards`, { as: '@나', kind: 'html', id: dash.id, html: h2 });
  const g2 = (await api('GET', `/api/dashboards/${dash.id}?as=${me}`)).body;
  const owFiles = fs.readdirSync(path.join(DIR, 'dashboards', dash.id));
  log('P5e 덮어써 저장', ow.status === 201 && ow.body.dashboard.id === dash.id && g2.html === h2 && g2.dashboard.versions.length === 1 && g2.dashboard.title === '매출 현황 (주간)'
    && owFiles.length === 1 && owFiles[0] === 'v1.html', `파일 ${owFiles.join(',')} 기록 ${g2.dashboard.versions.length}`);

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
    memPut: (await api('PUT', `/api/projects/${A.id}/memory`, { as: '@동료', text: 'x' })).status,
    files: (await api('GET', `/api/projects/${A.id}/files?as=${mate}`)).status,
    fileUp: (await api('POST', `/api/projects/${A.id}/files`, { as: '@동료', name: 'a.txt', base64: '' })).status,
    fileDel: (await api('DELETE', `/api/projects/${A.id}/files/${encodeURIComponent('자료.md')}?as=${mate}`)).status,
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
    memPut: await api('PUT', `/api/projects/${B.id}/memory`, { as: '@나', text: '해킹' }, XA),
    asstRole: await api('PATCH', `/api/agents/${A.id}`, { as: '@나', role: '비서가 바꿈' }, XS),
    asstMem: await api('PUT', `/api/projects/${A.id}/memory`, { as: '@나', text: '비서가 바꿈' }, XS),
  };
  const selfMem = await api('PUT', `/api/projects/${A.id}/memory`, { as: '@나', text: '# 기억\n- 고객사 3곳' }, XA);
  const longRole = await api('PATCH', `/api/agents/${B.id}`, { as: '@나', role: 'r'.repeat(300) });
  const bDet = (await api('GET', `/api/projects/${B.id}?as=${me}`)).body.project;
  log('P7b 남 역할·일정·지침·메모리 403', Object.values(nself).every((x) => x.status === 403 && x.body.error === 'NOT_SELF') && selfMem.status === 200 && !bDet.schedule && bDet.instructions === '사람이 바꿈'
    && longRole.body.agent?.role.length === 200, `${Object.entries(nself).map(([k, x]) => k + ' ' + x.status).join(' ')} 자기 메모리 ${selfMem.status} 역할 길이 ${longRole.body.agent?.role.length}`);

  // P7g 남의 자료·메모리·상세 읽기 (X-Agent-Id ≠ 대상) → 403 NOT_SELF. 자기 것은 200, 대시보드 목록은 예외(200)
  const XB = { 'X-Agent-Id': B.id }, fn = encodeURIComponent('자료.md');
  const rd = {
    list: await api('GET', `/api/projects/${A.id}/files?as=${me}`, null, XB),
    file: await api('GET', `/api/projects/${A.id}/files/${fn}?as=${me}`, null, XB),
    detail: await api('GET', `/api/projects/${A.id}?as=${me}`, null, XB),
    mem: await api('GET', `/api/projects/${A.id}/memory?as=${me}`, null, XB),
  };
  const ownFile = await api('GET', `/api/projects/${A.id}/files/${fn}?as=${me}`, null, XA), ownList = await api('GET', `/api/projects/${A.id}/files?as=${me}`, null, XA);
  const dashX = await api('GET', `/api/projects/${A.id}/dashboards?as=${me}`, null, XB);
  log('P7g 남 자료·메모리 읽기 403', Object.values(rd).every((x) => x.status === 403) && ownFile.status === 200 && ownList.status === 200 && dashX.status === 200,
    `${Object.entries(rd).map(([k, x]) => k + ' ' + x.status).join(' ')} 자기 ${ownFile.status}/${ownList.status} 대시보드 ${dashX.status}`);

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
  const badEnc = [await api('GET', `/api/projects/%E0%A4%A?as=${me}`), await api('DELETE', `/api/projects/${A.id}/files/%E0%A4%A?as=${me}`), await api('GET', `/api/dashboards/%E0%A4%A?as=${me}`)];
  log('P7e 깨진 인코딩 400', badEnc.every((x) => x.status === 400 && x.body.error === 'INVALID_NAME'), badEnc.map((x) => `${x.status} ${x.body.error}`).join(' / '));

  // P7f 윈도우 파일 이름: 예약 이름 400, 끝 점·공백 제거
  const upName = (n) => api('POST', `/api/projects/${A.id}/files`, { as: '@나', name: n, base64: Buffer.from('x').toString('base64') });
  const reserved = await Promise.all(['con', 'CON.txt', 'nul', 'aux.md', 'com1', 'lpt9.log', 'prn.', '. .'].map(upName));
  const trail = await upName('끝점.txt. . ');
  const okUp = await Promise.all(['console.txt', 'com.txt'].map(upName));
  log('P7f 윈도우 파일 이름', reserved.every((x) => x.status === 400 && x.body.error === 'INVALID_NAME') && trail.status === 201 && trail.body.file?.name === '끝점.txt' && okUp.every((x) => x.status === 201),
    `예약 ${reserved.map((x) => x.status).join(',')} 끝 점 → "${trail.body.file?.name}" 보통 이름 ${okUp.map((x) => x.status).join(',')}`);
  for (const n of ['끝점.txt', 'console.txt', 'com.txt']) await api('DELETE', `/api/projects/${A.id}/files/${encodeURIComponent(n)}?as=${me}`);

  // P8 SSE: 대시보드 변경은 주인·멤버 창에만
  const before = wOut.events.length;
  await api('POST', `/api/projects/${A.id}/dashboards`, { as: '@나', kind: 'html', title: 'SSE 시험', html: h1 });
  await sleep(500);
  const ev = (w) => w.events.filter((e) => e.type === 'DASHBOARD_UPDATED');
  log('P8 SSE 주인·멤버만', ev(wMe).length > 0 && ev(wMate).length > 0 && !ev(wOut).length && ev(wMe).at(-1).projectId === A.id && ev(wMe).at(-1).saved === true
    && ev(wMe).some((e) => e.dashboardId === dash.id && e.saved === false), // 제목만 바꿈(P5d)은 saved false → 화면이 iframe을 다시 읽지 않음
    `주인 ${ev(wMe).length} 멤버 ${ev(wMate).length} 외부 ${ev(wOut).length} (외부 받은 이벤트 ${wOut.events.length - before})`);

  // P9 agent 도구 (MCP tools/call 경로): 자기 프로젝트만. update_project는 실제 서버로 X-Agent-Id 전송
  const unitDir = path.join(DIR, 'unit'); fs.mkdirSync(unitDir, { recursive: true });
  let ud = { version: 1, people: [{ handle: '@나', name: '나' }], agents: [{ id: A.id, name: 'A', owner: '@나' }, { id: B.id, name: 'B', owner: '@나' }] };
  const unit = createProjects({ loadDomainStore: async () => ud, mutateDomain: async (fn) => { const dr = structuredClone(ud); const result = await fn(dr); dr.version++; ud = dr; return { domain: ud, result }; },
    broadcastSse: () => {}, sendSseTo: () => 0, dataDir: unitDir });
  const tools = createAppTools({ loadDomainStore: async () => ud, port: () => PORT, projects: unit.tools });
  let rid = 0;
  const tcall = async (agent, name, args) => { const r = await tools(agent)({ jsonrpc: '2.0', id: ++rid, method: 'tools/call', params: { name, arguments: args } }); return { err: !!r.result.isError, text: r.result.content[0].text }; };
  // 11-27 규칙 2: 설정 도구는 제안만 → 실제 반영은 사람이 [적용] (tools.applyProposal = 같은 도구 코드). 아래 시험은 적용 경로로 검사
  const tapply = async (agent, name, args) => { try { return { err: false, text: String(await tools.applyProposal({ kind: name, args, convId: null }, agent)) }; } catch (e) { return { err: true, text: e.message }; } };
  const agA = { id: A.id, name: 'A', owner: '@나' }, asst = { id: 'assistant', name: 'AI', owner: '@나' };
  const t1 = await tcall(agA, 'memory_write', { text: '첫 기억' }), t2 = await tcall(agA, 'memory_write', { text: '둘째 기억', mode: 'append' });
  const t3 = await tcall(agA, 'memory_read', {});
  const s1 = await tcall(agA, 'dashboard_save', { title: '도구 대시보드', html: h1 });
  const did = s1.text.match(/(DB-[\w-]+)/)?.[1];
  const s2 = await tcall(agA, 'dashboard_save', { title: '도구 대시보드', html: h2, id: did, note: '고침' });
  const sB = await tcall({ id: B.id, name: 'B', owner: '@나' }, 'dashboard_save', { title: 'x', html: h1, id: did }); // B가 A의 대시보드 id로 저장 시도
  const sU = await tcall(agA, 'dashboard_add_url', { title: 'x', url: 'http://localhost:4200' });
  const lst = JSON.parse((await tcall(agA, 'dashboard_list', {})).text);
  const afterS2 = fs.readFileSync(path.join(unitDir, 'dashboards', did, 'v1.html'), 'utf8');
  for (let i = 0; i < 5; i++) await unit.tools.dashSave(A.id, { title: 't', html: `<p>${i}</p>`, id: did }); // 저장마다 덮어씀
  const dx = ud.dashboards.find((x) => x.id === did), vfiles = fs.readdirSync(path.join(unitDir, 'dashboards', did));
  log('P9a 메모리·대시보드 도구', !t1.err && !t2.err && t3.text === '첫 기억\n둘째 기억' && /^저장: DB-[\w-]+/.test(s1.text) && s2.text.startsWith(`저장: ${did}`) && sB.err && sU.err
    && afterS2 === h2 && lst.length === 1 && lst[0].versionCount === 1 && dx.versions.length === 1 && dx.versions[0].by === 'agent' && vfiles.length === 1 && vfiles[0] === 'v1.html'
    && fs.readFileSync(path.join(unitDir, 'dashboards', did, 'v1.html'), 'utf8') === '<p>4</p>',
  `메모리 "${t3.text.replace('\n', '/')}" 저장 "${s1.text}" / "${s2.text}" 남의 id ${sB.text} 사설 ${sU.text} 기록 ${dx.versions.length}개 파일 ${vfiles.join(',')}`);
  // P9r 아티팩트 읽기 (앱 안 기능끼리 같은 원본): 내 것 읽기 · 남의 agent 것 거절 · Workflow 읽기 전용 도구 묶음에서도 됨
  const drd = await tcall(agA, 'dashboard_read', { id: did }), drdB = await tcall({ id: B.id, name: 'B', owner: '@나' }, 'dashboard_read', { id: did });
  const droR = await tools(agA, { readOnly: true })({ jsonrpc: '2.0', id: ++rid, method: 'tools/call', params: { name: 'dashboard_read', arguments: { id: did } } });
  log('P9r 아티팩트 읽기 도구', !drd.err && drd.text.startsWith(`[${did}]`) && drd.text.endsWith('<p>4</p>') && drdB.err && !droR.result.isError && droR.result.content[0].text.endsWith('<p>4</p>'),
    `내 것 ${drd.text.slice(0, 40)} / 남 ${drdB.text.slice(0, 40)} / 읽기전용 ${droR.result.content[0].text.slice(0, 40)}`);
  // P9m 서버 시작 때 옛 버전 정리 (한 번): 여러 버전 → 마지막 내용만 v1.html, 나머지 파일 삭제 · 마지막 파일이 없으면 남은 것 중 가장 큰 번호 · 파일 없음 → 기록 비움 · 두 번째 시작은 그대로
  const migDir = path.join(DIR, 'mig'), mdir = (id) => path.join(migDir, 'dashboards', id);
  const put = (id, files) => { fs.mkdirSync(mdir(id), { recursive: true }); for (const [n, t] of Object.entries(files)) fs.writeFileSync(path.join(mdir(id), n), t); };
  put('DB-m1', { 'v1.html': 'a', 'v2.html': 'b', 'v3.html': 'c' }); put('DB-m2', { 'v2.html': 'b2', 'v4.html': 'd2' }); put('DB-ok', { 'v1.html': 'ok' });
  const vs = (...ns) => ns.map((v) => ({ v, at: `2026-11-0${v}T00:00:00.000Z`, note: '', by: v === 3 ? 'agent' : 'human' }));
  let md = { version: 1, people: [{ handle: '@나', name: '나' }], agents: [{ id: 'AG-m', name: 'M', owner: '@나' }], dashboards: [
    { id: 'DB-m1', projectId: 'AG-m', title: 'm1', kind: 'html', versions: vs(1, 2, 3), updatedAt: 'x' },
    { id: 'DB-m2', projectId: 'AG-m', title: 'm2', kind: 'html', versions: vs(3, 5), updatedAt: 'x' }, // 마지막 v5 파일 없음 → v4
    { id: 'DB-m3', projectId: 'AG-m', title: 'm3', kind: 'html', versions: vs(1, 2), updatedAt: 'x' }, // 폴더 없음
    { id: 'DB-ok', projectId: 'AG-m', title: 'ok', kind: 'html', versions: vs(1), updatedAt: 'x' },
    { id: 'DB-u', projectId: 'AG-m', title: 'u', kind: 'url', url: 'https://example.com/', versions: [], updatedAt: 'x' }] };
  let mWrites = 0;
  const mk = () => createProjects({ loadDomainStore: async () => md, mutateDomain: async (fn) => { mWrites++; const dr = structuredClone(md); const result = await fn(dr); dr.version++; md = dr; return { domain: md, result }; },
    broadcastSse: () => {}, sendSseTo: () => 0, dataDir: migDir });
  await mk().ready;
  const mf = (id) => { try { return fs.readdirSync(mdir(id)).sort().join(','); } catch { return '-'; } }, mt = (id) => fs.readFileSync(path.join(mdir(id), 'v1.html'), 'utf8');
  const D = (id) => md.dashboards.find((x) => x.id === id);
  const mig1 = mf('DB-m1') === 'v1.html' && mt('DB-m1') === 'c' && D('DB-m1').versions.length === 1 && D('DB-m1').versions[0].v === 1 && D('DB-m1').versions[0].by === 'agent'
    && mf('DB-m2') === 'v1.html' && mt('DB-m2') === 'd2' && mf('DB-ok') === 'v1.html' && mt('DB-ok') === 'ok' && D('DB-m3').versions.length === 0 && D('DB-u').versions.length === 0;
  const w1 = mWrites, snap = JSON.stringify(md.dashboards);
  await mk().ready;
  log('P9m 옛 버전 정리 (한 번·다시 해도 같음)', mig1 && mWrites === w1 && JSON.stringify(md.dashboards) === snap && mf('DB-m1') === 'v1.html',
    `m1 ${mf('DB-m1')} m2 ${mf('DB-m2')} m3 기록 ${D('DB-m3').versions.length} 쓰기 ${w1}→${mWrites}`);
  const u1t = await tapply(agA, 'update_project', { id: B.id, instructions: 'x' });
  const u2t = await tapply(agA, 'update_project', { instructions: '도구로 내 지침' });
  const u3t = await tapply(asst, 'update_project', { id: A.id, instructions: 'x' });
  const u4t = await tcall(asst, 'memory_read', {}), u5t = await tcall(asst, 'dashboard_save', { title: 'x', html: h1 });
  const aNow = (await api('GET', `/api/projects/${A.id}?as=${me}`)).body.project.instructions, bNow = (await api('GET', `/api/projects/${B.id}?as=${me}`)).body.project.instructions;
  log('P9b update_project 자기만·기본 비서 제한', u1t.err && !u2t.err && u3t.err && u4t.err && u5t.err && aNow === '도구로 내 지침' && bNow === '사람이 바꿈',
    `남 "${u1t.text}" 자기 "${u2t.text}" 비서 지침 "${u3t.text}" 비서 메모리 "${u4t.text.slice(0, 30)}…" A=${aNow} B=${bNow}`);

  // P10 삭제: 폴더까지
  const dd = await api('DELETE', `/api/dashboards/${dash.id}?as=${me}`);
  const gone = await api('GET', `/api/dashboards/${dash.id}?as=${me}`);
  log('P10 대시보드 삭제', dd.status === 200 && gone.status === 404 && !fs.existsSync(path.join(DIR, 'dashboards', dash.id)), `${dd.status} → ${gone.status}`);

  // P12 url 대시보드·웹 카드 확인: IPv4 대응 IPv6·IPv4 호환·CGNAT·fec0·NAT64·숫자 IPv4 표기 거부 (server/netguard.mjs)
  const sneaky = ['http://[::ffff:127.0.0.1]:4200/', 'http://[::ffff:7f00:1]/', 'http://[::7f00:1]/', 'http://100.64.1.1/', 'http://[fec0::1]/', 'http://[64:ff9b::7f00:1]/', 'http://2130706433/', 'http://0.0.0.0/', 'http://[::ffff:a9fe:a9fe]/'];
  const sn = await Promise.all(sneaky.map((u) => api('POST', `/api/projects/${A.id}/dashboards`, { as: '@나', kind: 'url', title: 'x', url: u })));
  const wc = await Promise.all(sneaky.slice(0, 3).map((u) => api('GET', `/api/webcheck?url=${encodeURIComponent(u.replace(':4200', ':' + PORT))}`)));
  log('P12 사설 주소 우회 표기 거부', sn.every((r) => r.status === 400 && r.body.error === 'INVALID_URL') && wc.every((r) => r.body.embeddable === false), sneaky.filter((u, i) => sn[i].status !== 400).join(' '));

  // P11 데이터 위치: 임시 폴더에만 생김 (실데이터 폴더 아님)
  log('P11 임시 폴더에 저장', fs.existsSync(path.join(DIR, 'agent_work', A.id)) && fs.existsSync(path.join(DIR, 'dashboards')) && !fs.existsSync(path.join(ROOT, 'data', 'agent_work', A.id)), DIR);
  // P12 프로젝트 대화 실행 경로(페르소나에 메모리·자료 폴더, --add-dir)가 오류 없이 돎. claude 없음 → "작업 중 종료" 답
  const sent = await api('POST', `/api/convs/${conv.id}/messages`, { as: '@나', text: '안녕' });
  let rep = null;
  for (let i = 0; i < 20 && !rep; i++) { await sleep(300); rep = (await api('GET', `/api/convs/${conv.id}/messages?as=${me}`)).body.messages.find((m) => m.authorType === 'agent'); }
  log('P12 대화 실행 경로', sent.status === 201 && /작업 중 종료/.test(rep?.text || '') && !/TypeError|ReferenceError/.test(srvLog), `답 "${(rep?.text || '').slice(0, 40)}"`);
  // P12b Workflow agent 단계 = 대화 없는 1회성 턴 (가짜 아님: claude 없음 → 그 단계만 '작업 중 종료됨' 오류). 대화·글이 생기지 않음 · 대화 응답에 부분 답 칸(partial)
  const convsBefore = JSON.parse(fs.readFileSync(STORE, 'utf8')).convs.length;
  const wfA = (await api('POST', '/api/workflows', { as: '@나', name: '숨김실행', agentId: A.id, flow: { nodes: [{ id: 'go', type: 'trigger.manual' }, { id: 'ask', type: 'agent', config: { projectId: A.id, prompt: '요약' } }], edges: [{ from: ['go', 'out'], to: ['ask', 'in'] }] } })).body.workflow;
  const runA = wfA && (await api('POST', `/api/workflows/${wfA.id}/run`, { as: '@나', wait: true })).body.run;
  const askA = runA?.steps?.find((s) => s.node === 'ask');
  const stA = JSON.parse(fs.readFileSync(STORE, 'utf8'));
  const convMsgs = (await api('GET', `/api/convs/${conv.id}/messages?as=${me}`)).body;
  log('P12b Workflow agent 단계 대화 없음', askA?.status === 'error' && /작업 중 종료/.test(askA.error || '') && stA.convs.length === convsBefore && !stA.convs.some((c) => c.workflowId === wfA.id)
    && !(await api('GET', `/api/convs?as=${me}`)).body.convs.some((c) => /^Workflow: /.test(c.title)) && convMsgs.partial === '' && !/TypeError|ReferenceError/.test(srvLog),
  `단계 ${askA?.status} ${askA?.error?.slice(0, 30)} · 대화 ${convsBefore}→${stA.convs.length}`);
  if (wfA) await api('DELETE', `/api/workflows/${wfA.id}?as=${me}`); // 뒤 시험에 남지 않게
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
  // P13b agent 할당 (assign): 기존 내 agent로 옮김 · 이미 agent 대화 409 · 남의 agent 403 · 남의 대화 403
  const ac = (await api('POST', '/api/convs', { as: '@나' })).body.conv;
  const as403c = await api('POST', `/api/convs/${ac.id}/assign`, { as: '@동료', agentId: pr.body.agent.id });
  const as403a = await api('POST', `/api/convs/${ac.id}/assign`, { as: '@나', agentId: 'AG-없음' });
  const asOk = await api('POST', `/api/convs/${ac.id}/assign`, { as: '@나', agentId: pr.body.agent.id });
  const as409 = await api('POST', `/api/convs/${ac.id}/assign`, { as: '@나', agentId: pr.body.agent.id });
  log('P13b assign 성공 · 409 · 403', asOk.status === 200 && asOk.body.conv?.projectId === pr.body.agent.id && as409.status === 409 && as403c.status === 403 && as403a.status === 403,
    `${asOk.status} ${as409.status} ${as403c.status} ${as403a.status}`);

  // P14 agent 이름 바꾸기 (PATCH /api/agents/:id {name}): 성공 · 형식 위반 400 · 겹침 409 · 남 403 · 목록·상세에 반영 · AGENTS_UPDATED. 이름 없이 만들면 기본 이름 '새agent…'
  const evBefore = wMe.events.length;
  const rn = await api('PATCH', `/api/agents/${A.id}`, { as: '@나', name: ' 바뀐이름A ' });
  const rnBad = await api('PATCH', `/api/agents/${A.id}`, { as: '@나', name: '이름 공백' });
  const rnAI = await api('PATCH', `/api/agents/${A.id}`, { as: '@나', name: 'AI비서' });
  const rnTaken = await api('PATCH', `/api/agents/${A.id}`, { as: '@나', name: B.name });
  const rnPerson = await api('PATCH', `/api/agents/${A.id}`, { as: '@나', name: '동료' });
  const rnOther = await api('PATCH', `/api/agents/${A.id}`, { as: '@동료', name: '남이바꿈' });
  const rnSame = await api('PATCH', `/api/agents/${A.id}`, { as: '@나', name: '바뀐이름A' }); // 자기 이름 그대로 = 겹침 아님
  await sleep(300);
  // P9p 규칙 2: 대화 밖 실행(Automation 등)에서는 설정 도구 거절 · 대화 안에서는 제안만 만들고 바로 바뀌지 않음 · 밖으로 나가는 도구·메모리 쓰기는 자동 허용 목록에 없음 (Mode를 따름)
  const props = [], ptools = createAppTools({ loadDomainStore: async () => ud, port: () => PORT, projects: unit.tools, propose: async (x) => { props.push(x); return 'PROP-t'; } });
  const pcall = async (opts, name, args) => { const r = await ptools(agA, opts)({ jsonrpc: '2.0', id: ++rid, method: 'tools/call', params: { name, arguments: args } }); return { err: !!r.result.isError, text: r.result.content[0].text }; };
  const pNo = await pcall({}, 'update_project', { instructions: '주입된 지침' }), pYes = await pcall({ convId: 'CONV-x' }, 'update_project', { instructions: '주입된 지침' });
  const aStill = (await api('GET', `/api/projects/${A.id}?as=${me}`)).body.project.instructions;
  const allowed = APP_MCP_ARGS[APP_MCP_ARGS.indexOf('--allowedTools') + 1].split(',');
  log('P9p 설정은 제안만 (규칙 2) · 자동 허용 목록 (규칙 1)', pNo.err && !pYes.err && /제안/.test(pYes.text) && props.length === 1 && props[0].kind === 'update_project' && props[0].lines.some((l) => l.includes('주입된 지침')) && aStill === '도구로 내 지침'
    && !allowed.some((t) => /image_fetch|memory_write|dashboard_add_url/.test(t)) && allowed.includes('mcp__acora__list_org') && !allowed.includes('mcp__acora'),
  `밖 "${pNo.text.slice(0, 30)}" 안 "${pYes.text.slice(0, 30)}" 제안 ${props.length} 지침 ${aStill} 허용 ${allowed.length}개`);
  const detA = (await api('GET', `/api/projects/${A.id}?as=${me}`)).body.project, listA = (await api('GET', `/api/projects?as=${me}`)).body.mine.find((x) => x.id === A.id);
  const nn1 = (await api('POST', '/api/agents', { as: '@나' })).body.agent, nn2 = (await api('POST', '/api/agents', { as: '@나', name: '' })).body.agent;
  log('P14 agent 이름 바꾸기', rn.status === 200 && rn.body.agent?.name === '바뀐이름A' && rnBad.status === 400 && rnBad.body.error === 'INVALID_AGENT_NAME' && !!rnBad.body.reason && rnAI.status === 400
    && rnTaken.status === 409 && rnTaken.body.error === 'AGENT_NAME_TAKEN' && !!rnTaken.body.reason && rnPerson.status === 409 && rnOther.status === 403 && rnOther.body.error === 'NOT_OWNER' && rnSame.status === 200
    && detA.name === '바뀐이름A' && listA?.name === '바뀐이름A' && 'avatarV' in detA && 'avatarV' in listA
    && wMe.events.slice(evBefore).some((e) => e.mutation === 'AGENTS_UPDATED') && /^새agent\d*$/.test(nn1?.name || '') && /^새agent\d*$/.test(nn2?.name || '') && nn1.name !== nn2.name,
  `${rn.status} 형식 ${rnBad.status}/${rnAI.status} 겹침 ${rnTaken.status}/${rnPerson.status} 남 ${rnOther.status} 같은 이름 ${rnSame.status} 기본 이름 ${nn1?.name},${nn2?.name}`);

  // P15 앱 도구 Workflow·보드 (AI가 앱 밖 예약 대신 Acora 안에 만듦): 소속 기본값 = 이 agent · AI 규칙 검사 · 명령 단계는 미승인 · 답에 acora: 링크 안내
  const tflowKw = { nodes: [{ id: 'when', type: 'trigger.schedule', config: { mode: 'daily', at: '09:00' } }, { id: 'look', type: 'agent', config: { prompt: '키워드 순위 검색' } },
    { id: 'c', type: 'command', config: { cmd: 'Write-Output hi' } }], edges: [{ from: ['when', 'out'], to: ['look', 'in'] }, { from: ['look', 'out'], to: ['c', 'in'] }] };
  const twc = await tapply(agA, 'workflow_create', { name: '키워드 추적', flow: tflowKw });
  const twid = twc.text.match(/(WF-[\w-]+)/)?.[1];
  const twg = (await api('GET', `/api/workflows/${twid}?as=${me}`)).body.workflow;
  const twHttp = await tapply(agA, 'workflow_create', { name: 'x', flow: { nodes: [{ id: 'go', type: 'trigger.manual' }, { id: 'f', type: 'fetch', config: { mode: 'http', url: 'https://example.com' } }], edges: [{ from: ['go', 'out'], to: ['f', 'run'] }] } });
  const twOther = await tapply(agA, 'workflow_create', { name: 'x', agentId: B.id, flow: { nodes: [{ id: 'go', type: 'trigger.manual' }, { id: 'a', type: 'agent', config: { projectId: 'AG-남의것', prompt: 'x' } }], edges: [{ from: ['go', 'out'], to: ['a', 'in'] }] } });
  const twu = await tapply(agA, 'workflow_update', { id: twid, enabled: true });
  const twl = JSON.parse((await tcall(agA, 'workflow_list', { agentId: A.id })).text);
  const twAsst = await tapply(asst, 'workflow_create', { name: '비서가 만듦', flow: { nodes: [{ id: 'go', type: 'trigger.manual' }, { id: 'n', type: 'notify', config: { message: 'x' } }], edges: [{ from: ['go', 'out'], to: ['n', 'in'] }] } });
  log('P15a workflow 도구', !twc.err && /acora:wf\/WF-/.test(twc.text) && /승인/.test(twc.text) && twg?.agentId === A.id && twg.flow.nodes.find((n) => n.id === 'look').config.projectId === A.id && twg.approval?.c === false
    && twHttp.err && /http fetch/.test(twHttp.text) && twOther.err && !twu.err && /켜짐/.test(twu.text) && twl.some((w) => w.id === twid && w.enabled && w.needsApproval === 1 && w.link === `acora:wf/${twid}`) && !twAsst.err,
  `만듦 "${twc.text.split('\n')[0]}" http "${twHttp.text.slice(0, 40)}" 남 "${twOther.text.slice(0, 40)}" 켜기 "${twu.text.split('\n')[0]}" 비서 "${twAsst.text.split('\n')[0]}"`);
  const tbc = await tcall(agA, 'board_create', { name: '추적 보드' });
  const tbid = tbc.text.match(/(CV-[\w-]+)/)?.[1];
  const tbl = JSON.parse((await tcall(agA, 'board_list', { agentId: A.id })).text);
  const tbAsst = await tcall(asst, 'board_create', { name: 'x' }), tbOther = await tcall(agA, 'board_create', { name: 'x', agentId: 'AG-남의것' });
  log('P15b board 도구 (보드 agent 소속)', !tbc.err && /acora:board\/CV-/.test(tbc.text) && tbl.some((b) => b.id === tbid && b.agentId === A.id) && tbAsst.err && tbOther.err,
  `만듦 "${tbc.text.split('\n')[0]}" 목록 ${JSON.stringify(tbl).slice(0, 120)} 비서 "${tbAsst.text.slice(0, 30)}" 남 "${tbOther.text.slice(0, 30)}"`);

  [wMe, wMate, wOut].forEach((w) => w.close());
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  try { execSync(`taskkill /pid ${srv.pid} /T /F`, { stdio: 'ignore' }); } catch {}
  const pass = results.filter((r) => r.ok).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
