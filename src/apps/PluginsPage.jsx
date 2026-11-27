import React, { useCallback, useEffect, useState } from 'react';
import { api, uiHeaders } from '../slots/awUtil.js';
import { IconPlus, IconX, IconMore, IconRefresh, IconSearch, IconOpen, IconBox, IconGlobe, IconSpark, IconFolder, IconTrash, IconAlert, IconDown } from '../slots/icons.jsx';
import './appManage.css';
import './plugins.css';

/**
 * 플러그인 화면: 이 PC의 Claude Code(개인 설정) 플러그인·MCP 서버·개인 스킬·마켓 (server/plugins.mjs가 Claude Code CLI로 읽고 바꿈)
 * Acora agent는 개인 설정을 그대로 쓰므로 여기서 바꾼 것 = Acora agent + Acora 밖 Claude Code 모두에 적용. 설치·추가·제거 전 확인 창
 * 바꾸는 요청은 사람 전용 + 바탕화면 앱만 (화면 비밀값 머리). claude.ai 커넥터(Gmail·Drive…)는 claude.ai 설정에서만 → 바깥 브라우저로 엶
 * selector: [data-plugins-page] [data-pg-filter=all|mcp|plugins] [data-pg-search] [data-pg-refresh] [data-pg-add] [data-pg-add-item=market|plugin|mcp] [data-pg-err]
 *   [data-pg-section=plugins|mcp|skills|markets] [data-plugin-row=<id>] [data-plugin-toggle=<id>] [data-plugin-more=<id>] [data-plugin-remove=<id>]
 *   [data-mcp-row=<이름>] [data-mcp-more=<이름>] [data-mcp-remove=<이름>] [data-skill-row=<이름>] [data-market-row=<이름>] [data-market-more=<이름>] [data-market-remove=<이름>]
 *   [data-claudeai-connectors] [data-pg-dialog=market|plugin|mcp] [data-pg-market-input] [data-pg-plugin-q] [data-pg-plugin-input] [data-pg-avail=<id>]
 *   [data-pg-mcp-name] [data-pg-mcp-url] [data-pg-mcp-transport] [data-pg-next] [data-pg-confirm] [data-pg-confirm-ok]
 */
const CONNECTORS_URL = 'https://claude.ai/settings/connectors';
const ERR = {
  DESKTOP_ONLY: '바탕화면 앱에서만 할 수 있어요', HUMAN_ONLY: 'Acora 화면에서만 할 수 있어요', CLAUDE_NOT_FOUND: 'Claude Code를 찾지 못했어요',
  CLI_TIMEOUT: 'Claude Code가 응답하지 않아요', INVALID_SOURCE: 'owner/repo 또는 https 주소여야 해요', INVALID_URL: 'https 공개 주소만 돼요',
  INVALID_NAME: '이름은 영문·숫자·-·_ 만 돼요', INVALID_PLUGIN: '이름@마켓 형식이어야 해요',
};
const msgOf = (e) => e?.reason || ERR[e?.message] || e?.message || String(e);
const human = async (method, url, body) => api(method, url, body, await uiHeaders());
const STATUS = { ok: '연결됨', fail: '연결 실패', auth: '로그인 필요', off: '꺼짐', pending: '승인 대기', unset: '설정 안 됨', warn: '확인 필요' };
const FILTERS = [['all', '전체'], ['mcp', '커넥터(MCP)'], ['plugins', '스킬·플러그인']];
const match = (qs, ...xs) => !qs || xs.some((x) => String(x || '').toLowerCase().includes(qs));

