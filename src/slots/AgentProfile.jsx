import React, { useCallback, useEffect, useState } from 'react';
import Markdown from 'react-markdown';
import { ChevronRight, FileText, FolderOpen, GripVertical, Pencil, RotateCcw, X } from 'lucide-react';
import { cn } from 'cn';
import { MD_PLUGINS, CodeBlock } from '../md.jsx';
import { api, when, q, onSse } from './awUtil.js';
import { MODE_ITEMS, RunMenu, useAppMode } from './Composer.jsx';
import { useEngines, engineLabel, engineErr, modelGroups, modelName } from './engines.js';
import { modKey, kbd } from './keys.js';
import { RING, ROW, META } from './pageStyle.js';
import { Tip } from '@/components/Tip';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { t } from '../../shared/i18n/index.mjs';

/**
 * agent 설정 창 (시안 v3 AgentPage Profile, 12-14 T7 · S4 C10): 560 × min(560, 80vh) · 탭 3개 = 기본 설정(지침 · 모델) · 메모리 · 공유
 *   모델 = 엔진마다 한 줄 (끌기 · Alt+↑/↓ 순서, 맨 위 = 기본) · 줄 끝 실행 설정 메뉴(입력칸과 같은 RunMenu: 모델 · 생각 깊이 · Mode). Mode는 agent에 하나
 *
 * props
 *   agent       ProjectPage의 d.project 모양 { id, name, role?, instructions?, shared?: { members[] }, avatarUrl? }
 *   as          내 handle (ProjectPage의 ME)
 *   initialTab  'base' | 'memory' | 'share' (기본 base)
 *   onClose()   닫기
 *   onChanged?(agent)  지침·공유 저장 뒤 바뀐 project 객체
 *
 * API (server/agents/projects.mjs)
 *   GET    /api/projects/:id?as=            열 때 project·memory 새로 받음
 *   PUT    /api/projects/:id/instructions   { as, text } 8000자까지
 *   GET    /api/projects/:id/memory/<파일>?as=   메모리 파일 하나 { name, text, updatedAt } (목록 = 상세의 memory = { dir, files[] })
 *   PUT    /api/projects/:id/memory/<파일>  { as, text } 크기 상한 없음 (Claude Code 방식, 엔진이 쓰는 폴더)
 *   PUT    /api/agents/:id/mode · /ai {order} 기본 Mode · 엔진 순서(줄마다 모델·생각 깊이, null = 앱 기본값 따름)
 *   GET    /api/org?as=                     공유 후보 사람 · PUT /api/projects/:id/share { as, members[] }
 *
 * 글 칸 = 보기가 기본, [수정] → 고치고 [저장]/[취소] (시안 EditText). 고치는 중 닫기(X · Esc · 바깥)는 한 번 막고 한 줄 알림, 한 번 더 = 닫힘
 * 선택자: [data-k~=ap] [data-ap-tab=base|memory|share] [data-ap-close] [data-ap-edit=instructions] [data-k~=ap-ta] [data-k~=ap-acts] [data-k~=ap-warn] [data-k~=ap-err-line]
 *         [data-mem-file] [data-mem-view] [data-mem-edit] [data-mem-open] [data-ap-ai] [data-ap-engine=id] [data-ap-grip] [data-ap-default] [data-ap-ai-reset] [data-ap-share=handle]
 */
const TABS = [['base', t('agentProfile.tab.base')], ['memory', t('agentProfile.tab.memory')], ['share', t('agentProfile.tab.share')]];
const PILL = cn('h-8 rounded-full px-3.5 text-[13px] font-medium transition-colors snap disabled:opacity-40', RING);
const EMPTY = 'm-0 px-3 py-2 text-[14px] text-faint';

