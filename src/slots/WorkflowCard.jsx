import React, { useEffect, useRef, useState } from 'react';
import WorkflowMini from './WorkflowMini.jsx';
import { PlanEditor, getPlanDraft } from './Plan.jsx';
import { ArrowDownToLine, Check, Copy, Expand, Minimize2, Play, Workflow } from 'lucide-react';
import { cn } from 'cn';
import { Tip } from '@/components/Tip';
import { partToClip } from '../../shared/parts.mjs';
import { copyText } from './awUtil.js';
import { t } from '../../shared/i18n/index.mjs';

/**
 * AI가 대화에 낸 workflow 하나 (11-28 S3·P1 → 11-29 C6): 입력칸 캔버스와 같은 편집기로 보여 주고 그 자리에서 고침
 * - [실행] = 고친 판을 이 대화로 보냄 ('acora-wf-run' 이벤트 → AgentWorkspace·PanelChat의 sendPlan, 입력칸 보내기와 같은 길)
 * - [가져오기] = 고친 판을 입력칸 캔버스로 ('acora-wf-import' → pastePlanDraft, 실행 안 함) · [복사] = 클립보드 (shared/parts.mjs 복사 칸)
 * - 고친 내용 = 카드 초안 (dkey `card:<글 id>:<i>`, Plan.jsx가 이 PC에 남김: 앱을 다시 켜도 고친 판 그대로)
 * 쓰는 곳: agent 글의 workflow 조각(workflow_draft 도구 → msg.parts) · 생성형 UI Workflow 조각(옛 글 호환)
 * 선택자: [data-ui-workflow] [data-wf-run] [data-wf-import] [data-wf-copy] [data-wf-big] (된 단추 = [data-ok] + [data-wf-ok] 체크) · 오류 [data-k~=gu-wf-err] · 편집기 [data-plan-card-ed] · 자리 표시 [data-wf-ph]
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
  const h = big ? 640 : 320;
  return (
    <div className="relative" ref={ref} style={{ height: h }}>
      {near ? <PlanEditor dkey={dkey} initialPlan={plan} card readOnly={readOnly} height={h} onWhen={onWhen} />
        : <div className="grid place-items-center overflow-hidden rounded-xl bg-tint p-2" data-wf-ph style={{ height: h }}><WorkflowMini plan={getPlanDraft(dkey) || plan} names className="max-h-full w-full" /></div>}
    </div>
  );
}

// 모양 (12-14 T8 · S3 B-U5): 대화 속 카드 = 시안 WfCard (둥근 상자 · 그림자 soft) · 머리 h-12 [아이콘 · 제목 … 크게(실제만) · 복사 · 가져오기 · ▶ 실행 알약] · 캔버스 320 (크게 640)
//   눌러서 된 단추 = 그 단추가 잠깐 체크 (상태 글 없음, 주인 Q6) · 안 됨 = 오류 한 줄만
const IB = 'grid size-8 shrink-0 place-items-center rounded-lg text-sub transition-colors snap hover:bg-hover hover:text-ink aria-expanded:bg-sel aria-expanded:text-ink';
const OK_MS = 1400;
export default function WorkflowCard({ title, plan, dkey: key0 }) {
  const ref = useRef(null), [ok, setOk] = useState(''), [err, setErr] = useState(''), [big, setBig] = useState(false), [busy, setBusy] = useState(false), okT = useRef();
  useEffect(() => () => clearTimeout(okT.current), []);
  // 열쇠 없이 온 카드(옛 글 양식) = 그림 내용으로 만든 열쇠 (무작위면 새로 고칠 때마다 새 초안 → 고친 것 잃고 초안 상한만 차지, 점검 G5)
  const [auto] = useState(() => { let h = 5381; for (const ch of JSON.stringify(plan || null)) h = (h * 33 + ch.charCodeAt(0)) >>> 0; return `card:p${h.toString(36)}`; }), dkey = key0 || auto;
  const cur = () => getPlanDraft(dkey) || plan;
  const done = (k) => { setErr(''); setOk(k); clearTimeout(okT.current); okT.current = setTimeout(() => setOk(''), OK_MS); };
  const emit = (name) => { const ev = new CustomEvent(name, { bubbles: true, detail: { title, plan: cur(), handled: false } }); ref.current?.dispatchEvent(ev); return ev.detail; };
  const imp = () => (emit('acora-wf-import').handled ? done('import') : setErr(t('workflowCard.importUnavailable')));
  const run = async () => {
    const d = emit('acora-wf-run'); if (!d.handled) { setErr(t('workflowCard.runUnavailable')); return; }
    setBusy(true); setErr('');
    try { await d.promise; done('run'); } catch { /* 대화 화면이 알림 */ } finally { setBusy(false); }
  };
  const copy = async () => { try { await copyText(partToClip({ type: 'workflow', title, plan: cur() })); done('copy'); } catch { setErr(t('workflowCard.copyFail')); } }; // 앱 공용 복사 (바탕화면 앱은 preload 다리, 11-29 G)
  const mark = (k, icon) => (ok === k ? <Check className="pop-in size-4" strokeWidth={2} data-wf-ok /> : icon);
  return (
    <div data-k={`${big ? 'big' : ''}`} className="flex max-w-[760px] flex-col overflow-hidden rounded-2xl bg-box shadow-soft" ref={ref} data-ui-workflow>
      <div className="flex h-12 shrink-0 items-center gap-2 pr-2.5 pl-4">
        <Workflow className="size-4 shrink-0 text-sub" strokeWidth={1.8} /><b className="min-w-0 truncate text-[14px] font-semibold text-ink">{title}</b>
        <span className="flex-1" />
        <Tip label={big ? t('workflowCard.smaller') : t('workflowCard.larger')}><button type="button" data-k="ib pl-ib" className={IB} data-wf-big aria-expanded={big} aria-label={big ? t('workflowCard.smaller') : t('workflowCard.larger')} onClick={() => setBig((x) => !x)}>{big ? <Minimize2 className="size-4" strokeWidth={1.8} /> : <Expand className="size-4" strokeWidth={1.8} />}</button></Tip>
        <Tip label={t('common.copy')}><button type="button" data-k="ib pl-ib" className={IB} data-wf-copy data-ok={ok === 'copy' || undefined} aria-label={t('common.copy')} onClick={copy}>{mark('copy', <Copy className="size-4" strokeWidth={1.8} />)}</button></Tip>
        <Tip label={t('workflowCard.importTip')}><button type="button" data-k="ib pl-ib" className={IB} data-wf-import data-ok={ok === 'import' || undefined} aria-label={t('workflowCard.import')} onClick={imp}>{mark('import', <ArrowDownToLine className="size-4" strokeWidth={1.8} />)}</button></Tip>
        <Tip label={t('workflowCard.runTip')}><button type="button" data-k="pl-ib pri" className="ml-1 flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-primary pr-3.5 pl-3 text-[13.5px] font-medium text-primary-foreground transition-[scale] snap active:scale-95 disabled:opacity-40" data-wf-run data-ok={ok === 'run' || undefined} disabled={busy} onClick={run}>
          {ok === 'run' ? <Check className="pop-in size-3.5" strokeWidth={2.4} data-wf-ok /> : <Play className="size-3.5 fill-current" strokeWidth={2} />}{t('workflowCard.run')}</button></Tip>
      </div>
      {err && <p data-k="gu-wf-err" className="m-0 px-4 pb-2 text-[13px] text-err" role="alert">{err}</p>}
      <CardCanvas dkey={dkey} plan={plan} big={big} />
    </div>
  );
}
