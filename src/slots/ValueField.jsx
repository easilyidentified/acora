import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as Ic from './icons.jsx';
import { uiOf } from './nodeCatalog.js';
import { parse, serialize, refRaw, refLabel, srcLabel, preview, short, fieldRows, toUnits, unitsToSegs, readDragData, firstRow, pathChips } from './valueRefs.js';
import { ICONS as PICK_ICONS } from './NodePicker.jsx';
import './valueField.css';
import './workflowExtra.css';

/**
 * 값 칸: 글 틀의 {{참조}}를 식 대신 칩(아이콘 + "가져오기 · 금액")으로 보여 주는 입력. 저장 값은 엔진 글 그대로 (valueRefs.js)
 *   value: string                 지금 값 (예: '결제 실패 {{$.length}}건')
 *   onChange(next: string)        고칠 때마다 새 글
 *   sources: { [nodeId | '$']: { label?, type?, sample? } }
 *       '$' = 이 노드가 받은 값(들어온 화살표). 다른 키 = 앞 노드 id → {{n1.text}}
 *       label 없으면 type(노드 종류)의 이름(nodeCatalog.uiOf). type = 칩 아이콘. sample = 마지막 실행 출력(파싱한 값) → 미리 보기·'+' 목록
 *   multiline?: bool              여러 줄 (Enter = 줄바꿈). 아니면 Enter 무시, 붙여 넣은 줄바꿈은 띄어쓰기
 *   placeholder?: string
 *   되돌리기: Ctrl+Z / 다시: Ctrl+Shift+Z · Ctrl+Y (칸 안 기록, 칩 넣기·빼기 포함. 연달아 친 글자는 한 번에)
 *   expr?: bool                   식 자리(map 값·조건 왼쪽·content: evalExpr)면 true → '{{ }}' 없는 '$.경로' 하나도 칩. 글 틀 자리(agent prompt·notify message·fetch url: fillTemplate)는 false
 *
 * 받은 것 표(FlowEditor IoTable/kvRows 등)의 줄을 끌 수 있게 하려면:
 *   import { DRAG_MIME, makeDragData, refRaw } from './valueRefs.js';
 *   <tr draggable onDragStart={(e) => {
 *     e.dataTransfer.setData(DRAG_MIME, makeDragData({ node: '$', path: "$[0].amount" }));  // 받은 값이면 node '$', 앞 노드 출력이면 그 id
 *     e.dataTransfer.setData('text/plain', refRaw('$', "$[0].amount") || '');             // 선택: 보통 글 칸에 놓으면 식 글로
 *     e.dataTransfer.effectAllowed = 'copy';
 *   }}>
 *   path 만들기 = valueRefs.joinPath(부모 path, 칸 이름 또는 줄 번호, node). null 이면 그 줄은 끌 수 없게 (엔진 문법 밖 이름)
 */

const IconCode = ({ size = 14 }) => (
  <svg className="ic" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="9 7 4 12 9 17" /><polyline points="15 7 20 12 15 17" /></svg>
);
const iconOf = (node, src) => (src?.type ? Ic[`Icon${uiOf(src.type).icon}`] || PICK_ICONS[uiOf(src.type).icon] : node === '$' ? Ic.IconInto : null) || Ic.IconBox;

