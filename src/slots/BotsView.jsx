import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useExit } from '../motion.js';
import { api } from './awUtil.js';
import { modKey, kbd } from './keys.js';
import { ConvPane } from './AgentWorkspace.jsx';
import { NavRow } from '../app/NavRow.jsx';
import { IconPlus, IconX, IconFlow, IconChart, IconSearch } from './icons.jsx';
import { ACCENTS, accentId } from '../themePrefs.js';
import { Switch } from '@/components/ui/switch';
import { cn } from 'cn';
import { Tip } from '@/components/Tip';
import { ROW, ICB, BTN, BTN_PRI, TOAST } from './pageStyle.js';
import { t } from '../../shared/i18n/index.mjs';

/**
 * Bots 화면 (11-25, 그록봇 화면 구조를 Acora 방식으로): 왼쪽 봇 목록 · 가운데 한 줄 대화 · 오른쪽 봇 상세 (이름을 누르면)
 * - 봇 = Acora agent. 봇마다 가장 최근 대화 하나를 이어 씀 (없으면 처음 열 때 만듦)
 * - 목록 줄 = 얼굴(모양·색·눈) + 이름 + 시각 + 최근 대화 한 줄 · 일하는 중(얼굴 테두리 움직임) · 확인 필요(승인 대기) · 안 읽음 점
 * - 새 봇: 이름 · 모양 · 색 → 만들면 바로 그 봇과 대화. 하는 일·지침은 첫 말로 정함 (그록봇과 같음)
 * - 상세: 이름·역할 · 루틴(= Workflow, 켜기·끄기) · 라이브러리(= 아티팩트)
 * - 단축키: Ctrl+N 새 봇 · Alt+↑/↓ 앞·뒤 봇 · Ctrl+1~9 n번째 봇 · Ctrl+Shift+I 상세
 * - 모양·색·고정·마지막 본 시각 = 이 PC에만 (localStorage 'acora.bots')
 * 선택자: [data-bots] [data-bot-item=id][data-state] [data-bot-new] [data-bot-dialog] [data-bot-head] [data-bot-details] [data-bot-routine=id] [data-bot-lib=id]
 */
const KEY = 'acora.bots';
const SHAPES = [['circle', t('botsView.shape.circle')], ['square', t('botsView.shape.square')], ['hex', t('botsView.shape.hex')]];
const COLORS = ACCENTS.filter((a) => a[2]).map((a) => [a[0], a[1], a[2]]);
const readLocal = () => { try { return { look: {}, pins: [], seen: {}, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { look: {}, pins: [], seen: {} }; } };
const writeLocal = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* 저장소 못 씀 */ } };
const when = (t) => { if (!t) return ''; const d = new Date(t), now = new Date(); return d.toDateString() === now.toDateString() ? d.toTimeString().slice(0, 5) : `${d.getMonth() + 1}/${d.getDate()}`; };

const FACE = { circle: 'rounded-full', square: 'rounded-[28%]', hex: '[clip-path:polygon(25%_4%,75%_4%,100%_50%,75%_96%,25%_96%,0_50%)]' };
export function BotFace({ look, state = 'idle', size = 32, name = '' }) {
  const color = COLORS.find((c) => c[0] === accentId(look?.color))?.[2] || '#6b7280', shape = look?.shape || 'circle'; // 옛 색 이름(blue 등)은 별칭 표로
  return (
    <span data-k={`bf-${shape} bf-${state}`} className={cn('relative inline-grid shrink-0 place-items-center bg-(--bf)', FACE[shape], state === 'working' && 'animate-[bf-breathe_calc(1.6s*var(--m-loop))_ease-in-out_infinite]',
      state === 'attention' && (shape === 'hex' ? 'outline-2 outline-offset-2 outline-warn' : 'shadow-[0_0_0_2px_var(--a-box),0_0_0_4px_var(--a-warn)]'))} style={{ '--bf': color, width: size, height: size }} aria-label={name} title={state === 'working' ? t('botsView.state.working') : state === 'attention' ? t('botsView.state.needsReview') : name}>
      <span className="-mt-[6%] flex w-[46%] justify-center gap-[18%]">{[0, 1].map((i) => <i key={i} className={cn('aspect-[1/1.3] w-[22%] min-w-[3px] shrink-0 rounded-full bg-white', state === 'working' && 'animate-[bf-look_calc(1.6s*var(--m-loop))_ease-in-out_infinite]')} />)}</span>
    </span>
  );
}

