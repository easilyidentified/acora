// 연결 블록 v0: 스키마 검사 · map 식 · 연결도(flow) 검사 · 실행 엔진. 브라우저(보드)와 서버(저장 검사)가 같이 씀. 순수 모듈 (DOM·fs 없음)
// 규격: ../../블록규격_v0_2026-11-21.md 1·2·4절. 시험: tests/blocks_engine.mjs

// ---------- JSON Schema 부분집합 (type, properties, required, items, enum) ----------
const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
const typeOk = (t, v) => { const a = typeOf(v); return t === a || (t === 'number' && a === 'integer'); };
// 맞으면 null, 틀리면 첫 이유 한 줄
export function checkSchema(schema, v, at = '$') {
  if (!schema || typeof schema !== 'object') return null;
  if (schema.type) { const ts = [].concat(schema.type); if (!ts.some((t) => typeOk(t, v))) return `${at}: ${ts.join('|')} 이어야 함 (받은 값 ${typeOf(v)})`; }
  if (schema.enum && !schema.enum.some((e) => e === v)) return `${at}: 허용 값 아님`;
  if (typeOf(v) === 'object') {
    for (const k of schema.required || []) if (!Object.hasOwn(v, k)) return `${at}.${k}: 필수 값 없음`;
    for (const [k, s] of Object.entries(schema.properties || {})) if (Object.hasOwn(v, k)) { const e = checkSchema(s, v[k], `${at}.${k}`); if (e) return e; }
  }
  if (typeOf(v) === 'array' && schema.items) for (let i = 0; i < v.length; i++) { const e = checkSchema(schema.items, v[i], `${at}[${i}]`); if (e) return e; }
  return null;
}

