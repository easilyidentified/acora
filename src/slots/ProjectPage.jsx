import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, ChartColumn, Clock, ImagePlus, MessageSquare, Play, Plus, Settings2 } from 'lucide-react';
import { cn } from 'cn';
import { api, when, q, onSse, hostOf } from './awUtil.js';
import AgentProfile from './AgentProfile.jsx';
import WorkFolder from './WorkFolder.jsx';
import { BigGrid } from './BigBox.jsx';
import { useArtView, ArtViewToggle, ArtCard } from './ChatSidePanel.jsx';
import StartComposer from './StartComposer.jsx';
import { useItemMenu, artItem, autoItem, agentItem, ItemMore, MORE_HOVER } from './ItemMenu.jsx';
import { StatusMark, tipOf } from '../status.jsx';
import { Tip } from '@/components/Tip';
import { RING, ROW, ICB, META, BOX, CAP } from './pageStyle.js';
import { Switch } from '@/components/ui/switch';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { whenText } from '../../shared/plan.mjs';
import { t } from '../../shared/i18n/index.mjs';

const avatarUrl = (a) => (a?.avatarV ? `/api/agents/${a.id}/avatar?v=${a.avatarV}` : null);
const coverUrl = (a) => (a?.coverV ? `/api/agents/${a.id}/cover?v=${a.coverV}` : null);
// 커버 색 (Notion 갤러리처럼). 키는 서버가 /^g[1-9]$/만 받음 (server/agents/registry.mjs)
const COVERS = {
  g1: 'linear-gradient(120deg,#1d3557,#457b9d)', g2: 'linear-gradient(120deg,#2b1d4e,#7b5ea7)', g3: 'linear-gradient(120deg,#0f3b3a,#2a9d8f)',
  g4: 'linear-gradient(120deg,#5a3215,#d08c45)', g5: 'linear-gradient(120deg,#4a1f2e,#c06c84)', g6: 'linear-gradient(120deg,#1f2933,#616e7c)',
  g7: '#fdebdc', g8: 'linear-gradient(120deg,#dbe7f6,#a8c5ea)', g9: 'linear-gradient(120deg,#e3efe0,#9fcf9a)',
};
const hasCover = (a) => !!(a.coverV || COVERS[a.cover]);

const COVER_BTN = cn('inline-flex h-8 items-center gap-1.5 rounded-full bg-box/90 px-3 text-[12.5px] font-medium text-ink transition-colors snap hover:bg-box', RING);

/**
 * agent 페이지 (시안 v3 AgentPage, 12-14 T7)
 * 주인: 커버 · 머리(얼굴 · 이름 · 하는 일 · 설정 톱니 = AgentProfile · ⋯) / 새 대화 = 시작 입력칸(StartComposer) / 칸 2×2: [대화 | Automation] / [아티팩트 | 작업 폴더]
 *   칸 = 머리(아이콘 · 이름 · 칸의 단추) + 목록. 테두리·바탕·구분선 없음. 바깥 스크롤 없음: 칸 격자가 남은 높이를 채우고(줄마다 1fr) 목록이 길면 칸 안에서 스크롤 (좁으면 1열)
 *   입력칸 자리 124px 미리 비움 (입력칸만 아래로 넓어지고 칸 격자는 안 움직임, 시안 AgentPage) · 머리·칸 = rise
 *   Automation 칸 = GET /api/automations?agent= · 줄: 이름 · 상태(꺼지면 없음) · 언제 · 지금 실행 · 켜기 스위치 · ⋯ · 줄 누르면 Automation 화면. 머리 + = 이 agent의 새 Automation (저장 안 된 초안 탭)
 *   작업 폴더 칸 = WorkFolder.jsx. 2×2 틀 = BigGrid (칸 머리 [크게 보기] 공용, BigBox.jsx)
 *   우클릭 + ⋯(마우스 올릴 때) (아티팩트 · Automation 줄) · 우클릭(작업 폴더 줄) = 항목 메뉴 (ItemMenu.jsx). 아티팩트 '새 창'은 메뉴 첫 줄
 * 멤버: 아티팩트 칸만
 * 아티팩트 = 이 agent의 대시보드 데이터(API 이름은 dashboards 그대로). 목록/갤러리 = 채팅 옆 패널과 같은 부품(ChatSidePanel.jsx), 고른 보기 기억
 */
