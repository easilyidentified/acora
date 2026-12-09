import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Compartment, EditorSelection, EditorState, StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, keymap, lineNumbers } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { HighlightStyle, syntaxHighlighting, syntaxTree } from '@codemirror/language';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { tags as t_ } from '@lezer/highlight';
import ChatMessage from './ChatMessage.jsx';
import { IconBold, IconClip, IconCode, IconCodeBlock, IconDown, IconFlow, IconHeading, IconHtml, IconImage, IconItalic, IconLink, IconList, IconNumList, IconQuote, IconRule, IconStrike, IconTable, IconTerminal, IconUnderline, IconTaskList } from './icons.jsx';
import { WF_FILES, WF_IMAGES } from '../../shared/wfpack.mjs';
import './mdEditor.css';
import { t } from '../../shared/i18n/index.mjs';

/**
 * md 편집기 하나 (v7 W13, 시안 1-1·1-2): CodeMirror 6. 쓰는 곳 = workflow 올리기 창 소개 쓰기 (WfUpload.jsx)
 * - 소스 모드 = 줄 번호 + 표시 글자(#·-·**·` 등) 흐리게
 * - 라이브 모드(live) = Obsidian 라이브 미리보기: 커서 없는 줄(포커스 없으면 모든 줄)은 표시 글자 숨기고 제목·굵게·기울임·코드·목록·인용을 꾸밈.
 *   그림 문단·표·```artifact·```workflow 블록 = 대화·Workflows 패널과 같은 렌더러(ChatMessage, wf = 소개 속 workflow) 위젯. 커서가 들어가면 원문
 * - 툴바 4묶음(글자 / 구조 / 블록 / 넣기) = 선택 감싸기·줄 앞 붙이기·블록 넣기. 설명은 툴팁만
 * - 그림·첨부 = 고르기·붙여넣기·끌어 놓기 모두 upload(file) 하나 → {addr, name, image} → 그림 `![](addr)` · 첨부 `[이름](addr)` (그림 판정 = 서버)
 * props: initial(처음 글, 바뀌면 부르는 쪽이 key로 새로 띄움) · onChange(text) · live · head(툴바 위 줄) · upload(file) · onError(한 줄) · as · wf({id, plan, onExpand})
 * - 글자 꾸밈(굵게·기울임·취소선·코드·밑줄) = 켜고 끄기 (Obsidian처럼, v9 C1·C2): 커서·선택이 그 꾸밈 안이면 표시 글자를 빼고, 아니면 감쌈. 밑줄 = <u>…</u> (렌더러도 <u>만 받음)
 * selector: [data-md-ed] (.cmView = EditorView, 시험용) [data-md-tb=b|i|u|s|code|h|h1|h2|h3|ul|ol|task|quote|hr|table|codeblock|html|workflow|prompt|link|image|file] [data-md-menu]
 *   라이브 위젯 [data-md-w=img|table|artifact|workflow]
 */

