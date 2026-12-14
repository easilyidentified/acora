// 대화 조각 시험 (11-28 S2, shared/parts.mjs · docs/specs/workflow-quote-v0.md 구조 1). 진짜 claude 없음: 가짜 claude 'ECHO:' = 세션에 들어간 글 전체를 되돌림
// K1 글 + 파일·사진·workflow 조각 → 저장은 조각 그대로(글에 섞이지 않음) · K2 세션에는 펼친 글(<attachments> · <workflow> · plan-json)
// K3 글 없이 조각만 → 제목 = 조각 이름 · K4 거절(모르는 종류·너무 많음·빈 workflow·글도 조각도 없음) · K5 긴 인용(64KB 넘음)도 통과 · K6 조각 없는 옛 글 그대로 · K7 사진 올리기 = 미리보기 번호
// K9 아티팩트 고치기 인용 조각 + 답 replyTo (12-02 R5) · K10 첨부 = 숨은 대화 폴더 .acora/<대화>/attachments · 옛 첨부 폴더는 처음 쓸 때 옮기고 옛 경로를 든 조각은 새 경로로 (v5 S6)
// 사용: node tests/parts_api.mjs   (PORT=4315 기본)
import { spawn } from 'node:child_process';
import osx from '../shared/os.cjs';
import { seedStore } from './seed.mjs';
import { fakeEngineEnv } from './seed.mjs'; // 가짜 엔진 환경 (기본 = 가짜 claude만 설치, ENGINES=codex = 가짜 codex만)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PARTS_MAX } from '../shared/parts.mjs';
import { artifactBlock, splitArtifacts } from '../shared/artblocks.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-parts-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
// 입력 임시 저장 파일 (v19 A7 K13): 기록이 가리키는 파일은 남고, 아무 기록도 안 가리키는 파일은 서버 시작 때 지워짐
const KEEP = path.join(DIR, 'drafts', 'keep', '남김.txt'), ORPHAN = path.join(DIR, 'drafts', 'gone', '버림.txt');
for (const f of [KEEP, ORPHAN]) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, '임시'); }
await seedStore(DIR, ({ version: 1, people: [{ handle: '@나', name: '나' }, { handle: '@동료', name: '동료' }], drafts: { '@나': { keep: { text: '쓰던 글', parts: [{ type: 'file', path: KEEP, name: '남김.txt' }] } } } }));
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, ms = 10000) => { for (let t = 0; t < ms; t += 150) { const v = await fn(); if (v) return v; await sleep(150); } return fn(); };
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: path.join(DIR, 'home'), LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0',
  ...fakeEngineEnv(ROOT) };
