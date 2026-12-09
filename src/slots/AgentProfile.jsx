import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Markdown from 'react-markdown';
import { MD_PLUGINS, CodeBlock } from '../md.jsx';
import { api, when, q, onSse } from './awUtil.js';
import { MODE_ITEMS } from './Composer.jsx';
import AiPick from './AiPick.jsx';
import { modKey, kbd } from './keys.js';
import { IconX, IconCheck, IconDown, IconChevron, IconReveal } from './icons.jsx';
import './agentProfile.css';
import { useTabLine } from '../motion.js';
import { t } from '../../shared/i18n/index.mjs';

/**
 * agent 프로필 창 (지침 · 메모리 · Mode·모델 · 공유). 자료 = agent 화면 '작업 폴더' 칸 (12-02 F7, WorkFolder.jsx)
 *
 * props
 *   agent       ProjectPage의 d.project 모양 { id, name, role?, instructions?, shared?: { members[] }, avatarUrl? }
 *               (avatarUrl은 서버가 주지 않음 → 넘기는 쪽이 계산. 없으면 이름 첫 글자)
 *   as          내 handle (ProjectPage의 ME)
 *   initialTab  'instructions' | 'memory' | 'mode' | 'share' (기본 instructions)
 *   onClose()   닫기
 *   onChanged?(agent)  지침·공유 저장 뒤 바뀐 project 객체
 *
 * API (ProjectPage.jsx와 같은 호출, server/agents/projects.mjs:151-195)
 *   GET    /api/projects/:id?as=            열 때 project·memory 새로 받음 (ProjectPage.jsx:16)
 *   PUT    /api/projects/:id/instructions   { as, text } 8000자까지 (ProjectPage.jsx:86)
 *   GET    /api/projects/:id/memory/<파일>?as=   메모리 파일 하나 { name, text, updatedAt } (v18: 목록은 상세의 memory = { dir, files[] })
 *   PUT    /api/projects/:id/memory/<파일>  { as, text } 크기 상한 없음 (Claude Code 방식, 엔진이 쓰는 폴더)
 *   GET    /api/org?as=                     공유 후보 사람 (ProjectPage.jsx:185)
 *   PUT    /api/projects/:id/share          { as, members[] } (ProjectPage.jsx:188)
 *
 * 닫기 = X · Esc · 바깥 누르기. 저장 안 한 고침이 있으면 한 번 막고 한 줄 알림, 한 번 더 누르면 닫힘 (FlowEditor NodeDetail과 같은 방식)
 */

