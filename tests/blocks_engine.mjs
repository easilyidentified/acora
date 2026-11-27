// 연결 블록 순수 모듈 시험 (shared/flow.mjs): 스키마 부분집합 · 경로·map 식 · 연결도 검사 · 실행 엔진. 서버·화면·Claude 안 씀
// 사용: node tests/blocks_engine.mjs
import fs from 'node:fs';
import path from 'node:path';
import { checkSchema, parsePath, getPath, evalExpr, exprError, fillTemplate, validateFlow, createEngine, pruneFlow } from '../shared/flow.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const results = [];
const log = (k, ok, detail = '') => { results.push({ k, ok }); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${ok ? '' : detail}`); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sample = JSON.parse(fs.readFileSync(path.join(ROOT, 'blocks/sample/founder_sample.json'), 'utf8'));
const board = JSON.parse(fs.readFileSync(path.join(ROOT, 'blocks/sample/example_board.json'), 'utf8'));
const mans = Object.fromEntries(fs.readdirSync(path.join(ROOT, 'blocks/src')).map((d) => { const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'blocks/src', d, 'block.json'), 'utf8')); return [`${m.id}@${m.version}`, m]; }));
const tiles = Object.fromEntries(board.tiles.map((t) => [t.id, mans[t.data.block]]));
const mOf = (tile) => tiles[tile] || null;
const clone = (x) => JSON.parse(JSON.stringify(x));

// 1. 스키마
const s = mans['acora.chart.payments@1.0.0'].inputs[0].schema;
log('E1 스키마 통과', checkSchema(s, { name: 'a', points: [{ date: '2026-01-01', amount: 3 }] }) === null);
log('E2 스키마 필수 없음', /points/.test(checkSchema(s, { name: 'a' }) || ''));
log('E3 스키마 형식·배열 안', /amount/.test(checkSchema(s, { points: [{ date: 'x', amount: '3' }] }) || '') && checkSchema({ type: 'integer' }, 2.5) && checkSchema({ type: 'number' }, 2) === null);
log('E4 스키마 enum·다중 형식', checkSchema({ enum: ['a', 'b'] }, 'c') && checkSchema({ type: ['string', 'number'] }, 3) === null && checkSchema({ type: ['string', 'number'] }, true));

// 2. 경로·식
log('E5 경로', eq(parsePath('$.a[0].b'), ['a', 0, 'b']) && parsePath('a.b') === null && parsePath('$.a b') === null && getPath(sample, '$.customers[1].name') === '이샘플' && getPath(sample, '$.nope.x') === undefined && getPath({}, '$.__proto__') === undefined);
const ctx = { payload: { id: 'C003', n: 2, arr: [1, 2] }, nodes: { cust: { id: 'C003', name: '박가짜' } } };
log('E6 식: 경로·참조·틀·상수', evalExpr('$.id', ctx) === 'C003' && evalExpr('$', ctx) === ctx.payload && evalExpr('{{cust.name}}', ctx) === '박가짜' && evalExpr('{{$.arr}}', ctx) === ctx.payload.arr
  && evalExpr('고객 {{cust.name}} ({{$.n}}건)', ctx) === '고객 박가짜 (2건)' && evalExpr('그냥 글', ctx) === '그냥 글' && evalExpr(7, ctx) === 7 && evalExpr(null, ctx) === null
  && eq(evalExpr({ a: '$.n', b: ['{{cust.id}}', 1] }, ctx), { a: 2, b: ['C003', 1] }) && evalExpr('{{없는노드.x}}', ctx) === undefined);
log('E7 식 문법 오류', exprError('$.a..b') && exprError('{{a b}}') && exprError('x }}') && exprError({ k: '{{ok.v}}' }) === null && exprError('$.a[0]') === null);
log('E8 fetch 경로 틀', fillTemplate('$.byCustomer.{{$.id}}', ctx) === '$.byCustomer.C003' && fillTemplate('$.customers', ctx) === '$.customers');

// 3. 연결도 검사
const good = validateFlow(clone(board.flow), mOf);
log('E9 예시 연결도 통과', good.ok && good.flow.nodes.length === 6 && good.flow.edges.length === 5, good.reason);
const bad = (fn) => { const f = clone(board.flow); fn(f); return validateFlow(f, mOf); };
const r1 = bad((f) => { f.edges[0].to[1] = 'setRowz'; });
const r2 = bad((f) => { f.edges.push({ from: ['chart', 'nothing'], to: ['cust', 'setRows'] }); });
log('E10 없는 칸 거부', !r1.ok && /입력 'setRowz' 없음/.test(r1.reason) && !r2.ok && /출력 'nothing' 없음/.test(r2.reason), `${r1.reason} | ${r2.reason}`);
const r3 = bad((f) => { f.nodes.push({ id: 'm1', type: 'map', config: { map: { id: '$.id' } } }, { id: 'm2', type: 'map', config: { map: { id: '$.id' } } });
  f.edges.push({ from: ['m1', 'out'], to: ['m2', 'in'] }, { from: ['m2', 'out'], to: ['m1', 'in'] }); });
const r3b = bad((f) => { f.edges.push({ from: ['pick', 'result'], to: ['pick', 'run'] }); });
log('E11 순환 거부', !r3.ok && /순환/.test(r3.reason) && !r3b.ok && /순환/.test(r3b.reason), `${r3.reason} | ${r3b.reason}`);
const r4 = bad((f) => { f.edges[2].map = { name: '{{cust.name}}' }; }); // points 빠짐
const r5 = bad((f) => { f.edges[0].map = { rows: 5 }; }); // number → array
const r6 = bad((f) => { delete f.edges[0].map; f.edges.push({ from: ['cust', 'customerSelected'], to: ['inq', 'setItems'] }); }); // {id,name} → items 필요
log('E12 스키마 불일치 거부', [r4, r5, r6].every((r) => !r.ok && /스키마 불일치/.test(r.reason)), `${r4.reason} | ${r5.reason} | ${r6.reason}`);
const r7 = bad((f) => { f.nodes.push({ id: 'x', type: 'block', tile: 'T-nope' }); });
const r8 = bad((f) => { f.nodes.push({ id: 'y', type: 'eval', config: {} }); });
const r9 = bad((f) => { f.nodes.push({ id: 'z', type: 'fetch', config: { mode: 'http', url: 'file:///etc/passwd' } }); });
const r10 = bad((f) => { f.nodes.push(clone(f.nodes[0])); });
log('E13 노드 오류 거부', [r7, r8, r9, r10].every((r) => !r.ok), [r7, r8, r9, r10].map((r) => r.reason).join(' | '));

// 4. 엔진: 예시 연결도를 가짜 블록·가짜 fetch로
function harness(flow, opts = {}) {
  const got = [], logs = []; let t = 0;
  const fetcher = async (c) => { await new Promise((r) => setTimeout(r, opts.delay?.(c) ?? 0)); if (opts.failFetch?.(c)) throw new Error('fetch 실패'); const v = getPath(sample, c.path); if (v === undefined) throw new Error('없는 경로'); return v; };
  const e = createEngine({ flow, manifestOf: mOf, deliver: (tile, name, p) => got.push([tile, name, p]), fetcher, log: (x) => logs.push(x), now: () => opts.now?.() ?? (t += 1), ...(opts.schedule ? { schedule: opts.schedule, cancel: () => {} } : {}) });
  return { e, got, logs };
}
const F = good.flow;
{
  const { e, got } = harness(F);
  await e.start();
  const ok1 = got.length === 1 && got[0][0] === 'T-cust' && got[0][1] === 'setRows' && got[0][2].rows.length === 6;
  got.length = 0;
  await e.emit('T-cust', 'customerSelected', { id: 'C003', name: '박가짜' });
  const order = got.map((g) => g[0]).join();
  const ch = got.find((g) => g[0] === 'T-chart')[2], inq = got.find((g) => g[0] === 'T-inq')[2], met = got.find((g) => g[0] === 'T-met')[2];
  log('E14 실행: 시작 채우기 + 클릭 → 3블록', ok1 && order === 'T-chart,T-inq,T-met' && ch.name === '박가짜' && eq(ch.points, sample.byCustomer.C003.payments)
    && eq(inq.items, sample.byCustomer.C003.inquiries) && met.title === '박가짜' && eq(met.items, sample.byCustomer.C003.metrics), order);
  // 같은 클릭 반복 → 같은 결과
  const first = JSON.stringify(got); got.length = 0;
  await e.emit('T-cust', 'customerSelected', { id: 'C003', name: '박가짜' });
  log('E15 반복 클릭 같은 결과', JSON.stringify(got) === first);
}
{ // 느린 첫 클릭 + 빠른 둘째 클릭 → 마지막 클릭 결과로 끝남
  const { e, got } = harness(F, { delay: (c) => (c.path.endsWith('C001') ? 80 : 5) });
  await Promise.all([e.emit('T-cust', 'customerSelected', { id: 'C001', name: '김예시' }), e.emit('T-cust', 'customerSelected', { id: 'C002', name: '이샘플' })]);
  const fin = {}; for (const [tile, , p] of got) fin[tile] = p;
  log('E16 늦게 온 옛 결과 버림', fin['T-chart'].name === '이샘플' && eq(fin['T-inq'].items, sample.byCustomer.C002.inquiries) && got.length === 3, JSON.stringify(got.map((g) => g[2].title || g[2].name)));
}
{ // 갈래 오류: 한 화살표의 값이 스키마에 안 맞으면 그 갈래만 멈춤, 나머지는 전달
  const f = clone(F); f.edges[3].map = { title: '{{cust.name}}', items: '$.nope' };
  const v = validateFlow(f, mOf); const { e, got, logs } = harness(v.flow);
  await e.emit('T-cust', 'customerSelected', { id: 'C002', name: '이샘플' });
  log('E17 갈래 오류 격리 + 기록', v.ok && got.map((g) => g[0]).join() === 'T-chart,T-met' && logs.some((l) => l.level === 'error' && l.node === 'inq' && /스키마/.test(l.msg)), JSON.stringify(logs));
}
{ // fetch 실패 → 그 노드 이후 멈춤 + 기록
  const { e, got, logs } = harness(F, { failFetch: (c) => c.path.includes('C004') });
  await e.emit('T-cust', 'customerSelected', { id: 'C004', name: '최더미' });
  log('E18 fetch 실패 기록', got.length === 0 && logs.some((l) => l.node === 'pick' && /fetch 실패/.test(l.msg)));
}
{ // 과속 제한 (뒤쪽 보존): 같은 1초 안 12번 → 10번 바로 + 마지막(12번째) 값 1번을 창 끝에. 최종 = 마지막 클릭
  const timers = [];
  const { e, got, logs } = harness(F, { now: () => 1000, schedule: (fn, ms) => { timers.push({ fn, ms }); return timers.length; } });
  const ids = ['C001', 'C002', 'C003', 'C004', 'C005', 'C006'];
  for (let i = 0; i < 12; i++) { const id = ids[i % 6]; await e.emit('T-cust', 'customerSelected', { id, name: sample.customers.find((c) => c.id === id).name }); }
  const before = got.filter((g) => g[0] === 'T-chart').length;
  for (let k = 0; k < 5 && timers.length; k++) { for (const tm of timers.splice(0)) tm.fn(); await new Promise((r) => setTimeout(r, 20)); } // 다음 단계 화살표도 상한에 걸려 다시 예약될 수 있음
  const charts = got.filter((g) => g[0] === 'T-chart'), lastChart = charts.at(-1)[2];
  log('E19 과속 제한: 마지막 값 보존', before === 10 && charts.length === 11 && lastChart.name === '한가상' && JSON.stringify(lastChart.points) === JSON.stringify(sample.byCustomer.C006.payments)
    && got.filter((g) => g[0] === 'T-inq').at(-1)[2].title === '한가상' && logs.filter((l) => /과속/.test(l.msg)).length === 1 && timers.length === 0, `${before} ${charts.length} ${lastChart?.name} ${logs.length}`);
}
{ // condition: 결제 횟수 4회 이상이면 지표, 아니면 문의로 (갈림)
  const f = { nodes: [{ id: 'cust', type: 'block', tile: 'T-cust' }, { id: 'pick', type: 'fetch', config: { mode: 'sample', path: '$.byCustomer.{{$.id}}' } },
    { id: 'big', type: 'condition', config: { left: '$.payments[4].amount', op: 'exists' } }, { id: 'met', type: 'block', tile: 'T-met' }, { id: 'inq', type: 'block', tile: 'T-inq' },
    { id: 'm', type: 'map', config: { map: { items: [{ label: '고객', value: '{{cust.name}}' }] } } }],
  edges: [{ from: ['cust', 'customerSelected'], to: ['pick', 'run'] }, { from: ['pick', 'result'], to: ['big', 'in'] },
    { from: ['big', 'true'], to: ['m', 'in'] }, { from: ['m', 'out'], to: ['met', 'setMetrics'] }, { from: ['big', 'false'], to: ['inq', 'setItems'], map: { items: '$.inquiries' } }] };
  const v = validateFlow(f, mOf), { e, got } = harness(v.flow);
  await e.emit('T-cust', 'customerSelected', { id: 'C001', name: '김예시' }); // 6회 결제
  await e.emit('T-cust', 'customerSelected', { id: 'C003', name: '박가짜' }); // 4회
  await e.emit('T-cust', 'customerSelected', { id: 'C006', name: '한가상' }); // 4회
  log('E20 condition·map 노드', v.ok && got.map((g) => g[0]).join() === 'T-met,T-inq,T-inq' && got[0][2].items[0].value === '김예시', v.reason || JSON.stringify(got.map((g) => g[0])));
}

{ // 엔진 교체: stop() 뒤 늦게 끝난 fetch 결과는 전달·기록 안 함
  const { e, got, logs } = harness(F, { delay: () => 60 });
  const p = e.emit('T-cust', 'customerSelected', { id: 'C001', name: '김예시' });
  e.stop(); await p;
  log('E21 멈춘 엔진의 늦은 결과 버림', got.length === 0 && logs.length === 0);
}
{ // 시작 fetch는 저장 순서대로 하나씩 (앞이 늦어도 순서 유지)
  const f = clone(board.flow); f.nodes.push({ id: 'load2', type: 'fetch', config: { mode: 'sample', path: '$.customers' } }); f.edges.push({ from: ['load2', 'result'], to: ['cust', 'setRows'], map: { rows: '$' } });
  const v = validateFlow(f, mOf), order = [];
  const e = createEngine({ flow: v.flow, manifestOf: mOf, deliver: () => {}, fetcher: async (c) => { order.push('s' + order.length); await new Promise((r) => setTimeout(r, order.length === 1 ? 50 : 1)); order.push('e'); return getPath(sample, c.path); } });
  await e.start();
  log('E22 시작 fetch 순서대로', v.ok && order.join() === 's0,e,s2,e', order.join());
}
{ // 예약 id 거부 + 빠진 칸 걷어내기
  const r1 = bad((f) => { f.nodes.push({ id: '__proto__', type: 'map', config: { map: { a: 1 } } }); });
  const r2 = bad((f) => { f.nodes.push({ id: 'constructor', type: 'map', config: { map: { a: 1 } } }); });
  const gone = (tile) => (tile === 'T-inq' ? null : mOf(tile));
  const pr = pruneFlow(clone(board.flow), gone), v = validateFlow(pr.flow, gone);
  log('E23 예약 id 거부 · 빠진 칸 걷어냄', !r1.ok && !r2.ok && pr.dropped.join() === 'inq' && v.ok && v.flow.edges.length === 4 && !validateFlow(clone(board.flow), gone).ok, `${r1.reason} ${pr.dropped} ${v.reason}`);
}

const pass = results.filter((r) => r.ok).length;
console.log(`\n${pass}/${results.length} 통과`);
process.exit(pass === results.length ? 0 : 1);
