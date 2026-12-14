import { cn } from 'cn';

// 시안 v3 목록 화면 모양 (agent 페이지 · 작업 폴더 칸 · 2×2 크게 보기 단추가 같이 씀, 12-14 T7)
export const RING = 'outline-none focus-visible:ring-2 focus-visible:ring-ring';
// shrink-0: 칸 안 줄이 많아도 줄이 눌리지 않고 칸이 스크롤 (S6: 에이전트 페이지 대화 줄 24px로 눌림)
export const ROW = cn('flex h-10 w-full min-w-0 shrink-0 cursor-pointer items-center gap-3 rounded-xl px-3 text-left text-[14px] text-ink transition-colors snap hover:bg-hover', RING);
export const ICB = cn('grid size-7 shrink-0 place-items-center rounded-lg text-sub transition-colors snap hover:bg-hover hover:text-ink disabled:pointer-events-none disabled:opacity-40', RING);
export const META = 'shrink-0 text-[12.5px] text-faint tabular-nums';
// 칸 하나 = 머리(CAP: 아이콘 · 이름 · 단추) + 목록
export const BOX = 'flex min-h-0 min-w-0 flex-col gap-1';
export const CAP = 'm-0 flex h-8 shrink-0 items-center gap-2 px-3 text-[13px] font-semibold text-sub';
// 목록 화면 (Artifacts · Automation, 시안 v3 Library 틀): 바깥 스크롤 · 가운데 열 · 제목 · 묶음 머리 · agent 거르기 칩
export const PAGE = 'h-full min-h-0 overflow-y-auto';
export const PAGE_IN = 'mx-auto flex max-w-[960px] flex-col px-8 pt-9 pb-12';
export const H1 = 'm-0 flex-1 text-[26px] font-bold tracking-[-.025em] text-ink';
export const H2 = 'm-0 flex h-8 items-center gap-2 px-3 text-[13.5px] font-semibold text-ink-2';
export const CHIP = cn('flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-sub transition-colors snap hover:bg-hover hover:text-ink aria-pressed:bg-sel aria-pressed:text-ink', RING);
// 글자 단추 (옅은 알약 · pri = 채운 알약): 설정 · 앱 권한 창
export const BTN = cn('inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-tint px-3.5 text-[13px] font-medium text-ink no-underline transition-colors snap hover:bg-hover disabled:opacity-40', RING);
export const BTN_PRI = cn(BTN, 'bg-primary text-primary-foreground hover:bg-primary');
// 떠 있는 창 (Plugins · Community · 올리기가 같이 씀, 12-14 T9): 바탕 가림 · 창 · 머리 · 몸 · 입력칸 · 위험 단추
export const BACK = 'fixed inset-x-0 bottom-0 top-[var(--tb,0px)] z-[90] grid place-items-center bg-black/30 animate-in fade-in-0 snap';
export const DLG = 'flex max-h-[calc(100vh-60px)] w-[560px] max-w-[calc(100vw-40px)] flex-col overflow-auto rounded-2xl bg-raise text-[13.5px] text-ink shadow-pop outline-none';
export const DLG_HEAD = 'flex h-[52px] shrink-0 items-center gap-2 pr-3 pl-5 [&>b]:flex-1 [&>b]:truncate [&>b]:text-[15px] [&>b]:font-semibold';
export const DLG_BODY = 'flex flex-col gap-2.5 px-5 pt-1 pb-5';
export const INPUT = 'h-9 min-w-0 rounded-lg bg-tint px-3 text-[13.5px] text-ink outline-none placeholder:text-faint focus:shadow-[0_0_0_1.5px_var(--a-text)] disabled:opacity-50';
export const BTN_DANGER = cn(BTN, 'bg-err text-white hover:bg-err');
// 짧은 알림 (대화 화면 · Bots · 앱 창): 위에서 내려와 머물다 사라짐 (나갈 때 data-leaving, src/motion.js useExit)
export const TOAST_IN = 'animate-in fade-in-0 slide-in-from-top-2 snap data-leaving:animate-out data-leaving:fade-out-0 data-leaving:fill-mode-forwards';
export const TOAST = cn('absolute bottom-6 left-1/2 z-[80] max-w-[70%] -translate-x-1/2 rounded-full bg-raise px-4 py-2 text-[12px] text-ink shadow-pop', TOAST_IN);
