import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, when, q, onSse } from './awUtil.js';
import { History, Play, X } from 'lucide-react';
import { Popover } from 'radix-ui';
import { PlanEditor, loadPlanDraft, getPlanDraft, draftPlan, dropPlanDrafts } from './Plan.jsx';
import PanelChat from './PanelChat.jsx';
import { StatusMark, tipOf, runState } from '../status.jsx';
import { ItemMore, autoItem } from './ItemMenu.jsx';
import { RightBox, BoxToggle, LBOX, useBoxOpen } from './RightBox.jsx';
import { ToolBtn } from './ArtTools.jsx';
import { NavRow } from '../app/NavRow.jsx';
import { cn } from 'cn';
import { Tip } from '@/components/Tip';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { t } from '../../shared/i18n/index.mjs';

/**
 * Automation 화면 (A3, docs/specs/engine-neutral-build-v1.md). agent 페이지·Automation 목록 화면의 줄 → 이 탭 (kind 'auto')
 * - 배치 = 상자 둘 (K1, 시안 Automation · 아티팩트 보기와 같음): 왼쪽 상자 = 머리 + workflow 전체 편집기(PlanEditor, 입력칸·카드와 같은 것) · 오른쪽 상자(RightBox) = 그 Automation 전용 대화(PanelChat fixed, via 'automation' = 대화 목록에 안 나옴)
 *   오른쪽 열림 = 앱 하나 (acora.autoPanel, 처음 = 열림) · 왼쪽 머리 끝 PanelRight · 오른쪽 머리 X
 * - 위 띠 (C2, 시안 Automation): 이름 입력 · [되돌리기][저장](고쳤을 때만, 이름도 같이) · 켜기 · 지금 실행 · 실행 기록 · ⋯(삭제) · 옆 창. 상태 점·'언제' 없음 ('언제'는 시작 노드에만)
 * - 실행 기록 (C3) = 팝오버 (runs, 최근 것이 위). 줄을 누르거나 ▷ = 오른쪽 상자를 열고 그 실행 덩이로 스크롤 + 1.2초 밝힘 (PanelChat runs·jump). 실행이 없는 줄(놓침·시작 실패) = 누름 없음
 * - 캔버스는 사람만 고침 → [저장] = PUT /api/automations/:id {plan} (제안 [적용]과 같은 update·checkAuto) · [되돌리기] = 저장된 것으로
 *   도는 실행은 그대로 (보낼 때 대화에 복사된 plan), 고친 workflow는 다음 실행부터
 * - AI는 캔버스를 직접 못 고침: 오른쪽 대화에서 automation_update 제안 → 카드 [적용] → 저장된 것이 바뀜 → 캔버스가 그것을 보여 줌
 * - 캔버스 = 저장 안 한 내 초안 (dkey auto:<id>, 이 PC에 남음). 저장된 것이 바뀌면(적용 · 다른 창) 캔버스는 저장된 것을 따름
 *   '바뀜' 판정 = 마지막으로 캔버스에 맞춘 저장본 표시 (localStorage acora.autoBase.<id>)
 * - 탭 id 'new' (v19 U9) = 저장 안 된 초안 (AutomationDraft, 아래)
 * 선택자: [data-auto-tab=id] [data-auto-name] [data-auto-sw] [data-auto-run] [data-auto-save] [data-auto-revert] [data-auto-runs-btn] [data-auto-runs-dot] (팝오버) [data-auto-runs] [data-auto-runs-row=i][data-off] [data-auto-runs-empty] · 실행 덩이 [data-run=planId][data-flash] · 편집기 [data-plan-editor] · 오른쪽 상자 [data-av-panel] [data-pc] [data-rbox-close] · 열기 [data-side-toggle]
 */
const BASE = 'acora.autoBase.';
const CANVAS = 'relative flex min-h-0 min-w-0 flex-1 flex-col'; // 편집기가 칸을 채움 (PlanEditor fill)
const IB = 'relative grid size-8 shrink-0 place-items-center rounded-lg text-sub transition-colors snap hover:bg-hover hover:text-ink data-[state=open]:bg-sel data-[state=open]:text-ink';
const PILL = 'h-8 rounded-full px-3.5 text-[13px] font-medium';
const NAME = 'h-8 min-w-0 flex-1 bg-transparent text-[15px] font-semibold tracking-[-.01em] text-ink outline-none placeholder:text-faint'; // 이름 = 머리에서 바로 고침 (시안 Automation)
const readKey = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const writeKey = (k, v) => { try { localStorage.setItem(k, v); } catch { /* 저장소 못 씀 */ } };
// 키 순서와 무관한 비교용 글
const canon = (v) => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
const sig = (plan) => { const s = canon(plan); let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return `${s.length}.${h}`; };

