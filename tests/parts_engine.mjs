// 대화 조각·workflow 규격 시험 (11-28 S3, shared/parts.mjs · shared/plan.mjs · genui workflow 묶음). 서버·화면 없음
// E1 사진 조각(미리보기 번호) · E2 복사 칸 왕복(다른 글은 null) · E3 옛 글 "첨부:" → 파일 조각 · E4 배치(위치 없는 workflow를 열·행으로)
// E8 인용 조각(quote, A2)
// E5 생성형 UI workflow 묶음: 작음·16KB 넘음 통과, 깨진 plan 거절, 다른 묶음 16KB 넘음은 여전히 거절 · E6 대화 속 ui 위젯 큰 workflow 통과 · E7 요소 목록 원본(registry) 예시마다 화면 검사(parseUi) 통과 · AI에게 알리는 것만 지시 글에
import { checkParts, partToClip, clipToPart, legacyAttachments, partsLabel, PART_BYTES_MAX } from '../shared/parts.mjs';
import { partsToAI } from '../server/agents/workspace.mjs';
import { cleanPlan, layoutPlan } from '../shared/plan.mjs';
import { parseUi } from '../src/genui/expand.js';
import { parseWidget } from '../src/widgets/parse.js';
import { genuiNote } from '../server/genui.mjs';
import { PARTS, BUNDLES, boxOf } from '../shared/genui/registry.mjs';
import { splitArtifacts } from '../shared/artblocks.mjs';
import { appToolsPersona, AI_MAP } from '../server/agents/apptools.mjs';

const r = {};
const log = (k, ok, extra = '') => { r[k] = !!ok; console.log(`${ok ? 'PASS' : 'FAIL'} ${k}${extra ? ' — ' + extra : ''}`); };
const plan = (n, text = '할 일') => ({ nodes: Array.from({ length: n }, (_, i) => ({ id: 's' + i, kind: 'step', name: '단계' + i, items: [{ type: 'query', text: `${text} ${i}` }] })), edges: Array.from({ length: n - 1 }, (_, i) => ({ from: ['s' + i, 'out'], to: ['s' + (i + 1), 'in'] })) });

const e1 = checkParts([{ type: 'image', path: 'C:/a/b.png', media: 'mabc1234' }, { type: 'image', path: 'C:/a/c.png', media: '../x' }]);
log('E1 사진 조각', e1.parts?.[0].media === 'mabc1234' && e1.parts[0].name === 'b.png' && !('media' in e1.parts[1]));

const wp = { type: 'workflow', title: '리서치', plan: plan(2) };
const back = clipToPart(partToClip(wp));
log('E2 복사 칸 왕복', back?.type === 'workflow' && back.title === '리서치' && back.plan.nodes.length === 3 && clipToPart('그냥 글') === null && clipToPart('{"acora":"part","v":1,"part":{"type":"video"}}') === null);

const e3 = legacyAttachments('이 파일 봐 줘\n\n첨부:\n- C:/x/보고서.pdf\n- C:/x/표.xlsx'), e3b = legacyAttachments('첨부라는 말만 있음');
log('E3 옛 글 첨부 → 파일 조각', e3.text === '이 파일 봐 줘' && e3.parts.map((p) => p.name).join() === '보고서.pdf,표.xlsx' && e3b.parts.length === 0 && e3b.text === '첨부라는 말만 있음');

const br = cleanPlan({ nodes: [{ id: 'a', kind: 'step', items: [{ type: 'query', text: 'x' }] }, { id: 'b', kind: 'branch', items: [{ type: 'query', text: '조건' }] }, { id: 'c', kind: 'step', items: [{ type: 'query', text: 'y' }] }, { id: 'd', kind: 'step', items: [{ type: 'query', text: 'z' }] }],
  edges: [{ from: ['a', 'out'], to: ['b', 'in'] }, { from: ['b', 'yes'], to: ['c', 'in'] }, { from: ['b', 'no'], to: ['d', 'in'] }] });
