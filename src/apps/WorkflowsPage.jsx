import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTabLine } from '../motion.js';
import { api, copyText } from '../slots/awUtil.js';
import { IconBookmark, IconChat, IconCompass, IconCopy, IconExpand, IconHeart, IconPlay, IconSpark, IconUpload, IconX } from '../slots/icons.jsx';
import WfUpload from './WfUpload.jsx';
import WfHelper from './WfHelper.jsx';
import WfCard from './WfCard.jsx';
import AgentAv from '../slots/AgentAv.jsx';
import { useItemMenu } from '../slots/ItemMenu.jsx';
import { TYPES } from '../../shared/wfpack.mjs';
import { partToClip } from '../../shared/parts.mjs';
import ChatMessage from '../slots/ChatMessage.jsx';
import './workflows.css';

/**
 * Workflows 화면 하나 (v7 W0, 시안 보드 2·3·4·5): 목록 = 서버(Supabase) 하나 (server/wfcommunity.mjs). PC에 받아 두지 않음
 * 머리 = Workflows · 올리기(WfUpload) · 도우미(WfHelper). 탭 = Saved(내가 고정한 id, 이 PC) · 추천(♥순 전체 = 서버 순서) · 작업 유형 5개(shared/wfpack.mjs TYPES)
 * 카드(WfCard.jsx) → 오른쪽 패널: 머리 = 닉네임 · ♥ · Saved 고정 · 크게 보기 / 제목 / 소개(readme) = 대화와 같은 렌더러(ChatMessage) / 아래 [바로 써보기]
 * 크게 보기 = 같은 소개(스크롤) + 아래 줄 고정 [바로 써보기]. 소개 속 빈 ```workflow = 패널에선 지도 + [캔버스 펼치기], 크게 보기에선 읽기 전용 캔버스
 * 신뢰 문 하나 withTrust (W8): 모든 입구(패널·크게 보기·카드 우클릭 복사·도우미)가 지남. trusted(다시 묻지 않음)에 있으면 바로, 아니면 작은 확인 창
 *   [신뢰하고 써보기] → agent 고르기(+ 독립 대화) → onTry({agentId|null, convId|null, id, trust}) → AgentWorkspace 'acora:wf-try' → 서버 wf-start (써 본 횟수도 서버가 셈)
 *   [신뢰하고 복사] → 전체 꾸러미(/pack) → partToClip({type:'workflow', title, plan}) 클립보드 (입력칸·캔버스에 붙임)
 * selector: [data-workflows-page] [data-wf-tab=saved|rec|<유형>] [data-wf-empty] [data-wf-go-rec] [data-wf-off] [data-wf-err] [data-wf-upload] [data-wf-ai]
 *   카드 WfCard.jsx · 우클릭 메뉴 [data-item-menu="workflow"] [data-item-act="copy"]
 *   [data-wf-panel=<id>] [data-wf-like][aria-pressed] [data-wf-save][aria-pressed] [data-wf-expand] [data-wf-readme] [data-wf-try] · [data-wf-big] [data-wf-big-foot]
 *   [data-wf-picker] [data-wf-agent=<agent id>|solo] [data-wf-cont=<agent id>|solo] [data-wf-new=<agent id>|solo]
 *   신뢰 창 [data-wf-trust=<id>] [data-wf-trust-again] [data-wf-trust-cancel] [data-wf-trust-ok]
 */
const TABS = [['saved', 'Saved'], ['rec', '추천'], ...TYPES];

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
        <button className="aw-btn" data-wf-cont={key} disabled={!c} title={c ? `이어서: ${c.title}` : '이어 갈 대화 없음'} onClick={() => onPick({ agentId: pid, convId: c.id })}>이어서</button>
        <button className="aw-btn pri" data-wf-new={key} onClick={() => onPick({ agentId: pid, convId: null })}>새 대화</button>
      </div>
    );
  };
  return (
    <div className="wfp-picker" data-wf-picker role="dialog" aria-label="agent 고르기">
      <div className="wfp-pk-h"><b>어느 agent에게 맡길까요</b><button className="ib bi-x" title="닫기" onClick={onClose}><IconX size={13} /></button></div>
      {agents === null ? <div className="wfp-muted">불러오는 중</div> : agents.map((a) => row(a.id, <AgentAv a={a} />, a.name, a.id))}
      <div className="wfp-pk-sep" role="separator" />
      {row('solo', <span className="wfp-pk-ic"><IconChat size={15} /></span>, '독립 대화', null)}
    </div>
  );
}

