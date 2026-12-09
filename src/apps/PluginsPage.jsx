import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../slots/awUtil.js';
import { IconPlus, IconX, IconMore, IconRefresh, IconSearch, IconOpen, IconGlobe, IconSpark, IconTrash, IconAlert, IconChevron, IconCheck, IconInto } from '../slots/icons.jsx';
import { msgOf, openOut, hostOf, KIND, statusTag, SwitchSlot, EngLabels, Manage, sourceText } from './pluginParts.jsx';
import { detailOf, DetailPopup, DetailFull } from './PluginDetail.jsx';
import './appManage.css';
import './plugins.css';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 플러그인 화면 (시안 = Plugins 1·2·6·7번 장, docs/specs/engine-neutral-build-v1.md Q1)
 * 사용 중 = 엔진마다 지금 있는 것(번역기 inventory) + Acora에서 추가한 것(capabilities) 한 벌 (GET /api/plugins/inuse, 합치기 = server/pluginlist.mjs)
 *   줄 = 커넥터(계정 커넥터·MCP) · 스킬(개인 제작 · 플러그인 묶음). 엔진 라벨·엔진 고르기는 설치된 엔진이 둘 이상일 때만
 *   커넥터 줄 (12-01 단순화) = 엔진이 알려 준 것 그대로 보여 주기만: 출처(계정 · 플러그인 · 내 MCP) · 상태 · [<엔진>에서 관리] (바깥 브라우저: 계정 화면 · 엔진 안내). 스위치·권한 없음, 같은 서비스도 엔진이 준 줄마다
 *     전에 Acora에서 추가한 MCP = '이전에 Acora에서 추가' + [지우기] (확인 창 → mcp-remove)
 *   스위치 = 플러그인 묶음만, 그 항목의 원본에 적음 (목록의 toggle 그대로 → set-enabled). 계정 소유는 스위치 자리에 자물쇠 '계정' + [계정에서 관리] (바깥 브라우저). 자리 원본 = pluginParts.jsx SwitchSlot
 *   상태: 업데이트 · 로그인 필요 · 시작 안 됨 · 설정 안 됨 · 꺼짐. 연결 상태는 엔진이 뒤에서 확인한 마지막 결과 ('n분 전 확인')
 * 둘러보기 (Q2) = 엔진 마켓 플러그인 + 공식 MCP 레지스트리 + 추천 커넥터 (GET /api/plugins/browse, 찾기·종류는 사용 중과 같은 칸). 플러그인 [추가] = 스킬을 Acora에 넣음 (모든 엔진에서 씀) · 커넥터 = 계정 화면에서 연결 · 레지스트리 MCP = [열기] (저장소·홈페이지, 모두 바깥 브라우저)
 *   Acora에 넣은 플러그인에 새 판이 있으면 묶음 머리에 [업데이트] (누르면 올림)
 * 자세히 보기 (Q3) = 줄·카드를 누르면 그 가까이 작은 창 → 전체 화면 (PluginDetail.jsx). [Ask] = 대화를 골라 입력칸에 물음 글 (R5)
 * 다른 모델에서도 쓰기 (R5) = 한 엔진의 개인 제작 스킬 줄 … 메뉴 '<엔진>에서도 쓰기' (목록의 link 그대로 → skill-link). 사본 없이 원본 폴더를 가리킴 → 그 엔진 라벨이 점선으로. 설치된 엔진이 하나면 없음
 * 추가 = 출처(GitHub owner/repo · https zip · 내 폴더) 불러오기 → 찾은 플러그인 [추가] → 그 안 스킬만 Acora에 들어옴 (모든 엔진에 같이. MCP는 안 넣음 = 커넥터는 엔진에서)
 * 바꾸는 요청은 사람 전용 + 바탕화면 앱만 (화면 비밀값 머리)
 * selector: [data-plugins-page] [data-pg-filter=all|connector|skill] [data-pg-engine=all|<엔진>] [data-pg-search] [data-pg-refresh] [data-pg-add] [data-pg-err]
 *   [data-pg-section=inuse] [data-pg-sub=connector|skill|personal|plugin] [data-pg-checked] [data-pg-row=<key>] (data-kind · data-enabled · data-name) [data-pg-status=<상태>] [data-pg-eng=<엔진>]
 *   [data-pg-toggle=<key>] [data-pg-acct=<key>] (계정 자물쇠) [data-pg-manage=<key>] [data-pg-more=<key>] [data-pg-remove=<key>] (커넥터 줄의 [지우기] · 플러그인 … 메뉴의 제거) [data-pg-group=<플러그인 key>] (data-open)
 *   [data-pg-section=browse] [data-pg-card=<key>] (data-kind · data-name) [data-pg-card-add=<key>] [data-pg-card-open=<key>] [data-pg-connect=<key>] (data-engine) [data-pg-browse-more] [data-pg-update=<플러그인 key>]
 *   [data-pg-detail=<key>] (… 메뉴의 자세히 보기) · [data-pg-link=<key>] (data-engine · data-on, … 메뉴의 '<엔진>에서도 쓰기') · [data-pg-eng-link=<엔진>] (점선 라벨) · 작은 창·전체 화면 선택자는 PluginDetail.jsx
 *   [data-pg-dialog=plugin] [data-pg-source] [data-pg-load] [data-pg-found=<이름>] [data-pg-found-add=<이름>] [data-pg-confirm] [data-pg-confirm-ok]
 */
