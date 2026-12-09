import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useExit, useExitList, useRise } from '../motion.js';
import './agent.css';
import { modKey } from './keys.js';
import { api } from './awUtil.js';
import { applyTheme } from '../themePrefs.js';
import SettingsWindow, { MODE_OPTS } from './Settings.jsx'; // 설정 = 앱 위에 뜨는 창 (v3 S1)
import ProjectPage from './ProjectPage.jsx';
import DashboardTab from './DashboardTab.jsx';
import AutomationTab from './AutomationTab.jsx';
import ChatMessage, { splitArtifacts, artInPanel } from './ChatMessage.jsx';
import ArtWindow from './ArtWindow.jsx'; // 대화 옆 아티팩트 창 (12-02 R5·R6)
import { termLabel } from '../../shared/terms.mjs';
import { PlanEditor, PlanBar, PlanMsg, PlanPauseCard, usePlanTestConv, loadPlanDraft, pastePlanDraft, PLAN_ERR } from './Plan.jsx';
import Composer, { uploadPart } from './Composer.jsx';
import { StartScreen } from './StartComposer.jsx';
import WorkflowsPage from '../apps/WorkflowsPage.jsx';
import AgentAv from './AgentAv.jsx'; // agent 얼굴 (Workflows 고르기와 같이 씀)
import PluginsPage from '../apps/PluginsPage.jsx';
import AutomationsPage from '../apps/AutomationsPage.jsx';
import { ItemMenuHost, ItemMore, menuProps, convItem, agentItem } from './ItemMenu.jsx'; // 항목 메뉴(⋮·우클릭)·삭제 확인 창 하나 (12-01 G3)
import './convForget.js'; // 지운 대화의 이 PC 저장 정리 (SSE CONV_DELETED, 12-02 B3a)
import WfStart from './WfStart.jsx';
import ProposalCard from './ProposalCard.jsx';
import ApprovalCard from './ApprovalCard.jsx';
import QuestionCard, { withAnswered, isQuestion } from './QuestionCard.jsx';
import { LiveLine, QueuedMsg, splitQueued, BgTasks, turnOn } from './PanelChat.jsx';
import ChatSidePanel, { useSidePanelOpen, useConvAgents } from './ChatSidePanel.jsx'; // 채팅 옆 패널 (12-01 E)
import { IconPanelR } from './icons.jsx';
import { useStickToBottom } from './useStickToBottom.js';
import JumpBottom from './JumpBottom.jsx';
import { LimitLine } from './LimitLine.jsx'; // 한도 기다림 줄 (v5 S3)
import { IconPlus, IconX, IconChat, IconAgent, IconChevron, IconShield, IconPlug, IconCompass, IconClock } from './icons.jsx';
import { convState, autoState, seenOf, loadSeen, useSeen, markConvSeen, winFocused, convVisible, visibleConvs, notifyChanges, openConv, StatusMark } from '../status.jsx';
import ResizeEdge from './ResizeEdge.jsx';
import { t } from '../../shared/i18n/index.mjs';

/**
 * AgentWorkspace — Agent 모드 화면 전체 (자체 왼쪽 패널 + 탭 + agent 페이지·채팅·아티팩트). 계약: docs/v4_PLAN.md "A Agent 작업공간"
 * 보드·옛 연결도 Automation 탭·Pinned·Automation 알림 종은 2026-11-28 제거 (archive/). 옛 탭(canvas·wf)은 복원 때 버려짐
 * 데이터는 스스로 받고, 서버 알림은 window의 'mmp:sse' 이벤트로 받음.
 * 다른 화면에서 열기: window 이벤트 'mmp:open-conv' {id, planId?}, 'mmp:open-project' {id}, 'mmp:open-dash' {id, projectId} (채팅 속 acora: 링크용)
 */
const ERR = { AGENT_NAME_TAKEN: t('agentWorkspace.err.nameTaken'), INVALID_AGENT_NAME: t('agentWorkspace.err.invalidName') };

// 상태 4종 (P6): src/status.jsx 한 곳
const TABS_KEY = 'acora.tabs.v2'; // { [ME]: { tabs, active } } 열린 탭 복원. 탭 띠에는 지금 보는 프로젝트(또는 프로젝트 밖)의 탭만 보임
const KIND = { conv: t('agentWorkspace.kind.chat'), project: 'agent', dash: t('agentWorkspace.kind.artifact'), auto: 'Automation', page: t('agentWorkspace.kind.screen'), blank: t('agentWorkspace.kind.newTab') }; // blank = 탭 줄 끝 + 로 연 새 탭 (11-29) = 시작 화면 (S1)
// 11-27: Workflows·Plugins는 탭 안의 화면(page). 왼쪽 줄을 누르면 지금 탭에서 열림, Ctrl+클릭 = 새 탭 (12-01 App 관리 = archive/app-manage/)
const PAGES = { workflows: 'Community', plugins: 'Plugins', automations: 'Automation' };
// 새 agent 기본 이름 (서버 규칙: 2~20자, 공백·기호 없음, 'AI'로 시작 금지)
const agentName = (n) => (n === 1 ? t('agentWorkspace.agentName.first') : t('agentWorkspace.agentName.numbered', { n }));
// 새 탭으로 열기 의도: 직전 클릭이 Ctrl(Cmd)+클릭·가운데 클릭이었는지 (화면 안 링크·목록 어디서든 같은 규칙. 비동기 열기도 0.8초 안이면 인정)
// 11-27 사용자 정정: 어디서 누르든 기본 = 지금 탭에서 이동. Ctrl(Cmd)+클릭·가운데 클릭만 새 탭 (11-24의 '화면 안 링크는 새 탭' 규칙 폐기)
const lastClick = { t: 0, nw: false, side: false };
const noteClick = (e) => { lastClick.t = Date.now(); lastClick.nw = modKey(e) || e.button === 1; lastClick.side = !!e.target?.closest?.('.aw-side'); };
const wantNew = () => Date.now() - lastClick.t < 800 && lastClick.nw;
const readTabs = (ME) => {
  let s = null; try { s = JSON.parse(localStorage.getItem(TABS_KEY))?.[ME] || null; } catch {}
  if (!s || typeof s !== 'object') return null;
  const tabs = Array.isArray(s.tabs) ? s.tabs.filter((t) => t && KIND[t.kind] && typeof t.id === 'string') : []; // 깨진 항목은 버림
  return { tabs, active: typeof s.active === 'string' ? s.active : '' };
};

