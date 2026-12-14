import React, { useState } from 'react';
import { api } from './awUtil.js';
import { Check, Clock, Maximize2, Settings, X } from 'lucide-react';
import { cn } from 'cn';
import { Tip } from '@/components/Tip';
import { ASK_CARD, AskHead, PILL, PILL_MAIN } from './ApprovalCard.jsx';
import { CardCanvas } from './WorkflowCard.jsx';
import { getPlanDraft } from './Plan.jsx';
import { whenText } from '../../shared/plan.mjs';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 설정 제안 카드 (11-27 보안 규칙 2): agent가 지침·일정·Automation을 바꾸려 하면 바로 바뀌지 않고 이 카드가 뜸 → 사람이 [적용]
 * msg.proposal {id, kind, title, lines, status:'pending'|'applying'|'applied'|'rejected' ('failed' = 옛 기록), result?, error?(마지막 [적용] 실패 이유: pending 그대로 → 다시 [적용], v19 U6), plan?, name?}
 * 적용·거절 = POST /api/proposals/:id/apply|reject (사람만, 화면 비밀값)
 * 11-29 C7: Automation 제안(plan 있음) = 이름 + 언제 + 입력칸과 같은 편집기. 고친 뒤 [적용] → body.args {plan, title} (서버가 같은 checkAuto로 검사). 끝나면 보기만
 * selector: [data-proposal=<id>][data-status] [data-prop-apply] [data-prop-reject] · [data-prop-name] [data-prop-when] · 편집기 [data-plan-card-ed="prop:<id>"]
 */
const DONE = { applied: t('proposalCard.done.applied'), rejected: t('proposalCard.done.rejected'), failed: t('proposalCard.done.failed'), applying: t('proposalCard.done.applying') };
const startWhen = (plan) => plan?.nodes?.find((n) => n.kind === 'start')?.when || null;
const AUTO_LINE = /^(언제:|단계 · |갈래 · |workflow 바꾸기)/; // 편집기·언제 칸이 대신 보여 주는 줄

export default function ProposalCard({ msg, ME, onDone }) {
  const p = msg.proposal;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const auto = /^automation_/.test(p.kind) && !!p.plan?.nodes, create = p.kind === 'automation_create', dkey = `prop:${p.id}`;
  const [when, setWhen] = useState(() => startWhen(p.plan));
  const [name, setName] = useState(p.name || '');
  const [big, setBig] = useState(false);
  const pending = p.status === 'pending';
  const act = async (verb) => {
    setBusy(true); setErr('');
    const nm = name.trim(), args = auto && verb === 'apply' ? { plan: getPlanDraft(dkey) || p.plan, ...(nm && (create || nm !== (p.name || '')) ? { title: nm } : {}) } : null;
    try { await api('POST', `/api/proposals/${encodeURIComponent(p.id)}/${verb}`, { as: ME, ...(args ? { args } : {}) }); onDone?.(); }
    catch (e) { setErr(e.reason || e.message); onDone?.(); } finally { setBusy(false); }
  };
  const lines = (p.lines || []).filter((l) => !auto || !(AUTO_LINE.test(l) || (p.name !== undefined && l.startsWith('이름:'))));
  // 기다리는 제안 = 주의 카드 (시안 Ask) · 끝난 제안 = 옅은 상자
  return (
    <div data-k={`${p.status}`} className={cn(pending ? ASK_CARD : 'flex flex-col rounded-2xl bg-tint p-4 text-[14px] text-ink', 'gap-2', auto ? 'max-w-[760px]' : 'max-w-[560px]')} data-proposal={p.id} data-status={p.status}>
      <div data-k="prop-h" className="flex min-w-0 items-center gap-2">
        {pending ? <AskHead>{auto ? <Clock className="size-3.5 shrink-0" /> : <Settings className="size-3.5 shrink-0" />}<b className="truncate font-semibold">{auto && create ? t('proposalCard.createAutomation') : p.title}</b></AskHead>
          : <div className="flex min-w-0 items-center gap-2 text-[13px] text-sub">{auto ? <Clock className="size-3.5 shrink-0" /> : <Settings className="size-3.5 shrink-0" />}<b className="truncate font-semibold text-ink">{auto && create ? t('proposalCard.createAutomation') : p.title}</b></div>}
        {auto && <Tip label={big ? t('proposalCard.smaller') : t('proposalCard.larger')}><button type="button" data-k="ib" className="ml-auto grid size-8 shrink-0 place-items-center rounded-lg text-sub transition-colors snap hover:bg-hover hover:text-ink" data-prop-big aria-expanded={big} aria-label={big ? t('proposalCard.smaller') : t('proposalCard.larger')} onClick={() => setBig((x) => !x)}><Maximize2 className="size-3.5" /></button></Tip>}
      </div>
      {auto && (
        <div className="flex min-w-0 items-center gap-2.5">
          {p.name !== undefined && <input className="h-[30px] min-w-0 flex-1 rounded-lg bg-box px-2.5 text-[13.5px] text-ink outline-none read-only:bg-transparent read-only:px-0" data-slot="input" data-prop-name value={name} maxLength={60} placeholder={t('common.name')} aria-label={t('proposalCard.automationName')} readOnly={!pending} onChange={(e) => setName(e.target.value)} />}
          <Tip label={t('proposalCard.whenTip')}><span className={cn('inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold', when ? 'bg-box text-ink' : 'bg-err-soft text-err')} data-prop-when><Clock className="size-3.5" />{when ? whenText(when) : t('proposalCard.noWhen')}</span></Tip>
        </div>
      )}
      {lines.length > 0 && <ul className="m-0 flex list-disc flex-col gap-0.5 pl-[18px] text-[13.5px] break-words text-ink-2">{lines.map((l, i) => <li key={i}>{l}</li>)}</ul>}
      {auto && <CardCanvas dkey={dkey} plan={p.plan} readOnly={!pending} onWhen={setWhen} big={big} />}
      {pending
        ? <div className="mt-1 flex justify-end gap-2">
            <button type="button" className={PILL} data-prop-reject disabled={busy} onClick={() => act('reject')}><X />{t('common.deny')}</button>
            <Tip label={t('proposalCard.applyTip')}><button type="button" className={cn(PILL, PILL_MAIN)} data-prop-apply disabled={busy} onClick={() => act('apply')}><Check />{t('proposalCard.apply')}</button></Tip>
          </div>
        : <Tip label={p.result || null}><div className={cn('self-end text-[12.5px]', p.status === 'applied' ? 'text-ok' : p.status === 'failed' ? 'text-err' : 'text-sub')}>{DONE[p.status] || p.status}</div></Tip>}
      {(err || (pending && p.error)) && <div data-k="prop-err" className="text-[12.5px] text-err" data-prop-err>{err || p.error}</div>}
    </div>
  );
}
