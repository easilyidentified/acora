import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTabLine } from '../motion.js';
import { api, copyText } from '../slots/awUtil.js';
import { IconBookmark, IconChat, IconClock, IconCompass, IconCopy, IconDownload, IconExpand, IconFlow, IconHeart, IconPlay, IconSpark, IconStar, IconUpload, IconX } from '../slots/icons.jsx';
import WfUpload from './WfUpload.jsx';
import WfHelper from './WfHelper.jsx';
import WfCard from './WfCard.jsx';
import SkillCard, { shortNum } from './SkillCard.jsx';
import AgentAv from '../slots/AgentAv.jsx';
import { useItemMenu } from '../slots/ItemMenu.jsx';
import { types, timeText } from '../../shared/wfpack.mjs';
import { partToClip } from '../../shared/parts.mjs';
import ChatMessage from '../slots/ChatMessage.jsx';
import './workflows.css';
import { t } from '../../shared/i18n/index.mjs';

/**
 * Community 화면 하나 (v7 W0 Workflows → v13 Community = workflow + skill): 목록 = 서버(Supabase) 하나 (server/wfcommunity.mjs, 줄마다 kind). workflow는 PC에 받아 두지 않음
 * 머리 = Community · 올리기(WfUpload, workflow만) · 도우미(WfHelper). 탭 = Saved(내가 고정한 id, 이 PC) · 추천(♥순 전체 = 서버 순서) · 작업 유형 7개(shared/wfpack.mjs TYPES)
 *   탭 아래 전체 / Workflows / Skills (지금 탭 안에서 종류 거르기, 탭을 바꾸면 전체로)
 * skill (주인이 등록): 카드 SkillCard.jsx → 패널: 저장소 · ♥ · Saved · 크게 보기 / 제목 / 숫자 / 이 skill을 쓰는 workflow / 소개 / 아래 [설치]
 *   [설치] = 신뢰 문 → Plugins의 목록 출처 길 (POST /api/plugins/action catalog-add cat:community:<id>). 넣은 것 = [설치됨], 등록 판이 바뀌면 [업데이트] (서버가 줄에 installed·update를 붙여 줌)
 *   workflow 패널의 '쓰는 skill' = 꾸러미 skills 중 등록된 것 → 누르면 그 skill
 * 카드(WfCard.jsx) → 오른쪽 패널: 머리 = 닉네임 · ♥ · Saved 고정 · 크게 보기 / 제목 / 소개(readme) = 대화와 같은 렌더러(ChatMessage) / 아래 [바로 써보기]
 * 크게 보기 = 같은 소개(스크롤) + 아래 줄 고정 [바로 써보기]. 소개 속 빈 ```workflow = 패널에선 지도 + [캔버스 펼치기], 크게 보기에선 읽기 전용 캔버스
 * 신뢰 문 하나 withTrust (W8): 모든 입구(패널·크게 보기·카드 우클릭 복사·도우미)가 지남. trusted(다시 묻지 않음)에 있으면 바로, 아니면 작은 확인 창
 *   [신뢰하고 써보기] → agent 고르기(+ 독립 대화) → onTry({agentId|null, convId|null, id, trust}) → AgentWorkspace 'acora:wf-try' → 서버 wf-start (써 본 횟수도 서버가 셈)
 *   [신뢰하고 복사] → 전체 꾸러미(/pack) → partToClip({type:'workflow', title, plan}) 클립보드 (입력칸·캔버스에 붙임)
 * selector: [data-wf-kind=all|workflow|skill][aria-pressed] [data-wf-nums] [data-wf-uses] [data-wf-use=<skill id>] [data-sk-users] [data-sk-user=<workflow id>] [data-wf-install][data-state=new|update|done]
 *   [data-workflows-page] [data-wf-tab=saved|rec|<유형>] [data-wf-more] [data-wf-empty] [data-wf-go-rec] [data-wf-off] [data-wf-err] [data-wf-upload] [data-wf-ai]
 *   카드 WfCard.jsx · 우클릭 메뉴 [data-item-menu="workflow"] [data-item-act="copy"]
 *   [data-wf-panel=<id>] [data-wf-like][aria-pressed] [data-wf-save][aria-pressed] [data-wf-expand] [data-wf-readme] [data-wf-try] · [data-wf-big] [data-wf-big-foot]
 *   [data-wf-picker] [data-wf-agent=<agent id>|solo] [data-wf-cont=<agent id>|solo] [data-wf-new=<agent id>|solo]
 *   신뢰 창 [data-wf-trust=<id>] [data-wf-trust-again] [data-wf-trust-cancel] [data-wf-trust-ok]
 */
