import React from 'react';
import { ArrowDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 맨 아래로 단추 (v9 N, Claude처럼): useStickToBottom이 맨 아래에서 떨어졌다고 알리면 스크롤 칸 아래 가운데에 둥근 단추 하나
 * - working = AI가 답하는 중 → ↓ 대신 움직이는 점 3개 (같은 단추, 누르면 똑같이 맨 아래). 움직임 줄이기 = 멈춘 점
 * - 스크롤 칸 바로 뒤에 둠: 높이 0 칸이라 자리를 차지하지 않고 단추만 칸 위로 뜸
 * 선택자: [data-jump-bottom] [data-working=1|0] [data-jump-dots]
 */
export default function JumpBottom({ stuck, working = false, onClick }) {
  if (stuck) return null;
  return (
    <div className="relative z-[3] h-0 flex-none">
      <Button type="button" variant="outline" size="icon" className="absolute bottom-2.5 left-1/2 -translate-x-1/2 rounded-full bg-box text-ink shadow-pop hover:bg-hover"
        data-jump-bottom data-working={working ? '1' : '0'} title={t('jumpBottom.toBottom')} aria-label={t('jumpBottom.toBottom')} onClick={onClick}>
        {working ? <span className="inline-flex gap-[3px]" data-jump-dots aria-hidden="true">{[0, 150, 300].map((d) => <i key={d} className="size-1 rounded-full bg-current animate-dots" style={{ animationDelay: `${d}ms` }} />)}</span> : <ArrowDown />}
      </Button>
    </div>
  );
}
