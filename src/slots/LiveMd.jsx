import React, { useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { Compartment, EditorSelection, EditorState, Prec, StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, keymap, placeholder as cmPlaceholder } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { syntaxTree } from '@codemirror/language';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import AddrChip from './AddrChip.jsx';
import { findAddrs, quotePath } from '../../shared/addrs.mjs';
import { modKey } from './keys.js';

/**
 * md 라이브 편집 한 칸 (시안 v3 LiveMd 그대로 옮김, C3. CodeMirror 6). 쓰는 곳 = 입력칸 글 칸 (Composer, plain)
 * - 커서 없는 줄 = 표시 글자(# ** ~~ <u> -) 숨기고 꾸밈만. 커서 줄 = 원문 + 꾸밈
 * - 주소·경로·/skill = 칩 (AddrChip, 판정 = shared/addrs.mjs findAddrs). 커서가 그 주소 안에 있을 때만 원문 → 주소 뒤에 빈칸을 치는 순간 칩
 * plain = md 꾸밈 없이 주소 칩만 (대화 입력칸) · single = 한 줄 칸 (Enter·Esc = 끝내기, Shift+Enter = 줄바꿈) · editable=false = 보기만
 * keys = 밖에서 준 키 [{key, run(view) → bool}] = Prec.highest (md 목록 이어 쓰기보다 먼저). 키 이름은 처음 것 그대로, run은 매번 최신
 *   한글 등 조합 중인 키(isComposing · keyCode 229)는 밖의 키를 부르지 않고 삼킴 (조합 중 Enter = 보내지도 줄을 바꾸지도 않음. 조합이 이어지는 중이면 CodeMirror가 먼저 거름)
 * onPaste(e, view) → true = 부르는 쪽이 처리함 (파일·조각 칩 등). 아니면 빈칸 있는 경로 한 줄 = 따옴표로 감싸 칩 하나 (quotePath) · 그 밖 = 보통 붙여넣기
 * 파일 끌어 놓기 = 부르는 쪽 몫 (CodeMirror가 파일을 글로 읽어 넣지 않음, 이벤트는 위로 감)
 * onView(view) = 꾸밈 도구가 명령을 보낼 때 (mdCmd) · media(줄 글) → {kind:'img', src} | {kind:'video', src, host} | null = 그 줄을 사진·영상으로
 * 밖에서 value를 바꾸면 글 전체를 바꾸고 커서는 끝 (onChange는 부르지 않음)
 * selector: [data-lmd] (.cmView = EditorView · .value = 글, 시험용) · 그 안 .cm-content · 칩 .lmd-chip [data-addr-chip]
 */
const LEAD = /^(#{1,6} |> |[-*+] \[[ xX]\] |[-*+] |\d+[.)] )/;
const prefix = (view, fn) => {
  const { state } = view, lines = new Set();
  for (const r of state.selection.ranges) for (let n = state.doc.lineAt(r.from).number; n <= state.doc.lineAt(r.to).number; n++) lines.add(n);
  view.dispatch({ changes: [...lines].sort((x, y) => x - y).map((n, i) => { const l = state.doc.line(n), m = l.text.match(LEAD); return { from: l.from, to: l.from + (m ? m[0].length : 0), insert: fn(i, m?.[0]) }; }) });
};
const NODE = { b: 'StrongEmphasis', i: 'Emphasis', s: 'Strikethrough' };
const MARK = { b: ['**', '**'], i: ['*', '*'], s: ['~~', '~~'], u: ['<u>', '</u>'] };
const around = (state, from, to, name) => {
  for (const side of [1, -1]) for (let n = syntaxTree(state).resolveInner(from, side); n; n = n.parent) if (n.name === name && n.from <= from && n.to >= to) return n;
  return null;
};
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
const lead = (mark) => (v) => prefix(v, (i, cur) => (cur === mark || (mark === '1. ' && /^\d+[.)] $/.test(cur ?? '')) ? '' : mark === '1. ' ? `${i + 1}. ` : mark)); // 같은 표시면 빼기
const CMD = { b: toggle('b'), i: toggle('i'), u: toggle('u'), s: toggle('s'), h1: lead('# '), h2: lead('## '), h3: lead('### '), p: (v) => prefix(v, () => ''), ul: lead('- '), ol: lead('1. '), task: lead('- [ ] '), quote: lead('> ') };
export const mdCmd = (view, k) => { if (!view) return; CMD[k](view); view.focus(); };

class Bullet extends WidgetType { eq() { return true; } toDOM() { const s = document.createElement('span'); s.className = 'lmd-bul'; s.textContent = '•'; return s; } }
class Check extends WidgetType {
  constructor(on) { super(); this.on = on; }
  eq(o) { return o.on === this.on; }
  toDOM() { const s = document.createElement('span'); s.className = `lmd-cb ${this.on ? 'on' : ''}`; return s; }
}
class ChipW extends WidgetType {
  constructor(a) { super(); this.a = a; }
  eq(o) { return o.a.text === this.a.text; }
  // 한 번 = 고르기 · 두 번 = 주소 펼쳐 고치기 · Ctrl(맥 Cmd)+클릭 = 열기 (AddrChip이 함)
  toDOM(view) {
    const el = document.createElement('span'); el.className = 'lmd-chip';
    const root = createRoot(el); el.lmdRoot = root; root.render(<AddrChip a={this.a} />);
    el.addEventListener('mousedown', (e) => {
      e.preventDefault();
      if (modKey(e)) return;
      if (e.detail >= 2 && view.state.field(editableField)) { const from = view.posAtDOM(el); view.focus(); view.dispatch({ selection: { anchor: from + this.a.text.length } }); return; }
      document.querySelectorAll('.lmd-chip.on').forEach((x) => x.classList.remove('on')); el.classList.add('on');
      const off = (ev) => { if (!el.contains(ev.target)) { el.classList.remove('on'); document.removeEventListener('pointerdown', off, true); } };
      document.addEventListener('pointerdown', off, true);
    });
    return el;
  }
  ignoreEvent() { return true; }
  destroy(el) { const r = el.lmdRoot; if (r) setTimeout(() => r.unmount(), 0); }
}
// 사진·영상 줄 (media 함수를 준 칸만): 커서 없는 줄 = 그림 / 영상 표지로, 커서 줄 = 원문
class MediaW extends WidgetType {
  constructor(m) { super(); this.m = m; }
  eq(o) { return o.m.src === this.m.src; }
  toDOM() {
    const el = document.createElement('div'); el.className = 'lmd-media';
    if (this.m.kind === 'img') { const i = document.createElement('img'); i.src = this.m.src; i.alt = ''; el.append(i); }
    else { el.classList.add('vid'); el.innerHTML = '<span class="play"></span>'; const h = document.createElement('span'); h.className = 'host'; h.textContent = this.m.host; el.append(h); }
    return el;
  }
}
const hide = Decoration.replace({});
const markOf = { Emphasis: 'lmd-em', StrongEmphasis: 'lmd-strong', Strikethrough: 'lmd-s', InlineCode: 'lmd-code' };
const HIDE_MARKS = new Set(['EmphasisMark', 'StrikethroughMark', 'CodeMark']);

const focusFx = StateEffect.define();
const focused = StateField.define({ create: () => false, update: (v, tr) => tr.effects.reduce((x, e) => (e.is(focusFx) ? e.value : x), v) });
function liveDecos(state, plain, media) { // plain = 대화 입력칸: md 꾸밈 없이 주소 칩만
  const out = [], doc = state.doc, on = new Set(), has = state.field(focused, false), sel = state.selection.main;
  if (has) for (const r of state.selection.ranges) for (let n = doc.lineAt(r.from).number; n <= doc.lineAt(r.to).number; n++) on.add(n);
  const lineOn = (pos) => on.has(doc.lineAt(pos).number);
  const lineDone = new Set(), mediaLines = new Map();
  if (media) for (let n = 1; n <= doc.lines; n++) { const l = doc.line(n), m = media(l.text.trim()); if (m) mediaLines.set(n, m); }
  for (const [n, m] of mediaLines) if (!on.has(n)) { const l = doc.line(n); out.push(Decoration.replace({ widget: new MediaW(m), block: true }).range(l.from, l.to)); }
  syntaxTree(state).iterate({
    enter(n) {
      if (plain && n.name !== 'Paragraph') return undefined;
      const name = n.name;
      const h = name.match(/^(?:ATX|Setext)Heading(\d)$/);
      if (h) { out.push(Decoration.line({ class: `lmd-h lmd-h${h[1]}` }).range(doc.lineAt(n.from).from)); return undefined; }
      if (name === 'Blockquote') { for (let p = n.from; p <= n.to; p = doc.lineAt(p).to + 1) out.push(Decoration.line({ class: 'lmd-quote' }).range(doc.lineAt(p).from)); return undefined; }
      if (name === 'Paragraph' || /^ATXHeading/.test(name)) {
        const ln = doc.lineAt(n.from);
        if (!lineDone.has(ln.number) && !mediaLines.has(ln.number)) {
          const s = doc.sliceString(n.from, n.to), re = /<u>([\s\S]*?)<\/u>/gi;
          let m;
          while (!plain && (m = re.exec(s))) {
            const o = n.from + m.index, i0 = o + 3, i1 = i0 + m[1].length;
            if (i1 > i0) out.push(Decoration.mark({ class: 'lmd-u' }).range(i0, i1));
            if (!lineOn(o)) out.push(hide.range(o, i0));
            if (!lineOn(i1)) out.push(hide.range(i1, i1 + 4));
          }
          for (const a of findAddrs(s)) { // 커서가 그 주소 안(끝 포함)이 아니면 칩
            const from = n.from + a.from, to = n.from + a.to;
            if (has && sel.to >= from && sel.from <= to) continue;
            out.push(Decoration.replace({ widget: new ChipW(a) }).range(from, to));
          }
        }
      }
      if (markOf[name] && n.to > n.from) out.push(Decoration.mark({ class: markOf[name] }).range(n.from, n.to));
      if (lineOn(n.from)) return undefined;
      if (name === 'HeaderMark' || name === 'QuoteMark') { const end = Math.min(doc.lineAt(n.from).to, n.to + (doc.sliceString(n.to, n.to + 1) === ' ' ? 1 : 0)); out.push(hide.range(n.from, end)); }
      else if (HIDE_MARKS.has(name)) out.push(hide.range(n.from, n.to));
      else if (name === 'ListMark') {
        const task = n.node.nextSibling?.name === 'Task', bullet = /^[-*+]$/.test(doc.sliceString(n.from, n.to));
        if (task) out.push(hide.range(n.from, Math.min(doc.lineAt(n.from).to, n.to + 1)));
        else if (bullet) out.push(Decoration.replace({ widget: new Bullet() }).range(n.from, n.to));
      } else if (name === 'TaskMarker') out.push(Decoration.replace({ widget: new Check(/x/i.test(doc.sliceString(n.from, n.to))) }).range(n.from, n.to));
      return undefined;
    },
  });
  return Decoration.set(out, true);
}
const liveOf = (plain, media) => [focused, EditorView.focusChangeEffect.of((_, on) => focusFx.of(on)), StateField.define({
  create: (s) => liveDecos(s, plain, media),
  update: (d, tr) => (tr.docChanged || tr.selection || tr.effects.some((e) => e.is(focusFx)) ? liveDecos(tr.state, plain, media) : d),
  provide: (f) => EditorView.decorations.from(f),
})];
const ro = StateEffect.define();
// 보기만 ↔ 고치기 (같은 모양 그대로)
const editableField = StateField.define({
  create: () => true,
  update: (v, tr) => tr.effects.reduce((x, e) => (e.is(ro) ? !e.value : x), v),
  provide: (f) => EditorView.editable.from(f),
});

export function LiveMd({ value, onChange, placeholder, single, plain, media, keys = [], label, editable = true, autoFocus, onFocus, onBlur, onPaste, onView, ...rest }) {
  const host = useRef(null), viewRef = useRef(null), ph = useRef(new Compartment());
  const cb = useRef({ sent: new Set() }); cb.current = { ...cb.current, value, onChange, onBlur, onFocus, onPaste, keys };
  useEffect(() => {
    const end = (v) => { v.contentDOM.blur(); return true; };
    const view = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: value ?? '',
        extensions: [
          history(), EditorView.lineWrapping, markdown({ base: markdownLanguage }), liveOf(plain, media),
          ...(label ? [EditorView.contentAttributes.of({ 'aria-label': label })] : []),
          editableField,
          ph.current.of(placeholder ? cmPlaceholder(placeholder) : []),
          EditorView.domEventObservers({ keydown: (e) => { cb.current.ime = e.isComposing || e.keyCode === 229; } }),
          Prec.highest(keymap.of(keys.map((k) => ({ ...k, run: (v) => cb.current.ime || (cb.current.keys.find((x) => x.key === k.key)?.run(v) ?? false) })))),
          keymap.of([
            ...(single ? [{ key: 'Enter', run: end }] : []), { key: 'Escape', run: end },
            ...(plain ? [] : [{ key: 'Mod-b', run: (v) => { CMD.b(v); return true; } }, { key: 'Mod-i', run: (v) => { CMD.i(v); return true; } }, { key: 'Mod-u', run: (v) => { CMD.u(v); return true; } }]),
            ...defaultKeymap, ...historyKeymap,
          ]),
          EditorView.updateListener.of((u) => {
            if (!u.docChanged) return;
            const s = u.state.doc.toString();
            if (s !== (cb.current.value ?? '')) { cb.current.sent.add(s); cb.current.onChange?.(s); }
          }),
          EditorView.domEventHandlers({
            blur: () => { cb.current.onBlur?.(); },
            focus: () => { cb.current.onFocus?.(); },
            drop: (e) => e.dataTransfer?.files?.length > 0,
            paste: (e, v) => {
              if (cb.current.onPaste?.(e, v)) return true;
              const q = quotePath(e.clipboardData?.getData('text/plain'));
              if (!q) return false;
              v.dispatch(v.state.replaceSelection(`${q} `)); return true;
            },
          }),
        ],
      }),
    });
    viewRef.current = view; host.current.cmView = view; onView?.(view);
    Object.defineProperty(host.current, 'value', { configurable: true, get: () => view.state.doc.toString() }); // 시험용 (textarea처럼 .value로 읽음)
    view.dispatch({ effects: ro.of(!editable) });
    if (autoFocus && editable) requestAnimationFrame(() => { view.focus(); view.dispatch({ selection: { anchor: view.state.doc.length } }); });
    return () => { view.destroy(); viewRef.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // 밖에서 바뀐 글 (보낸 뒤 비움·임시 저장 불러오기·지난 말·명령 고르기). 내가 알린 글이 늦게 돌아온 것이면 그대로 (그 사이 더 친 글을 덮지 않음)
    const v = viewRef.current; if (!v) return;
    const cur = v.state.doc.toString(), next = value ?? '';
    if (next !== cur && !cb.current.sent.has(next)) v.dispatch({ changes: { from: 0, to: cur.length, insert: next }, selection: { anchor: next.length } });
    cb.current.sent.clear();
  }, [value]);
  useEffect(() => { viewRef.current?.dispatch({ effects: ph.current.reconfigure(placeholder ? cmPlaceholder(placeholder) : []) }); }, [placeholder]);
  useEffect(() => {
    const v = viewRef.current; if (!v) return;
    v.dispatch({ effects: ro.of(!editable) });
    if (editable && autoFocus) requestAnimationFrame(() => { v.focus(); v.dispatch({ selection: { anchor: v.state.doc.length } }); });
  }, [editable]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={host} data-lmd {...rest} />;
}
