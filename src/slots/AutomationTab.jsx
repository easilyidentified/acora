import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, q, onSse } from './awUtil.js';
import { IconClock, IconPlay } from './icons.jsx';
import { PlanEditor, loadPlanDraft, getPlanDraft, draftPlan } from './Plan.jsx';
import PanelChat from './PanelChat.jsx';
import { StatusMark, tipOf } from '../status.jsx';
import { whenText } from '../../shared/plan.mjs';
import { ItemMore, autoItem } from './ItemMenu.jsx';
import './artifactView.css';
import ResizeEdge from './ResizeEdge.jsx';

/**
 * Automation 화면 (A3, docs/specs/engine-neutral-build-v1.md). agent 페이지·Automation 목록 화면의 줄 → 이 탭 (kind 'auto')
 * - 배치 = 아티팩트 보기와 같음 (.db · .av-body): 왼쪽 = workflow 전체 편집기(PlanEditor, 입력칸·카드와 같은 것) · 오른쪽 = 그 Automation 전용 대화(PanelChat fixed, via 'automation' = 대화 목록에 안 나옴)
 * - 위 띠: 이름 · 상태 · 언제(저장된 것) · 켜기 스위치 · 지금 실행 (agent 페이지 줄과 같은 API) · ⋮ = 삭제 (ItemMenu.jsx, 12-01 G3). 뒤로 = 맨 위 ← (12-01 C: '← agent' 버튼 뺌)
 * - 캔버스는 사람만 고침 → [저장] = PUT /api/automations/:id {plan} (제안 [적용]과 같은 update·checkAuto) · [되돌리기] = 저장된 것으로
 *   도는 실행은 그대로 (보낼 때 대화에 복사된 plan), 고친 workflow는 다음 실행부터
 * - AI는 캔버스를 직접 못 고침: 오른쪽 대화에서 automation_update 제안 → 카드 [적용] → 저장된 것이 바뀜 → 캔버스가 그것을 보여 줌
 * - 캔버스 = 저장 안 한 내 초안 (dkey auto:<id>, 이 PC에 남음). 저장된 것이 바뀌면(적용 · 다른 창) 캔버스는 저장된 것을 따름
 *   '바뀜' 판정 = 마지막으로 캔버스에 맞춘 저장본 표시 (localStorage acora.autoBase.<id>)
 * 선택자: [data-auto-tab=id] [data-auto-when] [data-auto-sw] [data-auto-run] [data-auto-save] [data-auto-revert] · 편집기 [data-plan-editor] · 패널 [data-av-panel] [data-pc]
 */
const BASE = 'acora.autoBase.';
const readKey = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const writeKey = (k, v) => { try { localStorage.setItem(k, v); } catch { /* 저장소 못 씀 */ } };
// 키 순서와 무관한 비교용 글
const canon = (v) => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
const sig = (plan) => { const s = canon(plan); let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return `${s.length}.${h}`; };

export default function AutomationTab({ id, ME, flash, stOf = () => ({ s: '' }), onGone, onTitle }) {
  const [a, setA] = useState(null);
  const [cur, setCur] = useState(null); // 지금 캔버스 (비교용 글)
  const [busy, setBusy] = useState(false);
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
  }).catch((e) => { if (live.current) flash(`Automation을 열지 못했어요 (${e.message})`); }), [id, ME]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  useEffect(() => onSse((m) => { if (m.type === 'AUTOMATIONS_UPDATED' || (m.type === 'DOMAIN_MUTATED' && m.mutation === 'AUTOMATIONS_UPDATED')) load(); }), [load]);
  const saved = useMemo(() => (a ? canon(draftPlan(a.plan)) : null), [a?.plan]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!a) return <div className="aw-empty">불러오는 중…</div>;
  const dirty = cur !== null && cur !== saved;
  const put = (body, fail) => api('PUT', `/api/automations/${encodeURIComponent(id)}`, { as: ME, ...body }).then((x) => take(x.automation))
    .catch((e) => flash(e.reason || `${fail} (${e.message})`));
  const save = () => { setBusy(true); put({ plan: getPlanDraft(dkey) }, '저장하지 못했어요').finally(() => setBusy(false)); };
  const run = () => api('POST', `/api/automations/${encodeURIComponent(id)}/run`, { as: ME }).then(() => flash('실행했어요'))
    .catch((e) => flash(`실행하지 못했어요 (${e.message})`));
  const st = stOf(a.convId, a);
  return (
    <div className="db av" data-auto-tab={id}>
      <div className="db-bar">
        <b className="aw-ellipsis">{a.title}</b>
        <StatusMark st={st} tip={st?.s ? tipOf(st) : undefined} />
        <span className="au-when" data-auto-when title="언제 (시작점의 시계에서 바꿈)"><IconClock size={13} />{whenText(a.when)}</span>
        <span className="av-gap" />
        <button className={`ag-sw ${a.enabled ? 'on' : ''}`} role="switch" aria-checked={!!a.enabled} title={a.enabled ? '켜짐' : '꺼짐'} data-auto-sw onClick={() => put({ enabled: !a.enabled }, '바꾸지 못했어요')} />
        <button className="aw-btn" data-auto-run title="지금 실행 (저장된 workflow)" onClick={run}><IconPlay size={13} />지금 실행</button>
        <ItemMore item={autoItem(a, ME)} />
      </div>
      <div className="av-body">
        <div className="av-left au-canvas">
          <PlanEditor dkey={dkey} initialPlan={a.plan} onPlan={(p) => setCur(canon(p))} />
          <div className="au-acts">
            <button className="aw-btn" data-auto-revert disabled={!dirty || busy} title="저장된 것으로 되돌리기" onClick={() => loadPlanDraft(dkey, a.plan)}>되돌리기</button>
            <button className="aw-btn pri" data-auto-save disabled={!dirty || busy} title="저장 (다음 실행부터 이 workflow)" onClick={save}>저장</button>
          </div>
        </div>
        <aside className="av-panel" data-av-panel style={{ display: 'flex' }}>
          <ResizeEdge name="av" cssVar="--panel-w" min={320} grow=".av-left" label="AI 패널 폭" />
          <PanelChat agentId={a.agentId} ctx={{ kind: 'automation', id }} storeKey={`acora.panelConv.auto.${id}`} fixed={a.convId} via="automation" ME={ME} flash={flash}
            placeholder="이 Automation에 말하기" tip="Enter 보내기 · Shift+Enter 줄바꿈 · 고쳐 달라고 하면 [적용] 카드가 뜸" />
        </aside>
      </div>
    </div>
  );
}
