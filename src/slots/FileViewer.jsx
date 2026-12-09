import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { when } from './awUtil.js';
import { kbd } from './keys.js';
import { AiText } from './ChatMessage.jsx';
import { IconFile, IconFolder, IconImage, IconTable, IconCode, IconPlay, IconMusic, IconOpen, IconReveal, IconClip, IconCopy, IconX, IconChevronL, IconChevron } from './icons.jsx';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 파일 보기 창 (12-02 F9, docs/specs/workfolder-build-v1.md) — 작업 폴더 칸 · 보충 내용 · 대화 첨부(v10 D, PartCard)가 같이 씀
 * - 입력 = 바이트 주소 url 하나 (작업 폴더 = fileUrl · 첨부 = shared/parts.mjs partFileUrl, Range 지원: 영상·소리) · 받은 손잡이만 버튼으로 (onStep 없으면 ← → 없음)
 * - 종류마다 안을 그대로: 그림 · PDF(Electron에 든 Chromium PDF 보기, iframe) · 표(xlsx = read-excel-file 필요할 때만 불러옴 · csv = 같은 표 부품) · md(대화와 같은 글 그리기 AiText) · 텍스트·코드(pre) · 영상·소리(기본 태그) · 그 밖 = 이름·크기 + [기본 앱에서 열기]
 * - 가운데 팝업 (12-03 v5 S7): 바탕 어둡게, 맨 위 창 버튼 줄(--tb)은 가리지 않음 · 바깥 누르기·Esc·Space 닫기
 * - 위 줄 = 이름·정보 · 아이콘만 [기본 앱에서 열기] [폴더에서 보기] (바탕화면 다리 있을 때만) [대화에 첨부] [복사] · [닫기] · ← → 같은 폴더 다음 파일
 * 선택자: [data-viewer-back] [data-viewer=<종류>] [data-viewer-stage] [data-viewer-prev] [data-viewer-next] [data-viewer-pos] [data-viewer-open] [data-viewer-reveal] [data-viewer-attach] [data-viewer-copy] [data-viewer-close]
 */

// 파일 종류 원본 하나 (칸 아이콘·종류 글·보기 창 그리기가 모두 이것): 확장자 → 종류
const EXT = {
  img: 'png jpg jpeg gif webp bmp svg', pdf: 'pdf', sheet: 'xlsx csv', md: 'md markdown',
  text: 'txt log json js mjs cjs jsx ts tsx py html htm css xml yml yaml toml ini sh bat ps1 sql java c cpp h cs go rs rb php',
  video: 'mp4 webm mov', audio: 'mp3 wav ogg m4a',
};
const KIND_OF = Object.fromEntries(Object.entries(EXT).flatMap(([k, s]) => s.split(' ').map((e) => [e, k])));
const LABEL = { img: t('fileViewer.kind.image'), pdf: t('fileViewer.kind.pdf'), sheet: t('fileViewer.kind.sheet'), md: t('fileViewer.kind.markdown'), text: t('fileViewer.kind.text'), video: t('fileViewer.kind.video'), audio: t('fileViewer.kind.audio') };
const ICON = { img: IconImage, pdf: IconFile, sheet: IconTable, md: IconFile, text: IconCode, video: IconPlay, audio: IconMusic, other: IconFile };
export const extOf = (name) => { const i = name.lastIndexOf('.'); return i > 0 ? name.slice(i + 1).toLowerCase() : ''; };
export const kindOf = (name) => KIND_OF[extOf(name)] || 'other';
export const kindLabel = (it) => (it.dir ? t('common.folder') : LABEL[kindOf(it.name)] || (extOf(it.name) ? t('fileViewer.kind.extFile', { toUpperCase: extOf(it.name).toUpperCase() }) : t('fileViewer.kind.file')));
export const fmtSize = (n) => (n < 1024 ? `${n}B` : n < 1024 * 1024 ? `${Math.ceil(n / 1024)}KB` : n < 1024 ** 3 ? `${(n / 1024 / 1024).toFixed(1)}MB` : `${(n / 1024 ** 3).toFixed(1)}GB`);
export const ItemIcon = ({ it, size = 15 }) => { const I = it.dir ? IconFolder : ICON[kindOf(it.name)]; return <span className={`wf-ic ${it.dir ? 'dir' : ''}`}><I size={size} /></span>; };
export const fileUrl = (agentId, ME, rel) => `/api/agents/${encodeURIComponent(agentId)}/work/file?as=${encodeURIComponent(ME)}&path=${encodeURIComponent(rel)}`;

