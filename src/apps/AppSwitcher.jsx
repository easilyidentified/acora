import React, { useState } from 'react';
import { Bot, ChevronDown, MessageCircle } from 'lucide-react';
import { Tip } from '@/components/Tip';
import { Logo } from '@/components/Logo';
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { clickToggle } from '../app/Sidebar.jsx';
import { t } from '../../shared/i18n/index.mjs';

// 왼쪽 위 화면 전환: "Acora v" → 드롭다운 (Agent · Bots). 12-01: 설치한 앱 목록·App 관리는 뺌 (archive/app-manage/)
// active: 'agent' | botsId
const ITEM = 'h-9 gap-2.5 rounded-lg px-2.5 text-[14px]';
export default function AppSwitcher({ active, botsId, onSelect }) {
  const [open, setOpen] = useState(false);
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>{/* 툴팁 없음 (▾로 앎, 메뉴가 닫히며 초점이 돌아오면 툴팁이 떠서 남음) */}
        <button type="button" data-app-switch aria-label={t('appSwitcher.switchApp')} onClick={clickToggle(setOpen)}
          className="mr-1 ml-1 flex h-8 shrink-0 items-center gap-2.5 rounded-md pr-2 pl-1.5 text-[15px] font-bold tracking-[-.01em] text-ink transition-colors snap hover:bg-hover aria-expanded:bg-hover">
          <Logo alt="" className="h-7" /><ChevronDown className="size-3.5 text-sub" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent data-app-menu align="start" className="w-[240px] rounded-xl p-1.5 shadow-pop ring-0">
        <DropdownMenuRadioGroup value={active} onValueChange={onSelect}>
          <DropdownMenuRadioItem value="agent" data-app-item="agent" className={ITEM}><Bot />{t('appSwitcher.agent')}</DropdownMenuRadioItem>
          <Tip label={t('appSwitcher.chatWithBot')} side="right">
            <DropdownMenuRadioItem value={botsId} data-app-item="bots" className={ITEM}><MessageCircle />Bots</DropdownMenuRadioItem>
          </Tip>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
