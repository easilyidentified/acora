// 갈래 서버 시험 (C4, Esc Esc 되돌리기 · claude.ai식 ‹ i/n ›). 진짜 claude 없음: 가짜 claude (tests/fake-claude.mjs, --resume-session-at = 새 세션 id)
// B1 되돌려 보냄 (before = 둘째 내 말): 새 갈래 · 옛 이어짐 남음 (branch 2개) · 엔진 = 앞 답 자리에서 잘라 이어 감 (--resume 옛 id --resume-session-at 앞 답 uuid) → 새 세션 id 저장 · 엔진에 간 글 = 보낸 글만 (옛 갈래 글 없음)
// B2 갈래 고르기 (옛 갈래): 보이는 길 = 옛 글 · 거기서 보냄 = 옛 세션 id에서 잘라 이어 감 · 새 글은 옛 갈래 끝에 붙음 · 다시 새 갈래로 = 그 길
// B3 맨 앞 말 앞으로 되돌림 = 새 세션 (--session-id) · 기록 넘김 없음
// B4 일하는 중 = 갈래 바꾸기·되돌려 보냄 409 CONV_BUSY · 모르는 글 400 · 갈래 없는 대화 = 모양 그대로 (branch 없음)
// 사용: node tests/branch_api.mjs   (PORT=4315 기본, TEST_DIR로 임시 폴더 지정)
import { spawn } from 'node:child_process';
import osx from '../shared/os.cjs';
import { seedStore, fakeEngineEnv } from './seed.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-branch-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
const ME = '@나', LOG = path.join(DIR, 'claude.log');
await seedStore(DIR, { people: [{ handle: ME, name: '나' }] });
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${ok ? '' : detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, ms = 15000) => { for (let t = 0; t < ms; t += 150) { const v = await fn(); if (v) return v; await sleep(150); } return fn(); };
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: path.join(DIR, 'home'), LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0', FAKE_CLAUDE_LOG: LOG, ...fakeEngineEnv(ROOT) };
delete env.AGENT_PERMISSION_MODE; delete env.WORKFLOW_AGENT_MOCK; delete env.AGENT_MODEL;
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
let srvLog = ''; srv.stderr.on('data', (d) => { srvLog += d; });
const api = async (method, p, body) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
const Q = `as=${encodeURIComponent(ME)}`;
const view = async (id) => (await api('GET', `/api/convs/${id}/messages?${Q}`)).body;
// 보내고 답이 올 때까지 (extra = before 등) → 그때 보이는 길
const send = async (id, text, extra = {}) => {
  const r = await api('POST', `/api/convs/${id}/messages`, { as: ME, text, ...extra }); if (r.status !== 201) return { err: r };
  return poll(async () => { const v = await view(id), i = v.messages.findIndex((m) => m.id === r.body.message.id); return i >= 0 && v.messages[i + 1]?.authorType === 'agent' && !v.working && v; });
};
const spawns = () => { try { return fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
const arg = (a, f) => (a.includes(f) ? a[a.indexOf(f) + 1] : null);
const sess = () => JSON.parse(fs.readFileSync(path.join(DIR, 'engines', 'claude', 'sessions.json'), 'utf8'));
const texts = (v) => v.messages.map((m) => m.text).join(' | ');

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }
  const c = (await api('POST', '/api/convs', { as: ME })).body.conv;
  await send(c.id, '첫 말');
  const v0 = await send(c.id, '둘째 말');
  const [h1, a1, h2, a2] = v0.messages, sid0 = arg(spawns().at(-1), '--session-id');
  const plain = v0.messages.length === 4 && !v0.messages.some((m) => m.branch) && !!a1.engineRef?.at && a2.engineRef?.state.sid === sid0 && a1.engineRef.at !== a2.engineRef.at;
  log('B0 보통 대화 = 모양 그대로 · 답마다 엔진 자리(engineRef)', plain, JSON.stringify(v0.messages));

  // B1 되돌려 보냄: 둘째 말 앞에서 새 갈래
  const n1 = spawns().length;
  const v1 = await send(c.id, 'ECHO: 새 둘째', { before: h2.id });
  const sp1 = spawns().slice(n1), fork = sp1.at(-1) || [];
  const [, , h2b, a2b] = v1?.messages || [];
  const forked = sp1.length === 1 && arg(fork, '--resume') === sid0 && arg(fork, '--resume-session-at') === a1.engineRef.at && !fork.includes('--session-id');
  const k = Object.keys(sess()).find((x) => x.endsWith(':' + c.id)), s1 = sess()[k];
  log('B1 되돌려 보냄 = 새 갈래 · 옛 이어짐 남음 · 앞 답 자리에서 잘라 이어 감 · 새 세션 id · 엔진에는 보낸 글만',
    v1?.messages.length === 4 && v1.messages[0].id === h1.id && v1.messages[1].id === a1.id && h2b.text === 'ECHO: 새 둘째' && h2b.parent === a1.id && JSON.stringify(h2b.branch) === JSON.stringify([h2.id, h2b.id])
      && a2b.text === '받은 글:\nECHO: 새 둘째' && v1.conv.leaf === h2b.id && forked && s1.sid !== sid0 && s1.started === true && !s1.at && a2b.engineRef.state.sid === s1.sid && !/둘째 말/.test(texts(v1)),
    JSON.stringify({ v1: v1?.messages, sp1, s1 }));

  // B2 옛 갈래 고르기 → 보이는 길 · 거기서 보냄 = 옛 세션 id에서 잘라 이어 감 · 새 글은 옛 갈래 끝에
  const sw = await api('POST', `/api/convs/${c.id}/branch`, { as: ME, msgId: h2.id });
  const v2 = await view(c.id);
  const old = sw.status === 200 && v2.messages.map((m) => m.id).join() === [h1, a1, h2, a2].map((m) => m.id).join() && v2.messages[2].branch?.length === 2;
  const n2 = spawns().length;
  const v3 = await send(c.id, 'ECHO: 옛 갈래에 셋째');
  const sp2 = spawns().slice(n2).at(-1) || [], h3 = v3?.messages[4];
  const cont = arg(sp2, '--resume') === sid0 && arg(sp2, '--resume-session-at') === a2.engineRef.at && v3?.messages.length === 6 && h3.parent === a2.id && v3.messages[5].text === '받은 글:\nECHO: 옛 갈래에 셋째';
  await api('POST', `/api/convs/${c.id}/branch`, { as: ME, msgId: h2b.id });
  const v4 = await view(c.id);
  const back = v4.messages.map((m) => m.id).join() === [h1.id, a1.id, h2b.id, a2b.id].join();
  log('B2 갈래 고르기: 옛 길 · 거기서 보냄 = 옛 세션 이어 감 (잘라 이어 감) · 옛 갈래 끝에 붙음 · 다시 새 갈래 = 그 길', old && cont && back, JSON.stringify({ sw, v2: v2.messages?.map((m) => m.text), sp2, v3: v3?.messages?.map((m) => [m.text, m.parent]), v4: v4.messages.map((m) => m.text) }));

  // B3 맨 앞 말 앞으로 = 새 세션 · 기록 넘김 없음
  const n3 = spawns().length;
  const v5 = await send(c.id, 'ECHO: 처음부터', { before: h1.id });
  const sp3 = spawns().slice(n3).at(-1) || [];
  log('B3 맨 앞 앞으로 = 새 세션 · 넘김 없음 · 맨 앞 갈래 2개',
    !!arg(sp3, '--session-id') && !sp3.includes('--resume') && v5?.messages.length === 2 && v5.messages[0].parent === null && v5.messages[0].branch?.length === 2 && v5.messages[1].text === '받은 글:\nECHO: 처음부터',
    JSON.stringify({ sp3, v5: v5?.messages }));

  // B5 (C5) 다음 말 추천: 답 뒤 엔진 추천 → 대화 보기 suggest · 다음 말을 보내면 지움 · 세션 인자 --prompt-suggestions true
  const v6 = await send(c.id, 'SUGGEST: 다음 할 일');
  const sg = await poll(async () => (await view(c.id)).suggest);
  const v7 = await send(c.id, '그냥 말');
  log('B5 다음 말 추천 = 보기 suggest · 다음 말에 지움 · 인자', !!v6 && sg === '표로 정리해 줘' && v7?.suggest === '' && arg(spawns().at(-1), '--prompt-suggestions') === 'true', JSON.stringify({ sg, s7: v7?.suggest }));

  // B4 일하는 중 409 · 모르는 글 400
  const slow = await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text: 'SLOW:1500 오래' });
  await poll(async () => (await view(c.id)).working);
  const busy1 = await api('POST', `/api/convs/${c.id}/branch`, { as: ME, msgId: h2.id });
  const busy2 = await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text: 'x', before: v5.messages[0].id });
  await poll(async () => { const v = await view(c.id); return !v.working && v; });
  const bad1 = await api('POST', `/api/convs/${c.id}/branch`, { as: ME, msgId: 'MSG-없음' });
  const bad2 = await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text: 'x', before: a1.id }); // AI 글 = 안 됨
  log('B4 일하는 중 409 CONV_BUSY · 모르는 글·AI 글 400', slow.status === 201 && busy1.status === 409 && busy1.body.error === 'CONV_BUSY' && busy2.status === 409 && bad1.status === 400 && bad2.status === 400,
    JSON.stringify({ busy1, busy2: busy2.status, bad1: bad1.status, bad2: bad2.status }));
} catch (e) { log('실행 오류', false, String(e?.stack || e)); }
finally { osx.killTree(srv, { wait: true }); }
if (results.some((x) => !x)) console.log(srvLog.slice(-3000));
console.log(`\n${results.filter(Boolean).length}/${results.length} 통과`);
process.exit(results.every(Boolean) ? 0 : 1);
