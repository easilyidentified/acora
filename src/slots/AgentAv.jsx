import React, { useState } from 'react';

// agent 줄의 작은 얼굴: 사진(avatarV)이 있으면 사진, 없거나 못 읽으면 첫 글자 (왼쪽 메뉴 · Workflows agent 고르기 · 올리기 고르기가 같이 씀)
export default function AgentAv({ a }) {
  const [bad, setBad] = useState(false);
  const src = a.avatarV && !bad ? `/api/agents/${encodeURIComponent(a.id)}/avatar?v=${encodeURIComponent(a.avatarV)}` : '';
  return src ? <img className="aw-agav" src={src} alt="" onError={() => setBad(true)} /> : <span className="aw-agav" aria-hidden="true">{(a.name || '?').slice(0, 1)}</span>;
}
