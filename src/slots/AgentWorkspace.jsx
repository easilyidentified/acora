import React, { useCallback, useEffect, useRef, useState } from 'react';
import './agent.css';
import { modKey } from './keys.js';
import '../../desktop/engine-rows.css';
import '../../desktop/engine-rows.js'; // 엔진 줄 부품 (첫 실행 창과 원본 하나, window.AcoraEngineRows)
import { api } from './awUtil.js';
import AiPick from './AiPick.jsx';
import { useEngines, setAiLocal } from './engines.js';
import { useUiPrefs, setUiPrefsLocal } from '../genui/prefs.js';
import { ACCENTS, SIZES, DENSITY, RADII, accentOk, loadThemePrefs, saveThemePrefs, applyThemePrefs } from '../themePrefs.js';
import ProjectPage from './ProjectPage.jsx';
import DashboardTab from './DashboardTab.jsx';
import AutomationTab from './AutomationTab.jsx';
import ChatMessage, { ArtifactBlock, splitArtifacts, artInPanel } from './ChatMessage.jsx';
import { PlanEditor, PlanBar, PlanMsg, PlanPauseCard, usePlanTestConv, loadPlanDraft, pastePlanDraft, PLAN_ERR } from './Plan.jsx';
import Composer, { MODE_ITEMS, uploadPart } from './Composer.jsx';
import { StartScreen } from './StartComposer.jsx';
import WorkflowsPage from '../apps/WorkflowsPage.jsx';
import PluginsPage from '../apps/PluginsPage.jsx';
import AutomationsPage from '../apps/AutomationsPage.jsx';
import { ItemMenuHost, menuProps } from './ItemMenu.jsx'; // 항목 메뉴(⋮·우클릭)·삭제 확인 창 하나 (12-01 G3)
import WfStart from './WfStart.jsx';
import ProposalCard from './ProposalCard.jsx';
import ApprovalCard, { setPermMode } from './ApprovalCard.jsx';
import QuestionCard, { withAnswered } from './QuestionCard.jsx';
import { LiveLine, QueuedMsg, splitQueued } from './PanelChat.jsx';
import ChatSidePanel, { useSidePanelOpen, useConvAgents } from './ChatSidePanel.jsx'; // 채팅 옆 패널 (12-01 E)
import { IconPanelR } from './icons.jsx';
import { IconPlus, IconX, IconChat, IconAgent, IconChevron, IconShield, IconPlug, IconCompass, IconClock } from './icons.jsx';
import { convState, autoState, seenOf, loadSeen, useSeen, markConvSeen, winFocused, convVisible, visibleConvs, notifyChanges, notifyOn, setNotifyOn, askNotifyPermission, openConv, StatusMark } from '../status.jsx';

/**
 * AgentWorkspace — Agent 모드 화면 전체 (자체 왼쪽 패널 + 탭 + agent 페이지·채팅·아티팩트). 계약: docs/v4_PLAN.md "A Agent 작업공간"
 * 보드·옛 연결도 Automation 탭·Pinned·Automation 알림 종은 2026-11-28 제거 (archive/). 옛 탭(canvas·wf)은 복원 때 버려짐
 * 데이터는 스스로 받고, 서버 알림은 window의 'mmp:sse' 이벤트로 받음.
 * 다른 화면에서 열기: window 이벤트 'mmp:open-conv' {id}, 'mmp:open-project' {id}, 'mmp:open-dash' {id, projectId} (채팅 속 acora: 링크용)
 */
const ERR = { AGENT_NAME_TAKEN: '이미 있는 이름이에요', INVALID_AGENT_NAME: '이름은 2~20자, 공백·기호 없이 써 주세요' };

