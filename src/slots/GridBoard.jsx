import React, { useCallback, useEffect, useRef, useState } from 'react';
import ReactGridLayout, { useContainerWidth, verticalCompactor } from 'react-grid-layout';
import 'react-grid-layout/css/styles.css';
import 'react-resizable/css/styles.css';
import { api, q, onSse } from './awUtil.js';
import { useBlockHost } from './blockHost.js';
import FlowEditor from './FlowEditor.jsx';
import { nodePorts, coreConfig } from '../../shared/flow.mjs';
import { ImportDialog, NetworkDialog, AdapterDialog } from './BlockImport.jsx';
import { blockCsp, allowOf, blockBase } from '../../shared/blockcsp.mjs';
import { IconPlus, IconX, IconRefresh, IconMore, IconOpen, IconGrid, IconPin, IconMove } from './icons.jsx';
import { Inline } from './ProjectPage.jsx';
import WidgetView, { WIDGET_META } from '../widgets/Widget.jsx';
import { checkWidget } from '../widgets/parse.js';

/**
 * 격자 보드 (canvas.mode === 'grid'): 12열 격자에 아티팩트(API 이름 dashboard) 칸을 붙임. 라이브러리 react-grid-layout v2 (MIT)
 * 칸 = canvas 노드 { id, kind:'dash', x, y, w, h, data:{ dashboardId } } (격자 단위). 저장은 기존 캔버스 ops API (바뀐 칸만, 모아서)
 * 보드는 agent 소속(canvas.agentId). 머리: 고정(PUT /api/pins) · agent 옮기기(PUT /api/canvases/:id {agentId})
 * 위젯 칸 { kind:'widget', data:{ widget:{type,title,data} } } = 채팅 ```widget을 '보드에 올리기'로 넣은 것. 채팅과 같은 부품(src/widgets)으로 그림
 * 연결 블록 칸 { kind:'block', data:{ block:'<id>@<version>', settings } } + 보드 연결도 canvas.flow (블록규격 v0). 실행은 blockHost.js, 편집은 FlowEditor.jsx
 */
const isTile = (n) => n.kind === 'dash' || n.kind === 'block' || n.kind === 'widget';
// 연결 편집 화면에 넣을 노드 (FlowEditor 공용 편집기)
const FLOW_PALETTE = { fetch: { mode: 'sample', path: '$.customers' }, map: { map: { text: '{{$.name}}' } }, condition: { left: '$', op: 'exists' } };
const FLOW_LABEL = { block: '블록', map: '칸 정리', fetch: '가져오기', condition: '조건 나누기' };
const MAX = 12;
const nid = () => 'N-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const same = (a, b) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

