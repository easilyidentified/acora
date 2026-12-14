import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, Check, ChevronLeft, Clock, Copy, Download, Eye, Heart, MessageSquare, Pencil, Play, Plus, Search, Sparkles, Star, Upload, User, X } from 'lucide-react';
import { cn } from 'cn';
import { api, copyText } from '../slots/awUtil.js';
import { Tip } from '@/components/Tip';
import { ICB, RING, ROW, PAGE, PAGE_IN, H1, CHIP, BTN, BTN_PRI, BACK, DLG_HEAD } from '../slots/pageStyle.js';
import WfUpload, { STATUS, Viewer, dayTime } from './WfUpload.jsx';
import { ItemMore, MORE_HOVER, useItemMenu } from '../slots/ItemMenu.jsx';
import WfHelper from './WfHelper.jsx';
import WfCard, { mapPlan, Face } from './WfCard.jsx';
import SkillCard, { shortNum } from './SkillCard.jsx';
import AgentAv from '../slots/AgentAv.jsx';
import WorkflowMini from '../slots/WorkflowMini.jsx';
import { PlanEditor } from '../slots/Plan.jsx';
import { types, timeText } from '../../shared/wfpack.mjs';
import { partToClip } from '../../shared/parts.mjs';
import { IntroView } from './Intro.jsx';
import { t } from '../../shared/i18n/index.mjs';

/**
 * Community 화면 하나 (v7 W0 Workflows → v13 Community = workflow + skill · 12-14 T9 시안 v3 Community): 목록 = 서버(Supabase) 하나 (server/wfcommunity.mjs, 줄마다 kind). workflow는 PC에 받아 두지 않음
 * 머리 = Community · 도우미(WfHelper) · 올리기(WfUpload = 이 화면 안 전체, workflow만) · 내가 올린 것. 탭 = Saved(내가 고정한 id, 이 PC) · 추천(♥순 전체 = 서버 순서) · 작업 유형 7개(shared/wfpack.mjs TYPES) · 찾기
 *   탭 아래 전체 / Workflows / Skills = 지금 탭에 두 종류가 섞일 때만 (탭을 바꾸면 전체로)
 * 카드(WfCard · SkillCard) → 상세 팝업 (겹쳐 쌓임: 쓰는 skill · 이 skill을 쓰는 workflow를 누르면 위에 또 하나. 닫기·Esc·바탕 = 맨 위 하나만). 열 때 초점 = 팝업 자체
 *   카드 메뉴(우클릭 = ⋯): workflow = 바로 써보기 · 복사 · ─ · Saved에 넣기/빼기 / skill = 설치 · ─ · Saved
 *   workflow = 왼쪽 읽기 전용 캔버스(이동·확대·전체 화면) · 오른쪽 머리(유형 · ♥ · Saved · 닫기) / 제목 / 닉네임 / 한 줄 설명 / 숫자 / 쓰는 skill / 소개(IntroView = 대화 렌더러 + 영상 재생) / 아래 [복사] [바로 써보기] · 내가 올린 것 = [수정] 하나
 *   소개 속 ```workflow = 지도 + [캔버스 펼치기] → 왼쪽 캔버스 전체 화면
 *   skill = 한 칸: 저장소 · 숫자 · 이 skill을 쓰는 workflow · 소개 · 아래 [설치] (= 신뢰 문 → Plugins 목록 출처 길 POST /api/plugins/action catalog-add cat:community:<id>. 넣은 것 = [설치됨], 등록 판이 바뀌면 [업데이트])
 * 신뢰 문 하나 act (W8 · 12-14 W2): 모든 입구(팝업·카드 메뉴·도우미)가 지남. trusted(다시 묻지 않음)에 있으면 복사·설치 = 바로, 써보기 = agent 단계부터
 *   써보기 = 확인 창 하나(TrustAsk) 안에서 agent → 새 대화 / 기존 대화 → onTry({agentId|null, convId|null, id, trust}) → AgentWorkspace 'acora:wf-try' → 서버 wf-start (사용 수 +1도 서버)
 *   [신뢰하고 복사] → 전체 꾸러미(/pack) → partToClip({type:'workflow', title, plan}) 클립보드 (입력칸·캔버스에 붙임) → POST copied (사용 수 +1, 12-14 W7)
 * selector: [data-workflows-page] [data-wf-tab=saved|rec|<유형>][aria-selected] [data-wf-cnt] [data-wf-q] [data-wf-kind=all|workflow|skill][aria-pressed] [data-wf-more] [data-wf-empty] [data-wf-go-rec] [data-wf-off] [data-wf-err] [data-wf-upload] [data-wf-ai] [data-wf-mine]
 *   내가 올린 것 창 [data-wf-mine-pop] [data-wf-mine-row=<id>][data-status] [data-wf-mine-empty] (줄 ⋮ = ItemMenu: 보기 · 수정 · 삭제)
 *   카드 WfCard.jsx · SkillCard.jsx · 우클릭·⋯ 메뉴 [data-item-menu="workflow"|"skill"] [data-item-act="try"|"copy"|"install"|"save"]
 *   팝업 [data-wf-panel=<id>][data-kind] [data-wf-canvas] [data-wf-head] [data-wf-like][aria-pressed] [data-wf-save][aria-pressed] [data-wf-close] [data-wf-author] [data-wf-sum] [data-wf-nums] [data-wf-n] [data-wf-uses] [data-wf-use=<skill id>] [data-sk-users] [data-sk-user=<workflow id>] [data-wf-readme] [data-wf-copy-pack] [data-wf-try] [data-wf-edit] [data-wf-install][data-state=new|update|done]
 *   신뢰 창 [data-wf-trust=<id>][data-step=trust|agent|conv] [data-wf-trust-who] [data-wf-trust-again] [data-wf-trust-cancel] [data-wf-trust-ok]
 *     agent 단계 [data-wf-agent=<agent id>|solo] [data-wf-agent-name] · 대화 단계 [data-wf-agent-back] [data-wf-new=<agent id>|solo] [data-wf-conv=<conv id>] [data-wf-conv-more]
 */
