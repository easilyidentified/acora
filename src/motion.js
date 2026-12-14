// 화면 움직임 공통 부품 (docs/specs/next-build-v3.md 8절 · M1~M2). 시간·곡선 원본 = src/tokens.css 움직임 토큰 (--m × 기본 시간)
// - useExit: 사라지는 요소(메뉴·창·알림·목록 줄)를 나가는 움직임이 끝난 뒤 지우는 규칙 하나. 움직임 0(--m 0·OS 움직임 줄이기)이면 즉시
// - useExitList: 목록 줄판 (빠진 줄을 제자리에서 흐리게 한 뒤 지움)
// - useRise: 목록 끝에 새로 붙은 줄만 6px 아래에서 올라옴 (처음 그린 줄·흘려보내던 부분 답이 바뀐 줄은 그대로)
// - useTabLine: 탭 밑줄 하나가 고른 탭으로 미끄러짐 (탭마다 밑줄을 따로 그리지 않음)
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

// 토큰 시간(ms). 토큰은 @property <time>이라 계산된 값 = '0.2s' 같은 시간
export function motionMs(name = '--d-mid', el = document.documentElement) {
  const v = getComputedStyle(el).getPropertyValue(name).trim();
  const n = parseFloat(v);
  if (!Number.isFinite(n)) return 0;
  return v.endsWith('ms') ? n : n * 1000;
}
export const motionEase = (name = '--e-out') => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || 'ease-out';

// 요소에 걸린 CSS 움직임이 끝나면 done (시간 0 = 바로, 같은 차례 안에서)
function whenDone(el, done) {
  if (!el) { done(); return () => {}; }
  const cs = getComputedStyle(el);
  const longest = Math.max(0, ...`${cs.animationDuration},${cs.transitionDuration}`.split(',').map((s) => parseFloat(s) || 0));
  if (longest === 0) { done(); return () => {}; }
  let off = false;
  Promise.all(el.getAnimations().map((a) => a.finished)).then(() => !off && done(), () => !off && done());
  return () => { off = true; };
}

/**
 * const [shown, leaving, ref] = useExit(value, ref?)  (ref를 주면 그 ref를 씀: 위치 잡기·바깥 누름 판정과 같은 요소)
 * value가 비면(null·false·'') 바로 지우지 않고 마지막 값을 leaving=true로 한 번 더 그림 → 나가는 움직임([data-leaving] CSS)이 끝나면 지움
 * 그리는 쪽: {shown && <div ref={ref} data-leaving={leaving || undefined}>…{shown}…</div>}
 */
export function useExit(value, given) {
  const [last, setLast] = useState(value || null);
  const own = useRef(null);
  const ref = given || own;
  if (value && value !== last) setLast(value); // 새 값 = 바로 그 값으로 (그리는 중 갱신, React 규칙대로)
  const leaving = !value && !!last;
  useLayoutEffect(() => {
    if (!leaving) return undefined;
    return whenDone(ref.current, () => setLast(null));
  }, [leaving, ref]);
  return [value || last, leaving, ref];
}

/**
 * const rows = useExitList(items, keyOf, boxRef) → [{ item, leaving }]
 * 목록에서 빠진 줄을 제자리에 leaving=true로 남겨 두고, boxRef 안의 [data-leaving] 줄 움직임이 모두 끝나면 지움 (useExit의 목록판)
 */
export function useExitList(items, keyOf, boxRef) {
  const prev = useRef(items), gone = useRef([]); // [{ item, i }]
  const [, bump] = useState(0);
  if (prev.current !== items) { // 그리는 중 갱신 (같은 items면 그대로 → StrictMode 두 번 그리기에도 한 번만)
    const now = new Set(items.map(keyOf));
    const keep = gone.current.filter((g) => !now.has(keyOf(g.item))); // 다시 들어온 줄은 leaving 아님
    const had = new Set(keep.map((g) => keyOf(g.item)));
    prev.current.forEach((it, i) => { const k = keyOf(it); if (!now.has(k) && !had.has(k)) keep.push({ item: it, i }); });
    gone.current = keep; prev.current = items;
  }
  const rows = items.map((item) => ({ item, leaving: false }));
  for (const g of [...gone.current].sort((a, b) => a.i - b.i)) rows.splice(Math.min(g.i, rows.length), 0, { item: g.item, leaving: true });
  const n = gone.current.length;
  useLayoutEffect(() => {
    if (!n) return undefined;
    const els = [...(boxRef.current?.querySelectorAll('[data-leaving]') || [])];
    let left = els.length;
    const done = () => { gone.current = []; bump((x) => x + 1); };
    if (!left) { done(); return undefined; }
    const stops = els.map((el) => whenDone(el, () => { left -= 1; if (!left) done(); }));
    return () => stops.forEach((f) => f());
  }, [n, boxRef]);
  return rows;
}

/**
 * useRise(boxRef, ready): ready가 된 뒤 boxRef 안에 새로 붙은 줄만 올라옴 (Web Animations, 토큰 시간·곡선)
 * 같은 차례에 [data-partial](흘려보내던 답)이 빠졌으면 = 그 답이 완성된 것 → 올라오지 않음
 */
export function useRise(boxRef, ready) {
  useEffect(() => {
    const box = boxRef.current;
    if (!ready || !box) return undefined;
    const mo = new MutationObserver((recs) => {
      const ms = motionMs('--d-mid');
      if (!ms) return;
      if (recs.some((r) => [...r.removedNodes].some((n) => n.nodeType === 1 && n.hasAttribute('data-partial')))) return;
      for (const r of recs) for (const n of r.addedNodes) {
        if (n.nodeType !== 1 || !n.offsetParent) continue;
        n.animate([{ opacity: 0, translate: '0 6px' }, { opacity: 1, translate: '0 0' }], { duration: ms, easing: motionEase('--e-out') });
      }
    });
    mo.observe(box, { childList: true });
    return () => mo.disconnect();
  }, [boxRef, ready]);
}

/**
 * useTabLine(listRef, dep): 탭 줄(listRef) 바로 아래의 고른 탭([aria-selected="true"]) 아래로 밑줄 하나를 옮김
 * CSS: .m-tabs(밑줄 = ::after, --tl-x·--tl-w) · 처음 자리 잡을 때는 움직이지 않음(data-tl 뒤부터 미끄러짐)
 */
export function useTabLine(listRef, dep) {
  useLayoutEffect(() => {
    const box = listRef.current; if (!box) return undefined;
    const place = () => {
      const t = box.querySelector(':scope > [aria-selected="true"]');
      if (!t) { box.style.setProperty('--tl-w', '0px'); return; }
      box.style.setProperty('--tl-x', `${t.offsetLeft}px`); box.style.setProperty('--tl-w', `${t.offsetWidth}px`);
    };
    place();
    const f = requestAnimationFrame(() => { box.dataset.tl = '1'; });
    const ro = new ResizeObserver(place); ro.observe(box);
    return () => { cancelAnimationFrame(f); ro.disconnect(); };
  }, [listRef, dep]);
}