export default function GridBoard({ canvas, ME, flash, origin, onOpenProject, onOpenCanvas, onSaved, onReload, agents = [], pinned = false, onPins }) {
  const [nodes, setNodes] = useState(() => (canvas.nodes || []).filter(isTile));
  const ref = useRef(nodes);
  const pending = useRef({}); // id → {x,y,w,h} 아직 안 보낸 배치
  const timer = useRef();
  const inflight = useRef(0), stale = useRef(false), queue = useRef(Promise.resolve());
  const [busy, setBusy] = useState(false); // 끄는 중엔 iframe이 마우스를 먹지 않게
  const busyRef = useRef(false), missed = useRef(false), latest = useRef(canvas); // 끄는 중 온 다른 창 변경은 놓은 뒤 반영
  const [pick, setPick] = useState(null); // null | 'loading' | [{id,title,projectId,pname}]
  const [names, setNames] = useState({}); // projectId → 이름
  const { width, containerRef, mounted } = useContainerWidth();
  const [manifests, setManifests] = useState({}); // 'id@version' → block.json
  const [editing, setEditing] = useState(false); // 연결 편집 화면
  const [showLog, setShowLog] = useState(false);
  const [dialog, setDialog] = useState(null); // null | { kind:'import' } | { kind:'net'|'adapter', block }
  const [moveMenu, setMoveMenu] = useState(false);
  const loadManifests = useCallback(() => api('GET', '/api/blocks').then((d) => { const ms = Object.fromEntries(d.blocks.map((b) => [b.ref, b])); setManifests(ms); return ms; }).catch(() => null), []);
  useEffect(() => { loadManifests(); }, [loadManifests]);
  const blockTiles = nodes.filter((n) => n.kind === 'block');
  const host = useBlockHost({ canvas, tiles: blockTiles, manifests });
  const errors = host.logs.filter((l) => l.level === 'error').length;

  const update = (fn) => { ref.current = fn(ref.current); setNodes(ref.current); };
  const apply = (cv) => {
    ref.current = (cv.nodes || []).filter(isTile).map((n) => (pending.current[n.id] ? { ...n, ...pending.current[n.id] } : n));
    setNodes(ref.current);
  };
  useEffect(() => {
    latest.current = canvas;
    if (inflight.current) { stale.current = true; return; } // 보내는 중이면 응답 뒤에 다시 받음
    if (busyRef.current) { missed.current = true; return; } // 끄는 중엔 배치를 바꾸지 않음 (끌던 칸이 되돌아가지 않게)
    apply(canvas);
  }, [canvas]); // eslint-disable-line react-hooks/exhaustive-deps
  const start = () => { busyRef.current = true; setBusy(true); };
  const stop = () => { busyRef.current = false; setBusy(false); if (missed.current) { missed.current = false; apply(latest.current); } };

  const send = (ops) => {
    inflight.current++;
    queue.current = queue.current.then(() => api('POST', `/api/canvases/${canvas.id}/ops`, { ops, originId: origin }))
      .then((d) => {
        const lost = ops.filter((o) => o.op === 'add' && !d.canvas.nodes.some((x) => x.id === o.node.id)); // 다른 창과 동시에 넣어 12칸을 넘음
        if (lost.length) { flash('칸이 가득 찼어요'); stale.current = true; }
        if (--inflight.current === 0) { if (stale.current) { stale.current = false; onReload(); } else onSaved(d.canvas); } },
        () => { if (--inflight.current === 0) { stale.current = false; onReload(); } flash('보드를 저장하지 못했어요'); });
  };
  const flush = () => {
    clearTimeout(timer.current);
    const ops = Object.entries(pending.current).map(([id, p]) => ({ op: 'patch', id, ...p }));
    pending.current = {};
    if (ops.length) send(ops);
  };
  useEffect(() => () => flush(), []); // eslint-disable-line react-hooks/exhaustive-deps

  // 배치가 바뀌면 바뀐 칸만 모아서 0.4초 뒤 저장
  const onLayoutChange = (layout) => {
    const changed = layout.filter((l) => { const n = ref.current.find((x) => x.id === l.i); return n && !same(n, l); });
    if (!changed.length) return;
    update((ns) => ns.map((n) => { const l = changed.find((c) => c.i === n.id); return l ? { ...n, x: l.x, y: l.y, w: l.w, h: l.h } : n; }));
    for (const l of changed) pending.current[l.i] = { x: l.x, y: l.y, w: l.w, h: l.h };
    clearTimeout(timer.current); timer.current = setTimeout(flush, 400);
  };

  const loadNames = useCallback(() => api('GET', `/api/projects?${q(ME)}`).then((d) => {
    const all = [...(d.mine || []), ...(d.shared || [])];
    setNames(Object.fromEntries(all.map((p) => [p.id, p.name])));
    return all;
  }), [ME]);
  useEffect(() => { loadNames().catch(() => {}); }, [loadNames]);

  const openPicker = async () => {
    if (pick) return setPick(null);
    if (ref.current.length >= MAX) return flash(`칸은 ${MAX}개까지예요`);
    setPick('loading');
    try {
      const ps = await loadNames();
      const lists = await Promise.all(ps.map((p) => api('GET', `/api/projects/${p.id}/dashboards?${q(ME)}`).then((ds) => ds.map((b) => ({ ...b, projectId: p.id, pname: p.name }))).catch(() => [])));
      const all = [...Object.values(manifests).map((m) => ({ block: m.ref, title: m.name, pname: '블록' })), ...lists.flat()];
      setPick((cur) => (cur === 'loading' ? all : cur)); // 불러오는 사이 닫았거나 '블록 가져오기'로 넘어갔으면 다시 열지 않음
    } catch (e) { setPick(null); flash(`목록을 못 불러왔어요 (${e.message})`); }
  };
  const addTile = (b) => addTileWith(manifests, b);
  const addTileWith = (ms, b) => {
    setPick(null);
    if (ref.current.length >= MAX) return flash(`칸은 ${MAX}개까지예요`);
    const y = ref.current.reduce((m, n) => Math.max(m, n.y + n.h), 0);
    const sz = b.block && ms[b.block]?.size;
    const node = b.block ? { id: nid(), kind: 'block', x: 0, y, w: Math.min(12, sz?.w || 4), h: Math.min(12, sz?.h || 3), data: { block: b.block, settings: {} } }
      : { id: nid(), kind: 'dash', x: 0, y, w: 4, h: 3, data: { dashboardId: b.id } };
    update((ns) => [...ns, node]);
    send([{ op: 'add', node }]);
  };
  // 가져온 블록 → 목록 다시 읽고 칸으로 추가. 고친 블록(인터넷·어댑터) → 목록만 다시 (칸은 새 CSP·어댑터로 다시 읽힘)
  const imported = async (b) => { setDialog(null); if (!b) return; const ms = await loadManifests(); if (ms?.[b.ref]) addTileWith(ms, { block: b.ref }); };
  const edited = async () => { setDialog(null); await loadManifests(); flash('저장했어요'); };
  const duplicate = async () => {
    try { const d = await api('POST', `/api/canvases/${canvas.id}/duplicate`, { originId: origin }); flash(`복제했어요: ${d.canvas.name}`); onOpenCanvas?.(d.canvas.id); }
    catch (e) { flash(`복제하지 못했어요 (${e.message})`); }
  };
  const togglePin = () => api('PUT', '/api/pins', { as: ME, kind: 'board', id: canvas.id, pinned: !pinned }).then((d) => onPins?.(d.pins))
    .catch((e) => flash(`바꾸지 못했어요 (${e.message})`));
  const moveTo = async (a) => {
    setMoveMenu(false);
    try { const d = await api('PUT', `/api/canvases/${canvas.id}`, { agentId: a.id, originId: origin }); onSaved(d.canvas); flash(`${a.name}(으)로 옮겼어요`); }
    catch (e) { flash(`옮기지 못했어요 (${e.message})`); }
  };
  const removeTile = (id) => { delete pending.current[id]; update((ns) => ns.filter((n) => n.id !== id)); send([{ op: 'delete', id }]); };

  const layout = nodes.map((n) => ({ i: n.id, x: n.x, y: n.y, w: n.w, h: n.h, minW: 2, minH: 2 }));
  const onBoard = new Set(nodes.filter((n) => n.kind === 'dash').map((n) => n.data.dashboardId));
  return (
    <div className="gb">
      <div className="aw-head gb-bar">
        <Inline value={canvas.name} cls="aw-head-title gb-name" tip="이름 바꾸기" max={60}
          onSave={(name) => api('PUT', `/api/canvases/${canvas.id}`, { name, originId: origin }).then((d) => onSaved(d.canvas))} />
        {errors > 0 && <span className="gb-fail" title="실행 기록 보기" onClick={() => setShowLog(true)}>실패 {errors}</span>}
        <div className="gb-addwrap gb-logwrap">
          <button className="aw-btn gb-logbtn" onClick={() => setShowLog(!showLog)}>실행 기록</button>
          {showLog && (
            <div className="gb-log">
              {!host.logs.length ? <div className="aw-muted">아직 기록이 없어요</div>
                : [...host.logs].reverse().map((l, i) => <div key={i} className={`gb-log-${l.level}`}><small>{l.at.slice(11, 19)}</small> <b>{l.node}</b> {l.msg}</div>)}
            </div>
          )}
        </div>
        <button className={`aw-btn gb-ib gb-pin ${pinned ? 'on' : ''}`} title={pinned ? '고정 해제' : '고정'} aria-label={pinned ? '고정 해제' : '고정'} aria-pressed={pinned} onClick={togglePin}><IconPin size={15} /></button>
        <div className="gb-addwrap">
          <button className="aw-btn gb-ib gb-move" title="agent 옮기기" aria-label="agent 옮기기" aria-haspopup="menu" aria-expanded={moveMenu} onClick={() => setMoveMenu(!moveMenu)}><IconMove size={15} /></button>
          {moveMenu && (
            <div className="gb-pick gb-movemenu" role="menu" aria-label="옮길 agent" onMouseLeave={() => setMoveMenu(false)}>
              <div className="gb-menu-h">옮길 agent</div>
              {agents.map((a) => (
                <button key={a.id} role="menuitem" data-agent={a.id} disabled={a.id === canvas.agentId} onClick={() => moveTo(a)}>
                  <span className="aw-ellipsis">{a.name}</span>{a.id === canvas.agentId && <small>지금</small>}
                </button>
              ))}
            </div>
          )}
        </div>
        <button className="aw-btn gb-dup" title="이 보드를 칸·연결째 복제 (블록은 같은 것을 공유)" onClick={duplicate}>복제</button>
        <button className="aw-btn gb-link" disabled={!blockTiles.length} title={blockTiles.length ? '블록 연결 편집' : '블록 칸을 먼저 추가하세요'} onClick={() => setEditing(true)}>연결 보기</button>
        <div className="gb-addwrap">
          <button className="aw-btn pri gb-add" onClick={openPicker}>블록 추가</button>
          {pick && (
            <div className="gb-pick">
              <button className="gb-import" onClick={() => { setPick(null); setDialog({ kind: 'import' }); }}><span>블록 가져오기</span><small>HTML · GitHub · 아티팩트</small></button>
              {pick === 'loading' ? <div className="aw-muted">불러오는 중…</div>
                : !pick.length ? <div className="aw-muted">볼 수 있는 아티팩트가 없어요</div>
                  : pick.map((b) => (
                    b.block ? <button key={b.block} data-block={b.block} onClick={() => addTile(b)}><span className="aw-ellipsis">{b.title}</span><small>{b.block.split('@')[1]}</small></button>
                      : <button key={b.id} data-dash={b.id} disabled={onBoard.has(b.id)} onClick={() => addTile(b)}>
                      <span className="aw-ellipsis">{b.pname} · {b.title}</span>{onBoard.has(b.id) && <small>추가됨</small>}
                    </button>
                  ))}
            </div>
          )}
        </div>
      </div>
      <div className={`gb-body ${busy ? 'gb-busy' : ''}`} ref={containerRef}>
        {!nodes.length && <div className="gb-empty" title="'블록 추가'로 아티팩트·블록을 붙이고, 칸 머리를 끌어 옮기거나 오른쪽 아래 모서리로 크기를 바꿉니다"><IconGrid size={28} /><span>빈 보드</span></div>}
        {mounted && nodes.length > 0 && (
          <ReactGridLayout width={width} layout={layout} gridConfig={{ cols: 12, rowHeight: 80, margin: [12, 12] }}
            dragConfig={{ enabled: true, handle: '.gb-head', cancel: '.gb-nodrag' }} resizeConfig={{ enabled: true, handles: ['se'] }}
            compactor={verticalCompactor} onLayoutChange={onLayoutChange}
            onDragStart={start} onDragStop={stop} onResizeStart={start} onResizeStop={stop}>
            {nodes.map((n) => (
              <div key={n.id} className="gb-tile" data-tile={n.id}>
                {n.kind === 'block' ? <BlockTile tile={n} manifest={manifests[n.data.block]} loaded={!!Object.keys(manifests).length} register={host.register}
                    detached={!!host.detached[n.id]} onReattach={() => host.reattach(n.id)} onRemove={() => removeTile(n.id)} onEdit={(kind) => setDialog({ kind, block: manifests[n.data.block] })} />
                  : n.kind === 'widget' ? <WidgetTile tile={n} ME={ME} onRemove={() => removeTile(n.id)} />
                  : <DashTile id={n.data.dashboardId} ME={ME} names={names} onOpenProject={onOpenProject} onRemove={() => removeTile(n.id)} />}
              </div>
            ))}
          </ReactGridLayout>
        )}
      </div>
      {dialog?.kind === 'import' && <ImportDialog ME={ME} flash={flash} onClose={() => setDialog(null)} onDone={imported} />}
      {dialog?.kind === 'net' && <NetworkDialog block={dialog.block} onClose={() => setDialog(null)} onSaved={edited} />}
      {dialog?.kind === 'adapter' && <AdapterDialog block={dialog.block} onClose={() => setDialog(null)} onSaved={edited} />}
      {editing && <FlowEditor id={canvas.id} title={`연결 · ${canvas.name}`} flow={canvas.flow} tiles={blockTiles} portsOf={(n) => nodePorts(n, host.manifestOf)} palette={FLOW_PALETTE} pickerExclude={['fetch-http']}
        typeLabel={(n) => (n.type === 'block' ? host.manifestOf(n.tile)?.name || n.tile : FLOW_LABEL[n.type])} flash={flash} onClose={() => setEditing(false)}
        validateNode={(n) => (n.type === 'block' ? null : coreConfig(n, n.config || {}).reason || null)}
        sayPlaceholder='말로 연결하기: 예) 고객을 누르면 결제 차트, 문의 내역, 지표가 그 고객 것으로 바뀌게'
        onSave={async (flow) => { const d = await api('PUT', `/api/canvases/${canvas.id}/flow`, { flow }); onSaved(d.canvas); return d; }}
        onDraft={(sentence) => api('POST', `/api/canvases/${canvas.id}/flow/draft`, { sentence })} />}
    </div>
  );
}