// ---- 명령 (선택 감싸기 · 줄 앞 붙이기 · 블록 넣기)
const LEAD = /^(#{1,6} |> |[-*+] \[[ xX]\] |[-*+] |\d+[.)] )/; // 줄 앞 표시 하나 (바꿔 붙임)
const prefix = (view, fn) => {
  const { state } = view, lines = new Set();
  for (const r of state.selection.ranges) for (let n = state.doc.lineAt(r.from).number; n <= state.doc.lineAt(r.to).number; n++) lines.add(n);
  view.dispatch({ changes: [...lines].sort((x, y) => x - y).map((n, i) => { const l = state.doc.line(n), m = l.text.match(LEAD); return { from: l.from, to: l.from + (m ? m[0].length : 0), insert: fn(i) }; }) });
};
// 블록 = 제 줄에: 지금 줄이 비지 않았으면 빈 줄 하나 띄우고 넣음. at = 넣은 글 안 커서 자리
const block = (view, text, at = text.length) => {
  const { state } = view, r = state.selection.main, line = state.doc.lineAt(r.head);
  const sel = state.sliceDoc(r.from, r.to);
  const body = typeof text === 'function' ? text(sel) : text;
  const from = sel ? r.from : line.to, to = sel ? r.to : line.to;
  const pre = state.doc.lineAt(from).from === from ? '' : '\n\n', ins = `${pre}${body}\n`;
  view.dispatch({ changes: { from, to, insert: ins }, selection: { anchor: from + pre.length + (typeof at === 'function' ? at(body) : at) } });
};
// ---- 글자 꾸밈 켜고 끄기 (v9 C1·C2). 굵게·기울임·취소선·코드 = 구문 나무의 그 마디 · 밑줄 = 같은 줄의 <u>…</u> 짝
const NODE = { b: 'StrongEmphasis', i: 'Emphasis', s: 'Strikethrough', code: 'InlineCode' };
const MARK = { b: ['**', '**'], i: ['*', '*'], s: ['~~', '~~'], code: ['`', '`'], u: ['<u>', '</u>'] };
const around = (state, from, to, name) => {
  for (const side of [1, -1]) for (let n = syntaxTree(state).resolveInner(from, side); n; n = n.parent) if (n.name === name && n.from <= from && n.to >= to) return n;
  return null;
};
// 뺄 표시 두 곳 [{from,to},{from,to}] 또는 null
const marksOf = (state, r, k) => {
  const [a, b] = MARK[k];
  if (k === 'u') {
    const line = state.doc.lineAt(r.from), text = line.text, f = r.from - line.from, t = r.to - line.from;
    const o = text.lastIndexOf(a, f), c = text.indexOf(b, Math.max(t, o + a.length));
    if (o >= 0 && c >= 0 && text.lastIndexOf(b, f) < o) return [{ from: line.from + o, to: line.from + o + a.length }, { from: line.from + c, to: line.from + c + b.length }];
  } else {
    const n = around(state, r.from, r.to, NODE[k]);
    if (n) { const ms = []; for (let c = n.firstChild; c; c = c.nextSibling) if (/Mark$/.test(c.name)) ms.push(c); if (ms.length >= 2) return [ms[0], ms[ms.length - 1]].map((m) => ({ from: m.from, to: m.to })); }
  }
  // 빈 표시 짝 (**|** 처럼 방금 켠 것): 나무에 마디가 없음 → 글자로
  if (r.empty && state.sliceDoc(r.from - a.length, r.from) === a && state.sliceDoc(r.from, r.from + b.length) === b) return [{ from: r.from - a.length, to: r.from }, { from: r.from, to: r.from + b.length }];
  return null;
};
const toggle = (k) => (view) => view.dispatch(view.state.changeByRange((r) => {
  const ms = marksOf(view.state, r, k);
  if (!ms) { const [a, b] = MARK[k], s = view.state.sliceDoc(r.from, r.to); return { changes: { from: r.from, to: r.to, insert: a + s + b }, range: EditorSelection.range(r.from + a.length, r.from + a.length + s.length) }; }
  const [x, y] = ms, lx = x.to - x.from;
  const map = (p) => (p <= x.from ? p : p <= x.to ? x.from : p <= y.from ? p - lx : p <= y.to ? y.from - lx : p - lx - (y.to - y.from));
  return { changes: [x, y], range: EditorSelection.range(map(r.anchor), map(r.head)) };
}));
const heading = (n) => (v) => prefix(v, () => `${'#'.repeat(n)} `);
const CMD = {
  b: toggle('b'), i: toggle('i'), u: toggle('u'), s: toggle('s'), code: toggle('code'),
  h1: heading(1), h2: heading(2), h3: heading(3),
  ul: (v) => prefix(v, () => '- '), ol: (v) => prefix(v, (i) => `${i + 1}. `), task: (v) => prefix(v, () => '- [ ] '), quote: (v) => prefix(v, () => '> '),
  hr: (v) => block(v, '---'),
  table: (v) => block(v, t('mdEditor.cmd.tableTemplate'), 2),
  codeblock: (v) => block(v, (s) => `\`\`\`\n${s}\n\`\`\``, 4),
  html: (v) => block(v, (s) => t('mdEditor.cmd.htmlTemplate', { v: s || '<div></div>' }), (b) => b.indexOf('\n') + 1),
  workflow: (v) => block(v, '```workflow\n```'),
  prompt: (v) => block(v, (s) => `\`\`\`prompt\n${s}\n\`\`\``, 10),
  link: (v) => {
    v.dispatch(v.state.changeByRange((r) => {
      const s = v.state.sliceDoc(r.from, r.to) || t('mdEditor.cmd.linkDefault'), url = 'https://', at = r.from + s.length + 3;
      return { changes: { from: r.from, to: r.to, insert: `[${s}](${url})` }, range: EditorSelection.range(at, at + url.length) };
    }));
  },
};
const run = (k) => (view) => { CMD[k](view); view.focus(); return true; };

// ---- 소스 모드 색 (표시 글자 흐리게)
const srcStyle = HighlightStyle.define([
  { tag: t_.processingInstruction, color: 'var(--faint)' }, { tag: [t_.url, t_.labelName], color: 'var(--faint)' },
  { tag: t_.heading1, fontWeight: '700', fontSize: '1.15em' }, { tag: t_.heading2, fontWeight: '700', fontSize: '1.08em' }, { tag: [t_.heading3, t_.heading4, t_.heading5, t_.heading6], fontWeight: '700' },
  { tag: t_.strong, fontWeight: '700' }, { tag: t_.emphasis, fontStyle: 'italic' }, { tag: t_.strikethrough, textDecoration: 'line-through' },
  { tag: t_.monospace, color: 'var(--muted)' }, { tag: t_.link, color: 'var(--muted)' }, { tag: t_.quote, color: 'var(--muted)' }, { tag: t_.contentSeparator, color: 'var(--faint)' },
]);

// ---- 라이브 모드 위젯
// 렌더러 위젯: 대화·Workflows 패널과 같은 ChatMessage (React 뿌리 하나씩). 버튼·링크·그림·iframe을 누르면 그 부품이, 나머지를 누르면 커서가 들어가 원문
class MdWidget extends WidgetType {
  constructor(text, kind, ctx) { super(); this.text = text; this.kind = kind; this.ctx = ctx; }
  eq(o) { return o.text === this.text && o.kind === this.kind; }
  toDOM() {
    const el = document.createElement('div'); el.className = 'mde-w wfp-readme'; el.dataset.mdW = this.kind;
    const root = createRoot(el); el.mdeRoot = root;
    root.render(<ChatMessage msg={{ id: `mde-${this.kind}`, authorType: 'agent', text: this.text }} as={this.ctx.as} wf={this.ctx.wf} />);
    return el;
  }
  destroy(el) { const r = el.mdeRoot; if (r) setTimeout(() => r.unmount(), 0); }
  ignoreEvent(e) { return !!e.target.closest?.('button, a, img, iframe, input'); }
}
class Bullet extends WidgetType { eq() { return true; } toDOM() { const s = document.createElement('span'); s.className = 'mde-bul'; s.textContent = '•'; return s; } }
class Check extends WidgetType {
  constructor(on) { super(); this.on = on; }
  eq(o) { return o.on === this.on; }
  toDOM() { const s = document.createElement('span'); s.className = `mde-cb ${this.on ? 'on' : ''}`; return s; }
}
class Rule extends WidgetType { eq() { return true; } toDOM() { const s = document.createElement('span'); s.className = 'mde-hr'; return s; } }

const ONLY_IMGS = /^(\s*!\[[^\]\n]*\]\([^)\n]*\)\s*)+$/;
const hide = Decoration.replace({});
const markOf = { Emphasis: 'mde-em', StrongEmphasis: 'mde-strong', Strikethrough: 'mde-s', InlineCode: 'mde-code', Link: 'mde-link' };
const HIDE_MARKS = new Set(['EmphasisMark', 'StrikethroughMark', 'CodeMark']);

