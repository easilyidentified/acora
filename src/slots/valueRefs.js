// 값 참조 칩용 순수 도우미 (React·DOM 없음). 엔진 문법 = shared/flow.mjs (ref · parsePath · evalExpr · fillTemplate) 그대로
// 글 틀 '…{{참조}}…' ↔ 조각 [{kind:'text',text} | {kind:'ref',node,path,raw,bare?}]
//   node = '$' (이 노드가 받은 값) 또는 노드 id. path = 항상 '$'로 시작 (getPath에 그대로): {{n1.text}} → node 'n1', path '$.text'
//   raw = 원문 그대로 (띄어쓰기 포함) → parse 후 serialize 하면 글자 하나 다르지 않음
//   bare = 식 자리(expr: map 값·조건 왼쪽·content)에서 '{{ }}' 없이 쓴 '$.경로' 하나뿐인 값
// 자체 점검: node -e "import('./src/slots/valueRefs.js').then(m=>m.selfCheck())"
import { parsePath, getPath } from '../../shared/flow.mjs';
import { uiOf, pathWords } from './nodeCatalog.js';

const ANY = /\{\{([^{}]+)\}\}/g;                                   // flow.mjs ANY 와 같음
const NODE_REF = /^([\w-]+)((?:\.[\w\-가-힣]+|\[\d+\])*)$/;        // flow.mjs ref() 의 노드 참조와 같음
const NAME = /^[\w\-가-힣]+$/;
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

// {{ }} 안쪽 → { node, path } | null (엔진이 값으로 읽는 것만)
function readInner(inner) {
  const x = inner.trim();
  if (x[0] === '$') return parsePath(x) ? { node: '$', path: x } : null;
  const m = x.match(NODE_REF);
  return m ? { node: m[1], path: '$' + m[2] } : null;
}

// 글 → 조각. expr=true: 값 전체가 '$경로'면 엔진(evalExpr)이 경로로 읽으므로 bare 참조 하나
// 엔진이 못 읽는 {{…}} (예: {{foo bar}}, {{$x}}) 는 글자로 둠
export function parse(s, { expr = false } = {}) {
  s = s == null ? '' : String(s);
  if (expr && s[0] === '$' && parsePath(s)) return [{ kind: 'ref', node: '$', path: s, raw: s, bare: true }];
  const out = []; let at = 0;
  for (const m of s.matchAll(ANY)) {
    const r = readInner(m[1]); if (!r) continue;
    if (m.index > at) out.push({ kind: 'text', text: s.slice(at, m.index) });
    out.push({ kind: 'ref', ...r, raw: m[0] });
    at = m.index + m[0].length;
  }
  if (at < s.length) out.push({ kind: 'text', text: s.slice(at) });
  return out;
}

// 조각 → 글. bare 참조가 글과 섞이면 {{ }} 로 감쌈 (값은 같음: 엔진에서 '$.a' = '{{$.a}}')
export function serialize(segs = []) {
  if (segs.length === 1 && segs[0].kind === 'ref' && segs[0].bare) return segs[0].raw;
  return segs.map((g) => (g.kind === 'text' ? g.text : g.bare ? `{{${g.raw}}}` : g.raw || refRaw(g.node, g.path) || '')).join('');
}