const TABS = [
  { k: 'instructions', label: t('agentProfile.tab.instructions'), tip: t('agentProfile.tab.instructionsTip'), Ic: (p) => <Ic {...p}><path d="M5 4h11l3 3v13H5z" /><line x1="9" y1="10" x2="15" y2="10" /><line x1="9" y1="14" x2="15" y2="14" /></Ic> },
  { k: 'memory', label: t('agentProfile.tab.memory'), tip: t('agentProfile.tab.memoryTip'), Ic: (p) => <Ic {...p}><path d="M12 3l8 4-8 4-8-4z" /><path d="M4 12l8 4 8-4" /><path d="M4 17l8 4 8-4" /></Ic> },
  { k: 'mode', label: t('agentProfile.tab.mode'), tip: t('agentProfile.tab.modeTip'), Ic: (p) => <Ic {...p}><path d="M12 3l7 3v5c0 5-3.5 8-7 10-3.5-2-7-5-7-10V6z" /></Ic> },
  { k: 'share', label: t('agentProfile.tab.share'), tip: t('agentProfile.tab.shareTip'), Ic: (p) => <Ic {...p}><circle cx="9" cy="9" r="3" /><path d="M3 19a6 6 0 0 1 12 0" /><circle cx="17" cy="8" r="2.5" /><path d="M16 13.5a5 5 0 0 1 5 5" /></Ic> },
];
// icons.jsx와 같은 선 아이콘 틀 (그 파일은 고치지 않으려고 여기 둠)
const Ic = ({ size = 14, children }) => (
  <svg className="ic" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function AgentProfile({ agent, as, initialTab = 'instructions', onClose, onChanged }) {
  const id = agent.id;
  const [tab, setTab] = useState(TABS.some((t) => t.k === initialTab) ? initialTab : 'instructions');
  const tabsRef = useRef(null);
  useTabLine(tabsRef, tab);
  const [proj, setProj] = useState(agent);
  const [memory, setMemory] = useState(null); // v18 { dir, files:[{name, size, updatedAt}] } = 메모리 폴더 목록
  const [role, setRole] = useState('owner');
  const [loadErr, setLoadErr] = useState('');
  // 고치는 중인 글은 여기 둠 → 탭을 옮겨도 남고, 닫을 때 막을지 판단
  const [instr, setInstr] = useState(agent.instructions || '');
  const [memEdit, setMemEdit] = useState(null); // null = 보기 · { name, base, text } = 그 파일 고치는 중
  const [warn, setWarn] = useState('');
  const savedInstr = proj.instructions || '';
  const memDirty = memEdit != null && memEdit.text !== memEdit.base;
  const dirty = instr !== savedInstr || memDirty;

  const load = useCallback(() => api('GET', `/api/projects/${encodeURIComponent(id)}?${q(as)}`).then((d) => {
    setRole(d.role); setLoadErr('');
    if (d.role !== 'owner') return;
    setProj((p) => ({ ...p, ...d.project }));
    setMemory(d.memory || { dir: '', files: [] });
  }).catch((e) => setLoadErr(e.message)), [id, as]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => onSse((m) => { if (m.type === 'DOMAIN_MUTATED' && m.mutation === 'AGENTS_UPDATED' && (!m.entity || m.entity.id === id)) load(); }), [id, load]);
  // 지침 원본이 바뀌었고 내가 안 고치고 있으면 따라감
  const prevSaved = useRef(savedInstr);
  useEffect(() => { setInstr((v) => (v === prevSaved.current ? savedInstr : v)); prevSaved.current = savedInstr; }, [savedInstr]);
  useEffect(() => { setWarn(''); }, [instr, memEdit, savedInstr]); // 고치거나 저장하면 닫기 경고 지움

  const changed = (patch) => { const next = { ...proj, ...patch }; setProj(next); onChanged?.(next); };

  // 닫기 (X · Esc · 바깥)
  const close = () => {
    if (dirty && !warn) { setWarn(t('agentProfile.unsavedWarn')); return; }
    onClose();
  };
  const closeRef = useRef(close); closeRef.current = close;
  const box = useRef();
  useEffect(() => {
    const back = document.activeElement;
    box.current?.focus(); // 창에 포커스 (탭에 바로 주면 클릭 뒤에도 고리가 남음). Tab 키로 탭부터 돎
    const k = (e) => {
      if (e.key === 'Escape' && !e.isComposing) {
        e.stopPropagation();
        const a = document.activeElement;
        if (a && box.current?.contains(a) && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) { a.blur(); box.current.focus(); return; }
        closeRef.current(); return;
      }
      if (e.key === 'Tab' && box.current) { // 창 안에서만 돌기
        const els = [...box.current.querySelectorAll(FOCUSABLE)].filter((x) => x.offsetParent !== null || x === document.activeElement);
        if (!els.length) { e.preventDefault(); return; }
        const i = els.indexOf(document.activeElement), last = els.length - 1;
        if (e.shiftKey && i <= 0) { e.preventDefault(); els[last].focus(); }
        else if (!e.shiftKey && (i === last || i < 0)) { e.preventDefault(); els[0].focus(); }
      }
    };
    window.addEventListener('keydown', k, true);
    return () => { window.removeEventListener('keydown', k, true); back?.focus?.(); };
  }, []);

  const tabKey = (e) => {
    const i = TABS.findIndex((t) => t.k === tab);
    const j = e.key === 'ArrowRight' ? (i + 1) % TABS.length : e.key === 'ArrowLeft' ? (i + TABS.length - 1) % TABS.length : e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : -1;
    if (j < 0) return;
    e.preventDefault(); setTab(TABS[j].k);
    box.current?.querySelector(`[data-ap-tab="${TABS[j].k}"]`)?.focus();
  };

  const name = proj.name || '';
  const cnt = { share: (proj.shared?.members || []).length ? String(proj.shared.members.length) : '' };

  return createPortal(
    <div className="ap-back" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div ref={box} className="ap" role="dialog" aria-modal="true" aria-label={t('agentProfile.dialogLabel', { name })} tabIndex={-1}>
        <div className="ap-h">
          <span className="ap-av">{agent.avatarUrl ? <img src={agent.avatarUrl} alt="" /> : (name.trim()[0] || 'A').toUpperCase()}</span>
          <span className="ap-t"><b className="aw-ellipsis" title={name}>{name}</b>{proj.role && <span className="ap-sub aw-ellipsis" title={proj.role}>{proj.role}</span>}</span>
          <button className="ib ap-ib" data-ap-close title={t('common.closeEsc')} aria-label={t('common.close')} onClick={close}><IconX size={16} /></button>
        </div>
        <div className="ap-tabs m-tabs" role="tablist" aria-label={t('agentProfile.tabsLabel')} onKeyDown={tabKey} ref={tabsRef}>
          {TABS.map((t_) => (
            <button key={t_.k} role="tab" id={`ap-tab-${t_.k}`} aria-controls={`ap-panel-${t_.k}`} data-ap-tab={t_.k} aria-selected={tab === t_.k} tabIndex={tab === t_.k ? 0 : -1}
              className={`ap-tab ${tab === t_.k ? 'on' : ''}`} title={t_.tip} onClick={() => setTab(t_.k)}>
              <t_.Ic size={15} />{t_.label}{cnt[t_.k] ? <span className="ap-cnt">{cnt[t_.k]}</span> : null}
              {((t_.k === 'instructions' && instr !== savedInstr) || (t_.k === 'memory' && memDirty)) && <span className="ap-dirty" title={t('agentProfile.unsavedDot')} />}
            </button>
          ))}
        </div>
        {warn && <div className="ap-warn" role="alert">{warn}</div>}
        <div className="ap-body m-swap" key={tab} role="tabpanel" id={`ap-panel-${tab}`} aria-labelledby={`ap-tab-${tab}`}>
          {loadErr ? <div className="ap-err">{t('agentProfile.loadFailPrefix')}{loadErr}<button className="aw-btn" onClick={load}>{t('agentProfile.retry')}</button></div>
            : role !== 'owner' ? <div className="ap-empty">{t('agentProfile.ownerOnly')}</div>
            : tab === 'instructions' ? <Instructions id={id} as={as} v={instr} setV={setInstr} saved={savedInstr} onSaved={(t) => changed({ instructions: t })} />
            : tab === 'memory' ? <Memory id={id} as={as} memory={memory} edit={memEdit} setEdit={setMemEdit} onSaved={load} />
            : tab === 'mode' ? <ModeTab id={id} as={as} mode={proj.permMode || null} onSaved={(permMode) => changed({ permMode })} ai={proj.ai || null} onAi={(ai) => changed({ ai })} />
            : <Share id={id} as={as} members={proj.shared?.members || []} onSaved={(shared) => changed({ shared })} />}
        </div>
      </div>
    </div>,
    document.body,
  );
}

// 저장 결과 한 줄: 저장됨(2초) 또는 실패
function useSaved() {
  const [st, setSt] = useState(null); // 'ok' | 오류 글
  const t_ = useRef();
  useEffect(() => () => clearTimeout(t_.current), []);
  const ok = () => { setSt('ok'); clearTimeout(t_.current); t_.current = setTimeout(() => setSt(null), 2000); };
  const fail = (e) => { clearTimeout(t_.current); setSt(e?.message || String(e)); };
  const view = st === 'ok' ? <span className="ap-ok"><IconCheck size={13} />{t('agentProfile.saved')}</span> : st ? <span className="ap-errt" title={st}>{t('agentProfile.failed', { st })}</span> : null;
  return { ok, fail, clear: () => setSt(null), view };
}

function Instructions({ id, as, v, setV, saved, onSaved }) {
  const s = useSaved(), [busy, setBusy] = useState(false);
  const save = () => { setBusy(true); api('PUT', `/api/projects/${encodeURIComponent(id)}/instructions`, { as, text: v })
    .then((r) => { onSaved(r.instructions ?? v); s.ok(); }).catch(s.fail).finally(() => setBusy(false)); };
  return (
    <div className="ap-pane">
      <textarea className="ap-ta" maxLength={8000} value={v} aria-label={t('agentProfile.tab.instructions')} placeholder={t('agentProfile.instructions.placeholder')}
        onChange={(e) => { setV(e.target.value); s.clear(); }}
        onKeyDown={(e) => { if (modKey(e) && e.key === 's') { e.preventDefault(); if (v !== saved && !busy) save(); } }} />
      <div className="ap-acts">
        <span className="ap-meta" title={t('agentProfile.instructions.maxTip')}>{v.length.toLocaleString()} / 8000</span>
        {s.view}
        <button className="aw-btn" disabled={v === saved || busy} onClick={() => { setV(saved); s.clear(); }}>{t('agentProfile.revert')}</button>
        <button className="aw-btn pri" disabled={v === saved || busy} title={t('agentProfile.saveTip', { kbd: kbd('Ctrl+S') })} onClick={save}>{t('common.save')}</button>
      </div>
    </div>
  );
}

// v18 메모리 = 폴더 (목차 MEMORY.md + 주제 파일, Claude Code 방식: 엔진이 씀). 파일 줄 → 고른 파일 보기 · [고치기]는 그 파일만 · 크기 상한 없음
//   [폴더 열기] = 바탕화면 앱만 (메인 revealPath, 대화 속 이 PC 위치 링크와 같은 길)
function Memory({ id, as, memory, edit, setEdit, onSaved }) {
  const s = useSaved(), [busy, setBusy] = useState(false);
  const [pick, setPick] = useState(null), [file, setFile] = useState(null); // file = { name, text, updatedAt }
  const files = memory?.files || [], name = edit?.name || (files.some((f) => f.name === pick) ? pick : files[0]?.name) || null;
  const url = (n) => `/api/projects/${encodeURIComponent(id)}/memory/${encodeURIComponent(n)}`;
  useEffect(() => { if (!name) { setFile(null); return; } let on = true; api('GET', `${url(name)}?${q(as)}`).then((f) => on && setFile(f)).catch((e) => on && setFile({ name, text: '', err: e.message })); return () => { on = false; }; }, [name, id, as, memory]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!memory) return <div className="ap-empty">{t('common.loading')}</div>;
  const reveal = window.acoraDesktop?.revealPath, dirUrl = memory.dir ? 'file:///' + encodeURI(memory.dir.replace(/\\/g, '/')) : '';
  const shown = file?.name === name ? file : null, text = shown?.text || '';
  const save = () => { setBusy(true); api('PUT', url(edit.name), { as, text: edit.text })
    .then((f) => { setFile(f); setEdit(null); s.ok(); onSaved(); }).catch((e) => s.fail(e)).finally(() => setBusy(false)); };
  const row = (
    <div className="ap-mfiles" role="tablist" aria-label={t('agentProfile.tab.memory')}>
      {files.map((f) => <button key={f.name} role="tab" aria-selected={f.name === name} data-mem-file={f.name} className={`ap-mfile ${f.name === name ? 'on' : ''}`}
        disabled={edit != null && f.name !== edit.name} title={`${f.name} · ${when(f.updatedAt)}`} onClick={() => setPick(f.name)}>{f.name.replace(/\.md$/i, '')}</button>)}
      {reveal && dirUrl && <button className="aw-btn ap-mopen" data-mem-open title={t('agentProfile.memory.openFolder')} aria-label={t('agentProfile.memory.openFolder')} onClick={() => reveal(dirUrl)}><IconReveal size={14} /></button>}
    </div>
  );
  if (edit != null) return (
    <div className="ap-pane">
      {row}
      <textarea className="ap-ta" autoFocus value={edit.text} aria-label={edit.name} onChange={(e) => { setEdit({ ...edit, text: e.target.value }); s.clear(); }}
        onKeyDown={(e) => { if (modKey(e) && e.key === 's') { e.preventDefault(); if (edit.text !== edit.base && !busy) save(); } }} />
      <div className="ap-acts">
        {s.view}
        <button className="aw-btn" disabled={busy} onClick={() => setEdit(null)}>{t('common.cancel')}</button>
        <button className="aw-btn pri" disabled={edit.text === edit.base || busy} title={t('agentProfile.saveTip', { kbd: kbd('Ctrl+S') })} onClick={save}>{t('common.save')}</button>
      </div>
    </div>
  );
  return (
    <div className="ap-pane">
      {row}
      <div className="ap-md" data-mem-view={name || ''}>{shown?.err ? <div className="ap-err">{shown.err}</div> : text ? <Markdown remarkPlugins={MD_PLUGINS} components={{ pre: CodeBlock }}>{text}</Markdown> : <div className="ap-empty">{t('agentProfile.memory.empty')}</div>}</div>
      <div className="ap-acts">
        <span className="ap-meta" title={t('agentProfile.memory.updatedTip')}>{shown?.updatedAt ? when(shown.updatedAt) : ''}</span>
        {s.view}
        <button className="aw-btn" data-mem-edit disabled={!shown || !!shown.err} onClick={() => setEdit({ name: shown.name, base: text, text })}>{t('agentProfile.memory.edit')}</button>
      </div>
    </div>
  );
}

// 11-27 agent 기본 Mode (대화 > agent > 앱 기본값). 고르면 바로 저장 (PUT /api/agents/:id/mode, 바탕화면 앱 화면 머리). 이 Mode와 다른 대화는 접힌 목록
function ModeTab({ id, as, mode, onSaved, ai, onAi }) {
  const [err, setErr] = useState('');
  const [open, setOpen] = useState(false);
  const [convs, setConvs] = useState([]);
  const loadConvs = useCallback(() => api('GET', `/api/convs?${q(as)}`).then((d) => setConvs((d.convs || []).filter((c) => c.projectId === id && c.permMode))).catch(() => {}), [id, as]);
  useEffect(() => { loadConvs(); }, [loadConvs]);
  const pick = async (m) => { setErr(''); try { const r = await api('PUT', `/api/agents/${encodeURIComponent(id)}/mode`, { as, mode: m }); onSaved(r.mode || null); } catch (e) { setErr(t('agentProfile.mode.changeFail', { v: e.reason || e.message })); } };
  const follow = async (cid) => { try { await api('PUT', `/api/convs/${encodeURIComponent(cid)}/mode`, { as, mode: null }); loadConvs(); } catch (e) { setErr(t('agentProfile.mode.changeFail', { v: e.reason || e.message })); } };
  const opts = [[null, t('agentProfile.mode.followApp'), t('agentProfile.mode.followAppTip')], ...MODE_ITEMS];
  // 기본 엔진·모델·생각 깊이 (P4): 대화에서 고르지 않으면 이것 → 앱 기본값. 새 대화부터 이 엔진 (첫 말 뒤 대화 엔진은 고정)
  const pickAi = async (v) => { setErr(''); try { const r = await api('PUT', `/api/agents/${encodeURIComponent(id)}/ai`, { as, ...(v || { engine: null }) }); onAi(r.ai || null); } catch (e) { setErr(t('agentProfile.mode.changeFail', { v: e.reason || e.message })); } };
  return (
    <div className="ap-mode" data-ap-mode>
      <div className="ap-mode-list" role="radiogroup" aria-label={t('agentProfile.mode.listLabel')}>
        {opts.map(([k, n, d]) => (
          <button key={k || 'app'} role="radio" aria-checked={mode === k} className={`ap-mode-opt ${mode === k ? 'on' : ''}`} data-ap-mode-pick={k || 'app'} onClick={() => pick(k)}><b>{n}</b><small>{d}</small><span className="ap-rd" /></button>
        ))}
      </div>
      <div className="ap-sec" data-ap-ai title={t('agentProfile.mode.modelSectionTip')}>{t('common.model')}</div>
      <AiPick value={ai} onPick={pickAi} follow={t('agentProfile.mode.followApp')} label={t('agentProfile.mode.aiPickLabel')} />
      {err && <div className="ap-err-line" role="alert">{err}</div>}
      <button className="ap-mode-fold" aria-expanded={open} onClick={() => setOpen(!open)} disabled={!convs.length}>{open ? <IconDown size={13} /> : <IconChevron size={13} />}{t('agentProfile.mode.otherChatsPrefix')}{convs.length}</button>
      {open && convs.map((c) => (
        <div key={c.id} className="ap-mode-cv"><span className="aw-ellipsis">{c.title}</span><b>{MODE_ITEMS.find(([k]) => k === c.permMode)?.[1] || c.permMode}</b><button onClick={() => follow(c.id)}>{t('agentProfile.mode.followDefault')}</button></div>
      ))}
    </div>
  );
}

function Share({ id, as, members, onSaved }) {
  const [people, setPeople] = useState(null);
  const [busy, setBusy] = useState(false);
  const s = useSaved();
  useEffect(() => { api('GET', `/api/org?${q(as)}`).then((x) => setPeople((x.people || []).filter((p) => p.handle !== as))).catch(() => setPeople([])); }, [as]);
  const toggle = (h) => {
    const next = members.includes(h) ? members.filter((x) => x !== h) : [...members, h];
    setBusy(true);
    api('PUT', `/api/projects/${encodeURIComponent(id)}/share`, { as, members: next })
      .then((r) => { onSaved(r.shared ?? (next.length ? { members: next } : null)); s.ok(); }).catch(s.fail).finally(() => setBusy(false));
  };
  if (!people) return <div className="ap-empty">{t('common.loading')}</div>;
  return (
    <div className="ap-pane">
      <div className="ap-acts top">
        <span className="ap-meta" title={t('agentProfile.tab.shareTip')}>{members.length ? t('agentProfile.share.count', { n: members.length }) : t('agentProfile.share.onlyMe')}</span>
        {s.view}
      </div>
      <div className="ap-list">
        {people.map((p) => (
          <label key={p.handle} className="ap-row ap-person">
            <input type="checkbox" disabled={busy} checked={members.includes(p.handle)} onChange={() => toggle(p.handle)} />
            <span className="ap-av sm">{(p.name || p.handle).replace(/^@/, '')[0] || '?'}</span>
            <span className="aw-ellipsis">{p.name || p.handle}</span>
            <span className="ap-meta">{p.handle}</span>
          </label>
        ))}
        {!people.length && <div className="ap-empty">{t('agentProfile.share.noOthers')}</div>}
      </div>
    </div>
  );
}
