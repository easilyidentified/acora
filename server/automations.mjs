// Automation (11-28 C3, docs/specs/workflow-quote-v0.md 빌드 계획 v2) = 시작점에 '언제'가 걸린 workflow. 따로 된 그래프·실행기 없음
// - 저장: d.automations = [{id, owner, agentId, convId, title, plan, enabled, createdAt, updatedAt, nextAt, runs:[{at, rule, planId|null, status:'started'|'busy'|'error'|'missed', error?, ended?:{at, status}}]}]
//   runs = 실행 기록, 최근 것이 앞 (12-07, 최근 RUNS_DAYS일 · 개수 상한 없음). rule = 그 실행을 부른 규칙 열쇠 (지금 실행은 없음). 끝 결과 = 그 줄의 ended (workspace endRun이 onRunEnd로 알림)
//   plan = shared/plan.mjs 규격 그대로 (언제 = 시작점 when). convId = 이 Automation 전용 대화 (conv.surface 'automation' = 대화 목록에 안 나옴, 12-01 C)
// - 실행 = 채팅과 같은 실행기: 정해진 때 전용 대화에 plan을 보냄 (workspace.startPlan = POST /api/convs/:id/plan과 같은 길)
//   따로 된 무인 규칙 없음 (도구 범위·확인 건너뛰기·대기열·자원 검사 없음). 승인은 평소 Claude Code 흐름 (기다리다 끝나면 그 실행은 실패)
// - 예약: 앱이 켜져 있을 때만, 20초마다. 5분 넘게 늦은 예약(앱이 꺼져 있었음)은 늦게 돌리지 않고 runs에 'missed'
//   같은 시계로 한도 기다림 이어가기도 판정 (v5 S3, workspace.limitTick)
// API (주인만. 바꾸기는 사람만 = humanOnly)
//   GET    /api/automations?as=&agent= → {ok, automations:[{id, title, agentId, convId, when, enabled, runs:[{at, status, endedAt?, convId, planId|null, error?}], nextAt|null, plan}]}
//   PUT    /api/automations/:id {as, enabled?, when?, title?, plan?} → {ok, automation}   plan = workflow 전체 (Automation 화면 [저장], A3). 검사 = 제안 [적용]과 같은 checkAuto (update)
//     도는 실행은 그대로: 실행 = 보낼 때 대화에 복사된 plan (workspace.startPlan), 고친 workflow는 다음 실행부터
//   POST   /api/automations/:id/run {as} → {ok, planId} (지금 실행. planId = 그 실행, 화면이 그 자리로 감)
//   DELETE /api/automations/:id {as} → {ok} (전용 대화도 지움, E1)
//   SSE {type:'AUTOMATIONS_UPDATED'}
//   시험 전용 (ACORA_TEST_HOOKS=1 또는 WORKFLOW_TEST_HOOKS=1): POST /api/automations/_tick {now} → 가짜 시각으로 예약 판정
// 훅 시작 (노드 v2 N5, docs/specs/hook-start-v0.md): 시작 노드 hook에 맞는 신호가 오면 그 시작점부터 실행 (예약과 같은 run)
//   신호 = {id, source:'notion', type, at, db?, page?:{id, title?, url?}} (받는 곳 = 신호 연결 server/hooks.mjs가 넘김, receive)
//   켜져 있을 때 온 신호 = 바로 실행 · 꺼져 있던 동안 쌓인 신호(late) = 밀린 신호 d.hookPending → 주인이 실행/무시. 같은 신호 두 번 = 한 번 (d.hookSeen)
//   GET  /api/hooks/pending?as= → {ok, pending:[{id, automationId, title, signal, at}]}
//   POST /api/hooks/pending/:id/run {as} → {ok} · POST /api/hooks/pending/:id/ignore {as} → {ok}   (사람만)
//   SSE {type:'HOOKS_UPDATED'} (밀린 신호가 바뀜)
//   시험 전용: POST /api/hooks/_signal {signal, late?} → {ok, ran:[id], pending:n}
import crypto from 'node:crypto';
import { checkPlan, cleanWhen, cleanHook, emptyBlanks, notionId } from '../shared/plan.mjs';
import { humanOnly } from './uisecret.mjs';
import { surfaceOf } from './agents/surface.mjs';
import { t } from '../shared/i18n/index.mjs';
import { capture } from './telemetry.mjs'; // 익명 사용 통계