// ---------- 편집기 DOM ↔ 단위 (글자 1 · 칩 1) ----------
const refOf = (el) => ({ kind: 'ref', node: el.dataset.node, path: el.dataset.path, raw: el.dataset.raw, ...(el.dataset.bare ? { bare: true } : {}), el });
// DOM을 읽어 단위 배열. stop { node, offset } 이 주어지면 그 자리의 단위 수(caret)도
function walk(root, stop) {
  const units = []; let caret = null;
  const visit = (el) => {
    const kids = el.childNodes;
    for (let i = 0; i < kids.length; i++) {
      if (stop && el === stop.node && i === stop.offset) caret = units.length;
      const k = kids[i];
      if (k.nodeType === 3) {
        if (stop && k === stop.node) caret = units.length + stop.offset;
        const s = k.nodeValue; for (let j = 0; j < s.length; j++) units.push(s[j]);
      } else if (k.nodeType === 1) {
        if (k.dataset?.vfChip !== undefined) { /* 우리가 그린 칩만 (밖에서 들어온 data-raw는 글로 읽음) */ units.push(refOf(k)); if (stop && k !== stop.node && k.contains(stop.node)) caret = units.length; }
        else if (k.tagName === 'BR') { if (k !== el.lastChild) units.push('\n'); } // 끝 BR = 빈 줄 자리표시
        else { if (/^(DIV|P|LI)$/.test(k.tagName) && units.length && units.at(-1) !== '\n') units.push('\n'); visit(k); }
      }
    }
    if (stop && el === stop.node && stop.offset >= kids.length) caret = units.length;
  };
  visit(root);
  return { units, caret };
}
// 단위 수 k 자리에 커서 (다시 그린 직후: 글 노드 · 칩 · 끝 BR 만 있음)
function placeCaret(root, k) {
  const r = document.createRange();
  let done = false;
  for (const n of root.childNodes) {
    const len = n.nodeType === 3 ? n.nodeValue.length : n.tagName === 'BR' ? 0 : 1;
    if (n.nodeType === 3 && k <= len) { r.setStart(n, k); done = true; break; }
    if (n.nodeType !== 3 && k === 0) { r.setStartBefore(n); done = true; break; }
    k -= len;
  }
  if (!done) r.setStart(root, root.childNodes.length);
  r.collapse(true);
  const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
}
const pointRange = (x, y) => {
  if (document.caretRangeFromPoint) return document.caretRangeFromPoint(x, y);
  const p = document.caretPositionFromPoint?.(x, y);
  return p ? { startContainer: p.offsetNode, startOffset: p.offset } : null;
};

function Chip({ seg, sources, samples }) {
  const src = sources[seg.node], Icon = iconOf(seg.node, src);
  const has = samples[seg.node] !== undefined;
  const tip = `${firstRow(seg) ? '첫 줄 · ' : ''}${seg.raw}${has ? `\n= ${short(preview(seg, samples), 120) || '(없음)'}` : ''}`;
  return (
    <span className={`vf-chip${seg.node !== '$' && !src ? ' miss' : ''}`} contentEditable={false} data-vf-chip="" data-raw={seg.raw} data-node={seg.node} data-path={seg.path} data-bare={seg.bare ? '1' : undefined} title={tip}>
      <Icon size={12} /><span className="vf-chip-t">{refLabel(seg, { sources })}</span>
      <span className="vf-chip-x" data-x role="button" aria-label="빼기" title="빼기"><Ic.IconX size={10} /></span>
    </span>
  );
}

