import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { api, q, when, onSse, stopTask } from './awUtil.js';
import { IconChevron, IconClock, IconPlus, IconX } from './icons.jsx';
import { StatusMark } from '../status.jsx';
import ChatMessage, { stepText, lastTool, StepList } from './ChatMessage.jsx';
import { termLabel } from '../../shared/terms.mjs';
import { PlanEditor, PlanBar, PlanMsg, PlanPauseCard, usePlanTestConv, loadPlanDraft, pastePlanDraft, PLAN_ERR } from './Plan.jsx';
import Composer from './Composer.jsx';
import ApprovalCard from './ApprovalCard.jsx';
import QuestionCard, { withAnswered, isQuestion } from './QuestionCard.jsx';
import ProposalCard from './ProposalCard.jsx';
import WfStart from './WfStart.jsx';
import './artifactView.css';
import './panelChat.css';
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
 * - fixed = 대화 id 하나로 고정 (Automation 화면 = 그 Automation 전용 대화, A3): 기억·시계 버튼 없음
 * - via = 보낸 화면 (서버 conv.surface, 없으면 agent). Automation 화면 = 'automation' → 전용 대화가 대화 목록에 안 나옴 그대로 (12-01 C)
 * - 보내는 말마다 ctx {kind:'wf'|'artifact'|'automation', id} → 서버가 세션에만 짧은 맥락을 붙임 (대화 기록 글에는 없음)
 * - 진행 한 줄 · 흘려보내는 부분 답 · 단계 N개 · 승인 카드 · 설정 제안 카드 [적용](ProposalCard): ConvPane과 같음
 * - 대기열·진행 한 줄·멈춤: docs/specs/batch-night-3.md [마] (아래 LiveLine·QueuedMsg, ConvPane도 씀. 멈춤 버튼은 입력칸 Composer)
 * 시험 고리 (localStorage 'acora.test' === '1'): window 'acora:test-msg' {convId, msg} · 'acora:test-live' {convId, working?, steps?, partial?, approvals?, doing?, queue?}
 * apiRef.current = { send(text) } (아티팩트 메모 보내기용)
 * 선택자: [data-pc][data-conv] · [data-pc-history] · [data-pc-list] · [data-pc-new] · [data-pc-conv=id] · [data-pc-input] · [data-pc-send] · .pc-banner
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
    <div className="aw-msg">
      <div className={`cm-steps ${open ? 'open' : ''}`} data-bg>
        <button type="button" className="cm-live" data-bg-chip aria-expanded={open} title={open ? t('common.collapse') : t('panelChat.bg.listTip')} onClick={() => setOpen((o) => !o)}>
          <StatusMark st={{ s: 'working' }} /><span className="cm-live-t">{t('panelChat.bg.count', { n: bg.length })}</span><IconChevron size={12} />
        </button>
        {open && <ul className="bg-list" data-bg-list>{bg.map((t_) => (
          <li key={t_.id} data-bg-task={t_.id} title={[BG_WORD[t_.type] || t_.type, t_.description].filter(Boolean).join(' · ')}>
            <span className="aw-ellipsis">{t_.description || BG_WORD[t_.type] || t_.type}</span>
            <button type="button" className="ib" data-bg-stop={t_.id} aria-label={t('panelChat.bg.stop')} title={t('panelChat.bg.stop')} disabled={busy === t_.id} onClick={() => stop(t_.id)}><span className="cmp-stop" /></button>
          </li>))}</ul>}
      </div>
    </div>
  );
}
// 지금 턴이 도는가: working에는 뒤 작업도 들어감(목록·Bots '일하는 중') → 턴 없이 뒤 작업만이면 진행 줄·멈춤 버튼 없음 (Claude Esc = 턴만)
export const turnOn = (d) => !!d.working && !(d.bg?.length && !d.turn && !(d.queue || []).length);