const TABS = [['saved', 'Saved'], ['rec', t('workflowsPage.tabs.recommended')], ...types()];
const TYPE_NAME = Object.fromEntries(types());
const KINDS = [['all', t('workflowsPage.kinds.all')], ['workflow', t('term.workflows')], ['skill', t('term.skills')]], KIND_TAG = { workflow: t('workflowsPage.tag.workflow'), skill: t('workflowsPage.tag.skill') };
const MORE = 60; // 한 번에 그리는 카드 수 (v16 4단계: 1,050장 한꺼번에 = 약 2.2초 → 나눠 그림)
const TAB = cn(CHIP, 'aria-selected:bg-sel aria-selected:text-ink');
const BIG = cn(BTN, 'h-10 justify-center px-5 text-[14px] font-semibold');

// 신뢰 확인 → (써보기면) agent 고르기 → 새 대화 / 기존 대화 = 창 하나 (시안 v3 Community TrustAsk, 12-14 W2 · VS Code '게시자 신뢰' 방식)
//   ask = {x, act:'try'|'copy'|'install', skip(이미 신뢰 = agent 단계부터)} · onTrust(again) = [신뢰하고 …] · onPick({agentId|null, convId|null}) = 써보기 시작
//   기존 대화 = 그 agent(없으면 agent 없는 대화)의 대화 최신순 5 → '모두 보기 (n)' 10 → '더 보기' +10. Esc = 화면의 Esc 하나가 닫음
const STEP_ROW = cn(ROW, 'px-2.5');
function TrustAsk({ ME, ask, onTrust, onPick, onClose }) {
  const [step, setStep] = useState(ask.skip ? 'agent' : 'trust');
  const [again, setAgain] = useState(false);
  const [agent, setAgent] = useState(null); // 고른 agent {id|null, name, a?}
  const [n, setN] = useState(5);
  const [agents, setAgents] = useState(null), [convs, setConvs] = useState([]);
  const tryIt = ask.act === 'try', x = ask.x;
  useEffect(() => {
    if (!tryIt) return;
    api('GET', `/api/org?as=${encodeURIComponent(ME)}`).then((d) => setAgents((d.agents || []).filter((a) => a.owner === ME))).catch(() => setAgents([]));
    api('GET', `/api/convs?as=${encodeURIComponent(ME)}`).then((d) => setConvs(d.convs || [])).catch(() => {});
  }, [ME, tryIt]);
  const wordName = t(x.kind === 'skill' ? 'term.skill' : 'term.workflow'); // 화면 이름 (한국어 화면 = 스킬·워크플로)
  const verb = t({ try: 'workflowsPage.action.try', copy: 'common.copy', install: 'workflowsPage.action.install' }[ask.act]);
  const ok = async () => { await onTrust(again); if (tryIt) setStep('agent'); };
  const mine = agent ? convs.filter((c) => (c.projectId || null) === agent.id).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))) : [];
  const H = 'm-0 text-[16px] leading-snug font-semibold text-ink';
  return (
    <div data-k="bi-back" className="fixed inset-0 z-[200]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="fixed inset-x-0 top-[18vh] mx-auto flex max-h-[64vh] w-[400px] max-w-[calc(100vw-40px)] flex-col rounded-2xl bg-box p-5 shadow-pop animate-in fade-in-0 snap" role="dialog" aria-label={t('workflowsPage.trust.ariaLabel', { word: wordName })} data-wf-trust={x.id} data-step={step}>
        {step === 'trust' && <>
          <h4 className={H} data-wf-trust-who>{t('workflowsPage.trust.title', { author: x.author, title: x.title })}</h4>
          <p className="m-0 mt-1.5 text-[13.5px] leading-[1.6] text-sub">{t('workflowsPage.trust.desc')}</p>
          <label className="mt-4 flex items-center gap-2 text-[13.5px] text-ink-2"><input type="checkbox" className="size-4 accent-(--a-text)" data-wf-trust-again checked={again} onChange={(e) => setAgain(e.target.checked)} />{t('workflowsPage.trust.again')}</label>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className={cn(BTN, 'h-9 px-4 text-[13.5px]')} data-wf-trust-cancel onClick={onClose}>{t('common.cancel')}</button>
            <button type="button" className={cn(BTN_PRI, 'h-9 px-4 text-[13.5px]')} data-wf-trust-ok autoFocus onClick={ok}>{t('workflowsPage.trust.confirm', { verb })}</button>
          </div>
        </>}
        {step === 'agent' && <>
          <h4 className={H}>{t('workflowsPage.picker.heading')}</h4>
          <div className="mt-3 -mx-2 flex min-h-0 flex-col gap-0.5 overflow-y-auto">
            {agents === null ? <div className="px-2.5 py-2 text-[13px] text-faint">{t('common.loading')}</div>
              : [...agents.map((a) => ({ id: a.id, name: a.name, a })), { id: null, name: t('workflowsPage.picker.noAgent') }].map((g) => (
                <button key={g.id || 'solo'} type="button" className={STEP_ROW} data-wf-agent={g.id || 'solo'} onClick={() => { setAgent(g); setN(5); setStep('conv'); }}>
                  {g.a ? <AgentAv a={g.a} className="size-[22px] rounded-full" /> : <span className="grid size-[22px] shrink-0 place-items-center rounded-full bg-sel"><User className="size-3.5 text-sub" /></span>}
                  <span className="min-w-0 flex-1 truncate" data-wf-agent-name>{g.name}</span>
                </button>))}
          </div>
        </>}
        {step === 'conv' && <>
          <div className="-ml-2 flex items-center gap-1">
            <Tip label={t('workflowsPage.picker.back')}><button type="button" data-k="ib" className={cn(ICB, 'size-8')} data-wf-agent-back aria-label={t('workflowsPage.picker.back')} onClick={() => setStep('agent')}><ChevronLeft className="size-[18px]" strokeWidth={1.8} /></button></Tip>
            <h4 className={cn(H, 'flex min-w-0 items-center gap-2')}>{agent.a && <AgentAv a={agent.a} className="size-[22px] rounded-full" />}<span className="truncate">{agent.name}</span></h4>
          </div>
          <div className="mt-3 -mx-2 flex min-h-0 flex-col gap-0.5">
            <button type="button" className={STEP_ROW} data-wf-new={agent.id || 'solo'} onClick={() => onPick({ agentId: agent.id, convId: null })}><span className="grid size-[22px] shrink-0 place-items-center rounded-full bg-primary text-primary-foreground"><Plus className="size-3.5" strokeWidth={2.4} /></span>{t('common.newChat')}</button>
            {mine.length > 0 && <h4 className="m-0 mt-3 mb-1 px-2.5 text-[12.5px] font-medium text-faint">{t('workflowsPage.picker.existing')}</h4>}
            <div className={cn('flex min-h-0 flex-col gap-0.5', n > 5 && 'overflow-y-auto')}>
              {mine.slice(0, n).map((c) => (
                <button key={c.id} type="button" className={STEP_ROW} data-wf-conv={c.id} onClick={() => onPick({ agentId: agent.id, convId: c.id })}>
                  <MessageSquare className="size-4 shrink-0 text-sub" strokeWidth={1.8} /><span className="min-w-0 flex-1 truncate">{c.title}</span><span className="shrink-0 text-[12px] text-faint">{dayTime(c.updatedAt)}</span>
                </button>))}
              {mine.length > n && <button type="button" className={cn('mt-1 h-9 shrink-0 rounded-xl text-[13px] font-medium text-sub transition-colors snap hover:bg-hover hover:text-ink', RING)} data-wf-conv-more onClick={() => setN(n === 5 ? 10 : n + 10)}>{n === 5 ? t('workflowsPage.picker.showAll', { n: mine.length }) : t('common.more')}</button>}
            </div>
          </div>
        </>}
      </div>
    </div>
  );
}

