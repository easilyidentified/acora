// 격자 보드(canvas.mode 'grid') 서버 시험 (Claude 안 씀). dash 칸 · w/h patch · 범위 고정 · 12칸 상한 · mode 값 검사 · 옛 자유 캔버스 숨김(데이터는 그대로)
// + 보드 소속(agentId): 시작 때 이전(깨진 항목 포함) · 만들기 · ?agent=·?as= 거르기 · 옮기기 (G10~G13)
// 사용: node tests/grid_api.mjs   (포트 PORT=4315 기본, 빈 저장소. TEST_DIR로 임시 폴더 지정 가능)
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAppTools } from '../server/agents/apptools.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-grid-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
const STORE = path.join(DIR, 'store.json');
const FREE = [{ id: 'CV-free', name: '옛 자유 캔버스', nodes: [{ id: 'n1', kind: 'memo', x: 0, y: 0, data: { text: 'x' } }] }]; // 옛 협업툴 데이터를 가져온 경우 대비 (G6)
// 이전 시험(G13)용: 소속 없는 보드 · 주인 없이 남의 agent를 가리키는 보드 · 지워진 agent를 가리키는 보드 · 칸 목록이 깨진 보드 · 깨진 항목(null, 숫자, id 없는 보드, 배열)
const OLD = [{ id: 'CV-old', name: '옛 보드', mode: 'grid', nodes: [] }, { id: 'CV-mate', name: '동료 보드', mode: 'grid', nodes: [], agentId: 'AG-mate' },
  { id: 'CV-lost', name: '잃은 보드', mode: 'grid', nodes: [], owner: '@동료', agentId: 'AG-gone' }, { id: 'CV-badnodes', name: '칸 깨짐', mode: 'grid', nodes: 'x' }, null, 5, { mode: 'grid', name: 'id 없음' }, [1]];
fs.writeFileSync(STORE, JSON.stringify({ version: 1, people: [{ handle: '@나', name: '나' }, { handle: '@동료', name: '동료' }],
  agents: [{ id: 'AG-mate', name: '동료agent', owner: '@동료', createdAt: '2026-11-01T00:00:00Z' }], canvases: [...FREE, ...OLD] }));
const results = [];
const log = (k, ok, detail = '') => { results.push({ k, ok }); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR,
  LLM_PREWARM: '0', CLAUDE_BIN: path.join(DIR, 'no-claude.exe'), APP_AUTO_EXIT_MS: '0' } });
