import React, { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, q, copyText, openExt } from './awUtil.js';
import { IconOpen, IconTrash, IconDotsV, IconAgent, IconChevron, IconClock, IconCheck, IconLink, IconPencil, IconX } from './icons.jsx';
import { useEngines, LIMIT_OPTS } from './engines.js';
import './itemMenu.css';
import { useExit } from '../motion.js';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 항목 메뉴 + 삭제 확인 창 (12-01 G3, 시안 9~11·13). 화면에 하나 (AgentWorkspace가 ItemMenuHost로 감쌈)
 * - 입구 둘이 같은 메뉴: 우클릭(useItemMenu()(item) = onContextMenu) · ⋮ 버튼(ItemMore, 보기 화면 머리 끝). 줄의 지우기 아이콘은 확인 창으로 바로 (useAskDelete)
 * - 항목 item = { kind, sub?, id, name, open?, acts?, assign?, remove, rename?, parts?, typeName? } — 종류마다 다른 것은 함수뿐. 이름·없어지는 것 글은 KINDS 한 곳 (sub = 그 종류 안의 갈래 글, 아티팩트 html·url v8 X11)
 *   acts = [{ key, label, icon?, kbd?, off?, tip?, out?, danger?, run | ask } | null(구분선)] = 그 칸의 일 (작업 폴더 칸: 보기·열기·복사·붙여넣기·새 폴더…, 12-02 F8). 삭제는 늘 remove 하나 (확인 창)
 *   run이 글을 돌려주면(Promise 포함) 알림 한 줄 · out = 앱 밖(기본 브라우저)으로 나감 표시 ↗ · danger = 빨강
 *   ask 'remove' = 그 자리에서 삭제 확인 창 (아래 '삭제' 줄 없음) · ask 'rename' = 이름 바꾸기 작은 창 → rename(새 이름) (v8 X10)
 *   open 있음 = '새 창에서 열기'(새 탭, Ctrl+클릭과 같은 길) · remove 있음 = '삭제' → 확인 창 → remove() → onRemoved(item) (열린 탭 닫기)
 *   assign = {agents:[{id,name}], current, to(agentId|null)} = '다른 agent에 할당 ›' (agent 목록 · 할당 없음, 대화 머리 'agent 할당'과 같은 API, 12-02 B3a)
 *   limit = {value('auto'|'stop'|null), set(v)} = '한도 풀렸을 때 ›' 전체 설정 따름(null) · 자동 시작 · 멈춤 (대화 값, v5 S3. 전체 값 = 설정 limitResume)
 *   parts() = 확인 창에 함께 지워지는 것 줄 · typeName = 이름을 써야 [삭제] (agent, 12-02 B3b)
 * - 확인 창: "'이름' 종류 삭제" · 없어지는 것 한 줄 (+ 줄 목록·이름 입력) · [취소] [삭제]. Esc·바깥 누름 = 취소. 되돌릴 수 없음
 * 선택자: [data-item-menu] [data-item-open] [data-item-act=key] [data-rename-ask] [data-rename-input] [data-rename-cancel] [data-rename-ok] [data-item-assign] [data-assign-sub] [data-assign-pick=id|''] [data-item-limit] [data-limit-sub] [data-limit-set=auto|stop|''] [data-item-del] [data-item-more] [data-del-ask=kind] [data-del-parts] [data-del-name] [data-del-cancel] [data-del-ok]
 */
// 서버가 지우는 것 그대로 (server/agents/projects.mjs removeDash · server/automations.mjs remove · workspace deleteConv · server.mjs agent 지우기) · 작업 폴더 항목 = OS 휴지통 (바탕화면 다리 trashWork, 되살리기 가능)
export const KINDS = {
  artifact: { label: t('itemMenu.artifactLabel'), gone: t('itemMenu.kinds.artifact.gone'),
    url: { verb: t('itemMenu.kinds.url.verb'), gone: t('itemMenu.kinds.url.gone'), done: t('itemMenu.kinds.url.done') } }, // 바깥 주소 = Acora 목록의 책갈피만 지움 (v8 X11)
  auto: { label: 'Automation', gone: t('itemMenu.kinds.auto.gone') },
  file: { label: t('itemMenu.kinds.file.label'), gone: t('itemMenu.kinds.file.gone') },
  folder: { label: t('common.folder'), gone: t('itemMenu.kinds.folder.gone') },
  items: { label: t('itemMenu.kinds.items.label'), gone: t('itemMenu.kinds.file.gone') },
  conv: { label: t('itemMenu.kinds.conv.label'), gone: t('itemMenu.kinds.conv.gone') },
  agent: { label: 'agent', gone: t('itemMenu.kinds.agent.gone') },
};