delete env.AGENT_PERMISSION_MODE; delete env.WORKFLOW_AGENT_MOCK; delete env.ACORA_API_TOKEN;
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
let srvLog = ''; srv.stderr.on('data', (d) => { srvLog += d; });
const api = async (method, p, body) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', origin: BASE }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`;
const msgs = async (id) => (await api('GET', `/api/convs/${id}/messages?${Q}`)).body.messages || [];
const answerTo = (id, msgId) => poll(async () => { const ms = await msgs(id); const i = ms.findIndex((m) => m.id === msgId); return i >= 0 && ms.slice(i + 1).find((m) => m.authorType === 'agent'); });
const plan = (n = 2, text = '할 일') => ({ nodes: Array.from({ length: n }, (_, i) => ({ id: 's' + i, kind: 'step', name: '단계' + i, items: [{ type: 'query', text: `${text} ${i}` }], pos: { x: i * 300, y: 0 } })),
  edges: Array.from({ length: n - 1 }, (_, i) => ({ from: ['s' + i, 'out'], to: ['s' + (i + 1), 'in'] })) });

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }
  const c = (await api('POST', '/api/convs', { as: ME })).body.conv;

  // K1·K2
  const F1 = path.join(DIR, '자료', '보고서.pdf'), F2 = path.join(DIR, '자료', '화면.png'); fs.mkdirSync(path.dirname(F1), { recursive: true }); fs.writeFileSync(F1, '%PDF-'); fs.writeFileSync(F2, 'png'); // 파일·사진 조각 = 있는 파일의 절대 경로 (v19 A7)
  const parts = [{ type: 'file', path: F1 }, { type: 'image', path: F2, name: '화면.png' }, { type: 'workflow', title: '리서치', plan: plan(2, '경쟁사 조사') }];
  const p1 = await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text: '이 둘을 묶고 싶어 ECHO:', parts });
  const m1 = p1.body.message, a1 = await answerTo(c.id, m1?.id);
  log('K1 저장은 조각 그대로', p1.status === 201 && m1.text === '이 둘을 묶고 싶어 ECHO:' && m1.parts?.length === 3 && m1.parts[0].name === '보고서.pdf' && m1.parts[2].plan.nodes.length === 3 && m1.parts[2].title === '리서치',
    `${p1.status} ${JSON.stringify(m1?.parts?.map((x) => x.type))}`);
  const t = a1?.text || '';
  log('K2 세션에는 펼친 글', /<attachments note="[^"]*실행하지 말고/.test(t) && t.includes(`<file path="${F1}"`) && t.includes(`<image path="${F2}"`) && t.includes('<workflow title="리서치">')
    && t.includes('- 할 일: 경쟁사 조사 0') && t.includes('<plan-json>{"nodes":[{"id":"start","kind":"start"') /* 11-28 C1 시작점 */ && !t.includes('"pos"'), t.slice(0, 120).replace(/\n/g, '/'));

  // K3 글 없이 조각만
  const c3 = (await api('POST', '/api/convs', { as: ME })).body.conv;
  const p3 = await api('POST', `/api/convs/${c3.id}/messages`, { as: ME, parts: [{ type: 'workflow', title: '리포트 쓰기', plan: plan(1) }] });
  const conv3 = (await api('GET', `/api/convs/${c3.id}/messages?${Q}`)).body.conv;
  log('K3 글 없이 조각만', p3.status === 201 && p3.body.message.text === '' && conv3.title === '워크플로: 리포트 쓰기', `${p3.status} ${conv3?.title}`);

  // K4 거절
  const bad = async (body) => (await api('POST', `/api/convs/${c3.id}/messages`, { as: ME, ...body })).body.error;
  const r4 = [await bad({ text: 'x', parts: [{ type: 'video', path: 'a' }] }), await bad({ text: 'x', parts: Array.from({ length: PARTS_MAX + 1 }, () => ({ type: 'file', path: 'a' })) }),
    await bad({ text: 'x', parts: [{ type: 'workflow', plan: { nodes: [], edges: [] } }] }), await bad({ text: '', parts: [] }), await bad({ text: 'x', parts: 'nope' })];
  log('K4 거절', r4.join() === 'PARTS_INVALID,PARTS_TOO_MANY,PARTS_INVALID,INVALID_TEXT,PARTS_INVALID', r4.join());

  // K5 긴 인용: workflow 3개, 요청 약 200KB (옛 64KB 상한이면 413)
  const big = Array.from({ length: 3 }, (_, k) => ({ type: 'workflow', title: '큰 workflow ' + k, plan: plan(20, '가'.repeat(1100)) }));
  const size = Buffer.byteLength(JSON.stringify({ parts: big }));
  const p5 = await api('POST', `/api/convs/${c3.id}/messages`, { as: ME, text: '다 합쳐 줘', parts: big });
  log('K5 긴 인용도 통과', p5.status === 201 && p5.body.message.parts.length === 3 && size > 64 * 1024, `${p5.status} ${Math.round(size / 1024)}KB`);

  // K6 조각 없는 글 = 옛 모양 그대로
  const p6 = await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text: '그냥 말 ECHO:' });
  const a6 = await answerTo(c.id, p6.body.message?.id);
  log('K6 옛 글 그대로', p6.status === 201 && !('parts' in p6.body.message) && !(a6?.text || '').includes('<attachments'), (a6?.text || '').slice(0, 60).replace(/\n/g, '/'));
  // K7 사진 올리기 = 앱 사진 저장소에도 (조각 미리보기 /api/media/<id>, S3) · 글 파일은 파일
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const up1 = await api('POST', `/api/convs/${c.id}/files`, { as: ME, name: '점.png', data: png.toString('base64') });
  const up2 = await api('POST', `/api/convs/${c.id}/files`, { as: ME, name: '메모.txt', data: Buffer.from('글').toString('base64') });
  const img = up1.body.media ? await fetch(`${BASE}/api/media/${up1.body.media}`) : null;
  log('K7 사진은 미리보기 번호', up1.status === 200 && up1.body.kind === 'image' && /^m[0-9a-z]+$/.test(up1.body.media || '') && img?.status === 200 && /image\/png/.test(img.headers.get('content-type') || '')
    && up2.body.kind === 'file' && !up2.body.media, `${up1.status} ${JSON.stringify(up1.body).slice(0, 120)} ${img?.status} · ${up2.body.kind}`);
  // K8 agent가 workflow_draft 도구 → 대화에 workflow 조각이 든 agent 글 (P1, 가짜 claude MCP:workflow_draft) · 실행(run) 없음
  const c8 = (await api('POST', '/api/convs', { as: ME })).body.conv;
  await api('POST', `/api/convs/${c8.id}/messages`, { as: ME, text: '시장 조사 workflow 짜줘 MCP:workflow_draft' });
  const wm = await poll(async () => (await msgs(c8.id)).find((m) => m.authorType === 'agent' && m.parts?.[0]?.type === 'workflow'));
  const reply8 = await poll(async () => (await msgs(c8.id)).find((m) => m.authorType === 'agent' && /앱 도구 결과/.test(m.text || '')));
  const conv8 = (await api('GET', `/api/convs/${c8.id}/messages?${Q}`)).body.conv;
  log('K8 workflow_draft → workflow 조각 글', wm?.parts[0].title === '시장 조사' && wm.parts[0].plan.nodes.length === 3 && wm.text === '' && /실행되지 않았다/.test(reply8?.text || '') && !conv8?.run, (reply8?.text || '').slice(0, 80).replace(/\n/g, '/'));

  // K9 (12-02 R5) 아티팩트 고치기 = 이 대화에 아티팩트 인용 조각 · 답 글에 replyTo = 보낸 사람 글 id (창이 제목이 아니라 이 id로 새 판을 찾음) · 인용 속 블록은 같은 나누기로 다시 읽힘
  const html9 = '<!DOCTYPE html><html><body><h1>판 1</h1>\n```\n코드 줄\n```\n</body></html>';
  const q9 = { type: 'quote', text: artifactBlock({ title: '결과지', html: html9 }), source: '아티팩트: 결과지' };
  const p9 = await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text: '판정 칸 크게 ECHO:', parts: [q9] });
  const m9 = p9.body.message, a9 = await answerTo(c.id, m9?.id), back9 = splitArtifacts(m9?.parts?.[0]?.text || '').find((x) => x.art)?.art;
  log('K9 아티팩트 인용 → 답 replyTo = 보낸 글 id · 인용 블록 그대로 다시 읽힘 (본문 속 ``` 줄 포함)', p9.status === 201 && a9?.replyTo === m9.id && back9?.title === '결과지' && back9.html === html9 && (a9?.text || '').includes('<quote source="아티팩트: 결과지">'),
    `${p9.status} ${a9?.replyTo} ${m9?.id} ${back9?.title}`);
  { // K9i (v10 C5) 블록 id: 읽기·인용 블록에 그대로 실림 · 형식 밖 id(빈칸)는 없음
    const s = splitArtifacts('```artifact id="rep-1" title="보고"\n<p>x</p>\n```\n```artifact title="y" id="bad id"\nq\n```').filter((x) => x.art).map((x) => x.art);
    const back = splitArtifacts(artifactBlock(s[0])).find((x) => x.art)?.art;
    log('K9i 블록 id 읽기·인용 왕복', s[0].id === 'rep-1' && s[1].id === undefined && back?.id === 'rep-1' && back.title === '보고', JSON.stringify(s));
  }

  // K10 (v5 S6) 첨부 자리 = <작업 폴더>/.acora/<대화>/attachments (작업 폴더 칸 목록에 안 보임) · 옛 <작업 폴더>/attachments/<대화>는 그 대화 세션이 처음 뜰 때 옮김 · 옛 경로를 든 조각 = 세션에는 새 경로 · 대화 지우기 = 그 폴더째
  const up10 = up2.body.path || '', work10 = up10.split(path.sep + '.acora' + path.sep)[0];
  const c10 = (await api('POST', '/api/convs', { as: ME })).body.conv, old10 = path.join(work10, 'attachments', c10.id, '옛.txt'), new10 = path.join(work10, '.acora', c10.id, 'attachments', '옛.txt');
  fs.mkdirSync(path.dirname(old10), { recursive: true }); fs.writeFileSync(old10, '옛 첨부');
  const p10 = await api('POST', `/api/convs/${c10.id}/messages`, { as: ME, text: '옛 첨부 ECHO:', parts: [{ type: 'file', path: old10, name: '옛.txt' }] });
  const a10 = await answerTo(c10.id, p10.body.message?.id);
  const moved10 = fs.existsSync(new10) && !fs.existsSync(old10);
  await api('DELETE', `/api/convs/${c10.id}`, { as: ME });
  log('K10 첨부 = 숨은 대화 폴더 · 옛 첨부 옮김 · 옛 경로 → 새 경로 · 지우면 폴더째', up10.endsWith(path.join('.acora', c.id, 'attachments', '메모.txt')) && fs.existsSync(up10)
    && (a10?.text || '').includes(`path="${new10}"`) && !(a10?.text || '').includes(`path="${old10}"`) && !fs.existsSync(path.dirname(old10)) && p10.body.message?.parts[0].path === old10
    && !fs.existsSync(path.join(work10, '.acora', c10.id)) && moved10,
    `${up10} · ${(a10?.text || '').match(/path="[^"]*"/)?.[0]} · 옛 폴더 ${fs.existsSync(path.dirname(old10))}`);

  // K11 (v10 D3) 첨부 바이트 주소: 그 글에 적힌 i번째 file·image 경로만 · HEAD = 크기 · 인용 조각·없는 번호·다른 대화 글 = 404 · 남 = 거절 · 옛 글 "첨부:" 목록도 같은 i
  const c11 = (await api('POST', '/api/convs', { as: ME })).body.conv, c11b = (await api('POST', '/api/convs', { as: ME })).body.conv;
  const up11 = (await api('POST', `/api/convs/${c11.id}/files`, { as: ME, name: '메모.txt', data: Buffer.from('첨부 글 내용').toString('base64') })).body.path;
  const m11 = (await api('POST', `/api/convs/${c11.id}/messages`, { as: ME, text: '봐 줘', parts: [{ type: 'quote', text: '인용' }, { type: 'file', path: up11 }] })).body.message;
  const pf = (cid, mid, i, as = ME, method = 'GET') => fetch(`${BASE}/api/convs/${cid}/parts/file?as=${encodeURIComponent(as)}&msg=${encodeURIComponent(mid)}&i=${i}`, { method });
  const g11 = await pf(c11.id, m11.id, 1), h11 = await pf(c11.id, m11.id, 1, ME, 'HEAD');
  const t11 = g11.status === 200 ? await g11.text() : '';
  const bad11 = [await pf(c11.id, m11.id, 0), await pf(c11.id, m11.id, 5), await pf(c11b.id, m11.id, 1)].map((r) => r.status);
  const other11 = (await pf(c11.id, m11.id, 1, '@남')).status;
  const leg11 = (await api('POST', `/api/convs/${c11.id}/messages`, { as: ME, text: `옛 글\n\n첨부:\n- ${up11}` })).body.message;
  const lg11 = await pf(c11.id, leg11.id, 0);
  log('K11 첨부 바이트 주소 (그 글의 경로만 · HEAD 크기 · 404 · 남 거절 · 옛 글)', t11 === '첨부 글 내용' && Number(h11.headers.get('content-length')) === Buffer.byteLength('첨부 글 내용')
    && bad11.every((s) => s === 404) && other11 >= 400 && other11 !== 404 && lg11.status === 200, `${g11.status} ${t11} ${h11.status} ${bad11} ${other11} ${lg11.status}`);
  // K12 (v11 → v19 A7) 경로로 내어 주기 /api/parts/file?path= : 내 작업 폴더(첨부 폴더 포함) 안 · 내 대화 조각 · 내 임시 저장 조각에 있는 경로만 · 그 밖·'..' = 403 · 남 = 거절
  const pp = (p, as = ME) => fetch(`${BASE}/api/parts/file?as=${encodeURIComponent(as)}&path=${encodeURIComponent(p)}`);
  const out12 = path.join(DIR, 'out12.txt'); fs.writeFileSync(out12, '밖');
  const g12 = await pp(up11), t12 = g12.status === 200 ? await g12.text() : '';
  const s12 = [(await pp(out12)).status, (await pp(path.join(path.dirname(up11), '..', '..', '..', '..', 'out12.txt'))).status, (await pp(up11, '@남')).status];
  log('K12 경로로 내어 주기 (허용 범위만)', t12 === '첨부 글 내용' && s12[0] === 403 && s12[1] === 403 && s12[2] >= 400, `${g12.status} ${s12}`);

  // K13 (v19 A7) 첨부 = 원본 경로: 복사 없음 · 없는 파일·상대 경로 거절 · 보낸 뒤 그 경로를 내어 줌 · 21개 = 거절(20개 = 통과)
  const c13 = (await api('POST', '/api/convs', { as: ME })).body.conv, att13 = path.join(path.dirname(path.dirname(path.dirname(up11))), c13.id, 'attachments');
  const orig = Array.from({ length: PARTS_MAX }, (_, i) => path.join(DIR, '원본', `자료 ${i}.txt`)); fs.mkdirSync(path.dirname(orig[0]), { recursive: true }); for (const f of orig) fs.writeFileSync(f, '원본 ' + path.basename(f));
  const before13 = (await pp(orig[0])).status;
  const miss13 = await api('POST', `/api/convs/${c13.id}/messages`, { as: ME, text: 'x', parts: [{ type: 'file', path: path.join(DIR, '원본', '없음.txt') }] });
  const rel13 = await api('POST', `/api/convs/${c13.id}/messages`, { as: ME, text: 'x', parts: [{ type: 'file', path: '원본/자료 0.txt' }] });
  const p13 = await api('POST', `/api/convs/${c13.id}/messages`, { as: ME, text: '원본 ECHO:', parts: orig.map((f) => ({ type: 'file', path: f })) });
  const a13 = await answerTo(c13.id, p13.body.message?.id), g13 = await pp(orig[0]), t13 = g13.status === 200 ? await g13.text() : '';
  log('K13 첨부 = 원본 경로 (복사 없음 · 없는 파일·상대 경로 거절 · 20개 통과 · 보낸 뒤 내어 줌 · 남 거절)', before13 === 403 && miss13.status === 400 && miss13.body.error === 'PART_FILE_MISSING' && /없음\.txt/.test(miss13.body.reason || '') && rel13.body.error === 'PARTS_INVALID'
    && p13.status === 201 && p13.body.message.parts.length === PARTS_MAX && p13.body.message.parts.every((x, i) => x.path === orig[i]) && !fs.existsSync(att13) && (a13?.text || '').includes(`<file path="${orig[3]}"`)
    && t13 === '원본 자료 0.txt' && (await pp(orig[0], '@동료')).status === 403, `${before13} ${miss13.body.error} ${rel13.body.error} ${p13.status} ${g13.status} 첨부 폴더 ${fs.existsSync(att13)}`);

  // K14 (v19 A7) 입력 임시 저장: 글·조각이 서버에 남음 · 기록에 든 경로는 내어 줌 · 경로 없는 파일 = drafts\<열쇠>\ · 조각을 빼면 그 파일 지움 · 보내면 대화 attachments로 옮기고 기록 지움 · 시작 때 안 가리키는 파일 지움
  const dr = (k, as = ME) => api('GET', `/api/drafts/${encodeURIComponent(k)}?as=${encodeURIComponent(as)}`), put = (k, text, parts, as = ME) => api('PUT', `/api/drafts/${encodeURIComponent(k)}`, { as, text, parts });
  const upd = async (k, name, text) => (await api('POST', `/api/drafts/${encodeURIComponent(k)}/files`, { as: ME, name, data: Buffer.from(text).toString('base64') })).body;
  const swept = fs.existsSync(KEEP) && !fs.existsSync(ORPHAN) && !fs.existsSync(path.dirname(ORPHAN)), kept = (await dr('keep')).body.draft;
  const far = path.join(DIR, '먼 곳.txt'); fs.writeFileSync(far, '먼 곳');
  const far0 = (await pp(far)).status;
  const d1 = await upd('start:AG-x', '캡처.txt', '캡처 1'), d2 = await upd('start:AG-x', '캡처.txt', '캡처 2');
  const w1 = await put('start:AG-x', '쓰다 만 글', [{ type: 'file', path: far }, { type: 'file', path: d1.path }, { type: 'file', path: d2.path }]);
  const got1 = (await dr('start:AG-x')).body.draft, far1 = (await pp(far)).status, mate1 = (await dr('start:AG-x', '@동료')).body.draft, farMate = (await pp(far, '@동료')).status;
  await put('start:AG-x', '쓰다 만 글', [{ type: 'file', path: far }, { type: 'file', path: d1.path }]); // 둘째 캡처를 뺌
  const dropped = fs.existsSync(d1.path) && !fs.existsSync(d2.path);
  const c14 = (await api('POST', '/api/convs', { as: ME })).body.conv;
  const p14 = await api('POST', `/api/convs/${c14.id}/messages`, { as: ME, text: '보냄', parts: [{ type: 'file', path: far }, { type: 'file', path: d1.path }], draft: 'start:AG-x' });
  const sp = p14.body.message?.parts || [], after = (await dr('start:AG-x')).body.draft;
  const badKey = (await api('PUT', '/api/drafts/' + encodeURIComponent('a/b'), { as: ME, text: 'x', parts: [] })).status, badPct = (await api('GET', `/api/drafts/%E0?as=${encodeURIComponent(ME)}`)).status, noOrigin = (await fetch(`${BASE}/api/drafts/k`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ as: ME, text: 'x' }) })).status;
  log('K14 입력 임시 저장', swept && kept?.text === '쓰던 글' && far0 === 403 && d1.path.startsWith(path.join(DIR, 'drafts')) && d1.path !== d2.path && w1.status === 200 && got1?.text === '쓰다 만 글' && got1.parts.length === 3 && far1 === 200
    && mate1 === null && farMate === 403 && dropped && p14.status === 201 && sp[0]?.path === far && sp[1]?.path === path.join(path.dirname(att13), '..', c14.id, 'attachments', '캡처.txt').replace(/[\\/][^\\/]+[\\/]\.\.[\\/]/, path.sep) && fs.readFileSync(sp[1].path, 'utf8') === '캡처 1'
    && !fs.existsSync(d1.path) && after === null && badKey === 400 && badPct === 400 && noOrigin === 403,
    JSON.stringify({ swept, far0, far1, mate1, farMate, dropped, st: p14.status, sp: sp.map((x) => x.path), after, badKey, noOrigin }));

  // K16 (v19 A2) 새 대화 + 첫 글 한 번에: 같이 만들어지거나 같이 실패 (실패 = 대화가 안 생김)
  const convN = async () => ((await api('GET', `/api/convs?${Q}`)).body.convs || []).length, n0 = await convN();
  const mk = (body) => api('POST', '/api/convs', { as: ME, ...body });
  const bad16 = [await mk({ text: '가'.repeat(8001) }), await mk({ text: 'x', parts: [{ type: 'file', path: path.join(DIR, '없는 파일.txt') }] }), await mk({ plan: { nodes: [], edges: [] } })];
  const n1 = await convN();
  const ok16 = await mk({ text: '한 번에 ECHO:', parts: [{ type: 'file', path: far }] }), a16 = ok16.body.conv && await answerTo(ok16.body.conv.id, ok16.body.message?.id);
  const pl16 = await mk({ plan: plan(1, '한 번에 단계') }), run16 = pl16.body.conv && await poll(async () => (await api('GET', `/api/convs/${pl16.body.conv.id}/messages?${Q}`)).body.conv?.run);
  log('K16 새 대화 + 첫 글 한 번에 (실패 = 대화 없음)', bad16.map((x) => x.body.error).join() === 'INVALID_TEXT,PART_FILE_MISSING,INVALID_PLAN' && n1 === n0 && ok16.status === 201 && ok16.body.message?.parts?.[0]?.path === far && (a16?.text || '').includes('한 번에 ECHO:')
    && pl16.status === 201 && !!run16 && (await convN()) === n0 + 2, `${bad16.map((x) => x.body.error)} ${n0}→${n1} ${ok16.status} ${pl16.status} ${!!run16}`);
} catch (e) { console.log('중단', e?.stack || e); results.push(false); }
finally {
  osx.killTree(srv, { wait: true });
  if (results.some((x) => !x)) console.log('[srv]', srvLog.slice(-1200));
}
const n = results.filter(Boolean).length;
console.log(`\n${n}/${results.length} 통과`);
process.exit(n === results.length ? 0 : 1);
