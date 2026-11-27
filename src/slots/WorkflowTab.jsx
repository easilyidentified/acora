import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, q, when, onSse, uiHeaders } from './awUtil.js';
import FlowEditor from './FlowEditor.jsx';
import RunHistory from './RunHistory.jsx';
import PanelChat from './PanelChat.jsx';
import ApprovalCard from './ApprovalCard.jsx';
import { IconChat, IconCheck, IconX, IconAgent, IconPin, IconMove } from './icons.jsx';
import { josa } from './nodeCatalog.js';
import { wfPorts, validateWorkflow, WF_TYPES, startsDetached } from '../../shared/workflow.mjs';
import './workflowExtra.css';

/**
 * Workflow 탭 (블록규격 12절): 머리(이름 · 켜기 · 편집기/실행 기록 · 대화 · 실행 지우기 · 지금 실행 · 저장) + 연결 편집(FlowEditor 공용) + 오른쪽 '대화'(PanelChat)
 * 오른쪽 대화 = 이 Workflow agent의 일반 대화 (docs/specs/batch-night-1.md [가]). 패널별 마지막 대화 localStorage acora.panelConv.wf.<id>, 보내는 말마다 ctx {kind:'wf', id}
 *   AI가 workflow_update로 저장 → SSE → 다시 읽음. 저장 안 한 편집이 있으면 덮지 않고 패널에 한 줄 [data-wf-conflict]: 덮어쓰기[data-wf-overwrite](서버 것 불러옴) / 취소[data-wf-keep](내 편집 유지)
 *   옛 Workflow 대화(wfchat) 기록은 파일만 남고 화면에 안 보임
 * 실행 기록 보기 = RunHistory (+ 결과 파일). '편집기에서 고치기' = 그 실행의 값으로 노드 창의 받은 것·내놓은 것을 채움
 * 실행은 서버가 함 (화면이 닫혀 있어도 예약 실행). 이 화면은 편집·기록 보기만
 * 머리 아이콘: 고정(PUT /api/pins kind 'wf') · agent 옮기기(PUT /api/workflows/:id {agentId}) · 대화 · 실행 지우기
 * Workflow 지우기는 agent 화면 Workflow 목록 줄의 '…' 메뉴 (ProjectPage). 지워지면 SSE → load 404 → onGone으로 탭 닫힘
 * 실행 지우기 = 화면 상태만: localStorage acora.wfCleared = { [wfId]: ISO }. 그 전에 끝난 실행은 편집기(캔버스 표시·노드 창)에 안 보임
 *   실행 기록(서버)·노드 마지막 입력 파일은 그대로. 새 실행·단계 실행이 오면 다시 보임
 * 명령 실행 승인: 서버 GET의 workflow.approval = { 노드id: {ok:true, at}|false } (저장된 명령·폴더의 지문이 승인한 것과 같은지)
 *   + 편집 중인 노드의 cmd·cwd가 저장된 것과 같아야 승인됨 (고치면 바로 '승인 필요'). 승인 = POST /api/workflows/:id/approve {as, node}
 *   저장 안 한 편집이 있으면 먼저 저장 (서버는 저장된 노드의 명령을 승인함)
 * agent 단계 도구 승인: 실행 중 승인 대기(GET /api/approvals?as=&workflowId=)가 있으면 편집기 위 띠(.wf-apv-band[data-wf-approvals])에 승인 메시지(ApprovalCard)
 *   + 실행 기록 맨 위에 '승인 대기' 줄(status 'waiting', 실행 기록 탭 이름에도). SSE DOMAIN_MUTATED APPROVAL_* · WORKFLOW_RUN으로 다시 읽음
 *   시험 고리 (localStorage 'acora.test' === '1'): window 'acora:test-wf-approvals' {workflowId, approvals} → 띠 흉내 (진짜 claude 없이)
 */
