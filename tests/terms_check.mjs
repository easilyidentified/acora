// 용어 원본 시험 (11-28 S1, shared/terms.mjs · docs/specs/workflow-quote-v0.md 구조 3). 서버·Claude 없음
// T1 AI가 보는 도구 이름에 옛 이름 없음 · T2 AI가 보는 글(지시·도구 설명·app_help)에 옛 이름·옛 링크 없음
// T3 용어 정의가 지시문과 app_help에 들어감 · T4 모든 도구가 처리기에 닿음(모르는 도구·정의 안 된 변수 없음, app_help는 글을 돌려줌)
// T5 옛 이름으로 불러도 같은 도구 (저장된 제안·옛 세션) · T8 alwaysLoad·설명 4000자 이하 · T9 도구 경계(JSON 글 인자·모르는 칸·오류에 기대 형식·workflow 그대로)
import { createAppTools, appToolsPersona, appHelp, AGENT_DATA_NOTE } from '../server/agents/apptools.mjs';
const APP_TOOLS_PERSONA = appToolsPersona(); // 지시문 속 엔진 낱말 = 기본 글 (엔진별 글은 번역기 phrases)
import { ACORA_SDK, alwaysLoad } from '../server/engines/claude/args.mjs';
import { PROJECT_PERSONA } from '../server/agents/projects.mjs';
import { TERMS, TERMS_DEF, TERMS_RULE, AUTO_AS_IS, PLAN_GUIDE, LEGACY_TOOLS, toolName } from '../shared/terms.mjs';
import { WHEN_GUIDE } from '../shared/plan.mjs';

const r = {};
const log = (k, ok, extra = '') => { r[k] = !!ok; console.log(`${ok ? 'PASS' : 'FAIL'} ${k}${extra ? ' — ' + extra : ''}`); };
let rid = 0;
const fn = createAppTools({ loadDomainStore: async () => ({ people: [], agents: [] }), port: () => 1, projects: {} });
const agent = { id: 'AG-t', name: 't', owner: '@나', folder: '.' };
const rpc = (method, params) => fn(agent)({ jsonrpc: '2.0', id: ++rid, method, params });
const tools = (await rpc('tools/list', {})).result.tools;
const legacy = Object.keys(LEGACY_TOOLS);

// T1
const oldNames = tools.map((t) => t.name).filter((n) => legacy.includes(n));
log('T1 도구 이름에 옛 이름 없음', !oldNames.length, oldNames.join(', '));

