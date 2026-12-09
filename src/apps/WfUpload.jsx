import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../slots/awUtil.js';
import { IconChat, IconCheck, IconChevron, IconFlow, IconPlus, IconStar, IconUpload, IconX } from '../slots/icons.jsx';
import AgentAv from '../slots/AgentAv.jsx';
import { CardCanvas } from '../slots/WorkflowCard.jsx';
import MdEditor from '../slots/MdEditor.jsx';
import WfCard from './WfCard.jsx';
import { types, SKILLS_MAX, cleanSkills, packMap, planPrompt, readme0, timeOf } from '../../shared/wfpack.mjs';
import { shortNum } from './SkillCard.jsx';
import './workflows.css';
import { t, fmtDate } from '../../shared/i18n/index.mjs';

/**
 * workflow 올리기 창 (v7 W11~W14 · v9 B·E·H, 시안 계정·닉네임 보드 4): 계정(이메일 → 코드 → 닉네임) → workflow 고르기 3열 → 칸 + 카드 미리보기 → 소개 쓰기(md 편집기) → [올리기]
 * - 고르기 = 서버 drafts(내 대화 속 workflow, v9 F1) 하나를 agent(projectId, 없으면 독립 대화) → 대화 → workflow로 나눠 보임. 고른 줄 = 바탕색만. [보기] = 읽기 전용 캔버스 창
 * - workflow를 고르면 그 초안(GET draft)을 이어 씀, 없으면 기본 칸 + 기본 소개(readme0: ## 7개 · workflow 블록 · 단계에서 만든 prompt 블록, v13). 처음 = planId(채팅 카드에서 옴) 또는 가장 최근 workflow
 * - 쓰는 skill (v13, 최대 8개): 찾는 말 → 등록된 skill(Community 목록) · 구분선 · GitHub 저장소(GET skill-search). GitHub 것은 고를 때 저장소 확인(POST skill-check, 스킬이 없으면 한 줄 오류)
 *     꾸러미엔 저장소 이름만 실림. 등록 안 된 것 = 점선 칩 (툴팁: 검토 뒤 연결됩니다)
 * - 카드 미리보기 = Community 목록과 같은 WfCard (map = packMap(고른 plan)) · 작성자 = 계정 닉네임
 * - 자동 임시 저장 (v9 H): 사람이 고칠 때만 1.5초 뒤 PUT draft(base = 읽은 rev) · 창 닫을 때·다른 workflow 고를 때 한 번 더. 409 = 다른 곳(AI 도구)이 고침 → 최신 다시 읽음
 * - 그림·첨부 = 편집기가 upload(file) 하나로 → POST draft/file → draft:<planId>/<이름>
 * - 몸만 스크롤 (머리 · 아래 줄 '저장됨 hh:mm' [올리기] 고정)
 * selector: [data-wfc-up] 계정 [data-wfc-step=email|code|nick] [data-wfc-email] [data-wfc-send-code] [data-wfc-code=<0~5>] [data-wfc-verify] [data-wfc-email-change] [data-wfc-resend] [data-wfc-nick] [data-wfc-nick-av] [data-wfc-nick-ok]
 *   계정 칩 [data-wfc-me] (누르면 설정 > 계정)
 *   고르기 [data-wfc-pk] [data-wfc-pk-agent=<agent id>|solo] [data-wfc-pk-conv=<convId>] [data-wfc-pk-wf=<planId>] [data-wfc-view=<planId>] · 보기 창 [data-wfc-viewer=<planId>] [data-wfc-viewer-x]
 *   칸 [data-wfc-title] [data-wfc-summary] [data-wfc-tmin] [data-wfc-tmax] [data-wfc-vary] [data-wfc-type=<유형>][aria-pressed] · 미리보기 [data-wfc-preview] (안 = WfCard)
 *   쓰는 skill [data-wfc-skills] [data-wfc-skill=<repo>][data-new] [data-wfc-skill-x] [data-wfc-skill-q] [data-wfc-skill-list] [data-wfc-skill-pick=<repo>][data-src=community|github]
 *   소개 [data-wfc-live] (편집기 = MdEditor.jsx) · 아래 줄 [data-wfc-saved] [data-wfc-submit] [data-wfc-err] · [data-wfc-done] [data-wfc-mine=<id>][data-status]
 */
