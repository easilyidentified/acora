import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Clock, Eye, GitBranch, Heading1, Heading2, ImagePlus, List, ListChecks, ListOrdered, MessageSquare, Minus, Plus, Quote, Search, Send, Sparkles, Star, Video, X } from 'lucide-react';
import { Popover as PO } from 'radix-ui';
import { cn } from 'cn';
import { api } from '../slots/awUtil.js';
import { Tip } from '@/components/Tip';
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from '@/components/ui/context-menu';
import { ICB, RING, BTN_PRI, BACK, DLG, DLG_HEAD, INPUT, CHIP, H1 } from '../slots/pageStyle.js';
import AgentAv from '../slots/AgentAv.jsx';
import { CardCanvas } from '../slots/WorkflowCard.jsx';
import { PlanEditor } from '../slots/Plan.jsx';
import { LiveMd } from '../slots/LiveMd.jsx';
import WfCard, { Face } from './WfCard.jsx';
import { IntroView, videoOf, mediaOf } from './Intro.jsx';
import { types, SKILLS_MAX, cleanSkills, planPrompt, readme0, timeOf, timeText, CODE_RE, CODE_MAX } from '../../shared/wfpack.mjs';
import { badName, NAME_MIN, NAME_MAX } from '../../shared/names.mjs';
import { shortNum } from './SkillCard.jsx';
import { t, fmtDate } from '../../shared/i18n/index.mjs';

/**
 * workflow 올리기 (v7 W11~W14 · v9 B·E·H · 12-14 T9 시안 v3 Upload): Community 화면 안 한 화면, 2단계
 * - 계정 먼저 (이메일 → 코드 → 닉네임, CommunityLogin)
 * - 1단계 고르기 = 서버 drafts(내 대화 속 workflow, 최신순) 한 목록 · agent 칩(+ 독립 대화)으로 거름 · 줄 [보기] = 읽기 전용 캔버스 창. 채팅 카드에서 왔으면(planId) 건너뜀
 * - 2단계 고치기 = Community 상세와 같은 두 칸: 왼쪽 캔버스(보기만, 고치기는 9b-3) · 오른쪽 작업 유형 · 제목 · 나(얼굴 + 닉네임) · 한 줄 설명 · 걸리는 시간(비우면 '요청에 따라 다름') · 쓰는 skill · 소개
 *     쓰는 칸 = 옅은 바탕 · 머리 '저장됨'(고친 뒤, 툴팁 = 시각) · [미리보기](남이 보는 모양, 소개 = IntroView) · 아래 오류 한 줄 + [검수 요청] 꽉 찬 단추 (고치기 = [고쳐서 다시 검수 요청])
 *   그 workflow의 초안(GET draft)을 이어 씀, 없으면 기본 칸 + 기본 소개(readme0: ## 7개 · workflow 블록 · 단계에서 만든 prompt 블록, v13)
 * - 소개 = 자유 글 한 칸 (md, LiveMd) · '/' 또는 우클릭 → 제목 · 작은 제목 · 목록 · 번호 · 할 일 · 인용 · 구분선 · 사진 · 영상 링크. 사진 줄·영상 줄 = 커서 없을 때 그림·표지 (허용 영상 주소·재생 = Intro.jsx)
 *   그림·첨부 = 붙여넣기·'/사진' 모두 upload → POST draft/file → draft:<planId>/<이름>
 * - 쓰는 skill (v13, 최대 8개): 칩 뒤 둥근 [+] → 작은 창(찾기 칸 자동 초점): 빈 말 = 등록된 skill 전부 · 두 글자부터 GitHub 저장소(GET skill-search). GitHub 것은 고를 때 저장소 확인(POST skill-check, 스킬이 없으면 한 줄 오류)
 *     꾸러미엔 저장소 이름만 실림. 등록 안 된 것 = 점선 칩 (툴팁: 검토 뒤 연결됩니다)
 * - 자동 임시 저장 (v9 H): 사람이 고칠 때만 1.5초 뒤 PUT draft(base = 읽은 rev) · 닫을 때·다른 workflow 고를 때 한 번 더. 409 = 다른 곳(AI 도구)이 고침 → 최신 다시 읽음
 * - 내가 올린 것 고치기 (v19 U10): edit = {id, pack} → 고르기 없이 칸·소개가 올린 내용으로 채워짐 · [올리기] = 같은 upload에 id (다시 검수)
 * selector: [data-wfc-up] 계정 [data-wfc-step=email|code|nick] [data-wfc-email] [data-wfc-send-code] [data-wfc-code] [data-wfc-verify] [data-wfc-email-change] [data-wfc-resend] [data-wfc-nick] [data-wfc-nick-av] [data-wfc-nick-ok]
 *   고르기 [data-wfc-pk] [data-wfc-pk-agent=all|<agent id>|solo][aria-pressed] [data-wfc-pk-wf=<planId>] [data-wfc-view=<planId>] · 보기 창 [data-wfc-viewer=<planId>] [data-wfc-viewer-body] [data-wfc-viewer-x]
 *   고치기 [data-wfc-plan=<planId>] [data-wfc-preview][aria-pressed] [data-wfc-title] [data-wfc-summary] [data-wfc-tmin] [data-wfc-tmax] [data-wfc-type=<유형>][aria-pressed]
 *   쓰는 skill [data-wfc-skills] [data-wfc-skill=<repo>][data-new] [data-wfc-skill-x] [data-wfc-skill-add] (작은 창 [data-wfc-skill-list] [data-wfc-skill-q] [data-wfc-skill-pick=<repo>][data-src=community|github])
 *   나 [data-wfc-by]
 *   소개 [data-wfc-intro] (안 = LiveMd [data-lmd]) · '/' 목록 [data-wfc-slash] [data-wfc-slash-item=<k>] · 영상 링크 칸 [data-wfc-video] · 머리 [data-wfc-head] [data-wfc-saved] · 아래 [data-wfc-submit] [data-wfc-err] · [data-wfc-done]
 */
