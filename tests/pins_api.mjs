// 고정(pin) 서버 시험 (Claude 안 씀): 고정·풀기 · 순서·중복 없음 · 값 검사 · 없는 대상 404 · 남의 대상 403 · 사람마다 따로 · 지운 대상은 읽을 때 걸러짐 · SSE PINS_UPDATED · 쓰기 규칙(JSON·같은 출처)
// 사용: node tests/pins_api.mjs   (포트 PORT=4315 기본, 빈 저장소. TEST_DIR로 임시 폴더 지정 가능)
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200) throw new Error('실서버 포트 금지');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-pins-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
const STORE = path.join(DIR, 'store.json');
fs.writeFileSync(STORE, JSON.stringify({ version: 1, people: [{ handle: '@나', name: '나' }, { handle: '@동료', name: '동료' }],
  canvases: [{ id: 'CV-free', name: '옛 자유 캔버스', nodes: [] }] }));
const results = [];
const log = (k, ok, detail = '') => { results.push({ k, ok }); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR,
  LLM_PREWARM: '0', CLAUDE_BIN: path.join(DIR, 'no-claude.exe'), APP_AUTO_EXIT_MS: '0', WORKFLOW_AGENT_MOCK: '1' } });
let srvLog = ''; srv.stderr.on('data', (d) => { srvLog += d; });
const api = async (method, p, body, headers = {}) => {
  const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const pin = (as, kind, id, pinned = true) => api('PUT', '/api/pins', { as, kind, id, pinned });
const pinsOf = async (as) => (await api('GET', `/api/pins?as=${encodeURIComponent(as)}`)).body.pins;
const key = (list) => (list || []).map((x) => `${x.kind}:${x.id}`).join();

// SSE: 그 사람 창에 오는 이벤트 모음
function listen(as) {
  const ac = new AbortController(), events = [];
  fetch(`${BASE}/api/events?as=${encodeURIComponent(as)}`, { signal: ac.signal }).then(async (r) => {
    const dec = new TextDecoder(); let buf = '';
    for await (const chunk of r.body) {
      buf += dec.decode(chunk, { stream: true });
      let i; while ((i = buf.indexOf('\n\n')) >= 0) { const frame = buf.slice(0, i); buf = buf.slice(i + 2); if (frame.startsWith('data: ')) try { events.push(JSON.parse(frame.slice(6))); } catch {} }
    }
  }).catch(() => {});
  return { events, close: () => ac.abort() };
}

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/canvases')).ok) break; } catch {} await sleep(250); }

  // 대상 만들기: 내 Workflow·보드 2개씩, 동료 Workflow·보드 1개씩
  const W1 = (await api('POST', '/api/workflows', { as: '@나', name: '고정 시험 1' })).body.workflow, W2 = (await api('POST', '/api/workflows', { as: '@나', name: '고정 시험 2' })).body.workflow;
  const B1 = (await api('POST', '/api/canvases', { as: '@나', name: '고정 보드 1' })).body.canvas, B2 = (await api('POST', '/api/canvases', { as: '@나', name: '고정 보드 2' })).body.canvas;
  const OW = (await api('POST', '/api/workflows', { as: '@동료', name: '동료 Workflow' })).body.workflow, OB = (await api('POST', '/api/canvases', { as: '@동료', name: '동료 보드' })).body.canvas;

  // P1 처음엔 빈 목록
  const g0 = await api('GET', '/api/pins?as=@나');
  log('P1 빈 목록', g0.status === 200 && g0.body.ok === true && Array.isArray(g0.body.pins) && g0.body.pins.length === 0, JSON.stringify(g0.body));

  // P2 고정: 고정한 순서대로, 같은 것 다시 고정해도 하나, GET도 같음 + SSE PINS_UPDATED (내 창에만)
  const meS = listen('@나'), otherS = listen('@동료'); await sleep(400);
  const p1 = await pin('@나', 'board', B1.id), p2 = await pin('@나', 'wf', W1.id), p3 = await pin('@나', 'board', B2.id), p4 = await pin('@나', 'board', B1.id);
  await sleep(400);
  const want = `board:${B1.id},wf:${W1.id},board:${B2.id}`;
  const sseMine = meS.events.filter((e) => e.type === 'PINS_UPDATED'), sseOther = otherS.events.filter((e) => e.type === 'PINS_UPDATED');
  meS.close(); otherS.close();
  log('P2 고정·순서·중복 없음·SSE', p1.status === 200 && key(p1.body.pins) === `board:${B1.id}` && p3.status === 200 && key(p4.body.pins) === want && key(await pinsOf('@나')) === want
    && sseMine.length === 4 && key(sseMine.at(-1).pins) === want && sseMine.at(-1).as === '@나' && sseOther.length === 0, `${key(p4.body.pins)} sse ${sseMine.length}/${sseOther.length}`);

  // P3 값 검사: kind · id · pinned · as (PUT·GET)
  const v1 = await pin('@나', 'dash', W1.id), v2 = await pin('@나', 'wf', ''), v3 = await api('PUT', '/api/pins', { as: '@나', kind: 'wf', id: W1.id, pinned: 'yes' });
  const v4 = await pin('@없음', 'wf', W1.id), v5 = await api('GET', '/api/pins?as=@없음'), v6 = await api('GET', '/api/pins');
  log('P3 값 검사 400', v1.status === 400 && v1.body.error === 'INVALID_KIND' && v2.status === 400 && v2.body.error === 'INVALID_ID' && v3.status === 400 && v3.body.error === 'INVALID_PINNED'
    && v4.status === 400 && v4.body.error === 'INVALID_AS' && v5.status === 400 && v6.status === 400, [v1, v2, v3, v4, v5, v6].map((r) => r.status).join());

  // P4 없는 대상 404 (옛 자유 캔버스도 없는 것으로 봄) · 남의 대상 403 · 실패해도 목록 그대로
  const n1 = await pin('@나', 'wf', 'WF-none'), n2 = await pin('@나', 'board', 'CV-none'), n3 = await pin('@나', 'board', 'CV-free');
  const f1 = await pin('@나', 'wf', OW.id), f2 = await pin('@나', 'board', OB.id);
  log('P4 없는 대상 404 · 남의 대상 403', n1.status === 404 && n1.body.error === 'WORKFLOW_NOT_FOUND' && n2.status === 404 && n2.body.error === 'CANVAS_NOT_FOUND' && n3.status === 404
    && f1.status === 403 && f1.body.error === 'NOT_OWNER' && f2.status === 403 && f2.body.error === 'NOT_OWNER' && key(await pinsOf('@나')) === want, [n1, n2, n3, f1, f2].map((r) => r.status).join());

  // P5 사람마다 따로: 동료는 자기 것만 고정, 내 목록과 섞이지 않음
  const o1 = await pin('@동료', 'board', OB.id);
  log('P5 사람마다 따로', o1.status === 200 && key(await pinsOf('@동료')) === `board:${OB.id}` && key(await pinsOf('@나')) === want, key(await pinsOf('@동료')));

  // P6 풀기: 목록에서 빠짐, 고정 안 된 것을 풀어도 200, 없는 대상도 풀 수 있음
  const u1 = await pin('@나', 'wf', W1.id, false), u2 = await pin('@나', 'wf', W2.id, false), u3 = await pin('@나', 'wf', 'WF-none', false);
  log('P6 풀기', u1.status === 200 && key(u1.body.pins) === `board:${B1.id},board:${B2.id}` && u2.status === 200 && u3.status === 200 && key(await pinsOf('@나')) === `board:${B1.id},board:${B2.id}`,
    `${u1.status} ${key(u1.body.pins)} ${u2.status} ${u3.status}`);

  // P7 지운 대상은 읽을 때 걸러짐: 보드·Workflow를 지우면 GET에서 빠짐 (다음 PUT 때 저장소에서도 정리)
  await pin('@나', 'wf', W2.id);
  const dB = await api('DELETE', `/api/canvases/${B2.id}`), dW = await api('DELETE', `/api/workflows/${W2.id}?as=${encodeURIComponent('@나')}`);
  const afterDel = await pinsOf('@나');
  await pin('@나', 'wf', W1.id);
  const stored = JSON.parse(fs.readFileSync(STORE, 'utf8')).pins?.['@나'] || [];
  log('P7 지운 대상 걸러짐', dB.status === 200 && dW.status === 200 && key(afterDel) === `board:${B1.id}` && key(stored) === `board:${B1.id},wf:${W1.id}`, `${dB.status} ${dW.status} ${key(afterDel)} 저장 ${key(stored)}`);

  // P8 다른 agent로 옮겨도 내 것이면 고정 그대로 (보드 주인 = agent 주인)
  const ag = (await api('POST', '/api/agents', { as: '@나', name: '고정담당' })).body.agent;
  const mv = await api('PUT', `/api/canvases/${B1.id}`, { as: '@나', agentId: ag.id });
  log('P8 옮겨도 고정 유지', mv.status === 200 && key(await pinsOf('@나')).includes(`board:${B1.id}`), `${mv.status}`);

  // P9 쓰기 규칙: 다른 출처 403 · JSON 아님 415
  const bo = await api('PUT', '/api/pins', { as: '@나', kind: 'wf', id: W1.id, pinned: false }, { origin: 'http://evil.example' });
  const nj = await fetch(BASE + '/api/pins', { method: 'PUT', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ as: '@나', kind: 'wf', id: W1.id, pinned: false }) });
  log('P9 쓰기 규칙', bo.status === 403 && bo.body.error === 'BAD_ORIGIN' && nj.status === 415 && key(await pinsOf('@나')).includes(`wf:${W1.id}`), `${bo.status} ${nj.status}`);
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  try { execSync(`taskkill /pid ${srv.pid} /T /F`, { stdio: 'ignore' }); } catch {}
  const pass = results.filter((r) => r.ok).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
