import React from 'react';
import { Clock, House, Library, MessageCircle, Plus, Upload, X } from 'lucide-react';
import { cn } from 'cn';
import { Tip } from '@/components/Tip';
import AgentAv from '../slots/AgentAv.jsx';
import { PAGE_ICON } from './Sidebar.jsx';
import { t } from '../../shared/i18n/index.mjs';

const DT = 'application/x-acora-tab'; // 탭 끌어서 순서 바꾸기
const ND = '[-webkit-app-region:no-drag]';
const ICON = { conv: MessageCircle, dash: Library, auto: Clock, blank: House, upload: Upload };

// 탭 아이콘 (시안 TabBar, T6): agent 탭·agent 대화·agent 아티팩트 탭 = agent 얼굴, 그 밖 = 종류 아이콘 (아티팩트 = Library). 종류 이름은 툴팁에
function TabIcon({ tb, a, className }) {
  if (a) return <AgentAv a={a} data-tab-ic="agent" className={className} />;
  const I = (tb.kind === 'page' ? PAGE_ICON[tb.id] : ICON[tb.kind]) || MessageCircle;
  return <I data-tab-ic={tb.kind} className={cn('size-4 shrink-0', className)} strokeWidth={1.8} />;
}

// 탭 줄 (시안 v3 app/TabBar · App pt-2): 창 바탕 위 = 창 끌기 영역, 높이 50(위 8 + 42) · 탭은 아래 붙음(4px 띄움) · 첫 탭 왼쪽 18. 고른 탭 = 상자 색 알약 (아래 상자와 잇지 않음)
// 탭 너비 (Chrome 방식): 같은 너비 220에서 함께 줄어듦, 최소 40 (스크롤 없음, 넘친 탭은 가려짐). + 는 마지막 탭 바로 뒤 (넘치면 오른쪽 끝에 붙음)
// 좁은 탭(110px 이하)은 닫기(x)를 고른 탭에만, 64px 이하는 글자 없이 아이콘만 (고른 탭은 닫기만). 메뉴가 접히면 왼쪽 여백 칸(Mac 창 버튼)만큼 비움 (세 버튼은 12-13부터 상자 머리 줄)
export function TabBar({ tabs, active, keyOf, label, agentOf, tip, onPick, onClose, onNew, onMove }) {
  return (
    <header data-k="aw-top" className="flex h-[50px] shrink-0 items-stretch select-none [-webkit-app-region:drag] in-data-[side=closed]:pl-(--app-head-folded) in-data-[side=peek]:pl-(--app-head-folded) in-data-[side=peek]:[-webkit-app-region:no-drag]"
      style={{ paddingRight: 'calc(100vw - env(titlebar-area-x, 0px) - env(titlebar-area-width, 100vw))' /* 바탕화면 앱: 창 버튼(최소화·최대화·닫기) 자리 비움 */ }}>
      <div data-k="aw-tabs" role="tablist" className="flex min-w-0 flex-[1_1_0] items-end gap-0.5 overflow-hidden pr-1 pb-1 pl-[18px]">
        {tabs.map((tb, i) => {
          const k = keyOf(tb), on = k === active, nextOn = i + 1 < tabs.length && keyOf(tabs[i + 1]) === active;
          return (
            <div key={k} role="tab" aria-selected={on} data-k={`aw-tab ${on ? 'on' : ''}`} data-tab={k} onClick={() => onPick(tb)} onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); onClose(tb); } }}
              draggable onDragStart={(e) => e.dataTransfer.setData(DT, k)} onDragOver={(e) => e.dataTransfer.types.includes(DT) && e.preventDefault()}
              onDrop={(e) => { const from = e.dataTransfer.getData(DT); if (from && from !== k) { e.preventDefault(); onMove(from, tb); } }}
              className={cn('group @container relative flex h-[34px] min-w-10 flex-[0_1_220px] cursor-pointer items-center gap-2 rounded-lg pr-1.5 pl-3 text-[13.5px] transition-colors snap', ND,
                on ? 'z-1 bg-box font-medium text-ink' : 'text-sub hover:bg-hover hover:text-ink-2',
                !on && !nextOn && i < tabs.length - 1 && 'after:absolute after:top-2.5 after:right-[-1px] after:h-3.5 after:w-px after:bg-off hover:after:opacity-0')}>
              <TabIcon tb={tb} a={agentOf(tb)} className={cn(on && '@max-[64px]:hidden')} />
              <Tip label={tip(tb)}><span data-k="aw-ellipsis" className="min-w-0 flex-1 truncate @max-[64px]:hidden">{label(tb)}</span></Tip>
              <Tip label={t('agentWorkspace.tab.close')}>
                <button type="button" data-k="ib x" aria-label={t('agentWorkspace.tab.close')} onClick={(e) => { e.stopPropagation(); onClose(tb); }}
                  className={cn('grid size-[22px] shrink-0 place-items-center rounded-md text-faint hover:bg-hover hover:text-ink', !on && 'invisible group-hover:visible @max-[110px]:hidden')}>
                  <X className="size-3.5" />
                </button>
              </Tip>
            </div>
          );
        })}
        <Tip label={t('agentWorkspace.kind.newTab')}>
          <button type="button" data-k="ib" data-newtab aria-label={t('agentWorkspace.kind.newTab')} onClick={onNew}
            className={cn('sticky right-0 z-2 ml-1 grid size-[34px] shrink-0 place-items-center rounded-lg bg-frame text-sub transition-colors snap hover:bg-hover hover:text-ink', ND)}>
            <Plus className="size-4" />
          </button>
        </Tip>
      </div>
      <div className="w-6 shrink-0" />{/* 탭 띠의 빈 자리도 창 끌기 영역 */}
    </header>
  );
}
