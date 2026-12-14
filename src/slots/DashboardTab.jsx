import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, q, onSse, hostOf } from './awUtil.js';
import PanelChat from './PanelChat.jsx';
import { Download, SquareArrowOutUpRight, X } from 'lucide-react';
import { cn } from 'cn';
import { ArtTools, ToolBtn, usePick, openOut, saveFile, PICKING } from './ArtTools.jsx';
import { ART_FULL } from './ArtWindow.jsx';
import { ItemMore, artItem } from './ItemMenu.jsx';
import UrlView, { CopyLink, HOST } from './UrlView.jsx';
import { RightBox, BoxToggle, LBOX, useBoxOpen } from './RightBox.jsx';
import { NavRow } from '../app/NavRow.jsx';
import { useArtRelay, GrantBand } from './artRelay.jsx';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 아티팩트 보기 화면 (API 이름은 dashboard). 계약: docs/specs/batch-next-2.md '아티팩트 보기 화면'
 * - 상자 둘 (K1, 시안 DashView): 왼쪽 상자 = 머리 + 본문 · 오른쪽 상자(RightBox) = AI 대화 (주인 + html만). 열림 = 앱 하나 (acora.artifactPanel), 왼쪽 머리 끝 PanelRight · 오른쪽 머리 = 시계 · 아티팩트 제목 · X (C 6-6)
 * - 상단 띠 (S4 C11 시안 DashView 순서): 제목 · 코멘트(주인) · 전체 화면 · ⋯ = 기본 앱에서 보기 · 내려받기 · 이름 바꾸기 · 삭제(주인) · PanelRight (항목 메뉴 ItemMenu.jsx 하나, 12-13 주인: 기본 앱·내려받기는 ⋯ 안). 버전 기록 없음: 저장마다 덮어씀
 * - 전체 화면 = 왼쪽 상자 그대로 가운데 큰 팝업 (대화 옆 아티팩트 창 · 캔버스와 같은 방식: 칸을 옮기지 않아 iframe·고르기·데이터 중계 그대로, ART_FULL) · 바깥 누름·Esc·단추 = 닫기
 *   아이콘·메모 고르기·메모 칸 = ArtTools.jsx 하나 (대화 옆 아티팩트 창과 같은 부품, 12-02 R6)
 * - 왼쪽: html → sandbox="allow-scripts" iframe (allow-same-origin 절대 금지, CSP는 /raw 응답) / url → UrlView (대화 옆 창과 같은 부품, v8 X7) · 머리 = 지구 · 제목 · 호스트 · 링크 복사
 * - 오른쪽(주인 + html): PanelChat = 이 아티팩트 agent의 일반 대화 (대화 목록에 보임, 시계 버튼으로 바꿈, localStorage acora.panelConv.artifact.<id>). 처음 기본 = 전용 대화(POST /api/dashboards/:id/conv)
 *   보내는 말마다 ctx {kind:'artifact', id} → 서버가 세션에만 맥락. AI가 같은 id로 덮어써 저장 → SSE DASHBOARD_UPDATED {saved:true} → 왼쪽을 다시 읽음 (제목만 바뀜은 그대로)
 * - 코멘트: 켜면 iframe 안 요소를 클릭해 고름 (/raw?pick=1 고르기 스크립트, postMessage는 그 iframe이 보낸 것만) → 오른쪽 입력칸 위 인용 칩(✕로 빼기, 보낼 때 같이) · 오른쪽 상자 엶
 * - 데이터 칸 Acora.data · 커넥터 부르기 claude.use('mcp') · 허용 띠 (html): /raw?data=live + 중계 = artRelay.jsx (대화 옆 창과 같은 부품, v16 2단계). 주인인지·live·mcp는 서버 /raw가 정함
 * 시험 고리: PanelChat과 같음
 */
const PANEL_KEY = 'acora.artifactPanel'; // '0' = 닫힘 (처음 = 열림)
const readTheme = () => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');

