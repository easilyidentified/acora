// 아이콘 노드 그림 조각 (노드 v2 N2, 시안 '실제 앱 모습'). 아이콘 이름·길 = shared/nodeIcons.mjs
import React from 'react';
import { Tip } from '@/components/Tip';
export { ICONS, iconOf } from '../../shared/nodeIcons.mjs';

export const Glyph = ({ d, size = 14, sw = 2 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
// 꼬다리 = 채운 칸 종류 (설명 창 칸 머리 아이콘도 같은 그림, PlanCard.jsx). 왼쪽부터 자료 → 규칙 → 빈칸 → 결과 (할 일 = 몸통이라 없음)
export const TAILS = [['ref', 'M21 11.5 12.5 20a5 5 0 0 1-7-7L14 4.5a3.5 3.5 0 0 1 5 5L10.5 18a2 2 0 0 1-3-3L15 7.5'], ['rule', 'M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z'],
  ['blank', 'M5 6h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM7 10v4'], ['out', 'M12 3v12M7 10l5 5 5-5M5 21h14']];
// 자리 (S2 U2, 시안 Tails): 아래(90도) 가운데 기준, 개수에 맞춰 좌우로 34도씩 벌림 · 가운데에서 54 · 꼬다리 22 (반지름 11) · 노드 상자 140의 가운데 70
const STEP = 34, D = 54;
const ang = (k, i) => 90 + ((k - 1) / 2 - i) * STEP;
const at = (a) => { const r = (a * Math.PI) / 180; return [Math.round(70 + D * Math.cos(r) - 11), Math.round(70 + D * Math.sin(r) - 11)]; };
// filled = 채운 칸 종류 Set → 넷 모두 [{key, d, on, vars}]. 채운 것끼리 모여 벌어지고, 가리키면 넷 자리로 (빈 것은 점선)
export function tailsOf(filled) {
  const shown = TAILS.filter(([k]) => filled.has(k)).map(([k]) => k);
  return TAILS.map(([k, d], i) => {
    const a4 = ang(4, i), j = shown.indexOf(k), a1 = j < 0 ? a4 : ang(shown.length, j), [x1, y1] = at(a1), [x4, y4] = at(a4);
    return { key: k, d, on: j >= 0, vars: { '--a1': `${a1}deg`, '--a4': `${a4}deg`, '--x1': `${x1}px`, '--y1': `${y1}px`, '--x4': `${x4}px`, '--y4': `${y4}px` } };
  });
}
// 엔진 표시 (모델 구별만): codex = 세 고리, 그 밖 = 빛살 · 평소 회색, 노드를 가리키면 엔진 색 (S2 U2, 시안 EngineMark: 색은 주의에만)
const CLAUDE_D = 'M11.7 10.0L10.3 2.2M12.8 10.2L16.0 3.4M13.6 10.9L19.4 6.8M14.0 11.7L21.9 10.6M13.9 12.7L20.9 15.2M13.3 13.5L18.4 19.7M12.3 14.0L13.6 20.9M11.4 13.9L8.8 22.0M10.5 13.3L4.7 18.1M10.0 12.3L2.2 13.7M10.1 11.3L3.5 8.9M10.8 10.4L6.2 4.5';
export const EngineMark = ({ engine, tip }) => (
  <Tip label={tip}><span className="inline-flex shrink-0 text-faint transition-colors snap group-hover/n:text-(--c)" style={{ '--c': engine === 'codex' ? 'var(--a-gpt)' : 'var(--a-claude)' }} data-plan-engine={engine} aria-label={tip}>{engine === 'codex'
    ? <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="8" y="2.5" width="8" height="19" rx="4" /><rect x="8" y="2.5" width="8" height="19" rx="4" transform="rotate(60 12 12)" /><rect x="8" y="2.5" width="8" height="19" rx="4" transform="rotate(120 12 12)" /></svg>
    : <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" aria-hidden="true"><path d={CLAUDE_D} /></svg>}</span></Tip>
);
