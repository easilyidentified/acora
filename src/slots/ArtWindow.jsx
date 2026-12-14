import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArtifactBlock } from './ChatMessage.jsx';
import { cn } from 'cn';
import { ChevronLeft } from 'lucide-react';
import { ArtTools, ToolBtn, usePick, MemoBox, memoText, openOut, saveFile, PICKING } from './ArtTools.jsx';
import UrlView, { CopyLink, HOST } from './UrlView.jsx';
import { api, q, onSse, hostOf, openExt, copyText } from './awUtil.js';
import { useArtRelay, GrantBand } from './artRelay.jsx';
import { useAppTheme } from '../widgets/theme.js';
import Composer from './Composer.jsx';
import { PlanEditor } from './Plan.jsx';
import { artifactBlock } from '../../shared/artblocks.mjs';
import { PART_BYTES_MAX } from '../../shared/parts.mjs';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 대화 옆 창 아티팩트 탭 안의 하나 보기 (12-02 R5·R6, v9 S1·S3 · 12-14 S1 B-U2 시안 ArtsTab). 대화 화면(ConvPane)이 panel.key마다 바꿔 끼움 → 옆 창 아티팩트 탭([data-k~=aw-artpanel]) · 크게 = 전체 화면 팝업([data-art-full])
 *   머리 = ‹ 목록(onClose, 크게일 땐 없음) · 제목 · 도구 (닫기 X 없음: 옆 창 X가 닫음)
 * - 저장한 아티팩트 (v8 X6, 종류 무관): panel {key: `dash:<id>`, dash: {id}} = 대화 안 acora: 카드·채팅 옆 창 목록에서 → DashWindow
 *     머리 = 제목 · url 호스트 · 도구 줄 (url의 복사 = 링크 복사)
 *     몸 = html → 저장본 /raw?data=live (격리 iframe, 탭과 같은 응답) + 데이터 칸·커넥터 중계·머리 아래 허용 띠 = artRelay.jsx (탭과 같은 부품, v16 2단계) · url → UrlView (탭과 같은 부품) · 지워지면 창 닫힘 · 바뀜(DASHBOARD_UPDATED saved, 파일을 직접 고친 것 포함) = 다시 읽음
 *     메모·AI 패널 = 고칠 agent가 있을 때만: 이 대화의 agent가 그 아티팩트의 agent이고 주인 (canFix). 다른 agent 것·기본 비서 대화 = 보기 도구만
 *     보내기 = 이 대화에 글 + 맥락 ctx {kind:'artifact', id} (HTML 인용 없음 = 큰 아티팩트도 됨). 서버 ctxNote가 그 파일 경로를 붙이고 AI는 파일을 직접 고침
 * - 저장 안 한 아티팩트: panel {key: `${글 id}:${조각 번호}`, title, html} → BlockWindow. 보내기 = 그 아티팩트를 인용 조각(quote)으로 붙여
 *     고친 새 판은 그 보낸 글의 답(replyTo)으로 ConvPane이 창을 바꿈
 * - 도구 줄 = ArtTools (같은 부품): [agent에 저장](블록만) | 크게 보기 · 코멘트 · AI 고치기 · 복사 · ⋯(기본 앱에서 보기 · 내려받기) · 크게 보기 = 이 보기 그대로 전체 화면 팝업 (ConvPane이 panel.big으로 켬 → 도구·메모·AI 패널이 그대로)
 * - 메모 = iframe(?pick=1 고르기 스크립트) 안 요소를 골라 메모 → "이 부분(…): 메모" · AI 패널 = 창 아래 '고칠 점' 입력칸 (FixComposer). 둘 중 하나만 열림
 * 선택자: [data-k~=aw-artpanel] [data-art-panel] · [data-art-full] [data-art-dim] (크게) · [data-art-back] · [data-art-fix] (고칠 점 칸) · [data-dash-win=id] · 도구 줄 선택자는 ArtTools.jsx · UrlView.jsx
 */
export default function ArtWindow(props) {
  return props.panel.dash ? <DashWindow id={props.panel.dash.id} {...props} /> : <BlockWindow {...props} />;
}

// 크게 = 보기를 담은 칸 그대로 전체 화면 팝업 (시안 Full: inset-6 · rounded-3xl · shadow-pop). 칸을 옮기지 않아 메모·AI 패널·iframe 그대로
export const ART_FULL = 'fixed inset-6 z-float overflow-hidden rounded-3xl bg-box shadow-pop';

