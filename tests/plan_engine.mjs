// workflow 규격 시험 (11-28 C1, shared/plan.mjs · planOrder · workspace 실행 순서 함수). 서버·화면 없음
// G1 옛 workflow → 시작점 붙임 · G2 시작점 규칙 · G3 갈래 출구 여러 화살표 그대로 · G4 말없이 안 바꿈(닿지 않음·잘못된 화살표 = 오류, 같은 화살표만 하나로)
// G5 공식 꾸러미 8개 통과 · G6 첫 묶음(시작점 병렬·옛 계획) · G7 번호·지도에 시작점 · G8 언제 형식 · G9 화살표 꺾임 보존 · G10 배치 · G12 도구 입력 스키마 ↔ 검사 같은 판정 · G24 다음 시각 (12-07)
// G16 답변 형식 칸 answer (12-02 T7) · G17 '다시 돌 차례' run.again (12-02 T6) · G18 옛 첨부 경로 (v5 S6)
// G19 실제 계획 b1·b2 함께 · G20 지름길 · G21 옛 태그 별칭 (v6 U7f·U8)
import { checkPlan, cleanPlan, cleanWhen, whenText, layoutPlan, START_GAP, PLAN_SCHEMA, WHEN_SCHEMA } from '../shared/plan.mjs';
import { planOrder, planStart, planBack, inParallel, CONV_DIR } from '../shared/planOrder.mjs';
import { checkPack } from '../shared/wfpack.mjs';
import { planFirst, planMap, planPick, planNexts, planAdvance, LOOP_MAX, loopError, partsToAI, stepText, groupText, judgeText, attPath } from '../server/agents/workspace.mjs';
import { ANSWER, answerOf } from '../shared/terms.mjs';
import { checkAuto, nextAfter, whenOf, startsOf } from '../server/automations.mjs';

const r = {};
const log = (k, ok, extra = '') => { r[k] = !!ok; console.log(`${ok ? 'PASS' : 'FAIL'} ${k}${extra ? ' — ' + extra : ''}`); };
const st = (id, extra = {}) => ({ id, kind: 'step', items: [{ type: 'query', text: id }], ...extra });
const br = (id) => ({ id, kind: 'branch', items: [{ type: 'query', text: id }] });
const E = (a, o, b) => ({ from: [a, o], to: [b, 'in'] });

// G1
const g1 = checkPlan({ nodes: [st('a', { pos: { x: 300, y: 50 } }), st('b', { pos: { x: 600, y: 50 } })], edges: [E('a', 'out', 'b')] }).plan;
const g1b = checkPlan({ nodes: [st('start'), st('x')], edges: [E('x', 'out', 'start')] }).plan; // id 'start'가 이미 있음
log('G1 옛 workflow → 시작점', g1?.nodes[0].kind === 'start' && g1.nodes[0].id === 'start' && g1.edges[0].from.join() === 'start,out' && g1.edges[0].to[0] === 'a' && g1.nodes[0].pos.x === 300 - START_GAP
  && g1b?.nodes[0].id === 'start1' && g1b.edges[0].to[0] === 'x', JSON.stringify(g1?.nodes[0]));

// G2
const two = checkPlan({ nodes: [{ id: 's', kind: 'start' }, { id: 't', kind: 'start' }, st('a')], edges: [E('s', 'out', 'a')] });
const into = checkPlan({ nodes: [{ id: 's', kind: 'start' }, st('a')], edges: [E('s', 'out', 'a'), E('a', 'out', 's')] });
const sport = checkPlan({ nodes: [{ id: 's', kind: 'start' }, st('a')], edges: [E('s', 'yes', 'a')] });
const ok2 = checkPlan({ nodes: [st('a'), { id: 's', kind: 'start', items: [{ type: 'query', text: '무시' }] }], edges: [E('s', 'out', 'a')] }).plan;
log('G2 시작점 여럿 허용 (N1)·들어옴 없음·출구 out', !two.error && /들어오는/.test(into.error) && /출구는 out/.test(sport.error) && ok2?.nodes.find((n) => n.id === 's').items.length === 0 && ok2.nodes.length === 2,
  [two.error, into.error, sport.error].join(' | '));

// G3: 11-28 버그 (f.yes→g,h,i 중 g만 남던 것)
const g3 = checkPlan({ nodes: [st('a'), br('f'), st('g'), st('h'), st('i'), st('j')], edges: [E('a', 'out', 'f'), E('f', 'yes', 'g'), E('f', 'yes', 'h'), E('f', 'yes', 'i'), E('f', 'no', 'j'), E('f', 'no', 'a')] }).plan;
log('G3 갈래 출구 여러 화살표 그대로', g3?.edges.filter((e) => e.from[0] === 'f' && e.from[1] === 'yes').map((e) => e.to[0]).join() === 'g,h,i' && planNexts(g3, g3.nodes.find((n) => n.id === 'f'), 'yes').join() === 'g,h,i'
  && planNexts(g3, g3.nodes.find((n) => n.id === 'f'), 'no').join() === 'j,a');

// G4
const lost = checkPlan({ nodes: [st('a'), st('b', { name: '정리' }), st('c')], edges: [E('a', 'out', 'c')] });
const dup = checkPlan({ nodes: [st('a'), st('b')], edges: [E('a', 'out', 'b'), E('a', 'out', 'b')] }).plan;
const badPort = checkPlan({ nodes: [st('a'), br('b'), st('c')], edges: [E('a', 'out', 'b'), E('b', 'out', 'c')] });
const noTo = checkPlan({ nodes: [st('a')], edges: [E('a', 'out', 'zz')] }), self = checkPlan({ nodes: [st('a')], edges: [E('a', 'out', 'a')] });
const badId = checkPlan({ nodes: [{ ...st('a b') }], edges: [] }), dupId = checkPlan({ nodes: [st('a'), st('a')], edges: [] }), badKind = checkPlan({ nodes: [{ ...st('a'), kind: 'loop' }], edges: [] });
const empty = checkPlan({ nodes: [{ id: 'a', kind: 'step', items: [] }], edges: [] });
log('G4 말없이 안 바꿈', /닿지 않는 노드: b\(정리\)/.test(lost.error) && dup?.edges.length === 2 && /출구는 yes·no/.test(badPort.error) && /도착 노드 "zz"/.test(noTo.error) && /자기 자신/.test(self.error)
  && /id/.test(badId.error) && /중복/.test(dupId.error) && /kind/.test(badKind.error) && /할 일 글/.test(empty.error) && cleanPlan({ nodes: [], edges: [] }) === null,
  [lost.error, badPort.error, noTo.error].join(' | '));

