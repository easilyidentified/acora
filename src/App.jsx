import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, Download, RotateCw } from 'lucide-react';
import { cn } from 'cn';
import { Tip } from '@/components/Tip';
import AgentWorkspace from './slots/AgentWorkspace.jsx';
import AppSwitcher from './apps/AppSwitcher.jsx';
import BotsView from './slots/BotsView.jsx';
import { NavCtx } from './app/NavRow.jsx';
import { useAppUpdate, installUpdate, RELEASE_URL } from './update.js';
import { TIP } from './status.jsx';
import { ME } from './me.js';
import { modKey, kbd } from './slots/keys.js';
import { t } from '../shared/i18n/index.mjs';

// Acora 독립 앱: 왼쪽 위 맨 위 줄 + 화면(Agent · Bots). Agent는 항상 마운트(숨김만) → 탭·상태 유지
// 12-01: 화면 사이 이동은 Agent · Bots 둘. 설치한 앱 띄우기·App 관리는 뺌 (archive/app-manage/, 서버 앱 코드는 그대로)
// 맨 위 줄 (12-01): [Acora ▾] ··· 하나를 여기서 만들어 창 왼쪽 위에 고정 → Agent·Bots 화면이 같은 자리
// 12-13 (Dia 방식): [메뉴 접기][←][→]는 맨 위 줄에서 빼고 상자 머리 줄로 (src/app/NavRow.jsx). 상태·동작은 여기 하나 → NavCtx로 넘김
//   왼쪽 여백 칸 = CSS 변수 --aw-inset-left (Windows 0, Mac 창 버튼 자리는 M이 채움). 메뉴 너비 = --side-w 하나 (Agent 메뉴 · Bots 첫 칸 · 맨 위 줄, 끌어서 바꿈)
// 메뉴 접기 (12-01): 앱 설정 하나 (localStorage SIDE_KEY). 접으면 왼쪽 메뉴(data-side-menu, 화면마다 하나) 전부 숨김 + [펼치기][←][→]만
//   펼치기에 마우스 = 같은 메뉴가 본문 위에 뜸 (data-side="peek"), 메뉴·맨 위 줄·세 버튼 밖으로 나가면 닫힘. 누르면 고정(펼침). Ctrl+B(Mac ⌘B) 토글, 입력 중엔 안 함
// 뒤로·앞으로: 화면 사이 이동 기록 + Agent 지금 탭의 기록을 한 줄로 이어 씀
//   Agent에 들어온 시점(pos)보다 앞으로는 탭 기록을 거슬러 가지 않고 앞 화면으로 (예: Bots → Agent → 뒤로 = Bots)
// 서버 알림은 창마다 SSE 1개를 열어 window 'mmp:sse' 이벤트로 나눠 줌 (화면 조각들이 이 이벤트를 구독)
const LAST_KEY = `acora.app.last.${ME}`;
const SIDE_KEY = 'acora.side.folded'; // '1' = 메뉴 접힘 (Agent·Bots 같이)
const BOTS = '__bots'; // 11-25 Bots 화면 (그록봇식: 봇 목록 · 대화 · 상세)
const FOLD_KEY = kbd('Ctrl+B');
const typing = (t) => !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''));
// 맨 위 줄 아이콘 버튼 (테두리·바탕 없음, 올리면 밝아짐)
const IB = 'grid size-7 place-items-center rounded-md text-ink-2 transition-colors snap hover:bg-hover hover:text-ink disabled:cursor-default disabled:opacity-45 disabled:hover:bg-transparent [&_svg]:size-4';
const readLast = () => { try { return localStorage.getItem(LAST_KEY) === BOTS ? BOTS : 'agent'; } catch { return 'agent'; } };

