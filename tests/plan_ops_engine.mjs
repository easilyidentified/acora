// workflow 편집 동작·목록 줄 시험 (11-29 Track I, src/slots/planOps.js · planRows.js). 서버·화면 없음
// O1 화살표 사이 끼우기(다시 잇기·뒤 노드 밂) · O2 병렬 하나 더(같은 앞·뒤) · O3 잇기·끊기 · O4 지우기 = 앞→뒤 이어 줌(갈래 출구 포함, 지운 노드가 출구 여럿이면 안 이음) · O5 이어서 새 단계
// O9 키 큰 노드와 안 겹치는 자리
// O6 되돌리기 기록 (묶음·다시·새 동작이면 다시 기록 지움) · O7 글자 입력만 묶음 · O8 꺾는 점
// L1 4갈래 병렬 = 하나씩 · L2 갈래 맞음·아님 · L3 다시 만나면 같은 줄 · L4 반복 ↩ · L5 안 이은 노드 맨 아래 · L6 지도 누름 = 그 노드가 보이게 고름
// L7 세로 지도 자리 = 목록 줄 순서 (반복 포함 · 병렬·갈래 옆으로 · 안 이은 노드 맨 아래)
import * as ops from '../src/slots/planOps.js';
import { listRows, choiceFor, optKey, mapRows } from '../src/slots/planRows.js';

const r = {};
const log = (k, ok, extra = '') => { r[k] = !!ok; console.log(`${ok ? 'PASS' : 'FAIL'} ${k}${extra ? ' — ' + extra : ''}`); };
const N = (id, kind = 'step', x = 0, y = 0) => ({ id, type: kind === 'start' ? 'start' : 'plan', position: { x, y }, data: { node: { id, kind, items: kind === 'start' ? [] : [{ type: 'query', text: id }] } } });
const D = (nodes, links) => ({ nodes, edges: links.map(([a, p, b]) => ops.mkEdge(a, p, b)) });
const ek = (d) => d.edges.map((e) => `${e.source}.${e.sourceHandle}>${e.target}`).sort().join(' ');
const g = (d) => ({ nodes: d.nodes.map((n) => n.data.node), edges: d.edges.map((e) => ({ from: [e.source, e.sourceHandle || 'out'], to: [e.target, 'in'] })) });
const added = (a, b) => b.nodes.find((n) => !a.nodes.some((m) => m.id === n.id));

// O1
const d1 = D([N('s', 'start', 0, 0), N('a', 'step', 120, 0), N('b', 'step', 450, 0), N('c', 'step', 780, 0)], [['s', 'out', 'a'], ['a', 'out', 'b'], ['b', 'out', 'c']]);
const o1 = ops.insertOnEdge(d1, 'e-a.out-b', 'step'), x1 = added(d1, o1);
const o1b = ops.insertOnEdge(d1, 'e-a.out-b', 'branch'), x1b = added(d1, o1b);
log('O1 화살표 사이 끼우기', x1 && ek(o1) === `a.out>${x1.id} b.out>c s.out>a ${x1.id}.out>b`.split(' ').sort().join(' ') && x1.selected && x1.position.x > 120
  && o1.nodes.find((n) => n.id === 'b').position.x >= x1.position.x + 160 /* 노드 상자 160 (N2) */ && o1.nodes.find((n) => n.id === 'c').position.x > 780 && o1.nodes.find((n) => n.id === 'a').position.x === 120
  && ek(o1b).includes(`${x1b.id}.yes>b`) && x1b.data.node.kind === 'branch' && ops.insertOnEdge(d1, 'nope') === d1, ek(o1));

// O2
const d2 = D([N('s', 'start'), N('a'), N('b', 'step', 330, 0), N('c', 'step', 660, 0)], [['s', 'out', 'a'], ['a', 'out', 'b'], ['b', 'out', 'c']]);
const o2 = ops.addParallel(d2, 'b'), x2 = added(d2, o2), o2c = ops.addParallel(d2, 'b', { copy: true }), x2c = added(d2, o2c);
const o2t = ops.addParallel(o2, 'b'), x2t = added(o2, o2t);
log('O2 병렬 하나 더', ek(o2).includes(`a.out>${x2.id}`) && ek(o2).includes(`${x2.id}.out>c`) && x2.data.node.items[0].text === '' && x2c.data.node.items[0].text === 'b'
  && x2.position.x === 330 && x2.position.y > 0 && x2t.position.y > x2.position.y && ops.addParallel(d2, 's') === d2, ek(o2));