// 항목 만들기 (종류마다 열기·삭제만 다름). onOpen(x, nw) = 화면의 여는 함수 (AgentWorkspace openDash·openAuto). 목록은 서버 알림으로 다시 읽음
//   아티팩트: 주인만 지움·이름 바꿈 (서버 need owner) · 열기 없이 넘기면(⋮) 메뉴 = 이름 바꾸기·삭제
//   이름 바꾸기 = Acora 이름만 (PATCH title, html·url 같은 길) · url (v8 X9) = [기본 브라우저에서 열기 · 링크 복사] | [이름 바꾸기 · 목록에서 빼기] | [앱에서 원본 이름 바꾸기 · 앱에서 원본 제거하기] (둘 다 원본 사이트를 기본 브라우저로 엶)
const SRC_TIP = t('itemMenu.srcTip');
export const artItem = (b, ME, onOpen, owner = true) => {
  const at = `/api/dashboards/${encodeURIComponent(b.id)}?${q(ME)}`;
  const base = { kind: 'artifact', sub: b.kind, id: b.id, name: b.title,
    rename: owner ? (title) => api('PATCH', at, { as: ME, title }) : null,
    remove: owner ? () => api('DELETE', at) : null };
  const rename = owner && { key: 'rename', label: t('common.rename'), icon: <IconPencil size={16} />, tip: t('itemMenu.renameTip'), ask: 'rename' };
  if (b.kind !== 'url') return { ...base, open: onOpen && (() => onOpen(b, true)), acts: rename ? [rename] : [] };
  const ext = () => openExt(b.url);
  return { ...base, acts: [
    { key: 'ext', label: t('common.openInBrowser'), icon: <IconOpen size={16} />, run: ext },
    { key: 'copy', label: t('itemMenu.copyLink'), icon: <IconLink size={16} />, run: () => copyText(b.url).then(() => t('itemMenu.linkCopied')) },
    ...(owner ? [null, rename, { key: 'unlist', label: t('itemMenu.kinds.url.verb'), icon: <IconX size={16} />, tip: t('itemMenu.kinds.url.gone'), ask: 'remove' }] : []),
    null,
    { key: 'src-rename', label: t('itemMenu.srcRename'), icon: <IconPencil size={16} />, tip: SRC_TIP, out: true, run: ext },
    { key: 'src-remove', label: t('itemMenu.srcRemove'), icon: <IconTrash size={16} />, tip: SRC_TIP, out: true, danger: true, run: ext },
  ] };
};
export const autoItem = (a, ME, onOpen) => ({ kind: 'auto', id: a.id, name: a.title,
  open: onOpen && (() => onOpen(a, true)),
  remove: () => api('DELETE', `/api/automations/${encodeURIComponent(a.id)}`, { as: ME }) });
// 대화: 새 창 열기 없음 · 할당 = POST …/assign (대화 머리 'agent 할당'과 같은 API) · 한도 풀렸을 때 = PUT …/limit (v5 S3) · 지우기 = DELETE /api/convs/:id
export const convItem = (c, ME, agents) => ({ kind: 'conv', id: c.id, name: c.title,
  assign: { agents: agents.filter((a) => a.id !== c.projectId).map((a) => ({ id: a.id, name: a.name })), current: c.projectId || null,
    to: (agentId) => api('POST', `/api/convs/${encodeURIComponent(c.id)}/assign`, { as: ME, agentId }) },
  limit: { value: c.limitResume || null, set: (resume) => api('PUT', `/api/convs/${encodeURIComponent(c.id)}/limit`, { as: ME, resume }) },
  remove: () => api('DELETE', `/api/convs/${encodeURIComponent(c.id)}`, { as: ME }) });
