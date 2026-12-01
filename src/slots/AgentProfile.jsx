import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { api, when, q, onSse } from './awUtil.js';
import { MODE_ITEMS } from './Composer.jsx';
import AiPick from './AiPick.jsx';
import { modKey, kbd } from './keys.js';
import { IconX, IconPlus, IconCheck, IconDownload, IconFolder, IconDown, IconChevron } from './icons.jsx';
import './agentProfile.css';

/**
 * agent 프로필 창 (지침 · 메모리 · 자료 · 공유). 오른쪽 정보 패널에서 옮겨 온 4가지.
 *
 * props
 *   agent       ProjectPage의 d.project 모양 { id, name, role?, instructions?, shared?: { members[] }, avatarUrl? }
 *               (avatarUrl은 서버가 주지 않음 → 넘기는 쪽이 계산. 없으면 이름 첫 글자)
 *   as          내 handle (ProjectPage의 ME)
 *   initialTab  'instructions' | 'memory' | 'files' | 'share' (기본 instructions)
 *   onClose()   닫기
 *   onChanged?(agent)  지침·공유 저장 뒤 바뀐 project 객체
 *
 * API (ProjectPage.jsx와 같은 호출, server/agents/projects.mjs:151-195)
 *   GET    /api/projects/:id?as=            열 때 project·memory·files 새로 받음 (ProjectPage.jsx:16)
 *   PUT    /api/projects/:id/instructions   { as, text } 8000자까지 (ProjectPage.jsx:86)
 *   PUT    /api/projects/:id/memory         { as, text } 50KB까지 (ProjectPage.jsx:120)
 *   POST   /api/projects/:id/files          { as, name, base64 } 10MB · 50개까지 (ProjectPage.jsx:101)
 *   DELETE /api/projects/:id/files/:name?as=  (ProjectPage.jsx:105)
 *   GET    /api/projects/:id/files/:name?as=  내려받기 링크 — 서버에 아직 없음 (11-22 기준), 서버 쪽 추가 필요
 *   GET    /api/org?as=                     공유 후보 사람 (ProjectPage.jsx:185)
 *   PUT    /api/projects/:id/share          { as, members[] } (ProjectPage.jsx:188)
 *
 * 닫기 = X · Esc · 바깥 누르기. 저장 안 한 고침이 있으면 한 번 막고 한 줄 알림, 한 번 더 누르면 닫힘 (FlowEditor NodeDetail과 같은 방식)
 */

