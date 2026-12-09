import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, q, onSse, hostOf, openExt } from './awUtil.js';
import PanelChat from './PanelChat.jsx';
import { ArtTools, usePick, MemoBox, memoText, openOut } from './ArtTools.jsx';
import { ItemMore, artItem } from './ItemMenu.jsx';
import UrlView, { CopyLink } from './UrlView.jsx';
import { IconGlobe } from './icons.jsx';
import './artifactView.css';
import ResizeEdge from './ResizeEdge.jsx';
import { useArtRelay, GrantBand } from './artRelay.jsx';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 아티팩트 보기 화면 (API 이름은 dashboard). 계약: docs/specs/batch-next-2.md '아티팩트 보기 화면'
 * - 상단 띠: 제목 · 기본 앱에서 보기 · 메모(주인) · AI 패널 접기(주인, Workflow '대화'와 같은 말풍선 아이콘) · ⋮ = 삭제(주인, ItemMenu.jsx 12-01 G3). 버전 기록 없음: 저장마다 덮어씀
 *   아이콘·메모 고르기·메모 칸 = ArtTools.jsx 하나 (대화 옆 아티팩트 창과 같은 부품, 12-02 R6)
 * - 왼쪽: html → sandbox="allow-scripts" iframe (allow-same-origin 절대 금지, CSP는 /raw 응답) / url → UrlView (대화 옆 창과 같은 부품, v8 X7) · 머리 = 지구 · 제목 · 호스트 · 링크 복사
 * - 오른쪽(주인 + html): PanelChat = 이 아티팩트 agent의 일반 대화 (대화 목록에 보임, 시계 버튼으로 바꿈, localStorage acora.panelConv.artifact.<id>). 처음 기본 = 전용 대화(POST /api/dashboards/:id/conv)
 *   보내는 말마다 ctx {kind:'artifact', id} → 서버가 세션에만 맥락. AI가 같은 id로 덮어써 저장 → SSE DASHBOARD_UPDATED {saved:true} → 왼쪽을 다시 읽음 (제목만 바뀜은 그대로)
 * - 메모: 켜면 iframe 안 요소를 클릭해 고름 (/raw?pick=1 고르기 스크립트, postMessage는 그 iframe이 보낸 것만) → 메모 입력 → 패널 대화에 "이 부분(글 · 경로): 메모"
 * - 데이터 칸 Acora.data · 커넥터 부르기 claude.use('mcp') · 허용 띠 (html): /raw?data=live + 중계 = artRelay.jsx (대화 옆 창과 같은 부품, v16 2단계). 주인인지·live·mcp는 서버 /raw가 정함
 * 시험 고리: PanelChat과 같음
 */
const PANEL_KEY = 'acora.artifactPanel'; // '0' = 접힘
const readTheme = () => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');

