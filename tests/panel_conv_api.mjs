// 패널 대화 = agent 일반 대화 시험 (docs/specs/batch-night-1.md [가]). 진짜 claude는 부르지 않음: 가짜 claude(tests/fake-claude.mjs, 답 = '가짜 답: ' + 받은 글 끝 60자)
// C1 Workflow 패널 맥락(ctx wf): 저장된 글은 그대로, 세션에는 맥락(끝에 Workflow id)이 붙음 · C2 아티팩트 맥락(ctx artifact) 같음
// C3 ctx 없음 → 맥락 없음 · C4 모르는 id·종류 → 맥락 없음 · C5 아티팩트 전용 대화(dashboardId)도 대화 목록에 보임 · C8 대화 origin
// 사용: node tests/panel_conv_api.mjs   (PORT=4315 기본, TEST_DIR로 임시 폴더 지정)
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-panelconv-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, 'store.json'), JSON.stringify({ version: 1, people: [{ handle: '@나', name: '나' }] }));
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, ms = 8000) => { for (let t = 0; t < ms; t += 150) { const v = await fn(); if (v) return v; await sleep(150); } return fn(); };
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0',
  CLAUDE_BIN: process.execPath, ACORA_TEST_CLAUDE_ARGS: JSON.stringify([path.join(ROOT, 'tests', 'fake-claude.mjs')]) };