const TABS = [['saved', 'Saved'], ['rec', t('workflowsPage.tabs.recommended')], ...types()];
const KINDS = [['all', t('workflowsPage.kinds.all')], ['workflow', 'Workflows'], ['skill', 'Skills']], KIND_TAG = { workflow: 'Workflow', skill: 'Skill' };
const MORE = 60; // 한 번에 그리는 카드 수 (v16 4단계: 1,050장 한꺼번에 = 약 2.2초 → 나눠 그림)

// 바로 써보기: agent 고르기 → 새 대화 / 이어서 (그 agent의 가장 최근 대화). 맨 아래 구분선 + 독립 대화 (agent 없는 대화, 이어서 = 가장 최근 독립 대화)
function Picker({ ME, onPick, onClose }) {
  const [agents, setAgents] = useState(null);
  const [convs, setConvs] = useState([]);
  useEffect(() => {
    api('GET', `/api/org?as=${encodeURIComponent(ME)}`).then((d) => setAgents((d.agents || []).filter((a) => a.owner === ME))).catch(() => setAgents([]));
    api('GET', `/api/convs?as=${encodeURIComponent(ME)}`).then((d) => setConvs(d.convs || [])).catch(() => {});
  }, [ME]);
  const last = (pid) => convs.filter((c) => (c.projectId || null) === pid).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0];
  const row = (key, face, name, pid) => {
    const c = last(pid);
    return (
      <div key={key} className="wfp-pk-row" data-wf-agent={key}>
        {face}<span className="wfp-pk-name">{name}</span>
        <button className="aw-btn" data-wf-cont={key} disabled={!c} title={c ? t('workflowsPage.picker.continueTitle', { title: c.title }) : t('workflowsPage.picker.noChatToContinue')} onClick={() => onPick({ agentId: pid, convId: c.id })}>{t('workflowsPage.picker.continue')}</button>
        <button className="aw-btn pri" data-wf-new={key} onClick={() => onPick({ agentId: pid, convId: null })}>{t('common.newChat')}</button>
      </div>
    );
  };
  return (
    <div className="wfp-picker" data-wf-picker role="dialog" aria-label={t('workflowsPage.picker.ariaLabel')}>
      <div className="wfp-pk-h"><b>{t('workflowsPage.picker.heading')}</b><button className="ib bi-x" title={t('common.close')} onClick={onClose}><IconX size={13} /></button></div>
      {agents === null ? <div className="wfp-muted">{t('common.loading')}</div> : agents.map((a) => row(a.id, <AgentAv a={a} />, a.name, a.id))}
      <div className="wfp-pk-sep" role="separator" />
      {row('solo', <span className="wfp-pk-ic"><IconChat size={15} /></span>, t('workflowsPage.picker.standaloneChat'), null)}
    </div>
  );
}

// 신뢰 확인 창 (W8, 시안 5·5-1 · VS Code '게시자 신뢰' 방식): 닉네임 · workflow 이름 · '다시 묻지 않음'(기본 꺼짐) · 취소 · [신뢰하고 써보기|복사]
function TrustAsk({ t: t_, onOk, onClose }) {
  const [again, setAgain] = useState(false);
  const word = t_.x.kind === 'skill' ? 'skill' : 'workflow';
  useEffect(() => { const k = (e) => { if (e.key === 'Escape') onClose(); }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); }, [onClose]);
  return (
    <div className="bi-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="wfp-ask" role="dialog" aria-label={t('workflowsPage.trust.ariaLabel', { word })} data-wf-trust={t_.x.id}>
        <h4>{word === 'skill' ? t('workflowsPage.trust.askSkill') : t('workflowsPage.trust.askWorkflow')}</h4>
        <div className="wfp-ask-w"><span className="aw-agav" aria-hidden="true">{(t_.x.author || '?').slice(0, 1)}</span><span>{t_.x.author}</span><span className="wfp-faint">·</span><span className="aw-ellipsis">{t_.x.title}</span></div>
        <label className="wfp-ask-k"><input type="checkbox" data-wf-trust-again checked={again} onChange={(e) => setAgain(e.target.checked)} />{t('workflowsPage.trust.again', { word })}</label>
        <div className="wfp-ask-b">
          <button className="aw-btn" data-wf-trust-cancel onClick={onClose}>{t('common.cancel')}</button>
          <button className="aw-btn pri" data-wf-trust-ok autoFocus onClick={() => onOk(again)}>{t('workflowsPage.trust.confirm', { verb: t_.verb })}</button>
        </div>
      </div>
    </div>
  );
}

