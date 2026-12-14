// Workflows 서버 시험 (v7 Z1, docs/specs/next-build-v7.md 5절 약속, Claude 안 씀, 가짜 Supabase tests/fake-supabase.mjs)
//   원본(TYPES·timeText·checkPack·packMap·주소 표) · 목록 하나(업종·탭·공식 없음, 옛 받은 폴더 안 읽음·안 지움) · Saved·신뢰 기억(사람별 id) · 바로 써보기(신뢰 문·서버에서 읽음·tries +1·독립 대화)
//   · 꾸러미 전체 · 좋아요 · 도우미(목록 하나) · 올리기 고르기(drafts) · 임시 저장·초안 파일(그림 판정·SVG·zip 거절·10MB) · 올리기(Storage·community: 바꿈·map·types·초안 지움) · 파일 길 · 쓰기 규칙
//   · v16 받기: 상한 없음(쪽 읽기) · 동시에 묻기 (가짜 기록 FK.log)
//   · v13 Community: 한 목록(workflow + skill, kind) · skill 전체 · 좋아요 두 표 · 설치 = Plugins 목록 출처 길(가짜 GitHub 폴더, 설치됨·새 판·횟수) · GitHub 찾기·저장소 확인 · 올린 꾸러미의 skills
// 사용: node tests/wf_catalog_api.mjs   (포트 PORT=4315 기본, 빈 저장소)
import { spawn } from 'node:child_process';
import osx from '../shared/os.cjs';
import { seedStore } from './seed.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { types, README_HEADS, checkPack, checkSkill, cleanSkills, planPrompt, promptOf, readme0, packBlanks, packMap, timeText, timeOf, addrOf, README_MAX, CODE_RE } from '../shared/wfpack.mjs';
import { startFakeSupabase } from './fake-supabase.mjs';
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

// 가짜 GitHub (ACORA_TEST_GH_DIR): 스킬 하나짜리 저장소(맨 위 SKILL.md) · 플러그인 둘이 든 저장소 · 스킬 없는 저장소 · 찾기 답
const GH = path.join(DIR, 'gh'), UI_SECRET = 'ui-' + Math.random().toString(36).slice(2);
const put = (rel, text) => { const f = path.join(GH, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof text === 'string' ? text : JSON.stringify(text)); };
const skillMd = (name) => `---\nname: ${name}\ndescription: ${name} 설명\n---\n본문`;
put('blader/humanizer/SKILL.md', skillMd('humanizer')); put('blader/humanizer/README.md', '읽어 보기');
put('obra/superpowers/.claude-plugin/marketplace.json', { name: 'sp', plugins: [{ name: 'superpowers', source: './' }, { name: 'extra', source: './extra' }] });
put('obra/superpowers/skills/brainstorm/SKILL.md', skillMd('brainstorm')); put('obra/superpowers/extra/skills/other/SKILL.md', skillMd('other'));
put('acme/empty/README.md', '스킬 없음');
put('search.json', { seo: [{ repo: 'AgriciDaniel/claude-seo', description: 'SEO skill', stars: 35000 }, { repo: 'bad repo', description: '', stars: 1 }], toomany: 'limit' });
const SHA = (c) => c.repeat(40);

const results = [];
const log = (k, ok, detail = '') => { results.push({ k, ok }); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: path.join(DIR, 'home'),
  LLM_PREWARM: '0', CLAUDE_BIN: path.join(DIR, 'no-claude.exe'), APP_AUTO_EXIT_MS: '0', WORKFLOW_AGENT_MOCK: '1', ACORA_SUPABASE_URL: FK.url, ACORA_SUPABASE_ANON_KEY: FK.key, ACORA_TEST_GH_DIR: GH, ACORA_UI_SECRET: UI_SECRET } });