export default function AgentProfile({ agent, as, initialTab = 'base', onClose, onChanged }) {
  const id = agent.id;
  const [tab, setTab] = useState(TABS.some(([k]) => k === initialTab) ? initialTab : 'base');
  const [proj, setProj] = useState(agent);
  const [memory, setMemory] = useState(null); // { dir, files:[{name, size, updatedAt}] } = 메모리 폴더 목록
  const [role, setRole] = useState('owner');
  const [loadErr, setLoadErr] = useState('');
  // 고치는 중인 글은 여기 둠 → 탭을 옮겨도 남고, 닫을 때 막을지 판단
  const [instr, setInstr] = useState(null); // null = 보기 · 글 = 지침 고치는 중
  const [memEdit, setMemEdit] = useState(null); // null = 보기 · { name, base, text } = 그 파일 고치는 중
  const [warn, setWarn] = useState('');
  const savedInstr = proj.instructions || '';
  const instrDirty = instr != null && instr !== savedInstr;
  const memDirty = memEdit != null && memEdit.text !== memEdit.base;
  const dirty = instrDirty || memDirty;

  const load = useCallback(() => api('GET', `/api/projects/${encodeURIComponent(id)}?${q(as)}`).then((d) => {
    setRole(d.role); setLoadErr('');
    if (d.role !== 'owner') return;
    setProj((p) => ({ ...p, ...d.project }));
    setMemory(d.memory || { dir: '', files: [] });
  }).catch((e) => setLoadErr(e.message)), [id, as]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => onSse((m) => { if (m.type === 'DOMAIN_MUTATED' && m.mutation === 'AGENTS_UPDATED' && (!m.entity || m.entity.id === id)) load(); }), [id, load]);
  useEffect(() => { setWarn(''); }, [instr, memEdit]); // 고치거나 저장하면 닫기 경고 지움

  const changed = (patch) => { const next = { ...proj, ...patch }; setProj(next); onChanged?.(next); };
  // 닫기 (X · Esc · 바깥): 고친 것이 있으면 한 번 막음
  const close = () => {
    if (dirty && !warn) { setWarn(t('agentProfile.unsavedWarn')); return; }
    onClose();
  };
  const name = proj.name || '';
  return (
    <Dialog open onOpenChange={(o) => { if (!o) close(); }}>
      <DialogContent data-k="ap" aria-label={t('agentProfile.dialogLabel', { name })} showCloseButton={false} onEscapeKeyDown={(e) => { if (e.target.closest?.('textarea')) e.preventDefault(); /* 글 칸의 Esc = 고치기 취소 (EditText) */ }}
        className="flex h-[min(560px,80vh)] w-[min(560px,92vw)] max-w-none flex-col gap-0 rounded-3xl bg-box p-0 shadow-pop ring-0 sm:max-w-none">
        <div className="flex h-16 shrink-0 items-center gap-3 pr-3 pl-6">
          <span className="grid size-7 shrink-0 place-items-center overflow-hidden rounded-full bg-sel text-[13px] font-semibold text-ink">{agent.avatarUrl ? <img src={agent.avatarUrl} alt="" className="size-full object-cover" /> : (name.trim()[0] || 'A').toUpperCase()}</span>
          <DialogTitle className="m-0 flex-1 truncate text-[16px] font-semibold text-ink">{name}</DialogTitle>
          <DialogDescription className="sr-only">{t('projectPage.settingsTip')}</DialogDescription>
          <Tip label={t('common.closeEsc')}><button type="button" data-k="ib" data-ap-close aria-label={t('common.close')} onClick={close} className={cn('grid size-9 place-items-center rounded-lg text-sub transition-colors snap hover:bg-hover hover:text-ink', RING)}><X className="size-[18px]" strokeWidth={1.8} /></button></Tip>
        </div>
        <div role="tablist" aria-label={t('agentProfile.tabsLabel')} className="mx-6 flex shrink-0 gap-0.5 self-start rounded-full bg-hover p-[3px]">
          {TABS.map(([k, label]) => (
            <button key={k} type="button" role="tab" data-ap-tab={k} aria-selected={tab === k} onClick={() => setTab(k)}
              className={cn('relative h-8 rounded-full px-3.5 text-[13px] font-medium text-sub transition-colors snap hover:text-ink aria-selected:bg-box aria-selected:text-ink aria-selected:shadow-soft', RING)}>
              {label}{((k === 'base' && instrDirty) || (k === 'memory' && memDirty)) && <Tip label={t('agentProfile.unsavedDot')}><span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-warn-fill" /></Tip>}
            </button>
          ))}
        </div>
        {warn && <div data-k="ap-warn" className="mx-6 mt-3 text-[13px] text-warn" role="alert">{warn}</div>}
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pt-5 pb-6" role="tabpanel">
          {loadErr ? <p data-k="ap-err" className="m-0 flex items-center gap-2 text-[13.5px] text-err">{t('agentProfile.loadFailPrefix')}{loadErr}<button type="button" className={cn(PILL, 'text-sub hover:bg-hover hover:text-ink')} onClick={load}>{t('agentProfile.retry')}</button></p>
            : role !== 'owner' ? <p className={EMPTY}>{t('agentProfile.ownerOnly')}</p>
            : tab === 'base' ? <Base id={id} as={as} proj={proj} changed={changed} instr={instr} setInstr={setInstr} saved={savedInstr} />
            : tab === 'memory' ? <Memory id={id} as={as} memory={memory} edit={memEdit} setEdit={setMemEdit} onSaved={load} />
            : <Share id={id} as={as} members={proj.shared?.members || []} onSaved={(shared) => changed({ shared })} />}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// act = 머리 오른쪽 단추 (모델 칸: 앱 기본값 따르기)
const Sec = ({ title, tip, act, children, ...rest }) => (
  <section className="flex flex-col gap-2" {...rest}>
    <h3 className="m-0 flex h-7 items-center px-1 text-[13px] font-semibold text-sub"><span className="flex-1">{tip ? <Tip label={tip}><span>{title}</span></Tip> : title}</span>{act}</h3>
    {children}
  </section>
);

// 글 칸 (시안 EditText): 보기 = 연한 상자 + [수정] · 고치기 = 같은 상자·같은 자리에 [취소][저장]. Ctrl+Enter · Ctrl+S = 저장 · Esc = 취소 (고친 것이 있으면 한 번 막음)
// draft = null(보기) | 글 · view = 보기 모양 (없으면 글 그대로)
function EditText({ label, value, draft, setDraft, onSave, placeholder, max, view, editAttr }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [hold, setHold] = useState(false); // Esc 한 번 막음
  const editing = draft != null;
  const dirty = editing && draft !== value;
  const save = () => { if (!dirty || busy) return; setBusy(true); setErr(''); Promise.resolve(onSave(draft)).then(() => setDraft(null)).catch((e) => setErr(t('agentProfile.failed', { st: e.reason || e.message }))).finally(() => setBusy(false)); };
  const cancel = () => { setDraft(null); setErr(''); setHold(false); };
  return (
    <div className={cn('relative rounded-2xl transition-[background-color,box-shadow] snap', editing ? 'bg-box shadow-input' : 'bg-tint')}>
      {editing
        ? <textarea data-k="ap-ta" autoFocus value={draft} maxLength={max} placeholder={placeholder} aria-label={label} onChange={(e) => { setDraft(e.target.value); setHold(false); }}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && !e.nativeEvent.isComposing) { e.preventDefault(); e.stopPropagation(); if (dirty && !hold) setHold(true); else cancel(); }
              if ((e.key === 'Enter' || e.key === 's') && modKey(e)) { e.preventDefault(); save(); }
            }}
            className="block min-h-28 w-full resize-none bg-transparent py-3.5 pr-36 pl-4 text-[14px] leading-[1.6] text-ink outline-none [field-sizing:content] placeholder:text-faint" />
        : view || <p className={cn('m-0 min-h-12 py-3.5 pr-14 pl-4 text-[14px] leading-[1.6] whitespace-pre-wrap', value ? 'text-ink' : 'text-faint')}>{value || placeholder}</p>}
      <div data-k="ap-acts" className="absolute top-2 right-2 flex gap-1">
        {editing && <button type="button" onClick={cancel} disabled={busy} className={cn(PILL, 'px-3 text-sub hover:bg-hover hover:text-ink')}>{t('common.cancel')}</button>}
        {editing
          ? <Tip label={t('agentProfile.saveTip', { kbd: kbd('Ctrl+Enter') })}><button type="button" data-k="aw-btn pri" onClick={save} disabled={!dirty || busy} className={cn(PILL, 'bg-primary font-semibold text-primary-foreground')}>{t('common.save')}</button></Tip>
          : <Tip label={t('agentProfile.edit')}><button type="button" data-k="ib" {...editAttr} aria-label={`${label} ${t('agentProfile.edit')}`} onClick={() => setDraft(value)} className={cn('grid size-8 place-items-center rounded-lg text-sub transition-colors snap hover:bg-hover hover:text-ink', RING)}><Pencil className="size-4" strokeWidth={1.8} /></button></Tip>}
      </div>
      {(err || hold) && <p data-k="ap-err-line" role="alert" className={cn('m-0 px-4 pb-3 text-[12.5px]', err ? 'text-err' : 'text-warn')}>{err || t('agentProfile.unsavedWarn')}</p>}
    </div>
  );
}

