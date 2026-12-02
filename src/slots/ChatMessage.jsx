import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Markdown, { defaultUrlTransform } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import './chatMessage.css';
import { api } from './awUtil.js';
import { artifactCsp } from '../../shared/blockcsp.mjs';
import { IconBox, IconChart, IconChat, IconCheck, IconChevron, IconCode, IconDots, IconDownload, IconGrid, IconOpen, IconX } from './icons.jsx';
import ConvPicker, { attachTo, popStyle } from './ConvPicker.jsx';
import { toolWord } from './ApprovalCard.jsx';
import { useUiPrefs } from '../genui/prefs.js';
import { useZoom } from '../genui/Zoom.jsx';
import '../genui/genui.css';
import WidgetCard from '../widgets/WidgetCard.jsx';
import { useAppTheme } from '../widgets/theme.js';
import { themeHtml } from '../../shared/artifactTheme.mjs';
import { withData } from '../../shared/artifactData.mjs';
import { PartList } from './PartCard.jsx';
import WorkflowCard from './WorkflowCard.jsx';
import { legacyAttachments } from '../../shared/parts.mjs';

/**
 * 채팅 글 하나 (계약: docs/specs/batch-e-u-html.md)
 * - 사람 글 = 글자 그대로 / AI 글 = 마크다운 (HTML은 글자로만 보임, dangerouslySetInnerHTML 없음)
 * - ```artifact title="..."``` 블록 = 격리 iframe (sandbox="allow-scripts"만, srcdoc + CSP: 인터넷 끊김, 앱 /lib/만) + 저장·새 창·코드
 * - ```widget``` 블록 = JSON {type, title?, data} → 앱 부품(src/widgets: chart·table·image·ui) + 코드. 틀리면 코드 + 한 줄 오류
 * - 링크 acora:artifact/<agentId>/<dashId> = '열기' 카드 → onOpen(kind, id, extra). 옛 acora:automation·wf·board 링크(11-28 제거)는 글자만
 * - msg.steps(AI가 한 단계, 글 배열) = 답 위 접힌 줄 "단계 N개" → 누르면 목록 (0개면 줄 없음)
 * - more = 글 아래 ⋯ 메뉴 [다른 대화로] (A2): 고른 agent·대화의 입력칸에 이 글을 인용 조각으로 놓음 (조각이 붙은 글이면 그 조각도). 보내지는 않음
 * - live = 흘려보내는 중인 부분 답 (아티팩트는 다 올 때까지 iframe 대신 이름 줄만)
 */
const MAX_H = 640, MIN_H = 80;

