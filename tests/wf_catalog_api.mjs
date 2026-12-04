// Workflows 서버 시험 (v7 Z1, docs/specs/next-build-v7.md 5절 약속, Claude 안 씀, 가짜 Supabase tests/fake-supabase.mjs)
//   원본(TYPES·timeText·checkPack·packMap·주소 표) · 목록 하나(업종·탭·공식 없음, 옛 받은 폴더 안 읽음·안 지움) · Saved·신뢰 기억(사람별 id) · 바로 써보기(신뢰 문·서버에서 읽음·tries +1·독립 대화)
//   · 꾸러미 전체 · 좋아요 · 도우미(목록 하나) · 올리기 고르기(drafts) · 임시 저장·초안 파일(그림 판정·SVG·zip 거절·10MB) · 올리기(Storage·community: 바꿈·map·types·초안 지움) · 파일 길 · 쓰기 규칙
// 사용: node tests/wf_catalog_api.mjs   (포트 PORT=4315 기본, 빈 저장소)
import { spawn } from 'node:child_process';
import osx from '../shared/os.cjs';
import { seedStore } from './seed.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { TYPES, checkPack, packBlanks, packMap, timeText, timeOf, addrOf, README_MAX } from '../shared/wfpack.mjs';
import { startFakeSupabase } from './fake-supabase.mjs';
import { createUpdate } from '../server/update.mjs';
import { appHelp, READONLY_TOOLS, appToolsPersona } from '../server/agents/apptools.mjs';
const APP_TOOLS_PERSONA = appToolsPersona(); // 지시문 속 엔진 낱말 = 기본 글 (엔진별 글은 번역기 phrases)

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200) throw new Error('실서버 포트 금지');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-wfcat-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
await seedStore(DIR, ({ version: 1, people: [{ handle: '@나', name: '나' }, { handle: '@동료', name: '동료' }] }));
// 이 PC의 옛 받은 꾸러미 (0.3.8): 읽지 않고 지우지도 않음
const OLD = path.join(DIR, 'workflows', 'hana.dividend', '1.0.0', 'workflow.json');
fs.mkdirSync(path.dirname(OLD), { recursive: true }); fs.writeFileSync(OLD, '{"id":"hana.dividend"}');
const plan1 = { nodes: [{ id: 'a', kind: 'step', name: '하나', items: [{ type: 'blank', label: '종목', text: '' }, { type: 'query', text: '정리' }], pos: { x: 0, y: 0 } }], edges: [] };
const pack = (id, extra = {}) => ({ id, version: '1.0.0', title: `${id} 제목`, types: ['research'], time: { max: 3 }, plan: plan1, readme: '## 활용 목적\n시험', ...extra });
const KIM = '11111111-2222-3333-4444-555555555555'; // 작성자 = profiles 닉네임 '김' (author_name 칸은 옛 이메일 → 안 읽음)
const row = (id, extra = {}, pk = {}) => ({ id, version: '1.0.0', title: `${id} 제목`, summary: '한 줄', types: ['research'], time_min: null, time_max: 3, author_name: 'old@example.com', author_id: KIM, map: packMap(plan1), pack: pack(id, pk), ...extra });
// 서버 = 가짜 Supabase: 공개 3 (보고서·시간 null·규격 위반) · 검수 대기 1 (안 보임)
const FK = await startFakeSupabase(PORT + 2);
FK.seed(row('kim.weekly-report', { title: '주간 보고서', types: ['marketing', 'nope'], reviewed: true, likes: 2 }, { title: '주간 보고서', types: ['marketing'] }));
FK.seed(row('kim.any-time', { title: '요청 따라', time_max: null }, { title: '요청 따라', time: null }));
FK.profiles.set(KIM, '김');
FK.seed(row('kim.broken', { title: '깨진 것' }, { plan: { nodes: [], edges: [] } }));
FK.seed(row('kim.waiting', { title: '대기', status: 'pending' }));

