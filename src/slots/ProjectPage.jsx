import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, when, q, onSse } from './awUtil.js';
import { IconPlus, IconChat, IconFlow, IconChart, IconGrid, IconOpen, IconMore } from './icons.jsx';
import AgentProfile from './AgentProfile.jsx';
import './agentPage.css';

const IconUser = ({ size = 14 }) => (
  <svg className="ic" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 20a8 8 0 0 1 16 0" /></svg>
);
const IconPencil = ({ size = 14 }) => (
  <svg className="ic" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z" /><line x1="13" y1="7" x2="17" y2="11" /></svg>
);
const avatarUrl = (a) => (a?.avatarV ? `/api/agents/${a.id}/avatar?v=${a.avatarV}` : null);
const coverUrl = (a) => (a?.coverV ? `/api/agents/${a.id}/cover?v=${a.coverV}` : null);
// 커버 색 (Notion 갤러리처럼). 키는 서버가 /^g[1-9]$/만 받음 (server/agents/registry.mjs)
const COVERS = {
  g1: 'linear-gradient(120deg,#1d3557,#457b9d)', g2: 'linear-gradient(120deg,#2b1d4e,#7b5ea7)', g3: 'linear-gradient(120deg,#0f3b3a,#2a9d8f)',
  g4: 'linear-gradient(120deg,#5a3215,#d08c45)', g5: 'linear-gradient(120deg,#4a1f2e,#c06c84)', g6: 'linear-gradient(120deg,#1f2933,#616e7c)',
  g7: '#fdebdc', g8: 'linear-gradient(120deg,#dbe7f6,#a8c5ea)', g9: 'linear-gradient(120deg,#e3efe0,#9fcf9a)',
};
const hasCover = (a) => !!(a.coverV || COVERS[a.cover]);
const IconImage = ({ size = 14 }) => (
  <svg className="ic" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="M20.5 16l-5-5-9 8.5" /></svg>
);

/**
 * agent 페이지
 * 주인: 머리(아바타·이름·설명·agent profile) / 새 대화 입력 / 2x2 칸 [대화 | Workflow] / [아티팩트 | 보드]
 *   칸 높이는 화면에 맞춰 고정, 목록이 길면 칸 안에서 스크롤 (좁으면 1열, 칸마다 고정 높이). 칸은 테두리·배경 없이 여백 + 제목 + 가운데 얇은 구분선
 *   Workflow 줄 '…' → 지우기 → 그 줄에서 한 번 더 확인 → DELETE (열린 탭은 WorkflowTab이 SSE로 알고 닫힘)
 * 멤버: 아티팩트 칸만
 * 아티팩트 = 이 agent의 대시보드 데이터(API 이름은 dashboards 그대로)
 */
