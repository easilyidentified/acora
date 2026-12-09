import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import WorkflowMini from './WorkflowMini.jsx';
import FileViewer from './FileViewer.jsx';
import { IconX, IconFlow, IconChat } from './icons.jsx';
import './parts.css';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 대화 조각 미리보기 하나 (11-28 S3, shared/parts.mjs '미리보기' 칸): 입력칸 첨부 · 보낸 말풍선이 같이 씀
 * - image: 썸네일 (/api/media/<id>, 없으면 이름 카드) · file: 이름 + 확장자 · workflow: 작은 그림 + 제목 · quote: 글 앞부분 + 어디서 왔는지 (A2)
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
  return (
    <div className={`part ${t_} ${busy ? 'busy' : ''}`} data-part={t_} onClick={t_ === 'quote' || canOpen ? (e) => { if (e.target.closest('[data-part-remove], [data-part-view], .fv-back')) return; if (t_ === 'quote') setView(true); else openFile(); } : undefined} {...(canOpen ? { 'data-part-open': '' } : {})} title={t_ === 'workflow' ? `workflow: ${part.title}` : t_ === 'quote' ? part.text.slice(0, 300) : part.path || part.name}>
      {t_ === 'image' && part.media ? <img className="part-img" src={`/api/media/${part.media}`} alt={part.name} draggable={false} />
        : t_ === 'workflow' ? <><div className="part-wf"><WorkflowMini plan={part.plan} /></div><div className="part-cap"><IconFlow size={12} /><span className="aw-ellipsis">{title}</span></div></>
        : t_ === 'quote' ? <><div className="part-qt">{part.text.slice(0, 200)}</div><div className="part-cap"><IconChat size={12} /><span className="aw-ellipsis">{part.source || t('partCard.quote')}</span></div></>
        : <div className="part-file"><span className="part-name">{title}</span>{ext(part.name) && <span className="part-ext">{ext(part.name)}</span>}</div>}
      {view && createPortal(<div className="part-view" data-part-view role="dialog" aria-label={part.source || t('partCard.quote')} onClick={(e) => { if (e.target === e.currentTarget) setView(false); }}><div className="part-view-b">{part.text}</div></div>, document.body)} {/* 화면 단위 창 = body (v14 2절: 대화 글 크기 zoom 밖) */}
      {err && <div className="part-err" data-part-err>{err}</div>}
      {file && <FileViewer url={src} file={file} onClose={() => setFile(null)} />}
      {onRemove && <button className="part-x" data-part-remove aria-label={t('partCard.remove')} title={t('partCard.remove')} onClick={onRemove}><IconX size={11} /></button>}
    </div>
  );
}

// srcOf(조각, i) = 바이트 주소 | null (보낸 글만: shared/parts.mjs partFileUrl)
export function PartList({ parts, onRemove, busyKeys, srcOf }) {
  if (!parts?.length) return null;
  return <div className="part-list" data-parts>{parts.map((p, i) => <PartCard key={p.key || i} part={p} src={srcOf ? srcOf(p, i) : null} busy={busyKeys?.has?.(p.key) || p.busy} onRemove={onRemove && (() => onRemove(p, i))} />)}</div>;
}