// 신뢰 확인 창 (W8, 시안 5·5-1 · VS Code '게시자 신뢰' 방식): 닉네임 · workflow 이름 · '다시 묻지 않음'(기본 꺼짐) · 취소 · [신뢰하고 써보기|복사]
function TrustAsk({ t, onOk, onClose }) {
  const [again, setAgain] = useState(false);
  useEffect(() => { const k = (e) => { if (e.key === 'Escape') onClose(); }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); }, [onClose]);
  return (
    <div className="bi-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="wfp-ask" role="dialog" aria-label="workflow 신뢰 확인" data-wf-trust={t.x.id}>
        <h4>이 사용자와 workflow를 신뢰하시나요?</h4>
        <div className="wfp-ask-w"><span className="aw-agav" aria-hidden="true">{(t.x.author || '?').slice(0, 1)}</span><span>{t.x.author}</span><span className="wfp-faint">·</span><span className="aw-ellipsis">{t.x.title}</span></div>
        <label className="wfp-ask-k"><input type="checkbox" data-wf-trust-again checked={again} onChange={(e) => setAgain(e.target.checked)} />이 workflow에 대해 다시 묻지 않음</label>
        <div className="wfp-ask-b">
          <button className="aw-btn" data-wf-trust-cancel onClick={onClose}>취소</button>
          <button className="aw-btn pri" data-wf-trust-ok autoFocus onClick={() => onOk(again)}>신뢰하고 {t.verb}</button>
        </div>
      </div>
    </div>
  );
}

const Like = ({ x, onClick }) => <button className={`wfc-like ${x.liked ? 'on' : ''}`} data-wf-like aria-pressed={!!x.liked} title={x.liked ? '좋아요 취소' : '좋아요'} onClick={onClick}><IconHeart size={13} />{x.likes || 0}</button>;