function Switch({ on, onChange, title, disabled, ...rest }) {
  return <button type="button" role="switch" aria-checked={!!on} className={`am-sw ${on ? 'on' : ''}`} title={title} aria-label={title} disabled={disabled}
    onClick={(e) => { e.stopPropagation(); onChange(!on); }} {...rest}><span /></button>;
}
function Modal({ title, onClose, children, ...rest }) {
  return (
    <div className="bi-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bi" role="dialog" {...rest}>
        <div className="bi-head"><b>{title}</b><button className="bi-x" onClick={onClose} title="닫기"><IconX size={13} /></button></div>
        {children}
      </div>
    </div>
  );
}
// 줄 오른쪽 … 메뉴 (제거 하나)
function More({ open, onOpen, onClose, label, onPick, moreAttrs, itemAttrs }) {
  return (
    <span className="pg-more-wrap">
      <button className="bi-x" title="더 보기" {...moreAttrs} onClick={(e) => { e.stopPropagation(); open ? onClose() : onOpen(); }}><IconMore size={15} /></button>
      {open && <div className="aw-dd pg-dd pg-dd-right" onMouseLeave={onClose}>
        <button className="pg-danger" {...itemAttrs} onClick={(e) => { e.stopPropagation(); onClose(); onPick(); }}><IconTrash size={14} />{label}</button>
      </div>}
    </span>
  );
}
const Section = ({ id, title, icon, count, children }) => (
  <section className="am-sec" data-pg-section={id}>
    <h2 className="pg-h2">{icon}{title}{count != null && <span className="pg-count">{count}</span>}</h2>
    {children}
  </section>
);
const SecErr = ({ error }) => <div className="am-err" data-pg-sec-err>{ERR[error] || error}</div>;

// 추가 창: 마켓 · 플러그인 설치 · MCP 서버. [다음] → 확인 창
function AddDialog({ kind, onClose, onNext, markets }) {
  const [src, setSrc] = useState('');
  const [pid, setPid] = useState('');
  const [pq, setPq] = useState('');
  const [avail, setAvail] = useState(null);
  const [availErr, setAvailErr] = useState('');
  const [mk, setMk] = useState('');
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [tr, setTr] = useState('http');
  useEffect(() => { // 설치할 수 있는 플러그인 찾기 (입력 멈추고 0.3초 뒤)
    if (kind !== 'plugin') return undefined;
    const t = setTimeout(() => {
      api('GET', `/api/plugins/available?q=${encodeURIComponent(pq.trim())}${mk ? `&market=${encodeURIComponent(mk)}` : ''}`)
        .then((d) => { setAvail(d.items || []); setAvailErr(d.error || ''); }).catch((e) => { setAvail([]); setAvailErr(msgOf(e)); });
    }, 300);
    return () => clearTimeout(t);
  }, [kind, pq, mk]);
  if (kind === 'market') return (
    <Modal title="GitHub 마켓 추가" onClose={onClose} data-pg-dialog="market">
      <div className="bi-body">
        <input className="bi-in" autoFocus data-pg-market-input placeholder="owner/repo" title="GitHub owner/repo 또는 https git 주소" value={src} onChange={(e) => setSrc(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && src.trim()) onNext({ action: 'marketplace-add', source: src.trim() }); }} />
        <div className="bi-row am-end"><button className="aw-btn" onClick={onClose}>취소</button>
          <button className="aw-btn pri" data-pg-next disabled={!src.trim()} onClick={() => onNext({ action: 'marketplace-add', source: src.trim() })}>다음</button></div>
      </div>
    </Modal>
  );
  if (kind === 'mcp') return (
    <Modal title="MCP 서버 추가" onClose={onClose} data-pg-dialog="mcp">
      <div className="bi-body">
        <input className="bi-in" autoFocus data-pg-mcp-name placeholder="이름" title="영문·숫자·-·_" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="bi-row">
          <input className="bi-in" data-pg-mcp-url placeholder="https://…/mcp" title="https 공개 주소" value={url} onChange={(e) => setUrl(e.target.value)} />
          <select className="bi-in pg-sel" data-pg-mcp-transport value={tr} onChange={(e) => setTr(e.target.value)} title="연결 방식"><option value="http">HTTP</option><option value="sse">SSE</option></select>
        </div>
        <div className="bi-row am-end"><button className="aw-btn" onClick={onClose}>취소</button>
          <button className="aw-btn pri" data-pg-next disabled={!name.trim() || !url.trim()} onClick={() => onNext({ action: 'mcp-add', name: name.trim(), url: url.trim(), transport: tr })}>다음</button></div>
      </div>
    </Modal>
  );
  return (
    <Modal title="플러그인 설치" onClose={onClose} data-pg-dialog="plugin">
      <div className="bi-body">
        <div className="bi-row">
          <input className="bi-in" autoFocus data-pg-plugin-q placeholder="찾기" value={pq} onChange={(e) => setPq(e.target.value)} />
          <select className="bi-in pg-sel" value={mk} onChange={(e) => setMk(e.target.value)} title="마켓"><option value="">모든 마켓</option>{markets.map((m) => <option key={m} value={m}>{m}</option>)}</select>
        </div>
        {availErr && <div className="am-err">{ERR[availErr] || availErr}</div>}
        <div className="pg-avail">
          {avail === null ? <div className="am-muted pg-pad">불러오는 중</div> : avail.length === 0 ? <div className="am-muted pg-pad">없음</div> : avail.map((p) => (
            <div key={p.id} className="pg-avail-row" data-pg-avail={p.id}>
              <div className="pg-main"><div className="pg-line"><span className="am-name">{p.name}</span><span className="am-badge">{p.marketplace}</span></div>
                {p.description && <div className="pg-desc" title={p.description}>{p.description}</div>}</div>
              <button className="aw-btn" onClick={() => onNext({ action: 'plugin-install', id: p.id })}>설치</button>
            </div>))}
        </div>
        <div className="bi-row">
          <input className="bi-in" data-pg-plugin-input placeholder="이름@마켓" title="목록에 없으면 직접 입력" value={pid} onChange={(e) => setPid(e.target.value)} />
          <button className="aw-btn pri" data-pg-next disabled={!pid.trim()} onClick={() => onNext({ action: 'plugin-install', id: pid.trim() })}>다음</button>
        </div>
      </div>
    </Modal>
  );
}