export const STATUS = { pending: t('wfUpload.status.pending'), approved: t('wfUpload.status.approved'), rejected: t('wfUpload.status.rejected') };
const EMPTY = { title: '', summary: '', types: [], skills: [], time: { min: '', max: '' } }; // time: {min, max} 분 글자 | null(요청에 따라 다름)
const timeVal = (x) => (x === null ? null : timeOf(x) || null); // 잘못된 값(앞 > 뒤 등) = 미리보기 '요청에 따라 다름', 올리기는 서버가 한 줄 오류
const timeIn = (x) => (x == null ? null : { min: x.min ? String(x.min) : '', max: x.max ? String(x.max) : '' });
const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const wfName = (x) => x.title || x.steps.join(' → ') || 'workflow'; // 계획엔 이름이 없음 = 단계 이름 이음
const TYPE_NAME = Object.fromEntries(types());
// 짧은 시각: 오늘 14:20 · 어제 21:05 · 12월 1일
export const dayTime = (ts) => {
  const d = new Date(ts); if (!ts || Number.isNaN(d.getTime())) return '';
  const hm = hhmm(d), now = new Date(), y = new Date(Date.now() - 86400000);
  return d.toDateString() === now.toDateString() ? t('wfUpload.day.today', { hm }) : d.toDateString() === y.toDateString() ? t('wfUpload.day.yesterday', { hm }) : fmtDate(d, { month: 'long', day: 'numeric' });
};
const b64 = (file) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(r.error); r.readAsDataURL(file); });
const ERR = 'min-w-0 truncate text-[12.5px] text-err';
const LABEL = 'flex flex-col gap-1.5 text-[12.5px] font-medium text-faint';
const H4 = 'm-0 mb-1.5 text-[12.5px] font-medium text-faint';
const FIELD = 'w-full rounded-xl bg-tint text-ink outline-none placeholder:text-faint focus:shadow-[0_0_0_1.5px_var(--a-text)]'; // 쓰는 칸이 보이게 (시안 12-14)
const NUM = 'flex h-7 items-center gap-1.5 rounded-full bg-tint px-2.5 text-[12.5px] text-sub tabular-nums [&_svg]:size-3.5';
const SKC = 'flex h-8 items-center gap-1.5 rounded-full bg-chip pr-1.5 pl-3 text-[13px] font-medium text-ink-2 [&>svg]:size-3.5 [&>svg]:text-sub';
const CloseBtn = ({ onClick, ...rest }) => <Tip label={t('common.close')}><button type="button" data-k="ib bi-x" className={cn(ICB, 'size-8')} aria-label={t('common.close')} onClick={onClick} {...rest}><X className="size-[18px]" strokeWidth={1.8} /></button></Tip>;

// Community 계정 (v9 B4, 시안 1~3): 이메일 → 코드(입력칸 하나, 자릿수 = shared/wfpack.mjs CODE_RE, v19 A1) → 닉네임. 닉네임 없는 계정(me.nickname 빈칸)은 로그인 직후든 이미 로그인돼 있든 닉네임 단계부터
//   올리기 · 설정 '계정' 같은 부품. card = 미리보기 카드 · 끝나면 onDone
export function CommunityLogin({ ME, me = null, card = null, onDone }) {
  const [step, setStep] = useState(me ? 'nick' : 'email');
  const [email, setEmail] = useState(''); const [code, setCode] = useState(''); const [nick, setNick] = useState(me?.nickname || '');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const run = async (fn) => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr(e.reason || e.message); } finally { setBusy(false); } };
  const sendCode = () => run(async () => { await api('POST', '/api/wf-community/login', { as: ME, email }); setCode(''); setStep('code'); });
  const verify = () => run(async () => { const r = await api('POST', '/api/wf-community/verify', { as: ME, email, code }); if (r.me?.nickname) onDone(); else setStep('nick'); });
  const saveNick = () => run(async () => { if (badName(nick.trim())) throw new Error(t('wfcommunity.err.nickBad')); await api('POST', '/api/wf-community/nickname', { as: ME, nickname: nick }); onDone(); });
  const codeOk = CODE_RE.test(code);
  const link = cn('self-start rounded-md text-[12.5px] text-faint transition-colors hover:text-ink disabled:opacity-40', RING);
  return (
    <div className="flex flex-col gap-2.5" data-wfc-step={step}>
      {step === 'email' && <>
        <Tip label={t('wfUpload.login.emailTip')}><label className={LABEL}><span>{t('wfUpload.login.email')}</span><input className={INPUT} data-wfc-email type="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && email.trim()) sendCode(); }} placeholder="me@example.com" /></label></Tip>
        <button type="button" className={cn(BTN_PRI, 'justify-center')} data-wfc-send-code disabled={busy || !email.trim()} onClick={sendCode}>{t('wfUpload.login.getCode')}</button>
      </>}
      {step === 'code' && <>
        <div className="flex items-center gap-2 text-[13px] text-ink-2"><span className="min-w-0 truncate">{email}</span><button type="button" className={link} data-wfc-email-change onClick={() => { setErr(''); setStep('email'); }}>{t('common.change')}</button></div>
        <label className={LABEL}><span>{t('wfUpload.login.codeFromMail')}</span>
          <input className={cn(INPUT, 'font-mono tracking-[.2em]')} data-wfc-code autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={CODE_MAX}
            value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, CODE_MAX))} onKeyDown={(e) => { if (e.key === 'Enter' && codeOk && !busy) verify(); }} /></label>
        <button type="button" className={cn(BTN_PRI, 'justify-center')} data-wfc-verify disabled={busy || !codeOk} onClick={verify}>{t('wfUpload.login.confirm')}</button>
        <button type="button" className={link} data-wfc-resend disabled={busy} onClick={sendCode}>{t('wfUpload.login.resendCode')}</button>
      </>}
      {step === 'nick' && <>
        <div className="flex items-end gap-3">
          <AgentAv a={{ name: (nick.trim() || '?').toUpperCase() }} className="size-[46px] rounded-xl text-lg" data-wfc-nick-av />
          <Tip label={t('wfUpload.login.nickTip')}><label className={cn(LABEL, 'flex-1')}><span>{t('wfUpload.login.nickname')}</span>
            <input className={INPUT} data-wfc-nick autoFocus maxLength={NAME_MAX} value={nick} onChange={(e) => setNick(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && nick.trim().length >= NAME_MIN) saveNick(); }} /></label></Tip>
        </div>
        {card && <WfCard w={{ ...card, author: nick.trim() || t('wfUpload.login.nickname') }} />}
        <button type="button" className={cn(BTN_PRI, 'justify-center')} data-wfc-nick-ok disabled={busy || nick.trim().length < NAME_MIN} onClick={saveNick}>{me?.nickname ? t('common.save') : t('wfUpload.login.getStarted')}</button>
      </>}
      {err && <div className={ERR} data-wfc-err>{err}</div>}
    </div>
  );
}