// '+' 목록: 값을 준 노드마다 머리 줄(전체 값) + 출력 예시의 칸 나무
function ValueMenu({ sources, onPick }) {
  const [open, setOpen] = useState(() => new Set());
  const ids = Object.keys(sources).sort((a, b) => (a === '$' ? -1 : b === '$' ? 1 : 0));
  const toggle = (k) => setOpen((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  return (
    <div className="vf-menu" role="menu">
      {ids.map((id) => {
        const s = sources[id] || {}, Icon = iconOf(id, s);
        const rows = fieldRows(id, s.sample, (p) => open.has(`${id}|${p}`));
        return (
          <div key={id} className="vf-grp">
            <button type="button" className="vf-row vf-src" role="menuitem" data-vf-pick={refRaw(id, '$') || ''} title={refRaw(id, '$') || ''} onClick={() => onPick({ node: id, path: '$' })}>
              <Icon size={13} /><span className="vf-row-k">{srcLabel(id, { sources })}</span>{s.sample !== undefined && <span className="vf-row-v">{short(s.sample, 40)}</span>}
            </button>
            {rows.map((r) => (
              <div key={r.path} className="vf-line" style={{ paddingLeft: 6 + r.depth * 14 }}>
                <span className={`vf-tw${r.hasKids ? '' : ' none'}${r.open ? ' on' : ''}`} role={r.hasKids ? 'button' : undefined} onClick={r.hasKids ? () => toggle(`${id}|${r.path}`) : undefined}><Ic.IconChevron size={11} /></span>
                <button type="button" className="vf-row" role="menuitem" data-vf-pick={refRaw(id, r.path) || ''} title={refRaw(id, r.path) || ''} onClick={() => onPick({ node: id, path: r.path })}>
                  <span className="vf-row-k">{r.word}</span><span className="vf-row-v">{r.value && typeof r.value === 'object' ? (Array.isArray(r.value) ? `${r.value.length}개` : '') : short(r.value, 40)}</span>
                </button>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

export default function ValueField({ value = '', onChange, sources = {}, multiline = false, placeholder = '', expr = false }) {
  value = value == null ? '' : String(value);
  const boxRef = useRef(null), edRef = useRef(null), rawRef = useRef(null);
  const emitted = useRef(value);          // 마지막으로 내보낸(또는 받은) 글
  const caret = useRef(null);             // 마지막 커서 { a, b } (단위 수)
  const pending = useRef(null);           // 다시 그린 뒤 둘 커서
  const composing = useRef(false);        // 한글 입력 중
  const [snap, setSnap] = useState(() => parse(value, { expr }));
  const [ver, setVer] = useState(0);      // 바뀌면 편집기를 새로 그림 (칩을 넣거나 뺄 때만)
  const [raw, setRaw] = useState(false);
  const [menu, setMenu] = useState(false);
  const [over, setOver] = useState(false);
  const hist = useRef({ list: [value], i: 0, t: 0, grp: false }); // 되돌리기 기록 (값 글)
  const record = (s, group) => {
    const h = hist.current; if (h.list[h.i] === s) return;
    const now = Date.now();
    if (group && h.grp && now - h.t < 800 && h.i > 0 && h.i === h.list.length - 1) h.list[h.i] = s; // 연달아 친 글자는 한 칸
    else { h.list = h.list.slice(0, h.i + 1); h.list.push(s); if (h.list.length > 100) h.list.shift(); h.i = h.list.length - 1; }
    h.t = now; h.grp = group;
  };
  const samples = useMemo(() => Object.fromEntries(Object.entries(sources).map(([k, s]) => [k, s?.sample])), [sources]);

  const redraw = (segs, at = null) => { setSnap(segs); setVer((v) => v + 1); pending.current = at; };
  // 밖에서 값이 바뀜 (다른 노드 선택·식 보기에서 고침) → 다시 그림
  useEffect(() => { if (value !== emitted.current) { emitted.current = value; caret.current = null; hist.current = { list: [value], i: 0, t: 0, grp: false }; redraw(parse(value, { expr })); } }, [value, expr]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { const root = edRef.current; if (root && pending.current != null) { root.focus(); placeCaret(root, pending.current); pending.current = null; } }, [ver]);
  useEffect(() => {
    if (!menu) return undefined;
    const down = (e) => { if (!boxRef.current?.contains(e.target)) setMenu(false); };
    const key = (e) => { if (e.key === 'Escape') setMenu(false); };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [menu]);

  const send = (s, group = false) => { emitted.current = s; if (!composing.current) record(s, group); if (s !== value) onChange?.(s); };
  // 되돌리기·다시 (Ctrl+Z · Ctrl+Shift+Z · Ctrl+Y). 키 이름 대신 code (한글 입력 상태에서도)
  const undoKey = (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return false;
    const redo = (e.code === 'KeyZ' && e.shiftKey) || e.code === 'KeyY', undo = e.code === 'KeyZ' && !e.shiftKey;
    if (!undo && !redo) return false;
    e.preventDefault();
    const h = hist.current, j = h.i + (undo ? -1 : 1);
    if (j < 0 || j >= h.list.length) return true;
    h.i = j; h.grp = false;
    const v = h.list[j]; emitted.current = v; onChange?.(v);
    if (!raw) { const segs = parse(v, { expr }); caret.current = null; redraw(segs, toUnits(segs).length); }
    return true;
  };
  const measure = () => {
    const root = edRef.current, sel = window.getSelection();
    if (!root || !sel?.rangeCount || !root.contains(sel.anchorNode)) return null;
    const r = sel.getRangeAt(0), a = walk(root, { node: r.startContainer, offset: r.startOffset }), b = walk(root, { node: r.endContainer, offset: r.endOffset });
    return { units: a.units, a: a.caret ?? a.units.length, b: b.caret ?? b.units.length };
  };
  const remember = () => { const m = measure(); if (m) caret.current = { a: Math.min(m.a, m.b), b: Math.max(m.a, m.b) }; };
  const emitDom = () => { if (edRef.current) send(serialize(unitsToSegs(walk(edRef.current, null).units)), true); };
  // 고른 자리(sel)를 ins(단위)로 바꾸고 다시 그림
  const replace = (ins, sel) => {
    const root = edRef.current; if (!root) return;
    const m = sel || measure() || { units: walk(root, null).units, ...(caret.current || {}) };
    const units = m.units, n = units.length;
    const a = Math.min(m.a ?? n, n), b = Math.min(Math.max(m.b ?? a, a), n);
    units.splice(a, b - a, ...ins);
    const segs = unitsToSegs(units);
    send(serialize(segs)); caret.current = { a: a + ins.length, b: a + ins.length };
    redraw(segs, a + ins.length);
  };
  const insertRef = ({ node, path }, sel) => {
    const r = refRaw(node, path); if (!r) return;
    if (raw) { // 식 보기: 글 커서 자리에 원문
      const t = rawRef.current, s = t ? t.selectionStart : value.length, e = t ? t.selectionEnd : value.length;
      const next = value.slice(0, s) + r + value.slice(e); emitted.current = next; record(next, false); onChange?.(next);
      requestAnimationFrame(() => { if (t) { t.focus(); t.selectionStart = t.selectionEnd = s + r.length; } });
      return;
    }
    replace([{ kind: 'ref', node, path, raw: r }], sel);
  };

  // ---------- 편집기 이벤트 ----------
  const onKeyDown = (e) => {
    if (undoKey(e)) return;
    if (e.key !== 'Enter' || e.nativeEvent.isComposing || composing.current) return;
    e.preventDefault();
    if (multiline) replace(['\n']);
  };
  const onPaste = (e) => {
    e.preventDefault();
    let t = e.clipboardData.getData('text/plain') || '';
    t = multiline ? t.replace(/\r\n?/g, '\n') : t.replace(/\r?\n/g, ' ');
    if (t) replace(toUnits(parse(t)));
  };
  const onMouseDown = (e) => { if (e.target.closest?.('[data-x]')) e.preventDefault(); };
  const onClick = (e) => {
    const x = e.target.closest?.('[data-x]'); if (!x) return;
    const chip = x.closest('[data-raw]'), { units } = walk(edRef.current, null), i = units.findIndex((u) => typeof u === 'object' && u.el === chip);
    if (i >= 0) replace([], { units, a: i, b: i + 1 });
  };
  // 칸을 벗어날 때: 손으로 친 {{…}} 를 칩으로 (커서 자리는 앞쪽 글 길이로 옮겨 셈)
  const onBlur = () => {
    if (composing.current || !edRef.current) return;
    remember();
    const { units } = walk(edRef.current, null), segs = parse(emitted.current, { expr });
    const chips = units.filter((u) => typeof u === 'object').length;
    if (segs.filter((g) => g.kind === 'ref').length === chips) return;
    if (caret.current) { const pre = serialize(unitsToSegs(units.slice(0, caret.current.a))), k = toUnits(parse(pre)).length; caret.current = { a: k, b: k }; }
    redraw(segs);
  };

  // ---------- 끌어 놓기 (칸 전체가 받음) ----------
  // 놓기는 모두 여기서 받음 (브라우저가 밖의 글·태그를 편집기에 그대로 넣지 않게): 값 끌기(DRAG_MIME) = 칩, 그 밖 = 보통 글만
  const onDragOver = (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; if (!over) setOver(true); };
  const onDragLeave = (e) => { if (!boxRef.current?.contains(e.relatedTarget)) setOver(false); };
  const onDrop = (e) => {
    setOver(false);
    e.preventDefault();
    const ref = readDragData(e.dataTransfer);
    let text = ref ? '' : e.dataTransfer.getData('text/plain') || '';
    if (!ref && !text) return;
    text = multiline ? text.replace(/\r\n?/g, '\n') : text.replace(/\r?\n/g, ' ');
    if (raw) {
      if (ref) insertRef(ref);
      else { const t = rawRef.current, a = t ? t.selectionStart : value.length, next = value.slice(0, a) + text + value.slice(a); emitted.current = next; record(next, false); onChange?.(next); }
      return;
    }
    const root = edRef.current, pr = root ? pointRange(e.clientX, e.clientY) : null;
    const at = pr && root.contains(pr.startContainer) ? walk(root, { node: pr.startContainer, offset: pr.startOffset }) : null;
    const sel = root ? (at ? { units: at.units, a: at.caret, b: at.caret } : { units: walk(root, null).units, a: null }) : undefined;
    if (ref) insertRef(ref, sel); else replace(text.split(''), sel);
  };

  const kids = useMemo(() => snap.map((g, i) => (g.kind === 'text' ? g.text : <Chip key={`c${i}`} seg={g} sources={sources} samples={samples} />)), [snap, sources, samples]);
  const hasSources = Object.keys(sources).length > 0;

  return (
    <div ref={boxRef} className={`vf${multiline ? ' vf-multi' : ''}${over ? ' vf-over' : ''}`} data-vf onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop}>
      {raw
        ? (multiline
          ? <textarea ref={rawRef} className="vf-raw" data-vf-raw rows={5} value={value} placeholder={placeholder} spellCheck={false} onKeyDown={undoKey} onChange={(e) => { emitted.current = e.target.value; record(e.target.value, true); onChange?.(e.target.value); }} />
          : <input ref={rawRef} className="vf-raw" data-vf-raw value={value} placeholder={placeholder} spellCheck={false} onKeyDown={undoKey} onChange={(e) => { emitted.current = e.target.value; record(e.target.value, true); onChange?.(e.target.value); }} />)
        : <div key={ver} ref={edRef} className={`vf-ed${value === '' ? ' vf-empty' : ''}`} data-vf-ed data-ph={placeholder} role="textbox" aria-multiline={multiline || undefined}
            contentEditable suppressContentEditableWarning spellCheck={false}
            onInput={() => { emitDom(); remember(); }} onKeyDown={onKeyDown} onKeyUp={remember} onMouseUp={remember} onPaste={onPaste}
            onMouseDown={onMouseDown} onClick={onClick} onBlur={onBlur} onDragStart={(e) => e.preventDefault()}
            onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; emitDom(); remember(); }}>
            {kids}{multiline && <br />}
          </div>}
      <div className="vf-tools">
        <button type="button" className={`vf-ib${menu ? ' on' : ''}`} data-vf-add title="값 넣기" aria-label="값 넣기" disabled={!hasSources} onMouseDown={(e) => e.preventDefault()} onClick={() => { if (!raw) remember(); setMenu(!menu); }}><Ic.IconPlus size={13} /></button>
        <button type="button" className={`vf-ib${raw ? ' on' : ''}`} data-vf-raw-toggle title="식 보기" aria-label="식 보기" aria-pressed={raw} onClick={() => { setRaw(!raw); setMenu(false); caret.current = null; if (raw) redraw(parse(value, { expr })); }}><IconCode size={13} /></button>
      </div>
      {menu && <ValueMenu sources={sources} onPick={(r) => { setMenu(false); insertRef(r, raw ? undefined : { units: edRef.current ? walk(edRef.current, null).units : [], ...(caret.current || {}) }); }} />}
    </div>
  );
}

/**
 * 경로 칩 칸: 값 안의 한 곳(경로)을 고르는 칸. 글자 '$.a[0].b' 대신 칩 줄 [a] › [1번째] › [b] 로 보이고, 누르면 data의 칸 나무에서 고름
 *   value: '' | '$…' 경로   onChange(경로|'')   data: 고를 값 (없으면 나무 없음, 지금 칩만)
 *   clear: 비우기 허용 (빈 값 = 전체)   placeholder: 빈 값일 때 보일 말   label: aria
 * 칸이 data에 없으면 그 칩부터 경고 색 (miss). 문법 밖 값은 그 글 그대로 (고급 편집에서 고침)
 */
export function PathField({ value = '', onChange, data, clear = true, placeholder = '전체', label }) {
  const [menu, setMenu] = useState(false);
  const [open, setOpen] = useState(() => new Set());
  const boxRef = useRef(null);
  useEffect(() => {
    if (!menu) return undefined;
    const down = (e) => { if (!boxRef.current?.contains(e.target)) setMenu(false); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setMenu(false); } };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key, true); };
  }, [menu]);
  const chips = pathChips(value, data);
  const rows = data === undefined ? [] : fieldRows('$', data, (p) => open.has(p)).filter((r) => !/\.length$/.test(r.path) || r.word !== '개수');
  const toggle = (k) => setOpen((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const pick = (p) => { setMenu(false); if (p !== value) onChange?.(p); };
  const miss = chips?.some((c) => c.miss);
  return (
    <span className="pf" ref={boxRef} data-pf>
      <button type="button" className={`pf-box${menu ? ' on' : ''}`} data-pf-box aria-label={label} aria-expanded={menu} title={miss ? '없는 칸' : label} onClick={() => setMenu(!menu)}>
        {chips === null ? <span className="pf-chip miss">{value}</span>
          : !chips.length ? <span className="pf-ph">{placeholder}</span>
          : chips.map((c, i) => <React.Fragment key={c.path}>{i > 0 && <Ic.IconChevron size={10} />}<span className={`pf-chip${c.miss ? ' miss' : ''}`} data-pf-chip={c.word}>{c.word}</span></React.Fragment>)}
      </button>
      {clear && value && <button type="button" className="pf-x" data-pf-clear title="비우기 (전체)" aria-label="비우기" onClick={() => pick('')}><Ic.IconX size={11} /></button>}
      {menu && (
        <div className="vf-menu" role="menu" data-pf-menu>
          {clear && <button type="button" className="vf-row vf-src" role="menuitem" data-pf-pick="" onClick={() => pick('')}><Ic.IconInto size={13} /><span className="vf-row-k">{placeholder}</span></button>}
          {rows.map((r) => (
            <div key={r.path} className="vf-line" style={{ paddingLeft: 6 + r.depth * 14 }}>
              <span className={`vf-tw${r.hasKids ? '' : ' none'}${r.open ? ' on' : ''}`} role={r.hasKids ? 'button' : undefined} onClick={r.hasKids ? () => toggle(r.path) : undefined}><Ic.IconChevron size={11} /></span>
              <button type="button" className="vf-row" role="menuitem" data-pf-pick={r.path} onClick={() => pick(r.path)}>
                <span className="vf-row-k">{r.word}</span><span className="vf-row-v">{r.value && typeof r.value === 'object' ? (Array.isArray(r.value) ? `${r.value.length}개` : '') : short(r.value, 40)}</span>
              </button>
            </div>
          ))}
          {data === undefined && <div className="pf-none" title="실행하면 고를 칸이 보임"><Ic.IconPlay size={16} /></div>}
        </div>
      )}
    </span>
  );
}