export default function ProjectPage({ id, ME, flash, stOf = () => ({ s: '' }), onStart, onOpenConv, onOpenDash, onOpenAuto, onNewAuto, onGone }) {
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

  if (!d) return <div className="m-auto text-[13px] text-faint">{t('common.loadingDots')}</div>;
  const { project: p, role } = d;
  const owner = role === 'owner';
  const urlOk = !!urlForm && /^https?:\/\/\S+$/.test(urlForm.url.trim());
  const artBox = (
    <Group k="ag-box ag-dashsec" box="artifact" icon={ChartColumn} title={t('projectPage.artifacts')} empty={!d.dashboards.length && !urlForm}
      acts={<>
        <ArtViewToggle view={artView} setView={setArtView} />
        {owner && <Tip label={t('projectPage.addByUrl')}><button type="button" data-k="ib ag-act ag-adddash" className={ICB} aria-label={t('projectPage.addByUrl')} aria-expanded={!!urlForm} onClick={() => setUrlForm(urlForm ? null : { url: '', title: '' })}><Plus className="size-4" strokeWidth={1.9} /></button></Tip>}
      </>}>
      <Artifacts list={d.dashboards} view={artView} id={id} ME={ME} flash={flash} onOpen={onOpenDash} reload={load} form={owner ? urlForm : null} setForm={setUrlForm} formOk={urlOk} owner={owner} menuOf={menuOf} />
    </Group>
  );

  if (!owner)
    return (
      <div data-k="pp-center pp-member" className="flex min-h-0 flex-1 flex-col overflow-auto px-8">
        <Cover a={p} />
        <div className={cn('mx-auto flex min-h-0 w-full max-w-[1080px] flex-1 flex-col gap-6 pb-8', hasCover(p) ? 'pt-0' : 'pt-14')}>
          <div data-k="ag-head" className={cn('relative mx-auto flex w-full max-w-[760px] items-center gap-4', hasCover(p) && '-mt-7 items-end')}>
            <Avatar a={p} cover={hasCover(p)} />
            <div className="flex min-w-0 flex-1 flex-col">
              <h2 data-k="ag-name" className="m-0 truncate text-[24px] font-bold tracking-[-.02em] text-ink">{p.name}</h2>
              <Tip label={t('projectPage.owner')}><div data-k="ag-desc" className="truncate text-[14px] text-sub">{p.owner}</div></Tip>
            </div>
          </div>
          <div className="flex min-h-[320px] flex-1 flex-col">{artBox}</div>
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
  const cover = hasCover(p);
  return (
    <div data-k="pp-center" className="@container flex min-h-0 flex-1 flex-col overflow-hidden px-8">
      <Cover a={p} owner={ME} patch={patch} flash={flash} />
      <div className={cn('rise mx-auto flex min-h-0 w-full max-w-[1080px] flex-1 flex-col pb-8', cover ? 'pt-0' : 'pt-14')}>
        <div data-k="ag-head" className={cn('group/head relative mx-auto flex w-full max-w-[760px] items-center gap-4', cover && '-mt-7 items-end')}>
          {!cover && <AddCover patch={patch} flash={flash} />}
          <Avatar a={p} cover={cover} onPick={upload} />
          <div className="flex min-w-0 flex-1 flex-col">
            <Inline value={p.name} cls="ag-name" tip={t('common.rename')} ph={t('common.name')} max={20} onSave={(name) => patch({ name })} />
            <Inline value={p.role || ''} cls="ag-desc" tip={t('projectPage.desc.editTip')} ph={t('projectPage.desc.placeholder')} max={200} onSave={(role) => patch({ role })} />
          </div>
          <Tip label={t('projectPage.settingsTip')}>
            <button type="button" data-k="ib ag-prof" aria-label={t('projectPage.settings')} onClick={() => setProf(true)}
              className={cn('grid size-10 shrink-0 place-items-center rounded-xl text-sub transition-colors snap hover:bg-hover hover:text-ink', RING)}><Settings2 className="size-[19px]" strokeWidth={1.8} /></button>
          </Tip>
          <ItemMore item={agentItem(p, ME)} />
        </div>
        {/* 넓어질 자리를 미리 비워 둠: 입력칸만 늘고 아래 칸은 안 움직임 (시안 AgentPage) */}
        <div data-k="pp-new" className="relative mx-auto mt-8 h-[124px] w-full max-w-[760px] shrink-0 [--cmp-w:100vw]"><div className="absolute inset-x-0 top-0 z-10"><StartComposer ME={ME} agent={p} dkey={`start:${id}`} flash={flash} onStart={onStart} /></div></div>
        <BigGrid k="ag-grid" className="mt-2 grid min-h-0 flex-1 auto-rows-[minmax(0,1fr)] grid-cols-1 gap-x-10 gap-y-6 @min-[720px]:grid-cols-2 data-big:grid-cols-1 data-big:[&>[data-box]:not([data-big-on])]:hidden">
          <Group k="ag-box ag-convs" box="conv" icon={MessageSquare} title={t('projectPage.chats')} listK="pp-convs">
            {d.convs.map((c) => (
              <button type="button" key={c.id} data-k="pp-conv" className={ROW} data-pp-conv={c.id} onClick={() => onOpenConv(c.id)}>
                <span data-k="aw-ellipsis" className="flex-1 truncate">{c.title}</span>
                <StatusMark st={stOf(c.id)} />
                <span className={META}>{when(c.updatedAt)}</span>
              </button>
            ))}
          </Group>
          <Group k="ag-box ag-autos" box="auto" icon={Clock} title={t('term.automation')} tip={t('projectPage.automationTip')}
            acts={onNewAuto && <Tip label={t('automationTab.newTitle')}><button type="button" data-k="ib ag-act" data-auto-new className={ICB} aria-label={t('automationTab.newTitle')} onClick={() => onNewAuto(id)}><Plus className="size-4" strokeWidth={1.9} /></button></Tip>}>
            {autos.map((a) => { const it = autoItem(a, ME, onOpenAuto); return <AutoRow key={a.id} a={a} st={stOf(a.convId, a)} onOpen={() => onOpenAuto(a)} onToggle={() => toggleAuto(a)} onRun={() => runAuto(a)}
              it={it} menu={menuOf(it)} />; })}
          </Group>
          {artBox}
          <WorkFolder id={id} ME={ME} flash={flash} />
        </BigGrid>
      </div>
      {prof && <AgentProfile agent={{ ...p, avatarUrl: avatarUrl(p) }} as={ME} onClose={() => setProf(false)} onChanged={load} />}
    </div>
  );
}

// 칸 하나 (시안 Group): 머리 = 아이콘 · 이름 · 단추들, 아래 = 목록 (칸 안 스크롤). 빈 칸은 머리만 흐리게 ('없음' 글 안 씀)
// 작업 폴더 칸(WorkFolder)도 같은 머리 모양 (pageStyle.js CAP · BOX)
function Group({ k, box, icon: I, title, tip, acts, listK, empty, children }) {
  const none = empty ?? !React.Children.toArray(children).length;
  const ic = <I className="size-[15px] shrink-0" strokeWidth={1.8} />;
  return (
    <section data-k={k} className={BOX} data-box={box}>
      <h3 data-k="ag-cap" className={cn(CAP, none && 'text-faint')}>{tip ? <Tip label={tip}>{ic}</Tip> : ic}{title}<span className="flex-1" />{acts}</h3>
      <div data-k={cn('ag-list', listK)} className="-mr-2 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto pr-2">{children}</div>
    </section>
  );
}

// 늘 입력칸 (시안 AgentPage, C 3-5): 마우스 올리면·고칠 때 바탕. Enter·포커스 이동 = 저장, Esc = 되돌리기. 서버가 거절하면 이유를 빨간 한 줄로
const NAME_ERR = { INVALID_NAME: t('projectPage.err.invalidName'), INVALID_AGENT_NAME: t('projectPage.err.unusableName'), AGENT_NAME_TAKEN: t('projectPage.err.nameTaken') };
const INL = { 'ag-name': 'h-9 text-[24px] font-bold tracking-[-.02em] text-ink', 'ag-desc': 'h-7 text-[14px] text-sub' };
function Inline({ value, cls, tip, ph, max, onSave }) {
  const [v, setV] = useState(value);
  const [er, setEr] = useState('');
  const busy = useRef(false), inp = useRef(null);
  useEffect(() => { if (document.activeElement !== inp.current) { setV(value); setEr(''); } }, [value]); // 밖에서 바뀜 (설정 창 등) = 고치는 중이 아니면 따라감
  const save = async () => {
    const t_ = v.trim();
    if (busy.current || t_ === value) return;
    busy.current = true;
    try { await onSave(t_); setEr(''); } catch (e) { setEr(e.reason || NAME_ERR[e.code] || t('projectPage.saveFail', { message: e.message })); } finally { busy.current = false; }
  };
  return (
    <>
      <input ref={inp} data-k={`ag-inl ${cls}`} className={cn('-ml-1.5 w-full min-w-0 rounded-lg bg-transparent px-1.5 outline-none transition-colors snap placeholder:text-faint hover:bg-hover focus:bg-hover', INL[cls])}
        value={v} maxLength={max} placeholder={ph} aria-label={tip} onChange={(e) => { setV(e.target.value); setEr(''); }}
        onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); save(); } if (e.key === 'Escape') { setV(value); setEr(''); } }}
        onBlur={() => { if (!er) save(); }} />
      {er && <div data-k="ag-err" className="text-[12.5px] text-err">{er}</div>}
    </>
  );
}