const TEST_HOOKS = process.env.ACORA_TEST_HOOKS === '1' || process.env.WORKFLOW_TEST_HOOKS === '1';
const RUNS_DAYS = 7; // 실행 기록 보관 (at 기준, 12-07)
const LATE_MS = 5 * 60 * 1000; // 이보다 늦은 예약은 건너뜀 (앱이 꺼져 있던 동안)
const makeId = () => `AUTO-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
const err = (code, msg, reason) => Object.assign(new Error(msg), { statusCode: code, ...(reason ? { reason } : {}) });

// 다음 예약 시각 (로컬 시각, now 다음, 12-07 n8n Schedule Trigger 방식) → {at: Date, rule: 규칙 열쇠} | null. 규칙마다 따로 셈 → 가장 이른 것
//   규칙 열쇠 = JSON.stringify(규칙) (고치면 새 규칙 = 새로 셈). 매주 days = 1~7 (월=1)
//   N분마다(interval): N이 하루(1440분)를 나누면 매일 0시 m분부터 N분 칸 · 못 나누면 그 규칙으로 마지막으로 돈 때(runs에서 rule이 같은 첫 줄) + N분씩 (0시에 안 끊김), 기록에 없으면 지금 뒤 첫 m분(N이 60 이상)·다음 분
//   날짜(date) = 그 날짜들의 at, 다 지나면 null
const MIN = 60000;
const ruleKey = (r) => JSON.stringify(r);
function nextOfRule(r, now, runs) {
  const t = now.getTime(), Y = now.getFullYear(), M = now.getMonth(), D = now.getDate();
  if (r.every === 'interval') {
    const N = r.minutes;
    if (1440 % N === 0) { for (let k = 0; k <= 2880 / N; k++) { const c = new Date(Y, M, D, 0, r.m + k * N); if (c.getTime() > t) return c; } return null; }
    const last = (runs || []).find((x) => x.rule === ruleKey(r));
    if (!last) { for (let k = 0; ; k++) { const c = N >= 60 ? new Date(Y, M, D, now.getHours() + k, r.m) : new Date(Y, M, D, now.getHours(), now.getMinutes() + 1 + k); if (c.getTime() > t) return c; } }
    const l = new Date(last.slot || last.at); let c = new Date(l.getFullYear(), l.getMonth(), l.getDate(), l.getHours(), l.getMinutes()).getTime(); // 돈 분에 맞춤 (판정이 몇 초 늦어도 밀리지 않게)
    c += Math.max(1, Math.floor((t - c) / (N * MIN)) + 1) * N * MIN;
    return new Date(c);
  }
  const [h, m] = r.at.split(':').map(Number);
  if (r.every === 'date') { for (const x of r.dates) { const c = new Date(+x.slice(0, 4), +x.slice(5, 7) - 1, +x.slice(8), h, m); if (c.getTime() > t) return c; } return null; }
  for (let i = 0; i < 8; i++) {
    const c = new Date(Y, M, D + i, h, m);
    if (c.getTime() > t && (r.every === 'day' || r.days.includes(((c.getDay() + 6) % 7) + 1))) return c;
  }
  return null;
}
export function nextAfter(when, now, runs) {
  let best = null;
  for (const r of cleanWhen(when)?.rules || []) { const at = nextOfRule(r, now, runs); if (at && (!best || at < best.at)) best = { at, rule: ruleKey(r) }; }
  return best;
}
// 시계 노드가 여럿 (노드 v2 N1, 결정 4) = 모든 시계 규칙을 합친 예약 하나 (같은 규칙은 하나). 규칙이 오면 그 규칙을 가진 시작점에서 출발 (startsOf)
export const whenOf = (plan) => { const rules = [...new Map((plan?.nodes || []).filter((n) => n.kind === 'start').flatMap((n) => cleanWhen(n.when)?.rules || []).map((r) => [ruleKey(r), r])).values()]; return rules.length ? { rules } : null; };
export const startsOf = (plan, rule) => (rule ? plan.nodes.filter((n) => n.kind === 'start' && (cleanWhen(n.when)?.rules || []).some((r) => ruleKey(r) === rule)).map((n) => n.id) : null); // null = 모든 시작점 (직접 실행) // 저장본은 새 모양만 (옛 저장본은 시작 때 데이터 버전 올리기가 옮김). cleanWhen = 같은 검사 한 곳
// 훅 시작점: 신호에 맞는 시작 노드 id들 (출처·이벤트·DB가 맞음, DB 없는 훅 = 연결된 모든 곳)
export const hookStarts = (plan, sig) => (plan?.nodes || []).filter((n) => { const h = n.kind === 'start' && cleanHook(n.hook); return h && h.source === sig.source && h.events.includes(sig.type) && (!h.db || notionId(sig.db) === h.db); }).map((n) => n.id);
const hasHook = (plan) => (plan?.nodes || []).some((n) => n.kind === 'start' && cleanHook(n.hook));
// 단계 글의 '시작 신호' 한 줄 (사람·AI 둘 다 읽음): 출처 이벤트 · 제목 · 주소 · 시각
export const signalText = (s) => [`${s.source} ${s.type}`, s.page?.title ? `"${String(s.page.title).slice(0, 200)}"` : '', s.page?.url || '', s.page?.id && !s.page?.url ? `id ${s.page.id}` : '', s.at || ''].filter(Boolean).join(' · ');
const SEEN_MAX = 500, PENDING_MAX = 100;
// Automation용 검사: 언제가 꼭 있어야 함. 시작점 없는 plan은 옛 규칙으로 시작점을 붙인 뒤 when을 얹음
export function checkAuto(rawPlan, when) {
  const w = when === undefined ? undefined : cleanWhen(when);
  if (w === undefined && when !== undefined) return { error: '언제(when) 형식이 틀림', field: 'when' }; // field = 틀린 칸 (도구 오류 글이 그 칸의 기대 형식을 붙임, apptools withShape)
  const ck = checkPlan(rawPlan); if (ck.error) return { ...ck, field: 'plan' };
  // 언제 하나(도구 when·화면)는 시작점이 하나일 때만: 여럿이면 합친 예약(whenOf)에서 어느 시계 것인지 정할 수 없음 → plan의 시작 노드 when 칸에서 고침
  if (w !== undefined && ck.plan.nodes.filter((n) => n.kind === 'start').length > 1) return { error: '시작 노드가 여럿이라 언제(when) 하나로 바꿀 수 없음: plan의 각 시작 노드 when 칸에서 고친다', field: 'when' };
  const plan = w === undefined ? ck.plan : { ...ck.plan, nodes: ck.plan.nodes.map((n) => (n.kind === 'start' ? (w ? { ...n, when: w } : (({ when: _, ...x }) => x)(n)) : n)) };
  if (!whenOf(plan) && !hasHook(plan)) return { error: '언제(when)·훅(hook)이 없음: 시작 노드에 매일·매주·N시간마다 중 하나, 또는 노션 훅을 정한다', field: 'when' };
  const eb = emptyBlanks(plan); // 무인 실행에 물을 사람 없음 (v6 U7g): 빈칸(필수)이 비면 등록 막음
  if (eb.length) return { error: `빈칸(필수)이 비어 있음: ${eb.map((x) => x.label).join(', ')}. Automation은 빈칸(필수)을 다 채워야 한다 (비워도 되는 칸은 빈칸(선택) = optional true)`, field: 'plan' };
  return { plan };
}

export function createAutomations({ loadDomainStore, mutateDomain, broadcastSse, workspace, store = null, now = () => new Date() }) {
  const event = () => broadcastSse({ type: 'AUTOMATIONS_UPDATED' });
  // Automation 읽기 한 곳 (12-07): RUNS_DAYS일 지난 줄 지움 (꺼 둔 것도 읽을 때). 옛 lastRun 칸 → runs는 시작 때 데이터 버전 올리기가 함 (server/store/migrations.mjs, v16 1단계)
  const autos = (d) => {
    const old = new Date(now().getTime() - RUNS_DAYS * 86400000).toISOString();
    for (const a of d.automations || []) a.runs = (a.runs || []).filter((x) => x.at >= old);
    return d.automations || [];
  };
  const addRun = (a, row) => { a.runs = [row, ...a.runs]; };
  // 끝 결과 = 그 실행 줄에 (workspace endRun과 같은 쓰기 안). 그 대화의 Automation에서 planId가 같은 줄
  const markEnd = (d, conv, planId, status) => { const x = autos(d).find((a) => a.convId === conv.id)?.runs.find((r) => r.planId === planId); if (x) x.ended = { at: conv.run.endedAt, status }; };
  workspace.onRunEnd(markEnd);
  const own = (d, id, as) => {
    if (!(d.people || []).some((p) => p.handle === as)) throw err(400, 'INVALID_AS');
    const a = autos(d).find((x) => x.id === id); if (!a) throw err(404, 'AUTOMATION_NOT_FOUND');
    if (a.owner !== as) throw err(403, 'NOT_OWNER'); return a;
  };
  // 실행 기록 한 줄의 상태: 도는 중 = 대화의 실행 상태 그대로 · 끝났으면 그 줄의 ended · 시작 실패·놓침은 그것
  const view = (d, a) => {
    const c = (d.convs || []).find((x) => x.id === a.convId), r = c?.run;
    const runs = a.runs.map((x) => {
      const live = x.planId && r?.planId === x.planId, end = x.planId && !(live && (r.status === 'running' || r.status === 'paused')) ? x.ended : null;
      return { at: x.at, status: end ? end.status : live ? r.status : x.status, ...(end ? { endedAt: end.at } : {}), convId: a.convId, planId: x.planId || null, ...(x.error ? { error: x.error } : {}) }; // error = 시작하지 못한 이유 (v19 U7: 기록 줄 툴팁)
    });
    return { id: a.id, title: a.title, agentId: a.agentId, convId: a.convId, when: whenOf(a.plan), enabled: a.enabled, runs, nextAt: a.enabled ? a.nextAt || null : null, plan: a.plan };
  };
  const nextIso = (a, at = now()) => { const n = a.enabled ? nextAfter(whenOf(a.plan), at, a.runs) : null; return n ? n.at.toISOString() : null; };

  // 만들기 (AI 제안 [적용] · 화면). plan은 checkAuto를 거친 것
  //   convId (Q8, 초안 화면): 초안 오른쪽에서 이미 시작한 일반 대화 → 그 대화가 전용 대화가 됨 (내 것 · 같은 agent · 사람이 여는 대화 · 다른 Automation 것 아님)
  async function create({ owner, agentId = null, title, plan, enabled = true, convId = null }) {
    const ck = checkAuto(plan); if (ck.error) throw err(400, 'INVALID_PLAN', ck.error);
    const d0 = await loadDomainStore();
    if (agentId && !(d0.agents || []).some((x) => x.id === agentId && x.owner === owner)) throw err(400, 'INVALID_AGENT', '내 agent가 아님: ' + agentId);
    const okConv = (d) => { const c = (d.convs || []).find((x) => x.id === convId); return c && c.owner === owner && !c.workflowId && (c.projectId || null) === (agentId || null) && surfaceOf(c) === 'agent' && !(d.automations || []).some((a) => a.convId === convId) && c; };
    if (convId && !okConv(d0)) throw err(400, 'INVALID_CONV');
    const name = String(title || '').trim().slice(0, 60) || 'Automation';
    const id = makeId(), cid = convId || (await workspace.newConv(owner, agentId, name.slice(0, 30), { automationId: id, surface: 'automation' })).id; // 전용 대화 (surface automation: 기본 대화 목록 API에는 없음, 화면 최근 대화가 따로 읽음)
    const t = now().toISOString(), a = { id, owner, agentId, convId: cid, title: name, plan: ck.plan, enabled: enabled !== false, createdAt: t, updatedAt: t, runs: [] };
    a.nextAt = nextIso(a);
    await mutateDomain((d) => {
      if (convId) { const c = okConv(d); if (!c) throw err(400, 'INVALID_CONV'); c.surface = 'automation'; c.automationId = id; }
      (d.automations ||= []).push(a);
    });
    event();
    const rules = a.plan.nodes.find((n) => n.kind === 'start')?.when?.rules || [];
    capture('automation_created', { every: ['day', 'week', 'date', 'interval'].includes(rules[0]?.every) ? rules[0].every : 'none', rules: rules.length, steps: a.plan.nodes.filter((n) => n.kind === 'step').length }); // 통계 (제목·글 없음)
    return view(await loadDomainStore(), a);
  }
  async function list(as, agentId = null) {
    const d = await loadDomainStore();
    return autos(d).filter((a) => a.owner === as && (!agentId || a.agentId === agentId)).map((a) => view(d, a));
  }
  // 고치기: enabled · when (시작점) · title · plan (완성본 전체: AI 제안 [적용] · Automation 화면 [저장])
  async function update(id, as, patch) {
    let out;
    await mutateDomain((d) => {
      const a = own(d, id, as);
      if (patch.plan !== undefined || patch.when !== undefined) {
        const ck = checkAuto(patch.plan !== undefined ? patch.plan : a.plan, patch.when);
        if (ck.error) throw err(400, 'INVALID_PLAN', ck.error);
        a.plan = ck.plan;
      }
      if (typeof patch.title === 'string' && patch.title.trim()) a.title = patch.title.trim().slice(0, 60);
      if (typeof patch.enabled === 'boolean') a.enabled = patch.enabled;
      a.updatedAt = now().toISOString(); a.nextAt = nextIso(a);
      out = a;
    });
    event();
    return view(await loadDomainStore(), out);
  }
  // workflow 파일을 밖에서 바꿈 (v19 B2, server/artwatch.mjs): 그 묶음(agent id | null)의 파일을 다시 읽어 맞춤 (저장소 rescanWfs)
  //   원본 나눔: 파일 = 제목·workflow·언제 / 기록(automations.json) = 켜짐·다음 실행·실행 기록 → 손으로 넣은 파일 = 기록이 없음 = 꺼진 Automation · 고친 파일 = 다음 실행 시각을 다시 셈
  //   디스크와 기록이 같으면(Acora 자신의 쓰기) 아무것도 안 함
  async function filesChanged(groups) {
    await loadDomainStore();
    if (!store?.wfsDiffer(groups)) return false;
    const made = [];
    const { result } = await mutateDomain((d) => {
      const t = now().toISOString();
      const make = (x, parent) => { const a = { id: x.id || makeId(), owner: (d.agents || []).find((y) => y.id === parent)?.owner || d.people?.[0]?.handle, agentId: parent, convId: null, title: x.title, plan: x.plan, enabled: false, createdAt: t, updatedAt: t, runs: [] }; made.push(a.id); return a; };
      const ids = store.rescanWfs(d, groups, make);
      for (const a of autos(d)) if (ids.includes(a.id)) { a.updatedAt = t; a.nextAt = nextIso(a); }
      return ids;
    });
    if (!result.length) return false;
    for (const id of made) { // 전용 대화 = 만들기(create)와 같음
      const a = autos(await loadDomainStore()).find((x) => x.id === id); if (!a) continue;
      const conv = await workspace.newConv(a.owner, a.agentId, String(a.title).slice(0, 30), { automationId: id, surface: 'automation' });
      await mutateDomain((d) => { const x = autos(d).find((y) => y.id === id); if (x && !x.convId) x.convId = conv.id; });
    }
    event();
    return true;
  }
  // 지우기 (E1): 기록을 빼고 전용 대화도 '대화 지우기 함수'(workspace.deleteConv, B3a)로 지움 (도는 실행도 멈춤). 대화가 이미 없으면 넘어감
  async function remove(id, as) {
    const a = (await mutateDomain((d) => { const x = own(d, id, as); d.automations = d.automations.filter((y) => y.id !== id); return x; })).result; // 먼저 기록을 빼서 예약이 그 사이 새 대화를 만들지 않게
    try { if (a.convId) await workspace.deleteConv(a.convId, a.owner, { owned: true }).catch((e) => { if (e.statusCode !== 404) throw e; }); }
    finally { event(); } // 알림은 다 지운 뒤 한 번 (화면이 지우기 응답보다 먼저 '없어짐'을 보지 않게)
  }
  // 실행 = 전용 대화에 plan 보내기 (채팅과 같은 길). 대화가 지워졌으면 새로 만듦. 실패도 runs에 남김. rule = 부른 규칙 열쇠 (예약일 때만)
  async function run(a, at = now(), rule = null, slot = null, sig = null) { // sig = 훅 신호 (그 신호에 맞는 시작점부터, 단계 글에 '시작 신호') // slot = 채운 칸 시각 (at = 실제로 돈 시각과 따로, 점검 G5: 늦게 돌아도 다음 칸이 안 밀림)
    let convId = a.convId, status = 'started', planId = null, error = null;
    try {
      const d = await loadDomainStore();
      if (!(d.convs || []).some((c) => c.id === convId)) convId = (await workspace.newConv(a.owner, a.agentId, a.title.slice(0, 30), { automationId: a.id, surface: 'automation' })).id;
      planId = (await workspace.startPlan(convId, a.owner, a.plan, { automationId: a.id, from: sig ? hookStarts(a.plan, sig) : startsOf(a.plan, rule), ...(sig ? { signal: signalText(sig) } : {}) })).plan.id;
    } catch (e) { status = e.message === 'PLAN_RUNNING' ? 'busy' : 'error'; error = String(e.reason || e.message).slice(0, 200); }
    await mutateDomain((d) => { const x = autos(d).find((y) => y.id === a.id); if (x) { x.convId = convId; addRun(x, { at: at.toISOString(), ...(slot ? { slot } : {}), ...(sig ? { signal: sig.id } : {}), rule, planId, status, ...(error ? { error } : {}) }); if (rule) x.nextAt = nextIso(x, at); const c = planId && (d.convs || []).find((y) => y.id === convId); if (c?.run?.planId === planId && c.run.endedAt) markEnd(d, c, planId, c.run.status); } }); // 줄을 적기 전에 이미 끝난 실행 = 같은 함수로 끝 결과 // 다음 시각은 이 줄까지 넣고 다시 (24를 못 나누는 N시간 = 방금 돈 때부터)
    event();
    return { status, error, planId };
  }
  async function runNow(id, as) { const a = own(await loadDomainStore(), id, as); return run(a); }

  // 훅 신호 받기: 맞는 Automation(켜짐)마다 실행, late면 밀린 신호로. 같은 신호 id는 한 번만
  const hookEvent = () => broadcastSse({ type: 'HOOKS_UPDATED' });
  async function receive(sig, { late = false } = {}) {
    if (!sig || typeof sig.id !== 'string' || !sig.id || typeof sig.source !== 'string' || typeof sig.type !== 'string') throw err(400, 'INVALID_SIGNAL');
    const s = { id: sig.id.slice(0, 80), source: sig.source, type: sig.type, at: String(sig.at || now().toISOString()).slice(0, 40), ...(sig.db ? { db: String(sig.db).slice(0, 80) } : {}),
      ...(sig.page ? { page: { id: String(sig.page.id || '').slice(0, 80), ...(sig.page.title ? { title: String(sig.page.title).slice(0, 200) } : {}), ...(/^https:\/\//.test(sig.page.url || '') ? { url: String(sig.page.url).slice(0, 300) } : {}) } } : {}) };
    const { result: hits } = await mutateDomain((d) => {
      if ((d.hookSeen ||= []).includes(s.id)) return [];
      d.hookSeen = [s.id, ...d.hookSeen].slice(0, SEEN_MAX);
      const ids = autos(d).filter((a) => a.enabled && hookStarts(a.plan, s).length).map((a) => a.id);
      if (late && ids.length) d.hookPending = [...ids.map((id) => ({ id: `${s.id}~${id}`.slice(0, 120), automationId: id, signal: s, at: now().toISOString() })), ...(d.hookPending || [])].slice(0, PENDING_MAX);
      return ids;
    });
    if (late) { if (hits.length) hookEvent(); return { ran: [], pending: hits.length }; }
    const d = await loadDomainStore();
    for (const id of hits) { const a = autos(d).find((x) => x.id === id); if (a) await run(a, now(), null, null, s); }
    return { ran: hits, pending: 0 };
  }
  const ownPending = (d, id, as) => {
    const p = (d.hookPending || []).find((x) => x.id === id); if (!p) throw err(404, 'SIGNAL_NOT_FOUND');
    const a = autos(d).find((x) => x.id === p.automationId);
    if (a && a.owner !== as) throw err(403, 'NOT_OWNER'); return { p, a };
  };
  async function pending(as) {
    const d = await loadDomainStore();
    return (d.hookPending || []).map((p) => ({ p, a: autos(d).find((x) => x.id === p.automationId) })).filter(({ a }) => a && a.owner === as).map(({ p, a }) => ({ id: p.id, automationId: a.id, title: a.title, signal: p.signal, at: p.at }));
  }
  // 밀린 신호 실행·무시 = 목록에서 빼고 (실행이면 그 신호로 run). Automation이 지워졌으면 빼기만
  async function settle(id, as, go) {
    const { result: { p, a } } = await mutateDomain((d) => { const x = ownPending(d, id, as); d.hookPending = d.hookPending.filter((y) => y.id !== id); return x; });
    hookEvent();
    if (go && a) { const r = await run(a, now(), null, null, p.signal); if (r.status !== 'started') throw err(409, r.status === 'busy' ? 'PLAN_RUNNING' : 'RUN_FAILED', r.error || ''); }
  }

  // 예약 판정: 켜져 있고 언제가 있고 nextAt이 지났으면 실행 (5분 넘게 늦었으면 missed), 그 뒤 nextAt을 다음 칸으로
  async function tick(at = now()) {
    const due = [], missed = [];
    await mutateDomain((d) => {
      for (const a of autos(d)) {
        if (!a.enabled || !whenOf(a.plan)) { a.nextAt = null; continue; }
        if (!a.nextAt) { a.nextAt = nextIso(a, at); continue; }
        const t = Date.parse(a.nextAt); if (at.getTime() < t) continue;
        const rule = nextAfter(whenOf(a.plan), new Date(t - 1), a.runs)?.rule || null; // 그 시각을 낸 규칙 (따로 적어 두지 않고 다시 셈)
        if (at.getTime() - t > LATE_MS) { missed.push(a.id); addRun(a, { at: at.toISOString(), slot: new Date(t).toISOString(), rule, planId: null, status: 'missed' }); } else due.push([a.id, rule, t]);
        a.nextAt = nextIso(a, at);
      }
    });
    if (missed.length) event();
    const d = await loadDomainStore();
    for (const [id, rule, t] of due) { const a = autos(d).find((x) => x.id === id); if (a) await run(a, at, rule, new Date(t).toISOString()); }
    const limits = await workspace.limitTick?.(at) || []; // 한도 기다림 이어가기도 같은 시계 (v5 S3, workspace limitTick: 늦어도 건너뛰지 않음)
    return { ran: due.map(([id]) => id), missed, limits };
  }
  // 옛 데이터 (12-01 C): 시작 때 한 번, automations[].convId가 가리키는 대화 = surface 'automation' (지우지 않음, 이미 그렇면 안 씀)
  (async () => {
    const d = await loadDomainStore(), ids = new Set((d.automations || []).map((a) => a.convId));
    if ((d.convs || []).some((c) => ids.has(c.id) && c.surface !== 'automation'))
      await mutateDomain((dd) => { for (const c of dd.convs || []) if (ids.has(c.id)) c.surface = 'automation'; });
  })().catch((e) => console.error('[automations] surface', e.message));
  const timer = setInterval(() => tick().catch((e) => console.error('[automations] tick', e.message)), 20000);
  timer.unref?.();

  async function route(req, res, url, { readJsonBody, sendJson }) {
    const p = url.pathname, M = req.method;
    if (p.startsWith('/api/hooks/')) {
      if (p === '/api/hooks/pending' && M === 'GET') { sendJson(res, 200, { ok: true, pending: await pending(url.searchParams.get('as') || '') }); return true; }
      if (p === '/api/hooks/_signal' && M === 'POST' && TEST_HOOKS) { const b = await readJsonBody(req); sendJson(res, 200, { ok: true, ...(await receive(b.signal, { late: !!b.late })) }); return true; }
      const h = p.match(/^\/api\/hooks\/pending\/([\w.~:-]{1,120})\/(run|ignore)$/);
      if (h && M === 'POST') { humanOnly(req); const b = await readJsonBody(req); await settle(h[1], b.as, h[2] === 'run'); sendJson(res, 200, { ok: true }); return true; }
      return false;
    }
    if (!p.startsWith('/api/automations')) return false;
    if (p === '/api/automations' && M === 'GET') {
      const d = await loadDomainStore(), as = url.searchParams.get('as') || '';
      if (!(d.people || []).some((x) => x.handle === as)) throw err(400, 'INVALID_AS');
      sendJson(res, 200, { ok: true, automations: await list(as, url.searchParams.get('agent') || null) }); return true;
    }
    // 사람이 만들기 (v19 U9, Automation 화면 [만들기] → 초안 [저장]): POST /api/automations {as, title(1~60자), plan, agentId?, convId?} → 201 {ok, automation} (convId = 초안 오른쪽 대화, 400 INVALID_CONV). 검사 = 제안 [적용]과 같은 create·checkAuto (저장 형식·검사 하나)
    if (p === '/api/automations' && M === 'POST') {
      humanOnly(req); const b = await readJsonBody(req), d = await loadDomainStore();
      if (!(d.people || []).some((x) => x.handle === b.as)) throw err(400, 'INVALID_AS');
      if (typeof b.title !== 'string' || !b.title.trim()) throw err(400, 'INVALID_TITLE', t('automations.err.titleNeeded'));
      sendJson(res, 201, { ok: true, automation: await create({ owner: b.as, agentId: typeof b.agentId === 'string' && b.agentId ? b.agentId : null, title: b.title, plan: b.plan, convId: typeof b.convId === 'string' && b.convId ? b.convId : null }) }); return true;
    }
    if (p === '/api/automations/_tick' && M === 'POST' && TEST_HOOKS) {
      const b = await readJsonBody(req); sendJson(res, 200, { ok: true, ...(await tick(b.now ? new Date(b.now) : now())) }); return true;
    }
    const m = p.match(/^\/api\/automations\/([\w-]{1,60})(\/run)?$/);
    if (!m) return false;
    if (M === 'PUT' && !m[2]) {
      humanOnly(req); const b = await readJsonBody(req);
      if (b.when !== undefined && cleanWhen(b.when) === undefined) throw err(400, 'INVALID_WHEN', t('automations.err.invalidWhen'));
      sendJson(res, 200, { ok: true, automation: await update(m[1], b.as, { enabled: b.enabled, when: b.when, title: b.title, plan: b.plan }) }); return true;
    }
    if (M === 'POST' && m[2]) {
      humanOnly(req); const b = await readJsonBody(req), r = await runNow(m[1], b.as);
      if (r.status !== 'started') throw err(409, r.status === 'busy' ? 'PLAN_RUNNING' : 'RUN_FAILED', r.error || '');
      sendJson(res, 200, { ok: true, planId: r.planId }); return true;
    }
    if (M === 'DELETE' && !m[2]) {
      humanOnly(req); const b = await readJsonBody(req);
      await remove(m[1], b.as); sendJson(res, 200, { ok: true }); return true;
    }
    return false;
  }

  return { create, list, update, remove, runNow, tick, filesChanged, receive, pending, route };
}