export default function ProjectPage({ id, ME, flash, onStart, onOpenConv, onOpenDash, onGone, onOpenWf, onNewWf, onOpenBoard, onNewBoard }) {
  const [d, setD] = useState(null);
  const [wfs, setWfs] = useState([]);
  const [boards, setBoards] = useState([]);
  const [prof, setProf] = useState(false);
  const [text, setText] = useState('');
  const [urlForm, setUrlForm] = useState(null); // 아티팩트 '주소로 추가' 입력 (null = 닫힘)
  const load = useCallback(() => api('GET', `/api/projects/${id}?${q(ME)}`).then(setD)
    .catch((e) => { if (e.status === 403 || e.status === 404) onGone(); else flash(`agent를 열지 못했어요 (${e.message})`); }), [id, ME]); // eslint-disable-line react-hooks/exhaustive-deps
  // 이 agent의 Workflow·보드: 서버가 ?agent= 를 무시해도 agentId로 한 번 더 거름
  const loadWf = useCallback(() => api('GET', `/api/workflows?${q(ME)}&agent=${encodeURIComponent(id)}`)
    .then((x) => setWfs((x.workflows || []).filter((w) => w.agentId === id))).catch(() => {}), [id, ME]);
  const loadBoards = useCallback(() => api('GET', `/api/canvases?agent=${encodeURIComponent(id)}`)
    .then((x) => setBoards((x.canvases || []).filter((c) => c.mode === 'grid' && c.agentId === id))).catch(() => {}), [id]);
  useEffect(() => { load(); loadWf(); loadBoards(); }, [load, loadWf, loadBoards]);
  useEffect(() => onSse((m) => {
    if (m.type === 'DASHBOARD_UPDATED' && m.projectId === id) load();
    if (m.type === 'CONV_UPDATED' && !m.working) load();
    if (m.type === 'DOMAIN_MUTATED' && (m.mutation === 'AGENTS_UPDATED' || m.mutation === 'CONVS_UPDATED')) load();
    if ((m.type === 'DOMAIN_MUTATED' && m.mutation === 'WORKFLOWS_UPDATED') || m.type === 'WORKFLOW_RUN') loadWf();
    if (m.type === 'DOMAIN_MUTATED' && m.mutation === 'CANVAS_UPDATED') loadBoards();
  }), [id, load, loadWf, loadBoards]);

  if (!d) return <div className="aw-empty">불러오는 중…</div>;
  const { project: p, role } = d;
  const owner = role === 'owner';
  const artBox = (
    <section className="ag-box ag-dashsec" data-box="artifact">
      <div className="ag-cap"><IconChart size={14} />아티팩트
        {owner && <button className="ag-act ag-adddash" title="주소로 추가" aria-label="주소로 추가" onClick={() => setUrlForm(urlForm ? null : { url: '', title: '' })}><IconPlus size={14} /></button>}</div>
      <Artifacts list={d.dashboards} id={id} ME={ME} flash={flash} onOpen={onOpenDash} reload={load} form={owner ? urlForm : null} setForm={setUrlForm} />
    </section>
  );

  if (!owner)
    return (
      <div className="pp pp-member">
        <div className="pp-center ag">
          <Cover a={p} />
          <div className={`ag-head ${hasCover(p) ? 'on-cover' : ''}`}>
            <Avatar a={p} />
            <div className="ag-id"><h2 className="ag-name">{p.name}</h2><div className="ag-desc" title="주인">{p.owner}</div></div>
          </div>
          {artBox}
        </div>
      </div>
    );

  const start = async () => {
    const t = text.trim(); if (!t) return;
    setText('');
    try { await onStart(id, t); } catch (e) { setText(t); flash(`보내지 못했어요 (${e.message})`); }
  };
  const newWf = async () => {
    // 작업공간이 목록을 다시 받은 뒤 탭을 열어야 WorkflowTab이 그려짐 → onNewWf 우선
    if (onNewWf) { await onNewWf(); loadWf(); return; }
    try { const x = await api('POST', '/api/workflows', { as: ME, name: '새 Automation', agentId: id }); loadWf(); onOpenWf?.(x.workflow.id); }
    catch (e) { flash(`Automation을 만들지 못했어요 (${e.message})`); }
  };
  // 보드: 작업공간이 만들고(기본 이름, agentId) 이 agent 묶음 탭으로 엶
  const newBoard = async () => { if (onNewBoard) { await onNewBoard(); loadBoards(); } };
  const removeWf = (w) => api('DELETE', `/api/workflows/${w.id}?${q(ME)}`).then(() => {
    flash('지웠어요'); loadWf();
    try { const m = JSON.parse(localStorage.getItem('acora.wfCleared') || '{}'); if (m && m[w.id]) { delete m[w.id]; localStorage.setItem('acora.wfCleared', JSON.stringify(m)); } } catch { /* 저장소 못 씀 */ }
  }).catch((e) => flash(`지우지 못했어요 (${e.message})`));
  const toggleWf = (w) => api('PUT', `/api/workflows/${w.id}`, { as: ME, enabled: !w.enabled }).then(loadWf)
    .catch((e) => flash(`바꾸지 못했어요 (${e.message})`));
  const patch = (b) => api('PATCH', `/api/agents/${id}`, { as: ME, ...b }).then(load);
  const upload = (f) => {
    if (!f) return;
    if (!/^image\/(png|jpeg|gif|webp)$/.test(f.type)) { flash('png · jpg · gif · webp만 돼요'); return; }
    if (f.size > 5 * 1024 * 1024) { flash('5MB까지만 돼요'); return; }
    const fr = new FileReader();
    fr.onload = () => api('POST', `/api/agents/${id}/avatar`, { as: ME, dataUrl: String(fr.result) }).then(load).catch((e) => flash(`사진을 올리지 못했어요 (${e.message})`));
    fr.readAsDataURL(f);
  };
  return (
    <div className="pp">
      <div className="pp-center ag">
        <Cover a={p} owner={ME} patch={patch} flash={flash} />
        <div className={`ag-head ${hasCover(p) ? 'on-cover' : ''}`}>
          <Avatar a={p} onPick={upload} />
          <div className="ag-id">
            <Inline value={p.name} cls="ag-name" tip="이름 바꾸기" max={20} onSave={(name) => patch({ name })} />
            <Inline value={p.role || ''} cls="ag-desc" tip="설명 바꾸기" ph="설명 추가" max={200} onSave={(role) => patch({ role })} />
            <button className="aw-btn ag-prof" onClick={() => setProf(true)}><IconUser size={13} />agent profile</button>
          </div>
        </div>
        <div className="pp-new">
          <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="새 대화"
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); start(); } }} />
          <button className="aw-btn pri" disabled={!text.trim()} onClick={start}>시작</button>
        </div>
        <div className="ag-grid">
          <section className="ag-box ag-convs" data-box="conv">
            <div className="ag-cap"><IconChat size={14} />대화</div>
            <div className="ag-list pp-convs">
              {d.convs.map((c) => (
                <button key={c.id} className="pp-conv" onClick={() => onOpenConv(c.id)}>
                  {c.working && <span className="aw-dot run" />}<span className="aw-ellipsis">{c.title}</span><span className="aw-muted">{when(c.updatedAt)}</span>
                </button>
              ))}
            </div>
          </section>
          <section className="ag-box ag-wfs" data-box="wf">
            <div className="ag-cap"><IconFlow size={14} />Automation
              <button className="ag-act ag-newwf" title="새 Automation" aria-label="새 Automation" onClick={newWf}><IconPlus size={14} /></button></div>
            <div className="ag-list">
              {wfs.map((w) => <WfRow key={w.id} w={w} onOpen={() => onOpenWf?.(w.id)} onToggle={() => toggleWf(w)} onDelete={() => removeWf(w)} />)}
            </div>
          </section>
          {artBox}
          <section className="ag-box ag-boards" data-box="board">
            <div className="ag-cap"><IconGrid size={14} />보드
              <button className="ag-act ag-newboard" title="새 보드" aria-label="새 보드" onClick={newBoard}><IconPlus size={14} /></button></div>
            <div className="ag-list">
              {boards.map((c) => (
                <button key={c.id} className="pp-conv ag-boardrow" data-canvas={c.id} onClick={() => onOpenBoard?.(c.id)}>
                  <IconGrid size={14} /><span className="aw-ellipsis">{c.name}</span>{c.updatedAt && <span className="aw-muted">{when(c.updatedAt)}</span>}
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
      {prof && <AgentProfile agent={{ ...p, avatarUrl: avatarUrl(p) }} as={ME} onClose={() => setProf(false)} onChanged={load} />}
    </div>
  );
}

// 제자리 고치기: 눌러서 입력 → Enter·포커스 이동 = 저장, Esc = 취소. 서버가 거절하면 이유를 빨간 한 줄로
const NAME_ERR = { INVALID_NAME: '이름을 써 주세요', INVALID_AGENT_NAME: '쓸 수 없는 이름이에요', AGENT_NAME_TAKEN: '이미 있는 이름이에요' };
export function Inline({ value, cls, tip, ph, max, onSave }) {
  const [v, setV] = useState(null);
  const [er, setEr] = useState('');
  const busy = useRef(false);
  const stop = () => { setV(null); setEr(''); };
  const save = async () => {
    if (busy.current || v == null) return;
    const t = v.trim();
    if (t === value) { stop(); return; }
    busy.current = true;
    try { await onSave(t); stop(); } catch (e) { setEr(e.reason || NAME_ERR[e.message] || `저장하지 못했어요 (${e.message})`); } finally { busy.current = false; }
  };
  if (v == null)
    return (
      <div className={`ag-inl ${cls}`} title={tip} role="button" tabIndex={0} onClick={() => setV(value)} onKeyDown={(e) => { if (e.key === 'Enter') setV(value); }}>
        {value || <span className="ag-ph">{ph}</span>}<IconPencil size={13} />
      </div>
    );
  return (
    <>
      <input autoFocus className={`ag-inl-in ${cls}`} value={v} maxLength={max} placeholder={ph} onChange={(e) => { setV(e.target.value); setEr(''); }}
        onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); save(); } if (e.key === 'Escape') stop(); }}
        onBlur={() => { if (!er) save(); }} />
      {er && <div className="ag-err">{er}</div>}
    </>
  );
}