// agent: 주인만 지움 · 확인 창 = 함께 지워지는 개수 (GET …/cascade, 서버가 지우는 것과 같은 표) + 이름 입력
export const agentItem = (a, ME, onOpen) => ({ kind: 'agent', id: a.id, name: a.name, typeName: true,
  open: onOpen && (() => onOpen(a, true)),
  remove: () => api('DELETE', `/api/agents/${encodeURIComponent(a.id)}?${q(ME)}`, { as: ME }),
  parts: () => api('GET', `/api/agents/${encodeURIComponent(a.id)}/cascade?${q(ME)}`).then((x) => [
    x.convs && t('itemMenu.agentCount.convs', { convs: x.convs }), x.automations && [t('itemMenu.agentCount.automations', { automations: x.automations }), t('itemMenu.agentCount.pausedNote')], x.artifacts && t('itemMenu.agentCount.artifacts', { artifacts: x.artifacts }),
    t('itemMenu.agentCount.instructionsMemory', { v: x.files ? t('itemMenu.agentCount.files', { files: x.files }) : '' })].filter(Boolean)) });
// 작업 폴더 항목(파일·폴더·여러 개)은 WorkFolder.jsx가 만듦 (acts + remove = 휴지통)

const Ctx = createContext(null);
const W = 180; // 메뉴 너비 (시안)