// G6 첫 묶음
const p6 = cleanPlan({ nodes: [{ id: 's', kind: 'start' }, st('a'), st('b'), br('q'), st('d')], edges: [E('s', 'out', 'a'), E('s', 'out', 'b'), E('s', 'out', 'q'), E('a', 'out', 'd'), E('b', 'out', 'd'), E('q', 'yes', 'd')] });
const f6 = planFirst(p6), legacy = planFirst({ nodes: [st('x'), st('y')], edges: [E('y', 'out', 'x')] });
const one = planFirst(cleanPlan({ nodes: [st('a'), st('b')], edges: [E('a', 'out', 'b')] }));
log('G6 첫 묶음 = 시작점 다음 전부', f6.at === 'a' && f6.group?.join() === 'a,b' && f6.queue?.join() === 'q' && legacy.at === 'y' && !legacy.group && one.at === 'a' && !one.group && !one.queue, JSON.stringify(f6));

// G7 번호·지도
const o7 = planOrder(p6), t7 = planMap(p6), q7 = partsToAI([{ type: 'workflow', title: 't', plan: { ...p6, edges: p6.edges.map((e, i) => (i ? e : { ...e, bend: { dx: 1, dy: 2 } })) } }]);
log('G7 시작점은 번호 없음 · 지도 맨 앞', o7.order[0].id === 's' && o7.num.s === undefined && o7.num.a === 1 && o7.num.b === 1 && o7.num.d === 2 && o7.N === 2 && planStart(p6).id === 's'
  && t7.indexOf('<start id="s" next="a,b,q"/>') > 0 && t7.indexOf('<start') < t7.indexOf('<step') && !/<step id="s"/.test(t7) && t7.includes('<plan steps="2">') && !q7.includes('bend') && q7.includes('"kind":"start"'), t7.split('\n').find((l) => l.startsWith('<start')));

// G8 언제 (12-07: {rules:[…]} 규칙 여러 개 · 옛 모양 하나 → rules 1개 · 몇 분 m)
const w = [cleanWhen(null), cleanWhen({ every: 'day', at: '08:00' }), cleanWhen({ every: 'week', days: [3, 1, 1], at: '09:30' }), cleanWhen({ every: 'hours', n: 3 }), cleanWhen({ every: 'day', at: '8:00' }), cleanWhen({ every: 'week', days: [0], at: '09:00' }), cleanWhen({ every: 'hours', n: 25 }),
  cleanWhen({ every: 'hours', n: 3, m: 60 }), cleanWhen({ every: 'hours', n: 3, m: -1 }), cleanWhen({ rules: [] }), cleanWhen({ rules: [{ every: 'day', at: '08:00' }, { every: 'day', at: '8:00' }] })];
const w2 = cleanWhen({ rules: [{ every: 'day', at: '08:00' }, { every: 'day', at: '19:00' }] }), w3 = cleanWhen({ rules: [{ every: 'hours', n: 3, m: 15 }] });
const p8 = checkPlan({ nodes: [{ id: 's', kind: 'start', when: { every: 'day', at: '08:00' } }, st('a')], edges: [E('s', 'out', 'a')] }).plan, bad8 = checkPlan({ nodes: [{ id: 's', kind: 'start', when: { every: 'month' } }, st('a')], edges: [E('s', 'out', 'a')] });
log('G8 언제 형식', w[0] === null && w[1].rules.length === 1 && w[1].rules[0].at === '08:00' && w[2].rules[0].days.join() === '1,3' && w[3].rules[0].every === 'interval' && w[3].rules[0].minutes === 180 && w[3].rules[0].m === 0 && w.slice(4).every((x) => x === undefined)
  && whenText(w[2]) === '매주 월·수 9:30' && whenText(w[3]) === '3시간마다' && whenText({ every: 'hours', n: 3 }) === '3시간마다' && w2.rules.length === 2 && whenText(w2) === '매일 8:00, 19:00' && w3.rules[0].m === 15 && whenText(w3) === '3시간마다 :15'
  && whenText({ rules: [{ every: 'interval', minutes: 30 }, { every: 'week', days: [1, 2, 3, 4, 5], at: '08:00' }, { every: 'date', dates: ['2026-12-31', '2026-12-24'], at: '09:00' }] }) === '30분마다 · 평일 8:00 · 12월 24일·12월 31일 9:00'
  && cleanWhen({ every: 'date', dates: ['2026-13-01'], at: '09:00' }) === undefined && cleanWhen({ every: 'interval', minutes: 1441 }) === undefined
  && p8?.nodes[0].when.rules[0].every === 'day' && planMap(p8).includes('when="매일 8:00"') && /when 형식/.test(bad8.error), JSON.stringify(w));

// G9 꺾임
const p9 = cleanPlan({ nodes: [st('a'), st('b'), st('c')], edges: [{ ...E('a', 'out', 'b'), bend: { dx: 12.5, dy: -9000 } }, { ...E('b', 'out', 'c'), bend: { dx: 'x', dy: 1 } }] });
log('G9 화살표 꺾임 보존', p9.edges[1].bend?.dx === 12.5 && p9.edges[1].bend.dy === -5000 && !('bend' in p9.edges[2]) && !('bend' in p9.edges[0]), JSON.stringify(p9.edges));

// G10 배치
const L = layoutPlan(p6), at = Object.fromEntries(L.nodes.map((n) => [n.id, n.pos]));
log('G10 배치: 시작점 왼쪽, 다음 열은 좁게', at.s.x === 0 && at.a.x === START_GAP && at.b.x === START_GAP && at.d.x > at.a.x && at.a.y !== at.b.y, JSON.stringify(at));

