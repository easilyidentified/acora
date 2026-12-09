import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from './awUtil.js';
import { IconPlus, IconChevron } from './icons.jsx';
import { openConv } from '../status.jsx';
import './convPicker.css';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 'agent → 대화' 고르기 (A2): 기본 비서 + 내 agent 줄 → 누르면 그 아래 [새 대화] + 최근 대화. 고르면 onPick({agentId|null, convId|null}) (convId null = 새 대화)
 * 쓰는 곳: 채팅 글 ⋯ [다른 대화로] (ChatMessage) · Plugins [Ask] (Q3)
 * - anchor = 기준 요소(버튼). body에 창 기준 자리(fixed)로 그려 스크롤 칸·글 크기 설정(zoom)에 잘리거나 밀리지 않음: 아래 자리가 모자라면 위로
 * - exclude = 목록에서 뺄 대화 (지금 대화)
 * 선택자: [data-conv-picker] [data-pick-agent=id|default] [data-pick-new] [data-pick-conv=id]
 */
const RECENT = 8;
// 기준 요소 옆 창 기준 자리 (메뉴·고르기 공용)
export function popStyle(anchor, w, h) {
  const b = anchor?.getBoundingClientRect?.(); if (!b) return { left: 8, top: 8, width: w };
  const left = Math.max(8, Math.min(b.left, window.innerWidth - w - 8));
  return window.innerHeight - b.bottom >= h + 12 || b.top < h + 12 ? { left, top: b.bottom + 4, width: w } : { left, bottom: window.innerHeight - b.top + 4, width: w };
}
export default function ConvPicker({ ME, anchor, exclude = null, onPick, onClose }) {
  const [agents, setAgents] = useState([]);
  const [convs, setConvs] = useState([]);
  const [open, setOpen] = useState(null); // 펼친 줄: agent id | 'default' | null
  const [pos, setPos] = useState(null);
  const box = useRef();
  useEffect(() => {
    api('GET', `/api/org?as=${encodeURIComponent(ME)}`).then((d) => setAgents((d.agents || []).filter((a) => a.owner === ME))).catch(() => {});
    api('GET', `/api/convs?as=${encodeURIComponent(ME)}`).then((d) => setConvs(d.convs || [])).catch(() => {});
  }, [ME]);
  useLayoutEffect(() => { setPos(popStyle(anchor, 280, 340)); }, [anchor]);
  useEffect(() => {
    const down = (e) => { if (box.current && !box.current.contains(e.target) && !anchor?.contains?.(e.target)) onClose?.(); };
    const key = (e) => { if (e.key === 'Escape') onClose?.(); };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [anchor, onClose]);
  const rows = [{ id: null, name: t('convPicker.defaultAssistant') }, ...agents];
  return createPortal(
    <div className="cvp" ref={box} role="dialog" aria-label={t('convPicker.label')} data-conv-picker style={pos ? { ...pos } : { visibility: 'hidden' }}>
      {rows.map((a) => {
        const k = a.id || 'default', on = open === k, list = on ? convs.filter((c) => (c.projectId || null) === a.id && c.id !== exclude).slice(0, RECENT) : [];
        return (
          <React.Fragment key={k}>
            <button className={`cvp-a ${on ? 'on' : ''}`} data-pick-agent={k} aria-expanded={on} onClick={() => setOpen(on ? null : k)}>
              <span className={`cvp-chev ${on ? 'open' : ''}`}><IconChevron size={13} /></span><span className="aw-ellipsis">{a.name}</span>
            </button>
            {on && <>
              <button className="cvp-c cvp-new" data-pick-new onClick={() => onPick({ agentId: a.id, convId: null })}><IconPlus size={14} /><span>{t('common.newChat')}</span></button>
              {list.map((c) => <button key={c.id} className="cvp-c" data-pick-conv={c.id} title={c.title} onClick={() => onPick({ agentId: a.id, convId: c.id })}><span className="aw-ellipsis">{c.title}</span></button>)}
            </>}
          </React.Fragment>
        );
      })}
    </div>, document.body);
}

// 고른 곳으로 넘기기: 그 대화를 열고(새 대화면 만들고) 붙이는 길 하나(window 'acora:attach' {convId, part?, text?})로 그 입력칸에 놓음. 보내지는 않음 (사람이 보냄)
//   items = [{part?, text?}] · 입력칸이 아직 안 떠 있어도 Composer가 들고 있다가 뜰 때 받음
export async function attachTo(ME, target, items) {
  const convId = target.convId || (await api('POST', '/api/convs', { as: ME, projectId: target.agentId || null })).conv.id;
  openConv(convId);
  for (const d of items) window.dispatchEvent(new CustomEvent('acora:attach', { detail: { convId, ...d } }));
  return convId;
}
