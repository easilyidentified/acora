import React, { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, q } from './awUtil.js';
import { IconOpen, IconTrash, IconDotsV } from './icons.jsx';
import './itemMenu.css';

/**
 * 항목 메뉴 + 삭제 확인 창 (12-01 G3, 시안 9~11·13). 화면에 하나 (AgentWorkspace가 ItemMenuHost로 감쌈)
 * - 입구 둘이 같은 메뉴: 우클릭(useItemMenu()(item) = onContextMenu) · ⋮ 버튼(ItemMore, 보기 화면 머리 끝). 줄의 지우기 아이콘은 확인 창으로 바로 (useAskDelete)
 * - 항목 item = { kind, id, name, open?, remove } — 종류마다 다른 것은 열기·삭제 함수뿐. 이름·없어지는 것 글은 KINDS 한 곳
 *   open 있음 = '새 창에서 열기'(새 탭, Ctrl+클릭과 같은 길) · remove 있음 = '삭제' → 확인 창 → remove() → onRemoved(item) (열린 탭 닫기)
 * - 확인 창: "'이름' 종류 삭제" · 없어지는 것 한 줄 · [취소] [삭제]. Esc·바깥 누름 = 취소. 되돌릴 수 없음
 * 선택자: [data-item-menu] [data-item-open] [data-item-del] [data-item-more] [data-del-ask=kind] [data-del-cancel] [data-del-ok]
 */
// 서버가 지우는 것 그대로 (server/agents/projects.mjs 아티팩트 DELETE · server/automations.mjs remove · agent 자료 DELETE)
export const KINDS = {
  artifact: { label: '아티팩트', gone: '화면과 데이터가 지워짐. 패널 대화는 남음' },
  auto: { label: 'Automation', gone: '예약 실행이 멈추고 workflow가 지워짐. 전용 대화 기록은 남음' },
  file: { label: '파일', gone: '이 agent의 모든 대화에서 빠짐' },
};

// 항목 만들기 (종류마다 열기·삭제만 다름). onOpen(x, nw) = 화면의 여는 함수 (AgentWorkspace openDash·openAuto). 목록은 서버 알림으로 다시 읽음
//   아티팩트: 주인만 지움 (서버 need owner) · 열기 없이 넘기면(⋮) 메뉴 = 삭제
export const artItem = (b, ME, onOpen, owner = true) => ({ kind: 'artifact', id: b.id, name: b.title,
  open: onOpen && (() => onOpen(b, true)),
  remove: owner ? () => api('DELETE', `/api/dashboards/${encodeURIComponent(b.id)}?${q(ME)}`) : null });
export const autoItem = (a, ME, onOpen) => ({ kind: 'auto', id: a.id, name: a.title,
  open: onOpen && (() => onOpen(a, true)),
  remove: () => api('DELETE', `/api/automations/${encodeURIComponent(a.id)}`, { as: ME }) });
// 파일은 탭이 없어 열기 없음 · 지운 뒤 칸을 다시 읽음 (자료는 알림 없음)
export const fileItem = (agentId, name, ME, reload) => ({ kind: 'file', id: name, name,
  remove: () => api('DELETE', `/api/projects/${encodeURIComponent(agentId)}/files/${encodeURIComponent(name)}?${q(ME)}`).then(reload) });

const Ctx = createContext(null);
const W = 180; // 메뉴 너비 (시안)

