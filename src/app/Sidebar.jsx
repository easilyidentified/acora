import React, { useRef, useState } from 'react';
import { ArrowUpRight, Bot, ChevronRight, Clock, Compass, LifeBuoy, Library, LogOut, MessageCircle, Plug, Plus, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { cn } from 'cn';
import { Tip } from '@/components/Tip';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useExitList } from '../motion.js';
import { StatusMark } from '../status.jsx';
import AgentAv from '../slots/AgentAv.jsx';
import ResizeEdge from '../slots/ResizeEdge.jsx';
import { menuProps, convItem, agentItem, autoItem } from '../slots/ItemMenu.jsx';
import { api } from '../slots/awUtil.js';
import { openOut } from '../apps/pluginParts.jsx';
import { RELEASES } from '../../shared/community-config.mjs';
import { t } from '../../shared/i18n/index.mjs';

// 왼쪽 메뉴 (시안 v3 app/Sidebar): 상자 없이 창 바탕 위. 한 줄 = 높이 34 · 글 14 · 모서리 10
// 접기·떠서 보기 = App.jsx의 data-side (open | closed | peek). 접고 펼칠 때 폭이 움직이고 본문도 같이 움직임 (안쪽 칸은 폭 고정 → 글이 다시 줄바꿈되지 않음)
//   펼칠 때만 0에서 시작 (data-side-from = closed, 첫 화면은 움직임 없음) · 끄는 동안(.rz-drag)은 움직임 없이 바로
const ROW = 'group flex h-[34px] w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-left text-[14px] text-ink-2 transition-colors snap hover:bg-hover hover:text-ink';
const ON = 'bg-sel font-medium text-ink hover:bg-sel';
const ICON = 'size-[17px] shrink-0 text-sub group-hover:text-ink-2';
const CAP = 'group/s mt-3 mb-1 flex h-7 w-full items-center gap-1 rounded-md px-2.5 text-left text-[12px] font-semibold tracking-[.01em] text-faint transition-colors snap hover:text-sub';
const NONE = 'px-2.5 py-1 text-[12px] text-sub';
const PAGES = [['workflows', t('term.community'), Compass, 'workflowsTip'], ['automations', t('term.automation'), Clock, 'automationsTip'], ['artifacts', t('term.library'), Library, 'artifactsTip'], ['plugins', t('term.plugins'), Plug, 'pluginsTip']];
export const PAGE_ICON = Object.fromEntries(PAGES.map(([id, , I]) => [id, I])); // 탭 아이콘도 같은 것 (TabBar)
const SUB_MAX = 3; // agent 밑 대화 줄 수 (넘으면 '전체 N개' = agent 페이지)
// 떠 있는 메뉴: 스크립트·보조기기의 click()(pointerdown 없음)도 열고 닫음. 마우스·키보드는 Radix가 (detail ≥ 1이거나 click이 안 옴)
export const clickToggle = (set) => (e) => { if (!e.detail) set((o) => !o); };

