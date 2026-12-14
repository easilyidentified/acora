import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Globe, LayoutGrid, List, Square, X } from 'lucide-react';
import { cn } from 'cn';
import { Tip } from '@/components/Tip';
import { api, onSse, ago, fullTime, hostOf, stopTask } from './awUtil.js';
import { AiText, splitArtifacts, useArtSrcdoc } from './ChatMessage.jsx';
import { artifactCsp } from '../../shared/blockcsp.mjs';
import { toolWord } from './ApprovalCard.jsx';
import { useAppTheme } from '../widgets/theme.js';
import { ToolBtn } from './ArtTools.jsx';
import { ART_FULL } from './ArtWindow.jsx';
import Composer from './Composer.jsx';
import { PlanEditor } from './Plan.jsx';
import { useStickToBottom } from './useStickToBottom.js';
import JumpBottom from './JumpBottom.jsx';
import { partsLabel } from '../../shared/parts.mjs';
import { RightBox, useBoxOpen } from './RightBox.jsx';
import { ModelChip } from './ModelMenu.jsx';
import { useEngines, modelGroups } from './engines.js';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 채팅 옆 패널 (12-01 E · 12-14 T6 시안 v3 ChatSidePanel): 대화 오른쪽 상자 (RightBox, K1), 대화를 가리지 않음. 머리 = 알약 탭 3개(숫자 없음, Sub agent가 도는 중이면 점) · 닫기
 * - Sub agent 탭 (v14: 도는 줄은 머리 줄에 멈춤 = 대화 멈춤 길 {task}, 엔진 stop_task): 위 = 이 대화의 하위 agent 목록 (3줄까지 보이고 스크롤, 줄 = 상태 점 · 설명 · 걸린 시간) · 아래 = 고른 하위 agent의 대화 그대로 (읽기만: 사람이 하위 agent에게 말할 길은 엔진에 없음, 메인 agent만 말함)
 *     원본 = 서버 conv.agents (번역기 agent_* 이벤트, GET /api/convs/:id/agents) 하나
 * - 아티팩트 탭: '이 대화' = 이 대화에서 저장한 것(dashboards[].convId) + 이 대화 답 안 artifact 블록(저장 안 한 것, ChatMessage와 같은 splitArtifacts) · '<agent> agent' = 그 agent의 나머지 (GET /api/projects/:id/dashboards)
 *     줄 = 제목만 (+ url 호스트 · 언제) · 목록/갤러리 (기억) · 갤러리 미리보기 = 아티팩트 보기와 같은 격리 iframe을 작게, 보일 때만 · url 줄 = 지구 + 호스트 (v8 X8)
 *     누르면 이 탭 안에서 그 하나 (S1 B-U2, 시안 ArtsTab: 목록 → 하나, ‹ = 목록). 대화 카드·acora: 카드도 같은 길 (세 번째 칸 없음)
 * - btw 탭 (12-01 G5): Claude Code /btw 입구 (엔진 자체 곁 질문 = session.side). 이 대화를 보고 답함 · 도구 없음 · 메인 대화에 안 남음 · 메인이 일하는 중에도 바로
 *     원본 = 서버 conv.btw (GET/POST /api/convs/:id/btw) 하나 · 입력칸 = Composer lite (+ · workflow · 마이크) · 곁 질문이 없는 엔진(Codex) = 한 줄
 * 열림 상태·고른 탭·보기 방식 = 앱 하나 (localStorage)
 */
const OPEN_KEY = 'acora.chatSidePanel', VIEW_KEY = 'acora.chatSidePanel.view', TAB_KEY = 'acora.chatSidePanel.tab';
const readLs = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const writeLs = (k, v) => { try { localStorage.setItem(k, v); } catch { /* 저장소 못 씀 */ } };

