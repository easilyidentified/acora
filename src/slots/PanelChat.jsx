import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { api, q, when, onSse, stopTask } from './awUtil.js';
import { ChevronRight, Clock, Plus, Square, X } from 'lucide-react';
import { cn } from 'cn';
import { Tip } from '@/components/Tip';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { IB, MENU } from './ArtTools.jsx';
import { StatusMark } from '../status.jsx';
import ChatMessage, { stepText, isSay, stepOf, StepRow, StepSay, STEP_LI, STEP_OL, STEP_MARK, MSG, BUBBLE, STEPS_HEAD } from './ChatMessage.jsx';
import { termLabel } from '../../shared/terms.mjs';
import { PlanEditor, PlanStrip, PlanMsg, PlanPauseCard, usePlanTestConv, useConvPlans, planFirsts, loadPlanDraft, pastePlanDraft, PLAN_ERR } from './Plan.jsx';
import Composer from './Composer.jsx';
import ApprovalCard from './ApprovalCard.jsx';
import QuestionCard, { withAnswered, isQuestion } from './QuestionCard.jsx';
import ProposalCard from './ProposalCard.jsx';
import WfStart from './WfStart.jsx';
import { useRise } from '../motion.js';
import { useStickToBottom } from './useStickToBottom.js';
import JumpBottom from './JumpBottom.jsx';
import { LimitLine } from './LimitLine.jsx'; // 한도 기다림 줄 (v5 S3)
import { t } from '../../shared/i18n/index.mjs';

/**
 * 오른쪽 패널 대화 (Workflow 편집기·아티팩트 보기 공용). 계약: docs/specs/batch-night-1.md [가]
 * - 대화 = 그 Workflow/아티팩트가 속한 agent의 일반 대화(conv). 대화 목록·agent 화면·최근 대화에 보임
 * - 왼쪽 위 시계 버튼: 이 agent의 대화 목록(GET /api/convs 중 projectId 같은 것) → 골라 이어 하기 · '새 대화'(보낼 때 만듦)
 *   이 패널(이 Workflow·아티팩트)에서 시작한 대화(conv.origin {kind:'wf'|'dash', id}, 아티팩트 전용 대화는 dashboardId)가 먼저, 나머지는 '모든 채팅 보기' 행을 눌러 펼침 (origin 없는 옛 대화는 나머지 쪽)
 * - 패널별 마지막 대화 기억: localStorage[storeKey] = convId | '-'(새 대화). 없으면 fallback()(아티팩트: 만든 대화 dashboard.convId) 또는 새 대화. 고른 대화가 없어졌거나 다른 agent 것 = 다음 차례
 * - head = 머리 내용 (시계 오른쪽): 쓰는 화면이 줌 (시안 h-54 · Automation = X 하나 · 아티팩트 = 아티팩트 제목 · X)
 * - fixed = 대화 id 하나로 고정 (Automation 화면 = 그 Automation 전용 대화, A3): 기억·시계 버튼 없음
 * - via = 보낸 화면 (서버 conv.surface, 없으면 agent). Automation 화면 = 'automation' → 전용 대화가 대화 목록에 안 나옴 그대로 (12-01 C)
 * - 보내는 말마다 ctx {kind:'wf'|'artifact'|'automation', id} → 서버가 세션에만 짧은 맥락을 붙임 (대화 기록 글에는 없음)
 * - 진행 한 줄 · 흘려보내는 부분 답 · 단계 N개 · 승인 카드 · 설정 제안 카드 [적용](ProposalCard): ConvPane과 같음
 * - 대기열·진행 한 줄·멈춤: docs/specs/batch-night-3.md [마] (아래 LiveLine·QueuedMsg, ConvPane도 씀. 멈춤 버튼은 입력칸 Composer)
 * 시험 고리 (localStorage 'acora.test' === '1'): window 'acora:test-msg' {convId, msg} · 'acora:test-live' {convId, working?, steps?, partial?, approvals?, doing?, queue?}
 * apiRef.current = { send(text), jump(planId), convId, attach(part) } (Automation 실행 기록 줄 · 초안 저장 때 그 대화 · 아티팩트 코멘트 = 입력칸 인용 칩, 붙이는 길 acora:attach)
 *   새 대화(아직 없음)일 때 입력칸 열쇠 = 'pc.<storeKey>' (붙이는 길이 받을 곳)
 * - runs = [{at, planId}] (Automation 전용 대화, C3): 실행마다 덩이(section [data-run=planId]) + 가운데 날짜. jump = 그 덩이로 스크롤 + 1.2초 밝힘([data-flash])
 * 선택자: [data-pc][data-conv] · [data-pc-history] · (body) [data-pc-list] · [data-pc-new] · [data-pc-conv=id] · [data-pc-all] · [data-pc-input] · [data-pc-send]
 */