// [보기] = 읽기 전용 캔버스 창 (Community '내가 올린 것' 보기도 같음). 머리 = 아이콘 · 이름 · X
export function Viewer({ x, onClose }) {
  return (
    <div data-k="bi-back" className={cn(BACK, 'z-[200]')} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={cn(DLG, 'w-[min(1100px,calc(100vw-48px))]')} role="dialog" aria-label={wfName(x)} data-wfc-viewer={x.planId}>
        <div className={DLG_HEAD}><GitBranch className="size-4 shrink-0 text-sub" strokeWidth={1.8} /><b data-wfc-viewer-name>{wfName(x)}</b><CloseBtn data-wfc-viewer-x onClick={onClose} /></div>
        <div className="px-3 pb-3" data-wfc-viewer-body><CardCanvas dkey={`wfview:${x.planId}`} plan={x.plan} readOnly big /></div>
      </div>
    </div>
  );
}

// 1단계 고르기: 내 대화 속 workflow 한 목록 (최신순, drafts 그대로) · agent 칩으로 거름
function Pick({ drafts, agents, onPick, onView }) {
  const [who, setWho] = useState('all');
  // 칩 줄 = 늘 보임 (시안): 전체 + workflow가 있는 agent · 독립 대화
  const ids = useMemo(() => { const s = [...new Set(drafts.map((x) => x.projectId || 'solo'))]; return [...s.filter((x) => x !== 'solo'), ...s.filter((x) => x === 'solo')]; }, [drafts]);
  const agentOf = (pid) => pid && pid !== 'solo' && (agents.find((y) => y.id === pid) || { id: pid, name: t('term.agent') });
  const face = (pid, cls) => { const a = agentOf(pid); return a ? <AgentAv a={a} className={cls} /> : <span className={cn('grid shrink-0 place-items-center rounded-full bg-sel', cls)}><MessageSquare className="size-3 text-sub" strokeWidth={1.9} /></span>; };
  const list = drafts.filter((x) => who === 'all' || (x.projectId || 'solo') === who);
  return (
    <div data-wfc-pk>
      <div className="-ml-1 mt-5 flex flex-wrap gap-1" role="group">
        <button type="button" className={CHIP} aria-pressed={who === 'all'} data-wfc-pk-agent="all" onClick={() => setWho('all')}>{t('wfUpload.pick.all')}</button>
        {ids.map((pid) => <button key={pid} type="button" className={CHIP} aria-pressed={who === pid} data-wfc-pk-agent={pid} onClick={() => setWho(pid)}>{face(pid, 'size-[18px] rounded-full')}{agentOf(pid)?.name || t('wfUpload.picker.standaloneChat')}</button>)}
      </div>
      <div className="mt-4 -mx-2 flex flex-col gap-0.5 animate-in fade-in-0 snap" key={who}>
        {list.map((x) => (
          <div key={x.planId} role="button" tabIndex={0} className={cn('flex h-14 cursor-pointer items-center gap-3 rounded-xl px-3 transition-colors hover:bg-hover', RING)} data-wfc-pk-wf={x.planId}
            onClick={() => onPick(x)} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onPick(x); }}>
            {face(x.projectId || 'solo', 'size-[26px] rounded-full text-[12px]')}
            <span className="flex min-w-0 flex-1 flex-col"><b className="truncate text-[14.5px] font-semibold text-ink" data-wfc-pk-name>{wfName(x)}</b><span className="truncate text-[12.5px] text-faint">{x.convTitle || ''}</span></span>
            <span className="shrink-0 text-[12.5px] text-faint tabular-nums" data-wfc-pk-meta>{t('wfUpload.picker.timeSteps', { dayTime: dayTime(x.at), n: x.steps.length })}</span>
            <Tip label={t('wfUpload.picker.viewWorkflow')}><button type="button" data-k="ib" className={ICB} data-wfc-view={x.planId} aria-label={t('wfUpload.picker.viewWorkflow')} onClick={(e) => { e.stopPropagation(); onView(x); }}><Eye className="size-4" strokeWidth={1.8} /></button></Tip>
          </div>
        ))}
      </div>
    </div>
  );
}