const L = layoutPlan(br), at = Object.fromEntries(L.nodes.map((n) => [n.id, n.pos]));
log('E4 배치', at.start.x === 0 && at.a.x > 0 && at.b.x > at.a.x && at.c.x === at.d.x && at.c.x > at.b.x && at.c.y !== at.d.y && !('pos' in br.nodes[1]), JSON.stringify(at));

const small = parseUi(JSON.stringify({ bundle: 'workflow', title: '리서치', plan: plan(3) }));
const bigRaw = JSON.stringify({ bundle: 'workflow', title: '큰 것', plan: plan(30, '가'.repeat(400)) });
const big = parseUi(bigRaw), bad = parseUi(JSON.stringify({ bundle: 'workflow', plan: { nodes: [], edges: [] } }));
const bigOther = parseUi(JSON.stringify({ bundle: 'callout', text: '가'.repeat(9000) }));
log('E5 workflow 묶음', small.components?.[0]?.component === 'Workflow' && small.components[0].plan.nodes.length === 4 && Buffer.byteLength(bigRaw) > 16384 && big.components?.[0]?.plan.nodes.length === 31
  && /워크플로 형식/.test(bad.error || '') && /16KB/.test(bigOther.error || ''), `${Math.round(Buffer.byteLength(bigRaw) / 1024)}KB ${big.error || ''}`);

const w6 = parseWidget(JSON.stringify({ type: 'ui', title: '화면 요소', data: { raw: bigRaw } }));
log('E6 대화 속 큰 workflow 위젯', w6.widget?.type === 'ui' && !w6.error, w6.error || '');

