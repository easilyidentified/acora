import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, when, q, onSse, hostOf } from './awUtil.js';
import { IconPlus, IconChat, IconChart, IconOpen, IconFlow, IconPlay, IconGlobe } from './icons.jsx';
import AgentProfile from './AgentProfile.jsx';
import WorkFolder from './WorkFolder.jsx';
import { BigGrid } from './BigBox.jsx';
import { useArtView, ArtViewToggle, ArtCard } from './ChatSidePanel.jsx';
import StartComposer from './StartComposer.jsx';
import { useItemMenu, artItem, autoItem, agentItem, ItemMore } from './ItemMenu.jsx';
import { StatusMark, tipOf } from '../status.jsx';
import { whenText } from '../../shared/plan.mjs';
import './agentPage.css';
import { t } from '../../shared/i18n/index.mjs';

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
 * 주인: 머리(아바타·이름·설명·agent profile) / 새 대화 = 시작 입력칸(StartComposer, S1: 새 탭과 같은 부품) / 칸 2×2: [대화 | Automation] / [아티팩트 | 작업 폴더] (12-01 G4 · 12-02 F7)
 *   칸 높이는 화면에 맞춰 고정, 목록이 길면 칸 안에서 스크롤 (좁으면 1열, 칸마다 고정 높이). 칸은 테두리·배경 없이 여백 + 제목 + 가운데 얇은 구분선
 *   Automation 칸 = GET /api/automations?agent= (시작점에 '언제'가 걸린 workflow). 줄: 상태 점 · 이름 · 언제 · 켜기 스위치(PUT) · 지금 실행(POST run) · 줄 누르면 Automation 화면 (AutomationTab, A3)
 *   API가 없거나(404) 실패하면 빈 칸. 만들기는 대화로 (automation_create 제안 → [적용])
 *   작업 폴더 칸 = AI가 일하는 폴더 그대로 (WorkFolder.jsx, 12-02 F7~F10). 2×2 틀 = BigGrid (칸 머리 [크게 보기] 공용, BigBox.jsx — 지금은 작업 폴더 칸만 켬)
 *   우클릭(아티팩트 줄·카드 · Automation 줄 · 작업 폴더 줄) = 항목 메뉴 (ItemMenu.jsx: 새 창에서 열기 · 칸의 일 · 삭제, 12-01 G3)
 * 멤버: 아티팩트 칸만
 * 아티팩트 = 이 agent의 대시보드 데이터(API 이름은 dashboards 그대로). 목록/갤러리 = 채팅 옆 패널과 같은 부품(ChatSidePanel.jsx), 고른 보기 기억
 */
