// 주소 칩 하나 (노드 v2 N3): 글 속 인터넷 주소·파일·폴더·skill(/이름)을 종류 아이콘 + 짧은 이름으로. 판정 = shared/addrs.mjs findAddrs
// 보이는 모양만 (글은 원래 주소 그대로). 정확한 주소 = 툴팁. selector: [data-addr-chip=<종류>]
import React from 'react';
import { File, Folder, Globe, Sparkles } from 'lucide-react';
import { Tip } from '@/components/Tip';
import { findAddrs } from '../../shared/addrs.mjs';
import { modKey } from './keys.js';

const ICON = { url: Globe, file: File, folder: Folder, skill: Sparkles };
export default function AddrChip({ a }) {
  const I = ICON[a.kind];
  // Ctrl(Mac ⌘)+누름 = 인터넷 주소를 바깥 브라우저로 (https 없는 도메인은 붙여서). 그냥 누름 = 칸이 하던 대로 (편집기 = 원문 고치기)
  const open = (e) => { if (a.kind !== 'url' || !modKey(e)) return; e.preventDefault(); e.stopPropagation(); window.open(/^https?:/i.test(a.text) ? a.text : `https://${a.text}`, '_blank', 'noopener'); };
  return <Tip label={a.text}>
    <span data-addr-chip={a.kind} onMouseDown={open} className="mx-px inline-flex h-[22px] max-w-[260px] translate-y-[-1px] items-center gap-1 rounded-full bg-chip px-2 align-middle text-[12.5px] leading-none whitespace-nowrap text-ink-2">
      <I className="size-3 shrink-0 text-sub" strokeWidth={1.9} /><span className="truncate">{a.label}</span>
    </span>
  </Tip>;
}
// 글 → 글 조각과 칩을 섞은 목록 (읽기 화면용)
export const withChips = (text) => {
  const s = String(text || ''), out = []; let at = 0;
  for (const a of findAddrs(s)) { if (a.from > at) out.push(s.slice(at, a.from)); out.push(<AddrChip key={a.from} a={a} />); at = a.to; }
  if (at < s.length) out.push(s.slice(at));
  return out;
};
