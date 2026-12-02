import React, { useEffect, useState } from 'react';
import { api } from '../slots/awUtil.js';
import { IconCheck, IconUpload, IconX } from '../slots/icons.jsx';

/**
 * Community 올리기 창 (11-27 J): 이메일 코드 로그인 → 내가 대화에서 보낸 workflow 고르기 → 제목·업종·시간 → 검수 대기 (server/wfcommunity.mjs)
 * selector: [data-wfc-up] [data-wfc-email] [data-wfc-send-code] [data-wfc-code] [data-wfc-verify] [data-wfc-me] [data-wfc-logout] [data-wfc-draft=<planId>] [data-wfc-title] [data-wfc-summary]
 *   [data-wfc-uind=<업종>] [data-wfc-tmin] [data-wfc-tmax] [data-wfc-author] [data-wfc-submit] [data-wfc-mine=<id>][data-status] [data-wfc-done] [data-wfc-err]
 */
const STATUS = { pending: '검수 대기', approved: '공개됨', rejected: '반려' };

// Community 이메일 코드 로그인 (올리기 창 · 설정 '계정' 같은 부품). 로그인되면 onDone
export function CommunityLogin({ ME, onDone }) {
  const [email, setEmail] = useState(''); const [code, setCode] = useState(''); const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const run = async (fn) => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr(e.reason || e.message); } finally { setBusy(false); } };
  const sendCode = () => run(async () => { await api('POST', '/api/wf-community/login', { as: ME, email }); setSent(true); });
  const verify = () => run(async () => { await api('POST', '/api/wf-community/verify', { as: ME, email, code }); onDone(); });
  return (
    <div className="wfc-login">
      <label className="wfc-f"><span>이메일</span><input data-wfc-email type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="me@example.com" /></label>
      {!sent ? <button className="aw-btn pri" data-wfc-send-code disabled={busy || !email.trim()} title="메일로 숫자 코드를 보냄" onClick={sendCode}>코드 받기</button> : <>
        <label className="wfc-f"><span>메일로 받은 코드</span><input data-wfc-code inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></label>
        <button className="aw-btn pri" data-wfc-verify disabled={busy || code.length < 6} onClick={verify}>로그인</button></>}
      {err && <div className="wfp-err" data-wfc-err>{err}</div>}
    </div>
  );
}

export default function WfUpload({ ME, me, mine, industries, onChanged, onClose }) {
  const [drafts, setDrafts] = useState(null); const [pick, setPick] = useState(null);
  const [f, setF] = useState({ title: '', summary: '', industries: [], min: 1, max: 5, author: '' });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [done, setDone] = useState(false);
  useEffect(() => { if (me) api('GET', `/api/wf-community/drafts?as=${encodeURIComponent(ME)}`).then((d) => setDrafts(d.drafts || [])).catch(() => setDrafts([])); }, [ME, me]);
  const run = async (fn) => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr(e.reason || e.message); } finally { setBusy(false); } };
  const logout = () => run(async () => { await api('POST', '/api/wf-community/logout', { as: ME }); onChanged(); });
  const choose = (x) => { setPick(x); setF((v) => ({ ...v, title: v.title || String(x.convTitle || '').slice(0, 40) })); };
  const submit = () => run(async () => { await api('POST', '/api/wf-community/upload', { as: ME, convId: pick.convId, planId: pick.planId, title: f.title, summary: f.summary, industries: f.industries, time: { min: +f.min, max: +f.max }, author: f.author }); setDone(true); onChanged(); });
  const set = (k) => (e) => setF((v) => ({ ...v, [k]: e.target.value }));
  return (
    <div className="bi-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bi wfc-up" role="dialog" aria-label="Community에 올리기" data-wfc-up>
        <div className="bi-head"><b>Community에 올리기</b><button className="ib bi-x" onClick={onClose} title="닫기"><IconX size={13} /></button></div>
        <div className="bi-body wfc-up-body">
          {!me ? <CommunityLogin ME={ME} onDone={onChanged} /> : done ? (
            <div className="wfp-empty" data-wfc-done><IconCheck size={28} />검수 대기에 올렸어요</div>
          ) : (<>
            <div className="wfc-me" data-wfc-me>{me.email}<button className="wfc-link" data-wfc-logout onClick={logout}>로그아웃</button></div>
            <div className="wfp-h3">올릴 workflow</div>
            {drafts === null ? <div className="wfp-muted">불러오는 중</div> : !drafts.length ? <div className="wfp-muted">대화에서 보낸 workflow 없음</div> : (
              <div className="wfc-drafts">{drafts.map((x) => (
                <button key={x.planId} className={`wfc-draft ${pick?.planId === x.planId ? 'on' : ''}`} data-wfc-draft={x.planId} title={x.steps.join(' → ')} onClick={() => choose(x)}>
                  <b>{x.convTitle}</b><span>{x.steps.join(' → ')}</span></button>))}</div>)}
            {pick && <>
              <label className="wfc-f"><span>제목</span><input data-wfc-title maxLength={40} value={f.title} onChange={set('title')} /></label>
              <label className="wfc-f"><span>한 줄 설명</span><input data-wfc-summary maxLength={120} value={f.summary} onChange={set('summary')} /></label>
              <div className="wfc-f"><span>업종</span><div className="wfp-inds">{industries.map(([k, w]) => { const on = f.industries.includes(k); return (
                <button key={k} className={`wfp-ind ${on ? 'on' : ''}`} data-wfc-uind={k} aria-pressed={on} onClick={() => setF((v) => ({ ...v, industries: on ? v.industries.filter((x) => x !== k) : [...v.industries, k] }))}>{w}</button>); })}</div></div>
              <div className="wfc-row">
                <label className="wfc-f"><span>걸리는 시간 (분)</span><span className="wfc-tm"><input data-wfc-tmin type="number" min={1} max={600} value={f.min} onChange={set('min')} />~<input data-wfc-tmax type="number" min={1} max={600} value={f.max} onChange={set('max')} /></span></label>
                <label className="wfc-f"><span>작성자 이름</span><input data-wfc-author maxLength={40} value={f.author} onChange={set('author')} title="Community에 보이는 이름 (이메일은 공개 안 함)" /></label>
              </div>
              <button className="aw-btn pri wfc-submit" data-wfc-submit disabled={busy || !f.title.trim()} title="빈칸에 넣었던 값은 비우고 올림. 검수 뒤 공개" onClick={submit}><IconUpload size={14} />올리기</button>
            </>}
          </>)}
          {err && <div className="wfp-err" data-wfc-err>{err}</div>}
          {me && mine.length > 0 && <>
            <div className="wfp-h3">내가 올린 것</div>
            {mine.map((x) => <div key={x.id} className="wfc-mine" data-wfc-mine={x.id} data-status={x.status} title={x.note || undefined}><span>{x.title}</span><span className={`wfc-st ${x.status}`}>{STATUS[x.status] || x.status}</span></div>)}
          </>}
        </div>
      </div>
    </div>
  );
}