export default function AgentWorkspace({ ME = '@나', navRef, onNav }) {
  const [convs, setConvs] = useState([]);
  const [autoConvs, setAutoConvs] = useState([]); // Automation 전용 대화 (surface automation, 목록에는 없음 · 상태판에만, 12-01 C)
  const [agents, setAgents] = useState([]); // 내 프로젝트(= 내 agent)
  const [projects, setProjects] = useState({ mine: [], shared: [] });
  const [autosRaw, setAutos] = useState(null); // 내 Automation 전부 (상태판). null = 아직 못 읽음
  const autos = autosRaw || [];
  const convsLoaded = useRef(false);
  const seen = useSeen(); // 대화별 마지막으로 본 시각 (src/status.jsx)
  const saved = useRef(readTabs(ME));
  // 탭 = [{kind:'conv'|'project'|'dash'|'auto'|'page', id, g?:projectId, title?, h?:[앞서 본 화면들], i?:h 안의 지금 위치}]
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
  const recentBox = useRef(null);
  const recent = useExitList(convs.slice(0, 30), (c) => c.id, recentBox); // 지운 대화 줄 = 흐려진 뒤 빠짐 (src/motion.js)
  const [ddShown, ddLeaving, ddBox] = useExit(dd);
  const [settings, setSettings] = useState(false); // 설정 창 (앱 위에 뜸, 탭 아님) · 글자 = 처음 볼 범주 ('acora:open-settings' {cat})
  const [wfUp, setWfUp] = useState(null); // 채팅 [올리기 창 열기] 카드 → Workflows 화면의 올리기 창 {planId, n} ('acora:wf-upload', v9 G2)
  const settingsRef = useRef(false); settingsRef.current = settings;
  const closeSettings = useCallback(() => setSettings(false), []);
  const [tree, setTree] = useState({}); // 프로젝트 줄 펼침 (그 프로젝트 대화 보기)
  const [toast, setToast] = useState('');
  const [perm, setPerm] = useState('claude'); // AI 권한 모드 'claude'(엔진 기본 설정 따름, 기본. 값 이름은 저장 형식이라 그대로)|'manual'|'auto' (GET /api/settings/permission, SSE SETTINGS_UPDATED)
  useEffect(() => {
    // 가운데 클릭 = Ctrl+클릭으로 바꿔 다시 누름 (탭 자체는 따로: 닫기)
    const aux = (e) => { if (e.button !== 1) return; const el = e.target.closest?.('.aw-side .aw-row, .aw-main a, .aw-main [role="link"], .aw-main button'); if (!el || e.target.closest('.aw-tab')) return; e.preventDefault(); el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true })); };
    window.addEventListener('mousedown', noteClick, true); window.addEventListener('click', noteClick, true); window.addEventListener('auxclick', aux, true);
    return () => { window.removeEventListener('mousedown', noteClick, true); window.removeEventListener('click', noteClick, true); window.removeEventListener('auxclick', aux, true); };
  }, []);
  useEffect(() => { applyTheme(); }, []); // 바탕화면 앱 창 버튼 색을 지금 테마로
  // 떠 있는 메뉴(새로 만들기): 바깥 클릭·Esc로 닫음
  useEffect(() => {
    if (!dd) return undefined;
    const shut = () => setDd(false);
    const onDown = (e) => { if (!e.target.closest?.('.aw-newwrap')) shut(); };
    const onKey = (e) => { if (e.key === 'Escape') shut(); };
    document.addEventListener('mousedown', onDown); document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [dd]);
  const toastTimer = useRef();
  const [toastShown, toastLeaving, toastBox] = useExit(toast); // 사라질 때 움직임 뒤 지움 (src/motion.js)
  const flash = useCallback((t) => { setToast(t); clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(''), 2600); }, []);

  // 실패하면 null (복원 때 실패를 '없어짐'으로 오해하지 않게)
  // 시험 고리 (acora.test): window 'acora:test-convs' {patch: {convId: {working?, pending?, run?, last?}}} → 대화 목록 상태 재료를 덮어씀 (진짜 claude 없이 상태 4종)
  const convPatch = useRef({});
  const withPatch = (list) => (list || []).map((c) => (convPatch.current[c.id] ? { ...c, ...convPatch.current[c.id] } : c));
  const rawConvs = useRef([]);
  const convSeq = useRef(0); // 겹친 응답은 마지막 요청 것만 (늦게 온 옛 목록이 상태를 되돌리지 않게)
  const rawAutoConvs = useRef([]);
  const loadConvs = useCallback(() => { const n = ++convSeq.current; return Promise.all([api('GET', `/api/convs?as=${encodeURIComponent(ME)}`), api('GET', `/api/convs?as=${encodeURIComponent(ME)}&surface=automation`).catch(() => ({}))]).then(([d, au]) => { if (n !== convSeq.current) return d.convs; rawConvs.current = d.convs; rawAutoConvs.current = au.convs || []; convsLoaded.current = true; setConvs(withPatch(d.convs)); setAutoConvs(withPatch(rawAutoConvs.current)); return d.convs; }).catch(() => null); }, [ME]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!testMode()) return undefined;
    const f = (e) => { convPatch.current = { ...convPatch.current, ...(e.detail?.patch || {}) }; setConvs(withPatch(rawConvs.current)); setAutoConvs(withPatch(rawAutoConvs.current)); };
    window.addEventListener('acora:test-convs', f);
    return () => window.removeEventListener('acora:test-convs', f);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const loadAutos = useCallback(() => api('GET', `/api/automations?as=${encodeURIComponent(ME)}`).then((d) => setAutos(d.automations || [])).catch(() => setAutos([])), [ME]);
  const loadAgents = useCallback(() => api('GET', `/api/org?as=${encodeURIComponent(ME)}`).then((d) => setAgents((d.agents || []).filter((a) => a.owner === ME))).catch(() => {}), [ME]);
  const loadProjects = useCallback(() => api('GET', `/api/projects?as=${encodeURIComponent(ME)}`).then((d) => { const p = { mine: d.mine || [], shared: d.shared || [] }; setProjects(p); return p; }).catch(() => null), [ME]);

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
      if (nw || !curT) setTabs([...ts, { kind, id, ...extra }]); // 11-27: 다른 agent 것도 지금 탭에서 (탭이 그 agent 묶음으로 옮겨 감)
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
  }, [convs]); // eslint-disable-line react-hooks/exhaustive-deps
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
    Promise.all([loadConvs(), loadProjects()]).then(([cv, pj]) => {
      // 복원한 탭 중 없어진 것은 버림 (dash·project·auto는 열 때 없으면 닫힘). 불러오는 사이 새로 연 탭은 그대로 둠
      const restored = new Set((saved.current?.tabs || []).map(key));
      const ok = (t) => !restored.has(key(t)) || (t.kind === 'conv' ? !cv || cv.some((c) => c.id === t.id)
        : t.kind === 'project' ? !pj || [...pj.mine, ...pj.shared].some((p) => p.id === t.id) : t.kind === 'dash' || t.kind === 'auto' || t.kind === 'blank' || (t.kind === 'page' && !!PAGES[t.id]));
      setTabs((ts) => {
        const rest = ts.filter(ok);
        setActive((a) => (rest.some((t) => key(t) === a) ? a : rest.length ? key(rest[0]) : ''));
        return rest;
      });
    });
    loadAgents(); loadAutos();
    api('GET', '/api/settings/permission').then((d) => setPerm(PERM_OF(d.mode))).catch(() => {});
  }, [loadConvs, loadProjects, loadAgents, loadAutos]);
  useEffect(() => {
    let all = {}; try { const x = JSON.parse(localStorage.getItem(TABS_KEY)); if (x && typeof x === 'object' && !Array.isArray(x)) all = x; } catch {} // 깨진 값이면 새로 씀
    try { localStorage.setItem(TABS_KEY, JSON.stringify({ ...all, [ME]: { tabs: tabs.map(({ h, i, ...t }) => t), active } })); } catch {}
  }, [ME, tabs, active]);

  useEffect(() => {
    const onSse = (ev) => {
      const m = ev.detail || {};
      if (m.type === 'DOMAIN_MUTATED') {
        if (m.mutation === 'CONVS_UPDATED') loadConvs();
        if (m.mutation === 'AGENTS_UPDATED') { loadAgents(); loadProjects(); }
        if (m.mutation === 'APPROVAL_CREATED' || m.mutation === 'APPROVAL_RESOLVED') loadConvs();
        if (m.mutation === 'AUTOMATIONS_UPDATED') loadAutos();
      }
      if (m.type === 'CONV_UPDATED') loadConvs();
      if (m.type === 'CONV_DELETED') { const t = tabsRef.current.find((x) => x.kind === 'conv' && x.id === m.convId); if (t) close(t); loadConvs(); } // 지운 대화 탭 닫기 (어느 입구에서 지웠든: 대화 메뉴·Automation·agent 지우기)
      if (m.type === 'AUTOMATIONS_UPDATED') loadAutos();
      if (m.type === 'SSE_OPEN') { loadConvs(); loadAutos(); }
      if (m.type === 'DASHBOARD_UPDATED') loadProjects();
      if (m.type === 'SETTINGS_UPDATED' && m.permissionMode) setPerm(PERM_OF(m.permissionMode));
    };
    window.addEventListener('mmp:sse', onSse);
    return () => window.removeEventListener('mmp:sse', onSse);
  }, [loadConvs, loadAgents, loadAutos, loadProjects]);

  const newConv = async (projectId, nw) => {
    const d = await api('POST', '/api/convs', { as: ME, projectId });
    await loadConvs();
    open('conv', d.conv.id, projectId ? { g: projectId } : undefined, nw); // 새로 만들기도 지금 탭 (Ctrl+클릭 = 새 탭, 11-27)
    return d.conv;
  };
  // 바로 써보기 (11-27 G · v7 W9, Workflows 화면 → 'acora:wf-try' {agentId|null, convId|null, id, trust?}): 새 대화면 만들고, 그 대화에 agent가 먼저 말 거는 글(단계 그림 + 빈칸 양식)
  //   agentId null = 독립 대화 (newConv(null)) · trust = 방금 [신뢰하고 써보기]를 누름 (서버 wf-start가 신뢰를 봄, 써 본 횟수도 서버가 셈)
  useEffect(() => {
    const on = async (e) => {
      const { agentId = null, convId = null, id, trust } = e.detail || {}; if (!id) return;
      try {
        const cid = convId || (await newConv(agentId, false)).id;
        if (convId) open('conv', convId, agentId ? { g: agentId } : undefined, false); // Workflows 화면이 있던 탭에서 (뒤로 = Workflows)
        await api('POST', `/api/convs/${cid}/wf-start`, { as: ME, id, ...(trust ? { trust: true } : {}) });
      } catch (err) { flash(t('agentWorkspace.startFail', { message: err.message })); }
    };
    window.addEventListener('acora:wf-try', on);
    return () => window.removeEventListener('acora:wf-try', on);
  });
  // 다른 화면에서 여는 창 (v9): 설정 범주 (올리기 창 계정 칩 → 계정) · 올리기 창 (채팅 카드 → 그 workflow가 골라진 창)
  useEffect(() => {
    const st = (e) => setSettings(e.detail?.cat || true);
    const up = (e) => { setWfUp({ planId: String(e.detail?.planId || ''), n: Date.now() }); open('page', 'workflows'); };
    window.addEventListener('acora:open-settings', st); window.addEventListener('acora:wf-upload', up);
    return () => { window.removeEventListener('acora:open-settings', st); window.removeEventListener('acora:wf-upload', up); };
  });
  // 시작 입력칸(새 탭·첫 화면·agent 페이지, S1)에서 보냄: 고른 값(picks)과 함께 대화를 만들고 → 채팅 탭 → 첫 글(또는 workflow)
  //   projectId null = 기본 비서. 대화는 이미 생겼으니 첫 글이 실패해도 탭은 엶. 대화 전에 붙인 파일(조각의 file)은 여기서 그 대화에 올림
  const startConv = async (projectId, { text = '', parts = [], plan = null, picks = {} }) => {
    if (text.length > 8000) throw new Error(t('agentWorkspace.sendLimit'));
    const d = await api('POST', '/api/convs', { as: ME, projectId, ...picks }), id = d.conv.id;
    open('conv', id, projectId ? { g: projectId } : undefined);
    try {
      if (plan) await api('POST', `/api/convs/${id}/plan`, { as: ME, plan });
      else {
        const ps = []; for (const p of parts) ps.push(p.file ? await uploadPart(id, ME, p.file) : p);
        await api('POST', `/api/convs/${id}/messages`, { as: ME, text, ...(ps.length ? { parts: ps } : {}) });
      }
    } catch (e) { flash(t('agentWorkspace.firstMessageFail', { v: e.reason || PLAN_ERR[e.message] || e.message })); }
    await loadConvs();
    return d.conv;
  };
  const making = useRef({}); // 만드는 중 표시: 두 번 눌러도 하나만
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
        await Promise.all([loadAgents(), loadProjects()]);
        open('project', d.agent.id);
        return d.agent;
      } catch (e) { if (e.message !== 'AGENT_NAME_TAKEN') { flash(t('agentWorkspace.agentCreateFail', { v: ERR[e.message] || e.message })); return null; } }
    }
    flash(t('agentWorkspace.agentCreateNoName'));
    return null;
  };
  const openProject = useCallback((agentId) => open('project', agentId), [open]);
  // nw = true: 새 탭 (항목 메뉴 '새 창에서 열기' = Ctrl+클릭과 같은 길)
  const openDash = useCallback((b, nw) => open('dash', b.id, { g: b.projectId, title: b.title }, nw), [open]);
  const openAuto = useCallback((a, nw) => open('auto', a.id, { g: a.agentId, title: a.title }, nw), [open]); // Automation 화면 (A3)
  // 항목을 지운 뒤 (ItemMenu): 그 항목의 탭을 닫음. 목록은 각 화면이 서버 알림(SSE)·다시 읽기로
  //   agent = 그 agent 묶음의 탭 전부 (대화 탭은 CONV_DELETED로도 닫힘)
  const TAB_OF = { artifact: 'dash', auto: 'auto', conv: 'conv', agent: 'project' };
  const showMenu = useRef(null);
  const onRemoved = (it) => {
    const gone = tabsRef.current.filter((x) => (x.kind === TAB_OF[it.kind] && x.id === it.id) || (it.kind === 'agent' && grp(x) === it.id));
    for (const t of gone) close(t);
  };
  const grp = (t) => (t.kind === 'project' ? t.id : t.kind === 'conv' ? convs.find((c) => c.id === t.id)?.projectId || t.g : t.kind === 'dash' || t.kind === 'auto' || t.kind === 'blank' ? t.g : null) || null;
  grpRef.current = grp;
  // ---------- 상태판 (P6): 대화 id → 상태 4종. 대화 목록·Automation·배지·알림이 모두 이것 하나를 씀 ----------
  // 대화 진행 불빛(StatusMark)을 그리는 목록 = 왼쪽 메뉴 '최근 대화' 하나 (G1 12-01). agent 줄·agent 아래 대화 줄·agent 화면 대화 목록은 안 그림 (같은 대화가 여러 곳에서 깜빡이지 않게)
  // 지금 보고 있는 대화(지금 탭 · 창 초점 · 화면에 보임)는 본 것으로 계산 → 새 답이 와도 초록이 깜빡이지 않음 (본 시각 저장은 seeVisible)
  const curTab = tabs.find((t) => key(t) === active);
  const viewing = curTab?.kind === 'conv' && !settings && winFocused() && convVisible(curTab.id) ? curTab.id : null;
  const stConvs = React.useMemo(() => [...convs, ...autoConvs], [convs, autoConvs]); // 상태판 재료 = 대화 목록 + Automation 전용 대화
  const board = React.useMemo(() => {
    const m = new Map(), byConv = new Map(stConvs.map((c) => [c.id, c]));
    const seenAt = (id) => (id === viewing ? '￿' : seenOf(seen, id));
    for (const c of stConvs) m.set(c.id, convState(c, seenAt(c.id)));
    for (const a of autos) if (a.convId) m.set(a.convId, autoState(a, byConv.get(a.convId), seenAt(a.convId)));
    return m;
  }, [stConvs, autosRaw, seen, viewing]); // eslint-disable-line react-hooks/exhaustive-deps
  // stOf(convId) = 상태판 값 · stOf(convId, automation) = 그 Automation 한 줄의 상태 (같은 autoState)
  const stOf = useCallback((convId, auto) => (auto ? autoState(auto, stConvs.find((c) => c.id === convId), seenOf(seen, convId)) : board.get(convId) || { s: '' }), [board, stConvs, seen]);
  const waiting = stConvs.filter((c) => board.get(c.id)?.s === 'needs').map((c) => c.id); // 배지 수 = 나를 기다리는 대화 (Automation 대화 포함)
  // 지금 보이는 대화는 본 것으로 (창에 초점이 있을 때만). 탭 바꿈·새 글·창 초점이 돌아옴 때마다
  const seeVisible = useCallback(() => { if (!winFocused()) return; const vis = visibleConvs(), s = loadSeen(); for (const c of stConvs) if (vis.has(c.id) && [c.last?.at, c.run?.endedAt].filter(Boolean).sort().pop() > seenOf(s, c.id)) markConvSeen(c.id); }, [stConvs]);
  useEffect(() => { const t = setTimeout(seeVisible, 0); return () => clearTimeout(t); }, [seeVisible, active, settings]);
  useEffect(() => {
    window.addEventListener('focus', seeVisible); document.addEventListener('visibilitychange', seeVisible);
    return () => { window.removeEventListener('focus', seeVisible); document.removeEventListener('visibilitychange', seeVisible); };
  }, [seeVisible]);
  // OS 알림 2단계: 새로 '나를 기다림'·'실패'가 된 것만 (끝남 = 초록 점만). 첫 상태판은 기준만 잡음
  const prevBoard = useRef(null);
  const titleOf = (id) => convs.find((c) => c.id === id)?.title || autos.find((a) => a.convId === id)?.title || 'Acora';
  useEffect(() => { if (!convsLoaded.current || !autosRaw) return; notifyChanges(prevBoard.current, board, titleOf); prevBoard.current = board; }, [board]); // eslint-disable-line react-hooks/exhaustive-deps
  // 배지 누름 = 기다리는 첫 대화 (지금 그 대화면 다음 것)
  const jumpWaiting = () => { if (!waiting.length) return; const i = waiting.indexOf(cur?.kind === 'conv' ? cur.id : cur?.kind === 'auto' ? autos.find((a) => a.id === cur.id)?.convId : ''); openConv(waiting[(i + 1) % waiting.length]); };
  // 배지는 App 맨 위 줄에 하나 (12-01): 수와 누름을 navRef로 알림
  if (navRef) Object.assign(navRef.current, { waiting: waiting.length, jump: jumpWaiting });
  useEffect(() => { onNav?.(); }, [waiting.length]); // eslint-disable-line react-hooks/exhaustive-deps
  // 명령 팔레트 등 다른 화면에서 열기
  useEffect(() => {
    const oc = (e) => { const id = e.detail?.id, a = id && autos.find((x) => x.convId === id); if (a) openAuto(a); else if (id) open('conv', id); }; // Automation 전용 대화 = 그 Automation 화면 (알림·배지)
    const op = (e) => e.detail?.id && openProject(e.detail.id);
    const od = (e) => e.detail?.id && openDash({ id: e.detail.id, projectId: e.detail.projectId, title: e.detail.title });
    const evs = [['mmp:open-conv', oc], ['mmp:open-project', op], ['mmp:open-dash', od]];
    for (const [k, f] of evs) window.addEventListener(k, f);
    return () => { for (const [k, f] of evs) window.removeEventListener(k, f); };
  }, [open, openProject, openDash, openAuto, autosRaw]); // eslint-disable-line react-hooks/exhaustive-deps


  const projName = (id) => [...projects.mine, ...projects.shared, ...agents].find((p) => p.id === id)?.name || 'agent';
  const mineIds = new Set([...agents.map((a) => a.id), ...projects.mine.map((p) => p.id)]);
  const tabLabel = (t_) => {
    if (t_.kind === 'project') return projName(t_.id);
    if (t_.kind === 'dash') return t_.title || t('agentWorkspace.kind.artifact');
    if (t_.kind === 'auto') return t_.title || 'Automation';
    if (t_.kind === 'page') return PAGES[t_.id] || t('agentWorkspace.kind.screen');
    if (t_.kind === 'blank') return t('agentWorkspace.kind.newTab');
    return convs.find((c) => c.id === t_.id)?.title || t('agentWorkspace.chatFallbackTitle');
  };
  const cur = tabs.find((t) => key(t) === active);
  // 탭 끌어서 순서 바꾸기
  const DT = 'application/x-acora-tab';
  const dropOn = (e, target) => {
    const k = e.dataTransfer.getData(DT); if (!k || k === key(target)) return;
    e.preventDefault();
    setTabs((ts) => { const moved = ts.find((x) => key(x) === k); const rest = ts.filter((x) => key(x) !== k); const i = rest.findIndex((x) => key(x) === key(target)); rest.splice(i, 0, moved); return rest; });
  };
  const tabEl = (t_) => (
    <div key={key(t_)} className={`aw-tab ${active === key(t_) ? 'on' : ''}`} data-tab={key(t_)} title={t_.kind === 'blank' ? t('agentWorkspace.kind.newTab') : `${KIND[t_.kind]} · ${tabLabel(t_)}`} onClick={() => { setActive(key(t_)); setSettings(false); }} onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); close(t_); } }}
      draggable onDragStart={(e) => e.dataTransfer.setData(DT, key(t_))} onDragOver={(e) => e.dataTransfer.types.includes(DT) && e.preventDefault()} onDrop={(e) => dropOn(e, t_)}>
      <span className="aw-ellipsis">{tabLabel(t_)}</span>
      {t_.kind !== 'blank' && <span className="k">{KIND[t_.kind]}</span>}
      <span className="x" title={t('agentWorkspace.tab.close')} onClick={(e) => { e.stopPropagation(); close(t_); }}><IconX size={12} /></span>
    </div>
  );
  const curG = cur ? grp(cur) : null;
  const segs = tabs.filter((t) => grp(t) === curG).map((t) => tabEl(t)); // 프로젝트를 고르면 그 프로젝트 탭만
  // 탭 줄 끝 + = 빈 새 탭 (Chrome 방식). 지금 묶음(프로젝트)에 붙여 탭 줄이 바뀌지 않게
  const newTab = () => { const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6); setTabs([...tabsRef.current, { kind: 'blank', id, ...(curG ? { g: curG } : {}) }]); setActive(`blank:${id}`); setSettings(false); };
  const cap = (label) => <div className="aw-cap"><span>{label}</span></div>;
  const startScreen = (dkey) => <StartScreen ME={ME} dkey={dkey} flash={flash} onStart={startConv} onNewAgent={newAgent} onWorkflows={() => open('page', 'workflows')} />; // 새 탭 · 첫 화면 (S1)

  // 펼침: 직접 누른 값이 있으면 그대로, 없으면 지금 보는 대화가 그 프로젝트 것일 때 펼침
  // '최근 대화'에서 연 대화(탭 side 'recent')는 agent 트리에 반응 없음: 펼치지도 강조하지도 않음 → 같은 대화가 두 번 보이지 않게 (G1 12-01)
  const fromRecent = cur?.kind === 'conv' && cur.side === 'recent';
  const activeConvProj = cur?.kind === 'conv' && !fromRecent ? convs.find((c) => c.id === cur.id)?.projectId || cur.g : null;
  const openT = (id) => (id in tree ? !!tree[id] : activeConvProj === id);
  const toggleTree = (id) => setTree((t) => ({ ...t, [id]: !openT(id) }));

  return (
    <ItemMenuHost flash={flash} onRemoved={onRemoved} showRef={showMenu}>
    <div className="aw" data-slot="AgentWorkspace">
      <div className="aw-body">
        <aside className="aw-side" data-side-menu>
          <ResizeEdge name="side" cssVar="--side-w" min={252} edge="right" grow=".aw-main" host=".app-agent" label={t('agentWorkspace.sideWidth')} />
          {/* 맨 위 줄 자리 (App.jsx가 그 위에 그림) */}<div className="app-head-sp" />
          <div className="aw-newwrap">
            <button className={`aw-newbtn ${dd ? 'on' : ''}`} data-new-btn title={t('agentWorkspace.new.title')} aria-haspopup="menu" aria-expanded={dd} onClick={() => setDd(!dd)}><IconPlus size={16} /><span>New</span></button>
            {ddShown && (
              <div ref={ddBox} className="aw-dd aw-new-menu" role="menu" data-leaving={ddLeaving || undefined}>
                <button role="menuitem" data-new="conv" title={t('agentWorkspace.new.chatTip')} onClick={() => { setDd(false); newConv(null); }}><IconChat size={16} /><span>{t('agentWorkspace.chatFallbackTitle')}</span></button>
                <button role="menuitem" data-new="agent" title={t('agentWorkspace.new.agentTip')} onClick={newAgent}><IconAgent size={16} /><span>agent</span></button>
              </div>
            )}
          </div>
          <div className="aw-quick">
            <div className={`aw-row ${active === 'page:workflows' ? 'on' : ''}`} role="button" tabIndex={0} data-side-workflows title={t('agentWorkspace.side.workflowsTip')} onClick={() => open('page', 'workflows')} onKeyDown={(e) => { if (e.key === 'Enter') open('page', 'workflows'); }}><IconCompass size={16} /><span className="aw-ellipsis">Community</span></div>
            <div className={`aw-row ${active === 'page:automations' ? 'on' : ''}`} role="button" tabIndex={0} data-side-automations title={t('agentWorkspace.side.automationsTip')} onClick={() => open('page', 'automations')} onKeyDown={(e) => { if (e.key === 'Enter') open('page', 'automations'); }}><IconClock size={16} /><span className="aw-ellipsis">Automation</span></div>
            <div className={`aw-row ${active === 'page:plugins' ? 'on' : ''}`} role="button" tabIndex={0} data-side-plugins title={t('agentWorkspace.side.pluginsTip')} onClick={() => open('page', 'plugins')} onKeyDown={(e) => { if (e.key === 'Enter') open('page', 'plugins'); }}><IconPlug size={16} /><span className="aw-ellipsis">Plugins</span></div>
          </div>
          <nav className="aw-nav">
            <section>
              {cap('agent')}
              {agents.map((a) => {
                const sub = convs.filter((c) => c.projectId === a.id).slice(0, 6);
                return (
                  <React.Fragment key={a.id}>
                    <div className={`aw-row aw-proj ${active === `project:${a.id}` ? 'on' : ''}`} data-project={a.id} onClick={() => openProject(a.id)} title={t('agentWorkspace.side.openAgent')} {...menuProps(showMenu, agentItem(a, ME, (x) => open('project', x.id, undefined, true)))}>
                      <button className={`ib aw-chev ${openT(a.id) ? 'open' : ''}`} title={openT(a.id) ? t('common.collapse') : t('agentWorkspace.side.showChats')} aria-expanded={openT(a.id)} aria-disabled={!sub.length || undefined}
                        onClick={(e) => { if (!sub.length) return; e.stopPropagation(); toggleTree(a.id); }}><IconChevron size={14} /></button>
                      <AgentAv a={a} />
                      <span className="aw-ellipsis">{a.name}</span>
                    </div>
                    {openT(a.id) && sub.map((c) => (
                      <div key={c.id} className={`aw-row aw-sub ${active === `conv:${c.id}` && !fromRecent ? 'on' : ''}`} data-conv-sub={c.id} onClick={() => open('conv', c.id, { g: a.id, side: 'tree' })} {...menuProps(showMenu, convItem(c, ME, agents))}>
                        <span className="aw-ellipsis">{c.title}</span>
                      </div>
                    ))}
                  </React.Fragment>
                );
              })}
              {projects.shared.map((p) => (
                <div key={p.id} className={`aw-row aw-proj aw-shared ${active === `project:${p.id}` ? 'on' : ''}`} data-project={p.id} onClick={() => openProject(p.id)} title={t('agentWorkspace.side.sharedTip', { owner: p.owner })} {...menuProps(showMenu, { kind: 'agent', id: p.id, name: p.name, open: () => open('project', p.id, undefined, true) })}>
                  <span className="aw-chev-sp" />
                  <AgentAv a={p} />
                  <span className="aw-ellipsis">{p.name}</span>
                  <small className="aw-meta">{t('agentWorkspace.side.shared')}</small>
                </div>
              ))}
              {!agents.length && !projects.shared.length && <div className="aw-muted aw-none">{t('agentWorkspace.side.none')}</div>}
            </section>

            <section ref={recentBox}>
              {cap(t('agentWorkspace.side.recentChats'))}
              {recent.map(({ item: c, leaving }) => (
                <div key={c.id} className={`aw-row aw-convrow ${active === `conv:${c.id}` ? 'on' : ''}`} data-conv={leaving ? undefined : c.id} data-leaving={leaving || undefined} onClick={() => open('conv', c.id, { side: 'recent' })} {...menuProps(showMenu, convItem(c, ME, agents))}>
                  <span className="aw-ellipsis">{c.title}{c.projectId && c.title !== projName(c.projectId) && <small className="aw-pn"> · {projName(c.projectId)}</small>}</span><StatusMark st={stOf(c.id)} />
                </div>
              ))}
              {!convs.length && <div className="aw-muted aw-none">{t('agentWorkspace.side.noChats')}</div>}
            </section>
          </nav>
          <div className="aw-side-foot">
            <button className="aw-me" title={t('agentWorkspace.settings')} aria-expanded={settings} onClick={() => { setSettings(!settings); setDd(false); }}>
              <span className="aw-avatar">{t('agentWorkspace.me.avatar')}</span>
              <span className="aw-who"><b>{t('agentWorkspace.me.avatar')}</b><span>{t('agentWorkspace.me.localOnly')}</span></span>
              {perm === 'auto' && <span className="aw-perm-auto" data-perm-auto title={t('agentWorkspace.autoModeTip')}><IconShield size={14} /></span>}
            </button>
          </div>
        </aside>

        <div className="aw-col">
          <header className="aw-top">
            <div className="aw-tabs">{segs}<button className="ib aw-newtab" data-newtab title={t('agentWorkspace.kind.newTab')} aria-label={t('agentWorkspace.kind.newTab')} onClick={newTab}><IconPlus size={16} /></button></div>
            <div className="aw-drag" />
          </header>
        <main className="aw-main">
          {tabs.map((t_) => (
            <div key={key(t_)} className="aw-pane" data-pane={key(t_)} style={{ display: active === key(t_) ? 'flex' : 'none' }}>
              {t_.kind === 'conv' && <ConvPane convId={t_.id} ME={ME} agents={agents} flash={flash}
                onOpenProject={openProject}
                onPromoted={async (a, cid) => { setTabs((ts) => ts.map((x) => (x.kind === 'conv' && x.id === cid ? { ...x, g: a.id } : x))); await Promise.all([loadConvs(), loadAgents(), loadProjects()]); open('project', a.id, undefined, true); open('conv', cid, { g: a.id }); flash(t('agentWorkspace.agentCreated', { name: a.name })); }}
                onAssigned={async (a, cid) => { setTabs((ts) => ts.map((x) => (x.kind === 'conv' && x.id === cid ? { ...x, g: a.id } : x))); await Promise.all([loadConvs(), loadProjects()]); flash(t('agentWorkspace.assigned', { name: a.name })); }} />}
              {t_.kind === 'project' && (
                <ProjectPage id={t_.id} ME={ME} flash={flash} stOf={stOf} onStart={startConv} onOpenConv={(cid) => open('conv', cid, { g: t_.id })} onOpenDash={openDash} onOpenAuto={openAuto}
                  onGone={() => { close(t_); flash(t('agentWorkspace.goneAgent')); }} />
              )}
              {t_.kind === 'page' && t_.id === 'workflows' && <div className="aw-page"><WorkflowsPage ME={ME} upload={wfUp} onTry={(x) => window.dispatchEvent(new CustomEvent('acora:wf-try', { detail: x }))} /></div>}
              {t_.kind === 'page' && t_.id === 'plugins' && <div className="aw-page"><PluginsPage ME={ME} /></div>}
              {t_.kind === 'page' && t_.id === 'automations' && <div className="aw-page"><AutomationsPage ME={ME} flash={flash} stOf={stOf} nameOf={projName} onOpenAuto={openAuto} /></div>}
              {t_.kind === 'blank' && startScreen(`start:${t_.id}`)}
              {t_.kind === 'auto' && (
                <AutomationTab id={t_.id} ME={ME} flash={flash} stOf={stOf}
                  onGone={() => { close(t_); flash(t('agentWorkspace.goneAutomation')); }} onTitle={(title, g) => updTab(t_, { title, g })} />
              )}
              {t_.kind === 'dash' && (
                <DashboardTab id={t_.id} ME={ME} owner={mineIds.has(t_.g)} flash={flash}
                  onGone={() => { close(t_); flash(t('agentWorkspace.goneArtifact')); }} onTitle={(title, g) => updTab(t_, { title, g })} />
              )}
            </div>
          ))}
          {!cur && startScreen('start:first')}
          {toastShown && <div ref={toastBox} className="aw-toast" data-leaving={toastLeaving || undefined}>{toastShown}</div>}
          </main>
        </div>
      </div>
    </div>
    {settings && <SettingsWindow ME={ME} perm={perm} onPerm={setPerm} start={typeof settings === 'string' ? settings : undefined} onClose={closeSettings} />}
    </ItemMenuHost>
  );
}