// O3
const o3 = ops.connect(d2, 'a', 'out', 'c');
log('O3 잇기·끊기', ek(o3).includes('a.out>c') && ops.connect(o3, 'a', 'out', 'c') === o3 && ops.connect(d2, 'a', 'out', 'a') === d2 && ops.connect(d2, 'a', 'out', 's') === d2
  && ek(ops.disconnect(o3, 'e-a.out-c')) === ek(d2) && ops.disconnect(d2, 'x') === d2);

// O4 지우기 = 이어 줌
const o4 = ops.remove(d2, ['b']);
const d4 = D([N('s', 'start'), N('a'), N('q', 'branch'), N('x'), N('y'), N('z')], [['s', 'out', 'a'], ['a', 'out', 'q'], ['q', 'yes', 'x'], ['q', 'no', 'y'], ['x', 'out', 'z']]);
const o4b = ops.remove(d4, ['q']); // 갈래를 지움 → 출구가 둘(맞음·아님)이라 잇지 않음 (이으면 병렬로 뜻이 바뀜)
const o4c = ops.remove(d4, ['x']); // 갈래 출구 뒤 노드를 지움 → q.yes>z
const o4d = ops.remove(d4, ['x', 'z']); // 여럿
const o4e = ops.remove(d4, [], ['e-q.no-y']);
log('O4 지우기 = 앞→뒤 이어 줌', ek(o4) === 'a.out>c s.out>a' && ek(o4b) === 's.out>a x.out>z' && ek(o4c) === 'a.out>q q.no>y q.yes>z s.out>a'
  && ek(o4d) === 'a.out>q q.no>y s.out>a' && !o4e.edges.some((e) => e.id === 'e-q.no-y') && o4e.nodes.length === 6 && ops.remove(d4, ['s']) === d4, [ek(o4), ek(o4b), ek(o4c), ek(o4d)].join(' | '));

// O5 이어서 (갈래 = 빈 출구)
const o5 = ops.addAfter(d4, 'y'), x5 = added(d4, o5), o5b = ops.addAfter(ops.remove(d4, [], ['e-q.no-y']), 'q'), x5b = o5b.nodes.find((n) => !d4.nodes.some((m) => m.id === n.id));
log('O5 이어서 새 단계', ek(o5).includes(`y.out>${x5.id}`) && x5.selected && ek(o5b).includes(`q.no>${x5b.id}`) && ops.update(d4, 'x', { name: '이름' }).nodes.find((n) => n.id === 'x').data.node.name === '이름');

// O6 되돌리기 기록
const h = ops.newHistory(), s0 = { v: 0 }, s1 = { v: 1 }, s2 = { v: 2 };
ops.record(h, s0, 'u:a', 1000); ops.record(h, s1, 'u:a', 1500); // 같은 칸 잠깐 사이 = 한 번
const one = h.past.length === 1;
ops.record(h, s1, null, 5000);
const u1 = ops.undo(h, s2), u2 = ops.undo(h, u1), u3 = ops.undo(h, u2), re = ops.redo(h, u2);
ops.record(h, s1, null, 9000); // 새 동작 → 다시 기록 지움
log('O6 되돌리기 기록', one && u1 === s1 && u2 === s0 && u3 === null && re === s1 && h.future.length === 0 && ops.redo(h, s2) === null);

// O7 글자 입력만 묶음: 같은 노드 글자(t:a) 사이에 깃발·종류 같은 다른 변경(key 없음)이 끼면 따로 기록 (11-29 리뷰 4)
const h7 = ops.newHistory(), t0 = { v: 0 }, t1 = { v: 1 }, t2 = { v: 2 }, t3 = { v: 3 };
ops.record(h7, t0, 't:a', 1000); ops.record(h7, t1, null, 1100); ops.record(h7, t2, 't:a', 1200); ops.record(h7, t3, 't:a', 1300);
log('O7 글자만 묶음 · 깃발은 따로', h7.past.length === 3 && h7.past[1] === t1 && ops.undo(h7, { v: 4 }) === t2);