// 새 참조의 원문. 엔진 문법으로 못 쓰는 경로면 null (노드 참조는 .이름 · [숫자] 만 됨)
export function refRaw(node, path = '$') {
  if (typeof node !== 'string' || typeof path !== 'string' || !parsePath(path)) return null;
  if (node === '$') return `{{${path}}}`;
  return /^[\w-]+$/.test(node) && NODE_REF.test(node + path.slice(1)) ? `{{${node}${path.slice(1)}}}` : null;
}
// 경로에 칸 하나 붙이기 (FlowEditor seg 와 같은 규칙). 못 붙이면 null
export function joinPath(path, key, node = '$') {
  if (typeof key === 'number') return `${path}[${key}]`;
  if (NAME.test(key)) return `${path}.${key}`;
  return node === '$' && key && !/['"\]]/.test(key) ? `${path}['${key}']` : null;
}

// ---------- 화면 글 ----------
// 값을 준 노드 이름: sources[node].label → 노드 종류 이름(uiOf) → '받은 것' / id
export function srcLabel(node, ctx = {}) {
  const s = ctx.sources?.[node];
  if (s?.label) return s.label;
  if (s?.type) return uiOf(s.type).label;
  return node === '$' ? '받은 것' : String(node);
}
// 칩 이름: "가져오기 · 금액". 전체 값이면 노드 이름만. 목록의 첫 줄([0])은 이름에서 빼고 풍선에만 ('첫 줄', firstRow)
export const firstRow = (ref) => /^\$\[0\]/.test(ref?.path || '');
export function refLabel(ref, ctx = {}) {
  const src = srcLabel(ref.node, ctx);
  const p = firstRow(ref) ? ref.path.replace(/^\$\[0\]/, '$') : ref.path;
  if (!p || p === '$') return src;
  return `${src} · ${clip(pathWords(p) || p, 16)}`;
}
// 칸 이름 하나 → 쉬운 말 (숫자 = n번째, length = 개수, 아는 이름 = nodeCatalog WORD)
export const keyWord = (k) => (typeof k === 'number' ? `${k + 1}번째` : NAME.test(k) ? pathWords(`$.${k}`) || k : k);

// 경로 → 칩 줄 (가져오기 '경로'·'만 남기기' 칸: '$' 문법을 안 보이고 칸 이름만). 문법 밖이면 null
//   '$.failedPayments[0].amount' → [{ word:'결제 실패', path:'$.failedPayments' }, { word:'1번째', path:'$.failedPayments[0]' }, { word:'금액', path:… }]
//   data(선택): 그 경로를 읽을 값 → 없는 칸부터 miss: true
export function pathChips(path, data) {
  if (path === '' || path == null) return [];
  const segs = parsePath(String(path)); if (!segs) return null;
  const out = []; let p = '$', v = data, gone = data === undefined;
  for (const k of segs) {
    p = joinPath(p, k) ?? `${p}['${k}']`;
    if (!gone) { if (v != null && typeof v === 'object' && Object.hasOwn(v, k)) v = v[k]; else gone = true; }
    out.push({ word: keyWord(k), path: p, ...(gone && data !== undefined ? { miss: true } : {}) });
  }
  return out;
}

// 마지막 실행 값에서 미리 보기. samples = { 노드id 또는 '$': 그 출력 }
export const preview = (ref, samples = {}) => getPath(samples?.[ref.node], ref.path);
// 짧은 글 (툴팁·목록용). undefined = ''
export function short(v, n = 80) {
  if (v === undefined) return '';
  let s; try { s = typeof v === 'string' ? v : JSON.stringify(v); } catch { s = String(v); }
  return clip(String(s ?? ''), n);
}

// ---------- 값 목록 ('+' 메뉴) ----------
// 출력 예시(sample) → 칸 줄 [{ path, word, depth, value, hasKids, open }]. 배열 = 개수 + 1번째. isOpen(path) 인 줄만 펼침
export function fieldRows(node, sample, isOpen = () => false, { maxDepth = 4, maxKeys = 40, maxRows = 300 } = {}) {
  const out = [];
  const kids = (v, path) => {
    if (Array.isArray(v)) return [{ key: 'length', word: '개수', path: `${path}.length`, value: v.length }, ...(v.length ? [{ key: 0, path: `${path}[0]`, value: v[0] }] : [])];
    if (v && typeof v === 'object') return Object.keys(v).slice(0, maxKeys).map((k) => { const p = joinPath(path, k, node); return p && { key: k, path: p, value: v[k] }; }).filter(Boolean);
    return [];
  };
  const visit = (v, path, depth) => {
    for (const c of kids(v, path)) {
      if (out.length >= maxRows) return;
      const hasKids = depth + 1 < maxDepth && kids(c.value, c.path).length > 0, open = hasKids && isOpen(c.path);
      out.push({ path: c.path, word: c.word || keyWord(c.key), depth, value: c.value, hasKids, open });
      if (open) visit(c.value, c.path, depth + 1);
    }
  };
  visit(sample, '$', 0);
  return out;
}

// ---------- 편집 단위 (화면 편집기용) ----------
// 조각 ↔ 단위 배열 (글자 하나 = 1, 칩 하나 = 1). 커서 자리를 단위 수로 셈
export const toUnits = (segs) => segs.flatMap((g) => (g.kind === 'text' ? g.text.split('') : [g]));
export function unitsToSegs(units) {
  const out = [];
  for (const u of units) {
    if (typeof u === 'string') { const l = out.at(-1); if (l?.kind === 'text') l.text += u; else out.push({ kind: 'text', text: u }); }
    else out.push({ kind: 'ref', node: u.node, path: u.path, raw: u.raw, ...(u.bare ? { bare: true } : {}) });
  }
  return out;
}

// ---------- 끌어 놓기 ----------
// 받은 것 표의 줄: draggable + onDragStart={(e) => { e.dataTransfer.setData(DRAG_MIME, makeDragData({ node, path })); e.dataTransfer.effectAllowed = 'copy'; }}
export const DRAG_MIME = 'application/x-acora-value';
export const makeDragData = ({ node, path = '$' }) => JSON.stringify({ node, path });
export const hasDragData = (dt) => !!dt && Array.from(dt.types || []).includes(DRAG_MIME);
// dataTransfer(또는 makeDragData 글) → { node, path, raw } | null
export function readDragData(dt) {
  try {
    const s = typeof dt === 'string' ? dt : dt?.getData?.(DRAG_MIME);
    const v = JSON.parse(s || 'null'), raw = v && refRaw(v.node, v.path);
    return raw ? { node: v.node, path: v.path, raw } : null;
  } catch { return null; }
}

// ---------- 자체 점검 ----------
export async function selfCheck() {
  const { evalExpr } = await import('../../shared/flow.mjs');
  const payload = { amount: 1200, a: [{ b: 'x' }], 키: 'k', '고객 이름': '홍', customers: [{ name: '김' }, { name: '이' }] };
  const nodes = { n1: { text: 'hello', items: [{ v: 1 }] }, 'n-2': { 금액: 5 } };
  const samples = { $: payload, ...nodes }, ctx = { payload, nodes };
  const bad = [];
  // [글, expr, 참조 수]
  const cases = [
    ['{{$}}', 0, 1], ['{{ $ }}', 0, 1], ['{{$.amount}}', 0, 1], ['{{ $.amount }}', 0, 1], ['{{$.a[0].b}}', 0, 1],
    ["{{$['키']}}", 0, 1], ['{{$["고객 이름"]}}', 0, 1], ['{{$.a[0][b]}}', 0, 1], ['{{$.customers.length}}', 0, 1], ['{{$.키}}', 0, 1],
    ['{{n1}}', 0, 1], ['{{n1.text}}', 0, 1], ['{{ n1.text }}', 0, 1], ['{{n1.items[0].v}}', 0, 1], ['{{n-2.금액}}', 0, 1], ['{{n1.없는칸}}', 0, 1],
    ['결제 실패 {{$.customers.length}}건 / {{n1.text}}', 0, 2], ['아래 내용을 짧게 요약해줘:\n{{$}}\n끝', 0, 1], ['{{$}}{{n1.text}}', 0, 2],
    ['https://api.example.com/v1/x?q={{$.amount}}&r={{n1.text}}', 0, 2],
    ['{{foo bar}}', 0, 0], ['{{$x}}', 0, 0], ["{{n1['a']}}", 0, 0], ['{{{$.amount}}}', 0, 1], ['{{', 0, 0], ['}}', 0, 0], ['{{}}', 0, 0], ['참조 없음', 0, 0], ['', 0, 0],
    ['$.amount', 0, 0], ['$', 1, 1], ['$.amount', 1, 1], ['$.a[0].b', 1, 1], ["$['고객 이름']", 1, 1], ['$foo', 1, 0], ['$.amount {{n1.text}}', 1, 1], ['{{$.amount}}', 1, 1], ['10', 1, 0],
  ];
  for (const [s, expr, n] of cases) {
    const segs = parse(s, { expr: !!expr }), refs = segs.filter((g) => g.kind === 'ref');
    if (serialize(segs) !== s) bad.push(`왕복 다름: ${JSON.stringify(s)} → ${JSON.stringify(serialize(segs))}`);
    if (refs.length !== n) bad.push(`참조 수 ${refs.length}≠${n}: ${JSON.stringify(s)}`);
    if (serialize(unitsToSegs(toUnits(segs))) !== s) bad.push(`단위 왕복 다름: ${JSON.stringify(s)}`);
    for (const r of refs) { // 미리 보기 = 엔진 값
      const eng = evalExpr(r.bare ? r.raw : r.raw, ctx), mine = preview(r, samples);
      if (JSON.stringify(eng) !== JSON.stringify(mine)) bad.push(`미리 보기 ≠ 엔진: ${r.raw} (${JSON.stringify(mine)} vs ${JSON.stringify(eng)})`);
    }
    if (expr && n === 1 && refs[0]?.bare && JSON.stringify(evalExpr(s, ctx)) !== JSON.stringify(preview(refs[0], samples))) bad.push(`bare 값 다름: ${s}`);
  }
  // bare + 글 → {{ }} 로 감쌈, 값 같음
  const mixed = serialize([...parse('$.amount', { expr: true }), { kind: 'text', text: '원' }]);
  if (mixed !== '{{$.amount}}원' || evalExpr(mixed, ctx) !== '1200원') bad.push(`bare 섞기: ${mixed}`);
  // 새 참조 원문
  const rr = [['$', '$', '{{$}}'], ['$', "$['고객 이름']", "{{$['고객 이름']}}"], ['n1', '$.text', '{{n1.text}}'], ['n1', '$', '{{n1}}'], ['n1', '$.items[0].v', '{{n1.items[0].v}}'],
    ['n1', "$['a b']", null], ['n 1', '$.x', null], ['n1', 'x', null], ['$', '$x', null]];
  for (const [nd, p, want] of rr) if (refRaw(nd, p) !== want) bad.push(`refRaw(${nd}, ${p}) = ${refRaw(nd, p)}`);
  // 끌어 놓기 왕복
  const d = readDragData(makeDragData({ node: 'n1', path: '$.text' }));
  if (!d || d.raw !== '{{n1.text}}') bad.push('끌기 왕복 실패');
  if (readDragData(makeDragData({ node: 'n1', path: "$['a b']" })) !== null || readDragData('깨진') !== null) bad.push('끌기 거부 실패');
  // 값 목록: 모든 줄이 참조 가능 + 미리 보기 = 그 값
  for (const [nd, smp] of [['$', payload], ['n1', nodes.n1], ['n-2', nodes['n-2']]]) {
    for (const r of fieldRows(nd, smp, () => true)) {
      const raw = refRaw(nd, r.path);
      if (!raw) { bad.push(`목록 줄 참조 불가: ${nd} ${r.path}`); continue; }
      const seg = parse(raw)[0];
      if (JSON.stringify(preview(seg, samples)) !== JSON.stringify(r.value)) bad.push(`목록 값 다름: ${raw}`);
    }
  }
  // 경로 칩
  const pc = pathChips('$.customers[0].name', payload);
  if (!pc || pc.map((c) => c.word).join('/') !== '고객/1번째/이름' || pc.some((c) => c.miss) || pc[2].path !== '$.customers[0].name') bad.push(`pathChips: ${JSON.stringify(pc)}`);
  const pm = pathChips('$.없는칸.x', payload);
  if (!pm || !pm[0].miss || !pm[1].miss) bad.push(`pathChips 없는 칸: ${JSON.stringify(pm)}`);
  if (pathChips('', payload).length !== 0 || pathChips('x.y') !== null || pathChips("$['고객 이름']", payload)?.[0]?.path !== "$['고객 이름']") bad.push('pathChips 빈/문법 밖/따옴표');
  // 이름표 (눈으로 확인)
  const src = { $: { label: '가져오기', type: 'fetch' }, n1: { type: 'agent' } };
  for (const s of ['{{$}}', '{{$.amount}}', '{{$.customers.length}}', '{{$.a[0].b}}', '{{n1.text}}', '{{n-2.금액}}']) console.log(`${s.padEnd(24)} → ${refLabel(parse(s)[0], { sources: src })}`);
  console.log(bad.length ? `점검 실패 ${bad.length}건:\n- ${bad.join('\n- ')}` : `점검 통과: 문법 ${cases.length}개 왕복·엔진 값 일치, refRaw ${rr.length}개, 끌기·목록 확인`);
  return bad;
}