// 설정 창 = Settings.jsx (v3 S1) · 테마 적용 = src/themePrefs.js
// 기본 Mode 값: 'claude'(엔진 기본 설정) + 입력칸 4개 (MODE_OPTS, Settings.jsx)
const PERM_OF = (m) => (MODE_OPTS.some(([k]) => k === m) ? m : 'claude');

// ---------------- 채팅 탭 ----------------
const PROMOTE_ERR = { ...ERR, CONV_BUSY: t('agentWorkspace.err.convBusy'), ALREADY_PROJECT: t('agentWorkspace.err.alreadyAgentChat') };
// 메시지 하나 = ChatMessage (글·마크다운·아티팩트·acora: 링크·끝난 단계). 진행 중 단계·도구 승인 카드는 ConvPane이 그림
// 시험 고리: localStorage 'acora.test' === '1' 일 때만 window 'acora:test-msg' {convId, msg} → 그 대화 끝에 붙임 (진짜 claude 없이 AI 글 넣기)
//   window 'acora:test-live' {convId, working?, steps?, partial?, approvals?} → 진행 중 한 줄·흘려보내는 부분 답·승인 메시지 흉내 (SSE CONV_UPDATED·CONV_DELTA 대신)
// 흘려보내기: SSE CONV_DELTA {convId, text} = 지금 쓰는 답 글(누적). 최종 글이 저장돼 다시 받으면(load) 부분 답은 사라짐
const testMode = () => { try { return localStorage.getItem('acora.test') === '1'; } catch { return false; } };