const Like = ({ x, onClick }) => <button className={`wfc-like ${x.liked ? 'on' : ''}`} data-wf-like aria-pressed={!!x.liked} title={x.liked ? t('workflowsPage.like.unlike') : t('workflowsPage.like.like')} onClick={onClick}><IconHeart size={13} />{x.likes || 0}</button>;

export default function WorkflowsPage({ ME, upload = null, onTry }) {
  const [d, setD] = useState(null); // GET /api/wf-community {on, items, saved, trusted, me, mine, error?}
  const [err, setErr] = useState('');
  const [tab, setTab] = useState('rec');
  const [kind, setKind] = useState('all'); // 종류 거르기 (탭 안에서)
  const [more, setMore] = useState({ view: '', n: MORE }); // [더보기]로 늘린 수 (그 탭·종류에서만)
  const [busyId, setBusyId] = useState(''); // 설치 중인 skill
  const tabsRef = useRef(null);
  const [sel, setSel] = useState('');
  const [big, setBig] = useState(false);
  const [pick, setPick] = useState(null); // agent 고르기 {id, trust, at: 'pn'|'big'}
  const [ai, setAi] = useState(false); // Workflow 도우미 창
  const [up, setUp] = useState(false); // false | true | planId (채팅 카드에서 연 그 workflow)
  useEffect(() => { if (upload) setUp(upload.planId || true); }, [upload]);
  const [trust, setTrust] = useState(null); // 신뢰 확인 {x, verb, run(trust)}
  const [packs, setPacks] = useState({}); // id → 전체 꾸러미(+ 소개 글 msg) | {loading} | {error} (패널·크게 보기 소개)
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
  const items = d?.items || [], saved = d?.saved || [], trusted = d?.trusted || [];
  const tabList = useMemo(() => (tab === 'saved' ? saved.map((id) => items.find((w) => w.id === id)).filter(Boolean) : tab === 'rec' ? items : items.filter((w) => w.types.includes(tab))), [items, saved, tab]);
  const list = useMemo(() => (kind === 'all' ? tabList : tabList.filter((w) => w.kind === kind)), [tabList, kind]);
  const goTab = (k) => { setTab(k); setKind('all'); };
  // 그리는 수 (v16 4단계): 처음 60 · [더보기] +60 · 탭·종류가 바뀌면 다시 60 (view가 다르면 처음 값). 거르기·개수·Saved·패널은 전체 목록 그대로
  const view = `${tab}:${kind}`, shown = more.view === view ? more.n : MORE;
  if (more.view !== view) setMore({ view, n: MORE }); // 다른 탭·종류에 갔다 돌아와도 60부터 (그리는 중 맞춤, effect 없이)
  const cur = list.find((w) => w.id === sel) || list[0] || null; // 패널 = 지금 목록에 보이는 것만
  const isSaved = !!cur && saved.includes(cur.id);
  const getPack = (id) => api('GET', `/api/wf-community/pack?as=${as}&id=${encodeURIComponent(id)}`).then((r) => r.pack);
  const getFull = (w) => (w.kind === 'skill' ? api('GET', `/api/wf-community/skill?as=${as}&id=${encodeURIComponent(w.id)}`).then((r) => r.skill) : getPack(w.id));
  useEffect(() => {
    if (!cur || packs[cur.id]) return;
    const id = cur.id; setPacks((p) => ({ ...p, [id]: { loading: true } }));
    getFull(cur).then((pk) => setPacks((p) => ({ ...p, [id]: { ...pk, msg: { id: `readme-${id}`, authorType: 'agent', text: pk.readme || '' } } })))
      .catch((e) => setPacks((p) => ({ ...p, [id]: { error: e.reason || e.message } })));
  }, [cur?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const pk = cur && packs[cur.id], isSkill = cur?.kind === 'skill';
  // 서로 잇기: workflow가 쓰는 skill(등록된 것만) · 이 skill을 쓰는 workflow
  const uses = cur && !isSkill ? (cur.skills || []).map((r) => items.find((s) => s.kind === 'skill' && s.repo === r)).filter(Boolean) : [];
  const users = isSkill ? items.filter((w) => w.kind === 'workflow' && (w.skills || []).includes(cur.repo)) : [];
  const wf = useMemo(() => (pk?.plan ? { pn: { id: pk.id, plan: pk.plan, big: false, onExpand: () => setBig(true) }, big: { id: pk.id, plan: pk.plan, big: true } } : null), [pk]);

  const setLists = (r) => setD((v) => ({ ...v, saved: r.saved, trusted: r.trusted }));
  const toggleSave = (w, on) => api('PUT', '/api/wf-saved', { as: ME, id: w.id, saved: on }).then(setLists).catch((e) => setErr(t('workflowsPage.err.save', { v: e.reason || e.message })));
  const patch = (id, v) => setD((x) => ({ ...x, items: x.items.map((y) => (y.id === id ? { ...y, ...v } : y)) }));
  const like = async (x) => {
    const liked = !x.liked; patch(x.id, { liked, likes: Math.max(0, (x.likes || 0) + (liked ? 1 : -1)) });
    try { const r = await api('POST', '/api/wf-community/like', { as: ME, id: x.id, liked }); patch(x.id, { liked: r.liked, likes: r.likes }); }
    catch (e) { patch(x.id, { liked: x.liked, likes: x.likes }); setErr(e.reason || e.message); }
  };
  // 신뢰 문 하나 (W8): 다시 묻지 않음 목록에 있으면 바로 run(false), 아니면 확인 창 → run(true) (+ 체크하면 PUT /api/wf-trust)
  const withTrust = (x, verb, run) => (trusted.includes(x.id) ? run(false) : setTrust({ x, verb, run }));
  const okTrust = async (again) => {
    const t_ = trust; setTrust(null);
    if (again) await api('PUT', '/api/wf-trust', { as: ME, id: t_.x.id, trusted: true }).then(setLists).catch((e) => setErr(t('workflowsPage.err.remember', { v: e.reason || e.message })));
    t_.run(true);
  };
  // 도우미·카드 열기 = 그 workflow가 보이는 탭(없으면 추천 = 전체)으로 옮겨 패널에
  const open = (w) => { setSel(w.id); if (!list.some((x) => x.id === w.id)) { if (!tabList.some((x) => x.id === w.id)) setTab('rec'); setKind('all'); } };
  // skill 설치 (v13): 같은 신뢰 문 → Plugins 목록 출처 길. 끝나면 목록을 다시 읽어 [설치됨]
  const install = (s) => withTrust(s, t('workflowsPage.action.install'), async () => {
    setBusyId(s.id); setErr('');
    try { await api('POST', '/api/plugins/action', { action: 'catalog-add', key: `cat:community:${s.id}` }); await load(false); }
    catch (e) { setErr(t('workflowsPage.err.install', { v: e.reason || e.message })); }
    finally { setBusyId(''); }
  });
  const instBtn = () => { const done = cur.installed && !cur.update; return (
    <button className="aw-btn pri wfp-try" data-wf-install data-state={done ? 'done' : cur.update ? 'update' : 'new'} disabled={done || busyId === cur.id} onClick={() => install(cur)}><IconDownload size={14} />{done ? t('workflowsPage.action.installed') : cur.update ? t('common.update') : t('workflowsPage.action.install')}</button>); };
  const tryPack = (w, at = 'pn') => withTrust(w, t('workflowsPage.action.try'), (t) => { open(w); setPick({ id: w.id, trust: t, at }); });
  const copyPack = (w) => withTrust(w, t('common.copy'), async () => {
    try { const p = await getPack(w.id); await copyText(partToClip({ type: 'workflow', title: p.title, plan: p.plan })); setErr(''); }
    catch (e) { setErr(t('workflowsPage.err.copy', { v: e.reason || e.message })); }
  });
  const start = (x) => { const p = pick; setPick(null); setBig(false); onTry?.({ ...x, id: p.id, ...(p.trust ? { trust: true } : {}) }); };
  const picker = (at) => pick && cur && pick.id === cur.id && pick.at === at && <Picker ME={ME} onClose={() => setPick(null)} onPick={start} />;
  const tryBtn = (at) => <button className="aw-btn pri wfp-try" data-wf-try onClick={() => (pick ? setPick(null) : tryPack(cur, at))}><IconPlay size={14} />{t('workflowsPage.action.tryNow')}</button>;
  // 소개 = 대화와 같은 렌더러. 소개가 비었으면 한 줄 설명
  const body = (w) => (!pk || pk.loading || pk.error ? <div className="wfp-muted">{pk?.error || t('common.loading')}</div>
    : pk.readme ? <div className="wfp-readme" data-wf-readme><ChatMessage msg={pk.msg} as={ME} wf={w} /></div>
    : cur.summary ? <p className="wfp-sum">{cur.summary}</p> : null);
  useTabLine(tabsRef, tab);

  return (
    <div className="wfp" data-workflows-page>
      <main className="wfp-main">
        <div className="wfp-top">
          <h1 className="wfp-h1"><IconCompass size={20} />Community</h1>
          <span className="wfp-fill" />
          <button className="ib wfp-icb wfp-ai" data-wf-upload disabled={!d?.on} title={t('workflowsPage.toolbar.uploadWorkflow')} aria-label={t('workflowsPage.toolbar.uploadWorkflow')} onClick={() => setUp(true)}><IconUpload size={16} /></button>
          <div className="wfp-aiw">
            <button className="ib wfp-icb wfp-ai" data-wf-ai title={t('workflowsPage.toolbar.communityAssistant')} aria-label={t('workflowsPage.toolbar.communityAssistant')} aria-expanded={ai} onClick={() => setAi((v) => !v)}><IconSpark size={16} /></button>
            {ai && <WfHelper ME={ME} items={items} saved={saved} onClose={() => setAi(false)} onOpen={open} onSave={toggleSave} onTry={(w) => tryPack(w)} onInstall={install} />}
          </div>
        </div>
        <div className="wfp-tabs m-tabs" role="tablist" ref={tabsRef}>
          {TABS.map(([k, w]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={`wfp-tab ${tab === k ? 'on' : ''}`} data-wf-tab={k} onClick={() => goTab(k)}>
              {w}{k === 'saved' && <span className="wfp-cnt">{saved.length}</span>}
            </button>
          ))}
        </div>
        {d?.on && tabList.length > 0 && (
          <div className="wfp-kinds" role="group" aria-label={t('workflowsPage.kinds.ariaLabel')}>
            {KINDS.map(([k, w]) => <button key={k} type="button" className={`wfp-kind ${kind === k ? 'on' : ''}`} data-wf-kind={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{w}<span className="wfp-cnt">{k === 'all' ? tabList.length : tabList.filter((x) => x.kind === k).length}</span></button>)}
          </div>
        )}
        {err && <div className="wfp-err" data-wf-err>{err}</div>}
        {!d ? <div className="wfp-empty">{t('common.loading')}</div>
          : !d.on ? <div className="wfp-empty" data-wf-off><IconCompass size={32} />{t('workflowsPage.empty.communityOff')}</div>
          : !list.length ? (
            tab === 'saved'
              ? <div className="wfp-empty" data-wf-empty><IconBookmark size={32} />{t('workflowsPage.empty.saved')}<button className="aw-btn" data-wf-go-rec onClick={() => goTab('rec')}>{t('workflowsPage.empty.viewRecommended')}</button></div>
              : <div className="wfp-empty" data-wf-empty>{tabList.length ? t('workflowsPage.empty.noneOfKind') : t('workflowsPage.empty.noneOfType')}</div>
          ) : (
            <div className="wfp-grid m-swap" key={view}>
              {list.slice(0, shown).map((w) => (w.kind === 'skill'
                ? <SkillCard key={w.id} s={w} on={cur?.id === w.id} saved={saved.includes(w.id)} tag={kind === 'all' ? KIND_TAG.skill : ''} onClick={() => setSel(w.id)} />
                : <WfCard key={w.id} w={w} on={cur?.id === w.id} saved={saved.includes(w.id)} tag={kind === 'all' ? KIND_TAG.workflow : ''} onClick={() => setSel(w.id)}
                {...menu({ kind: 'workflow', id: w.id, name: w.title, acts: [{ key: 'copy', label: t('workflowsPage.menu.copyWorkflowNow'), icon: <IconCopy size={16} />, run: () => copyPack(w) }] })} />))}
            </div>
          )}
        {d?.on && list.length > shown && <button type="button" className="aw-btn wfp-more" data-wf-more onClick={() => setMore({ view, n: shown + MORE })}>{t('common.more')}</button>}
      </main>
      {cur && (
        <aside className="wfp-pn" data-wf-panel={cur.id} data-kind={cur.kind} aria-label={isSkill ? t('workflowsPage.panel.selectedSkill') : t('workflowsPage.panel.selectedWorkflow')}>
          <div className="wfp-pns">
            <div className="wfp-pnt">
              <span className="wfp-muted aw-ellipsis">{isSkill ? cur.repo : cur.author}</span>
              <span className="wfp-fill" />
              <Like x={cur} onClick={() => like(cur)} />
              <button className={`ib wfp-icb ${isSaved ? 'on' : ''}`} data-wf-save aria-pressed={isSaved} title={isSaved ? t('workflowsPage.panel.unsave') : t('workflowsPage.panel.save')} aria-label={t('common.save')} onClick={() => toggleSave(cur, !isSaved)}><IconBookmark size={15} /></button>
              <button className="ib wfp-icb" data-wf-expand title={t('common.expand')} aria-label={t('common.expand')} onClick={() => setBig(true)}><IconExpand size={15} /></button>
            </div>
            <h2>{cur.title}</h2>
            <div className="wfp-nums" data-wf-nums>
              {isSkill ? <span className="wfp-n" title={t('workflowsPage.panel.githubStars')}><IconStar size={13} />{shortNum(cur.stars)}</span> : <span className="wfp-n" title={t('workflowsPage.panel.authorEstimate')}><IconClock size={12} />{timeText(cur.time)}</span>}
              <span className="wfp-n" title={t('workflowsPage.like.like')}><IconHeart size={13} />{cur.likes || 0}</span>
              {isSkill ? <span className="wfp-n" title={t('workflowsPage.panel.installCount')}><IconDownload size={12} />{cur.tries || 0}</span> : <span className="wfp-n" title={t('workflowsPage.panel.tryCount')}><IconPlay size={12} />{cur.tries || 0}</span>}
            </div>
            {uses.length > 0 && <div className="wfp-links" data-wf-uses><span className="wfp-h3">{t('workflowsPage.panel.usesSkills')}</span>{uses.map((s) => <button key={s.id} type="button" className="wfu-chip" data-wf-use={s.id} title={s.repo} onClick={() => open(s)}>{s.title}</button>)}</div>}
            {users.length > 0 && <div className="wfp-links" data-sk-users><span className="wfp-h3">{t('workflowsPage.panel.skillUsers')}</span>{users.map((w) => <button key={w.id} type="button" className="wfu-chip" data-sk-user={w.id} onClick={() => open(w)}><IconFlow size={13} />{w.title}</button>)}</div>}
            {body(wf?.pn)}
          </div>
          <div className="wfp-pnb">{isSkill ? instBtn() : <>{picker('pn')}{tryBtn('pn')}</>}</div>
        </aside>
      )}
      {big && cur && (
        <div className="bi-back" onMouseDown={(e) => e.target === e.currentTarget && setBig(false)}>
          <div className="bi wfp-big" role="dialog" data-wf-big aria-label={cur.title}>
            <div className="bi-head"><b>{cur.title}</b><span className="wfp-muted wfp-big-by">{isSkill ? cur.repo : cur.author}</span><button className="ib bi-x" onClick={() => setBig(false)} title={t('common.close')}><IconX size={13} /></button></div>
            <div className="wfp-big-body">{body(wf?.big)}</div>
            <div className="wfp-big-foot" data-wf-big-foot>{isSkill ? instBtn() : <>{picker('big')}{tryBtn('big')}</>}</div>
          </div>
        </div>
      )}
      {trust && <TrustAsk t={trust} onOk={okTrust} onClose={() => setTrust(null)} />}
      {up && <WfUpload ME={ME} me={d?.me} mine={d?.mine || []} skills={items.filter((x) => x.kind === 'skill')} planId={typeof up === 'string' ? up : ''} onChanged={() => load(true)} onClose={() => setUp(false)} />}
    </div>
  );
}
