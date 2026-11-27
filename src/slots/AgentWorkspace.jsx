import React, { useCallback, useEffect, useRef, useState } from 'react';
import './agent.css';
import { api, uiHeaders } from './awUtil.js';
import { useUiPrefs, setUiPrefsLocal } from '../genui/prefs.js';
import { ACCENTS, SIZES, DENSITY, RADII, accentOk, loadThemePrefs, saveThemePrefs, applyThemePrefs } from '../themePrefs.js';
import ProjectPage from './ProjectPage.jsx';
import DashboardTab from './DashboardTab.jsx';
import GridBoard from './GridBoard.jsx';
import WorkflowTab from './WorkflowTab.jsx';
import ChatMessage, { ArtifactBlock, splitArtifacts, artInPanel } from './ChatMessage.jsx';
import { PlanEditor, PlanBar, PlanMsg, PlanPauseCard, usePlanTestConv, loadPlanDraft, PLAN_ERR } from './Plan.jsx';
import Composer from './Composer.jsx';
import WorkflowsPage from '../apps/WorkflowsPage.jsx';
import PluginsPage from '../apps/PluginsPage.jsx';
import AppManage from '../apps/AppManage.jsx';
import WfStart from './WfStart.jsx';
import ProposalCard from './ProposalCard.jsx';
import ApprovalCard, { setPermMode } from './ApprovalCard.jsx';
import QuestionCard, { withAnswered } from './QuestionCard.jsx';
import { LiveLine, QueuedMsg, splitQueued } from './PanelChat.jsx';
import { IconPlus, IconX, IconStop, IconBell, IconChat, IconAgent, IconGrid, IconFlow, IconChevron, IconDotsV, IconGear, IconSpark, IconShield, IconPlug, IconCompass } from './icons.jsx';

/**
 * AgentWorkspace — Agent 모드 화면 전체 (자체 왼쪽 패널 + 탭 + 보드·Workflow·채팅). 계약: docs/v4_PLAN.md "A Agent 작업공간"
 * 옛 자유 캔버스(카드·아이콘·메모)는 2026-11-22 제거. 보드 = 격자 보드(GridBoard), Workflow = 자동화(WorkflowTab, 블록규격 12절)
 * 데이터는 스스로 받고, 서버 알림은 window의 'mmp:sse' 이벤트로 받음.
 * 다른 화면에서 열기: window 이벤트 'mmp:open-conv' {id}, 'mmp:open-project' {id}, 'mmp:open-board' {id}, 'mmp:open-wf' {id}, 'mmp:open-dash' {id, projectId} (채팅 속 acora: 링크용)
 * 보드는 agent 소속(canvas.agentId) → 그 agent 탭 묶음. 왼쪽에는 고정(pin)한 보드·Workflow만 'Pinned' (순서: agent 목록 → Pinned → 최근 대화)
 * Workflow agent 단계는 대화를 만들지 않음 (옛 'Workflow: …' 대화는 서버 목록에서 숨김)
 */
const ORIGIN = 'aw-' + Math.random().toString(36).slice(2, 8); // 이 창이 저장한 보드 알림은 다시 받지 않음
const ERR = { AGENT_NAME_TAKEN: '이미 있는 이름이에요', INVALID_AGENT_NAME: '이름은 2~20자, 공백·기호 없이 써 주세요' };

// 점 3종: 작업 중(일함·순서 대기) / 검토 대기(승인 대기 또는 마지막으로 본 뒤 나온 결과) / 대기
const dotKind = (st, seenAt) =>
  st?.state === 'working' || st?.state === 'queued' ? 'run' : st?.pending || (st?.last?.[0] && st.last[0].at > (seenAt || '')) ? 'wait' : '';
const DOT_TITLE = { run: '작업 중', wait: '검토 대기', '': '대기' };
const SEEN_KEY = 'acora.projectSeen'; // 프로젝트별 마지막으로 본 시각 (요약 카드·채팅을 열면 갱신)
const TABS_KEY = 'acora.tabs.v2'; // { [ME]: { tabs, active } } 열린 탭 복원. 탭 띠에는 지금 보는 프로젝트(또는 프로젝트 밖)의 탭만 보임
const KIND = { canvas: '보드', wf: 'Automation', conv: '채팅', project: 'agent', dash: '아티팩트', page: '화면' };
// 11-27: Workflows·App·Plugins는 탭 안의 화면(page). 왼쪽 줄을 누르면 지금 탭에서 열림, Ctrl+클릭 = 새 탭
const PAGES = { workflows: 'Workflows', apps: 'App', plugins: 'Plugins' };
// 11-27 알림 종(Automation 알림)은 화면에서 뺌 (사용자 요청: 자리는 뒤로·앞으로). 코드는 보관 — 다시 켜려면 true
const SHOW_BELL = false;
// agent 줄의 작은 얼굴: 사진(avatarV)이 있으면 사진, 없거나 못 읽으면 첫 글자
function AgentAv({ a }) {
  const [bad, setBad] = useState(false);
  const src = a.avatarV && !bad ? `/api/agents/${encodeURIComponent(a.id)}/avatar?v=${encodeURIComponent(a.avatarV)}` : '';
  return src ? <img className="aw-agav" src={src} alt="" onError={() => setBad(true)} /> : <span className="aw-agav" aria-hidden="true">{(a.name || '?').slice(0, 1)}</span>;
}
// 새 agent 기본 이름 (서버 규칙: 2~20자, 공백·기호 없음, 'AI'로 시작 금지)
const agentName = (n) => (n === 1 ? '새agent' : `새agent${n}`);
// 새 탭으로 열기 의도: 직전 클릭이 Ctrl(Cmd)+클릭·가운데 클릭이었는지 (화면 안 링크·목록 어디서든 같은 규칙. 비동기 열기도 0.8초 안이면 인정)
// 11-27 사용자 정정: 어디서 누르든 기본 = 지금 탭에서 이동. Ctrl(Cmd)+클릭·가운데 클릭만 새 탭 (11-24의 '화면 안 링크는 새 탭' 규칙 폐기)
const lastClick = { t: 0, nw: false, side: false };
const noteClick = (e) => { lastClick.t = Date.now(); lastClick.nw = !!(e.ctrlKey || e.metaKey || e.button === 1); lastClick.side = !!e.target?.closest?.('.aw-side'); };
const wantNew = () => Date.now() - lastClick.t < 800 && lastClick.nw;
const readTabs = (ME) => {
  let s = null; try { s = JSON.parse(localStorage.getItem(TABS_KEY))?.[ME] || null; } catch {}
  if (!s || typeof s !== 'object') return null;
  const tabs = Array.isArray(s.tabs) ? s.tabs.filter((t) => t && KIND[t.kind] && typeof t.id === 'string') : []; // 깨진 항목은 버림
  return { tabs, active: typeof s.active === 'string' ? s.active : '' };
};