// O8 꺾는 점 (bend): 바꾸면 새 그림 · 같으면 그대로 · 처음대로(undefined)
const d8 = D([N('s', 'start'), N('a'), N('b')], [['s', 'out', 'a'], ['a', 'out', 'b']]);
const o8 = ops.bend(d8, 'e-a.out-b', { dx: 10, dy: -5 });
log('O8 꺾는 점', o8 !== d8 && o8.edges.find((e) => e.id === 'e-a.out-b').data.bend.dx === 10 && ops.bend(o8, 'e-a.out-b', { dx: 10, dy: -5 }) === o8
  && ops.bend(o8, 'e-a.out-b', undefined).edges.find((e) => e.id === 'e-a.out-b').data.bend === undefined && ops.bend(d8, 'nope', { dx: 1, dy: 1 }) === d8);

// L1 4갈래 병렬: s → a → (b1|b2|b3|b4) → c → d
const P = D([N('s', 'start'), N('a'), N('b1'), N('b2'), N('b3'), N('b4'), N('c'), N('d')], [['s', 'out', 'a'], ['a', 'out', 'b1'], ['a', 'out', 'b2'], ['a', 'out', 'b3'], ['a', 'out', 'b4'],
  ['b1', 'out', 'c'], ['b2', 'out', 'c'], ['b3', 'out', 'c'], ['b4', 'out', 'c'], ['c', 'out', 'd']]);
const l1 = listRows(g(P)), l1b = listRows(g(P), { a: 'out>b3' });
const ids = (l) => l.rows.map((x) => (x.type === 'loop' ? `↩${x.to}` : x.off ? `!${x.id}` : x.id)).join(',');
log('L1 4갈래 병렬 = 하나씩', ids(l1) === 's,a,b1,c,d' && l1.rows[2].split?.opts.length === 4 && l1.rows[2].split.idx === 0 && ids(l1b) === 's,a,b3,c,d' && l1b.rows[2].split.idx === 2
  && l1.rows[2].via.edge === 'e-a.out-b1' && !l1.rows[3].split && l1.tail?.from === 'd', ids(l1b));

// L2 갈래: s → q (맞음 → x → z, 아님 → y)
const l2 = listRows(g(d4)), l2b = listRows(g(d4), { q: 'no>y' });
log('L2 갈래 맞음·아님', ids(l2) === 's,a,q,x,z' && l2.rows[3].via.port === 'yes' && l2.rows[3].split.opts.map(optKey).join() === 'yes>x,no>y' && ids(l2b) === 's,a,q,y' && l2b.rows[3].via.port === 'no' && l2b.tail.from === 'y', ids(l2b));

// L3 다시 만남: b 길 / b2 길이 c에서 만남 → c·d 줄은 같음
log('L3 다시 만나면 같은 줄', ids(listRows(g(P), { a: 'out>b4' })).endsWith(',c,d') && ids(listRows(g(P), { a: 'out>b2' })).endsWith(',c,d'));

// L4 반복: d → a (되돌아감) → 길 끝 '↩ a'
const L = { ...P, edges: [...P.edges, ops.mkEdge('d', 'out', 'a')] };
const l4 = listRows(g(L));
log('L4 반복 ↩', ids(l4) === 's,a,b1,c,d,↩a' && l4.rows.at(-1).via.edge === 'e-d.out-a' && !l4.tail, ids(l4));

// L5 안 이은 노드 = 맨 아래 (표시)
const U = { nodes: [...P.nodes, N('u1'), N('u2')], edges: [...P.edges, ops.mkEdge('u1', 'out', 'u2')] };
const l5 = listRows(g(U));
log('L5 안 이은 노드 맨 아래', ids(l5) === 's,a,b1,c,d,!u1,!u2' && !l5.path.has('u1'), ids(l5));

// L6 그 노드가 보이게 고름
const c6 = choiceFor(g(P), 'b4'), c6b = choiceFor(g(d4), 'y'), c6c = choiceFor(g(U), 'u2', { a: 'out>b2' });
log('L6 그 노드가 보이게 고름', ids(listRows(g(P), c6)) === 's,a,b4,c,d' && ids(listRows(g(d4), c6b)) === 's,a,q,y' && c6c.a === 'out>b2');