// G11 planPick: 갈래 뒤 병렬 묶음 → 합류는 묶음 뒤
const run = { done: [{ nodeId: 'a' }, { nodeId: 'f', choice: 'yes' }], queue: planNexts(g3, g3.nodes.find((n) => n.id === 'f'), 'yes') };
log('G11 갈래 뒤 병렬 묶음', planPick(g3, run).join() === 'g,h,i');

// G12 (11-29 G) 도구 입력 스키마(PLAN_SCHEMA·WHEN_SCHEMA)와 검사(checkPlan·cleanWhen)가 주요 경우에 같은 판정 (한 원본에서 만듦 → 어긋나면 여기서 잡힘)
const Ajv = (await import('ajv/dist/2020.js')).default, ajv = new Ajv({ strict: false });
const vW = ajv.compile(WHEN_SCHEMA), vP = ajv.compile(PLAN_SCHEMA);
const R = (...rules) => ({ rules });
const whens = [[R({ every: 'day', at: '08:00' }), true], [R({ every: 'week', days: [1, 7], at: '23:59' }), true], [R({ every: 'interval', minutes: 1440 }), true], [R({ every: 'interval', minutes: 180, m: 59 }), true], [R({ every: 'interval', minutes: 30 }), true], [R({ every: 'date', dates: ['2026-12-24'], at: '09:00' }), true], [R({ every: 'date', dates: ['12-24'], at: '09:00' }), false], [R({ every: 'date', dates: [], at: '09:00' }), false], [R({ every: 'day', at: '08:00' }, { every: 'day', at: '19:00' }), true],
  [R({ every: 'day', at: '25:00' }), false], [R({ every: 'day', at: '8:00' }), false], [R({ every: 'week', days: [0], at: '09:00' }), false], [R({ every: 'week', days: [], at: '09:00' }), false],
  [R({ every: 'interval', minutes: 0 }), false], [R({ every: 'interval', minutes: 1.5 }), false], [R({ every: 'interval', minutes: 180, m: 60 }), false], [R({ every: 'interval', minutes: 180, m: 1.5 }), false], [R(), false], [R({ every: 'day', at: '08:00' }, { every: 'day', at: '8:00' }), false],
  [R({ mode: 'daily', at: '08:00' }), false], [{ kind: 'daily', time: '08:00' }, false], ['{"rules":[{"every":"day","at":"08:00"}]}', false]];
const wBad = whens.filter(([w, ok]) => vW(w) !== ok || (cleanWhen(w) !== undefined) !== ok).map(([w]) => JSON.stringify(w));
const S0 = { id: 's', kind: 'start' }, A = st('a'), plans = [
  [{ nodes: [S0, A], edges: [E('s', 'out', 'a')] }, true],
  [{ nodes: [S0, A, br('b'), st('c')], edges: [E('s', 'out', 'a'), E('a', 'out', 'b'), E('b', 'yes', 'c'), E('b', 'no', 'a')] }, true],
  [{ nodes: [{ ...S0, when: R({ every: 'day', at: '08:00' }) }, A], edges: [E('s', 'out', 'a')] }, true],
  [{ nodes: [{ ...S0, when: R({ every: 'day', at: '99:00' }) }, A], edges: [E('s', 'out', 'a')] }, false],
  [{ nodes: [S0, { ...A, kind: 'task' }], edges: [E('s', 'out', 'a')] }, false],
  [{ nodes: [S0, { ...A, id: 'a b' }], edges: [E('s', 'out', 'a b')] }, false],
  [{ nodes: [S0, A], edges: [E('s', 'side', 'a')] }, false],
  [{ nodes: [S0, A, br('b')], edges: [E('s', 'out', 'a'), E('a', 'out', 'b'), E('b', 'out', 'a')] }, false], // 갈래 출구 out: 스키마는 낱개로 못 봄 → 검사만 (아래 제외)
  [{ nodes: [S0, { ...A, items: Array.from({ length: 21 }, () => ({ type: 'query', text: 'x' })) }], edges: [E('s', 'out', 'a')] }, true], // 항목 개수·글 길이 상한 없음 (12-14)
  [{ nodes: [S0, { ...A, items: [{ type: 'query', text: 'x'.repeat(4001) }] }], edges: [E('s', 'out', 'a')] }, true],
  [{ name: 'x', flow: [] }, false],
  [{ nodes: [S0, { ...A, answer: 'short' }], edges: [E('s', 'out', 'a')] }, true],
  [{ nodes: [S0, { ...A, answer: 'long' }], edges: [E('s', 'out', 'a')] }, false],
  [{ nodes: [S0, A, { ...br('b'), answer: 'none' }], edges: [E('s', 'out', 'a'), E('a', 'out', 'b')] }, false], // 갈래 answer: 스키마는 kind별로 못 봄 → 검사만
];
const schemaOnlyMiss = new Set([7, 13]); // 노드 kind에 따른 출구·닿음·시작점 하나는 검사(checkPlan)만 봄
const pBad = plans.filter(([p, ok], i) => (!!checkPlan(p).plan) !== ok || (!schemaOnlyMiss.has(i) && vP(p) !== ok)).map(([p]) => JSON.stringify(p).slice(0, 60));
log('G12 스키마 ↔ 검사 같은 판정', !wBad.length && !pBad.length, [...wBad, ...pBad].join(' | '));
// G12b 개수·글 길이 상한 없음 (12-14 주인): 노드 45 · 화살표 171 · 항목 25 · 글 5000자 · 메모 45개·5000자 = 그대로 (자르지도 막지도 않음)
const many = Array.from({ length: 45 }, (_, i) => st('n' + i, { items: Array.from({ length: 25 }, (_, j) => ({ type: 'query', text: (i + j ? 'y' : 'z').repeat(5000) })) }));
const manyE = [E('s', 'out', 'n0'), ...many.slice(1).map((n, i) => E('n' + i, 'out', n.id)), ...many.flatMap((n, k) => [2, 3, 4].filter((d) => k + d < 45).map((d) => E(n.id, 'out', 'n' + (k + d))))];
const memos = Array.from({ length: 45 }, (_, i) => ({ id: 'm' + i, text: 'm'.repeat(5000), pos: { x: i, y: 0 } }));
const g12b = checkPlan({ nodes: [S0, ...many], edges: manyE, memos });
log('G12b 노드·화살표·항목·메모 개수 · 글 길이 상한 없음', !!g12b.plan && g12b.plan.nodes.length === 46 && g12b.plan.edges.length === new Set(manyE.map((e) => e.from.join('.') + '>' + e.to[0])).size && g12b.plan.edges.length > 120
  && g12b.plan.nodes[1].items.length === 25 && g12b.plan.nodes[1].items[0].text.length === 5000 && g12b.plan.memos.length === 45 && g12b.plan.memos[44].text.length === 5000 && vP({ nodes: [S0, ...many], edges: manyE }),
  g12b.error || JSON.stringify({ n: g12b.plan?.nodes.length, e: g12b.plan?.edges.length, m: g12b.plan?.memos?.length }));

