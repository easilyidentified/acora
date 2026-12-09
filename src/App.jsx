import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motionMs, motionEase } from './motion.js';
import AgentWorkspace from './slots/AgentWorkspace.jsx';
import AppSwitcher from './apps/AppSwitcher.jsx';
import BotsView from './slots/BotsView.jsx';
import { IconBack, IconFwd, IconDownload, IconBell, IconSidebar } from './slots/icons.jsx';
import { TIP } from './status.jsx';
import './apps/appshell.css';
import { ME } from './me.js';
import { modKey, kbd } from './slots/keys.js';
import { t } from '../shared/i18n/index.mjs';

// Acora 독립 앱: 왼쪽 위 맨 위 줄 + 화면(Agent · Bots). Agent는 항상 마운트(숨김만) → 탭·상태 유지
// 12-01: 화면 사이 이동은 Agent · Bots 둘. 설치한 앱 띄우기·App 관리는 뺌 (archive/app-manage/, 서버 앱 코드는 그대로)
// 맨 위 줄 (12-01): [Acora ▾] ··· [메뉴 접기] [←] [→] 하나를 여기서 만들어 창 왼쪽 위에 고정 → Agent·Bots 화면이 같은 자리. 펼침 때 세 버튼 = 메뉴 너비 오른쪽 끝 (G1)
//   왼쪽 여백 칸 = CSS 변수 --aw-inset-left (Windows 0, Mac 창 버튼 자리는 M이 채움. src/apps/appshell.css)
// 메뉴 접기 (12-01): 앱 설정 하나 (localStorage SIDE_KEY). 접으면 왼쪽 메뉴(data-side-menu, 화면마다 하나) 전부 숨김 + [펼치기][←][→]만
//   펼치기에 마우스 = 같은 메뉴가 본문 위에 뜸 (data-side="peek"), 메뉴·맨 위 줄 밖으로 나가면 닫힘. 누르면 고정(펼침). Ctrl+B(Mac ⌘B) 토글, 입력 중엔 안 함
// 뒤로·앞으로: 화면 사이 이동 기록 + Agent 지금 탭의 기록을 한 줄로 이어 씀
//   Agent에 들어온 시점(pos)보다 앞으로는 탭 기록을 거슬러 가지 않고 앞 화면으로 (예: Bots → Agent → 뒤로 = Bots)
// 서버 알림은 창마다 SSE 1개를 열어 window 'mmp:sse' 이벤트로 나눠 줌 (화면 조각들이 이 이벤트를 구독)
const LAST_KEY = `acora.app.last.${ME}`;
const SIDE_KEY = 'acora.side.folded'; // '1' = 메뉴 접힘 (Agent·Bots 같이)
const BOTS = '__bots'; // 11-25 Bots 화면 (그록봇식: 봇 목록 · 대화 · 상세)
const FOLD_KEY = kbd('Ctrl+B');
const typing = (t) => !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''));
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

  // 새 버전 알림 (11-27, 서명 전이라 자동 설치 없음): 있으면 왼쪽 위에 작은 버튼 → GitHub Releases 페이지
  const [upd, setUpd] = useState(null);
  useEffect(() => { fetch('/api/app/update').then((r) => (r.ok ? r.json() : null)).then((j) => j?.latest && setUpd(j)).catch(() => {}); }, []);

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
  const head = (
    <div className="app-head" data-side-head>
      {!folded && <AppSwitcher active={active} botsId={BOTS} onSelect={select} />}
      {!folded && upd && <button className="ib aw-navb app-upd" data-app-update title={t('app.update.titleWithVersion', { latest: upd.latest })} aria-label={t('app.update.getLabel')} onClick={() => window.open(upd.url, '_blank', 'noopener')}><IconDownload size={15} /></button>}
      {!folded && waiting > 0 && <button className="st-badge" data-needs-badge title={t('app.needs.badgeTitle', { needs: TIP.needs, waiting })} aria-label={t('app.needs.badgeLabel', { needs: TIP.needs, waiting })} onClick={() => agentNav.current?.jump?.()}><IconBell size={13} />{waiting}</button>}
      <button className="ib aw-navb" data-side-fold onMouseEnter={() => folded && setPeek(true)} title={`${folded ? t('app.side.expandMenu') : t('app.side.collapseMenu')} ${FOLD_KEY}${needsDot ? t('app.side.chatsWaitingForYou', { waiting }) : ''}`} aria-label={folded ? t('app.side.expandMenu') : t('app.side.collapseMenu')} aria-expanded={!folded} onClick={() => setFolded(!folded)}><IconSidebar size={16} />{needsDot && <span className="app-fold-dot" data-needs-dot />}</button>
      <button className="ib aw-navb" data-nav="back" title={t('app.nav.back')} aria-label={t('app.nav.back')} disabled={!agentCan(-1) && !appCan(-1)} onClick={() => go(-1)}><IconBack size={16} /></button>
      <button className="ib aw-navb" data-nav="fwd" title={t('app.nav.forward')} aria-label={t('app.nav.forward')} disabled={!agentCan(1) && !appCan(1)} onClick={() => go(1)}><IconFwd size={16} /></button>
    </div>
  );
  // 메뉴 접기 움직임 (M2, 8절 1): 접을 때 = CSS(appshell.css, data-side-from=open일 때만 폭이 줄고 글이 먼저 흐려진 뒤 숨김)
  //   펼칠 때·떠서 볼 때 = 숨김에서 나오므로 여기서 Web Animations로 왼쪽에서 밀어 넣음 (본문은 폭만 줄어듦). 시간·곡선 = 토큰
  const side = !folded ? 'open' : peek ? 'peek' : 'closed';
  const sideWas = useRef({ now: side, from: side });
  if (sideWas.current.now !== side) sideWas.current = { now: side, from: sideWas.current.now };
  const sideFrom = sideWas.current.from;
  useLayoutEffect(() => {
    if (sideFrom !== 'closed' || side === 'closed') return;
    const el = document.querySelector('[data-app-view="agent"]:not([hidden]) .aw-side'); // Bots 칸(격자)은 그대로
    const ms = motionMs('--d-slow');
    if (!el || !ms) return;
    el.animate([{ marginLeft: `-${el.offsetWidth}px` }, { marginLeft: '0px' }], { duration: ms, easing: motionEase('--e-out') });
    for (const c of el.children) c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: motionMs('--d-mid'), delay: motionMs('--d-fast'), easing: motionEase('--e-out'), fill: 'backwards' });
  }, [side, sideFrom]);
  // 떠서 보이는 메뉴: 마우스가 메뉴·맨 위 줄 밖으로 나가면 닫힘
  const leave = (e) => { if (peek && !e.target.closest?.('[data-side-menu], [data-side-head]')) setPeek(false); };
  return (
    <div className="app-agent" data-slot="AgentWorkspace" data-side={side} data-side-from={sideFrom} onMouseOver={leave} onMouseLeave={() => setPeek(false)}>
      <div className="app-view" data-app-view="agent" hidden={!inAgent}>
        <AgentWorkspace ME={ME} navRef={agentNav} onNav={rerender} />
      </div>
      {active === BOTS && (
        <div className="app-view" data-app-view="bots">
          <BotsView ME={ME} />
        </div>
      )}
      {head /* 맨 끝: 창 끌기(app-region)는 문서 순서로 겹쳐 계산됨 → 위에 겹친 이 줄의 버튼(no-drag)이 아래 탭 줄·Bots 머리 줄의 drag보다 뒤여야 클릭이 먹음 (12-01) */}
    </div>
  );
}
