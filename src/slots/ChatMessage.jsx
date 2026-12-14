import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Markdown, { defaultUrlTransform } from 'react-markdown';
import { MD_PLUGINS, CodeBlock, CodeBox } from '../md.jsx';
import { cn } from 'cn';
import { Bot, Box, Check, ChevronDown, ChevronLeft, ChevronRight, Copy, FilePen, FileText, FolderUp, Globe, LayoutGrid, Plug, Search, Terminal, Upload, Wrench, X } from 'lucide-react';
import { Tip } from '@/components/Tip';
import { Button } from '@/components/ui/button';
import { api, copyText, ago, fullTime } from './awUtil.js';
import { artifactCsp } from '../../shared/blockcsp.mjs';
import { ArtTools, openOut, saveFile, PICKING } from './ArtTools.jsx';
import { termLabel } from '../../shared/terms.mjs';
import { toolWord } from './ApprovalCard.jsx';
import { useUiPrefs } from '../genui/prefs.js';
import { useZoom } from '../genui/Zoom.jsx';
import '../genui/genui.css';
import WidgetCard from '../widgets/WidgetCard.jsx';
import { useAppTheme } from '../widgets/theme.js';
import { themeHtml } from '../../shared/artifactTheme.mjs';
import { withData } from '../../shared/artifactData.mjs';
import { PartList } from './PartCard.jsx';
import WorkflowCard, { CardCanvas } from './WorkflowCard.jsx';
import { CardMap } from './PlanMap.jsx';
import { addrOf, packMap } from '../../shared/wfpack.mjs';
import { msgParts, partFileUrl } from '../../shared/parts.mjs';
import { splitArtifacts } from '../../shared/artblocks.mjs';
import { t } from '../../shared/i18n/index.mjs';
import { withChips } from './AddrChip.jsx';
import AppCard from '../genui/AppCard.jsx';

/**
 * 채팅 글 하나 (계약: docs/specs/batch-e-u-html.md)
 * - 사람 글 = 글자 그대로 / AI 글 = 마크다운 (HTML은 글자로만 보임, dangerouslySetInnerHTML 없음)
 * - ```artifact title="..."``` 블록 = 격리 iframe (sandbox="allow-scripts"만, srcdoc + CSP: Claude 아티팩트와 같은 접속 + 앱 /lib/) + 도구 줄 [agent에 저장] | 크게 보기 · 기본 앱에서 보기 (12-02 R6, 코드 보기·blob 새 창 없앰)
 * - ```ui``` · ```widget``` 블록 = 대화 속 요소 상자(src/genui/Box.jsx: 제목 · 전체 화면 · 저장, 숫자 등은 상자 없이). ```widget = 옛 대화용 {type, title?, data} (src/widgets: chart·table·image·ui). 틀리면 한 줄만 (원본 JSON 없음)
 * - 링크 acora:artifact/<agentId>/<dashId> = 아티팩트 카드 (큰 아티팩트 카드와 같은 ArtifactCard, 제목만) → onOpen(kind, id, extra). 옛 acora:automation·wf·board 링크(11-28 제거)는 글자만
 *   종류는 서버 기록(GET /api/dashboards/:id?meta=1, 한 번 읽어 둠) → data-acora-kind만 (12-13 주인: 카드는 종류 구분 없이 제목만) · 대화 옆 창에서 보는 중 = 켜짐 (panelKey `dash:<id>`)
 * - msg.steps(AI가 한 단계, 글 배열) = 답 위 접힌 줄 "N단계 마침" → 누르면 목록 (0개면 줄 없음)
 * - 단계에 app(MCP 앱 도구 결과, T5b)이 있으면 단계 줄 아래 앱 카드 (src/genui/AppCard.jsx, 대화 화면만 = convId 있을 때)
 * - 글 속 주소(인터넷·파일·폴더·skill) = 칩 (shared/addrs.mjs, 내 말·AI 말 모두. 마크다운 링크는 링크 그대로)
 * - acts = 마지막 AI 답 아래 복사 (시안 Chat). 대화 화면(ConvPane·PanelChat)만 줌 (Workflows 예시 등은 없음). 옛 ⋯ 메뉴는 archive/msg-more/
 * - live = 흘려보내는 중인 부분 답 (아티팩트는 다 올 때까지 iframe 대신 이름 줄만)
 * - 그림·첨부 주소 = 주소 종류 표 하나 shared/wfpack.mjs addrOf (media: · draft:<planId>/<이름> · community:<key>) → 같은 출처 서버 길. 모르는 주소·인터넷 사진 = 설명 글만
 *   그림 아닌 주소(첨부) = 내려받기 링크 · 링크 [글](주소)도 같은 표 (v7 W7 ②)
 * - 문단 안이 그림 2개 이상뿐 = 넘겨 보기 (v7 W7 ①, 누르면 크게 = useZoom)
 * - wf = workflow 소개(readme)에서만 {id, plan, big, onExpand}: 빈 ```workflow 블록 = 이 꾸러미 plan. 패널 = 지도 + [캔버스 펼치기](onExpand) · 크게 보기 = 읽기 전용 캔버스
 *   (실행·가져오기·복사 없음 = 신뢰 확인을 피할 길 없음). 대화에서는(wf 없음) 코드 블록 그대로 (v7 W7 ③)
 * 선택자: [data-media=id] [data-addr=media|draft|community] [data-img-alt] [data-file-link] [data-carousel=n] [data-car-prev] [data-car-next] [data-car-at] [data-readme-wf] [data-readme-canvas]
 */
const MAX_H = 640, MIN_H = 80;