// G13 자동 배치: 글 길이와 상관없이 200 간격 (캔버스 노드 = 같은 크기의 아이콘 노드, N2)
const long = 'x'.repeat(400);
const p13 = { nodes: [{ id: 'a', kind: 'step', items: [{ type: 'query', text: '앞' }] }, { id: 'b1', kind: 'step', items: [{ type: 'query', text: long }, { type: 'query', text: long }] }, { id: 'b2', kind: 'step', items: [{ type: 'query', text: '짧음' }] }, { id: 'b3', kind: 'step', items: [{ type: 'query', text: '짧음' }] }],
  edges: [{ from: ['a', 'out'], to: ['b1', 'in'] }, { from: ['a', 'out'], to: ['b2', 'in'] }, { from: ['a', 'out'], to: ['b3', 'in'] }] };
const L13 = Object.fromEntries(layoutPlan(p13).nodes.map((n) => [n.id, n.pos]));
log('G13 자동 배치 = 같은 간격', L13.b2.y - L13.b1.y === 200 && L13.b3.y - L13.b2.y === 200, JSON.stringify(L13));

// G14 갈래 반복: 시작 → a → q(갈래) · 아님 → r → q (다시 판단) · 맞음 → d. '아님' 뒤 다시 돈 q가 '맞음'이면 d로 감 (12-01: 끝난 노드라 못 가고 끝나던 문제)
const p14 = cleanPlan({ nodes: [{ id: 's', kind: 'start' }, st('a'), br('q'), st('r'), st('d')], edges: [E('s', 'out', 'a'), E('a', 'out', 'q'), E('q', 'no', 'r'), E('r', 'out', 'q'), E('q', 'yes', 'd')] });
const r14 = { done: [], ...planFirst(p14) }, seq14 = [r14.at];
const go14 = (choice) => { const at = r14.at, k = planAdvance(p14, r14, [{ id: at }], p14.nodes.find((n) => n.id === at).kind === 'branch' ? choice : null); r14.at = k[0] || null; seq14.push(r14.at); };
go14(); go14('no'); go14(); go14('yes'); go14();
const p14b = cleanPlan({ nodes: [{ id: 's', kind: 'start' }, st('a'), st('b'), br('q'), st('d')], edges: [E('s', 'out', 'a'), E('a', 'out', 'b'), E('b', 'out', 'q'), E('q', 'no', 'a'), E('q', 'yes', 'd')] });
const r14b = { done: [], ...planFirst(p14b) }, seq14b = [r14b.at];
for (const c of [null, null, 'no', null, null, 'yes', null]) { const at = r14b.at; const k = planAdvance(p14b, r14b, [{ id: at }], p14b.nodes.find((n) => n.id === at).kind === 'branch' ? c : null); r14b.at = k[0] || null; seq14b.push(r14b.at); }
log('G14 갈래 반복 = 다시 돈 뒤 맞음 길로', seq14.join() === 'a,q,r,q,d,' && seq14b.join() === 'a,b,q,a,b,q,d,', seq14.join() + ' | ' + seq14b.join());

// G15 반복 상한: 늘 '아님'이면 같은 노드로 LOOP_MAX번까지만 되돌아감 → 그다음은 null + run.error, 자리(at)·기록 그대로. run.loops를 지우면(재개) 다시 LOOP_MAX번
const r15 = { done: [], ...planFirst(p14) }; let turns15 = 0, k15 = [];
const loop15 = () => { while (k15 && turns15++ < 200) { const at = r15.at; k15 = planAdvance(p14, r15, [{ id: at }], at === 'q' ? 'no' : null); if (k15) r15.at = k15[0] || null; } };
loop15();
const stop15 = k15 === null && r15.error === loopError(LOOP_MAX) && r15.at === 'r' && r15.loops.q === LOOP_MAX && !r15.done.some((x) => x.nodeId === 'r') && r15.done.filter((x) => x.nodeId === 'q').length === 1 && turns15 === 2 * LOOP_MAX + 3;
const t15a = turns15; delete r15.loops; delete r15.error; k15 = []; loop15(); // 재개 = 멈춘 노드(r)부터 다시
log('G15 반복 상한 = LOOP_MAX번 뒤 멈춤 · 재개 뒤 다시 셈', stop15 && LOOP_MAX === 10 && k15 === null && r15.error === loopError(LOOP_MAX) && r15.at === 'r' && r15.loops.q === LOOP_MAX && turns15 - t15a === 2 * LOOP_MAX + 1 && !r14.loops?.d && r14.loops.q === 1,
  `${t15a}턴 · ${turns15 - t15a}턴 · ${JSON.stringify(r15.loops)} · ${r15.error}`);
// G15b 상한 = 인자 (설정 plan.loopMax): 3이면 3번 뒤 멈춤 + 오류 글에 3
const r15b = { done: [], ...planFirst(p14) }; let k15b = [], turns15b = 0;
while (k15b && turns15b++ < 200) { const at = r15b.at; k15b = planAdvance(p14, r15b, [{ id: at }], at === 'q' ? 'no' : null, Infinity, 3); if (k15b) r15b.at = k15b[0] || null; }
log('G15b 반복 상한 인자 3 = 3번 뒤 멈춤 · 오류 글에 3', k15b === null && r15b.loops.q === 3 && r15b.error === '반복이 3번을 넘어 멈췄어요' && turns15b === 2 * 3 + 3, `${turns15b}턴 · ${JSON.stringify(r15b.loops)} · ${r15b.error}`);