// 열림 상태 · 고른 탭 (앱 하나): 다른 대화 창에도 같은 값. 아티팩트를 열면 대화 화면이 탭을 '아티팩트'로 바꿈
export const useSidePanelOpen = () => useBoxOpen(OPEN_KEY);
export function useSideTab() {
  const [tab, setTabS] = useState(() => { const v = readLs(TAB_KEY, 'btw'); return TABS.some(([k]) => k === v) ? v : 'btw'; }); // 처음 = btw (v10 A1)
  useEffect(() => { const on = (e) => setTabS(e.detail); window.addEventListener('acora:side-tab', on); return () => window.removeEventListener('acora:side-tab', on); }, []);
  const set = useCallback((v) => { writeLs(TAB_KEY, v); window.dispatchEvent(new CustomEvent('acora:side-tab', { detail: v })); }, []);
  return [tab, set];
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
// 걸린 시간 (끝난 것만). 도는 중 = 빈칸 (점이 알려 줌) · 실패·멈춤 = 그 말
const took = (a) => {
  if (a.status === 'running') return '';
  if (a.status !== 'done' || !a.endedAt) return ST_WORD[a.status] || '';
  const s = Math.max(0, Math.round((Date.parse(a.endedAt) - Date.parse(a.startedAt)) / 1000));
  return s < 60 ? t('chatSidePanel.duration.seconds', { s }) : t('chatSidePanel.duration.minSec', { v: Math.floor(s / 60), padStart: String(s % 60).padStart(2, '0') });
};
const Dot = ({ status }) => <span data-k={`${status}`} data-agent-dot={status} aria-label={ST_WORD[status] || ''} role="img"
  className={cn('size-2 shrink-0 rounded-full', status === 'running' ? 'animate-pulse bg-run' : status === 'done' ? 'bg-ok' : status === 'failed' ? 'bg-err' : 'bg-off')} />;
const EMPTY = 'px-4 py-6 text-center text-[13px] text-faint';
const ME_BUBBLE = 'max-w-[88%] self-end rounded-2xl bg-bubble px-3.5 py-2 text-[13.5px] leading-[1.6] whitespace-pre-wrap break-words text-ink';
const AI = 'md-text text-[14px] leading-[1.7] break-words text-ink';
const ROW = 'flex w-full items-center gap-3 rounded-xl px-3 text-left transition-colors snap hover:bg-hover';

function AgentsTab({ agents, onOpen, ME, convId, flash }) {
  const E = useEngines(); // 새 맥락 노드 줄의 모델 칩 (v19 E)
  const [sel, setSel] = useState(null);
  const cur = agents.find((a) => a.id === sel) || [...agents].reverse().find((a) => a.status === 'running') || agents[agents.length - 1] || null;
  const [scrollBox, toBottom, stuck] = useStickToBottom(); // 맨 아래에 붙어 있을 때만 따라감 (v4 R1)
  useEffect(() => { toBottom(); }, [cur?.id, toBottom]); // 다른 Sub agent = 맨 아래부터
  if (!agents.length) return <div className={EMPTY} data-agents-empty>{t('chatSidePanel.agents.none')}</div>;
  return (
    <>
      <div className="flex max-h-[136px] shrink-0 flex-col gap-0.5 overflow-y-auto px-2.5 pt-1 pb-2" data-agent-list>
        {agents.map((a) => (
          <Tip key={a.id} label={[a.type, a.description].filter(Boolean).join(' · ')}>
            <button type="button" data-agent-row={a.id} aria-pressed={cur?.id === a.id} onClick={() => setSel(a.id)} className={cn(ROW, 'shrink-0 aria-pressed:bg-sel', a.node ? 'h-[52px]' : 'h-10')}>
              <Dot status={a.status} />
              {a.node ? <span className="flex min-w-0 flex-1 flex-col" data-agent-node={a.node.n}><b className="truncate text-[14px] font-normal text-ink">{a.description}</b><span className="flex min-w-0 items-center gap-1 truncate text-[12px] text-faint">{t('chatSidePanel.agents.nodeStep', { n: a.node.n })} · <ModelChip small groups={modelGroups(E, a.node.engine)} engine={a.node.engine} model={a.node.model || ''} effort={a.node.effort || ''} /></span></span>
                : <span className="min-w-0 flex-1 truncate text-[14px] text-ink">{a.description || a.type}</span>}
              <span data-k="csp-agr-m" className="shrink-0 text-[12px] text-faint tabular-nums">{took(a)}</span>
            </button>
          </Tip>
        ))}
      </div>
      {cur && <div className="relative mx-2.5 mb-2.5 flex min-h-0 flex-1 flex-col rounded-xl bg-tint">
        <div className="flex h-11 shrink-0 items-center gap-2 pr-2 pl-4" data-agent-title>
          <Tip label={[cur.type, cur.description].filter(Boolean).join(' · ')}><b className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-ink">{cur.description}</b></Tip>
          {cur.node && <ModelChip small groups={modelGroups(E, cur.node.engine)} engine={cur.node.engine} model={cur.node.model || ''} effort={cur.node.effort || ''} data-agent-chip />}
          {cur.status === 'running' && <ToolBtn data-agent-stop={cur.id} label={t('chatSidePanel.agents.stop')} className="text-ink-2"
            onClick={() => stopTask(convId, ME, cur.id).then((d) => { if (!d?.stopped) flash?.(t('chatSidePanel.agents.stopFail')); }).catch((e) => flash?.(t('chatSidePanel.agents.stopFailReason', { v: e.reason || e.message })))}><Square className="size-2.5! fill-current" /></ToolBtn>}
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4" ref={scrollBox} data-agent-transcript aria-label={t('chatSidePanel.agents.transcriptLabel', { description: cur.description })}>
          {cur.prompt && <div data-k="csp-me" className={ME_BUBBLE}>{cur.prompt}</div>}
          {(cur.messages || []).flatMap((m, i) => m.blocks.map((b, j) => {
            const k = `${i}:${j}`;
            if (b.type === 'text') return m.role === 'user' ? <div key={k} data-k="csp-me" className={ME_BUBBLE}>{b.text}</div> : <div key={k} data-k="csp-ai cm-md" className={AI}><AiText text={b.text} onOpen={onOpen} as={ME} /></div>;
            if (b.type === 'tool') return <div key={k} className="flex min-w-0 items-center gap-2 text-[12.5px] text-sub" data-agent-tool><b className="shrink-0 font-semibold text-ink-2">{toolWord(b.name)}</b><Tip label={b.input}><span className="min-w-0 truncate">{b.input}</span></Tip></div>;
            if (b.type === 'result') return b.text ? <Tip key={k} label={b.text}><div data-k={`${b.isError ? 'err' : ''}`} className={cn('-mt-2 truncate pl-3 text-[12.5px] [box-shadow:inset_1.5px_0_0_var(--a-sel)]', b.isError ? 'text-err' : 'text-faint')}>{b.text}</div></Tip> : null;
            return null;
          }))}
          {cur.status === 'running' && <div data-k="live"><Dot status="running" /></div>}
        </div>
        <JumpBottom stuck={stuck} working={cur.status === 'running'} onClick={toBottom} />
      </div>}
    </>
  );
}

// 작은 미리보기: 보일 때만 그림 (IntersectionObserver). 저장한 것 = /raw (아티팩트 보기와 같은 응답·CSP) · 저장 안 한 것 = 대화 속 블록과 같은 srcdoc
// className = 틀 모양 바꾸기 · third = 1/3로 줄임 (라이브러리 카드 표지, 시안 Library Card)
export function Thumb({ item, ME, className, third = false }) {
  const box = useRef(), [seen, setSeen] = useState(false), theme = useAppTheme();
  useEffect(() => {
    const el = box.current; if (!el || seen) return undefined;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setSeen(true); });
    io.observe(el); return () => io.disconnect();
  }, [seen]);
  const srcdoc = useArtSrcdoc(item.html ?? '');
  const csp = useMemo(() => artifactCsp(window.location.origin), []);
  const FRAME = cn('pointer-events-none absolute top-0 left-0 origin-top-left border-0 bg-white', third ? 'h-[300%] w-[300%] scale-[.3333]' : 'h-[400%] w-[400%] scale-25');
  return (
    <div data-k="csp-thumb" className={cn('relative grid h-24 place-items-center overflow-hidden bg-box text-faint', className)} ref={box} data-thumb={seen ? 'on' : 'off'}>
      {item.kind === 'url' ? <Globe className="size-[22px]" strokeWidth={1.6} />
        : seen && (item.dash
          ? <iframe className={FRAME} title={item.title} tabIndex={-1} sandbox="allow-scripts" src={`/api/dashboards/${item.dash.id}/raw?as=${encodeURIComponent(ME)}&theme=${theme}`} />
          : <iframe className={FRAME} title={item.title} tabIndex={-1} sandbox="allow-scripts" csp={csp} srcDoc={srcdoc} />)}
    </div>
  );
}