const STATUS = { pending: t('wfUpload.status.pending'), approved: t('wfUpload.status.approved'), rejected: t('wfUpload.status.rejected') };
const EMPTY = { title: '', summary: '', types: [], skills: [], time: { min: '', max: '' } }; // time: {min, max} 분 글자 | null(요청에 따라 다름)
const timeVal = (t) => (t === null ? null : timeOf(t) || null); // 잘못된 값(앞 > 뒤 등) = 미리보기 '요청에 따라 다름', 올리기는 서버가 한 줄 오류
const timeIn = (t) => (t == null ? null : { min: t.min ? String(t.min) : '', max: t.max ? String(t.max) : '' });
const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const wfName = (x) => x.steps.join(' → ') || 'workflow'; // 계획엔 이름이 없음 = 단계 이름 이음
// 짧은 시각: 오늘 14:20 · 어제 21:05 · 12월 1일
const dayTime = (ts) => {
  const d = new Date(ts); if (!ts || Number.isNaN(d.getTime())) return '';
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, now = new Date(), y = new Date(Date.now() - 86400000);
  return d.toDateString() === now.toDateString() ? t('wfUpload.day.today', { hm }) : d.toDateString() === y.toDateString() ? t('wfUpload.day.yesterday', { hm }) : fmtDate(d, { month: 'long', day: 'numeric' });
};
const b64 = (file) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(r.error); r.readAsDataURL(file); });

// Community 계정 (v9 B4, 시안 1~3): 이메일 → 코드 6칸 → 닉네임. 닉네임 없는 계정(me.nickname 빈칸)은 로그인 직후든 이미 로그인돼 있든 닉네임 단계부터
//   올리기 창 · 설정 '계정' 같은 부품. card = 미리보기 카드(올리기 창: 고른 workflow) · 끝나면 onDone
const CODE_N = 6;
export function CommunityLogin({ ME, me = null, card = null, onDone }) {
  const [step, setStep] = useState(me ? 'nick' : 'email');
  const [email, setEmail] = useState(''); const [code, setCode] = useState(''); const [nick, setNick] = useState(me?.nickname || '');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const boxes = useRef([]);
  const run = async (fn) => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr(e.reason || e.message); } finally { setBusy(false); } };
  const sendCode = () => run(async () => { await api('POST', '/api/wf-community/login', { as: ME, email }); setCode(''); setStep('code'); });
  const verify = () => run(async () => { const r = await api('POST', '/api/wf-community/verify', { as: ME, email, code }); if (r.me?.nickname) onDone(); else setStep('nick'); });
  const saveNick = () => run(async () => { await api('POST', '/api/wf-community/nickname', { as: ME, nickname: nick }); onDone(); });
  // 코드 칸: 숫자만 · 붙여넣기 = 여러 칸 · 지우기 = 앞 칸으로
  const put = (i, v) => { const d = v.replace(/\D/g, ''); if (!d) return; const c = (code.slice(0, i) + d).slice(0, CODE_N); setCode(c); boxes.current[Math.min(c.length, CODE_N - 1)]?.focus(); };
  const key = (i, e) => {
    if (e.key === 'Backspace') { e.preventDefault(); const j = code.length > i ? i : i - 1; if (j >= 0) { setCode(code.slice(0, j)); boxes.current[j]?.focus(); } }
    else if (e.key === 'Enter' && code.length === CODE_N) verify();
  };
  return (
    <div className="wfc-login" data-wfc-step={step}>
      {step === 'email' && <>
        <label className="wfc-f" title={t('wfUpload.login.emailTip')}><span>{t('wfUpload.login.email')}</span><input data-wfc-email type="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && email.trim()) sendCode(); }} placeholder="me@example.com" /></label>
        <button className="aw-btn pri" data-wfc-send-code disabled={busy || !email.trim()} onClick={sendCode}>{t('wfUpload.login.getCode')}</button>
      </>}
      {step === 'code' && <>
        <div className="wfc-me"><span>{email}</span><button className="wfc-link" data-wfc-email-change onClick={() => { setErr(''); setStep('email'); }}>{t('common.change')}</button></div>
        <div className="wfc-f"><span>{t('wfUpload.login.codeFromMail')}</span>
          <div className="wfc-code">{Array.from({ length: CODE_N }, (_, i) => (
            <input key={i} ref={(el) => { boxes.current[i] = el; }} data-wfc-code={i} autoFocus={i === 0} inputMode="numeric" autoComplete={i ? 'off' : 'one-time-code'} aria-label={t('wfUpload.login.codeDigit', { v: i + 1 })}
              value={code[i] || ''} onChange={(e) => put(i, e.target.value)} onKeyDown={(e) => key(i, e)} onFocus={(e) => e.target.select()} />))}</div>
        </div>
        <button className="aw-btn pri" data-wfc-verify disabled={busy || code.length < CODE_N} onClick={verify}>{t('wfUpload.login.confirm')}</button>
        <button className="wfc-link" data-wfc-resend disabled={busy} onClick={sendCode}>{t('wfUpload.login.resendCode')}</button>
      </>}
      {step === 'nick' && <>
        <div className="wfc-nick">
          <span className="aw-agav wfc-av" data-wfc-nick-av aria-hidden="true">{(nick.trim() || '?').slice(0, 1).toUpperCase()}</span>
          <label className="wfc-f" title={t('wfUpload.login.nickTip')}><span>{t('wfUpload.login.nickname')}</span>
            <input data-wfc-nick autoFocus maxLength={20} value={nick} onChange={(e) => setNick(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && nick.trim().length >= 2) saveNick(); }} /></label>
        </div>
        {card && <WfCard w={{ ...card, author: nick.trim() || t('wfUpload.login.nickname') }} />}
        <button className="aw-btn pri" data-wfc-nick-ok disabled={busy || nick.trim().length < 2} onClick={saveNick}>{me?.nickname ? t('common.save') : t('wfUpload.login.getStarted')}</button>
      </>}
      {err && <div className="wfp-err" data-wfc-err>{err}</div>}
    </div>
  );
}