const FILTERS = [['all', t('pluginsPage.filter.all')], ['connector', t('pluginsPage.filter.connector')], ['skill', t('pluginsPage.filter.skill')]];
const match = (qs, ...xs) => !qs || xs.some((x) => String(x || '').toLowerCase().includes(qs));
// 옮기지 않은 것 한 줄 (툴팁)
const skippedText = (s = {}) => [s.hooks && t('pluginsPage.skipped.hooks', { hooks: s.hooks }), s.commands && t('pluginsPage.skipped.commands', { commands: s.commands }), s.agents && `agent ${s.agents}`].filter(Boolean).join(' · ');
// 'n분 전' (연결 상태를 확인한 때)
const ago = (iso) => { const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000)); return m < 1 ? t('pluginsPage.ago.justNow') : m < 60 ? t('pluginsPage.ago.minutes', { m }) : m < 1440 ? t('pluginsPage.ago.hours', { v: Math.floor(m / 60) }) : t('pluginsPage.ago.days', { v: Math.floor(m / 1440) }); };
function Modal({ title, onClose, children, ...rest }) {
  return (
    <div className="bi-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bi" role="dialog" {...rest}>
        <div className="bi-head"><b>{title}</b><button className="ib bi-x" onClick={onClose} title={t('common.close')}><IconX size={13} /></button></div>
        {children}
      </div>
    </div>
  );
}
// 줄 오른쪽 … 메뉴
function More({ open, onOpen, onClose, items, moreAttrs }) {
  if (!items.length) return <span className="pg-more-sp" />;
  return (
    <span className="pg-more-wrap">
      <button className="ib bi-x" title={t('common.more')} {...moreAttrs} onClick={(e) => { e.stopPropagation(); open ? onClose() : onOpen(); }}><IconMore size={15} /></button>
      {open && <div className="aw-dd pg-dd pg-dd-right" onMouseLeave={onClose}>
        {items.map((m) => <button key={m.label} className={m.danger ? 'pg-danger' : ''} {...m.attrs} onClick={(e) => { e.stopPropagation(); const el = e.currentTarget.closest('[data-pg-row],[data-pg-group]'); onClose(); m.run(el); }}>{m.icon}{m.label}</button>)}
      </div>}
    </span>
  );
}
// 플러그인 안에 든 것 (스킬 · 커넥터(안 넣음) · 옮기지 않은 것) — 아이콘 + 툴팁
function Tags({ mcp = [], skills = [], skipped }) {
  const sk = skippedText(skipped);
  return <>
    {skills.length > 0 && <span className="pg-tag" data-pg-tag="skills" title={t('pluginsPage.tag.skillsTitle', { skills: skills.join(', ') })}><IconSpark size={12} />{skills.length}</span>}
    {mcp.length > 0 && <span className="pg-tag" data-pg-tag="mcp" title={t('pluginsPage.tag.connectorsTitle', { mcp: mcp.join(', ') })}><IconGlobe size={12} />{mcp.length}</span>}
    {sk && <span className="pg-tag" data-pg-tag="skipped" title={t('pluginsPage.tag.skippedTitle', { sk })}><IconAlert size={12} /></span>}
  </>;
}

