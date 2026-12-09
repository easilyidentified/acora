import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArtifactBlock } from './ChatMessage.jsx';
import { ArtTools, usePick, MemoBox, memoText, openOut } from './ArtTools.jsx';
import UrlView, { CopyLink } from './UrlView.jsx';
import { api, q, onSse, hostOf, openExt } from './awUtil.js';
import { IconChart, IconGlobe } from './icons.jsx';
import { useArtRelay, GrantBand } from './artRelay.jsx';
import { useAppTheme } from '../widgets/theme.js';
import Composer from './Composer.jsx';
import { PlanEditor } from './Plan.jsx';
import { artifactBlock } from '../../shared/artblocks.mjs';
import { PART_BYTES_MAX } from '../../shared/parts.mjs';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 대화 옆 아티팩트 창 (12-02 R5·R6, v9 S1·S3). 대화 화면(ConvPane)이 바깥 칸(.aw-artpanel > .aw-artbody)을 그리고 그 안에 이것을 panel.key마다 바꿔 끼움
 *   (바깥 칸은 panel이 있는 동안 그대로 = 들어오는 움직임은 처음 열 때만, 다른 아티팩트로 바꿔도 다시 돌지 않음)
 * - 저장한 아티팩트 (v8 X6, 종류 무관): panel {key: `dash:<id>`, dash: {id}} = 대화 안 acora: 카드·채팅 옆 창 목록에서 → DashWindow
 *     머리 = 아이콘(url 지구 · html 차트) · 제목 · url 호스트 · 도구 줄 · [링크 복사](url)
 *     몸 = html → 저장본 /raw?data=live (격리 iframe, 탭과 같은 응답) + 데이터 칸·커넥터 중계·머리 아래 허용 띠 = artRelay.jsx (탭과 같은 부품, v16 2단계) · url → UrlView (탭과 같은 부품) · 지워지면 창 닫힘 · 바뀜(DASHBOARD_UPDATED saved, 파일을 직접 고친 것 포함) = 다시 읽음
 *     메모·AI 패널 = 고칠 agent가 있을 때만: 이 대화의 agent가 그 아티팩트의 agent이고 주인 (canFix). 다른 agent 것·기본 비서 대화 = 보기 도구만
 *     보내기 = 이 대화에 글 + 맥락 ctx {kind:'artifact', id} (HTML 인용 없음 = 큰 아티팩트도 됨). 서버 ctxNote가 그 파일 경로를 붙이고 AI는 파일을 직접 고침
 * - 저장 안 한 아티팩트: panel {key: `${글 id}:${조각 번호}`, title, html} → BlockWindow. 보내기 = 그 아티팩트를 인용 조각(quote)으로 붙여
 *     고친 새 판은 그 보낸 글의 답(replyTo)으로 ConvPane이 창을 바꿈
 * - 도구 줄 = ArtTools (같은 부품): [agent에 저장](블록만) | 크게 보기 · 기본 앱에서 보기 · 메모 · AI 패널 · 닫기 · 크게 보기 = 이 창 그대로 화면 가운데 (v10 C: 바깥 칸 data-art-big, ConvPane이 panel.big으로 켬 → 도구·메모·AI 패널·다시 읽기가 그대로)
 * - 메모 = iframe(?pick=1 고르기 스크립트) 안 요소를 골라 메모 → "이 부분(…): 메모" · AI 패널 = 창 아래 '고칠 점' 입력칸 (FixComposer). 둘 중 하나만 열림
 * 선택자: .aw-artpanel > .aw-artbody [data-art-panel] · [data-art-fix] (고칠 점 칸) · [data-dash-win=id] · 도구 줄 선택자는 ArtTools.jsx · UrlView.jsx
 */
export default function ArtWindow(props) {
  return props.panel.dash ? <DashWindow id={props.panel.dash.id} {...props} /> : <BlockWindow {...props} />;
}

// 메모·AI 패널 상태 하나 (두 창이 같이 씀): mode 'memo' | 'fix' | null
function useFixMode(frame, again) {
  const [mode, setMode] = useState(null);
  const { pick, clear } = usePick(frame, mode === 'memo', () => setMode(null), again);
  const toggle = (m) => () => setMode((x) => (x === m ? null : m));
  return { mode, setMode, pick, clear, memo: { on: mode === 'memo', toggle: toggle('memo') }, fix: { on: mode === 'fix', toggle: toggle('fix'), tip: t('artWindow.fixSource') } };
}

// 메모 상자 · '고칠 점' 칸 (두 창 같은 모양). send(글, 조각) → Promise<성공>
function FixParts({ m, send, convId, conv, ME, flash }) {
  return <>
    {m.mode === 'memo' && m.pick && <MemoBox pick={m.pick} onSend={(note) => send(memoText(m.pick, note))} onCancel={m.clear} onEsc={() => m.setMode(null)} />}
    {m.mode === 'fix' && (
      <div className="aw-artfix" data-art-fix>
        <FixComposer convId={convId} conv={conv} ME={ME} flash={flash} onSend={send} />
      </div>
    )}
  </>;
}