export default function AgentWorkspace({ ME = '@나', brand, nav, navRef, onNav, onAppsChanged, onOpenBots }) {
  const [canvases, setCanvases] = useState([]);
  const [convs, setConvs] = useState([]);
  const [agents, setAgents] = useState([]); // 내 프로젝트(= 내 agent)
  const [workflows, setWorkflows] = useState([]); // 내 Workflow 요약
  const [pins, setPins] = useState([]); // 고정: [{kind:'wf'|'board', id}]
  const [notices, setNotices] = useState({ notices: [], unread: 0 }); // Workflow 알림
  const [showNotices, setShowNotices] = useState(false);
  const [projects, setProjects] = useState({ mine: [], shared: [] });
  const [status, setStatus] = useState({});
  const [seen, setSeen] = useState(() => { try { return JSON.parse(localStorage.getItem(SEEN_KEY)) || {}; } catch { return {}; } });
  const saveSeen = useCallback((fn) => setSeen((s) => { const n = fn(s); localStorage.setItem(SEEN_KEY, JSON.stringify(n)); return n; }), []);
  const markSeen = useCallback((id) => saveSeen((s) => ({ ...s, [id]: new Date().toISOString() })), [saveSeen]);
  const saved = useRef(readTabs(ME));
  // 탭 = [{kind:'canvas'|'wf'|'conv'|'project'|'dash', id, g?:projectId, title?, h?:[앞서 본 화면들], i?:h 안의 지금 위치}]
  // 탐색 모델 (Obsidian 방식, 2026-11-24 결정): 왼쪽 목록·화면 안 링크로 열면 '지금 탭'의 내용을 바꾸고 그 탭의 기록(h)에 쌓음.
  //   (11-24 조정) 화면 안 링크·카드는 새 탭, 왼쪽 목록만 지금 탭 교체. Ctrl+클릭·가운데 클릭·새로 만들기(+)는 새 탭. 이미 다른 탭에 열린 것은 그 탭으로 이동(화면은 kind:id당 하나). 뒤로·앞으로는 그 탭 안에서만. 탭을 닫으면 기록도 사라짐.
  //   저장·복원(localStorage)은 지금 화면만 (기록 h·i는 저장 안 함)
  const [tabs, setTabsRaw] = useState(() => saved.current?.tabs || []);
  const [active, setActiveRaw] = useState(() => saved.current?.active || '');
  // 같은 틱에 여러 번 열어도 최신 값을 보도록 ref에 먼저 반영
  const tabsRef = useRef(saved.current?.tabs || []);
  const activeRef = useRef(saved.current?.active || '');
  const setTabs = useCallback((f) => { const n = typeof f === 'function' ? f(tabsRef.current) : f; tabsRef.current = n; setTabsRaw(n); }, []);
  const setActive = useCallback((f) => { const n = typeof f === 'function' ? f(activeRef.current) : f; activeRef.current = n; setActiveRaw(n); }, []);
  const [dd, setDd] = useState(false);
  const [settings, setSettings] = useState(false); // 설정 화면 (탭 아님)
  const settingsRef = useRef(false); settingsRef.current = settings;
  const [me, setMe] = useState(false); // 왼쪽 아래 내 메뉴 (설정·Claude 연결·모두 멈춤)
  const [tree, setTree] = useState({}); // 프로젝트 줄 펼침 (그 프로젝트 대화 보기)
  const [toast, setToast] = useState('');
  const [perm, setPerm] = useState('claude'); // AI 권한 모드 'claude'(내 Claude 설정 따름, 기본)|'manual'|'auto' (GET /api/settings/permission, SSE SETTINGS_UPDATED)
  useEffect(() => {
    // 가운데 클릭 = Ctrl+클릭으로 바꿔 다시 누름 (탭 자체는 따로: 닫기)
    const aux = (e) => { if (e.button !== 1) return; const el = e.target.closest?.('.aw-side .aw-row, .aw-main a, .aw-main [role="link"], .aw-main button'); if (!el || e.target.closest('.aw-tab')) return; e.preventDefault(); el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true })); };
    window.addEventListener('mousedown', noteClick, true); window.addEventListener('click', noteClick, true); window.addEventListener('auxclick', aux, true);
    return () => { window.removeEventListener('mousedown', noteClick, true); window.removeEventListener('click', noteClick, true); window.removeEventListener('auxclick', aux, true); };
  }, []);
  useEffect(() => { applyTheme(document.documentElement.dataset.theme); }, []); // 바탕화면 앱 창 버튼 색을 지금 테마로
  // 떠 있는 메뉴(새로 만들기·알림·내 메뉴): 바깥 클릭·Esc로 닫음. 한 번에 하나만
  useEffect(() => {
    if (!dd && !me && !showNotices) return undefined;
    const shut = () => { setDd(false); setMe(false); setShowNotices(false); };
    const onDown = (e) => { if (!e.target.closest?.('.aw-newwrap, .aw-bell-wrap, .aw-side-foot')) shut(); };
    const onKey = (e) => { if (e.key === 'Escape') shut(); };
    document.addEventListener('mousedown', onDown); document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [dd, me, showNotices]);
  const toastTimer = useRef();
  const flash = useCallback((t) => { setToast(t); clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(''), 2600); }, []);

  // 실패하면 null (복원 때 실패를 '없어짐'으로 오해하지 않게)
  const loadCanvases = useCallback(() => api('GET', '/api/canvases').then((d) => { setCanvases(d.canvases); return d.canvases; }).catch(() => null), []);
  const loadWorkflows = useCallback(() => api('GET', `/api/workflows?as=${encodeURIComponent(ME)}`).then((d) => { setWorkflows(d.workflows); return d.workflows; }).catch(() => null), [ME]);
  const loadPins = useCallback(() => api('GET', `/api/pins?as=${encodeURIComponent(ME)}`).then((d) => setPins(Array.isArray(d.pins) ? d.pins : [])).catch(() => {}), [ME]);
  const loadNotices = useCallback(() => api('GET', `/api/workflows/notices?as=${encodeURIComponent(ME)}`).then((d) => setNotices({ notices: d.notices || [], unread: d.unread || 0 })).catch(() => {}), [ME]);
  const loadConvs = useCallback(() => api('GET', `/api/convs?as=${encodeURIComponent(ME)}`).then((d) => { setConvs(d.convs); return d.convs; }).catch(() => null), [ME]);
  const loadAgents = useCallback(() => api('GET', `/api/org?as=${encodeURIComponent(ME)}`).then((d) => setAgents((d.agents || []).filter((a) => a.owner === ME))).catch(() => {}), [ME]);
  const loadProjects = useCallback(() => api('GET', `/api/projects?as=${encodeURIComponent(ME)}`).then((d) => { const p = { mine: d.mine || [], shared: d.shared || [] }; setProjects(p); return p; }).catch(() => null), [ME]);
  const loadStatus = useCallback(() => api('GET', `/api/projects/status?as=${encodeURIComponent(ME)}`).then((d) => {
    setStatus(d.status || {});
    // 처음 보는 프로젝트는 지금까지의 결과를 본 것으로 (첫 실행 때 모두 '검토 대기'가 되지 않게)
    saveSeen((s) => { const miss = Object.keys(d.status || {}).filter((id) => !s[id]); if (!miss.length) return s; const now = new Date().toISOString(); return { ...s, ...Object.fromEntries(miss.map((id) => [id, now])) }; });
  }).catch(() => {}), [ME, saveSeen]);

  const key = (t) => `${t.kind}:${t.id}`;
  const grpRef = useRef(null); // open()에서 최신 묶음 규칙을 씀 (grp는 아래에서 정의)
  const ent = (t) => ({ kind: t.kind, id: t.id, ...(t.g ? { g: t.g } : {}), ...(t.title ? { title: t.title } : {}) }); // 기록 한 칸
  // 열기: 이미 열려 있으면 그 탭으로 / 새 탭 요청(nw)·보는 탭 없음·설정 화면이면 새 탭 / 아니면 지금 탭의 내용을 바꾸고 기록에 쌓음
  const open = useCallback((kind, id, extra, nw) => {
    const ts = tabsRef.current, k = `${kind}:${id}`;
    if (nw === undefined) nw = wantNew();
    if (ts.some((t) => key(t) === k)) setTabs(extra ? ts.map((t) => (key(t) === k ? { ...t, ...extra } : t)) : ts);
    else {
      const curT = ts.find((t) => key(t) === activeRef.current);
      // agent(묶음 머리)를 열거나 다른 agent 묶음의 것을 열면 새 탭: 탭이 다른 묶음으로 옮겨 가지 않게 (11-24)
      if (nw || !curT || settingsRef.current) setTabs([...ts, { kind, id, ...extra }]); // 11-27: 다른 agent 것도 지금 탭에서 (탭이 그 agent 묶음으로 옮겨 감)
      else {
        const h = [...(curT.h || [ent(curT)]).slice(0, (curT.i ?? 0) + 1), { kind, id, ...extra }];
        setTabs(ts.map((t) => (t === curT ? { kind, id, ...extra, h, i: h.length - 1 } : t)));
      }
    }
    setActive(k);
    setDd(false);
    setSettings(false);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const close = useCallback((t) => {
    const rest = tabsRef.current.filter((x) => key(x) !== key(t));
    const same = rest.filter((x) => grp(x) === grp(t)); // 닫으면 같은 프로젝트의 탭으로. 없으면 빈 화면 (보이지 않는 다른 프로젝트 탭으로 튀지 않음)
    setTabs(rest);
    setActive((v) => (v === key(t) ? (same.length ? key(same[same.length - 1]) : '') : v));
  }, [convs, workflows, canvases]); // eslint-disable-line react-hooks/exhaustive-deps
  // 뒤로(-1)·앞으로(+1): 지금 탭 안에서만. 다른 탭에 이미 열린 화면은 건너뜀
  const stepTarget = (t, d) => {
    if (!t) return -1;
    const h = t.h || [ent(t)];
    for (let j = (t.i ?? 0) + d; j >= 0 && j < h.length; j += d) if (!tabsRef.current.some((x) => x !== t && key(x) === key(h[j]))) return j;
    return -1;
  };
  const step = (d) => {
    const t = tabsRef.current.find((x) => key(x) === activeRef.current), j = stepTarget(t, d);
    if (j < 0) return;
    const h = t.h || [ent(t)];
    setTabs(tabsRef.current.map((x) => (x === t ? { ...h[j], h, i: j } : x)));
    setActive(key(h[j])); setSettings(false);
  };
  // App의 뒤로·앞으로 (11-27): 지금 탭 기록을 한 칸씩. pos = 지금 탭·기록 위치 (App이 앱 사이 이동과 섞을 때 기준점)
  if (navRef) navRef.current = {
    can: (d) => !settingsRef.current && stepTarget(tabsRef.current.find((x) => key(x) === activeRef.current), d) >= 0,
    go: step,
    pos: () => { const t = tabsRef.current.find((x) => key(x) === activeRef.current); return t ? `${tabsRef.current.indexOf(t)}|${t.i ?? 0}|${key(t)}` : ''; },
  };
  useEffect(() => { onNav?.(); }, [tabs, active, settings]); // eslint-disable-line react-hooks/exhaustive-deps
  const updTab = useCallback((t, extra) => setTabs((ts) => ts.map((x) => (key(x) === key(t) && Object.keys(extra).some((k) => x[k] !== extra[k]) ? { ...x, ...extra } : x))), []);

  useEffect(() => {
    Promise.all([loadCanvases(), loadConvs(), loadProjects(), loadWorkflows()]).then(([cs, cv, pj, wf]) => {
      // 복원한 탭 중 없어진 것은 버림 (옛 자유 캔버스 탭도 목록에 없으니 버려짐. dash·project는 열 때 403/404면 닫힘). 불러오는 사이 새로 연 탭은 그대로 둠
      const restored = new Set((saved.current?.tabs || []).map(key));
      const ok = (t) => !restored.has(key(t)) || (t.kind === 'canvas' ? !cs || cs.some((c) => c.id === t.id) : t.kind === 'wf' ? !wf || wf.some((w) => w.id === t.id) : t.kind === 'conv' ? !cv || cv.some((c) => c.id === t.id)
        : t.kind === 'project' ? !pj || [...pj.mine, ...pj.shared].some((p) => p.id === t.id) : t.kind === 'dash' || (t.kind === 'page' && !!PAGES[t.id]));
      setTabs((ts) => {
        const rest = ts.filter(ok);
        setActive((a) => (rest.some((t) => key(t) === a) ? a : rest.length ? key(rest[0]) : ''));
        return rest;
      });
    });
    loadAgents(); loadStatus(); loadNotices(); loadPins();
    api('GET', '/api/settings/permission').then((d) => setPerm(PERM_OF(d.mode))).catch(() => {});
  }, [loadCanvases, loadConvs, loadProjects, loadAgents, loadStatus, loadWorkflows, loadNotices, loadPins]);
  useEffect(() => {
    let all = {}; try { const x = JSON.parse(localStorage.getItem(TABS_KEY)); if (x && typeof x === 'object' && !Array.isArray(x)) all = x; } catch {} // 깨진 값이면 새로 씀
    try { localStorage.setItem(TABS_KEY, JSON.stringify({ ...all, [ME]: { tabs: tabs.map(({ h, i, ...t }) => t), active } })); } catch {}
  }, [ME, tabs, active]);

  useEffect(() => {
    const onSse = (ev) => {
      const m = ev.detail || {};
      if (m.type === 'DOMAIN_MUTATED') {
        if (m.mutation === 'CANVAS_UPDATED' && m.originId !== ORIGIN) loadCanvases();
        if (m.mutation === 'CONVS_UPDATED') loadConvs();
        if (m.mutation === 'AGENTS_UPDATED') { loadAgents(); loadStatus(); loadProjects(); }
        if (m.mutation === 'APPROVAL_CREATED' || m.mutation === 'APPROVAL_RESOLVED') loadStatus();
        if (m.mutation === 'WORKFLOWS_UPDATED') loadWorkflows();
      }
      if (m.type === 'PINS_UPDATED') { if (Array.isArray(m.pins)) setPins(m.pins); else loadPins(); }
      if (m.type === 'WORKFLOW_RUN') loadWorkflows();
      if (m.type === 'WORKFLOW_NOTICE') { loadNotices(); flash(`${m.notice.workflowName}: ${m.notice.text}`.slice(0, 160)); }
      if (m.type === 'CONV_UPDATED') { loadConvs(); loadStatus(); }
      if (m.type === 'AGENT_STATUS') loadStatus();
      if (m.type === 'DASHBOARD_UPDATED') loadProjects();
      if (m.type === 'SETTINGS_UPDATED' && m.permissionMode) setPerm(PERM_OF(m.permissionMode));
    };
    window.addEventListener('mmp:sse', onSse);
    return () => window.removeEventListener('mmp:sse', onSse);
  }, [loadCanvases, loadConvs, loadAgents, loadStatus, loadProjects, loadWorkflows, loadNotices, loadPins, flash]);

  const newConv = async (projectId, nw) => {
    const d = await api('POST', '/api/convs', { as: ME, projectId });
    await loadConvs();
    open('conv', d.conv.id, projectId ? { g: projectId } : undefined, nw); // 새로 만들기도 지금 탭 (Ctrl+클릭 = 새 탭, 11-27)
    return d.conv;
  };
  // 바로 써보기 (11-27 G, Workflows 화면 → App이 'acora:wf-try' {agentId, convId|null, id}): 새 대화면 만들고, 그 대화에 agent가 먼저 말 거는 글(단계 그림 + 빈칸 양식)
  useEffect(() => {
    const on = async (e) => {
      const { agentId, convId, id } = e.detail || {}; if (!agentId || !id) return;
      try {
        const cid = convId || (await newConv(agentId, false)).id;
        if (convId) open('conv', convId, { g: agentId }, false); // Workflows 화면이 있던 탭에서 (뒤로 = Workflows)
        await api('POST', `/api/convs/${cid}/wf-start`, { as: ME, id });
      } catch (err) { flash(`시작하지 못했어요 (${err.message})`); }
    };
    window.addEventListener('acora:wf-try', on);
    return () => window.removeEventListener('acora:wf-try', on);
  });
  // 프로젝트 새 대화 + 첫 글 → 채팅 탭
  const startConv = async (projectId, text) => {
    if (text.length > 8000) throw new Error('8000자 이하로 보내 주세요');
    const d = await api('POST', '/api/convs', { as: ME, projectId });
    open('conv', d.conv.id, { g: projectId }); // 화면 안에서 시작 = 새 탭 (11-24 조정). 대화는 이미 생겼으니 첫 글이 실패해도 탭은 엶
    try { await api('POST', `/api/convs/${d.conv.id}/messages`, { as: ME, text }); } catch (e) { flash(`첫 글을 보내지 못했어요 (${e.message}). 열린 대화에서 다시 보내 주세요`); }
    await loadConvs();
    return d.conv;
  };
  // agent 페이지 보드 칸의 ＋ = 그 agent 소속 보드를 기본 이름으로 바로 만들고 그 agent 묶음 탭으로 엶 (입력 칸 없음)
  const making = useRef({}); // 만드는 중 표시: 두 번 눌러도 하나만 (보드·agent)
  const newBoard = async (agentId) => {
    if (making.current.board) return null; making.current.board = true;
    const used = new Set(canvases.map((c) => c.name));
    let name = '새 보드'; for (let n = 2; used.has(name); n++) name = `새 보드 ${n}`;
    try {
      const d = await api('POST', '/api/canvases', { name, mode: 'grid', agentId, originId: ORIGIN });
      await loadCanvases();
      open('canvas', d.canvas.id, { g: agentId });
      return d.canvas;
    } catch (e) { flash(`보드를 만들지 못했어요 (${e.message})`); return null; } finally { making.current.board = false; }
  };
  // ＋ → 새 agent = 기본 이름(새agent, 새agent2…)으로 바로 만들고 agent 페이지 탭을 엶. 이름·설정은 그 페이지에서
  // 남의 비공개 agent·사람 이름과 겹치면(AGENT_NAME_TAKEN) 다음 번호로 다시 시도
  const newAgent = async () => {
    setDd(false);
    if (making.current.agent) return null; making.current.agent = true;
    try { return await makeAgent(); } finally { making.current.agent = false; }
  };
  const makeAgent = async () => {
    const used = new Set(agents.map((a) => a.name));
    for (let n = 1, tries = 0; n < 100 && tries < 10; n++) {
      const name = agentName(n); if (used.has(name)) continue;
      tries++;
      try {
        const d = await api('POST', '/api/agents', { as: ME, name, role: '', visibility: 'public' });
        await Promise.all([loadAgents(), loadStatus(), loadProjects()]);
        open('project', d.agent.id);
        return d.agent;
      } catch (e) { if (e.message !== 'AGENT_NAME_TAKEN') { flash(`agent를 만들지 못했어요 (${ERR[e.message] || e.message})`); return null; } }
    }
    flash('agent를 만들지 못했어요 (빈 이름을 찾지 못함)');
    return null;
  };
  // 빈 Workflow 하나 → 그 agent 묶음의 Workflow 탭 (이름은 탭 머리에서 고침). agent 페이지의 '＋ Workflow'가 부름 (ProjectPage prop onNewWf)
  // agentId는 서버가 저장하면 Workflow가 어느 agent 것인지 알 수 있음 (지금 서버는 모르는 칸이라 무시)
  const newWorkflow = async (agentId) => {
    try {
      const d = await api('POST', '/api/workflows', { as: ME, name: '새 Automation', ...(agentId ? { agentId } : {}) });
      await loadWorkflows(); open('wf', d.workflow.id, agentId ? { g: agentId } : undefined);
      return d.workflow;
    } catch (e) { flash(`Automation을 만들지 못했어요 (${e.message})`); return null; }
  };
  const readNotices = () => { setDd(false); setMe(false); setShowNotices(!showNotices); if (!showNotices && notices.unread) api('POST', '/api/workflows/notices/read', { as: ME }).then(loadNotices).catch(() => {}); };
  const openProject = useCallback((agentId) => open('project', agentId), [open]);
  const openDash = useCallback((b) => open('dash', b.id, { g: b.projectId, title: b.title }), [open]);
  // Workflow 탭은 그 agent 묶음으로: 서버의 agentId → 연 곳(g) → 노드가 쓰는 첫 agent
  const wfAgent = (t) => { const w = workflows.find((x) => x.id === t.id); return w?.agentId || t.g || w?.projects?.[0] || null; }; // 옮긴 Workflow는 새 agent 묶음으로
  const grp = (t) => (t.kind === 'project' ? t.id : t.kind === 'conv' ? convs.find((c) => c.id === t.id)?.projectId || t.g : t.kind === 'dash' ? t.g : t.kind === 'wf' ? wfAgent(t)
    : t.kind === 'canvas' ? canvases.find((c) => c.id === t.id)?.agentId || t.g : null) || null; // 옮긴 보드도 새 agent 묶음으로
  grpRef.current = grp;
  // 보드·Workflow 열기 = 주인 agent 묶음 탭 (Pinned · 채팅 링크). 아직 목록에 없으면 다시 받은 뒤
  const openBoard = useCallback(async (id) => {
    let c = canvases.find((x) => x.id === id);
    if (!c) c = (await loadCanvases())?.find((x) => x.id === id);
    if (c) open('canvas', id, c.agentId ? { g: c.agentId } : undefined); else flash('열 수 없는 보드예요');
  }, [canvases, loadCanvases, open, flash]);
  const openWf = useCallback(async (id) => {
    let w = workflows.find((x) => x.id === id);
    if (!w) w = (await loadWorkflows())?.find((x) => x.id === id);
    if (w) open('wf', id, w.agentId ? { g: w.agentId } : undefined); else flash('열 수 없는 Automation이에요');
  }, [workflows, loadWorkflows, open, flash]);
  // 프로젝트 대화·페이지를 보고 있으면 그 프로젝트의 결과를 본 것으로
  useEffect(() => { const t = tabs.find((x) => key(x) === active); const g = t && t.kind !== 'dash' && grp(t); if (g) markSeen(g); }, [active, convs, markSeen]); // eslint-disable-line react-hooks/exhaustive-deps
  // 명령 팔레트 등 다른 화면에서 열기
  useEffect(() => {
    const oc = (e) => e.detail?.id && open('conv', e.detail.id);
    const op = (e) => e.detail?.id && openProject(e.detail.id);
    const ob = (e) => e.detail?.id && openBoard(e.detail.id);
    const ow = (e) => e.detail?.id && openWf(e.detail.id);
    const od = (e) => e.detail?.id && openDash({ id: e.detail.id, projectId: e.detail.projectId, title: e.detail.title });
    const opg = (e) => PAGES[e.detail?.id] && open('page', e.detail.id, undefined, !!e.detail.nw);
    const evs = [['acora:open-page', opg], ['mmp:open-conv', oc], ['mmp:open-project', op], ['mmp:open-board', ob], ['mmp:open-wf', ow], ['mmp:open-dash', od]];
    for (const [k, f] of evs) window.addEventListener(k, f);
    return () => { for (const [k, f] of evs) window.removeEventListener(k, f); };
  }, [open, openProject, openBoard, openWf, openDash]);

  const stopAll = () => api('POST', '/api/agents/stop-all', { as: ME })
    .then((d) => { flash(d.stopped ? `AI ${d.stopped}개를 멈췄어요` : '일하는 AI가 없어요'); loadStatus(); loadConvs(); })
    .catch((e) => flash(`멈추지 못했어요 (${e.message})`));

  const projName = (id) => [...projects.mine, ...projects.shared, ...agents].find((p) => p.id === id)?.name || 'agent';
  const mineIds = new Set([...agents.map((a) => a.id), ...projects.mine.map((p) => p.id)]);
  const tabLabel = (t) => {
    if (t.kind === 'canvas') return canvases.find((x) => x.id === t.id)?.name || '보드';
    if (t.kind === 'wf') return workflows.find((w) => w.id === t.id)?.name || 'Automation';
    if (t.kind === 'project') return projName(t.id);
    if (t.kind === 'dash') return t.title || '아티팩트';
    if (t.kind === 'page') return PAGES[t.id] || '화면';
    return convs.find((c) => c.id === t.id)?.title || '대화';
  };
  const cur = tabs.find((t) => key(t) === active);
  // 탭 끌어서 순서 바꾸기
  const DT = 'application/x-acora-tab';
  const dropOn = (e, target) => {
    const k = e.dataTransfer.getData(DT); if (!k || k === key(target)) return;
    e.preventDefault();
    setTabs((ts) => { const moved = ts.find((x) => key(x) === k); const rest = ts.filter((x) => key(x) !== k); const i = rest.findIndex((x) => key(x) === key(target)); rest.splice(i, 0, moved); return rest; });
  };
  const tabEl = (t) => (
    <div key={key(t)} className={`aw-tab ${active === key(t) && !settings ? 'on' : ''}`} data-tab={key(t)} title={`${KIND[t.kind]} · ${tabLabel(t)}`} onClick={() => { setActive(key(t)); setSettings(false); }} onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); close(t); } }}
      draggable onDragStart={(e) => e.dataTransfer.setData(DT, key(t))} onDragOver={(e) => e.dataTransfer.types.includes(DT) && e.preventDefault()} onDrop={(e) => dropOn(e, t)}>
      <span className="aw-ellipsis">{tabLabel(t)}</span>
      <span className="k">{KIND[t.kind]}</span>
      <span className="x" title="탭 닫기" onClick={(e) => { e.stopPropagation(); close(t); }}><IconX size={12} /></span>
    </div>
  );
  const curG = cur ? grp(cur) : null;
  const segs = tabs.filter((t) => grp(t) === curG).map((t) => tabEl(t)); // 프로젝트를 고르면 그 프로젝트 탭만
  const cap = (label) => <div className="aw-cap"><span>{label}</span></div>;
  // Pinned: 고정 목록 순서대로, 이름은 받아 둔 보드·Workflow 목록에서 (없어진 것은 숨김)
  const pinned = pins.map((p) => ({ kind: p.kind, item: p.kind === 'board' ? canvases.find((c) => c.id === p.id) : p.kind === 'wf' ? workflows.find((w) => w.id === p.id) : null })).filter((x) => x.item);
  const isPinned = (kind, id) => pins.some((p) => p.kind === kind && p.id === id);

  const desk = typeof window.acoraDesktop?.openClaudeSetup === 'function';
  // 펼침: 직접 누른 값이 있으면 그대로, 없으면 지금 보는 대화가 그 프로젝트 것일 때 펼침
  const activeConvProj = cur?.kind === 'conv' ? convs.find((c) => c.id === cur.id)?.projectId || cur.g : null;
  const openT = (id) => (id in tree ? !!tree[id] : activeConvProj === id);
  const toggleTree = (id) => setTree((t) => ({ ...t, [id]: !openT(id) }));

  return (
    <div className="aw" data-slot="AgentWorkspace">
      <div className="aw-body">
        <aside className="aw-side">
          <div className="aw-ws">
            {brand || <div className="aw-brand"><span className="aw-mark">A</span>Acora</div>}
            {nav}
            {SHOW_BELL && <div className="aw-bell-wrap">
              <button title="Automation 알림" aria-label="Automation 알림" aria-haspopup="menu" aria-expanded={showNotices} className={`aw-plus aw-wf-bell ${showNotices ? 'on' : ''}`} onClick={readNotices}>
                <IconBell size={16} />{notices.unread > 0 && <span className="aw-badge aw-wf-unread">{notices.unread > 99 ? '99+' : notices.unread}</span>}
              </button>
              {showNotices && (
                <div className="aw-dd aw-wf-notices" role="menu">
                  {!notices.notices.length ? <div className="aw-muted aw-none">알림 없음</div> : notices.notices.slice(0, 20).map((n) => (
                    <div key={n.id} role="menuitem" className={`aw-wf-notice ${n.level}`} onClick={() => { setShowNotices(false); if (workflows.some((w) => w.id === n.workflowId)) open('wf', n.workflowId); }}>
                      <small>{n.at.slice(5, 16).replace('T', ' ')} · {n.workflowName}</small>
                      <div>{n.text}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>}
          </div>
          <div className="aw-newwrap">
            <button className={`aw-newbtn ${dd ? 'on' : ''}`} data-new-btn title="새로 만들기" aria-haspopup="menu" aria-expanded={dd} onClick={() => { setDd(!dd); setMe(false); setShowNotices(false); }}><IconPlus size={16} /><span>New</span></button>
            {dd && (
              <div className="aw-dd aw-new-menu" role="menu">
                <button role="menuitem" data-new="conv" title="그냥 대화. 일을 맡기면 AI가 알아서 작업으로 전환" onClick={() => { setDd(false); newConv(null); }}><IconChat size={16} /><span>대화</span></button>
                <button role="menuitem" data-new="agent" title="지침·메모리를 가진 AI 하나. 만든 뒤 이름·설정" onClick={newAgent}><IconAgent size={16} /><span>agent</span></button>
              </div>
            )}
          </div>
          <div className="aw-quick">
            <div className={`aw-row ${active === 'page:workflows' && !settings ? 'on' : ''}`} role="button" tabIndex={0} data-side-workflows title="할 수 있는 일 찾기 · 바로 써보기" onClick={() => open('page', 'workflows')} onKeyDown={(e) => { if (e.key === 'Enter') open('page', 'workflows'); }}><IconCompass size={16} /><span className="aw-ellipsis">Workflows</span></div>
            <div className={`aw-row ${active === 'page:apps' && !settings ? 'on' : ''}`} role="button" tabIndex={0} data-side-apps title="설치한 앱 보기·관리" onClick={() => open('page', 'apps')} onKeyDown={(e) => { if (e.key === 'Enter') open('page', 'apps'); }}><IconGrid size={16} /><span className="aw-ellipsis">App</span></div>
            <div className="aw-row" role="button" tabIndex={0} data-side-bots title="봇과 대화 (그록봇식 화면)" onClick={() => onOpenBots?.()} onKeyDown={(e) => { if (e.key === 'Enter') onOpenBots?.(); }}><IconChat size={16} /><span className="aw-ellipsis">Bots</span></div>
            <div className={`aw-row ${active === 'page:plugins' && !settings ? 'on' : ''}`} role="button" tabIndex={0} data-side-plugins title="플러그인 보기" onClick={() => open('page', 'plugins')} onKeyDown={(e) => { if (e.key === 'Enter') open('page', 'plugins'); }}><IconPlug size={16} /><span className="aw-ellipsis">Plugins</span></div>
          </div>
          <nav className="aw-nav">
            <section>
              {cap('agent')}
              {agents.map((a) => {
                const k = dotKind(status[a.id], seen[a.id]);
                const sub = convs.filter((c) => c.projectId === a.id).slice(0, 6);
                return (
                  <React.Fragment key={a.id}>
                    <div className={`aw-row aw-proj ${active === `project:${a.id}` && !settings ? 'on' : ''}`} data-project={a.id} onClick={() => openProject(a.id)} title="agent 열기">
                      <button className={`aw-chev ${openT(a.id) ? 'open' : ''}`} title={openT(a.id) ? '접기' : '대화 보기'} aria-expanded={openT(a.id)} aria-disabled={!sub.length || undefined}
                        onClick={(e) => { if (!sub.length) return; e.stopPropagation(); toggleTree(a.id); }}><IconChevron size={14} /></button>
                      <AgentAv a={a} />
                      <span className="aw-ellipsis">{a.name}</span>
                      {k && <span className={`aw-dot ${k}`} title={DOT_TITLE[k]} />}
                    </div>
                    {openT(a.id) && sub.map((c) => (
                      <div key={c.id} className={`aw-row aw-sub ${active === `conv:${c.id}` && !settings ? 'on' : ''}`} onClick={() => open('conv', c.id, { g: a.id })}>
                        <span className="aw-ellipsis">{c.title}</span>{c.working && <span className="aw-dot run" />}
                      </div>
                    ))}
                  </React.Fragment>
                );
              })}
              {projects.shared.map((p) => (
                <div key={p.id} className={`aw-row aw-proj aw-shared ${active === `project:${p.id}` && !settings ? 'on' : ''}`} data-project={p.id} onClick={() => openProject(p.id)} title={`주인 ${p.owner} · 아티팩트만 보여요`}>
                  <span className="aw-chev-sp" />
                  <AgentAv a={p} />
                  <span className="aw-ellipsis">{p.name}</span>
                  <small className="aw-meta">공유</small>
                </div>
              ))}
              {!agents.length && !projects.shared.length && <div className="aw-muted aw-none">아직 없음</div>}
            </section>

            {pinned.length > 0 && (
              <section className="aw-pinned">
                {cap('Pinned')}
                {pinned.map(({ kind, item }) => {
                  const k = kind === 'board' ? `canvas:${item.id}` : `wf:${item.id}`;
                  return (
                    <div key={k} className={`aw-row aw-pinrow ${active === k && !settings ? 'on' : ''}`} data-pin={`${kind}:${item.id}`} title={kind === 'board' ? '보드' : 'Automation'}
                      onClick={() => (kind === 'board' ? openBoard(item.id) : openWf(item.id))}>
                      {kind === 'board' ? <IconGrid size={16} /> : <IconFlow size={16} />}
                      <span className="aw-ellipsis">{item.name}{item.agentId && <small className="aw-pn"> · {projName(item.agentId)}</small>}</span>
                    </div>
                  );
                })}
              </section>
            )}
            <section>
              {cap('최근 대화')}
              {convs.slice(0, 30).map((c) => (
                <div key={c.id} className={`aw-row aw-convrow ${active === `conv:${c.id}` && !settings ? 'on' : ''}`} data-conv={c.id} onClick={() => open('conv', c.id)}>
                  <span className="aw-ellipsis">{c.title}{c.projectId && c.title !== projName(c.projectId) && <small className="aw-pn"> · {projName(c.projectId)}</small>}</span>{c.working && <span className="aw-dot run" />}
                </div>
              ))}
              {!convs.length && <div className="aw-muted aw-none">대화 없음</div>}
            </section>
          </nav>
          <div className="aw-side-foot">
            <button className={`aw-me ${me ? 'on' : ''}`} onClick={() => { setMe(!me); setDd(false); }} aria-haspopup="menu" aria-expanded={me}>
              <span className="aw-avatar">나</span>
              <span className="aw-who"><b>나</b><span>이 PC에만 저장</span></span>
              {perm === 'auto' && <span className="aw-perm-auto" data-perm-auto title="자동 모드: AI가 도구를 묻지 않고 실행 · 설정에서 바꿈"><IconShield size={14} /></span>}
              <IconDotsV size={16} />
            </button>
            {me && (
              <div className="aw-dd aw-me-menu" role="menu" onClick={() => setMe(false)}>
                <button role="menuitem" className={`aw-settings-btn ${settings ? 'on' : ''}`} onClick={() => { setSettings(!settings); setDd(false); }}><IconGear size={16} /><span>설정</span></button>
                {desk && <button role="menuitem" onClick={() => window.acoraDesktop.openClaudeSetup(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark')}><IconSpark size={16} /><span>Claude 연결 설정</span></button>}
                <div className="aw-dd-sep" role="separator" />
                <button role="menuitem" className="aw-stopall" title="채널·대화에서 일하는 내 AI를 모두 멈춤" onClick={stopAll}><IconStop size={16} /><span>모든 AI 멈춤</span></button>
              </div>
            )}
          </div>
        </aside>

        <div className="aw-col">
          <header className="aw-top">
            <div className="aw-tabs">{segs}</div>
            <div className="aw-drag" />
          </header>
        <main className="aw-main">
          {tabs.map((t) => (
            <div key={key(t)} className="aw-pane" data-pane={key(t)} style={{ display: active === key(t) && !settings ? 'flex' : 'none' }}>
              {t.kind === 'canvas' && canvases.find((c) => c.id === t.id)?.mode === 'grid' && (
                <GridBoard canvas={canvases.find((c) => c.id === t.id)} ME={ME} flash={flash} origin={ORIGIN} onOpenProject={openProject}
                  agents={agents} pinned={isPinned('board', t.id)} onPins={(p) => Array.isArray(p) && setPins(p)}
                  onOpenCanvas={openBoard}
                  onSaved={(cv) => cv && setCanvases((cs) => cs.map((c) => (c.id === cv.id ? cv : c)))} onReload={loadCanvases} />
              )}
              {t.kind === 'wf' && workflows.some((w) => w.id === t.id) && (
                <WorkflowTab id={t.id} ME={ME} flash={flash} projects={agents} onChanged={loadWorkflows} onPins={(p) => Array.isArray(p) && setPins(p)}
                  onGone={() => { close(t); loadWorkflows(); }} />
              )}
              {t.kind === 'conv' && <ConvPane convId={t.id} ME={ME} agents={agents} flash={flash}
                onOpenProject={openProject} onOpenDash={openDash} onOpenWf={openWf} onOpenBoard={openBoard}
                onPromoted={async (a, cid) => { setTabs((ts) => ts.map((x) => (x.kind === 'conv' && x.id === cid ? { ...x, g: a.id } : x))); await Promise.all([loadConvs(), loadAgents(), loadProjects(), loadStatus()]); open('project', a.id, undefined, true); open('conv', cid, { g: a.id }); flash(`"${a.name}" agent를 만들었어요`); }}
                onAssigned={async (a, cid) => { setTabs((ts) => ts.map((x) => (x.kind === 'conv' && x.id === cid ? { ...x, g: a.id } : x))); await Promise.all([loadConvs(), loadProjects(), loadStatus()]); flash(`"${a.name}"에게 할당했어요`); }} />}
              {t.kind === 'project' && (
                <ProjectPage id={t.id} ME={ME} flash={flash} onStart={startConv} onOpenConv={(cid) => open('conv', cid, { g: t.id })} onOpenDash={openDash}
                  onOpenWf={(id) => open('wf', id, { g: t.id })} onNewWf={() => newWorkflow(t.id)}
                  onOpenBoard={openBoard} onNewBoard={() => newBoard(t.id)}
                  onGone={() => { close(t); flash('열 수 없는 agent라 탭을 닫았어요'); }} />
              )}
              {t.kind === 'page' && t.id === 'workflows' && <div className="aw-page"><WorkflowsPage ME={ME} onTry={(x) => window.dispatchEvent(new CustomEvent('acora:wf-try', { detail: x }))} /></div>}
              {t.kind === 'page' && t.id === 'plugins' && <div className="aw-page"><PluginsPage ME={ME} /></div>}
              {t.kind === 'page' && t.id === 'apps' && <div className="aw-page"><AppManage ME={ME} onChanged={onAppsChanged} /></div>}
              {t.kind === 'dash' && (
                <DashboardTab id={t.id} ME={ME} owner={mineIds.has(t.g)} flash={flash}
                  onGone={() => { close(t); flash('열 수 없는 아티팩트라 탭을 닫았어요'); }} onTitle={(title, g) => updTab(t, { title, g })} />
              )}
            </div>
          ))}
          {settings && <SettingsView ME={ME} perm={perm} onPerm={setPerm} />}
          {!cur && !settings && <div className="aw-empty">왼쪽에서 agent·대화를 여세요</div>}
          {toast && <div className="aw-toast">{toast}</div>}
          </main>
        </div>
      </div>
    </div>
  );
}

// ---------------- 설정 ----------------
const THEME_KEY = 'acora.theme';
export const applyTheme = (t) => {
  if (t === 'light') document.documentElement.dataset.theme = 'light'; else delete document.documentElement.dataset.theme;
  window.acoraDesktop?.setTheme?.(t === 'light' ? 'light' : 'dark'); // 바탕화면 앱: 창 버튼 영역 색 맞춤
  applyThemePrefs(); // 강조색 대비는 바탕에 따라 다름 → 다시 계산
};
// 테마 조절 (T1): 강조색 · 글자 크기 · 간격 · 모서리. 이 PC에만
function ThemeSettings({ theme }) {
  const [p, setP] = useState(loadThemePrefs);
  const set = (k, v) => { const n = { ...p, [k]: v }; setP(n); saveThemePrefs(n); };
  const seg = (k, label, opts) => (
    <div className="aw-seg" role="radiogroup" aria-label={label} data-theme-seg={k}>
      {opts.map(([v, l]) => <button key={v} role="radio" aria-checked={p[k] === v} className={p[k] === v ? 'on' : ''} data-theme-opt={`${k}:${v}`} title={label} onClick={() => set(k, v)}>{l}</button>)}
    </div>
  );
  return (
    <section data-theme-prefs>
      <div className="aw-sec">강조색</div>
      <div className="aw-swatches" role="radiogroup" aria-label="강조색">
        {ACCENTS.map(([v, l, c]) => { const ok = accentOk(c, theme); return (
          <button key={v} role="radio" aria-checked={p.accent === v} className={`aw-swatch ${p.accent === v ? 'on' : ''}`} data-accent={v} disabled={!ok} title={ok ? l : `${l} · 이 바탕에서 잘 안 보여 고를 수 없음`}
            style={{ '--sw': c || 'var(--text)' }} onClick={() => set('accent', v)} />); })}
      </div>
      <div className="aw-sec">글자 크기</div>{seg('size', '글자 크기 (대화 글·부품)', SIZES)}
      <div className="aw-sec">간격</div>{seg('density', '간격 (대화 글·부품 사이)', DENSITY)}
      <div className="aw-sec">모서리</div>{seg('radius', '모서리', RADII)}
    </section>
  );
}
// 앱 기본 Mode (11-26): Claude 앱과 같은 4개 + 'claude'(내 Claude Code 설정 따름). 대화·agent Mode가 있으면 그쪽이 먼저
export const MODE_OPTS = [['claude', 'Claude Code 설정', '내 Claude Code 기본 모드·허용 목록을 그대로'], ['auto', 'Auto', 'Claude가 권한 판단을 맡음'], ['manual', 'Manual', '바꾸기 전에 항상 묻기'], ['acceptEdits', 'Accept edits', '파일 수정은 모두 자동 허용'], ['plan', 'Plan', '바꾸기 전에 계획부터']];
const PERM_OF = (m) => (MODE_OPTS.some(([k]) => k === m) ? m : 'claude');
// 생성형 UI 설정 (docs/specs/generative-ui-v0.md 10절): 시각화 정도 [끔|보통|많이] + 사진 포함. 사람만 (화면 비밀값 머리). 다음 말부터 적용
function VizSettings({ ME }) {
  const p = useUiPrefs();
  const [err, setErr] = useState('');
  const save = async (patch) => {
    setErr('');
    try { const d = await api('PUT', '/api/settings/ui', { as: ME, ...patch }, await uiHeaders()); setUiPrefsLocal(d); }
    catch (e) { setErr(`바꾸지 못했어요 (${e.reason || e.message})`); }
  };
  return (
    <section data-viz-settings>
      <div className="aw-sec">시각화</div>
      <div className="aw-seg" role="radiogroup" aria-label="시각화 정도">
        {[['off', '끔', '글과 표만'], ['normal', '보통', '글보다 그림이 빠를 때만 사진·카드·비교'], ['more', '많이', '비교·숫자·사진이 있으면 적극적으로 · 답이 길어져 사용량이 늘어남']].map(([k, l, tip]) => (
          <button key={k} role="radio" aria-checked={p.viz === k} className={p.viz === k ? 'on' : ''} data-viz-pick={k} title={tip} onClick={() => p.viz !== k && save({ viz: k })}>{l}</button>
        ))}
      </div>
      <label className="aw-check" title="끄면 사진을 받거나 보여 주지 않음">
        <input type="checkbox" data-viz-photos checked={p.photos} disabled={p.viz === 'off'} onChange={(e) => save({ photos: e.target.checked })} />사진 포함
      </label>
      {err && <div className="aw-error" data-viz-err>{err}</div>}
    </section>
  );
}
function SettingsView({ ME, perm, onPerm }) {
  const [theme, setTheme] = useState(() => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'));
  const [info, setInfo] = useState(null);
  const [permErr, setPermErr] = useState('');
  // 앱 기본 Mode. 사람만 바꿈 (서버 humanOnly). 도는 세션도 바로 바뀜 (서버 applyModes)
  const pickPerm = (m) => { if (m === perm) return; setPermErr(''); setPermMode(m, ME).then((d) => onPerm(d.mode)).catch((e) => setPermErr(`바꾸지 못했어요 (${e.reason || e.message})`)); };
  useEffect(() => { api('GET', '/api/app/info').then(setInfo).catch(() => setInfo({})); }, []);
  const pick = (t) => { setTheme(t); applyTheme(t); try { localStorage.setItem(THEME_KEY, t); } catch {} };
  const desk = typeof window.acoraDesktop?.openClaudeSetup === 'function';
  return (
    <div className="aw-settings" data-settings>
      <div className="aw-head"><span className="aw-head-title">설정</span></div>
      <div className="aw-settings-body">
        <section>
          <div className="aw-sec">화면 테마</div>
          <div className="aw-seg" role="radiogroup" aria-label="화면 테마">
            {[['dark', '어두움'], ['light', '밝음']].map(([k, l]) => (
              <button key={k} role="radio" aria-checked={theme === k} className={theme === k ? 'on' : ''} data-theme-pick={k} onClick={() => pick(k)}>{l}</button>
            ))}
          </div>
          <div className="aw-muted">이 PC에만 저장돼요</div>
        </section>
        <ThemeSettings theme={theme} />
        <section>
          <div className="aw-sec" title="agent·대화에서 따로 고르지 않았을 때">기본 Mode</div>
          <div className="aw-seg" role="radiogroup" aria-label="기본 Mode">
            {MODE_OPTS.map(([k, l, tip]) => (
              <button key={k} role="radio" aria-checked={perm === k} className={perm === k ? 'on' : ''} data-perm-pick={k} title={tip} onClick={() => pickPerm(k)}>{l}</button>
            ))}
          </div>
          {permErr && <div className="aw-error" data-perm-err>{permErr}</div>}
        </section>
        <VizSettings ME={ME} />

        <section>
          <div className="aw-sec">Claude 연결</div>
          <div className="aw-muted">설치 확인 · 로그인 · 내 API 키</div>
          <div><button className="aw-btn" disabled={!desk} onClick={() => window.acoraDesktop.openClaudeSetup(theme)}>Claude 연결 설정 열기</button></div>
          {!desk && <div className="aw-muted">바탕화면 앱에서만 열 수 있어요 (트레이 메뉴에도 있음)</div>}
        </section>
        <section>
          <div className="aw-sec">데이터 폴더</div>
          <code className="aw-path" data-datadir>{info ? info.dataDir || '알 수 없음' : '확인 중…'}</code>
          <div className="aw-muted">대화·agent·보드·Automation이 여기에 저장돼요. 폴더를 바꾸려면 환경변수 ACORA_DATA_DIR</div>
        </section>
      </div>
    </div>
  );
}

// ---------------- 채팅 탭 ----------------
const PROMOTE_ERR = { ...ERR, CONV_BUSY: 'AI가 일하는 중이에요. 끝난 뒤 다시 눌러 주세요', ALREADY_PROJECT: '이미 agent의 대화예요' };
// 메시지 하나 = ChatMessage (글·마크다운·아티팩트·acora: 링크·끝난 단계). 진행 중 단계·도구 승인 카드는 ConvPane이 그림
// 시험 고리: localStorage 'acora.test' === '1' 일 때만 window 'acora:test-msg' {convId, msg} → 그 대화 끝에 붙임 (진짜 claude 없이 AI 글 넣기)
//   window 'acora:test-live' {convId, working?, steps?, partial?, approvals?} → 진행 중 한 줄·흘려보내는 부분 답·승인 메시지 흉내 (SSE CONV_UPDATED·CONV_DELTA 대신)
// 흘려보내기: SSE CONV_DELTA {convId, text} = 지금 쓰는 답 글(누적). 최종 글이 저장돼 다시 받으면(load) 부분 답은 사라짐
const testMode = () => { try { return localStorage.getItem('acora.test') === '1'; } catch { return false; } };

// bare (11-25 Bots 화면): 머리 줄 없이 · placeholder = 입력칸 안내
export function ConvPane({ convId, ME, agents, flash, onOpenProject, onOpenDash, onOpenWf, onOpenBoard, onPromoted, onAssigned, bare = false, placeholder = '무엇이든 맡기세요', via }) {
  const [promo, setPromo] = useState(null);
  const [asg, setAsg] = useState(false); // agent 할당 목록 열림 // 프로젝트로 만들기 이름 입력 (null = 닫힘)
  const [data, setData] = useState({ conv: null, messages: [], approvals: [], working: false, steps: [], queue: [], doing: '' });
  const [text, setText] = useState('');
  const [mode, setMode] = useState('text'); // 입력칸: 글 | 단계(계획 그리드)
  const [testMsgs, setTestMsgs] = useState([]);
  const [partial, setPartial] = useState(''); // 흘려보내는 중인 답 글
  const end = useRef();
  useEffect(() => {
    if (!testMode()) return undefined;
    const on = (e) => { const d = e.detail || {}; if (d.convId === convId && d.msg?.id) { setTestMsgs((l) => [...l, d.msg]); setPartial(''); } };
    const onLive = (e) => {
      const d = e.detail || {}; if (d.convId !== convId) return;
      if (typeof d.working === 'boolean' || Array.isArray(d.steps)) setData((x) => ({ ...x, ...(typeof d.working === 'boolean' ? { working: d.working } : {}), ...(Array.isArray(d.steps) ? { steps: d.steps } : {}) }));
      if (typeof d.doing === 'string' || Array.isArray(d.queue)) setData((x) => ({ ...x, ...(typeof d.doing === 'string' ? { doing: d.doing } : {}), ...(Array.isArray(d.queue) ? { queue: d.queue } : {}) }));
      if (typeof d.partial === 'string') setPartial(d.partial);
      if (d.working === false) setPartial('');
      if (Array.isArray(d.approvals)) setData((x) => ({ ...x, approvals: d.approvals })); // 승인 메시지 흉내 (진짜 claude 없이)
    };
    window.addEventListener('acora:test-msg', on); window.addEventListener('acora:test-live', onLive);
    return () => { window.removeEventListener('acora:test-msg', on); window.removeEventListener('acora:test-live', onLive); };
  }, [convId]);
  const seq = useRef(0); // 겹친 load 응답은 마지막 요청 것만 반영 (늦게 온 옛 응답이 working·부분 답을 되돌리지 않게)
  const load = useCallback(() => { const n = ++seq.current; return api('GET', `/api/convs/${convId}/messages?as=${encodeURIComponent(ME)}`).then((d) => { if (n !== seq.current) return; setData(d); setPartial(d.working ? d.partial || '' : ''); }).catch(() => {}); }, [convId, ME]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const onSse = (ev) => {
      const m = ev.detail || {};
      if (m.type === 'CONV_DELTA' && m.convId === convId && typeof m.text === 'string') setPartial(m.text);
      if (m.type === 'CONV_UPDATED' && m.convId === convId) {
        if (m.messageId || !m.working || m.plan) load(); // 한 번만 (plan: 계획 상태가 바뀜)
        else setData((d) => ({ ...d, working: m.working, steps: m.steps || [], queue: m.queue || [], doing: m.doing || '', turn: m.turn || '' }));
      }
      if (m.type === 'DOMAIN_MUTATED' && /^APPROVAL_/.test(m.mutation)) load();
    };
    window.addEventListener('mmp:sse', onSse);
    return () => window.removeEventListener('mmp:sse', onSse);
  }, [convId, load]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [data.messages.length, testMsgs.length, data.working, data.steps.length, data.queue.length, partial]);
  // 11-25 오른쪽 아티팩트 패널: 큰 아티팩트는 대화 안 카드 → 누르면 여기. 대화를 연 뒤 새로 온 큰 아티팩트는 저절로 열림 (claude.ai처럼)
  const [panel, setPanel] = useState(null); // {key, title, html}
  const seen = useRef(null); // 처음 불러온 글 id
  useEffect(() => {
    const all = [...data.messages, ...testMsgs];
    if (!data.conv) return;
    if (seen.current === null) { seen.current = new Set(all.map((m) => m.id)); return; }
    for (const m of all) {
      if (seen.current.has(m.id)) continue; seen.current.add(m.id);
      if (m.authorType === 'agent') splitArtifacts(m.text).forEach((p, i) => { if (p.art && artInPanel(p.art)) setPanel({ key: `${m.id}:${i}`, ...p.art }); });
    }
  }, [data.messages, testMsgs, data.conv]);

  const send = async (body) => { // 11-27: 입력칸(Composer)이 글 + 첨부 경로를 만들어 줌
    const t = String(body || '').trim(); if (!t) return;
    const typed = text; setText('');
    try { await api('POST', `/api/convs/${convId}/messages`, { as: ME, text: t, ...(via ? { via } : {}) }); setData((d) => ({ ...d, working: true })); load(); }
    catch (err) { flash(`보내지 못했어요 (${err.message})`); setText(typed); }
  };
  // H2 생성형 UI 양식 버튼 (src/genui/UiBlock acora-ui-action): 주인이 이 값으로 보낸 글로 대화에 남기고 agent에게 (AI는 누를 수 없음 — 사람 클릭만)
  const wrapRef = useRef(null);
  useEffect(() => {
    const el = wrapRef.current; if (!el) return undefined;
    const on = (e) => {
      const d = e.detail || {}; d.handled = true;
      const lines = Object.entries(d.context || {}).map(([k, v]) => `- ${k}: ${Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? '예' : '아니오') : String(v ?? '')}`);
      const t = ['[양식 보냄]', ...lines].join('\n').slice(0, 4000);
      api('POST', `/api/convs/${convId}/messages`, { as: ME, text: t, ...(via ? { via } : {}) }).then(() => { setData((x) => ({ ...x, working: true })); load(); }).catch((err) => flash(`보내지 못했어요 (${err.message})`));
    };
    el.addEventListener('acora-ui-action', on);
    return () => el.removeEventListener('acora-ui-action', on);
  }, [convId, ME, load, flash, via]);
  const stop = () => api('POST', `/api/convs/${convId}/stop`, { as: ME, ...(data.turn ? { turn: data.turn } : {}) }).then(() => flash('멈췄어요')).catch((e) => flash(`멈추지 못했어요 (${e.message})`));
  const sendPlan = async (plan, fromMsg) => { // fromMsg = 바로 써보기 카드 글 id (11-27)
    try { await api('POST', `/api/convs/${convId}/plan`, { as: ME, plan, ...(fromMsg ? { fromMsg } : {}) }); setMode('text'); load(); }
    catch (err) { flash(PLAN_ERR[err.message] || `보내지 못했어요 (${err.message})`); throw err; }
  };
  const stopPlan = () => api('POST', `/api/convs/${convId}/plan/stop`, { as: ME }).then(load).catch((e) => flash(`멈추지 못했어요 (${e.message})`));
  const planAct = (act, body = {}) => api('POST', `/api/convs/${convId}/plan/${act}`, { as: ME, ...body }).then(load).catch((e) => { flash(PLAN_ERR[e.message] || `보내지 못했어요 (${e.message})`); load(); throw e; });
  usePlanTestConv(convId, setData);

  const promote = async () => {
    try {
      const r = await api('POST', `/api/convs/${convId}/promote`, { as: ME, name: promo.trim() });
      setPromo(null); setAsg(false); onPromoted(r.agent, convId); load();
    } catch (err) { flash(PROMOTE_ERR[err.message] || `agent로 만들지 못했어요 (${err.message})`); }
  };
  const assign = async (a) => {
    setAsg(false);
    try { await api('POST', `/api/convs/${convId}/assign`, { as: ME, agentId: a.id }); onAssigned?.(a, convId); load(); }
    catch (err) { flash(PROMOTE_ERR[err.message] || `할당하지 못했어요 (${err.message})`); }
  };
  useEffect(() => {
    if (!asg) return undefined;
    const onDown = (e) => { if (!e.target.closest?.('.aw-asg-wrap')) setAsg(false); };
    const onKey = (e) => { if (e.key === 'Escape') setAsg(false); };
    document.addEventListener('mousedown', onDown); document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [asg]);
  const mine = agents.filter((a) => a.owner === ME);
  const proj = data.conv?.projectId && agents.find((a) => a.id === data.conv.projectId);
  const agentId = data.conv?.projectId || null;
  const onOpen = (kind, id, extra) => (kind === 'wf' ? onOpenWf(id) : kind === 'board' ? onOpenBoard(id) : kind === 'artifact' ? onOpenDash({ id, projectId: extra?.agentId || agentId }) : null);
  const pending = data.approvals.filter((a) => a.status === 'pending');
  // 진행 중: 한 줄만 바뀜 (LiveLine, 서버 doing). 끝난 단계 목록은 답 위 "단계 N개"(ChatMessage). 대기 중인 말은 맨 아래 흐리게
  const [shown, queued] = splitQueued([...data.messages, ...testMsgs], data.queue);

  return (
    <div className="aw-convwrap" ref={wrapRef}>
      <div className="aw-chat">
        {!bare && <div className="aw-head aw-chat-head">
          {proj ? <><button className="aw-crumb" title="agent 열기 · 이 agent의 지침·메모리로 답함" onClick={() => onOpenProject(proj.id)}>{proj.name}</button><span className="aw-sep">/</span><span className="aw-ellipsis">{data.conv?.title || '대화'}</span></>
            : <span className="aw-head-title aw-ellipsis">{data.conv?.title || '대화'}</span>}
          {!proj && data.conv && <span className="aw-asg-wrap">
            <button className="aw-link aw-promote aw-asg" data-assign title="이 대화를 내 agent에게 맡김 · 그 agent의 지침·메모리로 이어서 답함" aria-haspopup="menu" aria-expanded={asg} onClick={() => { setAsg(!asg); setPromo(null); }}>agent 할당</button>
            {asg && <div className="aw-dd aw-asg-menu" role="menu">
              {mine.map((a) => <button key={a.id} role="menuitem" data-assign-to={a.id} onClick={() => assign(a)}><IconAgent size={16} /><span className="aw-ellipsis">{a.name}</span></button>)}
              {mine.length > 0 && <div className="aw-asg-sep" />}
              {promo === null
                ? <button role="menuitem" data-promote title="이 대화로 새 agent를 만들어 맡김" onClick={() => setPromo('')}><IconPlus size={16} /><span>새로 만들기</span></button>
                : <span className="aw-promote-form">
                  <input data-promote-name autoFocus value={promo} maxLength={20} placeholder="agent 이름" title="비우면 대화 제목에서 지음" onChange={(e) => setPromo(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setPromo(null); } if (e.key === 'Enter' && !e.nativeEvent.isComposing) promote(); }} />
                  <button className="aw-btn pri" data-promote-ok onClick={promote}>만들기</button>
                </span>}
            </div>}
          </span>}
        </div>}
        <PlanBar conv={data.conv} convId={convId} ME={ME} onStop={stopPlan} queued={data.queue?.length || 0} messages={testMsgs.length ? [...data.messages, ...testMsgs] : data.messages}
          onImport={(plan) => { loadPlanDraft(`conv:${convId}`, plan); setMode('plan'); }} />
        <div className="aw-msgs-scroll">
          <div className="aw-msgs">
            {withAnswered(shown, data.approvals).map((x) => (x.q ? <QuestionCard key={x.q.id} a={x.q} as={ME} flash={flash} onDone={load} />
              : x.m.planStep || x.m.planJudge ? <PlanMsg key={x.m.id} msg={x.m} />
              : x.m.proposal ? <div key={x.m.id} className="aw-msg" data-msg={x.m.id}><ProposalCard msg={x.m} ME={ME} onDone={load} /></div>
              : x.m.wfStart ? <div key={x.m.id} className="aw-msg" data-msg={x.m.id}><WfStart msg={x.m} conv={data.conv} onStart={sendPlan} onEdit={(plan) => { loadPlanDraft(`conv:${convId}`, plan); setMode('plan'); }} /></div>
              : <ChatMessage key={x.m.id} msg={x.m} agentId={agentId} as={ME} onOpen={onOpen} onSaved={() => flash('아티팩트로 저장했어요')} onPanel={setPanel} panelKey={panel?.key} />))}
            {pending.map((a) => (a.questions?.length ? <QuestionCard key={a.id} a={a} as={ME} flash={flash} onDone={load} /> : <ApprovalCard key={a.id} a={a} as={ME} flash={flash} onDone={load} />))}
            {data.working && <LiveLine data={data} />}
            {data.working && partial && <ChatMessage live msg={{ id: 'partial', authorType: 'agent', text: partial }} agentId={agentId} as={ME} onOpen={onOpen} />}
            <PlanPauseCard conv={data.conv} onContinue={() => planAct('continue')} onRetry={(note) => planAct('retry', { note })} />
            {queued.map((m) => <QueuedMsg key={m.id} msg={m} convId={convId} ME={ME} flash={flash} onDone={load} />)}
            <div ref={end} />
          </div>
        </div>
        <div className="aw-composer-wrap">
          <Composer convId={convId} conv={data.conv} agent={(agents || []).find((a) => a.id === data.conv?.projectId) || null} ME={ME} mode={mode} setMode={setMode} text={text} setText={setText}
            onSend={send} onStop={stop} working={data.working} placeholder={placeholder} inputId={`msg-${convId}`} flash={flash} onChanged={load}
            planEditor={<PlanEditor dkey={`conv:${convId}`} onSend={sendPlan} />} />
        </div>
      </div>
      {panel && <div className="aw-artpanel"><ArtifactBlock key={panel.key} fill title={panel.title} html={panel.html} agentId={agentId} as={ME} onOpen={onOpen} onSaved={() => flash('아티팩트로 저장했어요')} onClose={() => setPanel(null)} /></div>}
    </div>
  );
}