// 커버 색 · 사진 고르기 (커버 [바꾸기])
function CoverPick({ a, setColor, upload, children }) {
  const inp = useRef();
  return (
    <Popover>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent align="end" className="w-[280px] rounded-xl p-3 shadow-pop ring-0" data-cover-pick>
        <div className="grid grid-cols-3 gap-2">
          {Object.keys(COVERS).map((k) => {
            const on = a.cover === k && !a.coverV;
            return <Tip key={k} label={t('projectPage.cover.useColor')}><button type="button" data-cover-key={k} aria-pressed={on} aria-label={t('projectPage.cover.colorLabel', { k })} onClick={() => setColor(k)}
              className={cn('h-11 rounded-lg ring-2 ring-transparent transition-shadow snap ring-inset hover:ring-off aria-pressed:ring-ink', RING)} style={{ background: COVERS[k] }} /></Tip>;
          })}
        </div>
        <button type="button" data-cover-upload onClick={() => inp.current.click()} className={cn('mt-3 flex h-9 w-full items-center gap-2 rounded-lg px-2.5 text-[13.5px] text-ink transition-colors snap hover:bg-hover', RING)}><ImagePlus className="size-4 text-sub" strokeWidth={1.8} />{t('projectPage.cover.upload')}</button>
        <input ref={inp} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={(e) => { upload(e.target.files[0]); e.target.value = ''; }} />
      </PopoverContent>
    </Popover>
  );
}

