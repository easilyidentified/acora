import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTabLine } from '../motion.js';
import { api } from '../slots/awUtil.js';
import { IconBookmark, IconCheck, IconClock, IconCompass, IconDownload, IconExpand, IconGlobe, IconHeart, IconPlay, IconPlus, IconSpark, IconTrash, IconUpload, IconX } from '../slots/icons.jsx';
import WfUpload from './WfUpload.jsx';
import WfHelper from './WfHelper.jsx';
import { timeText, timeTip } from '../../shared/wfpack.mjs';
import ChatMessage from '../slots/ChatMessage.jsx';
import './workflows.css';

/**
 * 11-27 사용자 정정: Community는 같은 화면 — 머리 제목(Workflows/Community)과 오른쪽 위 버튼(Community/Workflows)만 바뀌고 탭·카드·오른쪽 패널은 똑같음. 검색칸 없음
 *   Community: 목록 = 서버(server/wfcommunity.mjs, 꾸러미째) · 탭 = 추천(좋아요순 전체) + 업종 · 카드 하트·다운로드 아이콘 · 패널 아래 [다운로드](받은 뒤 [바로 써보기]) · 머리 올리기 아이콘(WfUpload.jsx)
 * Workflows 화면 (11-27 F단계, 시안 v3 (비공개 시안)). 목록·저장은 server/wfcatalog.mjs
 * 탭 = Saved(고정한 것) · 추천 · 사람이 (+)로 고른 업종. 다운로드한 것은 그 업종 탭에 공식과 섞여 보임. 카드 → 오른쪽 패널(전체 내용) · 크게 보기
 * [바로 써보기] → agent 고르기 → 새 대화 / 이어서 → onTry({agentId, convId|null, id}) (App이 Agent 화면으로 옮기고 agent가 먼저 말 걸기)
 * selector: [data-workflows-page][data-wf-mode=local|comm] [data-wf-tab=saved|rec|<업종>] [data-wf-tab-add] [data-wf-ind=<업종>][aria-pressed] [data-wf-empty] [data-wf-go-rec]
 *   [data-wf-card=<id>][data-saved] [data-wf-panel=<id>] [data-wf-save][aria-pressed] [data-wf-expand] [data-wf-big] [data-wf-step=<노드>] [data-wf-ex] [data-wf-try]
 *   [data-wf-picker] [data-wf-agent=<id>] [data-wf-new=<agent>] [data-wf-cont=<agent>] [data-wf-community] [data-wf-err] [data-wf-ai] (도우미 WfHelper.jsx, 내 목록·Community 같은 것) [data-wf-remove] [data-wf-upload] [data-wfc-like][aria-pressed] [data-wfc-dl] [data-wfc-have] [data-wf-dl] [data-wfc-off]
 */
const TAG = { query: '쿼리', ref: '레퍼런스', url: 'url', ban: '금지' };
const stepTime = (s) => (s >= 60 ? `${Math.round(s / 60)}분` : `${s}초`);
const setupText = (p) => (p.setup.length ? p.setup.join(' · ') : '설정 없음');

// 카드 위 작은 단계 그림 (마지막 = 결과)
function MiniGraph({ plan }) {
  const steps = plan.nodes.filter((n) => n.kind === 'step');
  return <div className="wfp-mg" aria-hidden="true">{steps.map((n, i) => <React.Fragment key={n.id}>{i > 0 && <span className="wfp-ml" />}<span className={`wfp-mn ${i === steps.length - 1 ? 'r' : ''}`} /></React.Fragment>)}</div>;
}