// 실행 기록 (시안 Automation Runs): 팝오버(아래·끝 맞춤 w-260) · 줄 h-10 = 상태 점 · 시각 · 누르면 오른쪽 상자 그 실행 덩이로
//   맨 위 실행이 기다림 = 단추에 주황 점 · 실행이 없는 줄(놓침·시작 실패) = 흐림 + 이유 툴팁 · 비면 '아직 실행 안 함'
function Runs({ runs, onOpen }) {
  const needs = runs[0] && runState(runs[0]).s === 'needs';
  return (
    <Popover.Root>
      <Tip label={t('automationTab.runs')}><Popover.Trigger asChild>
        <button type="button" data-k="ib" className={IB} data-auto-runs-btn aria-label={t('automationTab.runs')}><History className="size-[17px]" strokeWidth={1.8} />{needs && <span className="absolute top-1.5 right-1.5 size-[7px] rounded-full bg-warn-fill" data-auto-runs-dot />}</button>
      </Popover.Trigger></Tip>
      <Popover.Portal><Popover.Content side="bottom" align="end" sideOffset={6} collisionPadding={8} onOpenAutoFocus={(e) => e.preventDefault()} className="z-float max-h-[min(420px,70vh)] w-[260px] overflow-y-auto rounded-xl bg-raise p-1.5 shadow-pop outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0" data-auto-runs>
        {runs.length ? runs.map((r, i) => {
          const st = runState(r), tip = r.status === 'done' ? t('common.done') : r.error ? `${tipOf(st)} · ${r.error}` : tipOf(st) || undefined;
          const body = <><span className="grid w-3 place-items-center"><StatusMark st={st} tip={tip} /></span><span className="flex-1 text-left tabular-nums">{when(r.at)}</span></>;
          return r.planId
            ? <Popover.Close asChild key={i}><button type="button" className="flex h-10 w-full items-center gap-3 rounded-lg px-2.5 text-[13.5px] text-ink transition-colors snap hover:bg-hover" data-auto-runs-row={i} onClick={() => onOpen(r.planId)}>{body}</button></Popover.Close>
            : <Tip key={i} label={tip} side="left"><div className="flex h-10 items-center gap-3 rounded-lg px-2.5 text-[13.5px] text-faint" data-auto-runs-row={i} data-off="">{body}</div></Tip>;
        }) : <p className="m-0 px-2.5 py-2 text-[13.5px] text-faint" data-auto-runs-empty>{t('automationTab.noRuns')}</p>}
      </Popover.Content></Popover.Portal>
    </Popover.Root>
  );
}