export default function ProjectPage({ id, ME, flash, stOf = () => ({ s: '' }), onStart, onOpenConv, onOpenDash, onOpenAuto, onGone }) {
  const [d, setD] = useState(null);
  const [prof, setProf] = useState(false);
  const [urlForm, setUrlForm] = useState(null); // 아티팩트 '주소로 추가' 입력 (null = 닫힘)
  const [autos, setAutos] = useState([]); // 이 agent의 Automation
  const [artView, setArtView] = useArtView(ART_VIEW_KEY);
  const menuOf = useItemMenu();
  const load = useCallback(() => api('GET', `/api/projects/${id}?${q(ME)}`).then(setD)
    .catch((e) => { if (e.status === 403 || e.status === 404) onGone(); else flash(t('projectPage.openFail', { message: e.message })); }), [id, ME]); // eslint-disable-line react-hooks/exhaustive-deps
  // 서버가 ?agent=를 무시해도 agentId로 한 번 더 거름. API가 없으면(404) 빈 목록
  const loadAutos = useCallback(() => api('GET', `/api/automations?${q(ME)}&agent=${encodeURIComponent(id)}`)
    .then((x) => setAutos((x.automations || []).filter((a) => a.agentId === id))).catch(() => setAutos([])), [id, ME]);
  useEffect(() => { load(); loadAutos(); }, [load, loadAutos]);
  useEffect(() => onSse((m) => {
    if (m.type === 'DASHBOARD_UPDATED' && m.projectId === id) load();
    if (m.type === 'CONV_UPDATED' && !m.working) load();
    if (m.type === 'DOMAIN_MUTATED' && (m.mutation === 'AGENTS_UPDATED' || m.mutation === 'CONVS_UPDATED')) load();
    if (m.type === 'AUTOMATIONS_UPDATED' || (m.type === 'DOMAIN_MUTATED' && m.mutation === 'AUTOMATIONS_UPDATED')) loadAutos();
  }), [id, load, loadAutos]);

  if (!d) return <div className="aw-empty">{t('common.loadingDots')}</div>;
  const { project: p, role } = d;
  const owner = role === 'owner';
  const artBox = (
    <section className="ag-box ag-dashsec" data-box="artifact">
      <div className="ag-cap"><IconChart size={14} />{t('projectPage.artifacts')}
        <ArtViewToggle view={artView} setView={setArtView} />
        {owner && <button className="ib ag-act ag-adddash" title={t('projectPage.addByUrl')} aria-label={t('projectPage.addByUrl')} onClick={() => setUrlForm(urlForm ? null : { url: '', title: '' })}><IconPlus size={14} /></button>}</div>
      <Artifacts list={d.dashboards} view={artView} id={id} ME={ME} flash={flash} onOpen={onOpenDash} reload={load} form={owner ? urlForm : null} setForm={setUrlForm} owner={owner} menuOf={menuOf} />
    </section>
  );

  if (!owner)
    return (
      <div className="pp pp-member">
        <div className="pp-center ag">
          <Cover a={p} />
          <div className={`ag-head ${hasCover(p) ? 'on-cover' : ''}`}>
            <Avatar a={p} />
            <div className="ag-id"><h2 className="ag-name">{p.name}</h2><div className="ag-desc" title={t('projectPage.owner')}>{p.owner}</div></div>
          </div>
          {artBox}
        </div>
      </div>
    );

  const toggleAuto = (a) => api('PUT', `/api/automations/${encodeURIComponent(a.id)}`, { as: ME, enabled: !a.enabled }).then(loadAutos)
    .catch((e) => flash(t('projectPage.changeFail', { message: e.message })));
  const runAuto = (a) => api('POST', `/api/automations/${encodeURIComponent(a.id)}/run`, { as: ME }).then(() => { flash(t('projectPage.ran')); loadAutos(); })
    .catch((e) => flash(t('projectPage.runFail', { message: e.message })));
  const patch = (b) => api('PATCH', `/api/agents/${id}`, { as: ME, ...b }).then(load);
  const upload = (f) => {
    if (!f) return;
    if (!/^image\/(png|jpeg|gif|webp)$/.test(f.type)) { flash(t('projectPage.imageTypes')); return; }
    if (f.size > 5 * 1024 * 1024) { flash(t('projectPage.imageSize')); return; }
    const fr = new FileReader();
    fr.onload = () => api('POST', `/api/agents/${id}/avatar`, { as: ME, dataUrl: String(fr.result) }).then(load).catch((e) => flash(t('projectPage.photoFail', { message: e.message })));
    fr.readAsDataURL(f);
  };
  return (
    <div className="pp">
      <div className="pp-center ag">
        <Cover a={p} owner={ME} patch={patch} flash={flash} />
        <div className={`ag-head ${hasCover(p) ? 'on-cover' : ''}`}>
          <Avatar a={p} onPick={upload} />
          <div className="ag-id">
            <Inline value={p.name} cls="ag-name" tip={t('common.rename')} max={20} onSave={(name) => patch({ name })} />
            <Inline value={p.role || ''} cls="ag-desc" tip={t('projectPage.desc.editTip')} ph={t('projectPage.desc.placeholder')} max={200} onSave={(role) => patch({ role })} />
            <button className="aw-btn ag-prof" onClick={() => setProf(true)}><IconUser size={13} />agent profile</button>
          </div>
          <div className="ag-more"><ItemMore item={agentItem(p, ME)} /></div>
        </div>
        <div className="pp-new"><StartComposer ME={ME} agent={p} dkey={`start:${id}`} flash={flash} onStart={onStart} /></div>
        <BigGrid className="ag-grid">
          <section className="ag-box ag-convs" data-box="conv">
            <div className="ag-cap"><IconChat size={14} />{t('projectPage.chats')}</div>
            <div className="ag-list pp-convs">
              {d.convs.map((c) => (
                <button key={c.id} className="pp-conv" data-pp-conv={c.id} onClick={() => onOpenConv(c.id)}>
                  <span className="aw-ellipsis">{c.title}</span><span className="aw-muted">{when(c.updatedAt)}</span>
                </button>
              ))}
            </div>
          </section>
          <section className="ag-box ag-autos" data-box="auto">
            <div className="ag-cap" title={t('projectPage.automationTip')}><IconFlow size={14} />Automation</div>
            <div className="ag-list">
              {autos.map((a) => <AutoRow key={a.id} a={a} st={stOf(a.convId, a)} onOpen={() => onOpenAuto(a)} onToggle={() => toggleAuto(a)} onRun={() => runAuto(a)}
                menu={menuOf(autoItem(a, ME, onOpenAuto))} />)}
            </div>
          </section>
          {artBox}
          <WorkFolder id={id} ME={ME} flash={flash} />
        </BigGrid>
      </div>
      {prof && <AgentProfile agent={{ ...p, avatarUrl: avatarUrl(p) }} as={ME} onClose={() => setProf(false)} onChanged={load} />}
    </div>
  );
}