// 진행 한 줄 = 서버 doing (쉬운 말). 없으면 마지막 단계, 그것도 없으면 '생각 중'
// 11-25: 줄을 누르면 이 턴에 한 단계 전부 (도구 · 무엇 · 명령) 펼침
export function LiveLine({ data }) {
  const [open, setOpen] = useState(false);
  const s = lastTool(data.steps);
  const t_ = data.doing || (s ? stepText(s) : '') || t('panelChat.live.thinking');
  const n = data.steps.length;
  return (
    <div className="aw-msg">
      <div className={`cm-steps ${open ? 'open' : ''}`}>
        <button type="button" className="cm-live" data-live aria-expanded={open} disabled={!n} title={n ? (open ? t('common.collapse') : t('panelChat.live.showSteps', { n })) : t_} onClick={() => setOpen((o) => !o)}>
          <StatusMark st={{ s: 'working' }} /><span className="cm-live-t" data-live-step>{t_}</span>{n > 0 && <IconChevron size={12} />}
        </button>
        {open && n > 0 && <StepList steps={data.steps} live />}
      </div>
    </div>
  );
}
// 대기 중인 말 (답하는 중에 보낸 것): 흐린 말풍선 + 취소
export function QueuedMsg({ msg, convId, ME, flash, onDone }) {
  const cancel = () => api('DELETE', `/api/convs/${convId}/queue/${msg.id}?${q(ME)}`).then(onDone)
    .catch((e) => { flash(e.message === 'QUEUE_NOT_FOUND' ? t('panelChat.queue.alreadyAnswering') : t('panelChat.queue.cancelFail', { message: e.message })); onDone(); });
  return (
    <div className="aw-msg me cq" data-queued={msg.id}>
      <button className="ib cq-x" data-queue-cancel title={t('panelChat.queue.cancelSend')} aria-label={t('panelChat.queue.cancelSend')} onClick={cancel}><IconX size={12} /></button>
      <div className="aw-bubble" data-prompt-body>{msg.text}</div>
    </div>
  );
}
// 멈춤 (진행 중일 때 입력칸 옆): 지금 답만 멈춤, 대기열은 남음
// 메시지를 보통 글 / 대기 중으로 나눔
export const splitQueued = (msgs, queue = []) => [msgs.filter((m) => !queue.includes(m.id)), queue.map((id) => msgs.find((m) => m.id === id)).filter(Boolean)];