// ‹ 목록 (옆 창 안에서만, 크게 팝업에선 없음)
const ArtBack = ({ big, onClick }) => (big?.on ? null : <ToolBtn data-art-back label={t('artWindow.back')} onClick={onClick}><ChevronLeft className="size-[18px]!" strokeWidth={1.8} /></ToolBtn>);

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
      <div className="shrink-0 px-3 pt-1 pb-3" data-art-fix>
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
  const ai = !!(canFix && b && !url && (b.projectId || null) === (agentId || null)); // 고칠 agent = 이 대화의 agent가 그 아티팩트의 agent (주인)
  const m = useFixMode(frame, `${id}:${nonce}`);
  const relay = useArtRelay({ id, ME, frame, on: !!b && !url, dash: b, reload: () => load(false), flash }); // 데이터 칸·커넥터 중계 + 허용 띠 (탭과 같은 부품, v16 2단계)
  const raw = (more = '') => `/api/dashboards/${encodeURIComponent(id)}/raw?${q(ME)}&theme=${theme}${more}`;
  const send = async (body, parts = []) => {
    try { await onFix(body, parts, { kind: 'artifact', id }); m.setMode(null); return true; } catch (e) { flash(t('artWindow.sendFail', { v: e.reason || e.message })); return false; }
  };
  if (!b) return null;
  const html = () => api('GET', `/api/dashboards/${encodeURIComponent(id)}?${q(ME)}`).then((x) => String(x.html || '')); // 복사·내려받기 = 저장본 원문
  const fail = (e) => { flash(t('artWindow.openFail', { message: e.message })); throw e; };
  return <>
    <div data-k="cm-art" className="flex min-h-0 flex-1 flex-col" data-art-panel data-dash-win={id}>
      <div data-k="cm-art-bar" className="flex h-12 shrink-0 items-center gap-1 pr-3 pl-2.5">
        <ArtBack big={big} onClick={onClose} />
        <b data-k="cm-art-title" className="ml-1 min-w-0 shrink truncate text-[14px] font-semibold text-ink">{b.title}</b>
        {url && <span data-k="uv-host" className={cn(HOST, 'ml-1.5')}>{hostOf(b.url)}</span>}
        <span className="flex-1" />
        <ArtTools big={big} out={url ? () => openExt(b.url) : () => openOut(`${window.location.origin}${raw()}`, flash)} outTip={url ? t('common.openInBrowser') : undefined}
          memo={ai ? m.memo : undefined} fix={ai ? m.fix : undefined} copy={url ? undefined : () => html().then(copyText).catch(fail)} download={url ? undefined : () => html().then((x) => saveFile(`${b.title || 'artifact'}.html`, x)).catch(() => {})} />
        {url && <CopyLink url={b.url} flash={flash} />}
      </div>
      <GrantBand dash={b} ask={relay.ask} answer={relay.answer} />
      <div data-k={`cm-art-view ${m.mode === 'memo' ? 'picking' : ''}`} className={cn('relative flex min-h-0 flex-1 flex-col', m.mode === 'memo' && PICKING)}>
        {url ? <UrlView title={b.title} url={b.url} /> : <iframe ref={frame} key={nonce} data-k="cm-art-frame" className="block min-h-0 w-full flex-1 border-0 bg-white" title={b.title} sandbox="allow-scripts" src={raw(`&data=live${ai ? '&pick=1' : ''}`)} />}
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
    <ArtifactBlock fill title={panel.title} html={panel.html} agentId={agentId} as={ME} onOpen={onOpen} onSaved={onSaved} back={<ArtBack big={big} onClick={onClose} />}
      src={src} frameRef={frame} picking={m.mode === 'memo'} memo={src && m.memo} fix={src && m.fix} big={big} />
    {src && <FixParts m={m} send={send} convId={convId} conv={conv} ME={ME} flash={flash} />}
  </>;
}

// '고칠 점' 입력칸 (Composer lite + workflow 편집기): 아티팩트 창
// onSend(글, 조각) → Promise<성공 여부>. 실패하면 칸을 그대로 둠 (입력칸 = false 돌려줌, workflow 편집기 = 던짐: 둘 다 초안·첨부를 지우지 않는 약속)
function FixComposer({ convId, conv, ME, flash, onSend }) {
  const [text, setText] = useState('');
  const [wf, setWf] = useState('text');
  const sendFix = async (t, parts) => { const typed = text; setText(''); const ok = await onSend(t, parts); if (!ok) setText(typed); return ok; }; // false = 실패 → Composer가 첨부를 둠
  return (
    <Composer lite convId={convId} conv={conv} ME={ME} mode={wf} setMode={setWf} text={text} setText={setText} placeholder={t('artWindow.fixPlaceholder')} flash={flash} inputId={`fix-${convId}`}
      onSend={sendFix} planEditor={<PlanEditor dkey={`fix:${convId}`} onSend={(plan) => onSend('', [{ type: 'workflow', plan }]).then((ok) => { if (!ok) throw new Error('SEND_FAILED'); setWf('text'); })} />} />
  );
}
