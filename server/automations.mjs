// Automation (11-28 C3, docs/specs/workflow-quote-v0.md 빌드 계획 v2) = 시작점에 '언제'가 걸린 workflow. 따로 된 그래프·실행기 없음
// - 저장: d.automations = [{id, owner, agentId, convId, title, plan, enabled, createdAt, updatedAt, nextAt, lastRun:{at, planId, status}|null}]
//   plan = shared/plan.mjs 규격 그대로 (언제 = 시작점 when). convId = 이 Automation 전용 대화 (conv.surface 'automation' = 대화 목록에 안 나옴, 12-01 C)
// - 실행 = 채팅과 같은 실행기: 정해진 때 전용 대화에 plan을 보냄 (workspace.startPlan = POST /api/convs/:id/plan과 같은 길)
//   따로 된 무인 규칙 없음 (도구 범위·확인 건너뛰기·대기열·자원 검사 없음). 승인은 평소 Claude Code 흐름 (기다리다 끝나면 그 실행은 실패)
// - 예약: 앱이 켜져 있을 때만, 20초마다. 5분 넘게 늦은 예약(앱이 꺼져 있었음)은 늦게 돌리지 않고 lastRun 'missed'
//   같은 시계로 한도 기다림 이어가기도 판정 (v5 S3, workspace.limitTick)
// API (주인만. 바꾸기는 사람만 = humanOnly)
//   GET    /api/automations?as=&agent= → {ok, automations:[{id, title, agentId, convId, when, enabled, lastRun:{at, status}|null, nextAt|null, plan}]}
//   PUT    /api/automations/:id {as, enabled?, when?, title?, plan?} → {ok, automation}   plan = workflow 전체 (Automation 화면 [저장], A3). 검사 = 제안 [적용]과 같은 checkAuto (update)
//     도는 실행은 그대로: 실행 = 보낼 때 대화에 복사된 plan (workspace.startPlan), 고친 workflow는 다음 실행부터
//   POST   /api/automations/:id/run {as} → {ok} (지금 실행)
//   DELETE /api/automations/:id {as} → {ok} (전용 대화도 지움, E1)
//   SSE {type:'AUTOMATIONS_UPDATED'}
//   시험 전용 (ACORA_TEST_HOOKS=1 또는 WORKFLOW_TEST_HOOKS=1): POST /api/automations/_tick {now} → 가짜 시각으로 예약 판정
import crypto from 'node:crypto';
import { checkPlan, cleanWhen, whenText, emptyBlanks } from '../shared/plan.mjs';
import { humanOnly } from './uisecret.mjs';