// 아티팩트 목록/갤러리 공통 부품 (채팅 옆 패널 · agent 화면 아티팩트 칸). 고른 보기 = 자리마다 localStorage 키 하나
export function useArtView(key) {
  const [view, setViewS] = useState(() => (readLs(key, 'list') === 'gallery' ? 'gallery' : 'list'));
  const setView = (v) => { writeLs(key, v); setViewS(v); };
  return [view, setView];
}
export function ArtViewToggle({ view, setView, className }) {
  return (
    <span className={cn('inline-flex shrink-0 gap-0.5', className)}>
      <ToolBtn data-art-viewmode="list" aria-pressed={view === 'list'} label={t('chatSidePanel.view.listLabel')} tip={t('chatSidePanel.view.list')} onClick={() => setView('list')}><List strokeWidth={1.8} /></ToolBtn>
      <ToolBtn data-art-viewmode="gallery" aria-pressed={view === 'gallery'} label={t('chatSidePanel.view.galleryLabel')} tip={t('chatSidePanel.view.gallery')} onClick={() => setView('gallery')}><LayoutGrid strokeWidth={1.8} /></ToolBtn>
    </span>
  );
}
// 갤러리 판: 카드 = 버튼 하나 (미리보기 + 제목 · 언제). item = { key, title, kind?, dash?, html?, at }. 나머지 속성(data-*)은 그대로 붙음
export const ART_GRID = 'grid grid-cols-2 gap-2.5';
export function ArtCard({ item, ME, onClick, ...rest }) {
  return (
    <Tip label={item.title}>
      <button type="button" data-k="csp-card" className="flex min-w-0 flex-col overflow-hidden rounded-xl bg-tint text-left transition-colors snap hover:bg-hover" onClick={onClick} {...rest}>
        <Thumb item={item} ME={ME} />
        <span className="flex min-w-0 items-center gap-1.5 px-3 py-2 text-[12.5px]"><span className="min-w-0 flex-1 truncate text-ink">{item.title}</span><span className="shrink-0 text-faint" aria-label={fullTime(item.at)}>{ago(item.at)}</span></span>
      </button>
    </Tip>
  );
}