// 기본 설정 = 지침 · 모델 (S4 C10 시안 ModelOrder). 모델·Mode는 고르면 바로 저장. 다른 Mode를 쓰는 대화 = 기본 따르기로 되돌리기 (실제만)
function Base({ id, as, proj, changed, instr, setInstr, saved }) {
  const [err, setErr] = useState('');
  const [open, setOpen] = useState(false);
  const [convs, setConvs] = useState([]);
  const loadConvs = useCallback(() => api('GET', `/api/convs?${q(as)}`).then((d) => setConvs((d.convs || []).filter((c) => c.projectId === id && c.permMode))).catch(() => {}), [id, as]);
  useEffect(() => { loadConvs(); }, [loadConvs]);
  const fail = (e) => setErr(t('agentProfile.mode.changeFail', { v: e.reason || e.message }));
  const saveInstr = (text) => api('PUT', `/api/projects/${encodeURIComponent(id)}/instructions`, { as, text }).then((r) => changed({ instructions: r.instructions ?? text }));
  const pickMode = async (m) => { setErr(''); try { const r = await api('PUT', `/api/agents/${encodeURIComponent(id)}/mode`, { as, mode: m }); changed({ permMode: r.mode || null }); } catch (e) { fail(e); } };
  const follow = async (cid) => { try { await api('PUT', `/api/convs/${encodeURIComponent(cid)}/mode`, { as, mode: null }); loadConvs(); } catch (e) { fail(e); } };
  // 엔진 순서 저장 (null = 앱 기본값 따름). 새 대화부터 맨 위 엔진 (첫 말 뒤 대화 엔진은 고정)
  const putOrder = async (order) => { setErr(''); try { const r = await api('PUT', `/api/agents/${encodeURIComponent(id)}/ai`, { as, order }); changed({ ai: r.ai || null }); } catch (e) { fail(e); } };
  return (
    <div className="flex flex-col gap-7">
      <Sec title={t('agentProfile.tab.instructions')} tip={t('agentProfile.tab.instructionsTip')}>
        <EditText label={t('agentProfile.tab.instructions')} editAttr={{ 'data-ap-edit': 'instructions' }} value={saved} draft={instr} setDraft={setInstr} onSave={saveInstr} max={8000} placeholder={t('agentProfile.instructions.placeholder')} />
      </Sec>
      <Sec title={t('common.model')} tip={t('agentProfile.mode.modelSectionTip')} data-ap-ai
        act={proj.ai && <Tip label={t('agentProfile.mode.followApp')}><button type="button" data-k="ib" data-ap-ai-reset aria-label={t('agentProfile.mode.followApp')} onClick={() => putOrder(null)} className={cn('grid size-7 place-items-center rounded-lg text-sub transition-colors snap hover:bg-hover hover:text-ink', RING)}><RotateCcw className="size-3.5" strokeWidth={1.8} /></button></Tip>}>
        <ModelOrder ai={proj.ai} mode={proj.permMode || null} onOrder={putOrder} onMode={pickMode} />
        {convs.length > 0 && <>
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={cn(ROW, 'h-9 gap-1.5 text-[13px] text-sub hover:text-ink')}><ChevronRight className={cn('size-3.5 transition-transform snap', open && 'rotate-90')} />{t('agentProfile.mode.otherChatsPrefix')}{convs.length}</button>
          {open && convs.map((c) => (
            <div key={c.id} className="flex h-9 items-center gap-3 px-3 text-[13.5px]"><span className="flex-1 truncate text-ink">{c.title}</span><span className="shrink-0 text-sub">{MODE_ITEMS.find(([k]) => k === c.permMode)?.[1] || c.permMode}</span>
              <button type="button" onClick={() => follow(c.id)} className={cn(PILL, 'h-7 px-3 text-sub hover:bg-hover hover:text-ink')}>{t('agentProfile.mode.followDefault')}</button></div>
          ))}
        </>}
      </Sec>
      {err && <p data-k="ap-err-line" className="m-0 text-[12.5px] text-err" role="alert">{err}</p>}
    </div>
  );
}

