import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useExit } from '../motion.js';
import { api } from './awUtil.js';
import { modKey, kbd } from './keys.js';
import { ConvPane } from './AgentWorkspace.jsx';
import { IconPlus, IconX, IconFlow, IconChart, IconSearch } from './icons.jsx';
import { ACCENTS, accentId } from '../themePrefs.js';
import './bots.css';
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

export function BotFace({ look, state = 'idle', size = 32, name = '' }) {
  const color = COLORS.find((c) => c[0] === accentId(look?.color))?.[2] || '#6b7280'; // 옛 색 이름(blue 등)은 별칭 표로
  return (
    <span className={`bf bf-${look?.shape || 'circle'} bf-${state}`} style={{ '--bf': color, width: size, height: size }} aria-label={name} title={state === 'working' ? t('botsView.state.working') : state === 'attention' ? t('botsView.state.needsReview') : name}>
      <span className="bf-eyes"><i /><i /></span>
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
  useEffect(() => { load(); const t = setInterval(load, 5000); const on = (ev) => { const m = ev.detail || {}; if (/CONV|APPROVAL|AGENT|DOMAIN/.test(m.type || '')) load(); }; window.addEventListener('mmp:sse', on); return () => { clearInterval(t); window.removeEventListener('mmp:sse', on); }; }, [load]);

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
    } catch (e) { flash(e.message === 'INVALID_NAME' ? t('botsView.invalidName') : t('botsView.createFail', { message: e.message })); }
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
    <div className={`bots ${details ? 'with-details' : ''}`} data-bots tabIndex={-1}>
      <aside className="bots-side" data-side-menu>
        {/* 맨 위 줄 자리 (App.jsx가 그 위에 그림), 메뉴 접기 = App.jsx Ctrl+B */}<div className="app-head-sp" />
        <div className="bots-top">
          <label className="bots-search"><IconSearch size={14} /><input placeholder={t('botsView.search')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('botsView.search')} /></label>
          <button className="ib bots-new" data-bot-new title={t('botsView.newBotTip', { kbd: kbd('Ctrl+N') })} aria-label={t('botsView.newBot')} onClick={() => setDlg({ name: '', shape: 'circle', color: COLORS[0][0] })}><IconPlus size={16} /></button>
        </div>
        <div className="bots-list" role="list">
          {rows.map((r, i) => (
            <div key={r.a.id} role="listitem" className={`bots-item ${r.a.id === sel ? 'on' : ''}`} data-bot-item={r.a.id} data-state={stateOf(r)} title={kbd(`Ctrl+${i + 1}`)} onClick={() => open(r.a.id)}
              onContextMenu={(e) => { e.preventDefault(); saveLocal((v) => ({ ...v, pins: v.pins.includes(r.a.id) ? v.pins.filter((x) => x !== r.a.id) : [...v.pins, r.a.id] })); flash(local.pins.includes(r.a.id) ? t('botsView.unpinned') : t('botsView.pinned')); }}>
              <BotFace look={look(r.a.id)} state={stateOf(r)} name={r.a.name} />
              <span className="bots-item-b">
                <span className="bots-item-h"><b className="aw-ellipsis">{r.a.name}</b><span className="bots-time">{when(r.at)}</span></span>
                <span className="bots-item-p aw-ellipsis">{stateOf(r) === 'attention' ? t('botsView.state.needsReview') : r.c?.working ? t('botsView.state.working') : r.c?.title && r.c.title !== r.a.name ? r.c.title : t('botsView.newBot')}</span>
              </span>
              {unread(r) && <i className="bots-dot" data-bot-unread />}
            </div>
          ))}
          {!rows.length && <div className="bots-empty">{t('botsView.empty')}</div>}
        </div>
      </aside>
      <main className="bots-main">
        {cur ? <>
          <div className="bots-head" data-bot-head>
            <button className="bots-name" title={t('botsView.detailsTip', { kbd: kbd('Ctrl+Shift+I') })} onClick={() => setDetails((x) => !x)}><BotFace look={look(cur.id)} state={curRow ? stateOf(curRow) : 'idle'} size={22} name={cur.name} /><b>{cur.name}</b></button>
          </div>
          {convId && <ConvPane key={convId} bare via="bots" convId={convId} ME={ME} agents={agents} flash={flash} placeholder={t('botsView.messagePlaceholder', { name: cur.name })}
            onOpenProject={() => {}} onPromoted={() => {}} onAssigned={() => {}} />}
        </> : <div className="bots-empty-main"><button className="aw-btn pri" onClick={() => setDlg({ name: '', shape: 'circle', color: COLORS[0][0] })}><IconPlus size={14} />{t('botsView.emptyNewBotButton')}</button></div>}
      </main>
      {details && cur && <BotDetails ME={ME} agent={cur} look={look(cur.id)} onClose={() => setDetails(false)} />}
      {dlg && (
        <div className="bots-dlg-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) setDlg(null); }}>
          <div className="bots-dlg" role="dialog" aria-label={t('botsView.newBot')} data-bot-dialog onKeyDown={(e) => { if (e.key === 'Escape') setDlg(null); if (e.key === 'Enter' && !e.nativeEvent.isComposing) create(); }}>
            <div className="bots-dlg-face"><BotFace look={dlg} size={64} /></div>
            <input autoFocus className="bots-dlg-name" placeholder={t('common.name')} maxLength={20} value={dlg.name} onChange={(e) => setDlg({ ...dlg, name: e.target.value })} data-bot-name />
            <div className="bots-dlg-row" role="radiogroup" aria-label={t('botsView.dialog.shapeLabel')}>{SHAPES.map(([k, l]) => <button key={k} role="radio" aria-checked={dlg.shape === k} className={dlg.shape === k ? 'on' : ''} title={l} data-bot-shape={k} onClick={() => setDlg({ ...dlg, shape: k })}><BotFace look={{ shape: k, color: dlg.color }} size={28} /></button>)}</div>
            <div className="bots-dlg-row" role="radiogroup" aria-label={t('botsView.dialog.colorLabel')}>{COLORS.map(([k, l, c]) => <button key={k} role="radio" aria-checked={dlg.color === k} className={`bots-sw ${dlg.color === k ? 'on' : ''}`} title={l} data-bot-color={k} style={{ '--sw': c }} onClick={() => setDlg({ ...dlg, color: k })} />)}</div>
            <div className="bots-dlg-b"><button className="aw-btn" onClick={() => setDlg(null)}>{t('common.cancel')}</button><button className="aw-btn pri" data-bot-create disabled={!dlg.name.trim()} onClick={create}>{t('botsView.dialog.create')}</button></div>
          </div>
        </div>
      )}
      {toastShown && <div ref={toastBox} className="aw-toast" data-leaving={toastLeaving || undefined}>{toastShown}</div>}
    </div>
  );
}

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
    <aside className="bots-details" data-bot-details>
      <div className="bots-det-h"><span>{t('botsView.details.title')}</span><button className="ib bots-x" aria-label={t('common.close')} title={t('common.close')} onClick={onClose}><IconX size={14} /></button></div>
      <div className="bots-det-id"><BotFace look={look} size={56} name={agent.name} /><b>{agent.name}</b>{agent.role ? <span className="bots-det-role">{agent.role}</span> : null}</div>
      <div className="bots-det-sec">{t('botsView.details.routines')}</div>
      {wfs.length ? wfs.map((w) => (
        <div key={w.id} className="bots-det-row" data-bot-routine={w.id}><IconFlow size={14} /><span className="aw-ellipsis" title={w.title}>{w.title}</span>
          <button className={`bots-tg ${w.enabled ? 'on' : ''}`} role="switch" aria-checked={!!w.enabled} title={w.enabled ? t('common.on') : t('botsView.details.paused')} onClick={() => toggle(w)}><i /></button></div>
      )) : <div className="bots-det-empty" title={t('botsView.details.emptyTip')}>{t('common.none')}</div>}
      <div className="bots-det-sec">{t('botsView.details.library')}</div>
      {libs.length ? libs.slice(0, 20).map((x) => (
        <div key={x.id} className="bots-det-row" data-bot-lib={x.id}><IconChart size={14} /><span className="aw-ellipsis" title={x.title}>{x.title}</span></div>
      )) : <div className="bots-det-empty">{t('common.none')}</div>}
    </aside>
  );
}