const TEXT_MAX = 2 * 1024 * 1024; // 글로 읽어 그리는 종류(md·텍스트·csv·xlsx)의 상한: 넘으면 이름·크기 카드 (기본 앱으로)
const ROWS_MAX = 1000;            // 표에 그리는 줄 수

// csv → 줄 배열 (따옴표 안 쉼표·줄바꿈·"" 처리)
function parseCsv(t) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; continue; }
    if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
const cellText = (v) => (v == null ? '' : v instanceof Date ? v.toLocaleDateString() : String(v));

// 표 부품 하나 (xlsx 시트 · csv): 첫 줄 = 머리
function SheetTable({ rows }) {
  const [head, ...body] = rows;
  return (
    <div className="fv-sheet">
      <table>
        {head && <thead><tr>{head.map((c, i) => <th key={i}>{cellText(c)}</th>)}</tr></thead>}
        <tbody>{body.slice(0, ROWS_MAX).map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{cellText(c)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

// 종류마다 안 (글·표는 읽어서). 읽는 중 = 빈 자리, 못 읽으면 한 줄 오류
function Stage({ url, file, kind, foot }) {
  const [data, setData] = useState(null); // {text} | {sheets:[{sheet, data}]} | {err}
  const [tab, setTab] = useState(0);
  const reads = (kind === 'md' || kind === 'text' || kind === 'sheet') && file.size <= TEXT_MAX;
  useEffect(() => {
    setData(null); setTab(0);
    if (!reads) return undefined;
    let off = false;
    const done = (d) => { if (!off) setData(d); };
    const get = fetch(url).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r; });
    if (extOf(file.name) === 'xlsx') get.then((r) => r.arrayBuffer()).then(async (b) => (await import('read-excel-file/browser')).default(b)).then((sheets) => done({ sheets })).catch((e) => done({ err: e.message }));
    else if (extOf(file.name) === 'csv') get.then((r) => r.text()).then((t) => done({ sheets: [{ sheet: '', data: parseCsv(t) }] })).catch((e) => done({ err: e.message }));
    else get.then((r) => r.text()).then((text) => done({ text })).catch((e) => done({ err: e.message }));
    return () => { off = true; };
  }, [url, file.name, file.size, reads]);
  const n = data?.sheets?.[tab]?.data.length || 0;
  useEffect(() => { foot(data?.sheets ? `${data.sheets.length > 1 ? t('fileViewer.foot.sheets', { n: data.sheets.length }) : ''}${n > ROWS_MAX + 1 ? t('fileViewer.foot.rowsOfTotal', { ROWS_MAX, v: n - 1 }) : t('fileViewer.foot.rows', { v: Math.max(0, n - 1) })}` : ''); }, [data, n]); // eslint-disable-line react-hooks/exhaustive-deps
  if (data?.err) return <div className="fv-err">{t('fileViewer.readFail', { err: data.err })}</div>;
  if (kind === 'img') return <img className="fv-img" src={url} alt={file.name} />;
  if (kind === 'pdf') return <iframe className="fv-pdf" src={url} title={file.name} />;
  if (kind === 'video') return <video className="fv-media" src={url} controls />;
  if (kind === 'audio') return <audio className="fv-audio" src={url} controls />;
  if (!reads) return null; // 카드 (아래)
  if (!data) return <div className="fv-wait" />;
  if (data.sheets) {
    const s = data.sheets[tab] || data.sheets[0];
    return (
      <div className="fv-sheetwrap">
        <SheetTable rows={s.data} />
        {data.sheets.length > 1 && <div className="fv-tabs" role="tablist">{data.sheets.map((x, i) => <button key={x.sheet} role="tab" aria-selected={i === tab} onClick={() => setTab(i)}>{x.sheet}</button>)}</div>}
      </div>
    );
  }
  if (kind === 'md') return <article className="fv-md cm-md"><AiText text={data.text} /></article>;
  return <pre className="fv-pre">{data.text}</pre>;
}

// footer = 창 아래 칸 (보충 내용 창의 '고칠 점', SuppView.jsx). 그 안에서 글을 쓰는 동안 단축키(Space·←→·Ctrl+C)는 쓰지 않음, Esc만 닫기
export default function FileViewer({ url, file, where, pos, leaving, desk = {}, onStep, onClose, onCopy, onAttach, onOpen, onReveal, footer = null }) {
  const box = useRef(null);
  const [foot, setFoot] = useState('');
  const kind = kindOf(file.name);
  const card = kind === 'other' || ((kind === 'md' || kind === 'text' || kind === 'sheet') && file.size > TEXT_MAX);
  useEffect(() => { box.current?.focus(); }, []);
  const key = (e) => {
    if (e.target.closest('video, audio, textarea, input, [contenteditable="true"]')) { if (e.key === 'Escape') onClose(); e.stopPropagation(); return; }
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === 'Escape' || e.code === 'Space') { e.preventDefault(); onClose(); }
    else if (e.key === 'ArrowLeft' && onStep) { e.preventDefault(); onStep(-1); }
    else if (e.key === 'ArrowRight' && onStep) { e.preventDefault(); onStep(1); }
    else if (mod && e.key.toLowerCase() === 'c' && onCopy && !String(window.getSelection())) { e.preventDefault(); onCopy(); }
    e.stopPropagation();
  };
  return createPortal(
    <div className="fv-back" data-viewer-back data-leaving={leaving || undefined} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div ref={box} className="fv" role="dialog" aria-label={file.name} data-viewer={card ? 'card' : kind} tabIndex={-1} onKeyDown={key}>
      <div className="fv-head">
        <span className="fv-ic"><ItemIcon it={file} size={18} /></span>
        <div className="fv-t"><b className="aw-ellipsis" title={file.name}>{file.name}</b><span className="aw-ellipsis">{[kindLabel(file), fmtSize(file.size), when(file.mtime), where].filter(Boolean).join(' · ')}</span></div>
        {desk.openWork && <button className="ib ag-act" data-viewer-open title={t('fileViewer.openDefaultApp')} aria-label={t('fileViewer.openDefaultApp')} onClick={onOpen}><IconOpen size={16} /></button>}
        {desk.revealWork && <button className="ib ag-act" data-viewer-reveal title={t('fileViewer.showInFolder')} aria-label={t('fileViewer.showInFolder')} onClick={onReveal}><IconReveal size={16} /></button>}
        {onAttach && <button className="ib ag-act" data-viewer-attach title={t('fileViewer.attachToChat')} aria-label={t('fileViewer.attachToChat')} onClick={onAttach}><IconClip size={16} /></button>}
        {onCopy && <button className="ib ag-act" data-viewer-copy title={t('fileViewer.copy', { kbd: kbd('Ctrl+C') })} aria-label={t('common.copy')} onClick={onCopy}><IconCopy size={16} /></button>}
        <span className="wf-vsep" />
        <button className="ib ag-act" data-viewer-close title={t('common.closeEsc')} aria-label={t('common.close')} onClick={onClose}><IconX size={16} /></button>
      </div>
      <div className="fv-body">
        <div className={`fv-stage ${kind === 'img' || card ? 'center' : ''} ${kind === 'pdf' ? 'fill' : ''}`} data-viewer-stage>
          {card ? (
            <div className="fv-card" data-viewer-card>
              <ItemIcon it={file} size={40} />
              <b>{file.name}</b>
              <span className="aw-muted">{fmtSize(file.size)}</span>
              {desk.openWork && <button className="aw-btn pri" onClick={onOpen}><IconOpen size={14} />{t('fileViewer.openDefaultApp')}</button>}
            </div>
          ) : <Stage key={url} url={url} file={file} kind={kind} foot={setFoot} />}
        </div>
        {onStep && pos && <>
        <button className="fv-nav l" data-viewer-prev disabled={pos.i <= 0} title={t('fileViewer.prevFileTitle')} aria-label={t('fileViewer.prevFileLabel')} onClick={() => onStep(-1)}><IconChevronL size={18} /></button>
        <button className="fv-nav r" data-viewer-next disabled={pos.i >= pos.n - 1} title={t('fileViewer.nextFileTitle')} aria-label={t('fileViewer.nextFileLabel')} onClick={() => onStep(1)}><IconChevron size={18} /></button>
        </>}
      </div>
      {footer}
      <div className="fv-foot"><span>{foot && `${foot} · `}</span>{pos && pos.n > 1 && <span data-viewer-pos>{pos.i + 1} / {pos.n}</span>}</div>
    </div>
    </div>,
    document.body,
  );
}