// G16 답변 형식 (12-02 T7 · 12-14 주인): 노드 칸 answer = 기본(칸 없음) · short(필요한 말만). 옛 none(생략) = 읽을 때 short · 단계 글(stepText)·지도에 지시 한 줄 (말 = shared/terms.mjs ANSWER)
//   병렬 묶음 안 노드 = 그냥 고정 (지시 줄 없음, inParallel) · 칸 없는 옛 계획 = 그대로 · 갈래 판단 글 그대로 · 보충 파일 지시 없음
const p16 = cleanPlan({ nodes: [{ id: 's', kind: 'start' }, st('a'), st('b', { answer: 'short' }), st('c', { answer: 'none' }), br('q'), st('d')], edges: [E('s', 'out', 'a'), E('a', 'out', 'b'), E('a', 'out', 'c'), E('b', 'out', 'q'), E('c', 'out', 'q'), E('q', 'yes', 'd')] });
const line16 = cleanPlan({ nodes: [{ id: 's', kind: 'start' }, st('a', { answer: 'short' }), st('b', { answer: 'none' }), st('d')], edges: [E('s', 'out', 'a'), E('a', 'out', 'b'), E('b', 'out', 'd')] });
const N16 = (id) => p16.nodes.find((n) => n.id === id), L16 = (id) => line16.nodes.find((n) => n.id === id), old16 = cleanPlan({ nodes: [{ id: 's', kind: 'start' }, st('a')], edges: [E('s', 'out', 'a')] });
const g16 = groupText(p16, [N16('b'), N16('c')]);
const sb = stepText(line16, L16('b')), sl = stepText(line16, L16('a')), sa = stepText(p16, N16('a'));
log('G16 답변 형식 칸 · 단계 글 지시 한 줄 · 옛 생략 = 짧게 · 병렬 묶음 = 그냥 · 기본 = 그대로', !('answer' in N16('a')) && N16('b').answer === 'short' && N16('c').answer === 'short' && L16('b').answer === 'short'
  && sa === '[계획 단계 1/3]\n- 할 일: a' && stepText(old16, old16.nodes[1]) === '[계획 단계 1/1]\n- 할 일: a'
  && sl === '[계획 단계 1/3]\n- 할 일: a\n- ' + ANSWER.short.line && sb.endsWith(`\n- ${ANSWER.short.line}`) && ANSWER.short.line.includes('필요한 말만') && !('none' in ANSWER) && answerOf({ answer: 'none' }) === ANSWER.short
  && ANSWER.short.name === '짧게 답변하기' && ANSWER[''].name === '그냥 답변하기' && inParallel(p16, 'b') && inParallel(p16, 'c') && !inParallel(p16, 'a') && !inParallel(p16, 'q')
  && !g16.includes('답변 형식:') && !stepText(p16, N16('b')).includes('답변 형식') && !judgeText(N16('q')).includes('답변 형식') && planMap(line16).includes(ANSWER.short.line)
  && !sl.includes('파일') && /answer는 step만/.test(checkPlan({ nodes: [{ id: 's', kind: 'start' }, st('a', { answer: 'long' })], edges: [E('s', 'out', 'a')] }).error || ''), `${sl} | ${sb}`);

// G17 '다시 돌 차례' (12-02 T6): 시작 → c → q(갈래) · 아님 → e(보충) → c (다시) · 맞음 → f. 아님 직후 e가 도는 동안 c·q는 아직 run.done에 있지만 run.again (진행 줄 '끝남' 아님)
//   e가 끝나 c로 돌아오면 again 없음 (c = 지금) · 판단 중인 갈래 너머는 셈하지 않음 (a → q 아님 → a 꼴에서 q를 판단하는 동안 a는 again 아님)
const p17 = cleanPlan({ nodes: [{ id: 's', kind: 'start' }, st('c'), br('q'), st('e'), st('f')], edges: [E('s', 'out', 'c'), E('c', 'out', 'q'), E('q', 'no', 'e'), E('e', 'out', 'c'), E('q', 'yes', 'f')] });
const r17 = { done: [], ...planFirst(p17) }, adv17 = (choice) => { const k = planAdvance(p17, r17, [{ id: r17.at }], choice); r17.at = k[0] || null; };
adv17(null); const atQ = { at: r17.at, again: r17.again };
adv17('no'); const atE = { at: r17.at, done: r17.done.map((x) => x.nodeId).join(), again: (r17.again || []).slice().sort().join() };
adv17(null); const backC = { at: r17.at, again: r17.again, done: r17.done.length };
const r17b = { done: [], ...planFirst(p14) }; planAdvance(p14, r17b, [{ id: 'a' }]); r17b.at = 'q';
log("G17 아님 → 보충 → 다시: 보충 도는 동안 앞 단계 = 다시 돌 차례 (끝남 아님)", atQ.at === 'q' && !atQ.again && atE.at === 'e' && atE.done === 'c,q' && atE.again === 'c,q' && backC.at === 'c' && !backC.again && backC.done === 0 && !r17b.again,
  JSON.stringify({ atQ, atE, backC }));

// G18 (v5 S6) 옛 첨부 경로 → 숨은 대화 폴더
log('G18 옛 첨부 경로', CONV_DIR === '.acora'
  && attPath('C:\\w\\attachments\\CONV-17-ab\\a.png') === 'C:\\w\\.acora\\CONV-17-ab\\attachments\\a.png' && attPath('/w/attachments/CONV-1/b.txt') === '/w/.acora/CONV-1/attachments/b.txt'
  && attPath('C:\\w\\자료\\a.png') === 'C:\\w\\자료\\a.png' && partsToAI([{ type: 'file', path: 'C:\\w\\attachments\\CONV-1\\a.txt', name: 'a.txt' }]).includes('path="C:\\w\\.acora\\CONV-1\\attachments\\a.txt"'));

