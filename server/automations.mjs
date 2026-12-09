// Automation (11-28 C3, docs/specs/workflow-quote-v0.md 빌드 계획 v2) = 시작점에 '언제'가 걸린 workflow. 따로 된 그래프·실행기 없음
// - 저장: d.automations = [{id, owner, agentId, convId, title, plan, enabled, createdAt, updatedAt, nextAt, runs:[{at, rule, planId|null, status:'started'|'busy'|'error'|'missed', error?, ended?:{at, status}}]}]
//   runs = 실행 기록, 최근 것이 앞 (12-07, 최근 RUNS_DAYS일 · 개수 상한 없음). rule = 그 실행을 부른 규칙 열쇠 (지금 실행은 없음). 끝 결과 = 그 줄의 ended (workspace endRun이 onRunEnd로 알림)
//   plan = shared/plan.mjs 규격 그대로 (언제 = 시작점 when). convId = 이 Automation 전용 대화 (conv.surface 'automation' = 대화 목록에 안 나옴, 12-01 C)
// - 실행 = 채팅과 같은 실행기: 정해진 때 전용 대화에 plan을 보냄 (workspace.startPlan = POST /api/convs/:id/plan과 같은 길)
//   따로 된 무인 규칙 없음 (도구 범위·확인 건너뛰기·대기열·자원 검사 없음). 승인은 평소 Claude Code 흐름 (기다리다 끝나면 그 실행은 실패)
// - 예약: 앱이 켜져 있을 때만, 20초마다. 5분 넘게 늦은 예약(앱이 꺼져 있었음)은 늦게 돌리지 않고 runs에 'missed'
//   같은 시계로 한도 기다림 이어가기도 판정 (v5 S3, workspace.limitTick)
// API (주인만. 바꾸기는 사람만 = humanOnly)
//   GET    /api/automations?as=&agent= → {ok, automations:[{id, title, agentId, convId, when, enabled, runs:[{at, status, endedAt?, convId, planId|null}], nextAt|null, plan}]}
//   PUT    /api/automations/:id {as, enabled?, when?, title?, plan?} → {ok, automation}   plan = workflow 전체 (Automation 화면 [저장], A3). 검사 = 제안 [적용]과 같은 checkAuto (update)
//     도는 실행은 그대로: 실행 = 보낼 때 대화에 복사된 plan (workspace.startPlan), 고친 workflow는 다음 실행부터
//   POST   /api/automations/:id/run {as} → {ok} (지금 실행)
//   DELETE /api/automations/:id {as} → {ok} (전용 대화도 지움, E1)
//   SSE {type:'AUTOMATIONS_UPDATED'}
//   시험 전용 (ACORA_TEST_HOOKS=1 또는 WORKFLOW_TEST_HOOKS=1): POST /api/automations/_tick {now} → 가짜 시각으로 예약 판정
import crypto from 'node:crypto';
import { checkPlan, cleanWhen, whenText, emptyBlanks } from '../shared/plan.mjs';
import { humanOnly } from './uisecret.mjs';
import { t } from '../shared/i18n/index.mjs';
import { capture } from './telemetry.mjs'; // 익명 사용 통계