// 모델 = 엔진마다 한 줄 (시안 ModelOrder, 노션 행처럼): 끌기 또는 손잡이에서 Alt+↑/↓ = 순서 (맨 위 = 기본 '기본' 표시) · 줄 끝 = 실행 설정 메뉴 (모델 · 생각 깊이 · Mode)
//   ai = agent.ai (엔진 순서 목록 · 옛 한 줄 · null = 앱 엔진 순서를 그대로 보여 줌, 고르면 그때부터 agent 목록으로 저장). 엔진 줄 = 설치된 엔진
//   줄의 모델·깊이가 비면 앱 기본값(설정 'AI 엔진' 그 엔진 줄) → 엔진 기본. Mode = agent에 하나 (어느 줄에서 바꿔도 같음)
const rowsOf = (ai) => (Array.isArray(ai) ? ai : ai ? [ai] : []);
function ModelOrder({ ai, mode, onOrder, onMode }) {
  const E = useEngines(), appMode = useAppMode();
  const [drag, setDrag] = useState(null); // { ids, i } = 끄는 중인 순서
  const own = rowsOf(ai), app = E.ai?.aiOrder || [];
  const ok = (eid) => (E.engines || []).some((e) => e.id === eid && e.installed); // 설치된 엔진만 줄 (저장은 서버가 나머지 엔진을 뒤에 붙임, fullOrder)
  const ids0 = [...new Set([...own, ...app, ...(E.engines || []).map((e) => ({ engine: e.id }))].map((x) => x.engine))].filter(ok);
  const ids = drag?.ids || ids0;
  const rowOf = (eid) => own.find((x) => x.engine === eid) || { engine: eid };
  const save = (list, eid, patch) => onOrder(list.map((x) => (x === eid ? Object.fromEntries(Object.entries({ ...rowOf(x), ...patch }).filter(([, v]) => v)) : rowOf(x))));
  const move = (from, to) => { const n = [...ids]; n.splice(to, 0, n.splice(from, 1)[0]); return n; };
  const end = () => { if (drag && drag.ids.join() !== ids0.join()) save(drag.ids); setDrag(null); };
  return (
    <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
      {ids.map((eid, i) => {
        const label = engineLabel(E.engines, eid);
        return (
          <li key={eid} data-ap-engine={eid} draggable onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; setDrag({ ids: ids0, i }); }} onDragOver={(e) => { e.preventDefault(); if (drag && drag.i !== i) setDrag({ ids: move(drag.i, i), i }); }} onDragEnd={end} onDrop={(e) => e.preventDefault()}
            className={cn('group/mr flex h-12 items-center gap-2 rounded-xl pr-1.5 pl-1 transition-colors snap hover:bg-hover', drag?.i === i && 'bg-hover opacity-70')}>
            <Tip label={t('agentProfile.model.dragTip')}>
              <button type="button" data-ap-grip aria-label={t('agentProfile.model.orderLabel', { v: label })}
                onKeyDown={(e) => { if (!e.altKey) return; const to = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : -1; if (to < 0 || to >= ids.length) return; e.preventDefault(); save(move(i, to)); }}
                className={cn('grid size-7 cursor-grab place-items-center rounded-md text-faint transition-colors snap group-hover/mr:text-sub', RING)}><GripVertical className="size-4" /></button>
            </Tip>
            <span className="min-w-16 text-[14px] font-medium text-ink">{label}</span>
            {i === 0 && <span data-ap-default className="rounded-full bg-chip px-2 py-px text-[11.5px] font-medium text-sub">{t('agentProfile.model.default')}</span>}
            <span className="flex-1" />
            <EngineRun E={E} eid={eid} row={rowOf(eid)} appRow={app.find((x) => x.engine === eid)} mode={mode} appMode={appMode} onRow={(patch) => save(ids, eid, patch)} onMode={onMode} />
          </li>
        );
      })}
    </ul>
  );
}