// G19 (v6 U7f) 실제 계획 ('워크플로우 업무 설계 리서치 검증' 대화): 시작 → a → b1·b2 → c → d → f → g(갈래) 맞음 → h · 아님 → b1·b2
//   되돌아감 판정 하나(planBack)를 번호·실행 고르기가 같이 씀: a 뒤 [b1, b2]가 함께 골라지고 번호 2·2
const p19 = cleanPlan({ nodes: [{ id: 's', kind: 'start' }, st('a'), st('b1'), st('b2'), st('c'), st('d'), st('f'), br('g'), st('h')],
  edges: [E('s', 'out', 'a'), E('a', 'out', 'b1'), E('a', 'out', 'b2'), E('b1', 'out', 'c'), E('b2', 'out', 'c'), E('c', 'out', 'd'), E('d', 'out', 'f'), E('f', 'out', 'g'), E('g', 'yes', 'h'), E('g', 'no', 'b1'), E('g', 'no', 'b2')] });
const o19 = planOrder(p19), pick19 = planPick(p19, { done: [{ nodeId: 'a' }], queue: ['b1', 'b2'] });
log('G19 실제 계획: a 뒤 b1·b2 함께 · 번호 2·2 · 되돌아감 = g→b1·g→b2', pick19.join() === 'b1,b2' && o19.num.a === 1 && o19.num.b1 === 2 && o19.num.b2 === 2 && o19.num.h === 6 && o19.N === 6
  && [...planBack(p19)].sort().join() === 'g>b1,g>b2', `${pick19} ${JSON.stringify(o19.num)} ${[...planBack(p19)]}`);
// G20 지름길 모양 (시작→A→B→C, 시작→C): B→C는 되돌아감 아님 → C는 B를 기다림 · 번호 A1 B2 C3
const p20 = cleanPlan({ nodes: [{ id: 's', kind: 'start' }, st('A'), st('B'), st('C')], edges: [E('s', 'out', 'A'), E('A', 'out', 'B'), E('B', 'out', 'C'), E('s', 'out', 'C')] });
const pick20 = planPick(p20, { done: [], queue: ['A', 'C'] }), o20 = planOrder(p20);
log('G20 지름길: C가 B를 기다림 · 번호 1·2·3', pick20.join() === 'A' && !planBack(p20).size && o20.num.A === 1 && o20.num.B === 2 && o20.num.C === 3, `${pick20} ${JSON.stringify(o20.num)}`);
// G21 (v6 U8) 옛 태그 별칭: url → 자료 · ban → 규칙으로 읽음 (단계 글) · 꾸러미(옛 태그 그대로)도 검사 통과 + 새 태그로 바뀜
const p21 = cleanPlan({ nodes: [{ id: 's', kind: 'start' }, { id: 'a', kind: 'step', items: [{ type: 'query', text: 'a' }, { type: 'url', text: 'https://x.kr' }, { type: 'ban', text: '추측' }, { type: 'out', text: '표' }, { type: 'blank', label: '주제', text: 'AI' }] }], edges: [E('s', 'out', 'a')] });
const t21 = stepText(p21, p21.nodes[1]), raw21 = { id: 'kim.memo', version: '1.0.0', title: '메모', time: null, plan: { nodes: [{ id: 'a', kind: 'step', items: [{ type: 'url', text: 'https://x.kr' }, { type: 'ban', text: '추측' }, { type: 'blank', label: '회사(선택)', text: '' }] }], edges: [] } };
const old21 = raw21.plan.nodes.flatMap((n) => n.items.map((i) => i.type)), pk21 = checkPack(raw21), new21 = pk21.plan?.nodes.flatMap((n) => n.items) || [];
log('G21 옛 태그 별칭 (단계 글 · 꾸러미)', t21 === '[계획 단계 1/1]\n- 결과: 표\n- 주제: AI\n- 규칙: 추측\n- 자료: https://x.kr\n- 할 일: a'
  && old21.some((t) => t === 'url' || t === 'ban') && !pk21.error && new21.every((i) => ['query', 'ref', 'rule', 'out', 'blank'].includes(i.type)) && new21.filter((i) => i.type === 'blank').every((i) => typeof i.optional === 'boolean')
  && pk21.plan.nodes[0].items.map((i) => i.type).join() === 'ref,rule,blank' && pk21.plan.nodes[0].items[2].optional === true, `${t21.replace(/\n/g, '/')} | ${pk21.error || ''}`);
// G23 (v6 U7g) Automation 등록: 빈칸(필수)이 비면 한 줄 오류 (물을 사람 없음) · 빈칸(선택)은 비어도 됨
const auto23 = (opt) => checkAuto({ nodes: [{ id: 's', kind: 'start' }, { id: 'a', kind: 'step', items: [{ type: 'blank', label: '파일', text: '', ...(opt ? { optional: true } : {}) }, { type: 'query', text: '읽기' }] }], edges: [E('s', 'out', 'a')] }, { every: 'day', at: '08:00' });
const a23 = auto23(false), b23 = auto23(true);
log('G23 Automation 빈칸(필수) 빔 = 등록 막음', /^빈칸\(필수\)이 비어 있음: 파일\./.test(a23.error || '') && a23.field === 'plan' && !a23.error.includes('\n') && !b23.error && !!b23.plan, `${a23.error} | ${b23.error}`);

// G24 다음 시각 (12-07 n8n 방식): 규칙마다 따로 → 가장 이른 것 + 그 규칙 열쇠 · N시간 = m분 · 24 못 나누면 runs의 그 규칙 마지막 실행부터 (0시에 안 끊김)
const T = (d, h, m = 0, sec = 0) => new Date(2026, 11, d, h, m, sec), hm = (x) => x && `${x.at.getDate()} ${String(x.at.getHours()).padStart(2, '0')}:${String(x.at.getMinutes()).padStart(2, '0')}`; // 12-07 = 월
const d2 = R({ every: 'day', at: '08:00' }, { every: 'day', at: '19:00' }), h3 = R({ every: 'hours', n: 3, m: 15 }), h5 = R({ every: 'hours', n: 5 }), k5 = nextAfter(h5, T(7, 0)).rule, mix = R({ every: 'week', days: [3], at: '07:00' }, { every: 'day', at: '08:00' });
const n24 = [hm(nextAfter(d2, T(7, 7))), hm(nextAfter(d2, T(7, 9))), hm(nextAfter(d2, T(7, 20))), hm(nextAfter(h3, T(7, 0))), hm(nextAfter(h3, T(7, 0, 15))), hm(nextAfter(h3, T(7, 23))),
  hm(nextAfter(h5, T(7, 22, 0, 30), [{ at: T(7, 23).toISOString(), rule: 'x' }, { at: T(7, 22, 0, 12).toISOString(), rule: k5 }])), hm(nextAfter(h5, T(7, 22, 10), [])), hm(nextAfter(R({ every: 'hours', n: 5, m: 20 }), T(7, 22, 30))),
  hm(nextAfter(mix, T(7, 9))), hm(nextAfter(mix, T(8, 9))), hm(nextAfter({ every: 'day', at: '08:00' }, T(7, 7))),
  hm(nextAfter(h5, T(7, 22, 0, 30), [...Array.from({ length: 30 }, (_, i) => ({ at: T(7, 21, 30 - i).toISOString(), rule: 'x' })), { at: T(1, 22, 0, 12).toISOString(), rule: k5 }]))]; // 12-07 보관 7일: 6일 전 실행이 30줄 뒤에 있어도 거기서 셈 (145시간 뒤)