// 글 → 조각 나누기 = shared/artblocks.mjs 하나 (서버 메시지 속 아티팩트 raw 길과 같은 번호)
export { splitArtifacts };

// 아티팩트 HTML 앞머리에 base(앱 주소, /lib/ 상대 주소용) + CSP + 높이 알림 스크립트를 끼움
const RESIZE = `<script>(function(){var l=-1;function s(){var d=document.documentElement,b=document.body,h=Math.ceil(Math.max(d.scrollHeight,b?b.scrollHeight:0));if(h!==l){l=h;parent.postMessage({acoraArtifact:1,h:h},'*');}}`
  + `try{var r=new ResizeObserver(s);r.observe(document.documentElement);addEventListener('DOMContentLoaded',function(){if(document.body)r.observe(document.body);s();});}catch(e){}addEventListener('load',function(){s();setTimeout(s,300);setTimeout(s,1200);});})();</script>`;
const escAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
export function buildSrcdoc(html, origin = window.location.origin) {
  const head = `<base href="${escAttr(origin)}/"><meta http-equiv="Content-Security-Policy" content="${escAttr(artifactCsp(origin))}">${RESIZE}`;
  const s = String(html || '');
  for (const re of [/<head\b[^>]*>/i, /<html\b[^>]*>/i, /<!doctype[^>]*>/i]) {
    const m = s.match(re);
    if (m) return s.slice(0, m.index + m[0].length) + head + s.slice(m.index + m[0].length);
  }
  return `<!DOCTYPE html><html><head><meta charset="utf-8">${head}</head><body>${s}</body></html>`;
}

// 11-25: 큰 아티팩트(HTML 5000자 넘음)는 대화 안에 카드만, 누르면 오른쪽 패널 (claude.ai처럼). 패널 = ArtifactBlock fill
export const BIG_ART = 5000;
export const isBigArt = (html) => String(html || '').length > BIG_ART;
// 패널로 갈지 (생성형 UI 규격 5절): AI가 display를 적으면 그대로, 없으면 크기 기준 (예비)
export const artInPanel = (art) => (art?.display === 'panel' ? true : art?.display === 'inline' ? false : isBigArt(art?.html));
function ArtifactCard({ title, active, onClick, ...rest }) { // 시안 ResultCard 모양, 제목만 (종류 아이콘·부제 없음). 보는 중 = 테두리 고리
  return (
    <Tip label={active ? t('chatMessage.artifactCard.viewing') : t('chatMessage.artifactCard.open')}>
      <button type="button" data-k={`cm-art-card ${active ? 'on' : ''}`} data-art-card aria-pressed={!!active} onClick={onClick} {...rest}
        className={cn('flex w-full max-w-[420px] items-center rounded-2xl bg-box px-4 py-3.5 text-left shadow-soft transition-shadow snap hover:shadow-pop', active && 'shadow-[0_0_0_1.5px_var(--a-run)] hover:shadow-[0_0_0_1.5px_var(--a-run)]')}>
        <b data-k="aw-ellipsis" className="min-w-0 flex-1 truncate text-[14.5px] font-semibold text-ink">{title}</b>
      </button>
    </Tip>
  );
}