// 글 → [{ md }, { art: { title, html } }, { wg: JSON 글 }] (다른 코드 펜스 안의 ```artifact·```widget 은 건드리지 않음)
export function splitArtifacts(text) {
  const out = [], lines = String(text || '').split('\n');
  let md = [], fence = null, art = null;
  const flush = () => { if (md.length) { out.push({ md: md.join('\n') }); md = []; } };
  const close = (a) => (a.ui ? { ui: a.body.join('\n') } : a.widget ? { wg: a.body.join('\n') } : { art: { title: a.title, html: a.body.join('\n'), ...(a.display ? { display: a.display } : {}) } });
  for (const line of lines) {
    if (art) {
      if (new RegExp(`^ {0,3}${art.mark[0] === '`' ? '`' : '~'}{${art.mark.length},}\\s*$`).test(line)) { out.push(close(art)); art = null; }
      else art.body.push(line);
      continue;
    }
    const m = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (fence) { md.push(line); if (m && m[1][0] === fence[0] && m[1].length >= fence.length && !m[2].trim()) fence = null; continue; }
    if (m && /^widget$/i.test(m[2].trim())) { flush(); art = { mark: m[1], widget: true, body: [] }; continue; }
    if (m && /^ui$/i.test(m[2].trim())) { flush(); art = { mark: m[1], ui: true, body: [] }; continue; } // 생성형 UI (docs/specs/generative-ui-v0.md)
    if (m && /^artifact\b/i.test(m[2].trim())) {
      flush();
      const t = m[2].match(/title\s*=\s*(?:"([^"]*)"|'([^']*)')/);
      const dp = m[2].match(/display\s*=\s*["']?(panel|inline)/i); // 자리 표시 (규격 5절): panel = 오른쪽 패널, inline = 대화 안
      art = { mark: m[1], title: (t?.[1] ?? t?.[2] ?? '').trim() || '아티팩트', body: [], ...(dp ? { display: dp[1].toLowerCase() } : {}) };
      continue;
    }
    if (m) fence = m[1];
    md.push(line);
  }
  if (art) out.push(close(art)); // 닫히지 않은 블록도 그림
  flush();
  return out;
}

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

// 새 창: 스크립트 없는 감싸개 페이지(blob) 안에 같은 격리 iframe. 앱 창(Electron)처럼 새 창이 막히면 null
function openWindow(title, srcdoc) {
  const csp = artifactCsp(window.location.origin);
  const page = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escAttr(title)}</title><style>html,body{margin:0;height:100%;background:#fff}iframe{display:block;border:0;width:100%;height:100%}</style></head>`
    + `<body><iframe sandbox="allow-scripts" csp="${escAttr(csp)}" title="${escAttr(title)}" srcdoc="${escAttr(srcdoc)}"></iframe></body></html>`;
  const url = URL.createObjectURL(new Blob([page], { type: 'text/html' }));
  let w = null;
  try { w = window.open(url, '_blank'); } catch { w = null; }
  if (w) { try { w.opener = null; } catch { /* 무시 */ } }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return !!w;
}

// 11-25: 큰 아티팩트(HTML 5000자 넘음)는 대화 안에 카드만, 누르면 오른쪽 패널 (claude.ai처럼). 패널 = ArtifactBlock fill
export const BIG_ART = 5000;
export const isBigArt = (html) => String(html || '').length > BIG_ART;
// 패널로 갈지 (생성형 UI 규격 5절): AI가 display를 적으면 그대로, 없으면 크기 기준 (예비)
export const artInPanel = (art) => (art?.display === 'panel' ? true : art?.display === 'inline' ? false : isBigArt(art?.html));
function ArtifactCard({ title, active, onClick }) {
  return (
    <button type="button" className={`cm-art-card ${active ? 'on' : ''}`} data-art-card aria-pressed={!!active} title={active ? '오른쪽 패널에서 보는 중' : '오른쪽 패널에서 열기'} onClick={onClick}>
      <span className="cm-art-card-ic"><IconChart size={16} /></span><b className="aw-ellipsis">{title}</b><IconOpen size={13} />
    </button>
  );
}

// 대화 속 아티팩트 블록의 격리 iframe 문서 (앱 테마를 <html data-theme>로 넘김, 바뀌면 다시). 채팅 옆 패널 갤러리 미리보기도 같은 것 (12-01 E)
export const useArtSrcdoc = (html) => { const theme = useAppTheme(); return useMemo(() => buildSrcdoc(withData(themeHtml(html, theme), null)), [html, theme]); };
export function ArtifactBlock({ title, html, agentId, as, onOpen, onSaved, fill = false, onClose }) {
  const srcdoc = useArtSrcdoc(html); // 저장·코드 보기는 원본 html 그대로
  const csp = useMemo(() => artifactCsp(window.location.origin), []);
  const frame = useRef();
  const [h, setH] = useState(200);
  const [code, setCode] = useState(false);
  const [big, setBig] = useState(false);
  const [saved, setSaved] = useState(null); // 저장된 아티팩트 id
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    const on = (e) => {
      if (!frame.current || e.source !== frame.current.contentWindow || !e.data || e.data.acoraArtifact !== 1) return;
      const n = Number(e.data.h); if (Number.isFinite(n)) setH(Math.min(MAX_H, Math.max(MIN_H, Math.ceil(n))));
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, []);
  useEffect(() => {
    if (!big) return undefined;
    const k = (e) => { if (e.key === 'Escape') setBig(false); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [big]);
  const save = async () => {
    if (!agentId || saving) return;
    setSaving(true); setErr('');
    try {
      const r = await api('POST', `/api/projects/${encodeURIComponent(agentId)}/dashboards`, { as, kind: 'html', title, html });
      setSaved(r.dashboard?.id || ''); onSaved?.(r.dashboard);
    } catch (e) { setErr(`저장하지 못했어요 (${e.message})`); }
    setSaving(false);
  };
  const popout = () => { if (!openWindow(title, srcdoc)) setBig(true); };
  return (
    <div className={`cm-art ${fill ? 'fill' : ''}`} data-artifact {...(fill ? { 'data-art-panel': '' } : {})}>
      <div className="cm-art-bar">
        <IconChart size={14} />
        <b className="cm-art-title" title={title}>{title}</b>
        {saved !== null ? (
          <span className="cm-saved" data-art-saved>
            <IconCheck size={13} />저장됨
            {saved && <button className="cm-tb" data-art-opensaved title="저장한 아티팩트 열기" onClick={() => onOpen?.('artifact', saved, { agentId })}><IconOpen size={13} />열기</button>}
          </span>
        ) : (
          <button className="cm-tb" data-art-save disabled={!agentId || saving} onClick={save}
            title={agentId ? '이 agent의 아티팩트로 저장' : 'agent 대화에서만 저장할 수 있어요'}><IconDownload size={13} />{saving ? '저장 중' : '아티팩트로 저장'}</button>
        )}
        <button className="cm-tb" data-art-popout title="새 창으로 크게 보기" onClick={popout}><IconOpen size={13} />새 창</button>
        <button className={`cm-tb ${code ? 'on' : ''}`} data-art-code aria-pressed={code} title="HTML 코드 보기" onClick={() => setCode((c) => !c)}><IconCode size={13} />코드</button>
        {onClose && <button className="cm-tb" data-art-close aria-label="패널 닫기" title="패널 닫기" onClick={onClose}><IconX size={13} /></button>}
      </div>
      {err && <div className="cm-art-err">{err}</div>}
      {code
        ? <pre className="cm-art-code"><code>{html}</code></pre>
        : <iframe ref={frame} className="cm-art-frame" title={title} sandbox="allow-scripts" csp={csp} srcDoc={srcdoc} style={fill ? undefined : { height: h }} />}
      {big && (
        <div className="cm-big" role="dialog" aria-label={title} onClick={(e) => { if (e.target === e.currentTarget) setBig(false); }}>
          <div className="cm-big-box">
            <div className="cm-art-bar"><IconChart size={14} /><b className="cm-art-title">{title}</b>
              <button className="cm-tb" aria-label="닫기" title="닫기 (Esc)" onClick={() => setBig(false)}><IconX size={13} /></button></div>
            <iframe className="cm-big-frame" title={title} sandbox="allow-scripts" csp={csp} srcDoc={srcdoc} />
          </div>
        </div>
      )}
    </div>
  );
}

// acora: 링크 → { kind, id, extra } (모르는 형식이면 null)
export function parseAcora(href) {
  const m = String(href || '').match(/^acora:artifact\/([^/?#\s]+)\/([^/?#\s]+)$/i);
  return m ? { kind: 'artifact', id: decodeURIComponent(m[2]), extra: { agentId: decodeURIComponent(m[1]) } } : null;
}
const KIND = { artifact: ['아티팩트', IconChart] };
const urlTransform = (u) => (/^(acora|media):/i.test(u) ? u : defaultUrlTransform(u));
// 마크다운 속 사진 (A층): media:<번호>만 그림 (PC 안 /api/media). 인터넷 주소 사진은 설명 글만 (외부 접속·추적 막기). 제목 "s|m|l" = 크기. 누르면 크게 + 출처
const MEDIA_ID = /^media:(m[0-9a-z]{6,20})$/;
function MdImage({ src, alt, title }) {
  const prefs = useUiPrefs();
  const [open, zoomView] = useZoom();
  const m = String(src || '').match(MEDIA_ID);
  if (!m || !prefs.photos || prefs.viz === 'off') return alt ? <span className="gu-alt" data-img-alt>{`(사진: ${alt})`}</span> : null;
  const url = `/api/media/${m[1]}`, size = ['s', 'm', 'l'].includes(title) ? title : 'm';
  return <>
    <img className={`gu-img ${size}`} src={url} alt={alt || ''} title={alt || ''} data-media={m[1]} loading="lazy" onClick={() => open(url, alt)} />
    {zoomView}
  </>;
}

export function AiText({ text, onOpen, as }) {
  const components = useMemo(() => ({
    a: ({ href, children }) => {
      if (/^acora:/i.test(href || '')) {
        const t = parseAcora(href);
        if (!t) return <span>{children}</span>;
        const [label, Icon] = KIND[t.kind];
        return (
          <button type="button" className="cm-link" data-acora={`${t.kind}:${t.id}`} title={`${label} 열기`} onClick={() => onOpen?.(t.kind, t.id, t.extra)}>
            <Icon size={14} /><span className="cm-link-name">{children}</span><span className="cm-link-open">열기</span>
          </button>
        );
      }
      return href ? <a href={href} target="_blank" rel="noreferrer noopener">{children}</a> : <span>{children}</span>;
    },
    img: MdImage,
  }), [onOpen, as]);
  return <Markdown remarkPlugins={[remarkGfm]} urlTransform={urlTransform} components={components}>{text}</Markdown>;
}

// 끝난 답의 단계: 접힌 줄 하나, 누르면 펼침
// 11-25: 앞의 도구 이름(Bash·mcp__…)은 쉬운 말로 (ApprovalCard toolWord)
export const stepText = (x) => {
  const s = typeof x === 'string' ? x : x?.name ? `${x.name} · ${x.summary || ''}` : String(x?.summary || ''), i = s.indexOf(' · ');
  return i > 0 && /^[\w-]+$/.test(s.slice(0, i)) ? `${toolWord(s.slice(0, i))} · ${s.slice(i + 3)}` : s;
};
function Steps({ steps }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`cm-steps ${open ? 'open' : ''}`} data-steps={steps.length}>
      <button type="button" className="cm-steps-h" data-steps-toggle aria-expanded={open} title={open ? '단계 접기' : '단계 보기'} onClick={() => setOpen((o) => !o)}>
        <IconChevron size={13} /><span>단계 {steps.length}개</span>
      </button>
      {open && <ol className="cm-steps-list" data-steps-list>{steps.map((x, i) => <li key={i}>{stepText(x)}</li>)}</ol>}
    </div>
  );
}

// onPanel(art {key, title, html}) = 큰 아티팩트를 오른쪽 패널로 (대화 화면만 줌, 패널 대화 등은 없음 → 전처럼 대화 안에 그림) · panelKey = 지금 패널에 열린 것
// 사람 글 = 조각 미리보기(PartCard, S3) + 글. 옛 글의 "첨부:\n- 경로"도 같은 미리보기로 (legacyAttachments)
function HumanBody({ msg }) {
  const { text, parts } = useMemo(() => (msg.parts?.length ? { text: msg.text, parts: msg.parts } : legacyAttachments(msg.text)), [msg.text, msg.parts]);
  return <>{parts.length > 0 && <PartList parts={parts} />}{String(text || '').trim() && <div className="aw-bubble">{text}</div>}</>;
}
// agent 글의 조각 (11-28 P1, workflow_draft 도구 → msg.parts): workflow = 그림 + [가져오기] [복사], 그 밖은 미리보기
// 11-29 C6: workflow 카드 = 입력칸과 같은 편집기, 고친 판은 글·조각마다 따로 기억 (dkey card:<글 id>:<i>)
function AgentParts({ parts, msgId }) {
  return <>{parts.map((p, i) => (p.type === 'workflow' ? <WorkflowCard key={i} title={p.title} plan={p.plan} dkey={`card:${msgId}:${i}`} /> : <PartList key={i} parts={[p]} />))}</>;
}

// 글 아래 ⋯ (A2). 선택자: [data-msg-more] [data-msg-forward]
function MsgMore({ msg, human, as, convId, flash }) {
  const [st, setSt] = useState(null); // null | 'menu' | 'pick'
  const btn = useRef(), menu = useRef();
  useEffect(() => {
    if (st !== 'menu') return undefined;
    const down = (e) => { if (!menu.current?.contains(e.target) && !btn.current?.contains(e.target)) setSt(null); };
    const key = (e) => { if (e.key === 'Escape') setSt(null); };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [st]);
  const items = () => {
    const { text, parts } = human && !msg.parts?.length ? legacyAttachments(msg.text) : { text: msg.text, parts: msg.parts || [] };
    const t = String(text || '').trim();
    return [...(t ? [{ part: { type: 'quote', text: t, source: msg.author || (human ? '나' : 'AI') } }] : []), ...parts.map((part) => ({ part }))];
  };
  const pick = (target) => { setSt(null); attachTo(as, target, items()).catch((e) => flash?.(`넘기지 못했어요 (${e.message})`)); };
  return (
    <div className={`cm-more ${st ? 'on' : ''}`}>
      <button ref={btn} type="button" className="cm-more-b" data-msg-more aria-label="더 보기" title="더 보기" aria-haspopup="menu" aria-expanded={!!st} onClick={() => setSt(st ? null : 'menu')}><IconDots size={15} /></button>
      {st === 'menu' && createPortal(<div ref={menu} className="cm-more-menu" role="menu" style={popStyle(btn.current, 180, 48)}>
        <button type="button" role="menuitem" data-msg-forward onClick={() => setSt('pick')}><IconChat size={15} /><span>다른 대화로</span></button>
      </div>, document.body)}
      {st === 'pick' && <ConvPicker ME={as} anchor={btn.current} exclude={convId} onPick={pick} onClose={() => setSt(null)} />}
    </div>
  );
}

function ChatMessage({ msg, agentId, as, onOpen, onSaved, live = false, onPanel, panelKey, more = false, convId, flash }) {
  const human = msg.authorType === 'human';
  const parts = useMemo(() => (human ? [] : splitArtifacts(msg.text)), [human, msg.text]);
  return (
    <div className={`aw-msg ${human ? 'me' : ''}`} data-msg={msg.id} {...(live ? { 'data-partial': '' } : {})}>
      {msg.steps?.length > 0 && <Steps steps={msg.steps} />}
      {human && msg.viaApp && <div className="cm-via" data-via-app={msg.viaApp} title={`${msg.viaApp} 앱에서 보냄`}><IconBox size={12} /><span>{msg.viaApp}</span></div>}
      {!human && msg.parts?.length > 0 && <AgentParts parts={msg.parts} msgId={msg.id} />}
      {human ? <HumanBody msg={msg} /> : parts.map((p, i) => (p.ui !== undefined
        ? (live ? <div key={i} className="cm-wg" data-ui-pending><div className="cm-art-bar"><IconGrid size={14} /><b className="cm-art-title">화면 요소</b></div></div>
          : <WidgetCard key={i} bare raw={JSON.stringify({ type: 'ui', title: '화면 요소', data: { raw: p.ui } })} as={as} />)
        : p.wg !== undefined
        ? (live ? <div key={i} className="cm-wg"><div className="cm-art-bar"><IconChart size={14} /><b className="cm-art-title">위젯</b></div></div>
          : <WidgetCard key={i} raw={p.wg} as={as} />)
        : p.art
        ? (live ? <div key={i} className="cm-art"><div className="cm-art-bar"><IconChart size={14} /><b className="cm-art-title">{p.art.title}</b></div></div>
          : onPanel && artInPanel(p.art) ? <ArtifactCard key={i} title={p.art.title} active={panelKey === `${msg.id}:${i}`} onClick={() => onPanel({ key: `${msg.id}:${i}`, ...p.art })} />
          : <ArtifactBlock key={i} {...p.art} agentId={agentId} as={as} onOpen={onOpen} onSaved={onSaved} />)
        : p.md.trim() ? <div key={i} className="aw-bubble cm-md"><AiText text={p.md} onOpen={onOpen} as={as} /></div> : null))}
      {more && !live && (String(msg.text || '').trim() || msg.parts?.length > 0) && <MsgMore msg={msg} human={human} as={as} convId={convId} flash={flash} />}
    </div>
  );
}
// 메시지 줄은 그 메시지 자료가 바뀔 때만 다시 그림 (긴 대화에서 타자·흘려보내기·상태 줄이 지난 메시지의 마크다운을 다시 그리지 않게).
// 보장은 이 파일 한 곳에서: 자료 칸만 비교하고, 손잡이(onOpen·onSaved·onPanel·flash)는 늘 같은 함수로 바꿔 넘김(안에서 부른 쪽의 최신 손잡이를 부름)
//   → 부르는 쪽이 손잡이를 어떻게 만들든(useCallback 없어도) 같게 동작
const HANDLERS = ['onOpen', 'onSaved', 'onPanel', 'flash'];
const DATA = ['msg', 'agentId', 'as', 'live', 'panelKey', 'more', 'convId'];
const sameRow = (a, b) => DATA.every((k) => a[k] === b[k]) && HANDLERS.every((k) => !a[k] === !b[k]);
const Row = React.memo(ChatMessage, sameRow);
export default function ChatMessageRow(props) {
  const latest = useRef(props); latest.current = props;
  const stable = useMemo(() => Object.fromEntries(HANDLERS.map((k) => [k, (...a) => latest.current[k]?.(...a)])), []);
  const h = {}; for (const k of HANDLERS) h[k] = props[k] ? stable[k] : undefined; // 손잡이가 없으면 없음 그대로 (있고 없음은 비교함)
  return <Row {...props} {...h} />;
}
