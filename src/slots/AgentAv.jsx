import React, { useState } from 'react';
import { cn } from 'cn';

// agent 줄의 작은 얼굴: 사진(avatarV)이 있으면 사진, 없거나 못 읽으면 첫 글자 (왼쪽 메뉴 · Workflows agent 고르기 · 올리기 고르기가 같이 씀)
// className = 크기·모서리 바꿀 때 (올리기 창 이름표 46px)
const BOX = 'grid size-[18px] flex-none place-items-center rounded-sm bg-sel object-cover text-[11px] leading-none font-semibold text-ink';
export default function AgentAv({ a, className, ...rest }) {
  const [bad, setBad] = useState(false);
  const src = a.avatarV && !bad ? `/api/agents/${encodeURIComponent(a.id)}/avatar?v=${encodeURIComponent(a.avatarV)}` : '';
  return src ? <img data-k="aw-agav" className={cn(BOX, className)} src={src} alt="" onError={() => setBad(true)} {...rest} />
    : <span data-k="aw-agav" className={cn(BOX, className)} aria-hidden="true" {...rest}>{(a.name || '?').slice(0, 1)}</span>;
}
