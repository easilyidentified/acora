import React, { useState } from 'react';
import { Play } from 'lucide-react';
import { cn } from 'cn';
import { RING } from '../slots/pageStyle.js';
import { AiText } from '../slots/ChatMessage.jsx';
import { addrOf } from '../../shared/wfpack.mjs';
import { t } from '../../shared/i18n/index.mjs';

/**
 * workflow 소개 글 (시안 v3 components/Intro.jsx IntroView, 12-14 W4): Community 상세 팝업 · 올리기 미리보기가 같은 부품
 * - 글 = md 한 칸. 대화와 같은 렌더러(AiText: 제목·표·그림 넘겨 보기·첨부·```workflow 지도 + 캔버스 펼치기 · ```prompt 숨김)
 * - 영상 링크만 있는 줄 (YouTube · Vimeo · Loom, 코드 블록 밖) = 표지 → 누르면 그 자리에서 iframe 재생. 허용 주소 = 아래 HOSTS 한 곳 (올리기 칸 '/영상 링크'도 같은 표)
 * selector: [data-intro] [data-intro-video=<host>] [data-intro-play] [data-intro-frame]
 */
const HOSTS = [
  [/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/))([\w-]{6,})/, 'YouTube', (id) => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1`],
  [/vimeo\.com\/(?:video\/)?(\d+)/, 'Vimeo', (id) => `https://player.vimeo.com/video/${id}?autoplay=1`],
  [/loom\.com\/(?:share|embed)\/(\w+)/, 'Loom', (id) => `https://www.loom.com/embed/${id}?autoplay=1`],
];
export const videoOf = (url) => {
  const s = String(url || '').trim(); if (!s || /\s/.test(s)) return null;
  for (const [re, host, src] of HOSTS) { const m = s.match(re); if (m) return { host, src: src(m[1]) }; }
  return null;
};
const IMG = /^!\[[^\]]*\]\(([^)\s]+)\)$/;
// 올리기 칸(LiveMd media)의 줄 → 사진 · 영상 표지
export const mediaOf = (line) => { const i = line.match(IMG); if (i) return { kind: 'img', src: addrOf(i[1])?.url || i[1] }; const v = videoOf(line); return v ? { kind: 'video', src: line, host: v.host } : null; };

function VideoBox({ v }) {
  const [play, setPlay] = useState(false);
  return play
    ? <iframe src={v.src} title={v.host} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen className="aspect-video w-full rounded-xl bg-black" data-intro-frame />
    : (
      <button type="button" aria-label={t('intro.play', { host: v.host })} onClick={() => setPlay(true)} data-intro-play
        className={cn('group relative grid aspect-video w-full place-items-center overflow-hidden rounded-xl bg-[#1d1c1a]', RING)}>
        <span className="grid size-14 place-items-center rounded-full bg-white/90 text-[#1d1c1a] transition-transform snap group-hover:scale-105"><Play className="ml-0.5 size-6" fill="currentColor" /></span>
        <span className="absolute bottom-2.5 left-3 text-[12px] font-medium text-white/70">{v.host}</span>
      </button>
    );
}

export function IntroView({ text, as, wf }) {
  const out = []; let md = [], fence = false;
  const flush = () => { if (md.join('').trim()) out.push(<AiText key={out.length} text={md.join('\n')} as={as} wf={wf} />); md = []; };
  for (const line of String(text || '').split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const v = !fence && videoOf(line);
    if (v) { flush(); out.push(<div key={out.length} className="my-1" data-intro-video={v.host}><VideoBox v={v} /></div>); } else md.push(line);
  }
  flush();
  return <div className="md-text text-[14.5px] leading-[1.75] break-words text-ink" data-intro>{out}</div>;
}
