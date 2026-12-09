import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './chatSidePanel.css';
import { api, onSse, ago, fullTime, hostOf, stopTask } from './awUtil.js';
import { AiText, splitArtifacts, useArtSrcdoc } from './ChatMessage.jsx';
import { artifactCsp } from '../../shared/blockcsp.mjs';
import { toolWord } from './ApprovalCard.jsx';
import { useAppTheme } from '../widgets/theme.js';
import { IconChart, IconGlobe, IconGrid, IconList, IconX } from './icons.jsx';
import Composer from './Composer.jsx';
import { PlanEditor } from './Plan.jsx';
import { useStickToBottom } from './useStickToBottom.js';
import JumpBottom from './JumpBottom.jsx';
import { partsLabel } from '../../shared/parts.mjs';
import ResizeEdge from './ResizeEdge.jsx';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 채팅 옆 패널 (12-01 E, 시안 https://claude.ai/artifact/PUrjrL9nDcWUUS8YBnJLcX '고친 시안'): 대화 오른쪽 ~400px, 대화를 가리지 않음
 * - Sub Agent 탭 (v14: 도는 줄은 머리 줄에 멈춤 = 대화 멈춤 길 {task}, 엔진 stop_task): 위 = 이 대화의 하위 agent 목록 (3줄까지 보이고 스크롤) · 아래 = 고른 하위 agent의 대화 그대로 (읽기만: 사람이 하위 agent에게 말할 길은 엔진에 없음, 메인 agent만 말함)
 *     원본 = 서버 conv.agents (번역기 agent_* 이벤트, GET /api/convs/:id/agents) 하나
 * - 아티팩트 탭: '이 대화' = 이 대화에서 저장한 것(dashboards[].convId) + 이 대화 답 안 artifact 블록(저장 안 한 것, ChatMessage와 같은 splitArtifacts) · '<agent> agent' = 그 agent의 나머지 (GET /api/projects/:id/dashboards)
 *     목록/갤러리 (기억) · 갤러리 미리보기 = 아티팩트 보기와 같은 격리 iframe을 작게, 보일 때만 · 목록만: 누르면 대화와 같은 여는 길 (답 안 블록 = 대화 옆 아티팩트 창, 저장한 것 = 대화의 acora: 카드와 같이 대화 옆 창, 12-02 T8·v8 X6) · url 줄 = 지구 + 호스트 (v8 X8)
 * - btw 탭 (12-01 G5): Claude Code /btw 입구 (엔진 자체 곁 질문 = session.side). 이 대화를 보고 답함 · 도구 없음 · 메인 대화에 안 남음 · 메인이 일하는 중에도 바로
 *     원본 = 서버 conv.btw (GET/POST /api/convs/:id/btw) 하나 · 입력칸 = Composer lite (+ · workflow · 마이크) · 곁 질문이 없는 엔진(Codex) = 한 줄
 * 열림 상태·보기 방식 = 앱 하나 (localStorage)
 */
const OPEN_KEY = 'acora.chatSidePanel', VIEW_KEY = 'acora.chatSidePanel.view';
const readLs = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const writeLs = (k, v) => { try { localStorage.setItem(k, v); } catch { /* 저장소 못 씀 */ } };

// 열림 상태 (앱 하나): 다른 대화 창에도 같은 값
export function useSidePanelOpen() {
  const [open, setOpen] = useState(() => readLs(OPEN_KEY, '0') === '1');
  useEffect(() => { const on = (e) => setOpen(!!e.detail); window.addEventListener('acora:side-panel', on); return () => window.removeEventListener('acora:side-panel', on); }, []);
  const set = useCallback((v) => { writeLs(OPEN_KEY, v ? '1' : '0'); window.dispatchEvent(new CustomEvent('acora:side-panel', { detail: !!v })); }, []);
  return [open, set];
}

// 이 대화의 하위 agent (서버 conv.agents). SSE CONV_UPDATED {agents:true} 때 다시 읽음
export function useConvAgents(convId, ME) {
  const [agents, setAgents] = useState([]);
  const load = useCallback(() => { if (!convId) return; api('GET', `/api/convs/${convId}/agents?as=${encodeURIComponent(ME)}`).then((d) => setAgents(d.agents || [])).catch(() => {}); }, [convId, ME]);
  useEffect(() => { setAgents([]); load(); }, [load]);
  useEffect(() => onSse((m) => { if (m.type === 'CONV_UPDATED' && m.convId === convId && m.agents) load(); }), [convId, load]);
  return agents;
}

const ST_WORD = { running: t('chatSidePanel.status.running'), done: t('common.done'), failed: t('common.failed'), stopped: t('chatSidePanel.status.stopped') };
const took = (a) => {
  if (a.status !== 'done' || !a.endedAt) return ST_WORD[a.status] || '';
  const s = Math.max(0, Math.round((Date.parse(a.endedAt) - Date.parse(a.startedAt)) / 1000));
  return s < 60 ? t('chatSidePanel.duration.seconds', { s }) : t('chatSidePanel.duration.minSec', { v: Math.floor(s / 60), padStart: String(s % 60).padStart(2, '0') });
};
const Dot = ({ status }) => <span className={`csp-dot ${status}`} data-agent-dot={status} aria-label={ST_WORD[status] || ''} title={ST_WORD[status] || ''} />;

function AgentsTab({ agents, onOpen, ME, convId, flash }) {
  const [sel, setSel] = useState(null);
  const cur = agents.find((a) => a.id === sel) || [...agents].reverse().find((a) => a.status === 'running') || agents[agents.length - 1] || null;
  const [scrollBox, toBottom, stuck] = useStickToBottom(); // 맨 아래에 붙어 있을 때만 따라감 (v4 R1)
  useEffect(() => { toBottom(); }, [cur?.id, toBottom]); // 다른 Sub Agent = 맨 아래부터
  if (!agents.length) return <div className="csp-empty" data-agents-empty>{t('chatSidePanel.agents.none')}</div>;
  return (
    <>
      <div className="csp-agl" data-agent-list>
        {agents.map((a) => (
          <button key={a.id} className={`csp-agr ${cur?.id === a.id ? 'on' : ''}`} data-agent-row={a.id} aria-pressed={cur?.id === a.id} title={a.description} onClick={() => setSel(a.id)}>
            <Dot status={a.status} />
            <span className="csp-agr-tx"><b>{a.type || a.description}</b>{a.type && <span>{a.description}</span>}</span>
            <span className="csp-agr-m">{took(a)}</span>
          </button>
        ))}
      </div>
      {cur && <>
        <div className="csp-agh" data-agent-title>
          <span className="csp-agh-k">{t('chatSidePanel.agents.chat')}</span><b className="aw-ellipsis">{cur.description}</b><span className="csp-gap" />
          <span className="csp-agh-m">{[cur.type, ST_WORD[cur.status]].filter(Boolean).join(' · ')}</span>
          {cur.status === 'running' && <button type="button" className="ib csp-ib" data-agent-stop={cur.id} aria-label={t('chatSidePanel.status.stopped')} title={t('chatSidePanel.status.stopped')}
            onClick={() => stopTask(convId, ME, cur.id).then((d) => { if (!d?.stopped) flash?.(t('chatSidePanel.agents.stopFail')); }).catch((e) => flash?.(t('chatSidePanel.agents.stopFailReason', { v: e.reason || e.message })))}><span className="cmp-stop" /></button>}
        </div>
        <div className="csp-tr" ref={scrollBox} data-agent-transcript aria-label={t('chatSidePanel.agents.transcriptLabel', { description: cur.description })}>
          {cur.prompt && <div className="csp-me">{cur.prompt}</div>}
          {(cur.messages || []).flatMap((m, i) => m.blocks.map((b, j) => {
            const k = `${i}:${j}`;
            if (b.type === 'text') return m.role === 'user' ? <div key={k} className="csp-me">{b.text}</div> : <div key={k} className="csp-ai cm-md"><AiText text={b.text} onOpen={onOpen} as={ME} /></div>;
            if (b.type === 'tool') return <div key={k} className="csp-tool" data-agent-tool><b>{toolWord(b.name)}</b><span className="aw-ellipsis" title={b.input}>{b.input}</span></div>;
            if (b.type === 'result') return b.text ? <div key={k} className={`csp-res ${b.isError ? 'err' : ''}`} title={b.text}>{b.text}</div> : null;
            return null;
          }))}
          {cur.status === 'running' && <div className="csp-tool live"><Dot status="running" /></div>}
        </div>
        <JumpBottom stuck={stuck} working={cur.status === 'running'} onClick={toBottom} />
      </>}
    </>
  );
}

// 작은 미리보기: 보일 때만 그림 (IntersectionObserver). 저장한 것 = /raw (아티팩트 보기와 같은 응답·CSP) · 저장 안 한 것 = 대화 속 블록과 같은 srcdoc
function Thumb({ item, ME }) {
  const box = useRef(), [seen, setSeen] = useState(false), theme = useAppTheme();
  useEffect(() => {
    const el = box.current; if (!el || seen) return undefined;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setSeen(true); });
    io.observe(el); return () => io.disconnect();
  }, [seen]);
  const srcdoc = useArtSrcdoc(item.html ?? '');
  const csp = useMemo(() => artifactCsp(window.location.origin), []);
  return (
    <div className="csp-thumb" ref={box} data-thumb={seen ? 'on' : 'off'}>
      {item.kind === 'url' ? <IconGlobe size={22} />
        : seen && (item.dash
          ? <iframe title={item.title} tabIndex={-1} sandbox="allow-scripts" src={`/api/dashboards/${item.dash.id}/raw?as=${encodeURIComponent(ME)}&theme=${theme}`} />
          : <iframe title={item.title} tabIndex={-1} sandbox="allow-scripts" csp={csp} srcDoc={srcdoc} />)}
    </div>
  );
}

