// Workflow 서버 시험 (Claude 안 씀: agent 노드는 WORKFLOW_AGENT_MOCK=1 가짜). CRUD · 검사 400 · 주인만 · 수동 실행 · 대시보드 덮어씀 · 파일 · 알림 SSE · 예약(가짜 시각) · 실패 알림
// 사용: node tests/workflow_api.mjs   (PORT=4315 기본, 빈 저장소 + 시험용 사람 @지훈. TEST_DIR로 임시 폴더 지정)
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200) throw new Error('실서버 포트 금지');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-workflow-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
const STORE = path.join(DIR, 'store.json');
const seed = { version: 1, people: [{ handle: '@나', name: '나' }] };
seed.people = [...(seed.people || []).filter((p) => p.handle !== '@지훈'), { handle: '@지훈', name: '지훈' }];
fs.writeFileSync(STORE, JSON.stringify(seed));
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, ms = 5000) => { for (let t = 0; t < ms; t += 200) { if (await fn()) return true; await sleep(200); } return !!(await fn()); };
let srv = null, srvLog = '', srvOut = '';
let stepMs = '1000'; // A14 단계 상한 시험용. A17부터는 넉넉히 (명령 단계 PowerShell 시작이 느린 PC 대비)
const UI_SECRET = 'ui-' + Math.random().toString(36).slice(2) + Date.now().toString(36); // 바탕화면 앱이 서버에 넘기는 화면 비밀값 흉내 (승인 머리 X-Acora-UI)
const startSrv = (secret = UI_SECRET) => { // A17 이전 시험에서 다시 띄움 (서버 1개씩). secret '' = 일반 서버 모드 (승인 거절)
  srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ...(secret ? { ACORA_UI_SECRET: secret } : {}),
    LLM_PREWARM: '0', CLAUDE_BIN: path.join(DIR, 'no-claude.exe'), APP_AUTO_EXIT_MS: '0', WORKFLOW_AGENT_MOCK: '1', WORKFLOW_TEST_HOOKS: '1', WORKFLOW_AGENT_MOCK_MS: '1500', WORKFLOW_STEP_TIMEOUT_MS: stepMs } });
  srv.stderr.on('data', (d) => { srvLog += d; }); srv.stdout.on('data', (d) => { srvOut += d; });
};
const stopSrv = async () => { try { execSync(`taskkill /pid ${srv.pid} /T /F`, { stdio: 'ignore' }); } catch {} for (let i = 0; i < 40; i++) { try { await fetch(BASE + '/api/canvases'); } catch { return; } await sleep(250); } };
const waitSrv = async () => { for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/canvases')).ok) return; } catch {} await sleep(250); } };
startSrv();
const api = async (method, p, body, headers = {}) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { text: t }; } return { status: r.status, body: j, headers: r.headers }; };
function win(as) { // SSE 창 흉내
  const w = { events: [] }, ctl = new AbortController(); w.close = () => ctl.abort();
  fetch(`${BASE}/api/events?originId=t${encodeURIComponent(as)}&as=${encodeURIComponent(as)}`, { signal: ctl.signal }).then(async (r) => {
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
    for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value);
      let i; while ((i = buf.indexOf('\n\n')) >= 0) { const f = buf.slice(0, i); buf = buf.slice(i + 2); if (f.startsWith('data: ')) w.events.push(JSON.parse(f.slice(6))); } }
  }).catch(() => {});
  return w;
}
const ME = '@나', OTHER = '@지훈';
const pad = (x) => String(x).padStart(2, '0');