// 커버 없음: 머리에 마우스를 올리면 '배경' (색 하나를 골라 줌 → [바꾸기]에서 사진·다른 색)
function AddCover({ patch, flash }) {
  const keys = Object.keys(COVERS);
  const add = () => patch({ cover: keys[Math.floor(Math.random() * keys.length)] }).catch((e) => flash(t('projectPage.cover.changeFail', { message: e.message })));
  return (
    <Tip label={t('projectPage.cover.add')}>
      <button type="button" data-cover-add aria-label={t('projectPage.cover.add')} onClick={add}
        className={cn('absolute -top-11 right-0 flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium text-sub opacity-0 transition-opacity snap group-hover/head:opacity-100 hover:bg-hover hover:text-ink focus-visible:opacity-100', RING)}>
        <ImagePlus className="size-4" strokeWidth={1.8} />{t('projectPage.cover.short')}
      </button>
    </Tip>
  );
}

// 커버 (Notion 페이지 커버처럼, 11-24): 사진(coverV) > 색(cover) > 없음. owner = 주인 handle (멤버 화면은 안 넘김 = 보기만)
// 마우스를 올리면 [바꾸기](색 · 사진 올리기) · 사진이면 [위치](위아래로 끌기 → 저장) · [빼기]
function Cover({ a, owner, patch, flash }) {
  const [pos, setPos] = useState(null); // 위치 변경 중인 세로 % (null = 아님)
  const drag = useRef(null);
  const src = coverUrl(a), bg = !src && COVERS[a.cover];
  if (!src && !bg) return null;
  const err = (e) => flash(t('projectPage.cover.changeFail', { message: e.message }));
  const dropImg = () => (a.coverV ? api('DELETE', `/api/agents/${a.id}/cover?${q(owner)}`) : Promise.resolve());
  const setColor = (k) => dropImg().then(() => patch({ cover: k })).catch(err);
  const remove = () => dropImg().then(() => patch({ cover: '' })).catch(err);
  const upload = (f) => {
    if (!f) return;
    if (!/^image\/(png|jpeg|gif|webp)$/.test(f.type)) { flash(t('projectPage.imageTypes')); return; }
    if (f.size > 5 * 1024 * 1024) { flash(t('projectPage.imageSize')); return; }
    const fr = new FileReader();
    fr.onload = () => api('POST', `/api/agents/${a.id}/cover`, { as: owner, dataUrl: String(fr.result) }).then(() => patch({ coverY: 50 })).catch(err);
    fr.readAsDataURL(f);
  };
  const y = pos ?? a.coverY ?? 50;
  const down = (e) => { if (pos == null || e.target.closest('button')) return; e.preventDefault(); drag.current = { y0: e.clientY, p0: pos, h: e.currentTarget.clientHeight }; };
  const move = (e) => { const d = drag.current; if (d) setPos(Math.round(Math.min(100, Math.max(0, d.p0 - ((e.clientY - d.y0) / d.h) * 100)))); };
  const up = () => { drag.current = null; };
  const acts = 'absolute right-4 bottom-3 flex gap-1 transition-opacity snap';
  return (
    <div className={cn('group/cover relative -mx-8 h-36 shrink-0 overflow-hidden rounded-t-2xl', pos != null && 'cursor-ns-resize')} data-cover={src ? 'image' : a.cover}
      style={bg ? { background: bg } : undefined} onMouseDown={down} onMouseMove={move} onMouseUp={up} onMouseLeave={up}>
      {src && <img src={src} alt="" draggable={false} className="absolute inset-0 size-full object-cover select-none" style={{ objectPosition: `center ${y}%` }} />}
      {owner && (pos != null ? (
        <div className={acts}>
          <button type="button" className={COVER_BTN} data-cover-pos-save onClick={() => patch({ coverY: pos }).then(() => setPos(null)).catch(err)}>{t('common.save')}</button>
          <button type="button" className={COVER_BTN} onClick={() => setPos(null)}>{t('common.cancel')}</button>
        </div>
      ) : (
        <div className={cn(acts, 'opacity-0 group-hover/cover:opacity-100 focus-within:opacity-100 has-aria-expanded:opacity-100')}>
          <CoverPick a={a} setColor={setColor} upload={upload}><button type="button" className={COVER_BTN} data-cover-change>{t('projectPage.cover.change')}</button></CoverPick>
          {src && <Tip label={t('projectPage.cover.positionTip')}><button type="button" className={COVER_BTN} data-cover-pos onClick={() => setPos(a.coverY ?? 50)}>{t('projectPage.cover.position')}</button></Tip>}
          <button type="button" className={COVER_BTN} data-cover-remove onClick={remove}>{t('projectPage.cover.remove')}</button>
        </div>
      ))}
    </div>
  );
}

