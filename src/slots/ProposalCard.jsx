import React, { useState } from 'react';
import { api } from './awUtil.js';
import { IconCheck, IconClock, IconExpand, IconGear, IconX } from './icons.jsx';
import { CardCanvas } from './WorkflowCard.jsx';
import { getPlanDraft } from './Plan.jsx';
import { whenText } from '../../shared/plan.mjs';
import './proposal.css';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 설정 제안 카드 (11-27 보안 규칙 2): agent가 지침·일정·Automation을 바꾸려 하면 바로 바뀌지 않고 이 카드가 뜸 → 사람이 [적용]
 * msg.proposal {id, kind, title, lines, status:'pending'|'applying'|'applied'|'rejected'|'failed', result?, plan?, name?}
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
  return (
    <div className={`prop ${p.status} ${auto ? 'auto' : ''}`} data-proposal={p.id} data-status={p.status}>
      <div className="prop-h">{auto ? <IconClock size={15} /> : <IconGear size={15} />}<b>{auto && create ? t('proposalCard.createAutomation') : p.title}</b>
        {auto && <button type="button" className="ib pl-ib" data-prop-big aria-expanded={big} title={big ? t('proposalCard.smaller') : t('proposalCard.larger')} aria-label={big ? t('proposalCard.smaller') : t('proposalCard.larger')} onClick={() => setBig((x) => !x)}><IconExpand size={14} /></button>}
      </div>
      {auto && (
        <div className="prop-auto">
          {p.name !== undefined && <input className="prop-name" data-prop-name value={name} maxLength={60} placeholder={t('common.name')} title={t('proposalCard.automationName')} aria-label={t('proposalCard.automationName')} readOnly={!pending} onChange={(e) => setName(e.target.value)} />}
          <span className={`prop-when ${when ? '' : 'none'}`} data-prop-when title={t('proposalCard.whenTip')}><IconClock size={14} />{when ? whenText(when) : t('proposalCard.noWhen')}</span>
        </div>
      )}
      {lines.length > 0 && <ul className="prop-l">{lines.map((l, i) => <li key={i}>{l}</li>)}</ul>}
      {auto && <CardCanvas dkey={dkey} plan={p.plan} readOnly={!pending} onWhen={setWhen} big={big} />}
      {pending
        ? <div className="prop-b">
            <button className="aw-btn" data-prop-reject disabled={busy} onClick={() => act('reject')}><IconX size={13} />{t('common.deny')}</button>
            <button className="aw-btn pri" data-prop-apply disabled={busy} title={t('proposalCard.applyTip')} onClick={() => act('apply')}><IconCheck size={13} />{t('proposalCard.apply')}</button>
          </div>
        : <div className="prop-s" title={p.result || undefined}>{DONE[p.status] || p.status}</div>}
      {err && <div className="prop-err">{err}</div>}
    </div>
  );
}