const TEST_HOOKS = process.env.ACORA_TEST_HOOKS === '1' || process.env.WORKFLOW_TEST_HOOKS === '1';
const RUNS_DAYS = 7; // 실행 기록 보관 (at 기준, 12-07)
const LATE_MS = 5 * 60 * 1000; // 이보다 늦은 예약은 건너뜀 (앱이 꺼져 있던 동안)
const makeId = () => `AUTO-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
const err = (code, msg, reason) => Object.assign(new Error(msg), { statusCode: code, ...(reason ? { reason } : {}) });

// 다음 예약 시각 (로컬 시각, now 다음, 12-07 n8n Schedule Trigger 방식) → {at: Date, rule: 규칙 열쇠} | null. 규칙마다 따로 셈 → 가장 이른 것
//   규칙 열쇠 = JSON.stringify(규칙) (고치면 새 규칙 = 새로 셈). 매주 days = 1~7 (월=1)
//   N시간마다: N이 24를 나누면 매일 0시부터 N시간 칸의 m분 · 못 나누면 그 규칙으로 마지막으로 돈 때(runs에서 rule이 같은 첫 줄)의 시 + N시간씩 (0시에 안 끊김), 기록에 없으면 다음 m분
const HOUR = 3600000;
const ruleKey = (r) => JSON.stringify(r);
function nextOfRule(r, now, runs) {
  const t = now.getTime(), Y = now.getFullYear(), M = now.getMonth(), D = now.getDate();
  if (r.every === 'hours') {
    if (24 % r.n === 0) { for (let h = 0; h <= 48; h += r.n) { const c = new Date(Y, M, D, h, r.m); if (c.getTime() > t) return c; } return null; }
    const last = (runs || []).find((x) => x.rule === ruleKey(r));
    if (!last) { for (let h = now.getHours(); ; h++) { const c = new Date(Y, M, D, h, r.m); if (c.getTime() > t) return c; } }
    const l = new Date(last.at); let c = new Date(l.getFullYear(), l.getMonth(), l.getDate(), l.getHours(), r.m).getTime(); // 돈 시의 m분에 맞춤 (판정이 몇 초 늦어도 밀리지 않게)
    c += Math.max(1, Math.floor((t - c) / (r.n * HOUR)) + 1) * r.n * HOUR;
    return new Date(c);
  }
  const [h, m] = r.at.split(':').map(Number);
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
export const whenOf = (plan) => cleanWhen(plan?.nodes?.find((n) => n.kind === 'start')?.when) || null; // 저장본은 새 모양만 (옛 저장본은 시작 때 데이터 버전 올리기가 옮김). cleanWhen = 같은 검사 한 곳
// Automation용 검사: 언제가 꼭 있어야 함. 시작점 없는 plan은 옛 규칙으로 시작점을 붙인 뒤 when을 얹음
export function checkAuto(rawPlan, when) {
  const w = when === undefined ? undefined : cleanWhen(when);
  if (w === undefined && when !== undefined) return { error: '언제(when) 형식이 틀림', field: 'when' }; // field = 틀린 칸 (도구 오류 글이 그 칸의 기대 형식을 붙임, apptools withShape)
  const ck = checkPlan(rawPlan); if (ck.error) return { ...ck, field: 'plan' };
  const plan = w === undefined ? ck.plan : { ...ck.plan, nodes: ck.plan.nodes.map((n) => (n.kind === 'start' ? (w ? { ...n, when: w } : (({ when: _, ...x }) => x)(n)) : n)) };
  if (!whenOf(plan)) return { error: '언제(when)가 없음: 매일·매주·N시간마다 중 하나를 정한다', field: 'when' };
  const eb = emptyBlanks(plan); // 무인 실행에 물을 사람 없음 (v6 U7g): 빈칸(필수)이 비면 등록 막음
  if (eb.length) return { error: `빈칸(필수)이 비어 있음: ${eb.map((x) => x.label).join(', ')}. Automation은 빈칸(필수)을 다 채워야 한다 (비워도 되는 칸은 빈칸(선택) = optional true)`, field: 'plan' };
  return { plan };
}

export function createAutomations({ loadDomainStore, mutateDomain, broadcastSse, workspace, now = () => new Date() }) {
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
      return { at: x.at, status: end ? end.status : live ? r.status : x.status, ...(end ? { endedAt: end.at } : {}), convId: a.convId, planId: x.planId || null };
    });
    return { id: a.id, title: a.title, agentId: a.agentId, convId: a.convId, when: whenOf(a.plan), enabled: a.enabled, runs, nextAt: a.enabled ? a.nextAt || null : null, plan: a.plan };
  };
  const nextIso = (a, at = now()) => { const n = a.enabled ? nextAfter(whenOf(a.plan), at, a.runs) : null; return n ? n.at.toISOString() : null; };

  // 만들기 (AI 제안 [적용] · 화면). plan은 checkAuto를 거친 것
  async function create({ owner, agentId = null, title, plan, enabled = true }) {
    const ck = checkAuto(plan); if (ck.error) throw err(400, 'INVALID_PLAN', ck.error);
    const d0 = await loadDomainStore();
    if (agentId && !(d0.agents || []).some((x) => x.id === agentId && x.owner === owner)) throw err(400, 'INVALID_AGENT', '내 agent가 아님: ' + agentId);
    const name = String(title || '').trim().slice(0, 60) || 'Automation';
    const id = makeId(), conv = await workspace.newConv(owner, agentId, name.slice(0, 30), { automationId: id, surface: 'automation' }); // 전용 대화 (대화 목록에 안 나옴, Automation 화면 오른쪽에서만)
    const t = now().toISOString(), a = { id, owner, agentId, convId: conv.id, title: name, plan: ck.plan, enabled: enabled !== false, createdAt: t, updatedAt: t, runs: [] };
    a.nextAt = nextIso(a);
    await mutateDomain((d) => { (d.automations ||= []).push(a); });
    event();
    const rules = a.plan.nodes.find((n) => n.kind === 'start')?.when?.rules || [];
    capture('automation_created', { every: ['day', 'week', 'hours'].includes(rules[0]?.every) ? rules[0].every : 'none', rules: rules.length, steps: a.plan.nodes.filter((n) => n.kind === 'step').length }); // 통계 (제목·글 없음)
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
  // 지우기 (E1): 기록을 빼고 전용 대화도 '대화 지우기 함수'(workspace.deleteConv, B3a)로 지움 (도는 실행도 멈춤). 대화가 이미 없으면 넘어감
  async function remove(id, as) {
    const a = (await mutateDomain((d) => { const x = own(d, id, as); d.automations = d.automations.filter((y) => y.id !== id); return x; })).result; // 먼저 기록을 빼서 예약이 그 사이 새 대화를 만들지 않게
    try { if (a.convId) await workspace.deleteConv(a.convId, a.owner, { owned: true }).catch((e) => { if (e.statusCode !== 404) throw e; }); }
    finally { event(); } // 알림은 다 지운 뒤 한 번 (화면이 지우기 응답보다 먼저 '없어짐'을 보지 않게)
  }
  // 실행 = 전용 대화에 plan 보내기 (채팅과 같은 길). 대화가 지워졌으면 새로 만듦. 실패도 runs에 남김. rule = 부른 규칙 열쇠 (예약일 때만)
  async function run(a, at = now(), rule = null) {
    let convId = a.convId, status = 'started', planId = null, error = null;
    try {
      const d = await loadDomainStore();
      if (!(d.convs || []).some((c) => c.id === convId)) convId = (await workspace.newConv(a.owner, a.agentId, a.title.slice(0, 30), { automationId: a.id, surface: 'automation' })).id;
      planId = (await workspace.startPlan(convId, a.owner, a.plan, { automationId: a.id })).plan.id;
    } catch (e) { status = e.message === 'PLAN_RUNNING' ? 'busy' : 'error'; error = String(e.reason || e.message).slice(0, 200); }
    await mutateDomain((d) => { const x = autos(d).find((y) => y.id === a.id); if (x) { x.convId = convId; addRun(x, { at: at.toISOString(), rule, planId, status, ...(error ? { error } : {}) }); if (rule) x.nextAt = nextIso(x, at); const c = planId && (d.convs || []).find((y) => y.id === convId); if (c?.run?.planId === planId && c.run.endedAt) markEnd(d, c, planId, c.run.status); } }); // 줄을 적기 전에 이미 끝난 실행 = 같은 함수로 끝 결과 // 다음 시각은 이 줄까지 넣고 다시 (24를 못 나누는 N시간 = 방금 돈 때부터)
    event();
    return { status, error };
  }
  async function runNow(id, as) { const a = own(await loadDomainStore(), id, as); return run(a); }

  // 예약 판정: 켜져 있고 언제가 있고 nextAt이 지났으면 실행 (5분 넘게 늦었으면 missed), 그 뒤 nextAt을 다음 칸으로
  async function tick(at = now()) {
    const due = [], missed = [];
    await mutateDomain((d) => {
      for (const a of autos(d)) {
        if (!a.enabled || !whenOf(a.plan)) { a.nextAt = null; continue; }
        if (!a.nextAt) { a.nextAt = nextIso(a, at); continue; }
        const t = Date.parse(a.nextAt); if (at.getTime() < t) continue;
        const rule = nextAfter(whenOf(a.plan), new Date(t - 1), a.runs)?.rule || null; // 그 시각을 낸 규칙 (따로 적어 두지 않고 다시 셈)
        if (at.getTime() - t > LATE_MS) { missed.push(a.id); addRun(a, { at: at.toISOString(), rule, planId: null, status: 'missed' }); } else due.push([a.id, rule]);
        a.nextAt = nextIso(a, at);
      }
    });
    if (missed.length) event();
    const d = await loadDomainStore();
    for (const [id, rule] of due) { const a = autos(d).find((x) => x.id === id); if (a) await run(a, at, rule); }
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
    if (!p.startsWith('/api/automations')) return false;
    if (p === '/api/automations' && M === 'GET') {
      const d = await loadDomainStore(), as = url.searchParams.get('as') || '';
      if (!(d.people || []).some((x) => x.handle === as)) throw err(400, 'INVALID_AS');
      sendJson(res, 200, { ok: true, automations: await list(as, url.searchParams.get('agent') || null) }); return true;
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
      sendJson(res, 200, { ok: true }); return true;
    }
    if (M === 'DELETE' && !m[2]) {
      humanOnly(req); const b = await readJsonBody(req);
      await remove(m[1], b.as); sendJson(res, 200, { ok: true }); return true;
    }
    return false;
  }

  return { create, list, update, remove, runNow, tick, route, quit: () => clearInterval(timer), whenText };
}