const TABS = [
  { k: 'instructions', label: '지침', tip: '이 agent가 항상 지킬 것', Ic: (p) => <Ic {...p}><path d="M5 4h11l3 3v13H5z" /><line x1="9" y1="10" x2="15" y2="10" /><line x1="9" y1="14" x2="15" y2="14" /></Ic> },
  { k: 'memory', label: '메모리', tip: '대화에서 기억한 것', Ic: (p) => <Ic {...p}><path d="M12 3l8 4-8 4-8-4z" /><path d="M4 12l8 4 8-4" /><path d="M4 17l8 4 8-4" /></Ic> },
  { k: 'files', label: '자료', tip: 'agent가 참고하는 파일', Ic: (p) => <IconFolder {...p} /> },
  { k: 'mode', label: 'Mode·모델', tip: '이 agent 대화의 기본 Mode·엔진·모델', Ic: (p) => <Ic {...p}><path d="M12 3l7 3v5c0 5-3.5 8-7 10-3.5-2-7-5-7-10V6z" /></Ic> },
  { k: 'share', label: '공유', tip: '공유한 사람은 아티팩트만 봄', Ic: (p) => <Ic {...p}><circle cx="9" cy="9" r="3" /><path d="M3 19a6 6 0 0 1 12 0" /><circle cx="17" cy="8" r="2.5" /><path d="M16 13.5a5 5 0 0 1 5 5" /></Ic> },
];
// icons.jsx와 같은 선 아이콘 틀 (그 파일은 고치지 않으려고 여기 둠)
const Ic = ({ size = 14, children }) => (
  <svg className="ic" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const IconTrash = (p) => <Ic {...p}><polyline points="4 7 20 7" /><path d="M9 7V4h6v3" /><path d="M6 7l1 13h10l1-13" /></Ic>;
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
const kb = (n) => (n < 1024 * 1024 ? `${Math.max(1, Math.ceil(n / 1024))}KB` : `${(n / 1024 / 1024).toFixed(1)}MB`);

export default function AgentProfile({ agent, as, initialTab = 'instructions', onClose, onChanged }) {
  const id = agent.id;
  const [tab, setTab] = useState(TABS.some((t) => t.k === initialTab) ? initialTab : 'instructions');
  const [proj, setProj] = useState(agent);
  const [memory, setMemory] = useState(null); // { text, updatedAt }
  const [files, setFiles] = useState(null);
  const [role, setRole] = useState('owner');
  const [loadErr, setLoadErr] = useState('');
  // 고치는 중인 글은 여기 둠 → 탭을 옮겨도 남고, 닫을 때 막을지 판단
  const [instr, setInstr] = useState(agent.instructions || '');
  const [memEdit, setMemEdit] = useState(null); // null = 보기
  const [warn, setWarn] = useState('');
  const savedInstr = proj.instructions || '';
  const dirty = instr !== savedInstr || (memEdit != null && memEdit !== (memory?.text || ''));

  const load = useCallback(() => api('GET', `/api/projects/${encodeURIComponent(id)}?${q(as)}`).then((d) => {
    setRole(d.role); setLoadErr('');
    if (d.role !== 'owner') return;
    setProj((p) => ({ ...p, ...d.project }));
    setMemory(d.memory || { text: '' }); setFiles(d.files || []);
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
    if (dirty && !warn) { setWarn('저장 안 한 고침 있음 · 한 번 더 누르면 닫힘'); return; }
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
  const cnt = { files: files ? String(files.length) : '', share: (proj.shared?.members || []).length ? String(proj.shared.members.length) : '' };

  return createPortal(
    <div className="ap-back" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div ref={box} className="ap" role="dialog" aria-modal="true" aria-label={`${name} 프로필`} tabIndex={-1}>
        <div className="ap-h">
          <span className="ap-av">{agent.avatarUrl ? <img src={agent.avatarUrl} alt="" /> : (name.trim()[0] || 'A').toUpperCase()}</span>
          <span className="ap-t"><b className="aw-ellipsis" title={name}>{name}</b>{proj.role && <span className="ap-sub aw-ellipsis" title={proj.role}>{proj.role}</span>}</span>
          <button className="ap-ib" data-ap-close title="닫기 (Esc)" aria-label="닫기" onClick={close}><IconX size={16} /></button>
        </div>
        <div className="ap-tabs" role="tablist" aria-label="프로필" onKeyDown={tabKey}>
          {TABS.map((t) => (
            <button key={t.k} role="tab" id={`ap-tab-${t.k}`} aria-controls={`ap-panel-${t.k}`} data-ap-tab={t.k} aria-selected={tab === t.k} tabIndex={tab === t.k ? 0 : -1}
              className={`ap-tab ${tab === t.k ? 'on' : ''}`} title={t.tip} onClick={() => setTab(t.k)}>
              <t.Ic size={15} />{t.label}{cnt[t.k] ? <span className="ap-cnt">{cnt[t.k]}</span> : null}
              {((t.k === 'instructions' && instr !== savedInstr) || (t.k === 'memory' && memEdit != null && memEdit !== (memory?.text || ''))) && <span className="ap-dirty" title="저장 안 함" />}
            </button>
          ))}
        </div>
        {warn && <div className="ap-warn" role="alert">{warn}</div>}
        <div className="ap-body" role="tabpanel" id={`ap-panel-${tab}`} aria-labelledby={`ap-tab-${tab}`}>
          {loadErr ? <div className="ap-err">불러오기 실패 · {loadErr}<button className="aw-btn" onClick={load}>다시</button></div>
            : role !== 'owner' ? <div className="ap-empty">주인만 볼 수 있음</div>
            : tab === 'instructions' ? <Instructions id={id} as={as} v={instr} setV={setInstr} saved={savedInstr} onSaved={(t) => changed({ instructions: t })} />
            : tab === 'memory' ? <Memory id={id} as={as} memory={memory} edit={memEdit} setEdit={setMemEdit} onSaved={setMemory} />
            : tab === 'files' ? <Files id={id} as={as} files={files} reload={load} />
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
  const t = useRef();
  useEffect(() => () => clearTimeout(t.current), []);
  const ok = () => { setSt('ok'); clearTimeout(t.current); t.current = setTimeout(() => setSt(null), 2000); };
  const fail = (e) => { clearTimeout(t.current); setSt(e?.message || String(e)); };
  const view = st === 'ok' ? <span className="ap-ok"><IconCheck size={13} />저장됨</span> : st ? <span className="ap-errt" title={st}>실패 · {st}</span> : null;
  return { ok, fail, clear: () => setSt(null), view };
}

function Instructions({ id, as, v, setV, saved, onSaved }) {
  const s = useSaved(), [busy, setBusy] = useState(false);
  const save = () => { setBusy(true); api('PUT', `/api/projects/${encodeURIComponent(id)}/instructions`, { as, text: v })
    .then((r) => { onSaved(r.instructions ?? v); s.ok(); }).catch(s.fail).finally(() => setBusy(false)); };
  return (
    <div className="ap-pane">
      <textarea className="ap-ta" maxLength={8000} value={v} aria-label="지침" placeholder="항상 지킬 것"
        onChange={(e) => { setV(e.target.value); s.clear(); }}
        onKeyDown={(e) => { if (modKey(e) && e.key === 's') { e.preventDefault(); if (v !== saved && !busy) save(); } }} />
      <div className="ap-acts">
        <span className="ap-meta" title="최대 8000자">{v.length.toLocaleString()} / 8000</span>
        {s.view}
        <button className="aw-btn" disabled={v === saved || busy} onClick={() => { setV(saved); s.clear(); }}>되돌리기</button>
        <button className="aw-btn pri" disabled={v === saved || busy} title={`저장 (${kbd('Ctrl+S')})`} onClick={save}>저장</button>
      </div>
    </div>
  );
}

function Memory({ id, as, memory, edit, setEdit, onSaved }) {
  const s = useSaved(), [busy, setBusy] = useState(false);
  if (!memory) return <div className="ap-empty">불러오는 중</div>;
  const text = memory.text || '';
  const save = () => { setBusy(true); api('PUT', `/api/projects/${encodeURIComponent(id)}/memory`, { as, text: edit })
    .then((m) => { onSaved(m && typeof m.text === 'string' ? m : { text: edit, updatedAt: new Date().toISOString() }); setEdit(null); s.ok(); })
    .catch((e) => s.fail(e.message === 'MEMORY_TOO_LARGE' ? new Error('50KB 넘음') : e)).finally(() => setBusy(false)); };
  if (edit != null) return (
    <div className="ap-pane">
      <textarea className="ap-ta" autoFocus value={edit} aria-label="메모리" onChange={(e) => { setEdit(e.target.value); s.clear(); }}
        onKeyDown={(e) => { if (modKey(e) && e.key === 's') { e.preventDefault(); if (edit !== text && !busy) save(); } }} />
      <div className="ap-acts">
        {s.view}
        <button className="aw-btn" disabled={busy} onClick={() => setEdit(null)}>취소</button>
        <button className="aw-btn pri" disabled={edit === text || busy} title={`저장 (${kbd('Ctrl+S')})`} onClick={save}>저장</button>
      </div>
    </div>
  );
  return (
    <div className="ap-pane">
      <div className="ap-md">{text ? <Markdown remarkPlugins={[remarkGfm]}>{text}</Markdown> : <div className="ap-empty">비어 있음</div>}</div>
      <div className="ap-acts">
        <span className="ap-meta" title="마지막 갱신">{memory.updatedAt ? when(memory.updatedAt) : ''}</span>
        {s.view}
        <button className="aw-btn" onClick={() => setEdit(text)}>고치기</button>
      </div>
    </div>
  );
}

function Files({ id, as, files, reload }) {
  const inp = useRef();
  const [busy, setBusy] = useState('');     // 올리는 중인 파일 이름
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState(null);     // 지우기 확인 중인 파일 이름
  const [over, setOver] = useState(false);
  const add = async (list) => {
    setErr('');
    const bad = [];
    for (const f of list) {
      if (f.size > 10 * 1024 * 1024) { bad.push(`${f.name}: 10MB 넘음`); continue; }
      setBusy(f.name);
      const base64 = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(',')[1] || ''); fr.onerror = () => r(''); fr.readAsDataURL(f); });
      await api('POST', `/api/projects/${encodeURIComponent(id)}/files`, { as, name: f.name, base64 })
        .catch((e) => bad.push(`${f.name}: ${e.message === 'TOO_MANY_FILES' ? '50개 넘음' : e.message}`));
    }
    setBusy(''); if (bad.length) setErr(bad.join(' · '));
    reload();
  };
  const del = (n) => api('DELETE', `/api/projects/${encodeURIComponent(id)}/files/${encodeURIComponent(n)}?${q(as)}`)
    .then(() => { setAsk(null); reload(); }).catch((e) => { setAsk(null); setErr(`${n}: ${e.message}`); });
  if (!files) return <div className="ap-empty">불러오는 중</div>;
  return (
    <div className={`ap-pane ap-drop ${over ? 'over' : ''}`}
      onDragOver={(e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); setOver(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); const l = [...(e.dataTransfer?.files || [])]; if (l.length) add(l); }}>
      <div className="ap-acts top">
        <span className="ap-meta" title="최대 50개 · 파일당 10MB">{files.length} / 50</span>
        {busy && <span className="ap-meta aw-ellipsis" title={busy}>올리는 중 · {busy}</span>}
        <button className="aw-btn pri" disabled={!!busy} title="파일을 끌어다 놓아도 됨" onClick={() => inp.current.click()}><IconPlus size={13} />올리기</button>
        <input ref={inp} type="file" multiple hidden onChange={(e) => { add([...e.target.files]); e.target.value = ''; }} />
      </div>
      {err && <div className="ap-errt ap-line" title={err}>{err}</div>}
      <div className="ap-list">
        {files.map((f) => ask === f.name ? (
          <div key={f.name} className="ap-row ask">
            <span className="aw-ellipsis" title={f.name}>{f.name}</span>
            <button className="aw-btn ap-danger" autoFocus onClick={() => del(f.name)}>지우기</button>
            <button className="aw-btn" onClick={() => setAsk(null)}>취소</button>
          </div>
        ) : (
          <div key={f.name} className="ap-row">
            <span className="aw-ellipsis" title={f.name}>{f.name}</span>
            <span className="ap-meta" title={f.at ? when(f.at) : ''}>{kb(f.size)}</span>
            <a className="ap-ib" href={`/api/projects/${encodeURIComponent(id)}/files/${encodeURIComponent(f.name)}?${q(as)}`} download={f.name} title="내려받기" aria-label={`${f.name} 내려받기`}><IconDownload size={14} /></a>
            <button className="ap-ib" title="지우기" aria-label={`${f.name} 지우기`} onClick={() => setAsk(f.name)}><IconTrash size={14} /></button>
          </div>
        ))}
        {!files.length && <div className="ap-empty">자료 없음</div>}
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
  const pick = async (m) => { setErr(''); try { const r = await api('PUT', `/api/agents/${encodeURIComponent(id)}/mode`, { as, mode: m }); onSaved(r.mode || null); } catch (e) { setErr(`바꾸지 못했어요 (${e.reason || e.message})`); } };
  const follow = async (cid) => { try { await api('PUT', `/api/convs/${encodeURIComponent(cid)}/mode`, { as, mode: null }); loadConvs(); } catch (e) { setErr(`바꾸지 못했어요 (${e.reason || e.message})`); } };
  const opts = [[null, '앱 기본값 따름', '설정 화면의 기본 Mode'], ...MODE_ITEMS];
  // 기본 엔진·모델·생각 깊이 (P4): 대화에서 고르지 않으면 이것 → 앱 기본값. 새 대화부터 이 엔진 (첫 말 뒤 대화 엔진은 고정)
  const pickAi = async (v) => { setErr(''); try { const r = await api('PUT', `/api/agents/${encodeURIComponent(id)}/ai`, { as, ...(v || { engine: null }) }); onAi(r.ai || null); } catch (e) { setErr(`바꾸지 못했어요 (${e.reason || e.message})`); } };
  return (
    <div className="ap-mode" data-ap-mode>
      <div className="ap-mode-list" role="radiogroup" aria-label="기본 Mode">
        {opts.map(([k, n, d]) => (
          <button key={k || 'app'} role="radio" aria-checked={mode === k} className={`ap-mode-opt ${mode === k ? 'on' : ''}`} data-ap-mode-pick={k || 'app'} onClick={() => pick(k)}><b>{n}</b><small>{d}</small><span className="ap-rd" /></button>
        ))}
      </div>
      <div className="ap-sec" data-ap-ai title="이 agent 대화에서 따로 고르지 않았을 때">모델</div>
      <AiPick value={ai} onPick={pickAi} follow="앱 기본값 따름" label="기본 엔진·모델" />
      {err && <div className="ap-err-line" role="alert">{err}</div>}
      <button className="ap-mode-fold" aria-expanded={open} onClick={() => setOpen(!open)} disabled={!convs.length}>{open ? <IconDown size={13} /> : <IconChevron size={13} />}다른 Mode를 쓰는 대화 {convs.length}</button>
      {open && convs.map((c) => (
        <div key={c.id} className="ap-mode-cv"><span className="aw-ellipsis">{c.title}</span><b>{MODE_ITEMS.find(([k]) => k === c.permMode)?.[1] || c.permMode}</b><button onClick={() => follow(c.id)}>기본 따르기</button></div>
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
  if (!people) return <div className="ap-empty">불러오는 중</div>;
  return (
    <div className="ap-pane">
      <div className="ap-acts top">
        <span className="ap-meta" title="공유한 사람은 아티팩트만 봄">{members.length ? `${members.length}명과 공유` : '나만'}</span>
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
        {!people.length && <div className="ap-empty">다른 사람 없음</div>}
      </div>
    </div>
  );
}