log('G24 다음 시각: 규칙 여러 개 · 몇 분 · 5시간 = 마지막 실행부터 · 기록 없음 = 다음 m분 · 매주+매일', n24.join() === '7 08:00,7 19:00,8 08:00,7 00:15,7 03:15,8 00:15,8 03:00,7 23:00,7 23:20,8 08:00,9 07:00,7 08:00,7 23:00'
  && nextAfter(d2, T(7, 9)).rule === JSON.stringify(d2.rules[1]) && nextAfter(mix, T(8, 9)).rule === JSON.stringify(mix.rules[0]) && nextAfter(null, T(7, 9)) === null, n24.join());

// G24b (점검 G5) 늦게 돌거나 놓친 칸 = 기록의 slot(채운 칸)부터 셈 (at = 실제로 돈 시각) → 다음 칸이 안 밀림
const late24 = hm(nextAfter(h5, T(7, 11, 3), [{ at: T(7, 11, 2).toISOString(), slot: T(7, 10).toISOString(), rule: k5 }])), miss24 = hm(nextAfter(h5, T(7, 16, 11), [{ at: T(7, 16, 10).toISOString(), slot: T(7, 15).toISOString(), rule: k5, status: 'missed' }]));
log('G24b 늦게·놓친 실행 뒤 5시간 칸 안 밀림', late24 === '7 15:00' && miss24 === '7 20:00', `${late24} ${miss24}`);

// G25 (v19 E) 노드의 모델·생각 깊이: 단계·갈래에 남음 (시작점은 버림) · 잘못된 값 = 오류 · 꾸러미에도 남음 (잘못된 값은 버림)
const m25 = checkPlan({ nodes: [{ id: 's', kind: 'start', model: 'sonnet' }, st('a', { model: 'gpt-5.5-mini', effort: 'low' }), { ...st('b'), kind: 'branch', model: 'claude-opus-4-6[1m]' }, st('c')], edges: [E('s', 'out', 'a'), E('a', 'out', 'b'), E('b', 'yes', 'c')] });
const n25 = (id) => m25.plan?.nodes.find((n) => n.id === id) || {};
const with25 = (model, effort) => checkPack({ ...raw21, plan: { ...raw21.plan, nodes: raw21.plan.nodes.map((n) => ({ ...n, model, effort })) } });
const pk25 = with25('gpt-5.5', 'high'), k25 = (pk25.plan?.nodes || []).filter((n) => n.kind !== 'start'), b25 = (with25('a b', 'huge').plan?.nodes || []).filter((n) => n.kind !== 'start');
log('G25 노드 model·effort: 저장·검사·꾸러미', !m25.error && n25('a').model === 'gpt-5.5-mini' && n25('a').effort === 'low' && n25('b').model === 'claude-opus-4-6[1m]' && !('model' in n25('s')) && !('model' in n25('c'))
  && !!checkPlan({ nodes: [st('a', { model: 'a b' })], edges: [] }).error && !!checkPlan({ nodes: [st('a', { effort: 'huge' })], edges: [] }).error
  && !pk25.error && k25.length > 0 && k25.every((n) => n.model === 'gpt-5.5' && n.effort === 'high') && b25.length > 0 && b25.every((n) => !('model' in n) && !('effort' in n)), JSON.stringify({ e: m25.error, pe: pk25.error, k25: k25.map((n) => [n.model, n.effort]) }));

// N1 (노드 v2 규격 v3, docs/specs/wf-node-v2-build.md)
// 시작점 둘: 번호·닿음·첫 묶음 (직접 = 모든 시작점의 출구, 같은 노드 한 번 · 예약 = 그 규칙의 시계만) · 시계 규칙 합침
const D8 = { every: 'day', at: '08:00' }, D19 = { every: 'day', at: '19:00' };
const p26 = checkPlan({ nodes: [{ id: 's1', kind: 'start', when: { rules: [D8] } }, { id: 's2', kind: 'start', when: { rules: [D19, D8] } }, st('a'), st('b'), st('c')], edges: [E('s1', 'out', 'a'), E('s2', 'out', 'b'), E('s2', 'out', 'a'), E('a', 'out', 'c'), E('b', 'out', 'c')] }).plan;
const o26 = p26 && planOrder(p26), f26 = p26 && planFirst(p26), f26b = p26 && planFirst(p26, Infinity, startsOf(p26, JSON.stringify(D19)));
const w26 = p26 && checkAuto(p26, { rules: [D8] }), w26b = p26 && checkAuto(p26); // 시작점 여럿 = when 하나 입력 거절 · plan 그대로는 통과
log('N1a 시작점 여럿: 번호·첫 묶음·예약 시작점·규칙 합침', !!p26 && w26.field === 'when' && /여럿/.test(w26.error) && !w26b.error && o26.num.a === 1 && o26.num.b === 1 && o26.num.c === 2 && o26.N === 2
  && [...(f26.group || [f26.at])].sort().join() === 'a,b' && f26b.at === 'b' && [...(f26b.group || [f26b.at])].sort().join() === 'a,b' && JSON.stringify(startsOf(p26, JSON.stringify(D8))) === '["s1","s2"]' && JSON.stringify(startsOf(p26, JSON.stringify(D19))) === '["s2"]' && planFirst(p26, Infinity, ['s1']).at === 'a' && !planFirst(p26, Infinity, ['s1']).group && startsOf(p26, null) === null
  && whenOf(p26).rules.length === 2 && !!nextAfter(whenOf(p26), new Date(2026, 0, 1, 9), []), JSON.stringify({ num: o26?.num, f26, f26b }));