export default function BotsView({ ME = '@나' }) {
  const [agents, setAgents] = useState([]);
  const [convs, setConvs] = useState([]);
  const [pend, setPend] = useState([]); // 승인 대기 convId
  const [local, setLocal] = useState(readLocal);
  const [sel, setSel] = useState(null); // agent id
  const [convId, setConvId] = useState(null);
  const [q, setQ] = useState('');
  const [details, setDetails] = useState(false);
  const [dlg, setDlg] = useState(null); // 새 봇 {name, shape, color}
  const [toast, setToast] = useState('');
  const [toastShown, toastLeaving, toastBox] = useExit(toast);
  const flash = useCallback((t) => { setToast(t); setTimeout(() => setToast(''), 2400); }, []);
  const saveLocal = (f) => setLocal((v) => { const n = f(v); writeLocal(n); return n; });

  const load = useCallback(async () => {
    const [o, c, a] = await Promise.all([api('GET', `/api/org?as=${encodeURIComponent(ME)}`).catch(() => ({})), api('GET', `/api/convs?as=${encodeURIComponent(ME)}&surface=bots`).catch(() => ({})), // Bots 전용 대화만 (11-27)
      api('GET', `/api/approvals?as=${encodeURIComponent(ME)}`).catch(() => ({}))]);
    setAgents((o.agents || []).filter((x) => x.owner === ME)); setConvs(c.convs || []);
    setPend((a.approvals || []).filter((x) => x.status === 'pending' && x.convId).map((x) => x.convId));
  }, [ME]);
  useEffect(() => { load(); const t = setInterval(load, 5000); const on = (ev) => { const m = ev.detail || {}; if (m.type !== 'CONV_DELTA' && /CONV|APPROVAL|AGENT|DOMAIN/.test(m.type || '')) load(); /* 답 글자 흐름(0.15초마다)은 빼고 */ }; window.addEventListener('mmp:sse', on); return () => { clearInterval(t); window.removeEventListener('mmp:sse', on); }; }, [load]);

  // 봇마다 가장 최근 대화 (아티팩트 패널·Workflow 전용 대화 제외)
  const mainConv = useMemo(() => { const m = new Map(); for (const c of convs) { if (!c.projectId || c.origin || c.workflowId) continue; const p = m.get(c.projectId); if (!p || String(c.updatedAt) > String(p.updatedAt)) m.set(c.projectId, c); } return m; }, [convs]);
  const rows = useMemo(() => {
    const list = agents.map((a) => { const c = mainConv.get(a.id); return { a, c, at: c?.updatedAt || a.createdAt || '' }; })
      .filter((r) => !q || r.a.name.toLowerCase().includes(q.toLowerCase()))
      .sort((x, y) => String(y.at).localeCompare(String(x.at)));
    return [...list.filter((r) => local.pins.includes(r.a.id)), ...list.filter((r) => !local.pins.includes(r.a.id))];
  }, [agents, mainConv, q, local.pins]);
  const stateOf = (r) => (r.c && pend.includes(r.c.id) ? 'attention' : r.c?.working ? 'working' : 'idle');
  const unread = (r) => !!r.c && r.a.id !== sel && String(r.c.updatedAt) > String(local.seen[r.a.id] || '');

  const open = useCallback(async (id) => {
    setSel(id); saveLocal((v) => ({ ...v, seen: { ...v.seen, [id]: new Date().toISOString() } }));
    let c = mainConv.get(id);
    if (!c) { try { c = (await api('POST', '/api/convs', { as: ME, projectId: id, surface: 'bots' })).conv; load(); } catch (e) { flash(t('botsView.openChatFail', { message: e.message })); return; } }
    setConvId(c.id);
  }, [mainConv, ME, load, flash]);
  useEffect(() => { if (!sel && rows.length) open(rows[0].a.id); }, [rows, sel, open]);

  const create = async () => {
    const name = (dlg.name || '').trim(); if (!name) return;
    try {
      const a = (await api('POST', '/api/agents', { as: ME, name, role: '', visibility: 'private' })).agent;
      saveLocal((v) => ({ ...v, look: { ...v.look, [a.id]: { shape: dlg.shape, color: dlg.color } } }));
      setDlg(null); await load(); open(a.id);
    } catch (e) { flash(e.code === 'INVALID_NAME' ? t('botsView.invalidName') : t('botsView.createFail', { message: e.message })); }
  };

  // 단축키
  const keyRef = useRef(); keyRef.current = { rows, sel, open };
  useEffect(() => {
    const k = (e) => {
      const { rows: rs, sel: s, open: o } = keyRef.current, i = rs.findIndex((r) => r.a.id === s), mod = modKey(e);
      if (mod && !e.shiftKey && e.key.toLowerCase() === 'n') { e.preventDefault(); setDlg({ name: '', shape: 'circle', color: COLORS[0][0] }); }
      else if (mod && e.shiftKey && e.key.toLowerCase() === 'i') { e.preventDefault(); setDetails((x) => !x); }
      else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && rs.length) { e.preventDefault(); const n = rs[(i + (e.key === 'ArrowDown' ? 1 : -1) + rs.length) % rs.length]; o(n.a.id); }
      else if (mod && /^[1-9]$/.test(e.key) && rs[+e.key - 1]) { e.preventDefault(); o(rs[+e.key - 1].a.id); }
    };
    const host = document.querySelector('[data-bots]'); host?.addEventListener('keydown', k);
    return () => host?.removeEventListener('keydown', k);
  }, []);

  const cur = agents.find((a) => a.id === sel), look = (id) => local.look[id] || { shape: 'circle', color: COLORS[(agents.findIndex((a) => a.id === id) + COLORS.length) % COLORS.length][0] };
  const curRow = rows.find((r) => r.a.id === sel);
  return (
    <div className={cn('grid h-full min-h-0 grid-cols-[var(--side-w,280px)_minmax(0,1fr)] bg-frame text-ink outline-none in-data-[side=closed]:grid-cols-[minmax(0,1fr)] in-data-[side=peek]:grid-cols-[minmax(0,1fr)]',
      details && 'grid-cols-[var(--side-w,280px)_minmax(0,1fr)_300px] in-data-[side=closed]:grid-cols-[minmax(0,1fr)_300px] in-data-[side=peek]:grid-cols-[minmax(0,1fr)_300px]')} data-bots tabIndex={-1}>
      <aside data-k="bots-side" className="flex min-h-0 flex-col bg-frame in-data-[side=closed]:hidden in-data-[side=peek]:fixed in-data-[side=peek]:top-[52px] in-data-[side=peek]:bottom-1 in-data-[side=peek]:left-1 in-data-[side=peek]:z-[85] in-data-[side=peek]:overflow-hidden in-data-[side=peek]:rounded-xl in-data-[side=peek]:shadow-pop" data-side-menu>
        {/* 맨 위 줄 자리 (App.jsx가 그 위에 그림), 메뉴 접기 = App.jsx Ctrl+B · 펼쳐 보기(peek) = 머리 줄(NavRow 52px) 바로 아래 */}<div className="h-[50px] shrink-0 select-none in-data-[side=peek]:hidden" />
        <div className="flex items-center gap-1.5 p-3">
          <label className="flex h-8 flex-1 items-center gap-1.5 rounded-xl bg-tint px-2.5 text-faint"><IconSearch size={14} /><input className="min-w-0 flex-1 border-0 bg-transparent text-[13px] text-ink outline-none" placeholder={t('botsView.search')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('botsView.search')} /></label>
          <Tip label={t('botsView.newBotTip', { kbd: kbd('Ctrl+N') })}><button type="button" data-k="ib" className={cn(ICB, 'size-8')} data-bot-new aria-label={t('botsView.newBot')} onClick={() => setDlg({ name: '', shape: 'circle', color: COLORS[0][0] })}><IconPlus size={16} /></button></Tip>
        </div>
        <div className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-2 pb-3" role="list">
          {rows.map((r, i) => (
            <div key={r.a.id} role="listitem" data-k={`${r.a.id === sel ? 'on' : ''}`} className={cn(ROW, 'group relative h-auto py-2 pl-2', r.a.id === sel && 'bg-sel hover:bg-sel')} data-bot-item={r.a.id} data-state={stateOf(r)} title={kbd(`Ctrl+${i + 1}`)} onClick={() => open(r.a.id)}
              onContextMenu={(e) => { e.preventDefault(); saveLocal((v) => ({ ...v, pins: v.pins.includes(r.a.id) ? v.pins.filter((x) => x !== r.a.id) : [...v.pins, r.a.id] })); flash(local.pins.includes(r.a.id) ? t('botsView.unpinned') : t('botsView.pinned')); }}>
              <BotFace look={look(r.a.id)} state={stateOf(r)} name={r.a.name} />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex min-w-0 items-baseline gap-1.5"><b data-k="aw-ellipsis" className="min-w-0 flex-1 truncate text-[14px] font-semibold">{r.a.name}</b><span className="shrink-0 text-[11px] text-faint tabular-nums">{when(r.at)}</span></span>
                <span data-k="aw-ellipsis" className="truncate text-[12.5px] text-sub group-data-[state=attention]:text-warn">{stateOf(r) === 'attention' ? t('botsView.state.needsReview') : r.c?.working ? t('botsView.state.working') : r.c?.title && r.c.title !== r.a.name ? r.c.title : t('botsView.newBot')}</span>
              </span>
              {unread(r) && <i className="absolute right-2 bottom-3 size-2 rounded-full bg-(--a-accent)" data-bot-unread />}
            </div>
          ))}
          {!rows.length && <div className="p-4 text-[13px] text-faint">{t('botsView.empty')}</div>}
        </div>
      </aside>
      <main data-k="bots-main" className="flex min-h-0 min-w-0 flex-col bg-box">
        {/* 머리 줄 = 세 버튼 + 봇 이름 (12-13 NavRow). 창 맨 위라 창 끌기 자리 · 창 버튼 자리 비움 · 접힘 때 Mac 창 버튼 자리 비움 */}
        <NavRow data-bot-head className="[-webkit-app-region:drag] in-data-[side=closed]:pl-[calc(var(--app-head-folded)+12px)] in-data-[side=peek]:pl-[calc(var(--app-head-folded)+12px)] in-data-[side=peek]:[-webkit-app-region:no-drag] [&_button]:[-webkit-app-region:no-drag]"
          style={{ paddingRight: 'calc(12px + 100vw - env(titlebar-area-x, 0px) - env(titlebar-area-width, 100vw))' }}>
          {cur && <Tip label={t('botsView.detailsTip', { kbd: kbd('Ctrl+Shift+I') })}><button type="button" data-k="bots-name" className="inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[15px] text-ink transition-colors snap hover:bg-hover outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-expanded={details} onClick={() => setDetails((x) => !x)}><BotFace look={look(cur.id)} state={curRow ? stateOf(curRow) : 'idle'} size={22} name={cur.name} /><b>{cur.name}</b></button></Tip>}
        </NavRow>
        {cur ? <>
          {convId && <ConvPane key={convId} bare via="bots" convId={convId} ME={ME} agents={agents} flash={flash} placeholder={t('botsView.messagePlaceholder', { name: cur.name })}
            onPromoted={() => {}} onAssigned={() => {}} />}
        </> : <div className="m-auto p-4"><button type="button" data-k="aw-btn pri" className={BTN_PRI} onClick={() => setDlg({ name: '', shape: 'circle', color: COLORS[0][0] })}><IconPlus size={14} />{t('botsView.emptyNewBotButton')}</button></div>}
      </main>
      {details && cur && <BotDetails ME={ME} agent={cur} look={look(cur.id)} onClose={() => setDetails(false)} />}
      {dlg && (
        <div className="fixed inset-x-0 top-(--tb,0px) bottom-0 z-[100] grid place-items-center bg-black/30" onMouseDown={(e) => { if (e.target === e.currentTarget) setDlg(null); }}>
          <div className="flex w-[340px] flex-col items-center gap-3 rounded-[18px] bg-raise p-5 shadow-pop" role="dialog" aria-label={t('botsView.newBot')} data-bot-dialog onKeyDown={(e) => { if (e.key === 'Escape') setDlg(null); if (e.key === 'Enter' && !e.nativeEvent.isComposing) create(); }}>
            <div><BotFace look={dlg} size={64} /></div>
            <input autoFocus className="h-9 w-full rounded-xl bg-tint px-3 text-center text-[14px] text-ink outline-none focus-visible:ring-2 focus-visible:ring-ring" placeholder={t('common.name')} maxLength={20} value={dlg.name} onChange={(e) => setDlg({ ...dlg, name: e.target.value })} data-bot-name />
            <div className="flex justify-center gap-2" role="radiogroup" aria-label={t('botsView.dialog.shapeLabel')}>{SHAPES.map(([k, l]) => <button type="button" key={k} role="radio" aria-checked={dlg.shape === k} data-k={dlg.shape === k ? 'on' : ''} className="rounded-lg p-1 outline-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring aria-checked:bg-sel" aria-label={l} title={l} data-bot-shape={k} onClick={() => setDlg({ ...dlg, shape: k })}><BotFace look={{ shape: k, color: dlg.color }} size={28} /></button>)}</div>
            <div className="flex justify-center gap-2" role="radiogroup" aria-label={t('botsView.dialog.colorLabel')}>{COLORS.map(([k, l, c]) => <button type="button" key={k} role="radio" aria-checked={dlg.color === k} data-k={`${dlg.color === k ? 'on' : ''}`} className="size-[26px] rounded-full bg-(--sw) outline-none focus-visible:ring-2 focus-visible:ring-ring aria-checked:shadow-[0_0_0_2px_var(--a-raise),0_0_0_4px_var(--a-text)]" aria-label={l} title={l} data-bot-color={k} style={{ '--sw': c }} onClick={() => setDlg({ ...dlg, color: k })} />)}</div>
            <div className="flex w-full justify-end gap-2"><button type="button" data-k="aw-btn" className={BTN} onClick={() => setDlg(null)}>{t('common.cancel')}</button><button type="button" data-k="aw-btn pri" className={BTN_PRI} data-bot-create disabled={!dlg.name.trim()} onClick={create}>{t('botsView.dialog.create')}</button></div>
          </div>
        </div>
      )}
      {toastShown && <div ref={toastBox} data-k="aw-toast" className={TOAST} data-leaving={toastLeaving || undefined}>{toastShown}</div>}
    </div>
  );
}