delete env.WORKFLOW_AGENT_MOCK;
let srvLog = '';
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
srv.stderr.on('data', (d) => { srvLog += d; });
const api = async (method, p, body, headers = {}) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { raw: t }; } return { status: r.status, body: j }; };
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`;
const msgs = async (id) => (await api('GET', `/api/convs/${id}/messages?${Q}`)).body.messages || [];
// 보낸 글 하나 → {human: 저장된 사람 글, reply: 그 뒤 가짜 답}
const ask = async (convId, text, ctx) => {
  const n0 = (await msgs(convId)).length;
  const sent = await api('POST', `/api/convs/${convId}/messages`, { as: ME, text, ...(ctx ? { ctx } : {}) });
  const reply = await poll(async () => (await msgs(convId)).slice(n0).find((m) => m.authorType === 'agent'));
  const human = (await msgs(convId)).slice(n0).find((m) => m.authorType === 'human');
  return { status: sent.status, human, reply: reply?.text || '' };
};

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/canvases')).ok) break; } catch {} await sleep(250); }
  const ag = (await api('POST', '/api/agents', { as: ME, name: '패널시험' + Date.now().toString(36).slice(-4), role: '시험', visibility: 'public' })).body.agent;
  const wf = (await api('POST', '/api/workflows', { as: ME, name: '패널 시험', agentId: ag.id, flow: { nodes: [{ id: 'go', type: 'trigger.manual' }], edges: [] } })).body.workflow;
  const hd = (await api('POST', `/api/projects/${ag.id}/dashboards`, { as: ME, kind: 'html', title: '월별 매출', html: '<h1>매출</h1>' })).body.dashboard;
  const conv = (await api('POST', '/api/convs', { as: ME, projectId: ag.id })).body.conv;

  // C1 Workflow 맥락
  const c1 = await ask(conv.id, 'Workflow 고쳐 줘', { kind: 'wf', id: wf.id });
  log('C1 Workflow 맥락: 글 그대로 · 세션에 맥락', c1.status === 201 && c1.human?.text === 'Workflow 고쳐 줘' && c1.reply.includes(wf.id) && !c1.human.text.includes('[맥락]'), `답 "${c1.reply}"`);
  // C2 아티팩트 맥락
  const c2 = await ask(conv.id, '표를 더 크게', { kind: 'artifact', id: hd.id });
  log('C2 아티팩트 맥락: 글 그대로 · 세션에 맥락', c2.human?.text === '표를 더 크게' && c2.reply.includes(hd.id), `답 "${c2.reply}"`);
  // C3 ctx 없음
  const c3 = await ask(conv.id, '그냥 질문');
  log('C3 ctx 없음 → 맥락 없음', /그냥 질문$/.test(c3.reply) && !c3.reply.includes('[맥락]'), `답 "${c3.reply}"`);
  // C4 모르는 id·종류 → 맥락 없음
  const c4 = await ask(conv.id, '모르는 것', { kind: 'wf', id: hd.id });
  const c4b = await ask(conv.id, '이상한 종류', { kind: 'zzz', id: wf.id });
  log('C4 모르는 id·종류 → 맥락 없음', /모르는 것$/.test(c4.reply) && /이상한 종류$/.test(c4b.reply), `답 "${c4.reply}" / "${c4b.reply}"`);
  // C5 아티팩트 전용 대화도 목록에 보임
  const dc = (await api('POST', `/api/dashboards/${hd.id}/conv`, { as: ME })).body.conv;
  const list = (await api('GET', `/api/convs?${Q}`)).body.convs || [];
  log('C5 아티팩트 전용 대화 목록에 보임', !!dc && list.some((c) => c.id === dc.id && c.dashboardId === hd.id) && list.some((c) => c.id === conv.id), `${list.length}개`);
  // C6 대화 제목: 첫 말 앞 30자(줄바꿈 → 공백), agent 이름·'새 대화'·'아티팩트'일 때만 · 직접 붙인 제목은 둠 · 둘째 말은 안 바꿈
  const long = '첫 번째 말입니다\n둘째 줄까지 이어지는 아주 긴 글이라서 서른 자를 넘깁니다 정말로';
  const cA = (await api('POST', '/api/convs', { as: ME, projectId: ag.id })).body.conv, cB = (await api('POST', '/api/convs', { as: ME })).body.conv;
  await ask(cA.id, long); await ask(cA.id, '두 번째 말'); await ask(cB.id, '  안녕  ');
  const dc2 = (await api('POST', `/api/dashboards/${hd.id}/conv`, { as: ME })).body.conv; await ask(dc2.id, '패널에서 한 말');
  const cE = (await api('POST', '/api/convs', { as: ME, projectId: ag.id })).body.conv; const tl = (await api('GET', `/api/convs?${Q}`)).body.convs || [];
  const T = (id) => tl.find((c) => c.id === id)?.title;
  log('C6 대화 제목 = 첫 말', T(cA.id) === long.replace(/\s+/g, ' ').trim().slice(0, 30) && !/\n/.test(T(cA.id)) && T(cB.id) === '안녕' && T(dc2.id) === '패널에서 한 말' && T(cE.id) === ag.name, `${T(cA.id)} | ${T(cB.id)} | ${T(dc2.id)} | ${T(cE.id)}`);

  // C8 시작한 곳(origin): 패널이 대화를 만들 때 {kind:'wf'|'dash', id} 기록 → 목록에 돌려줌. 모양·소유 검증 (없으면 origin 없음)
  const oW = await api('POST', '/api/convs', { as: ME, projectId: ag.id, origin: { kind: 'wf', id: wf.id } });
  const oD = await api('POST', '/api/convs', { as: ME, projectId: ag.id, origin: { kind: 'dash', id: hd.id } });
  const oBad = await api('POST', '/api/convs', { as: ME, projectId: ag.id, origin: { kind: 'zzz', id: wf.id } });
  const oNone = await api('POST', '/api/convs', { as: ME, projectId: ag.id, origin: { kind: 'wf', id: 'WF-없음' } });
  const oList = (await api('GET', `/api/convs?${Q}`)).body.convs || [], O = (id) => oList.find((c) => c.id === id)?.origin;
  log('C8 대화 origin 기록·검증', oW.status === 201 && oD.status === 201 && oBad.status === 400 && oBad.body.error === 'INVALID_ORIGIN' && oNone.status === 403
    && O(oW.body.conv.id)?.kind === 'wf' && O(oW.body.conv.id)?.id === wf.id && O(oD.body.conv.id)?.kind === 'dash' && O(oD.body.conv.id)?.id === hd.id && O(conv.id) === undefined,
    `${oW.status} ${oD.status} ${oBad.status} ${oNone.status} ${JSON.stringify(O(oW.body.conv.id))}`);

  // C7 agent 지우기: 대화·글·아티팩트(기록+폴더) 함께 지워짐 (Workflow가 있으면 409로 막힘 → wf 지운 뒤)
  const blocked = await api('DELETE', `/api/agents/${ag.id}?as=${encodeURIComponent(ME)}`);
  await api('DELETE', `/api/workflows/${wf.id}?as=${encodeURIComponent(ME)}`);
  const dashDirP = path.join(DIR, 'dashboards', hd.id), hadDir = fs.existsSync(dashDirP);
  const del = await api('DELETE', `/api/agents/${ag.id}?as=${encodeURIComponent(ME)}`);
  const st = JSON.parse(fs.readFileSync(path.join(DIR, 'store.json'), 'utf8'));
  const left = (st.convs || []).filter((c) => c.projectId === ag.id).length, leftMsg = (st.messages || []).filter((m) => [conv.id, cA.id, dc2.id].includes(String(m.channelId).replace('conv:', ''))).length;
  log('C7 agent 지우면 대화·아티팩트도', blocked.status === 409 && del.status === 200 && hadDir && !fs.existsSync(dashDirP) && left === 0 && leftMsg === 0 && !(st.dashboards || []).some((x) => x.projectId === ag.id) && (st.convs || []).some((c) => c.id === cB.id),
    `${blocked.status} ${del.status} 폴더 ${hadDir} 남은 대화 ${left} 글 ${leftMsg}`);
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  try { execSync(`taskkill /pid ${srv.pid} /T /F`, { stdio: 'ignore' }); } catch {}
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