// 제자리 고치기: 눌러서 입력 → Enter·포커스 이동 = 저장, Esc = 취소. 서버가 거절하면 이유를 빨간 한 줄로
const NAME_ERR = { INVALID_NAME: t('projectPage.err.invalidName'), INVALID_AGENT_NAME: t('projectPage.err.unusableName'), AGENT_NAME_TAKEN: t('projectPage.err.nameTaken') };
export function Inline({ value, cls, tip, ph, max, onSave }) {
  const [v, setV] = useState(null);
  const [er, setEr] = useState('');
  const busy = useRef(false);
  const stop = () => { setV(null); setEr(''); };
  const save = async () => {
    if (busy.current || v == null) return;
    const t_ = v.trim();
    if (t_ === value) { stop(); return; }
    busy.current = true;
    try { await onSave(t_); stop(); } catch (e) { setEr(e.reason || NAME_ERR[e.message] || t('projectPage.saveFail', { message: e.message })); } finally { busy.current = false; }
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
  const err = (e) => flash(t('projectPage.cover.changeFail', { message: e.message }));
  const dropImg = () => (a.coverV ? api('DELETE', `/api/agents/${a.id}/cover?${q(owner)}`) : Promise.resolve());
  const setColor = (k) => dropImg().then(() => patch({ cover: k })).catch(err);
  const remove = () => dropImg().then(() => patch({ cover: '' })).then(() => setPick(false)).catch(err);
  const upload = (f) => {
    if (!f) return;
    if (!/^image\/(png|jpeg|gif|webp)$/.test(f.type)) { flash(t('projectPage.imageTypes')); return; }
    if (f.size > 5 * 1024 * 1024) { flash(t('projectPage.imageSize')); return; }
    const fr = new FileReader();
    fr.onload = () => api('POST', `/api/agents/${a.id}/cover`, { as: owner, dataUrl: String(fr.result) }).then(() => patch({ coverY: 50 })).then(() => setPick(false)).catch(err);
    fr.readAsDataURL(f);
  };
  if (!src && !bg) {
    if (!owner) return null;
    return (
      <div className="ag-cover-none">
        <button className="ag-cover-btn" data-cover-add title={t('projectPage.cover.add')} onClick={() => setColor(keys[Math.floor(Math.random() * keys.length)])}><IconImage size={14} />{t('projectPage.cover.add')}</button>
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
          <button className="ag-cover-btn" data-cover-pos-save onClick={() => patch({ coverY: pos }).then(() => setPos(null)).catch(err)}>{t('common.save')}</button>
          <button className="ag-cover-btn" onClick={() => setPos(null)}>{t('common.cancel')}</button>
        </div>
      ) : (
        <div className="ag-cover-act">
          <button className="ag-cover-btn" data-cover-change title={t('projectPage.cover.change')} onClick={() => setPick((v) => !v)}>{t('projectPage.cover.change')}</button>
          {src && <button className="ag-cover-btn" data-cover-pos title={t('projectPage.cover.positionTip')} onClick={() => { setPick(false); setPos(a.coverY ?? 50); }}>{t('projectPage.cover.position')}</button>}
        </div>
      ))}
      {pick && (
        <div className="ag-cover-pick" role="dialog" aria-label={t('projectPage.cover.change')}>
          <div className="ag-cover-sw">
            {keys.map((k) => <button key={k} data-cover-key={k} className={a.cover === k && !src ? 'on' : ''} style={{ background: COVERS[k] }} title={t('projectPage.cover.useColor')} aria-label={t('projectPage.cover.colorLabel', { k })} onClick={() => setColor(k)} />)}
          </div>
          <div className="ag-cover-row">
            <button className="aw-btn" data-cover-upload onClick={() => inp.current.click()}><IconImage size={13} />{t('projectPage.cover.upload')}</button>
            <button className="aw-btn ag-cover-del" data-cover-remove onClick={remove}>{t('common.delete')}</button>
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
    <button className="ag-av" title={t('projectPage.avatar.changeTip')} onClick={() => inp.current.click()}>
      {face}
      <input ref={inp} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden
        onClick={(e) => e.stopPropagation()} onChange={(e) => { onPick(e.target.files[0]); e.target.value = ''; }} />
    </button>
  );
}

// Automation 한 줄: 이름 · 상태(src/status.jsx, 마지막 실행) · 언제 · 켜기 스위치 · 지금 실행. 줄 = 그 Automation 화면 열기
function AutoRow({ a, st, onOpen, onToggle, onRun, menu }) {
  const stop = (e) => e.stopPropagation();
  return (
    <div className="ag-wfrow" data-auto={a.id} role="button" tabIndex={0} title={a.nextAt ? t('projectPage.auto.nextRun', { when: when(a.nextAt) }) : undefined} {...menu}
      onClick={onOpen} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onOpen(); }}>
      <span className="aw-ellipsis">{a.title}</span>
      <StatusMark st={st} tip={st?.s && a.runs?.[0]?.at ? `${tipOf(st)} · ${when(a.runs[0].at)}` : undefined} />
      <small data-auto-when title={t('projectPage.auto.when')}>{whenText(a.when)}</small>
      <button className={`ag-sw ${a.enabled ? 'on' : ''}`} role="switch" aria-checked={!!a.enabled} title={a.enabled ? t('common.on') : t('common.off')} data-auto-sw
        onClick={(e) => { stop(e); onToggle(); }} />
      <button className="ib ag-act ag-autorun" title={t('common.runNow')} aria-label={t('common.runNow')} data-auto-run onClick={(e) => { stop(e); onRun(); }}><IconPlay size={13} /></button>
    </div>
  );
}

