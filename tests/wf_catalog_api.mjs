// Workflows 목록 서버 시험 (11-27 E·G·H·I·J, Claude 안 씀): 공식 꾸러미 · 검사 · 다운로드 폴더 · Saved(고정)·업종 탭 · SSE · 바로 써보기 글 · 예상 시간(est) 보존 · 쓰기 규칙
//   · 결과물 틀(H) · Workflow 도우미 가짜 답(I) · Community 받기·좋아요·올리기(J, 가짜 Supabase)
// 사용: node tests/wf_catalog_api.mjs   (포트 PORT=4315 기본, 빈 저장소)
import { spawn, execSync } from 'node:child_process';
import { seedStore } from './seed.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkPack, packBlanks, timeText, RESULT_HEAD } from '../shared/wfpack.mjs';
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
// 다운로드 폴더: 정상 1개(버전 둘 → 새것) · acora.* 흉내(거부) · 깨진 JSON · 공식과 같은 id(공식이 이김)
const DL = path.join(DIR, 'workflows');
const pack = (id, version, extra = {}) => ({ id, version, title: `${id} ${version}`, time: { min: 1, max: 2 }, industries: ['invest'], plan: { nodes: [{ id: 'a', kind: 'step', name: '하나', items: [{ type: 'blank', label: '종목', text: '' }, { type: 'query', text: '정리' }] }], edges: [] }, author: '@hana', ...extra });
const put = (id, v, body) => { fs.mkdirSync(path.join(DL, id, v), { recursive: true }); fs.writeFileSync(path.join(DL, id, v, 'workflow.json'), typeof body === 'string' ? body : JSON.stringify(body)); };
put('hana.dividend', '1.0.0', pack('hana.dividend', '1.0.0'));
put('hana.dividend', '1.2.0', pack('hana.dividend', '1.2.0'));
put('acora.fake', '1.0.0', pack('acora.fake', '1.0.0'));
put('bad.json', '1.0.0', '{ 깨짐');
put('acora.meeting-todo', '9.0.0', pack('acora.meeting-todo', '9.0.0'));
// Community 서버 = 가짜 Supabase (tests/fake-supabase.mjs): 공개 2 (정상·규격 위반) · 검수 대기 1 (안 보임)
const FK = await startFakeSupabase(PORT + 2);
FK.seed({ id: 'kim.weekly-report', version: '1.1.0', title: '주간 보고서', summary: '한 주 일을 정리', industries: ['marketing'], time_min: 2, time_max: 4, author_name: '김', reviewed: true, step_names: ['하나'], pack: pack('kim.weekly-report', '1.1.0', { industries: ['marketing'], rec: true, rank: 0 }) });
FK.seed({ id: 'kim.broken', version: '1.0.0', title: '깨진 것', time_min: 1, time_max: 2, pack: pack('kim.broken', '1.0.0', { plan: { nodes: [], edges: [] } }) });
FK.seed({ id: 'kim.waiting', version: '1.0.0', title: '대기', time_min: 1, time_max: 2, status: 'pending', pack: pack('kim.waiting', '1.0.0') });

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
const cat = async (as = '@나') => (await api('GET', `/api/wf-catalog?as=${encodeURIComponent(as)}`)).body;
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
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }

  // C1 공식 꾸러미: 8개 모두 공식·검사 통과·빈칸 1개 이상·단계 est · 처음 상태 (Saved 빈 목록, 업종 탭 기본 2개)
  const c1 = await cat(), off = c1.items.filter((p) => p.official);
  const okAll = off.every((p) => !checkPack(p, { official: true }).error && packBlanks(p.plan).length >= 1 && p.plan.nodes.every((n) => n.est > 0) && p.does.length > 0 && p.result.cols.length >= 3);
  log('C1 공식 꾸러미', off.length === 8 && okAll && c1.saved.length === 0 && c1.tabs.join() === 'invest,blog' && c1.industries.length === 8 && off.filter((p) => p.rec).length >= 5,
    `공식 ${off.length} · 추천 ${off.filter((p) => p.rec).length} · 탭 ${c1.tabs}`);

  // C2 다운로드 폴더: 새 버전 · acora.* 거부 · 깨진 것 건너뜀 · 같은 id는 공식
  const h = c1.items.find((p) => p.id === 'hana.dividend'), mt = c1.items.find((p) => p.id === 'acora.meeting-todo');
  log('C2 다운로드 폴더', h?.version === '1.2.0' && h.official === false && h.author === '@hana' && !c1.items.some((p) => p.id === 'acora.fake' || p.id === 'bad.json') && mt?.official === true && mt.version === '1.0.0',
    `${h?.version} ${mt?.version} 총 ${c1.items.length}`);

  // C3 Saved = 고정: 순서·중복 없음·풀기·사람마다 따로·SSE (그 사람 창에만)
  const me = listen('@나'), you = listen('@동료'); await sleep(300);
  const s1 = await api('PUT', '/api/wf-saved', { as: '@나', id: 'acora.doc-summary', saved: true });
  await api('PUT', '/api/wf-saved', { as: '@나', id: 'hana.dividend', saved: true });
  await api('PUT', '/api/wf-saved', { as: '@나', id: 'acora.doc-summary', saved: true });
  const s2 = await cat(), s3 = await cat('@동료');
  const un = await api('PUT', '/api/wf-saved', { as: '@나', id: 'hana.dividend', saved: false });
  await sleep(300); me.close(); you.close();
  log('C3 Saved 고정', s1.status === 200 && s2.saved.join() === 'hana.dividend,acora.doc-summary' && s3.saved.length === 0 && un.body.saved.join() === 'acora.doc-summary'
    && me.events.some((e) => e.type === 'WF_CATALOG_UPDATED' && e.as === '@나') && !you.events.some((e) => e.type === 'WF_CATALOG_UPDATED'), `${s2.saved} → ${un.body.saved} sse ${me.events.filter((e) => e.type === 'WF_CATALOG_UPDATED').length}/${you.events.filter((e) => e.type === 'WF_CATALOG_UPDATED').length}`);

  // C4 값 검사: 없는 꾸러미 고정 404 (풀기는 됨) · id 형식 · saved 형식 · 사람 없음
  const v1 = await api('PUT', '/api/wf-saved', { as: '@나', id: 'nope.nope', saved: true }), v2 = await api('PUT', '/api/wf-saved', { as: '@나', id: 'nope.nope', saved: false });
  const v3 = await api('PUT', '/api/wf-saved', { as: '@나', id: '../x', saved: true }), v4 = await api('PUT', '/api/wf-saved', { as: '@나', id: 'acora.doc-summary', saved: 'yes' });
  const v5 = await api('PUT', '/api/wf-saved', { as: '@누구', id: 'acora.doc-summary', saved: true }), v6 = (await api('GET', '/api/wf-catalog?as=%40누구')).status;
  log('C4 값 검사', v1.status === 404 && v1.body.error === 'WF_PACK_NOT_FOUND' && v2.status === 200 && v3.status === 400 && v4.status === 400 && v5.status === 400 && v6 === 400, [v1.status, v2.status, v3.status, v4.status, v5.status, v6].join(','));

  // C5 업종 탭: 고른 순서 · 중복 정리 · 모르는 업종 400
  const t1 = await api('PUT', '/api/wf-tabs', { as: '@나', tabs: ['pe', 'invest', 'pe'] }), t2 = await api('PUT', '/api/wf-tabs', { as: '@나', tabs: ['crypto'] }), t3 = await api('PUT', '/api/wf-tabs', { as: '@나', tabs: [] });
  log('C5 업종 탭', t1.status === 200 && t1.body.tabs.join() === 'pe,invest' && t2.status === 400 && t3.body.tabs.length === 0 && (await cat()).tabs.length === 0, `${t1.body.tabs} ${t2.status}`);

  // C6 바로 써보기 글: agent 대화에 agent가 먼저 말 거는 글 (wfStart = 단계 그림 + 빈칸), 진짜 AI 없음 · 없는 꾸러미 404 · 남의 대화 403
  const ag = (await api('POST', '/api/agents', { as: '@나', name: '시험agent' })).body;
  const agentId = ag.agent?.id || ag.project?.id || ag.id;
  const conv = (await api('POST', '/api/convs', { as: '@나', projectId: agentId })).body.conv;
  const w1 = await api('POST', `/api/convs/${conv.id}/wf-start`, { as: '@나', id: 'acora.meeting-todo' });
  const w2 = await api('POST', `/api/convs/${conv.id}/wf-start`, { as: '@나', id: 'nope.nope' }), w3 = await api('POST', `/api/convs/${conv.id}/wf-start`, { as: '@동료', id: 'acora.meeting-todo' });
  const got = (await api('GET', `/api/convs/${conv.id}/messages?as=%40나`)).body, msgs = got.messages || [], m = msgs.find((x) => x.wfStart);
  log('C6 바로 써보기 글', w1.status === 201 && m?.authorType === 'agent' && m.author === '시험agent' && m.wfStart.id === 'acora.meeting-todo' && packBlanks(m.wfStart.plan).length === 1 && timeText(m.wfStart) === '1~3분' && w2.status === 404 && w3.status === 403 && got.conv?.title === '회의록 → 할 일 정리',
    `${w1.status} ${m?.author} ${w2.status} ${w3.status} 제목 ${got.conv?.title}`);

  // C7 빈칸을 채워 보내기: 예상 시간(est)이 보낸 workflow에 남음 (진행 막대가 씀). claude 없음 → 단계는 실패해도 저장은 됨
  const plan = { ...m.wfStart.plan, nodes: m.wfStart.plan.nodes.map((n) => ({ ...n, items: n.items.map((it) => (it.type === 'blank' ? { ...it, text: '회의록.txt' } : it)) })) };
  const p1 = await api('POST', `/api/convs/${conv.id}/plan`, { as: '@나', plan, fromMsg: m.id });
  log('C7 예상 시간 보존', p1.status === 201 && p1.body.plan.nodes.every((n) => n.kind === 'start' || n.est > 0) && p1.body.plan.nodes[1].items[0].text === '회의록.txt' && p1.body.plan.fromMsg === m.id && !!p1.body.run.startedAt, `${p1.status} ${p1.body.plan?.nodes.map((n) => n.est)}`);

  // C8 규격 검사기: 잘못된 꾸러미 거부
  const bad = [{}, pack('X', '1.0.0'), pack('a.b', '1.0'), pack('a.b', '1.0.0', { title: '' }), pack('a.b', '1.0.0', { time: { min: 3, max: 1 } }), pack('a.b', '1.0.0', { plan: { nodes: [], edges: [] } }),
    pack('a.b', '1.0.0', { plan: { nodes: [{ id: 'a', items: [{ type: 'shell', text: 'x' }] }], edges: [] } }), pack('a.b', '1.0.0', { plan: { nodes: [{ id: 'a', items: [] }], edges: [{ from: ['a', 'out'], to: ['z', 'in'] }] } })];
  log('C8 규격 검사', bad.every((x) => checkPack(x).error) && !checkPack(pack('a.b', '1.0.0')).error, bad.map((x) => checkPack(x).error).join(' | '));

  // C10 H2 app_help: 주제 목록 · 주제 절 · 본문 낱말('깃발') · 읽기 전용 도구 · 지시문 한 줄
  const hl = appHelp(''), hi = appHelp('입력칸'), hf = appHelp('깃발');
  log('C10 app_help', /주제: .*입력칸.*권한 Mode/.test(hl) && hi.startsWith('용어') && hi.includes('\n## 입력칸') && /여기서 확인/.test(hf) && READONLY_TOOLS.includes('app_help') && APP_TOOLS_PERSONA.includes('app_help'), `${hl.length}/${hi.length}/${hf.length}`);

  // C11 결과물 틀 (H): 공식 8개 모두 예시(```ui 묶음) · 바로 써보기 글의 끝 단계에만 '결과물 틀' 레퍼런스 · 꾸러미 원본 계획은 그대로
  const c11 = await cat(), endRef = (pl) => pl.nodes.filter((n) => n.items.some((i) => i.type === 'ref' && i.text.startsWith(RESULT_HEAD))).map((n) => n.id);
  log('C11 결과물 틀', c11.items.filter((p) => p.official).every((p) => /```ui\n\{/.test(p.result.ex) && p.result.ex.length <= 3600 && endRef(p.plan).length === 0)
    && endRef(m.wfStart.plan).join() === 'out' && m.wfStart.plan.nodes.find((n) => n.id === 'out').items.at(-1).text.includes('"bundle":"metrics"'), `끝 단계 ${endRef(m.wfStart.plan)}`);

  // C12 Workflow 도우미 (I, 가짜 답): 처음 빈 기록 · 낱말로 고름 · 기록 이어짐 · 사람마다 따로 · 값 검사
  const e0 = (await api('GET', '/api/wf-helper?as=%40나')).body;
  const h1 = await api('POST', '/api/wf-helper', { as: '@나', text: '회의록 정리해 주는 거' }), h2 = await api('POST', '/api/wf-helper', { as: '@나', text: 'zzzz' });
  const hg = (await api('GET', '/api/wf-helper?as=%40나')).body, hy = (await api('GET', '/api/wf-helper?as=%40동료')).body;
  const hb = [await api('POST', '/api/wf-helper', { as: '@나', text: '  ' }), await api('POST', '/api/wf-helper', { as: '@나', text: 'x'.repeat(1001) }), await api('POST', '/api/wf-helper', { as: '@누구', text: '안녕' })].map((x) => x.status);
  log('C12 Workflow 도우미', e0.messages?.length === 0 && h1.status === 200 && h1.body.message.picks.includes('acora.meeting-todo') && h1.body.message.mock === true && h2.body.message.picks.length === 0
    && hg.messages.length === 4 && hg.messages.map((x) => x.role).join() === 'user,assistant,user,assistant' && hy.messages.length === 0 && hb.join() === '400,400,400', `${h1.body.message?.picks} · ${hg.messages?.length} · ${hb}`);

  // C13 Community 받기 (가짜 Supabase): 목록(공개만, 꾸러미째, 규격 위반은 뺌) · 좋아요(익명 기기, 하나만, 취소) · 내려받기 → 내 목록(공식 아님, 업종 탭) · 규격 위반 422 · 지우기 · 공식 못 지움
  const W = (l) => l.items.find((x) => x.id === 'kim.weekly-report') || {};
  const l1 = (await api('GET', '/api/wf-community?as=%40나')).body;
  const k1a = await api('POST', '/api/wf-community/like', { as: '@나', id: 'kim.weekly-report', liked: true }), k1b = await api('POST', '/api/wf-community/like', { as: '@나', id: 'kim.weekly-report', liked: true });
  const l1b = (await api('GET', '/api/wf-community?as=%40나')).body, k1c = await api('POST', '/api/wf-community/like', { as: '@나', id: 'kim.weekly-report', liked: false });
  const kw = await api('POST', '/api/wf-community/like', { as: '@나', id: 'kim.waiting', liked: true });
  const d0 = await api('POST', '/api/wf-community/download', { as: '@나', id: 'kim.weekly-report' }), pkr = await api('GET', '/api/wf-community/pack?as=%40나&id=kim.weekly-report'), pk = pkr.body.pack; // 신뢰 없이 받기 400 · 전체 내용
  const d1 = await api('POST', '/api/wf-community/download', { as: '@나', id: 'kim.weekly-report', trust: true }), d2 = await api('POST', '/api/wf-community/download', { as: '@나', id: 'kim.broken', trust: true });
  const d3 = await api('POST', '/api/wf-community/download', { as: '@나', id: 'kim.waiting', trust: true }), l2 = (await api('GET', '/api/wf-community?as=%40나')).body, k1 = await cat();
  const wr = k1.items.find((p) => p.id === 'kim.weekly-report');
  const x1 = await api('DELETE', '/api/wf-community/kim.weekly-report?as=%40나'), x2 = await api('DELETE', '/api/wf-community/acora.doc-summary?as=%40나'), k2 = await cat();
  log('C13 Community 받기', l1.on === true && l1.items.map((x) => x.id).sort().join() === 'kim.broken,kim.weekly-report' && W(l1).steps?.join() === '하나' && !W(l1).plan /* 목록 = 요약만 */ && d0.status === 400 && pk?.plan?.nodes.length === 1 && pk.rec === false && pk.rank === 500 && pk.author === '김' && W(l1).reviewed === true && W(l1).have === null && l1.me === null
    && k1a.body.likes === 1 && k1b.body.likes === 1 && W(l1b).liked === true && k1c.body.likes === 0 && kw.status === 403 && FK.likes.size === 0
    && d1.status === 200 && d2.status === 422 && d3.status === 404 && W(l2).have === '1.1.0' && wr?.official === false && wr.rec === false && wr.rank === 500 && wr.industries.includes('marketing')
    && x1.status === 200 && x2.status === 404 && !k2.items.some((p) => p.id === 'kim.weekly-report') && !fs.existsSync(path.join(DL, 'kim.broken')),
    `좋아요 ${k1a.body.likes}/${k1b.body.likes}/${k1c.body.likes}/${kw.status} · 받기 ${d1.status}/${d2.status}/${d3.status} · 지우기 ${x1.status}/${x2.status}`);

  // C14 Community 올리기: 로그인 없이 401 · 이메일·코드 검사 · 코드 로그인 · 내 workflow 목록(대화에서 보낸 것) · 올리기 = 검수 대기(목록에 안 보임, 빈칸 값 비움) · 승인 뒤 보임 · 로그아웃
  const dr = (await api('GET', '/api/wf-community/drafts?as=%40나')).body.drafts || [], pick0 = dr.find((x) => x.convId === conv.id);
  const up0 = await api('POST', '/api/wf-community/upload', { as: '@나', convId: conv.id, planId: pick0?.planId, title: '내 회의록 정리', time: { min: 1, max: 3 } });
  const lg = [await api('POST', '/api/wf-community/login', { as: '@나', email: 'not-mail' }), await api('POST', '/api/wf-community/login', { as: '@나', email: 'me@example.com' }),
    await api('POST', '/api/wf-community/verify', { as: '@나', email: 'me@example.com', code: '000000' }), await api('POST', '/api/wf-community/verify', { as: '@나', email: 'me@example.com', code: '123456' })];
  const up1 = await api('POST', '/api/wf-community/upload', { as: '@나', convId: conv.id, planId: pick0?.planId, title: '내 회의록 정리', summary: '회의록 → 할 일', industries: ['hr', 'nope'], time: { min: 1, max: 3 }, author: '나' });
  const up2 = await api('POST', '/api/wf-community/upload', { as: '@나', convId: conv.id, planId: pick0?.planId, title: '', time: { min: 1, max: 3 } });
  const l3 = (await api('GET', '/api/wf-community?as=%40나')).body, row = FK.workflows.get(up1.body.id);
  FK.approve(up1.body.id, false);
  const l4 = (await api('GET', '/api/wf-community?as=%40나&fresh=1')).body;
  const lo = await api('POST', '/api/wf-community/logout', { as: '@나' }), l5 = (await api('GET', '/api/wf-community?as=%40나')).body;
  log('C14 Community 올리기', !!pick0 && pick0.steps.length === 3 && up0.status === 401 && lg.map((x) => x.status).join() === '400,200,400,200' && lg[3].body.me?.email === 'me@example.com'
    && up1.status === 200 && up1.body.status === 'pending' && up2.status === 400 && !l3.items.some((x) => x.id === up1.body.id) && l3.mine.some((x) => x.id === up1.body.id && x.status === 'pending')
    && row?.pack?.plan.nodes[1].items[0].text === '' && row.industries.join() === 'hr' && row.author_name === '나' && l4.items.some((x) => x.id === up1.body.id && x.reviewed === false && x.steps.length === 3)
    && lo.status === 200 && l5.me === null && !fs.readFileSync(path.join(DIR, 'community_auth.json'), 'utf8').includes('me@example.com'),
    `${up0.status} 로그인 ${lg.map((x) => x.status)} 올리기 ${up1.status}/${up2.status} 내 것 ${l3.mine?.map((x) => x.status)}`);

  // C15 새 버전 알림 (자동 설치 없음): 더 새 태그면 latest·Releases 주소 · 같거나 옛것이면 null · 저장소 없으면 확인 안 함 · 실패해도 null
  const upOf = async (repo, tag, fail) => { let out; await createUpdate({ repo, get: async () => { if (fail) throw new Error('x'); return { status: 200, body: Buffer.from(JSON.stringify({ tag_name: tag })) }; } })
    .route({ method: 'GET' }, null, new URL('http://x/api/app/update'), { sendJson: (_r, _c, j) => { out = j; } }); return out; };
  const u1 = await upOf('me/acora', 'v99.0.0'), u2 = await upOf('me/acora', 'v0.0.1'), u3 = await upOf('', 'v99.0.0'), u4 = await upOf('me/acora', 'v99.0.0', true);
  log('C15 새 버전 알림', u1.latest === '99.0.0' && u1.url === 'https://github.com/me/acora/releases/latest' && u2.latest === null && u3.latest === null && u4.latest === null && !!u1.current, `${u1.latest} ${u2.latest} ${u3.latest} ${u4.latest}`);

  // C9 쓰기 규칙: 다른 출처 403 · JSON 아님 415
  const bo = await api('PUT', '/api/wf-saved', { as: '@나', id: 'acora.doc-summary', saved: false }, { origin: 'http://evil.example' });
  const nj = await fetch(BASE + '/api/wf-tabs', { method: 'PUT', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ as: '@나', tabs: [] }) });
  log('C9 쓰기 규칙', bo.status === 403 && nj.status === 415, `${bo.status} ${nj.status}`);
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  try { execSync(`taskkill /pid ${srv.pid} /T /F`, { stdio: 'ignore' }); } catch {}
  await FK.close();
  const pass = results.filter((r) => r.ok).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