// 엔진 줄 끝 실행 설정 메뉴 (입력칸과 같은 RunMenu): 이 엔진의 모델만 · 생각 깊이 · Mode(기본 따르기 = 앱 Mode)
function EngineRun({ E, eid, row, appRow, mode, appMode, onRow, onMode }) {
  const [open, setOpen] = useState(false), [modeOpen, setModeOpen] = useState(false);
  const groups = modelGroups(E, eid).filter((g) => g.id === eid);
  const models = groups[0]?.models || [];
  const model = row.model || appRow?.model || 'default', effort = row.effort || appRow?.effort || '';
  const cur = models.find((m) => m.id === model);
  return (
    <RunMenu open={open} setOpen={setOpen} modeOpen={modeOpen} setModeOpen={setModeOpen} tip={t('agentProfile.model.runTip')} side="bottom" className="h-9 px-3 text-[13.5px] text-ink"
      name={cur ? modelName(cur) : model} groups={groups} cur={{ engine: eid, model, effort }} efforts={cur?.efforts || []} err={engineErr(E, eid)}
      onModel={(_e, m) => onRow({ model: m === 'default' ? '' : m, effort: '' })} onEffort={(x) => onRow({ effort: x })}
      mode={{ cur: mode || appMode, base: appMode, override: !!mode, pick: (v) => { setOpen(false); onMode(v); }, foot: t('agentProfile.mode.followAppTip') }} />
  );
}

