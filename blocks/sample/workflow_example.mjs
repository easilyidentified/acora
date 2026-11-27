// 예시 Workflow 넣기 (블록규격 12절): "매일 09:00 → 예시 고객 데이터(결제 실패) 가져오기 → 조건(있음) → agent 요약 → 대시보드 새 버전 + 알림"
// 실데이터에 자동으로 만들지 않음. 필요할 때 이 스크립트로 넣고, 예약은 꺼진 채로 만듦 (켜기는 화면에서)
// 사용: BASE=http://localhost:4315 [AS=@나] [PROJECT=<프로젝트 이름 또는 id>] node blocks/sample/workflow_example.mjs
//   실서버(4200)에 넣으려면 ALLOW_LIVE=1 을 함께 (사용자가 원할 때만)
const BASE = process.env.BASE || 'http://localhost:4315', AS = process.env.AS || '@나';
if (/:4200\b/.test(BASE) && process.env.ALLOW_LIVE !== '1') throw new Error('실서버(4200)에는 ALLOW_LIVE=1 일 때만 넣음');
const api = async (method, p, body) => { const r = await fetch(BASE + p, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); const j = await r.json(); if (!r.ok) throw new Error(`${r.status} ${j.error} ${j.reason || ''}`); return j; };

const { mine } = await api('GET', `/api/projects?as=${encodeURIComponent(AS)}`);
const want = process.env.PROJECT;
const pj = want ? mine.find((p) => p.id === want || p.name === want) : mine[0];
if (!pj) throw new Error(`프로젝트가 없음 (${want || '첫 프로젝트'}). 먼저 프로젝트를 만드세요`);
const flow = {
  nodes: [
    { id: 'daily', type: 'trigger.schedule', config: { mode: 'daily', at: '09:00' }, pos: { x: 20, y: 40 } },
    { id: 'manual', type: 'trigger.manual', config: {}, pos: { x: 20, y: 200 } },
    { id: 'fetch', type: 'fetch', config: { mode: 'sample', path: '$.failedPayments' }, pos: { x: 300, y: 120 } },
    { id: 'has_failed', type: 'condition', config: { left: '$.length', op: 'gt', right: 0 }, pos: { x: 580, y: 120 } },
    { id: 'summary', type: 'agent', config: { projectId: pj.id, prompt: '결제 실패 고객 {{fetch.length}}명이 있어. 고객별 실패 사유와 오늘 할 일을 3줄 이내로 요약해줘. 도구는 쓰지 말고 답만.\n{{$}}' }, pos: { x: 860, y: 40 } },
    { id: 'dashboard', type: 'save.dashboard', config: { projectId: pj.id, title: '결제 실패 요약 (Workflow)' }, pos: { x: 1140, y: 0 } },
    { id: 'alert', type: 'notify', config: { message: '결제 실패 {{fetch.length}}건 요약을 대시보드에 저장했어요' }, pos: { x: 1140, y: 180 } },
  ],
  edges: [
    { from: ['daily', 'out'], to: ['fetch', 'run'] }, { from: ['manual', 'out'], to: ['fetch', 'run'] },
    { from: ['fetch', 'result'], to: ['has_failed', 'in'] }, { from: ['has_failed', 'true'], to: ['summary', 'in'] },
    { from: ['summary', 'out'], to: ['dashboard', 'in'] }, { from: ['summary', 'out'], to: ['alert', 'in'] },
  ],
};
const { workflow } = await api('POST', '/api/workflows', { as: AS, name: '결제 실패 매일 요약 (예시)', flow, enabled: false });
console.log(JSON.stringify({ id: workflow.id, name: workflow.name, project: pj.name }));
