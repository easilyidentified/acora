import React, { useState } from 'react';
import { api, q } from './awUtil.js';
import { uiOf, summaryText } from './nodeCatalog.js';
import { IconChevron, IconFlow } from './icons.jsx';

// 채팅 글의 acora:wf/<id> 카드: 누르면 단계가 세로 목록(번호 · 단계 이름 · 한 줄 요약)으로 펼쳐짐. '열기'는 그대로
export default function WfCard({ id, as, label, onOpen }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState(null); // null 안 읽음 · 'load' · 'gone'(404) · 'err'(그 밖) · { nodes }
  const toggle = () => {
    const next = !open; setOpen(next);
    if (!next || state?.nodes || state === 'load' || state === 'gone') return; // 'err'(일시 오류·권한)는 다시 펼치면 다시 읽음
    setState('load');
    api('GET', `/api/workflows/${encodeURIComponent(id)}${as ? `?${q(as)}` : ''}`)
      .then((d) => setState(d?.workflow ? { nodes: d.workflow.flow?.nodes || [] } : 'gone'))
      .catch((e) => setState(e?.status === 404 ? 'gone' : 'err'));
  };
  return (
    <span className={`cm-wf ${open ? 'open' : ''}`} data-wf-card={id}>
      <span className="cm-wf-row">
        <button type="button" className="cm-link" data-acora={`wf:${id}`} aria-expanded={open} title={open ? '단계 접기' : '단계 보기'} onClick={toggle}>
          <IconFlow size={14} /><span className="cm-link-name">{label}</span><IconChevron size={13} />
        </button>
        <button type="button" className="cm-link-open cm-wf-open" title="Automation 열기" onClick={() => onOpen?.('wf', id, {})}>열기</button>
      </span>
      {open && state === 'gone' && <span className="cm-wf-gone" data-wf-gone>없는 Automation</span>}
      {open && state === 'err' && <span className="cm-wf-gone" data-wf-err>불러오지 못했어요</span>}
      {open && state?.nodes && (
        <ol className="cm-wf-steps" data-wf-steps>
          {state.nodes.map((n, i) => {
            const s = summaryText(n);
            return <li key={n.id || i} data-wf-step><span className="cm-wf-no">{i + 1}</span><span className="cm-wf-name">{uiOf(n.type).label}</span>{s && <span className="cm-wf-sum">{s}</span>}</li>;
          })}
        </ol>
      )}
    </span>
  );
}