// bare (11-25 Bots 화면): 머리 줄 없이 · placeholder = 입력칸 안내
export function ConvPane({ convId, ME, agents, flash, onOpenProject, onPromoted, onAssigned, bare = false, placeholder = t('agentWorkspace.composer.placeholder'), via }) {
  const [promo, setPromo] = useState(null);
  const [asg, setAsg] = useState(false); // agent 할당 목록 열림 // 프로젝트로 만들기 이름 입력 (null = 닫힘)
  const [data, setData] = useState({ conv: null, messages: [], approvals: [], working: false, steps: [], queue: [], doing: '' });
  const [text, setText] = useState('');
  const [mode, setMode] = useState('text'); // 입력칸: 글 | 단계(계획 그리드)
  const [testMsgs, setTestMsgs] = useState([]);
  const [partial, setPartial] = useState(''); // 흘려보내는 중인 답 글
  const [scrollBox, toBottom, stuck] = useStickToBottom(); // 맨 아래에 붙어 있을 때만 따라감 (v4 R1)
  const msgsBox = useRef(null);
  useRise(msgsBox, !!data.conv); // 새 메시지·새 줄만 6px 아래에서 올라옴 (src/motion.js)
  useEffect(() => {
    if (!testMode()) return undefined;
    const on = (e) => { const d = e.detail || {}; if (d.convId === convId && d.msg?.id) { setTestMsgs((l) => [...l, d.msg]); setPartial(''); } };
    const onLive = (e) => {
      const d = e.detail || {}; if (d.convId !== convId) return;
      if (typeof d.working === 'boolean' || Array.isArray(d.steps)) setData((x) => ({ ...x, ...(typeof d.working === 'boolean' ? { working: d.working } : {}), ...(Array.isArray(d.steps) ? { steps: d.steps } : {}) }));
      if (typeof d.doing === 'string' || Array.isArray(d.queue)) setData((x) => ({ ...x, ...(typeof d.doing === 'string' ? { doing: d.doing } : {}), ...(Array.isArray(d.queue) ? { queue: d.queue } : {}) }));
      if (typeof d.partial === 'string') setPartial(d.partial);
      if (d.working === false) setPartial('');
      if (Array.isArray(d.bg)) setData((x) => ({ ...x, bg: d.bg, turn: d.turn || '' })); // 뒤 작업 흉내 (v14)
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
        if ((m.messageId || !m.working || m.plan) && !m.agents) load(); // 한 번만 (plan: 계획 상태가 바뀜 · agents: 하위 agent만 바뀜 = 옆 패널이 읽음)
        else setData((d) => ({ ...d, working: m.working, steps: m.steps || [], queue: m.queue || [], doing: m.doing || '', turn: m.turn || '', bg: m.bg || [] }));
      }
      if (m.type === 'DOMAIN_MUTATED' && /^APPROVAL_/.test(m.mutation)) load();
    };
    window.addEventListener('mmp:sse', onSse);
    return () => window.removeEventListener('mmp:sse', onSse);
  }, [convId, load]);
  // 11-25 오른쪽 아티팩트 패널: 큰 아티팩트는 대화 안 카드 → 누르면 여기. 대화를 연 뒤 새로 온 큰 아티팩트는 저절로 열림 (claude.ai처럼)
  // 12-02 R5: 창의 [AI 패널]·[메모]로 보낸 글(fixFor = 그 글 id)의 답(replyTo)에 아티팩트가 있으면 창이 그것으로 바뀜 (제목으로 짝짓지 않음). 앞 판은 대화에 남음
  // v10 C5: 블록 id(```artifact id="…") = 같은 아티팩트 → 새 답에 그 id 블록이 오면 창이 가장 새 블록으로 (제목으로 짝짓지 않음) · v10 C: big = 같은 창을 화면 가운데 크게
  const [panel, setPanel] = useState(null); // {key, title, html, id?, big?}
  const panelRef = useRef(null); panelRef.current = panel;
  const bigToggle = () => setPanel((p) => p && { ...p, big: !p.big });
  useEffect(() => {
    if (!panel?.big) return undefined;
    const k = (e) => { if (e.key === 'Escape') bigToggle(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [panel?.big]); // eslint-disable-line react-hooks/exhaustive-deps
  const fixFor = useRef(null);
  const [side, setSide] = useSidePanelOpen(); // 채팅 옆 패널 (12-01 E): 열림 = 앱 하나 · 하위 agent 원본 = 서버 conv.agents
  const subAgents = useConvAgents(bare ? null : convId, ME);
  const seen = useRef(null); // 처음 불러온 글 id
  useEffect(() => {
    const all = [...data.messages, ...testMsgs];
    if (!data.conv) return;
    if (seen.current === null) { seen.current = new Set(all.map((m) => m.id)); return; }
    for (const m of all) {
      if (seen.current.has(m.id)) continue; seen.current.add(m.id);
      if (m.authorType !== 'agent') continue;
      const arts = splitArtifacts(m.text).map((p, i) => p.art && { key: `${m.id}:${i}`, ...p.art }).filter(Boolean);
      const reply = !!fixFor.current && m.replyTo === fixFor.current;
      const cur = panelRef.current, same = (a) => !!a.id && a.id === cur?.id;
      for (const a of reply ? arts.slice(-1) : arts.filter((x) => artInPanel(x) || same(x))) setPanel((p) => ({ ...a, big: !!p?.big && (reply || same(a)) })); // 고치기의 답 = 크기와 무관하게 마지막 아티팩트 · 같은 id = 그 창을 이어 감(크게 그대로)
      if (reply && arts.length) fixFor.current = null;
    }
  }, [data.messages, testMsgs, data.conv]);

  // 이 대화에 글 보내기 하나 (입력칸 · 아티팩트 창 고치기): 보낸 사람 글을 돌려줌
  const post = async (t, parts = [], ctx = null) => { // ctx = 패널 맥락 {kind, id} (저장한 아티팩트 창, v9 S1): 서버가 세션에만 붙임
    const r = await api('POST', `/api/convs/${convId}/messages`, { as: ME, text: t, ...(parts.length ? { parts } : {}), ...(ctx ? { ctx } : {}), ...(via ? { via } : {}) });
    setData((d) => ({ ...d, working: true })); load(); return r.message;
  };
  const send = async (body, parts = []) => { // 입력칸(Composer): 글 + 첨부 조각 (11-28 S3 shared/parts.mjs)
    const t_ = String(body || '').trim(); if (!t_ && !parts.length) return;
    const typed = text; setText(''); toBottom();
    try { await post(t_, parts); }
    catch (err) { flash(t('agentWorkspace.sendFail', { message: err.message })); setText(typed); }
  };
  // 아티팩트 창 보내기: 블록(인용) = 답의 새 판으로 창을 바꿈(fixFor) · 저장한 것(ctx) = 파일이 바뀌면 창이 다시 읽음 (fixFor 없음)
  const fix = async (t, parts, ctx = null) => { const m = await post(String(t || '').trim(), parts, ctx); if (!ctx) fixFor.current = m?.id || null; };
  // H2 생성형 UI 양식 버튼 (src/genui/UiBlock acora-ui-action): 주인이 이 값으로 보낸 글로 대화에 남기고 agent에게 (AI는 누를 수 없음 — 사람 클릭만)
  const wrapRef = useRef(null);
  useEffect(() => {
    const el = wrapRef.current; if (!el) return undefined;
    const on = (e) => {
      const d = e.detail || {}; d.handled = true;
      const lines = Object.entries(d.context || {}).map(([k, v]) => `- ${k}: ${Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? t('agentWorkspace.form.yes') : t('agentWorkspace.form.no')) : String(v ?? '')}`);
      const t_ = [t('agentWorkspace.form.sentMarker'), ...lines].join('\n').slice(0, 4000);
      toBottom(); api('POST', `/api/convs/${convId}/messages`, { as: ME, text: t_, ...(via ? { via } : {}) }).then(() => { setData((x) => ({ ...x, working: true })); load(); }).catch((err) => flash(t('agentWorkspace.sendFail', { message: err.message })));
    };
    el.addEventListener('acora-ui-action', on);
    return () => el.removeEventListener('acora-ui-action', on);
  }, [convId, ME, load, flash, via, toBottom]);
  // workflow 부품 [가져오기] (S3, genui catalog WorkflowBlock): 이 대화 캔버스에 붙여넣기 (비었으면 그대로, 있으면 덧붙임). 실행은 사람이 보내기
  useEffect(() => {
    const el = wrapRef.current; if (!el || !convId) return undefined;
    const on = (e) => { const d = e.detail || {}; d.handled = true; pastePlanDraft(`conv:${convId}`, d.plan); setMode('plan'); };
    el.addEventListener('acora-wf-import', on);
    return () => el.removeEventListener('acora-wf-import', on);
  }, [convId]);
  // 대화 속 workflow 카드 [실행] (11-29 C6): 카드에서 고친 판을 입력칸 보내기와 같은 길로 (POST /api/convs/:id/plan)
  const runRef = useRef(); runRef.current = (plan) => sendPlan(plan);
  useEffect(() => {
    const el = wrapRef.current; if (!el || !convId) return undefined;
    const on = (e) => { const d = e.detail || {}; d.handled = true; d.promise = runRef.current(d.plan); d.promise.catch(() => {}); };
    el.addEventListener('acora-wf-run', on);
    return () => el.removeEventListener('acora-wf-run', on);
  }, [convId]);
  const stop = () => api('POST', `/api/convs/${convId}/stop`, { as: ME, ...(data.turn ? { turn: data.turn } : {}) }).then(() => flash(t('agentWorkspace.stopped'))).catch((e) => flash(t('agentWorkspace.stopFail', { message: e.message })));
  // 필수 빈칸이 비면 서버는 시작 대신 빈칸 카드를 대화에 올리고 {card}를 돌려줌 (v6 U7g) → 오류 아님, 카드가 대화에 보임
  const sendPlan = async (plan, fromMsg) => { // fromMsg = 바로 써보기 카드 글 id (11-27)
    toBottom();
    try { const r = await api('POST', `/api/convs/${convId}/plan`, { as: ME, plan, ...(fromMsg ? { fromMsg } : {}) }); setMode('text'); load(); return r; }
    catch (err) { flash(err.reason || PLAN_ERR[err.message] || t('agentWorkspace.sendFail', { message: err.message })); throw err; }
  };
  const stopPlan = () => api('POST', `/api/convs/${convId}/plan/stop`, { as: ME }).then(load).catch((e) => flash(t('agentWorkspace.stopFail', { message: e.message })));
  const planAct = (act, body = {}) => api('POST', `/api/convs/${convId}/plan/${act}`, { as: ME, ...body }).then(load).catch((e) => { flash(PLAN_ERR[e.message] || t('agentWorkspace.sendFail', { message: e.message })); load(); throw e; });
  usePlanTestConv(convId, setData);

  const promote = async () => {
    try {
      const r = await api('POST', `/api/convs/${convId}/promote`, { as: ME, name: promo.trim() });
      setPromo(null); setAsg(false); onPromoted(r.agent, convId); load();
    } catch (err) { flash(PROMOTE_ERR[err.message] || t('agentWorkspace.promoteFail', { message: err.message })); }
  };
  const assign = async (a) => {
    setAsg(false);
    try { await api('POST', `/api/convs/${convId}/assign`, { as: ME, agentId: a.id }); onAssigned?.(a, convId); load(); }
    catch (err) { flash(PROMOTE_ERR[err.message] || t('agentWorkspace.assignFail', { message: err.message })); }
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
  // 대화 안의 저장 아티팩트(acora: 카드 · 블록 [열기] · 채팅 옆 창 목록) = 종류 무관 대화 옆 창 (v8 X6, 맥락 중심). 대화 밖(agent 칸·사이드바)은 탭
  const onOpen = (kind, id) => (kind === 'artifact' ? setPanel({ key: `dash:${id}`, dash: { id } }) : null);
  const pending = data.approvals.filter((a) => a.status === 'pending');
  // 진행 중: 한 줄만 바뀜 (LiveLine, 서버 doing). 끝난 단계 목록은 답 위 "단계 N개"(ChatMessage). 대기 중인 말은 맨 아래 흐리게
  const [shown, queued] = splitQueued([...data.messages, ...testMsgs], data.queue);

  return (
    <div className="aw-convwrap" ref={wrapRef} data-conv-view={convId}>
      <div className="aw-chat">
        {!bare && <div className="aw-head aw-chat-head">
          {proj ? <><button className="aw-crumb" title={t('agentWorkspace.conv.openAgentTip')} onClick={() => onOpenProject(proj.id)}>{proj.name}</button><span className="aw-sep">/</span><span className="aw-ellipsis">{data.conv?.title || t('agentWorkspace.chatFallbackTitle')}</span></>
            : <span className="aw-head-title aw-ellipsis">{data.conv?.title || t('agentWorkspace.chatFallbackTitle')}</span>}
          {!proj && data.conv && <span className="aw-asg-wrap">
            <button className="aw-link aw-promote aw-asg" data-assign title={t('agentWorkspace.conv.assignTip')} aria-haspopup="menu" aria-expanded={asg} onClick={() => { setAsg(!asg); setPromo(null); }}>{t('agentWorkspace.conv.assign')}</button>
            {asg && <div className="aw-dd aw-asg-menu" role="menu">
              {mine.map((a) => <button key={a.id} role="menuitem" data-assign-to={a.id} onClick={() => assign(a)}><IconAgent size={16} /><span className="aw-ellipsis">{a.name}</span></button>)}
              {mine.length > 0 && <div className="aw-asg-sep" />}
              {promo === null
                ? <button role="menuitem" data-promote title={t('agentWorkspace.conv.promoteTip')} onClick={() => setPromo('')}><IconPlus size={16} /><span>{t('agentWorkspace.new.title')}</span></button>
                : <span className="aw-promote-form">
                  <input data-promote-name autoFocus value={promo} maxLength={20} placeholder={t('agentWorkspace.conv.agentNamePlaceholder')} title={t('agentWorkspace.conv.agentNameTip')} onChange={(e) => setPromo(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setPromo(null); } if (e.key === 'Enter' && !e.nativeEvent.isComposing) promote(); }} />
                  <button className="aw-btn pri" data-promote-ok onClick={promote}>{t('agentWorkspace.conv.create')}</button>
                </span>}
            </div>}
          </span>}
          {data.conv && <button className="ib aw-side-btn" data-side-toggle aria-expanded={side} aria-label={t('agentWorkspace.panel.label')} title={t('agentWorkspace.panel.tip')} onClick={() => setSide(!side)}>
            <IconPanelR size={16} />{subAgents.some((a) => a.status === 'running') && <span className="csp-badge" data-side-dot />}</button>}
          {data.conv && <ItemMore item={convItem(data.conv, ME, mine)} />}
        </div>}
        <PlanBar conv={data.conv} convId={convId} ME={ME} onStop={stopPlan} onResume={() => planAct('resume').catch(() => {})} queued={data.queue?.length || 0} onFix={post} flash={flash} messages={testMsgs.length ? [...data.messages, ...testMsgs] : data.messages}
          onImport={(plan) => { loadPlanDraft(`conv:${convId}`, plan); setMode('plan'); }} />
        <div className="aw-msgs-scroll" ref={scrollBox}>
          <div className="aw-msgs" ref={msgsBox}>
            {withAnswered(shown, data.approvals).map((x) => (x.q ? <QuestionCard key={x.q.id} a={x.q} as={ME} flash={flash} onDone={load} />
              : x.m.planStep || x.m.planJudge ? <PlanMsg key={x.m.id} msg={x.m} />
              : x.m.proposal ? <div key={x.m.id} className="aw-msg" data-msg={x.m.id}><ProposalCard msg={x.m} ME={ME} onDone={load} /></div>
              : x.m.wfStart ? <div key={x.m.id} className="aw-msg" data-msg={x.m.id}><WfStart msg={x.m} conv={data.conv} onStart={sendPlan} onEdit={(plan) => { loadPlanDraft(`conv:${convId}`, plan); setMode('plan'); }} /></div>
              : <ChatMessage key={x.m.id} msg={x.m} agentId={agentId} as={ME} onOpen={onOpen} onSaved={() => flash(t('agentWorkspace.artifactSaved', { termName: termLabel('artifact_save') }))} onPanel={setPanel} panelKey={panel?.key} acts convId={convId} />))}
            {pending.map((a) => (isQuestion(a) ? <QuestionCard key={a.id} a={a} as={ME} flash={flash} onDone={load} /> : <ApprovalCard key={a.id} a={a} as={ME} flash={flash} onDone={load} />))}
            {turnOn(data) && <LiveLine data={data} />}
            {turnOn(data) && partial && <ChatMessage live msg={{ id: 'partial', authorType: 'agent', text: partial }} agentId={agentId} as={ME} onOpen={onOpen} />}
            <PlanPauseCard conv={data.conv} convId={convId} ME={ME} messages={testMsgs.length ? [...data.messages, ...testMsgs] : data.messages} onContinue={() => planAct('continue')} onFix={post} flash={flash} />
            <LimitLine conv={data.conv} ME={ME} flash={flash} />
            {queued.map((m) => <QueuedMsg key={m.id} msg={m} convId={convId} ME={ME} flash={flash} onDone={load} />)}
            <BgTasks bg={data.bg} convId={convId} ME={ME} flash={flash} />
          </div>
        </div>
        <JumpBottom stuck={stuck} working={turnOn(data)} onClick={toBottom} />
        <div className="aw-composer-wrap">
          <Composer convId={convId} conv={data.conv} agent={(agents || []).find((a) => a.id === data.conv?.projectId) || null} started={data.messages.length > 0} ME={ME} mode={mode} setMode={setMode} text={text} setText={setText}
            onSend={send} onStop={stop} working={turnOn(data)} placeholder={placeholder} inputId={`msg-${convId}`} flash={flash} onChanged={load}
            planEditor={<PlanEditor dkey={`conv:${convId}`} onSend={sendPlan} />} />
        </div>
      </div>
      {panel?.big && <div className="aw-artdim" data-art-dim onClick={bigToggle} />}
      {panel && <div className="aw-artpanel aw-artwin" data-art-big={panel.big ? '' : undefined}><ResizeEdge name="art" cssVar="--art-w" min={420} grow=".aw-chat" label={t('agentWorkspace.artifactWidth')} /><div className="aw-artbody"><ArtWindow key={panel.key} panel={panel} big={{ on: !!panel.big, toggle: bigToggle }} convId={convId} conv={data.conv} agentId={agentId} canFix={!!agentId && (agents || []).some((a) => a.id === agentId)} ME={ME} onOpen={onOpen} onSaved={() => flash(t('agentWorkspace.artifactSaved', { termName: termLabel('artifact_save') }))} onClose={() => setPanel(null)} onFix={fix} flash={flash} /></div></div>}
      {!bare && side && data.conv && <ChatSidePanel convId={convId} conv={data.conv} ME={ME} agents={subAgents} agentId={agentId} agentName={proj?.name || ''} messages={testMsgs.length ? [...data.messages, ...testMsgs] : data.messages}
        onClose={() => setSide(false)} onOpen={onOpen} onPanel={setPanel} flash={flash} />}
    </div>
  );
}