// T2: AI가 보는 글 전체
const aiText = [APP_TOOLS_PERSONA, PROJECT_PERSONA, AGENT_DATA_NOTE, appHelp(''), ...tools.map((t) => t.description)].join('\n');
const help = (await import('node:fs')).readFileSync(new URL('../server/agents/acora-help.md', import.meta.url), 'utf8');
const bad = [...legacy.filter((n) => new RegExp(`\\b${n}\\b`).test(aiText + help)), ...(/acora:wf\//.test(aiText + help) ? ['acora:wf/'] : []), ...(/"type":"chart\|workflow"/.test(aiText) ? ['위젯 type workflow'] : [])];
log('T2 AI가 보는 글에 옛 이름·옛 링크 없음', !bad.length, bad.join(', '));

// T3
const defsIn = (t) => TERMS.every((x) => t.includes(x.def));
log('T3 용어 정의가 지시문·app_help에', defsIn(APP_TOOLS_PERSONA) && defsIn(appHelp('')) && defsIn(appHelp('입력칸')));

// T4: 모든 도구를 빈 인자로 불러 봄 (실패는 괜찮고, 처리기에 닿기만 하면 됨)
const miss = [];
for (const t of tools) {
  const res = await rpc('tools/call', { name: t.name, arguments: {} });
  const text = res.result?.content?.map((c) => c.text || '').join(' ') || '';
  if (/모르는 도구|is not defined|Cannot read properties of undefined \(reading 'call'\)/.test(text)) miss.push(`${t.name}: ${text.slice(0, 80)}`);
}
const helpRes = await rpc('tools/call', { name: 'app_help', arguments: { topic: '깃발' } });
log('T4 모든 도구가 처리기에 닿음 · app_help는 글', !miss.length && !helpRes.result.isError && /깃발/.test(helpRes.result.content[0].text), miss.join(' | ') || `app_help ${helpRes.result.isError ? '오류: ' + helpRes.result.content[0].text : 'ok'}`);

// T5
const oldCall = await rpc('tools/call', { name: 'dashboard_list', arguments: {} });
log('T5 옛 이름도 같은 도구', toolName('workflow_create') === 'automation_create' && toolName('artifact_list') === 'artifact_list' && !/모르는 도구/.test(oldCall.result.content[0].text));

// T6 옛 위젯 automation·workflow(연결도 Automation 미니 그림, 11-28 제거)는 모르는 종류, chart는 그대로
const { checkWidget } = await import('../src/widgets/parse.js');
const wa = checkWidget({ type: 'automation', title: 'x', data: { id: 'WF-1' } }), ww = checkWidget({ type: 'workflow', data: { id: 'WF-1' } });
const wc = checkWidget({ type: 'chart', data: { kind: 'bar', labels: ['a'], series: [{ name: 's', values: [1] }] } });
log('T6 옛 위젯 automation·workflow 거절 · chart 받음', /모르는 위젯/.test(wa.error || '') && /모르는 위젯/.test(ww.error || '') && wc.widget?.type === 'chart');

// T7 workflow = 도구(행동). 설명 = 정의 + 형식 원본, Automation 설명은 관계(정해진 때 돌게 한 workflow). 보여 주기만 하고 실행·저장 없음
const shown = [];
const fn7 = createAppTools({ loadDomainStore: async () => ({ people: [], agents: [] }), port: () => 1, projects: {}, show: async (x) => { shown.push(x); return 'MSG-t'; } });
const rpc7 = (name, args, convId) => fn7(agent, { convId })({ jsonrpc: '2.0', id: ++rid, method: 'tools/call', params: { name, arguments: args } });
const wd = tools.find((t) => t.name === 'workflow_draft'), ac = tools.find((t) => t.name === 'automation_create');
const ok7 = await rpc7('workflow_draft', { title: '시장 조사', plan: { nodes: [{ id: 'a', kind: 'step', items: [{ type: 'query', text: '찾기' }], pos: { x: 9, y: 9 } }], edges: [] } }, 'CONV-t');
const bad7 = await rpc7('workflow_draft', { title: 'x', plan: { nodes: [], edges: [] } }, 'CONV-t'), noConv7 = await rpc7('workflow_draft', { title: 'x', plan: { nodes: [{ id: 'a', kind: 'step', items: [{ type: 'query', text: 'q' }] }], edges: [] } }, null);
log('T7 workflow_draft 도구', !!wd && wd.description.includes(TERMS_DEF.workflow) && wd.description.includes(PLAN_GUIDE) && ac.description.includes(TERMS_DEF.automation)
  && !ok7.result.isError && /실행되지 않았다/.test(ok7.result.content[0].text) && shown.length === 1 && shown[0].convId === 'CONV-t' && shown[0].parts[0].type === 'workflow' && shown[0].parts[0].plan.nodes.find((x) => x.id === 'a').pos?.x === 9
  && bad7.result.isError && /형식/.test(bad7.result.content[0].text) && noConv7.result.isError, ok7.result.content[0].text.slice(0, 60));

// T8 (11-29 G) 앱 도구는 처음부터 실림(alwaysLoad, 설정 + 도구 _meta) · 처음부터 실리는 도구 설명 제한 4,096자 → 4,000자 이하
const cfgs = [ACORA_SDK]; // --mcp-config 안 앱 도구 서버 (Claude 번역기 server/engines/claude/args.mjs가 합침)
const long = tools.filter((t) => t.description.length > 4000).map((t) => `${t.name} ${t.description.length}`);
log('T8 alwaysLoad · 설명 4000자 이하', cfgs.every((c) => c.alwaysLoad === true) && alwaysLoad({ method: 'tools/list' }, await rpc('tools/list', {})).result.tools.every((t) => t._meta?.['anthropic/alwaysLoad'] === true) && tools.every((t) => !t._meta) /* 표시는 Claude 번역기가 붙임 (Z2b) */ && !long.length,
  long.join(', ') || tools.filter((t) => t.description.length > 1000).map((t) => `${t.name} ${t.description.length}`).join(', '));

// T9 도구 경계 한 곳: JSON 글 인자 풂 · 모르는 칸 = 받는 칸 목록 오류 (스키마에서 자동) · 형식 오류에 그 칸의 기대 형식 · 설명에 'workflow 그대로'
const props9 = [];
const fn9 = createAppTools({ loadDomainStore: async () => ({ people: [], agents: [] }), port: () => 1, projects: {}, show: async () => 'MSG-t', propose: async (x) => { props9.push(x); return 'PR-' + props9.length; } });
const rpc9 = async (name, args) => (await fn9(agent, { convId: 'CONV-t' })({ jsonrpc: '2.0', id: ++rid, method: 'tools/call', params: { name, arguments: args } })).result;
const plan9 = { nodes: [{ id: 's', kind: 'start' }, { id: 'a', kind: 'step', name: '모으기', items: [{ type: 'query', text: '뉴스' }] }, { id: 'b', kind: 'step', pause: true, items: [{ type: 'query', text: '확인 뒤 정리' }] }], edges: [{ from: ['s', 'out'], to: ['a', 'in'] }, { from: ['a', 'out'], to: ['b', 'in'] }] };
const s9 = await rpc9('automation_create', { title: '문자열 시험', plan: JSON.stringify(plan9), when: '{"every":"day","at":"07:30"}' });
const w9 = await rpc9('automation_create', { title: 'x', plan: plan9, when: { mode: 'daily', at: '08:00' } });
const f9 = await rpc9('automation_create', { name: 'x', flow: { steps: [] }, schedule: 'daily' });
const p9 = await rpc9('workflow_draft', { title: 'x', plan: { nodes: [], edges: [] } });
const t9 = await rpc9('automation_create', { plan: plan9, when: { every: 'day', at: '08:00' } });
const txt = (x) => x.content[0].text, pr = props9[0];
log('T9 변형 받기 · 모르는 칸 · 오류에 기대 형식 · workflow 그대로', !s9.isError && pr?.args.title === '문자열 시험' && pr.lines[0] === '언제: 매일 07:30' && pr.args.plan.nodes.find((x) => x.id === 'b').pause === true
  && w9.isError && txt(w9).includes(WHEN_GUIDE) && f9.isError && txt(f9).startsWith('모르는 칸: name, flow, schedule / 받는 칸: title, plan, when, agentId') && txt(f9).includes(WHEN_GUIDE) && txt(f9).includes(PLAN_GUIDE)
  && p9.isError && txt(p9).includes(PLAN_GUIDE) && t9.isError && /title 필요/.test(txt(t9)) && /기대 형식/.test(txt(t9))
  && ac.description.includes(AUTO_AS_IS) && TERMS_RULE.includes(AUTO_AS_IS) && APP_TOOLS_PERSONA.includes(AUTO_AS_IS), [txt(s9), txt(w9), txt(f9)].map((x) => x.slice(0, 50)).join(' | '));

const n = Object.values(r).filter(Boolean).length, all = Object.keys(r).length;
console.log(`\n${n}/${all} 통과`);
process.exit(n === all ? 0 : 1);