// 확인 창: 무엇을 바꾸는지 + 'PC의 Claude Code 설정이 바뀜' 한 줄 (설치·추가·제거 공통)
const CONFIRM = {
  'plugin-install': ['플러그인 설치', '설치', (b) => b.id], 'plugin-uninstall': ['플러그인 제거', '제거', (b) => b.id],
  'marketplace-add': ['마켓 추가', '추가', (b) => b.source], 'marketplace-remove': ['마켓 제거', '제거', (b) => b.name],
  'mcp-add': ['MCP 서버 추가', '추가', (b) => `${b.name}  ${b.url}  (${String(b.transport || 'http').toUpperCase()})`], 'mcp-remove': ['MCP 서버 제거', '제거', (b) => b.name],
};
function ConfirmDialog({ body, busy, msg, onClose, onOk }) {
  const [title, ok, what] = CONFIRM[body.action];
  const danger = /remove|uninstall/.test(body.action);
  return (
    <Modal title={title} onClose={onClose} data-pg-confirm={body.action}>
      <div className="bi-body">
        <code className="pg-target">{what(body)}</code>
        <div className="am-warn pg-warn" title="Acora agent와 Acora 밖에서 쓰는 Claude Code에 함께 적용"><IconAlert size={13} />이 PC의 Claude Code 설정이 바뀌어요 (Acora 밖 Claude Code 포함)</div>
        {msg && <div className="am-err" data-pg-err>{msg}</div>}
        <div className="bi-row am-end"><button className="aw-btn" onClick={onClose}>취소</button>
          <button className={`aw-btn pri ${danger ? 'pg-pri-danger' : ''}`} data-pg-confirm-ok disabled={busy} onClick={onOk}>{busy ? '처리 중' : ok}</button></div>
      </div>
    </Modal>
  );
}