function liveDecos(state, ctx) {
  const out = [], doc = state.doc;
  const on = new Set(); // 커서·선택이 걸친 줄 (편집기에 포커스가 있을 때만)
  if (state.field(focused, false)) for (const r of state.selection.ranges) for (let n = doc.lineAt(r.from).number; n <= doc.lineAt(r.to).number; n++) on.add(n);
  const lineOn = (pos) => on.has(doc.lineAt(pos).number);
  const spanOn = (from, to) => { for (let n = doc.lineAt(from).number; n <= doc.lineAt(to).number; n++) if (on.has(n)) return true; return false; };
  const widget = (from, to, kind) => out.push(Decoration.replace({ widget: new MdWidget(doc.sliceString(from, to), kind, ctx), block: true }).range(from, to));
  syntaxTree(state).iterate({
    enter(n) {
      const name = n.name;
      if (name === 'FencedCode') {
        const info = n.node.getChild('CodeInfo'), lang = info ? doc.sliceString(info.from, info.to).trim().split(/\s/)[0] : ''; // ```artifact title="…" = 첫 낱말
        if ((lang === 'artifact' || lang === 'workflow') && !spanOn(n.from, n.to)) widget(doc.lineAt(n.from).from, doc.lineAt(n.to).to, lang);
        return false;
      }
      if (name === 'Table') { if (!spanOn(n.from, n.to)) widget(doc.lineAt(n.from).from, doc.lineAt(n.to).to, 'table'); return false; }
      if (name === 'Paragraph' && ONLY_IMGS.test(doc.sliceString(n.from, n.to))) { if (!spanOn(n.from, n.to)) widget(doc.lineAt(n.from).from, doc.lineAt(n.to).to, 'img'); return false; }
      const h = name.match(/^ATXHeading(\d)$/);
      if (h) { out.push(Decoration.line({ class: `mde-h mde-h${h[1]}` }).range(doc.lineAt(n.from).from)); return undefined; }
      if (name === 'Blockquote') { for (let p = n.from; p <= n.to; p = doc.lineAt(p).to + 1) out.push(Decoration.line({ class: 'mde-quote' }).range(doc.lineAt(p).from)); return undefined; }
      if (name === 'Paragraph') { // 밑줄 <u>…</u> (같은 문단 안 짝): 사이 = 밑줄, 커서 줄이 아니면 태그 숨김
        const s = doc.sliceString(n.from, n.to), re = /<u>([\s\S]*?)<\/u>/gi; let m;
        while ((m = re.exec(s))) {
          const o = n.from + m.index, i0 = o + 3, i1 = i0 + m[1].length;
          if (i1 > i0) out.push(Decoration.mark({ class: 'mde-u' }).range(i0, i1));
          if (!lineOn(o)) out.push(hide.range(o, i0));
          if (!lineOn(i1)) out.push(hide.range(i1, i1 + 4));
        }
      }
      if (markOf[name]) { if (n.to > n.from) out.push(Decoration.mark({ class: markOf[name] }).range(n.from, n.to)); }
      if (lineOn(n.from)) return undefined; // 커서 줄 = 원문 그대로 (꾸밈만)
      if (name === 'HeaderMark' || name === 'QuoteMark') { const end = Math.min(doc.lineAt(n.from).to, n.to + (doc.sliceString(n.to, n.to + 1) === ' ' ? 1 : 0)); out.push(hide.range(n.from, end)); }
      else if (HIDE_MARKS.has(name)) out.push(hide.range(n.from, n.to));
      else if ((name === 'URL' || name === 'LinkMark') && n.node.parent?.name === 'Link') out.push(hide.range(n.from, n.to)); // 링크 = 글자만 (그림 문법은 원문)
      else if (name === 'ListMark') {
        const task = n.node.nextSibling?.name === 'Task', bullet = /^[-*+]$/.test(doc.sliceString(n.from, n.to));
        const end = Math.min(doc.lineAt(n.from).to, n.to + 1);
        if (task) out.push(hide.range(n.from, end));
        else if (bullet) out.push(Decoration.replace({ widget: new Bullet() }).range(n.from, n.to));
      } else if (name === 'TaskMarker') out.push(Decoration.replace({ widget: new Check(/x/i.test(doc.sliceString(n.from, n.to))) }).range(n.from, n.to));
      else if (name === 'HorizontalRule') out.push(Decoration.replace({ widget: new Rule() }).range(n.from, n.to));
      return undefined;
    },
  });
  return Decoration.set(out, true);
}
// 포커스: 편집기를 떠나면 커서 줄도 꾸밈 (Obsidian처럼)
const focusFx = StateEffect.define();
const focused = StateField.define({ create: () => false, update: (v, tr) => tr.effects.reduce((x, e) => (e.is(focusFx) ? e.value : x), v) });
const liveField = (ctx) => [focused, EditorView.focusChangeEffect.of((_, on) => focusFx.of(on)), StateField.define({
  create: (s) => liveDecos(s, ctx),
  update: (d, tr) => (tr.docChanged || tr.selection || tr.effects.some((e) => e.is(focusFx)) ? liveDecos(tr.state, ctx) : d),
  provide: (f) => EditorView.decorations.from(f),
})];