const PALETTE = Object.fromEntries(WF_TYPES.map((t) => [t, {}])); // 넣을 수 있는 종류 (처음 설정은 단계 고르기 항목의 preset)
const kb = (n) => (n < 1024 ? `${n} B` : `${Math.ceil(n / 1024)} KB`);
const fmtAt = (iso) => { const d = new Date(iso), p = (x) => String(x).padStart(2, '0'); return isNaN(d) ? '' : `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
const CHAT_KEY = 'acora.wfChat';
const CLEAR_KEY = 'acora.wfCleared';
const clearedMap = () => { try { return JSON.parse(localStorage.getItem(CLEAR_KEY) || '{}') || {}; } catch { return {}; } };
const IconErase = ({ size = 15 }) => (
  <svg className="ic" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 20h12" /><path d="M5.5 14.5l8-8a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L12 18H9z" /><line x1="9.5" y1="10.5" x2="14.5" y2="15.5" /></svg>
);

// 실행 하나 → 노드별 마지막 단계 (실행되지 않은 노드 = 건너뜀). at = 그 실행 시각 (노드 창 칸 머리)
function stepsOf(r, flow) {
  if (!r || !flow) return {};
  const m = {}; for (const s of r.steps || []) m[s.node] = { at: r.at, ...s };
  for (const n of flow.nodes) if (!m[n.id] && !(n.type.startsWith('trigger.') && (r.steps || []).some((s) => s.type.startsWith('trigger.')))) m[n.id] = { status: 'skipped', type: n.type };
  return m;
}

export default function WorkflowTab({ id, ME, flash, projects, onChanged, onPins, onGone }) {
  const [w, setW] = useState(null);
  const [ver, setVer] = useState(0); // 편집기 다시 그리기 (서버 쪽 연결도가 바뀌었을 때)
  const known = useRef('');
  const edApi = useRef(null); // 편집기: { isDirty() }
  const [view, setView] = useState('edit'); // 'edit' 편집기 | 'runs' 실행 기록 (편집 중인 연결도는 그대로 둠)
  const [panel, setPanel] = useState('runs'); // 실행 기록 보기 안: 'runs' | 'files'
  const [runs, setRuns] = useState({ runs: [], running: false });
  const [stepLive, setStepLive] = useState(null); // '이 단계만 실행' 중 노드 상태 (runId 없는 WORKFLOW_STEP, 단계 실행이 끝나면 null)
  const [live, setLive] = useState(null); // 도는 실행의 노드별 상태 { 노드id: { status: 'running'|'ok'|'error', ms } } (SSE WORKFLOW_STEP, 실행 끝나면 null)
  const [selRun, setSelRun] = useState(null);
  const [debugRun, setDebugRun] = useState(null); // '편집기에서 고치기'로 고른 실행 (없으면 마지막 실행)
  const [files, setFiles] = useState({ files: [], dir: '' });
  const [name, setName] = useState('');
  const [chat, setChat] = useState(() => { try { return localStorage.getItem(CHAT_KEY); } catch { return null; } }); // '1' 열림 · '0' 닫힘 · null 처음(비어 있으면 열림)
  const [pinned, setPinned] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const moveRef = useRef(null);
  const [cleared, setCleared] = useState(() => clearedMap()[id] || ''); // 실행 지우기 시각
  const [apvs, setApvs] = useState([]); // 이 Workflow의 도구 승인 대기
  const [conflict, setConflict] = useState(null); // 저장 안 한 편집 중 서버 연결도가 바뀜: 그 연결도 JSON
  const saving = useRef(false); // 내 저장 중에 온 SSE는 바뀜으로 보지 않음

  const load = useCallback(() => api('GET', `/api/workflows/${id}?${q(ME)}`).then((d) => {
    setW(d.workflow); setName(d.workflow.name);
    const k = JSON.stringify(d.workflow.flow);
    if (k === known.current || saving.current) return;
    const ed = edApi.current;
    if (ed?.isDirty?.() && JSON.stringify(ed.getFlow?.() || null) !== k) { setConflict(k); return; } // 내 편집을 덮지 않음 → 패널 한 줄
    known.current = k; setConflict(null); setVer((v) => v + 1);
  }).catch((e) => { if (e.status === 404 || e.status === 403) onGone(); }), [id, ME]); // eslint-disable-line react-hooks/exhaustive-deps
  const loadRuns = useCallback(() => api('GET', `/api/workflows/${id}/runs?${q(ME)}`).then((d) => { setRuns(d); if (!d.running) setLive(null); }).catch(() => {}), [id, ME]); // 서버가 안 돈다 하면 도는 표시도 끔 (끝 알림을 놓쳤을 때)
  const loadApvs = useCallback(() => api('GET', `/api/approvals?${q(ME)}&workflowId=${encodeURIComponent(id)}`).then((d) => setApvs(d.approvals || [])).catch(() => {}), [id, ME]);
  const loadFiles = useCallback(() => api('GET', `/api/workflows/${id}/files?${q(ME)}`).then(setFiles).catch(() => {}), [id, ME]);
  const pinsIn = (d) => setPinned((d?.pins || []).some((p) => p.kind === 'wf' && p.id === id));
  const loadPins = useCallback(() => api('GET', `/api/pins?${q(ME)}`).then(pinsIn).catch(() => {}), [id, ME]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); loadRuns(); loadPins(); loadApvs(); }, [load, loadRuns, loadPins, loadApvs]);
  useEffect(() => {
    let on = false; try { on = localStorage.getItem('acora.test') === '1'; } catch { /* 저장소 못 씀 */ }
    if (!on) return undefined;
    const h = (e) => { if (e.detail?.workflowId === id && Array.isArray(e.detail.approvals)) setApvs(e.detail.approvals); };
    window.addEventListener('acora:test-wf-approvals', h); return () => window.removeEventListener('acora:test-wf-approvals', h);
  }, [id]);
  useEffect(() => {
    if (!moveOpen) return undefined;
    const down = (e) => { if (!moveRef.current?.contains(e.target)) setMoveOpen(false); };
    const key = (e) => { if (e.key === 'Escape') setMoveOpen(false); };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [moveOpen]);
  useEffect(() => { if (!live) return undefined; const t = setInterval(loadRuns, 15000); return () => clearInterval(t); }, [live, loadRuns]); // 끝 알림을 놓쳐도 15초 안에 맞춤
  useEffect(() => onSse((m) => {
    if (m.type === 'SSE_OPEN') { setLive(null); setStepLive(null); loadRuns(); loadApvs(); } // (재)연결: 끊긴 동안 놓친 실행 알림 → 상태 비우고 다시 읽음 (15초 확인은 보조로 둠)
    if (m.type === 'PINS_UPDATED') { if (Array.isArray(m.pins)) pinsIn(m); else loadPins(); }
    if (m.type === 'DOMAIN_MUTATED' && m.mutation === 'WORKFLOWS_UPDATED' && m.entity?.id === id) load();
    if (m.type === 'WORKFLOW_RUN' && m.workflowId === id) { loadRuns(); loadApvs(); if (m.status !== 'running') loadFiles(); setLive((x) => (m.status === 'running' ? x || {} : null)); }
    if (m.type === 'WORKFLOW_STEP' && m.workflowId === id && !m.runId) setStepLive((x) => ({ ...(x || {}), [m.node]: { status: m.state === 'run' ? 'running' : m.state, ...(m.ms !== undefined ? { ms: m.ms } : {}) } }));
    if (m.type === 'WORKFLOW_STEP' && m.workflowId === id && m.runId) setLive((x) => ({ ...(x || {}), [m.node]: { status: m.state === 'run' ? 'running' : m.state, ...(m.ms !== undefined ? { ms: m.ms } : {}) } }));
    if (m.type === 'DOMAIN_MUTATED' && /^APPROVAL_/.test(m.mutation || '')) loadApvs();
  }), [id, load, loadRuns, loadFiles, loadPins, loadApvs]); // eslint-disable-line react-hooks/exhaustive-deps

  const put = async (body) => { const d = await api('PUT', `/api/workflows/${id}`, { as: ME, ...body }); setW(d.workflow); if (d.workflow && !('approval' in d.workflow)) load(); onChanged(); return d; }; // 승인 상태(approval)는 GET에만 있으면 다시 읽음
  const rename = () => { const n = name.trim(); if (n && n !== w.name) put({ name: n }).catch((e) => flash(`이름을 바꾸지 못했어요 (${e.message})`)); };
  const toggle = () => put({ enabled: !w.enabled }).then((d) => flash(d.workflow.enabled ? '예약을 켰어요' : '예약을 껐어요')).catch((e) => flash(`바꾸지 못했어요 (${e.message})`));
  const runNow = async () => {
    try { await api('POST', `/api/workflows/${id}/run`, { as: ME }); setDebugRun(null); loadRuns(); flash('실행을 시작했어요'); }
    catch (e) { flash(e.message === 'ALREADY_RUNNING' ? '이미 실행 중이에요' : `실행하지 못했어요 (${e.message})`); }
  };
  const togglePin = () => api('PUT', '/api/pins', { as: ME, kind: 'wf', id, pinned: !pinned }).then((d) => { pinsIn(d); onPins?.(d.pins); }).catch(() => flash('고정하지 못했어요'));
  const moveTo = async (a) => {
    setMoveOpen(false);
    try { await put({ agentId: a.id }); flash(`${a.name}${josa(a.name, '으로/로')} 옮겼어요`); } catch (e) { flash(`옮기지 못했어요 (${e.message})`); }
  };
  const clearRuns = () => {
    const at = new Date().toISOString();
    try { localStorage.setItem(CLEAR_KEY, JSON.stringify({ ...clearedMap(), [id]: at })); } catch { /* 저장소 못 씀: 이번 화면만 */ }
    setCleared(at); setDebugRun(null);
  };
  const save = async (flow) => { saving.current = true; try { const d = await put({ flow }); known.current = JSON.stringify(d.workflow.flow); setConflict(null); return d; } finally { saving.current = false; } };
  // 서버 연결도가 바뀐 동안 저장 안 한 편집: 덮어쓰기 = 서버 것 불러옴 · 취소 = 내 편집 유지 (다음 저장이 서버 것을 덮음)
  const takeServer = () => { known.current = conflict; setConflict(null); setVer((v) => v + 1); setDebugRun(null); };
  const keepMine = () => { known.current = conflict; setConflict(null); };
  const runStep = (flow, node, input) => { setStepLive(null); return api('POST', `/api/workflows/${id}/step`, { as: ME, flow, node, ...(input !== undefined ? { input } : {}) }).then((d) => d.run).finally(() => setStepLive(null)); };
  const cancelStep = () => api('POST', `/api/workflows/${id}/step/cancel`, { as: ME }).catch(() => {});
  const rerun = async () => { await runNow(); setSelRun(null); };
  const debugIn = (r) => { setDebugRun(r); setView('edit'); };
  // 노드 설정 양식용: 내 agent·그 agent의 대시보드(웹 주소 대시보드 제외) · 노드 하나 검사(서버와 같은 규칙)
  const approvedMap = w?.approval, savedNodes = w?.flow?.nodes, scriptMap = w?.approvalScripts;
  const approvalOf = useCallback((n) => {
    if (n?.type !== 'command') return null;
    const s = savedNodes?.find((x) => x.id === n.id && x.type === 'command'), c = n.config || {};
    const same = s && (s.config?.cmd || '') === (c.cmd || '') && (s.config?.cwd || '') === (c.cwd || '') && (s.config?.timeoutSec || '') === (c.timeoutSec || ''); // 서버 지문과 같은 칸 (스크립트 내용은 서버가 봄)
    const ap = approvedMap?.[n.id]; // 서버: { ok: true, at } | false (옛 모양 true도 받음)
    return same && (ap === true || ap?.ok === true) ? { state: 'ok', at: ap?.at } : { state: 'need', scripts: same ? scriptMap?.[n.id]?.files || [] : null, detached: same ? !!scriptMap?.[n.id]?.detached : startsDetached(c.cmd) }; // scripts: 승인하면 내용 지문이 들어갈 파일 (저장 안 한 편집이면 null) · detached: 따로 띄우는 프로그램 (스크립트 내용은 서버가 봄)
  }, [approvedMap, savedNodes, scriptMap]);
  const approve = useCallback(async (nodeId) => {
    if (edApi.current?.isDirty?.() && !(await edApi.current.save?.())) throw Object.assign(new Error('NOT_SAVED'), { reason: '저장이 안 돼 승인하지 못했어요.' });
    const d = await api('POST', `/api/workflows/${id}/approve`, { as: ME, node: nodeId }, await uiHeaders());
    if (d.workflow) setW(d.workflow); else await load();
    onChanged();
  }, [id, ME, load]); // eslint-disable-line react-hooks/exhaustive-deps
  const formCtx = useMemo(() => ({ projects, approvalOf, approve, dashboardsOf: (pid) => api('GET', `/api/projects/${pid}?${q(ME)}`).then((d) => (d.dashboards || []).filter((x) => x.kind !== 'url')) }), [projects, ME, approvalOf, approve]);
  // agent·대시보드 노드의 빈 agent는 서버가 저장 때 이 Workflow의 agent로 채움 → 여기서도 같게 보고 검사
  const agentId = w?.agentId;
  const validateNode = useCallback((n) => {
    const m = agentId && (n.type === 'agent' || n.type === 'save.dashboard') && !n.config?.projectId ? { ...n, config: { ...(n.config || {}), projectId: agentId } } : n;
    const r = validateWorkflow({ nodes: [m], edges: [] }); return r.ok ? null : r.reason;
  }, [agentId]);
  // 노드에 보일 마지막 실행: '편집기에서 고치기'로 고른 실행, 없으면 가장 최근 끝난 실행 (실행 지우기 뒤에 끝난 것만)
  const after = (x) => !cleared || Date.parse(x.at) + (x.ms || 0) > Date.parse(cleared);
  const shownRun = debugRun || runs.runs.find((x) => x.status !== 'running' && after(x));
  const lastRun = useMemo(() => live || stepsOf(shownRun, w?.flow), [live, shownRun, w]); // 도는 중엔 이번 실행의 노드 상태만

  // 머리의 '다음 실행': 예약 노드 기준 (앱 서버가 켜져 있을 때만 돎)
  const nextRun = () => {
    const sch = w.flow.nodes.filter((n) => n.type === 'trigger.schedule').map((n) => n.config || {});
    if (!sch.length) return '수동 실행만';
    if (!w.enabled) return '예약 꺼짐';
    const daily = sch.filter((c) => c.mode === 'daily' && /^\d\d:\d\d$/.test(c.at || '')).map((c) => c.at).sort();
    if (daily.length) { const now = new Date(), hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`; const t = daily.find((x) => x > hm); return `다음 실행 ${t ? `오늘 ${t}` : `내일 ${daily[0]}`}`; }
    const wk = sch.find((c) => c.mode === 'weekly' && c.days?.length); if (wk && !daily.length) return `매주 ${wk.days.map((x) => '일월화수목금토'[x]).join('·')} ${wk.at}`;
    const ev = sch.find((c) => c.mode === 'every'); return ev ? `${ev.hours}시간마다` : '예약 있음';
  };

  // 처음 열 때 한 번 정함 (기억한 값 없으면 빈 Workflow만 열림). 초안 적용으로 단계가 생겨도 닫히지 않게
  if (w && chat === null) setChat(w.flow.nodes.length ? '0' : '1');
  if (!w) return <div className="aw-empty">불러오는 중…</div>;
  const chatOpen = chat === '1' || (chat === null && !w.flow.nodes.length) || !!conflict; // 바뀜 한 줄은 패널에 보여야 함
  const setChatOpen = (v) => { setChat(v ? '1' : '0'); try { localStorage.setItem(CHAT_KEY, v ? '1' : '0'); } catch { /* 저장소 못 씀 */ } };
  const head = ({ save: doSave, busy, saved }) => (
    <div className="aw-head wf-head">
      <input className="wf-name" value={name} maxLength={60} aria-label="Automation 이름" onChange={(e) => setName(e.target.value)} onBlur={rename}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.target.blur(); }} />
      <label className={`wf-toggle ${w.enabled ? 'on' : ''}`} title="예약 단계가 정해진 시각에 돌게 함 (앱이 켜져 있을 때만)">
        <input type="checkbox" checked={!!w.enabled} onChange={toggle} /><span className="aw-dot" />{w.enabled ? '켜짐' : '꺼짐'}
      </label>
      <span className="aw-head-meta wf-next">{nextRun()}</span>
      <div className="wf-view" role="tablist" aria-label="보기">
        <button role="tab" aria-selected={view === 'edit'} className={`wf-vbtn wf-view-edit ${view === 'edit' ? 'on' : ''}`} onClick={() => setView('edit')}>편집기</button>
        <button role="tab" aria-selected={view === 'runs'} className={`wf-vbtn wf-view-runs ${view === 'runs' ? 'on' : ''}`} onClick={() => { setView('runs'); loadRuns(); }}>실행 기록{apvs.length ? ' (승인 대기)' : runs.running ? ' (실행 중)' : ''}</button>
      </div>
      {debugRun && view === 'edit' && <span className="wf-debug" data-debug-run title="노드 창에 이 실행의 값이 보임">{fmtAt(debugRun.at)} 실행
        <button className="wf-debug-x" title="마지막 실행으로" onClick={() => setDebugRun(null)}><IconX size={11} /></button></span>}
      <div className="wf-acts">
        <button className={`wf-ib ${pinned ? 'on' : ''}`} data-pin aria-pressed={pinned} title={pinned ? '고정 풀기' : '고정'} onClick={togglePin}><IconPin size={15} /></button>
        <div className="wf-move" ref={moveRef}>
          <button className={`wf-ib ${moveOpen ? 'on' : ''}`} data-move aria-expanded={moveOpen} title="agent 옮기기" onClick={() => setMoveOpen(!moveOpen)}><IconMove size={15} /></button>
          {moveOpen && <div className="wf-menu" role="menu" aria-label="옮길 agent" data-move-menu>
            <div className="wf-menu-h">옮길 agent</div>
            {(projects || []).filter((a) => a.id !== w.agentId).map((a) => <button key={a.id} role="menuitem" data-move-to={a.id} title={a.name} onClick={() => moveTo(a)}><IconAgent size={14} />{a.name}</button>)}
            {!(projects || []).some((a) => a.id !== w.agentId) && <div className="wf-menu-none" title="옮길 agent 없음">–</div>}
          </div>}
        </div>
        <button className={`wf-ib ${chatOpen ? 'on' : ''}`} data-chat-toggle aria-pressed={chatOpen} title="대화" onClick={() => setChatOpen(!chatOpen)}><IconChat size={15} /></button>
        {view === 'edit' && <button className="wf-ib wf-clear" data-clear-runs title="실행 지우기" aria-label="실행 지우기" onClick={clearRuns}><IconErase size={15} /></button>}
        <button className="aw-btn wf-run" disabled={runs.running} onClick={runNow}>{runs.running ? '실행 중…' : '지금 실행'}</button>
        <button className={`aw-btn pri fe-save ${saved ? 'saved' : ''}`} data-saved={saved ? '1' : undefined} disabled={busy} onClick={doSave}>{saved ? <><IconCheck size={13} />저장됨</> : '저장'}</button>
      </div>
    </div>
  );
  // 실행 중 승인 대기: 실행 기록 맨 위에 '승인 대기' 줄 (서버 기록은 실행이 끝나야 남음)
  const waitAt = apvs.find((a) => a.runAt)?.runAt;
  const liveSteps = live ? Object.entries(live).map(([node, v]) => ({ node, type: w.flow.nodes.find((n) => n.id === node)?.type || '', status: v.status === 'running' ? 'running' : v.status, ...(v.ms !== undefined ? { ms: v.ms } : {}), at: new Date().toISOString() })) : [];
  const liveRuns = waitAt && runs.running ? [{ id: 'live', at: waitAt, trigger: 'manual', status: 'waiting', steps: [], ms: 0 }, ...runs.runs]
    : live && runs.running ? [{ id: 'live-run', at: new Date().toISOString(), trigger: 'manual', status: 'running', steps: liveSteps, ms: 0 }, ...runs.runs.filter((x) => x.status !== 'running')] : runs.runs;
  const readOnlyCanvas = (r) => (
    <FlowEditor key={`ro-${r.id}`} id={`ro-${id}`} flow={w.flow} portsOf={wfPorts} palette={PALETTE} readOnly lastRun={stepsOf(r, w.flow)} formCtx={formCtx} />
  );
  const foot = (
    <div className="wf-foot">
      <div className="wf-foot-h">
        <button className={`wf-ftab wf-runsbtn ${panel !== 'files' ? 'on' : ''}`} onClick={() => { setPanel('runs'); loadRuns(); }}>실행 기록</button>
        <button className={`wf-ftab wf-filesbtn ${panel === 'files' ? 'on' : ''}`} onClick={() => { setPanel('files'); loadFiles(); }}>결과 파일</button>
      </div>
      {panel !== 'files' ? (
        <div className="wf-rh">
          <RunHistory runs={liveRuns} flow={w.flow} selectedRunId={selRun} onSelectRun={setSelRun} onRerun={rerun} onDebugInEditor={debugIn} renderCanvas={readOnlyCanvas} />
        </div>
      ) : (
        <div className="wf-runs wf-files">
          <div className="wf-files-h"><span className="aw-muted wf-dir" title={files.dir}>{files.dir}</span>
            <button className="aw-btn" onClick={() => api('POST', `/api/workflows/${id}/files/open`, { as: ME }).catch((e) => flash(`열지 못했어요 (${e.message})`))}>폴더 열기</button></div>
          {!files.files.length && <div className="aw-muted wf-none" title="파일 저장 단계가 만든 파일">없음</div>}
          {files.files.map((f) => (
            <a key={f.name} className="wf-file" href={`/api/workflows/${id}/files/${encodeURIComponent(f.name)}?${q(ME)}`} download={f.name}>
              <span className="aw-ellipsis">{f.name}</span><small className="aw-muted">{kb(f.size)} · {when(f.at)}</small>
            </a>
          ))}
        </div>
      )}
    </div>
  );
  const aside = chatOpen && (
    <aside className="wf-chat" data-wf-chat>
      <PanelChat agentId={w.agentId} ctx={{ kind: 'wf', id }} storeKey={`acora.panelConv.wf.${id}`} ME={ME} flash={flash} placeholder="고칠 점"
        tip="Enter 보내기 · Shift+Enter 줄바꿈 · AI가 고쳐 바로 저장"
        head={<button className="wf-ib" title="접기" aria-label="접기" onClick={() => setChatOpen(false)}><IconX size={13} /></button>}
        banner={conflict && <span className="wf-conflict" data-wf-conflict><span>Automation이 바뀜</span>
          <button className="aw-btn pri" data-wf-overwrite title="저장 안 한 편집을 버리고 바뀐 것을 불러옴" onClick={takeServer}>덮어쓰기</button>
          <button className="aw-btn" data-wf-keep title="내 편집 유지" onClick={keepMine}>취소</button></span>} />
    </aside>
  );
  return (
    <div className={`wf ${chatOpen ? 'wf-chat-on' : ''}`} data-workflow={id}>
      <FlowEditor key={ver} id={id} title="Automation" flow={w.flow} portsOf={wfPorts} palette={PALETTE} apiRef={edApi}
        onSave={save} flash={flash} renderHead={head} footer={view === 'runs' ? foot : null} hideBody={view === 'runs'}
        lastRun={lastRun} liveRun={stepLive} clearKey={cleared} formCtx={formCtx} validateNode={validateNode} onRunStep={runStep} onCancelStep={cancelStep} />
      {aside /* 편집기 밖: 초안 적용으로 편집기를 다시 그려도 대화는 그대로 */}
      {apvs.length > 0 && <div className="wf-apv-band" data-wf-approvals>{apvs.map((a) => <ApprovalCard key={a.id} a={a} as={ME} flash={flash} onDone={loadApvs} />)}</div>}
    </div>
  );
}
