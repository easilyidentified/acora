import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../slots/awUtil.js';
import { parseWidget } from './parse.js';
import WidgetView, { WIDGET_META } from './Widget.jsx';
import { IconCheck, IconCode, IconGrid, IconOpen, IconPlus } from '../slots/icons.jsx';

/**
 * 채팅 속 ```widget 카드: 머리(종류 아이콘·제목 · '보드에 올리기' · '코드') + 본문(WidgetView)
 * - 보드에 올리기: 이 agent의 보드 목록(GET /api/canvases?agent=&as=) → 고르면 칸 추가(POST ops, kind 'widget', data.widget 그대로) · 보드가 없으면 '새 보드'
 * - JSON 오류·모르는 종류 → 코드 그대로 + 한 줄 오류 (data-widget-error)
 */
const SIZE = { chart: [6, 4], table: [6, 4], workflow: [6, 3], image: [4, 4], ui: [6, 4] };
const nid = () => 'N-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

// bare (H1): 생성형 UI 블록용 — 테두리·머리 없이 내용만, 머리(보드에 올리기·코드)는 마우스를 올릴 때만
export default function WidgetCard({ raw, agentId, as, onOpen, bare = false }) {
  const parsed = useMemo(() => parseWidget(raw), [raw]);
  const [code, setCode] = useState(false);
  const [menu, setMenu] = useState(null); // null 닫힘 · 'loading' · [canvas]
  const [added, setAdded] = useState(null); // 올린 보드 {id, name}
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!menu) return undefined;
    const k = (e) => { if (e.key === 'Escape') setMenu(null); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [menu]);

  if (parsed.error) {
    return (
      <div className="cm-wg cm-wg-bad" data-widget-error>
        <div className="cm-art-err">위젯을 그리지 못했어요: {parsed.error}</div>
        <pre className="cm-art-code"><code>{raw}</code></pre>
      </div>
    );
  }
  const w = parsed.widget, [label, Icon] = WIDGET_META[w.type], title = w.title || label;

  const openMenu = async () => {
    if (menu) return setMenu(null);
    setMenu('loading'); setErr('');
    try {
      const d = await api('GET', `/api/canvases?agent=${encodeURIComponent(agentId)}&as=${encodeURIComponent(as || '')}`);
      setMenu((cur) => (cur === 'loading' ? (d.canvases || []).filter((c) => c.agentId === agentId) : cur));
    } catch (e) { setMenu(null); setErr(`보드 목록을 못 불러왔어요 (${e.message})`); }
  };
  const addTo = async (cv) => {
    setMenu(null); setBusy(true); setErr('');
    try {
      const y = (cv.nodes || []).reduce((m, n) => Math.max(m, (+n.y || 0) + (+n.h || 0)), 0);
      const [wd, ht] = SIZE[w.type];
      const node = { id: nid(), kind: 'widget', x: 0, y, w: wd, h: ht, data: { widget: w } };
      const d = await api('POST', `/api/canvases/${encodeURIComponent(cv.id)}/ops`, { ops: [{ op: 'add', node }], originId: 'widget-card' });
      if (!d.canvas?.nodes?.some((x) => x.id === node.id)) throw new Error('칸이 가득 찼어요');
      setAdded({ id: cv.id, name: d.canvas.name || cv.name });
    } catch (e) { setErr(`보드에 올리지 못했어요 (${e.message})`); }
    setBusy(false);
  };
  const addToNew = async () => {
    setMenu(null); setBusy(true); setErr('');
    try { const d = await api('POST', '/api/canvases', { as, name: title.slice(0, 60), agentId }); await addTo(d.canvas); }
    catch (e) { setErr(`보드를 만들지 못했어요 (${e.message})`); setBusy(false); }
  };

  return (
    <div className={`cm-wg ${bare ? 'bare' : ''}`} data-widget={w.type}>
      <div className="cm-art-bar">
        <Icon size={14} />
        <b className="cm-art-title" title={title}>{title}</b>
        {added ? (
          <span className="cm-wg-added" data-wg-added={added.id}>
            <IconCheck size={13} />보드에 올림
            <button className="cm-tb" data-wg-openboard title={`${added.name} 열기`} onClick={() => onOpen?.('board', added.id)}><IconOpen size={13} />열기</button>
          </span>
        ) : (
          <span className="cm-wg-menuwrap">
            <button className={`cm-tb ${menu ? 'on' : ''}`} data-wg-board disabled={!agentId || busy} aria-haspopup="menu" aria-expanded={!!menu}
              title={agentId ? '이 agent의 보드에 칸으로 올리기' : 'agent 대화에서만 올릴 수 있어요'} onClick={openMenu}><IconGrid size={13} />{busy ? '올리는 중' : '보드에 올리기'}</button>
            {menu && (
              <div className="cm-wg-menu" role="menu" aria-label="올릴 보드" onMouseLeave={() => setMenu(null)}>
                {menu === 'loading' ? <button disabled><span>불러오는 중…</span></button>
                  : menu.map((c) => <button key={c.id} role="menuitem" data-board={c.id} title={c.name} onClick={() => addTo(c)}><IconGrid size={14} /><span>{c.name}</span></button>)}
                {menu !== 'loading' && <>{menu.length > 0 && <hr />}<button role="menuitem" data-wg-newboard title="새 보드를 만들어 올리기" onClick={addToNew}><IconPlus size={14} /><span>새 보드</span></button></>}
              </div>
            )}
          </span>
        )}
        <button className={`cm-tb ${code ? 'on' : ''}`} data-wg-code aria-pressed={code} title="위젯 코드 보기" onClick={() => setCode((c) => !c)}><IconCode size={13} />코드</button>
      </div>
      {err && <div className="cm-art-err">{err}</div>}
      {code ? <pre className="cm-art-code"><code>{raw}</code></pre> : <WidgetView widget={w} as={as} onOpen={onOpen} />}
    </div>
  );
}
