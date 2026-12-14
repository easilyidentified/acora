import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ChevronRight, CornerDownRight, ExternalLink, Globe, MoreHorizontal, Plus, RefreshCw, Search, Sparkles, Trash2, TriangleAlert, X } from 'lucide-react';
import { cn } from 'cn';
import { api } from '../slots/awUtil.js';
import { Tip } from '@/components/Tip';
import { ICB, RING, PAGE, PAGE_IN, H1, CHIP, BTN, BTN_PRI, BTN_DANGER, BACK, DLG, DLG_HEAD, DLG_BODY, INPUT } from '../slots/pageStyle.js';
import { msgOf, openOut, hostOf, KIND, statusTag, SwitchSlot, EngLabels, Manage, sourceText, StTag, Av, ST, ST_TONE } from './pluginParts.jsx';
import { detailOf, DetailPopup, DetailFull } from './PluginDetail.jsx';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 플러그인 화면 (시안 = Plugins 1·2·6·7번 장, docs/specs/engine-neutral-build-v1.md Q1 · 12-14 T9 시안 v3 부품, 기능 그대로 — 새 화면은 9b-6)
 * 열 때 = 새로 조회 (fresh, v19 U2) · 커넥터 줄 스위치 = 목록의 toggle (서버 이름을 아는 줄: 끄기 = 그 서버 금지 규칙 · 엔진 켜기 칸 줄 = 설정과 같은 값). 입력칸 + 메뉴(CapMenu.jsx)와 같은 목록·같은 길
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
const skippedText = (s = {}) => [s.hooks && t('pluginsPage.skipped.hooks', { hooks: s.hooks }), s.commands && t('pluginsPage.skipped.commands', { commands: s.commands }), s.agents && t('pluginsPage.skipped.agents', { agents: s.agents })].filter(Boolean).join(' · ');
// 'n분 전' (연결 상태를 확인한 때)
const ago = (iso) => { const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000)); return m < 1 ? t('pluginsPage.ago.justNow') : m < 60 ? t('pluginsPage.ago.minutes', { m }) : m < 1440 ? t('pluginsPage.ago.hours', { v: Math.floor(m / 60) }) : t('pluginsPage.ago.days', { v: Math.floor(m / 1440) }); };
const ERR = 'text-[12.5px] text-err';
const H2 = 'm-0 mb-1.5 flex items-center gap-2 text-[18px] font-bold tracking-[-.015em] text-ink';
const SUB = 'mt-3 mb-1 flex items-center gap-2.5 px-2 text-[12.5px] font-medium text-faint';
const SEG = cn(CHIP, 'aria-checked:bg-sel aria-checked:text-ink');
const SMALL = cn(BTN, 'h-7 px-2.5 text-[12px]');
const LINE = cn('flex cursor-pointer items-center gap-3 rounded-xl px-2 transition-colors snap hover:bg-hover', RING);
function Modal({ title, onClose, children, ...rest }) {
  return (
    <div data-k="bi-back" className={BACK} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={DLG} role="dialog" {...rest}>
        <div data-k="bi-head" className={DLG_HEAD}><b>{title}</b><Tip label={t('common.close')}><button type="button" data-k="ib bi-x" className={cn(ICB, 'size-8')} aria-label={t('common.close')} onClick={onClose}><X className="size-4" strokeWidth={1.8} /></button></Tip></div>
        {children}
      </div>
    </div>
  );
}
// 줄 오른쪽 … 메뉴
function More({ open, onOpen, onClose, items, moreAttrs }) {
  if (!items.length) return <span className="w-7 shrink-0" />;
  return (
    <span className="relative inline-flex shrink-0">
      <Tip label={t('common.more')}><button type="button" data-k="ib bi-x" className={ICB} aria-label={t('common.more')} aria-expanded={open} {...moreAttrs} onClick={(e) => { e.stopPropagation(); open ? onClose() : onOpen(); }}><MoreHorizontal className="size-4" strokeWidth={1.8} /></button></Tip>
      {open && <div data-k="pg-dd" className="absolute top-[calc(100%+4px)] right-0 z-30 flex w-[220px] flex-col rounded-xl bg-raise p-1.5 shadow-pop animate-in fade-in-0 zoom-in-95 snap" role="menu" onMouseLeave={onClose}>
        {items.map((m) => <Tip key={m.label} label={m.tip}><button type="button" role="menuitem" className={cn('flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13.5px] text-ink transition-colors hover:bg-hover [&_svg]:size-4 [&_svg]:text-sub', m.danger && 'text-err [&_svg]:text-err')} {...m.attrs} onClick={(e) => { e.stopPropagation(); const el = e.currentTarget.closest('[data-pg-row],[data-pg-group]'); onClose(); m.run(el); }}>{m.icon}{m.label}</button></Tip>)}
      </div>}
    </span>
  );
}
// 플러그인 안에 든 것 (스킬 · 커넥터(안 넣음) · 옮기지 않은 것) — 아이콘 + 툴팁
const TAG = 'inline-flex items-center gap-1 text-[11.5px] text-faint [&_svg]:size-3';
function Tags({ mcp = [], skills = [], skipped }) {
  const sk = skippedText(skipped);
  return <>
    {skills.length > 0 && <Tip label={t('pluginsPage.tag.skillsTitle', { skills: skills.join(', ') })}><span className={TAG} data-pg-tag="skills"><Sparkles />{skills.length}</span></Tip>}
    {mcp.length > 0 && <Tip label={t('pluginsPage.tag.connectorsTitle', { mcp: mcp.join(', ') })}><span className={TAG} data-pg-tag="mcp"><Globe />{mcp.length}</span></Tip>}
    {sk && <Tip label={t('pluginsPage.tag.skippedTitle', { sk })}><span className={TAG} data-pg-tag="skipped"><TriangleAlert /></span></Tip>}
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
      <div className={DLG_BODY}>
        <div className="flex items-center gap-2">
          <Tip label={t('pluginsPage.add.sourceTitle')}><input className={cn(INPUT, 'flex-1')} autoFocus data-pg-source placeholder={t('pluginsPage.add.sourcePlaceholder')} value={src}
            onChange={(e) => setSrc(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) load(); }} /></Tip>
          <button type="button" className={BTN_PRI} data-pg-load disabled={!src.trim() || !!busy} onClick={load}>{busy === 'load' ? t('common.loading') : t('pluginsPage.add.load')}</button>
        </div>
        {msg && <div data-k="am-err" className={ERR} data-pg-err>{msg}</div>}
        {found && <div className="flex max-h-[300px] flex-col overflow-auto rounded-xl bg-tint py-1">
          {found.items.length === 0 ? <div className="px-3 py-2.5 text-faint">{t('common.none')}</div> : found.items.map((it) => (
            <div key={it.name} className="flex items-center gap-2.5 px-3 py-2" data-pg-found={it.name}>
              <div data-k="pg-main" className="flex min-w-0 flex-1 flex-col gap-0.5"><div className="flex min-w-0 items-center gap-2"><span className="truncate font-medium">{it.name}</span>{it.version && <span className="text-[12px] text-faint tabular-nums">{it.version}</span>}
                {it.remote && <Tip label={it.remote}><span className={ST}>GitHub</span></Tip>}
                <Tags mcp={it.mcp.map((m) => m.name)} skills={it.skills.map((s) => s.name)} skipped={it.skipped} /></div>
                {it.description && <Tip label={it.description}><div className="truncate text-[12.5px] text-sub">{it.description}</div></Tip>}</div>
              <Tip label={it.error || t('common.add')}><button type="button" className={cn(BTN, 'bg-box')} data-pg-found-add={it.name} disabled={!!busy || !!it.error} onClick={() => add(it)}>{busy === it.name ? t('pluginsPage.add.adding') : t('common.add')}</button></Tip>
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
      <div className={DLG_BODY}>
        <code data-k="pg-target" className="block rounded-lg bg-tint px-3 py-2 font-mono text-[12px] break-all">{body.name}</code>
        {msg && <div data-k="am-err" className={ERR} data-pg-err>{msg}</div>}
        <div className="mt-2 flex justify-end gap-2"><button type="button" className={BTN} onClick={onClose}>{t('common.cancel')}</button>
          <button type="button" className={BTN_DANGER} data-pg-confirm-ok disabled={busy} onClick={onOk}>{busy ? t('pluginsPage.confirm.busy') : word}</button></div>
      </div>
    </Modal>
  );
}

export default function PluginsPage() {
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
  useEffect(() => { load(true); }, [load]); // 열 때 새로 조회 (v19 U2: 옛 목록을 보여 주지 않음. 엔진 연결 상태 · 둘러보기 목록 둘 다)
  // 엔진이 연결 상태를 확인하는 동안 = 끝날 때까지 다시 읽음
  const checking = !!data?.engines.some((e) => e.checking);
  useEffect(() => { if (!checking) return undefined; const t = setTimeout(() => load(), 2500); return () => clearTimeout(t); }, [checking, data, load]);

  // 둘러보기: 찾기·종류·개수가 바뀌면 다시 (찾기는 잠깐 기다렸다가). 목록을 새로 받는 동안은 끝날 때까지 다시 읽음
  const bq = `q=${encodeURIComponent(search.trim())}&kind=${filter}&limit=${limit}`;
  const loadBrowse = useCallback(async (fresh = false) => {
    try { const d = await api('GET', `/api/plugins/browse?${bq}${fresh ? '&fresh=1' : ''}`); if (alive.current) setBrowse(d); } catch (e) { if (alive.current) setBrowse((b) => ({ items: [], total: 0, refreshing: false, ...b, error: msgOf(e) })); } // 못 읽음 = 오류 한 줄 (사용 중은 그대로 보임)
  }, [bq]);
  const opened = useRef(false);
  useEffect(() => { const t = setTimeout(() => { loadBrowse(!opened.current); opened.current = true; }, 250); return () => clearTimeout(t); }, [loadBrowse]);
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
  const toggle = (key, targets, on) => act(key, { action: 'set-enabled', targets, on }); // 본문 모양 = pluginParts toggleCap과 같음 (입력칸 + 메뉴)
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
  const linkItems = (x) => (x.link?.engines || []).map((e) => ({ label: t('pluginsPage.link.useIn', { v: engines.find((g) => g.id === e.id)?.label || e.id }), icon: e.on ? <Check /> : <CornerDownRight />, tip: e.on ? t('pluginsPage.link.stopSharing') : t('pluginsPage.link.shareTip'),
    attrs: { 'data-pg-link': x.key, 'data-engine': e.id, 'data-on': String(e.on) }, run: () => act(x.key, { action: 'skill-link', path: x.link.path, engine: e.id, on: !e.on }) }));
  // … 메뉴 (kind가 있으면 사용 중 줄, 없으면 플러그인 묶음). 제거는 플러그인 묶음만 (전에 추가한 MCP는 줄의 [지우기])
  const menuOf = (x) => [{ label: t('pluginsPage.menu.details'), icon: <Search />, attrs: { 'data-pg-detail': x.key }, run: (el) => openDetail({ type: x.kind ? 'item' : 'plugin', key: x.key }, el) }, ...linkItems(x), ...removeItem(x)];
  const removeItem = (x) => (x.remove && !x.kind ? [{ label: t('pluginsPage.confirm.remove'), danger: true, icon: <Trash2 />, attrs: { 'data-pg-remove': x.key }, run: () => askRemove(x.remove) }] : []);
  // 줄 오른쪽 칸들 (줄·묶음 머리 공통): 바깥으로 · 지우기(전에 Acora에서 추가한 MCP) · 엔진 라벨 · 스위치 · …
  const tail = (x) => <>
    {x.manage && <Manage m={x.manage} data-pg-manage={x.key} />}
    {x.kind === 'connector' && x.remove && <Tip label={t('pluginsPage.connector.removeTip')}><button type="button" className={SMALL} data-pg-remove={x.key} onClick={(e) => { e.stopPropagation(); askRemove(x.remove); }}>{t('common.delete')}</button></Tip>}
    {showEng && <EngLabels ids={x.engines} engines={engines} linked={x.linked} />}
    <SwitchSlot x={x} engines={engines} on={x.on ?? x.enabled} disabled={!!busy} data-pg-toggle={x.key} onChange={(v) => toggle(x.key, x.toggle, v)} />
    <More {...moreProps(x.key, menuOf(x))} />
  </>;
  const press = (fn) => ({ tabIndex: 0, onClick: (e) => fn(e.currentTarget), onKeyDown: (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) fn(e.currentTarget); } });
  const row = (x, inGroup) => {
    const st = statusTag(x);
    return (
      <div key={x.key} data-k={x.enabled ? '' : 'off'} className={cn(LINE, 'min-h-[52px] py-1.5', inGroup && 'pl-[30px]')} data-pg-row={x.key} data-kind={x.kind} data-name={x.name} data-enabled={String(x.enabled)} {...press((el) => openDetail({ type: 'item', key: x.key }, el))}>
        <span className={cn('shrink-0', !x.enabled && 'opacity-45')}><Av name={x.name} /></span>
        <div data-k="pg-main" className={cn('flex min-w-0 flex-1 flex-col gap-0.5', !x.enabled && 'opacity-45')}><span className="truncate text-[14px] font-medium text-ink">{x.name}</span>
          <span data-k="pg-meta" className="flex min-w-0 items-center gap-1.5 truncate text-[12px] text-faint">{st && <StTag tag={st} tip={x.error} data-pg-status={x.status} />}{x.local && <Tip label={t('pluginsPage.badge.localTip')}><span className={ST}>{t('pluginsPage.badge.local')}</span></Tip>}{sourceText(x, engines)}</span></div>
        {tail(x)}
      </div>
    );
  };
  const flip = (key) => setOpenGroups((s) => { const n = new Set(s); n.has(key) ? n.delete(key) : n.add(key); return n; });

  const d = sel && data ? detailOf(sel.target, { data, engines }) : null;
  const ctx = { engines, showEng, busy, onAdd: addFrom, onToggle: toggle };
  const dialogs = <>
    {adding && <AddPlugin onClose={() => setAdding(false)} onAdded={added} />}
    {confirm && <ConfirmRemove body={confirm} busy={busy === 'confirm'} msg={cMsg} onClose={() => setConfirm(null)} onOk={doConfirm} />}
  </>;
  if (d && sel.full) return (
    <div className={PAGE} data-plugins-page>
      <div className={cn(PAGE_IN, 'max-w-[1040px] gap-3')}>
        {msg && <div data-k="am-err" className={ERR} data-pg-err>{msg}</div>}
        <DetailFull d={d} ctx={ctx} onBack={closeDetail} onSmall={() => setSel((v) => v && { ...v, full: false })} />
      </div>
      {dialogs}
    </div>
  );

  return (
    <div className={PAGE} data-plugins-page onClick={() => setMore('')}>
      <div className={cn(PAGE_IN, 'max-w-[1040px]')}>
        <div className="flex items-center gap-1"><h1 className={H1}>{t('term.plugins')}</h1>
          <Tip label={t('pluginsPage.refresh')}><button type="button" data-k="ib bi-x" className={cn(ICB, 'size-9')} data-pg-refresh aria-label={t('pluginsPage.refresh')} disabled={loading} onClick={() => { load(true); loadBrowse(true); }}><RefreshCw className="size-[17px]" strokeWidth={1.8} /></button></Tip>
          <Tip label={t('pluginsPage.addTip')}><button type="button" className={cn(BTN_PRI, 'ml-1')} data-pg-add onClick={() => setAdding(true)}><Plus className="size-4" strokeWidth={2} />{t('common.add')}</button></Tip>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <label className="flex h-9 min-w-[200px] flex-1 items-center gap-2 rounded-full bg-tint px-3.5 transition-shadow focus-within:shadow-input"><Search className="size-4 text-faint" strokeWidth={1.9} /><input data-pg-search aria-label={t('pluginsPage.search')} placeholder={t('pluginsPage.search')} value={search} onChange={(e) => setSearch(e.target.value)} className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-faint" /></label>
          <div className="flex gap-1" role="radiogroup" aria-label={t('pluginsPage.filter.kindLabel')}>{FILTERS.map(([k, w]) => <button key={k} type="button" role="radio" aria-checked={filter === k} data-k={filter === k ? 'on' : ''} className={SEG} data-pg-filter={k} onClick={() => setFilter(k)}>{w}</button>)}</div>
          {showEng && <div className="flex gap-1" role="radiogroup" aria-label={t('pluginsPage.filter.engineLabel')}>{[{ id: 'all', label: t('pluginsPage.filter.allEngines') }, ...engines].map((e) => <button key={e.id} type="button" role="radio" aria-checked={engine === e.id} data-k={engine === e.id ? 'on' : ''} className={SEG} data-pg-engine={e.id} onClick={() => setEngine(e.id)}>{e.label}</button>)}</div>}
        </div>
        {msg && <div data-k="am-err" className={cn(ERR, 'mt-3')} data-pg-err>{msg}</div>}
        {engines.filter((e) => e.error).map((e) => <div key={e.id} data-k="am-err" className={cn(ERR, 'mt-3')} data-pg-err={e.id}>{e.label}: {e.error}</div>)}
        {!data && !msg && <div className="mt-6 text-[13.5px] text-faint">{t('common.loading')}</div>}

        {data && <section className="mt-8 flex flex-col" data-pg-section="inuse">
          <h2 className={H2}>{t('pluginsPage.section.inUse')}<span data-k="pg-count" className="font-medium text-faint tabular-nums">{total}</span></h2>
          {showConn && <>
            <div className={SUB} data-pg-sub="connector">{t('pluginsPage.section.connectorsPrefix')}{connectors.length}
              {(checking || checked) && <Tip label={t('pluginsPage.checked.tip')}><span className="font-normal" data-pg-checked>{checking ? t('pluginsPage.checked.checking') : t('pluginsPage.checked.ago', { ago: ago(checked) })}</span></Tip>}</div>
            {connectors.map((x) => row(x))}
          </>}
          {showSkill && <>
            <div className={SUB} data-pg-sub="skill">{t('pluginsPage.section.skills', { v: personal.length + nPluginSkills })}</div>
            {personal.length > 0 && <div className={cn(SUB, 'mt-1.5 pl-4')} data-pg-sub="personal">{t('pluginsPage.section.personal', { n: personal.length })}</div>}
            {personal.map((x) => row(x))}
            {groups.length > 0 && <div className={cn(SUB, 'mt-1.5 pl-4')} data-pg-sub="plugin">{t('pluginsPage.section.plugins', { nPluginSkills })}</div>}
            {groups.map(({ p, skills }) => {
              const open = openGroups.has(p.key) || (!!qs && skills.length > 0);
              return (
                <React.Fragment key={p.key}>
                  <div data-k={p.enabled ? '' : 'off'} className={cn(LINE, 'min-h-11 py-1 text-[13.5px]')} data-pg-group={p.key} data-name={p.name} data-open={String(open)} data-enabled={String(p.enabled)} role="button" aria-expanded={open} {...press(() => flip(p.key))}>
                    <ChevronRight className={cn('size-4 shrink-0 text-faint transition-transform snap', open && 'rotate-90')} strokeWidth={1.9} />
                    <span data-k="pg-main" className={cn('flex min-w-0 flex-1 items-center gap-2', !p.enabled && 'opacity-45')}><span className="truncate font-medium text-ink">{p.name}</span>{p.version && <span className="text-[12px] text-faint tabular-nums">{p.version}</span>}
                      {p.update && <Tip label={t('pluginsPage.update.tip')}><button type="button" className={cn(ST, ST_TONE.new, RING)} data-pg-update={p.key} disabled={!!busy} onClick={(e) => { e.stopPropagation(); addFrom(p.key, { action: 'catalog-add', key: p.catalogKey }); }}>{busy === p.key ? t('pluginsPage.update.updating') : t('common.update')}</button></Tip>}
                      <span data-k="pg-c" className="truncate text-[12px] text-faint">{t('pluginsPage.card.skillsPrefix')}{p.skills.length}{p.mcp.length > 0 && ` · MCP ${p.mcp.length}`}{p.origin === 'acora' && t('pluginsPage.card.addedInAcora')}{!p.enabled && t('pluginsPage.card.off')}</span></span>
                    {tail(p)}
                  </div>
                  {open && skills.map((x) => row(x, true))}
                </React.Fragment>
              );
            })}
          </>}
        </section>}

        {browse && (browse.total > 0 || browse.refreshing || browse.error) && <section className="mt-10 flex flex-col" data-pg-section="browse">
          <h2 className={H2}>{t('pluginsPage.section.browse')}<span data-k="pg-count" className="font-medium text-faint tabular-nums">{browse.total}</span></h2>
          {browse.error && !browse.refreshing && <div data-k="am-err" className={ERR} data-pg-browse-err>{browse.error}</div>}
          <div className="grid grid-cols-2 gap-x-6 gap-y-1 max-[760px]:grid-cols-1">
            {browse.items.map((x) => (
              <div key={x.key} className={cn(LINE, 'items-start px-3 py-3')} data-pg-card={x.key} data-kind={x.kind} data-name={x.name} {...press((el) => openDetail({ type: 'browse', item: x }, el))}>
                <Av name={x.name} />
                <div data-k="pg-main" className="flex min-w-0 flex-1 flex-col gap-0.5"><span className="truncate text-[14px] font-medium text-ink">{x.name}</span>
                  {x.description && <Tip label={x.description}><span className="truncate text-[13px] text-sub">{x.description}</span></Tip>}
                  <span data-k="pg-meta" className="truncate text-[12px] text-faint">{[KIND[x.kind], x.from].filter(Boolean).join(' · ')}</span></div>
                <div data-k="pg-act" className="flex shrink-0 flex-col items-end gap-1.5">
                  {x.kind === 'connector' ? x.connect.map((c) => <Tip key={c.engine} label={t('pluginsPage.connect.tip')}><button type="button" className={SMALL} data-pg-connect={x.key} data-engine={c.engine} onClick={(e) => { e.stopPropagation(); openOut(c.url); }}>{t('pluginsPage.connect.in', { label: c.label })}<ExternalLink className="size-3" strokeWidth={1.9} /></button></Tip>)
                    : x.kind === 'mcp' ? <Tip label={t('pluginsPage.browse.openTip')}><button type="button" className={SMALL} data-pg-card-open={x.key} onClick={(e) => { e.stopPropagation(); openOut(x.link || hostOf(x.url)); }}>{t('common.open')}<ExternalLink className="size-3" strokeWidth={1.9} /></button></Tip>
                      : <Tip label={x.addable ? t('pluginsPage.browse.addTip') : t('pluginsPage.browse.addDisabledTip')}><button type="button" className={SMALL} data-pg-card-add={x.key} disabled={!!busy || !x.addable}
                        onClick={(e) => { e.stopPropagation(); addFrom(x.key, { action: 'catalog-add', key: x.key }); }}>{busy === x.key ? t('pluginsPage.add.adding') : t('common.add')}</button></Tip>}
                </div>
              </div>))}
          </div>
          {browse.total > browse.items.length && <button type="button" className={cn(BTN, 'mt-4 self-center')} data-pg-browse-more onClick={() => setLimit((n) => n + 24)}>{t('common.more')}</button>}
        </section>}
      </div>

      {d && <DetailPopup d={d} anchor={sel.anchor} ctx={ctx} onClose={closeDetail} onFull={() => setSel((v) => v && { ...v, full: true })} />}
      {dialogs}
    </div>
  );
}