// ---- 그림·첨부 넣기 (고르기·붙여넣기·끌어 놓기 한 길)
const IMG_ACCEPT = WF_IMAGES.map((e) => `.${e}`).concat('.jpeg').join(',');
const FILE_ACCEPT = Object.keys(WF_FILES).map((e) => `.${e}`).concat('.jpeg').join(',');
const fileLine = (r, file) => (r.image ? `![](${r.addr})` : `[${String(file.name || r.name).replace(/[[\]]/g, '')}](${r.addr})`);

const TB = [
  [['b', IconBold, t('mdEditor.toolbar.bold')], ['i', IconItalic, t('mdEditor.toolbar.italic')], ['u', IconUnderline, t('mdEditor.toolbar.underline')], ['s', IconStrike, t('mdEditor.toolbar.strike')], ['code', IconCode, t('mdEditor.toolbar.inlineCode')]],
  [['h', IconHeading, t('mdEditor.toolbar.heading')], ['ul', IconList, t('mdEditor.toolbar.bulletList')], ['ol', IconNumList, t('mdEditor.toolbar.numberedList')], ['task', IconTaskList, t('mdEditor.toolbar.checklist')], ['quote', IconQuote, t('mdEditor.toolbar.quote')], ['hr', IconRule, t('mdEditor.toolbar.divider')]],
  [['table', IconTable, t('mdEditor.toolbar.table')], ['codeblock', IconCodeBlock, t('mdEditor.toolbar.codeBlock')], ['html', IconHtml, t('mdEditor.toolbar.htmlBlock')], ['workflow', IconFlow, t('mdEditor.toolbar.workflowBlock')], ['prompt', IconTerminal, t('mdEditor.toolbar.promptBlock')]],
  [['link', IconLink, t('mdEditor.toolbar.link')], ['image', IconImage, t('mdEditor.toolbar.image')], ['file', IconClip, t('mdEditor.toolbar.attachFile')]],
];