try {
  await waitSrv();
  const me = win(ME), other = win(OTHER);
  const pj = (await api('POST', '/api/agents', { as: ME, name: 'WF시험' + Date.now().toString(36).slice(-4), role: 'workflow 시험', visibility: 'public' })).body.agent;
  const pjOther = (await api('POST', '/api/agents', { as: OTHER, name: 'WF남' + Date.now().toString(36).slice(-4), role: '남의 프로젝트', visibility: 'public' })).body.agent;
  await sleep(300);
  const example = (dashId) => ({
    nodes: [
      { id: 'when', type: 'trigger.schedule', config: { mode: 'daily', at: '09:00' } },
      { id: 'go', type: 'trigger.manual' },
      { id: 'get', type: 'fetch', config: { mode: 'sample', path: '$.failedPayments' } },
      { id: 'has', type: 'condition', config: { left: '$.length', op: 'gt', right: 0 } },
      { id: 'sum', type: 'agent', config: { projectId: pj.id, prompt: '결제 실패 고객 {{get.length}}명 요약: {{$}}' } },
      { id: 'dash', type: 'save.dashboard', config: { projectId: pj.id, title: '결제 실패 요약', ...(dashId ? { dashboardId: dashId } : {}) } },
      { id: 'file', type: 'save.file', config: { format: 'csv', name: '결제실패' } },
      { id: 'ping', type: 'notify', config: { message: '결제 실패 {{get.length}}건 요약을 저장했어요' } },
    ],
    edges: [
      { from: ['when', 'out'], to: ['get', 'run'] }, { from: ['go', 'out'], to: ['get', 'run'] }, { from: ['get', 'result'], to: ['has', 'in'] },
      { from: ['has', 'true'], to: ['sum', 'in'] }, { from: ['has', 'true'], to: ['file', 'in'] }, { from: ['sum', 'out'], to: ['dash', 'in'] }, { from: ['dash', 'out'], to: ['ping', 'in'] },
    ],
  });

  // A1 CRUD: 만들기(빈 것 · 예시) · 목록은 주인 것만 · 보기 · 이름·켜기 고치기
  const e0 = await api('POST', '/api/workflows', { as: ME, name: '빈 것' });
  const c1 = await api('POST', '/api/workflows', { as: ME, name: '결제 실패 알림', flow: example() });
  const W = c1.body.workflow;
  const listMe = (await api('GET', `/api/workflows?as=${encodeURIComponent(ME)}`)).body.workflows, listOther = (await api('GET', `/api/workflows?as=${encodeURIComponent(OTHER)}`)).body.workflows;
  const got = await api('GET', `/api/workflows/${W.id}?as=${encodeURIComponent(ME)}`);
  const up = await api('PUT', `/api/workflows/${W.id}`, { as: ME, name: '결제 실패 알림 v2' });
  const stored = JSON.parse(fs.readFileSync(STORE, 'utf8')).workflows.find((w) => w.id === W.id);
  log('A1 CRUD', e0.status === 201 && e0.body.workflow.flow.nodes.length === 0 && c1.status === 201 && W.owner === ME && W.enabled === false && W.flow.nodes.length === 8
    && listMe.some((w) => w.id === W.id && w.triggers.join() === '매일 09:00,수동') && !listOther.some((w) => w.id === W.id) && got.body.workflow.id === W.id
    && up.body.workflow.name === '결제 실패 알림 v2' && stored?.name === '결제 실패 알림 v2', `${c1.status} 목록 ${listMe.length}/${listOther.length}`);

  // A2 검사 400: 순환 · 모르는 종류 · 남의 프로젝트 · 필수 칸 · 고치기도 같음 · 없는 사람
  const bad = async (flow) => (await api('POST', '/api/workflows', { as: ME, name: 'x', flow })).body;
  const b1 = await bad({ nodes: [{ id: 'a', type: 'map', config: { map: { x: '$' } } }, { id: 'b', type: 'map', config: { map: { x: '$' } } }], edges: [{ from: ['a', 'out'], to: ['b', 'in'] }, { from: ['b', 'out'], to: ['a', 'in'] }] });
  const b2 = await bad({ nodes: [{ id: 'a', type: 'exec' }], edges: [] });
  const b3 = await bad({ nodes: [{ id: 'a', type: 'agent', config: { projectId: pjOther.id, prompt: 'x' } }], edges: [] });
  const b4 = await bad({ nodes: [{ id: 'a', type: 'save.file', config: {} }], edges: [] });
  const b5 = await api('PUT', `/api/workflows/${W.id}`, { as: ME, flow: { nodes: [{ id: 'a', type: 'trigger.schedule', config: { mode: 'every', hours: 0 } }], edges: [] } });
  const b6 = await api('POST', '/api/workflows', { as: '@없음', name: 'x' });
  const all400 = [b1, b2, b3, b4].every((b) => b.error === 'INVALID_FLOW') && b5.status === 400 && b5.body.error === 'INVALID_FLOW' && b6.status === 400;
  log('A2 검사 400', all400 && /순환/.test(b1.reason) && /내 agent가 아님/.test(b3.reason), [b1, b2, b3, b4, b5.body].map((b) => b.reason).join(' | '));

  // A3 주인만: 남이 보기·고치기·실행·기록·파일·지우기 403, 없는 것 404
  const o = encodeURIComponent(OTHER);
  const forb = await Promise.all([api('GET', `/api/workflows/${W.id}?as=${o}`), api('PUT', `/api/workflows/${W.id}`, { as: OTHER, name: 'h' }), api('POST', `/api/workflows/${W.id}/run`, { as: OTHER }),
    api('GET', `/api/workflows/${W.id}/runs?as=${o}`), api('GET', `/api/workflows/${W.id}/files?as=${o}`), api('DELETE', `/api/workflows/${W.id}?as=${o}`)]);
  const nf = await api('GET', `/api/workflows/WF-none?as=${encodeURIComponent(ME)}`);
  log('A3 주인만', forb.every((r) => r.status === 403 && r.body.error === 'NOT_OWNER') && nf.status === 404, forb.map((r) => r.status).join(','));

  // A4 수동 실행: fetch → 조건 참 → agent(가짜) → 대시보드 새로 만듦 → 알림, + CSV 파일. 노드에 대시보드 id 기억 → 두 번째 실행은 같은 대시보드에 덮어씀 (버전 기록 없음)
  const run1 = (await api('POST', `/api/workflows/${W.id}/run`, { as: ME, wait: true })).body.run;
  const w1 = (await api('GET', `/api/workflows/${W.id}?as=${encodeURIComponent(ME)}`)).body.workflow;
  const dashId = JSON.parse(run1.steps.find((s) => s.node === 'dash').out).dashboardId; // 기억은 workflow_state.json에 (연결도는 그대로)
  const flowKept = !('dashboardId' in w1.flow.nodes.find((n) => n.id === 'dash').config) && JSON.parse(fs.readFileSync(path.join(DIR, 'workflow_state.json'), 'utf8')).dash[`${W.id}:dash`] === dashId;
  const run2 = (await api('POST', `/api/workflows/${W.id}/run`, { as: ME, wait: true })).body.run;
  const db = dashId && (await api('GET', `/api/dashboards/${dashId}?as=${encodeURIComponent(ME)}`)).body;
  const order = run1.steps.map((s) => s.node).join(',');
  log('A4 수동 실행·대시보드 덮어씀', run1.status === 'ok' && run1.trigger === 'manual' && order === 'go,get,has,sum,dash,ping,file' && !!dashId && flowKept && JSON.parse(run2.steps.find((s) => s.node === 'dash').out).dashboardId === dashId
    && run2.status === 'ok' && db?.dashboard?.versionCount === 1 && db.dashboard.versions.length === 1 && db.dashboard.versions[0].by === 'workflow'
    && fs.readdirSync(path.join(DIR, 'dashboards', dashId)).join() === 'v1.html' && db.html.includes('[가짜 agent') && db.html.includes('최더미')
    && run1.steps.every((s) => typeof s.ms === 'number' && s.in !== undefined), `${order} · ${dashId} 기록 ${db?.dashboard?.versions?.length}`);
  // A4b agent 단계: 대화를 만들지 않음 · 출력은 {text}만 (뒤 단계 참조 유지) · 한 일 요약은 기록 단계의 log [{kind, name?, summary}] (가짜 모드 1개)
  const sum1 = run1.steps.find((s) => s.node === 'sum'), sumOut = JSON.parse(sum1.out);
  const convs4 = (await api('GET', `/api/convs?as=${encodeURIComponent(ME)}`)).body.convs || [];
  const runs4 = (await api('GET', `/api/workflows/${W.id}/runs?as=${encodeURIComponent(ME)}`)).body.runs || [];
  const st4 = JSON.parse(fs.readFileSync(STORE, 'utf8'));
  log('A4b agent 단계 대화 없음·기록 log', Object.keys(sumOut).join() === 'text' && /^\[가짜 agent/.test(sumOut.text)
    && Array.isArray(sum1.log) && sum1.log.length === 1 && sum1.log[0].kind === 'tool' && typeof sum1.log[0].summary === 'string'
    && runs4.find((r) => r.id === run1.id)?.steps.find((s) => s.node === 'sum')?.log?.length === 1
    && !convs4.some((c) => /^Workflow: /.test(c.title)) && !(st4.convs || []).some((c) => c.workflowId === W.id),
  `out ${Object.keys(sumOut)} · log ${JSON.stringify(sum1.log)?.slice(0, 80)} · 대화 ${convs4.length}`);

  // A5 파일: workflow_out/<id>/<시각>-결제실패.csv, 머리줄 + 2행, 목록·내려받기, 경로 조작 거부
  const files = (await api('GET', `/api/workflows/${W.id}/files?as=${encodeURIComponent(ME)}`)).body;
  const f0 = files.files[0];
  const onDisk = f0 && fs.readFileSync(path.join(DIR, 'workflow_out', W.id, f0.name), 'utf8');
  const dl = f0 && await api('GET', `/api/workflows/${W.id}/files/${encodeURIComponent(f0.name)}?as=${encodeURIComponent(ME)}`);
  const trav = await api('GET', `/api/workflows/${W.id}/files/${encodeURIComponent('..\\..\\app_store.json')}?as=${encodeURIComponent(ME)}`);
  const lines = (onDisk || '').replace(/^﻿/, '').trim().split(/\r\n/);
  log('A5 결과 파일', files.files.length === 2 && /^\d{8}-\d{6}-결제실패(-\d+)?\.csv$/.test(f0.name) && lines[0] === 'customerId,name,plan,date,amount,reason' && lines.length === 3
    && dl.status === 200 && /attachment/.test(dl.headers.get('content-disposition')) && trav.status >= 400 && path.resolve(files.dir) === path.resolve(DIR, 'workflow_out', W.id),
  `${f0?.name} · ${lines[0]} · ${lines.length}줄 · 경로조작 ${trav.status}`);

  // A6 알림: SSE는 주인 창에만, 알림 목록·안 읽음 수·읽음 처리
  await sleep(300);
  const myN = me.events.filter((e) => e.type === 'WORKFLOW_NOTICE'), otherN = other.events.filter((e) => e.type === 'WORKFLOW_NOTICE' || e.type === 'WORKFLOW_RUN');
  const nl = (await api('GET', `/api/workflows/notices?as=${encodeURIComponent(ME)}`)).body;
  await api('POST', '/api/workflows/notices/read', { as: ME });
  const nl2 = (await api('GET', `/api/workflows/notices?as=${encodeURIComponent(ME)}`)).body;
  log('A6 알림 SSE', myN.length === 2 && myN[0].notice.text === '결제 실패 2건 요약을 저장했어요' && otherN.length === 0 && me.events.some((e) => e.type === 'WORKFLOW_RUN' && e.status === 'ok')
    && nl.unread === 2 && nl2.unread === 0, `내 알림 ${myN.length} · 남 ${otherN.length} · 안 읽음 ${nl.unread}→${nl2.unread}`);

  // A7 예약(가짜 시각): 꺼져 있으면 안 돎 → 켜면 그 분에 1회, 같은 분 다시 불러도 1회, 다른 시각은 안 돎
  const at = new Date(2026, 10, 23, 9, 0, 5), hm = `${pad(at.getHours())}:${pad(at.getMinutes())}`;
  const t0 = (await api('POST', '/api/workflows/_tick', { now: at.toISOString() })).body.ran;
  await api('PUT', `/api/workflows/${W.id}`, { as: ME, enabled: true });
  const t1 = (await api('POST', '/api/workflows/_tick', { now: at.toISOString() })).body.ran;
  const t2 = (await api('POST', '/api/workflows/_tick', { now: new Date(at.getTime() + 20000).toISOString() })).body.ran;
  const t3 = (await api('POST', '/api/workflows/_tick', { now: new Date(at.getTime() + 3600000).toISOString() })).body.ran;
  const runs = (await api('GET', `/api/workflows/${W.id}/runs?as=${encodeURIComponent(ME)}`)).body.runs;
  log('A7 예약 (가짜 시각)', hm === '09:00' && t0 === 0 && t1 === 1 && t2 === 0 && t3 === 0 && runs[0].trigger === 'schedule' && runs[0].steps[0].node === 'when' && runs[0].status === 'ok' && runs.length === 3,
    `${t0}/${t1}/${t2}/${t3} · 기록 ${runs.length}`);

  // A8 실패: 없는 경로 → 그 갈래만 멈춤, 실행 status error, 주인에게 실패 알림
  const bw = (await api('POST', '/api/workflows', { as: ME, name: '실패 시험', flow: { nodes: [{ id: 'go', type: 'trigger.manual' }, { id: 'get', type: 'fetch', config: { mode: 'sample', path: '$.없는칸' } }, { id: 'n2', type: 'notify', config: { message: '옆 갈래' } }],
    edges: [{ from: ['go', 'out'], to: ['get', 'run'] }, { from: ['go', 'out'], to: ['n2', 'in'] }] } })).body.workflow;
  const before = me.events.length;
  const r8 = (await api('POST', `/api/workflows/${bw.id}/run`, { as: ME, wait: true })).body.run;
  await sleep(300);
  const errN = me.events.slice(before).filter((e) => e.type === 'WORKFLOW_NOTICE' && e.notice.level === 'error');
  const noTrig = (await api('POST', `/api/workflows/${e0.body.workflow.id}/run`, { as: ME, wait: true })).body.run;
  log('A8 실패 격리·알림', r8.status === 'error' && r8.steps.find((s) => s.node === 'get').status === 'error' && /PATH_NOT_FOUND/.test(r8.steps.find((s) => s.node === 'get').error)
    && r8.steps.find((s) => s.node === 'n2').status === 'ok' && errN.length === 1 && errN[0].notice.text === "실행 실패 — '가져오기' 단계: 그 경로에 값이 없어요." && noTrig.status === 'error' && /트리거/.test(noTrig.error),
  `${r8.steps.map((s) => `${s.node}:${s.status}`).join(',')} · 알림 ${errN[0]?.notice.text}`);

  // A9 지우기: 목록에서 빠지고 기록도 정리, 다른 출처의 쓰기는 거부(공통)
  const xo = await fetch(`${BASE}/api/workflows/${bw.id}`, { method: 'PUT', headers: { 'content-type': 'application/json', origin: 'http://evil.example' }, body: JSON.stringify({ as: ME, name: 'x' }) });
  const del = await api('DELETE', `/api/workflows/${bw.id}?as=${encodeURIComponent(ME)}`);
  const after = (await api('GET', `/api/workflows?as=${encodeURIComponent(ME)}`)).body.workflows;
  const st = JSON.parse(fs.readFileSync(path.join(DIR, 'workflow_state.json'), 'utf8'));
  log('A9 지우기', xo.status === 403 && del.status === 200 && !after.some((w) => w.id === bw.id) && !st.runs[bw.id] && !!st.runs[W.id], `${xo.status} ${del.status}`);

  // A11 놓친 예약: 서버가 꺼져 있던 것처럼 시각을 건너뛰면 늦게 돌리지 않고 경고 알림 1번, 예약 표시는 파일에 남음(재시작해도 두 번 안 돎)
  const b11 = me.events.length;
  const t11 = (await api('POST', '/api/workflows/_tick', { now: new Date(2026, 10, 25, 8, 0, 0).toISOString() })).body.ran;
  const t11b = (await api('POST', '/api/workflows/_tick', { now: new Date(2026, 10, 25, 8, 0, 20).toISOString() })).body.ran;
  await sleep(300);
  const miss = me.events.slice(b11).filter((e) => e.type === 'WORKFLOW_NOTICE' && /놓침/.test(e.notice.text) && e.notice.workflowId === W.id);
  const st11 = JSON.parse(fs.readFileSync(path.join(DIR, 'workflow_state.json'), 'utf8'));
  log('A11 놓친 예약 알림·예약 표시 저장', t11 === 0 && t11b === 0 && miss.length === 1 && /2026-11-24 09:00/.test(miss[0].notice.text) && st11.fired[`${W.id}:when`] === '2026-11-24 09:00', `${miss.map((e) => e.notice.text).join(' | ')}`);

  // A12 갈래가 합쳐져 저장 노드에 두 번 와도 대시보드는 하나 (같은 실행에서 두 번 덮어씀), /api/domain 자체가 없음 (독립 앱)
  const dm = (await api('POST', '/api/workflows', { as: ME, name: '다이아몬드', flow: { nodes: [{ id: 'go', type: 'trigger.manual' }, { id: 'a', type: 'map', config: { map: { text: 'A' } } }, { id: 'b', type: 'map', config: { map: { text: 'B' } } }, { id: 'd', type: 'save.dashboard', config: { projectId: pj.id } }],
    edges: [{ from: ['go', 'out'], to: ['a', 'in'] }, { from: ['go', 'out'], to: ['b', 'in'] }, { from: ['a', 'out'], to: ['d', 'in'] }, { from: ['b', 'out'], to: ['d', 'in'] }] } })).body.workflow;
  const r12 = (await api('POST', `/api/workflows/${dm.id}/run`, { as: ME, wait: true })).body.run;
  const outs = r12.steps.filter((s) => s.node === 'd').map((s) => JSON.parse(s.out));
  const domStatus = (await api('GET', '/api/domain')).status;
  log('A12 합쳐진 갈래·도메인 숨김', outs.length === 2 && outs[0].dashboardId === outs[1].dashboardId && !('v' in outs[1]) && domStatus === 404, JSON.stringify(outs));

  // A12d 저장 단계 '데이터에 추가' (mode data-add, [라]): 받은 목록을 고른 아티팩트 데이터 칸에 행으로 · key가 같은 행은 건너뜀 · 화면(HTML)은 그대로
  //      검사: data-add인데 아티팩트 없음 400 · 모르는 mode 400
  const qd = encodeURIComponent(ME);
  const dd = (await api('POST', `/api/projects/${pj.id}/dashboards`, { as: ME, kind: 'html', title: '고객 기록', html: '<p>고객 기록</p>' })).body.dashboard;
  const daFlow = (cfg) => ({ nodes: [{ id: 'go', type: 'trigger.manual' }, { id: 'get', type: 'fetch', config: { mode: 'sample', path: '$.customers' } }, { id: 'd', type: 'save.dashboard', config: { projectId: pj.id, ...cfg } }],
    edges: [{ from: ['go', 'out'], to: ['get', 'run'] }, { from: ['get', 'result'], to: ['d', 'in'] }] });
  const da = (await api('POST', '/api/workflows', { as: ME, name: '고객 쌓기', flow: daFlow({ dashboardId: dd.id, mode: 'data-add', key: 'id' }) })).body.workflow;
  const daOut = async () => { const run = (await api('POST', `/api/workflows/${da.id}/run`, { as: ME, wait: true })).body.run; const s = run.steps.find((x) => x.node === 'd'); return s?.out ? JSON.parse(s.out) : { error: s?.error }; };
  const da1 = await daOut(), da2 = await daOut();
  const daRows = (await api('GET', `/api/dashboards/${dd.id}/data?as=${qd}`)).body.rows || [];
  const daHtml = (await api('GET', `/api/dashboards/${dd.id}?as=${qd}`)).body.html;
  const daNoDash = await api('POST', '/api/workflows', { as: ME, name: 'x', flow: daFlow({ mode: 'data-add' }) });
  const daBadMode = await api('POST', '/api/workflows', { as: ME, name: 'x', flow: daFlow({ dashboardId: dd.id, mode: 'append' }) });
  log('A12d 저장 단계 데이터에 추가', da1.dashboardId === dd.id && da1.added === 6 && da1.skipped === 0 && da2.added === 0 && da2.skipped === 6
    && daRows.length === 6 && daRows.every((x) => typeof x._id === 'string' && x.id) && new Set(daRows.map((x) => x.id)).size === 6 && daHtml === '<p>고객 기록</p>'
    && da.flow.nodes.find((x) => x.id === 'd').config.mode === 'data-add' && daNoDash.status === 400 && daBadMode.status === 400,
    `${JSON.stringify(da1)} ${JSON.stringify(da2)} 행 ${daRows.length} ${daNoDash.status} ${daBadMode.status}`);

  // A13 '이 단계만 실행' POST /:id/step: 저장된 연결도로 조건까지만(뒤 노드 안 함) · 편집 중 연결도(실패 노드) · 트리거 없는 노드 = 받은 입력으로 · 입력 없음 = NO_INPUT
  //     기록 안 남음 · 남 403 · 없는 노드 400 · 깨진 연결도 400 · 다른 출처 403
  const runsBefore = (await api('GET', `/api/workflows/${W.id}/runs?as=${encodeURIComponent(ME)}`)).body.runs.length;
  const s1 = await api('POST', `/api/workflows/${W.id}/step`, { as: ME, node: 'has' });
  const failFlow = { nodes: [{ id: 'go', type: 'trigger.manual' }, { id: 'get', type: 'fetch', config: { mode: 'sample', path: '$.없는칸' } }], edges: [{ from: ['go', 'out'], to: ['get', 'run'] }] };
  const s2 = await api('POST', `/api/workflows/${W.id}/step`, { as: ME, node: 'get', flow: failFlow });
  const loneFlow = { nodes: [{ id: 'm', type: 'map', config: { map: { n: '$.x' } } }], edges: [] };
  const s3 = await api('POST', `/api/workflows/${W.id}/step`, { as: ME, node: 'm', flow: loneFlow, input: { x: 7 } });
  const s3b = await api('POST', `/api/workflows/${W.id}/step`, { as: ME, node: 'm', flow: loneFlow }); // 입력 안 보냄 → 방금 저장된 m의 입력 {x:7}
  const s4 = await api('POST', `/api/workflows/${W.id}/step`, { as: ME, node: 'm2', flow: { nodes: [{ id: 'm2', type: 'map', config: { map: { n: '$.x' } } }], edges: [] } });
  const s5 = await api('POST', `/api/workflows/${W.id}/step`, { as: OTHER, node: 'has' });
  const s6 = await api('POST', `/api/workflows/${W.id}/step`, { as: ME, node: 'nope' });
  const s7 = await api('POST', `/api/workflows/${W.id}/step`, { as: ME, node: 'a', flow: { nodes: [{ id: 'a', type: 'save.file', config: {} }], edges: [] } });
  const s8 = await fetch(`${BASE}/api/workflows/${W.id}/step`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://evil.example' }, body: JSON.stringify({ as: ME, node: 'has' }) });
  const runsAfter = (await api('GET', `/api/workflows/${W.id}/runs?as=${encodeURIComponent(ME)}`)).body.runs.length;
  const readJ = (f) => { try { return JSON.parse(fs.readFileSync(path.join(DIR, 'workflow_inputs', f), 'utf8')); } catch { return {}; } };
  const slotOk = !('m' in readJ(`${W.id}.json`)) && 'm' in readJ(`${W.id}.step.json`); // 단계 실행 입력은 step 칸에만 (저장 칸 안 덮음)
  const r1 = s1.body.run, r2 = s2.body.run, r3 = s3.body.run;
  log('A13 이 단계만 실행', s1.status === 200 && r1.status === 'ok' && r1.steps.map((s) => s.node).join(',') === 'go,get,has' && r1.steps.at(-1).port === 'true'
    && r2.status === 'error' && /PATH_NOT_FOUND/.test(r2.steps.find((s) => s.node === 'get').error)
    && r3.steps.length === 1 && JSON.parse(r3.steps[0].out).n === 7 && JSON.parse(s3b.body.run.steps[0].out).n === 7 && s4.body.run.steps[0].error === 'NO_INPUT'
    && s5.status === 403 && s6.status === 400 && s7.status === 400 && s7.body.error === 'INVALID_FLOW' && s8.status === 403 && runsAfter === runsBefore && slotOk,
  `${r1?.steps.map((s) => s.node)} · ${r2?.steps.map((s) => s.error)} · ${s4.body.run?.steps[0].error} · ${s5.status}/${s6.status}/${s7.status}/${s8.status} · 기록 ${runsBefore}→${runsAfter} · step 칸 ${slotOk}`);

  // A14 단계 실행 겹침·중지·시간 상한·저장된 입력 (가짜 agent 1.5초, 단계 상한 1초)
  //     단계 중 실행/단계 409 · 실행 중 단계 409 · 중지 → 남은 노드 안 함 · 상한 → STEP_TIMEOUT · 지우기 → 중지 · 트리거 없는 노드 = 마지막 실행의 원본 입력
  //     중지·상한 직후엔 돌던 agent가 끝날 때까지 409 (reason '앞 실행이 아직 끝나는 중이에요.')
  const agentFlow = { nodes: [{ id: 'go', type: 'trigger.manual' }, { id: 'sum', type: 'agent', config: { projectId: pj.id, prompt: '요약' } }, { id: 'ping', type: 'notify', config: { message: '중지시험알림' } }],
    edges: [{ from: ['go', 'out'], to: ['sum', 'in'] }, { from: ['sum', 'out'], to: ['ping', 'in'] }] };
  const aw = (await api('POST', '/api/workflows', { as: ME, name: '겹침 시험', flow: agentFlow })).body.workflow;
  const stepUrl = `/api/workflows/${aw.id}/step`;
  const t14 = Date.now();
  const pStep = api('POST', stepUrl, { as: ME, node: 'ping' });
  await sleep(200);
  const runWhileStep = await api('POST', `/api/workflows/${aw.id}/run`, { as: ME });
  const stepWhileStep = await api('POST', stepUrl, { as: ME, node: 'go' });
  const cancelR = await api('POST', `/api/workflows/${aw.id}/step/cancel`, { as: ME });
  const cancelled14 = await pStep, cancelMs = Date.now() - t14;
  const afterCancel = await api('POST', stepUrl, { as: ME, node: 'go' });
  await sleep(1600); // 멈춘 단계의 agent가 끝나도 알림 노드는 안 돎
  const noticeAfter = (await api('GET', `/api/workflows/notices?as=${encodeURIComponent(ME)}`)).body.notices.filter((n) => n.text === '중지시험알림').length;
  const runStarted = await api('POST', `/api/workflows/${aw.id}/run`, { as: ME });
  const stepWhileRun = await api('POST', stepUrl, { as: ME, node: 'go' });
  await poll(async () => !(await api('GET', `/api/workflows/${aw.id}/runs?as=${encodeURIComponent(ME)}`)).body.running, 5000);
  const tT = Date.now(), timeout14 = await api('POST', stepUrl, { as: ME, node: 'sum' }), timeoutMs = Date.now() - tT;
  const afterTimeout = await api('POST', stepUrl, { as: ME, node: 'go' });
  await sleep(700);
  const pDel = api('POST', stepUrl, { as: ME, node: 'sum' });
  await sleep(200);
  const del14 = await api('DELETE', `/api/workflows/${aw.id}?as=${encodeURIComponent(ME)}`);
  const delStep = await pDel;
  const loose = { nodes: W.flow.nodes, edges: example().edges.filter((e) => e.to[0] !== 'ping') }; // ping을 떼어 냄 → 트리거 없음
  const saved14 = await api('POST', `/api/workflows/${W.id}/step`, { as: ME, node: 'ping', flow: loose });
  const ps = saved14.body.run?.steps?.[0];
  log('A14 겹침·중지·상한·저장 입력', runWhileStep.status === 409 && stepWhileStep.status === 409 && cancelR.body.cancelled === true && cancelled14.body.run.status === 'cancelled' && cancelMs < 1000
    && afterCancel.status === 409 && /끝나는 중/.test(afterCancel.body.reason) && noticeAfter === 0 && runStarted.status === 202 && stepWhileRun.status === 409
    && timeout14.body.run.status === 'error' && timeout14.body.run.steps[0].error === 'STEP_TIMEOUT' && timeoutMs < 1450 && afterTimeout.status === 409 && /끝나는 중/.test(afterTimeout.body.reason)
    && del14.status === 200 && delStep.body.run?.status === 'cancelled' && !fs.existsSync(path.join(DIR, 'workflow_inputs', `${aw.id}.json`)) && !fs.existsSync(path.join(DIR, 'workflow_inputs', `${aw.id}.step.json`))
    && saved14.status === 200 && ps?.node === 'ping' && ps.status === 'ok' && /dashboardId/.test(ps.in),
  `${runWhileStep.status}/${stepWhileStep.status} 중지 ${cancelled14.body.run?.status} ${cancelMs}ms 직후 ${afterCancel.status}/${afterTimeout.status} · 알림 ${noticeAfter} · ${runStarted.status}/${stepWhileRun.status} · 상한 ${timeout14.body.run?.steps?.[0]?.error} ${timeoutMs}ms · 지우기 ${delStep.body.run?.status} · 저장 입력 ${ps?.status} ${ps?.in?.slice(0, 40)}`);

  // A10 말로 만들기: claude 없으면 2번 시도 후 422, 빈 문장 400
  const dr = await api('POST', '/api/workflows/draft', { as: ME, sentence: '매일 9시에 결제 실패 고객을 요약해서 알려줘' });
  const dr0 = await api('POST', '/api/workflows/draft', { as: ME, sentence: ' ' });
  log('A10 말로 만들기 (claude 없음)', dr.status === 422 && dr.body.error === 'DRAFT_FAILED' && dr.body.calls === 2 && dr0.status === 400, `${dr.status} ${dr.body.reason?.slice(0, 60)}`);

  // A15 소속 agent (agentId): 만들 때 지정 · 안 주면 기본 agent(한 번만 만들고 재사용) · 남의 agent 403 · 없는 agent 404 · 목록 ?agent= 거름 · 빈 projectId는 소속 agent로 채움 · PUT으로 옮김
  const org = async () => (await api('GET', `/api/org?as=${encodeURIComponent(ME)}`)).body.agents;
  const a1 = await api('POST', '/api/workflows', { as: ME, name: '소속 지정', agentId: pj.id, flow: { nodes: [{ id: 'go', type: 'trigger.manual' }, { id: 'ask', type: 'agent', config: { prompt: '안녕' } }], edges: [{ from: ['go', 'out'], to: ['ask', 'in'] }] } });
  const a2 = await api('POST', '/api/workflows', { as: ME, name: '소속 없음1' }), a3 = await api('POST', '/api/workflows', { as: ME, name: '소속 없음2' });
  const aOther = await api('POST', '/api/workflows', { as: ME, name: 'x', agentId: pjOther.id }), aNone = await api('POST', '/api/workflows', { as: ME, name: 'x', agentId: 'AG-없음' });
  const defs = (await org()).filter((a) => a.owner === ME && a.name === '기본agent');
  const byAgent = (await api('GET', `/api/workflows?as=${encodeURIComponent(ME)}&agent=${pj.id}`)).body.workflows;
  const all15 = (await api('GET', `/api/workflows?as=${encodeURIComponent(ME)}`)).body.workflows;
  const mv = await api('PUT', `/api/workflows/${a2.body.workflow.id}`, { as: ME, agentId: pj.id }), mvBad = await api('PUT', `/api/workflows/${a2.body.workflow.id}`, { as: ME, agentId: pjOther.id });
  const byAgent2 = (await api('GET', `/api/workflows?as=${encodeURIComponent(ME)}&agent=${pj.id}`)).body.workflows;
  log('A15 소속 agent', a1.status === 201 && a1.body.workflow.agentId === pj.id && a1.body.workflow.flow.nodes[1].config.projectId === pj.id
    && a2.status === 201 && defs.length === 1 && a2.body.workflow.agentId === defs[0].id && a3.body.workflow.agentId === defs[0].id
    && aOther.status === 403 && aOther.body.error === 'NOT_AGENT_OWNER' && aNone.status === 404 && aNone.body.error === 'AGENT_NOT_FOUND'
    && byAgent.some((w) => w.id === a1.body.workflow.id) && !byAgent.some((w) => w.id === a2.body.workflow.id) && byAgent.every((w) => w.agentId === pj.id)
    && all15.every((w) => typeof w.agentId === 'string') && mv.body.workflow?.agentId === pj.id && mvBad.status === 403 && byAgent2.some((w) => w.id === a2.body.workflow.id),
  `${a1.status} 기본 ${defs.length}개 남 ${aOther.status} 없음 ${aNone.status} 거름 ${byAgent.length}/${all15.length} 옮김 ${mv.status}/${mvBad.status}`);

  // A16 agent 지우기: Workflow가 있으면 409 AGENT_HAS_WORKFLOWS (이유 한국어), 없으면 200
  const delBusy = await api('DELETE', `/api/agents/${pj.id}?as=${encodeURIComponent(ME)}`);
  const lone = (await api('POST', '/api/agents', { as: ME, name: '빈agent' + Date.now().toString(36).slice(-4) })).body.agent;
  const delLone = await api('DELETE', `/api/agents/${lone.id}?as=${encodeURIComponent(ME)}`);
  log('A16 agent 지우기 막음', delBusy.status === 409 && delBusy.body.error === 'AGENT_HAS_WORKFLOWS' && /Automation이 \d+개/.test(delBusy.body.reason || '') && (await org()).some((a) => a.id === pj.id) && delLone.status === 200,
    `${delBusy.status} ${delBusy.body.reason} · 빈 것 ${delLone.status}`);
  // A16b 보드가 남은 agent도 409 AGENT_HAS_BOARDS (이유 한국어). 보드를 지우면 200
  const ab = (await api('POST', '/api/agents', { as: ME, name: '보드agent' + Date.now().toString(36).slice(-4) })).body.agent;
  const bd = (await api('POST', '/api/canvases', { as: ME, name: '지울 보드', agentId: ab.id })).body.canvas;
  const delB = await api('DELETE', `/api/agents/${ab.id}?as=${encodeURIComponent(ME)}`);
  await api('DELETE', `/api/canvases/${bd.id}`);
  const delB2 = await api('DELETE', `/api/agents/${ab.id}?as=${encodeURIComponent(ME)}`);
  log('A16b 보드 남은 agent 지우기 막음', delB.status === 409 && delB.body.error === 'AGENT_HAS_BOARDS' && /보드가 1개/.test(delB.body.reason || '') && delB2.status === 200,
    `${delB.status} ${delB.body.reason} · 보드 지운 뒤 ${delB2.status}`);
  me.close(); other.close();

  // A17 시작 때 이전: agentId 없는 Workflow → 노드가 쓰는 내 agent 하나면 그것, 아니면 기본agent (내 것은 재사용, 이름이 겹쳐 남의 것은 기본agent2 새로). 다시 시작해도 그대로
  await stopSrv();
  const st17 = JSON.parse(fs.readFileSync(STORE, 'utf8'));
  for (const w of st17.workflows) if ([W.id, a1.body.workflow.id, a3.body.workflow.id].includes(w.id)) delete w.agentId;
  const now17 = new Date().toISOString();
  st17.workflows.push({ id: 'WF-old-other', name: '옛 남의 것', owner: OTHER, flow: { nodes: [], edges: [] }, enabled: false, createdAt: now17, updatedAt: now17 });
  (st17.convs ||= []).push({ id: 'CONV-old-wf', title: 'Workflow: 옛것', projectId: pj.id, owner: ME, workflowId: W.id, createdAt: now17, updatedAt: now17 }); // 옛 방식 Workflow 전용 대화 (A17b)
  fs.writeFileSync(STORE, JSON.stringify(st17));
  const agentsBefore = st17.agents.length;
  stepMs = '20000'; srvOut = ''; startSrv(); await waitSrv();
  const wf17 = (await api('GET', `/api/workflows?as=${encodeURIComponent(ME)}`)).body.workflows, wfO = (await api('GET', `/api/workflows?as=${encodeURIComponent(OTHER)}`)).body.workflows;
  const s17 = JSON.parse(fs.readFileSync(STORE, 'utf8')), ag = (id) => s17.agents.find((a) => a.id === id);
  const oldOther = s17.workflows.find((w) => w.id === 'WF-old-other');
  const log17 = srvOut;
  await stopSrv(); srvOut = ''; startSrv(); await waitSrv();
  await api('GET', `/api/workflows?as=${encodeURIComponent(ME)}`); await sleep(300);
  const s17b = JSON.parse(fs.readFileSync(STORE, 'utf8'));
  log('A17 시작 때 이전', wf17.find((w) => w.id === W.id)?.agentId === pj.id && wf17.find((w) => w.id === a1.body.workflow.id)?.agentId === pj.id
    && wf17.find((w) => w.id === a3.body.workflow.id)?.agentId === defs[0].id
    && ag(oldOther.agentId)?.owner === OTHER && ag(oldOther.agentId)?.name === '기본agent2' && ag(oldOther.agentId)?.autoDefault === true && wfO.some((w) => w.id === 'WF-old-other' && w.agentId === oldOther.agentId)
    && s17.agents.length === agentsBefore + 1 && /이전: Automation/.test(log17)
    && s17b.agents.length === s17.agents.length && s17b.version === s17.version && !/이전:/.test(srvOut),
  `W→${ag(wf17.find((w) => w.id === W.id)?.agentId)?.name} 남→${ag(oldOther.agentId)?.name} agent ${agentsBefore}→${s17.agents.length}→${s17b.agents.length} 판 ${s17.version}/${s17b.version}`);

  // A17b 옛 'Workflow: …' 대화(workflowId 있음): 저장소엔 남고(데이터 이전 없음) 대화 목록에서는 숨김
  const convs17 = (await api('GET', `/api/convs?as=${encodeURIComponent(ME)}`)).body.convs || [];
  log('A17b 옛 Workflow 대화 숨김', !convs17.some((c) => c.id === 'CONV-old-wf') && s17b.convs.some((c) => c.id === 'CONV-old-wf'), `목록 ${convs17.length}개`);

  // A18 깨진 저장소에서 이전: null 항목·null 노드·연결도 없음·주인 없음·지워진 agent·남의 agent·두 agent를 쓰는 노드·남의 agent를 쓰는 노드
  //     + 사용자가 직접 만든 '기본agent'(autoDefault 없음)는 그 사람 것이니 재사용 (새 agent 안 만듦). 남은 Workflow는 모두 주인의 agent 소속
  await stopSrv();
  const THIRD = '@셋';
  const s18 = JSON.parse(fs.readFileSync(STORE, 'utf8'));
  s18.people.push({ handle: THIRD, name: '셋' });
  for (const a of s18.agents) if (a.autoDefault && a.name === '기본agent') a.name = '기본agent9'; // 이름 자리 비움 (autoDefault 표시는 그대로)
  const t18 = new Date().toISOString(), mkA = (id, name, extra = {}) => ({ id, name, owner: THIRD, role: '', folder: '', visibility: 'public', createdAt: t18, ...extra });
  s18.agents.push(mkA('AG-s-def', '기본agent'), mkA('AG-s-1', '셋하나'), mkA('AG-s-2', '셋둘'));
  const mkW = (id, extra) => ({ id, name: id, owner: THIRD, enabled: false, createdAt: t18, updatedAt: t18, flow: { nodes: [], edges: [] }, ...extra });
  const nAgent = (id, pid) => ({ id, type: 'agent', config: { projectId: pid, prompt: 'x' } });
  s18.workflows.push(null, 7, { id: 'WF-s-noowner', name: 'x' },
    mkW('WF-s-nullnode', { flow: { nodes: [null, nAgent('a', 'AG-s-1')], edges: [null] } }),
    mkW('WF-s-gone', { agentId: 'AG-지워짐' }),
    mkW('WF-s-otherowner', { agentId: pj.id }),
    mkW('WF-s-two', { flow: { nodes: [nAgent('a', 'AG-s-1'), nAgent('b', 'AG-s-2')], edges: [] } }),
    mkW('WF-s-refother', { flow: { nodes: [nAgent('a', pj.id)], edges: [] } }),
    mkW('WF-s-noflow', { flow: undefined }));
  fs.writeFileSync(STORE, JSON.stringify(s18));
  const ag18 = s18.agents.length;
  srvOut = ''; startSrv(); await waitSrv();
  const l18 = await api('GET', `/api/workflows?as=${encodeURIComponent(THIRD)}`), lMe = await api('GET', `/api/workflows?as=${encodeURIComponent(ME)}`);
  const s18b = JSON.parse(fs.readFileSync(STORE, 'utf8'));
  const by = Object.fromEntries((l18.body.workflows || []).map((w) => [w.id, w.agentId]));
  const owners = new Map(s18b.agents.filter(Boolean).map((a) => [a.id, a.owner]));
  const want = { 'WF-s-nullnode': 'AG-s-1', 'WF-s-gone': 'AG-s-def', 'WF-s-otherowner': 'AG-s-def', 'WF-s-two': 'AG-s-def', 'WF-s-refother': 'AG-s-def', 'WF-s-noflow': 'AG-s-def' };
  const nn = s18b.workflows.find((w) => w?.id === 'WF-s-nullnode');
  log('A18 깨진 저장소 이전', l18.status === 200 && lMe.status === 200 && Object.entries(want).every(([k, v]) => by[k] === v) && Object.keys(by).length === 6
    && s18b.workflows.every((w) => w && typeof w === 'object' && owners.get(w.agentId) === w.owner) && !s18b.workflows.some((w) => w.id === 'WF-s-noowner')
    && nn.flow.nodes.length === 1 && nn.flow.edges.length === 0 && s18b.agents.length === ag18 && !s18b.agents.find((a) => a.id === 'AG-s-def').autoDefault
    && /깨진 Automation 항목 뺌/.test(srvOut),
  `${l18.status} ${JSON.stringify(by)} agent ${ag18}→${s18b.agents.length}`);

  // A19 저장소에 workflows 칸이 없어도 시작·목록·만들기 됨
  await stopSrv();
  const s19 = JSON.parse(fs.readFileSync(STORE, 'utf8')); delete s19.workflows; fs.writeFileSync(STORE, JSON.stringify(s19));
  srvOut = ''; startSrv(); await waitSrv();
  const l19 = await api('GET', `/api/workflows?as=${encodeURIComponent(THIRD)}`);
  const c19 = await api('POST', '/api/workflows', { as: THIRD, name: '다시' });
  log('A19 workflows 칸 없음', l19.status === 200 && (l19.body.workflows || []).length === 0 && c19.status === 201 && c19.body.workflow.agentId === 'AG-s-def', `${l19.status} ${c19.status} ${c19.body.workflow?.agentId}`);

  // A20 명령 실행 단계: AI(앱 도구 머리 X-Origin-Id app-tools)가 만든 명령은 미승인 → NEEDS_APPROVAL · AI 규칙(http fetch·트리거 없음 거부) · 승인은 화면(Origin)만
  //     · 승인 뒤 실행·단계 실행 · 명령 바꾸면 승인 풀림(저장·저장 안 한 단계 실행 둘 다) · 종료 코드 오류 · 시간 초과 종료 · 없는 폴더 400
  const xAI = { 'x-origin-id': 'app-tools' }, xUI = { origin: BASE, 'x-acora-ui': UI_SECRET };
  const xcmdFlow = (cmd, extra = {}) => ({ nodes: [{ id: 'go', type: 'trigger.manual' }, { id: 'c', type: 'command', config: { cmd, ...extra } }], edges: [{ from: ['go', 'out'], to: ['c', 'in'] }] });
  const xrunW = async (id) => (await api('POST', `/api/workflows/${id}/run`, { as: THIRD, wait: true })).body.run;
  const xstepOf = (r) => r?.steps?.find((x) => x.node === 'c');
  const xai1 = await api('POST', '/api/workflows', { as: THIRD, name: 'AI 명령', flow: xcmdFlow('Write-Output "안녕 $((1+2))"') }, xAI);
  const A = xai1.body.workflow;
  const xaiHttp = await api('POST', '/api/workflows', { as: THIRD, name: 'x', flow: { nodes: [{ id: 'go', type: 'trigger.manual' }, { id: 'f', type: 'fetch', config: { mode: 'http', url: 'https://example.com' } }], edges: [{ from: ['go', 'out'], to: ['f', 'run'] }] } }, xAI);
  const xaiNoTrig = await api('POST', '/api/workflows', { as: THIRD, name: 'x', flow: { nodes: [{ id: 'c', type: 'command', config: { cmd: 'dir' } }], edges: [] } }, xAI);
  const xaiNoFlow = await api('POST', '/api/workflows', { as: THIRD, name: 'x' }, xAI);
  const xg0 = (await api('GET', `/api/workflows/${A.id}?as=${encodeURIComponent(THIRD)}`)).body.workflow;
  const xl0 = (await api('GET', `/api/workflows?as=${encodeURIComponent(THIRD)}`)).body.workflows.find((w) => w.id === A.id);
  const xr0 = await xrunW(A.id), xs0 = await api('POST', `/api/workflows/${A.id}/step`, { as: THIRD, node: 'c' });
  log('A20a AI가 만든 명령은 미승인', xai1.status === 201 && xg0.approval.c === false && xl0.needsApproval === 1 && xstepOf(xr0)?.error === 'NEEDS_APPROVAL' && xstepOf(xs0.body.run)?.error === 'NEEDS_APPROVAL'
    && xaiHttp.status === 400 && /http fetch/.test(xaiHttp.body.reason) && xaiNoTrig.status === 400 && /트리거/.test(xaiNoTrig.body.reason) && xaiNoFlow.status === 400,
  `${xai1.status} 승인 ${JSON.stringify(xg0.approval)} 실행 ${xstepOf(xr0)?.error} 단계 ${xstepOf(xs0.body.run)?.error} http ${xaiHttp.status} 트리거 ${xaiNoTrig.status} 빈 ${xaiNoFlow.status}`);
  const xapNoOrigin = await api('POST', `/api/workflows/${A.id}/approve`, { as: THIRD, node: 'c' });
  const xapNoKey = await api('POST', `/api/workflows/${A.id}/approve`, { as: THIRD, node: 'c' }, { origin: BASE }); // Origin만 흉내 (AI의 curl) → 거절
  const xapWrong = await api('POST', `/api/workflows/${A.id}/approve`, { as: THIRD, node: 'c' }, { origin: BASE, 'x-acora-ui': UI_SECRET + 'x' });
  const xapAI = await api('POST', `/api/workflows/${A.id}/approve`, { as: THIRD, node: 'c' }, { ...xUI, ...xAI });
  const xapBad = await api('POST', `/api/workflows/${A.id}/approve`, { as: THIRD, node: 'go' }, xUI);
  const xapOther = await api('POST', `/api/workflows/${A.id}/approve`, { as: ME, node: 'c' }, xUI);
  const xap = await api('POST', `/api/workflows/${A.id}/approve`, { as: THIRD, node: 'c' }, xUI);
  const xr1 = await xrunW(A.id), xs1 = await api('POST', `/api/workflows/${A.id}/step`, { as: THIRD, node: 'c' });
  const xo1 = JSON.parse(xstepOf(xr1)?.out || '{}');
  log('A20b 승인(화면만) 뒤 실행', xapNoOrigin.status === 403 && xapNoOrigin.body.error === 'HUMAN_ONLY' && xapNoKey.status === 403 && xapNoKey.body.error === 'HUMAN_ONLY' && xapWrong.status === 403 && xapAI.status === 403 && xapBad.status === 400 && xapOther.status === 403
    && xap.status === 200 && xap.body.approval.c?.ok === true && !!xap.body.approval.c.at && xstepOf(xr1)?.status === 'ok' && xo1.exitCode === 0 && /안녕 3/.test(xo1.stdout) && xstepOf(xs1.body.run)?.status === 'ok',
  `무출처 ${xapNoOrigin.status} 비밀값 없음 ${xapNoKey.status} 틀림 ${xapWrong.status} xAI ${xapAI.status} 잘못된 노드 ${xapBad.status} 남 ${xapOther.status} 승인 ${xap.status} 실행 ${xstepOf(xr1)?.status} ${JSON.stringify(xo1)}`);
  const xsUnsaved = await api('POST', `/api/workflows/${A.id}/step`, { as: THIRD, node: 'c', flow: xcmdFlow('Write-Output 바뀜') });
  const xpu = await api('PUT', `/api/workflows/${A.id}`, { as: THIRD, flow: xcmdFlow('Write-Output 바뀜') });
  const xr2 = await xrunW(A.id);
  const xpu2 = await api('PUT', `/api/workflows/${A.id}`, { as: THIRD, flow: xcmdFlow('Write-Output "안녕 $((1+2))"') }); // 되돌려도 다시 승인 필요
  log('A20c 명령 바뀌면 승인 풀림', xstepOf(xsUnsaved.body.run)?.error === 'NEEDS_APPROVAL' && xpu.status === 200 && xpu.body.workflow.approval.c === false && xstepOf(xr2)?.error === 'NEEDS_APPROVAL' && xpu2.body.workflow.approval.c === false,
  `저장 안 한 ${xstepOf(xsUnsaved.body.run)?.error} 저장 ${JSON.stringify(xpu.body.workflow?.approval)} 실행 ${xstepOf(xr2)?.error} 되돌림 ${JSON.stringify(xpu2.body.workflow?.approval)}`);
  const xmk = async (cmd, extra) => { const w = (await api('POST', '/api/workflows', { as: THIRD, name: 'c', flow: xcmdFlow(cmd, extra) })).body.workflow; await api('POST', `/api/workflows/${w.id}/approve`, { as: THIRD, node: 'c' }, xUI); return w; };
  const xwx = await xmk('Write-Error "망함"; exit 3'), xrx = await xrunW(xwx.id);
  const xwt = await xmk('Start-Sleep 20', { timeoutSec: 1 }), xt0 = Date.now(), xrt = await xrunW(xwt.id), xtms = Date.now() - xt0;
  const xnoDir = await api('POST', '/api/workflows', { as: THIRD, name: 'x', flow: xcmdFlow('dir', { cwd: path.join(DIR, '없는폴더') }) });
  const xokDir = await api('POST', '/api/workflows', { as: THIRD, name: 'x', flow: xcmdFlow('dir', { cwd: DIR }) });
  const xnts = (await api('GET', `/api/workflows/notices?as=${encodeURIComponent(THIRD)}`)).body.notices.filter((n) => n.workflowId === xwx.id);
  log('A20d 종료 코드·시간 초과·폴더', /^COMMAND_EXIT 3:/.test(xstepOf(xrx)?.error || '') && xnts[0]?.text === "실행 실패 — '명령 실행' 단계: 명령이 실패했어요 (종료 코드 3)."
    && xstepOf(xrt)?.error === 'COMMAND_TIMEOUT' && xtms < 10000 && xnoDir.status === 400 && /폴더가 없음/.test(xnoDir.body.reason) && xokDir.status === 201,
  `종료 ${xstepOf(xrx)?.error?.slice(0, 30)} 알림 ${xnts[0]?.text} 시간 ${xstepOf(xrt)?.error} ${xtms}ms 폴더 ${xnoDir.status}/${xokDir.status}`);

  // A20e 스크립트 내용 지문: .\run.ps1 승인 → 실행 ok → 파일 내용 바꿈 → NEEDS_APPROVAL + 까닭 문장 · 화면 확인용 스크립트 목록 · 시간 상한 바꾸면 승인 풀림
  const sdir = fs.mkdtempSync(path.join(os.tmpdir(), 'acora-scr-'));
  fs.writeFileSync(path.join(sdir, 'run.ps1'), 'Write-Output v1');
  const sw = (await api('POST', '/api/workflows', { as: THIRD, name: '스크립트', flow: xcmdFlow('.\\run.ps1', { cwd: sdir }) })).body.workflow;
  const sg0 = (await api('GET', `/api/workflows/${sw.id}?as=${encodeURIComponent(THIRD)}`)).body.workflow;
  const sap = await api('POST', `/api/workflows/${sw.id}/approve`, { as: THIRD, node: 'c' }, xUI);
  const sr1 = await xrunW(sw.id);
  fs.writeFileSync(path.join(sdir, 'run.ps1'), 'Write-Output v2-바뀜');
  const sg1 = (await api('GET', `/api/workflows/${sw.id}?as=${encodeURIComponent(THIRD)}`)).body.workflow;
  const sr2 = await xrunW(sw.id);
  const snt = (await api('GET', `/api/workflows/notices?as=${encodeURIComponent(THIRD)}`)).body.notices.filter((n) => n.workflowId === sw.id).pop();
  await api('POST', `/api/workflows/${sw.id}/approve`, { as: THIRD, node: 'c' }, xUI);
  const sr3 = await xrunW(sw.id);
  const spt = await api('PUT', `/api/workflows/${sw.id}`, { as: THIRD, flow: xcmdFlow('.\\run.ps1', { cwd: sdir, timeoutSec: 30 }) });
  log('A20e 스크립트 내용·시간 상한 지문', sap.status === 200 && (sg0.approvalScripts?.c?.files || []).length === 1 && sg0.approvalScripts.c.files[0].endsWith('run.ps1') && sg0.approvalScripts.c.detached === false && /v1/.test(JSON.parse(xstepOf(sr1)?.out || '{}').stdout || '')
    && sg1.approval.c === false && xstepOf(sr2)?.error === 'NEEDS_APPROVAL: 스크립트 내용이 바뀌어 다시 승인이 필요해요.' && /스크립트 내용이 바뀌어 다시 승인이 필요해요/.test(snt?.text || '')
    && /v2/.test(JSON.parse(xstepOf(sr3)?.out || '{}').stdout || '') && spt.body.workflow.approval.c === false,
  `승인 ${sap.status} 목록 ${JSON.stringify(sg0.approvalScripts)} 바뀐 뒤 ${JSON.stringify(sg1.approval)} 실행 ${xstepOf(sr2)?.error} 알림 ${snt?.text} 다시 ${xstepOf(sr3)?.status} 시간 ${JSON.stringify(spt.body.workflow?.approval)}`);

  // A20f 기본 폴더 = workflow_run/<id> (결과 파일 폴더 workflow_out과 따로) · 임시 .ps1은 데이터 폴더 cmd_tmp에서 지워짐
  const dw = await xmk('(Get-Location).Path');
  const dwr = await xrunW(dw.id), dout = (JSON.parse(xstepOf(dwr)?.out || '{}').stdout || '').trim();
  const tmpLeft = fs.existsSync(path.join(DIR, 'cmd_tmp')) ? fs.readdirSync(path.join(DIR, 'cmd_tmp')).length : -1;
  log('A20f 기본 실행 폴더·임시 파일', dout.toLowerCase() === path.join(DIR, 'workflow_run', dw.id).toLowerCase() && tmpLeft === 0, `폴더 ${dout} 임시 ${tmpLeft}`);

  // A20g 비밀값이 어디에도 안 나옴: index.html · Workflow GET · 앱 정보 · 서버 로그
  const pages = await Promise.all(['/', '/?mode=agent', `/api/workflows/${dw.id}?as=${encodeURIComponent(THIRD)}`, '/api/app/info', `/api/workflows?as=${encodeURIComponent(THIRD)}`].map(async (u) => (await fetch(BASE + u)).text()));
  log('A20g 비밀값 노출 없음', pages.every((t) => !t.includes(UI_SECRET)) && !srvLog.includes(UI_SECRET) && !srvOut.includes(UI_SECRET), `${pages.map((t) => t.length)}`);

  // A20h 일반 서버 모드(비밀값 없음): 승인 자체를 거절 (한국어 까닭)
  await stopSrv(); startSrv(''); await waitSrv();
  const nap = await api('POST', `/api/workflows/${A.id}/approve`, { as: THIRD, node: 'c' }, { origin: BASE, 'x-acora-ui': UI_SECRET });
  log('A20h 비밀값 없는 서버는 승인 거절', nap.status === 403 && nap.body.error === 'DESKTOP_ONLY' && nap.body.reason === '바탕화면 앱에서만 승인할 수 있어요.', `${nap.status} ${nap.body.error} ${nap.body.reason}`);

  // A21 WORKFLOW_STEP SSE: 단계마다 run → ok/error 순서, 주인 창에만 (느린 가짜 agent로 run 상태가 보임)
  const stOk = (await api('POST', '/api/workflows', { as: ME, name: '진행 알림', flow: { nodes: [{ id: 'go', type: 'trigger.manual' }, { id: 'ag', type: 'agent', config: { projectId: pj.id, prompt: '한 줄' } }, { id: 'nt', type: 'notify', config: { message: '끝' } }],
    edges: [{ from: ['go', 'out'], to: ['ag', 'in'] }, { from: ['ag', 'out'], to: ['nt', 'in'] }] } })).body.workflow;
  const stBad = (await api('POST', '/api/workflows', { as: ME, name: '진행 실패', flow: { nodes: [{ id: 'go', type: 'trigger.manual' }, { id: 'bad', type: 'command', config: { cmd: 'Write-Output x' } }],
    edges: [{ from: ['go', 'out'], to: ['bad', 'in'] }] } })).body.workflow;
  me.close(); other.close(); const me2 = win(ME), other2 = win(OTHER); await sleep(400); // A20h에서 서버를 다시 띄웠으므로 SSE 창도 새로 연결
  const seq = (win_, wid) => win_.events.filter((e) => e.type === 'WORKFLOW_STEP' && e.workflowId === wid).map((e) => `${e.node}:${e.state}`).join(',');
  const t0s = Date.now(); await api('POST', `/api/workflows/${stOk.id}/run`, { as: ME, wait: true }); const took = Date.now() - t0s;
  await api('POST', `/api/workflows/${stBad.id}/run`, { as: ME, wait: true }); await sleep(300);
  const okEv = me2.events.filter((e) => e.type === 'WORKFLOW_STEP' && e.workflowId === stOk.id);
  log('A21 WORKFLOW_STEP 순서·주인만', seq(me2, stOk.id) === 'go:ok,ag:run,ag:ok,nt:run,nt:ok' && took >= 1000 && okEv.find((e) => e.node === 'ag' && e.state === 'ok')?.ms >= 1000
    && /^go:ok,bad:run,bad:error$/.test(seq(me2, stBad.id)) && other2.events.every((e) => e.type !== 'WORKFLOW_STEP'),
  `${seq(me2, stOk.id)} | ${seq(me2, stBad.id)} | ${took}ms | 남 ${other2.events.filter((e) => e.type === 'WORKFLOW_STEP').length}`);
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  try { execSync(`taskkill /pid ${srv.pid} /T /F`, { stdio: 'ignore' }); } catch {}
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