// 블록 칸: 머리 + 격리 iframe (sandbox allow-scripts만). 응답 CSP = 자기 패키지 폴더 + 사용자가 허용한 https 주소만 (shared/blockcsp.mjs). 신호는 blockHost가 event.source로 구분
// csp 속성(CSP Embedded Enforcement, Chromium): 이 칸에 뜨는 모든 문서가 같은 CSP를 받아들여야 함 → 블록이 외부 페이지로 이동하면 브라우저가 막음
function BlockTile({ tile, manifest, loaded, register, detached, onReattach, onRemove, onEdit }) {
  const [nonce, setNonce] = useState(0);
  const [menu, setMenu] = useState(false);
  const setRef = useCallback((el) => register(tile.id, el), [tile.id, register]);
  const [id, ver] = String(tile.data.block).split('@');
  const csp = manifest ? blockCsp({ base: blockBase(window.location.origin, tile.data.block), allow: allowOf(manifest) }) : '';
  const entry = String(manifest?.entry || 'index.html').split('/').map(encodeURIComponent).join('/');
  const net = allowOf(manifest).length, ports = (manifest?.inputs?.length || 0) + (manifest?.outputs?.length || 0);
  return (
    <>
      <div className="gb-head" title="끌어서 옮기기">
        <span className="aw-ellipsis gb-title">{manifest?.name || tile.data.block}<small> · 블록 {ver}{net ? ` · 인터넷 허용 ${net}곳` : ''}{manifest && !ports ? ' · 보기 전용' : ''}</small></span>
        {manifest?.editable && <span className="gb-menuwrap gb-nodrag">
          <button className="gb-nodrag gb-more" title="블록 설정" onClick={() => setMenu(!menu)}><IconMore size={13} /></button>
          {menu && <div className="gb-menu" onMouseLeave={() => setMenu(false)}>
            <button data-act="adapter" onClick={() => { setMenu(false); onEdit('adapter'); }}>연결 가능하게 만들기…</button>
            <button data-act="net" onClick={() => { setMenu(false); onEdit('net'); }}>인터넷 허용… {net ? `(${net})` : '(꺼짐)'}</button>
          </div>}
        </span>}
        <button className="gb-nodrag" title="새로고침" onClick={() => { onReattach(); setNonce((v) => v + 1); }}><IconRefresh size={12} /></button>
        <button className="gb-nodrag" title="보드에서 빼기" onClick={onRemove}><IconX size={12} /></button>
      </div>
      <div className="gb-content">
        {detached ? <div className="gb-note gb-detached">블록이 다른 페이지로 이동하려 해<br />연결을 끊었어요 (새로고침으로 다시 열기)</div>
          : manifest ? <iframe key={`${nonce}|${csp}|${manifest.adapterAt || ''}`} ref={setRef} title={manifest.name} sandbox="allow-scripts" csp={csp} src={`/api/blocks/${encodeURIComponent(id)}/${encodeURIComponent(ver)}/${entry}?tile=${encodeURIComponent(tile.id)}`} />
          : <div className="gb-note">{loaded ? '설치되지 않은 블록이에요' : '불러오는 중…'}</div>}
      </div>
    </>
  );
}