// 고르기 3열 (W11): agent(+ 독립 대화) → 대화 → workflow(최신순). drafts가 이미 최신순
function Picker({ drafts, agents, nav, setNav, pick, onPick, onView }) {
  const groups = useMemo(() => { const ids = [...new Set(drafts.map((x) => x.projectId))]; return [...ids.filter((x) => x), ...ids.filter((x) => !x)]; }, [drafts]);
  const convs = useMemo(() => { const m = new Map(); for (const x of drafts) if (x.projectId === nav.pid && !m.has(x.convId)) m.set(x.convId, x); return [...m.values()]; }, [drafts, nav.pid]);
  const wfs = drafts.filter((x) => x.convId === nav.conv);
  const firstConv = (pid) => drafts.find((x) => x.projectId === pid)?.convId || null;
  return (
    <div className="wfu-pk" data-wfc-pk>
      <div className="wfu-col">
        <div className="wfu-ch">agent</div>
        {groups.map((pid) => {
          const a = pid && (agents.find((y) => y.id === pid) || { id: pid, name: 'agent' });
          return (
            <button key={pid || 'solo'} type="button" className={`wfu-r ${nav.pid === pid ? 'on' : ''}`} data-wfc-pk-agent={pid || 'solo'} onClick={() => setNav({ pid, conv: firstConv(pid) })}>
              {a ? <AgentAv a={a} /> : <span className="wfu-ic"><IconChat size={14} /></span>}
              <span className="wfu-t"><b>{a ? a.name : t('wfUpload.picker.standaloneChat')}</b></span><IconChevron size={12} />
            </button>
          );
        })}
      </div>
      <div className="wfu-col">
        <div className="wfu-ch">{t('wfUpload.picker.chat')}</div>
        {convs.map((x) => (
          <button key={x.convId} type="button" className={`wfu-r ${nav.conv === x.convId ? 'on' : ''}`} data-wfc-pk-conv={x.convId} onClick={() => setNav({ ...nav, conv: x.convId })}>
            <span className="wfu-t"><b>{x.convTitle || t('wfUpload.picker.chat')}</b><span>{dayTime(x.at)}</span></span><IconChevron size={12} />
          </button>
        ))}
      </div>
      <div className="wfu-col">
        <div className="wfu-ch">{t('wfUpload.picker.workflowsNewest')}</div>
        {wfs.map((x) => (
          <div key={x.planId} role="button" tabIndex={0} className={`wfu-r ${pick?.planId === x.planId ? 'on' : ''}`} data-wfc-pk-wf={x.planId} title={wfName(x)}
            onClick={() => onPick(x)} onKeyDown={(e) => { if (e.key === 'Enter') onPick(x); }}>
            <span className="wfu-ic"><IconFlow size={14} /></span>
            <span className="wfu-t"><b>{wfName(x)}</b><span>{t('wfUpload.picker.timeSteps', { dayTime: dayTime(x.at), n: x.steps.length })}</span></span>
            <button type="button" className="wfu-v" data-wfc-view={x.planId} title={t('wfUpload.picker.viewWorkflow')} onClick={(e) => { e.stopPropagation(); onView(x); }}>{t('wfUpload.picker.view')}</button>
          </div>
        ))}
      </div>
    </div>
  );
}