export default function App() {
  const [active, setActive] = useState(readLast); // 'agent' | BOTS
  const hist = useRef(active === BOTS ? { list: ['agent', BOTS], i: 1 } : { list: ['agent'], i: 0 }); // 화면 사이 이동 기록
  const agentNav = useRef(null); // AgentWorkspace가 채움 {can(d), go(d), pos(), waiting, jump()}
  const entered = useRef(''); // Agent에 들어온 때의 pos
  const [, setTick] = useState(0);
  const rerender = useCallback(() => setTick((n) => n + 1), []);
  const [folded, setFolded] = useState(() => { try { return localStorage.getItem(SIDE_KEY) === '1'; } catch { return false; } });
  const [peek, setPeek] = useState(false);
  useEffect(() => { try { localStorage.setItem(SIDE_KEY, folded ? '1' : '0'); } catch { /* 저장 못 해도 화면은 동작 */ } setPeek(false); }, [folded]);
  useEffect(() => {
    const k = (e) => {
      if (!modKey(e) || e.shiftKey || e.altKey || (e.key || '').toLowerCase() !== 'b' || typing(e.target)) return;
      e.preventDefault(); setFolded((f) => !f);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  useEffect(() => {
    const originId = 'win-' + Math.random().toString(36).slice(2, 8);
    const es = new EventSource(`/api/events?originId=${encodeURIComponent(originId)}&as=${encodeURIComponent(ME)}`);
    es.onopen = () => window.dispatchEvent(new CustomEvent('mmp:sse', { detail: { type: 'SSE_OPEN' } })); // 연결·재연결 때 화면이 놓친 알림을 다시 맞추게
    es.onmessage = (ev) => {
      try { window.dispatchEvent(new CustomEvent('mmp:sse', { detail: JSON.parse(ev.data) })); } catch { /* 깨진 알림은 버림 */ }
    };
    return () => es.close();
  }, []);

  // 새 버전 (v19 B3, src/update.js): 받아 둠(ready) = 왼쪽 위 버튼 → 다시 시작해 설치 · Mac(available) = 릴리스 페이지에서 받기
  const upd = useAppUpdate();

  // 화면 보이기 (기록에 안 쌓음)
  const show = useCallback((id) => {
    setActive(id);
    if (id === 'agent') entered.current = agentNav.current?.pos?.() || '';
    try { localStorage.setItem(LAST_KEY, id); } catch { /* 저장 못 해도 화면은 동작 */ }
  }, []);
  // 화면 고르기 (기록에 쌓음)
  const select = useCallback((id) => {
    const h = hist.current;
    if (h.list[h.i] !== id) { h.list = [...h.list.slice(0, h.i + 1), id].slice(-50); h.i = h.list.length - 1; }
    show(id);
  }, [show]);

  const inAgent = active === 'agent';
  // 뒤로(-1)·앞으로(+1)
  const agentCan = (d) => inAgent && !!agentNav.current?.can?.(d) && !(d < 0 && agentNav.current.pos() === entered.current && hist.current.i > 0);
  const appCan = (d) => { const j = hist.current.i + d; return j >= 0 && j < hist.current.list.length; };
  const go = (d) => {
    if (agentCan(d)) { agentNav.current.go(d); return; }
    if (!appCan(d)) return;
    const h = hist.current; h.i += d;
    show(h.list[h.i] === BOTS ? BOTS : 'agent');
    rerender();
  };
  // '이 대화 열기' 길 (src/status.jsx openConv: 알림 누름·배지)이 먼저 Agent 화면으로
  useEffect(() => { const f = () => select('agent'); window.addEventListener('acora:show-agent', f); return () => window.removeEventListener('acora:show-agent', f); }, [select]);

  const waiting = agentNav.current?.waiting || 0; // 나를 기다리는 대화 수 (Agent가 셈, 배지는 화면과 상관없이 여기 하나)
  const needsDot = folded && waiting > 0; // 접힘 때 배지 대신 [펼치기]에 점 하나 (같은 waiting, G1)
  const foldTip = `${folded ? t('app.side.expandMenu') : t('app.side.collapseMenu')} ${FOLD_KEY}${needsDot ? t('app.side.chatsWaitingForYou', { waiting }) : ''}`;
  const side = !folded ? 'open' : peek ? 'peek' : 'closed';
  // 맨 위 줄: 펼침 때 = 메뉴 너비, 새 버전·기다림 배지는 그 오른쪽 끝. 접힘 때는 숨김 (12-13: 세 버튼은 상자 머리 줄)
  //   창 끌기 = 펼침 때만 (접혔을 때·떠 있을 때는 끌기 영역 위에서 화면이 마우스를 못 받아 '나감'으로 보여 떠 있는 메뉴가 닫힘, 12-01). 버튼은 늘 no-drag
  const head = (
    <div data-side-head className={cn('absolute top-0 left-0 z-[90] flex h-[50px] items-center pt-2.5 gap-0.5 pr-1.5 pl-[calc(6px+var(--aw-inset-left,0px))] select-none [&_button]:[-webkit-app-region:no-drag]',
      side === 'open' ? 'w-(--side-w) [-webkit-app-region:drag]' : '[-webkit-app-region:no-drag]', folded && 'hidden' /* 접힘 = 보일 것 없음 → 탭 줄을 가리지 않게 */)}>
      {!folded && <AppSwitcher active={active} botsId={BOTS} onSelect={select} />}
      {!folded && <span className="flex-1" />}
      {!folded && upd.status === 'ready' && <Tip label={t('app.update.restartTitle', { latest: upd.version })}><button data-k="ib" className={cn(IB, 'text-ok')} data-app-update="ready" aria-label={t('app.update.restartLabel')} onClick={installUpdate}><RotateCw /></button></Tip>}
      {!folded && upd.status === 'available' && <Tip label={t('app.update.titleWithVersion', { latest: upd.version })}><button data-k="ib" className={cn(IB, 'text-ok')} data-app-update="available" aria-label={t('app.update.getLabel')} onClick={() => window.open(RELEASE_URL, '_blank', 'noopener')}><Download /></button></Tip>}
      {!folded && waiting > 0 && <Tip label={t('app.needs.badgeTitle', { needs: TIP.needs, waiting })}><button data-needs-badge aria-label={t('app.needs.badgeLabel', { needs: TIP.needs, waiting })} onClick={() => agentNav.current?.jump?.()}
        className="ml-1.5 inline-flex h-6 items-center gap-1 rounded-sm border border-[color-mix(in_srgb,var(--a-warn-fill)_55%,transparent)] bg-[color-mix(in_srgb,var(--a-warn-fill)_14%,transparent)] pr-2 pl-1.5 text-[12px] font-semibold text-warn tabular-nums hover:bg-[color-mix(in_srgb,var(--a-warn-fill)_24%,transparent)]"><Bell className="size-[13px]" />{waiting}</button></Tip>}
    </div>
  );
  // 상자 머리 줄의 [메뉴 접기][←][→] (NavRow)
  const nav = { folded, needsDot, foldTip, toggleFold: () => setFolded(!folded), onFoldEnter: () => folded && setPeek(true), can: (d) => agentCan(d) || appCan(d), go };
  // 메뉴 접기 움직임: 메뉴 폭이 움직이고 본문도 같이 (src/app/Sidebar.jsx). 펼칠 때만 0에서 시작하도록 직전 상태(data-side-from)를 둠 → 첫 화면은 움직임 없음
  const sideWas = useRef({ now: side, from: side });
  if (sideWas.current.now !== side) sideWas.current = { now: side, from: sideWas.current.now };
  const sideFrom = sideWas.current.from;
  // 떠서 보이는 메뉴: 마우스가 메뉴·맨 위 줄·세 버튼 밖으로 나가면 닫힘
  const leave = (e) => { if (peek && !e.target.closest?.('[data-side-menu], [data-side-head], [data-nav-btns]')) setPeek(false); };
  return (
    <div data-k="app-agent" className="relative flex h-full flex-1 flex-col overflow-hidden [--app-head-folded:var(--aw-inset-left,0px)] [--side-w:calc(256px+var(--aw-inset-left,0px))]" data-slot="AgentWorkspace" data-side={side} data-side-from={sideFrom} onMouseOver={leave} onMouseLeave={() => setPeek(false)}>
      <NavCtx.Provider value={nav}>
      <div className="flex min-h-0 flex-1 flex-col" data-app-view="agent" hidden={!inAgent}>
        <AgentWorkspace ME={ME} navRef={agentNav} onNav={rerender} />
      </div>
      {active === BOTS && (
        <div className="flex min-h-0 flex-1 flex-col" data-app-view="bots">
          <BotsView ME={ME} />
        </div>
      )}
      </NavCtx.Provider>
      {head /* 맨 끝: 창 끌기(app-region)는 문서 순서로 겹쳐 계산됨 → 위에 겹친 이 줄의 버튼(no-drag)이 아래 탭 줄·Bots 머리 줄의 drag보다 뒤여야 클릭이 먹음 (12-01) */}
    </div>
  );
}