// 저장 안 된 초안 (v19 U9 · C4/Q8, 탭 id 'new'): 같은 두 상자. 왼쪽 = 이름 + 편집기 (기본값 없음) · 오른쪽 = 일반 대화 (첫 말 때 생김, 최근 대화에 보임)
//   [저장] = POST /api/automations {…, convId: 오른쪽 대화} (제안 [적용]과 같은 create·checkAuto) → 그 대화가 이 Automation의 대화가 되고 만들어진 Automation 화면으로
//   안 저장하고 탭을 닫으면 Automation은 안 남음 (초안 그림 지움). 오른쪽 대화는 일반 대화로 남음
// 선택자: [data-auto-tab="new"] [data-auto-name] [data-auto-create] [data-auto-err] · 오른쪽 [data-av-panel] [data-pc]
export const NEW_AUTO = 'new';
const NEW_CONV = 'acora.panelConv.auto.new';
function AutomationDraft({ ME, agentId, flash, onCreated }) {
  const dkey = `auto:${NEW_AUTO}`;
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [side, setSide] = useBoxOpen('acora.autoPanel', true);
  const chat = useRef(null);
  useEffect(() => () => { dropPlanDrafts((k) => k === dkey); writeKey(NEW_CONV, ''); }, [dkey]); // 탭을 닫음 = 다음 초안은 새 대화
  const save = () => {
    setBusy(true); setErr('');
    const convId = chat.current?.convId || null;
    api('POST', '/api/automations', { as: ME, title: name.trim(), plan: getPlanDraft(dkey), ...(agentId ? { agentId } : {}), ...(convId ? { convId } : {}) })
      .then((x) => { writeKey(NEW_CONV, ''); onCreated(x.automation); }).catch((e) => setErr(e.reason || e.message)).finally(() => setBusy(false));
  };
  return (
    <div className="flex min-h-0 flex-1" data-auto-tab={NEW_AUTO}>
      <div className={LBOX} data-lbox>
        <NavRow data-k="db-bar">
          <input className={NAME} data-auto-name value={name} maxLength={60} autoFocus placeholder={t('proposalCard.automationName')} aria-label={t('proposalCard.automationName')} onChange={(e) => setName(e.target.value)} />
          {name.trim() && <span className="rise mr-1.5 flex"><Button data-k="aw-btn pri" className={PILL} data-auto-create disabled={busy} onClick={save}>{t('common.save')}</Button></span>}
          <BoxToggle open={side} onClick={() => setSide(!side)} />
        </NavRow>
        {err && <div data-k="am-err" className="mx-3 mt-1.5 text-[12.5px] text-err" data-auto-err>{err}</div>}
        <div data-k="av-left" className={CANVAS} data-av-left><PlanEditor dkey={dkey} fill /></div>
      </div>
      <RightBox open={side} name="av" label={t('chatSidePanel.panelLabel')} data-av-panel>
        <PanelChat agentId={agentId || null} storeKey={NEW_CONV} ME={ME} flash={flash} apiRef={chat}
          placeholder={t('automationTab.chatPlaceholder')} tip={t('automationTab.chatTip')} head={<ToolBtn data-rbox-close className="ml-auto" label={t('common.close')} onClick={() => setSide(false)}><X strokeWidth={1.8} /></ToolBtn>} />
      </RightBox>
    </div>
  );
}