// 메모리 = 폴더 (목차 MEMORY.md + 주제 파일, Claude Code 방식: 엔진이 씀). 파일 줄 → 누르면 펼쳐 보기(md) · [수정]은 그 파일만 · 크기 상한 없음
//   폴더 열기 = 바탕화면 앱만 (메인 revealPath, 대화 속 이 PC 위치 링크와 같은 길)
function Memory({ id, as, memory, edit, setEdit, onSaved }) {
  const [open, setOpen] = useState(undefined), [file, setFile] = useState(null); // open: undefined = 첫 파일(목차) 펼침 · null = 다 접음 · file = { name, text, updatedAt }
  const url = (n) => `/api/projects/${encodeURIComponent(id)}/memory/${encodeURIComponent(n)}`;
  const cur = edit?.name || (open === undefined ? memory?.files?.[0]?.name : open);
  useEffect(() => { if (!cur) { setFile(null); return undefined; } let on = true; api('GET', `${url(cur)}?${q(as)}`).then((f) => on && setFile(f)).catch((e) => on && setFile({ name: cur, text: '', err: e.message })); return () => { on = false; }; }, [cur, id, as, memory]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!memory) return <p className={EMPTY}>{t('common.loading')}</p>;
  const files = memory.files || [];
  const reveal = window.acoraDesktop?.revealPath, dirUrl = memory.dir ? 'file:///' + encodeURI(memory.dir.replace(/\\/g, '/')) : '';
  const save = (text) => api('PUT', url(edit.name), { as, text }).then((f) => { setFile(f); onSaved(); });
  return (
    <div className="flex flex-col gap-0.5">
      {!files.length && <Tip label={t('agentProfile.tab.memoryTip')}><p className={EMPTY}>{t('agentProfile.memory.empty')}</p></Tip>}
      {files.map((f) => {
        const on = f.name === cur, shown = on && file?.name === f.name ? file : null, text = shown?.text || '';
        return (
          <div key={f.name} className="flex flex-col">
            <button type="button" aria-expanded={on} data-mem-file={f.name} disabled={edit != null && !on} onClick={() => setOpen(on ? null : f.name)} className={cn(ROW, 'disabled:opacity-40')}>
              <FileText className="size-4 shrink-0 text-sub" strokeWidth={1.8} /><span className="flex-1 truncate">{f.name}</span><span className={META}>{when(f.updatedAt)}</span>
            </button>
            {on && shown && (
              <div className="pt-1 pb-3" data-mem-view={f.name}>
                {shown.err ? <p data-k="ap-err" className="m-0 px-3 text-[13px] text-err">{shown.err}</p>
                  : <EditText label={f.name} editAttr={{ 'data-mem-edit': f.name }} value={text} draft={edit?.name === f.name ? edit.text : null} setDraft={(v) => setEdit(v == null ? null : { name: f.name, base: edit?.base ?? text, text: v })} onSave={save}
                      placeholder={t('agentProfile.memory.empty')}
                      view={text ? <div className="md-text max-h-[320px] overflow-y-auto py-3.5 pr-14 pl-4 text-[14px] leading-[1.6] text-ink"><Markdown remarkPlugins={MD_PLUGINS} components={{ pre: CodeBlock }}>{text}</Markdown></div> : null} />}
              </div>
            )}
          </div>
        );
      })}
      {reveal && dirUrl && (
        <button type="button" data-mem-open onClick={() => reveal(dirUrl)} className={cn(ROW, 'mt-2 text-sub hover:text-ink')}><FolderOpen className="size-4 shrink-0" strokeWidth={1.8} />{t('agentProfile.memory.openFolder')}</button>
      )}
    </div>
  );
}