const results = [];
const log = (k, ok, detail = '') => { results.push({ k, ok }); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: path.join(DIR, 'home'),
  LLM_PREWARM: '0', CLAUDE_BIN: path.join(DIR, 'no-claude.exe'), APP_AUTO_EXIT_MS: '0', WORKFLOW_AGENT_MOCK: '1', ACORA_SUPABASE_URL: FK.url, ACORA_SUPABASE_ANON_KEY: FK.key } });
let srvLog = ''; srv.stderr.on('data', (d) => { srvLog += d; }); srv.stdout.on('data', (d) => { srvLog += d; });
const api = async (method, p, body, headers = {}) => {
  const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const raw = async (p) => { const r = await fetch(BASE + p); return { status: r.status, type: r.headers.get('content-type'), disp: r.headers.get('content-disposition'), buf: Buffer.from(await r.arrayBuffer()) }; };
const list = async (as = '@나', fresh = true) => (await api('GET', `/api/wf-community?as=${encodeURIComponent(as)}${fresh ? '&fresh=1' : ''}`)).body;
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
const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), Buffer.alloc(40)]);
const PDF = Buffer.from('%PDF-1.4\n%시험\n'), SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), ZIP = Buffer.concat([Buffer.from('504b0304', 'hex'), Buffer.alloc(30)]);
const b64 = (b) => b.toString('base64');

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }

  // C1 원본 (서버 없음): 유형 5개 · 시간 한 값 · 꾸러미 검사(옛 칸 버림·time 범위 거절·readme 상한) · 지도 = 글 없음 · 주소 종류 표
  const ck = checkPack(pack('a.b', { industries: ['invest'], rec: true, rank: 0, official: true, setup: ['x'], unit: '5종목' })), ckNull = checkPack(pack('a.b', { time: null }));
  const bad = [{}, pack('X'), pack('a.b', { version: '1.0' }), pack('a.b', { title: '' }), pack('a.b', { time: 3 }), pack('a.b', { time: { min: 5, max: 3 } }), pack('a.b', { time: { min: 0 } }), pack('a.b', { time: { max: 601 } }), pack('a.b', { time: { max: 2.5 } }), pack('acora.x'),
    pack('a.b', { readme: 'x'.repeat(README_MAX + 1) }), pack('a.b', { plan: { nodes: [], edges: [] } }), pack('a.b', { plan: { nodes: [{ id: 'a', items: [{ type: 'shell', text: 'x' }] }], edges: [] } })];
  const mp = packMap({ nodes: [{ id: 's', kind: 'start', name: '비밀', items: [{ type: 'query', text: '비밀' }], pos: { x: 1.4, y: 2 } }, { id: 'a', kind: 'step', items: [], pos: { x: 300, y: 0 } }], edges: [{ from: ['s', 'out'], to: ['a', 'in'] }, { from: ['s', 'out'], to: ['zz', 'in'] }] });
  const A = (s) => addrOf(s);
  const addrOk = A('media:mabc1234')?.url === '/api/media/mabc1234' && A('media:mabc1234').image === true
    && A('draft:PLAN-1-ab/abcd12.png')?.url === '/api/wf-file/draft/PLAN-1-ab/abcd12.png' && A('draft:PLAN-1-ab/abcd12.pdf')?.image === false
    && A('community:01234567-89ab-cdef-0123-456789abcdef/u1.w2/1.jpg')?.url === '/api/wf-file/community/01234567-89ab-cdef-0123-456789abcdef/u1.w2/1.jpg'
    && ['draft:PLAN/x.svg', 'draft:PLAN/abcd.zip', 'draft:../x/abcd.png', 'community:x/y/1.png', 'https://x.kr/a.png', 'file:abcd.png'].every((s) => A(s) === null);
  log('C1 원본', TYPES.map(([k]) => k).join() === 'research,marketing,sales,ops,dev' && timeText(null) === '요청에 따라 다름' && timeText({ min: 25, max: 40 }) === '25~40분' && timeText({ max: 40 }) === '~40분' && timeText({ min: 25 }) === '25분~' && timeText({ min: 30, max: 30 }) === '30분' && timeText(5) === '요청에 따라 다름'
    && timeOf(undefined) === null && timeOf({}) === null && timeOf({ min: '', max: null }) === null && JSON.stringify(timeOf({ min: '7', max: 9 })) === '{"min":7,"max":9}' && timeOf(7) === false && !ck.error && ck.time.max === 3 && !('author' in ck) && ck.types.join() === 'research' && ck.readme.startsWith('## ')
    && ['industries', 'rec', 'rank', 'official', 'setup', 'unit', 'does', 'result'].every((k) => !(k in ck)) && ckNull.time === null && bad.every((x) => checkPack(x).error)
    && JSON.stringify(mp) === '{"nodes":[{"id":"s","kind":"start","pos":{"x":1,"y":2}},{"id":"a","kind":"step","pos":{"x":300,"y":0}}],"edges":[{"from":["s","out"],"to":["a","in"]}]}' && addrOk,
    bad.map((x) => checkPack(x).error).join(' | '));

  // C2 목록 하나: 공개된 것만 · 규격 검사는 열 때 · 카드 칸(유형·시간 한 값·지도·써 본 수) · 꾸러미 글은 없음 · 옛 API 없음 · 옛 받은 폴더 안 읽음·안 지움
  const l1 = await list(), W = (l, id = 'kim.weekly-report') => l.items.find((x) => x.id === id) || {};
  const old = [await api('GET', '/api/wf-catalog?as=%40나'), await api('PUT', '/api/wf-tabs', { as: '@나', tabs: [] }), await api('POST', '/api/wf-community/download', { as: '@나', id: 'kim.weekly-report', trust: true }), await api('DELETE', '/api/wf-community/kim.weekly-report?as=%40나')];
  const w1 = W(l1);
  log('C2 목록 하나', l1.on === true && l1.items.map((x) => x.id).sort().join() === 'kim.any-time,kim.broken,kim.weekly-report' && l1.items[0].id === 'kim.weekly-report'
    && w1.types.join() === 'marketing' && JSON.stringify(w1.time) === '{"max":3}' && W(l1, 'kim.any-time').time === null && w1.tries === 0 && w1.likes === 2 && w1.reviewed === true && w1.author === '김'
    && w1.map.nodes.length === 1 && !('name' in w1.map.nodes[0]) && !w1.plan && !w1.readme && !('industries' in w1) && !('steps' in w1) && !('have' in w1)
    && l1.saved.length === 0 && l1.trusted.length === 0 && l1.me === null && old.every((x) => x.status === 404) && fs.existsSync(OLD),
    `${l1.items.map((x) => x.id)} 옛 API ${old.map((x) => x.status)}`);

  // C3 Saved·신뢰 기억 = 사람별 id 목록 (같은 자리·같은 모양) · SSE 그 사람 창에만 · 값 검사
  const me = listen('@나'), you = listen('@동료'); await sleep(300);
  const s1 = await api('PUT', '/api/wf-saved', { as: '@나', id: 'kim.weekly-report', saved: true });
  await api('PUT', '/api/wf-saved', { as: '@나', id: 'kim.any-time', saved: true }); await api('PUT', '/api/wf-saved', { as: '@나', id: 'kim.weekly-report', saved: true });
  const t1 = await api('PUT', '/api/wf-trust', { as: '@나', id: 'kim.any-time', trusted: true });
  const l3 = await list(), y3 = await list('@동료');
  const un = await api('PUT', '/api/wf-saved', { as: '@나', id: 'kim.any-time', saved: false });
  const vb = [await api('PUT', '/api/wf-saved', { as: '@나', id: '../x', saved: true }), await api('PUT', '/api/wf-trust', { as: '@나', id: 'kim.any-time', trusted: 'yes' }), await api('PUT', '/api/wf-trust', { as: '@누구', id: 'kim.any-time', trusted: true })];
  await sleep(300); me.close(); you.close();
  log('C3 Saved·신뢰 기억', s1.status === 200 && t1.body.trusted.join() === 'kim.any-time' && l3.saved.join() === 'kim.any-time,kim.weekly-report' && l3.trusted.join() === 'kim.any-time' && y3.saved.length === 0 && y3.trusted.length === 0
    && un.body.saved.join() === 'kim.weekly-report' && un.body.trusted.join() === 'kim.any-time' && vb.every((x) => x.status === 400)
    && me.events.some((e) => e.type === 'WF_CATALOG_UPDATED' && e.as === '@나' && Array.isArray(e.trusted)) && !you.events.some((e) => e.type === 'WF_CATALOG_UPDATED'),
    `${l3.saved} / ${l3.trusted} · ${vb.map((x) => x.status)}`);

  // C4 바로 써보기 = 서버에서 읽어 대화에 실음: 신뢰 안 함 409 · trust:true 201 · 기억한 신뢰는 그냥 · tries +1 (시작마다) · 독립 대화 · 없는 것·대기·규격 위반 · 남의 대화
  const ag = (await api('POST', '/api/agents', { as: '@나', name: '시험agent' })).body, agentId = ag.agent?.id || ag.project?.id || ag.id;
  const conv = (await api('POST', '/api/convs', { as: '@나', projectId: agentId })).body.conv, solo = (await api('POST', '/api/convs', { as: '@나' })).body.conv;
  const ws = (c, id, extra = {}) => api('POST', `/api/convs/${c.id}/wf-start`, { as: '@나', id, ...extra });
  const w0 = await ws(conv, 'kim.weekly-report'), w4 = await ws(conv, 'kim.weekly-report', { trust: true }), w5 = await ws(solo, 'kim.any-time'), w6 = await ws(solo, 'kim.weekly-report', { trust: true });
  const wx = [await ws(conv, 'nope.nope', { trust: true }), await ws(conv, 'kim.waiting', { trust: true }), await ws(conv, 'kim.broken', { trust: true }), await api('POST', `/api/convs/${conv.id}/wf-start`, { as: '@동료', id: 'kim.weekly-report', trust: true })];
  await sleep(300);
  const got = (await api('GET', `/api/convs/${conv.id}/messages?as=%40나`)).body, m = (got.messages || []).find((x) => x.wfStart), sm = w5.body.message;
  log('C4 바로 써보기', w0.status === 409 && w0.body.error === 'WF_UNTRUSTED' && w4.status === 201 && m?.authorType === 'agent' && m.author === '시험agent' && m.wfStart.id === 'kim.weekly-report'
    && m.wfStart.time?.max === 3 && !('unit' in m.wfStart) && packBlanks(m.wfStart.plan).length === 1 && got.conv?.title === '주간 보고서' && w5.status === 201 && sm?.wfStart.time === null && w6.status === 201
    && wx.map((x) => x.status).join() === '404,404,422,403' && FK.workflows.get('kim.weekly-report').tries === 2 && FK.workflows.get('kim.any-time').tries === 1 && FK.workflows.get('kim.waiting').tries === 0
    && (await list('@나', false)).items.find((x) => x.id === 'kim.weekly-report').tries === 2,
    `${w0.status} ${w4.status} ${w5.status} 오류 ${wx.map((x) => x.status)} tries ${FK.workflows.get('kim.weekly-report').tries}`);

  // C5 꾸러미 전체 (패널·복사): readme·유형·시간 · 작성자 = 서버 이름 · 규격 위반 422 · 대기 404
  const pk = (await api('GET', '/api/wf-community/pack?as=%40나&id=kim.weekly-report')).body.pack, pb = await api('GET', '/api/wf-community/pack?as=%40나&id=kim.broken'), pw = await api('GET', '/api/wf-community/pack?as=%40나&id=kim.waiting');
  log('C5 꾸러미 전체', pk?.readme === '## 활용 목적\n시험' && pk.types.join() === 'marketing' && pk.time?.max === 3 && pk.author === '김' && pk.plan.nodes.length === 1 && pb.status === 422 && pw.status === 404, `${pb.status} ${pw.status}`);

  // C6 좋아요 (익명 기기, 하나만, 취소, 대기 것 403)
  const k1 = await api('POST', '/api/wf-community/like', { as: '@나', id: 'kim.any-time', liked: true }), k2 = await api('POST', '/api/wf-community/like', { as: '@나', id: 'kim.any-time', liked: true });
  const lk = await list(), k3 = await api('POST', '/api/wf-community/like', { as: '@나', id: 'kim.any-time', liked: false }), kw = await api('POST', '/api/wf-community/like', { as: '@나', id: 'kim.waiting', liked: true });
  log('C6 좋아요', k1.body.likes === 1 && k2.body.likes === 1 && W(lk, 'kim.any-time').liked === true && k3.body.likes === 0 && kw.status === 403 && FK.likes.size === 0);

  // C7 Workflow 도우미 = 목록 하나 (가짜 답): 낱말로 고름 · 기록 하나 · 사람마다 따로 · 옛 scope 무시 · 값 검사
  const h1 = await api('POST', '/api/wf-helper', { as: '@나', text: '주간 보고서 써 주는 거' }), h2 = await api('POST', '/api/wf-helper', { as: '@나', text: 'zzzz', scope: 'comm' });
  const hg = (await api('GET', '/api/wf-helper?as=%40나&scope=comm')).body, hy = (await api('GET', '/api/wf-helper?as=%40동료')).body;
  const hb = [await api('POST', '/api/wf-helper', { as: '@나', text: '  ' }), await api('POST', '/api/wf-helper', { as: '@누구', text: '안녕' })].map((x) => x.status);
  log('C7 Workflow 도우미', h1.status === 200 && h1.body.message.picks.includes('kim.weekly-report') && h1.body.message.mock === true && h2.body.message.picks.length === 0 && hg.messages.length === 4 && hy.messages.length === 0 && hb.join() === '400,400',
    `${h1.body.message?.picks} · ${hg.messages?.length}`);

  // C8 올리기 고르기 (drafts, v9 F1): 내 대화의 workflow · 올라갈 모양이 같으면 한 줄(먼저 만든 판) · 단계를 고친 판은 따로 · agent(projectId)·plan 포함 · 독립 대화 = projectId null · 최신순 · 남은 안 보임
  const fill = (msg) => ({ ...msg.wfStart.plan, nodes: msg.wfStart.plan.nodes.map((n) => ({ ...n, items: n.items.map((it) => (it.type === 'blank' ? { ...it, text: 'C:/내 파일.txt' } : it)) })) });
  const p1 = await api('POST', `/api/convs/${conv.id}/plan`, { as: '@나', plan: fill(m), fromMsg: m.id }); await sleep(500);
  const p2 = await api('POST', `/api/convs/${solo.id}/plan`, { as: '@나', plan: fill(sm), fromMsg: sm.id }); await sleep(20); // 빈칸만 다르게 채운 같은 판 = 앞 줄로 합쳐짐
  const sp = fill(sm), p3 = await api('POST', `/api/convs/${solo.id}/plan`, { as: '@나', plan: { ...sp, nodes: sp.nodes.map((n) => (n.kind === 'step' ? { ...n, name: '고친 단계' } : n)) } });
  const dr = (await api('GET', '/api/wf-community/drafts?as=%40나')).body.drafts || [], dy = (await api('GET', '/api/wf-community/drafts?as=%40동료')).body.drafts || [];
  const dA = dr.find((x) => x.convId === conv.id), dS = dr.find((x) => x.convId === solo.id);
  log('C8 올리기 고르기', p1.status === 201 && p2.status === 201 && p3.status === 201 && dr.length === 2 && dr[0].convId === solo.id && dS?.steps.join() === '고친 단계' && dA?.projectId === agentId && dS?.projectId === null && dA.plan.nodes.length >= 1 && Array.isArray(dA.plan.edges) && dA.steps.join() === '하나' && dy.length === 0,
    `${p1.status}/${p2.status}/${p3.status} ${dr.map((x) => `${x.convId === conv.id ? 'agent' : 'solo'}:${x.projectId}`)} ${dA?.steps}`);

  // C9 임시 저장·초안 파일: 칸·소개 저장/이어 읽기 · 그림 = 앞 바이트(png를 .jpg로 줘도 png) · pdf · SVG·zip·가짜 xlsx 415 · 10MB 413 · 남의 것 404 · 파일 길(그림 inline·첨부 attachment)
  const dp = (body) => api('POST', '/api/wf-community/draft/file', { as: '@나', planId: dA.planId, ...body });
  const g0 = (await api('GET', `/api/wf-community/draft?as=%40나&planId=${dA.planId}`)).body.draft;
  const sv = await api('PUT', '/api/wf-community/draft', { as: '@나', planId: dA.planId, fields: { title: '내 보고서', types: ['ops', 'nope'], time: null, author: '나' }, readme: '## 활용 목적\n초안', base: 0 });
  const fImg = await dp({ name: '사진.jpg', data: b64(PNG) }), fPdf = await dp({ name: '설명.PDF', data: b64(PDF) });
  const fx = [await dp({ name: 'x.svg', data: b64(SVG) }), await dp({ name: 'x.png', data: b64(SVG) }), await dp({ name: 'x.zip', data: b64(ZIP) }), await dp({ name: 'x.xlsx', data: b64(PDF) }),
    await dp({ name: 'big.png', data: b64(Buffer.concat([PNG, Buffer.alloc(10 * 1024 * 1024)])) }), await api('POST', '/api/wf-community/draft/file', { as: '@동료', planId: dA.planId, name: 'a.png', data: b64(PNG) }),
    await api('PUT', '/api/wf-community/draft', { as: '@나', planId: dA.planId, fields: {}, readme: 'x'.repeat(README_MAX + 1) })];
  const g1 = (await api('GET', `/api/wf-community/draft?as=%40나&planId=${dA.planId}`)).body.draft;
  const ri = await raw(addrOf(fImg.body.addr)?.url || '/x'), rp = await raw(addrOf(fPdf.body.addr)?.url || '/x'), rn = await raw('/api/wf-file/draft/..%2F..%2Fstate.json');
  log('C9 임시 저장·초안 파일', g0 === null && sv.status === 200 && g1?.fields.title === '내 보고서' && g1.fields.types.join() === 'ops' && g1.fields.time === null && !('author' in g1.fields) && g1.rev === 1 && sv.body.rev === 1 && g1.readme === '## 활용 목적\n초안' && g1.files.length === 2
    && fImg.status === 200 && /^draft:[\w-]+\/[a-z0-9]+\.png$/.test(fImg.body.addr) && fImg.body.image === true && fPdf.body.addr.endsWith('.pdf') && fPdf.body.image === false
    && fx.map((x) => x.status).join() === '415,415,415,415,413,404,400' && ri.status === 200 && ri.type === 'image/png' && ri.disp === 'inline' && ri.buf.equals(PNG)
    && rp.status === 200 && rp.type === 'application/pdf' && /^attachment/.test(rp.disp) && rn.status === 404,
    `${fImg.body.addr} 오류 ${fx.map((x) => x.status)} 파일 ${ri.status}/${rp.status}/${rn.status}`);

  // C10 올리기: 로그인 없이 401 · 로그인 · 없는 초안 파일 400 · 소개 속 draft: → Storage(내 폴더) → community: · 행 = types·map(글 없음)·time·readme (step_names 안 씀) · 빈칸 값 비움 · 초안 폴더 지움 · 검수 대기
  const body = { as: '@나', convId: conv.id, planId: dA.planId, title: '내 보고서', summary: '한 주 → 보고서', types: ['ops', 'nope'], time: null,
    readme: `## 결과물 미리보기\n![화면](${fImg.body.addr})\n[설명서](${fPdf.body.addr})\n다시 ![같은 화면](${fImg.body.addr}).` };
  const up0 = await api('POST', '/api/wf-community/upload', body);
  await api('POST', '/api/wf-community/login', { as: '@나', email: 'me@example.com' }); const vf = await api('POST', '/api/wf-community/verify', { as: '@나', email: 'me@example.com', code: '123456' });
  // 닉네임 (v9 B1·B3): 없으면 올리기 409 · 짧음 · 금지 이름 · 이미 쓰는 이름(대소문자 무시) · 정함 → me.nickname
  const upNick = await api('POST', '/api/wf-community/upload', body), lNo = await list();
  const nk = [await api('POST', '/api/wf-community/nickname', { as: '@나', nickname: '나' }), await api('POST', '/api/wf-community/nickname', { as: '@나', nickname: 'Acora팬' }), await api('POST', '/api/wf-community/nickname', { as: '@나', nickname: '김' })];
  FK.profiles.set('99999999-2222-3333-4444-555555555555', 'Bee'); const nkT = await api('POST', '/api/wf-community/nickname', { as: '@나', nickname: 'bee' }), nkOk = await api('POST', '/api/wf-community/nickname', { as: '@나', nickname: '나나' });
  const nkOff = await api('POST', '/api/wf-community/nickname', { as: '@동료', nickname: '동료동료' });
  log('C10a 닉네임', upNick.status === 409 && upNick.body.error === 'NICKNAME_REQUIRED' && lNo.me?.nickname === '' && vf.body.me?.nickname === ''
    && nk.map((x) => x.body.error).join() === 'INVALID_NICK,NICK_RESERVED,INVALID_NICK' && nkT.status === 409 && nkT.body.error === 'NICK_TAKEN' && nkOk.status === 200 && nkOk.body.me.nickname === '나나' && nkOff.status === 401,
    `${upNick.status} ${nk.map((x) => x.status)} ${nkT.status} ${nkOk.status} ${nkOff.status}`);
  const upMiss = await api('POST', '/api/wf-community/upload', { ...body, readme: `![x](draft:${dA.planId}/zzzz99.png)` }), upBad = await api('POST', '/api/wf-community/upload', { ...body, time: { min: 5, max: 3 } });
  const up1 = await api('POST', '/api/wf-community/upload', body), r1 = FK.workflows.get(up1.body.id), uid = [...FK.users.values()].find((x) => x.email === 'me@example.com')?.id;
  const keys = [...FK.files.keys()].sort(), rd = r1?.pack?.readme || '';
  const l10 = await list();
  log('C10 올리기', up0.status === 401 && vf.status === 200 && upMiss.status === 400 && upMiss.body.error === 'DRAFT_FILE_NOT_FOUND' && upBad.status === 400 && up1.status === 200 && up1.body.status === 'pending'
    && keys.join() === `${uid}/${up1.body.id}/1.png,${uid}/${up1.body.id}/2.pdf` && FK.files.get(keys[0]).type === 'image/png' && FK.files.get(keys[1]).type === 'application/pdf'
    && !rd.includes('draft:') && rd.split(`community:${uid}/${up1.body.id}/1.png`).length === 3 && rd.includes(`community:${uid}/${up1.body.id}/2.pdf`)
    && r1.types.join() === 'ops' && r1.time_min === null && r1.time_max === null && r1.pack.time === null && r1.pack.types.join() === 'ops' && r1.step_names.length === 0 && !r1.author_name && !('author' in r1.pack)
    && JSON.stringify(r1.map) === JSON.stringify(packMap(r1.pack.plan)) && r1.map.nodes.every((n) => Object.keys(n).join() === 'id,kind,pos') && r1.pack.plan.nodes.find((n) => n.id === 'a').items[0].text === ''
    && !fs.existsSync(path.join(DIR, 'wf_drafts', dA.planId)) && !l10.items.some((x) => x.id === up1.body.id) && l10.mine.some((x) => x.id === up1.body.id && x.status === 'pending') && l10.me?.nickname === '나나',
    `${up0.status} ${upMiss.status} ${upBad.status} ${up1.status} ${up1.body.reason || ''} 파일 ${keys.length}`);

  // C11 승인 뒤 목록 · community: 파일 길 (서버가 받아 흘려보냄, 그림 inline · 첨부 attachment · 내용이 확장자와 다르면 415 · 없는 것 404)
  FK.approve(up1.body.id, false);
  const l11 = await list(), it = W(l11, up1.body.id), pk11 = (await api('GET', `/api/wf-community/pack?as=%40나&id=${up1.body.id}`)).body.pack;
  const imgA = addrOf(`community:${uid}/${up1.body.id}/1.png`), pdfA = addrOf(`community:${uid}/${up1.body.id}/2.pdf`);
  FK.putFile(`${uid}/${up1.body.id}/9.png`, SVG, 'image/png');
  const c1 = await raw(imgA?.url || '/x'), c2 = await raw(pdfA?.url || '/x'), c3 = await raw(`/api/wf-file/community/${uid}/${up1.body.id}/9.png`), c4 = await raw(`/api/wf-file/community/${uid}/${up1.body.id}/8.png`);
  log('C11 공개 · community: 파일', it.types?.join() === 'ops' && it.time === null && it.author === '나나' && pk11?.author === '나나' && it.map?.nodes.length === r1?.map.nodes.length && it.reviewed === false && pk11?.readme === rd
    && c1.status === 200 && c1.type === 'image/png' && c1.disp === 'inline' && c1.buf.equals(PNG) && c2.status === 200 && /^attachment/.test(c2.disp) && c2.buf.equals(PDF) && c3.status === 415 && c4.status === 404,
    `${c1.status} ${c2.status} ${c3.status} ${c4.status}`);

  // C12 app_help: 주제 목록 · 주제 절 · 본문 낱말 · 읽기 전용 도구 · 지시문 한 줄 · Workflows 도움말에 업종·Community 없음
  const hl = appHelp(''), hi = appHelp('입력칸'), hf = appHelp('깃발'), hw = appHelp('Workflows');
  log('C12 app_help', /주제: .*입력칸.*권한 Mode/.test(hl) && hi.startsWith('용어') && hi.includes('\n## 입력칸') && /여기서 확인/.test(hf) && READONLY_TOOLS.includes('app_help') && APP_TOOLS_PERSONA.includes('app_help')
    && hw.includes('작업 유형') && !/업종|Community/.test(hw), `${hl.length}/${hi.length}/${hf.length}/${hw.length}`);

  // C13 새 버전 알림 (자동 설치 없음): 더 새 태그면 latest·Releases 주소 · 같거나 옛것이면 null · 저장소 없으면 확인 안 함 · 실패해도 null
  const upOf = async (repo, tag, fail) => { let out; await createUpdate({ repo, get: async () => { if (fail) throw new Error('x'); return { status: 200, body: Buffer.from(JSON.stringify({ tag_name: tag })) }; } })
    .route({ method: 'GET' }, null, new URL('http://x/api/app/update'), { sendJson: (_r, _c, j) => { out = j; } }); return out; };
  const u1 = await upOf('me/acora', 'v99.0.0'), u2 = await upOf('me/acora', 'v0.0.1'), u3 = await upOf('', 'v99.0.0'), u4 = await upOf('me/acora', 'v99.0.0', true);
  log('C13 새 버전 알림', u1.latest === '99.0.0' && u1.url === 'https://github.com/me/acora/releases/latest' && u2.latest === null && u3.latest === null && u4.latest === null && !!u1.current, `${u1.latest} ${u2.latest} ${u3.latest} ${u4.latest}`);

  // C14 쓰기 규칙: 다른 출처 403 · JSON 아님 415
  const bo = await api('PUT', '/api/wf-trust', { as: '@나', id: 'kim.any-time', trusted: false }, { origin: 'http://evil.example' });
  const nj = await fetch(BASE + '/api/wf-saved', { method: 'PUT', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ as: '@나', id: 'kim.any-time', saved: true }) });
  log('C14 쓰기 규칙', bo.status === 403 && nj.status === 415, `${bo.status} ${nj.status}`);
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  osx.killTree(srv, { wait: true });
  await FK.close();
  const pass = results.filter((r) => r.ok).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