export default function AutomationTab(props) { return props.id === NEW_AUTO ? <AutomationDraft ME={props.ME} agentId={props.agentId} flash={props.flash} onCreated={props.onCreated} /> : <SavedAutomation {...props} />; }
function SavedAutomation({ id, ME, flash, onGone, onTitle }) {
  const [a, setA] = useState(null);
  const [cur, setCur] = useState(null); // 지금 캔버스 (비교용 글)
  const [name, setName] = useState(null); // 머리에서 고치는 이름 (null = 저장된 것 그대로)
  const [busy, setBusy] = useState(false);
  const [side, setSide] = useBoxOpen('acora.autoPanel', true); // 오른쪽 상자 (앱 하나)
  const chat = useRef(null);
  const dkey = `auto:${id}`;
  // 저장된 것이 바뀌었으면 캔버스를 그것으로 (이미 같은 그림이면 그대로: 내가 방금 저장한 것)
  const sync = (plan) => {
    const s = sig(plan); if (readKey(BASE + id) === s) return;
    if (canon(draftPlan(plan)) !== canon(getPlanDraft(dkey))) loadPlanDraft(dkey, plan);
    writeKey(BASE + id, s);
  };
  const take = (x) => { sync(x.plan); setA(x); onTitle?.(x.title, x.agentId); };
  const live = useRef(true); // 탭이 닫힌 뒤 늦게 온 응답은 버림 (삭제 뒤 '열 수 없는' 알림이 덮지 않게)
  useEffect(() => () => { live.current = false; }, []);
  const load = useCallback(() => api('GET', `/api/automations?${q(ME)}`).then((x) => {
    if (!live.current) return;
    const v = (x.automations || []).find((y) => y.id === id);
    if (v?.plan) take(v); else onGone();
  }).catch((e) => { if (live.current) flash(t('automationTab.openFail', { message: e.message })); }), [id, ME]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  useEffect(() => onSse((m) => { if (m.type === 'AUTOMATIONS_UPDATED' || (m.type === 'DOMAIN_MUTATED' && m.mutation === 'AUTOMATIONS_UPDATED')) load(); }), [load]);
  const saved = useMemo(() => (a ? canon(draftPlan(a.plan)) : null), [a?.plan]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!a) return <div className={LBOX} data-lbox><NavRow /><div className="m-auto text-[13px] text-faint">{t('common.loadingDots')}</div></div>;
  const title = name ?? a.title;
  const planDirty = cur !== null && cur !== saved, nameDirty = !!title.trim() && title.trim() !== a.title;
  const dirty = planDirty || nameDirty;
  const put = (body, fail) => api('PUT', `/api/automations/${encodeURIComponent(id)}`, { as: ME, ...body }).then((x) => take(x.automation))
    .catch((e) => flash(e.reason || `${fail} (${e.message})`));
  const save = () => { setBusy(true); put({ ...(planDirty ? { plan: getPlanDraft(dkey) } : {}), ...(nameDirty ? { title: title.trim() } : {}) }, t('automationTab.saveFail')).then(() => setName(null)).finally(() => setBusy(false)); };
  const revert = () => { setName(null); loadPlanDraft(dkey, a.plan); };
  // 실행 덩이로 (C3): 오른쪽 상자를 열고 그 실행으로 스크롤 + 밝힘
  const jump = (planId) => { setSide(true); chat.current?.jump(planId); };
  const run = () => api('POST', `/api/automations/${encodeURIComponent(id)}/run`, { as: ME }).then((x) => { if (x.planId) jump(x.planId); })
    .catch((e) => flash(t('automationTab.runFail', { message: e.message })));
  return (
    <div className="flex min-h-0 flex-1" data-auto-tab={id}>
      <div className={LBOX} data-lbox>
        {/* 위 줄 (시안 Automation): 이름 · [되돌리기][저장](고쳤을 때만) · 켜기 · 지금 실행 · 실행 기록 · ⋯ · 옆 창. '언제'는 시작 노드에만 */}
        <NavRow data-k="db-bar">
          <input className={NAME} data-auto-name value={title} maxLength={60} placeholder={t('proposalCard.automationName')} aria-label={t('proposalCard.automationName')}
            onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && dirty && !busy) save(); if (e.key === 'Escape') setName(null); }} />
          {dirty && <span className="rise mr-1.5 flex gap-1.5">
            <Tip label={t('automationTab.revertTip')}><Button data-k="aw-btn" variant="ghost" className={cn(PILL, 'text-sub')} data-auto-revert disabled={busy} onClick={revert}>{t('automationTab.revert')}</Button></Tip>
            <Tip label={t('automationTab.saveTip')}><Button data-k="aw-btn pri" className={PILL} data-auto-save disabled={busy} onClick={save}>{t('common.save')}</Button></Tip>
          </span>}
          <Tip label={a.enabled ? t('automationTab.onTip') : t('common.off')}><span className="grid h-8 place-items-center px-1.5"><Switch checked={!!a.enabled} aria-label={a.enabled ? t('common.on') : t('common.off')} data-auto-sw onCheckedChange={() => put({ enabled: !a.enabled }, t('automationTab.toggleFail'))} /></span></Tip>
          <Tip label={t('automationTab.runNowTip')}><button type="button" data-k="ib" className={IB} data-auto-run aria-label={t('common.runNow')} onClick={run}><Play className="size-4" strokeWidth={1.9} /></button></Tip>
          <Runs runs={a.runs} onOpen={jump} />
          <ItemMore item={{ ...autoItem(a, ME), acts: [] }} />{/* 보고 있는 화면 = 삭제 하나 (이름은 머리에서) */}
          <BoxToggle open={side} onClick={() => setSide(!side)} />
        </NavRow>
        <div data-k="av-left" className={CANVAS} data-av-left>
          <PlanEditor dkey={dkey} fill initialPlan={a.plan} onPlan={(p) => setCur(canon(p))} />
        </div>
      </div>
      <RightBox open={side} name="av" label={t('chatSidePanel.panelLabel')} data-av-panel>
        <PanelChat agentId={a.agentId} ctx={{ kind: 'automation', id }} storeKey={`acora.panelConv.auto.${id}`} fixed={a.convId} via="automation" ME={ME} flash={flash} apiRef={chat} runs={a.runs}
          placeholder={t('automationTab.chatPlaceholder')} tip={t('automationTab.chatTip')} head={<ToolBtn data-rbox-close className="ml-auto" label={t('common.close')} onClick={() => setSide(false)}><X strokeWidth={1.8} /></ToolBtn>} />
      </RightBox>
    </div>
  );
}
