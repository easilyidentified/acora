import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import WorkflowMini from './WorkflowMini.jsx';
import FileViewer from './FileViewer.jsx';
import { MessageCircle, Sparkles, Workflow, X } from 'lucide-react';
import { cn } from 'cn';
import { Tip } from '@/components/Tip';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 대화 조각 미리보기 하나 (11-28 S3, shared/parts.mjs '미리보기' 칸): 입력칸 첨부 · 보낸 말풍선이 같이 씀
 * - image: 썸네일 (옛 사본 /api/media/<id> · 없으면 바이트 주소 src = 원본 경로 그대로, v19 A7 · 둘 다 없으면 이름 카드) · file: 이름 + 확장자 · workflow: 작은 그림 + 제목 · quote: 글 앞부분 + 어디서 왔는지 (A2) · skill: 반짝이 + 이름 (v19 U2)
 * - onRemove 있으면 × (입력칸), busy = 올리는 중
 * - quote를 누르면 글 전체 보기 (v9 M2: 긴 글 붙여넣기 칩) · Esc·바깥 누르면 닫힘
 * - file·image + src(바이트 주소, v10 D) = 누르면 파일 보기 창 (작업 폴더와 같은 FileViewer). 크기는 열 때 HEAD로 · 파일이 없으면 한 줄 오류
 * 선택자: [data-part=종류] [data-part-remove] [data-part-view] [data-part-open] [data-part-err]
 */
const ext = (name) => (String(name || '').match(/\.([a-z0-9]{1,6})$/i)?.[1] || '').toUpperCase();
export default function PartCard({ part, onRemove, busy = false, src = null }) {
  const t_ = part.type, title = t_ === 'workflow' ? part.title : part.name;
  const [view, setView] = useState(false);
  const [file, setFile] = useState(null); // 보기 창에 연 파일 {name, size}
  const [err, setErr] = useState('');
  const canOpen = !!src && (t_ === 'file' || t_ === 'image');
  const openFile = () => fetch(src, { method: 'HEAD' }).then((r) => { if (!r.ok) throw new Error(); setErr(''); setFile({ name: part.name, size: Number(r.headers.get('content-length')) || 0 }); })
    .catch(() => setErr(t('partCard.fileNotFound')));
  useEffect(() => { if (!view) return undefined; const k = (e) => { if (e.key === 'Escape') setView(false); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [view]);
  const tip = t_ === 'workflow' ? `${t('term.workflow')}: ${part.title}` : t_ === 'quote' ? part.text.slice(0, 300) : t_ === 'skill' ? `${t('term.skill')}: ${part.name}` : part.path || part.name;
  const cap = 'flex h-7 shrink-0 items-center gap-1.5 px-2.5 text-[12px] text-sub [&>span]:min-w-0 [&>span]:text-ink';
  return (
    <Tip label={tip}>
    <div data-k={`${t_} ${busy ? 'busy' : ''}`} data-part={t_} className={cn('group/part relative size-28 shrink-0 overflow-hidden rounded-xl bg-tint text-ink', (t_ === 'workflow' || t_ === 'quote') && 'flex w-42 flex-col', (t_ === 'quote' || canOpen) && 'cursor-pointer', busy && 'opacity-55')}
      onClick={t_ === 'quote' || canOpen ? (e) => { if (e.target.closest('[data-part-remove], [data-part-view], [data-viewer-back]')) return; if (t_ === 'quote') setView(true); else openFile(); } : undefined} {...(canOpen ? { 'data-part-open': '' } : {})}>
      {t_ === 'image' && (part.media || src) ? <img data-k="part-img" className="block size-full object-cover" src={part.media ? `/api/media/${part.media}` : src} alt={part.name} draggable={false} />
        : t_ === 'workflow' ? <><div className="grid min-h-0 flex-1 place-items-center px-2.5 pt-2"><WorkflowMini plan={part.plan} className="size-full" /></div><div className={cap}><Workflow className="size-3 shrink-0" /><span className="truncate">{title}</span></div></>
        : t_ === 'quote' ? <><div data-k="part-qt" className="min-h-0 flex-1 overflow-hidden px-2.5 pt-2.5 text-[12px] leading-[1.45] break-words whitespace-pre-wrap text-ink-2">{part.text.slice(0, 200)}</div><div className={cap}><MessageCircle className="size-3 shrink-0" /><span className="truncate">{part.source || t('partCard.quote')}</span></div></>
        : <div className="flex h-full flex-col justify-between gap-2 p-3">{t_ === 'skill' && <Sparkles className="size-[13px] text-sub" />}<span className="line-clamp-4 text-[12px] leading-[1.4] break-all">{title}</span>{t_ !== 'skill' && ext(part.name) && <span className="self-start rounded-sm bg-chip px-1.5 py-0.5 text-[11px] text-sub">{ext(part.name)}</span>}</div>}
      {view && createPortal(<div className="fixed inset-0 z-[60] grid cursor-default place-items-center bg-[var(--a-overlay)]" data-part-view role="dialog" aria-label={part.source || t('partCard.quote')} onClick={(e) => { if (e.target === e.currentTarget) setView(false); }}>
        <div data-k="part-view-b" className="max-h-[80vh] w-[min(760px,90vw)] overflow-auto rounded-2xl bg-box px-[18px] py-4 text-[13.5px] leading-[1.6] break-words whitespace-pre-wrap text-ink shadow-pop">{part.text}</div></div>, document.body)} {/* 화면 단위 창 = body (v14 2절: 대화 글 크기 zoom 밖) */}
      {err && <div className="absolute inset-x-0 bottom-0 bg-box px-1.5 py-1 text-[11px] text-err" data-part-err>{err}</div>}
      {file && <FileViewer url={src} file={file} onClose={() => setFile(null)} />}
      {onRemove && <button type="button" className="absolute top-1.5 right-1.5 grid size-[22px] place-items-center rounded-full bg-box text-sub opacity-0 shadow-soft transition-opacity snap group-hover/part:opacity-100 hover:text-ink focus-visible:opacity-100" data-part-remove aria-label={t('partCard.remove')} onClick={onRemove}><X className="size-3" /></button>} {/* 카드 툴팁 안: 툴팁 겹침 없게 × 는 aria-label만 */}
    </div>
    </Tip>
  );
}

// srcOf(조각, i) = 바이트 주소 | null (보낸 글만: shared/parts.mjs partFileUrl)
// end = 보낸 말풍선 위 (오른쪽 붙임)
export function PartList({ parts, onRemove, busyKeys, srcOf, end = false }) {
  if (!parts?.length) return null;
  return <div className={cn('flex flex-wrap gap-2', end && 'justify-end')} data-parts>{parts.map((p, i) => <PartCard key={p.key || i} part={p} src={srcOf ? srcOf(p, i) : null} busy={busyKeys?.has?.(p.key) || p.busy} onRemove={onRemove && (() => onRemove(p, i))} />)}</div>;
}
