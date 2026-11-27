import React, { useCallback, useEffect, useRef, useState } from 'react';
import AgentWorkspace from './slots/AgentWorkspace.jsx';
import AppSwitcher, { HIDDEN_APPS } from './apps/AppSwitcher.jsx';
import { AppFrame } from './apps/AppFrame.jsx';
import BotsView from './slots/BotsView.jsx';
import { IconBack, IconFwd, IconDownload } from './slots/icons.jsx';
import './apps/appshell.css';
import { ME } from './me.js';

// Acora 독립 앱: 왼쪽 위 앱 전환 + 뒤로·앞으로 + 앱 영역. 내장 앱 Agent는 항상 마운트(숨김만) → 탭·상태 유지
// 11-27: Workflows·App 관리·Plugins는 Agent 탭 안의 화면(page) — 앱 사이 이동은 Agent · Bots · 설치한 앱
// 뒤로·앞으로 (왼쪽 위, 옛 알림 종 자리): 앱 사이 이동 기록 + Agent 지금 탭의 기록을 한 줄로 이어 씀
//   Agent에 들어온 시점(pos)보다 앞으로는 탭 기록을 거슬러 가지 않고 앞 앱으로 (예: Bots → Agent → 뒤로 = Bots)
// 서버 알림은 창마다 SSE 1개를 열어 window 'mmp:sse' 이벤트로 나눠 줌 (화면 조각들이 이 이벤트를 구독)
const MAX_KEPT = 5; // 숨겨 두는 앱 iframe 수 (오래 안 쓴 것부터 내림)
const LAST_KEY = `acora.app.last.${ME}`;
const BOTS = '__bots'; // 11-25 Bots 화면 (그록봇식: 봇 목록 · 대화 · 상세)
const testOn = () => { try { return localStorage.getItem('acora.test') === '1'; } catch { return false; } };
const readTestApps = () => { try { return testOn() ? JSON.parse(localStorage.getItem('acora.test-apps') || 'null') : null; } catch { return null; } };

