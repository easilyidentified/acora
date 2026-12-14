import React from 'react';
import { LayoutGrid, List } from 'lucide-react';
import { cn } from 'cn';
import { Tip } from '@/components/Tip';
import { RING } from './pageStyle.js';
import { t } from '../../shared/i18n/index.mjs';

// 리스트/갤러리 알약 토글 (시안 Automations·Library 머리, radiogroup): 칸 h-7 w-9 · 고른 칸 = bg-box + shadow-soft. 자동화 목록 · 라이브러리가 같이 씀
// 선택자: [data-view-mode=list|gallery][aria-checked]
const VIEWS = [['list', 'chatSidePanel.view.list', List], ['gallery', 'chatSidePanel.view.gallery', LayoutGrid]];
export default function ViewToggle({ view, setView }) {
  return (
    <div role="radiogroup" aria-label={t('viewToggle.label')} className="flex gap-0.5 rounded-full bg-hover p-[3px]">
      {VIEWS.map(([v, k, I]) => (
        <Tip key={v} label={t(k)}>
          <button type="button" role="radio" aria-checked={view === v} aria-label={t(k)} data-view-mode={v} onClick={() => setView(v)}
            className={cn('grid h-7 w-9 place-items-center rounded-full text-sub transition-colors snap hover:text-ink', RING, view === v && 'bg-box text-ink shadow-soft')}>
            <I className="size-4" strokeWidth={1.8} />
          </button>
        </Tip>
      ))}
    </div>
  );
}