// 플러그인 추가 창: 출처 → 불러오기 → 찾은 플러그인마다 [추가]
function AddPlugin({ onClose, onAdded }) {
  const [src, setSrc] = useState('');
  const [found, setFound] = useState(null); // { token, items }
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const load = async () => {
    if (!src.trim() || busy) return;
    setBusy('load'); setMsg(''); setFound(null);
    try { setFound(await api('POST', '/api/plugins/preview', { source: src.trim() })); } catch (e) { setMsg(msgOf(e)); }
    setBusy('');
  };
  const add = async (it) => {
    setBusy(it.name); setMsg('');
    try { await api('POST', '/api/plugins/action', { action: 'plugin-add', token: found.token, name: it.name }); onAdded(); } catch (e) { setMsg(msgOf(e)); }
    setBusy('');
  };
  return (
    <Modal title={t('pluginsPage.add.title')} onClose={onClose} data-pg-dialog="plugin">
      <div className="bi-body">
        <div className="bi-row">
          <input className="bi-in" autoFocus data-pg-source placeholder={t('pluginsPage.add.sourcePlaceholder')} title={t('pluginsPage.add.sourceTitle')} value={src}
            onChange={(e) => setSrc(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) load(); }} />
          <button className="aw-btn pri" data-pg-load disabled={!src.trim() || !!busy} onClick={load}>{busy === 'load' ? t('common.loading') : t('pluginsPage.add.load')}</button>
        </div>
        {msg && <div className="am-err" data-pg-err>{msg}</div>}
        {found && <div className="pg-avail">
          {found.items.length === 0 ? <div className="am-muted pg-pad">{t('common.none')}</div> : found.items.map((it) => (
            <div key={it.name} className="pg-avail-row" data-pg-found={it.name}>
              <div className="pg-main"><div className="pg-line"><span className="am-name">{it.name}</span>{it.version && <span className="am-ver">{it.version}</span>}
                {it.remote && <span className="am-badge" title={it.remote}>GitHub</span>}
                <Tags mcp={it.mcp.map((m) => m.name)} skills={it.skills.map((s) => s.name)} skipped={it.skipped} /></div>
                {it.description && <div className="pg-desc" title={it.description}>{it.description}</div>}</div>
              <button className="aw-btn" data-pg-found-add={it.name} disabled={!!busy || !!it.error} title={it.error || t('common.add')} onClick={() => add(it)}>{busy === it.name ? t('pluginsPage.add.adding') : t('common.add')}</button>
            </div>))}
        </div>}
      </div>
    </Modal>
  );
}
// 제거 확인 창 (플러그인 제거 · 전에 Acora에서 추가한 MCP 지우기)
function ConfirmRemove({ body, busy, msg, onClose, onOk }) {
  const word = body.action === 'plugin-remove' ? t('pluginsPage.confirm.remove') : t('common.delete');
  return (
    <Modal title={body.action === 'plugin-remove' ? t('pluginsPage.confirm.removePluginTitle') : t('pluginsPage.confirm.deleteConnectorTitle')} onClose={onClose} data-pg-confirm={body.action}>
      <div className="bi-body">
        <code className="pg-target">{body.name}</code>
        {msg && <div className="am-err" data-pg-err>{msg}</div>}
        <div className="bi-row am-end"><button className="aw-btn" onClick={onClose}>{t('common.cancel')}</button>
          <button className="aw-btn pri pg-pri-danger" data-pg-confirm-ok disabled={busy} onClick={onOk}>{busy ? t('pluginsPage.confirm.busy') : word}</button></div>
      </div>
    </Modal>
  );
}

