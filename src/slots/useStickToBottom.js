import { useCallback, useRef, useState } from 'react';

/**
 * 맨 아래에 붙어 있을 때만 새 내용을 따라감 (v4 R1). 대화 탭(ConvPane)·아티팩트 옆 대화(PanelChat)·옆 패널(btw·Sub Agent)·Workflow 도우미가 같이 씀
 * - 위로 올리면(스크롤 위치가 줄면) 안 따라감 · 맨 아래로 내리면 다시 따라감
 * - 내용이 자라는 것은 ResizeObserver로 봄 (흘려보내는 답·새 메시지·iframe 높이 모두 같은 길) → 부르는 쪽은 deps를 넘기지 않음
 * - 프로그램이 내린 스크롤은 위치를 키우기만 하므로 '위로 올림'으로 읽히지 않음 (흘려보내는 중 경합 없음)
 * - 숨은 탭(display:none, 높이 0)은 무시 → 다시 보일 때 붙어 있었으면 맨 아래
 * - 셋째 값 stuck = 맨 아래에 붙어 있는지 (화면 상태, v9 N 맨 아래로 단추 JumpBottom이 읽음)
 * 쓰는 법: const [boxRef, toBottom, stuck] = useStickToBottom(); <div ref={boxRef} (스크롤 칸)> · 내가 보낸 직후·대화 바꿈 = toBottom()
 */
const NEAR = 24; // 이만큼 안이면 맨 아래로 봄 (px)
export function useStickToBottom() {
  const stuck = useRef(true), el = useRef(null), off = useRef(null);
  const [atEnd, setAtEnd] = useState(true);
  const toBottom = useCallback(() => { stuck.current = true; setAtEnd(true); const b = el.current; if (b) b.scrollTop = b.scrollHeight; }, []);
  const ref = useCallback((node) => {
    off.current?.(); off.current = null; el.current = node;
    if (!node) return;
    let last = node.scrollTop;
    const follow = () => { if (stuck.current && node.clientHeight) node.scrollTop = node.scrollHeight; };
    const onScroll = () => {
      if (!node.clientHeight) return;
      const top = node.scrollTop;
      if (node.scrollHeight - top - node.clientHeight <= NEAR) stuck.current = true;
      else if (top < last - 1) stuck.current = false;
      last = top; setAtEnd(stuck.current);
    };
    const ro = new ResizeObserver(follow);
    const watch = () => { ro.disconnect(); ro.observe(node); for (const c of node.children) ro.observe(c); };
    const mo = new MutationObserver(watch); // 칸 바로 아래 줄이 새로 생기면 그 줄도 봄 (줄이 바로 들어가는 목록)
    watch(); mo.observe(node, { childList: true });
    node.addEventListener('scroll', onScroll, { passive: true });
    follow();
    off.current = () => { ro.disconnect(); mo.disconnect(); node.removeEventListener('scroll', onScroll); };
  }, []);
  return [ref, toBottom, atEnd];
}