export default function PanelChat({ agentId, ctx, storeKey, fallback, fixed, via, ME, flash, placeholder, tip, head, banner, apiRef }) {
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
  const histRef = useRef(null);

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
  useEffect(() => {
    if (!list) return undefined;
    const down = (e) => { if (!histRef.current?.contains(e.target)) setList(null); };
    const key = (e) => { if (e.key === 'Escape') setList(null); };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [list]);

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
    } catch (err) { flash(err.reason || PLAN_ERR[err.message] || t('panelChat.sendFail', { message: err.message })); throw err; }
  };
  const stopPlan = () => api('POST', `/api/convs/${convId}/plan/stop`, { as: ME }).then(load).catch((e) => flash(t('panelChat.stopPlanFail', { message: e.message })));
  const planAct = (act, body = {}) => api('POST', `/api/convs/${convId}/plan/${act}`, { as: ME, ...body }).then(load).catch((e) => { flash(PLAN_ERR[e.message] || t('panelChat.sendFail', { message: e.message })); load(); throw e; });
  usePlanTestConv(convId, setData);
  useImperativeHandle(apiRef, () => ({ send: post }));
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
    try { await post(t_, parts); } catch (err) { flash(t('panelChat.sendFail', { message: err.message })); setText(typed); }
  };
  const stop = () => api('POST', `/api/convs/${convId}/stop`, { as: ME, ...(data.turn ? { turn: data.turn } : {}) }).then(() => flash(t('panelChat.stopped'))).catch((e) => flash(t('panelChat.stopPlanFail', { message: e.message })));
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
  const pending = data.approvals.filter((a) => a.status === 'pending');
  const [shown, queued] = splitQueued([...data.messages, ...testMsgs], data.queue);
  const title = convId ? data.conv?.title || '' : t('common.newChat');
  // 히스토리: 맥락 없으면 전부 위에 (펼침 행 없음)
  const [first, rest] = list && origin ? [list.filter(mine), list.filter((c) => !mine(c))] : [list || [], []];
  const row = (c) => (
    <button key={c.id} role="menuitem" className={c.id === convId ? 'on' : ''} data-pc-conv={c.id} title={c.title} onClick={() => pick(c.id)}>
      <span className="aw-ellipsis">{c.title}</span><small>{when(c.updatedAt)}</small>
    </button>
  );

  return (
    <div className="av-chat pc" ref={rootRef} data-pc data-conv={convId || ''} data-conv-view={convId || ''}>
      <div className="pc-h">
        {!fixed && <div className="pc-hist" ref={histRef}>
          <button className="ib wf-ib pc-ib" data-pc-history aria-haspopup="menu" aria-expanded={!!list} title={t('panelChat.history')} aria-label={t('panelChat.history')} onClick={openList}><IconClock size={15} /></button>
          {list && (
            <div className="pc-menu" role="menu" aria-label={t('panelChat.history')} data-pc-list>
              <button role="menuitem" className="pc-new" data-pc-new title={t('common.newChat')} onClick={() => pick('')}><IconPlus size={14} /><span>{t('common.newChat')}</span></button>
              {first.map(row)}
              {rest.length > 0 && (
                <button role="menuitem" className={`pc-all ${allOpen ? 'open' : ''}`} data-pc-all aria-expanded={allOpen} title={t('panelChat.otherChats', { n: rest.length })} onClick={() => setAllOpen((v) => !v)}>
                  <IconChevron size={14} /><span>{t('panelChat.viewAllChats')}</span>
                </button>
              )}
              {allOpen && rest.map(row)}
            </div>
          )}
        </div>}
        <span className="pc-title aw-ellipsis" title={title}>{title}</span>
        {head}
      </div>
      {banner && <div className="pc-banner">{banner}</div>}
      <PlanBar conv={convId ? data.conv : null} convId={convId} ME={ME} onStop={stopPlan} onResume={() => planAct('resume').catch(() => {})} queued={data.queue?.length || 0} onFix={post} flash={flash} messages={convId ? [...data.messages, ...testMsgs] : []}
        onImport={convId ? (plan) => { loadPlanDraft(`pc:${storeKey}:${convId}`, plan); setMode('plan'); } : undefined} />
      <div className="aw-msgs-scroll" ref={scrollBox}>
        <div className="aw-msgs av-msgs" ref={msgsBox}>
          {withAnswered(shown, data.approvals).map((x) => (x.q ? <QuestionCard key={x.q.id} a={x.q} as={ME} flash={flash} onDone={load} />
            : x.m.planStep || x.m.planJudge ? <PlanMsg key={x.m.id} msg={x.m} />
            : x.m.proposal ? <div key={x.m.id} className="aw-msg" data-msg={x.m.id}><ProposalCard msg={x.m} ME={ME} onDone={load} /></div>
            : x.m.wfStart ? <div key={x.m.id} className="aw-msg" data-msg={x.m.id}><WfStart msg={x.m} conv={data.conv} onStart={sendPlan} onEdit={(plan) => { loadPlanDraft(`pc:${storeKey}:${convId}`, plan); setMode('plan'); }} /></div>
            : <ChatMessage key={x.m.id} msg={x.m} agentId={agentId} as={ME} onOpen={onOpen} onSaved={() => flash(t('panelChat.termDone', { termName: termLabel('artifact_save') }))} acts convId={convId} />))}
          {pending.map((a) => (isQuestion(a) ? <QuestionCard key={a.id} a={a} as={ME} flash={flash} onDone={load} /> : <ApprovalCard key={a.id} a={a} as={ME} flash={flash} onDone={load} />))}
          {turnOn(data) && <LiveLine data={data} />}
          {turnOn(data) && partial && <ChatMessage live msg={{ id: 'partial', authorType: 'agent', text: partial }} agentId={agentId} as={ME} onOpen={onOpen} />}
          <PlanPauseCard conv={convId ? data.conv : null} convId={convId} ME={ME} messages={convId ? [...data.messages, ...testMsgs] : []} onContinue={() => planAct('continue')} onFix={post} flash={flash} />
          <LimitLine conv={convId ? data.conv : null} ME={ME} flash={flash} />
          {queued.map((m) => <QueuedMsg key={m.id} msg={m} convId={convId} ME={ME} flash={flash} onDone={load} />)}
          <BgTasks bg={data.bg} convId={convId} ME={ME} flash={flash} />
        </div>
      </div>
      <JumpBottom stuck={stuck} working={turnOn(data)} onClick={toBottom} />
      <div className="av-composer">
        <Composer convId={convId || null} conv={data.conv} agent={null} started={(data.messages || []).length > 0} ME={ME} mode={mode} setMode={setMode} text={text} setText={setText} onSend={send} onStop={stop} working={turnOn(data)}
          placeholder={placeholder} flash={flash} onChanged={load} inputProps={{ 'data-pc-input': '', disabled: convId === null, title: tip }} sendProps={{ 'data-pc-send': '' }}
          planEditor={convId !== null ? <PlanEditor dkey={`pc:${storeKey}:${convId}`} onSend={sendPlan} /> : null} />
      </div>
    </div>
  );
}