// 얼굴: 사진(gif 포함) 또는 첫 글자. onPick이 있으면 눌러서 바꾸기 (올리면 사진기 표시)
function Avatar({ a, cover, onPick }) {
  const inp = useRef();
  const src = avatarUrl(a);
  const box = cn('relative grid size-14 shrink-0 place-items-center overflow-hidden rounded-full bg-sel text-[22px] font-semibold text-ink', cover && 'ring-4 ring-box');
  const face = src ? <img src={src} alt="" className="size-full object-cover" /> : <span>{(a.name || '?').slice(0, 1).toUpperCase()}</span>;
  if (!onPick) return <div data-k="ag-av" className={box}>{face}</div>;
  return (
    <Tip label={t('projectPage.avatar.changeTip')}>
      <button type="button" data-k="ag-av" className={cn('group/av', box, RING)} aria-label={t('projectPage.avatar.changeTip')} onClick={() => inp.current.click()}>
        {face}
        <span className="absolute inset-0 grid place-items-center rounded-full bg-black/35 text-white opacity-0 transition-opacity snap group-hover/av:opacity-100"><Camera className="size-5" strokeWidth={1.8} /></span>
        <input ref={inp} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden
          onClick={(e) => e.stopPropagation()} onChange={(e) => { onPick(e.target.files[0]); e.target.value = ''; }} />
      </button>
    </Tip>
  );
}

