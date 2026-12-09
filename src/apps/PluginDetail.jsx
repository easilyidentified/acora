import React, { useEffect, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import { MD_PLUGINS, CodeBlock } from '../md.jsx';
import '../slots/chatMessage.css'; // 마크다운 모양 = 대화 글과 같은 것 (cm-md: 표·코드·목록)
import { api } from '../slots/awUtil.js';
import { IconExpand, IconBack, IconFit, IconOpen, IconChat } from '../slots/icons.jsx';
import ConvPicker, { attachTo } from '../slots/ConvPicker.jsx';
import { KIND, statusTag, sourceText, switchTitle, openOut, hostOf, Switch, EngLabels, Out, Manage } from './pluginParts.jsx';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 자세히 보기 (시안 = Plugins 3·4·6번 장, Q3): 줄 가까이 뜨는 작은 창(360px, 바탕 가림 없음) → [전체 화면]
 * 내용 한 벌 detailOf(): 사용 중 줄(item) · 플러그인 묶음(plugin) · 둘러보기 카드(browse)를 같은 모양으로. 작은 창과 전체 화면이 같은 내용을 그림
 *   들어 있는 것 = MCP(주소·명령) · 스킬 · 엔진 전용(명령·훅 개수, 다른 엔진에 안 넣음). 둘러보기 플러그인은 열 때 받아서 보여 줌 (POST /api/plugins/contents)
 *   커넥터 (12-01 단순화) = 엔진이 알려 준 것 그대로: 이름·주소·상태 + [<엔진>에서 관리] (바깥 브라우저). 스위치·권한 탭 없음 (연결·도구 권한은 엔진 앱에서, 도구별 허용 = 대화 승인 카드 '다시 묻지 않음')
 *   커넥터 도구 (12-01 A, 시안 1번 장) = 줄의 tools (엔진이 마지막으로 알려 준 이름 그대로: 상태 확인 · 대화 세션, 12-02 C3): 들어 있는 것 아래 '도구 n' + 칩 8개 · [+n] = 같은 칸에서 모두 (칸 안 스크롤). 없으면 칸 없음
 *   Acora에 넣는 플러그인(둘러보기 · Acora에서 추가한 것)의 MCP = '커넥터 · 엔진에서' 한 줄 (Acora에 넣지 않음). 둘러보기의 레지스트리 MCP = [열기] (저장소·홈페이지)
 *   둘러보기의 추천 커넥터 = 엔진 계정마다 [연결] (계정 화면, 바깥 브라우저)
 * [Ask] (R5): 링크(저장소·홈페이지)가 있는 항목만. 누르면 'agent → 대화' 고르기(src/slots/ConvPicker.jsx) → 고른 대화를 열고 입력칸에 "<링크> 이게 뭐야? 설치는 어떻게 해?"를 놓음 (붙이는 길 acora:attach 그대로, 보내지는 않음)
 * selector: [data-pg-pop=<key>] [data-pg-pop-full] [data-pg-full=<key>] [data-pg-back] [data-pg-small] [data-pg-inc] [data-pg-inc-row=<칸>] [data-pg-conn=<엔진>] [data-pg-conn-open=<엔진>]
 *   [data-pg-tools] [data-pg-tools-lbl] [data-pg-tool] [data-pg-tools-more]
 *   [data-pg-d-add] [data-pg-d-open] [data-pg-d-manage] [data-pg-d-toggle] [data-pg-d-link] [data-pg-ask-slot] [data-pg-ask] [data-pg-side=<칸>]
 */
const ghLink = (src) => { const m = String(src || '').match(/^github:([\w.-]+\/[\w.-]+)/); return m ? `https://github.com/${m[1]}` : ''; };
const onlyText = (o = {}) => [o.commands && t('pluginDetail.only.commands', { commands: o.commands }), o.hooks && t('pluginDetail.only.hooks', { hooks: o.hooks }), o.agents && `agent ${o.agents}`].filter(Boolean).join(' · ');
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
// 커넥터 도구: 이름표 '도구 n'(툴팁 = 어디서 온 것) + 칩 (툴팁 = 도구 설명). 처음 8개, [+n] = 같은 칸에서 모두
const TOOLS_FIRST = 8;
function Tools({ t: t_ }) {
  const [all, setAll] = useState(false);
  const rest = t_.list.length - TOOLS_FIRST, shown = all || rest <= 0 ? t_.list : t_.list.slice(0, TOOLS_FIRST);
  return <div data-pg-tools><div className="pg-lbl" title={t_.title} data-pg-tools-lbl>{t('pluginDetail.tools.label')}<span className="pg-n">{t_.list.length}</span></div>
    <div className="pg-tools">{shown.map((x, i) => <span key={i} className="pg-tool" title={x.description || undefined} data-pg-tool>{x.name}</span>)}
      {!all && rest > 0 && <button type="button" className="pg-more" data-pg-tools-more title={t('pluginDetail.tools.showAll')} onClick={() => setAll(true)}>+{rest}</button>}</div></div>;
}
// 들어 있는 것 (칸 이름 · 값 · 상태)
function Inc({ d }) {
  if (d.inc === null) return <div className="pg-inc" data-pg-inc><div className="pg-inc-row pg-faint">{d.incNote}</div></div>;
  if (!d.inc?.length) return null;
  return <div className="pg-inc" data-pg-inc>{d.inc.map((r, i) => (
    <div key={i} className="pg-inc-row" data-pg-inc-row={r.k} title={r.title || r.v}><span className="pg-k">{r.k}</span><span className={`pg-v ${r.mono ? 'pg-mono' : ''}`}>{r.v}</span>{r.tag && <span className={`pg-st ${r.tag[0]}`}>{r.tag[1]}</span>}</div>))}</div>;
}
// 둘러보기의 추천 커넥터: 엔진 계정마다 [연결]
function Conn({ d }) {
  return <div className="pg-inc" data-pg-inc>{d.conn.map((c) => (
    <div key={c.engine} className="pg-inc-row" data-pg-conn={c.engine}><span className="pg-k">{c.label}</span><span className="pg-v">{t('pluginDetail.conn.account', { account: c.account })}</span>
      <Out data-pg-conn-open={c.engine} title={t('pluginDetail.conn.connectTip', { account: c.account })} onClick={() => openOut(c.url)}>{t('pluginDetail.conn.connect')}</Out></div>))}</div>;
}
// 머리 오른쪽·아래 버튼: 추가 · 스위치 · 엔진·계정에서 관리 · 열기
function Acts({ d, ctx, big }) {
  const { engines, busy, onAdd, onToggle } = ctx;
  return <>
    {d.manage && <Manage m={d.manage} data-pg-d-manage />}
    {d.open && <Out data-pg-d-open title={t('pluginDetail.acts.openTip')} onClick={() => openOut(d.open)}>{t('common.open')}</Out>}
    {d.update && <button className="pg-st new" data-pg-d-update disabled={!!busy} title={t('pluginDetail.acts.updateTip')} onClick={() => onAdd(d.key, { action: 'catalog-add', key: d.update })}>{busy === d.key ? t('pluginDetail.acts.updating') : t('common.update')}</button>}
    {d.toggle && <Switch on={d.on} disabled={!!busy} title={switchTitle(d.toggle, engines)} data-pg-d-toggle onChange={(v) => onToggle(d.key, d.toggle, v)} />}
    {d.add && <button className={`aw-btn pri ${big ? '' : 'pg-sm'}`} data-pg-d-add disabled={!!busy || !d.add.addable} title={d.add.addable ? t('pluginDetail.acts.addTip') : t('pluginDetail.acts.addOnlyGithub')} onClick={() => onAdd(d.key, d.add.body)}>{busy === d.key ? t('pluginDetail.acts.adding') : t('common.add')}</button>}
  </>;
}
// [Ask]: 대화를 골라 그 입력칸에 물음 글을 놓음 (링크가 없는 항목은 자리만)
export const askText = (d) => (d.links[0] ? t('pluginDetail.ask.text', { url: d.links[0].url }) : '');
function Ask({ d, ctx }) {
  const [open, setOpen] = useState(false);
  const btn = useRef(null), text = askText(d);
  const pick = (target) => { setOpen(false); attachTo(ctx.ME, target, [{ text }]).then(() => ctx.onAsked?.(), (e) => ctx.onError?.(t('pluginDetail.ask.fail', { message: e.message }))); };
  return <span data-pg-ask-slot>
    {text && <button type="button" className="pg-ask" ref={btn} data-pg-ask title={t('pluginDetail.ask.tip')} onClick={() => setOpen((v) => !v)}><IconChat size={13} />Ask</button>}
    {open && <ConvPicker ME={ctx.ME} anchor={btn.current} onPick={pick} onClose={() => setOpen(false)} />}
  </span>;
}
const Links = ({ d }) => d.links.map((l) => <a key={l.url} className="pg-link" data-pg-d-link href={l.url} onClick={(e) => { e.preventDefault(); openOut(l.url); }}>{l.label}<IconOpen size={11} /></a>);

// 작은 창: 누른 줄 가까이 (아래가 모자라면 위로). 바깥을 누르거나 Esc·스크롤하면 닫힘
export function DetailPopup({ d, anchor, ctx, onClose, onFull }) {
  const ref = useRef(null);
  useEffect(() => {
    const inside = (t) => ref.current?.contains(t) || t.closest?.('[data-conv-picker]'); // 대화 고르기([Ask])는 body에 그려짐 = 이 창의 일부로 봄
    const down = (e) => { if (!inside(e.target)) onClose(); };
    const key = (e) => { if (e.key === 'Escape' && !document.querySelector('[data-conv-picker]')) onClose(); }; // 고르기가 떠 있으면 Esc는 그것만 닫음
    const scroll = (e) => { if (!inside(e.target)) onClose(); };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key); window.addEventListener('scroll', scroll, true);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); window.removeEventListener('scroll', scroll, true); };
  }, [onClose]);
  const W = 360, vw = window.innerWidth, vh = window.innerHeight, below = vh - anchor.bottom > 340 || anchor.top < 340;
  const style = { left: Math.max(8, Math.min(anchor.left + 44, vw - W - 8)), ...(below ? { top: Math.min(anchor.bottom + 4, vh - 120) } : { bottom: vh - anchor.top + 4 }) };
  return (
    <div className="pg-pop" ref={ref} role="dialog" aria-label={d.name} data-pg-pop={d.key} style={style} onClick={(e) => e.stopPropagation()}>
      <div className="pg-pop-head"><span className="pg-av">{d.name.slice(0, 1).toUpperCase()}</span>
        <div className="pg-main"><span className="pg-pop-name">{d.name}</span><span className="pg-meta">{d.meta}</span></div>
        <button className="ib bi-x" data-pg-pop-full title={t('pluginDetail.popup.fullScreen')} onClick={onFull}><IconExpand size={15} /></button></div>
      {d.description && <p className="pg-p pg-p-sm">{d.description}</p>}
      {d.error && <div className="am-err">{d.error}</div>}
      {d.conn ? <div><div className="pg-lbl">{t('pluginDetail.conn.connect')}</div><Conn d={d} /></div> : (d.inc === null || d.inc?.length > 0) && <div><div className="pg-lbl">{t('pluginDetail.popup.contents')}</div><Inc d={d} /></div>}
      {d.tools && <Tools key={d.key} t={d.tools} />}
      {ctx.showEng && d.engines.length > 0 && <div><div className="pg-lbl">{d.add ? t('pluginDetail.popup.addTo') : t('pluginDetail.popup.usedIn')}</div><EngLabels ids={d.engines} engines={ctx.engines} linked={d.linked} /></div>}
      <div className="pg-pop-foot"><Ask d={d} ctx={ctx} /><Links d={d} /><span className="am-fill" /><Acts d={d} ctx={ctx} /></div>
    </div>
  );
}

