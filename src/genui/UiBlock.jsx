// 채팅 속 ```ui 블록 그리기 (A2UI). ChatMessage가 처음 쓸 때만 불러옴 (React.lazy) → 앱 켜는 속도에 영향 없음
// - 시각화 끔: 글만 (uiPlainText) · 사진 끔: 사진 조각 뺌 (expand.js)
// - 오류(형식·허용 목록 밖·큰 블록): 코드 + 한 줄 오류 [data-ui-error]
// - AI·앱이 보낸 테마는 쓰지 않음 (createSurface에 우리 카탈로그만, theme 없음) → Acora 토큰 (genui.css)
// - 질문 카드 양식 (v6 U7a, QuestionCard): onSubmit(칸 값 {key: 값}) = 버튼이 대화로 보내는 대신 그 카드가 받음 · always = 시각화 끔이어도 그림 (답해야 하는 양식)
import React, { useMemo, useState } from 'react';
import Markdown from 'react-markdown';
import { MD_PLUGINS, CodeBlock } from '../md.jsx';
import { MessageProcessor } from '@a2ui/web_core';
import { A2uiSurface, MarkdownComponentContext } from '@a2ui/react';
import { acoraCatalog, ACORA_CATALOG_ID } from './catalog.jsx';
import { parseUi, uiPlainText } from './expand.js';
import { useUiPrefs } from './prefs.js';
import { useZoom } from './Zoom.jsx';
import './genui.css';
import { t } from '../../shared/i18n/index.mjs';

const Md = ({ markdown }) => <Markdown remarkPlugins={MD_PLUGINS} urlTransform={(u) => (/^https?:/i.test(u) ? u : '')} components={{ pre: CodeBlock, img: () => null, a: ({ href, children }) => (href ? <a href={href} target="_blank" rel="noreferrer noopener">{children}</a> : <span>{children}</span>) }}>{markdown}</Markdown>;
let seq = 0;

// 그리다 생긴 오류가 앱 전체를 멈추지 않게 (AI가 쓴 블록 하나만 오류 표시)
class Guard extends React.Component {
  constructor(p) { super(p); this.state = { err: null }; }
  static getDerivedStateFromError(e) { return { err: String(e?.message || e).split('\n')[0].slice(0, 160) }; }
  render() { return this.state.err ? <div className="gu-err" data-ui-error><div className="gu-err-t">{t('uiBlock.err.guard', { err: this.state.err })}</div></div> : this.props.children; }
}
export default function UiBlock(props) { return <Guard><UiBlockInner {...props} /></Guard>; }
function UiBlockInner({ raw, onSubmit, always = false }) {
  const prefs = useUiPrefs();
  const parsed = useMemo(() => parseUi(raw, { photos: prefs.photos }), [raw, prefs.photos]);
  const [code, setCode] = useState(false);
  const [zoom, zoomView] = useZoom(); // 조각 속 사진(PC 안 사진)을 누르면 크게
  const root = React.useRef(null);
  const [sent, setSent] = useState(''); // H2 양식: '' · 'sent' · 'nowhere'(대화 밖)
  const sub = React.useRef(); sub.current = onSubmit;
  const surf = React.useRef(null);
  // 버튼 동작 → 대화 화면(ConvPane)에 DOM 이벤트로 올림. AI는 누를 수 없음 (사람 클릭만). 받는 곳이 없으면(보드·실행 기록) 한 줄 안내
  const onAction = React.useCallback((a) => {
    if (sub.current) { sub.current({ ...(surf.current?.dataModel.get('/form') || {}) }); return; }
    const ev = new CustomEvent('acora-ui-action', { bubbles: true, detail: { name: a.name, context: a.context || {}, handled: false } });
    root.current?.dispatchEvent(ev);
    setSent(ev.detail.handled ? 'sent' : 'nowhere');
  }, []);
  const keep = always || (!parsed.error && parsed.components?.[0]?.component === 'Workflow'); // workflow는 꾸밈이 아니라 조각: 시각화 끔이어도 그림 (S3)
  const surface = useMemo(() => {
    if (parsed.error || (prefs.viz === 'off' && !keep)) return { err: parsed.error };
    try {
      const p = new MessageProcessor([acoraCatalog], (a) => onAction(a)), sid = `ui${++seq}`;
      p.processMessages([{ version: '1.0', createSurface: { surfaceId: sid, catalogId: ACORA_CATALOG_ID, components: parsed.components, ...(parsed.dataModel ? { dataModel: parsed.dataModel } : {}) } }]);
      surf.current = p.model.surfacesMap.get(sid);
      return { s: surf.current };
    } catch (e) { return { err: t('uiBlock.err.render', { v: String(e?.message || e).split('\n')[0].slice(0, 120) }) }; }
  }, [parsed, prefs.viz, onAction, keep]);

  if (prefs.viz === 'off' && !parsed.error && !keep) {
    const t = uiPlainText(parsed.components);
    return t ? <div className="aw-bubble cm-md" data-ui-plain><Markdown remarkPlugins={MD_PLUGINS} components={{ pre: CodeBlock }}>{t}</Markdown></div> : null;
  }
  if (surface.err) {
    return (
      <div className="gu-err" data-ui-error>
        <div className="gu-err-t">{surface.err}</div>
        <button type="button" className="aw-link" onClick={() => setCode((c) => !c)}>{code ? t('common.collapse') : t('uiBlock.code')}</button>
        {code && <pre className="gu-code">{raw}</pre>}
      </div>
    );
  }
  return (
    <div ref={root} className={`gu-ui ${sent === 'sent' ? 'gu-sent' : ''}`} data-ui-block {...(sent ? { 'data-ui-sent': sent } : {})} onClick={(e) => { const t = e.target; if (t?.tagName === 'IMG' && /^\/api\/media\/m[0-9a-z]+$/.test(t.getAttribute('src') || '')) zoom(t.getAttribute('src'), t.alt); }}>
      <MarkdownComponentContext.Provider value={Md}><A2uiSurface surface={surface.s} /></MarkdownComponentContext.Provider>
      {zoomView}
      {sent === 'sent' && <div className="gu-sent-t" data-ui-sent-line>{t('uiBlock.sent')}</div>}
      {sent === 'nowhere' && <div className="gu-err-t">{t('uiBlock.chatOnly')}</div>}
    </div>
  );
}