const fieldsOf = (f) => ({ title: f.title, summary: f.summary, types: f.types, skills: f.skills, time: timeVal(f.time) });

// 쓰는 skill (v13 · 시안 v3 Upload SkillAdd): 고른 칩 + 둥근 [+] → 작은 창 (찾기 칸 자동 초점). 목록 = 등록된 skill(빈 말 = 전부) → 구분선 → GitHub 저장소 (두 글자부터, 0.4초 뒤 찾음)
//   작은 창은 칸 안에 그림 (Portal 없음): 올리기 화면 Esc·초점이 그 칸 안에서 끝남
function SkillField({ ME, known, value, onChange, onError }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState(''); const [gh, setGh] = useState([]); const [note, setNote] = useState(''); const [busy, setBusy] = useState('');
  const t_ = q.trim().toLowerCase(), full = value.length >= SKILLS_MAX;
  useEffect(() => {
    setGh([]); setNote(''); if (t_.length < 2) return undefined;
    let off = false;
    const h = setTimeout(() => api('GET', `/api/wf-community/skill-search?as=${encodeURIComponent(ME)}&q=${encodeURIComponent(t_)}`).then((r) => { if (!off) { setGh(r.github || []); setNote(r.error || ''); } }).catch((e) => { if (!off) setNote(e.reason || e.message); }), 400);
    return () => { off = true; clearTimeout(h); };
  }, [t_, ME]);
  const reg = known.filter((s) => !value.includes(s.repo) && (!t_ || `${s.title} ${s.repo} ${s.summary || ''}`.toLowerCase().includes(t_)));
  const more = gh.filter((g) => !value.includes(g.repo) && !known.some((s) => s.repo === g.repo));
  const add = (repo) => { onChange(cleanSkills([...value, repo])); setOpen(false); setQ(''); };
  const addGh = async (repo) => {
    setBusy(repo); onError('');
    try { await api('POST', '/api/wf-community/skill-check', { as: ME, repo }); add(repo); }
    catch (e) { onError(`${repo}: ${e.reason || e.message}`); }
    finally { setBusy(''); }
  };
  const row = 'flex min-h-9 w-full items-center gap-2 rounded-lg px-2.5 py-1 text-left text-[13.5px] text-ink transition-colors hover:bg-hover disabled:opacity-40 [&>svg]:size-3.5 [&>svg]:shrink-0 [&>svg]:text-sub';
  return (
    <div className="flex flex-wrap gap-1.5" data-wfc-skills>
      {value.map((r) => { const s = known.find((x) => x.repo === r); return (
        <Tip key={r} label={s ? r : t('wfUpload.skill.connectAfterReview')}><span className={cn(SKC, !s && 'bg-transparent text-sub shadow-[inset_0_0_0_1px_var(--a-off)] [border-style:dashed]')} data-wfc-skill={r} data-new={s ? undefined : '1'}><Sparkles />{s ? s.title : r}
          <button type="button" data-k="ib" className={cn('grid size-5 place-items-center rounded-full text-sub hover:bg-hover', RING)} data-wfc-skill-x aria-label={t('wfUpload.skill.removeNamed', { r })} onClick={() => onChange(value.filter((y) => y !== r))}><X className="size-3" /></button></span></Tip>); })}
      {<PO.Root open={open && !full} onOpenChange={(o) => { setOpen(o); if (!o) setQ(''); }}>
        <Tip label={full ? t('wfUpload.skill.max', { SKILLS_MAX }) : t('wfUpload.skill.add')}><PO.Trigger asChild><button type="button" data-k="ib" aria-label={t('wfUpload.skill.add')} disabled={full} data-wfc-skill-add className={cn('grid size-8 place-items-center rounded-full bg-tint text-sub transition-colors snap hover:bg-hover hover:text-ink disabled:opacity-40 data-[state=open]:bg-sel', RING)}><Plus className="size-4" /></button></PO.Trigger></Tip>
        <PO.Content align="start" sideOffset={6} className="z-float flex max-h-[320px] w-[300px] flex-col overflow-y-auto rounded-xl bg-raise p-1.5 shadow-pop outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 snap" data-wfc-skill-list>{/* 닫힐 때 animation을 빼야 Radix가 바로 내림 (그대로 두면 끝나지 않는 나가기 animation을 기다리며 창이 남음) */}
          <label className="mb-1 flex h-9 shrink-0 items-center gap-2 rounded-lg bg-tint px-2.5"><Search className="size-4 text-faint" />
            <input autoFocus className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-faint" data-wfc-skill-q value={q} maxLength={60} placeholder={t('wfUpload.skill.searchPlaceholder')} aria-label={t('wfUpload.skill.findLabel')} onChange={(e) => setQ(e.target.value)} /></label>
          {reg.map((s) => <button key={s.repo} type="button" className={row} data-wfc-skill-pick={s.repo} data-src="community" onClick={() => add(s.repo)}><Sparkles /><span className="min-w-0 flex-1 truncate">{s.title}</span><span className="max-w-[45%] shrink-0 truncate text-[12px] text-faint">{s.repo}</span></button>)}
          {reg.length > 0 && more.length > 0 && <div className="mx-2.5 my-1 h-px shrink-0 bg-off" role="separator" />}
          {more.map((g) => <Tip key={g.repo} label={g.description || g.repo}><button type="button" className={row} data-wfc-skill-pick={g.repo} data-src="github" disabled={busy === g.repo} onClick={() => addGh(g.repo)}>
            <GitBranch /><span className="min-w-0 flex-1 truncate">{g.repo}</span><span className="flex shrink-0 items-center gap-1 text-[12px] text-faint tabular-nums"><Star className="size-3" />{shortNum(g.stars)}</span></button></Tip>)}
          {note && <div className={cn(ERR, 'px-2.5 py-1')}>{note}</div>}
        </PO.Content>
      </PO.Root>}
    </div>
  );
}

