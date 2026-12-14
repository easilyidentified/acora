// md 글 칸 (v6 9-1 #2): 긴 글 칸 = md를 그려 보임 (대화와 같은 react-markdown + remark-gfm, 표는 표)
// 규칙 하나: 고치는 것은 언제나 그 조각의 원문. 보이는 것 = 그림
// - 표 칸: 누르면 그 칸의 원문 글을 그 자리에서 고침. 줄 위치 = remark가 주는 원문 위치, 칸 경계 = GFM 규칙(이스케이프 안 된 |)
// - 글 조각(문단·목록·제목…): 누르면 그 조각의 md 원문 칸 · [+] = 표에 줄 더하기 · 끝 '이어서 쓰기' = 뒤에 새 조각
// - 빈 칸 = 그냥 글 칸 (md를 쓰거나 붙여 넣기). 값 = md 글 하나 (고칠 때마다 바로 올림)
// selector: [data-md-field] [data-md-s] [data-md-row][data-md-col] [data-md-cell-in] [data-md-src] [data-md-addrow] [data-md-more]
import React, { createContext, useContext, useState } from 'react';
import Markdown from 'react-markdown';
import { MD_PLUGINS, CodeBlock } from '../md.jsx';
import { t } from '../../shared/i18n/index.mjs';

// 표 줄 원문 → 칸 자리 [{s, e}] (줄 안 위치). 앞뒤 | 는 경계일 뿐 칸이 아님 (GFM)
export function rowCells(line) {
  const bars = [];
  for (let i = 0; i < line.length; i++) { if (line[i] === '\\') { i++; continue; } if (line[i] === '|') bars.push(i); }
  const cuts = [-1, ...bars, line.length], cells = [];
  for (let k = 0; k < cuts.length - 1; k++) cells.push({ s: cuts[k] + 1, e: cuts[k + 1] });
  if (bars.length && !line.slice(0, bars[0]).trim()) cells.shift();
  if (bars.length && !line.slice(bars.at(-1) + 1).trim() && cells.length > 1) cells.pop();
  return cells;
}
const lineAt = (md, s) => { const e = md.indexOf('\n', s); return { s, e: e < 0 ? md.length : e }; };
// 칸 글 → 원문: 줄바꿈은 빈칸, 맨 | 는 \| (이미 \| 인 것은 그대로)
const cellSrc = (t) => String(t).replace(/\r?\n/g, ' ').replace(/\\?\|/g, (m) => (m === '|' ? '\\|' : m)).trim();
export function cellText(md, row, col) {
  const l = lineAt(md, row), line = md.slice(l.s, l.e), c = rowCells(line)[col];
  return c ? line.slice(c.s, c.e).trim() : '';
}
export function setCell(md, row, col, text) {
  const l = lineAt(md, row), line = md.slice(l.s, l.e), cells = rowCells(line), t = cellSrc(text);
  let next;
  if (col < cells.length) next = `${line.slice(0, cells[col].s)} ${t} ${line.slice(cells[col].e)}`;
  else { const raw = cells.map((c) => line.slice(c.s, c.e).trim()); while (raw.length < col) raw.push(''); raw[col] = t; next = `| ${raw.join(' | ')} |`; } // 모자란 칸을 채운 줄
  return md.slice(0, l.s) + next + md.slice(l.e);
}
// 표 끝에 빈 줄 하나 (칸 수 = 머리 줄) → 새 줄의 시작 위치
export function addRow(md, tableS, tableE) {
  const head = md.slice(tableS, lineAt(md, tableS).e), n = Math.max(1, rowCells(head).length);
  return { md: `${md.slice(0, tableE)}\n|${'  |'.repeat(n)}${md.slice(tableE)}`, row: tableE + 1 };
}

// remark가 준 원문 위치를 그림 요소에 붙임 (base = 이 조각이 전체 글에서 시작하는 곳). 맨 위 조각 = data-md-s·e, 표 칸 = 그 줄 시작·칸 번호 (모자란 칸도 채워 누를 수 있게)
const mdPos = (base) => () => (tree) => {
  for (const b of tree.children) {
    if (!b.position) continue;
    b.data = { ...b.data, hProperties: { ...b.data?.hProperties, dataMdS: b.position.start.offset + base, dataMdE: b.position.end.offset + base } };
    if (b.type !== 'table') continue;
    const cols = b.children[0]?.children.length || 0;
    for (const r of b.children) {
      while (r.children.length < cols) r.children.push({ type: 'tableCell', children: [] });
      r.children.forEach((c, i) => { c.data = { ...c.data, hProperties: { dataMdRow: r.position.start.offset + base, dataMdCol: i } }; });
    }
  }
};