function ArtifactsTab({ convId, ME, agentId, agentName, messages, dashes, onOpen, onPanel, art, artBig }) {
  const [view, setView] = useArtView(VIEW_KEY);
  const blocks = useMemo(() => messages.filter((m) => m.authorType === 'agent').flatMap((m) => splitArtifacts(m.text).map((p, i) => (p.art ? { key: `${m.id}:${i}`, title: p.art.title, html: p.art.html, at: m.createdAt } : null)).filter(Boolean)), [messages]);
  const fromDash = (x) => ({ key: x.id, title: x.title, kind: x.kind, dash: x, at: x.updatedAt });
  const here = [...dashes.filter((x) => x.convId === convId).map(fromDash), ...blocks];
  const rest = dashes.filter((x) => x.convId !== convId).map(fromDash);
  const all = [...here, ...rest];
  // 여는 길 = 대화와 같은 손잡이 (12-02 T8): 답 안 블록 = onPanel(대화 카드와 같은 key) · 저장한 것 = 대화의 acora: 카드(onOpen, v8 X6). 연 것 = 이 탭 안에서 하나 보기 (art)
  const pick = (x) => (x.dash ? onOpen('artifact', x.dash.id, { agentId }) : onPanel({ key: x.key, title: x.title, html: x.html }));
  const group = (label, items, gid) => items.length > 0 && (
    <section className="mb-4" data-art-group={gid}>
      <h4 data-k="csp-lbl" className="m-0 mb-1 px-3 text-[12.5px] font-medium text-faint">{label}</h4>
      {view === 'gallery'
        ? <div data-k="csp-grid" className={cn(ART_GRID, 'px-1')}>{items.map((x) => <ArtCard key={x.key} item={x} ME={ME} data-art-item={x.key} onClick={() => pick(x)} />)}</div>
        : items.map((x) => (
          <Tip key={x.key} label={x.title}>
            <button type="button" className={cn(ROW, 'min-h-11 py-1.5')} data-art-item={x.key} onClick={() => pick(x)}>
              <span className="min-w-0 flex-1 truncate text-[14px] text-ink">{x.title}</span>
              {x.kind === 'url' && <span data-k="uv-host" className="shrink-0 text-[12px] text-faint" data-art-host>{hostOf(x.dash.url)}</span>}
              <span className="shrink-0 text-[12px] text-faint" aria-label={fullTime(x.at)}>{ago(x.at)}</span>
            </button>
          </Tip>))}
    </section>
  );
  // 하나 보기 (시안 ArtsTab): ‹ 목록 · 제목 · 도구 / 본문 = 대화 화면이 그림 (ArtWindow). 크게 = 이 칸 그대로 전체 화면 팝업 (시안 Full 모양, 옮기지 않아 메모·AI 패널·iframe 그대로)
  if (art) return <div key="one" data-k="aw-artpanel" className={cn('relative flex min-h-0 flex-1 flex-col', artBig && ART_FULL)} data-art-full={artBig ? '' : undefined}>{art}</div>;
  return (
    <div key="list" className="min-h-0 flex-1 overflow-y-auto px-2.5 pt-1 pb-4">
      <div className="flex justify-end pb-1"><ArtViewToggle view={view} setView={setView} /></div>
      {!all.length && <div className={EMPTY} data-arts-empty>{t('chatSidePanel.arts.none')}</div>}
      {group(t('chatSidePanel.arts.thisChat'), here, 'conv')}
      {group(agentId ? `${agentName} agent` : t('artifactsPage.noGroup'), rest, 'agent')}
    </div>
  );
}

