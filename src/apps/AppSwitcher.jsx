import React, { useEffect, useRef, useState } from 'react';
import { IconCheck, IconChevron, IconAgent, IconChat } from '../slots/icons.jsx';
import { useExit } from '../motion.js';
import { t } from '../../shared/i18n/index.mjs';

// 왼쪽 위 화면 전환: "A Acora v" → 드롭다운 (Agent · Bots). 12-01: 설치한 앱 목록·App 관리는 뺌 (archive/app-manage/)
// active: 'agent' | botsId
export default function AppSwitcher({ active, botsId, onSelect }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef(null);
  const [shown, leaving, box] = useExit(open);
  useEffect(() => {
    if (!open) return undefined;
    const down = (e) => { if (wrap.current && !wrap.current.contains(e.target)) setOpen(false); };
    const key = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [open]);
  const pick = (id) => () => { setOpen(false); onSelect(id); };
  return (
    <div className="as-wrap" ref={wrap}>
      <button className={`as-btn ${open ? 'on' : ''}`} data-app-switch title={t('appSwitcher.switchApp')} aria-label={t('appSwitcher.switchApp')} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="aw-mark">A</span>Acora<span className="as-chev"><IconChevron size={14} /></span>
      </button>
      {shown && (
        <div ref={box} className="aw-dd as-menu" role="menu" data-app-menu data-leaving={leaving || undefined}>
          <button role="menuitemradio" aria-checked={active === 'agent'} data-app-item="agent" onClick={pick('agent')}>
            <IconAgent size={16} /><span>Agent</span>{active === 'agent' && <span className="as-ck"><IconCheck size={14} /></span>}
          </button>
          <button role="menuitemradio" aria-checked={active === botsId} data-app-item="bots" title={t('appSwitcher.chatWithBot')} onClick={pick(botsId)}>
            <IconChat size={16} /><span>Bots</span>{active === botsId && <span className="as-ck"><IconCheck size={14} /></span>}
          </button>
        </div>
      )}
    </div>
  );
}
