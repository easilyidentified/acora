import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Markdown, { defaultUrlTransform } from 'react-markdown';
import { MD_PLUGINS, CodeBlock, CodeBox } from '../md.jsx';
import './chatMessage.css';
import { api, copyText, ago, fullTime, hostOf } from './awUtil.js';
import { artifactCsp } from '../../shared/blockcsp.mjs';
import { IconBox, IconChart, IconCheck, IconChevron, IconChevronL, IconCopy, IconGlobe, IconGrid, IconOpen, IconReveal, IconSpeaker, IconUpload, IconX } from './icons.jsx';
import { ArtTools, openOut } from './ArtTools.jsx';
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
import { t, locale } from '../../shared/i18n/index.mjs';

/**
 * 채팅 글 하나 (계약: docs/specs/batch-e-u-html.md)
 * - 사람 글 = 글자 그대로 / AI 글 = 마크다운 (HTML은 글자로만 보임, dangerouslySetInnerHTML 없음)
 * - ```artifact title="..."``` 블록 = 격리 iframe (sandbox="allow-scripts"만, srcdoc + CSP: Claude 아티팩트와 같은 접속 + 앱 /lib/) + 도구 줄 [agent에 저장] | 크게 보기 · 기본 앱에서 보기 (12-02 R6, 코드 보기·blob 새 창 없앰)
 * - ```widget``` 블록 = JSON {type, title?, data} → 앱 부품(src/widgets: chart·table·image·ui) + 코드. 틀리면 코드 + 한 줄 오류
 * - 링크 acora:artifact/<agentId>/<dashId> = 아티팩트 카드 (큰 아티팩트 카드와 같은 ArtifactCard) → onOpen(kind, id, extra). 옛 acora:automation·wf·board 링크(11-28 제거)는 글자만
 *   종류는 서버 기록(GET /api/dashboards/:id?meta=1, 한 번 읽어 둠)으로: url = 지구 + 호스트 · html·못 읽음(지워짐) = 차트 (v8 X5, 주소 모양으로 추정 안 함) · 대화 옆 창에서 보는 중 = 켜짐 (panelKey `dash:<id>`)
 * - msg.steps(AI가 한 단계, 글 배열) = 답 위 접힌 줄 "단계 N개" → 누르면 목록 (0개면 줄 없음)
 * - acts = 글 아래 줄 (v4 R4): 복사 · 소리 내어 읽기(AI 답만) · 시간. 대화 화면(ConvPane·PanelChat)만 줌 (Workflows 예시 등은 없음). 옛 ⋯ 메뉴는 archive/msg-more/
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
function ArtifactCard({ title, active, onClick, icon, host, ...rest }) {
  return (
    <button type="button" className={`cm-art-card ${active ? 'on' : ''}`} data-art-card aria-pressed={!!active} title={active ? t('chatMessage.artifactCard.viewing') : t('chatMessage.artifactCard.open')} onClick={onClick} {...rest}>
      <span className="cm-art-card-ic">{icon || <IconChart size={16} />}</span><b className="aw-ellipsis">{title}</b>{host && <span className="cm-art-host">{host}</span>}<IconOpen size={13} />
    </button>
  );
}

// 대화 속 아티팩트 블록의 격리 iframe 문서 (앱 테마를 <html data-theme>로 넘김, 바뀌면 다시). 채팅 옆 패널 갤러리 미리보기도 같은 것 (12-01 E)
export const useArtSrcdoc = (html) => { const theme = useAppTheme(); return useMemo(() => buildSrcdoc(withData(themeHtml(html, theme), null)), [html, theme]); };
// 대화 메시지 속 아티팩트 raw 주소 (서버 GET /api/convs/:id/messages/:mid/art/:i/raw, 저장본 /raw와 같은 응답). src = {convId, msgId, i}
export const artRaw = (src, as, more = '') => `/api/convs/${encodeURIComponent(src.convId)}/messages/${encodeURIComponent(src.msgId)}/art/${src.i}/raw?as=${encodeURIComponent(as)}${more}`;
// 도구 줄 (12-02 R6): [agent에 저장](글만) | 아이콘 = ArtTools (저장본 탭과 같은 부품): 크게 보기(big {on, toggle} = 대화 옆 창을 크게, v10 C · 손잡이 없으면 안 보임) · 기본 앱에서 보기(src 있을 때) · 메모·AI 패널(대화 옆 창이 줄 때) · 닫기
// src 있는 창(fill) = iframe이 raw 길(?pick=1, 메모 고르기 스크립트) · 그 밖 = srcdoc. frameRef = 메모 고르기(usePick)용
export function ArtifactBlock({ title, html, agentId, as, onOpen, onSaved, fill = false, onClose, src = null, frameRef, memo, fix, big, picking = false }) {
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
    if (!agentId || saving) return;
    setSaving(true); setErr('');
    try {
      const r = await api('POST', `/api/projects/${encodeURIComponent(agentId)}/dashboards`, { as, kind: 'html', title, html });
      setSaved(r.dashboard?.id || ''); onSaved?.(r.dashboard);
    } catch (e) { setErr(t('chatMessage.artifactBlock.saveFail', { message: e.message })); }
    setSaving(false);
  };
  const out = src ? () => openOut(`${window.location.origin}${artRaw(src, as, `&theme=${theme}`)}`, (t) => setErr(t)) : null;
  const saveName = termLabel('artifact_save');
  return (
    <div className={`cm-art ${fill ? 'fill' : ''}`} data-artifact {...(fill ? { 'data-art-panel': '' } : {})}>
      <div className="cm-art-bar">
        <IconChart size={14} />
        <b className="cm-art-title" title={title}>{title}</b>
        {saved !== null ? (
          <span className="cm-saved" data-art-saved>
            <IconCheck size={13} />{t('chatMessage.artifactBlock.saved')}
            {saved && <button className="cm-tb" data-art-opensaved title={t('chatMessage.artifactBlock.openSaved')} onClick={() => onOpen?.('artifact', saved, { agentId })}><IconOpen size={13} />{t('common.open')}</button>}
          </span>
        ) : (
          <button className="cm-tb" data-art-save disabled={!agentId || saving} onClick={save}
            title={agentId ? t('chatMessage.artifactBlock.saveTip') : t('chatMessage.artifactBlock.saveOnlyAgentChat')}>{saving ? t('chatMessage.artifactBlock.saving') : saveName}</button>
        )}
        <span className="cm-tsep" aria-hidden="true" />
        <ArtTools big={big} out={out} memo={memo} fix={fix} close={onClose} />
      </div>
      {err && <div className="cm-art-err">{err}</div>}
      <div className={`cm-art-view ${picking ? 'picking' : ''}`}>
        {raw ? <iframe ref={frame} key={raw} className="cm-art-frame" title={title} sandbox="allow-scripts" src={raw} />
          : <iframe ref={frame} className="cm-art-frame" title={title} sandbox="allow-scripts" csp={csp} srcDoc={srcdoc} style={fill ? undefined : { height: h }} />}
      </div>
    </div>
  );
}

// acora: 링크 → { kind, id, extra } (모르는 형식이면 null)
export function parseAcora(href) {
  const m = String(href || '').match(/^acora:artifact\/([^/?#\s]+)\/([^/?#\s]+)$/i);
  return m ? { kind: 'artifact', id: decodeURIComponent(m[2]), extra: { agentId: decodeURIComponent(m[1]) } } : null;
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
  const url = d?.kind === 'url';
  return <ArtifactCard title={children} active={openKey === `dash:${t.id}`} icon={url ? <IconGlobe size={16} /> : null} host={url ? hostOf(d.url) : ''}
    data-acora={`${t.kind}:${t.id}`} data-acora-kind={d?.kind || ''} onClick={() => onOpen?.(t.kind, t.id, t.extra)} />;
}
const urlTransform = (u) => (/^acora:/i.test(u) || /^file:\/\/\//i.test(u) || addrOf(u) ? u : defaultUrlTransform(u)); // file:/// = 이 PC 위치 링크 (FileLoc, v9 K) // 주소 종류 표의 주소는 그대로 두고 부품(MdImage·a)이 서버 길로 바꿈
// 첨부 링크 (그림 아닌 주소·링크 글): 서버가 attachment로 보냄 → 내려받기 (앱 화면을 떠나지 않음)
// 이 PC 위치 링크 (v9 K): file:///… → 누르면 폴더 열기·파일은 고른 채 탐색기·Finder (실행 없음, 메인 revealPath). 바탕화면 앱만 링크, 브라우저 = 글자
function FileLoc({ href, children }) {
  const [miss, setMiss] = useState(false);
  const go = window.acoraDesktop?.revealPath;
  if (!go) return <span data-file-loc="">{children}</span>;
  return <a href={href} className="cm-loc" data-file-loc={href} title={decodeURI(href.replace(/^file:\/\/\/?/i, ''))} onClick={(e) => { e.preventDefault(); go(href).then((ok) => setMiss(!ok), () => setMiss(true)); }}>
    <IconReveal size={13} />{children}{miss && <span className="cm-loc-miss" data-file-loc-miss>{t('chatMessage.fileLoc.missing')}</span>}</a>;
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
    <img className={`gu-img ${size}`} src={a.url} alt={alt || ''} title={alt || ''} data-addr={a.kind} {...(a.kind === 'media' ? { 'data-media': a.value } : {})} loading="lazy" onClick={() => open(a.url, alt)} />
    {zoomView}
  </>;
}
// 넘겨 보기 (v7 W7 ①): 문단 안이 그림 2개 이상뿐일 때. 한 장씩 = 같은 MdImage (누르면 크게)
const onlyImgs = (node) => {
  const kids = (node?.children || []).filter((c) => !(c.type === 'text' && !c.value.trim()));
  return kids.length >= 2 && kids.every((c) => c.type === 'element' && c.tagName === 'img') ? kids.map((c) => c.properties) : null;
};
function Carousel({ imgs }) {
  const [i, setI] = useState(0), n = imgs.length;
  return (
    <div className="cm-car" data-carousel={n}>
      <div className="cm-car-v"><MdImage key={i} src={imgs[i].src} alt={imgs[i].alt} title="l" /></div>
      <button type="button" className="cm-car-nav l" data-car-prev title={t('chatMessage.carousel.prev')} aria-label={t('chatMessage.carousel.prev')} onClick={() => setI((i + n - 1) % n)}><IconChevronL size={16} /></button>
      <button type="button" className="cm-car-nav r" data-car-next title={t('chatMessage.carousel.next')} aria-label={t('chatMessage.carousel.next')} onClick={() => setI((i + 1) % n)}><IconChevron size={16} /></button>
      <div className="cm-car-dots">{imgs.map((_, j) => <i key={j} className={j === i ? 'on' : ''} />)}<span data-car-at>{i + 1} / {n}</span></div>
    </div>
  );
}
// workflow 소개 속 ```workflow 블록 (v7 W7 ③): 패널 = 지도 + [캔버스 펼치기] → 크게 보기 · 크게 보기 = 읽기 전용 캔버스 (ProposalCard·대화 카드와 같은 CardCanvas)
const codeText = (c) => (c.children || []).map((x) => x.value || '').join('');
function ReadmeWf({ wf }) {
  if (wf.big) return <div className="cm-rwf big" data-readme-wf data-readme-canvas><CardCanvas dkey={`readme:${wf.id}`} plan={wf.plan} readOnly /></div>;
  const steps = wf.plan.nodes.filter((n) => n.kind === 'step').length;
  return (
    <button type="button" className="cm-rwf" data-readme-wf title={t('chatMessage.readmeWf.expandTip')} onClick={wf.onExpand}>
      <IconChevron size={14} /><span>{t('chatMessage.readmeWf.expand', { steps })}</span><span className="cm-rwf-map"><CardMap map={packMap(wf.plan)} /></span>
    </button>
  );
}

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
    p: ({ node, children }) => { const imgs = onlyImgs(node); return imgs ? <Carousel imgs={imgs} /> : <p>{children}</p>; },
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

// 답의 단계 (v10 E): {t:'text', text}(중간 말) | {t:'tool', name, summary, input?, result?, err?} | 옛 글자 줄 "도구 · 요약". 끝난 답·답하는 중이 같은 부품 (StepList)
// 11-25: 앞의 도구 이름(Bash·mcp__…)은 쉬운 말로 (ApprovalCard toolWord)
const isSay = (x) => x?.t === 'text';
const stepParts = (x) => {
  if (typeof x !== 'string') return { name: x?.name || '', summary: x?.summary || '' };
  const i = x.indexOf(' · ');
  return i > 0 && /^[\w-]+$/.test(x.slice(0, i)) ? { name: x.slice(0, i), summary: x.slice(i + 3) } : { name: '', summary: x };
};
export const stepText = (x) => { if (isSay(x)) return x.text; const s = stepParts(x); return s.name ? `${toolWord(s.name)} · ${s.summary}` : s.summary; };
export const lastTool = (steps) => [...steps].reverse().find((x) => !isSay(x));
// 머리줄 = 도구 종류별 횟수 ("웹 검색 3번 · 명령 실행 2번"), 셋 넘으면 '외 n번'
export const stepsHead = (steps) => {
  const n = new Map();
  for (const x of steps) { if (isSay(x)) continue; const s = stepParts(x), w = s.name ? toolWord(s.name) : t('chatMessage.stepsHead.step'); n.set(w, (n.get(w) || 0) + 1); }
  const a = [...n];
  return a.slice(0, 3).map(([w, c]) => t('chatMessage.stepsHead.count', { w, c })).join(' · ') + (a.length > 3 ? t('chatMessage.stepsHead.more', { reduce: a.slice(3).reduce((t, [, c]) => t + c, 0) }) : '') || t('chatMessage.stepsHead.process');
};
function StepRow({ x }) {
  const [open, setOpen] = useState(false);
  const more = !!(x.input || x.result);
  const head = <><span className="cm-step-t">{stepText(x)}</span>{x.err && <span className="cm-step-err" data-step-err>{t('common.failed')}</span>}</>;
  return (
    <li className={`cm-step ${x.err ? 'err' : ''}`} data-step>
      {more ? <button type="button" className="cm-step-h" data-step-toggle aria-expanded={open} title={open ? t('common.collapse') : t('chatMessage.stepRow.toggleTip')} onClick={() => setOpen((o) => !o)}><IconChevron size={11} />{head}</button> : <div className="cm-step-h">{head}</div>}
      {open && <div className="cm-step-io" data-step-io>
        {x.input && <><div className="cm-step-k">{t('chatMessage.stepRow.sent')}</div><CodeBox text={x.input} /></>}
        {x.result && <><div className="cm-step-k">{t('chatMessage.stepRow.result')}</div><CodeBox text={x.result} /></>}
      </div>}
    </li>
  );
}
export function StepList({ steps, live = false }) {
  return <ol className="cm-steps-list" {...(live ? { 'data-live-list': '' } : { 'data-steps-list': '' })}>{steps.map((x, i) => (isSay(x)
    ? <li key={i} className="cm-step-say" data-step-say>{x.text}</li>
    : <StepRow key={i} x={typeof x === 'string' ? { summary: x, ...stepParts(x) } : x} />))}</ol>;
}
function Steps({ steps }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`cm-steps ${open ? 'open' : ''}`} data-steps={steps.length}>
      <button type="button" className="cm-steps-h" data-steps-toggle aria-expanded={open} title={open ? t('chatMessage.steps.collapse') : t('chatMessage.steps.show')} onClick={() => setOpen((o) => !o)}>
        <IconChevron size={13} /><span>{stepsHead(steps)}</span>
      </button>
      {open && <StepList steps={steps} />}
    </div>
  );
}

// onPanel(art {key, title, html}) = 큰 아티팩트를 오른쪽 패널로 (대화 화면만 줌, 패널 대화 등은 없음 → 전처럼 대화 안에 그림) · panelKey = 지금 패널에 열린 것
// 사람 글 = 조각 미리보기(PartCard, S3) + 글. 옛 글의 "첨부:\n- 경로"도 같은 미리보기로 (legacyAttachments)
//   본문 하나 = [data-prompt-body] (v6 U5: workflow bar의 지금 프롬프트 선이 붙는 곳. 아래 줄 복사·시간은 밖)
function HumanBody({ msg, convId, as }) {
  const { text, parts } = useMemo(() => msgParts(msg), [msg.text, msg.parts]); // eslint-disable-line react-hooks/exhaustive-deps
  const srcOf = convId ? (p, i) => partFileUrl(convId, msg.id, i, as) : null; // 첨부 바이트 주소 (v10 D)
  return <div className="cm-hb" data-prompt-body>{parts.length > 0 && <PartList parts={parts} srcOf={srcOf} />}{String(text || '').trim() && <div className="aw-bubble">{text}</div>}</div>;
}
// agent 글의 조각 (11-28 P1, workflow_draft 도구 → msg.parts): workflow = 그림 + [가져오기] [복사], 그 밖은 미리보기
// 11-29 C6: workflow 카드 = 입력칸과 같은 편집기, 고친 판은 글·조각마다 따로 기억 (dkey card:<글 id>:<i>)
function AgentParts({ parts, msgId, convId, as }) {
  return <>{parts.map((p, i) => (p.type === 'workflow' ? <WorkflowCard key={i} title={p.title} plan={p.plan} dkey={`card:${msgId}:${i}`} /> : <PartList key={i} parts={[p]} srcOf={convId ? () => partFileUrl(convId, msgId, i, as) : null} />))}</>;
}

// 올리기 양식 카드 (v9 G2, AI 도구 workflow_upload_draft → msg.wfUpload {planId}): [올리기 창 열기] = Workflows 화면 + 그 workflow가 골라진 올리기 창 (올리기는 사람이 누름)
function WfUploadCard({ planId }) {
  return (
    <div className="cm-wfup" data-wf-upload-card={planId}>
      <IconUpload size={15} /><b>{t('chatMessage.wfUpload.title')}</b>
      <button className="aw-btn pri" data-wf-upload-open title={t('chatMessage.wfUpload.openTip')} onClick={() => window.dispatchEvent(new CustomEvent('acora:wf-upload', { detail: { planId } }))}>{t('chatMessage.wfUpload.open')}</button>
    </div>
  );
}

// 글 아래 줄 (v4 R4): AI 답 = 복사 · 소리 내어 읽기 · 시간 / 내 말 = 복사 · 시간. 마우스를 올리면 보임, 마지막 AI 답은 늘 보임 (chatMessage.css)
//   옛 ⋯ 메뉴(MsgMore [다른 대화로])는 12-02 사용자 결정으로 뺌 → archive/msg-more/
//   선택자: [data-msg-acts] [data-msg-copy] [data-msg-say][aria-pressed] [data-msg-time]
// 소리 내어 읽기 = OS 음성(speechSynthesis), 한국어 목소리가 있으면 그것. 한 번에 하나: 다른 글을 누르면 앞 글은 멈춤, 같은 글을 다시 누르면 멈춤
const canSpeak = () => typeof window !== 'undefined' && !!window.speechSynthesis && typeof window.SpeechSynthesisUtterance === 'function';
const tts = { id: null, subs: new Set() };
const ttsSet = (id) => { tts.id = id; for (const f of tts.subs) f(); };
const ttsSub = (f) => { tts.subs.add(f); return () => tts.subs.delete(f); };
function say(id, text) {
  const s = window.speechSynthesis; s.cancel();
  if (tts.id === id || !text) { ttsSet(null); return; }
  const u = new window.SpeechSynthesisUtterance(text); u.lang = locale();
  const ko = s.getVoices().find((v) => /^ko/i.test(v.lang)); if (ko) u.voice = ko;
  u.onend = u.onerror = () => { if (tts.id === id) ttsSet(null); };
  ttsSet(id); s.speak(u);
}
// 지금 시각 (분마다 하나의 시계를 같이 봄) → '방금'이 'n분 전'으로 바뀜
const clock = { now: Date.now(), subs: new Set(), t: 0 };
const clockSub = (f) => {
  clock.subs.add(f);
  if (!clock.t) clock.t = setInterval(() => { clock.now = Date.now(); for (const g of clock.subs) g(); }, 30000);
  return () => { clock.subs.delete(f); if (!clock.subs.size) { clearInterval(clock.t); clock.t = 0; } };
};
function MsgActs({ msg, human, readable }) { // readable = 읽을 마크다운 글이 있음 (위젯·아티팩트만 있는 답이면 읽기 없음, 읽는 글과 같은 기준)
  const box = useRef();
  const [copied, setCopied] = useState(false);
  const speaking = useSyncExternalStore(ttsSub, () => tts.id === msg.id);
  useSyncExternalStore(clockSub, () => clock.now); // 시계가 가면 다시 그림 (시각은 그릴 때 지금으로)
  useEffect(() => { if (!copied) return undefined; const t = setTimeout(() => setCopied(false), 1500); return () => clearTimeout(t); }, [copied]);
  const copy = () => copyText(String(msg.text || '')).then(() => setCopied(true), () => {});
  // 읽을 글 = 화면에 보이는 마크다운 글만 (아티팩트·위젯·코드 블록 원문은 안 읽음)
  const read = () => say(msg.id, [...(box.current?.closest('[data-msg]')?.querySelectorAll('.cm-md') || [])].map((e) => e.innerText).join('\n').trim());
  const at = msg.createdAt;
  return (
    <div className="cm-act" ref={box} data-msg-acts>
      <button type="button" className="ib cm-act-b" data-msg-copy title={copied ? t('chatMessage.msgActs.copied') : t('common.copy')} aria-label={t('common.copy')} onClick={copy}>{copied ? <IconCheck size={15} /> : <IconCopy size={15} />}</button>
      {!human && readable && canSpeak() && <button type="button" className={`ib cm-act-b ${speaking ? 'on' : ''}`} data-msg-say aria-pressed={speaking} title={speaking ? t('chatMessage.msgActs.stopReading') : t('chatMessage.msgActs.readAloud')} aria-label={t('chatMessage.msgActs.readAloud')} onClick={read}><IconSpeaker size={15} /></button>}
      {at && <time className="cm-act-t" data-msg-time dateTime={at} title={fullTime(at)}>{ago(at)}</time>}
    </div>
  );
}

function ChatMessage({ msg, agentId, as, onOpen, onSaved, live = false, onPanel, panelKey, acts = false, convId, wf }) {
  const human = msg.authorType === 'human';
  const parts = useMemo(() => (human ? [] : splitArtifacts(msg.text)), [human, msg.text]);
  return (
    <div className={`aw-msg ${human ? 'me' : acts && !live ? 'cm-ai' : ''}`} data-msg={msg.id} {...(live ? { 'data-partial': '' } : {})}>
      {msg.steps?.length > 0 && <Steps steps={msg.steps} />}
      {human && msg.viaApp && <div className="cm-via" data-via-app={msg.viaApp} title={t('chatMessage.message.viaApp', { viaApp: msg.viaApp })}><IconBox size={12} /><span>{msg.viaApp}</span></div>}
      {!human && msg.parts?.length > 0 && <AgentParts parts={msg.parts} msgId={msg.id} convId={convId} as={as} />}
      {!human && msg.wfUpload && <WfUploadCard planId={msg.wfUpload.planId} />}
      {human ? <HumanBody msg={msg} convId={convId} as={as} /> : parts.map((p, i) => (p.ui !== undefined
        ? (live ? <div key={i} className="cm-wg" data-ui-pending><div className="cm-art-bar"><IconGrid size={14} /><b className="cm-art-title">{t('chatMessage.message.uiElement')}</b></div></div>
          : <WidgetCard key={i} bare raw={JSON.stringify({ type: 'ui', title: t('chatMessage.message.uiElement'), data: { raw: p.ui } })} as={as} />)
        : p.wg !== undefined
        ? (live ? <div key={i} className="cm-wg"><div className="cm-art-bar"><IconChart size={14} /><b className="cm-art-title">{t('chatMessage.message.widget')}</b></div></div>
          : <WidgetCard key={i} raw={p.wg} as={as} />)
        : p.art
        ? (live ? <div key={i} className="cm-art"><div className="cm-art-bar"><IconChart size={14} /><b className="cm-art-title">{p.art.title}</b></div></div>
          : onPanel && artInPanel(p.art) ? <ArtifactCard key={i} title={p.art.title} active={panelKey === `${msg.id}:${i}`} onClick={() => onPanel({ key: `${msg.id}:${i}`, ...p.art })} />
          : <ArtifactBlock key={i} {...p.art} agentId={agentId} as={as} onOpen={onOpen} onSaved={onSaved} src={convId ? { convId, msgId: msg.id, i } : null}
            big={onPanel ? { on: false, toggle: () => onPanel({ key: `${msg.id}:${i}`, ...p.art, big: true }) } : undefined} />)
        : p.md.trim() ? <div key={i} className="aw-bubble cm-md"><AiText text={p.md} onOpen={onOpen} as={as} wf={wf} openKey={panelKey} /></div> : null))}
      {acts && !live && String(msg.text || '').trim() && <MsgActs msg={msg} human={human} readable={parts.some((p) => p.md?.trim())} />}
    </div>
  );
}
// 메시지 줄은 그 메시지 자료가 바뀔 때만 다시 그림 (긴 대화에서 타자·흘려보내기·상태 줄이 지난 메시지의 마크다운을 다시 그리지 않게).
// 보장은 이 파일 한 곳에서: 자료 칸만 비교하고, 손잡이(onOpen·onSaved·onPanel)는 늘 같은 함수로 바꿔 넘김(안에서 부른 쪽의 최신 손잡이를 부름)
//   → 부르는 쪽이 손잡이를 어떻게 만들든(useCallback 없어도) 같게 동작
const HANDLERS = ['onOpen', 'onSaved', 'onPanel'];
const DATA = ['msg', 'agentId', 'as', 'live', 'panelKey', 'acts', 'convId', 'wf'];
const sameRow = (a, b) => DATA.every((k) => a[k] === b[k]) && HANDLERS.every((k) => !a[k] === !b[k]);
const Row = React.memo(ChatMessage, sameRow);
export default function ChatMessageRow(props) {
  const latest = useRef(props); latest.current = props;
  const stable = useMemo(() => Object.fromEntries(HANDLERS.map((k) => [k, (...a) => latest.current[k]?.(...a)])), []);
  const h = {}; for (const k of HANDLERS) h[k] = props[k] ? stable[k] : undefined; // 손잡이가 없으면 없음 그대로 (있고 없음은 비교함)
  return <Row {...props} {...h} />;
}