const Toggle = ({ on, label, icon: I, ...rest }) => (
  <Tip label={label}><button type="button" data-k="ib" className={cn(ICB, 'size-8 aria-pressed:bg-sel aria-pressed:text-ink')} aria-label={label} aria-pressed={on} {...rest}><I className="size-[17px]" strokeWidth={1.8} fill={on ? 'currentColor' : 'none'} /></button></Tip>
);
const NUM = 'flex h-7 items-center gap-1.5 rounded-full bg-tint px-2.5 text-sub [&_svg]:size-3.5';
const LINK = cn('flex h-8 items-center gap-1.5 rounded-full bg-chip px-3 text-[13px] font-medium text-ink-2 transition-colors hover:bg-chip-hover [&_svg]:size-3.5 [&_svg]:text-sub', RING);
const H4 = 'm-0 mb-1.5 text-[12.5px] font-medium text-faint';

// upload = 올리기 탭 (K3, AgentWorkspace 'upload' 탭): {planId?, edit?} 이면 처음부터 올리기 화면 · onUpload(v) = 올리기 열기 (같은 탭 + 앱 ← 기록, Ctrl+클릭 = 새 탭)
export default function WorkflowsPage({ ME, upload = null, onTry, onUpload }) {
  const [d, setD] = useState(null); // GET /api/wf-community {on, items, saved, trusted, me, mine, error?}
  const [err, setErr] = useState('');
  const [tab, setTab] = useState('rec');
  const [kind, setKind] = useState('all'); // 종류 거르기 (탭 안에서)
  const [q, setQ] = useState(''); // 찾기
  const [more, setMore] = useState({ view: '', n: MORE }); // [더보기]로 늘린 수 (그 탭·종류에서만)
  const [busyId, setBusyId] = useState(''); // 설치 중인 skill
  const [stack, setStack] = useState([]); // 겹쳐 연 상세 팝업 (id 목록, 맨 끝 = 맨 위)
  const [copied, setCopied] = useState(''); // 방금 복사한 workflow id ([복사] → 체크 잠깐)
  const [ai, setAi] = useState(false); // Community 도우미 창
  const [up] = useState(() => (upload ? (upload.edit ? { edit: upload.edit } : upload.planId || true) : false)); // false | true | planId (채팅 카드에서 연 그 workflow) | {edit:{id, pack}} (내가 올린 것 고치기, v19 U10)
  const [mineOpen, setMineOpen] = useState(false); // '내가 올린 것' 창
  const [seen, setSeen] = useState(null); // 내가 올린 것 보기 (읽기 전용 캔버스)
  const [ask, setAsk] = useState(null); // 신뢰 확인 창 {x, act, skip}
  const [packs, setPacks] = useState({}); // id → 전체 꾸러미(소개 readme 포함) | {loading} | {error} (팝업 캔버스·소개)
  const root = useRef(null), canvases = useRef({});
  const menu = useItemMenu();
  const as = encodeURIComponent(ME);
  const load = useCallback((fresh) => api('GET', `/api/wf-community?as=${as}${fresh ? '&fresh=1' : ''}`).then((x) => { setD(x); setErr(x.error || ''); })
    .catch((e) => { setD((v) => v || { on: true, items: [], saved: [], trusted: [], mine: [] }); setErr(t('workflowsPage.err.loadList', { v: e.reason || e.message })); }), [as]);
  useEffect(() => { load(false); }, [load]);
  useEffect(() => {
    const on = (ev) => { const m = ev.detail || {}; if (m.type === 'WF_CATALOG_UPDATED' && m.as === ME) setD((v) => v && { ...v, saved: m.saved, trusted: m.trusted }); if (m.type === 'SSE_OPEN') load(false); };
    window.addEventListener('mmp:sse', on);
    return () => window.removeEventListener('mmp:sse', on);
  }, [ME, load]);
  // Esc 하나 = 맨 위 하나만 닫음: 신뢰 창 → 보기 창 → 팝업 맨 위. 캔버스 전체 화면·항목 메뉴·확인 창은 그쪽이 먼저
  useEffect(() => {
    const key = (e) => {
      if (e.key !== 'Escape' || !root.current?.offsetParent || document.querySelector('[data-plan-full-on], [data-item-menu], [data-del-ask]')) return;
      if (ask) setAsk(null); else if (seen) setSeen(null); else if (stack.length) setStack((s) => s.slice(0, -1));
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [ask, seen, stack.length]);
  // 팝업을 열면 초점 = 팝업 자체 (첫 단추면 툴팁이 떠서 Esc 한 번을 먹음, 시안 Detail onOpenAutoFocus)
  useEffect(() => { [...(root.current?.querySelectorAll('[data-wf-panel]') || [])].pop()?.focus(); }, [stack.length]);
  const items = d?.items || [], saved = d?.saved || [], trusted = d?.trusted || [];
  const tabList = useMemo(() => (tab === 'saved' ? saved.map((id) => items.find((w) => w.id === id)).filter(Boolean) : tab === 'rec' ? items : items.filter((w) => w.types.includes(tab))), [items, saved, tab]);
  const both = tabList.some((w) => w.kind === 'skill') && tabList.some((w) => w.kind === 'workflow');
  const qs = q.trim().toLowerCase();
  const list = useMemo(() => tabList.filter((w) => (kind === 'all' || w.kind === kind) && (!qs || `${w.title} ${w.summary || ''} ${w.author} ${w.repo || ''}`.toLowerCase().includes(qs))), [tabList, kind, qs]);
  const goTab = (k) => { setTab(k); setKind('all'); };
  // 그리는 수 (v16 4단계): 처음 60 · [더보기] +60 · 탭·종류·찾는 말이 바뀌면 다시 60 (view가 다르면 처음 값). 거르기·개수·Saved는 전체 목록 그대로
  const view = `${tab}:${kind}:${qs}`, shown = more.view === view ? more.n : MORE;
  if (more.view !== view) setMore({ view, n: MORE }); // 다른 탭·종류에 갔다 돌아와도 60부터 (그리는 중 맞춤, effect 없이)
  const getPack = (id) => api('GET', `/api/wf-community/pack?as=${as}&id=${encodeURIComponent(id)}`).then((r) => r.pack);
  const getFull = (w) => (w.kind === 'skill' ? api('GET', `/api/wf-community/skill?as=${as}&id=${encodeURIComponent(w.id)}`).then((r) => r.skill) : getPack(w.id));
  useEffect(() => {
    for (const id of stack) {
      const w = items.find((x) => x.id === id); if (!w || packs[id]) continue;
      setPacks((p) => ({ ...p, [id]: { loading: true } }));
      getFull(w).then((pk) => setPacks((p) => ({ ...p, [id]: pk })))
        .catch((e) => setPacks((p) => ({ ...p, [id]: { error: e.reason || e.message } })));
    }
  }, [stack, items]); // eslint-disable-line react-hooks/exhaustive-deps

  const setLists = (r) => setD((v) => ({ ...v, saved: r.saved, trusted: r.trusted }));
  const toggleSave = (w, on) => api('PUT', '/api/wf-saved', { as: ME, id: w.id, saved: on }).then(setLists).catch((e) => setErr(t('workflowsPage.err.save', { v: e.reason || e.message })));
  const patch = (id, v) => setD((x) => ({ ...x, items: x.items.map((y) => (y.id === id ? { ...y, ...v } : y)) }));
  const like = async (x) => {
    const liked = !x.liked; patch(x.id, { liked, likes: Math.max(0, (x.likes || 0) + (liked ? 1 : -1)) });
    try { const r = await api('POST', '/api/wf-community/like', { as: ME, id: x.id, liked }); patch(x.id, { liked: r.liked, likes: r.likes }); }
    catch (e) { patch(x.id, { liked: x.liked, likes: x.likes }); setErr(e.reason || e.message); }
  };
  // 신뢰 문 하나 (W8 · 12-14 W2): 다시 묻지 않음 목록에 있으면 복사·설치 = 바로, 써보기 = 창의 agent 단계부터. 아니면 확인 창 (체크하면 PUT /api/wf-trust)
  const act = (x, k) => (trusted.includes(x.id) && k !== 'try' ? DO[k](x) : setAsk({ x, act: k, skip: trusted.includes(x.id) }));
  const okTrust = async (again) => {
    const a = ask;
    if (again) await api('PUT', '/api/wf-trust', { as: ME, id: a.x.id, trusted: true }).then(setLists).catch((e) => setErr(t('workflowsPage.err.remember', { v: e.reason || e.message })));
    if (a.act !== 'try') { setAsk(null); DO[a.act](a.x); }
  };
  // 팝업 열기 (카드 · 도우미 · 쓰는 skill 칩): 맨 위가 같은 것이면 그대로
  const open = (w) => setStack((s) => (s.at(-1) === w.id ? s : [...s, w.id]));
  // skill 설치 (v13): 같은 신뢰 문 → Plugins 목록 출처 길. 끝나면 목록을 다시 읽어 [설치됨]
  const DO = {
    install: async (s) => {
      setBusyId(s.id); setErr('');
      try { await api('POST', '/api/plugins/action', { action: 'catalog-add', key: `cat:community:${s.id}` }); await load(false); }
      catch (e) { setErr(t('workflowsPage.err.install', { v: e.reason || e.message })); }
      finally { setBusyId(''); }
    },
    copy: async (w) => {
      try { const p = await getPack(w.id); await copyText(partToClip({ type: 'workflow', title: p.title, plan: p.plan })); setErr(''); setCopied(w.id); setTimeout(() => setCopied((c) => (c === w.id ? '' : c)), 1500); }
      catch (e) { setErr(t('workflowsPage.err.copy', { v: e.reason || e.message })); return; }
      api('POST', '/api/wf-community/copied', { as: ME, id: w.id }).then(() => setD((v) => ({ ...v, items: v.items.map((y) => (y.id === w.id ? { ...y, tries: (y.tries || 0) + 1 } : y)) }))).catch(() => {}); // 사용 수 +1 (실패해도 복사는 됨)
    },
  };
  const install = (s) => act(s, 'install'), tryPack = (w) => act(w, 'try'), copyPack = (w) => act(w, 'copy');
  const start = (x) => { const a = ask; setAsk(null); setStack([]); onTry?.({ ...x, id: a.x.id, ...(a.skip ? {} : { trust: true }) }); };
  const editMine = (x) => api('GET', `/api/wf-community/mine?as=${as}&id=${encodeURIComponent(x.id)}`).then((r) => openUpload({ edit: { id: r.item.id, pack: r.item.pack } })).catch((e) => setErr(e.reason || e.message));
  const openUpload = (v) => { setStack([]); setMineOpen(false); onUpload?.(v); }; // 올리기 = 페이지 (K3): 이 화면 안이 아니라 앱이 엶

  // 상세 팝업 하나 (i = 쌓인 순서)
  const detail = (id, i) => {
    const x = items.find((w) => w.id === id); if (!x) return null;
    const pk = packs[id], skill = x.kind === 'skill', isSaved = saved.includes(id), mine = !skill && (d?.mine || []).some((m) => m.id === id); // 내가 올린 것 = 아래 단추 [수정] 하나
    const uses = !skill ? (x.skills || []).map((r) => items.find((s) => s.kind === 'skill' && s.repo === r)).filter(Boolean) : [];
    const users = skill ? items.filter((w) => w.kind === 'workflow' && (w.skills || []).includes(x.repo)) : [];
    const wf = pk?.plan ? { id, plan: pk.plan, big: false, onExpand: () => canvases.current[id]?.querySelector('[data-plan-full]')?.click() } : null;
    const done = x.installed && !x.update;
    return (
      <div key={`${i}:${id}`} data-k="bi-back" className={cn(BACK, i > 0 && 'bg-black/10')} style={{ zIndex: 91 + i * 2 }} onMouseDown={(e) => e.target === e.currentTarget && setStack((s) => s.slice(0, i))}>
        <div className={cn('fixed inset-x-0 bottom-6 mx-auto flex overflow-hidden rounded-3xl bg-box shadow-pop outline-none animate-in fade-in-0 snap', skill ? 'top-[calc(var(--tb,0px)+48px)] bottom-12 w-[min(560px,calc(100%-96px))]' : 'top-[calc(var(--tb,0px)+24px)] w-[min(1320px,calc(100%-48px))]')}
          role="dialog" aria-label={x.title} tabIndex={-1} data-wf-panel={id} data-kind={x.kind}>
          {!skill && (
            <div className="flex min-w-0 flex-1 flex-col p-3 pr-0">
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl bg-tint" data-wf-canvas ref={(el) => { canvases.current[id] = el; }}>
                {pk?.plan ? <PlanEditor dkey={`community:${id}`} initialPlan={pk.plan} readOnly fill /> : <div className="grid min-h-0 flex-1 place-items-center p-8"><WorkflowMini plan={mapPlan(x.map)} className="max-h-full w-full opacity-60" /></div>}
              </div>
            </div>
          )}
          <section className={cn('flex min-h-0 flex-col', skill ? 'flex-1' : 'w-[440px] shrink-0')}>
            <div className="flex h-[58px] shrink-0 items-center gap-1 pr-3 pl-6">
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-sub" data-wf-head>{skill ? x.repo : (x.types || []).map((k) => TYPE_NAME[k]).filter(Boolean).join(' · ')}</span>
              <Toggle on={!!x.liked} label={x.liked ? t('workflowsPage.like.unlike') : t('workflowsPage.like.like')} icon={Heart} data-wf-like onClick={() => like(x)} />
              <Toggle on={isSaved} label={isSaved ? t('workflowsPage.panel.unsave') : t('workflowsPage.panel.save')} icon={Bookmark} data-wf-save onClick={() => toggleSave(x, !isSaved)} />
              <Tip label={t('common.close')}><button type="button" data-k="ib bi-x" className={cn(ICB, 'size-8')} data-wf-close aria-label={t('common.close')} onClick={() => setStack((s) => s.slice(0, i))}><X className="size-[18px]" strokeWidth={1.8} /></button></Tip>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">
              <h2 className="m-0 text-[22px] leading-snug font-bold tracking-[-.02em] text-ink">{x.title}</h2>
              <span className="mt-2 flex items-center gap-1.5 text-[13px] font-medium text-ink-2" data-wf-author><Face name={x.author} />{x.author}</span>
              {x.summary && <p className="m-0 mt-3 text-[14.5px] leading-[1.6] text-ink-2" data-wf-sum>{x.summary}</p>}
              <div className="mt-3 flex flex-wrap gap-1.5 text-[12.5px] tabular-nums" data-wf-nums>
                {skill ? <Tip label={t('workflowsPage.panel.githubStars')}><span className={NUM} data-wf-n><Star />{shortNum(x.stars)}</span></Tip> : <Tip label={t('workflowsPage.panel.authorEstimate')}><span className={NUM} data-wf-n><Clock />{timeText(x.time)}</span></Tip>}
                <Tip label={t('workflowsPage.like.like')}><span className={NUM} data-wf-n><Heart />{x.likes || 0}</span></Tip>
                {skill ? <Tip label={t('workflowsPage.panel.installCount')}><span className={NUM} data-wf-n><Download />{x.tries || 0}</span></Tip> : <Tip label={t('workflowsPage.panel.useCount')}><span className={NUM} data-wf-n><Play />{x.tries || 0}</span></Tip>}
              </div>
              {uses.length > 0 && <div className="mt-5" data-wf-uses><h4 className={H4}>{t('workflowsPage.panel.usesSkills')}</h4><div className="flex flex-wrap gap-1.5">{uses.map((s) => <Tip key={s.id} label={s.repo}><button type="button" className={LINK} data-wf-use={s.id} onClick={() => open(s)}><Sparkles />{s.title}</button></Tip>)}</div></div>}
              {users.length > 0 && <div className="mt-5" data-sk-users><h4 className={H4}>{t('workflowsPage.panel.skillUsers')}</h4><div className="flex flex-wrap gap-1.5">{users.map((w) => <button key={w.id} type="button" className={LINK} data-sk-user={w.id} onClick={() => open(w)}>{w.title}</button>)}</div></div>}
              <div className="mt-6">
                {!pk || pk.loading || pk.error ? <div className={cn('text-[13px]', pk?.error ? 'text-err' : 'text-faint')}>{pk?.error || t('common.loading')}</div>
                  : pk.readme ? <div data-wf-readme><IntroView text={pk.readme} as={ME} wf={wf} /></div> : null}
              </div>
            </div>
            <div className="relative flex shrink-0 gap-2 px-6 pt-2 pb-5">
              {mine
                ? <button type="button" className={cn(BIG, 'flex-1 bg-primary text-primary-foreground hover:bg-primary')} data-wf-edit onClick={() => editMine(x)}><Pencil className="size-4" strokeWidth={2} />{t('workflowsPage.mine.edit')}</button>
                : skill
                ? <button type="button" className={cn(BIG, 'flex-1 bg-primary text-primary-foreground hover:bg-primary')} data-wf-install data-state={done ? 'done' : x.update ? 'update' : 'new'} disabled={done || busyId === id} onClick={() => install(x)}><Download className="size-4" strokeWidth={2} />{done ? t('workflowsPage.action.installed') : x.update ? t('common.update') : t('workflowsPage.action.install')}</button>
                : <>
                  <button type="button" className={BIG} data-wf-copy-pack onClick={() => copyPack(x)}>{copied === id ? <Check className="size-4" strokeWidth={2} /> : <Copy className="size-4" strokeWidth={1.9} />}{copied === id ? t('workflowsPage.action.copied') : t('common.copy')}</button>
                  <button type="button" className={cn(BIG, 'flex-1 bg-primary text-primary-foreground hover:bg-primary')} data-wf-try onClick={() => tryPack(x)}><Play className="size-4" strokeWidth={2} />{t('workflowsPage.action.tryNow')}</button>
                </>}
            </div>
          </section>
        </div>
      </div>
    );
  };
  // 카드 메뉴 (시안 Community menuOf): workflow = 바로 써보기 · 복사 · ─ · Saved / skill = 설치(넣은 것 = 꺼짐) · ─ · Saved
  const card = (w) => {
    const tag = kind === 'all' && both ? KIND_TAG[w.kind] : '', on = saved.includes(w.id), I = 'size-4';
    const acts = w.kind === 'skill'
      ? [{ key: 'install', label: t('workflowsPage.action.install'), icon: <Download className={I} />, off: (w.installed && !w.update) || busyId === w.id, run: () => install(w) }]
      : [{ key: 'try', label: t('workflowsPage.action.tryNow'), icon: <Play className={I} />, run: () => tryPack(w) }, { key: 'copy', label: t('common.copy'), icon: <Copy className={I} />, run: () => copyPack(w) }];
    const item = { kind: w.kind, id: w.id, name: w.title, acts: [...acts, null, { key: 'save', label: on ? t('workflowsPage.panel.unsave') : t('workflowsPage.panel.save'), icon: <Bookmark className={I} />, run: () => toggleSave(w, !on) }] };
    const C = w.kind === 'skill' ? SkillCard : WfCard;
    return <C key={w.id} {...(w.kind === 'skill' ? { s: w } : { w })} saved={on} tag={tag} more={<ItemMore item={item} className={MORE_HOVER} />} onClick={() => open(w)} {...menu(item)} />;
  };

  if (up) return (
    <div className="h-full min-h-0" data-workflows-page ref={root}>
      <WfUpload ME={ME} me={d?.me} skills={items.filter((x) => x.kind === 'skill')} planId={typeof up === 'string' ? up : ''} edit={up?.edit || null} onChanged={() => load(true)} onPick={(planId) => onUpload?.(planId)} />
    </div>
  );
  const empty = (text, extra) => <div className="flex flex-col items-center gap-3 py-16 text-center text-[14px] text-faint">{text}{extra}</div>;
  return (
    <div className={PAGE} data-workflows-page ref={root}>
      <div className={cn(PAGE_IN, 'max-w-[1120px]')}>
        <div className="flex items-center gap-1">
          <h1 className={H1}>{t('term.community')}</h1>
          <div className="relative">
            <Tip label={t('workflowsPage.toolbar.communityAssistant')}><button type="button" data-k="ib" className={cn(ICB, 'size-9 aria-expanded:bg-sel aria-expanded:text-ink')} data-wf-ai aria-label={t('workflowsPage.toolbar.communityAssistant')} aria-expanded={ai} onClick={() => setAi((v) => !v)}><Sparkles className="size-[17px]" strokeWidth={1.8} /></button></Tip>
            {ai && <WfHelper ME={ME} items={items} saved={saved} onClose={() => setAi(false)} onOpen={open} onSave={toggleSave} onTry={tryPack} onInstall={install} />}
          </div>
          <Tip label={t('workflowsPage.toolbar.uploadWorkflow')}><button type="button" data-k="ib" className={cn(ICB, 'size-9')} data-wf-upload disabled={!d?.on} aria-label={t('workflowsPage.toolbar.uploadWorkflow')} onClick={() => openUpload(true)}><Upload className="size-[17px]" strokeWidth={1.8} /></button></Tip>
          <div className="relative">
            <Tip label={t('workflowsPage.toolbar.myUploads')}><button type="button" data-k="ib" className={cn(ICB, 'size-9 aria-expanded:bg-sel aria-expanded:text-ink')} data-wf-mine disabled={!d?.on} aria-label={t('workflowsPage.toolbar.myUploads')} aria-expanded={mineOpen} onClick={() => setMineOpen((v) => !v)}><User className="size-[17px]" strokeWidth={1.8} /></button></Tip>
            {mineOpen && <MinePop ME={ME} mine={d?.mine || []} onClose={() => setMineOpen(false)} onView={setSeen} onEdit={(x) => openUpload({ edit: x })} onChanged={() => load(true)} />}
          </div>
        </div>
        <div className="mt-5 flex items-center gap-3">
          <div role="tablist" className="-ml-1 flex min-w-0 flex-1 flex-wrap gap-1">
            {TABS.map(([k, w]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} className={TAB} data-wf-tab={k} onClick={() => goTab(k)}>
                {w}{k === 'saved' && saved.length > 0 && <span className="text-faint tabular-nums" data-wf-cnt>{saved.length}</span>}
              </button>
            ))}
          </div>
          <label className="flex h-9 w-[240px] shrink-0 items-center gap-2 rounded-full bg-tint px-3.5 transition-shadow focus-within:shadow-input">
            <Search className="size-4 text-faint" strokeWidth={1.9} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('workflowsPage.search')} aria-label={t('workflowsPage.search')} data-wf-q className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-faint" />
            {q && <button type="button" aria-label={t('workflowsPage.searchClear')} onClick={() => setQ('')} className="grid size-5 place-items-center rounded-full text-sub hover:bg-hover"><X className="size-3.5" /></button>}
          </label>
        </div>
        {d?.on && both && (
          <div className="mt-3 flex gap-3 text-[13px]" role="group" aria-label={t('workflowsPage.kinds.ariaLabel')}>
            {KINDS.map(([k, w]) => <button key={k} type="button" className={cn('flex items-center gap-1 rounded-md font-medium text-faint transition-colors hover:text-ink aria-pressed:text-ink', RING)} data-wf-kind={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{w}<span className="text-faint tabular-nums" data-wf-cnt>{k === 'all' ? tabList.length : tabList.filter((x) => x.kind === k).length}</span></button>)}
          </div>
        )}
        {err && <div className="mt-3 text-[12.5px] text-err" data-wf-err>{err}</div>}
        {!d ? <div className="py-16 text-center text-[14px] text-faint">{t('common.loading')}</div>
          : !d.on ? <div data-wf-off>{empty(t('workflowsPage.empty.communityOff'))}</div>
          : !list.length ? (
            <div data-wf-empty>{tab === 'saved' && !qs
              ? empty(t('workflowsPage.empty.saved'), <button type="button" className={BTN} data-wf-go-rec onClick={() => goTab('rec')}>{t('workflowsPage.empty.viewRecommended')}</button>)
              : empty(qs ? t('workflowsPage.empty.noMatch') : tabList.length ? t('workflowsPage.empty.noneOfKind') : t('workflowsPage.empty.noneOfType'))}</div>
          ) : (
            <div className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-x-3 gap-y-5 animate-in fade-in-0 snap" key={view}>
              {list.slice(0, shown).map(card)}
            </div>
          )}
        {d?.on && list.length > shown && <button type="button" className={cn(BTN, 'mt-6 self-center')} data-wf-more onClick={() => setMore({ view, n: shown + MORE })}>{t('common.more')}</button>}
      </div>
      {stack.map(detail)}
      {ask && <TrustAsk key={`${ask.act}:${ask.x.id}`} ME={ME} ask={ask} onTrust={okTrust} onPick={start} onClose={() => setAsk(null)} />}
      {seen && <Viewer x={seen} onClose={() => setSeen(null)} />}
    </div>
  );
}

// 내가 올린 것 (v19 U10): 머리의 사람 아이콘 → 작은 창. 줄 = 이름 · 검수 상태(반려 이유 = 툴팁) · ⋮ (항목 메뉴: 보기 · 수정 · 삭제 확인 창, ItemMenu.jsx)
//   보기 = 읽기 전용 캔버스 · 수정 = 올리기 화면을 그 내용으로 채워 엶 (다시 검수) · 삭제 = Community에서 내림 (첨부도)
const ST_TONE = { pending: 'bg-warn-soft text-warn', rejected: 'bg-err-soft text-err', approved: 'bg-tint text-sub' };
function MinePop({ ME, mine, onClose, onView, onEdit, onChanged }) {
  const box = useRef(null);
  useEffect(() => {
    const down = (e) => { if (!box.current?.contains(e.target) && !e.target.closest?.('[data-item-menu], [data-k~=bi-back], [data-wf-mine]')) onClose(); };
    const key = (e) => { if (e.key === 'Escape' && !document.querySelector('[data-item-menu], [data-k~=bi-back]')) onClose(); };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [onClose]);
  const get = (x) => api('GET', `/api/wf-community/mine?as=${encodeURIComponent(ME)}&id=${encodeURIComponent(x.id)}`).then((r) => r.item);
  const item = (x) => ({ kind: 'wfpub', id: x.id, name: x.title,
    acts: [{ key: 'view', label: t('wfUpload.picker.view'), icon: <Eye className="size-4" />, run: () => get(x).then((i) => onView({ planId: i.id, title: i.title, steps: [], plan: i.pack.plan })) },
      { key: 'edit', label: t('workflowsPage.mine.edit'), icon: <Pencil className="size-4" />, tip: t('workflowsPage.mine.editTip'), run: () => get(x).then((i) => onEdit({ id: i.id, pack: i.pack })) }],
    remove: () => api('DELETE', '/api/wf-community/mine', { as: ME, id: x.id }).then(onChanged) });
  return (
    <div className="absolute top-[calc(100%+6px)] right-0 z-40 flex max-h-[420px] w-[340px] flex-col rounded-2xl bg-raise p-1.5 shadow-pop animate-in fade-in-0 snap" data-wf-mine-pop role="dialog" aria-label={t('wfUpload.mine')} ref={box}>
      <div className={cn(DLG_HEAD, 'h-10 pr-0.5 pl-2.5')}><b className="text-[14px]">{t('wfUpload.mine')}</b><Tip label={t('common.close')}><button type="button" data-k="ib bi-x" className={ICB} aria-label={t('common.close')} onClick={onClose}><X className="size-4" strokeWidth={1.8} /></button></Tip></div>
      <div className="flex min-h-0 flex-col overflow-y-auto">
        {mine.length ? mine.map((x) => (
          <Tip key={x.id} label={x.note}><div className="flex min-h-10 items-center gap-2 rounded-xl px-2.5 text-[13.5px] text-ink" data-wf-mine-row={x.id} data-status={x.status}>
            <span className="min-w-0 flex-1 truncate">{x.title}</span><span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[11.5px] font-medium', ST_TONE[x.status] || 'bg-tint text-sub')}>{STATUS[x.status] || x.status}</span><ItemMore item={item(x)} />
          </div></Tip>)) : <div className="px-2.5 py-3 text-[13px] text-faint" data-wf-mine-empty>{t('workflowsPage.mine.empty')}</div>}
      </div>
    </div>
  );
}
