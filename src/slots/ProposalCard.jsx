import React, { useState } from 'react';
import { api, uiHeaders } from './awUtil.js';
import { IconCheck, IconGear, IconX } from './icons.jsx';
import './proposal.css';

/**
 * 설정 제안 카드 (11-27 보안 규칙 2): agent가 지침·일정·Automation을 바꾸려 하면 바로 바뀌지 않고 이 카드가 뜸 → 사람이 [적용]
 * msg.proposal {id, kind, title, lines, status:'pending'|'applying'|'applied'|'rejected'|'failed', result?}
 * 적용·거절 = POST /api/proposals/:id/apply|reject (사람만, 화면 비밀값)
 * selector: [data-proposal=<id>][data-status] [data-prop-apply] [data-prop-reject]
 */
const DONE = { applied: '적용함', rejected: '거절함', failed: '적용 못 함', applying: '적용 중' };

export default function ProposalCard({ msg, ME, onDone }) {
  const p = msg.proposal;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const act = async (verb) => {
    setBusy(true); setErr('');
    try { await api('POST', `/api/proposals/${encodeURIComponent(p.id)}/${verb}`, { as: ME }, await uiHeaders()); onDone?.(); }
    catch (e) { setErr(e.reason || e.message); onDone?.(); } finally { setBusy(false); }
  };
  return (
    <div className={`prop ${p.status}`} data-proposal={p.id} data-status={p.status}>
      <div className="prop-h"><IconGear size={15} /><b>{p.title}</b></div>
      <ul className="prop-l">{(p.lines || []).map((l, i) => <li key={i}>{l}</li>)}</ul>
      {p.status === 'pending'
        ? <div className="prop-b">
            <button className="aw-btn" data-prop-reject disabled={busy} onClick={() => act('reject')}><IconX size={13} />거절</button>
            <button className="aw-btn pri" data-prop-apply disabled={busy} title="누르면 이 설정이 바뀜" onClick={() => act('apply')}><IconCheck size={13} />적용</button>
          </div>
        : <div className="prop-s" title={p.result || undefined}>{DONE[p.status] || p.status}</div>}
      {err && <div className="prop-err">{err}</div>}
    </div>
  );
}