// 소개 = 자유 글 한 칸 (시안 v3 Intro IntroEdit): '/' → 넣을 것 (↑↓ Enter · Esc) · 우클릭 → 같은 목록. 사진 = ![](주소) 한 줄 · 영상 = 링크 한 줄 (허용 주소 = Intro.jsx videoOf)
const ITEMS = [['h1', Heading1, 'h1 heading', '# '], ['h2', Heading2, 'h2 heading', '## '], ['ul', List, 'bullet list', '- '], ['ol', ListOrdered, 'number', '1. '], ['task', ListChecks, 'todo check', '- [ ] '],
  ['quote', Quote, 'quote', '> '], ['hr', Minus, 'divider', '---\n'], ['img', ImagePlus, 'image photo', 'img'], ['video', Video, 'video youtube vimeo loom', 'video']];
const itemName = (k) => t(`wfUpload.intro.items.${k}`);
const fileLine = (r, file) => (r.image ? `![](${r.addr})` : `[${String(file.name || r.name).replace(/[[\]]/g, '')}](${r.addr})`);
function IntroEdit({ text, onChange, upload, onError }) {
  const view = useRef(null), box = useRef(null), fileIn = useRef(null), at = useRef(null);
  const [menu, setMenu] = useState(null); // {from, q, k, x, y, video?}
  const [link, setLink] = useState('');
  const found = menu && !menu.video ? ITEMS.filter(([k, , kw]) => !menu.q || `${itemName(k)} ${k} ${kw}`.toLowerCase().includes(menu.q.toLowerCase())) : [];
  const spot = () => { const v = view.current, c = v.coordsAtPos(v.state.selection.main.head), b = box.current.getBoundingClientRect(); return { x: c ? c.left - b.left : 0, y: c ? c.bottom - b.top : 0 }; };
  // 글 넣기: '/찾는말' 자리(from~커서)를 바꾸거나 커서 자리에. 줄 처음이 아니면 새 줄에
  const put = (ins, from) => {
    const v = view.current; if (!v) return;
    const head = v.state.selection.main.head, f = from ?? head, ln = v.state.doc.lineAt(f);
    const tx = (/^\s*$/.test(v.state.sliceDoc(ln.from, f)) ? '' : '\n') + ins;
    v.dispatch({ changes: { from: f, to: Math.max(f, head), insert: tx }, selection: { anchor: f + tx.length } });
    v.focus();
  };
  const pick = (item, from) => {
    const ins = item[3];
    if (ins === 'img') { at.current = from; setMenu(null); fileIn.current.click(); return; }
    if (ins === 'video') { setLink(''); setMenu({ from, video: true, ...spot() }); return; }
    put(ins, from); setMenu(null);
  };
  const onText = (s) => {
    onChange(s);
    const v = view.current; if (!v) return;
    const head = v.state.selection.main.head, ln = v.state.doc.lineAt(head);
    const m = v.state.sliceDoc(ln.from, head).match(/(?:^|\s)\/([^\s/]{0,12})$/);
    if (!m) { setMenu((x) => (x?.video ? x : null)); return; }
    setMenu({ from: head - m[1].length - 1, q: m[1], k: 0, ...spot() });
  };
  const keys = [
    { key: 'ArrowDown', run: () => { if (!found.length) return false; setMenu((x) => ({ ...x, k: (x.k + 1) % found.length })); return true; } },
    { key: 'ArrowUp', run: () => { if (!found.length) return false; setMenu((x) => ({ ...x, k: (x.k + found.length - 1) % found.length })); return true; } },
    { key: 'Enter', run: () => { if (!found.length) return false; pick(found[menu.k], menu.from); return true; } },
    { key: 'Escape', run: () => { if (!menu) return false; setMenu(null); return true; } },
  ];
  const addLink = () => { if (!videoOf(link.trim())) return; put(`${link.trim()}\n`, menu.from); setMenu(null); };
  // 파일 넣기 (붙여넣기 · '/사진') = upload 하나 → 그림 ![](addr) · 첨부 [이름](addr) (그림 판정 = 서버). 못 넣으면 한 줄 오류, 글 그대로
  const addFiles = async (files, from) => {
    const lines = [];
    for (const file of files) { try { lines.push(fileLine(await upload(file), file)); } catch (e) { onError(e.reason || e.message); break; } }
    if (lines.length) put(lines.join('\n'), from);
  };
  const onPaste = (e) => { const files = [...(e.clipboardData?.files || [])]; if (!files.length) return false; e.preventDefault(); addFiles(files, null); return true; };
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild className="select-text">
        <div ref={box} className="relative min-h-[160px] cursor-text rounded-xl bg-tint px-3 py-2.5 text-[14.5px] leading-[1.75] text-ink focus-within:shadow-[0_0_0_1.5px_var(--a-text)]" data-wfc-intro onKeyDown={(e) => { if (e.key === 'Escape' && menu) e.stopPropagation(); }}>
          <LiveMd value={text} onChange={onText} media={mediaOf} keys={keys} placeholder={t('wfUpload.intro.placeholder')} label={t('wfUpload.intro.label')} onPaste={onPaste} onView={(v) => { view.current = v; }} onBlur={() => setTimeout(() => { if (!view.current?.hasFocus) setMenu((x) => (x?.video ? x : null)); }, 150)}
            className="[&_.cm-content]:min-h-[140px] [&_.cm-editor]:outline-none" />
          {found.length > 0 && (
            <div role="listbox" aria-label={t('wfUpload.intro.menu')} style={{ left: Math.max(0, menu.x - 8), top: menu.y + 6 }} className="absolute z-40 max-h-[300px] w-[220px] overflow-y-auto rounded-xl bg-raise p-1.5 shadow-pop" data-wfc-slash>
              {found.map((it, n) => { const I = it[1]; return (
                <button key={it[0]} type="button" role="option" aria-selected={n === menu.k} data-wfc-slash-item={it[0]} onMouseDown={(e) => { e.preventDefault(); pick(it, menu.from); }} onMouseEnter={() => setMenu((x) => ({ ...x, k: n }))}
                  className="flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13.5px] text-ink aria-selected:bg-hover"><I className="size-4 text-sub" />{itemName(it[0])}</button>); })}
            </div>
          )}
          {menu?.video && (
            <div style={{ left: Math.max(0, menu.x - 8), top: menu.y + 6 }} className="absolute z-40 flex w-[300px] flex-col gap-1 rounded-xl bg-raise p-1.5 shadow-pop">
              <input autoFocus value={link} onChange={(e) => setLink(e.target.value)} placeholder={t('wfUpload.intro.videoLink')} aria-label={t('wfUpload.intro.items.video')} data-wfc-video
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addLink(); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setMenu(null); view.current?.focus(); } }} onBlur={() => setMenu(null)}
                className="h-9 w-full rounded-lg bg-tint px-3 text-[13.5px] text-ink outline-none placeholder:text-faint" />
              {link.trim() && !videoOf(link.trim()) && <span className="px-1.5 pb-0.5 text-[12.5px] text-err">{t('wfUpload.intro.videoOnly')}</span>}
            </div>
          )}
          <input ref={fileIn} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) addFiles([f], at.current); e.target.value = ''; }} />
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-[200px] rounded-xl bg-raise p-1.5 shadow-pop ring-0" onCloseAutoFocus={(e) => e.preventDefault()}>
        {ITEMS.map((it) => { const I = it[1]; return <ContextMenuItem key={it[0]} className="h-8 gap-2.5 rounded-lg px-2.5 text-[13.5px] text-ink focus:bg-hover [&_svg]:text-sub" onSelect={() => setTimeout(() => pick(it, null))}><I />{itemName(it[0])}</ContextMenuItem>; })}
      </ContextMenuContent>
    </ContextMenu>
  );
}