// 커버 (Notion 페이지 커버처럼, 11-24): 사진(coverV) > 색(cover) > 없음
// owner = 주인 handle (멤버 화면은 안 넘김 = 보기만). 없으면 머리에 마우스를 올릴 때 '커버 추가'(색 하나 골라 줌)
// 있으면 커버 위에 '커버 변경'(색 · 사진 올리기 · 지우기) · 사진이면 '위치 변경'(위아래로 끌기 → 저장)
function Cover({ a, owner, patch, flash }) {
  const [pick, setPick] = useState(false);
  const [pos, setPos] = useState(null); // 위치 변경 중인 세로 % (null = 아님)
  const box = useRef(), inp = useRef(), drag = useRef(null);
  useEffect(() => {
    if (!pick) return;
    const out = (e) => { if (!box.current?.contains(e.target)) setPick(false); };
    const esc = (e) => { if (e.key === 'Escape') setPick(false); };
    document.addEventListener('mousedown', out); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', out); document.removeEventListener('keydown', esc); };
  }, [pick]);
  const src = coverUrl(a), bg = !src && COVERS[a.cover], keys = Object.keys(COVERS);
  const err = (e) => flash(`커버를 바꾸지 못했어요 (${e.message})`);
  const dropImg = () => (a.coverV ? api('DELETE', `/api/agents/${a.id}/cover?${q(owner)}`) : Promise.resolve());
  const setColor = (k) => dropImg().then(() => patch({ cover: k })).catch(err);
  const remove = () => dropImg().then(() => patch({ cover: '' })).then(() => setPick(false)).catch(err);
  const upload = (f) => {
    if (!f) return;
    if (!/^image\/(png|jpeg|gif|webp)$/.test(f.type)) { flash('png · jpg · gif · webp만 돼요'); return; }
    if (f.size > 5 * 1024 * 1024) { flash('5MB까지만 돼요'); return; }
    const fr = new FileReader();
    fr.onload = () => api('POST', `/api/agents/${a.id}/cover`, { as: owner, dataUrl: String(fr.result) }).then(() => patch({ coverY: 50 })).then(() => setPick(false)).catch(err);
    fr.readAsDataURL(f);
  };
  if (!src && !bg) {
    if (!owner) return null;
    return (
      <div className="ag-cover-none">
        <button className="ag-cover-btn" data-cover-add title="커버 추가" onClick={() => setColor(keys[Math.floor(Math.random() * keys.length)])}><IconImage size={14} />커버 추가</button>
      </div>
    );
  }
  const y = pos ?? a.coverY ?? 50;
  const down = (e) => { if (pos == null || e.target.closest('button')) return; e.preventDefault(); drag.current = { y0: e.clientY, p0: pos, h: e.currentTarget.clientHeight }; };
  const move = (e) => { const d = drag.current; if (d) setPos(Math.round(Math.min(100, Math.max(0, d.p0 - ((e.clientY - d.y0) / d.h) * 100)))); };
  const up = () => { drag.current = null; };
  return (
    <div ref={box} className={`ag-cover ${pos != null ? 'moving' : ''} ${pick ? 'picking' : ''}`} data-cover={src ? 'image' : a.cover}
      style={bg ? { background: bg } : undefined} onMouseDown={down} onMouseMove={move} onMouseUp={up} onMouseLeave={up}>
      {src && <img src={src} alt="" draggable={false} style={{ objectPosition: `center ${y}%` }} />}
      {owner && (pos != null ? (
        <div className="ag-cover-act on">
          <button className="ag-cover-btn" data-cover-pos-save onClick={() => patch({ coverY: pos }).then(() => setPos(null)).catch(err)}>저장</button>
          <button className="ag-cover-btn" onClick={() => setPos(null)}>취소</button>
        </div>
      ) : (
        <div className="ag-cover-act">
          <button className="ag-cover-btn" data-cover-change title="커버 변경" onClick={() => setPick((v) => !v)}>커버 변경</button>
          {src && <button className="ag-cover-btn" data-cover-pos title="위아래로 끌어서 맞추기" onClick={() => { setPick(false); setPos(a.coverY ?? 50); }}>위치 변경</button>}
        </div>
      ))}
      {pick && (
        <div className="ag-cover-pick" role="dialog" aria-label="커버 변경">
          <div className="ag-cover-sw">
            {keys.map((k) => <button key={k} data-cover-key={k} className={a.cover === k && !src ? 'on' : ''} style={{ background: COVERS[k] }} title="이 색으로" aria-label={`색 ${k}`} onClick={() => setColor(k)} />)}
          </div>
          <div className="ag-cover-row">
            <button className="aw-btn" data-cover-upload onClick={() => inp.current.click()}><IconImage size={13} />사진 올리기</button>
            <button className="aw-btn ag-cover-del" data-cover-remove onClick={remove}>지우기</button>
          </div>
          <input ref={inp} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={(e) => { upload(e.target.files[0]); e.target.value = ''; }} />
        </div>
      )}
    </div>
  );
}