// 스킬 전문 (SKILL.md 본문, 머리말 뺌) · 못 읽으면 설명 한 줄 + 한 줄 오류
function SkillText({ k, fallback }) {
  const [s, setS] = useState({ text: null, error: '' });
  useEffect(() => { let live = true; api('GET', `/api/plugins/skill-text?key=${encodeURIComponent(k)}`).then((r) => live && setS(r.ok ? { text: r.text, error: '' } : { text: '', error: r.error || t('pluginDetail.skillText.readFail') })).catch((e) => live && setS({ text: '', error: e.message })); return () => { live = false; }; }, [k]);
  if (s.text === null) return <p className="pg-p pg-faint">{t('common.loading')}</p>;
  if (!s.text) return <>{fallback && <p className="pg-p">{fallback}</p>}{s.error && <div className="am-err">{s.error}</div>}</>;
  return <div className="pg-md cm-md" data-pg-skilltext><Markdown remarkPlugins={MD_PLUGINS} components={{ pre: CodeBlock }}>{s.text}</Markdown></div>;
}
// 전체 화면: 머리 + 두 칸 (내용 · 옆 정보)
export function DetailFull({ d, ctx, onBack, onSmall }) {
  const side = [[t('pluginDetail.full.source'), d.from.length > 0 && d.from.map((f) => <span key={f} className="pg-st">{f}</span>)], [d.add ? t('pluginDetail.popup.addTo') : t('pluginDetail.popup.usedIn'), ctx.showEng && d.engines.length > 0 && <EngLabels ids={d.engines} engines={ctx.engines} linked={d.linked} />],
    [t('pluginDetail.full.version'), d.version], [t('common.more'), d.links.length > 0 && <Links d={d} />]].filter(([, v]) => v);
  return (
    <div className="pg-full" data-pg-full={d.key}>
      <div className="am-head"><button className="pg-back" data-pg-back onClick={onBack}><IconBack size={14} />Plugins</button></div>
      <div className="pg-full-head"><span className="pg-av pg-av-lg">{d.name.slice(0, 1).toUpperCase()}</span>
        <div className="pg-main"><h1 className="pg-full-name">{d.name}</h1><span className="pg-meta pg-meta-lg">{d.meta}</span></div>
        <Ask d={d} ctx={ctx} />{ctx.showEng && !d.add && d.engines.length > 0 && <EngLabels ids={d.engines} engines={ctx.engines} linked={d.linked} />}<Acts d={d} ctx={ctx} big />
        <button className="ib bi-x pg-icon" data-pg-small title={t('pluginDetail.full.smallTip')} onClick={onSmall}><IconFit size={15} /></button></div>
      <div className="pg-two">
        <div className="pg-col">
          {d.skill ? <SkillText k={d.skill} fallback={d.description} /> : d.description && <p className="pg-p">{d.description}</p>}
          {d.error && <div className="am-err">{d.error}</div>}
          {d.conn ? <div><h2 className="pg-h2">{t('pluginDetail.conn.connect')}</h2><Conn d={d} /></div> : (d.inc === null || d.inc?.length > 0) && <div><h2 className="pg-h2">{t('pluginDetail.popup.contents')}</h2><Inc d={d} /></div>}
          {d.tools && <Tools key={d.key} t={d.tools} />}
        </div>
        <aside className="pg-side">{side.map(([k, v]) => <div key={k} data-pg-side={k}><div className="pg-lbl">{k}</div><div className="pg-side-v">{v}</div></div>)}</aside>
      </div>
    </div>
  );
}