// 상태 4종 (P6): src/status.jsx 한 곳
const TABS_KEY = 'acora.tabs.v2'; // { [ME]: { tabs, active } } 열린 탭 복원. 탭 띠에는 지금 보는 프로젝트(또는 프로젝트 밖)의 탭만 보임
const KIND = { conv: '채팅', project: 'agent', dash: '아티팩트', auto: 'Automation', page: '화면', blank: '새 탭' }; // blank = 탭 줄 끝 + 로 연 새 탭 (11-29) = 시작 화면 (S1)
// 11-27: Workflows·Plugins는 탭 안의 화면(page). 왼쪽 줄을 누르면 지금 탭에서 열림, Ctrl+클릭 = 새 탭 (12-01 App 관리 = archive/app-manage/)
const PAGES = { workflows: 'Workflows', plugins: 'Plugins', automations: 'Automation' };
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
  const [settings, setSettings] = useState(false); // 설정 화면 (탭 아님)
  const settingsRef = useRef(false); settingsRef.current = settings;
  const [tree, setTree] = useState({}); // 프로젝트 줄 펼침 (그 프로젝트 대화 보기)
  const [toast, setToast] = useState('');
  const [perm, setPerm] = useState('claude'); // AI 권한 모드 'claude'(엔진 기본 설정 따름, 기본. 값 이름은 저장 형식이라 그대로)|'manual'|'auto' (GET /api/settings/permission, SSE SETTINGS_UPDATED)
  useEffect(() => {
    // 가운데 클릭 = Ctrl+클릭으로 바꿔 다시 누름 (탭 자체는 따로: 닫기)
    const aux = (e) => { if (e.button !== 1) return; const el = e.target.closest?.('.aw-side .aw-row, .aw-main a, .aw-main [role="link"], .aw-main button'); if (!el || e.target.closest('.aw-tab')) return; e.preventDefault(); el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true })); };
    window.addEventListener('mousedown', noteClick, true); window.addEventListener('click', noteClick, true); window.addEventListener('auxclick', aux, true);
    return () => { window.removeEventListener('mousedown', noteClick, true); window.removeEventListener('click', noteClick, true); window.removeEventListener('auxclick', aux, true); };
  }, []);
  useEffect(() => { applyTheme(document.documentElement.dataset.theme); }, []); // 바탕화면 앱 창 버튼 색을 지금 테마로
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
  // 시작 입력칸(새 탭·첫 화면·agent 페이지, S1)에서 보냄: 고른 값(picks)과 함께 대화를 만들고 → 채팅 탭 → 첫 글(또는 workflow)
  //   projectId null = 기본 비서. 대화는 이미 생겼으니 첫 글이 실패해도 탭은 엶. 대화 전에 붙인 파일(조각의 file)은 여기서 그 대화에 올림
  const startConv = async (projectId, { text = '', parts = [], plan = null, picks = {} }) => {
    if (text.length > 8000) throw new Error('8000자 이하로 보내 주세요');
    const d = await api('POST', '/api/convs', { as: ME, projectId, ...picks }), id = d.conv.id;
    open('conv', id, projectId ? { g: projectId } : undefined);
    try {
      if (plan) await api('POST', `/api/convs/${id}/plan`, { as: ME, plan });
      else {
        const ps = []; for (const p of parts) ps.push(p.file ? await uploadPart(id, ME, p.file) : p);
        await api('POST', `/api/convs/${id}/messages`, { as: ME, text, ...(ps.length ? { parts: ps } : {}) });
      }
    } catch (e) { flash(`첫 글을 보내지 못했어요 (${e.reason || PLAN_ERR[e.message] || e.message}). 열린 대화에서 다시 보내 주세요`); }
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
      } catch (e) { if (e.message !== 'AGENT_NAME_TAKEN') { flash(`agent를 만들지 못했어요 (${ERR[e.message] || e.message})`); return null; } }
    }
    flash('agent를 만들지 못했어요 (빈 이름을 찾지 못함)');
    return null;
  };
  const openProject = useCallback((agentId) => open('project', agentId), [open]);
  // nw = true: 새 탭 (항목 메뉴 '새 창에서 열기' = Ctrl+클릭과 같은 길)
  const openDash = useCallback((b, nw) => open('dash', b.id, { g: b.projectId, title: b.title }, nw), [open]);
  const openAuto = useCallback((a, nw) => open('auto', a.id, { g: a.agentId, title: a.title }, nw), [open]); // Automation 화면 (A3)
  // 항목을 지운 뒤 (ItemMenu): 그 항목의 탭을 닫음. 목록은 각 화면이 서버 알림(SSE)·다시 읽기로
  const TAB_OF = { artifact: 'dash', auto: 'auto' };
  const showMenu = useRef(null);
  const onRemoved = (it) => { const t = tabsRef.current.find((x) => x.kind === TAB_OF[it.kind] && x.id === it.id); if (t) close(t); };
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
  const tabLabel = (t) => {
    if (t.kind === 'project') return projName(t.id);
    if (t.kind === 'dash') return t.title || '아티팩트';
    if (t.kind === 'auto') return t.title || 'Automation';
    if (t.kind === 'page') return PAGES[t.id] || '화면';
    if (t.kind === 'blank') return '새 탭';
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
    <div key={key(t)} className={`aw-tab ${active === key(t) && !settings ? 'on' : ''}`} data-tab={key(t)} title={t.kind === 'blank' ? '새 탭' : `${KIND[t.kind]} · ${tabLabel(t)}`} onClick={() => { setActive(key(t)); setSettings(false); }} onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); close(t); } }}
      draggable onDragStart={(e) => e.dataTransfer.setData(DT, key(t))} onDragOver={(e) => e.dataTransfer.types.includes(DT) && e.preventDefault()} onDrop={(e) => dropOn(e, t)}>
      <span className="aw-ellipsis">{tabLabel(t)}</span>
      {t.kind !== 'blank' && <span className="k">{KIND[t.kind]}</span>}
      <span className="x" title="탭 닫기" onClick={(e) => { e.stopPropagation(); close(t); }}><IconX size={12} /></span>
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
          {/* 맨 위 줄 자리 (App.jsx가 그 위에 그림) */}<div className="app-head-sp" />
          <div className="aw-newwrap">
            <button className={`aw-newbtn ${dd ? 'on' : ''}`} data-new-btn title="새로 만들기" aria-haspopup="menu" aria-expanded={dd} onClick={() => setDd(!dd)}><IconPlus size={16} /><span>New</span></button>
            {dd && (
              <div className="aw-dd aw-new-menu" role="menu">
                <button role="menuitem" data-new="conv" title="그냥 대화. 일을 맡기면 AI가 알아서 작업으로 전환" onClick={() => { setDd(false); newConv(null); }}><IconChat size={16} /><span>대화</span></button>
                <button role="menuitem" data-new="agent" title="지침·메모리를 가진 AI 하나. 만든 뒤 이름·설정" onClick={newAgent}><IconAgent size={16} /><span>agent</span></button>
              </div>
            )}
          </div>
          <div className="aw-quick">
            <div className={`aw-row ${active === 'page:workflows' && !settings ? 'on' : ''}`} role="button" tabIndex={0} data-side-workflows title="할 수 있는 일 찾기 · 바로 써보기" onClick={() => open('page', 'workflows')} onKeyDown={(e) => { if (e.key === 'Enter') open('page', 'workflows'); }}><IconCompass size={16} /><span className="aw-ellipsis">Workflows</span></div>
            <div className={`aw-row ${active === 'page:automations' && !settings ? 'on' : ''}`} role="button" tabIndex={0} data-side-automations title="내 Automation 전부" onClick={() => open('page', 'automations')} onKeyDown={(e) => { if (e.key === 'Enter') open('page', 'automations'); }}><IconClock size={16} /><span className="aw-ellipsis">Automation</span></div>
            <div className={`aw-row ${active === 'page:plugins' && !settings ? 'on' : ''}`} role="button" tabIndex={0} data-side-plugins title="플러그인 보기" onClick={() => open('page', 'plugins')} onKeyDown={(e) => { if (e.key === 'Enter') open('page', 'plugins'); }}><IconPlug size={16} /><span className="aw-ellipsis">Plugins</span></div>
          </div>
          <nav className="aw-nav">
            <section>
              {cap('agent')}
              {agents.map((a) => {
                const sub = convs.filter((c) => c.projectId === a.id).slice(0, 6);
                return (
                  <React.Fragment key={a.id}>
                    <div className={`aw-row aw-proj ${active === `project:${a.id}` && !settings ? 'on' : ''}`} data-project={a.id} onClick={() => openProject(a.id)} title="agent 열기" {...menuProps(showMenu, { kind: 'agent', id: a.id, name: a.name, open: () => open('project', a.id, undefined, true) })}>
                      <button className={`aw-chev ${openT(a.id) ? 'open' : ''}`} title={openT(a.id) ? '접기' : '대화 보기'} aria-expanded={openT(a.id)} aria-disabled={!sub.length || undefined}
                        onClick={(e) => { if (!sub.length) return; e.stopPropagation(); toggleTree(a.id); }}><IconChevron size={14} /></button>
                      <AgentAv a={a} />
                      <span className="aw-ellipsis">{a.name}</span>
                    </div>
                    {openT(a.id) && sub.map((c) => (
                      <div key={c.id} className={`aw-row aw-sub ${active === `conv:${c.id}` && !fromRecent && !settings ? 'on' : ''}`} data-conv-sub={c.id} onClick={() => open('conv', c.id, { g: a.id, side: 'tree' })} {...menuProps(showMenu, { kind: 'conv', id: c.id, name: c.title, open: () => open('conv', c.id, { g: a.id, side: 'tree' }, true) })}>
                        <span className="aw-ellipsis">{c.title}</span>
                      </div>
                    ))}
                  </React.Fragment>
                );
              })}
              {projects.shared.map((p) => (
                <div key={p.id} className={`aw-row aw-proj aw-shared ${active === `project:${p.id}` && !settings ? 'on' : ''}`} data-project={p.id} onClick={() => openProject(p.id)} title={`주인 ${p.owner} · 아티팩트만 보여요`} {...menuProps(showMenu, { kind: 'agent', id: p.id, name: p.name, open: () => open('project', p.id, undefined, true) })}>
                  <span className="aw-chev-sp" />
                  <AgentAv a={p} />
                  <span className="aw-ellipsis">{p.name}</span>
                  <small className="aw-meta">공유</small>
                </div>
              ))}
              {!agents.length && !projects.shared.length && <div className="aw-muted aw-none">아직 없음</div>}
            </section>

            <section>
              {cap('최근 대화')}
              {convs.slice(0, 30).map((c) => (
                <div key={c.id} className={`aw-row aw-convrow ${active === `conv:${c.id}` && !settings ? 'on' : ''}`} data-conv={c.id} onClick={() => open('conv', c.id, { side: 'recent' })} {...menuProps(showMenu, { kind: 'conv', id: c.id, name: c.title, open: () => open('conv', c.id, { side: 'recent' }, true) })}>
                  <span className="aw-ellipsis">{c.title}{c.projectId && c.title !== projName(c.projectId) && <small className="aw-pn"> · {projName(c.projectId)}</small>}</span><StatusMark st={stOf(c.id)} />
                </div>
              ))}
              {!convs.length && <div className="aw-muted aw-none">대화 없음</div>}
            </section>
          </nav>
          <div className="aw-side-foot">
            <button className={`aw-me ${settings ? 'on' : ''}`} title="설정" aria-pressed={settings} onClick={() => { setSettings(!settings); setDd(false); }}>
              <span className="aw-avatar">나</span>
              <span className="aw-who"><b>나</b><span>이 PC에만 저장</span></span>
              {perm === 'auto' && <span className="aw-perm-auto" data-perm-auto title="자동 모드: AI가 도구를 묻지 않고 실행 · 설정에서 바꿈"><IconShield size={14} /></span>}
            </button>
          </div>
        </aside>

        <div className="aw-col">
          <header className="aw-top">
            <div className="aw-tabs">{segs}<button className="aw-newtab" data-newtab title="새 탭" aria-label="새 탭" onClick={newTab}><IconPlus size={16} /></button></div>
            <div className="aw-drag" />
          </header>
        <main className="aw-main">
          {tabs.map((t) => (
            <div key={key(t)} className="aw-pane" data-pane={key(t)} style={{ display: active === key(t) && !settings ? 'flex' : 'none' }}>
              {t.kind === 'conv' && <ConvPane convId={t.id} ME={ME} agents={agents} flash={flash}
                onOpenProject={openProject} onOpenDash={openDash}
                onPromoted={async (a, cid) => { setTabs((ts) => ts.map((x) => (x.kind === 'conv' && x.id === cid ? { ...x, g: a.id } : x))); await Promise.all([loadConvs(), loadAgents(), loadProjects()]); open('project', a.id, undefined, true); open('conv', cid, { g: a.id }); flash(`"${a.name}" agent를 만들었어요`); }}
                onAssigned={async (a, cid) => { setTabs((ts) => ts.map((x) => (x.kind === 'conv' && x.id === cid ? { ...x, g: a.id } : x))); await Promise.all([loadConvs(), loadProjects()]); flash(`"${a.name}"에게 할당했어요`); }} />}
              {t.kind === 'project' && (
                <ProjectPage id={t.id} ME={ME} flash={flash} stOf={stOf} onStart={startConv} onOpenConv={(cid) => open('conv', cid, { g: t.id })} onOpenDash={openDash} onOpenAuto={openAuto}
                  onGone={() => { close(t); flash('열 수 없는 agent라 탭을 닫았어요'); }} />
              )}
              {t.kind === 'page' && t.id === 'workflows' && <div className="aw-page"><WorkflowsPage ME={ME} onTry={(x) => window.dispatchEvent(new CustomEvent('acora:wf-try', { detail: x }))} /></div>}
              {t.kind === 'page' && t.id === 'plugins' && <div className="aw-page"><PluginsPage ME={ME} /></div>}
              {t.kind === 'page' && t.id === 'automations' && <div className="aw-page"><AutomationsPage ME={ME} flash={flash} stOf={stOf} nameOf={projName} onOpenAuto={openAuto} /></div>}
              {t.kind === 'blank' && startScreen(`start:${t.id}`)}
              {t.kind === 'auto' && (
                <AutomationTab id={t.id} ME={ME} flash={flash} stOf={stOf}
                  onGone={() => { close(t); flash('열 수 없는 Automation이라 탭을 닫았어요'); }} onTitle={(title, g) => updTab(t, { title, g })} />
              )}
              {t.kind === 'dash' && (
                <DashboardTab id={t.id} ME={ME} owner={mineIds.has(t.g)} flash={flash}
                  onGone={() => { close(t); flash('열 수 없는 아티팩트라 탭을 닫았어요'); }} onTitle={(title, g) => updTab(t, { title, g })} />
              )}
            </div>
          ))}
          {settings && <SettingsView ME={ME} perm={perm} onPerm={setPerm} />}
          {!cur && !settings && startScreen('start:first')}
          {toast && <div className="aw-toast">{toast}</div>}
          </main>
        </div>
      </div>
    </div>
    </ItemMenuHost>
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
// 앱 기본 Mode (11-26): 입력칸과 같은 4개(MODE_ITEMS) + 'claude'(엔진 기본 설정 따름. 값 이름은 저장 형식이라 그대로, 글자만 엔진 중립). 대화·agent Mode가 있으면 그쪽이 먼저
export const MODE_OPTS = [['claude', '엔진 기본 설정', '엔진의 기본 모드·허용 목록을 그대로'], ...MODE_ITEMS];
const PERM_OF = (m) => (MODE_OPTS.some(([k]) => k === m) ? m : 'claude');
// 생성형 UI 설정 (docs/specs/generative-ui-v0.md 10절): 시각화 정도 [끔|보통|많이] + 사진 포함. 사람만 (화면 비밀값 머리). 다음 말부터 적용
function VizSettings({ ME }) {
  const p = useUiPrefs();
  const [err, setErr] = useState('');
  const save = async (patch) => {
    setErr('');
    try { const d = await api('PUT', '/api/settings/ui', { as: ME, ...patch }); setUiPrefsLocal(d); }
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
// 기본 엔진·모델 (P4): 앱 기본값(agent·대화에서 고르지 않았을 때) · 앱 AI(제목·요약·Workflows 도우미). 사람만, 다음 말부터
function AiSettings({ ME }) {
  const { ai } = useEngines();
  const [err, setErr] = useState('');
  const save = async (patch) => { setErr(''); try { setAiLocal(await api('PUT', '/api/settings/ai', { as: ME, ...patch })); } catch (e) { setErr(`바꾸지 못했어요 (${e.reason || e.message})`); } };
  return (<>
    <section data-ai-settings="default">
      <div className="aw-sec" title="agent·대화에서 따로 고르지 않았을 때">기본 모델</div>
      <AiPick value={ai?.ai || null} onPick={(v) => save({ ai: v })} label="기본 엔진·모델" />
    </section>
    <section data-ai-settings="app">
      <div className="aw-sec" title="대화 제목·요약·Workflows 도우미">앱 AI</div>
      <AiPick value={ai?.appAi || null} onPick={(v) => save({ appAi: v })} withEffort={false} label="앱 AI 엔진·모델" />
      {err && <div className="aw-error" data-ai-err>{err}</div>}
    </section>
  </>);
}
// workflow 반복 상한 (12-01 F): GET/PUT /api/settings/plan {loopMax 1~100}. 사람만, 바꾼 값으로 저장 (다음 반복부터)
function PlanSettings({ ME }) {
  const [n, setN] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    api('GET', '/api/settings/plan').then((d) => setN(String(d.loopMax))).catch(() => {});
    const on = (e) => { const x = e.detail || {}; if (x.type === 'SETTINGS_UPDATED' && x.plan) setN(String(x.plan.loopMax)); };
    window.addEventListener('mmp:sse', on); return () => window.removeEventListener('mmp:sse', on);
  }, []);
  const change = (v) => {
    setN(v); setErr('');
    const k = Number(v); if (!(Number.isInteger(k) && k >= 1 && k <= 100)) return;
    api('PUT', '/api/settings/plan', { as: ME, loopMax: k }).catch((e) => setErr(`바꾸지 못했어요 (${e.reason || e.message})`));
  };
  return (
    <section data-plan-settings>
      <div className="aw-sec" title="같은 단계로 되돌아가는 반복이 이 횟수를 넘으면 멈춤">반복 상한</div>
      <input type="number" className="aw-num" data-loop-max min={1} max={100} value={n} title="같은 단계로 되돌아가는 반복이 이 횟수를 넘으면 멈춤" aria-label="반복 상한" onChange={(e) => change(e.target.value)} />
      {err && <div className="aw-error" data-plan-err>{err}</div>}
    </section>
  );
}
// 앱 데이터 백업 (G7): GET /api/backup {last, count, dir} · POST (사람만) = 지금 백업. 폴더 열기 = 바탕화면 앱 다리만 (브라우저는 버튼 없음)
const BACKUP_TIP = '하루 한 번 자동 · 최근 7개 · 복원 = 앱을 끄고 이 폴더의 data·home을 제자리에 복사';
const fmtTime = (t) => { const d = new Date(t), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
function BackupSettings({ ME }) {
  const [st, setSt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const open = window.acoraDesktop?.openBackups;
  const load = () => api('GET', '/api/backup').then(setSt).catch(() => {});
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const now = () => { setBusy(true); setErr(''); api('POST', '/api/backup', { as: ME }).then(load).catch((e) => setErr(`백업하지 못했어요 (${e.reason || e.message})`)).finally(() => setBusy(false)); };
  return (
    <section data-backup-settings title={BACKUP_TIP}>
      <div className="aw-sec">백업</div>
      <div className="aw-setrow">
        <span data-backup-last>{st ? (st.last ? fmtTime(st.last) : '없음') : '확인 중…'}</span>
        <button className="aw-btn" data-backup-now disabled={busy} onClick={now}>{busy ? '백업 중…' : '지금 백업'}</button>
        {open && <button className="aw-btn" data-backup-open onClick={() => open()}>백업 폴더 열기</button>}
      </div>
      {err && <div className="aw-error" data-backup-err>{err}</div>}
    </section>
  );
}
// OS 알림 (P6): 나를 기다림·실패만. 이 PC에만 (기본 켬)
// 설정 'AI 엔진' = 첫 실행 창과 같은 엔진 줄 부품 (desktop/engine-rows.js). 다리 = 바탕화면 앱 preload의 acoraDesktop.engines (없으면 = 브라우저, 줄 없음)
function EngineSettings() {
  const box = useRef(null);
  const bridge = window.acoraDesktop?.engines;
  useEffect(() => { if (!bridge) return undefined; const rows = window.AcoraEngineRows.mount(box.current, bridge); return () => rows.destroy(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!bridge) return null;
  return <section data-engine-settings><div className="aw-sec">AI 엔진</div><div ref={box} /></section>;
}
function NotifySettings() {
  const [on, setOn] = useState(notifyOn);
  return (
    <section data-notify-settings>
      <div className="aw-sec">알림</div>
      <label className="aw-check" title="창을 안 보고 있을 때 확인이 필요하거나 실패하면 Windows 알림 · 끝난 대화는 초록 점만">
        <input type="checkbox" data-notify-toggle checked={on} onChange={(e) => { setNotifyOn(e.target.checked); setOn(e.target.checked); if (e.target.checked) askNotifyPermission(); }} />OS 알림
      </label>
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
  return (
    <div className="aw-settings" data-settings>
      <div className="aw-head"><span className="aw-head-title">설정</span></div>
      <div className="aw-settings-body">
        <EngineSettings />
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
        <AiSettings ME={ME} />
        <PlanSettings ME={ME} />
        <BackupSettings ME={ME} />
        <VizSettings ME={ME} />
        <NotifySettings />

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
export function ConvPane({ convId, ME, agents, flash, onOpenProject, onOpenDash, onPromoted, onAssigned, bare = false, placeholder = '무엇이든 맡기세요', via }) {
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
        if ((m.messageId || !m.working || m.plan) && !m.agents) load(); // 한 번만 (plan: 계획 상태가 바뀜 · agents: 하위 agent만 바뀜 = 옆 패널이 읽음)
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
  const [side, setSide] = useSidePanelOpen(); // 채팅 옆 패널 (12-01 E): 열림 = 앱 하나 · 하위 agent 원본 = 서버 conv.agents
  const subAgents = useConvAgents(bare ? null : convId, ME);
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

  const send = async (body, parts = []) => { // 입력칸(Composer): 글 + 첨부 조각 (11-28 S3 shared/parts.mjs)
    const t = String(body || '').trim(); if (!t && !parts.length) return;
    const typed = text; setText('');
    try { await api('POST', `/api/convs/${convId}/messages`, { as: ME, text: t, ...(parts.length ? { parts } : {}), ...(via ? { via } : {}) }); setData((d) => ({ ...d, working: true })); load(); }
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
  const stop = () => api('POST', `/api/convs/${convId}/stop`, { as: ME, ...(data.turn ? { turn: data.turn } : {}) }).then(() => flash('멈췄어요')).catch((e) => flash(`멈추지 못했어요 (${e.message})`));
  const sendPlan = async (plan, fromMsg) => { // fromMsg = 바로 써보기 카드 글 id (11-27)
    try { await api('POST', `/api/convs/${convId}/plan`, { as: ME, plan, ...(fromMsg ? { fromMsg } : {}) }); setMode('text'); load(); }
    catch (err) { flash(err.reason || PLAN_ERR[err.message] || `보내지 못했어요 (${err.message})`); throw err; }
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
  const onOpen = (kind, id, extra) => (kind === 'artifact' ? onOpenDash({ id, projectId: extra?.agentId || agentId }) : null);
  const pending = data.approvals.filter((a) => a.status === 'pending');
  // 진행 중: 한 줄만 바뀜 (LiveLine, 서버 doing). 끝난 단계 목록은 답 위 "단계 N개"(ChatMessage). 대기 중인 말은 맨 아래 흐리게
  const [shown, queued] = splitQueued([...data.messages, ...testMsgs], data.queue);

  return (
    <div className="aw-convwrap" ref={wrapRef} data-conv-view={convId}>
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
          {data.conv && <button className={`aw-side-btn ${side ? 'on' : ''}`} data-side-toggle aria-pressed={side} aria-label="패널" title="패널 (Sub Agent · 아티팩트 · btw)" onClick={() => setSide(!side)}>
            <IconPanelR size={16} />{subAgents.some((a) => a.status === 'running') && <span className="csp-badge" data-side-dot />}</button>}
        </div>}
        <PlanBar conv={data.conv} convId={convId} ME={ME} onStop={stopPlan} onResume={() => planAct('resume').catch(() => {})} queued={data.queue?.length || 0} messages={testMsgs.length ? [...data.messages, ...testMsgs] : data.messages}
          onImport={(plan) => { loadPlanDraft(`conv:${convId}`, plan); setMode('plan'); }} />
        <div className="aw-msgs-scroll">
          <div className="aw-msgs">
            {withAnswered(shown, data.approvals).map((x) => (x.q ? <QuestionCard key={x.q.id} a={x.q} as={ME} flash={flash} onDone={load} />
              : x.m.planStep || x.m.planJudge ? <PlanMsg key={x.m.id} msg={x.m} />
              : x.m.proposal ? <div key={x.m.id} className="aw-msg" data-msg={x.m.id}><ProposalCard msg={x.m} ME={ME} onDone={load} /></div>
              : x.m.wfStart ? <div key={x.m.id} className="aw-msg" data-msg={x.m.id}><WfStart msg={x.m} conv={data.conv} onStart={sendPlan} onEdit={(plan) => { loadPlanDraft(`conv:${convId}`, plan); setMode('plan'); }} /></div>
              : <ChatMessage key={x.m.id} msg={x.m} agentId={agentId} as={ME} onOpen={onOpen} onSaved={() => flash('아티팩트로 저장했어요')} onPanel={setPanel} panelKey={panel?.key} more convId={convId} flash={flash} />))}
            {pending.map((a) => (a.questions?.length ? <QuestionCard key={a.id} a={a} as={ME} flash={flash} onDone={load} /> : <ApprovalCard key={a.id} a={a} as={ME} flash={flash} onDone={load} />))}
            {data.working && <LiveLine data={data} />}
            {data.working && partial && <ChatMessage live msg={{ id: 'partial', authorType: 'agent', text: partial }} agentId={agentId} as={ME} onOpen={onOpen} />}
            <PlanPauseCard conv={data.conv} onContinue={() => planAct('continue')} onRetry={(note) => planAct('retry', { note })} />
            {queued.map((m) => <QueuedMsg key={m.id} msg={m} convId={convId} ME={ME} flash={flash} onDone={load} />)}
            <div ref={end} />
          </div>
        </div>
        <div className="aw-composer-wrap">
          <Composer convId={convId} conv={data.conv} agent={(agents || []).find((a) => a.id === data.conv?.projectId) || null} started={data.messages.length > 0} ME={ME} mode={mode} setMode={setMode} text={text} setText={setText}
            onSend={send} onStop={stop} working={data.working} placeholder={placeholder} inputId={`msg-${convId}`} flash={flash} onChanged={load}
            planEditor={<PlanEditor dkey={`conv:${convId}`} onSend={sendPlan} />} />
        </div>
      </div>
      {panel && <div className="aw-artpanel"><ArtifactBlock key={panel.key} fill title={panel.title} html={panel.html} agentId={agentId} as={ME} onOpen={onOpen} onSaved={() => flash('아티팩트로 저장했어요')} onClose={() => setPanel(null)} /></div>}
      {!bare && side && data.conv && <ChatSidePanel convId={convId} conv={data.conv} ME={ME} agents={subAgents} agentId={agentId} agentName={proj?.name || ''} messages={testMsgs.length ? [...data.messages, ...testMsgs] : data.messages}
        onClose={() => setSide(false)} onOpenDash={onOpenDash} flash={flash} />}
    </div>
  );
}