// 접힘 칸 (시안 Sidebar): 높이 0 ↔ 내용 높이로 snap. 접힌 동안 inert (초점·누름 없음)
const Fold = ({ open, children }) => (
  <div className={cn('grid transition-[grid-template-rows,opacity] snap', open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')} inert={!open || undefined}>
    <div className="min-h-0 overflow-hidden">{children}</div>
  </div>
);
// 구역 (agent · 최근): 이름을 누르면 구역째 접힘
function Section({ title, boxRef, children }) {
  const [open, setOpen] = useState(true);
  return (
    <section ref={boxRef} className="flex flex-col">
      <button type="button" data-k="aw-cap" aria-expanded={open} className={CAP} onClick={() => setOpen(!open)}>
        {title}<ChevronRight className={cn('size-3 transition-[rotate,opacity] snap group-hover/s:opacity-100', open ? 'rotate-90 opacity-0' : 'opacity-100')} />
      </button>
      <Fold open={open}><div className="flex flex-col gap-0.5">{children}</div></Fold>
    </section>
  );
}

// 계정 메뉴 (시안 v3 Settings AccountMenu · 12-14 W9): '나' → 머리(얼굴 · 이름 · Community 이메일) · 설정 · ─ · 홈페이지 ↗ · 문제 보고 ↗ · ─ · 로그아웃(Community에 로그인했을 때만)
//   내 프로필 항목은 프로필 화면이 생길 때. 이메일 = 열 때 GET /api/wf-community (로그인 안 했으면 이름만)
// selector: [data-k~=aw-me] [data-acct-menu] [data-acct-email] [data-acct-settings] [data-acct-home] [data-acct-report] [data-acct-logout]
const REPO = `https://github.com/${RELEASES.repo}`;
const MI = 'h-9 gap-2.5 rounded-lg px-2.5 text-[14px]';
function AccountMenu({ ME, settings, onSettings, perm }) {
  const [on, setOn] = useState(false);
  const [email, setEmail] = useState('');
  const open = (v) => { setOn(v); if (v) api('GET', `/api/wf-community?as=${encodeURIComponent(ME)}`).then((d) => setEmail(d.me?.email || '')).catch(() => setEmail('')); };
  const logout = () => api('POST', '/api/wf-community/logout', { as: ME }).then(() => setEmail('')).catch(() => {});
  const me = t('agentWorkspace.me.avatar');
  return (
    <DropdownMenu open={on} onOpenChange={open}>{/* 여는 단추에 툴팁 없음 (메뉴가 닫히며 초점이 돌아오면 툴팁이 남음) */}
      <DropdownMenuTrigger asChild>
        <button type="button" data-k="aw-me" aria-label={me} aria-expanded={on || !!settings} onClick={(e) => { if (!e.detail) open(!on); }}
          className="flex h-10 w-full min-w-0 items-center gap-2.5 rounded-xl px-2 text-left text-[14px] transition-colors snap hover:bg-hover aria-expanded:bg-hover">
          <span data-k="aw-avatar" className="grid size-[26px] shrink-0 place-items-center rounded-full bg-sel text-[13px] font-semibold text-ink">{me}</span>
          <span className="flex-1 truncate font-medium text-ink">{me}</span>
          {perm === 'auto' && <Tip label={t('agentWorkspace.autoModeTip')} side="right"><span data-perm-auto aria-label={t('agentWorkspace.autoModeTip')} className="inline-flex shrink-0 text-warn"><ShieldCheck className="size-3.5" /></span></Tip>}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent data-acct-menu side="top" align="start" sideOffset={8} className="w-[240px] rounded-xl p-1.5 shadow-pop ring-0">
        <div className="flex items-center gap-2.5 px-2.5 pt-1.5 pb-2.5">
          <span className="grid size-[30px] shrink-0 place-items-center rounded-full bg-sel text-[14px] font-semibold text-ink" aria-hidden="true">{me}</span>
          <span className="flex min-w-0 flex-col"><b className="truncate text-[14px] font-semibold text-ink">{me}</b>{email && <span className="truncate text-[12.5px] text-faint" data-acct-email>{email}</span>}</span>
        </div>
        <DropdownMenuItem data-acct-settings className={MI} onSelect={() => { if (!settings) onSettings(); }}><SlidersHorizontal />{t('agentWorkspace.settings')}</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem data-acct-home className={MI} onSelect={() => openOut(REPO)}><ArrowUpRight />{t('agentWorkspace.acct.homepage')}</DropdownMenuItem>
        <DropdownMenuItem data-acct-report className={MI} onSelect={() => openOut(`${REPO}/issues`)}><LifeBuoy />{t('agentWorkspace.acct.report')}</DropdownMenuItem>
        {email && <><DropdownMenuSeparator /><DropdownMenuItem data-acct-logout variant="destructive" className={MI} onSelect={logout}><LogOut />{t('settings.community.logout')}</DropdownMenuItem></>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function Sidebar({ ME, active, fromRecent, agents, shared, convs, recent: recentConvs = convs, openAuto, open, openProject, onNewConv, onNewAgent, openT, toggleTree, stOf, showMenu, settings, onSettings, perm }) {
  const [dd, setDd] = useState(false);
  const recentBox = useRef(null);
  const recent = useExitList(recentConvs.slice(0, 30), (c) => c.id, recentBox); // 지운 대화 줄 = 흐려진 뒤 빠짐 (src/motion.js) · Automation 대화 줄(c.auto) = 그 Automation 화면, 메뉴 = 그 Automation
  return (
    <aside data-k="aw-side" data-side-menu
      className="relative w-(--side-w) shrink-0 overflow-hidden bg-frame transition-[width,display] transition-discrete snap [.rz-drag_&]:transition-none
        starting:in-data-[side-from=closed]:w-0 in-data-[side=closed]:hidden in-data-[side=closed]:w-0
        in-data-[side=peek]:fixed in-data-[side=peek]:top-[102px] in-data-[side=peek]:bottom-1 in-data-[side=peek]:left-1 in-data-[side=peek]:z-[85] in-data-[side=peek]:rounded-xl in-data-[side=peek]:shadow-pop">
      <ResizeEdge name="side" cssVar="--side-w" min={256} edge="right" grow="main" host="[data-side]" label={t('agentWorkspace.sideWidth')} />
      <div className="flex h-full w-(--side-w) flex-col">
        <div className="h-[50px] shrink-0 in-data-[side=peek]:hidden" />{/* 맨 위 줄 자리 (App.jsx가 그 위에 그림, 시안 pt-2.5 + 로고 줄 40). 떠 있을 때는 상자 머리 줄(탭 줄 50 + 52 = 102px) 아래에서 시작하므로 없음 */}
        <div className="shrink-0 px-3 pt-1 pb-2">
          <DropdownMenu open={dd} onOpenChange={setDd}>{/* 여는 단추에 툴팁 없음: 메뉴가 닫히며 초점이 돌아오면 툴팁이 떠서 남음 */}
            <DropdownMenuTrigger asChild>
              <button type="button" data-k="aw-newbtn" data-new-btn onClick={clickToggle(setDd)}
                className="flex h-10 w-full items-center gap-2.5 rounded-xl bg-box px-3.5 text-[14px] font-semibold text-ink shadow-soft transition-shadow snap hover:shadow-pop">
                <Plus className="size-[17px]" strokeWidth={2.2} />{t('agentWorkspace.new.title')}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent data-k="aw-new-menu" align="start" className="w-[228px] rounded-xl p-1.5 shadow-pop ring-0">
              <Tip label={t('agentWorkspace.new.chatTip')} side="right">
                <DropdownMenuItem data-new="conv" className="h-9 gap-2.5 rounded-lg px-2.5 text-[14px]" onSelect={onNewConv}><MessageCircle />{t('agentWorkspace.chatFallbackTitle')}</DropdownMenuItem>
              </Tip>
              <Tip label={t('agentWorkspace.new.agentTip')} side="right">
                <DropdownMenuItem data-new="agent" className="h-9 gap-2.5 rounded-lg px-2.5 text-[14px]" onSelect={onNewAgent}><Bot />{t('term.agent')}</DropdownMenuItem>
              </Tip>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div data-k="aw-quick" className="flex shrink-0 flex-col gap-0.5 px-3 pb-1">
          {PAGES.map(([id, name, I, tip]) => {
            const on = active === `page:${id}`;
            return (
              <Tip key={id} label={t(`agentWorkspace.side.${tip}`)} side="right">
                <button type="button" data-k={`aw-row ${on ? 'on' : ''}`} className={cn(ROW, on && ON)} aria-current={on || undefined} {...{ [`data-side-${id}`]: '' }} onClick={() => open('page', id)}>
                  <I data-k="ic" className={ICON} strokeWidth={1.8} /><span data-k="aw-ellipsis" className="truncate">{name}</span>
                </button>
              </Tip>
            );
          })}
        </div>
        <nav data-k="aw-nav" className="flex min-h-0 flex-1 flex-col overflow-auto px-3 pb-2.5">
          <Section title={t('term.agent')}>
            {agents.map((a) => {
              const all = convs.filter((c) => c.projectId === a.id), on = active === `project:${a.id}`, unfold = openT(a.id);
              return (
                <React.Fragment key={a.id}>
                  <div data-k={`aw-row ${on ? 'on' : ''}`} className={cn(ROW, 'relative pr-8', on && ON)} data-project={a.id} onClick={() => openProject(a.id)} {...menuProps(showMenu, agentItem(a, ME, (x) => open('project', x.id, undefined, true)))}>
                    <AgentAv a={a} />
                    <span data-k="aw-ellipsis" className="flex-1 truncate">{a.name}</span>
                    {all.length > 0 && <Tip label={unfold ? t('common.collapse') : t('agentWorkspace.side.showChats')}>
                      <button type="button" data-k={`ib aw-chev ${unfold ? 'open' : ''}`} aria-label={unfold ? t('common.collapse') : t('agentWorkspace.side.showChats')} aria-expanded={unfold}
                        className={cn('absolute right-1 grid size-6 place-items-center rounded-md text-faint opacity-0 transition-opacity snap group-hover:opacity-100 hover:bg-sel hover:text-ink focus-visible:opacity-100', unfold && 'opacity-100')}
                        onClick={(e) => { e.stopPropagation(); toggleTree(a.id); }}><ChevronRight className={cn('size-3.5 transition-transform snap', unfold && 'rotate-90')} /></button>
                    </Tip>}
                  </div>
                  {all.length > 0 && <Fold open={unfold}>
                    <div className="mt-0.5 mb-1 ml-[21px] flex flex-col gap-0.5 pl-3 [box-shadow:inset_1.5px_0_0_var(--a-sel)]">
                      {all.slice(0, SUB_MAX).map((c) => {
                        const son = active === `conv:${c.id}` && !fromRecent;
                        return (
                          <div key={c.id} data-k={`aw-row ${son ? 'on' : ''}`} className={cn(ROW, 'h-8 text-[13.5px]', son && ON)} data-conv-sub={c.id} onClick={() => open('conv', c.id, { g: a.id, side: 'tree' })} {...menuProps(showMenu, convItem(c, ME, agents))}>
                            <span data-k="aw-ellipsis" className="flex-1 truncate">{c.title}</span><StatusMark st={stOf(c.id)} />
                          </div>
                        );
                      })}
                      {all.length > SUB_MAX && <button type="button" data-k="aw-row" className={cn(ROW, 'h-[30px] text-[12.5px] text-sub')} data-conv-all={a.id} onClick={() => openProject(a.id)}>{t('agentWorkspace.side.allChats', { n: all.length })}</button>}
                    </div>
                  </Fold>}
                </React.Fragment>
              );
            })}
            {shared.map((p) => {
              const on = active === `project:${p.id}`;
              return (
                <Tip key={p.id} label={t('agentWorkspace.side.sharedTip', { owner: p.owner })} side="right">
                  <div data-k={`aw-row ${on ? 'on' : ''}`} className={cn(ROW, on && ON)} data-project={p.id} onClick={() => openProject(p.id)} {...menuProps(showMenu, { kind: 'agent', id: p.id, name: p.name, open: () => open('project', p.id, undefined, true) })}>
                    <AgentAv a={p} />
                    <span data-k="aw-ellipsis" className="flex-1 truncate">{p.name}</span>
                    <small className="ml-auto shrink-0 text-[11px] text-sub">{t('agentWorkspace.side.shared')}</small>
                  </div>
                </Tip>
              );
            })}
            {!agents.length && !shared.length && <div data-k="aw-muted" className={NONE}>{t('agentWorkspace.side.none')}</div>}
          </Section>

          <Section title={t('agentWorkspace.side.recentChats')} boxRef={recentBox}>
            {recent.map(({ item: c, leaving }) => {
              const on = c.auto ? active === `auto:${c.auto.id}` : active === `conv:${c.id}`;
              return (
                <div key={c.id} data-k={`aw-row aw-convrow ${on ? 'on' : ''}`} className={cn(ROW, on && ON, 'data-leaving:animate-[m-fade-out_var(--d-snap)_var(--ease-snap)_forwards]')} data-conv={leaving ? undefined : c.id} data-conv-auto={c.auto?.id} data-leaving={leaving || undefined}
                  onClick={() => (c.auto ? openAuto(c.auto) : open('conv', c.id, { side: 'recent' }))} {...menuProps(showMenu, c.auto ? autoItem(c.auto, ME, (a) => open('auto', a.id, { g: a.agentId, title: a.title }, true)) : convItem(c, ME, agents))}>
                  <span data-k="aw-ellipsis" className="flex-1 truncate">{c.title}</span><StatusMark st={stOf(c.id)} />
                </div>
              );
            })}
            {!recentConvs.length && <div data-k="aw-muted" className={NONE}>{t('agentWorkspace.side.noChats')}</div>}
          </Section>
        </nav>
        <div data-k="aw-side-foot" className="relative shrink-0 px-3 pt-1 pb-2.5">
          <AccountMenu ME={ME} settings={settings} onSettings={onSettings} perm={perm} />
        </div>
      </div>
    </aside>
  );
}
