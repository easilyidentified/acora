// 아티팩트 데이터 칸 서버 시험 (Claude 안 씀). 규격 docs/specs/batch-night-2.md [라]
// API CRUD · 주인만 · 5MB · SSE DASHBOARD_DATA(주인 창만) · /raw 도우미(보기 화면 live · 그 밖 읽기 전용 사본) · 덮어써 저장해도 데이터 유지 · 지우면 data.json 삭제
// + AI 도구 artifact_data_read·artifact_data_write (자기 agent 것만, 읽기 전용 목록에 read)
// 사용: node tests/artifact_data_api.mjs   (PORT=4315 기본, 빈 저장소 + @동료·@외부. TEST_DIR로 임시 폴더 지정)
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createProjects } from '../server/agents/projects.mjs';
import { createAppTools, READONLY_TOOLS } from '../server/agents/apptools.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || PORT === 4310) throw new Error('실서버·앱 포트 금지');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-artifact-data-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, 'store.json'), JSON.stringify({ version: 1, people: [{ handle: '@나', name: '나' }, { handle: '@동료', name: '동료' }, { handle: '@외부', name: '외부' }] }));
const results = [];
const log = (k, ok, detail = '') => { results.push({ k, ok }); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR,
  LLM_PREWARM: '0', CLAUDE_BIN: path.join(DIR, 'no-claude.exe'), APP_AUTO_EXIT_MS: '0', WORKFLOW_AGENT_MOCK: '1' } });
