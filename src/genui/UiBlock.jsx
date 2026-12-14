// 채팅 속 ```ui 블록 그리기 (A2UI). ChatMessage가 처음 쓸 때만 불러옴 (React.lazy) → 앱 켜는 속도에 영향 없음
// - 시각화 끔: 글만 (uiPlainText) · 사진 끔: 사진 조각 뺌 (expand.js)
// - 오류(형식·허용 목록 밖·큰 블록·그리다 생긴 오류): 한 줄만 [data-ui-error] (원본 JSON·'코드' 단추 없음, 12-13 주인. 까닭은 툴팁)
// - boxed (대화 속): 대화 속 요소 상자(Box.jsx VizBox). 상자 모양 = 요소 목록 원본(shared/genui/registry.mjs boxOf), 차트 제목은 상자 제목으로
// - AI·앱이 보낸 테마는 쓰지 않음 (createSurface에 우리 카탈로그만, theme 없음) → Acora 토큰 (genui.css)
// - 질문 카드 양식 (v6 U7a, QuestionCard): onSubmit(칸 값 {key: 값}) = 버튼이 대화로 보내는 대신 그 카드가 받음 · always = 시각화 끔이어도 그림 (답해야 하는 양식)
// - saved · onSave(제목) (T5 V6) = 아티팩트로 저장 (src/genui/vizSave.js, WidgetCard가 줌). 상자 모양이 save일 때만 단추가 보임
// - stateKey (T5 V5) = '<글 id>:<요소 번호>': 주인이 누르는 요소(elements.jsx)의 상태를 대화 저장소(uiState.js UiState)에 남김. 대화 안·전체 화면이 같은 상태 (Elem)
import React, { useContext, useMemo, useState } from 'react';
import Markdown from 'react-markdown';
import { MD_PLUGINS, CodeBlock } from '../md.jsx';
import { MessageProcessor } from '@a2ui/web_core';
import { A2uiSurface, MarkdownComponentContext } from '@a2ui/react';
import { acoraCatalog, ACORA_CATALOG_ID } from './catalog.jsx';
import { parseUi, uiPlainText } from './expand.js';
import { useUiPrefs } from './prefs.js';
import { useZoom } from './Zoom.jsx';
import { VizBox, Broken } from './Box.jsx';
import { boxOf } from '../../shared/genui/registry.mjs';
import { UiState, Elem } from './uiState.js';
import './genui.css';
import { t } from '../../shared/i18n/index.mjs';

const Md = ({ markdown }) => <Markdown remarkPlugins={MD_PLUGINS} urlTransform={(u) => (/^https?:/i.test(u) ? u : '')} components={{ pre: CodeBlock, img: () => null, a: ({ href, children }) => (href ? <a href={href} target="_blank" rel="noreferrer noopener">{children}</a> : <span>{children}</span>) }}>{markdown}</Markdown>;
let seq = 0;