export default function DashboardTab({ id, ME, owner, flash, onGone, onTitle }) {
  const [b, setB] = useState(null);
  const [nonce, setNonce] = useState(0);
  const [panel, setPanel] = useState(() => { try { return localStorage.getItem(PANEL_KEY) !== '0'; } catch { return true; } });
  const chat = useRef(null); // PanelChat { send(text) }
  const [memo, setMemo] = useState(false);
  const [theme, setTheme] = useState(readTheme);
  const frame = useRef(null);
  const { pick, clear } = usePick(frame, memo, () => setMemo(false), `${nonce}:${theme}`); // 다시 읽으면 고른 것은 사라짐

  // meta=1: 본문(html)은 iframe이 /raw로 받으니 여기선 정보만. refresh=false면 iframe을 다시 읽지 않음 (권한 확인용)
  const live = useRef(true); // 탭이 닫힌 뒤 늦게 온 응답은 버림 (삭제 뒤 '열 수 없는' 알림이 덮지 않게)
  useEffect(() => () => { live.current = false; }, []);
  const load = useCallback((refresh = true) => api('GET', `/api/dashboards/${id}?${q(ME)}&meta=1`).then((x) => { if (!live.current) return; setB(x.dashboard); onTitle?.(x.dashboard.title, x.dashboard.projectId); if (refresh) setNonce((n) => n + 1); })
    .catch((e) => { if (!live.current) return; if (e.status === 403 || e.message === 'DASHBOARD_NOT_FOUND' || e.message === 'PROJECT_NOT_FOUND') onGone(); else if (refresh) flash(t('dashboardTab.openFail', { message: e.message })); }), [id, ME]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  useEffect(() => onSse((m) => {
    if (m.type === 'DASHBOARD_UPDATED' && m.dashboardId === id) load(!!m.saved); // 내용 저장 → 왼쪽 다시 읽음. 제목만 바뀜 등은 iframe 그대로(메모·스크롤 유지)
    else if (m.type === 'DOMAIN_MUTATED' && m.mutation === 'AGENTS_UPDATED') load(false); // 공유 해제·agent 삭제 → 탭 닫힘
  }), [id, load]);

  const html = b?.kind === 'html', ai = owner && html;
  const madeIn = useCallback(() => Promise.resolve(b?.convId || ''), [b?.convId]); // 패널 처음 대화 = 만든 대화 (없으면 새 대화, v9 S5: 전용 대화 없음)

  const relay = useArtRelay({ id, ME, frame, on: html, dash: b, reload: () => load(false), flash }); // 데이터 칸·커넥터 중계 + 허용 띠 (artRelay.jsx)
  // 화면 테마가 바뀌면 아티팩트도 그 테마로 다시 읽음 (/raw?theme=, 서버가 shared/artifactTheme.mjs themeHtml로 넣음)
  useEffect(() => { const o = new MutationObserver(() => setTheme(readTheme())); o.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); return () => o.disconnect(); }, []);

  const togglePanel = () => setPanel((x) => { try { localStorage.setItem(PANEL_KEY, x ? '0' : '1'); } catch { /* 저장소 못 씀 */ } return !x; });
  const sendMemo = async (t_) => {
    if (!pick || !chat.current) return;
    try {
      await chat.current.send(memoText(pick, t_));
      setMemo(false);
      if (!panel) togglePanel();
    } catch (e) { flash(t('dashboardTab.sendFail', { message: e.message })); }
  };

  if (!b) return <div className="aw-empty">{t('common.loadingDots')}</div>;
  const raw = `/api/dashboards/${id}/raw?${q(ME)}&theme=${theme}${ai ? '&pick=1' : ''}${html ? '&data=live' : ''}`;
  // 기본 앱(브라우저)에서 보기: 바탕화면 앱은 메인 프로세스가 이 서버의 /raw 주소만 엶, 브라우저에서는 새 탭
  const out = () => (b.kind === 'url' ? openExt(b.url) : openOut(`${location.origin}/api/dashboards/${id}/raw?${q(ME)}&theme=${theme}`, flash));
  return (
    <div className="db av">
      <div className="db-bar">
        {b.kind === 'url' && <span className="csp-ic"><IconGlobe size={15} /></span>}
        <b className="aw-ellipsis">{b.title}</b>
        {b.kind === 'url' && <span className="uv-host">{hostOf(b.url)}</span>}
        <span className="av-gap" />
        <ArtTools out={out} outTip={b.kind === 'url' ? t('common.openInBrowser') : undefined} memo={ai && { on: memo, toggle: () => setMemo((x) => !x) }} fix={ai && { on: panel, toggle: togglePanel }} />
        {b.kind === 'url' && <CopyLink url={b.url} flash={flash} />}
        {owner && <ItemMore item={artItem(b, ME)} />}
      </div>
      <GrantBand dash={b} ask={relay.ask} answer={relay.answer} />
      <div className="av-body">
        <div className={`av-left ${memo ? 'picking' : ''}`}>
          {b.kind === 'html' ? (
            <iframe ref={frame} key={nonce} title={b.title} className="db-frame" sandbox="allow-scripts" src={raw} />
          ) : <UrlView title={b.title} url={b.url} />}
          {memo && pick && <MemoBox pick={pick} onSend={sendMemo} onCancel={clear} onEsc={() => setMemo(false)} />}
        </div>
        {ai && (
          <aside className="av-panel" data-av-panel style={{ display: panel ? 'flex' : 'none' }}>
            <ResizeEdge name="av" cssVar="--panel-w" min={320} grow=".av-left" label={t('dashboardTab.panelWidth')} />
            <PanelChat agentId={b.projectId} ctx={{ kind: 'artifact', id }} storeKey={`acora.panelConv.artifact.${id}`} fallback={madeIn} ME={ME} flash={flash} apiRef={chat}
              placeholder={t('dashboardTab.fixPlaceholder')} tip={t('dashboardTab.fixTip')} />
          </aside>
        )}
      </div>
    </div>
  );
}