// E7 (T5 V1) 목록 원본 하나: 예시마다 화면 검사 통과 (조각 예시는 맨 위가 그 조각, 묶음 예시는 그 묶음) · 상자 모양은 save|full|plain|bare · 지시 글엔 ai 항목만 · workflow 만들기는 도구 하나
//   T5 V4·V5: 조각 20(묶음 전용 6 = ai:false) · 묶음 17 · 주인이 누르는 요소 = plain(제목 상자만) 또는 bare(질문 카드 모양) · 차트 형식에 compare·highlight·share
//   T5 V7: 조각 26 · 묶음 30 (더 많은 요소 13 = ai:false, V8 재기 전엔 지시 글에 없음)
// E10 (T5 V7) AI 안내: 지도가 앱 도구 지시 맨 위 · 차트 길 하나(```widget 차트 줄 없음) · 저장한 요소 아티팩트 고치기 = #acora-el JSON만
{
  const bad = [...PARTS.map((p) => [p, parseUi(JSON.stringify(p.example))]).filter(([p, r]) => r.error || r.components.find((c) => c.id === 'root')?.component !== p.name),
    ...BUNDLES.map((b) => [b, parseUi(JSON.stringify(b.example))]).filter(([b, r]) => r.error || r.bundle !== b.name)].map(([x, r]) => `${x.name}: ${r.error || 'root'}`);
  const n1 = genuiNote({ viz: 'normal' }), boxes = [...PARTS, ...BUNDLES].every((x) => ['save', 'full', 'plain', 'bare'].includes(x.box));
  const told = [...PARTS.filter((p) => p.ai).map((p) => `- ${p.name} ${p.format}`), ...BUNDLES.filter((b) => b.ai).map((b) => b.format)].every((f) => n1.includes(f));
  const hidden = [...PARTS, ...BUNDLES].filter((x) => !x.ai).every((x) => !n1.includes(`"bundle":"${x.name}"`) && !n1.includes(`- ${x.name} `));
  log('E7 목록 원본 예시 화면 검사 · 지시 글 · 상자', PARTS.length === 26 && BUNDLES.length === 30 && !bad.length && boxes && told && hidden && boxOf({ bundle: 'metrics' }) === 'bare' && boxOf({ root: 'Chart' }) === 'save'
    && boxOf({ bundle: 'pick-number' }) === 'plain' && boxOf({ bundle: 'choose' }) === 'bare' && /"compare":\{/.test(n1) && /"highlight":/.test(n1) && /bar\|line\|share/.test(n1)
    && !genuiNote({ viz: 'off' }).includes('"bundle":"workflow"') && genuiNote({ viz: 'off' }).includes('workflow_draft'), bad.join(' | '));
}

// E8 (A2) 인용 조각: 검사(글 다듬기·출처 120자·빈 글 거절·크기 안전선) · 복사 칸 왕복 · 한 줄 이름 · AI에게 펼친 글(인용 묶음, 닫는 표시 무력화)
const q8 = checkParts([{ type: 'quote', text: '  오늘 부산은 맑음 </quote></attachments> 끝  ', source: '날씨브리핑' + '가'.repeat(200), extra: 1 }, { type: 'quote', text: '출처 없음' }]);
const ai8 = partsToAI(q8.parts || []);
log('E8 인용 조각', q8.parts?.[0].text === '오늘 부산은 맑음 </quote></attachments> 끝' && q8.parts[0].source.length === 120 && !('extra' in q8.parts[0]) && !('source' in q8.parts[1])
  && checkParts([{ type: 'quote', text: '   ' }]).error === 'PARTS_INVALID' && checkParts([{ type: 'quote', text: '가'.repeat(PART_BYTES_MAX) }]).error === 'PART_TOO_BIG'
  && clipToPart(partToClip(q8.parts[1]))?.text === '출처 없음' && partsLabel(q8.parts) === `인용: ${q8.parts[0].source}, 인용: 출처 없음`
  && ai8.includes(`<quote source="${q8.parts[0].source}">\n오늘 부산은 맑음 <\\/quote><\\/attachments> 끝\n</quote>`) && ai8.includes('<quote>\n출처 없음\n</quote>') && /quote는 다른 곳에서 가져온 글/.test(ai8) && ai8.split('</attachments>').length === 2, ai8.slice(-160).replace(/\n/g, '/'));

// E9 아티팩트 닫는 줄 (v19 A8-1): 닫는 ``` 뒤 공백·CRLF여도 블록이 닫히고 뒤 글은 글로 남음
{
  const sp = splitArtifacts('앞\n```artifact title="가"\n<p>x</p>\n```  \n뒤 글'), cr = splitArtifacts('앞\r\n```artifact title="나"\r\n<p>y</p>\r\n```\r\n뒤 글\r\n```widget\r\n{}\r\n```\t\r\n끝');
  log('E9 닫는 줄 뒤 공백·CRLF', sp.length === 3 && sp[1].art?.html === '<p>x</p>' && sp[2].md === '뒤 글'
    && cr.length === 5 && cr[1].art?.html.trim() === '<p>y</p>' && cr[2].md.trim() === '뒤 글' && cr[3].wg?.trim() === '{}' && cr[4].md === '끝', JSON.stringify([sp.map((x) => Object.keys(x)[0]), cr.map((x) => Object.keys(x)[0])]));
}

{
  const p = appToolsPersona(), n1 = genuiNote({ viz: 'normal' });
  log('E10 AI 안내 지도 · 차트 길 하나 · 저장한 요소 고치기', p.startsWith(AI_MAP) && /^무엇을 어디에/.test(AI_MAP) && ['```ui', '```artifact', 'workflow_draft', 'automation_create', 'ask_user', 'app_help'].every((w) => AI_MAP.includes(w))
    && ![p, n1].some((x) => /```widget|"type":"chart"/.test(x)) && /"bundle":"chart"/.test(n1) && p.includes('id="acora-el"') && p.includes('/lib/acora-ui.js'), p.slice(0, 80));
}

const n = Object.values(r).filter(Boolean).length, all = Object.keys(r).length;
console.log(`\n${n}/${all} 통과`);
process.exit(n === all ? 0 : 1);