// 그리다 생긴 오류가 앱 전체를 멈추지 않게 (AI가 쓴 블록 하나만 오류 표시)
class Guard extends React.Component {
  constructor(p) { super(p); this.state = { err: null }; }
  static getDerivedStateFromError(e) { return { err: String(e?.message || e).split('\n')[0].slice(0, 160) }; }
  render() { return this.state.err ? <Broken why={t('uiBlock.err.guard', { err: this.state.err })} data-ui-error /> : this.props.children; }
}
export default function UiBlock(props) { return <Guard><UiBlockInner {...props} /></Guard>; }
function UiBlockInner({ raw, onSubmit, always = false, boxed = false, stateKey, saved, onSave }) {
  const prefs = useUiPrefs();
  const parsed = useMemo(() => parseUi(raw, { photos: prefs.photos }), [raw, prefs.photos]);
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
  // 주인이 누르는 요소: 값이 대화로 감 (head = 누른 단추 이름, 주인 말 첫 줄). 받는 곳이 없으면 한 줄 안내 · 상태 = 대화 저장소에 남김
  const send = React.useCallback((context, head) => {
    const ev = new CustomEvent('acora-ui-action', { bubbles: true, detail: { name: 'submit', context, head, handled: false } });
    root.current?.dispatchEvent(ev);
    if (!ev.detail.handled) setSent('nowhere');
    return ev.detail.handled;
  }, []);
  const store = useContext(UiState);
  const [st, setSt] = useState(() => (stateKey && store?.get(stateKey)) || null);
  const elem = useMemo(() => ({ st, send, put: (v) => { setSt(v); if (stateKey) store?.save(stateKey, v); } }), [st, send, stateKey, store]);
  const keep = always || (!parsed.error && parsed.components?.[0]?.component === 'Workflow'); // workflow는 꾸밈이 아니라 조각: 시각화 끔이어도 그림 (S3)
  const top = parsed.components?.find((c) => c.id === 'root');
  const box = boxOf({ bundle: parsed.bundle, root: top?.component });
  const title = boxed && box !== 'bare' ? top?.title || '' : ''; // 맨 위 요소 제목 = 상자 제목
  const surface = useMemo(() => {
    if (parsed.error || (prefs.viz === 'off' && !keep)) return { err: parsed.error };
    try {
      const p = new MessageProcessor([acoraCatalog], (a) => onAction(a)), sid = `ui${++seq}`;
      const components = title && top.component === 'Chart' ? parsed.components.map((c) => (c === top ? { ...c, title: undefined } : c)) : parsed.components; // 차트는 안에 또 쓰지 않음 (다른 요소는 제목을 끝난 줄·보낼 값 이름으로도 씀)
      p.processMessages([{ version: '1.0', createSurface: { surfaceId: sid, catalogId: ACORA_CATALOG_ID, components, ...(parsed.dataModel ? { dataModel: parsed.dataModel } : {}) } }]);
      surf.current = p.model.surfacesMap.get(sid);
      return { s: surf.current };
    } catch (e) { return { err: t('uiBlock.err.render', { v: String(e?.message || e).split('\n')[0].slice(0, 120) }) }; }
  }, [parsed, prefs.viz, onAction, keep, title, top]);

  if (prefs.viz === 'off' && !parsed.error && !keep) {
    const t = uiPlainText(parsed.components);
    return t ? <div data-k="aw-bubble cm-md" className="md-text leading-[1.75] break-words" data-ui-plain><Markdown remarkPlugins={MD_PLUGINS} components={{ pre: CodeBlock }}>{t}</Markdown></div> : null;
  }
  if (surface.err) return <Broken why={surface.err} data-ui-error />;
  const body = (
    <div ref={root} className={`gu-ui ${sent === 'sent' ? 'gu-sent' : ''}`} data-ui-block {...(sent ? { 'data-ui-sent': sent } : {})} onClick={(e) => { const t = e.target; if (t?.tagName === 'IMG' && /^\/api\/media\/m[0-9a-z]+$/.test(t.getAttribute('src') || '')) zoom(t.getAttribute('src'), t.alt); }}>
      <Elem.Provider value={elem}><MarkdownComponentContext.Provider value={Md}><A2uiSurface surface={surface.s} /></MarkdownComponentContext.Provider></Elem.Provider>
      {zoomView}
      {sent === 'sent' && <div className="mt-1.5 text-[12px] text-sub" data-ui-sent-line>{t('uiBlock.sent')}</div>}
      {sent === 'nowhere' && <div className="mt-1.5 text-[12px] text-err">{t('uiBlock.chatOnly')}</div>}
    </div>
  );
  if (!boxed) return body;
  // 전체 화면 = 같은 surface를 한 번 더 그림 (상태 하나, 시안 AppCard state와 같은 뜻). 버튼 동작·사진 크게 보기는 대화 안 것만
  return (
    <VizBox title={title} box={box} saved={saved} onSave={onSave && (() => onSave(title))} data-ui-box>
      {(big) => (big ? <div className="gu-ui"><Elem.Provider value={elem}><MarkdownComponentContext.Provider value={Md}><A2uiSurface surface={surface.s} /></MarkdownComponentContext.Provider></Elem.Provider></div> : body)}
    </VizBox>
  );
}