export function ItemMenuHost({ flash, onRemoved, showRef, children }) {
  const [menu, setMenu] = useState(null); // { x, y, item }
  const [ask, setAsk] = useState(null);   // 확인 중인 item
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const box = useRef(null);
  const show = (item, x, y) => { if (item.open || item.remove) setMenu({ item, x, y }); };
  if (showRef) showRef.current = show; // 호스트를 그리는 화면(왼쪽 메뉴)도 같은 메뉴를 씀: menuProps(showRef, item)
  // 메뉴: 바깥 누름·Esc·창 크기 바뀜·스크롤 = 닫힘
  useEffect(() => {
    if (!menu) return undefined;
    const shut = () => setMenu(null);
    const down = (e) => { if (!box.current?.contains(e.target)) shut(); };
    const key = (e) => { if (e.key === 'Escape') shut(); };
    document.addEventListener('mousedown', down, true); document.addEventListener('keydown', key);
    window.addEventListener('resize', shut); window.addEventListener('wheel', shut, true);
    return () => { document.removeEventListener('mousedown', down, true); document.removeEventListener('keydown', key); window.removeEventListener('resize', shut); window.removeEventListener('wheel', shut, true); };
  }, [menu]);
  // 창 밖으로 넘치면 안쪽으로
  useLayoutEffect(() => {
    const el = box.current; if (!el || !menu) return;
    const r = el.getBoundingClientRect();
    el.style.left = `${Math.max(8, Math.min(menu.x, innerWidth - r.width - 8))}px`;
    el.style.top = `${Math.max(8, menu.y + r.height > innerHeight - 8 ? menu.y - r.height : menu.y)}px`;
  }, [menu]);
  useEffect(() => {
    if (!ask) return undefined;
    const key = (e) => { if (e.key === 'Escape' && !busy) setAsk(null); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [ask, busy]);

  const askDel = (item) => { setMenu(null); setErr(''); setAsk(item); };
  const cancel = () => { if (!busy) setAsk(null); };
  const ok = async () => {
    setBusy(true); setErr('');
    try {
      await ask.remove();
      const it = ask; setAsk(null);
      onRemoved?.(it);
      flash?.(`'${it.name}' 삭제함`);
    } catch (e) { setErr(`삭제하지 못했어요 (${e.reason || e.message})`); } finally { setBusy(false); }
  };
  const k = ask && KINDS[ask.kind];
  const it = menu?.item;
  return (
    <Ctx.Provider value={{ show, askDel }}>
      {children}
      {it && (
        <div ref={box} className="aw-dd im-menu" role="menu" data-item-menu={it.kind} style={{ left: menu.x, top: menu.y }} onContextMenu={(e) => e.preventDefault()}>
          {it.open && <button role="menuitem" data-item-open onClick={() => { setMenu(null); it.open(); }}><IconOpen size={16} /><span>새 창에서 열기</span></button>}
          {it.remove && <button role="menuitem" className="im-del" data-item-del onClick={() => askDel(it)}><IconTrash size={16} /><span>삭제</span></button>}
        </div>
      )}
      {ask && (
        <div className="bi-back" onMouseDown={(e) => e.target === e.currentTarget && cancel()}>
          <div className="im-ask" role="dialog" aria-label="삭제 확인" data-del-ask={ask.kind}>
            <h4>'{ask.name}' {k.label} 삭제</h4>
            <p>{k.gone}</p>
            {err && <div className="im-err" data-del-err>{err}</div>}
            <div className="im-row">
              <button className="aw-btn" data-del-cancel autoFocus disabled={busy} onClick={cancel}>취소</button>
              <button className="aw-btn im-danger" data-del-ok disabled={busy} onClick={ok}>삭제</button>
            </div>
          </div>
        </div>
      )}
    </Ctx.Provider>
  );
}

// 우클릭 입구: <div {...menuOf(item)}>. show = 함수 또는 그 ref (호스트 밖 = 브라우저 기본 메뉴)
export const menuProps = (show, item) => ({ onContextMenu: (e) => {
  const f = typeof show === 'function' ? show : show?.current; if (!f) return;
  e.preventDefault(); e.stopPropagation(); f(item, e.clientX, e.clientY);
} });
export function useItemMenu() {
  const c = useContext(Ctx);
  return (item) => menuProps(c?.show, item);
}
// 확인 창 바로 (줄의 지우기 아이콘). 호스트 밖 = null
export const useAskDelete = () => useContext(Ctx)?.askDel || null;

// ⋮ 입구 (보기 화면 머리 끝). 이미 보고 있으니 열기 없이 넘김 → 메뉴 = 삭제
export function ItemMore({ item }) {
  const show = useContext(Ctx)?.show;
  if (!show) return null;
  return (
    <button className="aw-btn db-ib" data-item-more title="더 보기" aria-label="더 보기" aria-haspopup="menu"
      onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); show(item, r.right - W, r.bottom + 4); }}><IconDotsV size={15} /></button>
  );
}
