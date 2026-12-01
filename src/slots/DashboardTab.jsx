import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, q, onSse } from './awUtil.js';
import { IconChat, IconOpen, IconSend, IconX } from './icons.jsx';
import PanelChat from './PanelChat.jsx';
import { ItemMore, artItem } from './ItemMenu.jsx';
import './artifactView.css';

/**
 * 아티팩트 보기 화면 (API 이름은 dashboard). 계약: docs/specs/batch-next-2.md '아티팩트 보기 화면'
 * - 상단 띠: 제목 · 기본 앱에서 보기 · 메모(주인) · AI 패널 접기(주인, Workflow '대화'와 같은 말풍선 아이콘) · ⋮ = 삭제(주인, ItemMenu.jsx 12-01 G3). 버전 기록 없음: 저장마다 덮어씀
 * - 왼쪽: html → sandbox="allow-scripts" iframe (allow-same-origin 절대 금지, CSP는 /raw 응답) / url → webcheck 후 iframe 또는 새 창 안내
 * - 오른쪽(주인 + html): PanelChat = 이 아티팩트 agent의 일반 대화 (대화 목록에 보임, 시계 버튼으로 바꿈, localStorage acora.panelConv.artifact.<id>). 처음 기본 = 전용 대화(POST /api/dashboards/:id/conv)
 *   보내는 말마다 ctx {kind:'artifact', id} → 서버가 세션에만 맥락. AI가 같은 id로 덮어써 저장 → SSE DASHBOARD_UPDATED {saved:true} → 왼쪽을 다시 읽음 (제목만 바뀜은 그대로)
 * - 메모: 켜면 iframe 안 요소를 클릭해 고름 (/raw?pick=1 고르기 스크립트, postMessage는 그 iframe이 보낸 것만) → 메모 입력 → 패널 대화에 "이 부분(글 · 경로): 메모"
 * - 데이터 칸 Acora.data (주인 + html): /raw?data=live → 문서 속 도우미가 postMessage {acoraData:1, req, op} → 여기서 /api/dashboards/:id/data로 중계 → {acoraData:1, res, value|error}
 *   SSE DASHBOARD_DATA → 행 목록을 다시 읽어 {acoraData:1, change:true, rows} (그 iframe이 보낸 것만 받고 그 iframe에만 보냄)
 * 시험 고리: PanelChat과 같음
 */
