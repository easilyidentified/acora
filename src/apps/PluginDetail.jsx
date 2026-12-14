import React, { useEffect, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import { MD_PLUGINS, CodeBlock } from '../md.jsx';
import { ArrowLeft, ExternalLink, Maximize2, Minimize2 } from 'lucide-react';
import { cn } from 'cn';
import { api } from '../slots/awUtil.js';
import { Tip } from '@/components/Tip';
import { ICB, RING } from '../slots/pageStyle.js';
import { KIND, statusTag, sourceText, switchTitle, openOut, hostOf, Switch, EngLabels, Out, Manage, StTag, Av, ST, ST_TONE } from './pluginParts.jsx';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 자세히 보기 (시안 = Plugins 3·4·6번 장, Q3 · 12-14 T9 시안 v3 모양): 줄 가까이 뜨는 작은 창(360px, 바탕 가림 없음) → [전체 화면]
 * 내용 한 벌 detailOf(): 사용 중 줄(item) · 플러그인 묶음(plugin) · 둘러보기 카드(browse)를 같은 모양으로. 작은 창과 전체 화면이 같은 내용을 그림
 *   들어 있는 것 = MCP(주소·명령) · 스킬 · 엔진 전용(명령·훅 개수, 다른 엔진에 안 넣음). 둘러보기 플러그인은 열 때 받아서 보여 줌 (POST /api/plugins/contents)
 *   커넥터 (12-01 단순화) = 엔진이 알려 준 것 그대로: 이름·주소·상태 + [<엔진>에서 관리] (바깥 브라우저). 스위치·권한 탭 없음 (연결·도구 권한은 엔진 앱에서, 도구별 허용 = 대화 승인 카드 '다시 묻지 않음')
 *   커넥터 도구 (12-01 A, 시안 1번 장) = 줄의 tools (엔진이 마지막으로 알려 준 이름 그대로: 상태 확인 · 대화 세션, 12-02 C3): 들어 있는 것 아래 '도구 n' + 칩 8개 · [+n] = 같은 칸에서 모두 (칸 안 스크롤). 없으면 칸 없음
 *   Acora에 넣는 플러그인(둘러보기 · Acora에서 추가한 것)의 MCP = '커넥터 · 엔진에서' 한 줄 (Acora에 넣지 않음). 둘러보기의 레지스트리 MCP = [열기] (저장소·홈페이지)
 *   둘러보기의 추천 커넥터 = 엔진 계정마다 [연결] (계정 화면, 바깥 브라우저)
 * selector: [data-pg-pop=<key>] [data-pg-pop-full] [data-pg-full=<key>] [data-pg-back] [data-pg-small] [data-pg-inc] [data-pg-inc-row=<칸>] [data-pg-conn=<엔진>] [data-pg-conn-open=<엔진>]
 *   [data-pg-tools] [data-pg-tools-lbl] [data-pg-tool] [data-pg-tools-more]
 *   [data-pg-d-add] [data-pg-d-open] [data-pg-d-manage] [data-pg-d-toggle] [data-pg-d-link] [data-pg-side=<칸>]
 */
const ghLink = (src) => { const m = String(src || '').match(/^github:([\w.-]+\/[\w.-]+)/); return m ? `https://github.com/${m[1]}` : ''; };
const onlyText = (o = {}) => [o.commands && t('pluginDetail.only.commands', { commands: o.commands }), o.hooks && t('pluginDetail.only.hooks', { hooks: o.hooks }), o.agents && t('pluginDetail.only.agents', { agents: o.agents })].filter(Boolean).join(' · ');
const mcpRows = (list) => list.flatMap((m) => [{ k: m.k || 'MCP', v: m.name, tag: m.tag || null }, ...(m.url ? [{ k: t('pluginDetail.mcp.url'), v: m.url, mono: true }] : m.command ? [{ k: t('pluginDetail.mcp.command'), v: m.command, mono: true }] : [])]);
// conn = Acora에 넣지 않는 MCP (이름들 또는 'n개'): 커넥터는 엔진에서
const packRows = ({ mcp = [], conn = '', skills, only }) => [...mcpRows(mcp), ...(conn ? [{ k: t('pluginDetail.rows.connector'), v: t('pluginDetail.rows.connectorInEngine', { conn }), title: t('pluginDetail.rows.connectorTip') }] : []), ...(skills.length ? [{ k: t('pluginDetail.rows.skills'), v: skills.join(' · ') }] : []),
  ...(onlyText(only) ? [{ k: t('pluginDetail.rows.engineOnly'), v: onlyText(only), title: t('pluginDetail.rows.engineOnlyTip') }] : [])];

// 대상 → 보여 줄 내용 (없어졌으면 null). t = {type:'item'|'plugin', key} | {type:'browse', item, contents?, loading?, error?}
export function detailOf(t_, { data, engines }) {
  const label = (id) => engines.find((e) => e.id === id)?.label || id;
  if (t_.type === 'browse') {
    const x = t_.item, base = { key: x.key, name: x.name, meta: [KIND[x.kind], x.from].filter(Boolean).join(' · '), description: x.description, from: x.from ? [x.from] : [], version: x.version, links: x.link ? [{ label: 'GitHub', url: x.link }] : [], engines: engines.map((e) => e.id) };
    if (x.kind === 'connector') return { ...base, engines: [], conn: x.connect.map((c) => ({ engine: c.engine, label: label(c.engine), account: c.label, url: c.url })) };
    if (x.kind === 'mcp') return { ...base, engines: [], inc: mcpRows([{ name: x.name, url: x.url }]), open: x.link || hostOf(x.url) };
    const c = t_.contents;
    return { ...base, add: { key: x.key, addable: x.addable, body: { action: 'catalog-add', key: x.key } }, inc: c ? packRows({ conn: c.mcp.map((m) => m.name).join(' · '), skills: c.skills.map((s) => s.name), only: c.skipped }) : null, incNote: t_.loading ? t('common.loading') : t_.error || '' };
  }
  if (t_.type === 'plugin') {
    const p = data?.plugins.find((x) => x.key === t_.key); if (!p) return null;
    const rows = data.items.filter((x) => x.kind === 'connector' && x.plugin?.key === p.key);
    const mcp = p.mcp.map((m) => ({ ...m, tag: statusTag(rows.find((x) => x.name === m.name) || {}) }));
    return { key: p.key, name: p.name, meta: [p.origin === 'acora' ? t('pluginDetail.meta.addedInAcora') : p.origin === 'account' ? t('pluginDetail.meta.account', { v: p.manage?.label || '' }) : '', t('pluginDetail.meta.plugin'), !p.enabled && t('common.off')].filter(Boolean).join(' · '), description: p.description,
      inc: packRows({ mcp, conn: p.only.mcp ? t('pluginDetail.meta.mcpCount', { mcp: p.only.mcp }) : '', skills: p.skills, only: p.only }), from: [p.source].filter(Boolean), version: p.version, links: ghLink(p.source) ? [{ label: 'GitHub', url: ghLink(p.source) }] : [], engines: p.engines,
      toggle: p.toggle, on: p.enabled, manage: p.manage, update: p.update ? p.catalogKey : '' };
  }
  const x = data?.items.find((i) => i.key === t_.key); if (!x) return null;
  const base = { key: x.key, name: x.name, meta: sourceText(x, engines), description: x.description, engines: x.engines, linked: x.linked || [], toggle: x.toggle, on: x.on ?? x.enabled, manage: x.manage, from: [], version: '', links: [] };
  if (x.kind === 'connector') return { ...base, inc: mcpRows([{ k: x.origin === 'account' ? t('pluginDetail.rows.connector') : 'MCP', name: x.name, url: x.url, command: x.command, tag: statusTag(x) }]), error: x.status === 'failed' ? x.error : '',
    tools: x.tools?.length ? { list: x.tools, title: t('pluginDetail.tools.title', { label: label(x.engines[0]), josa: josa(label(x.engines[0])) }) } : null };
  return { ...base, inc: x.path ? [{ k: t('common.folder'), v: x.path, mono: true }] : [], skill: x.kind === 'skill' && x.path ? x.key : '' };
}


// 받침 있으면 '이', 없으면 '가' (한글 끝 글자만 봄. 'Claude'·'Codex' 같은 영문 = '가')
const josa = (w) => { const c = String(w).charCodeAt(String(w).length - 1) - 0xac00; return c >= 0 && c < 11172 && c % 28 ? t('pluginDetail.josa.i') : t('pluginDetail.josa.ga'); };
const LBL = 'mb-1.5 text-[12.5px] font-medium text-faint';
const H2 = 'm-0 mb-2 text-[15px] font-bold text-ink';
const P = 'm-0 text-[14px] leading-[1.7] text-ink-2';
const ERR = 'text-[12.5px] text-err';
// 커넥터 도구: 이름표 '도구 n'(툴팁 = 어디서 온 것) + 칩 (툴팁 = 도구 설명). 처음 8개, [+n] = 같은 칸에서 모두
const TOOLS_FIRST = 8;
function Tools({ t: t_ }) {
  const [all, setAll] = useState(false);
  const rest = t_.list.length - TOOLS_FIRST, shown = all || rest <= 0 ? t_.list : t_.list.slice(0, TOOLS_FIRST);
  return <div data-pg-tools><Tip label={t_.title}><div className={cn(LBL, 'w-fit')} data-pg-tools-lbl>{t('pluginDetail.tools.label')}<span className="font-normal">{t_.list.length}</span></div></Tip>
    <div data-k="pg-tools" className="flex max-h-[132px] flex-wrap gap-1.5 overflow-y-auto">{shown.map((x, i) => <Tip key={i} label={x.description}><span className="rounded-md bg-tint px-2 py-0.5 font-mono text-[12px] text-ink" data-pg-tool>{x.name}</span></Tip>)}
      {!all && rest > 0 && <Tip label={t('pluginDetail.tools.showAll')}><button type="button" className={cn('rounded-md px-2 py-0.5 text-[12px] text-sub transition-colors hover:bg-hover hover:text-ink', RING)} data-pg-tools-more onClick={() => setAll(true)}>+{rest}</button></Tip>}</div></div>;
}
// 들어 있는 것 (칸 이름 · 값 · 상태). 선 대신 밝기: 옅은 바탕 한 칸
function Inc({ d, big }) {
  const box = 'flex flex-col rounded-xl bg-tint py-1';
  if (d.inc === null) return <div data-k="pg-inc" className={box} data-pg-inc><div data-k="pg-inc-row" className="flex min-h-9 items-center px-3 text-[13px] text-faint">{d.incNote}</div></div>;
  if (!d.inc?.length) return null;
  return <div data-k="pg-inc" className={box} data-pg-inc>{d.inc.map((r, i) => (
    <Tip key={i} label={r.title || r.v}><div data-k="pg-inc-row" className={cn('flex min-h-9 items-center gap-2 px-3 text-[13px] text-ink', big && 'min-h-11 px-4')} data-pg-inc-row={r.k}>
      <span className={cn('shrink-0 text-[12px] text-faint', big ? 'w-24' : 'w-16')}>{r.k}</span><span className={cn('min-w-0 flex-1 truncate', r.mono && 'font-mono text-[12px] text-sub')}>{r.v}</span>{r.tag && <StTag tag={r.tag} />}</div></Tip>))}</div>;
}
// 둘러보기의 추천 커넥터: 엔진 계정마다 [연결]
function Conn({ d }) {
  return <div data-k="pg-inc" className="flex flex-col rounded-xl bg-tint py-1" data-pg-inc>{d.conn.map((c) => (
    <div key={c.engine} data-k="pg-inc-row" className="flex min-h-9 items-center gap-2 px-3 text-[13px] text-ink" data-pg-conn={c.engine}><span className="w-16 shrink-0 text-[12px] text-faint">{c.label}</span><span className="min-w-0 flex-1 truncate">{t('pluginDetail.conn.account', { account: c.account })}</span>
      <Out data-pg-conn-open={c.engine} title={t('pluginDetail.conn.connectTip', { account: c.account })} onClick={() => openOut(c.url)}>{t('pluginDetail.conn.connect')}</Out></div>))}</div>;
}
// 머리 오른쪽·아래 버튼: 추가 · 스위치 · 엔진·계정에서 관리 · 열기
const ADD = cn('inline-flex h-8 shrink-0 items-center rounded-full bg-primary px-3.5 text-[13px] font-semibold text-primary-foreground transition-opacity snap disabled:opacity-40', RING);
function Acts({ d, ctx }) {
  const { engines, busy, onAdd, onToggle } = ctx;
  return <>
    {d.manage && <Manage m={d.manage} data-pg-d-manage />}
    {d.open && <Out data-pg-d-open title={t('pluginDetail.acts.openTip')} onClick={() => openOut(d.open)}>{t('common.open')}</Out>}
    {d.update && <Tip label={t('pluginDetail.acts.updateTip')}><button type="button" className={cn(ST, ST_TONE.new, RING)} data-pg-d-update disabled={!!busy} onClick={() => onAdd(d.key, { action: 'catalog-add', key: d.update })}>{busy === d.key ? t('pluginDetail.acts.updating') : t('common.update')}</button></Tip>}
    {d.toggle && <Switch on={d.on} disabled={!!busy} title={switchTitle(d.toggle, engines)} data-pg-d-toggle onChange={(v) => onToggle(d.key, d.toggle, v)} />}
    {d.add && <Tip label={d.add.addable ? t('pluginDetail.acts.addTip') : t('pluginDetail.acts.addOnlyGithub')}><button type="button" className={ADD} data-pg-d-add disabled={!!busy || !d.add.addable} onClick={() => onAdd(d.key, d.add.body)}>{busy === d.key ? t('pluginDetail.acts.adding') : t('common.add')}</button></Tip>}
  </>;
}
const Links = ({ d }) => d.links.map((l) => <a key={l.url} className="inline-flex items-center gap-1 text-[13px] text-sub no-underline hover:text-ink" data-pg-d-link href={l.url} onClick={(e) => { e.preventDefault(); openOut(l.url); }}>{l.label}<ExternalLink className="size-3" strokeWidth={1.9} /></a>);

// 작은 창: 누른 줄 가까이 (아래가 모자라면 위로). 바깥을 누르거나 Esc·스크롤하면 닫힘
export function DetailPopup({ d, anchor, ctx, onClose, onFull }) {
  const ref = useRef(null);
  useEffect(() => {
    const inside = (t) => ref.current?.contains(t);
    const down = (e) => { if (!inside(e.target)) onClose(); };
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    const scroll = (e) => { if (!inside(e.target)) onClose(); };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key); window.addEventListener('scroll', scroll, true);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); window.removeEventListener('scroll', scroll, true); };
  }, [onClose]);
  const W = 360, vw = window.innerWidth, vh = window.innerHeight, below = vh - anchor.bottom > 340 || anchor.top < 340;
  const top = Math.min(anchor.bottom + 4, vh - 120);
  const style = { left: Math.max(8, Math.min(anchor.left + 44, vw - W - 8)), ...(below ? { top, maxHeight: vh - top - 8 } : { bottom: vh - anchor.top + 4, maxHeight: anchor.top - 12 }) }; // 창 밖으로 안 나감 (넘치면 안에서 스크롤)
  return (
    <div className="fixed z-50 flex max-h-[calc(100vh-16px)] w-[360px] flex-col gap-3 overflow-auto rounded-2xl bg-raise p-4 text-ink shadow-pop animate-in fade-in-0 zoom-in-95 snap" ref={ref} role="dialog" aria-label={d.name} data-pg-pop={d.key} style={style} onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-2.5"><Av name={d.name} />
        <div data-k="pg-main" className="flex min-w-0 flex-1 flex-col"><span className="truncate text-[15px] font-bold">{d.name}</span><span data-k="pg-meta" className="truncate text-[12px] text-faint">{d.meta}</span></div>
        <Tip label={t('pluginDetail.popup.fullScreen')}><button type="button" data-k="ib bi-x" className={cn(ICB, 'size-8')} data-pg-pop-full aria-label={t('pluginDetail.popup.fullScreen')} onClick={onFull}><Maximize2 className="size-4" strokeWidth={1.8} /></button></Tip></div>
      {d.description && <p data-k="pg-p" className="m-0 text-[13px] leading-[1.6] text-ink-2">{d.description}</p>}
      {d.error && <div data-k="am-err" className={ERR}>{d.error}</div>}
      {d.conn ? <div><div className={LBL}>{t('pluginDetail.conn.connect')}</div><Conn d={d} /></div> : (d.inc === null || d.inc?.length > 0) && <div><div className={LBL}>{t('pluginDetail.popup.contents')}</div><Inc d={d} /></div>}
      {d.tools && <Tools key={d.key} t={d.tools} />}
      {ctx.showEng && d.engines.length > 0 && <div><div className={LBL}>{d.add ? t('pluginDetail.popup.addTo') : t('pluginDetail.popup.usedIn')}</div><EngLabels ids={d.engines} engines={ctx.engines} linked={d.linked} /></div>}
      <div className="flex min-h-8 items-center gap-2"><Links d={d} /><span className="flex-1" /><Acts d={d} ctx={ctx} /></div>
    </div>
  );
}

