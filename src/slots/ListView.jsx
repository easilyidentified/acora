import React, { useContext, useEffect, useRef, useState } from 'react';
import { IconAlert, IconBranch, IconChevronL, IconChevron, IconClock, IconFlag, IconFlow, IconPlay, IconPlus, IconReturn, IconX } from './icons.jsx';
import { PlanCtx, Field, AnsBubble, TagButton } from './planShared.jsx';
import { whenText, itemType, itemName } from '../../shared/plan.mjs';
import * as ops from './planOps.js';
import { optKey } from './planRows.js';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 목록 보기 (11-29 Track I): 같은 초안을 위에서 아래로. 편집은 전부 planOps (캔버스와 같은 동작·같은 되돌리기)
 * - 왼쪽 = 번호 노드 + 세로 선 (시작점 = 채운 원 ▶, 갈래 = 마름모), 오른쪽 = 노드 글 (상자 없음, 눌러서 그 자리에서 고침)
 * - 갈라지는 곳 = 고른 하나만 (번호 노드 양옆 ‹ › · Shift+휠 · 제목 옆 '1 / 4'). 고른 것에 따라 아래 줄이 바뀜
 * - 줄 사이 선에 올리면 + (마우스를 따라감) → [단계 | 갈래 | 있는 노드로 | 끊기] · 번호 노드에 올리면 왼쪽 + = 병렬 하나 더
 * - 줄 계산 = planRows.js listRows (Editor가 계산해 rows로 넘김), 고름(choice)·지도도 Editor가 들고 있음
 * 선택자: [data-plan-list] [data-list-row=id][data-kind][data-on] [data-list-node=id] [data-list-prev] [data-list-next] [data-list-count] [data-list-port]
 *   [data-list-par] [data-list-line=i] [data-list-plus] [data-list-menu] [data-list-act=step|branch|link|cut] [data-list-pick=id] [data-list-loop=id] · 글 칸은 캔버스와 같은 [data-plan-name] [data-plan-text] …
 */