// 그림 속 표 칸·표: 컴포넌트를 고정해 둠 → 값이 바뀌어도 같은 요소가 남고 위치(data-md-*)만 새로 → 칸을 고친 뒤 이어 누른 다른 칸도 맞는 위치
const CellCtx = createContext(null);
function Cell({ node, children, ...p }) {
  const { cell, md, onCell } = useContext(CellCtx), Tag = node.tagName, row = +p['data-md-row'], col = +p['data-md-col'];
  if (!(cell && cell.row === row && cell.col === col)) return <Tag {...p}>{children}</Tag>;
  return <Tag {...p}><input className="md-cell-in" data-md-cell-in autoFocus defaultValue={cellText(md, row, col)} onBlur={(e) => onCell(cell, e.target.value)}
    onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.blur(); } if (e.key === 'Escape') { e.stopPropagation(); onCell(null); } }} /></Tag>;
}
const Table = ({ node, children, ...p }) => (
  <div className="md-grid"><table {...p}>{children}</table>
    <button type="button" className="md-addrow" data-md-addrow={`${p['data-md-s']}:${p['data-md-e']}`} title={t('mdField.addRow')} aria-label={t('mdField.addRow')}>+</button></div>
);
const COMPONENTS = { pre: CodeBlock, td: Cell, th: Cell, table: Table, a: ({ children }) => <span>{children}</span>, img: () => null };
const MdView = ({ src, base }) => <Markdown remarkPlugins={[...MD_PLUGINS, mdPos(base)]} urlTransform={() => ''} components={COMPONENTS}>{src}</Markdown>;

export default function MdField({ value, onChange, label, placeholder }) {
  const v = String(value ?? '');
  const [edit, setEdit] = useState(() => (v.trim() ? null : { s: 0, e: v.length, all: true })); // 고치는 원문 자리 (all = 빈 칸에서 시작한 전체 글)
  const [cell, setCellAt] = useState(null); // 고치는 표 칸 {row, col}
  const whole = !v.trim() || !!edit?.all;
  // 원문 칸에서 나감 = 그림으로. 버튼을 누르며 나가면(보내기 등) 누름이 끝난 뒤에 바꿈 (자리가 움직여 누름을 놓치지 않게)
  const leave = (e) => {
    const out = () => { setEdit(null); if (!v.slice(edit.s, edit.e).trim() && v !== v.trimEnd()) onChange(v.trimEnd()); };
    if (e.relatedTarget?.closest?.('button')) window.addEventListener('pointerup', () => setTimeout(out, 0), { once: true }); else out();
  };
  const src = (cls) => (
    <textarea data-k={cls} className={cls} data-md-src autoFocus={!whole} rows={whole ? 4 : Math.min(12, v.slice(edit.s, edit.e).split('\n').length + 1)} value={whole ? v : v.slice(edit.s, edit.e)} placeholder={whole ? placeholder : undefined} aria-label={label}
      onChange={(e) => { const t = e.target.value; if (whole) { setEdit({ s: 0, e: t.length, all: true }); onChange(t); return; } setEdit({ s: edit.s, e: edit.s + t.length }); onChange(v.slice(0, edit.s) + t + v.slice(edit.e)); }}
      onBlur={(e) => { if (v.trim()) leave(e); }} />
  );
  if (whole) return <div className="md-field" data-md-field>{src('md-src md-whole')}</div>;
  const onCell = (c, text) => { setCellAt(null); if (c && text !== undefined && text.trim() !== cellText(v, c.row, c.col)) onChange(setCell(v, c.row, c.col, text)); };
  const click = (e) => {
    if (edit || e.target.closest('[data-md-cell-in]')) return;
    const add = e.target.closest('[data-md-addrow]');
    if (add) { const [s, t] = add.dataset.mdAddrow.split(':').map(Number), r = addRow(v, s, t); onChange(r.md); setCellAt({ row: r.row, col: 0 }); return; }
    const c = e.target.closest('[data-md-col]');
    if (c) { setCellAt({ row: +c.dataset.mdRow, col: +c.dataset.mdCol }); return; }
    const b = e.target.closest('[data-md-s]');
    if (b && b.tagName !== 'TABLE') setEdit({ s: +b.dataset.mdS, e: +b.dataset.mdE });
  };
  const more = () => { const next = `${v.trimEnd()}\n\n`; onChange(next); setEdit({ s: next.length, e: next.length }); };
  return (
    <CellCtx.Provider value={{ cell, md: v, onCell }}>
      <div data-k="cm-md" className="md-field md-view md-text" data-md-field onClick={click}>
        <MdView src={edit ? v.slice(0, edit.s) : v} base={0} />
        {edit && src('md-src')}
        {edit && <MdView src={v.slice(edit.e)} base={edit.e} />}
        {!edit && <button type="button" className="md-more" data-md-more title={t('mdField.continueWriting')} onClick={more}>{t('mdField.continueWriting')}</button>}
      </div>
    </CellCtx.Provider>
  );
}