// 아티팩트 목록/갤러리 공통 부품 (채팅 옆 패널 · agent 화면 아티팩트 칸). 고른 보기 = 자리마다 localStorage 키 하나
export function useArtView(key) {
  const [view, setViewS] = useState(() => (readLs(key, 'list') === 'gallery' ? 'gallery' : 'list'));
  const setView = (v) => { writeLs(key, v); setViewS(v); };
  return [view, setView];
}
export function ArtViewToggle({ view, setView }) {
  return (
    <span className="csp-vt">
      <button className={`ib ${view === 'list' ? 'on' : ''}`} data-art-viewmode="list" aria-pressed={view === 'list'} aria-label={t('chatSidePanel.view.listLabel')} title={t('chatSidePanel.view.list')} onClick={() => setView('list')}><IconList size={14} /></button>
      <button className={`ib ${view === 'gallery' ? 'on' : ''}`} data-art-viewmode="gallery" aria-pressed={view === 'gallery'} aria-label={t('chatSidePanel.view.galleryLabel')} title={t('chatSidePanel.view.gallery')} onClick={() => setView('gallery')}><IconGrid size={14} /></button>
    </span>
  );
}
// 갤러리 카드 하나 = 버튼 하나. item = { key, title, kind?, dash?, html?, at }. 나머지 속성(data-*)은 그대로 붙음
export function ArtCard({ item, ME, onClick, ...rest }) {
  return <button className="csp-card" title={item.title} onClick={onClick} {...rest}><Thumb item={item} ME={ME} /><span className="csp-cn"><span className="aw-ellipsis">{item.title}</span><span className="csp-meta" title={fullTime(item.at)}>{ago(item.at)}</span></span></button>;
}

