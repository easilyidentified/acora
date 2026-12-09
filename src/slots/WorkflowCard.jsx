import React, { useEffect, useRef, useState } from 'react';
import WorkflowMini from './WorkflowMini.jsx';
import { PlanEditor, getPlanDraft } from './Plan.jsx';
import { IconCopy, IconDownload, IconExpand, IconFlow, IconPlay } from './icons.jsx';
import { partToClip } from '../../shared/parts.mjs';
import { copyText } from './awUtil.js';
import '../genui/genui.css';
import { t } from '../../shared/i18n/index.mjs';

/**
 * AI가 대화에 낸 workflow 하나 (11-28 S3·P1 → 11-29 C6): 입력칸 캔버스와 같은 편집기로 보여 주고 그 자리에서 고침
 * - [실행] = 고친 판을 이 대화로 보냄 ('acora-wf-run' 이벤트 → AgentWorkspace·PanelChat의 sendPlan, 입력칸 보내기와 같은 길)
 * - [가져오기] = 고친 판을 입력칸 캔버스로 ('acora-wf-import' → pastePlanDraft, 실행 안 함) · [복사] = 클립보드 (shared/parts.mjs 복사 칸)
 * - 고친 내용 = 카드 초안 (dkey `card:<글 id>:<i>`, Plan.jsx가 이 PC에 남김: 앱을 다시 켜도 고친 판 그대로)
 * 쓰는 곳: agent 글의 workflow 조각(workflow_draft 도구 → msg.parts) · 생성형 UI Workflow 조각(옛 글 호환)
 * 선택자: [data-ui-workflow] [data-wf-run] [data-wf-import] [data-wf-copy] [data-wf-big] · 편집기 [data-plan-card-ed] · 자리 표시 [data-wf-ph]
 */
// 편집기는 화면 근처에 올 때만 띄움 (React Flow가 무거움). 멀면 같은 크기의 작은 그림
export function CardCanvas({ dkey, plan, readOnly = false, onWhen, big = false }) {
  const ref = useRef(null), [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current; if (!el) return undefined;
    if (typeof IntersectionObserver === 'undefined') { setNear(true); return undefined; }
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: '400px 0px' });
    io.observe(el); return () => io.disconnect();
  }, []);
  const h = big ? 640 : 380;
  return (
    <div className="gu-wf-c" ref={ref} style={{ height: h }}>
      {near ? <PlanEditor dkey={dkey} initialPlan={plan} card readOnly={readOnly} height={h} onWhen={onWhen} />
        : <div className="gu-wf-g" data-wf-ph style={{ height: h, maxHeight: 'none', boxSizing: 'border-box' }}><WorkflowMini plan={getPlanDraft(dkey) || plan} names /></div>}
    </div>
  );
}

export default function WorkflowCard({ title, plan, dkey: key0 }) {
  const ref = useRef(null), [st, setSt] = useState(''), [big, setBig] = useState(false), [busy, setBusy] = useState(false);
  const [auto] = useState(() => `card:${Math.random().toString(36).slice(2, 10)}`), dkey = key0 || auto;
  const cur = () => getPlanDraft(dkey) || plan;
  const emit = (name) => { const ev = new CustomEvent(name, { bubbles: true, detail: { title, plan: cur(), handled: false } }); ref.current?.dispatchEvent(ev); return ev.detail; };
  const imp = () => setSt(emit('acora-wf-import').handled ? t('workflowCard.imported') : t('workflowCard.importUnavailable'));
  const run = async () => {
    const d = emit('acora-wf-run'); if (!d.handled) { setSt(t('workflowCard.runUnavailable')); return; }
    setBusy(true); setSt('');
    try { await d.promise; setSt(t('workflowCard.sent')); } catch { /* 대화 화면이 알림 */ } finally { setBusy(false); }
  };
  const copy = async () => { try { await copyText(partToClip({ type: 'workflow', title, plan: cur() })); setSt(t('workflowCard.copied')); } catch { setSt(t('workflowCard.copyFail')); } }; // 앱 공용 복사 (바탕화면 앱은 preload 다리, 11-29 G)
  const steps = plan.nodes.filter((n) => n.kind === 'step').length;
  return (
    <div className={`gu-wf ${big ? 'big' : ''}`} ref={ref} data-ui-workflow>
      <div className="gu-wf-h"><IconFlow size={14} /><b className="aw-ellipsis">{title}</b><span className="gu-wf-n">{t('workflowCard.steps', { steps })}</span>
        <button type="button" className="ib pl-ib" data-wf-big aria-expanded={big} title={big ? t('workflowCard.smaller') : t('workflowCard.larger')} aria-label={big ? t('workflowCard.smaller') : t('workflowCard.larger')} onClick={() => setBig((x) => !x)}><IconExpand size={14} /></button>
      </div>
      <CardCanvas dkey={dkey} plan={plan} big={big} />
      <div className="gu-wf-a">
        <button type="button" className="pl-ib pri" data-wf-run disabled={busy} title={t('workflowCard.runTip')} aria-label={t('workflowCard.run')} onClick={run}><IconPlay size={14} /></button>
        <button type="button" className="ib pl-ib" data-wf-import title={t('workflowCard.importTip')} aria-label={t('workflowCard.import')} onClick={imp}><IconDownload size={14} /></button>
        <button type="button" className="ib pl-ib" data-wf-copy title={t('common.copy')} aria-label={t('common.copy')} onClick={copy}><IconCopy size={14} /></button>
        {st && <span className="gu-wf-st" role="status">{st}</span>}
      </div>
    </div>
  );
}