// L7 세로 지도 자리: s → a → q 갈래 (맞음 → d, 아님 → c → q 되돌아감). 목록에 보이는 길(어느 쪽을 골라도)의 줄 순서 = 지도 위→아래 순서
const W7 = D([N('s', 'start'), N('a'), N('q', 'branch'), N('c'), N('d')], [['s', 'out', 'a'], ['a', 'out', 'q'], ['q', 'no', 'c'], ['c', 'out', 'q'], ['q', 'yes', 'd']]);
const m7 = mapRows(g(W7)), row7 = (id) => m7.get(id).row;
const down7 = (l) => { const ns = l.rows.filter((x) => x.type === 'node').map((x) => row7(x.id)); return ns.every((v, i) => !i || v > ns[i - 1]); };
const mP = mapRows(g(P)), mU = mapRows(g(U));
log('L7 세로 지도 = 목록 줄 순서', ['s', 'a', 'q', 'd'].map(row7).join() === '0,1,2,3' && row7('c') === 3 && m7.get('d').col === 0 && m7.get('c').col === 1 && m7.get('c').n === 2
  && down7(listRows(g(W7))) && down7(listRows(g(W7), { q: 'no>c' })) && ['b1', 'b2', 'b3', 'b4'].every((id, i) => mP.get(id).row === 2 && mP.get(id).col === i && mP.get(id).n === 4)
  && mU.get('u1').row === mU.get('d').row + 1 && mU.get('u2').row === mU.get('u1').row + 1, JSON.stringify([...m7]));

// O9 키 큰 노드(글이 긺) 밑으로 새 노드가 들어가지 않음: 자리 찾기는 실제 크기(measured) 상자로
const tall = { ...N('t', 'step', 0, 0), measured: { width: 260, height: 400 } };
const d9 = D([N('s', 'start', -450, 150), N('x', 'step', -330, 150), tall], [['s', 'out', 'x']]);
const o9 = ops.addAfter(d9, 'x'), x9 = added(d9, o9);
const o9b = ops.addAfter(D([N('s', 'start', -450, 0), N('x', 'step', -330, 0)], [['s', 'out', 'x']]), 'x'), x9b = o9b.nodes.at(-1);
log('O9 키 큰 노드와 안 겹침 (그 밑으로) · 빈 자리면 오른쪽 그대로', x9 && x9.position.x === -120 && x9.position.y >= 400 && x9b.position.x === -120 && x9b.position.y === 0 /* -330 + 상자 140 (U2) + 띄움 70 */, JSON.stringify(x9?.position));

// O10 (N2) 시작점 여럿: 메뉴 '시작점' = 새 시작점 (type start · 항목 없음) · 시작점은 하나 남을 때까지만 지움
const d10 = ops.addNode(D([N('s', 'start', 0, 0), N('a', 'step', 230, 0)], [['s', 'out', 'a']]), 'start', { x: 0, y: 200 }), s10 = added({ nodes: [N('s'), N('a')] }, d10);
const o10 = ops.remove(d10, ['s']), o10b = ops.remove(d10, ['s', s10.id]);
log('O10 시작점 더하기·하나 남을 때까지 지우기', s10.type === 'start' && s10.data.node.kind === 'start' && s10.data.node.items.length === 0 && s10.selected
  && o10.nodes.map((n) => n.id).join() === `a,${s10.id}` && o10b.nodes.filter(ops.isStartNode).length === 1 && ops.dup(d10, ['s']).nodes.at(-1).type === 'start', JSON.stringify(o10b.nodes.map((n) => n.id)));
// A8 고정: 하나만 (다른 것 고정 = 앞 것 풂) · 다시 = 풂 · 복제·병렬 복제는 고정을 안 가져감
const d11 = D([N('s', 'start'), N('a', 'step', 230, 0), N('b', 'step', 460, 0)], [['s', 'out', 'a'], ['a', 'out', 'b']]);
const o11 = ops.pin(d11, 'a'), o11b = ops.pin(o11, 'b'), o11c = ops.pin(o11b, 'b'), pins = (d) => d.nodes.filter((n) => n.data.node.pinned).map((n) => n.id).join();
log('O11 고정 하나·풀기·복제는 안 가져감', pins(o11) === 'a' && pins(o11b) === 'b' && pins(o11c) === '' && ops.pin(d11, 'zz') === d11
  && pins(ops.dup(o11, ['a'])) === 'a' && pins(ops.addParallel(o11, 'a', { copy: true })) === 'a', `${pins(o11)} ${pins(o11b)} ${pins(o11c)}`);

const n = Object.values(r).filter(Boolean).length, all = Object.keys(r).length;
console.log(`\n${n}/${all} 통과`);
process.exit(n === all ? 0 : 1);