// 오른쪽 패널·크게 보기 공용 본문
function Detail({ p }) {
  return (
    <>
      {p.summary && <p className="wfp-sum">{p.summary}</p>}
      <div className="wfp-kv"><div className="wfp-bx"><small>걸리는 시간</small><b title={timeTip(p)}>{timeText(p)}</b></div><div className="wfp-bx"><small>준비</small><b>{setupText(p)}</b></div></div>
      <div className="wfp-h3">단계</div>
      <div className="wfp-vn">
        {p.plan.nodes.map((n, i) => (
          <React.Fragment key={n.id}>
            {i > 0 && <span className="wfp-vl" />}
            <div className={`wfp-vnode ${i === p.plan.nodes.length - 1 ? 'r' : ''}`} data-wf-step={n.id}>
              <div className="wfp-vh"><span className="wfp-vnum">{i + 1}</span><b>{n.name || '단계'}</b>{n.pause && <span className="wfp-chk" title="여기서 확인 (이 단계 뒤 멈춤)">확인</span>}{n.est > 0 && <i>{stepTime(n.est)}</i>}</div>
              {n.items.map((it, j) => (
                <div key={j} className="wfp-vit"><span className={`wfp-tg ${it.type === 'blank' ? 'bl' : ''}`}>{it.type === 'blank' ? it.label || '빈칸' : TAG[it.type]}</span><span>{it.type === 'blank' ? (it.text || '바로 써보기에서 채움') : it.text}</span></div>
              ))}
            </div>
          </React.Fragment>
        ))}
      </div>
      {p.result.ex ? <>
        <div className="wfp-h3">결과물 예시</div>
        <div className="wfp-ex" data-wf-ex title="예시 (값은 실제 결과로 바뀜)"><ChatMessage msg={{ id: `ex-${p.id}`, authorType: 'agent', text: p.result.ex }} /></div>
      </> : p.result.cols.length > 0 && <>
        <div className="wfp-h3">결과물 예시</div>
        <table className="wfp-tbl"><thead><tr>{p.result.cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>{[0, 1, 2].map((r) => <tr key={r}>{p.result.cols.map((c) => <td key={c}>[값]</td>)}</tr>)}</tbody></table>
      </>}
      {p.does.length > 0 && <>
        <div className="wfp-h3">내 PC에서 하는 일</div>
        <div className="wfp-perm">{p.does.map(([t, ok]) => (
          <div key={t} className={`wfp-pr ${ok ? '' : 'dis'}`}><span className={ok ? 'wfp-ok' : 'wfp-no'}>{ok ? <IconCheck size={11} /> : <IconX size={10} />}</span>{t}</div>
        ))}</div>
      </>}
    </>
  );
}

// 바로 써보기: agent 고르기 → 새 대화 / 이어서 (그 agent의 가장 최근 대화)
function Picker({ ME, onPick, onClose }) {
  const [agents, setAgents] = useState(null);
  const [convs, setConvs] = useState([]);
  useEffect(() => {
    api('GET', `/api/org?as=${encodeURIComponent(ME)}`).then((d) => setAgents((d.agents || []).filter((a) => a.owner === ME))).catch(() => setAgents([]));
    api('GET', `/api/convs?as=${encodeURIComponent(ME)}`).then((d) => setConvs(d.convs || [])).catch(() => {});
  }, [ME]);
  const last = (id) => convs.filter((c) => c.projectId === id).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0];
  return (
    <div className="wfp-picker" data-wf-picker role="dialog" aria-label="agent 고르기">
      <div className="wfp-pk-h"><b>어느 agent에게 맡길까요</b><button className="ib bi-x" title="닫기" onClick={onClose}><IconX size={13} /></button></div>
      {agents === null ? <div className="wfp-muted">불러오는 중</div> : !agents.length ? <div className="wfp-muted">agent 없음</div> : agents.map((a) => {
        const c = last(a.id);
        return (
          <div key={a.id} className="wfp-pk-row" data-wf-agent={a.id}>
            <span className="wfp-pk-name">{a.name}</span>
            <button className="aw-btn" data-wf-cont={a.id} disabled={!c} title={c ? `이어서: ${c.title}` : '이 agent와 나눈 대화가 없음'} onClick={() => onPick({ agentId: a.id, convId: c.id })}>이어서</button>
            <button className="aw-btn pri" data-wf-new={a.id} onClick={() => onPick({ agentId: a.id, convId: null })}>새 대화</button>
          </div>
        );
      })}
    </div>
  );
}

