import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { DropdownMenu as DM } from 'radix-ui';
import { MoreHorizontal } from 'lucide-react';
import { Tip } from '@/components/Tip';
import { api, q, copyText, openExt } from './awUtil.js';
import { IconOpen, IconTrash, IconAgent, IconChevron, IconClock, IconCheck, IconLink, IconPencil, IconX } from './icons.jsx';
import { useEngines, LIMIT_OPTS } from './engines.js';
import { cn } from 'cn';
import { useExit } from '../motion.js';
import { BACK } from './pageStyle.js';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 항목 메뉴 + 삭제 확인 창 (12-01 G3, 시안 9~11·13). 화면에 하나 (AgentWorkspace가 ItemMenuHost로 감쌈)
 * - 입구 둘이 같은 메뉴: 우클릭(useItemMenu()(item) = onContextMenu) · ⋯ 버튼(ItemMore, 보기 화면 머리 끝 · 목록 줄은 마우스 올릴 때). 줄의 지우기 아이콘은 확인 창으로 바로 (useAskDelete)
 * - 항목 item = { kind, sub?, id, name, open?, acts?, assign?, remove, rename?, parts?, typeName? } — 종류마다 다른 것은 함수뿐. 이름·없어지는 것 글은 KINDS 한 곳 (sub = 그 종류 안의 갈래 글, 아티팩트 html·url v8 X11)
 *   acts = [{ key, label, icon?, kbd?, off?, tip?, out?, danger?, run | ask } | null(구분선)] = 그 칸의 일 (작업 폴더 칸: 보기·열기·복사·붙여넣기·새 폴더…, 12-02 F8). 삭제는 늘 remove 하나 (확인 창)
 *   run이 글을 돌려주면(Promise 포함) 알림 한 줄 · out = 앱 밖(기본 브라우저)으로 나감 표시 ↗ · danger = 빨강
 *   ask 'remove' = 그 자리에서 삭제 확인 창 (아래 '삭제' 줄 없음) · ask 'rename' = 이름 바꾸기 작은 창 → rename(새 이름) (v8 X10). item.renameHere 있으면 창 대신 그것 (제자리 입력)
 *   open 있음 = '새 창에서 열기'(새 탭, Ctrl+클릭과 같은 길) · remove 있음 = '삭제' → 확인 창 → remove() → onRemoved(item) (열린 탭 닫기)
 *   assign = {agents:[{id,name}], current, to(agentId|null)} = '다른 agent에 할당 ›' (agent 목록 · 할당 없음, 대화 머리 'agent 할당'과 같은 API, 12-02 B3a)
 *   limit = {value('auto'|'stop'|null), set(v)} = '한도 풀렸을 때 ›' 전체 설정 따름(null) · 자동 시작 · 멈춤 (대화 값, v5 S3. 전체 값 = 설정 limitResume)
 *   parts() = 확인 창에 함께 지워지는 것 줄 · typeName = 이름을 써야 [삭제] (agent, 12-02 B3b)
 * - 확인 창 (시안 RemoveAsk): "'이름'을 삭제할까요?" (주소 = 목록에서 뺄까요?) · 없어지는 것 한 줄 (+ 줄 목록·이름 입력, 실제만) · [취소] [삭제] 알약. Esc·바깥 누름 = 취소. 되돌릴 수 없음
 * 선택자: [data-item-menu] [data-item-open] [data-item-act=key] [data-rename-ask] [data-rename-input] [data-rename-cancel] [data-rename-ok] [data-item-assign] [data-assign-sub] [data-assign-pick=id|''] [data-item-limit] [data-limit-sub] [data-limit-set=auto|stop|''] [data-item-del] [data-item-more] [data-del-ask=kind] [data-del-parts] [data-del-name] [data-del-cancel] [data-del-ok]
 */