function DashWindow({ id, ME, onClose, flash, canFix, agentId, convId, conv, onFix, big }) {
  const [b, setB] = useState(null);
  const [nonce, setNonce] = useState(0);
  const theme = useAppTheme();
  const frame = useRef(null);
  const close = useRef(onClose); close.current = onClose;
  const load = useCallback((refresh = false) => api('GET', `/api/dashboards/${encodeURIComponent(id)}?${q(ME)}&meta=1`)
    .then((x) => { setB(x.dashboard); if (refresh) setNonce((n) => n + 1); })
    .catch((e) => { if (e.status === 403 || e.status === 404) close.current(); else flash(t('artWindow.openFail', { message: e.message })); }), [id, ME]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  useEffect(() => onSse((m) => { if (m.type === 'DASHBOARD_UPDATED' && m.dashboardId === id) load(!!m.saved); }), [id, load]); // 이름 바뀜·덮어씀·파일 고침·지워짐
  const url = b?.kind === 'url';
  const ai = !!(canFix && b && !url && b.projectId === agentId); // 고칠 agent = 이 대화의 agent가 그 아티팩트의 agent (주인)
  const m = useFixMode(frame, `${id}:${nonce}`);
  const relay = useArtRelay({ id, ME, frame, on: !!b && !url, dash: b, reload: () => load(false), flash }); // 데이터 칸·커넥터 중계 + 허용 띠 (탭과 같은 부품, v16 2단계)
  const raw = (more = '') => `/api/dashboards/${encodeURIComponent(id)}/raw?${q(ME)}&theme=${theme}${more}`;
  const send = async (body, parts = []) => {
    try { await onFix(body, parts, { kind: 'artifact', id }); m.setMode(null); return true; } catch (e) { flash(t('artWindow.sendFail', { v: e.reason || e.message })); return false; }
  };
  if (!b) return null;
  return <>
    <div className="cm-art fill" data-art-panel data-dash-win={id}>
      <div className="cm-art-bar uv-head">
        <span className="csp-ic">{url ? <IconGlobe size={14} /> : <IconChart size={14} />}</span>
        <b className="cm-art-title" title={b.title}>{b.title}</b>
        {url && <span className="uv-host">{hostOf(b.url)}</span>}
        <span className="av-gap" />
        <ArtTools big={big} out={url ? () => openExt(b.url) : () => openOut(`${window.location.origin}${raw()}`, flash)} outTip={url ? t('common.openInBrowser') : undefined}
          memo={ai ? m.memo : undefined} fix={ai ? m.fix : undefined} />
        {url && <CopyLink url={b.url} flash={flash} />}
        <ArtTools close={onClose} />
      </div>
      <GrantBand dash={b} ask={relay.ask} answer={relay.answer} />
      <div className={`cm-art-view ${m.mode === 'memo' ? 'picking' : ''}`}>
        {url ? <UrlView title={b.title} url={b.url} /> : <iframe ref={frame} key={nonce} className="cm-art-frame" title={b.title} sandbox="allow-scripts" src={raw(`&data=live${ai ? '&pick=1' : ''}`)} />}
      </div>
    </div>
    {ai && <FixParts m={m} send={send} convId={convId} conv={conv} ME={ME} flash={flash} />}
  </>;
}

function BlockWindow({ panel, convId, conv, agentId, ME, onOpen, onSaved, onClose, onFix, flash, big }) {
  const frame = useRef(null);
  const m = useFixMode(frame, panel.key);
  const cut = panel.key.lastIndexOf(':'), src = cut > 0 ? { convId, msgId: panel.key.slice(0, cut), i: Number(panel.key.slice(cut + 1)) } : null;
  // 보내기: 글 + 이 아티팩트 인용 (+ 입력칸 조각). 실패하면 칸을 그대로 둠
  const send = async (body, parts = []) => {
    const quote = { type: 'quote', text: artifactBlock(panel), source: t('artWindow.quoteSource', { title: panel.title }) };
    if (new TextEncoder().encode(JSON.stringify(quote)).length > PART_BYTES_MAX) { flash(t('artWindow.quoteTooBig')); return false; }
    try { await onFix(body, [quote, ...parts]); m.setMode(null); return true; } catch (e) { flash(t('artWindow.sendFail', { v: e.reason || e.message })); return false; }
  };
  return <>
    <ArtifactBlock fill title={panel.title} html={panel.html} agentId={agentId} as={ME} onOpen={onOpen} onSaved={onSaved} onClose={onClose}
      src={src} frameRef={frame} picking={m.mode === 'memo'} memo={src && m.memo} fix={src && m.fix} big={big} />
    {src && <FixParts m={m} send={send} convId={convId} conv={conv} ME={ME} flash={flash} />}
  </>;
}

// '고칠 점' 입력칸 (Composer lite + workflow 편집기): 아티팩트 창 · 보충 내용 창(SuppView, v6 U7e)이 같이 씀
// onSend(글, 조각) → Promise<성공 여부>. 실패하면 칸을 그대로 둠
export function FixComposer({ convId, conv, ME, flash, onSend }) {
  const [text, setText] = useState('');
  const [wf, setWf] = useState('text');
  const sendFix = async (t, parts) => { const typed = text; setText(''); if (!(await onSend(t, parts))) setText(typed); };
  return (
    <Composer lite convId={convId} conv={conv} ME={ME} mode={wf} setMode={setWf} text={text} setText={setText} placeholder={t('artWindow.fixPlaceholder')} flash={flash} inputId={`fix-${convId}`}
      onSend={sendFix} planEditor={<PlanEditor dkey={`fix:${convId}`} onSend={(plan) => onSend('', [{ type: 'workflow', plan }]).then((ok) => { if (ok) setWf('text'); })} />} />
  );
}