// [보기] = 읽기 전용 캔버스 창 (시안 1-3, Workflows 크게 보기와 같은 CardCanvas). 머리 = 아이콘 · 이름 · X
function Viewer({ x, onClose }) {
  return (
    <div className="bi-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bi wfu-viewer" role="dialog" aria-label={wfName(x)} data-wfc-viewer={x.planId}>
        <div className="bi-head"><span className="wfu-vh"><IconFlow size={15} /><b className="aw-ellipsis">{wfName(x)}</b></span><button className="ib bi-x" data-wfc-viewer-x onClick={onClose} title={t('common.close')}><IconX size={13} /></button></div>
        <div className="wfu-vbody"><CardCanvas dkey={`wfview:${x.planId}`} plan={x.plan} readOnly big /></div>
      </div>
    </div>
  );
}

// 계정 칩 (v9 B5): 아바타 + 닉네임 → 설정 > 계정 (로그아웃·닉네임 바꾸기는 거기)
const openAccount = () => window.dispatchEvent(new CustomEvent('acora:open-settings', { detail: { cat: 'acct' } }));
const fieldsOf = (f) => ({ title: f.title, summary: f.summary, types: f.types, skills: f.skills, time: timeVal(f.time) });

// 쓰는 skill (v13): 고른 칩 + 찾기 칸. 목록 = 등록된 skill(말이 맞는 것) → 구분선 → GitHub 저장소 (두 글자부터, 0.4초 뒤 찾음)
function SkillField({ ME, known, value, onChange, onError }) {
  const [q, setQ] = useState(''); const [gh, setGh] = useState([]); const [note, setNote] = useState(''); const [busy, setBusy] = useState('');
  const t_ = q.trim().toLowerCase(), full = value.length >= SKILLS_MAX;
  useEffect(() => {
    setGh([]); setNote(''); if (t_.length < 2) return undefined;
    let off = false;
    const h = setTimeout(() => api('GET', `/api/wf-community/skill-search?as=${encodeURIComponent(ME)}&q=${encodeURIComponent(t_)}`).then((r) => { if (!off) { setGh(r.github || []); setNote(r.error || ''); } }).catch((e) => { if (!off) setNote(e.reason || e.message); }), 400);
    return () => { off = true; clearTimeout(h); };
  }, [t_, ME]);
  const reg = t_ ? known.filter((s) => !value.includes(s.repo) && `${s.title} ${s.repo} ${s.summary || ''}`.toLowerCase().includes(t_)) : [];
  const more = gh.filter((g) => !value.includes(g.repo) && !known.some((s) => s.repo === g.repo));
  const add = (repo) => { onChange(cleanSkills([...value, repo])); setQ(''); };
  const addGh = async (repo) => {
    setBusy(repo); onError('');
    try { await api('POST', '/api/wf-community/skill-check', { as: ME, repo }); add(repo); }
    catch (e) { onError(`${repo}: ${e.reason || e.message}`); }
    finally { setBusy(''); }
  };
  return (
    <div className="wfu-sk" data-wfc-skills>
      {value.length > 0 && <div className="wfu-chips">{value.map((r) => { const s = known.find((x) => x.repo === r); return (
        <span key={r} className={`wfu-skc ${s ? '' : 'new'}`} data-wfc-skill={r} data-new={s ? undefined : '1'} title={s ? r : t('wfUpload.skill.connectAfterReview')}>{s ? s.title : r}
          <button type="button" className="ib" data-wfc-skill-x title={t('wfUpload.skill.remove')} aria-label={t('wfUpload.skill.removeNamed', { r })} onClick={() => onChange(value.filter((y) => y !== r))}><IconX size={11} /></button></span>); })}</div>}
      <input data-wfc-skill-q value={q} disabled={full} maxLength={60} placeholder={full ? t('wfUpload.skill.max', { SKILLS_MAX }) : t('wfUpload.skill.searchPlaceholder')} aria-label={t('wfUpload.skill.findLabel')} onChange={(e) => setQ(e.target.value)} />
      {t_ && (reg.length > 0 || more.length > 0 || note) && (
        <div className="wfu-skl" data-wfc-skill-list>
          {reg.map((s) => <button key={s.repo} type="button" className="wfu-r" data-wfc-skill-pick={s.repo} data-src="community" onClick={() => add(s.repo)}><span className="wfu-t"><b>{s.title}</b><span>{s.repo}</span></span><IconPlus size={13} /></button>)}
          {reg.length > 0 && more.length > 0 && <div className="wfp-pk-sep" role="separator" />}
          {more.map((g) => <button key={g.repo} type="button" className="wfu-r" data-wfc-skill-pick={g.repo} data-src="github" disabled={busy === g.repo} title={g.description || g.repo} onClick={() => addGh(g.repo)}>
            <span className="wfu-t"><b>{g.repo}</b><span>{g.description}</span></span><span className="wfp-n"><IconStar size={12} />{shortNum(g.stars)}</span></button>)}
          {note && <div className="wfp-err">{note}</div>}
        </div>
      )}
    </div>
  );
}