function ArtifactsTab({ convId, ME, agentId, agentName, messages, dashes, onOpen, onPanel }) {
  const [view, setView] = useArtView(VIEW_KEY);
  const blocks = useMemo(() => messages.filter((m) => m.authorType === 'agent').flatMap((m) => splitArtifacts(m.text).map((p, i) => (p.art ? { key: `${m.id}:${i}`, title: p.art.title, html: p.art.html, at: m.createdAt } : null)).filter(Boolean)), [messages]);
  const fromDash = (x) => ({ key: x.id, title: x.title, kind: x.kind, dash: x, at: x.updatedAt });
  const here = [...dashes.filter((x) => x.convId === convId).map(fromDash), ...blocks];
  const rest = dashes.filter((x) => x.convId !== convId).map(fromDash);
  const all = [...here, ...rest];
  // 여는 길 = 대화와 같은 손잡이 (12-02 T8): 답 안 블록 = 대화 옆 아티팩트 창(onPanel, 대화 카드와 같은 key) · 저장한 것 = 대화의 acora: 카드(onOpen → 대화 옆 창, v8 X6)
  const pick = (x) => (x.dash ? onOpen('artifact', x.dash.id, { agentId }) : onPanel({ key: x.key, title: x.title, html: x.html }));
  const group = (label, items, gid) => items.length > 0 && (
    <div className="csp-grp" data-art-group={gid}>
      <div className="csp-lbl">{label}</div>
      {view === 'gallery'
        ? <div className="csp-grid">{items.map((x) => <ArtCard key={x.key} item={x} ME={ME} data-art-item={x.key} onClick={() => pick(x)} />)}</div>
        : items.map((x) => <button key={x.key} className="csp-ar" data-art-item={x.key} title={x.title} onClick={() => pick(x)}><span className="csp-ic">{x.kind === 'url' ? <IconGlobe size={14} /> : <IconChart size={14} />}</span><span className="aw-ellipsis">{x.title}</span>{x.kind === 'url' && <span className="uv-host" data-art-host>{hostOf(x.dash.url)}</span>}<span className="csp-meta" title={fullTime(x.at)}>{ago(x.at)}</span></button>)}
    </div>
  );
  return (
    <div className="csp-pb">
      <div className="csp-lh">
        <span className="csp-gap" />
        <ArtViewToggle view={view} setView={setView} />
      </div>
      {!all.length && <div className="csp-empty" data-arts-empty>{t('chatSidePanel.arts.none')}</div>}
      {group(t('chatSidePanel.arts.thisChat'), here, 'conv')}
      {agentId && group(`${agentName} agent`, rest, 'agent')}
    </div>
  );
}