export default function WorkflowsPage({ ME, upload = null, onTry }) {
  const [d, setD] = useState(null); // GET /api/wf-community {on, items, saved, trusted, me, mine, error?}
  const [err, setErr] = useState('');
  const [tab, setTab] = useState('rec');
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
    .catch((e) => { setD((v) => v || { on: true, items: [], saved: [], trusted: [], mine: [] }); setErr(`목록을 불러오지 못했어요 (${e.reason || e.message})`); }), [as]);
  useEffect(() => { load(false); }, [load]);
  useEffect(() => {
    const on = (ev) => { const m = ev.detail || {}; if (m.type === 'WF_CATALOG_UPDATED' && m.as === ME) setD((v) => v && { ...v, saved: m.saved, trusted: m.trusted }); if (m.type === 'SSE_OPEN') load(false); };
    window.addEventListener('mmp:sse', on);
    return () => window.removeEventListener('mmp:sse', on);
  }, [ME, load]);
  const items = d?.items || [], saved = d?.saved || [], trusted = d?.trusted || [];
  const list = useMemo(() => (tab === 'saved' ? saved.map((id) => items.find((w) => w.id === id)).filter(Boolean) : tab === 'rec' ? items : items.filter((w) => w.types.includes(tab))), [items, saved, tab]);
  const cur = list.find((w) => w.id === sel) || list[0] || null; // 패널 = 지금 목록에 보이는 것만
  const isSaved = !!cur && saved.includes(cur.id);
  const getPack = (id) => api('GET', `/api/wf-community/pack?as=${as}&id=${encodeURIComponent(id)}`).then((r) => r.pack);
  useEffect(() => {
    if (!cur || packs[cur.id]) return;
    const id = cur.id; setPacks((p) => ({ ...p, [id]: { loading: true } }));
    getPack(id).then((pk) => setPacks((p) => ({ ...p, [id]: { ...pk, msg: { id: `readme-${id}`, authorType: 'agent', text: pk.readme || '' } } })))
      .catch((e) => setPacks((p) => ({ ...p, [id]: { error: e.reason || e.message } })));
  }, [cur?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const pk = cur && packs[cur.id];
  const wf = useMemo(() => (pk?.plan ? { pn: { id: pk.id, plan: pk.plan, big: false, onExpand: () => setBig(true) }, big: { id: pk.id, plan: pk.plan, big: true } } : null), [pk]);

  const setLists = (r) => setD((v) => ({ ...v, saved: r.saved, trusted: r.trusted }));
  const toggleSave = (w, on) => api('PUT', '/api/wf-saved', { as: ME, id: w.id, saved: on }).then(setLists).catch((e) => setErr(`저장하지 못했어요 (${e.reason || e.message})`));
  const patch = (id, v) => setD((x) => ({ ...x, items: x.items.map((y) => (y.id === id ? { ...y, ...v } : y)) }));
  const like = async (x) => {
    const liked = !x.liked; patch(x.id, { liked, likes: Math.max(0, (x.likes || 0) + (liked ? 1 : -1)) });
    try { const r = await api('POST', '/api/wf-community/like', { as: ME, id: x.id, liked }); patch(x.id, { liked: r.liked, likes: r.likes }); }
    catch (e) { patch(x.id, { liked: x.liked, likes: x.likes }); setErr(e.reason || e.message); }
  };
  // 신뢰 문 하나 (W8): 다시 묻지 않음 목록에 있으면 바로 run(false), 아니면 확인 창 → run(true) (+ 체크하면 PUT /api/wf-trust)
  const withTrust = (x, verb, run) => (trusted.includes(x.id) ? run(false) : setTrust({ x, verb, run }));
  const okTrust = async (again) => {
    const t = trust; setTrust(null);
    if (again) await api('PUT', '/api/wf-trust', { as: ME, id: t.x.id, trusted: true }).then(setLists).catch((e) => setErr(`기억하지 못했어요 (${e.reason || e.message})`));
    t.run(true);
  };
  // 도우미·카드 열기 = 그 workflow가 보이는 탭(없으면 추천 = 전체)으로 옮겨 패널에
  const open = (w) => { setSel(w.id); if (!list.some((x) => x.id === w.id)) setTab('rec'); };
  const tryPack = (w, at = 'pn') => withTrust(w, '써보기', (t) => { open(w); setPick({ id: w.id, trust: t, at }); });
  const copyPack = (w) => withTrust(w, '복사', async () => {
    try { const p = await getPack(w.id); await copyText(partToClip({ type: 'workflow', title: p.title, plan: p.plan })); setErr(''); }
    catch (e) { setErr(`복사하지 못했어요 (${e.reason || e.message})`); }
  });
  const start = (x) => { const p = pick; setPick(null); setBig(false); onTry?.({ ...x, id: p.id, ...(p.trust ? { trust: true } : {}) }); };
  const picker = (at) => pick && cur && pick.id === cur.id && pick.at === at && <Picker ME={ME} onClose={() => setPick(null)} onPick={start} />;
  const tryBtn = (at) => <button className="aw-btn pri wfp-try" data-wf-try onClick={() => (pick ? setPick(null) : tryPack(cur, at))}><IconPlay size={14} />바로 써보기</button>;
  // 소개 = 대화와 같은 렌더러. 소개가 비었으면 한 줄 설명
  const body = (w) => (!pk?.plan ? <div className="wfp-muted">{pk?.error || '불러오는 중'}</div>
    : pk.readme ? <div className="wfp-readme" data-wf-readme><ChatMessage msg={pk.msg} as={ME} wf={w} /></div>
    : cur.summary ? <p className="wfp-sum">{cur.summary}</p> : null);
  useTabLine(tabsRef, tab);

  return (
    <div className="wfp" data-workflows-page>
      <main className="wfp-main">
        <div className="wfp-top">
          <h1 className="wfp-h1"><IconCompass size={20} />Workflows</h1>
          <span className="wfp-fill" />
          <button className="ib wfp-icb wfp-ai" data-wf-upload disabled={!d?.on} title="workflow 올리기" aria-label="workflow 올리기" onClick={() => setUp(true)}><IconUpload size={16} /></button>
          <div className="wfp-aiw">
            <button className="ib wfp-icb wfp-ai" data-wf-ai title="Workflow 도우미" aria-label="Workflow 도우미" aria-expanded={ai} onClick={() => setAi((v) => !v)}><IconSpark size={16} /></button>
            {ai && <WfHelper ME={ME} items={items} saved={saved} onClose={() => setAi(false)} onOpen={open} onSave={toggleSave} onTry={(w) => tryPack(w)} />}
          </div>
        </div>
        <div className="wfp-tabs m-tabs" role="tablist" ref={tabsRef}>
          {TABS.map(([k, w]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={`wfp-tab ${tab === k ? 'on' : ''}`} data-wf-tab={k} onClick={() => setTab(k)}>
              {w}{k === 'saved' && <span className="wfp-cnt">{saved.length}</span>}
            </button>
          ))}
        </div>
        {err && <div className="wfp-err" data-wf-err>{err}</div>}
        {!d ? <div className="wfp-empty">불러오는 중</div>
          : !d.on ? <div className="wfp-empty" data-wf-off><IconCompass size={32} />Workflows 목록이 아직 열리지 않았어요</div>
          : !list.length ? (
            tab === 'saved'
              ? <div className="wfp-empty" data-wf-empty><IconBookmark size={32} />저장한 workflow가 여기에 모여요<button className="aw-btn" data-wf-go-rec onClick={() => setTab('rec')}>추천 보기</button></div>
              : <div className="wfp-empty" data-wf-empty>이 유형 workflow 없음</div>
          ) : (
            <div className="wfp-grid m-swap" key={tab}>
              {list.map((w) => <WfCard key={w.id} w={w} on={cur?.id === w.id} saved={saved.includes(w.id)} onClick={() => setSel(w.id)}
                {...menu({ kind: 'workflow', id: w.id, name: w.title, acts: [{ key: 'copy', label: 'workflow 바로 복사', icon: <IconCopy size={16} />, run: () => copyPack(w) }] })} />)}
            </div>
          )}
      </main>
      {cur && (
        <aside className="wfp-pn" data-wf-panel={cur.id} aria-label="고른 workflow">
          <div className="wfp-pns">
            <div className="wfp-pnt">
              <span className="wfp-muted aw-ellipsis">{cur.author}</span>
              <span className="wfp-fill" />
              <Like x={cur} onClick={() => like(cur)} />
              <button className={`ib wfp-icb ${isSaved ? 'on' : ''}`} data-wf-save aria-pressed={isSaved} title={isSaved ? '저장 풀기' : '저장 (Saved 탭에 고정)'} aria-label="저장" onClick={() => toggleSave(cur, !isSaved)}><IconBookmark size={15} /></button>
              <button className="ib wfp-icb" data-wf-expand title="크게 보기" aria-label="크게 보기" onClick={() => setBig(true)}><IconExpand size={15} /></button>
            </div>
            <h2>{cur.title}</h2>
            {body(wf?.pn)}
          </div>
          <div className="wfp-pnb">{picker('pn')}{tryBtn('pn')}</div>
        </aside>
      )}
      {big && cur && (
        <div className="bi-back" onMouseDown={(e) => e.target === e.currentTarget && setBig(false)}>
          <div className="bi wfp-big" role="dialog" data-wf-big aria-label={cur.title}>
            <div className="bi-head"><b>{cur.title}</b><span className="wfp-muted wfp-big-by">{cur.author}</span><button className="ib bi-x" onClick={() => setBig(false)} title="닫기"><IconX size={13} /></button></div>
            <div className="wfp-big-body">{body(wf?.big)}</div>
            <div className="wfp-big-foot" data-wf-big-foot>{picker('big')}{tryBtn('big')}</div>
          </div>
        </div>
      )}
      {trust && <TrustAsk t={trust} onOk={okTrust} onClose={() => setTrust(null)} />}
      {up && <WfUpload ME={ME} me={d?.me} mine={d?.mine || []} planId={typeof up === 'string' ? up : ''} onChanged={() => load(true)} onClose={() => setUp(false)} />}
    </div>
  );
}