export default function WfUpload({ ME, me, mine, skills = [], planId = '', onChanged, onClose }) {
  const [drafts, setDrafts] = useState(null); const [agents, setAgents] = useState([]);
  const [nav, setNav] = useState({ pid: null, conv: null });
  const [pick, setPick] = useState(null); // 고친 workflow (drafts 한 줄)
  const [f, setF] = useState(EMPTY);
  const [readme, setReadme] = useState('');
  const [ver, setVer] = useState(0); // 편집기 새로 띄움 (workflow 바꿈·초안 불러옴)
  const [live, setLive] = useState(false);
  const [view, setView] = useState(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [done, setDone] = useState(false); const [savedAt, setSavedAt] = useState(null);
  const cur = useRef({}); // 자동 저장이 읽는 최신 값 {pick, f, readme, rev, dirty}
  const timer = useRef(null);
  const as = encodeURIComponent(ME), ready = !!me?.nickname;
  // 고른 workflow의 임시 저장 읽기 (없으면 기본 칸·소개)
  const load = async (x) => {
    const d = await api('GET', `/api/wf-community/draft?as=${as}&planId=${encodeURIComponent(x.planId)}`).then((r) => r.draft).catch(() => null);
    const g = d?.fields || {};
    const nf = d ? { title: g.title || '', summary: g.summary || '', types: g.types || [], skills: g.skills || [], time: timeIn(g.time) } : { ...EMPTY, title: String(x.convTitle || '').slice(0, 40) };
    const nr = d ? d.readme : readme0(planPrompt({ title: nf.title, plan: x.plan }));
    cur.current = { pick: x, f: nf, readme: nr, rev: d?.rev || 0, dirty: false };
    setPick(x); setNav({ pid: x.projectId, conv: x.convId }); setF(nf); setReadme(nr); setVer((n) => n + 1); setSavedAt(null);
  };
  // 자동 저장 한 번 (고친 것이 있을 때만). 409 = 다른 곳에서 고침 → 한 줄 알리고 최신을 다시 읽음
  const flush = async () => {
    clearTimeout(timer.current);
    const c = cur.current; if (!c.dirty || !c.pick) return;
    c.dirty = false;
    try {
      const r = await api('PUT', '/api/wf-community/draft', { as: ME, planId: c.pick.planId, fields: fieldsOf(c.f), readme: c.readme, base: c.rev });
      c.rev = r.rev; if (cur.current === c) { setSavedAt(new Date()); setErr(''); }
    } catch (e) {
      if (cur.current !== c) return;
      setErr(e.reason || e.message);
      if (e.status === 409) await load(c.pick); else c.dirty = true;
    }
  };
  const changed = (patch) => { Object.assign(cur.current, patch, { dirty: true }); clearTimeout(timer.current); timer.current = setTimeout(flush, 1500); };
  const choose = async (x) => { setErr(''); await flush(); await load(x); };
  const close = () => { flush(); onClose(); };
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!ready) return;
    api('GET', `/api/org?as=${as}`).then((d) => setAgents((d.agents || []).filter((a) => a.owner === ME))).catch(() => {});
    api('GET', `/api/wf-community/drafts?as=${as}`).then((d) => { const l = d.drafts || []; setDrafts(l); const first = l.find((x) => x.planId === planId) || l[0]; if (first) load(first); }).catch((e) => { setDrafts([]); setErr(e.reason || e.message); });
  }, [ME, ready, planId]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (fn) => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr(e.reason || e.message); } finally { setBusy(false); } };
  const submit = () => run(async () => { await flush(); await api('POST', '/api/wf-community/upload', { as: ME, convId: pick.convId, planId: pick.planId, ...fieldsOf(f), readme }); setDone(true); onChanged(); });
  const edit = (fn) => setF((v) => { const n = fn(v); changed({ f: n }); return n; });
  const set = (k) => (e) => edit((v) => ({ ...v, [k]: e.target.value }));
  const setTime = (k) => (e) => edit((v) => ({ ...v, time: { ...v.time, [k]: e.target.value.replace(/[^0-9]/g, '').slice(0, 3) } }));
  const upload = async (file) => api('POST', '/api/wf-community/draft/file', { as: ME, planId: pick.planId, name: file.name, data: await b64(file) });
  const card = useMemo(() => pick && { title: f.title || t('wfUpload.card.titleFallback'), summary: f.summary, types: f.types, time: timeVal(f.time), author: me?.nickname || t('wfUpload.login.nickname'), map: packMap(pick.plan) }, [pick, f, me]);
  const wf = useMemo(() => pick && { id: pick.planId, plan: pick.plan, big: false, onExpand: () => setView(pick) }, [pick]);
  const mineList = ready && mine.length > 0 && <>
    <div className="wfp-h3">{t('wfUpload.mine')}</div>
    {mine.map((x) => <div key={x.id} className="wfc-mine" data-wfc-mine={x.id} data-status={x.status} title={x.note || undefined}><span>{x.title}</span><span className={`wfc-st ${x.status}`}>{STATUS[x.status] || x.status}</span></div>)}
  </>;
  const head = (
    <div className="wfu-edh">
      <span className="wfu-edt">{t('wfUpload.writeIntro')}</span>
      <label className="wfu-lv" title={t('wfUpload.liveModeTip')}>
        <span>{t('wfUpload.liveMode')}</span>
        <span className="st-sw"><input type="checkbox" role="switch" data-wfc-live checked={live} onChange={(e) => setLive(e.target.checked)} /><span /></span>
      </label>
    </div>
  );
  return (
    <div className="bi-back" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className={`bi wfu ${ready && !done ? 'full' : ''}`} role="dialog" aria-label={t('wfUpload.dialogLabel')} data-wfc-up>
        <div className="bi-head"><b>{t('wfUpload.dialogLabel')}</b>
          {ready && <button className="wfc-chip" data-wfc-me title={t('wfUpload.accountSettings')} onClick={openAccount}><span className="aw-agav" aria-hidden="true">{me.nickname.slice(0, 1).toUpperCase()}</span>{me.nickname}</button>}
          <button className="ib bi-x" onClick={close} title={t('common.close')}><IconX size={13} /></button></div>
        {!ready ? <div className="bi-body"><CommunityLogin key={me ? 'in' : 'out'} ME={ME} me={me} onDone={onChanged} /></div>
          : done ? <div className="bi-body"><div className="wfp-empty" data-wfc-done><IconCheck size={28} />{t('wfUpload.doneSubmitted')}</div>{mineList}</div>
          : <>
            <div className="wfu-scroll">
              <div className="wfu-body">
                <div className="wfc-f"><span>{t('wfUpload.field.workflowToUpload')}</span>
                  {drafts === null ? <div className="wfp-muted">{t('common.loading')}</div> : !drafts.length ? <div className="wfp-muted">{t('wfUpload.noWorkflowInChats')}</div>
                    : <Picker drafts={drafts} agents={agents} nav={nav} setNav={setNav} pick={pick} onPick={choose} onView={setView} />}
                </div>
                {pick && <>
                  <div className="wfu-grid">
                    <div className="wfu-fields">
                      <label className="wfc-f"><span>{t('wfUpload.card.titleFallback')}</span><input data-wfc-title maxLength={40} value={f.title} onChange={set('title')} /></label>
                      <label className="wfc-f"><span>{t('wfUpload.field.summary')}</span><input data-wfc-summary maxLength={120} value={f.summary} onChange={set('summary')} /></label>
                      <div className="wfc-f"><span>{t('wfUpload.field.avgTime')}</span>
                        <div className="wfu-tm">
                          <label className={`wfu-tin ${f.time === null ? 'off' : ''}`}><input data-wfc-tmin inputMode="numeric" aria-label={t('wfUpload.time.minAria')} disabled={f.time === null} value={f.time?.min ?? ''} onChange={setTime('min')} /></label>
                          <span className="wfu-tsep">~</span>
                          <label className={`wfu-tin ${f.time === null ? 'off' : ''}`}><input data-wfc-tmax inputMode="numeric" aria-label={t('wfUpload.time.maxAria')} disabled={f.time === null} value={f.time?.max ?? ''} onChange={setTime('max')} /><span>{t('wfUpload.time.min')}</span></label>
                          <label className="wfu-vary"><input type="checkbox" data-wfc-vary checked={f.time === null} onChange={(e) => { const c = e.target.checked; edit((v) => ({ ...v, time: c ? null : { min: '', max: '' } })); }} />{t('wfUpload.time.varies')}</label>
                        </div>
                      </div>
                    </div>
                    <div className="wfc-f" data-wfc-preview><span>{t('wfUpload.field.cardPreview')}</span><WfCard w={card} /></div>
                  </div>
                  <div className="wfc-f"><span>{t('wfUpload.field.type')}</span><div className="wfu-chips">{types().map(([k, w]) => { const on = f.types.includes(k); return (
                    <button key={k} type="button" className={`wfu-chip ${on ? 'on' : ''}`} data-wfc-type={k} aria-pressed={on}
                      onClick={() => edit((v) => ({ ...v, types: on ? v.types.filter((y) => y !== k) : [...v.types, k] }))}>{w}</button>); })}</div></div>
                  <div className="wfc-f"><span>{t('wfUpload.field.skills')}</span><SkillField ME={ME} known={skills} value={f.skills} onChange={(v) => edit((y) => ({ ...y, skills: v }))} onError={setErr} /></div>
                  <MdEditor key={`${pick.planId}:${ver}`} initial={readme} onChange={(t) => { setReadme(t); changed({ readme: t }); }} live={live} head={head} upload={upload} onError={setErr} as={ME} wf={wf} />
                </>}
                {mineList}
              </div>
            </div>
            <div className="wfu-foot">
              {err ? <div className="wfp-err aw-ellipsis" data-wfc-err title={err}>{err}</div> : savedAt ? <span className="wfp-muted" data-wfc-saved title={t('wfUpload.savedTip')}>{t('wfUpload.savedAt', { hhmm: hhmm(savedAt) })}</span> : <span />}
              <span className="wfp-fill" />
              <button className="aw-btn pri" data-wfc-submit disabled={busy || !pick || !f.title.trim()} title={t('wfUpload.submitTip')} onClick={submit}><IconUpload size={14} />{t('wfUpload.submit')}</button>
            </div>
          </>}
      </div>
      {view && <Viewer x={view} onClose={() => setView(null)} />}
    </div>
  );
}