// icon·빈칸 format 저장, 틀린 icon = 오류, 모르는 format = text(칸 없음) · 꾸러미도 같음
const p27 = checkPlan({ nodes: [st('a', { icon: 'search', items: [{ type: 'blank', label: '날', format: 'date', text: '' }, { type: 'blank', label: '글', format: 'weird', text: '' }, { type: 'query', text: 'x' }] })], edges: [] }).plan;
const k27 = checkPack({ ...raw21, plan: { ...raw21.plan, nodes: raw21.plan.nodes.map((n) => (n.kind === 'start' ? n : { ...n, icon: 'mail', items: [...n.items, { type: 'blank', label: '주소', format: 'link', text: '' }] })), memos: [{ id: 'm', text: '메모', pos: { x: 0, y: 0 } }] } });
const s27 = (k27.plan?.nodes || []).filter((n) => n.kind !== 'start');
log('N1b icon·빈칸 format (꾸러미 포함)', p27?.nodes[1].icon === 'search' && p27.nodes[1].items[0].format === 'date' && !('format' in p27.nodes[1].items[1]) && !!checkPlan({ nodes: [st('a', { icon: 'Bad Icon' })], edges: [] }).error
  && !k27.error && s27.length > 0 && s27.every((n) => n.icon === 'mail' && n.items.at(-1).format === 'link') && k27.plan.memos?.[0]?.text === '메모', JSON.stringify(p27?.nodes[1]));
// 메모: 정리(틀린 것 빼고 workflow는 그대로)·노드·지도·단계 글에 안 들어감
const p28 = checkPlan({ nodes: [st('a')], edges: [], memos: [{ id: 'm1', text: '배경 메모 ZZ', pos: { x: 5, y: 6 }, w: 10, h: 9999, color: 'pink' }, { id: 'm1', text: 'dup', pos: { x: 0, y: 0 } }, { id: 'm2', text: 'no pos' }, { id: 'm3', pos: { x: 1, y: 1 }, color: 'neon' }] }).plan;
const map28 = p28 && String(planMap(p28));
log('N1c 메모 정리·실행 글에 없음', !!p28 && p28.memos.length === 2 && p28.memos[0].w === 40 && p28.memos[0].h === 2000 && p28.memos[0].color === 'pink' && !('color' in p28.memos[1]) && p28.nodes.length === 2
  && !/ZZ/.test(map28) && !/ZZ/.test(stepText(p28, p28.nodes[1])) && planOrder(p28).N === 1, JSON.stringify(p28?.memos));
// 단계 글 순서 = 결과 → 입력 → 규칙 → 참고 → 요청 (같은 칸끼리 적은 순)
const n29 = checkPlan({ nodes: [{ id: 'a', kind: 'step', items: [{ type: 'query', text: 'Q1' }, { type: 'ref', text: 'R' }, { type: 'rule', text: 'L' }, { type: 'query', text: 'Q2' }, { type: 'blank', label: '입력', text: 'I' }, { type: 'out', text: 'O' }] }], edges: [] }).plan;
const t29 = n29 && stepText(n29, n29.nodes[1]).split('\n').slice(1).map((l) => l.split(': ')[1]).join('');
log('N1d 단계 글 순서', t29 === 'OILRQ1Q2', t29);
// N3 항목 정리 한 함수 (checkPlan·꾸러미): 규칙 라벨 · 보기(choice·multi, 없으면 text) · 단계 글 = 규칙(금지)
const it30 = [{ type: 'rule', label: '금지', text: '할인 10% 넘게' }, { type: 'ref', label: '무시', text: 'r' }, { type: 'blank', label: '할인', format: 'choice', options: ['0%', ' 5% ', '0%', ''], text: '' }, { type: 'blank', label: '빈보기', format: 'multi', text: '' }, { type: 'query', text: 'q' }];
const p30 = checkPlan({ nodes: [st('a', { items: it30 })], edges: [] }).plan, k30 = checkPack({ ...raw21, plan: { ...raw21.plan, nodes: raw21.plan.nodes.map((n) => (n.kind === 'start' ? n : { ...n, items: it30 })) } });
const i30 = p30?.nodes[1].items, ki30 = (k30.plan?.nodes || []).find((n) => n.kind !== 'start')?.items;
log('N3a 규칙 라벨·보기 (꾸러미 같음)', i30?.[0].label === '금지' && !('label' in i30[1]) && JSON.stringify(i30[2].options) === '["0%","5%"]' && i30[2].format === 'choice' && !('format' in i30[3]) && !('options' in i30[3])
  && JSON.stringify(ki30) === JSON.stringify(i30) && stepText(p30, p30.nodes[1]).includes('- 규칙(금지): 할인 10% 넘게'), JSON.stringify(i30));
// A8 고정(pin): true만 남김 (시작점·단계·메모), 다른 값은 뺌 · AI 단계 글에 안 들어감
const p31 = checkPlan({ nodes: [{ id: 's', kind: 'start', pinned: true }, st('a', { pinned: true }), st('b', { pinned: 'yes' })], edges: [{ from: ['s', 'out'], to: ['a', 'in'] }, { from: ['a', 'out'], to: ['b', 'in'] }], memos: [{ id: 'm', text: 'x', pos: { x: 0, y: 0 }, pinned: true }, { id: 'm2', text: 'y', pos: { x: 0, y: 0 }, pinned: 1 }] }).plan;
log('A8 고정 저장 (true만)', p31?.nodes[0].pinned === true && p31.nodes[1].pinned === true && !('pinned' in p31.nodes[2]) && p31.memos[0].pinned === true && !('pinned' in p31.memos[1]) && !/pinned/.test(stepText(p31, p31.nodes[1])), JSON.stringify(p31));

const n =Object.values(r).filter(Boolean).length, all = Object.keys(r).length;
console.log(`\n${n}/${all} 통과`);
process.exit(n === all ? 0 : 1);