export default function App() {
  const [apps, setApps] = useState(() => readTestApps() || []);
  const [loaded, setLoaded] = useState(() => !!readTestApps());
  const [active, setActive] = useState('agent'); // 'agent' | 앱 id | BOTS
  const [kept, setKept] = useState([]); // 마운트해 둔 앱 id (오래된 것 → 최근 순)
  const want = useRef((() => { try { return localStorage.getItem(LAST_KEY) || 'agent'; } catch { return 'agent'; } })());
  const hist = useRef({ list: ['agent'], i: 0 }); // 앱 사이 이동 기록
  const agentNav = useRef(null); // AgentWorkspace가 채움 {can(d), go(d), pos()}
  const entered = useRef(''); // Agent에 들어온 때의 pos
  const [, setTick] = useState(0);
  const rerender = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    const originId = 'win-' + Math.random().toString(36).slice(2, 8);
    const es = new EventSource(`/api/events?originId=${encodeURIComponent(originId)}&as=${encodeURIComponent(ME)}`);
    es.onopen = () => window.dispatchEvent(new CustomEvent('mmp:sse', { detail: { type: 'SSE_OPEN' } })); // 연결·재연결 때 화면이 놓친 알림을 다시 맞추게
    es.onmessage = (ev) => {
      try { window.dispatchEvent(new CustomEvent('mmp:sse', { detail: JSON.parse(ev.data) })); } catch { /* 깨진 알림은 버림 */ }
    };
    return () => es.close();
  }, []);

  // 설치한 앱 목록 (켜진 것만). 실패·404면 Agent만
  const loadApps = useCallback(async () => {
    if (readTestApps()) return;
    try {
      const r = await fetch('/api/apps');
      const j = r.ok ? await r.json() : null;
      setApps(Array.isArray(j?.apps) ? j.apps.filter((a) => a.enabled !== false && !HIDDEN_APPS.includes(a.id)) : []);
    } catch { setApps([]); }
    setLoaded(true);
  }, []);
  useEffect(() => { loadApps(); }, [loadApps]);
  // 새 버전 알림 (11-27, 서명 전이라 자동 설치 없음): 있으면 왼쪽 위에 작은 버튼 → GitHub Releases 페이지
  const [upd, setUpd] = useState(null);
  useEffect(() => { fetch('/api/app/update').then((r) => (r.ok ? r.json() : null)).then((j) => j?.latest && setUpd(j)).catch(() => {}); }, []);
  useEffect(() => { // 시험 고리 (acora.test === '1'): window 'acora:test-apps' {apps}
    if (!testOn()) return undefined;
    const f = (e) => { setApps(e.detail?.apps || []); setLoaded(true); };
    window.addEventListener('acora:test-apps', f);
    return () => window.removeEventListener('acora:test-apps', f);
  }, []);

  // 앱 보이기 (기록에 안 쌓음)
  const show = useCallback((id) => {
    setActive(id);
    if (id === 'agent') entered.current = agentNav.current?.pos?.() || '';
    try { localStorage.setItem(LAST_KEY, id); } catch { /* 저장 못 해도 화면은 동작 */ }
    if (id !== 'agent' && id !== BOTS) setKept((k) => [...k.filter((x) => x !== id), id].slice(-MAX_KEPT));
  }, []);
  // 앱 고르기 (기록에 쌓음)
  const select = useCallback((id) => {
    const h = hist.current;
    if (h.list[h.i] !== id) { h.list = [...h.list.slice(0, h.i + 1), id].slice(-50); h.i = h.list.length - 1; }
    show(id);
  }, [show]);

  // 목록이 오면: 마지막 앱 복원 (없으면 Agent), 꺼진·지운 앱을 보고 있으면 Agent로
  useEffect(() => {
    if (!loaded) return;
    if (want.current) {
      const w = want.current; want.current = null;
      if (w === BOTS || (w !== 'agent' && apps.some((a) => a.id === w))) select(w);
      return;
    }
    if (active !== 'agent' && active !== BOTS && !apps.some((a) => a.id === active)) show('agent');
    setKept((k) => (k.every((id) => apps.some((a) => a.id === id)) ? k : k.filter((id) => apps.some((a) => a.id === id))));
  }, [loaded, apps, active, select, show]);

  const inAgent = active === 'agent';
  // 뒤로(-1)·앞으로(+1)
  const agentCan = (d) => inAgent && !!agentNav.current?.can?.(d) && !(d < 0 && agentNav.current.pos() === entered.current && hist.current.i > 0);
  const appCan = (d) => { const j = hist.current.i + d; return j >= 0 && j < hist.current.list.length; };
  const go = (d) => {
    if (agentCan(d)) { agentNav.current.go(d); return; }
    if (!appCan(d)) return;
    const h = hist.current; h.i += d;
    const id = h.list[h.i];
    show(id === BOTS || id === 'agent' || apps.some((a) => a.id === id) ? id : 'agent');
    rerender();
  };
  const navEl = (
    <div className="app-nav">
      <button className="aw-navb" data-nav="back" title="뒤로" aria-label="뒤로" disabled={!agentCan(-1) && !appCan(-1)} onClick={() => go(-1)}><IconBack size={16} /></button>
      <button className="aw-navb" data-nav="fwd" title="앞으로" aria-label="앞으로" disabled={!agentCan(1) && !appCan(1)} onClick={() => go(1)}><IconFwd size={16} /></button>
      {upd && <button className="aw-navb app-upd" data-app-update title={`새 버전 ${upd.latest} 받기 (설치 파일을 받아 다시 설치하면 데이터는 그대로)`} aria-label="새 버전 받기" onClick={() => window.open(upd.url, '_blank', 'noopener')}><IconDownload size={15} /></button>}
    </div>
  );
  // App 관리 = Agent 탭 안의 화면 (지금 탭에서)
  const openPage = (id) => { select('agent'); window.dispatchEvent(new CustomEvent('acora:open-page', { detail: { id } })); };
  const switcher = <AppSwitcher apps={apps} active={active} botsId={BOTS} onSelect={select} onManage={() => openPage('apps')} onOpen={loadApps} />;
  return (
    <div className="app-agent" data-slot="AgentWorkspace">
      <div className="app-view" data-app-view="agent" hidden={!inAgent}>
        <AgentWorkspace ME={ME} brand={switcher} nav={inAgent ? navEl : null} navRef={agentNav} onNav={rerender} onAppsChanged={loadApps} onOpenBots={() => select(BOTS)} />
      </div>
      {!inAgent && (
        <div className="app-head">{switcher}{navEl}<div className="app-head-fill" /></div>
      )}
      {kept.filter((id) => apps.some((a) => a.id === id)).map((id) => (
        <div key={id} className="app-view app-view-ext" data-app-view={id} hidden={active !== id}>
          <AppFrame appId={id} ME={ME} active={active === id} />
        </div>
      ))}
      {active === BOTS && (
        <div className="app-view app-view-ext" data-app-view="bots">
          <BotsView ME={ME} />
        </div>
      )}
    </div>
  );
}