const TEST_HOOKS = process.env.ACORA_TEST_HOOKS === '1' || process.env.WORKFLOW_TEST_HOOKS === '1';
const LATE_MS = 5 * 60 * 1000; // 이보다 늦은 예약은 건너뜀 (앱이 꺼져 있던 동안)
const makeId = () => `AUTO-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
const err = (code, msg, reason) => Object.assign(new Error(msg), { statusCode: code, ...(reason ? { reason } : {}) });

// 다음 예약 시각 (로컬 시각, now 다음). 매주 days = 1~7 (월=1)
//   N시간마다 = 매일 0시부터 N시간 칸의 시작 (N이 24를 나누지 않으면 0시에 다시 시작, 옛 Automation과 같음)
const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export function nextAfter(w, now) {
  if (!w) return null;
  const t = now.getTime();
  if (w.every === 'hours') {
    for (let day = midnight(now), i = 0; i < 3; i++, day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1))
      for (let k = 0; k * w.n < 24; k++) { const c = new Date(day.getFullYear(), day.getMonth(), day.getDate(), k * w.n); if (c.getTime() > t) return c; }
    return null;
  }
  const [h, m] = w.at.split(':').map(Number);
  for (let i = 0; i < 8; i++) {
    const c = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, h, m);
    if (c.getTime() > t && (w.every === 'day' || w.days.includes(((c.getDay() + 6) % 7) + 1))) return c;
  }
  return null;
}
export const whenOf = (plan) => plan?.nodes?.find((n) => n.kind === 'start')?.when || null;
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
  const own = (d, id, as) => {
    if (!(d.people || []).some((p) => p.handle === as)) throw err(400, 'INVALID_AS');
    const a = (d.automations || []).find((x) => x.id === id); if (!a) throw err(404, 'AUTOMATION_NOT_FOUND');
    if (a.owner !== as) throw err(403, 'NOT_OWNER'); return a;
  };
  const view = (d, a) => {
    const c = (d.convs || []).find((x) => x.id === a.convId), r = c?.run;
    const status = a.lastRun && r && r.planId === a.lastRun.planId ? r.status : a.lastRun?.status; // 지금 도는 것은 대화의 실행 상태 그대로
    return { id: a.id, title: a.title, agentId: a.agentId, convId: a.convId, when: whenOf(a.plan), enabled: a.enabled, lastRun: a.lastRun ? { at: a.lastRun.at, status } : null, nextAt: a.enabled ? a.nextAt || null : null, plan: a.plan };
  };
  const nextIso = (a, at = now()) => { const n = a.enabled ? nextAfter(whenOf(a.plan), at) : null; return n ? n.toISOString() : null; };

  // 만들기 (AI 제안 [적용] · 화면). plan은 checkAuto를 거친 것
  async function create({ owner, agentId = null, title, plan, enabled = true }) {
    const ck = checkAuto(plan); if (ck.error) throw err(400, 'INVALID_PLAN', ck.error);
    const d0 = await loadDomainStore();
    if (agentId && !(d0.agents || []).some((x) => x.id === agentId && x.owner === owner)) throw err(400, 'INVALID_AGENT', '내 agent가 아님: ' + agentId);
    const name = String(title || '').trim().slice(0, 60) || 'Automation';
    const id = makeId(), conv = await workspace.newConv(owner, agentId, name.slice(0, 30), { automationId: id, surface: 'automation' }); // 전용 대화 (대화 목록에 안 나옴, Automation 화면 오른쪽에서만)
    const t = now().toISOString(), a = { id, owner, agentId, convId: conv.id, title: name, plan: ck.plan, enabled: enabled !== false, createdAt: t, updatedAt: t, lastRun: null };
    a.nextAt = nextIso(a);
    await mutateDomain((d) => { (d.automations ||= []).push(a); });
    event();
    return view(await loadDomainStore(), a);
  }
  async function list(as, agentId = null) {
    const d = await loadDomainStore();
    return (d.automations || []).filter((a) => a.owner === as && (!agentId || a.agentId === agentId)).map((a) => view(d, a));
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
  // 실행 = 전용 대화에 plan 보내기 (채팅과 같은 길). 대화가 지워졌으면 새로 만듦. 실패도 lastRun에 남김
  async function run(a, at = now()) {
    let convId = a.convId, status = 'started', planId = null, error = null;
    try {
      const d = await loadDomainStore();
      if (!(d.convs || []).some((c) => c.id === convId)) convId = (await workspace.newConv(a.owner, a.agentId, a.title.slice(0, 30), { automationId: a.id, surface: 'automation' })).id;
      planId = (await workspace.startPlan(convId, a.owner, a.plan, { automationId: a.id })).plan.id;
    } catch (e) { status = e.message === 'PLAN_RUNNING' ? 'busy' : 'error'; error = String(e.reason || e.message).slice(0, 200); }
    await mutateDomain((d) => { const x = (d.automations || []).find((y) => y.id === a.id); if (x) { x.convId = convId; x.lastRun = { at: at.toISOString(), planId, status, ...(error ? { error } : {}) }; } });
    event();
    return { status, error };
  }
  async function runNow(id, as) { const a = own(await loadDomainStore(), id, as); return run(a); }

  // 예약 판정: 켜져 있고 언제가 있고 nextAt이 지났으면 실행 (5분 넘게 늦었으면 missed), 그 뒤 nextAt을 다음 칸으로
  async function tick(at = now()) {
    const due = [], missed = [];
    await mutateDomain((d) => {
      for (const a of d.automations || []) {
        if (!a.enabled || !whenOf(a.plan)) { a.nextAt = null; continue; }
        if (!a.nextAt) { a.nextAt = nextIso(a, at); continue; }
        const t = Date.parse(a.nextAt); if (at.getTime() < t) continue;
        if (at.getTime() - t > LATE_MS) missed.push(a.id); else due.push(a.id);
        a.nextAt = nextIso(a, at);
      }
      for (const id of missed) { const a = d.automations.find((x) => x.id === id); a.lastRun = { at: at.toISOString(), planId: null, status: 'missed' }; }
    });
    if (missed.length) event();
    const d = await loadDomainStore();
    for (const id of due) { const a = (d.automations || []).find((x) => x.id === id); if (a) await run(a, at); }
    const limits = await workspace.limitTick?.(at) || []; // 한도 기다림 이어가기도 같은 시계 (v5 S3, workspace limitTick: 늦어도 건너뛰지 않음)
    return { ran: due, missed, limits };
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
      if (b.when !== undefined && cleanWhen(b.when) === undefined) throw err(400, 'INVALID_WHEN', '언제 형식이 틀렸어요.');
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