const testMode = () => { try { return localStorage.getItem('acora.test') === '1'; } catch { return false; } };
const readKey = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const writeKey = (k, v) => { try { localStorage.setItem(k, v); } catch { /* 저장소 못 씀 */ } };
const EMPTY = { conv: null, messages: [], approvals: [], working: false, steps: [], queue: [], doing: '' };

// ---- [마] 대화 화면·패널 공용 ----
// 뒤에서 도는 작업 (v14): 서버 bg = 엔진이 알려 준 목록 그대로. 칩 = 'n개', 누르면 줄마다 멈춤 (Claude /tasks의 멈춤과 같은 stop_task)
const BG_WORD = { local_bash: t('panelChat.bg.command'), local_agent: 'Sub Agent', local_workflow: 'Workflow', remote_agent: t('panelChat.bg.remoteAgent') };
export function BgTasks({ bg, convId, ME, flash }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState('');
  if (!bg?.length) return null;
  const stop = (id) => {
    setBusy(id);
    stopTask(convId, ME, id).then((d) => { if (!d?.stopped) flash?.(t('panelChat.stopTaskFail')); })
      .catch((e) => flash?.(t('panelChat.stopTaskFailReason', { v: e.reason || e.message }))).finally(() => setBusy(''));
  };
  return (
    <div data-k="aw-msg" className={MSG}>
      <div data-k={`${open ? 'open' : ''}`} className="-ml-2 flex flex-col gap-1" data-bg>
        <Tip label={open ? t('common.collapse') : t('panelChat.bg.listTip')}><button type="button" data-k="cm-live" className={STEPS_HEAD} data-bg-chip aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <StatusMark st={{ s: 'working' }} /><span>{t('panelChat.bg.count', { n: bg.length })}</span><ChevronRight className={cn('size-3.5 transition-transform snap', open && 'rotate-90')} />
        </button></Tip>
        {open && <ul className="m-0 ml-[17px] flex list-none flex-col gap-0.5 py-1 pl-4 text-[13px] text-ink-2 [box-shadow:inset_1.5px_0_0_var(--a-sel)]" data-bg-list>{bg.map((t_) => (
          <li key={t_.id} className="flex min-h-7 items-center gap-2" data-bg-task={t_.id}>
            <Tip label={[BG_WORD[t_.type] || t_.type, t_.description].filter(Boolean).join(' · ')}><span className="min-w-0 flex-1 truncate">{t_.description || BG_WORD[t_.type] || t_.type}</span></Tip>
            <Tip label={t('panelChat.bg.stop')}><button type="button" className="grid size-6 shrink-0 place-items-center rounded-md text-sub hover:bg-hover hover:text-err" data-bg-stop={t_.id} aria-label={t('panelChat.bg.stop')} disabled={busy === t_.id} onClick={() => stop(t_.id)}><Square className="size-2.5 fill-current" /></button></Tip>
          </li>))}</ul>}
      </div>
    </div>
  );
}
// 지금 턴이 도는가: working에는 뒤 작업도 들어감(목록·Bots '일하는 중') → 턴 없이 뒤 작업만이면 진행 줄·멈춤 버튼 없음 (Claude Esc = 턴만)
export const turnOn = (d) => !!d.working && !(d.bg?.length && !d.turn && !(d.queue || []).length);
// 입력칸 멈춤 = workflow 멈춤 (/plan/stop): 도는 동안 + 기다리는·확인 멈춘 동안도 (주인 12-14 S3 Q2). 멈춘 사이 내 말 턴이 돌면 그 턴만 멈춤
export const wfStopOn = (d) => { const s = d.conv?.run?.status; return s === 'running' || (s === 'paused' && !turnOn(d)); };