// ---------- 경로 · map 식 ----------
// 경로: $ | $.a.b | $.a[0].b | $.a['키'] | $.a[키]  (이름 = 글자·숫자·_·-·한글). 없는 값은 undefined
const SEG = /^(?:\.([\w\-가-힣]+)|\[(\d+)\]|\[(['"])([^'"\]]*)\3\]|\[([\w\-가-힣]+)\])/;
export function parsePath(p) {
  if (typeof p !== 'string' || p[0] !== '$') return null;
  const out = []; let s = p.slice(1);
  while (s) { const m = s.match(SEG); if (!m) return null; out.push(m[1] ?? (m[2] !== undefined ? +m[2] : m[4] ?? m[5])); s = s.slice(m[0].length); }
  return out;
}
export function getPath(obj, p) {
  const segs = Array.isArray(p) ? p : parsePath(p); if (!segs) return undefined;
  let v = obj;
  for (const k of segs) { if (v == null || typeof v !== 'object' || !Object.hasOwn(v, k)) return undefined; v = v[k]; }
  return v;
}
// {{...}} 안: $.경로(지금 신호) 또는 노드id.경로(그 노드의 마지막 출력)
const ref = (inner, ctx) => {
  inner = inner.trim();
  if (inner[0] === '$') return getPath(ctx.payload, inner);
  const m = inner.match(/^([\w-]+)((?:\.[\w\-가-힣]+|\[\d+\])*)$/); if (!m) return undefined;
  if (!ctx.nodes || !Object.hasOwn(ctx.nodes, m[1])) return undefined;
  return getPath(ctx.nodes[m[1]], '$' + m[2]);
};
const WHOLE = /^\{\{([^{}]+)\}\}$/, ANY = /\{\{([^{}]+)\}\}/g;
// 식 하나 계산. 글자: '$...'=경로, '{{x}}' 하나뿐=그 값 그대로, '{{x}}' 섞임=글자 틀, 나머지=상수. 객체·배열은 안쪽을 차례로 계산. 임의 JS 없음
export function evalExpr(e, ctx = {}) {
  if (typeof e === 'string') {
    if (e[0] === '$' && parsePath(e)) return getPath(ctx.payload, e);
    const w = e.match(WHOLE); if (w) return ref(w[1], ctx);
    if (e.includes('{{')) return e.replace(ANY, (_, x) => { const v = ref(x, ctx); return v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); });
    return e;
  }
  if (Array.isArray(e)) return e.map((x) => evalExpr(x, ctx));
  if (e && typeof e === 'object') return Object.fromEntries(Object.entries(e).map(([k, x]) => [k, evalExpr(x, ctx)]));
  return e;
}
// 글자 틀만 채움 (fetch의 path·url: '$'로 시작해도 경로로 읽지 않고 글자로 둠)
// wrap(글): 끼운 값을 감쌀 때 (Workflow agent 지시 글: 데이터 구분 표시)
export const fillTemplate = (s, ctx = {}, wrap = (t) => t) => String(s).replace(ANY, (_, x) => { const v = ref(x, ctx); return wrap(v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)); });
// 식이 문법에 맞는지 (저장 검사용): 깨진 경로·참조면 이유
export function exprError(e) {
  if (typeof e === 'string') {
    if (e[0] === '$') return parsePath(e) ? null : `경로 문법 오류: ${e}`;
    for (const m of e.matchAll(ANY)) { const x = m[1].trim(); if (x[0] === '$' ? !parsePath(x) : !/^[\w-]+((?:\.[\w\-가-힣]+|\[\d+\])*)$/.test(x)) return `참조 문법 오류: {{${x}}}`; }
    if (/\{\{|\}\}/.test(e.replace(ANY, ''))) return `괄호 짝 오류: ${e}`;
    return null;
  }
  if (Array.isArray(e)) { for (const x of e) { const r = exprError(x); if (r) return r; } return null; }
  if (e && typeof e === 'object') { for (const x of Object.values(e)) { const r = exprError(x); if (r) return r; } return null; }
  return null;
}
// 식이 만들 값의 스키마 추정 (스키마 호환 검사용). 모르면 null(아무 값)
function exprSchema(e) {
  if (typeof e === 'string') return e[0] === '$' || WHOLE.test(e) ? null : { type: 'string' };
  if (Array.isArray(e)) return { type: 'array' };
  if (e && typeof e === 'object') return { type: 'object', properties: Object.fromEntries(Object.entries(e).map(([k, x]) => [k, exprSchema(x) || {}])), required: Object.keys(e) };
  if (e === null) return { type: 'null' };
  return { type: typeof e === 'number' ? 'number' : typeof e };
}

// ---------- 노드 종류 ----------
export const NODE_TYPES = ['block', 'map', 'fetch', 'condition'];
export const COND_OPS = ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'exists', 'contains'];
// 노드의 입력·출력 칸. block은 block.json, 나머지는 고정. schema null = 아무 값
export function nodePorts(node, manifestOf) {
  if (node.type === 'block') {
    const m = manifestOf(node.tile); if (!m) return null;
    return { inputs: (m.inputs || []).map((p) => ({ name: p.name, title: p.title, schema: p.schema || null })), outputs: (m.outputs || []).map((p) => ({ name: p.name, title: p.title, schema: p.schema || null })) };
  }
  if (node.type === 'map') return { inputs: [{ name: 'in', schema: null }], outputs: [{ name: 'out', schema: node.config?.map && typeof node.config.map === 'object' && !Array.isArray(node.config.map) ? exprSchema(node.config.map) : null }] };
  if (node.type === 'fetch') return { inputs: [{ name: 'run', schema: null }], outputs: [{ name: 'result', schema: null }] };
  if (node.type === 'condition') return { inputs: [{ name: 'in', schema: null }], outputs: [{ name: 'true', schema: null }, { name: 'false', schema: null }] };
  return null;
}
// 보내는 쪽 스키마가 받는 쪽 스키마를 채우는지 (알 수 있는 만큼만: 형식 + 필수 칸). 모르면 통과(실행 때 검사)
function compatible(src, dst) {
  if (!src || !dst) return null;
  const st = src.type && [].concat(src.type), dt = dst.type && [].concat(dst.type);
  if (st && dt && !st.some((t) => dt.includes(t) || (t === 'integer' && dt.includes('number')))) return `형식 다름 (${st.join('|')} → ${dt.join('|')})`;
  if ((!dt || dt.includes('object')) && src.properties) {
    for (const k of dst.required || []) if (!Object.hasOwn(src.properties, k)) return `받는 쪽 필수 칸 '${k}'를 보내는 쪽이 주지 않음`;
    for (const [k, s] of Object.entries(dst.properties || {})) if (src.properties[k]) { const r = compatible(src.properties[k], s); if (r) return `'${k}': ${r}`; }
  }
  return null;
}

// ---------- 연결도 검사 (저장·AI 초안 공통) ----------
// tiles: 보드의 block 칸 [{id, data:{block}}], manifestOf(tileId) → block.json 또는 null
// 통과하면 { ok:true, flow: 정리된 연결도 }, 아니면 { ok:false, reason }
export const FLOW_MAX = { nodes: 40, edges: 80 };
const RESERVED = new Set(['__proto__', 'constructor', 'prototype', 'hasOwnProperty', 'toString', 'valueOf']);
// 칸이 빠진(지운·바꾼) 블록 노드와 그 화살표를 걷어냄. manifestOf(tile)가 거짓이면 빠진 칸. 반환 { flow, dropped:[노드 id] }
export function pruneFlow(flow, manifestOf) {
  if (!flow || !Array.isArray(flow.nodes) || !Array.isArray(flow.edges)) return { flow, dropped: [] };
  const dropped = flow.nodes.filter((n) => n?.type === 'block' && !manifestOf(n.tile)).map((n) => n.id);
  if (!dropped.length) return { flow, dropped };
  const gone = new Set(dropped);
  return { flow: { ...flow, nodes: flow.nodes.filter((n) => !gone.has(n?.id)), edges: flow.edges.filter((e) => !gone.has(e?.from?.[0]) && !gone.has(e?.to?.[0])) }, dropped };
}
// map·fetch·condition 노드 설정 검사 (보드 연결도·Workflow 공용). 맞으면 { config }, 틀리면 { reason }
export function coreConfig(n, c) {
  if (n.type === 'map') {
    if (!c.map || typeof c.map !== 'object' || Array.isArray(c.map)) return { reason: `map 노드 ${n.id}: config.map 객체가 필요` };
    const e = exprError(c.map); if (e) return { reason: `map 노드 ${n.id}: ${e}` };
    return { config: { map: c.map } };
  }
  if (n.type === 'fetch') {
    if (c.mode === 'sample') { if (typeof c.path !== 'string' || exprError('x' + c.path) || !parsePath(c.path.replace(ANY, '0'))) return { reason: `fetch 노드 ${n.id}: sample 모드는 path 필요` }; }
    else if (c.mode === 'http') { if (typeof c.url !== 'string' || !/^https?:\/\//i.test(c.url)) return { reason: `fetch 노드 ${n.id}: http 모드는 http(s) url 필요` }; }
    else return { reason: `fetch 노드 ${n.id}: mode는 sample 또는 http` };
    if (c.pick !== undefined && !parsePath(c.pick)) return { reason: `fetch 노드 ${n.id}: pick 경로 오류` };
    return { config: { mode: c.mode, ...(c.mode === 'sample' ? { path: c.path } : { url: c.url }), ...(c.pick ? { pick: c.pick } : {}) } };
  }
  if (n.type === 'condition') {
    if (!COND_OPS.includes(c.op)) return { reason: `condition 노드 ${n.id}: op는 ${COND_OPS.join('/')}` };
    const e = exprError(c.left) || exprError(c.right); if (e) return { reason: `condition 노드 ${n.id}: ${e}` };
    return { config: { left: c.left ?? '$', op: c.op, ...(c.right !== undefined ? { right: c.right } : {}) } };
  }
  return { reason: `모르는 노드 종류: ${n.id} (${n.type})` };
}
// 그래프 공통 검사: id·종류·화살표 형식·칸 존재·중복·map 식·순환. 노드 종류별 설정은 clean(n, c) → { x } | { reason }, 칸은 ports(x), 화살표 추가 검사 edgeCheck(x, 출력칸, 입력칸) → 이유|null
export function checkGraph(flow, { types, clean, ports, edgeCheck = () => null, max = FLOW_MAX }) {
  const bad = (reason) => ({ ok: false, reason });
  if (!flow || typeof flow !== 'object') return bad('연결도가 객체가 아님');
  const nodes = flow.nodes, edges = flow.edges;
  if (!Array.isArray(nodes) || !Array.isArray(edges)) return bad('nodes·edges 배열이 필요');
  if (nodes.length > max.nodes || edges.length > max.edges) return bad(`노드 ${max.nodes}개·화살표 ${max.edges}개까지`);
  const byId = new Map(), out = { nodes: [], edges: [] };
  for (const n of nodes) {
    if (!n || typeof n.id !== 'string' || !/^[\w-]{1,40}$/.test(n.id) || RESERVED.has(n.id)) return bad(`노드 id 형식 오류: ${JSON.stringify(n?.id)}`);
    if (byId.has(n.id)) return bad(`노드 id 중복: ${n.id}`);
    if (!types.includes(n.type)) return bad(`모르는 노드 종류: ${n.id} (${n.type})`);
    const c = n.config && typeof n.config === 'object' && !Array.isArray(n.config) ? n.config : {};
    const r = clean(n, c); if (r.reason) return bad(r.reason);
    const x = { id: n.id, type: n.type, ...r.x };
    if (n.pos && Number.isFinite(+n.pos.x) && Number.isFinite(+n.pos.y)) x.pos = { x: Math.round(+n.pos.x), y: Math.round(+n.pos.y) };
    byId.set(n.id, x); out.nodes.push(x);
  }
  const portMap = new Map([...byId].map(([id, n]) => [id, ports(n)]));
  const seen = new Set();
  for (const e of edges) {
    const f = e?.from, t = e?.to;
    if (!Array.isArray(f) || !Array.isArray(t) || f.length !== 2 || t.length !== 2) return bad('화살표 형식: { from:[노드, 출력], to:[노드, 입력] }');
    const [fn, fp] = f, [tn, tp] = t;
    if (!byId.has(fn)) return bad(`화살표: 없는 노드 ${fn}`);
    if (!byId.has(tn)) return bad(`화살표: 없는 노드 ${tn}`);
    const so = portMap.get(fn).outputs.find((p) => p.name === fp); if (!so) return bad(`화살표: ${fn}에 출력 '${fp}' 없음`);
    const ti = portMap.get(tn).inputs.find((p) => p.name === tp); if (!ti) return bad(`화살표: ${tn}에 입력 '${tp}' 없음`);
    const k = `${fn}.${fp}>${tn}.${tp}`; if (seen.has(k)) return bad(`화살표 중복: ${k}`); seen.add(k);
    const x = { from: [fn, fp], to: [tn, tp] };
    if (e.map !== undefined) {
      if (typeof e.map === 'string' ? !e.map : (!e.map || typeof e.map !== 'object')) return bad(`화살표 ${k}: map 형식 오류`);
      const er = exprError(e.map); if (er) return bad(`화살표 ${k}: ${er}`);
      x.map = e.map;
    }
    const r = edgeCheck(x, so, ti);
    if (r) return bad(`화살표 ${k}: ${r}`);
    out.edges.push(x);
  }
  // 순환 검사 (노드 단위)
  const nexts = new Map(out.nodes.map((n) => [n.id, []]));
  for (const e of out.edges) nexts.get(e.from[0]).push(e.to[0]);
  const state = new Map();
  const visit = (id, trail) => {
    if (state.get(id) === 1) return [...trail, id];
    if (state.get(id) === 2) return null;
    state.set(id, 1);
    for (const nx of nexts.get(id)) { const c = visit(nx, [...trail, id]); if (c) return c; }
    state.set(id, 2); return null;
  };
  for (const n of out.nodes) { const c = visit(n.id, []); if (c) return bad(`순환 연결: ${c.slice(c.indexOf(c.at(-1))).join(' → ')}`); }
  return { ok: true, flow: out };
}
export function validateFlow(flow, manifestOf) {
  return checkGraph(flow, {
    types: NODE_TYPES,
    clean: (n, c) => {
      if (n.type !== 'block') { const r = coreConfig(n, c); return r.reason ? r : { x: { config: r.config } }; }
      if (typeof n.tile !== 'string' || !manifestOf(n.tile)) return { reason: `블록 노드 ${n.id}: 보드에 없는 칸 (${n.tile})` };
      return { x: { tile: n.tile } };
    },
    ports: (n) => nodePorts(n, manifestOf),
    edgeCheck: (x, so, ti) => { const r = compatible(x.map !== undefined ? exprSchema(x.map) : so.schema, ti.schema); return r ? `스키마 불일치 — ${r}` : null; },
  });
}

// 실행용 고치기 (화면): 빠진 칸의 노드 + 검사에 떨어지는 화살표만 하나씩 빼고 나머지는 살림. 반환 { ok, flow, dropped:[이유], reason }
export function repairFlow(flow, manifestOf) {
  const pr = pruneFlow(flow, manifestOf), dropped = pr.dropped.map((id) => `노드 ${id}: 칸이 보드에 없음`);
  let f = pr.flow;
  if (!f || !Array.isArray(f.nodes) || !Array.isArray(f.edges)) return { ok: false, reason: '연결도 형식 오류', dropped };
  const base = validateFlow({ nodes: f.nodes, edges: [] }, manifestOf);
  if (!base.ok) return { ok: false, reason: base.reason, dropped };
  const edges = f.edges.filter((e) => { const r = validateFlow({ nodes: f.nodes, edges: [e] }, manifestOf); if (!r.ok) dropped.push(r.reason); return r.ok; });
  const v = validateFlow({ nodes: f.nodes, edges }, manifestOf);
  return v.ok ? { ok: true, flow: v.flow, dropped } : { ok: false, reason: v.reason, dropped };
}

// ---------- 실행 엔진 ----------
// deliver(tileId, inputName, payload): 블록에 입력 전달 (호스트가 ready 전엔 모아 둠)
// fetcher(config) → Promise<값>: fetch 노드 (서버 경유). log({at,level,node,msg}). now() 시각
// 규칙: 출력 하나 → 그 출력의 화살표를 저장 순서대로 차례로 (결정적). 노드 오류 → 그 갈래만 멈춤 + 기록
//       화살표마다 1초에 rate회 상한. 넘는 값은 버리지 않고 '마지막 값 하나'만 남겨 창이 끝날 때 보냄 (뒤쪽 보존: 최종 상태 = 마지막 값)
//       같은 블록 입력에는 더 새 실행의 값이 먼저 도착했으면 옛 값은 버림 (빠른 연속 클릭에도 마지막 클릭 결과로 끝남)
//       stop() 뒤에는 늦게 끝난 fetch 결과도 전달·기록하지 않음 (연결도를 바꿔 엔진을 새로 만들 때)
export function createEngine({ flow, manifestOf, deliver, fetcher, log = () => {}, now = () => Date.now(), rate = 10, schedule = (fn, ms) => setTimeout(fn, ms), cancel = (t) => clearTimeout(t) }) {
  const nodes = new Map(flow.nodes.map((n) => [n.id, n]));
  const tileNode = new Map(flow.nodes.filter((n) => n.type === 'block').map((n) => [n.tile, n.id]));
  const last = Object.create(null); // 노드 id → 마지막 출력 값 ({{노드.칸}} 참조용)
  const bucket = new Map(); // 화살표 → 최근 1초 전달 시각
  const pend = new Map(); // 화살표 → 상한에 걸려 기다리는 마지막 값 { v, run, timer }
  const newest = new Map(); // `${tile}.${input}` → 마지막 전달한 실행 번호
  let seq = 0, alive = true;
  const say = (level, node, msg) => { if (alive) log({ at: new Date(now()).toISOString(), level, node, msg: String(msg).slice(0, 300) }); };
  const send = (e, v, run) => runNode(e.to[0], e.to[1], v, run).catch((err) => say('error', e.to[0], err.message || err)); // 이 갈래만 멈춤

  async function follow(nodeId, port, payload, run) {
    last[nodeId] = payload;
    for (const e of flow.edges) {
      if (e.from[0] !== nodeId || e.from[1] !== port) continue;
      const k = `${e.from.join('.')}>${e.to.join('.')}`, t = now(), b = (bucket.get(k) || []).filter((x) => t - x < 1000);
      const v = e.map !== undefined ? evalExpr(e.map, { payload, nodes: last }) : payload;
      if (b.length >= rate || pend.has(k)) { // 상한: 마지막 값만 남겨 창 끝에 보냄
        const old = pend.get(k);
        if (old) say('warn', e.to[0], `과속 제한: ${k} 초당 ${rate}회 넘어 앞 값 대신 최신 값을 늦춰 보냄`);
        const fire = () => { const p = pend.get(k); pend.delete(k); if (!alive || !p) return; const tt = now(); bucket.set(k, [...(bucket.get(k) || []).filter((x) => tt - x < 1000), tt]); send(e, p.v, p.run); };
        pend.set(k, { v, run, timer: old ? old.timer : schedule(fire, Math.max(0, (b[0] ?? t) + 1000 - t)) });
        bucket.set(k, b); continue;
      }
      b.push(t); bucket.set(k, b);
      await send(e, v, run);
    }
  }
  async function runNode(id, port, v, run) {
    const n = nodes.get(id); if (!n) throw new Error(`없는 노드 ${id}`);
    if (n.type === 'block') {
      const m = manifestOf(n.tile), inp = m?.inputs?.find((p) => p.name === port);
      if (!inp) throw new Error(`블록 ${n.tile}에 입력 '${port}' 없음`);
      const er = checkSchema(inp.schema, v); if (er) throw new Error(`입력 '${port}' 스키마 불일치: ${er}`);
      const key = `${n.tile}.${port}`; if ((newest.get(key) || 0) > run) return; // 더 새 실행이 이미 전달함
      if (!alive) return;
      newest.set(key, run); deliver(n.tile, port, v); return;
    }
    if (n.type === 'map') return follow(id, 'out', evalExpr(n.config.map, { payload: v, nodes: last }), run);
    if (n.type === 'condition') {
      const ctx = { payload: v, nodes: last }, a = evalExpr(n.config.left, ctx), b = evalExpr(n.config.right, ctx);
      const ok = { eq: a === b, ne: a !== b, gt: a > b, gte: a >= b, lt: a < b, lte: a <= b, exists: a !== undefined && a !== null,
        contains: Array.isArray(a) ? a.includes(b) : typeof a === 'string' && a.includes(String(b)) }[n.config.op];
      return follow(id, ok ? 'true' : 'false', v, run);
    }
    if (n.type === 'fetch') {
      const ctx = { payload: v, nodes: last }, c = n.config;
      const res = await fetcher({ mode: c.mode, ...(c.mode === 'sample' ? { path: fillTemplate(c.path, ctx) } : { url: fillTemplate(c.url, ctx) }), ...(c.pick ? { pick: c.pick } : {}) });
      return follow(id, 'result', res, run);
    }
  }
  return {
    // 블록이 출력을 냄 (호스트가 선언·스키마 검사 뒤 부름)
    emit(tile, port, payload) { const id = tileNode.get(tile); if (!id || !alive) return Promise.resolve(); return follow(id, port, payload, ++seq); },
    // 보드 열 때: 들어오는 화살표 없는 fetch 노드를 저장 순서대로 하나씩 1회 실행
    async start() {
      const fed = new Set(flow.edges.map((e) => e.to[0]));
      for (const n of flow.nodes.filter((x) => x.type === 'fetch' && !fed.has(x.id))) { if (!alive) return; await runNode(n.id, 'run', {}, ++seq).catch((e) => say('error', n.id, e.message || e)); }
    },
    stop() { alive = false; for (const p of pend.values()) cancel(p.timer); pend.clear(); },
    last,
  };
}