// 대화 속 아티팩트 블록의 격리 iframe 문서 (앱 테마를 <html data-theme>로 넘김, 바뀌면 다시). 채팅 옆 패널 갤러리 미리보기도 같은 것 (12-01 E)
export const useArtSrcdoc = (html) => { const theme = useAppTheme(); return useMemo(() => buildSrcdoc(withData(themeHtml(html, theme), null)), [html, theme]); };
// 대화 메시지 속 아티팩트 raw 주소 (서버 GET /api/convs/:id/messages/:mid/art/:i/raw, 저장본 /raw와 같은 응답). src = {convId, msgId, i}
export const artRaw = (src, as, more = '') => `/api/convs/${encodeURIComponent(src.convId)}/messages/${encodeURIComponent(src.msgId)}/art/${src.i}/raw?as=${encodeURIComponent(as)}${more}`;
// 도구 줄 (12-02 R6): [agent에 저장](글만) | 아이콘 = ArtTools (저장본 탭과 같은 부품): 크게 보기(big {on, toggle} = 전체 화면 팝업, 손잡이 없으면 안 보임) · 기본 앱에서 보기(src 있을 때) · 메모·AI 패널(대화 옆 창이 줄 때) · back = 머리 맨 앞 ‹ 목록 (옆 창 안, ArtWindow)
// src 있는 창(fill) = iframe이 raw 길(?pick=1, 메모 고르기 스크립트) · 그 밖 = srcdoc. frameRef = 메모 고르기(usePick)용
export function ArtifactBlock({ title, html, agentId, as, onOpen, onSaved, fill = false, back = null, src = null, frameRef, memo, fix, big, picking = false }) {
  const theme = useAppTheme();
  const srcdoc = useArtSrcdoc(html); // 저장은 원본 html 그대로
  const csp = useMemo(() => artifactCsp(window.location.origin), []);
  const own = useRef(); const frame = frameRef || own;
  const [h, setH] = useState(200);
  const [saved, setSaved] = useState(null); // 저장된 아티팩트 id
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const raw = fill && src ? artRaw(src, as, `&theme=${theme}&pick=1`) : null;
  useEffect(() => {
    const on = (e) => {
      if (!frame.current || e.source !== frame.current.contentWindow || !e.data || e.data.acoraArtifact !== 1) return;
      const n = Number(e.data.h); if (Number.isFinite(n)) setH(Math.min(MAX_H, Math.max(MIN_H, Math.ceil(n))));
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    if (saving) return;
    setSaving(true); setErr('');
    try {
      const r = await api('POST', agentId ? `/api/projects/${encodeURIComponent(agentId)}/dashboards` : '/api/dashboards', { as, kind: 'html', title, html }); // agent 없는 대화(기본 비서) = agent 없는 아티팩트 (v19 B2)
      setSaved(r.dashboard?.id || ''); onSaved?.(r.dashboard);
    } catch (e) { setErr(t('chatMessage.artifactBlock.saveFail', { message: e.message })); }
    setSaving(false);
  };
  const out = src ? () => openOut(`${window.location.origin}${artRaw(src, as, `&theme=${theme}`)}`, (t) => setErr(t)) : null;
  const saveName = termLabel('artifact_save');
  return (
    <div data-k="cm-art" className={cn('flex flex-col overflow-hidden', fill ? 'min-h-0 flex-1' : 'rounded-2xl bg-box shadow-soft')} data-artifact {...(fill ? { 'data-art-panel': '' } : {})}>
      <div data-k="cm-art-bar" className={cn('flex h-12 shrink-0 items-center gap-1', fill ? 'pr-3 pl-2.5' : 'pr-2.5 pl-4')}>
        {back}<b data-k="cm-art-title" className={cn('min-w-0 flex-1 truncate text-[14px] font-semibold text-ink', back && 'ml-1')}>{title}</b>
        {saved !== null ? (
          <span className="flex shrink-0 items-center gap-1 px-1.5 text-[12.5px] text-ok" data-art-saved>
            <Check className="size-3.5" />{t('chatMessage.artifactBlock.saved')}
            {saved && <Tip label={t('chatMessage.artifactBlock.openSaved')}><Button variant="ghost" size="sm" className="h-7 rounded-lg px-2 text-[12.5px] text-ink" data-art-opensaved onClick={() => onOpen?.('artifact', saved, { agentId })}>{t('common.open')}</Button></Tip>}
          </span>
        ) : (
          <Tip label={t(agentId ? 'chatMessage.artifactBlock.saveTip' : 'chatMessage.artifactBlock.saveTipHome')}><Button variant="ghost" size="sm" className="h-7 shrink-0 rounded-lg px-2.5 text-[12.5px] text-sub hover:text-ink" data-art-save disabled={saving} onClick={save}>{saving ? t('chatMessage.artifactBlock.saving') : agentId ? saveName : t('common.save')}</Button></Tip>
        )}
        <ArtTools big={big} out={out} memo={memo} fix={fix} copy={() => copyText(String(html || '')).catch((e) => { setErr(e.message); throw e; })} download={() => saveFile(`${title || 'artifact'}.html`, String(html || ''))} />
      </div>
      {err && <div data-k="cm-art-err" className="px-4 pb-1.5 text-[12.5px] text-err">{err}</div>}
      <div data-k={`cm-art-view ${picking ? 'picking' : ''}`} className={cn('relative', fill && 'flex min-h-0 flex-1 flex-col', picking && PICKING)}>
        {raw ? <iframe ref={frame} key={raw} data-k="cm-art-frame" className={cn('block w-full border-0 bg-white', fill && 'min-h-0 flex-1')} title={title} sandbox="allow-scripts" src={raw} />
          : <iframe ref={frame} data-k="cm-art-frame" className={cn('block w-full border-0 bg-white', fill && 'min-h-0 flex-1')} title={title} sandbox="allow-scripts" csp={csp} srcDoc={srcdoc} style={fill ? undefined : { height: h }} />}
      </div>
    </div>
  );
}

// acora: 링크 → { kind, id, extra } (모르는 형식이면 null)
export function parseAcora(href) {
  const m = String(href || '').match(/^acora:artifact\/([^/?#\s]+)\/([^/?#\s]+)$/i);
  try { return m ? { kind: 'artifact', id: decodeURIComponent(m[2]), extra: { agentId: decodeURIComponent(m[1]) } } : null; } catch { return null; } // 깨진 % = 모르는 형식
}
// 저장한 아티팩트 기록 (종류·주소): 아티팩트마다 한 번만 읽음 (못 읽음 = null)
const metas = new Map();
const dashMeta = (id, as) => {
  const k = `${as}:${id}`;
  if (!metas.has(k)) metas.set(k, api('GET', `/api/dashboards/${encodeURIComponent(id)}?as=${encodeURIComponent(as || '')}&meta=1`).then((x) => x.dashboard || null).catch(() => null));
  return metas.get(k);
};
function AcoraCard({ t, children, as, onOpen, openKey }) {
  const [d, setD] = useState(null);
  useEffect(() => { let off = false; dashMeta(t.id, as).then((x) => { if (!off) setD(x); }); return () => { off = true; }; }, [t.id, as]);
  return <ArtifactCard title={children} active={openKey === `dash:${t.id}`}
    data-acora={`${t.kind}:${t.id}`} data-acora-kind={d?.kind || ''} onClick={() => onOpen?.(t.kind, t.id, t.extra)} />;
}
const urlTransform = (u) => (/^acora:/i.test(u) || /^file:\/\/\//i.test(u) || addrOf(u) ? u : defaultUrlTransform(u)); // file:/// = 이 PC 위치 링크 (FileLoc, v9 K) // 주소 종류 표의 주소는 그대로 두고 부품(MdImage·a)이 서버 길로 바꿈
// 첨부 링크 (그림 아닌 주소·링크 글): 서버가 attachment로 보냄 → 내려받기 (앱 화면을 떠나지 않음)
// 이 PC 위치 링크 (v9 K): file:///… → 누르면 폴더 열기·파일은 고른 채 탐색기·Finder (실행 없음, 메인 revealPath). 바탕화면 앱만 링크, 브라우저 = 글자
const safeDecode = (s) => { try { return decodeURI(s); } catch { return s; } }; // AI 글 속 깨진 %는 그대로 (그리는 중 오류 = 화면 전체가 꺼짐)
function FileLoc({ href, children }) {
  const [miss, setMiss] = useState(false);
  const go = window.acoraDesktop?.revealPath;
  if (!go) return <span data-file-loc="">{children}</span>;
  return <Tip label={safeDecode(href.replace(/^file:\/\/\/?/i, ''))}><a href={href} className="inline-flex items-center gap-1" data-file-loc={href} onClick={(e) => { e.preventDefault(); go(href).then((ok) => setMiss(!ok), () => setMiss(true)); }}>
    <FolderUp className="size-[13px] shrink-0" />{children}{miss && <span className="ml-1.5 text-[12px] text-err" data-file-loc-miss>{t('chatMessage.fileLoc.missing')}</span>}</a></Tip>;
}
const FileLink = ({ a, children }) => <a href={a.url} download data-file-link data-addr={a.kind}>{children}</a>;
// 마크다운 속 사진 (A층): 주소 종류 표의 그림만 (PC 안 서버 길). 인터넷 주소 사진은 설명 글만 (외부 접속·추적 막기). 제목 "s|m|l" = 크기. 누르면 크게 (+ media:는 출처)
//   사진 포함 설정(prefs)은 AI가 받은 사진(media:)만 — workflow 소개 그림(draft:·community:)은 쓴 사람 것
function MdImage({ src, alt, title }) {
  const prefs = useUiPrefs();
  const [open, zoomView] = useZoom();
  const a = addrOf(src);
  if (!a || (a.kind === 'media' && (!prefs.photos || prefs.viz === 'off'))) return alt ? <span className="gu-alt" data-img-alt>{t('chatMessage.mdImage.alt', { alt })}</span> : null;
  if (!a.image) return <FileLink a={a}>{alt || a.value.split('/').pop()}</FileLink>;
  const size = ['s', 'm', 'l'].includes(title) ? title : 'm';
  return <>
    <img data-k={`gu-img ${size}`} className={`gu-img ${size}`} src={a.url} alt={alt || ''} title={alt || ''} data-addr={a.kind} {...(a.kind === 'media' ? { 'data-media': a.value } : {})} loading="lazy" onClick={() => open(a.url, alt)} />
    {zoomView}
  </>;
}
// 넘겨 보기 (v7 W7 ①): 문단 안이 그림 2개 이상뿐일 때. 한 장씩 = 같은 MdImage (누르면 크게)
const onlyImgs = (node) => {
  const kids = (node?.children || []).filter((c) => !(c.type === 'text' && !c.value.trim()));
  return kids.length >= 2 && kids.every((c) => c.type === 'element' && c.tagName === 'img') ? kids.map((c) => c.properties) : null;
};
const CAR_NAV = 'absolute top-[70px] grid size-[30px] place-items-center rounded-full bg-black/55 text-white';
function Carousel({ imgs }) {
  const [i, setI] = useState(0), n = imgs.length;
  return (
    <div className="relative my-1.5 overflow-hidden rounded-lg bg-tint" data-carousel={n}>
      <div data-k="cm-car-v" className="grid h-[170px] place-items-center"><MdImage key={i} src={imgs[i].src} alt={imgs[i].alt} title="l" /></div>
      <Tip label={t('chatMessage.carousel.prev')}><button type="button" className={cn(CAR_NAV, 'left-2')} data-car-prev aria-label={t('chatMessage.carousel.prev')} onClick={() => setI((i + n - 1) % n)}><ChevronLeft className="size-4" /></button></Tip>
      <Tip label={t('chatMessage.carousel.next')}><button type="button" className={cn(CAR_NAV, 'right-2')} data-car-next aria-label={t('chatMessage.carousel.next')} onClick={() => setI((i + 1) % n)}><ChevronRight className="size-4" /></button></Tip>
      <div className="flex h-7 items-center justify-center gap-[5px] text-[11px] text-faint">{imgs.map((_, j) => <i key={j} data-k={j === i ? 'on' : ''} className={cn('block size-1.5 rounded-full', j === i ? 'bg-ink' : 'bg-off')} />)}<span className="ml-1.5 tabular-nums" data-car-at>{i + 1} / {n}</span></div>
    </div>
  );
}
// workflow 소개 속 ```workflow 블록 (v7 W7 ③): 패널 = 지도 + [캔버스 펼치기] → 크게 보기 · 크게 보기 = 읽기 전용 캔버스 (ProposalCard·대화 카드와 같은 CardCanvas)
const codeText = (c) => (c.children || []).map((x) => x.value || '').join('');
function ReadmeWf({ wf }) {
  if (wf.big) return <div data-k="big" className="my-1.5 overflow-hidden rounded-lg" data-readme-wf data-readme-canvas><CardCanvas dkey={`readme:${wf.id}`} plan={wf.plan} readOnly /></div>;
  const steps = wf.plan.nodes.filter((n) => n.kind === 'step').length;
  return (
    <Tip label={t('chatMessage.readmeWf.expandTip')}>
      <button type="button" className="my-1.5 flex h-9 w-full items-center gap-1.5 rounded-lg bg-tint px-2.5 text-left text-[13px] text-ink-2 transition-colors snap hover:bg-hover hover:text-ink" data-readme-wf onClick={wf.onExpand}>
        <ChevronRight className="size-3.5 shrink-0" /><span className="min-w-0 flex-1 truncate">{t('chatMessage.readmeWf.expand', { steps })}</span><span className="flex shrink-0"><CardMap map={packMap(wf.plan)} /></span>
      </button>
    </Tip>
  );
}

// 글 조각(문자열)만 주소 칩으로 (링크·코드 등 요소는 그대로)
const chipKids = (kids) => React.Children.map(kids, (k) => (typeof k === 'string' ? withChips(k) : k));
export function AiText({ text, onOpen, as, wf, openKey }) {
  const components = useMemo(() => ({
    a: ({ href, children }) => {
      if (/^acora:/i.test(href || '')) {
        const t = parseAcora(href);
        if (!t) return <span>{children}</span>;
        return <AcoraCard t={t} as={as} onOpen={onOpen} openKey={openKey}>{children}</AcoraCard>;
      }
      if (/^file:\/\/\//i.test(href || '')) return <FileLoc href={href}>{children}</FileLoc>;
      const f = addrOf(href);
      if (f) return <FileLink a={f}>{children}</FileLink>;
      return href ? <a href={href} target="_blank" rel="noreferrer noopener">{children}</a> : <span>{children}</span>;
    },
    img: MdImage,
    p: ({ node, children }) => { const imgs = onlyImgs(node); return imgs ? <Carousel imgs={imgs} /> : <p>{chipKids(children)}</p>; },
    li: ({ node, children, ...rest }) => <li {...rest}>{chipKids(children)}</li>, // eslint-disable-line no-unused-vars
    pre: ({ node, children }) => {
      const c = node?.children?.[0];
      const langs = c?.tagName === 'code' ? [].concat(c.properties?.className || []) : [];
      if (wf && langs.includes('language-workflow') && !codeText(c).trim()) return <ReadmeWf wf={wf} />;
      if (wf && langs.includes('language-prompt')) return null; // 소개 속 ```prompt = 사이트에서만 보이는 블록 (v13). 앱 설명 창에는 안 나옴
      return <CodeBlock node={node}>{children}</CodeBlock>;
    },
  }), [onOpen, as, wf, openKey]);
  return <Markdown remarkPlugins={MD_PLUGINS} urlTransform={urlTransform} components={components}>{text}</Markdown>;
}

// 답의 단계 (v10 E): {t:'text', text}(중간 말) | {t:'tool', name, summary, input?, result?, err?} | 옛 글자 줄 "도구 · 요약". 끝난 답·답하는 중이 같은 줄 부품 (StepRow)
// 11-25: 앞의 도구 이름(Bash·mcp__…)은 쉬운 말로 (ApprovalCard toolWord)
export const isSay = (x) => x?.t === 'text';
const stepParts = (x) => {
  if (typeof x !== 'string') return { name: x?.name || '', summary: x?.summary || '' };
  const i = x.indexOf(' · ');
  return i > 0 && /^[\w-]+$/.test(x.slice(0, i)) ? { name: x.slice(0, i), summary: x.slice(i + 3) } : { name: '', summary: x };
};
export const stepText = (x) => { if (isSay(x)) return x.text; const s = stepParts(x); return s.name ? `${toolWord(s.name)} · ${s.summary}` : s.summary; };
export const stepOf = (x) => (typeof x === 'string' ? { summary: x, ...stepParts(x) } : x);
// 단계 종류 아이콘 (시안 Steps). 종류 이름 = 아이콘 툴팁
const STEP_IC = { Read: FileText, Write: FilePen, Edit: FilePen, MultiEdit: FilePen, NotebookEdit: FilePen, Glob: Search, Grep: Search, WebSearch: Search, WebFetch: Globe, Bash: Terminal, PowerShell: Terminal, Task: Bot, Agent: Bot };
const StepIcon = ({ name }) => { const I = STEP_IC[name] || (String(name).startsWith('mcp__') ? Plug : Wrench); return <Tip label={name ? toolWord(name) : t('chatMessage.stepsHead.step')}><I className="size-[15px] text-sub" strokeWidth={1.8} /></Tip>; };
// 단계 한 줄: 종류 아이콘 + 짧은 글 (답하는 중 = 진행 표시 + 종류 · 글). 보낸 내용·결과가 있으면 누르면 펼침
export const STEP_LI = 'flex min-h-8 flex-col justify-center text-[13.5px] text-ink-2';
export function StepRow({ x, mark }) {
  const [open, setOpen] = useState(false);
  const more = !!(x.input || x.result);
  const head = <><span className="grid size-[15px] shrink-0 place-items-center">{mark || <StepIcon name={x.name} />}</span><span className="min-w-0 truncate" data-step-text>{mark ? stepText(x) : x.summary || toolWord(x.name)}</span>{x.err && <span className="shrink-0 text-err" data-step-err>{t('common.failed')}</span>}</>;
  return (
    <li data-k={`${x.err ? 'err' : ''}`} className={STEP_LI} data-step>
      {more ? <Tip label={open ? t('common.collapse') : t('chatMessage.stepRow.toggleTip')}><button type="button" className="flex min-h-8 max-w-full items-center gap-2.5 text-left hover:text-ink" data-step-toggle aria-expanded={open} onClick={() => setOpen((o) => !o)}>{head}</button></Tip>
        : <div className="flex min-h-8 max-w-full items-center gap-2.5">{head}</div>}
      {open && <div className="mt-1 mb-2 ml-6 flex flex-col gap-1" data-step-io>
        {x.input && <><div className="text-[11px] text-faint">{t('chatMessage.stepRow.sent')}</div><CodeBox wrap text={x.input} /></>}
        {x.result && <><div className="text-[11px] text-faint">{t('chatMessage.stepRow.result')}</div><CodeBox wrap text={x.result} /></>}
      </div>}
    </li>
  );
}
export const StepSay = ({ x }) => <li className="line-clamp-4 py-1 text-[13px] leading-[1.6] whitespace-pre-wrap break-words text-faint" data-step-say>{x.text}</li>;
// 끝난 답의 단계 목록 (시안 Steps 펼친 목록): 왼쪽 밝은 줄 하나 · 줄마다 종류 아이콘
export const STEP_OL = 'm-0 flex list-none flex-col gap-0.5 pl-4';
function StepList({ steps }) {
  return <ol className={cn(STEP_OL, 'mt-1 ml-[17px] [box-shadow:inset_1.5px_0_0_var(--a-sel)]')} data-steps-list>{steps.map((x, i) => (isSay(x) ? <StepSay key={i} x={x} /> : <StepRow key={i} x={stepOf(x)} />))}</ol>;
}
// 답 위 접힌 줄 (시안 Steps): 'N단계 마침' → 누르면 목록
export const STEPS_HEAD = 'flex h-8 items-center gap-2 self-start rounded-lg px-2 text-[13.5px] font-medium text-sub transition-colors snap hover:bg-hover hover:text-ink-2';
function Steps({ steps }) {
  const [open, setOpen] = useState(false);
  const n = steps.filter((x) => !isSay(x)).length || steps.length;
  return (
    <div data-k={`${open ? 'open' : ''}`} className="-ml-2 flex flex-col" data-steps={steps.length}>
      <button type="button" data-k="cm-steps-h" className={STEPS_HEAD} data-steps-toggle aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="grid size-[18px] place-items-center rounded-full bg-chip text-sub"><Check className="size-3" strokeWidth={3} /></span>
        <span>{t('chatMessage.steps.done', { n })}</span>
        <ChevronDown className={cn('size-3.5 transition-transform snap', open && 'rotate-180')} />
      </button>
      {open && <StepList steps={steps} />}
    </div>
  );
}
// 답하는 중 표시 (진행 표시)
export const STEP_MARK = {
  running: <span className="size-[13px] animate-spin rounded-full border-[1.6px] border-off border-t-ink [animation-duration:.9s] motion-reduce:animate-none" />,
  done: <Check className="size-3.5 text-sub" strokeWidth={2.4} />,
  failed: <X className="size-3.5 text-err" strokeWidth={2.4} />,
};

// onPanel(art {key, title, html}) = 큰 아티팩트를 오른쪽 패널로 (대화 화면만 줌, 패널 대화 등은 없음 → 전처럼 대화 안에 그림) · panelKey = 지금 패널에 열린 것
// 말풍선 (시안 Chat): 내 말 = 오른쪽 둥근 풍선 · AI 답 = 상자 없는 글. Bots 화면(ConvPane data-via=bots)은 메신저처럼 AI 답도 풍선
export const BUBBLE = 'max-w-[78%] rounded-[20px] bg-bubble px-4 py-2.5 text-[15px] leading-[1.6] whitespace-pre-wrap break-words text-ink in-data-[via=bots]:rounded-[18px_4px_18px_18px] in-data-[via=bots]:bg-primary in-data-[via=bots]:text-primary-foreground';
const AI_TEXT = 'md-text text-[15px] leading-[1.75] break-words text-ink in-data-[via=bots]:max-w-[80%] in-data-[via=bots]:self-start in-data-[via=bots]:rounded-[4px_18px_18px_18px] in-data-[via=bots]:bg-bubble in-data-[via=bots]:px-3.5 in-data-[via=bots]:py-2.5 in-data-[via=bots]:leading-[1.6]';
// 사람 글 = 조각 미리보기(PartCard, S3) + 글. 옛 글의 "첨부:\n- 경로"도 같은 미리보기로 (legacyAttachments)
function HumanBody({ msg, convId, as }) {
  const { text, parts } = useMemo(() => msgParts(msg), [msg.text, msg.parts]); // eslint-disable-line react-hooks/exhaustive-deps
  const srcOf = convId ? (p, i) => partFileUrl(convId, msg.id, i, as) : null; // 첨부 바이트 주소 (v10 D)
  return <div className="flex flex-col items-end gap-2.5 self-stretch">{parts.length > 0 && <PartList end parts={parts} srcOf={srcOf} />}{String(text || '').trim() && <div data-k="aw-bubble" className={BUBBLE}>{withChips(text)}</div>}</div>;
}
// agent 글의 조각 (11-28 P1, workflow_draft 도구 → msg.parts): workflow = 그림 + [가져오기] [복사], 그 밖은 미리보기
// 11-29 C6: workflow 카드 = 입력칸과 같은 편집기, 고친 판은 글·조각마다 따로 기억 (dkey card:<글 id>:<i>)
function AgentParts({ parts, msgId, convId, as }) {
  return <>{parts.map((p, i) => (p.type === 'workflow' ? <WorkflowCard key={i} title={p.title} plan={p.plan} dkey={`card:${msgId}:${i}`} /> : <PartList key={i} parts={[p]} srcOf={convId ? () => partFileUrl(convId, msgId, i, as) : null} />))}</>;
}

// 올리기 양식 카드 (v9 G2, AI 도구 workflow_upload_draft → msg.wfUpload {planId}): [올리기 창 열기] = Workflows 화면 + 그 workflow가 골라진 올리기 창 (올리기는 사람이 누름)
function WfUploadCard({ planId }) {
  return (
    <div className="flex max-w-[520px] items-center gap-2.5 rounded-xl bg-tint px-3 py-2.5 text-ink-2" data-wf-upload-card={planId}>
      <Upload className="size-[15px] shrink-0" /><b className="flex-1 text-[13px] font-semibold text-ink">{t('chatMessage.wfUpload.title')}</b>
      <Tip label={t('chatMessage.wfUpload.openTip')}><Button size="sm" className="rounded-full" data-wf-upload-open onClick={() => window.dispatchEvent(new CustomEvent('acora:wf-upload', { detail: { planId } }))}>{t('chatMessage.wfUpload.open')}</Button></Tip>
    </div>
  );
}

// 답 아래 줄 (시안 Chat): 마지막 AI 답(뒤에 AI 답 data-ai·답하는 중 data-live가 없는 것)에만 복사 하나. 12-13 주인: 소리 내어 읽기·좋아요·시간 없음
//   옛 ⋯ 메뉴(MsgMore [다른 대화로])는 12-02 사용자 결정으로 뺌 → archive/msg-more/ · 선택자: [data-msg-acts] [data-msg-copy]
const clock = { now: Date.now(), subs: new Set(), t: 0 };
const clockSub = (f) => {
  clock.subs.add(f);
  if (!clock.t) clock.t = setInterval(() => { clock.now = Date.now(); for (const g of clock.subs) g(); }, 30000);
  return () => { clock.subs.delete(f); if (!clock.subs.size) { clearInterval(clock.t); clock.t = 0; } };
};
const ACT = 'grid size-8 place-items-center rounded-lg transition-colors snap hover:bg-hover hover:text-ink';
// 복사 · 시간: 마우스를 올리면 (내 말 · AI 답 모두), 마지막 AI 답은 늘 보임 (시안). 소리 내어 읽기는 12-13 주인 결정으로 뺌
// 갈래 ‹ i/n › (C4, claude.ai식): 다른 버전이 있는 내 말(msg.branch = 형제 글 id들, 서버)에만, 늘 보임 · 누르면 onBranch(그 글 id) = 그 버전의 대화 · [data-msg-branch] [data-branch-prev|next]
function MsgActs({ msg, human, onBranch }) {
  const [copied, setCopied] = useState(false);
  useSyncExternalStore(clockSub, () => clock.now); // 시계가 가면 다시 그림 (시각은 그릴 때 지금으로)
  useEffect(() => { if (!copied) return undefined; const t = setTimeout(() => setCopied(false), 1500); return () => clearTimeout(t); }, [copied]);
  const copy = () => copyText(String(msg.text || '')).then(() => setCopied(true), () => {});
  const at = msg.createdAt, br = onBranch && msg.branch?.length > 1 ? msg.branch : null, bi = br ? br.indexOf(msg.id) : -1;
  return (
    <div data-msg-acts className={cn('-mt-1.5 -mb-3 flex items-center gap-0.5 text-faint opacity-0 transition-opacity snap group-hover/msg:opacity-100 focus-within:opacity-100 [[data-ai]:not(:has(~[data-ai])):not(:has(~[data-live]))>&]:opacity-100', br && 'opacity-100', human ? '-mr-1.5' : '-ml-1.5')}>
      {br && <span className="mr-1 flex items-center text-[12px] text-sub tabular-nums" data-msg-branch={`${bi + 1}/${br.length}`}>
        <Tip label={t('chatMessage.branch.prev')}><button type="button" className={cn(ACT, 'size-7 disabled:pointer-events-none disabled:opacity-40')} data-branch-prev aria-label={t('chatMessage.branch.prev')} disabled={bi <= 0} onClick={() => onBranch(br[bi - 1])}><ChevronLeft className="size-[15px]" /></button></Tip>
        <span>{bi + 1}/{br.length}</span>
        <Tip label={t('chatMessage.branch.next')}><button type="button" className={cn(ACT, 'size-7 disabled:pointer-events-none disabled:opacity-40')} data-branch-next aria-label={t('chatMessage.branch.next')} disabled={bi >= br.length - 1} onClick={() => onBranch(br[bi + 1])}><ChevronRight className="size-[15px]" /></button></Tip>
      </span>}
      <Tip label={copied ? t('chatMessage.msgActs.copied') : t('common.copy')}>
        <button type="button" data-k="ib" className={ACT} data-msg-copy aria-label={copied ? t('chatMessage.msgActs.copied') : t('common.copy')} onClick={copy}>{copied ? <Check className="size-[15px]" /> : <Copy className="size-[15px]" />}</button>
      </Tip>
      {at && <Tip label={fullTime(at)}><time className="ml-1.5 cursor-default text-[12px] whitespace-nowrap text-faint" data-msg-time dateTime={at} aria-label={fullTime(at)}>{ago(at)}</time></Tip>}
    </div>
  );
}

// 흘러오는 중인 요소 자리 (반쯤 온 JSON은 그리지 않음): 대화 속 요소 상자와 같은 모양의 이름 줄만
const Pending = ({ label, ...rest }) => <div className="flex h-11 items-center gap-2 self-stretch rounded-2xl bg-box px-4 text-[13.5px] font-semibold text-sub shadow-soft" {...rest}><LayoutGrid className="size-3.5" />{label}</div>;

// 글 한 줄 (대화 · 옆 창 대화 · workflow 줄이 같이 씀): 위아래 쌓기, 아래 줄(MsgActs)은 마우스를 올리면, 마지막 AI 답은 늘
export const MSG = 'group/msg relative flex flex-col gap-2.5';
const STOP_MARK = /^\(중단됨\)\s*/; // 서버가 멈춘 답 글 앞에 붙임 (workspace.mjs) → 화면은 글 아래 '멈춤' 한 줄 (B M13, 시안 Chat 381)
function ChatMessage({ msg, agentId, as, onOpen, onSaved, live = false, onPanel, panelKey, acts = false, convId, wf, onBranch }) {
  const human = msg.authorType === 'human';
  const parts = useMemo(() => (human ? [] : splitArtifacts(msg.stopped ? String(msg.text || '').replace(STOP_MARK, '') : msg.text)), [human, msg.text, msg.stopped]);
  return (
    <div data-k={`aw-msg ${human ? 'me' : acts && !live ? 'cm-ai' : ''}`} className={cn(MSG, human && 'items-end')} data-msg={msg.id} {...(live ? { 'data-partial': '' } : {})} {...(!human && acts && !live ? { 'data-ai': '' } : {})}>
      {msg.steps?.length > 0 && <Steps steps={msg.steps} />}
      {!human && !live && convId && msg.steps?.map((s) => (s?.app ? <AppCard key={s.id} app={s.app} convId={convId} msgId={msg.id} step={s.id} as={as} /> : null))}
      {human && msg.viaApp && <Tip label={t('chatMessage.message.viaApp', { viaApp: msg.viaApp })}><div className="inline-flex items-center gap-1 self-end text-[11px] text-faint" data-via-app={msg.viaApp}><Box className="size-3" /><span>{msg.viaApp}</span></div></Tip>}
      {!human && msg.parts?.length > 0 && <AgentParts parts={msg.parts} msgId={msg.id} convId={convId} as={as} />}
      {!human && msg.wfUpload && <WfUploadCard planId={msg.wfUpload.planId} />}
      {human ? <HumanBody msg={msg} convId={convId} as={as} /> : parts.map((p, i) => (p.ui !== undefined
        ? (live ? <Pending key={i} label={t('chatMessage.message.uiElement')} data-ui-pending />
          : <WidgetCard key={i} raw={JSON.stringify({ type: 'ui', data: { raw: p.ui } })} as={as} stateKey={`${msg.id}:${i}`} src={convId ? { convId, msgId: msg.id, index: i } : null} agentId={agentId} onOpen={onOpen} />)
        : p.wg !== undefined
        ? (live ? <Pending key={i} label={t('chatMessage.message.widget')} data-wg-pending />
          : <WidgetCard key={i} raw={p.wg} as={as} src={convId ? { convId, msgId: msg.id, index: i } : null} agentId={agentId} onOpen={onOpen} />)
        : p.art
        ? (live ? <div key={i} data-k="cm-art" className="flex h-12 items-center rounded-2xl bg-box px-4 shadow-soft"><b data-k="cm-art-title" className="min-w-0 flex-1 truncate text-[14px] font-semibold text-ink">{p.art.title}</b></div>
          : onPanel && artInPanel(p.art) ? <ArtifactCard key={i} title={p.art.title} active={panelKey === `${msg.id}:${i}`} onClick={() => onPanel({ key: `${msg.id}:${i}`, ...p.art })} />
          : <ArtifactBlock key={i} {...p.art} agentId={agentId} as={as} onOpen={onOpen} onSaved={onSaved} src={convId ? { convId, msgId: msg.id, i } : null}
            big={onPanel ? { on: false, toggle: () => onPanel({ key: `${msg.id}:${i}`, ...p.art, big: true }) } : undefined} />)
        : p.md.trim() ? <div key={i} data-k="aw-bubble cm-md" className={AI_TEXT}><AiText text={p.md} onOpen={onOpen} as={as} wf={wf} openKey={panelKey} /></div> : null))}
      {msg.stopped && !human && <p className="m-0 text-[13.5px] text-sub" data-msg-stopped>{t('chatMessage.stopped')}</p>}
      {acts && !live && (String(msg.text || '').trim() || msg.branch) && <MsgActs msg={msg} human={human} onBranch={onBranch} />}
    </div>
  );
}
// 메시지 줄은 그 메시지 자료가 바뀔 때만 다시 그림 (긴 대화에서 타자·흘려보내기·상태 줄이 지난 메시지의 마크다운을 다시 그리지 않게).
// 보장은 이 파일 한 곳에서: 자료 칸만 비교하고, 손잡이(onOpen·onSaved·onPanel)는 늘 같은 함수로 바꿔 넘김(안에서 부른 쪽의 최신 손잡이를 부름)
//   → 부르는 쪽이 손잡이를 어떻게 만들든(useCallback 없어도) 같게 동작
const HANDLERS = ['onOpen', 'onSaved', 'onPanel', 'onBranch'];
const DATA = ['msg', 'agentId', 'as', 'live', 'panelKey', 'acts', 'convId', 'wf'];
const sameRow = (a, b) => DATA.every((k) => a[k] === b[k]) && HANDLERS.every((k) => !a[k] === !b[k]);
const Row = React.memo(ChatMessage, sameRow);
export default function ChatMessageRow(props) {
  const latest = useRef(props); latest.current = props;
  const stable = useMemo(() => Object.fromEntries(HANDLERS.map((k) => [k, (...a) => latest.current[k]?.(...a)])), []);
  const h = {}; for (const k of HANDLERS) h[k] = props[k] ? stable[k] : undefined; // 손잡이가 없으면 없음 그대로 (있고 없음은 비교함)
  return <Row {...props} {...h} />;
}