// 답하는 중 (시안 Steps 일하는 중): 이 턴의 단계를 펼친 채로. 끝난 단계 = 체크(실패 = X) · 지금 하는 일 = 도는 표시 + 서버 doing(쉬운 말)
//   doing이 없으면 마지막 단계, 그것도 없으면 '생각 중'. 끝나면 답 위 'N단계 마침' 한 줄로 접힘 (ChatMessage Steps)
export function LiveLine({ data }) {
  const tail = data.steps.at(-1), cur = tail && !isSay(tail) ? tail : null; // 마지막 도구 = 지금 하는 단계
  const done = cur ? data.steps.slice(0, -1) : data.steps;
  const now = data.doing || (cur ? stepText(cur) : '') || t('panelChat.live.thinking');
  return (
    <div data-k="aw-msg" className={MSG} data-live>
      <ol data-k="cm-live" className={STEP_OL} data-live-list aria-live="polite">
        {done.map((x, i) => { if (isSay(x)) return <StepSay key={i} x={x} />; const s = stepOf(x); return <StepRow key={i} x={s} mark={s.err ? STEP_MARK.failed : STEP_MARK.done} />; })}
        <li className={cn(STEP_LI, 'font-medium text-ink')}><span className="flex min-h-8 items-center gap-2.5"><span className="grid size-[15px] shrink-0 place-items-center">{STEP_MARK.running}</span><span className="min-w-0 truncate" data-live-step>{now}</span></span></li>
      </ol>
    </div>
  );
}
// 대기 중인 말 (답하는 중에 보낸 것): 흐린 말풍선 + 취소
export function QueuedMsg({ msg, convId, ME, flash, onDone }) {
  const cancel = () => api('DELETE', `/api/convs/${convId}/queue/${msg.id}?${q(ME)}`).then(onDone)
    .catch((e) => { flash(e.code === 'QUEUE_NOT_FOUND' ? t('panelChat.queue.alreadyAnswering') : t('panelChat.queue.cancelFail', { message: e.message })); onDone(); });
  return (
    <div data-k="aw-msg me" className="group/q flex items-center justify-end gap-1.5" data-queued={msg.id}>
      <Tip label={t('panelChat.queue.cancelSend')}><button type="button" className="grid size-[22px] place-items-center rounded-md text-sub opacity-60 transition-opacity snap group-hover/q:opacity-100 hover:bg-hover hover:text-ink focus-visible:opacity-100" data-queue-cancel aria-label={t('panelChat.queue.cancelSend')} onClick={cancel}><X className="size-3" /></button></Tip>
      <div data-k="aw-bubble" className={cn(BUBBLE, 'opacity-50')}>{msg.text}</div>
    </div>
  );
}
// 멈춤 (진행 중일 때 입력칸 옆): 지금 답만 멈춤, 대기열은 남음
// 메시지를 보통 글 / 대기 중으로 나눔
export const splitQueued = (msgs, queue = []) => [msgs.filter((m) => !queue.includes(m.id)), queue.map((id) => msgs.find((m) => m.id === id)).filter(Boolean)];