// Automation 한 줄: 이름 · 상태(src/status.jsx, 마지막 실행 · 꺼지면 없음) · 언제 · 지금 실행 · 켜기 스위치 · ⋯. 줄 = 그 Automation 화면 열기
function AutoRow({ a, st, onOpen, onToggle, onRun, it, menu }) {
  const stop = (e) => e.stopPropagation();
  if (!a.enabled) st = { s: '' };
  const row = (
    <div className={cn(ROW, 'group group/ar pr-1.5')} data-auto={a.id} role="button" tabIndex={0} {...menu}
      onClick={onOpen} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onOpen(); }}>
      <span data-k="aw-ellipsis" className={cn('flex-1 truncate', !a.enabled && 'text-sub')}>{a.title}</span>
      <StatusMark st={st} tip={st?.s && a.runs?.[0]?.at ? `${tipOf(st)} · ${when(a.runs[0].at)}` : undefined} />
      <Tip label={t('projectPage.auto.when')}><span data-auto-when className={META}>{whenText(a.when)}</span></Tip>
      <Tip label={t('common.runNow')}><button type="button" data-k="ib" className={cn(ICB, 'size-6 opacity-0 group-hover/ar:opacity-100 focus-visible:opacity-100')} aria-label={t('common.runNow')} data-auto-run onClick={(e) => { stop(e); onRun(); }}><Play className="size-3.5" strokeWidth={1.9} /></button></Tip>
      <span className="flex" onClick={stop}><Switch checked={!!a.enabled} onCheckedChange={onToggle} data-auto-sw aria-label={a.enabled ? t('common.on') : t('common.off')} /></span>
      <span className="contents" onClick={stop}><ItemMore item={it} className={MORE_HOVER} /></span>
    </div>
  );
  return a.nextAt ? <Tip label={t('projectPage.auto.nextRun', { when: when(a.nextAt) })}>{row}</Tip> : row;
}

// 아티팩트 목록: 줄 = 이름 · url 호스트(v8 X8) · 시각 · ⋯(마우스 올릴 때, 첫 줄 = 새 창) = 열기(탭). 위에 '주소로 추가' 입력(머리의 +). 갤러리 = 패널과 같은 카드
// 줄·카드 하나 = 요소 하나 (data-dash = 아티팩트 id)
const ART_VIEW_KEY = 'acora.agentPage.artView';
const FIELD = 'h-9 rounded-lg bg-tint px-3 text-[13.5px] text-ink outline-none placeholder:text-faint focus-visible:ring-2 focus-visible:ring-ring';
function Artifacts({ list, view, id, ME, flash, onOpen, reload, form, setForm, formOk, owner, menuOf }) {
  const add = (e) => {
    e.preventDefault();
    api('POST', `/api/projects/${id}/dashboards`, { as: ME, kind: 'url', title: form.title.trim() || form.url, url: form.url.trim() })
      .then((x) => { setForm(null); reload(); x.dashboard && onOpen({ ...x.dashboard, projectId: id }); })
      .catch((err) => flash(err.code === 'INVALID_URL' ? t('projectPage.urlInvalid') : t('projectPage.addFail', { message: err.message })));
  };
  const openRow = (b) => onOpen({ ...b, projectId: id });
  const itOf = (b) => artItem({ ...b, projectId: id }, ME, onOpen, owner);
  const menu = (b) => menuOf(itOf(b));
  return (
    <>
      {form && (
        <form data-k="pp-form" className="flex flex-col gap-1.5 px-1 pt-1 pb-2" onSubmit={add}>
          <input autoFocus className={FIELD} value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://…" />
          <input className={FIELD} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder={t('projectPage.urlNamePlaceholder')} />
          <div className="flex justify-end gap-1">
            <button type="button" className={cn('h-8 rounded-full px-3 text-[13px] font-medium text-sub transition-colors snap hover:bg-hover hover:text-ink', RING)} onClick={() => setForm(null)}>{t('common.cancel')}</button>
            <button data-k="aw-btn pri" className={cn('h-8 rounded-full bg-primary px-3.5 text-[13px] font-semibold text-primary-foreground disabled:opacity-40', RING)} disabled={!formOk}>{t('common.add')}</button>
          </div>
        </form>
      )}
      {view === 'gallery' ? (
        <div data-k="csp-grid" className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-2 pb-1.5">{list.map((b) => <ArtCard key={b.id} item={{ key: b.id, title: b.title, kind: b.kind, dash: b, at: b.updatedAt }} ME={ME} data-dash={b.id} onClick={() => openRow(b)} {...menu(b)} />)}</div>
      ) : list.map((b) => (
        <div key={b.id} data-k="pp-dashrow" className={cn(ROW, 'group pr-1.5')} data-dash={b.id} role="button" tabIndex={0} onClick={() => openRow(b)} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) openRow(b); }} {...menu(b)}>
          <span data-k="pp-dashrow-t" className="flex-1 truncate">{b.title}</span>
          {b.kind === 'url' && <span className={META} data-dash-host>{hostOf(b.url)}</span>}
          <Tip label={t('projectPage.lastUpdated')}><span className={META}>{when(b.updatedAt)}</span></Tip>
          <span className="contents" onClick={(e) => e.stopPropagation()}><ItemMore item={itOf(b)} className={MORE_HOVER} /></span>
        </div>
      ))}
    </>
  );
}
