import React, { useEffect, useRef, useState } from 'react';
import { IconCheck, IconChevron, IconGear, IconAgent, IconChat } from '../slots/icons.jsx';

export const HIDDEN_APPS = ['acora.chat']; // 11-26 옛 채팅 앱은 Bots가 대신함 (앱 자체·시험 고리는 남김, 목록에서만 숨김)

// 왼쪽 위 앱 전환: "A Acora v" → 드롭다운 (Agent · Bots · 설치한 앱 · 구분선 · App 관리)
// active: 'agent' | 앱 id | '__manage'
export default function AppSwitcher({ apps, active, botsId, onSelect, onManage, onOpen }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const down = (e) => { if (wrap.current && !wrap.current.contains(e.target)) setOpen(false); };
    const key = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [open]);
  const pick = (fn) => () => { setOpen(false); fn(); };
  return (
    <div className="as-wrap" ref={wrap}>
      <button className={`as-btn ${open ? 'on' : ''}`} data-app-switch title="앱 바꾸기" aria-label="앱 바꾸기" aria-haspopup="menu" aria-expanded={open}
        onClick={() => { if (!open) onOpen?.(); setOpen(!open); }}>
        <span className="aw-mark">A</span>Acora<span className="as-chev"><IconChevron size={14} /></span>
      </button>
      {open && (
        <div className="aw-dd as-menu" role="menu" data-app-menu>
          <button role="menuitemradio" aria-checked={active === 'agent'} data-app-item="agent" onClick={pick(() => onSelect('agent'))}>
            <IconAgent size={16} /><span>Agent</span>{active === 'agent' && <span className="as-ck"><IconCheck size={14} /></span>}
          </button>
          {botsId && (
            <button role="menuitemradio" aria-checked={active === botsId} data-app-item="bots" title="봇과 대화" onClick={pick(() => onSelect(botsId))}>
              <IconChat size={16} /><span>Bots</span>{active === botsId && <span className="as-ck"><IconCheck size={14} /></span>}
            </button>
          )}
          {apps.map((a) => (
            <button key={a.id} role="menuitemradio" aria-checked={active === a.id} data-app-item={a.id} onClick={pick(() => onSelect(a.id))}>
              <span className="as-ico">{(a.name || a.id).slice(0, 1)}</span><span>{a.name || a.id}</span>{active === a.id && <span className="as-ck"><IconCheck size={14} /></span>}
            </button>
          ))}
          <div className="aw-dd-sep" />
          <button role="menuitem" data-app-manage onClick={pick(onManage)}><IconGear size={16} /><span>App 관리</span></button>
        </div>
      )}
    </div>
  );
}