export default function ListView({ nodes, edges, rows: lr, choice, setChoice, act, select }) {
  const ed = useContext(PlanCtx), ro = ed.readOnly;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const sel = nodes.find((n) => n.selected)?.id || null;
  const [line, setLine] = useState(null); // { i, y } 선 위 + 자리
  const [menu, setMenu] = useState(null); // { x, y, from, port, edge?, pick? }
  const ref = useRef(), wheelT = useRef(0);
  // 고른 노드가 보이게 스크롤
  useEffect(() => { if (sel) ref.current?.querySelector(`[data-list-row="${CSS.escape(sel)}"]`)?.scrollIntoView({ block: 'nearest' }); }, [sel, lr.rows.length]);
  useEffect(() => {
    if (!menu) return undefined;
    const down = (e) => { if (!e.target.closest?.('[data-list-menu]')) setMenu(null); }, key = (e) => { if (e.key === 'Escape') setMenu(null); };
    window.addEventListener('pointerdown', down, true); window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', key, true); };
  }, [menu]);

  const cycle = (split, dir) => { const n = split.opts.length; setChoice({ ...choice, [split.key]: optKey(split.opts[(split.idx + dir + n) % n]) }); };
  const openMenu = (e, m) => { e.stopPropagation(); const b = ref.current.getBoundingClientRect(); setMenu({ ...m, x: Math.min(e.clientX - b.left + 8, b.width - 170), y: e.clientY - b.top + ref.current.scrollTop - 8 }); setLine(null); };
  const run = (fn) => { setMenu(null); act(fn); };
  const onLine = (e, i) => { const r = e.currentTarget.getBoundingClientRect(); setLine({ i, y: Math.max(8, Math.min(r.height - 8, e.clientY - r.top)) }); };

  // 줄 하나의 왼쪽 (번호 노드 + 아래 선)
  const gutter = (row, i, next) => {
    const n = row.type === 'node' ? byId.get(row.id) : null, k = n?.data.node.kind;
    const num = n && k === 'step' ? ed.numOf(n.id) : '';
    const lineTo = next ? { edge: next.via?.edge, from: next.via?.from, port: next.via?.port } : (row.type === 'node' && !row.off && lr.tail?.from === row.id ? { from: row.id, port: ops.freePort({ nodes, edges }, row.id) } : null);
    return (
      <div className="pl-lgut">
        {!ro && n && k !== 'start' && <button type="button" className="pl-lpar" data-list-par title={t('listView.row.addParallel')} aria-label={t('listView.row.addParallel')} onClick={(e) => { e.stopPropagation(); act((d) => ops.addParallel(d, n.id)); }}><IconPlus size={12} /></button>}
        {row.split && <button type="button" className="ib pl-lnav prev" data-list-prev title={t('listView.row.prev')} aria-label={t('listView.row.prev')} onClick={(e) => { e.stopPropagation(); cycle(row.split, -1); }}><IconChevronL size={14} /></button>}
        {row.type === 'loop'
          ? <span className="pl-lnode loop" data-list-node={row.to} title={t('listView.row.loopBack')}><IconReturn size={13} /></span>
          : row.off ? <span className="pl-lnode off" data-list-node={row.id} title={t('listView.row.notConnected')} aria-label={t('listView.row.notConnected')} onClick={() => select(row.id)}><IconAlert size={12} /></span>
            : <span className={`pl-lnode ${k}`} data-list-node={row.id} title={k === 'start' ? t('listView.row.kind.start') : k === 'branch' ? t('listView.row.kind.branch') : t('listView.row.kind.step')} onClick={() => select(row.id)}>
              {k === 'start' ? <IconPlay size={13} /> : k === 'branch' ? <i className="pl-ldia" /> : num}
            </span>}
        {row.split && <button type="button" className="ib pl-lnav next" data-list-next title={t('listView.row.next')} aria-label={t('listView.row.next')} onClick={(e) => { e.stopPropagation(); cycle(row.split, 1); }}><IconChevron size={14} /></button>}
        {lineTo && <div className={`pl-lline ${next ? '' : 'tail'}`} data-list-line={i} onMouseMove={ro ? undefined : (e) => onLine(e, i)} onMouseLeave={() => setLine(null)}>
          {!ro && line?.i === i && <button type="button" className="pl-lplus" data-list-plus style={{ top: line.y }} title={t('listView.row.addHere')} aria-label={t('listView.row.addHere')} onClick={(e) => openMenu(e, lineTo)}><IconPlus size={12} /></button>}
        </div>}
      </div>
    );
  };
  // 오른쪽 글 (상자 없음)
  const body = (row) => {
    if (row.type === 'loop') {
      const t = byId.get(row.to)?.data.node;
      return <div className="pl-lc loop" data-list-loop={row.to} onClick={() => select(row.to)}><span className="pl-lback"><IconReturn size={12} />{ed.numOf(row.to) || (t?.kind === 'branch' ? <IconBranch size={12} /> : '')}</span><span className="pl-lmuted aw-ellipsis">{t?.name || t?.items?.find((x) => x.text.trim())?.text || ''}</span></div>;
    }
    const n = byId.get(row.id), node = n.data.node, id = n.id, br = node.kind === 'branch';
    const set = (patch, typing = false) => ed.update(id, patch, typing); // typing = 글자 입력 (Plan.jsx와 같음)
    const setItem = (i, patch, typing = false) => set((cur) => ({ items: cur.items.map((x, j) => (j === i ? { ...x, ...patch } : x)) }), typing);
    const head = <>
      {row.split && <span className="pl-lcount" data-list-count title={t('listView.row.splitCount')}>{row.split.idx + 1} / {row.split.opts.length}</span>}
      {(row.via?.port === 'yes' || row.via?.port === 'no') && <span className="pl-lport" data-list-port={row.via.port}>{ops.PORT_LABEL[row.via.port]}</span>}
    </>;
    if (node.kind === 'start') {
      return <div className="pl-lc start" onClick={() => select(id)}><div className="pl-lh">{node.when ? <span className="pl-lwhen" title={t('listView.start.when')}><IconClock size={12} />{whenText(node.when)}</span> : null}</div></div>;
    }
    return (
      <div className="pl-lc" onClick={() => select(id)}>
        <div className="pl-lh">
          <Field className="pl-lname" data-plan-name value={node.name || ''} maxLength={60} placeholder={br ? t('listView.row.kind.branch') : t('listView.row.kind.step')} title={t('common.name')} readOnly={ro} onValue={(name) => set({ name }, true)} onFocus={() => select(id)} />
          {head}
          {!br && <AnsBubble id={id} node={node} ed={ed} />}
          {!ro ? <button type="button" className={`pl-lpause ${node.pause ? 'on' : ''}`} data-plan-pause aria-pressed={!!node.pause} title={t('listView.pause.title')} aria-label={t('listView.pause.ariaLabel')} onClick={(e) => { e.stopPropagation(); set({ pause: !node.pause }); }}><IconFlag size={12} /></button>
            : node.pause ? <span className="pl-lpause on"><IconFlag size={12} /></span> : null}
        </div>
        {node.items.map((it, i) => (
          <div className="pl-litem" key={i} data-plan-item={i}>
            <TagButton id={id} i={i} it={it} ed={ed} className="pl-ltype" />
            {itemType(it.type) === 'blank' && <Field className="pl-llabel" data-plan-label value={it.label || ''} maxLength={30} placeholder={t('listView.item.labelPlaceholder')} title={t('listView.item.labelPlaceholder')} readOnly={ro} onValue={(label) => setItem(i, { label }, true)} onFocus={() => select(id)} />}
            <Field as="textarea" className="pl-ltext" data-plan-text rows={1} value={it.text} title={itemName(it)} aria-label={itemName(it)} readOnly={ro} onValue={(text) => setItem(i, { text }, true)} onFocus={() => select(id)} />
            {!ro && <button type="button" className="ib pl-lx" data-plan-item-del title={t('listView.item.deleteRow')} aria-label={t('listView.item.deleteRow')} onClick={(e) => { e.stopPropagation(); set({ items: node.items.filter((_, j) => j !== i) }); }}><IconX size={11} /></button>}
          </div>
        ))}
        {!ro && <button type="button" className="ib pl-ladd" data-plan-item-add title={t('listView.item.addItem')} aria-label={t('listView.item.addItem')} onClick={(e) => { e.stopPropagation(); set({ items: [...node.items, { type: 'query', text: '' }] }); }}><IconPlus size={11} /></button>}
      </div>
    );
  };
  const onWheel = (e, split) => { if (!split || !e.shiftKey) return; const now = Date.now(); if (now < wheelT.current) return; wheelT.current = now + 250; cycle(split, (e.deltaY || e.deltaX) > 0 ? 1 : -1); };
  const main = lr.rows.filter((x) => !x.off), off = lr.rows.filter((x) => x.off);
  const others = menu?.pick ? nodes.filter((n) => n.id !== menu.from && n.data.node.kind !== 'start') : [];
  return (
    <div className={`pl-list ${ro ? 'ro' : ''}`} ref={ref} data-plan-list tabIndex={-1}>
      {main.map((row, i) => (
        <div key={row.type === 'loop' ? `loop:${row.to}` : row.id} className={`pl-lrow ${row.type} ${row.kind || ''} ${row.id && row.id === sel ? 'on' : ''}`} data-list-row={row.id || `loop:${row.to}`} data-kind={row.kind || 'loop'}
          {...(row.id && row.id === sel ? { 'data-on': '' } : {})} onWheel={(e) => onWheel(e, row.split)}>
          {gutter(row, i, main[i + 1])}
          {body(row)}
        </div>
      ))}
      {off.length > 0 && <div className="pl-loff-sep" aria-hidden="true" />}
      {off.map((row) => (
        <div key={row.id} className={`pl-lrow off ${row.kind} ${row.id === sel ? 'on' : ''}`} data-list-row={row.id} data-kind={row.kind} data-plan-off="" {...(row.id === sel ? { 'data-on': '' } : {})}>
          {gutter(row, -1, null)}
          {body(row)}
        </div>
      ))}
      {menu && (
        <div className="pl-menu pl-lmenu" role="menu" data-list-menu style={{ left: menu.x, top: menu.y }}>
          {!menu.pick ? <>
            <button role="menuitem" data-list-act="step" title={t('listView.row.kind.step')} onClick={() => run((d) => (menu.edge ? ops.insertOnEdge(d, menu.edge, 'step') : ops.addAfter(d, menu.from, 'step', menu.port)))}><IconFlow size={13} />{t('listView.row.kind.step')}</button>
            <button role="menuitem" data-list-act="branch" title={t('listView.row.kind.branch')} onClick={() => run((d) => (menu.edge ? ops.insertOnEdge(d, menu.edge, 'branch') : ops.addAfter(d, menu.from, 'branch', menu.port)))}><IconBranch size={13} />{t('listView.row.kind.branch')}</button>
            <button role="menuitem" data-list-act="link" title={t('listView.menu.linkToExistingTitle')} onClick={() => setMenu({ ...menu, pick: true })}><IconReturn size={13} />{t('listView.menu.linkToExisting')}</button>
            {menu.edge && <button role="menuitem" data-list-act="cut" title={t('listView.menu.disconnectTitle')} onClick={() => run((d) => ops.disconnect(d, menu.edge))}><IconX size={13} />{t('listView.menu.disconnect')}</button>}
          </> : others.length ? others.map((n) => (
            <button key={n.id} role="menuitem" data-list-pick={n.id} title={n.data.node.name || ''} onClick={() => run((d) => ops.connect(d, menu.from, menu.port, n.id))}>
              <span className={`pl-lpick ${n.data.node.kind}`}>{n.data.node.kind === 'branch' ? <IconBranch size={11} /> : ed.numOf(n.id) || <IconAlert size={11} />}</span><span className="aw-ellipsis">{n.data.node.name || n.data.node.items?.find((x) => x.text.trim())?.text || ''}</span>
            </button>)) : <span className="pl-lnone">-</span>}
        </div>
      )}
    </div>
  );
}