const HUMAN = { origin: BASE, 'x-acora-ui': UI_SECRET }; // 사람 전용 API (바탕화면 앱 화면)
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
  // 원본 v13: 유형 7개 · 기본 소개 7절(블록 둘) · 쓰는 skill(저장소 모양만, 소문자, 8개) · 꾸러미에 skills 남음 · skill 규격 · 단계 → 프롬프트(빈칸 = {{칸 이름}})
  const r0 = readme0('미리 채운 글'), ckS = checkPack(pack('a.b', { skills: ['Blader/Humanizer', 'blader/humanizer', 'x', 'a/b c', ...Array.from({ length: 9 }, (_, i) => `o/r${i}`)] }));
  const sk = (x = {}) => ({ id: 'skill.humanizer', repo: 'Blader/Humanizer', ref: SHA('a'), plugin: 'humanizer', title: 'humanizer', types: ['design', 'nope'], readme: '## 이럴 때', ...x });
  const skOk = checkSkill(sk()), skBad = [sk({ id: 'kim.x' }), sk({ repo: 'x' }), sk({ ref: 'abc' }), sk({ plugin: '' }), sk({ title: '' }), sk({ readme: 'x'.repeat(README_MAX + 1) })];
  const pp = planPrompt({ title: '주간 보고서', summary: '한 줄', plan: plan1 });
  log('C1b 원본 v13', README_HEADS.length === 7 && r0.split('\n## ').length === 7 && r0.includes('## 작동 방식\n\n```workflow\n```') && promptOf(r0) === '미리 채운 글' && promptOf('## 글만') === ''
    && ckS.skills.join() === 'blader/humanizer,o/r0,o/r1,o/r2,o/r3,o/r4,o/r5,o/r6' && checkPack(pack('a.b')).skills.length === 0 && cleanSkills('x').length === 0
    && skOk.repo === 'blader/humanizer' && skOk.types.join() === 'design' && skBad.every((x) => checkSkill(x).error)
    && pp.includes('목표: 주간 보고서') && pp.includes('- 종목: {{종목}}') && pp.includes('## 1단계. 하나') && pp.includes('- 정리') && !pp.includes('undefined'),
    `${ckS.skills} · ${skBad.map((x) => checkSkill(x).error).join(' | ')}`);
  log('C1 원본', types().map(([k]) => k).join() === 'research,marketing,sales,ops,dev,design,video' && timeText(null) === '요청에 따라 다름' && timeText({ min: 25, max: 40 }) === '25~40분' && timeText({ max: 40 }) === '~40분' && timeText({ min: 25 }) === '25분~' && timeText({ min: 30, max: 30 }) === '30분' && timeText(5) === '요청에 따라 다름'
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
  // C4b 복사도 사용 수 +1 (12-14 W7): 공개된 것만 · 잘못된 id 400 · 모르는 사람 400
  const cp = await api('POST', '/api/wf-community/copied', { as: '@나', id: 'kim.weekly-report' }), cpw = await api('POST', '/api/wf-community/copied', { as: '@나', id: 'kim.waiting' });
  const cpx = [await api('POST', '/api/wf-community/copied', { as: '@나', id: '../x' }), await api('POST', '/api/wf-community/copied', { as: '@없음', id: 'kim.weekly-report' })];
  log('C4b 복사 = 사용 +1', cp.status === 200 && cpw.status === 200 && FK.workflows.get('kim.weekly-report').tries === 3 && FK.workflows.get('kim.waiting').tries === 0 && cpx.map((x) => x.status).join() === '400,400'
    && (await list('@나', false)).items.find((x) => x.id === 'kim.weekly-report').tries === 3, `${cp.status} ${cpw.status} ${cpx.map((x) => x.status)} tries ${FK.workflows.get('kim.weekly-report').tries}`);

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
  const p2 = await api('POST', `/api/convs/${solo.id}/plan`, { as: '@나', plan: fill(sm), fromMsg: sm.id }); // 빈칸만 다르게 채운 같은 판 = 앞 줄로 합쳐짐
  // 같은 대화 = p2가 도는 동안 409 → 받아 줄 때까지 다시 보냄 (바쁨 판단은 서버 하나, wf_upload_ui send와 같은 방식 · 사례 99)
  const send = async (cid, body) => { let x; for (let i = 0; i < 40; i++) { x = await api('POST', `/api/convs/${cid}/plan`, body); if (x.status !== 409) break; await sleep(300); } return x; };
  const sp = fill(sm), p3 = await send(solo.id, { as: '@나', plan: { ...sp, nodes: sp.nodes.map((n) => (n.kind === 'step' ? { ...n, name: '고친 단계' } : n)) } });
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
  // C10c 인증번호 (v19 A1): 자릿수 기준 = shared CODE_RE (6~10) · 8자리 그대로 Supabase로 · 429 = RATE_LIMITED 한 줄 (코드 틀림 아님) · 그 밖 4xx = 코드 틀림
  {
    const V = (email, code) => api('POST', '/api/wf-community/verify', { as: '@동료', email, code });
    const v5 = await V('me@example.com', '12345'), v11 = await V('me@example.com', '12345678901'), vBad = await V('me@example.com', '654321'), vRate = await V('rate@example.com', '123456');
    const lRate = await api('POST', '/api/wf-community/login', { as: '@동료', email: 'ratesend@example.com' });
    const v8cut = await V('code8@example.com', '123456'), v8 = await V('code8@example.com', '12345678');
    await api('POST', '/api/wf-community/logout', { as: '@동료' });
    log('C10c 인증번호 자릿수·429', CODE_RE.test('123456') && CODE_RE.test('1234567890') && !CODE_RE.test('12345') && !CODE_RE.test('12345678901') && v5.status === 400 && v5.body.error === 'INVALID_CODE' && v11.status === 400
      && vBad.status === 400 && vBad.body.error === 'INVALID_CODE' && vRate.status === 429 && vRate.body.error === 'RATE_LIMITED' && vRate.body.reason === '잠시 뒤 다시 해 주세요.' && lRate.status === 429 && lRate.body.error === 'RATE_LIMITED'
      && v8cut.status === 400 && v8.status === 200 && v8.body.me?.email === 'code8@example.com', JSON.stringify([v5.status, v11.status, vBad.body, vRate.body, lRate.body, v8cut.status, v8.status]));
  }
  await api('POST', '/api/wf-community/login', { as: '@나', email: 'me@example.com' }); const vf = await api('POST', '/api/wf-community/verify', { as: '@나', email: 'me@example.com', code: '123456' });
  // 닉네임 (v9 B1·B3): 없으면 올리기 409 · 짧음 · 띄어쓰기 · 금지어 없음(Claudia·비공식 통과, 'AI'만 거절) · 이미 쓰는 이름(대소문자 무시) · 정함 → me.nickname
  const upNick = await api('POST', '/api/wf-community/upload', body), lNo = await list();
  const nk = [await api('POST', '/api/wf-community/nickname', { as: '@나', nickname: '나' }), await api('POST', '/api/wf-community/nickname', { as: '@나', nickname: '마케팅 봇' }), await api('POST', '/api/wf-community/nickname', { as: '@나', nickname: '김' })];
  FK.profiles.set('99999999-2222-3333-4444-555555555555', 'Bee'); const nkT = await api('POST', '/api/wf-community/nickname', { as: '@나', nickname: 'bee' }), nkFree = [await api('POST', '/api/wf-community/nickname', { as: '@나', nickname: 'Claudia' }), await api('POST', '/api/wf-community/nickname', { as: '@나', nickname: '비공식' }), await api('POST', '/api/wf-community/nickname', { as: '@나', nickname: 'AI' })], nkOk = await api('POST', '/api/wf-community/nickname', { as: '@나', nickname: '나나' }); // v19 A3: 금지어 없음 · 이름 규칙 = agent와 같음
  const nkOff = await api('POST', '/api/wf-community/nickname', { as: '@동료', nickname: '동료동료' });
  log('C10a 닉네임', upNick.status === 409 && upNick.body.error === 'NICKNAME_REQUIRED' && lNo.me?.nickname === '' && vf.body.me?.nickname === ''
    && nk.map((x) => x.body.error).join() === 'INVALID_NICK,INVALID_NICK,INVALID_NICK' && nkFree.map((x) => x.status).join() === '200,200,400' && nkT.status === 409 && nkT.body.error === 'NICK_TAKEN' && nkOk.status === 200 && nkOk.body.me.nickname === '나나' && nkOff.status === 401,
    `${upNick.status} ${nk.map((x) => x.status)} ${nkT.status} ${nkOk.status} ${nkOff.status}`);
  const upMiss = await api('POST', '/api/wf-community/upload', { ...body, readme: `![x](draft:${dA.planId}/zzzz99.png)` }), upBad = await api('POST', '/api/wf-community/upload', { ...body, time: { min: 5, max: 3 } }), upMedia = await api('POST', '/api/wf-community/upload', { ...body, readme: '![x](media:mabcdef12)' }); // 내 PC 사진 = 400 (점검 G6)
  const up1 = await api('POST', '/api/wf-community/upload', body), r1 = FK.workflows.get(up1.body.id), uid = [...FK.users.values()].find((x) => x.email === 'me@example.com')?.id;
  const keys = [...FK.files.keys()].sort(), rd = r1?.pack?.readme || '';
  const l10 = await list();
  log('C10 올리기', up0.status === 401 && vf.status === 200 && upMiss.status === 400 && upMiss.body.error === 'DRAFT_FILE_NOT_FOUND' && upMedia.body.error === 'MEDIA_IN_README' && upBad.status === 400 && up1.status === 200 && up1.body.status === 'pending'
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

  // C12 app_help: 주제 목록 · 주제 절 · 본문 낱말 · 읽기 전용 도구 · 지시문 한 줄 · Community 도움말(workflow + skill, 업종 없음)
  const hl = appHelp(''), hi = appHelp('입력칸'), hf = appHelp('깃발'), hw = appHelp('Community');
  log('C12 app_help', /주제: .*입력칸.*권한 Mode/.test(hl) && hi.startsWith('용어') && hi.includes('\n## 입력칸') && /여기서 확인/.test(hf) && READONLY_TOOLS.includes('app_help') && APP_TOOLS_PERSONA.includes('app_help')
    && hw.includes('\n## 커뮤니티(Community) 화면') && hw.includes('작업 유형 7개') && hw.includes('[설치]') && !/업종/.test(hw), `${hl.length}/${hi.length}/${hf.length}/${hw.length}`);

  // (C13 새 버전 알림은 v19 B3에서 없앰: 확인 길 = 바탕화면 앱 하나, tests/desktop_update.mjs)

  // C14 쓰기 규칙: 다른 출처 403 · JSON 아님 415
  const bo = await api('PUT', '/api/wf-trust', { as: '@나', id: 'kim.any-time', trusted: false }, { origin: 'http://evil.example' });
  const nj = await fetch(BASE + '/api/wf-saved', { method: 'PUT', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ as: '@나', id: 'kim.any-time', saved: true }) });
  log('C14 쓰기 규칙', bo.status === 403 && nj.status === 415, `${bo.status} ${nj.status}`);

  // ---- v13 Community (workflow + skill)
  // C15 한 목록: kind 둘 · 좋아요 → 최신 한 줄 · skill 줄(저장소·별·작성자 = 저장소 주인·설치 안 됨) · 대기·규격 위반 skill은 없음 · workflow 줄 skills = 꾸러미에서 꺼냄(저장소 모양만)
  FK.addSkill(sk({ title: '사람 글처럼', summary: 'AI 티 나는 글을 고침', stars: 77000, likes: 5, types: ['marketing'], readme: '## 이럴 때 쓰세요\n글을 고칠 때' }));
  FK.addSkill(sk({ id: 'skill.superpowers', repo: 'obra/superpowers', ref: SHA('b'), plugin: 'superpowers', title: 'superpowers', stars: 332000, types: ['dev'] }));
  FK.addSkill(sk({ id: 'skill.hidden', repo: 'x/hidden', status: 'pending' })); FK.addSkill(sk({ id: 'skill.broken', repo: 'x/broken', ref: 'zz' }));
  FK.seed(row('kim.with-skill', { title: '글 다듬기' }, { title: '글 다듬기', skills: ['Blader/Humanizer', 'not a repo'] }));
  const l15 = await list(), s15 = W(l15, 'skill.humanizer'), w15 = W(l15, 'kim.with-skill');
  log('C15 한 목록', l15.items[0].id === 'skill.humanizer' && s15.kind === 'skill' && s15.repo === 'blader/humanizer' && s15.stars === 77000 && s15.author === 'blader' && s15.likes === 5 && s15.tries === 0 && s15.installed === false && s15.update === false
    && s15.types.join() === 'marketing' && !s15.readme && W(l15, 'skill.superpowers').kind === 'skill' && !l15.items.some((x) => x.id === 'skill.hidden' || x.id === 'skill.broken')
    && w15.kind === 'workflow' && w15.skills.join() === 'blader/humanizer' && W(l15).kind === 'workflow' && W(l15).skills.length === 0 && !('installed' in w15) && !('at' in w15),
    `${l15.items.map((x) => `${x.kind}:${x.id}`)}`);

  // C16 skill 전체 (패널): 소개 · 대기 404 · workflow id 404 · 형식 400 · 꾸러미 길은 skill을 안 줌
  const f1 = await api('GET', '/api/wf-community/skill?as=%40나&id=skill.humanizer');
  const fx16 = [await api('GET', '/api/wf-community/skill?as=%40나&id=skill.hidden'), await api('GET', '/api/wf-community/skill?as=%40나&id=kim.weekly-report'), await api('GET', '/api/wf-community/skill?as=%40나&id=..%2Fx'), await api('GET', '/api/wf-community/pack?as=%40나&id=skill.humanizer')];
  log('C16 skill 전체', f1.status === 200 && f1.body.skill.readme.startsWith('## 이럴 때 쓰세요') && f1.body.skill.repo === 'blader/humanizer' && f1.body.skill.stars === 77000 && f1.body.skill.author === 'blader' && fx16.map((x) => x.status).join() === '404,404,400,404', `${fx16.map((x) => x.status)}`);

  // C17 좋아요 = 종류에 맞는 표 (화면은 id만 보냄): skill → skill_likes · workflow → likes · 하나만 · 취소
  const sl1 = await api('POST', '/api/wf-community/like', { as: '@나', id: 'skill.humanizer', liked: true }), sl2 = await api('POST', '/api/wf-community/like', { as: '@나', id: 'skill.humanizer', liked: true });
  const wl = await api('POST', '/api/wf-community/like', { as: '@나', id: 'kim.with-skill', liked: true }), l17 = await list();
  const sizes = `${FK.skillLikes.size}/${FK.likes.size}`, sl3 = await api('POST', '/api/wf-community/like', { as: '@나', id: 'skill.humanizer', liked: false });
  log('C17 좋아요 두 표', sl1.body.likes === 6 && sl2.body.likes === 6 && wl.body.likes === 1 && sizes === '1/1' && W(l17, 'skill.humanizer').liked === true && W(l17, 'kim.with-skill').liked === true && W(l17, 'skill.superpowers').liked === false
    && sl3.body.likes === 5 && FK.skillLikes.size === 0, `${sizes} ${sl1.body.likes} ${sl3.body.likes}`);

  // C18 설치 = Plugins 목록 출처 길 (catalog-add cat:community:<id>): 사람 전용 · 등록한 커밋으로 받음 · 스킬만 옮김(맨 위 SKILL.md = 저장소 전체가 스킬 하나) · 넣은 판 기록 · 횟수 +1 · 설치됨
  //   플러그인이 둘인 저장소 = 등록된 plugin 이름의 것만 · 등록 판이 바뀌면 update · 둘러보기에도 같은 목록 (넣은 것은 빠짐)
  const act = (key, h = HUMAN) => api('POST', '/api/plugins/action', { action: 'catalog-add', key }, h);
  const br0 = (await api('GET', '/api/plugins/browse?kind=skill&limit=50')).body.items || [];
  const i0 = await act('cat:community:skill.humanizer', {}), i1 = await act('cat:community:skill.humanizer'), i2 = await act('cat:community:skill.superpowers'), ix = [await act('cat:community:skill.hidden'), await act('cat:community:kim.weekly-report')];
  await sleep(300);
  const pl = (await api('GET', '/api/plugins')).body.plugins || [], P = (n) => pl.find((x) => x.name === n) || {}, CAPS = path.join(DIR, 'capabilities', 'skills');
  const l18 = await list(), br1 = (await api('GET', '/api/plugins/browse?kind=skill&limit=50')).body.items || [];
  FK.skills.get('skill.humanizer').ref = SHA('c'); const l18b = await list();
  const i3 = await act('cat:community:skill.humanizer'); await sleep(300); const l18c = await list(), pl2 = (await api('GET', '/api/plugins')).body.plugins || [];
  log('C18 skill 설치', i0.status === 403 && i1.status === 200 && i2.status === 200 && ix.map((x) => x.status).join() === '404,404'
    && JSON.stringify(P('humanizer').catalog) === JSON.stringify({ engine: 'community', id: 'skill.humanizer', rev: SHA('a') }) && P('humanizer').skills.join() === 'humanizer' && P('humanizer').source === `github:blader/humanizer@${SHA('a').slice(0, 12)}`
    && fs.existsSync(path.join(CAPS, 'humanizer', 'SKILL.md')) && fs.existsSync(path.join(CAPS, 'humanizer', 'README.md'))
    && P('superpowers').skills.join() === 'brainstorm' && fs.existsSync(path.join(CAPS, 'brainstorm', 'SKILL.md')) && !fs.existsSync(path.join(CAPS, 'other'))
    && FK.skills.get('skill.humanizer').tries === 2 && FK.skills.get('skill.superpowers').tries === 1 && W(l18, 'skill.humanizer').installed === true && W(l18, 'skill.humanizer').update === false && W(l18, 'skill.humanizer').tries === 1
    && W(l18b, 'skill.humanizer').update === true && W(l18c, 'skill.humanizer').update === false && pl2.find((x) => x.name === 'humanizer').catalog.rev === SHA('c') && pl2.length === 2
    && br0.some((x) => x.key === 'cat:community:skill.humanizer' && x.from === '커뮤니티' && x.addable) && !br1.some((x) => x.key === 'cat:community:skill.humanizer'),
    `${i0.status} ${i1.status} ${i1.body.reason || ''} ${i2.status} ${i2.body.reason || ''} ${ix.map((x) => x.status)} tries ${FK.skills.get('skill.humanizer').tries}/${FK.skills.get('skill.superpowers').tries} ${JSON.stringify(P('humanizer').catalog)} ${P('superpowers').skills}`);

  // C19 올리기 창 '쓰는 skill': GitHub에서 찾기(저장소 모양만 · 소문자 · 한도면 빈 목록 + 한 줄 · 짧은 말은 안 찾음) · 고른 저장소 확인(스킬 수 · 없으면 422 · 사람 전용)
  const q1 = (await api('GET', '/api/wf-community/skill-search?as=%40나&q=SEO')).body, q2 = (await api('GET', '/api/wf-community/skill-search?as=%40나&q=toomany')).body, q3 = (await api('GET', '/api/wf-community/skill-search?as=%40나&q=s')).body;
  const chk = (repo, h = HUMAN) => api('POST', '/api/wf-community/skill-check', { as: '@나', repo }, h);
  const c19 = [await chk('Blader/Humanizer'), await chk('obra/superpowers'), await chk('acme/empty'), await chk('not a repo'), await chk('blader/humanizer', {})];
  log('C19 skill 찾기·확인', q1.github.length === 1 && q1.github[0].repo === 'agricidaniel/claude-seo' && q1.github[0].stars === 35000 && !q1.error && q2.github.length === 0 && /1분/.test(q2.error) && q3.github.length === 0
    && c19.map((x) => x.status).join() === '200,200,422,400,403' && c19[0].body.skills === 1 && c19[1].body.skills === 2 && c19[2].body.error === 'SKILL_REPO_EMPTY',
    `${JSON.stringify(q1.github)} ${q2.error} ${c19.map((x) => x.status)}`);

  // C20 올리기에 쓰는 skill: 임시 저장 칸 · 올린 꾸러미 한 곳에만(행에 칸 없음) · 승인 뒤 목록 줄 skills
  const sv20 = await api('PUT', '/api/wf-community/draft', { as: '@나', planId: dS.planId, fields: { title: '고친 것', skills: ['Blader/Humanizer', 'nope'] }, readme: readme0('프롬프트 글'), base: 0 });
  const g20 = (await api('GET', `/api/wf-community/draft?as=%40나&planId=${dS.planId}`)).body.draft;
  const up20 = await api('POST', '/api/wf-community/upload', { as: '@나', convId: solo.id, planId: dS.planId, title: '고친 것', types: ['design', 'video'], time: null, skills: ['Blader/Humanizer', 'nope'], readme: readme0('프롬프트 글') });
  const r20 = FK.workflows.get(up20.body.id); FK.approve(up20.body.id);
  const it20 = W(await list(), up20.body.id);
  log('C20 올리기 skills', sv20.status === 200 && g20.fields.skills.join() === 'blader/humanizer' && up20.status === 200 && r20.pack.skills.join() === 'blader/humanizer' && !('skills' in r20) && r20.types.join() === 'design,video'
    && promptOf(r20.pack.readme) === '프롬프트 글' && it20.skills?.join() === 'blader/humanizer' && it20.types.join() === 'design,video', `${up20.status} ${up20.body.reason || ''} ${r20?.pack?.skills}`);

  // C20b (v19 U10) 내가 올린 것 보기·고치기·지우기: 내 것 하나 읽기(검수 대기·공개 모두) · 고치기 = 같은 upload에 id → 칸·소개만 바뀜(그림 그대로) · 판 +1 · 다시 검수(목록에서 빠짐) · 좋아요·써 본 수 그대로
  //   새 첨부 = 내 꾸러미 초안 폴더(pub-…) → Storage 다음 번호 · 소개에서 뺀 첨부는 지움 · 남의 것 = 404 · 지우기 = 사람만, 행 + 내 첨부
  {
    const id = up1.body.id, row = () => FK.workflows.get(id), plan0 = JSON.stringify(row().pack.plan), row0 = row(), dk = 'pub-' + id.replace(/\./g, '-');
    Object.assign(row(), { likes: 5, tries: 7 });
    const g1 = await api('GET', `/api/wf-community/mine?as=%40나&id=${id}`), gNo = await api('GET', '/api/wf-community/mine?as=%40나&id=acme.none'), gOut = await api('GET', `/api/wf-community/mine?as=%40동료&id=${id}`);
    const nf = await api('POST', '/api/wf-community/draft/file', { as: '@나', planId: dk, name: '새.png', data: b64(PNG) }), nfBad = await api('POST', '/api/wf-community/draft/file', { as: '@나', planId: 'pub-uffffffff-w1', name: '새.png', data: b64(PNG) });
    const ed = await api('POST', '/api/wf-community/upload', { as: '@나', id, title: '고친 보고서', summary: '고친 요약', types: ['ops', 'dev'], time: { min: 5, max: 10 }, readme: `## 결과물 미리보기
![화면](community:${uid}/${id}/1.png)
![새 화면](${nf.body.addr})` });
    const r2 = { ...row() }, l2 = await list(), fk2 = [...FK.files.keys()].filter((k) => k.startsWith(`${uid}/${id}/`)).sort();
    FK.approve(id); const l3 = await list();
    // 남: 다른 계정으로 로그인한 사람은 못 읽고 못 고치고 못 지움
    await api('POST', '/api/wf-community/login', { as: '@동료', email: 'other@example.com' }); await api('POST', '/api/wf-community/verify', { as: '@동료', email: 'other@example.com', code: '123456' });
    const o = [await api('GET', `/api/wf-community/mine?as=%40동료&id=${id}`), await api('POST', '/api/wf-community/upload', { as: '@동료', id, title: '남이 고침', types: [], time: null, readme: '' }), await api('DELETE', '/api/wf-community/mine', { as: '@동료', id }, HUMAN)].map((x) => x.status);
    await api('POST', '/api/wf-community/logout', { as: '@동료' }); const kept = row()?.title;
    const dNo = await api('DELETE', '/api/wf-community/mine', { as: '@나', id }), dOk = await api('DELETE', '/api/wf-community/mine', { as: '@나', id }, HUMAN), dAgain = await api('DELETE', '/api/wf-community/mine', { as: '@나', id }, HUMAN), l4 = await list();
    log('C20b 내가 올린 것 보기·고치기·지우기', g1.status === 200 && g1.body.item?.status === 'approved' && g1.body.item.pack.readme === rd && g1.body.item.pack.plan.nodes.length === row0.pack.plan.nodes.length && gNo.status === 404 && gOut.status === 401
      && nf.status === 200 && nf.body.addr.startsWith(`draft:${dk}/`) && nfBad.status === 404
      && ed.status === 200 && ed.body.id === id && r2.status === 'pending' && r2.reviewed === false && r2.likes === 5 && r2.tries === 7 && r2.version === '1.0.1' && r2.pack.version === '1.0.1' && r2.title === '고친 보고서' && r2.types.join() === 'ops,dev' && r2.time_min === 5 && r2.time_max === 10
      && JSON.stringify(r2.pack.plan) === plan0 && r2.pack.readme.includes(`community:${uid}/${id}/1.png`) && r2.pack.readme.includes(`community:${uid}/${id}/3.png`) && !r2.pack.readme.includes('draft:')
      && fk2.join() === `${uid}/${id}/1.png,${uid}/${id}/3.png,${uid}/${id}/9.png` && !fs.existsSync(path.join(DIR, 'wf_drafts', dk))
      && !l2.items.some((x) => x.id === id) && l2.mine.find((x) => x.id === id)?.status === 'pending' && W(l3, id)?.title === '고친 보고서' && W(l3, id).likes === 5
      && o.join() === '404,404,404' && kept === '고친 보고서'
      && dNo.status === 403 && dOk.status === 200 && dAgain.status === 404 && !FK.workflows.has(id) && ![...FK.files.keys()].some((k) => k === `${uid}/${id}/1.png` || k === `${uid}/${id}/3.png`) && !l4.items.some((x) => x.id === id) && !l4.mine.some((x) => x.id === id),
      JSON.stringify({ g1: g1.status, gNo: gNo.status, gOut: gOut.status, nf: nf.body, nfBad: nfBad.status, ed: ed.body, r2: r2 && { st: r2.status, v: r2.version, likes: r2.likes, rd: r2.pack?.readme }, fk2, o, d: [dNo.status, dOk.status, dAgain.status] }));
  }

  // C21 Community 도우미 = 한 목록 (가짜 답): skill도 고름
  const h21 = await api('POST', '/api/wf-helper', { as: '@나', text: '사람 글처럼 고치는 것' });
  log('C21 도우미 skill', h21.status === 200 && h21.body.message.picks.includes('skill.humanizer'), `${h21.body.message?.picks}`);

  // ---- v16 3단계: 상한 없음 · 동시에 묻기
  // C22 상한 없음: skill 1,050 + workflow 103 → 전부 한 목록 · 겹침 없음 · 좋아요 → 최신 · 쪽 읽기(id 순, 둘째 쪽 = 앞 쪽 마지막 id 뒤) skill 2쪽·workflow 2쪽
  const n0 = (await list()).items.length, pad = (i, n) => String(i).padStart(n, '0'), day = (i) => new Date(Date.UTC(2026, 0, 1) + i * 60000).toISOString();
  for (let i = 0; i < 1050; i++) FK.addSkill(sk({ id: `skill.bulk-${pad(i, 4)}`, repo: `bulk/s${pad(i, 4)}`, title: `묶음 ${i}`, likes: i % 4, created_at: day(i) }));
  for (let i = 0; i < 103; i++) FK.seed(row(`bulk.w-${pad(i, 3)}`, { title: `묶음 일 ${i}`, likes: i % 3, created_at: day(i) }));
  const from22 = FK.log.length, l22 = await list(), ids22 = l22.items.map((x) => x.id), at22 = (x) => (FK.skills.get(x.id) || FK.workflows.get(x.id)).created_at;
  const pages = (tb) => FK.log.slice(from22).filter((x) => x.method === 'GET' && x.path === `/rest/v1/${tb}` && x.query.includes('order=id.asc')).map((x) => new URLSearchParams(x.query));
  const pg = { skills: pages('skills'), workflows: pages('workflows') }, bulk22 = l22.items.filter((x) => /^(skill[.]bulk-|bulk[.]w-)/.test(x.id));
  const sorted22 = l22.items.every((x, i) => i === 0 || l22.items[i - 1].likes > x.likes || (l22.items[i - 1].likes === x.likes && at22(l22.items[i - 1]) >= at22(x)));
  const paged22 = (p, n) => p.length === 2 && p[0].get('limit') === String(n) && !p[0].has('id') && /^gt[.]/.test(p[1].get('id') || '') && p.every((q) => q.get('status') === 'eq.approved');
  log('C22 상한 없음', !l22.error && l22.items.length === n0 + 1153 && bulk22.length === 1153 && bulk22.filter((x) => x.kind === 'skill').length === 1050 && new Set(ids22).size === ids22.length && sorted22 && paged22(pg.skills, 1000) && paged22(pg.workflows, 100),
    `${l22.items.length}/${n0 + 1153} 묶음 ${bulk22.length} 겹침 ${ids22.length - new Set(ids22).size} 순서 ${sorted22} 쪽 skill ${pg.skills.length}·workflow ${pg.workflows.length} ${l22.error || ''}`);

  // C23 동시에: 좋아요·내 글·닉네임 요청이 목록 요청의 답이 끝나기 전에 시작됨 (가짜 기록의 순번, 시간 기준 아님. 답을 늦춰 차례로 묻는 코드와 갈림)
  FK.ctl.delay = 100; const from23 = FK.log.length; await list(); FK.ctl.delay = 0;
  const lg23 = FK.log.slice(from23).filter((x) => x.method === 'GET'), has = (x, w) => x.query.includes(w);
  const listEnd = Math.min(...lg23.filter((x) => /[/](workflows|skills)$/.test(x.path) && has(x, 'order=id.asc')).map((x) => x.end));
  const side = { likes: lg23.filter((x) => /[/](likes|skill_likes)$/.test(x.path)), mine: lg23.filter((x) => x.path === '/rest/v1/workflows' && has(x, 'author_id=eq.')), nick: lg23.filter((x) => x.path === '/rest/v1/profiles' && has(x, 'id=eq.')) };
  log('C23 동시에', listEnd > 0 && side.likes.length === 2 && side.mine.length === 1 && side.nick.length === 1 && Object.values(side).flat().every((x) => x.start < listEnd),
    `목록 끝 ${listEnd} · 시작 좋아요 ${side.likes.map((x) => x.start)} 내 글 ${side.mine.map((x) => x.start)} 닉네임 ${side.nick.map((x) => x.start)}`);

  // ---- v17 앱 언어대로 보이기 (shared/wftr.mjs pick): 목록·패널·Plugins 목록 = 앱 언어 · 번역 없는 칸 = 원문 · 바로 써보기 = 원문 · tr 칸은 밖으로 안 냄
  FK.seed(row('kim.tr', { title: '주간 정리', summary: '매주 정리', tr: { src: 'x', en: { title: 'Weekly wrap', summary: 'Weekly summary' } }, tr_readme: { en: '## Purpose\ntest' } }, { title: '주간 정리', summary: '매주 정리' }));
  FK.addSkill(sk({ id: 'skill.trsk', repo: 'tr/seo', plugin: 'trseo', title: 'SEO audit', summary: '사이트 점검', readme: '## 이럴 때', tr: { src: 'y', ko: { title: 'SEO 점검' }, en: { summary: 'Site check' } }, tr_readme: { en: '## When' } }));
  const setLang = (lang) => api('PUT', '/api/settings/lang', { as: '@나', lang }, HUMAN);
  const look = async () => {
    const l = await list(), w = l.items.find((x) => x.id === 'kim.tr'), s = l.items.find((x) => x.id === 'skill.trsk');
    const p = (await api('GET', '/api/wf-community/pack?as=%40나&id=kim.tr')).body.pack, k = (await api('GET', '/api/wf-community/skill?as=%40나&id=skill.trsk')).body.skill;
    const b = ((await api('GET', '/api/plugins/browse?kind=skill&q=trseo&limit=50')).body.items || []).find((x) => x.key === 'cat:community:skill.trsk');
    return { w, s, p, k, b, leak: l.items.some((x) => 'tr' in x) };
  };
  const L0 = await setLang('en'), en24 = await look();
  const t24 = (await ws(solo, 'kim.tr', { trust: true })).body.message;
  const L1 = await setLang('ko'), ko24 = await look();
  log('C24 앱 언어대로', L0.status === 200 && L1.status === 200 && !en24.leak && !ko24.leak
    && en24.w?.title === 'Weekly wrap' && en24.w.summary === 'Weekly summary' && en24.s?.title === 'SEO audit' && en24.s.summary === 'Site check'
    && en24.p?.title === 'Weekly wrap' && en24.p.readme === '## Purpose\ntest' && en24.k?.readme === '## When' && en24.b?.description === 'Site check'
    && t24?.wfStart?.title === '주간 정리' && t24.wfStart.readme !== '## Purpose\ntest'
    && ko24.w?.title === '주간 정리' && ko24.s?.title === 'SEO 점검' && ko24.s.summary === '사이트 점검' && ko24.p?.readme === '## 활용 목적\n시험' && ko24.k?.readme === '## 이럴 때' && ko24.b?.description === '사이트 점검',
    JSON.stringify({ L: [L0.status, L1.status], en: [en24.w?.title, en24.s?.summary, en24.p?.readme, en24.k?.readme, en24.b?.description], start: t24?.wfStart?.title, ko: [ko24.w?.title, ko24.s?.title, ko24.b?.description] }));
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