export default function PluginsPage({ ME }) { // ME = [Ask]가 대화를 고를 사람
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState('all');
  const [engine, setEngine] = useState('all');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false); // 플러그인 추가 창
  const [confirm, setConfirm] = useState(null); // 제거 action 본문
  const [cMsg, setCMsg] = useState('');
  const [busy, setBusy] = useState(''); // 처리 중인 일 (줄 key 또는 'confirm')
  const [msg, setMsg] = useState('');
  const [more, setMore] = useState(''); // 열린 … 메뉴
  const [openGroups, setOpenGroups] = useState(() => new Set()); // 펼친 플러그인 묶음
  const [browse, setBrowse] = useState(null); // 둘러보기 { items, total, refreshing }
  const [limit, setLimit] = useState(12);
  const [sel, setSel] = useState(null); // 자세히 보기 { target, anchor(누른 줄 자리), full }
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const load = useCallback(async (fresh = false) => {
    setLoading(true);
    try { const d = await api('GET', `/api/plugins/inuse${fresh ? '?fresh=1' : ''}`); if (alive.current) { setData(d); setMsg(''); } } catch (e) { if (alive.current) setMsg(msgOf(e)); }
    if (alive.current) setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);
  // 엔진이 연결 상태를 확인하는 동안 = 끝날 때까지 다시 읽음
  const checking = !!data?.engines.some((e) => e.checking);
  useEffect(() => { if (!checking) return undefined; const t = setTimeout(() => load(), 2500); return () => clearTimeout(t); }, [checking, data, load]);

  // 둘러보기: 찾기·종류·개수가 바뀌면 다시 (찾기는 잠깐 기다렸다가). 목록을 새로 받는 동안은 끝날 때까지 다시 읽음
  const bq = `q=${encodeURIComponent(search.trim())}&kind=${filter}&limit=${limit}`;
  const loadBrowse = useCallback(async (fresh = false) => {
    try { const d = await api('GET', `/api/plugins/browse?${bq}${fresh ? '&fresh=1' : ''}`); if (alive.current) setBrowse(d); } catch { /* 둘러보기를 못 읽어도 사용 중은 보임 */ }
  }, [bq]);
  useEffect(() => { const t = setTimeout(() => loadBrowse(), 250); return () => clearTimeout(t); }, [loadBrowse]);
  useEffect(() => { if (!browse?.refreshing) return undefined; const t = setTimeout(() => loadBrowse(), 2500); return () => clearTimeout(t); }, [browse, loadBrowse]);

  const run = async (body) => { await api('POST', '/api/plugins/action', body); await Promise.all([load(), loadBrowse()]); };
  // 둘러보기 [추가]·[업데이트]: 플러그인 = 목록의 출처를 받아 스킬을 Acora에
  const addFrom = async (key, body) => {
    setBusy(key); setMsg('');
    try { await run(body); setSel((v) => (v?.target.type === 'browse' && v.target.item.key === key ? null : v)); } catch (e) { setMsg(msgOf(e)); } // 넣은 것은 사용 중으로 옮겨 감 → 창 닫음
    setBusy('');
  };
  // 자세히 보기 열기 (el = 누른 줄·카드). 둘러보기 플러그인은 안에 든 것을 받아 옴
  const openDetail = (target, el) => {
    const r = el?.getBoundingClientRect() || { left: 200, top: 120, bottom: 120 };
    const lazy = target.type === 'browse' && target.item.kind === 'plugin' && target.item.addable;
    setSel({ target: lazy ? { ...target, loading: true } : target, anchor: { left: r.left, top: r.top, bottom: r.bottom }, full: false });
    if (!lazy) return;
    const key = target.item.key, patch = (p) => setSel((v) => (v?.target.type === 'browse' && v.target.item.key === key ? { ...v, target: { ...v.target, loading: false, ...p } } : v));
    api('POST', '/api/plugins/contents', { key }).then((d) => patch({ contents: d.item }), (e) => patch({ error: msgOf(e) }));
  };
  const closeDetail = useCallback(() => setSel(null), []);
  // 줄 하나를 바꾸는 요청 (켜고 끄기 · 다른 모델에서도 쓰기)
  const act = async (key, body) => {
    setBusy(key); setMsg('');
    try { await run(body); } catch (e) { setMsg(msgOf(e)); }
    setBusy('');
  };
  const toggle = (key, targets, on) => act(key, { action: 'set-enabled', targets, on });
  const doConfirm = async () => {
    setBusy('confirm'); setCMsg('');
    try { await run(confirm); setConfirm(null); } catch (e) { setCMsg(msgOf(e)); }
    setBusy('');
  };
  const added = () => { setAdding(false); load(); loadBrowse(); };
  const askRemove = (body) => { setCMsg(''); setConfirm(body); };

  const engines = (data?.engines || []).filter((e) => e.installed), showEng = engines.length > 1;
  const qs = search.trim().toLowerCase(), engOk = (x) => engine === 'all' || !showEng || x.engines.includes(engine);
  const items = (data?.items || []).filter((x) => engOk(x) && match(qs, x.name, x.description, x.plugin?.name, x.url, x.command));
  const connectors = items.filter((x) => x.kind === 'connector');
  const personal = items.filter((x) => x.kind === 'skill' && !x.plugin);
  const groups = (data?.plugins || []).filter(engOk).map((p) => ({ p, skills: items.filter((x) => x.kind === 'skill' && x.plugin?.key === p.key) }))
    .filter((g) => g.skills.length > 0 || match(qs, g.p.name, g.p.description));
  const nPluginSkills = groups.reduce((n, g) => n + g.skills.length, 0);
  const showConn = filter !== 'skill', showSkill = filter !== 'connector';
  const total = (showConn ? connectors.length : 0) + (showSkill ? personal.length + nPluginSkills : 0);
  const checked = engines.filter((e) => e.checkedAt).map((e) => e.checkedAt).sort()[0];
  const moreProps = (key, list) => ({ open: more === key, onOpen: () => setMore(key), onClose: () => setMore(''), items: list, moreAttrs: { 'data-pg-more': key } });
  // 다른 모델에서도 쓰기: 그 스킬이 없는 엔진마다 한 줄 (가리키는 중이면 체크, 다시 누르면 풂)
  const linkItems = (x) => (x.link?.engines || []).map((e) => ({ label: t('pluginsPage.link.useIn', { v: engines.find((g) => g.id === e.id)?.label || e.id }), icon: e.on ? <IconCheck size={14} /> : <IconInto size={14} />,
    attrs: { 'data-pg-link': x.key, 'data-engine': e.id, 'data-on': String(e.on), title: e.on ? t('pluginsPage.link.stopSharing') : t('pluginsPage.link.shareTip') }, run: () => act(x.key, { action: 'skill-link', path: x.link.path, engine: e.id, on: !e.on }) }));
  // … 메뉴 (kind가 있으면 사용 중 줄, 없으면 플러그인 묶음). 제거는 플러그인 묶음만 (전에 추가한 MCP는 줄의 [지우기])
  const menuOf = (x) => [{ label: t('pluginsPage.menu.details'), icon: <IconSearch size={14} />, attrs: { 'data-pg-detail': x.key }, run: (el) => openDetail({ type: x.kind ? 'item' : 'plugin', key: x.key }, el) }, ...linkItems(x), ...removeItem(x)];
  const removeItem = (x) => (x.remove && !x.kind ? [{ label: t('pluginsPage.confirm.remove'), danger: true, icon: <IconTrash size={14} />, attrs: { 'data-pg-remove': x.key }, run: () => askRemove(x.remove) }] : []);
  // 줄 오른쪽 칸들 (줄·묶음 머리 공통): 바깥으로 · 지우기(전에 Acora에서 추가한 MCP) · 엔진 라벨 · 스위치 · …
  const tail = (x) => <>
    {x.manage && <Manage m={x.manage} data-pg-manage={x.key} />}
    {x.kind === 'connector' && x.remove && <button className="aw-btn pg-sm" data-pg-remove={x.key} title={t('pluginsPage.connector.removeTip')} onClick={(e) => { e.stopPropagation(); askRemove(x.remove); }}>{t('common.delete')}</button>}
    {showEng && <EngLabels ids={x.engines} engines={engines} linked={x.linked} />}
    <SwitchSlot x={x} engines={engines} on={x.on ?? x.enabled} disabled={!!busy} data-pg-toggle={x.key} onChange={(v) => toggle(x.key, x.toggle, v)} />
    <More {...moreProps(x.key, menuOf(x))} />
  </>;
  const row = (x, inGroup) => {
    const st = statusTag(x);
    return (
      <div key={x.key} className={`pg-row ${x.enabled ? '' : 'off'} ${inGroup ? 'pg-in' : ''}`} data-pg-row={x.key} data-kind={x.kind} data-name={x.name} data-enabled={String(x.enabled)} onClick={(e) => openDetail({ type: 'item', key: x.key }, e.currentTarget)}>
        <span className="pg-av">{x.name.slice(0, 1).toUpperCase()}</span>
        <div className="pg-main"><span className="am-name">{x.name}</span>
          <span className="pg-meta">{st && <span className={`pg-st ${st[0]}`} data-pg-status={x.status} title={x.error || undefined}>{st[1]}</span>}{x.local && <span className="pg-st" title={t('pluginsPage.badge.localTip')}>{t('pluginsPage.badge.local')}</span>}{sourceText(x, engines)}</span></div>
        {tail(x)}
      </div>
    );
  };
  const flip = (key) => setOpenGroups((s) => { const n = new Set(s); n.has(key) ? n.delete(key) : n.add(key); return n; });

  const d = sel && data ? detailOf(sel.target, { data, engines }) : null;
  const ctx = { engines, showEng, busy, onAdd: addFrom, onToggle: toggle, ME, onAsked: closeDetail, onError: setMsg };
  const dialogs = <>
    {adding && <AddPlugin onClose={() => setAdding(false)} onAdded={added} />}
    {confirm && <ConfirmRemove body={confirm} busy={busy === 'confirm'} msg={cMsg} onClose={() => setConfirm(null)} onOk={doConfirm} />}
  </>;
  if (d && sel.full) return (
    <div className="app-manage pg" data-plugins-page>
      {msg && <div className="am-err" data-pg-err>{msg}</div>}
      <DetailFull d={d} ctx={ctx} onBack={closeDetail} onSmall={() => setSel((v) => v && { ...v, full: false })} />
      {dialogs}
    </div>
  );

  return (
    <div className="app-manage pg" data-plugins-page onClick={() => setMore('')}>
      <div className="am-head"><h1>Plugins</h1><span className="am-fill" />
        <button className="ib bi-x pg-icon" data-pg-refresh title={t('pluginsPage.refresh')} disabled={loading} onClick={() => { load(true); loadBrowse(true); }}><IconRefresh size={15} /></button>
        <button className="aw-btn pri" data-pg-add title={t('pluginsPage.addTip')} onClick={() => setAdding(true)}><IconPlus size={14} />{t('common.add')}</button>
      </div>
      <div className="pg-bar">
        <label className="pg-search"><IconSearch size={14} /><input data-pg-search placeholder={t('pluginsPage.search')} value={search} onChange={(e) => setSearch(e.target.value)} /></label>
        <div className="aw-seg pg-seg" role="radiogroup" aria-label={t('pluginsPage.filter.kindLabel')}>{FILTERS.map(([k, t]) => <button key={k} role="radio" aria-checked={filter === k} className={filter === k ? 'on' : ''} data-pg-filter={k} onClick={() => setFilter(k)}>{t}</button>)}</div>
        {showEng && <div className="aw-seg pg-seg" role="radiogroup" aria-label={t('pluginsPage.filter.engineLabel')}>{[{ id: 'all', label: t('pluginsPage.filter.allEngines') }, ...engines].map((e) => <button key={e.id} role="radio" aria-checked={engine === e.id} className={engine === e.id ? 'on' : ''} data-pg-engine={e.id} onClick={() => setEngine(e.id)}>{e.label}</button>)}</div>}
      </div>
      {msg && <div className="am-err" data-pg-err>{msg}</div>}
      {engines.filter((e) => e.error).map((e) => <div key={e.id} className="am-err" data-pg-err={e.id}>{e.label}: {e.error}</div>)}
      {!data && !msg && <div className="am-muted">{t('common.loading')}</div>}

      {data && <section className="pg-sec" data-pg-section="inuse">
        <h2 className="pg-h2">{t('pluginsPage.section.inUse')}<span className="pg-count">{total}</span></h2>
        {showConn && <>
          <div className="pg-sub" data-pg-sub="connector">{t('pluginsPage.section.connectorsPrefix')}{connectors.length}
            {(checking || checked) && <span className="pg-checked" data-pg-checked title={t('pluginsPage.checked.tip')}>{checking ? t('pluginsPage.checked.checking') : t('pluginsPage.checked.ago', { ago: ago(checked) })}</span>}</div>
          {connectors.map((x) => row(x))}
        </>}
        {showSkill && <>
          <div className="pg-sub" data-pg-sub="skill">{t('pluginsPage.section.skills', { v: personal.length + nPluginSkills })}</div>
          {personal.length > 0 && <div className="pg-sub pg-sub2" data-pg-sub="personal">{t('pluginsPage.section.personal', { n: personal.length })}</div>}
          {personal.map((x) => row(x))}
          {groups.length > 0 && <div className="pg-sub pg-sub2" data-pg-sub="plugin">{t('pluginsPage.section.plugins', { nPluginSkills })}</div>}
          {groups.map(({ p, skills }) => {
            const open = openGroups.has(p.key) || (!!qs && skills.length > 0);
            return (
              <React.Fragment key={p.key}>
                <div className={`pg-grp ${p.enabled ? '' : 'off'}`} data-pg-group={p.key} data-name={p.name} data-open={String(open)} data-enabled={String(p.enabled)} role="button" tabIndex={0} aria-expanded={open}
                  onClick={() => flip(p.key)} onKeyDown={(e) => { if (e.key === 'Enter') flip(p.key); }}>
                  <IconChevron size={13} className={`pg-chev ${open ? 'open' : ''}`} />
                  <span className="pg-main pg-grp-main"><span className="am-name">{p.name}</span>{p.version && <span className="am-ver">{p.version}</span>}
                    {p.update && <button className="pg-st new" data-pg-update={p.key} disabled={!!busy} title={t('pluginsPage.update.tip')} onClick={(e) => { e.stopPropagation(); addFrom(p.key, { action: 'catalog-add', key: p.catalogKey }); }}>{busy === p.key ? t('pluginsPage.update.updating') : t('common.update')}</button>}
                    <span className="pg-c">{t('pluginsPage.card.skillsPrefix')}{p.skills.length}{p.mcp.length > 0 && ` · MCP ${p.mcp.length}`}{p.origin === 'acora' && t('pluginsPage.card.addedInAcora')}{!p.enabled && t('pluginsPage.card.off')}</span></span>
                  {tail(p)}
                </div>
                {open && skills.map((x) => row(x, true))}
              </React.Fragment>
            );
          })}
        </>}
      </section>}

      {browse && (browse.total > 0 || browse.refreshing) && <section className="pg-sec" data-pg-section="browse">
        <h2 className="pg-h2">{t('pluginsPage.section.browse')}<span className="pg-count">{browse.total}</span></h2>
        <div className="pg-grid">
          {browse.items.map((x) => (
            <div key={x.key} className="pg-card" data-pg-card={x.key} data-kind={x.kind} data-name={x.name} onClick={(e) => openDetail({ type: 'browse', item: x }, e.currentTarget)}>
              <span className="pg-av">{x.name.slice(0, 1).toUpperCase()}</span>
              <div className="pg-main"><span className="am-name">{x.name}</span>
                {x.description && <span className="pg-desc" title={x.description}>{x.description}</span>}
                <span className="pg-meta">{[KIND[x.kind], x.from].filter(Boolean).join(' · ')}</span></div>
              <div className="pg-act">
                {x.kind === 'connector' ? x.connect.map((c) => <button key={c.engine} className="aw-btn pg-sm" data-pg-connect={x.key} data-engine={c.engine} title={t('pluginsPage.connect.tip')} onClick={(e) => { e.stopPropagation(); openOut(c.url); }}>{t('pluginsPage.connect.in', { label: c.label })}<IconOpen size={12} /></button>)
                  : x.kind === 'mcp' ? <button className="aw-btn pg-sm" data-pg-card-open={x.key} title={t('pluginsPage.browse.openTip')} onClick={(e) => { e.stopPropagation(); openOut(x.link || hostOf(x.url)); }}>{t('common.open')}<IconOpen size={12} /></button>
                    : <button className="aw-btn pg-sm" data-pg-card-add={x.key} disabled={!!busy || !x.addable} title={x.addable ? t('pluginsPage.browse.addTip') : t('pluginsPage.browse.addDisabledTip')}
                      onClick={(e) => { e.stopPropagation(); addFrom(x.key, { action: 'catalog-add', key: x.key }); }}>{busy === x.key ? t('pluginsPage.add.adding') : t('common.add')}</button>}
              </div>
            </div>))}
        </div>
        {browse.total > browse.items.length && <button className="aw-btn pg-more" data-pg-browse-more onClick={() => setLimit((n) => n + 24)}>{t('common.more')}</button>}
      </section>}

      {d && <DetailPopup d={d} anchor={sel.anchor} ctx={ctx} onClose={closeDetail} onFull={() => setSel((v) => v && { ...v, full: true })} />}
      {dialogs}
    </div>
  );
}