export default function PluginsPage({ ME }) { // ME: 다른 화면과 같은 모양 (지금은 안 씀)
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [addMenu, setAddMenu] = useState(false);
  const [dialog, setDialog] = useState(null); // 'market' | 'plugin' | 'mcp'
  const [confirm, setConfirm] = useState(null); // 보낼 action 본문
  const [cMsg, setCMsg] = useState('');
  const [busy, setBusy] = useState(''); // 처리 중인 일 (토글 id 또는 'confirm')
  const [msg, setMsg] = useState('');
  const [more, setMore] = useState(''); // 열린 … 메뉴

  const load = useCallback(async (refresh) => {
    setLoading(true);
    try { setData(await api('GET', `/api/plugins${refresh ? '?refresh=1' : ''}`)); setMsg(''); } catch (e) { setMsg(msgOf(e)); }
    setLoading(false);
  }, []);
  useEffect(() => { load(false); }, [load]);

  const run = async (body) => { await human('POST', '/api/plugins/action', body); load(true); }; // 목록 다시 읽기는 기다리지 않음 (mcp list가 10~20초)
  const toggle = async (p, on) => {
    setBusy(p.id); setMsg('');
    try { await run({ action: on ? 'plugin-enable' : 'plugin-disable', id: p.id }); } catch (e) { setMsg(msgOf(e)); }
    setBusy('');
  };
  const doConfirm = async () => {
    setBusy('confirm'); setCMsg('');
    try { await run(confirm); setConfirm(null); } catch (e) { setCMsg(msgOf(e)); }
    setBusy('');
  };
  const ask = (body) => { setDialog(null); setCMsg(''); setConfirm(body); };

  const qs = search.trim().toLowerCase();
  const sec = (k) => data?.[k] || {};
  const plugins = (sec('plugins').items || []).filter((p) => match(qs, p.name, p.marketplace, p.description));
  const mcps = (sec('mcp').items || []).filter((m) => match(qs, m.name, m.target));
  const skills = (sec('skills').items || []).filter((s) => match(qs, s.name, s.description));
  const markets = (sec('marketplaces').items || []).filter((m) => match(qs, m.name, m.target));
  const showMcp = filter !== 'plugins', showPlug = filter !== 'mcp';
  const moreProps = (key, label, onPick, attrs) => ({ open: more === key, onOpen: () => setMore(key), onClose: () => setMore(''), label, onPick, moreAttrs: attrs.more, itemAttrs: attrs.item });

  return (
    <div className="app-manage pg" data-plugins-page onClick={() => { setAddMenu(false); setMore(''); }}>
      <div className="am-head"><h1>Plugins</h1><span className="am-fill" />
        <button className="bi-x pg-icon" data-pg-refresh title="새로 읽기" disabled={loading} onClick={() => load(true)}><IconRefresh size={15} /></button>
        <span className="pg-add-wrap">
          <button className="aw-btn pri" data-pg-add title="추가" onClick={(e) => { e.stopPropagation(); setAddMenu((v) => !v); }}><IconPlus size={14} />추가<IconDown size={13} /></button>
          {addMenu && <div className="aw-dd pg-dd pg-dd-right" onClick={(e) => e.stopPropagation()}>
            <button data-pg-add-item="market" onClick={() => { setAddMenu(false); setDialog('market'); }}><IconFolder size={14} />GitHub 마켓 추가</button>
            <button data-pg-add-item="plugin" onClick={() => { setAddMenu(false); setDialog('plugin'); }}><IconBox size={14} />플러그인 설치</button>
            <button data-pg-add-item="mcp" onClick={() => { setAddMenu(false); setDialog('mcp'); }}><IconGlobe size={14} />MCP 서버 추가</button>
          </div>}
        </span>
      </div>
      <div className="pg-bar">
        <label className="pg-search"><IconSearch size={14} /><input data-pg-search placeholder="찾기" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
        <div className="aw-seg pg-seg">{FILTERS.map(([k, t]) => <button key={k} className={filter === k ? 'on' : ''} data-pg-filter={k} onClick={() => setFilter(k)}>{t}</button>)}</div>
      </div>
      {msg && <div className="am-err" data-pg-err>{msg}</div>}
      {!data && !msg && <div className="am-muted">불러오는 중</div>}

      {data && showPlug && <Section id="plugins" title="내 플러그인" icon={<IconBox size={14} />} count={sec('plugins').items ? plugins.length : null}>
        {sec('plugins').error ? <SecErr error={sec('plugins').error} /> : plugins.length === 0 ? <div className="am-muted">없음</div> : <div className="am-list">{plugins.map((p) => (
          <div key={p.id} className={`am-row pg-row ${p.enabled ? '' : 'off'}`} data-plugin-row={p.id} data-enabled={String(p.enabled)}>
            <span className="am-ico am-ico-t">{p.name.slice(0, 1).toUpperCase()}</span>
            <div className="pg-main"><div className="pg-line"><span className="am-name">{p.name}</span>{p.version && <span className="am-ver">{p.version}</span>}
              <span className="am-badge" title="마켓">{p.synced ? 'claude.ai' : p.marketplace}</span>{p.mcpServers?.length > 0 && <span className="pg-tag" title={'MCP: ' + p.mcpServers.join(', ')}><IconGlobe size={12} /></span>}
              {p.skills?.length > 0 && <span className="pg-tag" title={'스킬: ' + p.skills.join(', ')}><IconSpark size={12} />{p.skills.length}</span>}</div>
              {p.description && <div className="pg-desc" title={p.description}>{p.description}</div>}</div>
            {p.synced ? <span className="am-muted pg-sync" title="claude.ai에서 관리">claude.ai</span> : <>
              <Switch on={p.enabled} disabled={!!busy} title={p.enabled ? '끄기' : '켜기'} data-plugin-toggle={p.id} onChange={(v) => toggle(p, v)} />
              <More {...moreProps('p:' + p.id, '제거', () => ask({ action: 'plugin-uninstall', id: p.id, ...(['user', 'project', 'local'].includes(p.scope) ? { scope: p.scope } : {}) }),
                { more: { 'data-plugin-more': p.id }, item: { 'data-plugin-remove': p.id } })} /></>}
          </div>))}</div>}
      </Section>}

      {data && showMcp && <Section id="mcp" title="커넥터(MCP)" icon={<IconGlobe size={14} />} count={sec('mcp').items ? mcps.length : null}>
        <div className="am-list">
          <div className="am-row pg-row" data-claudeai-connectors>
            <span className="am-ico am-ico-t">C</span>
            <div className="pg-main"><span className="am-name">claude.ai 커넥터</span></div>
            <button className="aw-btn" title="Gmail·Drive 등은 claude.ai 설정에서 연결 (바깥 브라우저)" onClick={(e) => { e.stopPropagation(); window.open(CONNECTORS_URL, '_blank', 'noopener'); }}><IconOpen size={14} />열기</button>
          </div>
          {(sec('mcp').items ? mcps : []).map((m) => (
            <div key={m.name} className="am-row pg-row" data-mcp-row={m.name} data-source={m.source}>
              <span className={`pg-dot pg-st-${m.status}`} title={m.statusText || STATUS[m.status]} />
              <div className="pg-main"><div className="pg-line"><span className="am-name">{m.name}</span>
                <span className="am-badge">{m.source === 'claudeai' ? 'claude.ai' : m.source === 'plugin' ? '플러그인' : m.transport.toUpperCase()}</span></div>
                {m.target && <div className="pg-desc pg-mono" title={m.target}>{m.target}</div>}</div>
              <span className="am-muted pg-st" title={m.statusText}>{STATUS[m.status] || m.status}</span>
              {m.removable ? <More {...moreProps('m:' + m.name, '제거', () => ask({ action: 'mcp-remove', name: m.name }), { more: { 'data-mcp-more': m.name }, item: { 'data-mcp-remove': m.name } })} /> : <span className="pg-more-sp" />}
            </div>))}
        </div>
        {sec('mcp').error && <SecErr error={sec('mcp').error} />}
      </Section>}

      {data && showPlug && <Section id="skills" title="내 스킬" icon={<IconSpark size={14} />} count={sec('skills').items ? skills.length : null}>
        {sec('skills').error ? <SecErr error={sec('skills').error} /> : skills.length === 0 ? <div className="am-muted">없음</div> : <div className="am-list">{skills.map((s) => (
          <div key={s.name} className="am-row pg-row" data-skill-row={s.name}>
            <span className="am-ico am-ico-t"><IconSpark size={13} /></span>
            <div className="pg-main"><span className="am-name">{s.name}</span>{s.description && <div className="pg-desc" title={s.description}>{s.description}</div>}</div>
          </div>))}</div>}
      </Section>}

      {data && showPlug && <Section id="markets" title="마켓" icon={<IconFolder size={14} />} count={sec('marketplaces').items ? markets.length : null}>
        {sec('marketplaces').error ? <SecErr error={sec('marketplaces').error} /> : markets.length === 0 ? <div className="am-muted">없음</div> : <div className="am-list">{markets.map((m) => (
          <div key={m.name} className="am-row pg-row" data-market-row={m.name}>
            <span className="am-ico am-ico-t"><IconFolder size={13} /></span>
            <div className="pg-main"><span className="am-name">{m.name}</span>{m.target && <div className="pg-desc pg-mono" title={m.target}>{m.target}</div>}</div>
            <More {...moreProps('k:' + m.name, '제거', () => ask({ action: 'marketplace-remove', name: m.name }), { more: { 'data-market-more': m.name }, item: { 'data-market-remove': m.name } })} />
          </div>))}</div>}
      </Section>}

      {dialog && <AddDialog kind={dialog} onClose={() => setDialog(null)} onNext={ask} markets={(sec('marketplaces').items || []).map((m) => m.name)} />}
      {confirm && <ConfirmDialog body={confirm} busy={busy === 'confirm'} msg={cMsg} onClose={() => setConfirm(null)} onOk={doConfirm} />}
    </div>
  );
}