// 이 대화 agent의 아티팩트 (기존 GET /api/projects/:id/dashboards). 저장·지우기 알림(DASHBOARD_UPDATED·DOMAIN_MUTATED) 때 다시 읽음
function useDashes(agentId, ME) {
  const [list, setList] = useState([]);
  const load = useCallback(() => { if (!agentId) { setList([]); return; } api('GET', `/api/projects/${agentId}/dashboards?as=${encodeURIComponent(ME)}`).then((d) => setList(Array.isArray(d) ? d : [])).catch(() => {}); }, [agentId, ME]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => onSse((m) => { if ((m.type === 'DASHBOARD_UPDATED' && m.projectId === agentId) || (m.type === 'DOMAIN_MUTATED' && /DASHBOARD/.test(m.mutation || ''))) load(); }), [agentId, load]);
  return list;
}

// 이 대화의 btw (서버 conv.btw). SSE CONV_UPDATED {btw:true} 때 다시 읽음 · side = 이 대화 엔진에 곁 질문이 있나
function useBtw(convId, ME) {
  const [st, setSt] = useState({ list: [], side: true });
  const load = useCallback(() => { if (!convId) return; api('GET', `/api/convs/${convId}/btw?as=${encodeURIComponent(ME)}`).then((d) => setSt({ list: d.btw || [], side: d.side !== false })).catch(() => {}); }, [convId, ME]);
  useEffect(() => { setSt({ list: [], side: true }); load(); }, [load]);
  useEffect(() => onSse((m) => { if (m.type === 'CONV_UPDATED' && m.convId === convId && m.btw) load(); }), [convId, load]);
  return st;
}

