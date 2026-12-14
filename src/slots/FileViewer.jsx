import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Copy, FolderOpen, Paperclip, SquareArrowOutUpRight, X } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { ToolBtn } from './ArtTools.jsx';
import { createPortal } from 'react-dom';
import { when } from './awUtil.js';
import { kbd } from './keys.js';
import { AiText } from './ChatMessage.jsx';
import { Tip } from '@/components/Tip';
import { IconFile, IconFolder, IconImage, IconTable, IconCode, IconPlay, IconMusic } from './icons.jsx';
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
export const ItemIcon = ({ it, size = 15 }) => { const I = it.dir ? IconFolder : ICON[kindOf(it.name)]; return <span className={cn('inline-grid shrink-0 place-items-center', it.dir ? 'text-sub [&_svg]:fill-[color-mix(in_srgb,var(--a-sub)_22%,transparent)]' : 'text-faint')}><I size={size} /></span>; };
export const fileUrl = (agentId, ME, rel) => `/api/agents/${encodeURIComponent(agentId)}/work/file?as=${encodeURIComponent(ME)}&path=${encodeURIComponent(rel)}`;

const NAV = 'absolute top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-box text-ink shadow-pop transition-[background-color,opacity] snap hover:bg-hover disabled:pointer-events-none disabled:opacity-0';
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
    <div data-k="fv-sheet" className="overflow-auto">
      <table className="w-full border-collapse text-[12.5px] text-ink tabular-nums [&_td,&_th]:border [&_td,&_th]:border-line [&_td,&_th]:px-2.5 [&_td,&_th]:py-1.5 [&_td,&_th]:text-left [&_td,&_th]:whitespace-nowrap">
        {head && <thead><tr>{head.map((c, i) => <th key={i} className="sticky top-0 bg-tint font-semibold text-sub">{cellText(c)}</th>)}</tr></thead>}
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
  if (data?.err) return <div className="m-auto text-[13px] text-err">{t('fileViewer.readFail', { err: data.err })}</div>;
  if (kind === 'img') return <img data-k="fv-img" className="max-h-full max-w-full rounded-md object-contain shadow-pop" src={url} alt={file.name} />;
  if (kind === 'pdf') return <iframe data-k="fv-pdf" className="size-full rounded-md border-0 bg-tint" src={url} title={file.name} />;
  if (kind === 'video') return <video className="max-h-full max-w-full rounded-lg" src={url} controls />;
  if (kind === 'audio') return <audio className="m-auto w-[min(520px,100%)]" src={url} controls />;
  if (!reads) return null; // 카드 (아래)
  if (!data) return <div />;
  if (data.sheets) {
    const s = data.sheets[tab] || data.sheets[0];
    return (
      <div className="flex w-[min(1100px,100%)] flex-col overflow-hidden rounded-xl bg-box shadow-soft">
        <SheetTable rows={s.data} />
        {data.sheets.length > 1 && <div className="flex shrink-0 gap-0.5 bg-tint p-1.5" role="tablist">{data.sheets.map((x, i) => <button key={x.sheet} type="button" role="tab" aria-selected={i === tab} onClick={() => setTab(i)}
          className="rounded-md px-2.5 py-1 text-[12px] text-sub transition-colors snap hover:text-ink aria-selected:bg-box aria-selected:font-semibold aria-selected:text-ink">{x.sheet}</button>)}</div>}
      </div>
    );
  }
  if (kind === 'md') return <article data-k="fv-md cm-md" className="md-text w-[min(760px,100%)] text-[14px] leading-[1.75] text-ink"><AiText text={data.text} /></article>;
  return <pre data-k="fv-pre" className="m-0 w-[min(980px,100%)] rounded-lg bg-tint px-[18px] py-4 font-mono text-[12.5px] leading-[1.6] [overflow-wrap:anywhere] whitespace-pre-wrap text-ink">{data.text}</pre>;
}