const SEC = 'mt-2.5 text-[12.5px] text-faint', DROW = 'flex min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] hover:bg-hover', EMPTY = 'px-2 py-1 text-[12.5px] text-faint';
// 봇 상세 (오른쪽): 이름·역할 · 루틴(Automation 켜기·끄기, GET·PUT /api/automations) · 라이브러리(아티팩트)
function BotDetails({ ME, agent, look, onClose }) {
  const [wfs, setWfs] = useState([]), [libs, setLibs] = useState([]);
  const load = useCallback(() => {
    api('GET', `/api/automations?as=${encodeURIComponent(ME)}&agent=${encodeURIComponent(agent.id)}`).then((d) => setWfs((d.automations || []).filter((w) => w.agentId === agent.id))).catch(() => setWfs([]));
    api('GET', `/api/projects/${encodeURIComponent(agent.id)}?as=${encodeURIComponent(ME)}`).then((d) => setLibs(d.dashboards || [])).catch(() => setLibs([]));
  }, [ME, agent.id]);
  useEffect(() => { load(); }, [load]);
  const toggle = (w) => api('PUT', `/api/automations/${encodeURIComponent(w.id)}`, { as: ME, enabled: !w.enabled }).then(load).catch(() => {});
  return (
    <aside className="flex flex-col gap-1.5 overflow-y-auto bg-box px-3.5 pt-[calc(12px+var(--tb,0px))] pb-3 shadow-[inset_1px_0_0_var(--a-line)]" data-bot-details>
      <div className="flex items-center justify-between text-[13px] text-sub"><span>{t('botsView.details.title')}</span><Tip label={t('common.close')}><button type="button" data-k="ib" className={ICB} aria-label={t('common.close')} onClick={onClose}><IconX size={14} /></button></Tip></div>
      <div className="flex flex-col items-center gap-1.5 pt-3 pb-2"><BotFace look={look} size={56} name={agent.name} /><b className="text-[16px]">{agent.name}</b>{agent.role ? <span className="text-[12.5px] text-sub">{agent.role}</span> : null}</div>
      <div className={SEC}>{t('botsView.details.routines')}</div>
      {wfs.length ? wfs.map((w) => (
        <div key={w.id} className={DROW} data-bot-routine={w.id}><IconFlow size={14} /><span data-k="aw-ellipsis" className="min-w-0 flex-1 truncate" title={w.title}>{w.title}</span>
          <Tip label={w.enabled ? t('common.on') : t('botsView.details.paused')}><Switch data-k={`${w.enabled ? 'on' : ''}`} checked={!!w.enabled} aria-label={w.title} onCheckedChange={() => toggle(w)} /></Tip></div>
      )) : <div className={EMPTY} title={t('botsView.details.emptyTip')}>{t('common.none')}</div>}
      <div className={SEC}>{t('botsView.details.library')}</div>
      {libs.length ? libs.slice(0, 20).map((x) => (
        <div key={x.id} className={DROW} data-bot-lib={x.id}><IconChart size={14} /><span data-k="aw-ellipsis" className="min-w-0 flex-1 truncate" title={x.title}>{x.title}</span></div>
      )) : <div className={EMPTY}>{t('common.none')}</div>}
    </aside>
  );
}