let srvLog = ''; srv.stderr.on('data', (d) => { srvLog += d; });
const api = async (method, p, body) => {
  const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const ops = (id, list) => api('POST', `/api/canvases/${id}/ops`, { ops: list });
const dash = (id, x, y, w, h, dashboardId = 'DB-x') => ({ id, kind: 'dash', x, y, w, h, data: { dashboardId } });

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/canvases')).ok) break; } catch {} await sleep(250); }

  // G1 mode: 'grid'만 받음, 없어도 보드 (옛 자유 캔버스는 더 만들지 않음)
  const g = await api('POST', '/api/canvases', { mode: 'grid' });
  const plain = await api('POST', '/api/canvases', { name: '이름만' });
  const bad = await api('POST', '/api/canvases', { name: 'x', mode: 'free' });
  const G = g.body.canvas;
  log('G1 mode', g.status === 201 && G.mode === 'grid' && G.name === '새 보드' && plain.status === 201 && plain.body.canvas.mode === 'grid' && plain.body.canvas.name === '이름만' && bad.status === 400 && bad.body.error === 'INVALID_MODE',
    `grid ${g.status} plain ${plain.status} bad ${bad.status}`);

  // G2 dash 칸 추가 (격자 보드만), w·h 유지
  const a = await ops(G.id, [{ op: 'add', node: dash('T1', 0, 0, 4, 3, 'DB-1') }]);
  const t1 = a.body.canvas.nodes.find((n) => n.id === 'T1');
  log('G2 dash 추가', t1 && t1.kind === 'dash' && t1.w === 4 && t1.h === 3 && t1.data.dashboardId === 'DB-1', JSON.stringify(t1));

  // G3 patch x·y·w·h
  const pt = (await ops(G.id, [{ op: 'patch', id: 'T1', x: 5, y: 2, w: 6, h: 4 }])).body.canvas.nodes.find((n) => n.id === 'T1');
  log('G3 w/h patch', pt.x === 5 && pt.y === 2 && pt.w === 6 && pt.h === 4 && pt.data.dashboardId === 'DB-1', JSON.stringify(pt));

  // G4 범위 고정: w·h 1~12, x 0~(12-w), y ≥ 0 (추가·patch 모두)
  const c1 = (await ops(G.id, [{ op: 'add', node: dash('T2', 30, -5, 99, 0) }])).body.canvas.nodes.find((n) => n.id === 'T2');
  const c2 = (await ops(G.id, [{ op: 'patch', id: 'T1', x: -3, y: -1, w: 0, h: 50 }])).body.canvas.nodes.find((n) => n.id === 'T1');
  const c3 = (await ops(G.id, [{ op: 'add', node: dash('T3', 10, 1, 6, 2) }])).body.canvas.nodes.find((n) => n.id === 'T3');
  const c4 = (await ops(G.id, [{ op: 'patch', id: 'T3', x: 11, w: 3 }])).body.canvas.nodes.find((n) => n.id === 'T3');
  log('G4 범위 고정', c1.x === 0 && c1.y === 0 && c1.w === 12 && c1.h === 1 && c2.x === 0 && c2.y === 0 && c2.w === 1 && c2.h === 12
    && c3.x === 6 && c3.w === 6 && c4.x === 9 && c4.w === 3, `${JSON.stringify(c1)} ${JSON.stringify(c2)} ${JSON.stringify(c3)} ${JSON.stringify(c4)}`);

  // G5 12칸 상한 (ops 추가 · PUT 통째 저장)
  const many = Array.from({ length: 12 }, (_, i) => ({ op: 'add', node: dash('M' + i, 0, 10 + i, 2, 2) }));
  const after = (await ops(G.id, many)).body.canvas.nodes.filter((n) => n.kind === 'dash');
  const put = await api('PUT', `/api/canvases/${G.id}`, { nodes: Array.from({ length: 15 }, (_, i) => dash('P' + i, 0, i, 2, 2)) });
  log('G5 12칸 상한', after.length === 12 && after.some((n) => n.id === 'T1') && put.body.canvas.nodes.filter((n) => n.kind === 'dash').length === 12, `ops ${after.length} put ${put.body.canvas.nodes.length}`);

  // G7 격자 보드엔 dash만 (ops 추가 · PUT 통째 저장)
  const g7 = await api('POST', '/api/canvases', { mode: 'grid', name: '보드7', nodes: [{ id: 'm1', kind: 'memo', x: 0, y: 0, data: { text: 'x' } }, dash('d1', 0, 0, 4, 3)] });
  const G7 = g7.body.canvas;
  const g7a = (await ops(G7.id, [{ op: 'add', node: { id: 'm2', kind: 'memo', x: 0, y: 0, data: { text: 'y' } } }, { op: 'add', node: { id: 'w1', kind: 'web', x: 0, y: 0, data: { url: 'https://example.com' } } }])).body.canvas;
  const g7p = (await api('PUT', `/api/canvases/${G7.id}`, { nodes: [{ id: 'p1', kind: 'project', x: 0, y: 0, data: { agentId: 'x' } }, dash('d2', 0, 0, 4, 3)] })).body.canvas;
  log('G7 보드엔 dash만', G7.nodes.map((n) => n.id).join() === 'd1' && g7a.nodes.map((n) => n.id).join() === 'd1' && g7p.nodes.map((n) => n.id).join() === 'd2', `${G7.nodes.length} ${g7a.nodes.length} ${g7p.nodes.length}`);

  // G6 옛 자유 캔버스: 목록에서 숨김 · 고치기·지우기 404 · 저장소 파일에는 그대로 (데이터 보존)
  const seedFree = FREE;
  const listed = (await api('GET', '/api/canvases')).body.canvases;
  const F = seedFree[0];
  const fOps = F && await ops(F.id, [{ op: 'add', node: dash('TF', 0, 0, 4, 3) }]);
  const fPut = F && await api('PUT', `/api/canvases/${F.id}`, { name: '바꿈' });
  const fDel = F && await api('DELETE', `/api/canvases/${F.id}`);
  const kept = JSON.parse(fs.readFileSync(STORE, 'utf8')).canvases.filter((c) => !c.mode);
  log('G6 옛 캔버스 숨김·데이터 그대로', seedFree.length > 0 && listed.every((c) => c.mode === 'grid') && !listed.some((c) => seedFree.some((x) => x.id === c.id))
    && fOps.status === 404 && fPut.status === 404 && fDel.status === 404 && JSON.stringify(kept) === JSON.stringify(seedFree), `숨긴 ${seedFree.length}개 · ${fOps?.status}/${fPut?.status}/${fDel?.status} · 저장소 ${kept.length}개`);

  // G9 agent 도구: 옛 캔버스 카드 도구(canvas_*)는 없음, list_org는 보드만
  const tools = createAppTools({ loadDomainStore: async () => ({ people: [], agents: [], nodes: [] }), port: () => PORT, projects: {} });
  let rid = 0;
  const tcall = async (name, args) => { const r = await tools({ id: 'assistant', name: 'AI', owner: '@나' })({ jsonrpc: '2.0', id: ++rid, method: 'tools/call', params: { name, arguments: args } }); return { err: !!r.result.isError, text: r.result.content[0].text }; };
  const gone = await Promise.all(['canvas_add', 'canvas_move', 'canvas_edit', 'canvas_get'].map((n) => tcall(n, { canvasId: G.id, kind: 'memo', text: 'x' })));
  const tl = JSON.parse((await tcall('list_org', {})).text);
  log('G9 agent 도구', gone.every((t) => t.err && /모르는 도구/.test(t.text)) && tl.boards.some((c) => c.id === G.id) && !('canvases' in tl)
    && !tl.boards.some((c) => seedFree.some((x) => x.id === c.id)), gone.map((t) => t.text).join(' | '));

  // G13 시작 때 이전: 소속 없는 보드 → @나 기본agent · 주인 없는 보드는 agent의 주인 · 지워진 agent → 주인의 기본agent · 깨진 칸 목록은 빈 목록 · 깨진 항목은 뺌 · 옛 자유 캔버스는 그대로(G6)
  const st = JSON.parse(fs.readFileSync(STORE, 'utf8')), cv = (id) => st.canvases.find((c) => c && c.id === id), agt = (id) => st.agents.find((a) => a.id === id);
  const myDef = st.agents.find((a) => a.owner === '@나' && a.autoDefault), mateDef = st.agents.find((a) => a.owner === '@동료' && a.autoDefault);
  log('G13 시작 때 보드 이전', myDef?.name === '기본agent' && cv('CV-old').agentId === myDef.id && cv('CV-old').owner === '@나'
    && cv('CV-mate').owner === '@동료' && cv('CV-mate').agentId === 'AG-mate' && !!mateDef && cv('CV-lost').agentId === mateDef.id && cv('CV-lost').owner === '@동료'
    && Array.isArray(cv('CV-badnodes').nodes) && cv('CV-badnodes').agentId === myDef.id
    && st.canvases.every((c) => c && typeof c === 'object' && !Array.isArray(c) && typeof c.id === 'string') && st.canvases.filter((c) => c.mode === 'grid').every((c) => agt(c.agentId)?.owner === c.owner),
    JSON.stringify(st.canvases.map((c) => [c?.id, c?.owner, c?.agentId])));

  // G10 만들기: agentId 없으면 주인의 기본agent, 주면 그 agent (주인 것만). as 없으면 @나
  const mk = (await api('POST', '/api/agents', { as: '@나', name: '보드담당' })).body.agent, mk2 = (await api('POST', '/api/agents', { as: '@나', name: '보드담당2' })).body.agent;
  const b1 = await api('POST', '/api/canvases', { name: '소속 보드', agentId: mk.id, as: '@나' }), b0 = await api('POST', '/api/canvases', { name: '기본 소속' });
  const bForeign = await api('POST', '/api/canvases', { name: 'x', agentId: 'AG-mate', as: '@나' }), bNone = await api('POST', '/api/canvases', { name: 'x', agentId: 'AG-none' });
  const bEmpty = await api('POST', '/api/canvases', { name: 'x', agentId: '' }), bAs = await api('POST', '/api/canvases', { name: 'x', as: '@없음' });
  const bMate = await api('POST', '/api/canvases', { name: '동료 새 보드', agentId: 'AG-mate', as: '@동료' });
  log('G10 보드 만들기 agentId', b1.status === 201 && b1.body.canvas.agentId === mk.id && b1.body.canvas.owner === '@나' && b0.status === 201 && b0.body.canvas.agentId === myDef.id
    && G.agentId === myDef.id && bForeign.status === 403 && bForeign.body.error === 'NOT_AGENT_OWNER' && bNone.status === 404 && bNone.body.error === 'AGENT_NOT_FOUND'
    && bEmpty.status === 400 && bEmpty.body.error === 'INVALID_AGENT' && bAs.status === 400 && bAs.body.error === 'INVALID_AS' && bMate.status === 201 && bMate.body.canvas.owner === '@동료',
    `${b1.status} ${b0.status} ${bForeign.status} ${bNone.status} ${bEmpty.status} ${bAs.status} ${bMate.status}`);

  // G11 거르기: ?agent=ID 그 agent 소속만 · ?as= 그 사람 것만 · 둘 다 없으면 전부(격자 보드만), 항목마다 agentId
  const byAgent = (await api('GET', `/api/canvases?agent=${mk.id}`)).body.canvases, byMate = (await api('GET', '/api/canvases?as=@동료')).body.canvases;
  const all = (await api('GET', '/api/canvases')).body.canvases, badAs = await api('GET', '/api/canvases?as=@없음');
  log('G11 보드 거르기', byAgent.map((c) => c.id).join() === b1.body.canvas.id && byMate.length === 3 && byMate.every((c) => c.owner === '@동료')
    && all.every((c) => c.mode === 'grid' && typeof c.agentId === 'string') && badAs.status === 400, `${byAgent.length} ${byMate.length} ${all.length} ${badAs.status}`);

  // G12 옮기기: PUT {agentId} 주인 agent로만 · 남의 보드 403 · 이름과 함께 바꾸기 · 옛 자유 캔버스 404 · agentId null 400
  const B = b1.body.canvas.id;
  const mv = await api('PUT', `/api/canvases/${B}`, { agentId: mk2.id, as: '@나' }), mvForeign = await api('PUT', `/api/canvases/${B}`, { agentId: 'AG-mate', as: '@나' });
  const mvOther = await api('PUT', `/api/canvases/${B}`, { agentId: 'AG-mate', as: '@동료' }), mvBoth = await api('PUT', `/api/canvases/${B}`, { agentId: mk.id, name: '옮기고 이름도' });
  const mvFree = await api('PUT', '/api/canvases/CV-free', { agentId: mk.id }), mvNull = await api('PUT', `/api/canvases/${B}`, { agentId: null });
  const nowB = (await api('GET', `/api/canvases?agent=${mk.id}`)).body.canvases.find((c) => c.id === B);
  log('G12 보드 옮기기', mv.status === 200 && mv.body.canvas.agentId === mk2.id && mvForeign.status === 403 && mvForeign.body.error === 'NOT_AGENT_OWNER'
    && mvOther.status === 403 && mvOther.body.error === 'NOT_OWNER' && mvBoth.status === 200 && mvBoth.body.canvas.agentId === mk.id && mvBoth.body.canvas.name === '옮기고 이름도'
    && mvFree.status === 404 && mvNull.status === 400 && nowB?.name === '옮기고 이름도', `${mv.status} ${mvForeign.status} ${mvOther.status} ${mvBoth.status} ${mvFree.status} ${mvNull.status}`);
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  try { execSync(`taskkill /pid ${srv.pid} /T /F`, { stdio: 'ignore' }); } catch {}
  const pass = results.filter((r) => r.ok).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