export function ItemMenuHost({ flash, onRemoved, showRef, children }) {
  const [menu, setMenu] = useState(null); // { x, y, item }
  const [sub, setSub] = useState(null);   // 열린 하위 메뉴 'assign' | 'limit'
  const { ai } = useEngines(); // 한도 풀렸을 때 전체 값 (대화 값이 없을 때 보임)
  const [ask, setAsk] = useState(null);   // 확인 중인 item
  const [parts, setParts] = useState(null); // 확인 창 줄 (item.parts, 읽는 중 = null)
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [naming, setNaming] = useState(null); // 이름 바꾸는 중인 item (v8 X10)
  const [name, setName] = useState('');
  const box = useRef(null), subBox = useRef(null), askBox = useRef(null);
  const [menuShown, menuLeaving] = useExit(menu, box); // 나가는 움직임 뒤 지움 (src/motion.js)
  const [askShown, askLeaving] = useExit(ask, askBox);
  const show = (item, x, y) => { if (item.open || item.remove || item.assign || item.acts?.length) { setSub(null); setMenu({ item, x, y }); } };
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
  // 창 밖으로 넘치면 안쪽으로 (하위 메뉴는 오른쪽이 모자라면 왼쪽에)
  useLayoutEffect(() => {
    const el = box.current; if (!el || !menu) return;
    const r = el.getBoundingClientRect();
    const up = menu.y + r.height > innerHeight - 8, left = Math.max(8, Math.min(menu.x, innerWidth - r.width - 8));
    el.style.left = `${left}px`;
    el.style.top = `${Math.max(8, up ? menu.y - r.height : menu.y)}px`;
    el.style.setProperty('--m-origin', `${up ? 'bottom' : 'top'} ${left < menu.x ? 'right' : 'left'}`); // 펼침 기준점 = 누른 자리 쪽 모서리
  }, [menu]);
  useLayoutEffect(() => {
    const el = subBox.current; if (!el || !sub) return;
    el.classList.remove('left');
    if (el.getBoundingClientRect().right > innerWidth - 8) el.classList.add('left');
  }, [sub, menu]);
  useEffect(() => {
    if (!ask) return undefined;
    const key = (e) => { if (e.key === 'Escape' && !busy) setAsk(null); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [ask, busy]);
  useEffect(() => {
    if (!ask?.parts) return undefined;
    let off = false;
    ask.parts().then((l) => { if (!off) setParts(l); }).catch((e) => { if (!off) { setParts([]); setErr(t('itemMenu.partsReadFail', { v: e.reason || e.message })); } });
    return () => { off = true; };
  }, [ask]);

  const askDel = (item) => { setMenu(null); setErr(''); setParts(null); setTyped(''); setAsk(item); };
  const askName = (item) => { setMenu(null); setErr(''); setName(item.name || ''); setNaming(item); };
  const doRename = async () => {
    const t_ = name.trim(); if (!naming || busy || !t_ || t_ === naming.name) return;
    setBusy(true); setErr('');
    try { await naming.rename(t_); setNaming(null); flash?.(t('itemMenu.renamed')); } catch (e) { setErr(t('itemMenu.renameFail', { v: e.reason || e.message })); } finally { setBusy(false); }
  };
  // 칸의 일: ask = 이 호스트의 창 · 그 밖 = run (글을 돌려주면 알림)
  const runAct = (it, a) => {
    setMenu(null);
    if (a.ask === 'remove') return askDel(it);
    if (a.ask === 'rename') return askName(it);
    Promise.resolve(a.run()).then((m) => { if (typeof m === 'string') flash?.(m); }).catch((e) => flash?.(t('itemMenu.actionFail', { v: e.reason || e.message })));
  };
  const cancel = () => { if (!busy) setAsk(null); };
  const ok = async () => {
    setBusy(true); setErr('');
    try {
      await ask.remove();
      const it = ask, kk = kindText(it); setAsk(null);
      onRemoved?.(it);
      flash?.(`'${it.name}' ${kk.done || t('itemMenu.deleted')}`);
    } catch (e) { setErr(t('itemMenu.deleteFail', { v: e.reason || e.message })); } finally { setBusy(false); }
  };
  const assignTo = async (it, a) => {
    setMenu(null);
    try { await it.assign.to(a ? a.id : null); flash?.(a ? t('itemMenu.assigned', { name: a.name }) : t('itemMenu.unassigned')); } catch (e) { flash?.(t('itemMenu.assignFail', { v: ASSIGN_ERR[e.message] || e.reason || e.message })); }
  };
  const LIM = Object.fromEntries(LIMIT_OPTS), limG = LIM[ai?.limitResume || 'auto'];
  const limitTo = async (it, v) => {
    setMenu(null);
    try { await it.limit.set(v); flash?.(t('itemMenu.limitSet', { v: v ? LIM[v] : t('itemMenu.limitFollowGlobal') })); } catch (e) { flash?.(t('itemMenu.renameFail', { v: e.reason || e.message })); }
  };
  const k = askShown && kindText(askShown);
  const it = menuShown?.item;
  const delInActs = !!it?.acts?.some((a) => a?.ask === 'remove');
  const asg = it?.assign && (it.assign.current ? [...it.assign.agents, null] : it.assign.agents); // null = 할당 없음
  const waitParts = !!ask?.parts && parts === null;
  return (
    <Ctx.Provider value={{ show, askDel }}>
      {children}
      {it && (
        <div ref={box} className="aw-dd im-menu" role="menu" data-item-menu={it.kind} data-leaving={menuLeaving || undefined} style={{ left: menuShown.x, top: menuShown.y }} onContextMenu={(e) => e.preventDefault()}>
          {it.open && <button role="menuitem" data-item-open onClick={() => { setMenu(null); it.open(); }}><IconOpen size={16} /><span>{t('itemMenu.openNewWindow')}</span></button>}
          {it.acts?.map((a, i) => (a ? <button key={a.key} role="menuitem" className={a.danger ? 'im-del' : undefined} data-item-act={a.key} disabled={a.off} title={a.tip} onClick={() => runAct(it, a)}>{a.icon || <i className="im-noic" />}<span>{a.label}</span>{a.kbd && <kbd>{a.kbd}</kbd>}{a.out && <IconOpen size={12} />}</button>
            : <div key={`s${i}`} className="aw-dd-sep" role="separator" />))}
          {it.acts?.length > 0 && it.remove && !delInActs && <div className="aw-dd-sep" role="separator" />}
          {asg?.length > 0 && <div className="im-subwrap" onMouseEnter={() => setSub('assign')} onMouseLeave={() => setSub(null)}>
            <button role="menuitem" className={sub === 'assign' ? 'on' : ''} data-item-assign aria-haspopup="menu" aria-expanded={sub === 'assign'} onClick={() => setSub(sub === 'assign' ? null : 'assign')}><IconAgent size={16} /><span>{t('itemMenu.assignToAgent')}</span><IconChevron size={14} /></button>
            {sub === 'assign' && <div ref={subBox} className="aw-dd im-menu im-sub" role="menu" data-assign-sub>
              {asg.map((a) => (a ? <button key={a.id} role="menuitem" data-assign-pick={a.id} onClick={() => assignTo(it, a)}><span className="aw-ellipsis">{a.name}</span></button>
                : <button key="" role="menuitem" className="im-none" data-assign-pick="" onClick={() => assignTo(it, null)}><span>{t('itemMenu.assignNone')}</span></button>))}
            </div>}
          </div>}
          {it.limit && <div className="im-subwrap" onMouseEnter={() => setSub('limit')} onMouseLeave={() => setSub(null)}>
            <button role="menuitem" className={sub === 'limit' ? 'on' : ''} data-item-limit aria-haspopup="menu" aria-expanded={sub === 'limit'} onClick={() => setSub(sub === 'limit' ? null : 'limit')}><IconClock size={16} /><span>{t('itemMenu.limitMenu')}</span><i className="im-val">{it.limit.value ? LIM[it.limit.value] : t('itemMenu.limitGlobal', { limG })}</i><IconChevron size={14} /></button>
            {sub === 'limit' && <div ref={subBox} className="aw-dd im-menu im-sub" role="menu" data-limit-sub>
              {[[null, t('itemMenu.limitFollowGlobal'), limG], ...LIMIT_OPTS.map(([v, l]) => [v, l])].map(([v, l, k]) => (
                <button key={v || ''} role="menuitemradio" aria-checked={it.limit.value === v} data-limit-set={v || ''} onClick={() => limitTo(it, v)}>
                  <i className="im-ck">{it.limit.value === v && <IconCheck size={14} />}</i><span>{l}</span>{k && <i className="im-val">{k}</i>}</button>))}
            </div>}
          </div>}
          {it.remove && !delInActs && <button role="menuitem" className="im-del" data-item-del onClick={() => askDel(it)}><IconTrash size={16} /><span>{t('itemMenu.delete')}</span></button>}
        </div>
      )}
      {askShown && (
        <div ref={askBox} className="bi-back" data-leaving={askLeaving || undefined} onMouseDown={(e) => e.target === e.currentTarget && cancel()}>
          <div className={`im-ask ${askShown.parts ? 'wide' : ''}`} role="dialog" aria-label={t('itemMenu.deleteConfirm')} data-del-ask={askShown.kind}>
            <h4>'{askShown.name}' {k.label} {k.verb || t('itemMenu.delete')}</h4>
            <p>{k.gone}</p>
            {parts?.length > 0 && <ul className="im-parts" data-del-parts>{parts.map((l) => (Array.isArray(l) ? <li key={l[0]}>{l[0]} <span>{l[1]}</span></li> : <li key={l}>{l}</li>))}</ul>}
            {askShown.typeName && <input className="im-name" data-del-name aria-label={t('itemMenu.deleteNameLabel', { label: k.label })} placeholder={askShown.name} value={typed} autoFocus disabled={busy}
              onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && ask && typed === ask.name && !waitParts) ok(); }} />}
            {err && <div className="im-err" data-del-err>{err}</div>}
            <div className="im-row">
              <button className="aw-btn" data-del-cancel autoFocus={!askShown.typeName} disabled={busy} onClick={cancel}>{t('common.cancel')}</button>
              <button className="aw-btn im-danger" data-del-ok disabled={busy || waitParts || !ask || (ask.typeName && typed !== ask.name)} onClick={ok}>{k.verb || t('itemMenu.delete')}</button>
            </div>
          </div>
        </div>
      )}
      {naming && (
        <div className="bi-back" onMouseDown={(e) => e.target === e.currentTarget && !busy && setNaming(null)}>
          <div className="im-ask" role="dialog" aria-label={t('common.rename')} data-rename-ask={naming.kind}>
            <h4>{t('common.rename')}</h4>
            <input className="im-name" data-rename-input aria-label={t('itemMenu.newName')} value={name} autoFocus disabled={busy} maxLength={80} onFocus={(e) => e.target.select()}
              onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape' && !busy) setNaming(null); if (e.key === 'Enter' && !e.nativeEvent.isComposing) doRename(); }} />
            {err && <div className="im-err">{err}</div>}
            <div className="im-row">
              <button className="aw-btn" data-rename-cancel disabled={busy} onClick={() => setNaming(null)}>{t('common.cancel')}</button>
              <button className="aw-btn pri" data-rename-ok disabled={busy || !name.trim() || name.trim() === naming.name} onClick={doRename}>{t('common.change')}</button>
            </div>
          </div>
        </div>
      )}
    </Ctx.Provider>
  );
}
// 확인 창 글: 종류 글 + 그 갈래(sub) 글 (KINDS 한 곳)
const kindText = (item) => ({ ...KINDS[item.kind], ...(KINDS[item.kind]?.[item.sub] || {}) });
const ASSIGN_ERR = { CONV_BUSY: t('itemMenu.assignErr.convBusy'), CONV_OWNED: t('itemMenu.assignErr.convOwned') };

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

// ⋮ 입구 (보기 화면 머리 끝). 이미 보고 있으니 열기 없이 넘김 → 메뉴 = 할당·삭제
export function ItemMore({ item }) {
  const show = useContext(Ctx)?.show;
  if (!show) return null;
  return (
    <button className="ib db-ib" data-item-more title={t('common.more')} aria-label={t('common.more')} aria-haspopup="menu"
      onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); show(item, r.right - W, r.bottom + 4); }}><IconDotsV size={15} /></button>
  );
}
