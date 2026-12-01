import React from 'react';
import WorkflowMini from './WorkflowMini.jsx';
import { IconX, IconFlow, IconChat } from './icons.jsx';
import './parts.css';

/**
 * 대화 조각 미리보기 하나 (11-28 S3, shared/parts.mjs '미리보기' 칸): 입력칸 첨부 · 보낸 말풍선이 같이 씀
 * - image: 썸네일 (/api/media/<id>, 없으면 이름 카드) · file: 이름 + 확장자 · workflow: 작은 그림 + 제목 · quote: 글 앞부분 + 어디서 왔는지 (A2)
 * - onRemove 있으면 × (입력칸), busy = 올리는 중
 * 선택자: [data-part=종류] [data-part-remove]
 */
const ext = (name) => (String(name || '').match(/\.([a-z0-9]{1,6})$/i)?.[1] || '').toUpperCase();
export default function PartCard({ part, onRemove, busy = false }) {
  const t = part.type, title = t === 'workflow' ? part.title : part.name;
  return (
    <div className={`part ${t} ${busy ? 'busy' : ''}`} data-part={t} title={t === 'workflow' ? `workflow: ${part.title}` : t === 'quote' ? part.text.slice(0, 300) : part.path || part.name}>
      {t === 'image' && part.media ? <img className="part-img" src={`/api/media/${part.media}`} alt={part.name} draggable={false} />
        : t === 'workflow' ? <><div className="part-wf"><WorkflowMini plan={part.plan} /></div><div className="part-cap"><IconFlow size={12} /><span className="aw-ellipsis">{title}</span></div></>
        : t === 'quote' ? <><div className="part-qt">{part.text.slice(0, 200)}</div><div className="part-cap"><IconChat size={12} /><span className="aw-ellipsis">{part.source || '인용'}</span></div></>
        : <div className="part-file"><span className="part-name">{title}</span>{ext(part.name) && <span className="part-ext">{ext(part.name)}</span>}</div>}
      {onRemove && <button className="part-x" data-part-remove aria-label="빼기" title="빼기" onClick={onRemove}><IconX size={11} /></button>}
    </div>
  );
}

export function PartList({ parts, onRemove, busyKeys }) {
  if (!parts?.length) return null;
  return <div className="part-list" data-parts>{parts.map((p, i) => <PartCard key={p.key || i} part={p} busy={busyKeys?.has?.(p.key) || p.busy} onRemove={onRemove && (() => onRemove(p, i))} />)}</div>;
}