// 서버가 지우는 것 그대로 (server/agents/projects.mjs removeDash · server/automations.mjs remove · workspace deleteConv · server.mjs agent 지우기) · 작업 폴더 항목 = OS 휴지통 (바탕화면 다리 trashWork, 되살리기 가능)
export const KINDS = {
  artifact: { label: t('itemMenu.artifactLabel'), gone: t('itemMenu.kinds.artifact.gone'),
    url: { ask: 'itemMenu.kinds.url.ask', ok: t('itemMenu.kinds.url.ok'), gone: t('itemMenu.kinds.url.gone'), done: t('itemMenu.kinds.url.done') } }, // 바깥 주소 = Acora 목록의 책갈피만 지움 (v8 X11)
  auto: { label: t('term.automation'), gone: t('itemMenu.kinds.auto.gone') },
  file: { label: t('itemMenu.kinds.file.label'), gone: t('itemMenu.kinds.file.gone') },
  folder: { label: t('common.folder'), gone: t('itemMenu.kinds.folder.gone') },
  items: { label: t('itemMenu.kinds.items.label'), gone: t('itemMenu.kinds.file.gone') },
  conv: { label: t('itemMenu.kinds.conv.label'), gone: t('itemMenu.kinds.conv.gone') },
  agent: { label: 'agent', gone: t('itemMenu.kinds.agent.gone') },
  wfpub: { label: 'workflow', gone: t('itemMenu.kinds.wfpub.gone') }, // Community에 내가 올린 것 (v19 U10, WorkflowsPage MinePop)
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
// Automation (시안 Automations 메뉴): 새 창에서 열기 · 이름 바꾸기(PUT title, 서버 60자) · ─ · 삭제
export const autoItem = (a, ME, onOpen) => ({ kind: 'auto', id: a.id, name: a.title, nameMax: 60,
  open: onOpen && (() => onOpen(a, true)),
  rename: (title) => api('PUT', `/api/automations/${encodeURIComponent(a.id)}`, { as: ME, title }),
  acts: [{ key: 'rename', label: t('common.rename'), icon: <IconPencil size={16} />, ask: 'rename' }],
  remove: () => api('DELETE', `/api/automations/${encodeURIComponent(a.id)}`, { as: ME }) });
// 대화: 새 창 열기 없음 · 이름 바꾸기 = PATCH /api/convs/:id {title} (v19 U8, 아티팩트와 같은 창) · 할당 = POST …/assign (대화 머리 'agent 할당'과 같은 API) · 한도 풀렸을 때 = PUT …/limit (v5 S3) · 지우기 = DELETE /api/convs/:id
export const convItem = (c, ME, agents) => ({ kind: 'conv', id: c.id, name: c.title, nameMax: 60,
  rename: (title) => api('PATCH', `/api/convs/${encodeURIComponent(c.id)}`, { as: ME, title }), // v19 U8: 직접 붙인 이름은 자동 제목이 덮지 않음
  acts: [{ key: 'rename', label: t('common.rename'), icon: <IconPencil size={16} />, ask: 'rename' }],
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
// 모양 (시안 components/ItemMenu.jsx · 12-14 S1 K4): 메뉴 = 떠 있는 상자(bg-box 모서리 12 p-1.5) · 줄 h-9 14px ink, 아이콘 16 sub · 위험 = 글·아이콘 빨강 · 구분선 mx-1 my-1
//   그리기·키보드 = radix DropdownMenu (화살표 이동 · Enter · Esc · 글자로 찾기 · 하위 메뉴). 자리 = 누른 자리(우클릭) 또는 ⋯ 아래 끝 맞춤, 창 안으로 (radix 충돌 피하기)
const MENU = 'z-float min-w-[180px] rounded-xl bg-box p-1.5 shadow-pop outline-none origin-(--radix-dropdown-menu-content-transform-origin) snap data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-[.97] data-[state=closed]:animate-out data-[state=closed]:fade-out-0';
const SUB = 'max-h-[320px] max-w-[260px] overflow-auto';
const IT = 'flex h-9 w-full cursor-default items-center gap-2.5 rounded-lg border-0 bg-transparent px-2.5 text-left text-[14px] text-ink outline-none select-none data-[highlighted]:bg-hover data-[state=open]:bg-hover data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-sub';
const IT_DEL = 'text-err [&_svg]:text-err';
const LBL = 'min-w-0 whitespace-nowrap';
const SEP = 'mx-1 my-1 h-px bg-line';
const VAL = 'ml-3 text-[12px] whitespace-nowrap text-sub not-italic';
// 확인 창 (시안 Library RemoveAsk): 바탕 가림 + 창 w-360 모서리 16 · 제목 16 · 알약 단추. 닫힐 때 = data-leaving (useExit)
const BACK_DIM = cn(BACK, 'bg-black/20 data-leaving:animate-out data-leaving:fade-out-0 data-leaving:fill-mode-forwards');
const DLG_IN = 'animate-in fade-in-0 zoom-in-[.98] snap in-data-leaving:animate-out in-data-leaving:fade-out-0 in-data-leaving:zoom-out-[.98] in-data-leaving:fill-mode-forwards';
const ASK = 'w-[360px] max-w-[calc(100vw-40px)] rounded-2xl bg-box p-5 text-ink shadow-pop';
const ASK_H = 'm-0 mb-1.5 text-[16px] leading-snug font-semibold [overflow-wrap:anywhere]';
const NAME = 'mb-4 block h-9 w-full rounded-lg bg-tint px-2.5 text-[14px] text-ink outline-none focus:shadow-[0_0_0_1.5px_var(--a-text)] disabled:opacity-60';
const ERR = '-mt-2 mb-3 text-[12px] text-err';
const BTN = 'inline-flex h-9 items-center justify-center rounded-full px-4 text-[13.5px] font-semibold whitespace-nowrap transition-colors snap disabled:opacity-45';
const BTN_NO = cn(BTN, 'bg-hover text-ink not-disabled:hover:bg-sel');
const BTN_PRI = cn(BTN, 'bg-primary text-primary-foreground not-disabled:hover:opacity-90');
const BTN_DANGER = cn(BTN, 'bg-err text-box not-disabled:hover:opacity-90');

// 메뉴 줄 하나 (radix Item, 단추로 그림)
const Row = ({ className, onSelect, disabled, children, ...p }) => <DM.Item asChild disabled={disabled} onSelect={onSelect}><button type="button" className={cn(IT, className)} disabled={disabled} {...p}>{children}</button></DM.Item>;

export function ItemMenuHost({ flash, onRemoved, showRef, children }) {
  const [menu, setMenu] = useState(null); // { x, y, align, item }
  const last = useRef(null); if (menu) last.current = menu; // 닫히는 움직임 동안 그대로 그림
  const { ai } = useEngines(); // 한도 풀렸을 때 전체 값 (대화 값이 없을 때 보임)
  const [ask, setAsk] = useState(null);   // 확인 중인 item
  const [parts, setParts] = useState(null); // 확인 창 줄 (item.parts, 읽는 중 = null)
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [naming, setNaming] = useState(null); // 이름 바꾸는 중인 item (v8 X10)
  const [name, setName] = useState('');
  const askBox = useRef(null);
  const [askShown, askLeaving] = useExit(ask, askBox);
  // align 'end' = ⋯ 단추 오른쪽 끝에 맞춤 (ItemMore) · 그 밖 = 누른 자리에서
  const show = (item, x, y, align = 'start') => { if (item.open || item.remove || item.assign || item.acts?.length) setMenu({ item, x, y, align }); };
  if (showRef) showRef.current = show; // 호스트를 그리는 화면(왼쪽 메뉴)도 같은 메뉴를 씀: menuProps(showRef, item)
  // 창 크기 바뀜·바깥 스크롤 = 닫힘 (바깥 누름·Esc = radix)
  useEffect(() => {
    if (!menu) return undefined;
    const shut = () => setMenu(null);
    const wheel = (e) => { if (!e.target.closest?.('[role=menu]')) shut(); };
    window.addEventListener('resize', shut); window.addEventListener('wheel', wheel, true);
    return () => { window.removeEventListener('resize', shut); window.removeEventListener('wheel', wheel, true); };
  }, [menu]);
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
    if (a.ask === 'rename') return it.renameHere ? it.renameHere() : askName(it); // renameHere = 그 줄·카드 제자리 입력 (라이브러리, 시안 Library Rename)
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
    try { await it.assign.to(a ? a.id : null); flash?.(a ? t('itemMenu.assigned', { name: a.name }) : t('itemMenu.unassigned')); } catch (e) { flash?.(t('itemMenu.assignFail', { v: ASSIGN_ERR[e.code] || e.reason || e.message })); }
  };
  const LIM = Object.fromEntries(LIMIT_OPTS), limG = LIM[ai?.limitResume || 'auto'];
  const limitTo = async (it, v) => {
    setMenu(null);
    try { await it.limit.set(v); flash?.(t('itemMenu.limitSet', { v: v ? LIM[v] : t('itemMenu.limitFollowGlobal') })); } catch (e) { flash?.(t('itemMenu.renameFail', { v: e.reason || e.message })); }
  };
  const k = askShown && kindText(askShown);
  const m = menu || last.current, it = m?.item;
  const delInActs = !!it?.acts?.some((a) => a?.ask === 'remove');
  const asg = it?.assign && (it.assign.current ? [...it.assign.agents, null] : it.assign.agents); // null = 할당 없음
  const waitParts = !!ask?.parts && parts === null;
  const cur = menu ? `${menu.item.kind}:${menu.item.id}` : null; // 열린 메뉴의 항목 (⋯ 켜짐 표시)
  return (
    <Ctx.Provider value={{ show, askDel, cur }}>
      {children}
      <DM.Root open={!!menu} onOpenChange={(v) => { if (!v) setMenu(null); }} modal={false}>
        <DM.Trigger asChild><span aria-hidden className="pointer-events-none fixed size-0" style={{ left: m?.x || 0, top: m?.y || 0 }} /></DM.Trigger>
        {it && <DM.Portal><DM.Content align={m.align} sideOffset={0} collisionPadding={8} className={MENU} data-item-menu={it.kind} onCloseAutoFocus={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()}>
          {it.open && <Row data-item-open onSelect={() => it.open()}><IconOpen size={16} /><span className={LBL}>{t('itemMenu.openNewWindow')}</span></Row>}
          {it.acts?.map((a, i) => (a ? <Row key={a.key} data-k={a.danger ? 'im-del' : undefined} className={cn(a.danger && IT_DEL)} data-item-act={a.key} disabled={a.off} title={a.tip} onSelect={() => runAct(it, a)}>{a.icon || <i className="w-4 flex-none" />}<span className={LBL}>{a.label}</span>{a.kbd && <kbd className="ml-auto pl-4 font-sans text-[11px] text-sub">{a.kbd}</kbd>}{a.out && <IconOpen size={12} className="ml-auto box-content size-3! pl-3" />}</Row>
            : <DM.Separator key={`s${i}`} className={SEP} />))}
          {it.acts?.length > 0 && it.remove && !delInActs && <DM.Separator className={SEP} />}
          {asg?.length > 0 && <DM.Sub>
            <DM.SubTrigger asChild><button type="button" className={IT} data-item-assign><IconAgent size={16} /><span className={cn(LBL, 'flex-1')}>{t('itemMenu.assignToAgent')}</span><IconChevron size={14} /></button></DM.SubTrigger>
            <DM.Portal><DM.SubContent sideOffset={8} alignOffset={-6} collisionPadding={8} className={cn(MENU, SUB)} data-assign-sub>
              {asg.map((a) => (a ? <Row key={a.id} data-assign-pick={a.id} onSelect={() => assignTo(it, a)}><span data-k="aw-ellipsis" className="block min-w-0 truncate">{a.name}</span></Row>
                : <Row key="" className="text-sub" data-assign-pick="" onSelect={() => assignTo(it, null)}><span className="block">{t('itemMenu.assignNone')}</span></Row>))}
            </DM.SubContent></DM.Portal>
          </DM.Sub>}
          {it.limit && <DM.Sub>
            <DM.SubTrigger asChild><button type="button" className={IT} data-item-limit><IconClock size={16} /><span className={cn(LBL, 'flex-1')}>{t('itemMenu.limitMenu')}</span><i data-k="im-val" className={VAL}>{it.limit.value ? LIM[it.limit.value] : t('itemMenu.limitGlobal', { limG })}</i><IconChevron size={14} /></button></DM.SubTrigger>
            <DM.Portal><DM.SubContent sideOffset={8} alignOffset={-6} collisionPadding={8} className={cn(MENU, SUB)} data-limit-sub>
              {[[null, t('itemMenu.limitFollowGlobal'), limG], ...LIMIT_OPTS.map(([v, l]) => [v, l])].map(([v, l, kk]) => (
                <DM.CheckboxItem key={v || ''} asChild checked={it.limit.value === v} onSelect={() => limitTo(it, v)}><button type="button" className={IT} data-limit-set={v || ''}>
                  <i className="grid w-4 flex-none place-items-center">{it.limit.value === v && <IconCheck size={14} className="text-ink!" />}</i><span className="block flex-1">{l}</span>{kk && <i data-k="im-val" className={VAL}>{kk}</i>}</button></DM.CheckboxItem>))}
            </DM.SubContent></DM.Portal>
          </DM.Sub>}
          {it.remove && !delInActs && <Row data-k="im-del" className={IT_DEL} data-item-del onSelect={() => askDel(it)}><IconTrash size={16} /><span className={LBL}>{t('itemMenu.delete')}</span></Row>}
        </DM.Content></DM.Portal>}
      </DM.Root>
      {askShown && (
        <div ref={askBox} data-k="bi-back" className={BACK_DIM} data-leaving={askLeaving || undefined} onMouseDown={(e) => e.target === e.currentTarget && cancel()}>
          <div className={cn(ASK, DLG_IN, askShown.parts && 'w-[400px]')} role="dialog" aria-label={t('itemMenu.deleteConfirm')} data-del-ask={askShown.kind}>
            <h4 className={ASK_H}>{t(k.ask || 'itemMenu.ask', { name: askShown.name })}</h4>
            <p className="m-0 mb-5 text-[13px] text-ink-2">{k.gone}</p>
            {parts?.length > 0 && <ul className="-mt-2.5 mb-5 pl-[18px] text-[13px] leading-[1.8] text-ink" data-del-parts>{parts.map((l) => (Array.isArray(l) ? <li key={l[0]}>{l[0]} <span className="text-ink-2">{l[1]}</span></li> : <li key={l}>{l}</li>))}</ul>}
            {askShown.typeName && <input className={NAME} data-del-name aria-label={t('itemMenu.deleteNameLabel', { label: k.label })} placeholder={askShown.name} value={typed} autoFocus disabled={busy}
              onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && ask && typed === ask.name && !waitParts) ok(); }} />}
            {err && <div className={ERR} data-del-err>{err}</div>}
            <div className="flex justify-end gap-2">
              <button type="button" data-k="aw-btn" className={BTN_NO} data-del-cancel autoFocus={!askShown.typeName} disabled={busy} onClick={cancel}>{t('common.cancel')}</button>
              <button type="button" data-k="aw-btn" className={BTN_DANGER} data-del-ok disabled={busy || waitParts || !ask || (ask.typeName && typed !== ask.name)} onClick={ok}>{k.ok || t('itemMenu.delete')}</button>
            </div>
          </div>
        </div>
      )}
      {naming && (
        <div data-k="bi-back" className={BACK_DIM} onMouseDown={(e) => e.target === e.currentTarget && !busy && setNaming(null)}>
          <div className={cn(ASK, DLG_IN)} role="dialog" aria-label={t('common.rename')} data-rename-ask={naming.kind}>
            <h4 className={cn(ASK_H, 'mb-3')}>{t('common.rename')}</h4>
            <input className={NAME} data-rename-input aria-label={t('itemMenu.newName')} value={name} autoFocus disabled={busy} maxLength={naming.nameMax || 80} onFocus={(e) => e.target.select()}
              onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape' && !busy) setNaming(null); if (e.key === 'Enter' && !e.nativeEvent.isComposing) doRename(); }} />
            {err && <div className={ERR}>{err}</div>}
            <div className="flex justify-end gap-2">
              <button type="button" data-k="aw-btn" className={BTN_NO} data-rename-cancel disabled={busy} onClick={() => setNaming(null)}>{t('common.cancel')}</button>
              <button type="button" data-k="aw-btn pri" className={BTN_PRI} data-rename-ok disabled={busy || !name.trim() || name.trim() === naming.name} onClick={doRename}>{t('common.change')}</button>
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

// ⋯ 입구 (시안 Dots: 가로 점 · 툴팁 '더 보기' · 열린 동안 bg-sel). 보기 화면 머리 끝 = size-8 늘 보임 · 이미 보고 있으니 열기 없이 넘김 → 메뉴 = 할당·삭제
// 목록 줄·카드 = MORE_HOVER (size-7, 마우스를 올리거나 초점이 갈 때만, 열린 동안은 보임). 줄·카드에 group class 필요. 우클릭 메뉴는 늘 그대로
export const MORE_HOVER = 'size-7 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100';
export function ItemMore({ item, className }) {
  const c = useContext(Ctx);
  if (!c?.show) return null;
  return (
    <Tip label={t('common.more')}>
      <button type="button" data-k="ib" className={cn('grid size-8 shrink-0 place-items-center rounded-lg text-sub transition-[opacity,color,background-color] snap hover:bg-sel hover:text-ink aria-expanded:bg-sel aria-expanded:text-ink', className)} data-item-more aria-label={t('common.more')} aria-haspopup="menu" aria-expanded={c.cur === `${item.kind}:${item.id}`}
        onClick={(e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); c.show(item, r.right, r.bottom + 4, 'end'); }}><MoreHorizontal className="size-4" strokeWidth={1.9} /></button>
    </Tip>
  );
}