const I = ({ size = 14, children }) => (
  <svg className="ic" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const IconMemo = (p) => <I {...p}><path d="M5 4h14a1 1 0 0 1 1 1v10l-5 5H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" /><polyline points="20 15 15 15 15 20" /><line x1="8" y1="9" x2="16" y2="9" /><line x1="8" y1="12.5" x2="12" y2="12.5" /></I>;

const PANEL_KEY = 'acora.artifactPanel'; // '0' = 접힘
const readTheme = () => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
const DATA_ERR = { DATA_TOO_LARGE: '데이터가 5MB를 넘음', ROW_NOT_FOUND: '그 행이 없음', INVALID_ROW: '행은 객체여야 함', INVALID_ROWS: '행은 객체여야 함' };
const clip = (s, n) => String(s || '').replace(/["'`()\s]+/g, ' ').trim().slice(0, n); // 고른 요소 글·경로: 따옴표·괄호·줄바꿈 빼고 한 줄

export default function DashboardTab({ id, ME, owner, flash, onGone, onTitle }) {
  const [b, setB] = useState(null);
  const [nonce, setNonce] = useState(0);
  const [embed, setEmbed] = useState(undefined);
  const [panel, setPanel] = useState(() => { try { return localStorage.getItem(PANEL_KEY) !== '0'; } catch { return true; } });
  const chat = useRef(null); // PanelChat { send(text) }
  const [memo, setMemo] = useState(false);
  const [pick, setPick] = useState(null); // {text, path}
  const [note, setNote] = useState('');
  const [theme, setTheme] = useState(readTheme);
  const frame = useRef(null);
  const memoRef = useRef(false);
  memoRef.current = memo;

  // meta=1: 본문(html)은 iframe이 /raw로 받으니 여기선 정보만. refresh=false면 iframe을 다시 읽지 않음 (권한 확인용)
  const live = useRef(true); // 탭이 닫힌 뒤 늦게 온 응답은 버림 (삭제 뒤 '열 수 없는' 알림이 덮지 않게)
  useEffect(() => () => { live.current = false; }, []);
  const load = useCallback((refresh = true) => api('GET', `/api/dashboards/${id}?${q(ME)}&meta=1`).then((x) => { if (!live.current) return; setB(x.dashboard); onTitle?.(x.dashboard.title, x.dashboard.projectId); if (refresh) setNonce((n) => n + 1); })
    .catch((e) => { if (!live.current) return; if (e.status === 403 || e.message === 'DASHBOARD_NOT_FOUND' || e.message === 'PROJECT_NOT_FOUND') onGone(); else if (refresh) flash(`아티팩트를 열지 못했어요 (${e.message})`); }), [id, ME]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  // 데이터 칸이 바뀜 → 행 목록을 문서에 알림 (onChange)
  const pushData = useCallback(() => api('GET', `/api/dashboards/${id}/data?${q(ME)}`).then((x) => {
    try { frame.current?.contentWindow?.postMessage({ acoraData: 1, change: true, rows: x.rows }, '*'); } catch { /* 닫힘 */ }
  }).catch(() => {}), [id, ME]);
  useEffect(() => onSse((m) => {
    if (m.type === 'DASHBOARD_DATA' && m.dashboardId === id) pushData();
    else if (m.type === 'DASHBOARD_UPDATED' && m.dashboardId === id) load(!!m.saved); // 내용 저장 → 왼쪽 다시 읽음. 제목만 바뀜 등은 iframe 그대로(메모·스크롤 유지)
    else if (m.type === 'DOMAIN_MUTATED' && m.mutation === 'AGENTS_UPDATED') load(false); // 공유 해제·agent 삭제 → 탭 닫힘
  }), [id, load, pushData]);
  useEffect(() => {
    if (b?.kind !== 'url') return;
    api('GET', `/api/webcheck?url=${encodeURIComponent(b.url)}`).then((x) => setEmbed(!!x.embeddable)).catch(() => setEmbed(false));
  }, [b?.kind, b?.url]);

  const ai = owner && b?.kind === 'html';
  const dashConv = useCallback(() => api('POST', `/api/dashboards/${id}/conv`, { as: ME }).then((x) => x.conv.id), [id, ME]); // 패널 처음 기본 대화

  // 메모 고르기: iframe과는 postMessage로만. 받는 쪽은 그 iframe이 보낸 것만
  const post = (m) => { try { frame.current?.contentWindow?.postMessage(m, '*'); } catch { /* 닫힘 */ } };
  useEffect(() => {
    const on = (e) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      const d = e.data; if (!d || typeof d !== 'object') return;
      if (d.acoraPickReady) post({ acoraPick: memoRef.current });
      else if (d.acoraPicked && memoRef.current) setPick({ text: clip(d.acoraPicked.text, 80), path: clip(d.acoraPicked.path, 120) });
      else if (d.acoraPickEsc) setMemo(false);
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, []);
  // 데이터 칸 중계: 그 iframe이 보낸 요청만, 답은 보낸 창에만
  useEffect(() => {
    if (!ai) return undefined;
    const on = async (e) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      const d = e.data; if (!d || typeof d !== 'object' || d.acoraData !== 1 || !d.req) return;
      const src = e.source, reply = (m) => { try { src.postMessage({ acoraData: 1, res: d.req, ...m }, '*'); } catch { /* 닫힘 */ } };
      const url = `/api/dashboards/${id}/data`;
      try {
        let value;
        if (d.op === 'get') value = (await api('GET', `${url}?${q(ME)}`)).rows;
        else if (d.op === 'add') value = (await api('POST', url, { as: ME, op: 'add', row: d.row })).row;
        else if (d.op === 'update') value = (await api('POST', url, { as: ME, op: 'update', id: d.id, row: d.row })).row;
        else if (d.op === 'remove') { await api('POST', url, { as: ME, op: 'remove', id: d.id }); value = true; }
        else throw new Error('INVALID_OP');
        reply({ value });
      } catch (x) { reply({ error: DATA_ERR[x.message] || String(x.message || x) }); }
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, [id, ME, ai]);
  useEffect(() => { post({ acoraPick: memo }); if (!memo) { setPick(null); setNote(''); } }, [memo]);
  useEffect(() => { setPick(null); }, [nonce, theme]); // 다시 읽으면 고른 것은 사라짐
  // 화면 테마가 바뀌면 아티팩트도 그 테마로 다시 읽음 (/raw?theme=, 서버가 shared/artifactTheme.mjs themeHtml로 넣음)
  useEffect(() => { const o = new MutationObserver(() => setTheme(readTheme())); o.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); return () => o.disconnect(); }, []);

  const togglePanel = () => setPanel((x) => { try { localStorage.setItem(PANEL_KEY, x ? '0' : '1'); } catch { /* 저장소 못 씀 */ } return !x; });
  const sendMemo = async () => {
    const t = note.trim(); if (!t || !pick || !chat.current) return;
    const where = [pick.text && `"${pick.text}"`, pick.path].filter(Boolean).join(' · ') || '고른 요소';
    try {
      await chat.current.send(`이 부분(${where}): ${t}`);
      setMemo(false);
      if (!panel) togglePanel();
    } catch (e) { flash(`보내지 못했어요 (${e.message})`); }
  };

  if (!b) return <div className="aw-empty">불러오는 중…</div>;
  const raw = `/api/dashboards/${id}/raw?${q(ME)}&theme=${theme}${ai ? '&pick=1&data=live' : ''}`;
  // 기본 앱(브라우저)에서 보기: 바탕화면 앱은 메인 프로세스가 이 서버의 /raw 주소만 엶, 브라우저에서는 새 탭
  const openOut = () => {
    const url = b.kind === 'url' ? b.url : `${location.origin}/api/dashboards/${id}/raw?${q(ME)}&theme=${theme}`;
    if (b.kind === 'html' && typeof window.acoraDesktop?.openArtifact === 'function') window.acoraDesktop.openArtifact(url).catch((e) => flash(`열지 못했어요 (${e.message})`));
    else window.open(url, '_blank', 'noopener');
  };
  return (
    <div className="db av">
      <div className="db-bar">
        <b className="aw-ellipsis">{b.title}</b>
        <span className="av-gap" />
        <button className="aw-btn db-ib av-out" data-open-out title="기본 앱에서 보기" aria-label="기본 앱에서 보기" onClick={openOut}><IconOpen size={15} /></button>
        {ai && <button className={`aw-btn db-ib ${memo ? 'on' : ''}`} data-memo-toggle aria-pressed={memo} title="메모 · 화면에서 요소를 눌러 고름" aria-label="메모" onClick={() => setMemo((x) => !x)}><IconMemo size={15} /></button>}
        {ai && <button className={`aw-btn db-ib ${panel ? 'on' : ''}`} data-panel-toggle aria-pressed={panel} title={panel ? 'AI 패널 접기' : 'AI 패널 열기'} aria-label="AI 패널" onClick={togglePanel}><IconChat size={15} /></button>}
        {owner && <ItemMore item={artItem(b, ME)} />}
      </div>
      <div className="av-body">
        <div className={`av-left ${memo ? 'picking' : ''}`}>
          {b.kind === 'html' ? (
            <iframe ref={frame} key={nonce} title={b.title} className="db-frame" sandbox="allow-scripts" src={raw} />
          ) : embed ? (
            <iframe title={b.title} className="db-frame" src={b.url} sandbox="allow-scripts allow-same-origin allow-forms allow-popups" />
          ) : (
            <div className="aw-empty db-note">{embed === false ? <>이 사이트는 여기서 띄울 수 없어요<br /><a href={b.url} target="_blank" rel="noreferrer">새 창으로 열기</a></> : '확인 중…'}</div>
          )}
          {memo && pick && (
            <div className="av-memo" data-memo-box>
              <div className="av-memo-t" data-memo-target title={pick.path}>{pick.text || pick.path}</div>
              <div className="av-memo-row">
                <input data-memo-input autoFocus value={note} maxLength={2000} placeholder="메모" onChange={(e) => setNote(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Escape') setMemo(false); if (e.key === 'Enter' && !e.nativeEvent.isComposing) sendMemo(); }} />
                <button className="aw-send" data-memo-send aria-label="AI에게 보내기" title="AI에게 보내기" disabled={!note.trim()} onClick={sendMemo}><IconSend size={14} /></button>
                <button className="aw-btn db-ib" data-memo-cancel aria-label="취소" title="취소 (Esc)" onClick={() => { setPick(null); setNote(''); post({ acoraPickClear: true }); }}><IconX size={14} /></button>
              </div>
            </div>
          )}
        </div>
        {ai && (
          <aside className="av-panel" data-av-panel style={{ display: panel ? 'flex' : 'none' }}>
            <PanelChat agentId={b.projectId} ctx={{ kind: 'artifact', id }} storeKey={`acora.panelConv.artifact.${id}`} fallback={dashConv} ME={ME} flash={flash} apiRef={chat}
              placeholder="고칠 점" tip="Enter 보내기 · Shift+Enter 줄바꿈 · AI가 고쳐 덮어써 저장" />
          </aside>
        )}
      </div>
    </div>
  );
}