function BtwTab({ convId, conv, ME, btw, flash, onOpen }) {
  const [mode, setMode] = useState('text'), [text, setText] = useState('');
  const [scrollBox, toBottom, stuck] = useStickToBottom(); // 맨 아래에 붙어 있을 때만 따라감 (v4 R1)
  if (!btw.side) return <div className="csp-empty" data-btw-none title="Claude Code /btw">{t('chatSidePanel.btw.unsupported')}</div>;
  const ask = async (t_, parts = []) => {
    toBottom();
    try { await api('POST', `/api/convs/${convId}/btw`, { as: ME, text: t_, ...(parts.length ? { parts } : {}) }); setText(''); setMode('text'); }
    catch (e) { flash?.(t('chatSidePanel.btw.sendFail', { v: e.reason || e.message })); throw e; }
  };
  return (
    <>
      <div className="csp-tr" ref={scrollBox} data-btw-list aria-label="btw">
        {btw.list.map((x) => (
          <React.Fragment key={x.id}>
            <div className="csp-me" data-btw-q={x.id}>{x.q}{x.parts?.length > 0 && <span className="csp-parts">{partsLabel(x.parts)}</span>}</div>
            {x.status === 'done' ? <div className="csp-ai cm-md" data-btw-a={x.id}><AiText text={x.a} onOpen={onOpen} as={ME} /></div>
              : x.status === 'failed' ? <div className="csp-res err" data-btw-a={x.id} title={x.error}>{x.error}</div>
              : <div className="csp-tool live" data-btw-a={x.id}><Dot status="running" /></div>}
          </React.Fragment>
        ))}
      </div>
      <JumpBottom stuck={stuck} working={btw.list.some((x) => x.status !== 'done' && x.status !== 'failed')} onClick={toBottom} />
      <div className="csp-cmp">
        <Composer lite convId={convId} conv={conv} ME={ME} mode={mode} setMode={setMode} text={text} setText={setText} placeholder="btw" flash={flash}
          onSend={(t, parts) => { ask(t, parts).catch(() => {}); }} inputId={`btw-${convId}`}
          planEditor={<PlanEditor dkey={`btw:${convId}`} onSend={(plan) => ask('', [{ type: 'workflow', plan }])} />} />
      </div>
    </>
  );
}

export default function ChatSidePanel({ convId, conv, ME, agents, agentId, agentName, messages, onClose, onOpen, onPanel, flash }) {
  const [tab, setTab] = useState('btw'); // v10 A1: 열면 btw 먼저 (pickle 메모 3)
  const dashes = useDashes(agentId, ME), btw = useBtw(convId, ME);
  const nArts = dashes.length + messages.filter((m) => m.authorType === 'agent').reduce((n, m) => n + splitArtifacts(m.text).filter((p) => p.art).length, 0);
  return (
    <aside className="csp" data-side-panel aria-label={t('chatSidePanel.panelLabel')}>
      <ResizeEdge name="csp" cssVar="--panel-w" min={400} grow=".aw-chat" label={t('chatSidePanel.panelWidth')} />
      <div className="csp-pt" role="tablist">
        <button className={`csp-tab ${tab === 'btw' ? 'on' : ''}`} role="tab" aria-selected={tab === 'btw'} data-side-tab="btw" title={t('chatSidePanel.btw.tip')} onClick={() => setTab('btw')}>btw{btw.side && <span className="csp-n">{btw.list.length}</span>}</button>
        <button className={`csp-tab ${tab === 'arts' ? 'on' : ''}`} role="tab" aria-selected={tab === 'arts'} data-side-tab="arts" onClick={() => setTab('arts')}>{t('chatSidePanel.tab.artifacts')}<span className="csp-n">{nArts}</span></button>
        <button className={`csp-tab ${tab === 'agents' ? 'on' : ''}`} role="tab" aria-selected={tab === 'agents'} data-side-tab="agents" onClick={() => setTab('agents')}>Sub Agent <span className="csp-n">{agents.length}</span></button>
        <span className="csp-gap" />
        <button className="ib csp-ib" data-side-close aria-label={t('common.close')} title={t('common.close')} onClick={onClose}><IconX size={14} /></button>
      </div>
      {tab === 'agents' ? <AgentsTab agents={agents} onOpen={onOpen} ME={ME} convId={convId} flash={flash} />
        : tab === 'btw' ? <BtwTab convId={convId} conv={conv} ME={ME} btw={btw} flash={flash} onOpen={onOpen} />
        : <ArtifactsTab convId={convId} ME={ME} agentId={agentId} agentName={agentName} messages={messages} dashes={dashes} onOpen={onOpen} onPanel={onPanel} />}
    </aside>
  );
}