export default function MdEditor({ initial, onChange, live = false, head, upload, onError, as, wf }) {
  const host = useRef(null), viewRef = useRef(null), modeRef = useRef(new Compartment());
  const cb = useRef({}); cb.current = { onChange, upload, onError }; // 손잡이는 최신 것을 부름 (편집기는 한 번만 띄움)
  const ctx = useRef({ as, wf }); ctx.current.as = as; ctx.current.wf = wf;
  const [hMenu, setHMenu] = useState(false);
  const imgIn = useRef(null), fileIn = useRef(null);

  // 파일 여러 개 → 차례로 올리고 한 줄씩 (그림이 연달아 = 넘겨 보기). 실패 = 한 줄 오류, 올라간 것만 넣음
  const putFiles = async (files, pos) => {
    const view = viewRef.current; const lines = [];
    for (const file of files) {
      try { lines.push(fileLine(await cb.current.upload(file), file)); } catch (e) { cb.current.onError?.(e.reason || e.message); break; }
    }
    if (!lines.length || !view) return;
    const at = pos ?? view.state.selection.main.head, line = view.state.doc.lineAt(at);
    const pre = at === line.from ? '' : '\n', ins = `${pre}${lines.join('\n')}${at === line.to ? '' : '\n'}`;
    view.dispatch({ changes: { from: at, insert: ins }, selection: { anchor: at + pre.length + lines.join('\n').length } });
    view.focus();
  };
  const putRef = useRef(putFiles); putRef.current = putFiles;

  useEffect(() => {
    const view = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: initial,
        extensions: [
          history(), EditorView.lineWrapping, markdown({ base: markdownLanguage }), syntaxHighlighting(srcStyle),
          keymap.of([{ key: 'Mod-b', run: run('b') }, { key: 'Mod-i', run: run('i') }, { key: 'Mod-u', run: run('u') }, { key: 'Mod-k', run: run('link') }, ...defaultKeymap, ...historyKeymap]),
          modeRef.current.of(live ? liveField(ctx.current) : lineNumbers()),
          EditorView.updateListener.of((u) => { if (u.docChanged) cb.current.onChange?.(u.state.doc.toString()); }),
          EditorView.domEventHandlers({
            paste: (e) => { const fs = [...(e.clipboardData?.files || [])]; if (!fs.length) return false; e.preventDefault(); putRef.current(fs); return true; },
            drop: (e, v) => { const fs = [...(e.dataTransfer?.files || [])]; if (!fs.length) return false; e.preventDefault(); putRef.current(fs, v.posAtCoords({ x: e.clientX, y: e.clientY }) ?? undefined); return true; },
          }),
        ],
      }),
    });
    viewRef.current = view; host.current.cmView = view;
    return () => { view.destroy(); viewRef.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const v = viewRef.current; if (!v) return;
    v.dispatch({ effects: modeRef.current.reconfigure(live ? liveField(ctx.current) : lineNumbers()) });
    if (live) v.dispatch({ effects: focusFx.of(v.hasFocus) }); // 새로 켠 라이브 칸 = 지금 포커스부터 (포커스가 바뀔 때만 알림이 옴)
  }, [live]);
  useEffect(() => {
    if (!hMenu) return undefined;
    const off = (e) => { if (!e.target.closest?.('[data-md-hwrap]')) setHMenu(false); };
    document.addEventListener('mousedown', off); return () => document.removeEventListener('mousedown', off);
  }, [hMenu]);

  const press = (k) => {
    if (k === 'h') { setHMenu((v) => !v); return; }
    if (k === 'image') { imgIn.current.click(); return; }
    if (k === 'file') { fileIn.current.click(); return; }
    setHMenu(false); run(k)(viewRef.current);
  };
  const picked = (e) => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) putFiles(fs); };
  return (
    <div className={`mde ${live ? 'live' : ''}`}>
      <div className="mde-top">
        {head}
        <div className="mde-tb" role="toolbar" aria-label={t('mdEditor.toolbar.ariaLabel')}>
          {TB.map((g, gi) => (
            <React.Fragment key={gi}>
              {gi > 0 && <span className="mde-sep" />}
              {g.map(([k, Icon, tip]) => (k === 'h' ? (
                <span key={k} className="mde-hwrap" data-md-hwrap>
                  <button type="button" className="ib mde-b mde-hb" data-md-tb="h" title={tip} aria-label={tip} aria-haspopup="menu" aria-expanded={hMenu} onMouseDown={(e) => e.preventDefault()} onClick={() => press('h')}><Icon size={15} /><IconDown size={10} /></button>
                  {hMenu && <div className="mde-menu" data-md-menu role="menu">{[1, 2, 3].map((n) => (
                    <button key={n} type="button" role="menuitem" className={`mde-mi h${n}`} data-md-tb={`h${n}`} onMouseDown={(e) => e.preventDefault()} onClick={() => press(`h${n}`)}>{t('mdEditor.toolbar.headingN', { n })}</button>))}</div>}
                </span>
              ) : <button key={k} type="button" className="ib mde-b" data-md-tb={k} title={tip} aria-label={tip} onMouseDown={(e) => e.preventDefault()} onClick={() => press(k)}><Icon size={15} /></button>))}
            </React.Fragment>
          ))}
          <input ref={imgIn} type="file" accept={IMG_ACCEPT} multiple hidden onChange={picked} data-md-pick="image" />
          <input ref={fileIn} type="file" accept={FILE_ACCEPT} multiple hidden onChange={picked} data-md-pick="file" />
        </div>
      </div>
      <div className="mde-ed" ref={host} data-md-ed data-live={live ? '1' : '0'} />
    </div>
  );
}