// 아바타: 사진(gif 포함) 또는 첫 글자. onPick이 있으면 눌러서 바꾸기
function Avatar({ a, onPick }) {
  const inp = useRef();
  const src = avatarUrl(a);
  const face = src ? <img src={src} alt="" /> : <span>{(a.name || '?').slice(0, 1).toUpperCase()}</span>;
  if (!onPick) return <div className="ag-av">{face}</div>;
  return (
    <button className="ag-av" title="사진 바꾸기" onClick={() => inp.current.click()}>
      {face}
      <input ref={inp} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden
        onClick={(e) => e.stopPropagation()} onChange={(e) => { onPick(e.target.files[0]); e.target.value = ''; }} />
    </button>
  );
}

// Workflow 한 줄: 상태 점 · 이름 · 예약 요약 · 마지막 실행 시각 · 켜기/끄기 · '…'(지우기)
// 지우기 = 메뉴 → 그 줄이 '이름 · 지우기 · 취소'로 바뀜 (모달 없음). 바깥 누르기·Esc = 닫기
function WfRow({ w, onOpen, onToggle, onDelete }) {
  const [menu, setMenu] = useState(null); // null 닫힘 · { x, y } 메뉴 (칸 스크롤에 잘리지 않게 화면 기준) · 'ask' 확인
  const ref = useRef(null);
  useEffect(() => {
    if (!menu) return undefined;
    const down = (e) => { if (!ref.current?.contains(e.target)) setMenu(null); };
    const key = (e) => { if (e.key === 'Escape') setMenu(null); };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [menu]);
  const st = w.running ? ['run', '실행 중'] : !w.lastRun ? ['', '실행 기록 없음'] : w.lastRun.status === 'error' ? ['err', '실패'] : ['ok', '성공'];
  const sched = (w.triggers || []).filter((x) => x !== '수동').join(' · ') || '수동';
  const stop = (e) => e.stopPropagation();
  if (menu === 'ask')
    return (
      <div className="ag-wfrow ask" data-wf={w.id} data-wf-ask ref={ref}>
        <span className="aw-ellipsis">{w.name}</span>
        <button className="aw-btn ag-wfdel-yes" data-wf-del-yes title="결과 파일은 남음" autoFocus onClick={() => { setMenu(null); onDelete(); }}>지우기</button>
        <button className="aw-btn" data-wf-del-no onClick={() => setMenu(null)}>취소</button>
      </div>
    );
  return (
    <div className="ag-wfrow" data-wf={w.id} role="button" tabIndex={0} onClick={onOpen} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onOpen(); }}>
      <span className={`ag-dot ${st[0]}`} title={st[1]} />
      <span className="aw-ellipsis">{w.name}</span>
      <small title="예약">{sched}</small>
      {w.lastRun && <small title="마지막 실행">{when(w.lastRun.at)}</small>}
      <button className={`ag-sw ${w.enabled ? 'on' : ''}`} role="switch" aria-checked={!!w.enabled} title={w.enabled ? '켜짐' : '꺼짐'}
        onClick={(e) => { e.stopPropagation(); onToggle(); }} />
      <span className="ag-more" ref={ref} onClick={stop}>
        <button className={`ag-act ag-wfmore ${menu ? 'on' : ''}`} data-wf-more title="더보기" aria-label="더보기" aria-expanded={!!menu}
          onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setMenu(menu ? null : { x: r.right, y: r.bottom + 4 }); }}><IconMore size={14} /></button>
        {menu && <div className="ag-menu" role="menu" style={{ top: menu.y, left: menu.x }}>
          <button role="menuitem" data-wf-del onClick={() => setMenu('ask')}>지우기</button>
        </div>}
      </span>
    </div>
  );
}