export default function DashboardTab({ id, ME, flash, onGone, onTitle }) {
  const [b, setB] = useState(null);
  const [nonce, setNonce] = useState(0);
  const [panel, setPanel] = useBoxOpen(PANEL_KEY, true);
  const chat = useRef(null); // PanelChat { send(text) }
  const [memo, setMemo] = useState(false);
  const [big, setBig] = useState(false); // 전체 화면 팝업
  const [theme, setTheme] = useState(readTheme);
  const frame = useRef(null);
  const { pick, clear } = usePick(frame, memo, () => setMemo(false), `${nonce}:${theme}`); // 다시 읽으면 고른 것은 사라짐

  // meta=1: 본문(html)은 iframe이 /raw로 받으니 여기선 정보만. refresh=false면 iframe을 다시 읽지 않음 (권한 확인용)
  const live = useRef(true); // 탭이 닫힌 뒤 늦게 온 응답은 버림 (삭제 뒤 '열 수 없는' 알림이 덮지 않게)
  useEffect(() => () => { live.current = false; }, []);
  const load = useCallback((refresh = true) => api('GET', `/api/dashboards/${id}?${q(ME)}&meta=1`).then((x) => { if (!live.current) return; setB(x.dashboard); onTitle?.(x.dashboard.title, x.dashboard.projectId); if (refresh) setNonce((n) => n + 1); })
    .catch((e) => { if (!live.current) return; if (e.status === 403 || e.code === 'DASHBOARD_NOT_FOUND' || e.code === 'PROJECT_NOT_FOUND') onGone(); else if (refresh) flash(t('dashboardTab.openFail', { message: e.message })); }), [id, ME]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  useEffect(() => onSse((m) => {
    if (m.type === 'DASHBOARD_UPDATED' && m.dashboardId === id) load(!!m.saved); // 내용 저장 → 왼쪽 다시 읽음. 제목만 바뀜 등은 iframe 그대로(메모·스크롤 유지)
    else if (m.type === 'DOMAIN_MUTATED' && m.mutation === 'AGENTS_UPDATED') load(false); // 공유 해제·agent 삭제 → 탭 닫힘
  }), [id, load]);

  const owner = b?.role === 'owner'; // 주인인지 = 서버가 준 역할 (agent 것 = 그 agent의 주인 · agent 없는 것 = 저장한 사람, v19 B2)
  const html = b?.kind === 'html', ai = owner && html;
  const madeIn = useCallback(() => Promise.resolve(b?.convId || ''), [b?.convId]); // 패널 처음 대화 = 만든 대화 (없으면 새 대화, v9 S5: 전용 대화 없음)

  const relay = useArtRelay({ id, ME, frame, on: html, dash: b, reload: () => load(false), flash }); // 데이터 칸·커넥터 중계 + 허용 띠 (artRelay.jsx)
  // 화면 테마가 바뀌면 아티팩트도 그 테마로 다시 읽음 (/raw?theme=, 서버가 shared/artifactTheme.mjs themeHtml로 넣음)
  useEffect(() => { const o = new MutationObserver(() => setTheme(readTheme())); o.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); return () => o.disconnect(); }, []);

  // 고른 요소 = 오른쪽 입력칸 인용 칩 (시안 ArtChat quote): 글이 없으면 경로
  useEffect(() => {
    if (!pick || !chat.current) return;
    chat.current.attach({ type: 'quote', text: pick.text || pick.path, ...(pick.path ? { source: pick.path } : {}) });
    clear(); setMemo(false); setPanel(true);
  }, [pick]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // 전체 화면: Esc = 닫기
    if (!big) return undefined;
    const k = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setBig(false); } };
    window.addEventListener('keydown', k, true); return () => window.removeEventListener('keydown', k, true);
  }, [big]);

  if (!b) return <div className={LBOX} data-lbox><NavRow /><div className="m-auto text-[13px] text-faint">{t('common.loadingDots')}</div></div>;
  const raw = `/api/dashboards/${id}/raw?${q(ME)}&theme=${theme}${ai ? '&pick=1' : ''}${html ? '&data=live' : ''}`;
  // 기본 앱(브라우저)에서 보기: 바탕화면 앱은 메인 프로세스가 이 서버의 /raw 주소만 엶, 브라우저에서는 새 탭
  // ⋯ = 항목 메뉴 하나: html은 기본 앱에서 보기 · 내려받기를 앞에 (url은 artItem에 기본 브라우저에서 열기가 이미 있음)
  const base = artItem(b, ME, undefined, owner);
  const item = html ? { ...base, acts: [
    { key: 'open-out', label: t('artTools.viewDefaultApp'), icon: <SquareArrowOutUpRight className="size-4" strokeWidth={1.8} />, run: () => { openOut(`${location.origin}/api/dashboards/${id}/raw?${q(ME)}&theme=${theme}`, flash); } },
    { key: 'art-download', label: t('artTools.download'), icon: <Download className="size-4" strokeWidth={1.8} />, run: () => api('GET', `/api/dashboards/${id}?${q(ME)}`).then((x) => { saveFile(`${b.title || 'artifact'}.html`, String(x.html || '')); }) },
    ...(base.acts.length ? [null, ...base.acts] : [])] } : base;
  return (
    <div className="flex min-h-0 flex-1">
      {big && <><div className="min-w-0 flex-1" aria-hidden="true" /><div className="fixed inset-0 z-float bg-black/20 animate-in fade-in-0 snap" data-art-dim onClick={() => setBig(false)} /></>}
      <div className={cn(LBOX, big && ART_FULL)} data-lbox data-art-full={big ? '' : undefined}>
        <NavRow data-k="db-bar" crumb={[{ label: b.title }]}>
          {b.kind === 'url' && <span data-k="uv-host" className={HOST}>{hostOf(b.url)}</span>}
          <span className="flex-1" />
          <ArtTools memo={ai && { on: memo, toggle: () => setMemo((x) => !x) }} />
          <ArtTools big={{ on: big, toggle: () => setBig((x) => !x) }} />
          {b.kind === 'url' && <CopyLink url={b.url} flash={flash} />}
          <ItemMore item={item} />
          {ai && <BoxToggle open={panel} onClick={() => setPanel(!panel)} />}
        </NavRow>
        <GrantBand dash={b} ask={relay.ask} answer={relay.answer} />
        <div data-k={`av-left ${memo ? 'picking' : ''}`} className={cn('relative flex min-h-0 min-w-0 flex-1 flex-col', memo && PICKING)} data-av-left>
          {b.kind === 'html' ? (
            <iframe ref={frame} key={nonce} title={b.title} data-k="db-frame" className="block min-h-0 w-full flex-1 border-0 bg-white" sandbox="allow-scripts" src={raw} />
          ) : <UrlView title={b.title} url={b.url} />}
        </div>
      </div>
      {ai && (
        <RightBox open={panel} name="av" label={t('chatSidePanel.panelLabel')} data-av-panel>
          <PanelChat agentId={b.projectId} ctx={{ kind: 'artifact', id }} storeKey={`acora.panelConv.artifact.${id}`} fallback={madeIn} ME={ME} flash={flash} apiRef={chat}
            placeholder={t('dashboardTab.fixPlaceholder')} tip={t('dashboardTab.fixTip')} head={<><b className="min-w-0 flex-1 truncate text-[14px] font-semibold text-ink" data-rbox-title>{b.title}</b><ToolBtn data-rbox-close label={t('common.close')} onClick={() => setPanel(false)}><X strokeWidth={1.8} /></ToolBtn></>} />
        </RightBox>
      )}
    </div>
  );
}