// 이 대화 agent의 아티팩트 (기존 GET /api/projects/:id/dashboards) · agent 없는 대화 = agent 없는 아티팩트 (GET /api/dashboards 중 projectId 없는 것, v19 B2). 저장·지우기 알림(DASHBOARD_UPDATED·DOMAIN_MUTATED) 때 다시 읽음
function useDashes(agentId, ME) {
  const [list, setList] = useState([]);
  const load = useCallback(() => (agentId ? api('GET', `/api/projects/${agentId}/dashboards?as=${encodeURIComponent(ME)}`).then((d) => (Array.isArray(d) ? d : []))
    : api('GET', `/api/dashboards?as=${encodeURIComponent(ME)}`).then((d) => (d.dashboards || []).filter((x) => !x.projectId))).then(setList).catch(() => {}), [agentId, ME]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => onSse((m) => { if ((m.type === 'DASHBOARD_UPDATED' && (m.projectId || null) === (agentId || null)) || (m.type === 'DOMAIN_MUTATED' && /DASHBOARD/.test(m.mutation || ''))) load(); }), [agentId, load]);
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
  if (!btw.side) return <div className={EMPTY} data-btw-none aria-label="Claude Code /btw">{t('chatSidePanel.btw.unsupported')}</div>;
  const ask = async (t_, parts = []) => {
    toBottom();
    try { await api('POST', `/api/convs/${convId}/btw`, { as: ME, text: t_, ...(parts.length ? { parts } : {}) }); setText(''); setMode('text'); }
    catch (e) { flash?.(t('chatSidePanel.btw.sendFail', { v: e.reason || e.message })); throw e; }
  };
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pt-2 pb-4" ref={scrollBox} data-btw-list aria-label="btw">
        {btw.list.map((x) => (
          <div key={x.id} className="flex flex-col gap-2">
            <div data-k="csp-me" className={ME_BUBBLE} data-btw-q={x.id}>{x.q}{x.parts?.length > 0 && <span className="mt-1 block text-[11.5px] text-faint">{partsLabel(x.parts)}</span>}</div>
            {x.status === 'done' ? <div data-k="csp-ai cm-md" className={AI} data-btw-a={x.id}><AiText text={x.a} onOpen={onOpen} as={ME} /></div>
              : x.status === 'failed' ? <div data-k="err" className="text-[12.5px] break-words text-err" data-btw-a={x.id}>{x.error}</div>
              : <div data-k="live" data-btw-a={x.id}><Dot status="running" /></div>}
          </div>
        ))}
      </div>
      <JumpBottom stuck={stuck} working={btw.list.some((x) => x.status !== 'done' && x.status !== 'failed')} onClick={toBottom} />
      <div className="shrink-0 px-3 pb-3">
        <Composer lite convId={convId} conv={conv} ME={ME} mode={mode} setMode={setMode} text={text} setText={setText} placeholder="btw" flash={flash}
          onSend={(t, parts) => ask(t, parts).then(() => true, () => false)} inputId={`btw-${convId}`}
          planEditor={<PlanEditor dkey={`btw:${convId}`} onSend={(plan) => ask('', [{ type: 'workflow', plan }])} />} />
      </div>
    </>
  );
}