// onPick(planId) = 1단계에서 고름 → 앱이 그 workflow의 올리기 화면을 엶 (같은 탭 + 앱 ← 기록 = 1단계로 돌아감, K3). 화면 안 ← · X 없음 (D W1·U2)
export default function WfUpload({ ME, me, skills = [], planId = '', edit: pub = null, onChanged, onPick }) {
  const [drafts, setDrafts] = useState(null); const [agents, setAgents] = useState([]);
  const [pick, setPick] = useState(null); // 고치는 workflow (drafts 한 줄) · null = 1단계 고르기
  const [f, setF] = useState(EMPTY);
  const [readme, setReadme] = useState('');
  const [ver, setVer] = useState(0); // 편집기 새로 띄움 (workflow 바꿈·초안 불러옴)
  const [preview, setPreview] = useState(false);
  const [view, setView] = useState(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [done, setDone] = useState(false); const [savedAt, setSavedAt] = useState(null);
  const cur = useRef({}); // 자동 저장이 읽는 최신 값 {pick, f, readme, rev, dirty}
  const timer = useRef(null), canvas = useRef(null);
  const as = encodeURIComponent(ME), ready = !!me?.nickname;
  // 고른 workflow의 임시 저장 읽기 (없으면 기본 칸·소개)
  const load = async (x) => {
    const d = await api('GET', `/api/wf-community/draft?as=${as}&planId=${encodeURIComponent(x.planId)}`).then((r) => r.draft).catch(() => null);
    const g = d?.fields || {};
    const nf = d ? { title: g.title || '', summary: g.summary || '', types: g.types || [], skills: g.skills || [], time: timeIn(g.time) } : { ...EMPTY, title: String(x.convTitle || '').slice(0, 40) };
    const nr = d ? d.readme : readme0(planPrompt({ title: nf.title, plan: x.plan }));
    cur.current = { pick: x, f: nf, readme: nr, rev: d?.rev || 0, dirty: false };
    setPick(x); setF(nf); setReadme(nr); setVer((n) => n + 1); setSavedAt(null); setPreview(false);
  };
  // 자동 저장 한 번 (고친 것이 있을 때만). 409 = 다른 곳에서 고침 → 한 줄 알리고 최신을 다시 읽음
  const flush = async () => {
    clearTimeout(timer.current);
    const c = cur.current; if (!c.dirty || !c.pick || c.pick.edit) return; // 올린 것을 고치는 중 = 임시 저장 없음 (원본 = 올린 것)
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
  const choose = async (x) => { setErr(''); await flush(); if (onPick) onPick(x.planId); else await load(x); };
  useEffect(() => () => { flush(); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- 앱 ←로 떠나도 고친 것 저장
  useEffect(() => {
    if (!ready) return;
    if (pub) { // 올린 것 고치기 (v19 U10): 칸·소개 = 올린 내용 그대로 · workflow 그림 = 올린 것 (고르기 없음)
      const k = pub.pack, x = { edit: true, planId: 'pub-' + pub.id.replace(/\./g, '-'), convId: null, projectId: null, title: k.title, steps: [], plan: k.plan };
      const nf = { title: k.title || '', summary: k.summary || '', types: k.types || [], skills: k.skills || [], time: timeIn(k.time || null) };
      cur.current = { pick: x, f: nf, readme: k.readme || '', rev: 0, dirty: false };
      setPick(x); setF(nf); setReadme(k.readme || ''); setVer((n) => n + 1); setDrafts([]);
      return;
    }
    api('GET', `/api/org?as=${as}`).then((d) => setAgents((d.agents || []).filter((a) => a.owner === ME))).catch(() => {});
    api('GET', `/api/wf-community/drafts?as=${as}`).then((d) => { const l = d.drafts || []; setDrafts(l); const first = planId && l.find((x) => x.planId === planId); if (first) load(first); }).catch((e) => { setDrafts([]); setErr(e.reason || e.message); });
  }, [ME, ready, planId, pub?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (fn) => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr(e.reason || e.message); } finally { setBusy(false); } };
  const submit = () => run(async () => { await flush(); await api('POST', '/api/wf-community/upload', { as: ME, ...(pub ? { id: pub.id } : { convId: pick.convId, planId: pick.planId }), ...fieldsOf(f), readme }); setDone(true); onChanged(); });
  const edit = (fn) => setF((v) => { const n = fn(v); changed({ f: n }); return n; });
  const set = (k) => (e) => edit((v) => ({ ...v, [k]: e.target.value }));
  const setTime = (k) => (e) => edit((v) => ({ ...v, time: { ...v.time, [k]: e.target.value.replace(/[^0-9]/g, '').slice(0, 3) } }));
  const upload = async (file) => api('POST', '/api/wf-community/draft/file', { as: ME, planId: pick.planId, name: file.name, data: await b64(file) });
  const wf = useMemo(() => pick && { id: pick.planId, plan: pick.plan, big: false, onExpand: () => canvas.current?.querySelector('[data-plan-full]')?.click() }, [pick]);

  // 계정 · 끝 · 1단계 = 가운데 한 열
  if (!ready || done || !pick) return (
    <div className="h-full min-h-0 overflow-y-auto" role="dialog" aria-label={t('wfUpload.dialogLabel')} data-wfc-up>
      <div className={cn('mx-auto flex flex-col px-8 pt-9 pb-12', !ready ? 'max-w-[400px]' : 'max-w-[720px]')}>
        <div className="flex items-center gap-2"><h1 className={H1}>{t('wfUpload.dialogLabel')}</h1></div>
        {!ready ? <div className="mt-6"><CommunityLogin key={me ? 'in' : 'out'} ME={ME} me={me} onDone={onChanged} /></div>
          : done ? <div className="mt-16 flex flex-col items-center gap-2 text-center animate-in fade-in-0 snap" data-wfc-done><span className="grid size-12 place-items-center rounded-full bg-tint"><Check className="size-6 text-ink" strokeWidth={2} /></span><b className="mt-1 text-[18px] font-bold tracking-[-.02em] text-ink">{t('wfUpload.doneSubmitted')}</b><span className="text-[14px] text-sub">{f.title}</span></div>
          : drafts === null ? <div className="mt-6 text-[13.5px] text-faint">{t('common.loading')}</div>
          : !drafts.length ? <div className="mt-6 text-[13.5px] text-faint">{t('wfUpload.noWorkflowInChats')}</div>
          : <Pick drafts={drafts} agents={agents} onPick={choose} onView={setView} />}
        {err && <div className={cn(ERR, 'mt-3')} data-wfc-err>{err}</div>}
      </div>
      {view && <Viewer x={view} onClose={() => setView(null)} />}
    </div>
  );

  // 2단계 고치기: 왼쪽 캔버스(보기만) · 오른쪽 칸
  const typeLine = f.types.map((k) => TYPE_NAME[k]).filter(Boolean).join(' · ');
  return (
    <div className="flex h-full min-h-0" role="dialog" aria-label={t('wfUpload.dialogLabel')} data-wfc-up data-wfc-plan={pick.planId}>
      <div className="flex min-w-0 flex-1 flex-col p-3 pr-0">
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl bg-tint" ref={canvas}><PlanEditor key={pick.planId} dkey={`wfup:${pick.planId}`} initialPlan={pick.plan} readOnly fill /></div>
      </div>
      <section className="flex w-[440px] shrink-0 flex-col">
        <div className="flex h-[58px] shrink-0 items-center gap-1 pr-3 pl-4" data-wfc-head>
          <span className="min-w-0 flex-1 truncate pl-1 text-[13px] font-medium text-sub">{preview ? typeLine : ''}</span>
          {savedAt && <Tip label={`${t('wfUpload.savedAt', { hhmm: hhmm(savedAt) })} · ${t('wfUpload.savedTip')}`}><span className="mr-1 text-[12.5px] text-faint" data-wfc-saved>{t('wfUpload.saved')}</span></Tip>}
          <Tip label={preview ? t('wfUpload.previewOff') : t('wfUpload.preview')}><button type="button" data-k="ib" className={cn(ICB, 'size-8 aria-pressed:bg-sel aria-pressed:text-ink')} data-wfc-preview aria-label={t('wfUpload.preview')} aria-pressed={preview} onClick={() => setPreview((v) => !v)}><Eye className="size-[17px]" strokeWidth={1.8} /></button></Tip>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6" data-wfc-scroll>
          {preview ? <>
            <h2 className="m-0 text-[22px] leading-snug font-bold tracking-[-.02em] text-ink">{f.title}</h2>
            <span className="mt-2 flex items-center gap-1.5 text-[13px] font-medium text-ink-2" data-wfc-by><Face name={me.nickname} />{me.nickname}</span>
            {f.summary && <p className="m-0 mt-3 text-[14.5px] leading-[1.6] text-ink-2">{f.summary}</p>}
            <div className="mt-3 flex"><span className={NUM}><Clock />{timeText(timeVal(f.time))}</span></div>
            {f.skills.length > 0 && <div className="mt-5"><h4 className={H4}>{t('wfUpload.field.skills')}</h4><div className="flex flex-wrap gap-1.5">{f.skills.map((r) => <span key={r} className={cn(SKC, 'pr-3')}><Sparkles />{skills.find((x) => x.repo === r)?.title || r}</span>)}</div></div>}
            <div className="mt-6"><IntroView text={readme} as={ME} wf={wf} /></div>
          </> : <>
            <div className="-mx-1 mb-3 flex flex-wrap gap-1" role="group" aria-label={t('wfUpload.field.type')}>
              {types().map(([k, w]) => { const on = f.types.includes(k); return (
                <button key={k} type="button" className={cn(CHIP, 'h-7 px-2.5 text-[12.5px] text-faint')} data-wfc-type={k} aria-pressed={on} onClick={() => edit((v) => ({ ...v, types: on ? v.types.filter((y) => y !== k) : [...v.types, k] }))}>{w}</button>); })}
            </div>
            <input className={cn(FIELD, 'px-3 py-1.5 text-[22px] leading-snug font-bold tracking-[-.02em]')} data-wfc-title maxLength={40} value={f.title} onChange={set('title')} placeholder={t('wfUpload.card.titleFallback')} aria-label={t('wfUpload.card.titleFallback')} />
            <span className="mt-2 flex items-center gap-1.5 px-1 text-[13px] font-medium text-ink-2" data-wfc-by><Face name={me.nickname} />{me.nickname}</span>
            <textarea className={cn(FIELD, 'mt-3 block resize-none px-3 py-2 text-[14.5px] leading-[1.6] text-ink-2')} data-wfc-summary rows={2} maxLength={120} value={f.summary} onChange={set('summary')} placeholder={t('wfUpload.field.summary')} aria-label={t('wfUpload.field.summary')} />
            <div className="mt-3 flex items-center gap-1.5">
              <Tip label={t('wfUpload.time.tip')}><span className={cn(NUM, 'pr-2', f.time === null && 'opacity-45')}><Clock />
                <input className="w-7 bg-transparent text-center text-ink outline-none placeholder:text-faint" data-wfc-tmin inputMode="numeric" placeholder="–" aria-label={t('wfUpload.time.minAria')} disabled={f.time === null} value={f.time?.min ?? ''} onChange={setTime('min')} />~
                <input className="w-7 bg-transparent text-center text-ink outline-none placeholder:text-faint" data-wfc-tmax inputMode="numeric" placeholder="–" aria-label={t('wfUpload.time.maxAria')} disabled={f.time === null} value={f.time?.max ?? ''} onChange={setTime('max')} />{t('wfUpload.time.min')}</span></Tip>
              <button type="button" className={cn(CHIP, 'h-7 px-2.5 text-[12.5px] text-faint')} data-wfc-vary aria-pressed={f.time === null} onClick={() => edit((v) => ({ ...v, time: v.time === null ? { min: '', max: '' } : null }))}>{t('wfUpload.time.varies')}</button>
            </div>
            <div className="mt-5"><h4 className={H4}>{t('wfUpload.field.skills')}</h4><SkillField ME={ME} known={skills} value={f.skills} onChange={(v) => edit((y) => ({ ...y, skills: v }))} onError={setErr} /></div>
            <div className="mt-6"><IntroEdit key={`${pick.planId}:${ver}`} text={readme} onChange={(s) => { setReadme(s); changed({ readme: s }); }} upload={upload} onError={setErr} /></div>
          </>}
        </div>
        <div className="flex shrink-0 flex-col gap-2 px-6 pt-2 pb-5">
          {err && <Tip label={err}><div className={ERR} data-wfc-err>{err}</div></Tip>}
          <Tip label={t('wfUpload.submitTip')}><button type="button" className={cn(BTN_PRI, 'h-10 w-full justify-center px-5 text-[14px] font-semibold')} data-wfc-submit disabled={busy || !f.title.trim()} onClick={submit}><Send className="size-4" strokeWidth={2} />{pub ? t('wfUpload.resubmit') : t('wfUpload.submit')}</button></Tip>
        </div>
      </section>
      {view && <Viewer x={view} onClose={() => setView(null)} />}
    </div>
  );
}