// 신뢰 확인 창 (11-27 보안, Community 받기): 남이 쓴 지시 전체(단계 글·레퍼런스·결과물 틀)를 그대로 보여 주고 받을지 정함
// selector: [data-wf-trust=<id>] [data-wf-trust-ok] [data-wf-trust-step]
const RAW = { query: '쿼리', ref: '레퍼런스', url: 'url', ban: '금지', blank: '빈칸' };
function TrustDialog({ x, p, err, busy, onOk, onClose }) {
  return (
    <div className="bi-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bi wfp-trust" role="dialog" aria-label="workflow 신뢰 확인" data-wf-trust={x.id}>
        <div className="bi-head"><b>{x.title} · {x.author}</b><button className="ib bi-x" onClick={onClose} title="닫기"><IconX size={13} /></button></div>
        <div className="bi-body wfp-trust-body">
          <div className="wfp-trust-warn">다른 사람이 쓴 지시입니다. 받으면 내 agent가 내 Mode대로 이 지시를 실행합니다.{x.reviewed ? '' : ' Acora가 내용을 확인하지 않은 workflow입니다.'}</div>
          {err ? <div className="wfp-err">{err}</div> : !p ? <div className="wfp-muted">불러오는 중</div> : <>
            {p.plan.nodes.map((n, i) => (
              <div key={n.id} className="wfp-trust-step" data-wf-trust-step={n.id}>
                <b>{i + 1}. {n.name || (n.kind === 'branch' ? '갈래' : '단계')}</b>
                {n.items.map((it, j) => <div key={j} className="wfp-trust-it"><span className="wfp-tg">{it.type === 'blank' ? it.label || '빈칸' : RAW[it.type]}</span><pre>{it.text || ' '}</pre></div>)}
              </div>
            ))}
            {p.result?.ex && <div className="wfp-trust-step"><b>결과물 틀</b><div className="wfp-trust-it"><span className="wfp-tg">레퍼런스</span><pre>{p.result.ex}</pre></div></div>}
            {p.does.length > 0 && <div className="wfp-trust-step"><b>작성자가 밝힌 하는 일</b>{p.does.map(([t, ok]) => <div key={t} className="wfp-trust-it">{ok ? '함' : '안 함'} · {t}</div>)}</div>}
          </>}
          <div className="wfp-trust-b">
            <button className="aw-btn" onClick={onClose}>취소</button>
            <button className="aw-btn pri" data-wf-trust-ok disabled={!p || busy} onClick={onOk}><IconDownload size={13} />신뢰하고 받기</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// 카드 (내 목록·Community 공용): 업종(작게) → 제목 + 인증 표시 → 시간·준비 → 작성자 (+ Community 하트·다운로드/받음 아이콘)
function Card({ p, on, saved, comm, indName, busy, onClick, onLike, onDl }) {
  const inds = p.industries.map((k) => indName[k]).filter(Boolean).join(' · ');
  const stop = (fn) => (e) => { e.stopPropagation(); fn(); };
  return (
    <div role="button" tabIndex={0} className={`wfp-card ${on ? 'on' : ''}`} data-wf-card={p.id} data-saved={saved ? '1' : undefined} onClick={onClick} onKeyDown={(e) => { if (e.key === 'Enter') onClick(); }}>
      {saved && <span className="wfp-bm" title="저장됨"><IconBookmark size={13} /></span>}
      <MiniGraph plan={p.plan} />
      {inds && <div className="wfp-inds-s">{inds}</div>}
      <div className="wfp-ct">{p.title}<Verified p={p} /></div>
      <div className="wfp-meta"><span className="wfp-time" title={comm ? '작성자 예상' : timeTip(p)}><IconClock size={12} />{timeText(p)}</span><span className={`wfp-set ${p.setup.length ? 'need' : ''}`}>{setupText(p)}</span></div>
      <div className="wfp-by"><span>{p.official ? 'Acora' : p.author}</span>
        {comm && <span className="wfp-acts">
          <Like p={p} onClick={stop(onLike)} />
          {p.have === p.version ? <span className="wfp-icb wfc-have" data-wfc-have title="내 Workflows에 있음"><IconCheck size={14} /></span>
            : <button className="ib wfp-icb" data-wfc-dl disabled={busy} title={p.have ? `새 버전 ${p.version} 받기` : '다운로드 (내 Workflows에 받기)'} aria-label="다운로드" onClick={stop(onDl)}><IconDownload size={14} /></button>}
        </span>}
      </div>
    </div>
  );
}
const Verified = ({ p, size = 11 }) => ((p.official || p.reviewed) ? <span className="wfp-ver" title={p.official ? '공식' : '검수됨 (Acora가 내용을 확인함)'}><IconCheck size={size} /></span> : null);
const Like = ({ p, onClick }) => <button className={`wfc-like ${p.liked ? 'on' : ''}`} data-wfc-like aria-pressed={!!p.liked} title={p.liked ? '좋아요 취소' : '좋아요'} onClick={onClick}><IconHeart size={13} />{p.likes}</button>;

export default function WorkflowsPage({ ME, onTry }) {
  const [cat, setCat] = useState({ items: [], saved: [], tabs: [], industries: [] });
  const [err, setErr] = useState('');
  const [tab, setTab] = useState('rec');
  const tabsRef = useRef(null);
  const [sel, setSel] = useState('');
  const [add, setAdd] = useState(false);
  const [big, setBig] = useState(false);
  const [pick, setPick] = useState(false);
  const [ai, setAi] = useState(false); // Workflow 도우미 창 (I)
  const [mode, setMode] = useState('local'); // 'local' = 내 Workflows · 'comm' = Community (같은 화면)
  const [cm, setCm] = useState(null); // Community 목록 {on, items, me, mine, error}
  const [busy, setBusy] = useState('');
  const [up, setUp] = useState(false);
  const [trust, setTrust] = useState(null); // 신뢰 확인 창 (Community 받기)
  const [full, setFull] = useState({}); // Community 전체 내용 {id: pack | {error}}
  const comm = mode === 'comm';
  const pickNext = React.useRef(''); // 도우미 [바로 써보기]: 패널을 그 workflow로 바꾼 뒤 agent 고르기 열기
  const load = useCallback(() => api('GET', `/api/wf-catalog?as=${encodeURIComponent(ME)}`).then((d) => { setCat(d); setErr(''); }).catch((e) => setErr(`목록을 불러오지 못했어요 (${e.reason || e.message})`)), [ME]);
  const loadComm = useCallback((fresh) => api('GET', `/api/wf-community?as=${encodeURIComponent(ME)}${fresh ? '&fresh=1' : ''}`).then((d) => { setCm(d); setErr(d.error || ''); })
    .catch((e) => { setCm({ on: true, items: [], mine: [] }); setErr(`목록을 불러오지 못했어요 (${e.reason || e.message})`); }), [ME]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (comm) loadComm(false); }, [comm, loadComm]);
  useEffect(() => {
    const on = (ev) => { const m = ev.detail || {}; if (m.type === 'WF_CATALOG_UPDATED' && m.as === ME) setCat((c) => ({ ...c, saved: m.saved, tabs: m.tabs })); if (m.type === 'SSE_OPEN') load(); };
    window.addEventListener('mmp:sse', on);
    return () => window.removeEventListener('mmp:sse', on);
  }, [ME, load]);
  const indName = useMemo(() => Object.fromEntries(cat.industries), [cat.industries]);
  const items = comm ? (cm?.items || []).map((x) => (x.plan ? x : { ...x, plan: { nodes: (x.steps || []).map((name, i) => ({ id: `s${i}`, kind: 'step', name, items: [] })), edges: [] } })) : cat.items;
  const list = useMemo(() => {
    if (tab === 'saved') return comm ? [] : cat.saved.map((id) => cat.items.find((p) => p.id === id)).filter(Boolean);
    if (tab === 'rec') return comm ? items : items.filter((p) => p.rec); // Community 추천 = 좋아요순 전체
    return items.filter((p) => p.industries.includes(tab));
  }, [cat, tab, items, comm]);
  const cur = list.find((p) => p.id === sel) || list[0] || null; // 패널 = 지금 목록에 보이는 것만
  const isSaved = !comm && !!cur && cat.saved.includes(cur.id);
  const need = comm ? [cur?.id, trust?.id].filter((id) => id && !full[id]) : [];
  useEffect(() => { for (const id of need) { setFull((f) => ({ ...f, [id]: { loading: true } })); api('GET', `/api/wf-community/pack?as=${encodeURIComponent(ME)}&id=${encodeURIComponent(id)}`).then((d) => setFull((f) => ({ ...f, [id]: d.pack }))).catch((e) => setFull((f) => ({ ...f, [id]: { error: e.reason || e.message } }))); } }, [need.join(), ME]); // eslint-disable-line react-hooks/exhaustive-deps
  const fullOf = (x) => { const f = x && full[x.id]; return f && f.plan ? { ...f, author: x.author, reviewed: x.reviewed, likes: x.likes, liked: x.liked, have: x.have } : null; };
  const curD = comm ? fullOf(cur) : cur; // 패널에 그릴 것 (Community는 전체 내용을 받은 뒤)
  useEffect(() => { setPick(!!cur && pickNext.current === cur.id); pickNext.current = ''; }, [cur?.id]);

  const put = (url, body) => api('PUT', url, { as: ME, ...body }).then((d) => setCat((c) => ({ ...c, saved: d.saved, tabs: d.tabs }))).catch((e) => setErr(`저장하지 못했어요 (${e.reason || e.message})`));
  const toggleSave = () => cur && put('/api/wf-saved', { id: cur.id, saved: !isSaved });
  const removePack = () => cur && api('DELETE', `/api/wf-community/${encodeURIComponent(cur.id)}?as=${encodeURIComponent(ME)}`).then(load).catch((e) => setErr(`지우지 못했어요 (${e.reason || e.message})`));
  // 도우미 카드: 열기 = 그 workflow가 보이는 탭으로 옮겨 오른쪽 패널에 (Community = 추천 탭이 전체) · 바로 써보기 = 열고 agent 고르기
  const openPack = (p) => {
    setSel(p.id);
    if (comm) { if (!list.some((x) => x.id === p.id)) setTab('rec'); return; }
    if (!comm && list.some((x) => x.id === p.id)) return;
    const k = p.industries.find((x) => cat.tabs.includes(x));
    if (p.rec) setTab('rec'); else if (k) setTab(k); else if (cat.saved.includes(p.id)) setTab('saved');
    else if (p.industries[0]) { put('/api/wf-tabs', { tabs: [...cat.tabs, p.industries[0]] }); setTab(p.industries[0]); } else setTab('rec');
  };
  const tryPack = (p) => { if (!comm && cur?.id === p.id) setPick(true); else { pickNext.current = p.id; openPack(p); } };
  const toggleInd = (k) => { const on = cat.tabs.includes(k); put('/api/wf-tabs', { tabs: on ? cat.tabs.filter((x) => x !== k) : [...cat.tabs, k] }); if (on && tab === k) setTab('rec'); };
  const switchMode = (m) => { setMode(m); setSel(''); setPick(false); setAi(false); setErr(''); if (m === 'comm' && tab === 'saved') setTab('rec'); };
  // Community: 좋아요 · 다운로드
  const patch = (id, v) => setCm((d) => ({ ...d, items: d.items.map((y) => (y.id === id ? { ...y, ...v } : y)) }));
  const like = async (x) => {
    const liked = !x.liked; patch(x.id, { liked, likes: Math.max(0, x.likes + (liked ? 1 : -1)) });
    try { const d = await api('POST', '/api/wf-community/like', { as: ME, id: x.id, liked }); patch(x.id, { liked: d.liked, likes: d.likes }); }
    catch (e) { patch(x.id, { liked: x.liked, likes: x.likes }); setErr(e.reason || e.message); }
  };
  // 받기 = 설치 = 신뢰 결정 (11-27 보안): [다운로드] → 신뢰 확인 창(전체 글) → [신뢰하고 받기]. 받은 뒤에는 내 workflow와 똑같이 내 Mode대로
  const download = (x) => setTrust(x);
  const confirmTrust = async () => {
    const x = trust; setBusy(x.id); setErr('');
    try { await api('POST', '/api/wf-community/download', { as: ME, id: x.id, trust: true }); patch(x.id, { have: x.version }); load(); setTrust(null); }
    catch (e) { setErr(e.reason || e.message); setTrust(null); } finally { setBusy(''); }
  };
  const tabs = [...(comm ? [] : [['saved', 'Saved']]), ['rec', '추천'], ...cat.tabs.map((k) => [k, indName[k] || k])];
  useTabLine(tabsRef, `${tab}|${tabs.map((t) => t[0]).join(',')}`);

  return (
    <div className="wfp" data-workflows-page data-wf-mode={mode} onMouseDown={(e) => { if (!e.target.closest('.wfp-plus')) setAdd(false); }}>
      <main className="wfp-main">
        <div className="wfp-top">
          <h1 className="wfp-h1">{comm ? <><IconGlobe size={20} />Community</> : <><IconCompass size={20} />Workflows</>}</h1>
          <span className="wfp-fill" />
          {comm && <button className="ib wfp-icb wfp-ai" data-wf-upload disabled={!cm?.on} title="내 workflow를 Community에 올리기 (검수 뒤 공개)" aria-label="올리기" onClick={() => setUp(true)}><IconUpload size={16} /></button>}
          <div className="wfp-aiw">
            <button className={`ib wfp-icb wfp-ai ${ai ? 'on' : ''}`} data-wf-ai title="Workflow 도우미" aria-label="Workflow 도우미" aria-expanded={ai} onClick={() => setAi((v) => !v)}><IconSpark size={16} /></button>
            {ai && (comm ? <WfHelper ME={ME} scope="comm" items={items} onClose={() => setAi(false)} onOpen={openPack} />
              : <WfHelper ME={ME} items={items} saved={cat.saved} onClose={() => setAi(false)} onOpen={openPack} onSave={(p, on) => put('/api/wf-saved', { id: p.id, saved: on })} onTry={tryPack} />)}
          </div>
          {comm ? <button className="aw-btn wfp-comm" data-wf-community title="내 Workflows로" onClick={() => switchMode('local')}><IconCompass size={15} />Workflows</button>
            : <button className="aw-btn wfp-comm" data-wf-community title="남이 만든 workflow 보기·받기" onClick={() => switchMode('comm')}><IconGlobe size={15} />Community</button>}
        </div>
        <div className="wfp-tabs m-tabs" role="tablist" ref={tabsRef}>
          {tabs.map(([k, w]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={`wfp-tab ${tab === k ? 'on' : ''}`} data-wf-tab={k} onClick={() => setTab(k)}>
              {w}{k === 'saved' && <span className="wfp-cnt">{cat.saved.length}</span>}
            </button>
          ))}
          <div className="wfp-plus">
            <button className="ib wfp-pb" data-wf-tab-add title="업종 탭 추가" aria-label="업종 탭 추가" aria-expanded={add} onClick={() => setAdd((v) => !v)}><IconPlus size={15} /></button>
            {add && (
              <div className="wfp-pop" role="dialog" aria-label="업종 탭 추가">
                <b>업종</b>
                <div className="wfp-inds">{cat.industries.map(([k, w]) => (
                  <button key={k} className={`wfp-ind ${cat.tabs.includes(k) ? 'on' : ''}`} data-wf-ind={k} aria-pressed={cat.tabs.includes(k)} onClick={() => toggleInd(k)}>{w}</button>
                ))}</div>
              </div>
            )}
          </div>
        </div>
        {err && <div className="wfp-err" data-wf-err>{err}</div>}
        {comm && !cm ? <div className="wfp-empty">불러오는 중</div>
          : comm && !cm.on ? <div className="wfp-empty" data-wfc-off><IconGlobe size={32} />Community 목록이 아직 열리지 않았어요</div>
          : !list.length ? (
            tab === 'saved'
              ? <div className="wfp-empty" data-wf-empty><IconBookmark size={32} />저장한 workflow가 여기에 모여요<button className="aw-btn" data-wf-go-rec onClick={() => setTab('rec')}>추천 보기</button></div>
              : <div className="wfp-empty" data-wf-empty>이 업종 workflow 없음</div>
          ) : (
            <div className="wfp-grid m-swap" key={`${mode}:${tab}`}>
              {list.map((p) => <Card key={p.id} p={p} on={cur?.id === p.id} saved={!comm && cat.saved.includes(p.id)} comm={comm} indName={indName} busy={busy === p.id}
                onClick={() => setSel(p.id)} onLike={() => like(p)} onDl={() => download(p)} />)}
            </div>
          )}
      </main>
      {cur && (
        <aside className="wfp-pn" data-wf-panel={cur.id} aria-label="고른 workflow">
          <div className="wfp-pns">
            <div className="wfp-pnt">
              <span className="wfp-muted">{cur.official ? 'Acora' : cur.author}</span>
              <span className="wfp-fill" />
              {comm ? <Like p={cur} onClick={() => like(cur)} />
                : <button className={`ib wfp-icb ${isSaved ? 'on' : ''}`} data-wf-save aria-pressed={isSaved} title={isSaved ? '저장 풀기' : '저장 (Saved 탭에 고정)'} aria-label="저장" onClick={toggleSave}><IconBookmark size={15} /></button>}
              <button className="ib wfp-icb" data-wf-expand title="크게 보기" aria-label="크게 보기" onClick={() => setBig(true)}><IconExpand size={15} /></button>
              {!comm && !cur.official && <button className="ib wfp-icb" data-wf-remove title="내 목록에서 지우기 (Community에서 다시 받을 수 있음)" aria-label="지우기" onClick={removePack}><IconTrash size={15} /></button>}
            </div>
            <h2>{cur.title}<Verified p={cur} size={12} /></h2>
            {curD ? <Detail p={curD} /> : <div className="wfp-muted">{full[cur.id]?.error || '불러오는 중'}</div>}
          </div>
          <div className="wfp-pnb">
            {pick && <Picker ME={ME} onClose={() => setPick(false)} onPick={(x) => { setPick(false); onTry?.({ ...x, id: cur.id }); }} />}
            {comm && cur.have !== cur.version
              ? <button className="aw-btn pri wfp-try" data-wf-dl disabled={busy === cur.id} onClick={() => download(cur)}><IconDownload size={14} />{cur.have ? '업데이트' : '다운로드'}</button>
              : <button className="aw-btn pri wfp-try" data-wf-try onClick={() => setPick((v) => !v)}><IconPlay size={14} />바로 써보기</button>}
          </div>
        </aside>
      )}
      {big && cur && (
        <div className="bi-back" onMouseDown={(e) => e.target === e.currentTarget && setBig(false)}>
          <div className="bi wfp-big" role="dialog" data-wf-big aria-label={cur.title}>
            <div className="bi-head"><b>{cur.title}</b><button className="ib bi-x" onClick={() => setBig(false)} title="닫기"><IconX size={13} /></button></div>
            <div className="bi-body wfp-big-body">{curD ? <Detail p={curD} /> : <div className="wfp-muted">불러오는 중</div>}</div>
          </div>
        </div>
      )}
      {trust && <TrustDialog x={trust} p={fullOf(trust)} err={full[trust.id]?.error} busy={busy === trust.id} onOk={confirmTrust} onClose={() => setTrust(null)} />}
      {up && <WfUpload ME={ME} me={cm?.me} mine={cm?.mine || []} industries={cat.industries} onChanged={() => loadComm(true)} onClose={() => setUp(false)} />}
    </div>
  );
}