const TABS = [['btw', 'btw'], ['arts', t('chatSidePanel.tab.artifacts')], ['agents', 'Sub agent']];
// open = 열림 (오른쪽 상자 RightBox, 늘 마운트) · tab·setTab = useSideTab · art = 아티팩트 탭에서 연 하나 (대화 화면 ArtWindow, 없으면 목록)
export default function ChatSidePanel({ open, tab, setTab, art, artBig, convId, conv, ME, agents, agentId, agentName, messages, onClose, onOpen, onPanel, flash }) {
  const dashes = useDashes(agentId, ME), btw = useBtw(convId, ME);
  const running = agents.some((a) => a.status === 'running');
  return (
    <RightBox open={open} name="csp" label={t('chatSidePanel.panelLabel')} data-side-panel>
      <div className="flex h-[54px] shrink-0 items-center gap-2 pr-3 pl-3.5">
        <div role="tablist" className="flex gap-0.5 rounded-full bg-hover p-[3px]">
          {TABS.map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} data-side-tab={k} aria-description={k === 'btw' ? t('chatSidePanel.btw.tip') : undefined} onClick={() => setTab(k)}
              className="flex h-7 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium text-sub transition-colors snap hover:text-ink aria-selected:bg-box aria-selected:text-ink aria-selected:shadow-soft">
              {label}{k === 'agents' && running && <span className="size-1.5 animate-pulse rounded-full bg-run" data-tab-dot />}
            </button>
          ))}
        </div>
        <span className="flex-1" />
        <ToolBtn data-side-close label={t('common.close')} onClick={onClose}><X strokeWidth={1.8} /></ToolBtn>
      </div>
      {tab === 'agents' ? <AgentsTab key={convId} agents={agents} onOpen={onOpen} ME={ME} convId={convId} flash={flash} />
        : tab === 'btw' ? <BtwTab key={convId} convId={convId} conv={conv} ME={ME} btw={btw} flash={flash} onOpen={onOpen} />
        : <ArtifactsTab convId={convId} ME={ME} agentId={agentId} agentName={agentName} messages={messages} dashes={dashes} onOpen={onOpen} onPanel={onPanel} art={tab === 'arts' ? art : null} artBig={artBig} />}
    </RightBox>
  );
}