export default function FileViewer({ url, file, where, pos, leaving, desk = {}, onStep, onClose, onCopy, onAttach, onOpen, onReveal }) {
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
    <div className="fixed inset-x-0 top-(--tb,0px) bottom-0 z-[90] grid animate-in place-items-center bg-(--a-overlay) fade-in-0 snap data-leaving:animate-out data-leaving:fade-out-0 data-leaving:fill-mode-forwards" data-viewer-back data-leaving={leaving || undefined} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div ref={box} data-k="fv" className="flex h-[calc(100vh-var(--tb,0px)-64px)] w-[min(1100px,calc(100vw-64px))] animate-in flex-col overflow-hidden rounded-3xl bg-box shadow-pop outline-none fade-in-0 zoom-in-[.98] snap in-data-leaving:animate-out in-data-leaving:fade-out-0 in-data-leaving:zoom-out-[.98] in-data-leaving:fill-mode-forwards" role="dialog" aria-label={file.name} data-viewer={card ? 'card' : kind} tabIndex={-1} onKeyDown={key}>
      <div className="flex h-[58px] shrink-0 items-center gap-1 pr-3 pl-5">
        <span className="mr-2 grid size-8 shrink-0 place-items-center rounded-lg bg-tint"><ItemIcon it={file} size={18} /></span>
        <div data-k="fv-t" className="flex min-w-0 flex-1 flex-col"><Tip label={file.name}><b className="truncate text-[14px] font-semibold text-ink">{file.name}</b></Tip><span className="truncate text-[12px] text-faint">{[kindLabel(file), fmtSize(file.size), when(file.mtime), where].filter(Boolean).join(' · ')}</span></div>
        {desk.openWork && <ToolBtn data-viewer-open label={t('fileViewer.openDefaultApp')} onClick={onOpen}><SquareArrowOutUpRight strokeWidth={1.8} /></ToolBtn>}
        {desk.revealWork && <ToolBtn data-viewer-reveal label={t('fileViewer.showInFolder')} onClick={onReveal}><FolderOpen strokeWidth={1.8} /></ToolBtn>}
        {onAttach && <ToolBtn data-viewer-attach label={t('fileViewer.attachToChat')} onClick={onAttach}><Paperclip strokeWidth={1.8} /></ToolBtn>}
        {onCopy && <ToolBtn data-viewer-copy label={t('common.copy')} tip={t('fileViewer.copy', { kbd: kbd('Ctrl+C') })} onClick={onCopy}><Copy strokeWidth={1.8} /></ToolBtn>}
        <ToolBtn data-viewer-close label={t('common.close')} tip={t('common.closeEsc')} onClick={onClose}><X strokeWidth={1.8} /></ToolBtn>
      </div>
      <div className="relative flex min-h-0 flex-1">
        <div data-k="fv-stage" className={cn('flex min-w-0 flex-1 justify-center overflow-auto px-[72px]', kind === 'img' || card ? 'items-center' : 'items-start', kind === 'pdf' ? 'py-4' : 'py-7')} data-viewer-stage>
          {card ? (
            <div className="flex flex-col items-center gap-2.5 rounded-2xl bg-tint px-10 py-8 text-ink" data-viewer-card>
              <ItemIcon it={file} size={40} />
              <b className="text-center text-[14px] [overflow-wrap:anywhere]">{file.name}</b>
              <span className="text-[12.5px] text-sub">{fmtSize(file.size)}</span>
              {desk.openWork && <Button className="rounded-full" onClick={onOpen}><SquareArrowOutUpRight />{t('fileViewer.openDefaultApp')}</Button>}
            </div>
          ) : <Stage key={url} url={url} file={file} kind={kind} foot={setFoot} />}
        </div>
        {onStep && pos && <>
        <Tip label={t('fileViewer.prevFileTitle')}><button type="button" className={cn(NAV, 'left-4')} data-viewer-prev disabled={pos.i <= 0} aria-label={t('fileViewer.prevFileLabel')} onClick={() => onStep(-1)}><ChevronLeft className="size-[18px]" /></button></Tip>
        <Tip label={t('fileViewer.nextFileTitle')}><button type="button" className={cn(NAV, 'right-4')} data-viewer-next disabled={pos.i >= pos.n - 1} aria-label={t('fileViewer.nextFileLabel')} onClick={() => onStep(1)}><ChevronRight className="size-[18px]" /></button></Tip>
        </>}
      </div>
      <div className="flex h-10 shrink-0 items-center justify-center gap-1 text-[12px] text-faint tabular-nums"><span>{foot && `${foot} · `}</span>{pos && pos.n > 1 && <span data-viewer-pos>{pos.i + 1} / {pos.n}</span>}</div>
    </div>
    </div>,
    document.body,
  );
}