// 위젯 칸: 머리(끌기 손잡이) + 채팅과 같은 위젯 부품. 저장본이 틀리면 한 줄 오류
function WidgetTile({ tile, ME, onRemove }) {
  const c = checkWidget(tile.data?.widget);
  const [label, Icon] = c.widget ? WIDGET_META[c.widget.type] : ['위젯', null];
  const title = c.widget?.title || label;
  return (
    <>
      <div className="gb-head" title="끌어서 옮기기">
        {Icon && <Icon size={12} />}
        <span className="aw-ellipsis gb-title">{title}</span>
        <button className="gb-nodrag" title="보드에서 빼기" onClick={onRemove}><IconX size={12} /></button>
      </div>
      <div className="gb-content gb-widget gb-nodrag" data-widget={c.widget?.type || ''}>
        {c.error ? <div className="gb-note">위젯을 그리지 못했어요: {c.error}</div> : <WidgetView widget={c.widget} as={ME} fill />}
      </div>
    </>
  );
}

// 칸 하나: 머리(끌기 손잡이) + 아티팩트 본문 (DashboardTab과 같은 방식)
function DashTile({ id, ME, names, onOpenProject, onRemove }) {
  const [b, setB] = useState(null); // null = 불러오는 중, false = 볼 수 없음, 'error' = 못 불러옴
  const [nonce, setNonce] = useState(0);
  const [embed, setEmbed] = useState(undefined);
  // refresh=false: 권한 확인만 (본문 iframe은 다시 읽지 않음)
  const load = useCallback((refresh = true) => api('GET', `/api/dashboards/${id}?${q(ME)}&meta=1`).then((x) => { setB(x.dashboard); if (refresh) setNonce((v) => v + 1); })
    .catch((e) => setB(e.status === 403 || e.status === 404 ? false : (old) => (refresh || !old ? 'error' : old))), [id, ME]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => onSse((m) => {
    if (m.type === 'DASHBOARD_UPDATED' && m.dashboardId === id) load();
    else if (m.type === 'DOMAIN_MUTATED' && m.mutation === 'AGENTS_UPDATED') load(false); // 공유 해제·agent 삭제 → "볼 수 없어요"
  }), [id, load]);
  useEffect(() => {
    if (b?.kind !== 'url') return;
    api('GET', `/api/webcheck?url=${encodeURIComponent(b.url)}`).then((x) => setEmbed(!!x.embeddable)).catch(() => setEmbed(false));
  }, [b?.kind, b?.url]);

  const ok = b && b !== 'error';
  const vs = (ok && b.versions) || [];
  const raw = ok && `/api/dashboards/${id}/raw?${q(ME)}&v=${vs.length ? vs[vs.length - 1].v : 1}`;
  return (
    <>
      <div className="gb-head" title="끌어서 옮기기">
        <span className="aw-ellipsis gb-title">{ok ? b.title : b === false ? '볼 수 없는 아티팩트' : b === 'error' ? '아티팩트' : '불러오는 중…'}
          {ok && <small> · {names[b.projectId] || 'agent'}</small>}</span>
        <button className="gb-nodrag" title="새로고침" onClick={() => load()}><IconRefresh size={12} /></button>
        {ok && <button className="gb-nodrag" title="agent에서 열기" onClick={() => onOpenProject(b.projectId)}><IconOpen size={12} /></button>}
        <button className="gb-nodrag" title="보드에서 빼기" onClick={onRemove}><IconX size={12} /></button>
      </div>
      <div className="gb-content">
        {b === false ? <div className="gb-note">볼 수 없어요</div>
          : b === 'error' ? <div className="gb-note">불러오지 못했어요<br />새로고침으로 다시 시도</div>
          : !b ? <div className="gb-note">불러오는 중…</div>
            : b.kind === 'html' ? <iframe key={nonce} title={b.title} sandbox="allow-scripts" src={raw} />
              : embed ? <iframe key={nonce} title={b.title} src={b.url} sandbox="allow-scripts allow-same-origin allow-forms allow-popups" />
                : <div className="gb-note">{embed === false ? <>여기서 띄울 수 없어요<br /><a href={b.url} target="_blank" rel="noreferrer">새 창으로 열기</a></> : '확인 중…'}</div>}
      </div>
    </>
  );
}