// 공유 = 같은 PC의 사람 목록 (org). 고르면 바로 저장. 공유한 사람은 아티팩트만 봄
function Share({ id, as, members, onSaved }) {
  const [people, setPeople] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { api('GET', `/api/org?${q(as)}`).then((x) => setPeople((x.people || []).filter((p) => p.handle !== as))).catch(() => setPeople([])); }, [as]);
  const toggle = (h) => {
    const next = members.includes(h) ? members.filter((x) => x !== h) : [...members, h];
    setBusy(true); setErr('');
    api('PUT', `/api/projects/${encodeURIComponent(id)}/share`, { as, members: next })
      .then((r) => onSaved(r.shared ?? (next.length ? { members: next } : null))).catch((e) => setErr(t('agentProfile.failed', { st: e.message }))).finally(() => setBusy(false));
  };
  if (!people) return <p className={EMPTY}>{t('common.loading')}</p>;
  const face = (n) => <span className="grid size-6 shrink-0 place-items-center rounded-full bg-sel text-[12px] font-semibold text-ink">{n.replace(/^@/, '')[0] || '?'}</span>;
  return (
    <div className="flex flex-col gap-0.5">
      {people.map((p) => (
        <label key={p.handle} className={cn(ROW, 'cursor-pointer')} data-ap-share={p.handle}>
          {face(p.name || p.handle)}<span className="flex-1 truncate">{p.name || p.handle}</span><span className={META}>{p.handle}</span>
          <Tip label={t('agentProfile.tab.shareTip')}><Checkbox disabled={busy} checked={members.includes(p.handle)} onCheckedChange={() => toggle(p.handle)} aria-label={p.name || p.handle} /></Tip>
        </label>
      ))}
      {!people.length && <p className={EMPTY}>{t('agentProfile.share.noOthers')}</p>}
      {err && <p data-k="ap-err-line" className="m-0 px-3 text-[12.5px] text-err" role="alert">{err}</p>}
    </div>
  );
}