// 실행 덩이 (C3, 시안 Automation RunBlock): 그 실행의 첫 단계 글부터 다음 사람 말(단계 글 아님) 앞까지. runs 없으면 덩이 없음 하나
const RUN_BOX = 'flex flex-col gap-5 rounded-2xl transition-[background-color,box-shadow] duration-700 data-flash:bg-sel/60 data-flash:shadow-[0_0_0_10px_color-mix(in_srgb,var(--a-sel)_60%,transparent)]';
const planIdOf = (x) => x.m?.planStep?.planId || x.m?.planJudge?.planId || '';
function byRun(items, runs) {
  if (!runs?.length) return [{ items }];
  const at = new Map(runs.filter((r) => r.planId).map((r) => [r.planId, r.at])), seen = new Set(), out = [];
  let g = null;
  for (const x of items) {
    const pid = planIdOf(x);
    if (pid && at.has(pid) && !seen.has(pid)) { seen.add(pid); out.push((g = { run: { planId: pid, at: at.get(pid) }, items: [] })); }
    else if (g?.run && !pid && x.m?.authorType === 'human') out.push((g = { items: [] }));
    else if (!g) out.push((g = { items: [] }));
    g.items.push(x);
  }
  return out;
}

export default function PanelChat({ agentId, ctx, storeKey, fallback, fixed, via, ME, flash, placeholder, tip, head, apiRef, runs }) {
  const [convId, setConvId] = useState(null); // null = 정하는 중 · '' = 새 대화(보낼 때 만듦)
  const [data, setData] = useState(EMPTY);
  const [text, setText] = useState('');
  const [mode, setMode] = useState('text'); // 입력칸: 글 | 단계(계획 그리드, Plan.jsx)
  const [testMsgs, setTestMsgs] = useState([]);
  const [partial, setPartial] = useState('');
  const [list, setList] = useState(null); // 히스토리 목록 (열림이면 배열)
  const [allOpen, setAllOpen] = useState(false); // '모든 채팅 보기' 펼침
  const [scrollBox, toBottom, stuck] = useStickToBottom(); // 맨 아래에 붙어 있을 때만 따라감 (v4 R1)
  useEffect(() => { toBottom(); }, [convId, toBottom]); // 다른 대화로 바꿈 = 맨 아래부터
  const msgsBox = useRef(null);
  useRise(msgsBox, !!data.conv); // 새 메시지만 올라옴 (src/motion.js)
  const seq = useRef(0);

  // 대화 고르는 순서 하나 (v9 S5): 기억한 대화(사람이 고른 새 대화 '-' 포함) → fallback()(아티팩트 = 만든 대화) → 새 대화('' = 첫 말을 보낼 때 생김)
  //   지금 대화가 지워졌거나 다른 agent 것이면 다음 차례로 (from = 다음 차례 번호). stage = 지금 대화가 몇째 차례에서 왔나
  const stage = useRef(0), turn = useRef(0);
  const resolve = useCallback((from = 0) => {
    const n = ++turn.current, set = (s, id) => { if (n === turn.current) { stage.current = s; setConvId(id); } };
    if (fixed) { set(0, fixed); return; }
    const k = from <= 0 ? readKey(storeKey) : '';
    if (k) set(0, k === '-' ? '' : k);
    else if (from <= 1 && fallback) fallback().then((id) => set(id ? 1 : 2, id || '')).catch(() => set(2, ''));
    else set(2, '');
  }, [storeKey, fixed]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = useCallback((id) => { ++turn.current; stage.current = 0; setConvId(id); writeKey(storeKey, id || '-'); setList(null); setAllOpen(false); }, [storeKey]);
  const next = useCallback(() => { if (fixed) { pick(''); return; } if (stage.current === 0) writeKey(storeKey, ''); resolve(stage.current + 1); }, [fixed, pick, resolve, storeKey]);
  useEffect(() => { resolve(0); }, [resolve]);

  const load = useCallback(() => {
    const n = ++seq.current;
    if (!convId) { setData(EMPTY); setPartial(''); return Promise.resolve(); }
    return api('GET', `/api/convs/${convId}/messages?${q(ME)}`).then((d) => {
      if (n !== seq.current) return;
      if ((d.conv?.projectId || null) !== (agentId || null)) { next(); return; } // 다른 agent 대화(Workflow를 옮김 등) → 다음 차례
      setData(d); setPartial(d.working ? d.partial || '' : '');
    }).catch((e) => { if (n === seq.current && (e.status === 404 || e.status === 403)) next(); }); // 지운 대화 → 다음 차례
  }, [convId, ME, next, agentId]);
  useEffect(() => { setTestMsgs([]); load(); }, [load]);
  useEffect(() => {
    if (!testMode() || !convId) return undefined;
    const on = (e) => { const d = e.detail || {}; if (d.convId === convId && d.msg?.id) { setTestMsgs((l) => [...l, d.msg]); setPartial(''); } };
    const onLive = (e) => {
      const d = e.detail || {}; if (d.convId !== convId) return;
      if (typeof d.working === 'boolean' || Array.isArray(d.steps)) setData((x) => ({ ...x, ...(typeof d.working === 'boolean' ? { working: d.working } : {}), ...(Array.isArray(d.steps) ? { steps: d.steps } : {}) }));
      if (typeof d.doing === 'string' || Array.isArray(d.queue)) setData((x) => ({ ...x, ...(typeof d.doing === 'string' ? { doing: d.doing } : {}), ...(Array.isArray(d.queue) ? { queue: d.queue } : {}) }));
      if (typeof d.partial === 'string') setPartial(d.partial);
      if (d.working === false) setPartial('');
      if (Array.isArray(d.bg)) setData((x) => ({ ...x, bg: d.bg, turn: d.turn || '' }));
      if (Array.isArray(d.approvals)) setData((x) => ({ ...x, approvals: d.approvals }));
    };
    window.addEventListener('acora:test-msg', on); window.addEventListener('acora:test-live', onLive);
    return () => { window.removeEventListener('acora:test-msg', on); window.removeEventListener('acora:test-live', onLive); };
  }, [convId]);
  useEffect(() => onSse((m) => {
    if (!convId) return;
    if (m.type === 'CONV_DELTA' && m.convId === convId && typeof m.text === 'string') setPartial(m.text);
    if (m.type === 'CONV_UPDATED' && m.convId === convId) {
      if (m.messageId || !m.working || m.plan) load();
      else setData((d) => ({ ...d, working: m.working, steps: m.steps || [], queue: m.queue || [], doing: m.doing || '', turn: m.turn || '', bg: m.bg || [] }));
    }
    if (m.type === 'DOMAIN_MUTATED' && /^APPROVAL_/.test(m.mutation)) load();
  }), [convId, load]);

  // 이 패널이 시작한 대화 표시 (서버 conv.origin): 아티팩트 맥락 = dash
  const okind = { artifact: 'dash', wf: 'wf' }[ctx?.kind];
  const origin = ctx?.id && okind ? { kind: okind, id: ctx.id } : null;
  const mine = (c) => (c.origin ? c.origin.kind === origin.kind && c.origin.id === origin.id : origin.kind === 'dash' && c.dashboardId === origin.id);
  // 보내기: 새 대화면 그 agent 대화를 만든 뒤 보냄. ctx는 서버가 세션에만 붙임
  const post = async (t, parts = []) => {
    toBottom();
    let id = convId;
    if (!id) { id = (await api('POST', '/api/convs', { as: ME, projectId: agentId || null, ...(origin ? { origin } : {}) })).conv.id; pick(id); }
    await api('POST', `/api/convs/${id}/messages`, { as: ME, text: t, ...(parts.length ? { parts } : {}), ...(ctx ? { ctx } : {}), ...(via ? { via } : {}) });
    if (id === convId) { setData((d) => ({ ...d, working: true })); load(); }
  };
  // 계획 보내기: 새 대화면 만든 뒤 POST /api/convs/:id/plan. 필수 빈칸이 비면 시작 대신 빈칸 카드 {card} (v6 U7g, 대화 화면과 같음) · fromMsg = 그 카드
  const sendPlan = async (plan, fromMsg) => {
    toBottom();
    try {
      let id = convId;
      if (!id) { id = (await api('POST', '/api/convs', { as: ME, projectId: agentId || null, ...(origin ? { origin } : {}) })).conv.id; pick(id); }
      const r = await api('POST', `/api/convs/${id}/plan`, { as: ME, plan, ...(fromMsg ? { fromMsg } : {}) });
      setMode('text'); if (id === convId) load();
      return r;
    } catch (err) { flash(err.reason || PLAN_ERR[err.code] || t('panelChat.sendFail', { message: err.message })); throw err; }
  };
  const plans = useConvPlans(convId ? data.conv : null, convId, ME);
  const stopPlan = () => api('POST', `/api/convs/${convId}/plan/stop`, { as: ME }).then(load).catch((e) => flash(t('panelChat.stopPlanFail', { message: e.message })));
  const planAct = (act, body = {}) => api('POST', `/api/convs/${convId}/plan/${act}`, { as: ME, ...body }).then(load).catch((e) => { flash(PLAN_ERR[e.code] || t('panelChat.sendFail', { message: e.message })); load(); throw e; });
  usePlanTestConv(convId, setData);
  // 실행 덩이로 (C3): 덩이가 아직 안 그려졌으면(방금 실행) 잠깐 기다림. 오른쪽 상자가 열리는 움직임(0.25초) 뒤에 스크롤
  const jump = (planId) => {
    let n = 0;
    const go = () => {
      const el = msgsBox.current?.querySelector(`[data-run="${CSS.escape(planId)}"]`);
      if (!el) { if (++n < 25) setTimeout(go, 200); return; }
      el.scrollIntoView({ block: 'start', behavior: 'smooth' }); el.dataset.flash = ''; setTimeout(() => delete el.dataset.flash, 1200);
    };
    setTimeout(go, 300);
  };
  useImperativeHandle(apiRef, () => ({ send: post, jump, convId, attach: (part) => window.dispatchEvent(new CustomEvent('acora:attach', { detail: { convId: convId || `pc.${storeKey}`, part } })) }));
  // workflow 부품 [가져오기] (S3): 이 패널 대화 캔버스에 붙여넣기 (대화가 아직 없으면 받지 않음 → 부품이 한 줄로 알림)
  const rootRef = useRef(null);
  useEffect(() => {
    const el = rootRef.current; if (!el || !convId) return undefined;
    const on = (e) => { const d = e.detail || {}; d.handled = true; pastePlanDraft(`pc:${storeKey}:${convId}`, d.plan); setMode('plan'); };
    el.addEventListener('acora-wf-import', on); return () => el.removeEventListener('acora-wf-import', on);
  }, [convId, storeKey]);
  // 대화 속 workflow 카드 [실행] (11-29 C6): 입력칸 보내기와 같은 sendPlan
  const runRef = useRef(); runRef.current = (plan) => sendPlan(plan);
  useEffect(() => {
    const el = rootRef.current; if (!el || !convId) return undefined;
    const on = (e) => { const d = e.detail || {}; d.handled = true; d.promise = runRef.current(d.plan); d.promise.catch(() => {}); };
    el.addEventListener('acora-wf-run', on); return () => el.removeEventListener('acora-wf-run', on);
  }, [convId]);
  const send = async (body, parts = []) => { // 입력칸(Composer): 글 + 첨부 조각 (11-28 S3)
    const t_ = String(body || '').trim(); if (!t_ && !parts.length) return;
    const typed = text; setText('');
    try { await post(t_, parts); } catch (err) { flash(t('panelChat.sendFail', { message: err.message })); setText(typed); return false; } // false = 실패 → Composer가 첨부를 둠
  };
  const stop = () => api('POST', `/api/convs/${convId}/stop`, { as: ME, ...(data.turn ? { turn: data.turn } : {}) }).catch((e) => flash(t('panelChat.stopPlanFail', { message: e.message })));
  const openList = () => {
    if (list) { setList(null); return; }
    setAllOpen(false);
    api('GET', `/api/convs?${q(ME)}`).then((d) => setList((d.convs || []).filter((c) => (c.projectId || null) === (agentId || null)))).catch((e) => flash(t('panelChat.listFail', { message: e.message })));
  };
  // acora: 링크 → 다른 탭 (지금 보는 아티팩트면 그대로)
  const onOpen = (kind, oid, extra) => {
    if (kind !== 'artifact' || (ctx && oid === ctx.id && ctx.kind === 'artifact')) return;
    window.dispatchEvent(new CustomEvent('mmp:open-dash', { detail: { id: oid, projectId: extra?.agentId || agentId } }));
  };
  const item = (x) => (x.q ? <QuestionCard key={x.q.id} a={x.q} as={ME} flash={flash} onDone={load} />
    : x.apv ? <ApprovalCard key={x.apv.id} a={x.apv} />
    : x.m.planStep || x.m.planJudge ? <PlanMsg key={x.m.id} msg={x.m} plans={plans} run={data.conv?.run} first={firsts.has(x.m.id)} />
    : x.m.proposal ? <div key={x.m.id} data-k="aw-msg" className={MSG} data-msg={x.m.id}><ProposalCard msg={x.m} ME={ME} onDone={load} /></div>
    : x.m.wfStart ? <div key={x.m.id} data-k="aw-msg" className={MSG} data-msg={x.m.id}><WfStart msg={x.m} conv={data.conv} onStart={sendPlan} onEdit={(plan) => { loadPlanDraft(`pc:${storeKey}:${convId}`, plan); setMode('plan'); }} /></div>
    : <ChatMessage key={x.m.id} msg={x.m} agentId={agentId} as={ME} onOpen={onOpen} onSaved={() => flash(t('panelChat.termDone', { termName: termLabel('artifact_save') }))} acts convId={convId} />);
  const pending = data.approvals.filter((a) => a.status === 'pending');
  const [shown, queued] = splitQueued([...data.messages, ...testMsgs], data.queue), firsts = planFirsts(shown);
  // 히스토리: 맥락 없으면 전부 위에 (펼침 행 없음)
  const [first, rest] = list && origin ? [list.filter(mine), list.filter((c) => !mine(c))] : [list || [], []];
  const ROW = 'h-8 gap-2 rounded-lg px-2 text-[13px] [&_svg]:text-sub';
  const row = (c) => (
    <DropdownMenuItem key={c.id} className={cn(ROW, c.id === convId && 'bg-sel')} aria-current={c.id === convId || undefined} data-pc-conv={c.id} onSelect={() => pick(c.id)}>
      <span className="min-w-0 flex-1 truncate">{c.title}</span><small className="shrink-0 text-[11.5px] text-faint">{when(c.updatedAt)}</small>
    </DropdownMenuItem>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col" ref={rootRef} data-pc data-conv={convId || ''} data-conv-view={convId || ''}>
      <div className="flex h-[54px] min-w-0 shrink-0 items-center gap-1.5 pr-3 pl-2">
        {!fixed && <DropdownMenu open={!!list} onOpenChange={(v) => { if (v) { if (!list) openList(); } else setList(null); }}>{/* 여는 단추에 툴팁 없음: 메뉴가 닫히며 초점이 돌아오면 툴팁이 떠서 남음 */}
          <DropdownMenuTrigger asChild>
            <button type="button" data-k="ib" className={IB} data-pc-history aria-label={t('panelChat.history')} onClick={(e) => { if (!e.detail) openList(); }}><Clock strokeWidth={1.8} /></button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className={cn(MENU, 'max-h-[340px] w-[260px] p-1')} aria-label={t('panelChat.history')} data-pc-list>
            <DropdownMenuItem className={ROW} data-pc-new onSelect={() => pick('')}><Plus />{t('common.newChat')}</DropdownMenuItem>
            {first.length > 0 && <DropdownMenuSeparator className="bg-line" />}
            {first.map(row)}
            {rest.length > 0 && <>
              <DropdownMenuSeparator className="bg-line" />
              <Tip label={t('panelChat.otherChats', { n: rest.length })}><DropdownMenuItem className={cn(ROW, 'text-sub')} data-pc-all aria-expanded={allOpen} onSelect={(e) => { e.preventDefault(); setAllOpen((v) => !v); }}>
                <ChevronRight className={cn('transition-transform snap', allOpen && 'rotate-90')} />{t('panelChat.viewAllChats')}
              </DropdownMenuItem></Tip>
            </>}
            {allOpen && rest.map(row)}
          </DropdownMenuContent>
        </DropdownMenu>}
        {head}
      </div>
      <PlanStrip conv={convId ? data.conv : null} convId={convId} plans={plans} messages={convId ? [...data.messages, ...testMsgs] : []} onResume={() => planAct('resume').catch(() => {})} queued={data.queue?.length || 0} />
      <div data-k="aw-msgs-scroll" className="min-h-0 flex-1 overflow-auto" data-msgs-scroll ref={scrollBox}>
        <div data-k="aw-msgs" className="flex flex-col gap-5 px-4 py-5 [zoom:var(--msg-scale,1)]" data-msgs ref={msgsBox}>{/* 글 크기 = 테마 조절 (themePrefs). zoom 안은 화면 좌표가 어긋남 → 겹침창은 body에 */}
          {byRun(withAnswered(shown, data.approvals), runs).map((g) => (g.run
            ? <section key={`run:${g.run.planId}`} className={RUN_BOX} data-run={g.run.planId}><p className="m-0 text-center text-[12px] text-faint">{when(g.run.at)}</p>{g.items.map(item)}</section>
            : g.items.map(item)))}
          {pending.map((a) => (isQuestion(a) ? <QuestionCard key={a.id} a={a} as={ME} flash={flash} onDone={load} /> : <ApprovalCard key={a.id} a={a} as={ME} flash={flash} onDone={load} />))}
          {turnOn(data) && <LiveLine data={data} />}
          {turnOn(data) && partial && <ChatMessage live msg={{ id: 'partial', authorType: 'agent', text: partial }} agentId={agentId} as={ME} onOpen={onOpen} />}
          <PlanPauseCard conv={convId ? data.conv : null} onContinue={() => planAct('continue')} />
          <LimitLine conv={convId ? data.conv : null} ME={ME} flash={flash} />
          {queued.map((m) => <QueuedMsg key={m.id} msg={m} convId={convId} ME={ME} flash={flash} onDone={load} />)}
          <BgTasks bg={data.bg} convId={convId} ME={ME} flash={flash} />
        </div>
      </div>
      <JumpBottom stuck={stuck} working={turnOn(data)} onClick={toBottom} />
      <div className="shrink-0 px-3 pt-2 pb-3.5">
        <Composer convId={convId || null} attachKey={convId ? undefined : `pc.${storeKey}`} conv={data.conv} agent={null} started={(data.messages || []).length > 0} ME={ME} mode={mode} setMode={setMode} text={text} setText={setText} onSend={send} onStop={wfStopOn(data) ? stopPlan : stop} working={turnOn(data) || wfStopOn(data)}
          placeholder={placeholder} flash={flash} onChanged={load} history={(data.messages || []).filter((m) => m.authorType === 'human' && m.text).map((m) => ({ id: m.id, text: m.text }))} inputProps={{ 'data-pc-input': '', disabled: convId === null, title: tip }} sendProps={{ 'data-pc-send': '' }}
          planEditor={convId !== null ? <PlanEditor dkey={`pc:${storeKey}:${convId}`} onSend={sendPlan} /> : null} />
      </div>
    </div>
  );
}