let srvLog = ''; srv.stderr.on('data', (d) => { srvLog += d; });
const api = async (method, p, body, headers = {}) => {
  const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { text: t }; }
  return { status: r.status, body: j, text: t };
};
const me = encodeURIComponent('@나'), mate = encodeURIComponent('@동료'), out = encodeURIComponent('@외부');
function win(as) { // SSE 창 흉내
  const w = { events: [] }, ctl = new AbortController(); w.close = () => ctl.abort();
  fetch(`${BASE}/api/events?originId=d${encodeURIComponent(as)}&as=${encodeURIComponent(as)}`, { signal: ctl.signal }).then(async (r) => {
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
    for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value);
      let i; while ((i = buf.indexOf('\n\n')) >= 0) { const f = buf.slice(0, i); buf = buf.slice(i + 2); if (f.startsWith('data: ')) w.events.push(JSON.parse(f.slice(6))); } }
  }).catch(() => {});
  return w;
}
// /raw 문서 속 도우미를 부모 없는 창처럼 돌려 봄 (읽기 전용 사본)
const runHelper = async (html) => {
  const src = (html.match(/<script>(\/\* Acora data \*\/[\s\S]*?)<\/script>/) || [])[1];
  if (!src) return null;
  const w = { addEventListener() {} }; w.window = w; w.parent = w;
  vm.runInNewContext(src, w);
  const got = await w.Acora.data.get();
  const wr = await w.Acora.data.add({ a: 1 }).then(() => 'ok', (e) => e.message);
  return { got, wr, snap: w.__ACORA_DATA__, on: typeof w.Acora.on, emit: typeof w.Acora.emit };
};

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/canvases')).ok) break; } catch {} await sleep(250); }
  const wMe = win('@나'), wMate = win('@동료'), wOut = win('@외부');
  await sleep(400);

  // 준비: agent(@동료 공유) + html 아티팩트 + url 아티팩트
  const A = (await api('POST', '/api/agents', { as: '@나', name: '데이터시험A', role: '데이터 칸 시험' })).body.agent;
  await api('PUT', `/api/projects/${A.id}/share`, { as: '@나', members: ['@동료'] });
  const HTML = '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><p>기록</p></body></html>';
  const D = (await api('POST', `/api/projects/${A.id}/dashboards`, { as: '@나', kind: 'html', title: '기록', html: HTML })).body.dashboard;
  const U = (await api('POST', `/api/projects/${A.id}/dashboards`, { as: '@나', kind: 'url', title: '밖', url: 'https://example.com' })).body.dashboard;
  const dfile = path.join(DIR, 'dashboards', D.id, 'data.json');
  const dp = `/api/dashboards/${D.id}/data`;
  log('D0 준비', !!A?.id && !!D?.id && !!U?.id, `${A?.id} ${D?.id}`);

  // D1 처음엔 빈 목록, 파일 없음 (첫 쓰기 때 생김)
  const g0 = await api('GET', `${dp}?as=${me}`);
  log('D1 처음 빈 목록', g0.status === 200 && Array.isArray(g0.body.rows) && !g0.body.rows.length && g0.body.updatedAt === null && !fs.existsSync(dfile), JSON.stringify(g0.body));

  // D2 CRUD: add(row) · add(rows) · update · remove · replace · 모양 {rows:[{_id}], updatedAt}
  const evBefore = wMe.events.length, evMate = wMate.events.length, evOut = wOut.events.length;
  const a1 = await api('POST', dp, { as: '@나', op: 'add', row: { name: '가', n: 1 } });
  const a2 = await api('POST', dp, { as: '@나', op: 'add', rows: [{ name: '나', n: 2 }, { name: '다', n: 3 }] });
  const id1 = a1.body.row?._id;
  const u1 = await api('POST', dp, { as: '@나', op: 'update', id: id1, row: { n: 10, _id: '바꾸기시도' } });
  const r1 = await api('POST', dp, { as: '@나', op: 'remove', id: a2.body.row?._id });
  const g1 = await api('GET', `${dp}?as=${me}`);
  const file1 = fs.existsSync(dfile) ? JSON.parse(fs.readFileSync(dfile, 'utf8')) : {};
  log('D2 CRUD', a1.status === 200 && typeof id1 === 'string' && a1.body.added === 1 && a2.body.added === 2 && a2.body.count === 3
    && u1.status === 200 && u1.body.row._id === id1 && u1.body.row.n === 10 && u1.body.row.name === '가' && r1.status === 200 && r1.body.count === 2
    && g1.body.rows.map((x) => x.name).join() === '가,다' && file1.rows?.length === 2 && typeof file1.updatedAt === 'string' && file1.rows.every((x) => typeof x._id === 'string'),
  `${a1.status} ${a2.status} ${u1.status} ${r1.status} ${g1.body.rows?.map((x) => x.name + ':' + x.n).join()}`);
  const rp = await api('POST', dp, { as: '@나', op: 'replace', rows: [{ name: 'x' }, { name: 'y', _id: 'keep1' }] });
  const g2 = await api('GET', `${dp}?as=${me}`);
  log('D2b replace', rp.status === 200 && rp.body.count === 2 && g2.body.rows.length === 2 && g2.body.rows[1]._id === 'keep1' && typeof g2.body.rows[0]._id === 'string', JSON.stringify(g2.body.rows));
  const bak = fs.existsSync(dfile + '.bak') ? JSON.parse(fs.readFileSync(dfile + '.bak', 'utf8')) : {};
  log('D2c replace 전 1벌 남김', bak.rows?.map((x) => x.name).join() === '가,다', JSON.stringify(bak.rows));

  // D3 잘못된 요청: 모르는 op · 행이 객체 아님 · 없는 행 · url 아티팩트 · 없는 아티팩트
  const bOp = await api('POST', dp, { as: '@나', op: 'drop' });
  const bRow = await api('POST', dp, { as: '@나', op: 'add', row: [1, 2] });
  const bRow2 = await api('POST', dp, { as: '@나', op: 'add', rows: ['글'] });
  const bId = await api('POST', dp, { as: '@나', op: 'update', id: '없는행', row: { a: 1 } });
  const bUrl = await api('GET', `/api/dashboards/${U.id}/data?as=${me}`);
  const bNo = await api('GET', `/api/dashboards/DB-없음/data?as=${me}`);
  log('D3 잘못된 요청', bOp.status === 400 && bOp.body.error === 'INVALID_OP' && bRow.status === 400 && bRow2.status === 400 && bId.status === 404 && bId.body.error === 'ROW_NOT_FOUND'
    && bUrl.status === 400 && bUrl.body.error === 'NOT_HTML' && bNo.status === 404, `${bOp.status} ${bRow.status} ${bRow2.status} ${bId.status} ${bUrl.status} ${bNo.status}`);

  // D4 주인만: 멤버·외부 읽기·쓰기 403 · 다른 출처 쓰기 403 · JSON 아님 415
  const mG = await api('GET', `${dp}?as=${mate}`), mP = await api('POST', dp, { as: '@동료', op: 'add', row: { a: 1 } });
  const oG = await api('GET', `${dp}?as=${out}`), oP = await api('POST', dp, { as: '@외부', op: 'add', row: { a: 1 } });
  const xo = await api('POST', dp, { as: '@나', op: 'add', row: { a: 1 } }, { origin: 'http://evil.example' });
  const nul = await api('POST', dp, { as: '@나', op: 'add', row: { a: 1 } }, { origin: 'null' });
  const tx = await fetch(BASE + dp, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ as: '@나', op: 'add', row: { a: 1 } }) });
  const g3 = await api('GET', `${dp}?as=${me}`);
  log('D4 주인만·같은 출처', mG.status === 403 && mP.status === 403 && oG.status === 403 && oP.status === 403 && xo.status === 403 && nul.status === 403 && tx.status === 415 && g3.body.rows.length === 2,
    `${mG.status} ${mP.status} ${oG.status} ${oP.status} ${xo.status} ${nul.status} ${tx.status} 행 ${g3.body.rows.length}`);

  // D5 5MB 상한: 넘으면 400 DATA_TOO_LARGE, 파일 그대로
  const before5 = fs.readFileSync(dfile, 'utf8');
  const big = await api('POST', dp, { as: '@나', op: 'replace', rows: Array.from({ length: 6 }, (_, i) => ({ i, t: 'x'.repeat(1024 * 1024) })) });
  const bigAdd = await api('POST', dp, { as: '@나', op: 'add', row: { t: 'y'.repeat(5 * 1024 * 1024) } });
  log('D5 5MB 상한', big.status === 400 && big.body.error === 'DATA_TOO_LARGE' && bigAdd.status === 400 && bigAdd.body.error === 'DATA_TOO_LARGE' && fs.readFileSync(dfile, 'utf8') === before5,
    `${big.status} ${big.body.error} ${bigAdd.status}`);

  // D6 SSE: 바뀔 때마다 DASHBOARD_DATA {dashboardId} — 주인 창에만 (멤버·외부 없음)
  await sleep(500);
  const mine = wMe.events.slice(evBefore).filter((e) => e.type === 'DASHBOARD_DATA');
  const mateEv = wMate.events.slice(evMate).filter((e) => e.type === 'DASHBOARD_DATA'), outEv = wOut.events.slice(evOut).filter((e) => e.type === 'DASHBOARD_DATA');
  log('D6 SSE 주인만', mine.length >= 5 && mine.every((e) => e.dashboardId === D.id) && !mateEv.length && !outEv.length, `주인 ${mine.length} 멤버 ${mateEv.length} 외부 ${outEv.length}`);

  // D7 /raw 도우미: 보기 화면(data=live) = 사본 없이 중계 표시 · 기본 앱에서 보기(그냥 raw) = 읽기 전용 사본 window.__ACORA_DATA__ · 멤버 = 빈 목록 · 원본 HTML은 그대로
  const rawLive = (await api('GET', `/api/dashboards/${D.id}/raw?as=${me}&data=live`)).text;
  const rawPlain = (await api('GET', `/api/dashboards/${D.id}/raw?as=${me}`)).text;
  const rawMate = (await api('GET', `/api/dashboards/${D.id}/raw?as=${mate}`)).text;
  const orig = (await api('GET', `/api/dashboards/${D.id}?as=${me}`)).body.html;
  const hp = await runHelper(rawPlain), hm = await runHelper(rawMate);
  const headAt = rawPlain.indexOf('/* Acora data */') > rawPlain.indexOf('<head>') && rawPlain.indexOf('/* Acora data */') < rawPlain.indexOf('<meta');
  log('D7 raw 읽기 전용 사본', rawLive.includes('var C={"live":true}') && !rawLive.includes('keep1') && headAt
    && hp?.got.length === 2 && hp.got[1]._id === 'keep1' && hp.snap?.length === 2 && /읽기 전용/.test(hp.wr) && hp.on === 'function' && hp.emit === 'function'
    && hm?.got.length === 0 && !rawMate.includes('keep1') && orig === HTML,
  `${JSON.stringify(hp && { n: hp.got.length, wr: hp.wr })} 멤버 ${hm?.got.length}`);
  // 글 속 </script>·<!-- 가 문서를 깨지 않음
  await api('POST', dp, { as: '@나', op: 'add', row: { name: '</script><script>window.__x=1</script><!--' } });
  const rawEsc = (await api('GET', `/api/dashboards/${D.id}/raw?as=${me}`)).text, he = await runHelper(rawEsc);
  log('D7b 사본 글 이스케이프', !rawEsc.includes('</script><script>window.__x') && he?.got.at(-1)?.name === '</script><script>window.__x=1</script><!--', he?.got.at(-1)?.name);

  // D8 아티팩트를 덮어써 저장해도 데이터는 그대로
  await api('POST', `/api/projects/${A.id}/dashboards`, { as: '@나', kind: 'html', id: D.id, title: '기록', html: HTML.replace('기록', '기록 2') });
  const g8 = await api('GET', `${dp}?as=${me}`);
  log('D8 덮어써 저장해도 유지', g8.body.rows.length === 3, `행 ${g8.body.rows.length}`);

  // D9 AI 도구 (MCP tools/call 경로, 단위 createProjects): read·write · 다른 agent 것은 거부 · 읽기 전용 목록에 read만 · 기본 비서 거부
  const unitDir = path.join(DIR, 'unit'); fs.mkdirSync(unitDir, { recursive: true });
  let ud = { version: 1, people: [{ handle: '@나', name: '나' }], agents: [{ id: 'AG-u1', name: 'U1', owner: '@나' }, { id: 'AG-u2', name: 'U2', owner: '@나' }] };
  const sse = [];
  const unit = createProjects({ loadDomainStore: async () => ud, mutateDomain: async (fn) => { const dr = structuredClone(ud); const result = await fn(dr); dr.version++; ud = dr; return { domain: ud, result }; },
    broadcastSse: () => {}, sendSseTo: (m, e) => { sse.push(e); return 0; }, dataDir: unitDir });
  const tools = createAppTools({ loadDomainStore: async () => ud, port: () => PORT, projects: unit.tools });
  let rid = 0;
  const tcall = async (agent, name, args, ro = false) => { const r = await tools(agent, { readOnly: ro })({ jsonrpc: '2.0', id: ++rid, method: 'tools/call', params: { name, arguments: args } }); return { err: !!r.result.isError, text: r.result.content[0].text }; };
  const ag1 = { id: 'AG-u1', name: 'U1', owner: '@나' }, ag2 = { id: 'AG-u2', name: 'U2', owner: '@나' }, asst = { id: 'assistant', name: 'AI', owner: '@나' };
  const ux = await unit.tools.dashSave('AG-u1', { title: '할 일', html: '<p>할 일</p>' });
  const w1 = await tcall(ag1, 'artifact_data_write', { id: ux.id, op: 'add', rows: [{ t: '하나', k: 1 }, { t: '둘', k: 2 }], key: 'k' });
  const w2 = await tcall(ag1, 'artifact_data_write', { id: ux.id, op: 'add', rows: [{ t: '하나 또', k: 1 }, { t: '셋', k: 3 }], key: 'k' });
  const rd1 = JSON.parse((await tcall(ag1, 'artifact_data_read', { id: ux.id })).text);
  const w3 = await tcall(ag1, 'artifact_data_write', { id: ux.id, op: 'update', rowId: rd1.rows[0]._id, row: { done: true } });
  const w4 = await tcall(ag1, 'artifact_data_write', { id: ux.id, op: 'remove', rowId: rd1.rows[1]._id });
  const rd2 = JSON.parse((await tcall(ag1, 'artifact_data_read', { id: ux.id })).text);
  const xr = await tcall(ag2, 'artifact_data_read', { id: ux.id }), xw = await tcall(ag2, 'artifact_data_write', { id: ux.id, op: 'add', row: { a: 1 } });
  const ar = await tcall(asst, 'artifact_data_read', { id: ux.id });
  const roList = (await tools(ag1, { readOnly: true })({ jsonrpc: '2.0', id: ++rid, method: 'tools/list' })).result.tools.map((t) => t.name);
  const roR = await tcall(ag1, 'artifact_data_read', { id: ux.id }, true), roW = await tcall(ag1, 'artifact_data_write', { id: ux.id, op: 'add', row: { a: 1 } }, true);
  log('D9 AI 도구', !w1.err && /더함 2/.test(w1.text) && !w2.err && /더함 1, 건너뜀 1/.test(w2.text) && rd1.rows.length === 3 && !w3.err && !w4.err
    && rd2.rows.length === 2 && rd2.rows[0].done === true && rd2.rows[1].t === '셋' && xr.err && xw.err && ar.err
    && READONLY_TOOLS.includes('artifact_data_read') && !READONLY_TOOLS.includes('artifact_data_write') && roList.includes('artifact_data_read') && !roList.includes('artifact_data_write') && !roR.err && roW.err
    && sse.some((e) => e.type === 'DASHBOARD_DATA' && e.dashboardId === ux.id),
  `${w1.text} | ${w2.text} | ${xr.text} | ${ar.text}`);

  // D9b 기준 칸: 값은 글자로 비교(1 = '1') · 기준 칸이 없는 행도 건너뜀
  const w5 = await tcall(ag1, 'artifact_data_write', { id: ux.id, op: 'add', rows: [{ t: '글자 1', k: '1' }, { t: '칸 없음' }, { t: '넷', k: 4 }], key: 'k' });
  log('D9b 기준 칸 정규화·없는 칸 건너뜀', !w5.err && /더함 1, 건너뜀 2/.test(w5.text), w5.text);

  // D11 data.json이 깨졌으면: 읽기·쓰기 500 DATA_BROKEN, 파일 그대로 (빈 것으로 덮어쓰지 않음) · raw는 빈 사본으로 열림
  const good = fs.readFileSync(dfile, 'utf8');
  fs.writeFileSync(dfile, '{깨짐');
  const brG = await api('GET', `${dp}?as=${me}`), brP = await api('POST', dp, { as: '@나', op: 'add', row: { a: 1 } });
  const brRaw = await api('GET', `/api/dashboards/${D.id}/raw?as=${me}`), hb = await runHelper(brRaw.text);
  log('D11 깨진 파일 보호', brG.status === 500 && brG.body.error === 'DATA_BROKEN' && brP.status === 500 && fs.readFileSync(dfile, 'utf8') === '{깨짐' && brRaw.status === 200 && hb?.got.length === 0,
    `${brG.status} ${brG.body.error} ${brP.status} ${brRaw.status}`);
  fs.writeFileSync(dfile, good);

  // D12 보드 블록으로 가져온 아티팩트: SDK 뒤에 Acora.data 읽기 전용 사본 (지금 데이터) · 주소 as가 주인 아님 → 빈 목록
  const bk = await api('POST', '/api/blocks/import', { kind: 'dashboard', dashboardId: D.id, as: '@나' });
  const bUrl0 = bk.body.block ? `/api/blocks/${bk.body.block.id}/1.0.0/index.html` : '';
  const bHtml = bUrl0 ? await (await fetch(BASE + bUrl0)).text() : '', bMate = bUrl0 ? await (await fetch(`${BASE}${bUrl0}?as=${mate}`)).text() : '';
  const hbk = await runHelper(bHtml), hbm = await runHelper(bMate);
  log('D12 보드 블록 읽기 전용 사본', bk.status === 201 && bHtml.indexOf('Acora 블록 SDK') >= 0 && bHtml.indexOf('Acora 블록 SDK') < bHtml.indexOf('/* Acora data */')
    && hbk?.got.length === 3 && /읽기 전용/.test(hbk.wr) && hbm?.got.length === 0, `${bk.status} ${hbk?.got.length} ${hbm?.got.length}`);

  // D10 아티팩트 지우면 data.json 포함 폴더째 삭제
  const del = await api('DELETE', `/api/dashboards/${D.id}?as=${me}`);
  const gone = await api('GET', `${dp}?as=${me}`);
  log('D10 지우면 데이터 삭제', del.status === 200 && !fs.existsSync(dfile) && !fs.existsSync(path.dirname(dfile)) && gone.status === 404, `${del.status} ${gone.status}`);

  [wMe, wMate, wOut].forEach((w) => w.close());
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  try { execSync(`taskkill /pid ${srv.pid} /T /F`, { stdio: 'ignore' }); } catch {}
  const pass = results.filter((r) => r.ok).length;
  console.log(`\n${pass}/${results.length} 통과`);
  if (pass !== results.length && srvLog) console.log('[srv]', srvLog.slice(-1500));
  process.exit(pass === results.length ? 0 : 1);
}
