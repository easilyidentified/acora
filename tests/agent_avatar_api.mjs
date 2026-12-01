// agent 프로필 사진 서버 시험 (Claude 안 씀): png·gif 올리기 · svg·html·가짜 종류 거절 · 5MB 상한 · 보기(종류·캐시) · 지우기 · 주인만 · 목록에 avatarV · agent 지우면 파일도 삭제
// 사용: node tests/agent_avatar_api.mjs   (PORT=4315 기본, 빈 저장소 + 시험용 사람 @지훈. TEST_DIR로 임시 폴더 지정)
import { spawn, execSync } from 'node:child_process';
import { seedStore } from './seed.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200) throw new Error('실서버 포트 금지');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-avatar-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
await seedStore(DIR, ({ version: 1, people: [{ handle: '@나', name: '나' }, { handle: '@지훈', name: '지훈' }] }));
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: path.join(DIR, 'home'),
  LLM_PREWARM: '0', CLAUDE_BIN: path.join(DIR, 'no-claude.exe'), APP_AUTO_EXIT_MS: '0', WORKFLOW_AGENT_MOCK: '1' } });
let srvLog = ''; srv.stderr.on('data', (d) => { srvLog += d; });
const api = async (method, p, body) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { text: t }; } return { status: r.status, body: j, headers: r.headers }; };
const raw = async (p) => { const r = await fetch(BASE + p); return { status: r.status, type: r.headers.get('content-type'), cache: r.headers.get('cache-control'), nosniff: r.headers.get('x-content-type-options'), buf: Buffer.from(await r.arrayBuffer()) }; };
const ME = '@나', OTHER = '@지훈', me = encodeURIComponent(ME), ot = encodeURIComponent(OTHER);
const durl = (mime, buf) => `data:${mime};base64,${buf.toString('base64')}`;
// 1x1 png (실제 그림), 최소 gif
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }
  const A = (await api('POST', '/api/agents', { as: ME, name: '사진시험A' })).body.agent;
  const B = (await api('POST', '/api/agents', { as: ME, name: '사진시험B' })).body.agent;
  const none = await raw(`/api/agents/${A.id}/avatar`);
  log('V0 준비·처음엔 사진 없음', !!A?.id && !!B?.id && none.status === 404, `${none.status}`);

  // V1 png 올리기 → 보기 (종류·nosniff·v 맞으면 오래 캐시, 아니면 no-cache) · 목록에 avatarV
  const up = await api('POST', `/api/agents/${A.id}/avatar`, { as: ME, dataUrl: durl('image/png', PNG) });
  const v1 = up.body.avatarV;
  const g1 = await raw(`/api/agents/${A.id}/avatar?v=${v1}`), g0 = await raw(`/api/agents/${A.id}/avatar`);
  const orgA = (await api('GET', `/api/org?as=${me}`)).body.agents.find((a) => a.id === A.id);
  const projA = (await api('GET', `/api/projects?as=${me}`)).body.mine.find((x) => x.id === A.id), detA = (await api('GET', `/api/projects/${A.id}?as=${me}`)).body.project;
  const projB = (await api('GET', `/api/projects?as=${me}`)).body.mine.find((x) => x.id === B.id);
  log('V1 png 올리기·보기', up.status === 200 && typeof v1 === 'number' && up.body.type === 'image/png' && up.body.url === `/api/agents/${A.id}/avatar?v=${v1}`
    && g1.status === 200 && g1.type === 'image/png' && g1.buf.equals(PNG) && g1.nosniff === 'nosniff' && /immutable/.test(g1.cache || '') && g0.cache === 'no-cache'
    && fs.existsSync(path.join(DIR, 'avatars', `${A.id}.png`)) && orgA?.avatarV === v1 && projA?.avatarV === v1 && detA?.avatarV === v1 && projB?.avatarV === null,
  `${up.status} v=${v1} ${g1.type} 캐시 ${g1.cache}/${g0.cache} 목록 ${orgA?.avatarV}/${projA?.avatarV}/${detA?.avatarV}`);

  // V2 gif로 바꾸기 (적힌 종류가 틀려도 내용으로 판정) → 버전 바뀜 · 옛 png 파일 지움
  const up2 = await api('POST', `/api/agents/${A.id}/avatar`, { as: ME, dataUrl: durl('image/png', GIF) });
  const g2 = await raw(`/api/agents/${A.id}/avatar?v=${up2.body.avatarV}`);
  log('V2 gif로 바꾸기', up2.status === 200 && up2.body.type === 'image/gif' && up2.body.avatarV > v1 && g2.type === 'image/gif' && g2.buf.equals(GIF)
    && !fs.existsSync(path.join(DIR, 'avatars', `${A.id}.png`)) && fs.existsSync(path.join(DIR, 'avatars', `${A.id}.gif`)), `${up2.status} ${up2.body.type} v ${v1}→${up2.body.avatarV}`);

  // V3 거절: svg · html · 이름만 png인 글 · 잘못된 dataUrl · 5MB 넘음 (사진은 그대로)
  const svg = await api('POST', `/api/agents/${B.id}/avatar`, { as: ME, dataUrl: durl('image/svg+xml', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')) });
  const html = await api('POST', `/api/agents/${B.id}/avatar`, { as: ME, dataUrl: durl('text/html', Buffer.from('<!doctype html><script>alert(1)</script>')) });
  const fake = await api('POST', `/api/agents/${B.id}/avatar`, { as: ME, dataUrl: durl('image/png', Buffer.from('not an image')) });
  const junk = await api('POST', `/api/agents/${B.id}/avatar`, { as: ME, dataUrl: 'https://example.com/a.png' });
  const big = Buffer.alloc(5 * 1024 * 1024 + 1); PNG.copy(big);
  const tooBig = await api('POST', `/api/agents/${B.id}/avatar`, { as: ME, dataUrl: durl('image/png', big) });
  const bNone = await raw(`/api/agents/${B.id}/avatar`);
  log('V3 svg·html·가짜·크기 거절', [svg, html, fake, junk].every((r) => r.status === 400 && r.body.error === 'INVALID_IMAGE') && tooBig.status === 413 && tooBig.body.error === 'AVATAR_TOO_LARGE'
    && bNone.status === 404 && !fs.readdirSync(path.join(DIR, 'avatars')).some((f) => f.startsWith(B.id)),
  `${[svg, html, fake, junk, tooBig].map((r) => r.status).join(',')} B ${bNone.status}`);

  // V4 주인만: 남이 올리기·지우기 403, 없는 사람 400, 없는 agent 404
  const oUp = await api('POST', `/api/agents/${A.id}/avatar`, { as: OTHER, dataUrl: durl('image/png', PNG) });
  const oDel = await api('DELETE', `/api/agents/${A.id}/avatar?as=${ot}`);
  const noAs = await api('POST', `/api/agents/${A.id}/avatar`, { as: '@없음', dataUrl: durl('image/png', PNG) });
  const noAg = await api('POST', `/api/agents/AG-없음/avatar`, { as: ME, dataUrl: durl('image/png', PNG) });
  const still = await raw(`/api/agents/${A.id}/avatar`);
  log('V4 주인만', oUp.status === 403 && oUp.body.error === 'NOT_OWNER' && oDel.status === 403 && noAs.status === 400 && [400, 404].includes(noAg.status) && still.type === 'image/gif',
    `${oUp.status} ${oDel.status} ${noAs.status} ${noAg.status} ${still.type}`);

  // V5 지우기 → 404 · avatarV null
  const del = await api('DELETE', `/api/agents/${A.id}/avatar?as=${me}`);
  const gone = await raw(`/api/agents/${A.id}/avatar`);
  const orgA2 = (await api('GET', `/api/org?as=${me}`)).body.agents.find((a) => a.id === A.id);
  log('V5 지우기', del.status === 200 && del.body.avatarV === null && gone.status === 404 && !orgA2.avatarV && !fs.readdirSync(path.join(DIR, 'avatars')).some((f) => f.startsWith(A.id)), `${del.status} → ${gone.status}`);

  // V7 커버 (11-24): 사진 올리기·보기 · 사진과 따로 · 색 키·세로 위치 PATCH (잘못된 값 무시) · 주인만 · 지우기
  const cUp = await api('POST', `/api/agents/${A.id}/cover`, { as: ME, dataUrl: durl('image/png', PNG) });
  const cG = await raw(`/api/agents/${A.id}/cover?v=${cUp.body.coverV}`), aAv = await raw(`/api/agents/${A.id}/avatar`);
  const cFile = fs.existsSync(path.join(DIR, 'avatars', `${A.id}.cover.png`));
  const cO = await api('POST', `/api/agents/${A.id}/cover`, { as: OTHER, dataUrl: durl('image/png', PNG) });
  await api('PATCH', `/api/agents/${A.id}`, { as: ME, cover: 'g3', coverY: 130 });
  const p1 = (await api('GET', `/api/projects/${A.id}?as=${me}`)).body.project;
  await api('PATCH', `/api/agents/${A.id}`, { as: ME, cover: '<x>' });
  const p2 = (await api('GET', `/api/projects/${A.id}?as=${me}`)).body.project;
  const cD = await api('DELETE', `/api/agents/${A.id}/cover?as=${me}`);
  await api('PATCH', `/api/agents/${A.id}`, { as: ME, cover: '' });
  const p3 = (await api('GET', `/api/projects/${A.id}?as=${me}`)).body.project;
  log('V7 커버', cUp.status === 200 && typeof cUp.body.coverV === 'number' && cG.type === 'image/png' && aAv.status === 404 && cFile
    && cO.status === 403 && p1.coverV === cUp.body.coverV && p1.cover === 'g3' && p1.coverY === 100 && p2.cover === 'g3'
    && cD.status === 200 && cD.body.coverV === null && p3.coverV === null && p3.cover === null && !fs.existsSync(path.join(DIR, 'avatars', `${A.id}.cover.png`)),
  `${cUp.status} ${cG.type} 사진 ${aAv.status} 남 ${cO.status} ${p1.cover}/${p1.coverY}/${p2.cover} 지움 ${cD.status} ${p3.coverV}/${p3.cover}`);

  // V6 agent를 지우면 사진·커버 파일도 지움
  await api('POST', `/api/agents/${B.id}/avatar`, { as: ME, dataUrl: durl('image/gif', GIF) });
  await api('POST', `/api/agents/${B.id}/cover`, { as: ME, dataUrl: durl('image/gif', GIF) });
  const hadB = fs.existsSync(path.join(DIR, 'avatars', `${B.id}.gif`)) && fs.existsSync(path.join(DIR, 'avatars', `${B.id}.cover.gif`));
  const delB = await api('DELETE', `/api/agents/${B.id}?as=${me}`);
  log('V6 agent 지우면 사진·커버 삭제', hadB && delB.status === 200 && !fs.existsSync(path.join(DIR, 'avatars', `${B.id}.gif`)) && !fs.existsSync(path.join(DIR, 'avatars', `${B.id}.cover.gif`)), `${delB.status}`);
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  try { execSync(`taskkill /pid ${srv.pid} /T /F`, { stdio: 'ignore' }); } catch {}
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