// 스킬 전문 (SKILL.md 본문, 머리말 뺌) · 못 읽으면 설명 한 줄 + 한 줄 오류
function SkillText({ k, fallback }) {
  const [s, setS] = useState({ text: null, error: '' });
  useEffect(() => { let live = true; api('GET', `/api/plugins/skill-text?key=${encodeURIComponent(k)}`).then((r) => live && setS(r.ok ? { text: r.text, error: '' } : { text: '', error: r.error || t('pluginDetail.skillText.readFail') })).catch((e) => live && setS({ text: '', error: e.message })); return () => { live = false; }; }, [k]);
  if (s.text === null) return <p data-k="pg-p" className={cn(P, 'text-faint')}>{t('common.loading')}</p>;
  if (!s.text) return <>{fallback && <p data-k="pg-p" className={P}>{fallback}</p>}{s.error && <div data-k="am-err" className={ERR}>{s.error}</div>}</>;
  return <div data-k="cm-md" className="md-text text-[14px] leading-[1.7] text-ink [overflow-wrap:anywhere]" data-pg-skilltext><Markdown remarkPlugins={MD_PLUGINS} components={{ pre: CodeBlock }}>{s.text}</Markdown></div>;
}
// 전체 화면: 머리 + 두 칸 (내용 · 옆 정보)
export function DetailFull({ d, ctx, onBack, onSmall }) {
  const side = [[t('pluginDetail.full.source'), d.from.length > 0 && d.from.map((f) => <span key={f} className={ST}>{f}</span>)], [d.add ? t('pluginDetail.popup.addTo') : t('pluginDetail.popup.usedIn'), ctx.showEng && d.engines.length > 0 && <EngLabels ids={d.engines} engines={ctx.engines} linked={d.linked} />],
    [t('pluginDetail.full.version'), d.version], [t('common.more'), d.links.length > 0 && <Links d={d} />]].filter(([, v]) => v);
  return (
    <div className="flex flex-col gap-5" data-pg-full={d.key}>
      <div className="-ml-2 flex"><button type="button" className={cn('flex h-8 items-center gap-1.5 rounded-lg px-2 text-[13.5px] font-medium text-sub transition-colors hover:bg-hover hover:text-ink', RING)} data-pg-back onClick={onBack}><ArrowLeft className="size-4" strokeWidth={1.9} />{t('term.plugins')}</button></div>
      <div className="flex items-center gap-3"><Av name={d.name} big />
        <div data-k="pg-main" className="flex min-w-0 flex-1 flex-col"><h1 className="m-0 truncate text-[24px] font-bold tracking-[-.02em] text-ink">{d.name}</h1><span data-k="pg-meta" className="truncate text-[14px] text-faint">{d.meta}</span></div>
        {ctx.showEng && !d.add && d.engines.length > 0 && <EngLabels ids={d.engines} engines={ctx.engines} linked={d.linked} />}<Acts d={d} ctx={ctx} />
        <Tip label={t('pluginDetail.full.smallTip')}><button type="button" data-k="ib bi-x" className={cn(ICB, 'size-8')} data-pg-small aria-label={t('pluginDetail.full.smallTip')} onClick={onSmall}><Minimize2 className="size-4" strokeWidth={1.8} /></button></Tip></div>
      <div className="grid grid-cols-[minmax(0,1fr)_280px] items-start gap-12 max-[760px]:grid-cols-1">
        <div className="flex min-w-0 flex-col gap-6">
          {d.skill ? <SkillText k={d.skill} fallback={d.description} /> : d.description && <p data-k="pg-p" className={P}>{d.description}</p>}
          {d.error && <div data-k="am-err" className={ERR}>{d.error}</div>}
          {d.conn ? <div><h2 className={H2}>{t('pluginDetail.conn.connect')}</h2><Conn d={d} /></div> : (d.inc === null || d.inc?.length > 0) && <div><h2 className={H2}>{t('pluginDetail.popup.contents')}</h2><Inc d={d} big /></div>}
          {d.tools && <Tools key={d.key} t={d.tools} />}
        </div>
        <aside className="flex flex-col gap-4">{side.map(([k, v]) => <div key={k} data-pg-side={k}><div className={LBL}>{k}</div><div data-k="pg-side-v" className="flex flex-wrap items-center gap-1.5 text-[14px] break-all text-ink">{v}</div></div>)}</aside>
      </div>
    </div>
  );
}