// 아티팩트 목록: 줄 = 아이콘(url 지구 · html 차트) · 이름 · url 호스트(v8 X8) · 시각 = 열기(탭), 오른쪽 아이콘 = 새 창. 위에 '주소로 추가' 입력(머리의 +). 갤러리 = 패널과 같은 카드
// 줄·카드 하나 = 요소 하나 (data-dash = 아티팩트 id)
const ART_VIEW_KEY = 'acora.agentPage.artView';
function Artifacts({ list, view, id, ME, flash, onOpen, reload, form, setForm, owner, menuOf }) {
  const add = (e) => {
    e.preventDefault();
    api('POST', `/api/projects/${id}/dashboards`, { as: ME, kind: 'url', title: form.title.trim() || form.url, url: form.url.trim() })
      .then((x) => { setForm(null); reload(); x.dashboard && onOpen({ ...x.dashboard, projectId: id }); })
      .catch((err) => flash(err.message === 'INVALID_URL' ? t('projectPage.urlInvalid') : t('projectPage.addFail', { message: err.message })));
  };
  const win = (b) => window.open(b.kind === 'url' ? b.url : `/api/dashboards/${b.id}/raw?${q(ME)}&v=${b.latest || 1}`, '_blank', 'noopener');
  const openRow = (b) => onOpen({ ...b, projectId: id });
  const menu = (b) => menuOf(artItem({ ...b, projectId: id }, ME, onOpen, owner));
  return (
    <div className="ag-list pp-dash">
      {form && (
        <form className="pp-form" onSubmit={add}>
          <input autoFocus value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://…" />
          <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder={t('projectPage.urlNamePlaceholder')} />
          <div className="aw-acts"><button className="aw-btn pri" disabled={!/^https?:\/\/\S+$/.test(form.url.trim())}>{t('common.add')}</button><button type="button" className="aw-btn" onClick={() => setForm(null)}>{t('common.cancel')}</button></div>
        </form>
      )}
      {view === 'gallery' ? (
        <div className="csp-grid">{list.map((b) => <ArtCard key={b.id} item={{ key: b.id, title: b.title, kind: b.kind, dash: b, at: b.updatedAt }} ME={ME} data-dash={b.id} onClick={() => openRow(b)} {...menu(b)} />)}</div>
      ) : list.map((b) => (
        <div key={b.id} className="pp-dashrow" data-dash={b.id} role="button" tabIndex={0} onClick={() => openRow(b)} onKeyDown={(e) => { if (e.key === 'Enter') openRow(b); }} {...menu(b)}>
          <span className="csp-ic">{b.kind === 'url' ? <IconGlobe size={14} /> : <IconChart size={14} />}</span>
          <span className="pp-dashrow-t"><span className="aw-ellipsis">{b.title}</span></span>
          {b.kind === 'url' && <span className="aw-muted" data-dash-host>{hostOf(b.url)}</span>}
          <span className="aw-muted" title={t('projectPage.lastUpdated')}>{when(b.updatedAt)}</span>
          <button className="ib ag-act pp-dashwin" title={t('projectPage.newWindow')} aria-label={t('projectPage.newWindow')} onClick={(e) => { e.stopPropagation(); win(b); }}><IconOpen size={13} /></button>
        </div>
      ))}
    </div>
  );
}