// 아티팩트 목록: 줄 = 열기(탭), 오른쪽 아이콘 = 새 창. 위에 '주소로 추가' 입력(머리의 +)
function Artifacts({ list, id, ME, flash, onOpen, reload, form, setForm }) {
  const add = (e) => {
    e.preventDefault();
    api('POST', `/api/projects/${id}/dashboards`, { as: ME, kind: 'url', title: form.title.trim() || form.url, url: form.url.trim() })
      .then((x) => { setForm(null); reload(); x.dashboard && onOpen({ ...x.dashboard, projectId: id }); })
      .catch((err) => flash(err.message === 'INVALID_URL' ? '열 수 없는 주소예요 (https 외부 주소만)' : `추가하지 못했어요 (${err.message})`));
  };
  const win = (b) => window.open(b.kind === 'url' ? b.url : `/api/dashboards/${b.id}/raw?${q(ME)}&v=${b.latest || 1}`, '_blank', 'noopener');
  const openRow = (b) => onOpen({ ...b, projectId: id });
  return (
    <div className="ag-list pp-dash">
      {form && (
        <form className="pp-form" onSubmit={add}>
          <input autoFocus value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://…" />
          <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="이름 (선택)" />
          <div className="aw-acts"><button className="aw-btn pri" disabled={!/^https?:\/\/\S+$/.test(form.url.trim())}>추가</button><button type="button" className="aw-btn" onClick={() => setForm(null)}>취소</button></div>
        </form>
      )}
      {list.map((b) => (
        <div key={b.id} className="pp-dashrow" role="button" tabIndex={0} onClick={() => openRow(b)} onKeyDown={(e) => { if (e.key === 'Enter') openRow(b); }}>
          <span className="pp-dashrow-t"><span className="aw-ellipsis">{b.title}</span>{b.kind === 'url' && <small>외부 주소</small>}</span>
          <span className="aw-muted" title="마지막 갱신">{when(b.updatedAt)}</span>
          <button className="ag-act pp-dashwin" title="새 창" aria-label="새 창" onClick={(e) => { e.stopPropagation(); win(b); }}><IconOpen size={13} /></button>
        </div>
      ))}
    </div>
  );
}
