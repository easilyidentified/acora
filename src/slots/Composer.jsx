import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, testMode, when } from './awUtil.js';
import { kbd } from './keys.js';
import { ArrowDownToLine, ArrowUp, ChevronDown, History, Keyboard, Mic, Paperclip, Plus, Slash, Square, Undo2, Workflow } from 'lucide-react';
import { cn } from 'cn';
import { HoverCard } from 'radix-ui';
import { Tip } from '@/components/Tip';
import { PartList } from './PartCard.jsx';
import { KINDS, clipToPart, PASTE_ATTACH, PART_BYTES_MAX, PARTS_MAX, draftFileUrl } from '../../shared/parts.mjs';
import { quotePath } from '../../shared/addrs.mjs';
import { kindOf } from './FileViewer.jsx';
import { useComposerDraft } from './useComposerDraft.js';
import { LiveMd } from './LiveMd.jsx';
import { useEngines, loadInfo, engineLabel, engineErr, EFFORT_NAME, modelGroups, modelName } from './engines.js';
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useExit } from '../motion.js';
import CapMenu, { MENU_ITEM } from './CapMenu.jsx';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 입력칸 (11-27 C단계, Claude Code 앱처럼 최소화). Agent 대화 · Bots · 아티팩트 패널 대화 공용
 *   [입력칸]
 *   + · workflow · 음성 ………… 모델 ▾(실행 설정 메뉴) · 사용량 · ↑   (12-14 C1 시안 RunMenu: 모델 → 생각 깊이 ▸ → Mode ▸ 를 메뉴 하나에. 아래 줄 = 상자 안, 보내기는 줄 끝)
 * - workflow 전환: 아래 줄 + 오른쪽. 누르면 workflow(단계 계획) 편집기, 같은 자리 아이콘이 키보드로 → 누르면 다시 글 (기본 = 글)
 *   켜면 캔버스가 입력칸 위에 뜸 (시안, 12-14 C1): 넓이 최대 1120 · 높이 = 입력칸 위 남은 자리(최대 640) · 자리 = 잘라 내는 가장 가까운 조상(대화 상자 등). 입력칸 크기·아래 줄은 그대로
 *   넓이 = --cmp-w (기본 720, 대화 글 폭과 같음). 덮는 곳 = agent 페이지 첫 입력칸(ProjectPage pp-new, 바깥 760 안에서 꽉)
 * - ↑ 지난 말 (시안, Claude Code처럼): 빈 칸에서 ↑ = 이 대화에서 내가 보낸 말을 최근 것부터 (history [{id, text}]), ↓ = 다시 최근 쪽, Esc = 빈 칸으로. 글이 있거나 / 목록이 열려 있으면 ↑는 그대로 · data-browsing
 * - 대화 히스토리 (C4, 시안 Chat HistoryList = Claude Code Esc Esc · 주인 12-14 '지난 일 찾는 곳 하나'): onRewind가 있고 일하는 중이 아니면, 빈 칸에서 Esc 두 번(0.6초 안) 또는 입력칸 위 '대화 히스토리' → 내 말 목록 (최근이 아래, workflow 실행 = 한 줄 wf, ↑↓ Enter Esc)
 *   줄 누름·Enter = onGo(줄) 대화 안 그 자리로 · 가리킨 줄 오른쪽 = [입력칸에 붙여넣기 onHistPaste] [여기서부터 다시 onRewind = 그 말 앞으로 되돌림 (보내면 새 갈래, 부르는 쪽)]. 첫 Esc는 전처럼 칸을 떠남 → 둘째 Esc는 창에서 받음
 *   ↑ 지난 말은 글 줄만 (workflow 줄 빼고)
 * - suggest (C5, 시안): 빈 칸에 다음 말 추천이 흐리게 + Tab 표시 · Tab = 그 글로 채움 · 무엇이든 치면 사라짐 (일하는 중·workflow 칸에서는 없음)
 *   data-mode = 누르면 갈 쪽 ('plan'|'text') · data-mode-toggle aria-pressed = workflow 켜짐
 * - 펼침 목록(cmp-menu 전부): 열 때 위·아래 보이는 높이를 재서 넓은 쪽으로 (data-side=up|down), 최대 높이 = 그 높이, 넘치면 목록 안 스크롤
 * - + 메뉴 (v19 U2, Claude 앱 [+] > Plugins와 같게): 파일 · / 명령 · 능력 칸(CapMenu.jsx: 검색 · Connectors 스위치 · skill = 누르면 칩 {type:'skill', name} · 계정에서 추가 · 플러그인 관리 · Tool access = Mode 메뉴). 곁 입력칸(lite)은 파일만
 * - +: 파일·사진 붙이기(Ctrl+U, 붙여넣기·끌어 놓기도) = 원본 경로 조각 {type, path, name} 바로 (v19 A7: 바탕화면 다리 pathOfDropped, 올리지 않음·크기 상한 없음·묶음 개수 제한 없음, 전체 PARTS_MAX 넘으면 안내)
 *   경로가 없는 것(붙여 넣은 캡처 등)만 저장: 대화 있으면 POST /api/convs/:id/files · 대화 전이면 입력 임시 저장의 파일 칸 POST /api/drafts/<열쇠>/files (보낼 때 서버가 대화 attachments로 옮김) · 명령·스킬(/) 목록 (Claude Code initialize의 commands)
 * - Ctrl+V: 복사한 조각(workflow 카드 [복사]·캔버스 Ctrl+C의 partToClip 글)이면 글 대신 칩으로 (A1) · PASTE_ATTACH자 이상 글 = 인용 조각 '붙여넣은 글' (v9 M)
 * - 입력 중인 글·붙인 조각 = 서버 한 곳에 임시 저장 (v9 J → v19 A7, useComposerDraft): 열쇠 = 입력칸 정체 (붙이는 길 열쇠 slot, 곁 입력칸은 'btw:' 앞붙임 = 같은 대화 메인 칸과 따로). 다른 화면에 갔다 와도 남음
 *   사진 칩 미리보기 = 원본 경로를 파일 주소(draftFileUrl)로 (사본 없음). 서버가 임시 저장 기록에 든 경로만 내어 주므로 저장이 끝난 뒤(synced) 그림
 * - 보내기: onSend가 false를 돌려주거나 실패하면 첨부를 그대로 둠 (성공한 뒤에만 비움, v19 A2)
 * - 첨부 = 조각 목록. 보내면 onSend(글, 조각들). 붙이는 길 하나 = window 'acora:attach' {convId, part?, text?}: 조각은 칩으로, 글은 입력 글로 (붙여넣기 대상 '입력칸', 구조 2 · A2)
 *   그 대화 입력칸이 아직 안 떠 있으면(막 연 대화) 들고 있다가 뜰 때 넘김 (attachWait). 보내지는 않음
 *   대화 전 입력칸(시작 입력칸)은 attachKey가 받는 열쇠 (agent 화면 = 'start:<agent id>': 작업 폴더 칸 [대화에 첨부], 12-02 F9)
 * - 음성: 바탕화면 앱에서만 (Windows 음성 입력 Win+H, desktop/main.cjs voiceType)
 * - Mode(대화) · 엔진 · 모델 · 생각 깊이: 이 대화만 (PUT /api/convs/:id/mode · /opts). 고르지 않으면 agent → 앱 기본값(conv.aiBase) → 엔진 자체 설정
 *   실행 설정 메뉴(RunMenu, 시안): 모델 목록(엔진이 둘 이상이면 엔진마다 머리말, 엔진은 모델에 딸림) · 생각 깊이 ▸ · Mode ▸ (기본 따르기 + 4개, 열려 있으면 숫자 1~4)
 * - 모델·생각 깊이·명령·사용량·기본값 = GET /api/engines/<대화 엔진>/info (엔진이 주는 값, engines.js). 못 받으면 그 버튼만 숨김
 * - 접힘(fold, S1 시작 입력칸): 입력칸만. 아래 줄(보내기 포함)은 입력칸에 초점이 있을 때 아래로 펼침 · 초점이 나가도 쓴 글·칩이 있거나 workflow 칸이면 펼친 채 (P4) · data-cmp-open
 * - 곁 입력칸(lite, 채팅 옆 패널 btw 탭 12-01 G5): 아래 줄 = + · workflow · 마이크만 (Mode·모델·생각 깊이·사용량·/ 명령 없음) · 붙이는 길(acora:attach)은 받지 않음 (그 대화의 메인 입력칸 몫)
 * - 대화가 아직 없을 때(onPick, 시작 입력칸): Mode·엔진·모델·생각 깊이를 고르면 onPick({permMode|engine|model|effort})로만 알림 (대화를 만들 때 함께 보냄). 붙인 파일은 임시 저장 열쇠(attachKey)로 남음
 * 선택자: [data-composer] [data-browsing] [data-cmp-history] [data-cmp-hist-list] [data-hist-item][data-hist-wf] [data-hist-paste] [data-hist-rewind] [data-cmp-suggest] [data-mode-toggle] [data-cmp-plus] [data-cmp-file] [data-cmp-mic] [data-cmp-run] [data-cmp-model] [data-cmp-usage] [data-cmp-menu=plus|run|effort|mode|usage|slash] [data-cmp-usage-engine] [data-cmp-usage-at] [data-cmp-attach] [data-cmp-canvas]
 *   실행 설정 메뉴(body에 뜸): [data-mm-model][data-mm-engine] [data-cmp-engine-err] [data-cmp-effort-row] [data-cmp-effort] [data-mm-effort] [data-cmp-mode] [data-cmp-mode-v] [data-mode-pick=default|auto|…]
 */
export const MODE_ITEMS = [['auto', 'Auto', t('composer.mode.auto.desc')], ['manual', 'Manual', t('composer.mode.manual.desc')], ['acceptEdits', 'Accept edits', t('composer.mode.acceptEdits.desc')], ['plan', 'Plan', t('composer.mode.plan.desc')]];
const MODE_NAME = Object.fromEntries(MODE_ITEMS.map(([k, n]) => [k, n]));
// 아래 줄 도구 (시안 Composer Tool): 글자 단추는 알약, 아이콘 단추는 32px 원
const TOOL = 'inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-full px-2 text-[13px] font-medium whitespace-nowrap text-sub transition-[background-color,color,scale] snap hover:bg-hover hover:text-ink active:scale-[.97] aria-expanded:bg-hover aria-expanded:text-ink';
const ICON_TOOL = cn(TOOL, 'w-8 px-0');
// 펼침 목록 상자: 위(기본)·아래(data-side=down, 열 때 잼)로 · 최대 높이 = 잰 자리(--cmp-room) · 나갈 때 data-leaving (useExit)
const MENU = 'absolute bottom-[calc(100%+6px)] z-30 flex max-h-(--cmp-room) min-w-[220px] flex-col gap-px overflow-auto rounded-xl bg-raise p-1.5 text-ink shadow-pop snap animate-in fade-in-0 zoom-in-95 data-[side=down]:top-[calc(100%+6px)] data-[side=down]:bottom-auto data-leaving:animate-out data-leaving:fade-out-0 data-leaving:zoom-out-95 data-leaving:fill-mode-forwards';
const RUN_ITEM = 'h-9 rounded-lg text-[14px]', RUN_SUB = 'h-9 gap-2 rounded-lg text-[14px]', RUN_BOX = 'rounded-xl p-1.5 shadow-pop ring-0';

// 실행 설정 메뉴 하나 (시안 RunMenu): 모델 → 생각 깊이 ▸ → Mode ▸. 단추 = 지금 모델 이름만
//   모델은 골라도 메뉴가 안 닫힘 (이어서 깊이를 고르게, 시안) · 설명(모델 설명·Mode 뜻·기본이 어디서 오는지) = 툴팁
//   cur = {engine, model, effort} · mode = null | {cur, base, override, foot, pick(v|null)}
//   에이전트 설정 엔진 줄도 같은 메뉴 (S4 C10, AgentProfile.jsx): side = 펼치는 쪽 · className = 단추 모양 더하기
export function RunMenu({ open, setOpen, modeOpen, setModeOpen, tip, name, groups, cur, efforts, err, onModel, onEffort, mode, afterClose, side = 'top', className }) {
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <Tip label={tip}><DropdownMenuTrigger asChild>
        <button type="button" className={cn(TOOL, className)} data-cmp-run onClick={(e) => { if (!e.detail) setOpen(!open); }}><span data-cmp-model>{name}</span><ChevronDown className="size-3 opacity-70" /></button>
      </DropdownMenuTrigger></Tip>
      <DropdownMenuContent side={side} align="end" className={cn('w-[240px]', RUN_BOX)} data-cmp-menu="run" onCloseAutoFocus={afterClose}>
        {err && <div className="px-2 py-1 text-[12px] text-err" data-cmp-engine-err>{err}</div>}
        <DropdownMenuRadioGroup value={`${cur.engine}:${cur.model}`} onValueChange={(v) => { const i = v.indexOf(':'); onModel(v.slice(0, i), v.slice(i + 1)); }}>
          {groups.map((g) => (
            <React.Fragment key={g.id}>
              {groups.length > 1 && <div data-k="mm-h" className="px-2 pt-1.5 pb-1 text-[12px] font-medium text-faint">{g.short}</div>}
              {g.models.map((m) => <Tip key={m.id} label={m.desc !== modelName(m) ? m.desc : ''} side="left"><DropdownMenuRadioItem value={`${g.id}:${m.id}`} className={RUN_ITEM} data-mm-model={m.id} data-mm-engine={g.id} onSelect={(e) => e.preventDefault()}>{modelName(m)}</DropdownMenuRadioItem></Tip>)}
            </React.Fragment>
          ))}
        </DropdownMenuRadioGroup>
        {(efforts.length > 0 || mode) && <DropdownMenuSeparator className="my-1" />}
        {efforts.length > 0 && (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger className={RUN_SUB} data-cmp-effort-row><span className="flex-1">{t('composer.thinkingDepth')}</span><span className="text-sub" data-cmp-effort>{EFFORT_NAME[cur.effort] || cur.effort}</span></DropdownMenuSubTrigger>
            <DropdownMenuSubContent className={cn('w-[160px]', RUN_BOX)} data-cmp-menu="effort">
              <DropdownMenuRadioGroup value={cur.effort} onValueChange={onEffort}>
                {efforts.map((e) => <DropdownMenuRadioItem key={e} value={e} className={RUN_ITEM} data-mm-effort={e}>{EFFORT_NAME[e] || e}</DropdownMenuRadioItem>)}
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        )}
        {mode && (
          <DropdownMenuSub open={modeOpen} onOpenChange={setModeOpen}>
            <DropdownMenuSubTrigger className={RUN_SUB} data-cmp-mode><span className="flex-1">Mode</span><span className="text-sub" data-cmp-mode-v>{MODE_NAME[mode.cur] || ''}</span></DropdownMenuSubTrigger>
            <DropdownMenuSubContent className={cn('w-[220px]', RUN_BOX)} data-cmp-menu="mode">
              <DropdownMenuRadioGroup value={mode.override ? mode.cur : 'default'} onValueChange={(v) => mode.pick(v === 'default' ? null : v)}>
                <Tip label={mode.foot} side="left"><DropdownMenuRadioItem value="default" className={RUN_ITEM} data-mode-pick="default">{t('composer.modeFoot.reset')}<span className="ml-auto text-[12px] text-faint">{MODE_NAME[mode.base] || ''}</span></DropdownMenuRadioItem></Tip>
                {MODE_ITEMS.map(([k, n, d], i) => <Tip key={k} label={d} side="left"><DropdownMenuRadioItem value={k} className={RUN_ITEM} data-mode-pick={k}>{n}<kbd className="ml-auto font-[inherit] text-[11px] text-faint">{i + 1}</kbd></DropdownMenuRadioItem></Tip>)}
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// 앱 기본 Mode (설정 화면)
export function useAppMode() {
  const [m, setM] = useState('claude');
  useEffect(() => {
    api('GET', '/api/settings/permission').then((d) => d?.mode && setM(d.mode)).catch(() => {});
    const on = (e) => { const x = e.detail || {}; if (x.type === 'SETTINGS_UPDATED' && x.permissionMode) setM(x.permissionMode); };
    window.addEventListener('mmp:sse', on); return () => window.removeEventListener('mmp:sse', on);
  }, []);
  return m;
}
// 경로 없는 파일 하나 올리기 → 조각. 대화가 있으면 그 대화 첨부 폴더, 없으면 입력 임시 저장의 파일 칸(draft = 열쇠)
export const uploadPart = async (convId, ME, f, draft = null) => { const r = await api('POST', convId ? `/api/convs/${convId}/files` : `/api/drafts/${encodeURIComponent(draft)}/files`, { as: ME, name: f.name, data: await toB64(f) }); return { type: r.kind === 'image' ? 'image' : 'file', path: r.path, name: r.name, ...(r.media ? { media: r.media } : {}) }; };
// 붙이는 길에서 아직 받을 입력칸이 없는 몫: 대화 id → [{part?, text?}] · attachLive = 대화 id → 떠 있는 입력칸 수
const attachWait = new Map(), attachLive = new Map();
if (typeof window !== 'undefined') window.addEventListener('acora:attach', (e) => { const d = e.detail || {}; if (d.convId && !attachLive.get(d.convId)) attachWait.set(d.convId, [...(attachWait.get(d.convId) || []), d]); });
const toB64 = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(file); });
const resetIn = (iso) => { const ms = Date.parse(iso) - Date.now(); if (!(ms > 0)) return ''; const h = Math.floor(ms / 3600000); return h >= 24 ? t('composer.reset.days', { v: Math.floor(h / 24) }) : h ? t('composer.reset.hours', { h }) : t('composer.reset.minutes', { v: Math.ceil(ms / 60000) }); };

// 사용량 (시안 Usage, C2): 엔진마다 가는 막대 하나(이번 주, 없으면 5시간) 위아래로, 지금 엔진 = 위. 평소 무채색, 마우스를 대면 엔진 색
//   마우스를 대거나 누르면 '모델별 사용량' 카드 = 엔진마다 한도 목록 (엔진이 준 limits 그대로, 없으면 5시간·이번 주) · 열 때 뒤에서 새로 물음 · 언제 값인지 = 엔진 이름 툴팁
const ENGINE_COLOR = { claude: 'var(--a-claude)', codex: 'var(--a-gpt)' };
const WIN = { session: '5h', weekly: 'week', weekly_all: 'weekAll', weekly_scoped: 'week' };
const limitName = (x) => [WIN[x.kind] ? t(`composer.usage.${WIN[x.kind]}`) : x.kind, x.model].filter(Boolean).join(' ');
const limitRows = (u) => (u?.limits?.length ? u.limits : [u?.session && { kind: 'session', ...u.session }, u?.weekly && { kind: 'weekly', ...u.weekly }].filter(Boolean));
const pct = (v) => `${Math.min(100, Math.max(0, v))}%`;
function Usage({ E, eng }) {
  const [open, setOpen] = useState(false);
  const ids = [eng, ...(E.engines || []).filter((e) => e.installed && e.id !== eng).map((e) => e.id)];
  useEffect(() => { if (!testMode()) ids.slice(1).forEach((id) => loadInfo(id)); }, [ids.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = ids.map((id) => { const u = E.info[id]?.usage; return { id, u, name: (E.engines || []).find((e) => e.id === id)?.short || engineLabel(E.engines, id), used: u?.weekly?.percent ?? u?.session?.percent }; }).filter((x) => typeof x.used === 'number');
  if (!list.length) return null;
  const show = (o) => { setOpen(o); if (o && !open && !testMode()) list.forEach((x) => loadInfo(x.id, true)); };
  return (
    <HoverCard.Root open={open} onOpenChange={show} openDelay={150} closeDelay={100}>
      <HoverCard.Trigger asChild>
        <button type="button" className={cn(ICON_TOOL, 'group/use')} data-cmp-usage aria-label={t('composer.usageAria', { v: list.map((x) => `${x.name} ${x.used}%`).join(' · ') })} aria-expanded={open} onClick={() => show(true)}>
          <span className="flex w-[22px] flex-col gap-[3px]" aria-hidden="true">
            {list.map((x) => <span key={x.id} className="h-[3px] overflow-hidden rounded-full bg-off"><span className="block h-full rounded-full bg-sub transition-colors snap group-hover/use:bg-(--c) group-aria-expanded/use:bg-(--c)" style={{ width: pct(x.used), '--c': ENGINE_COLOR[x.id] || 'var(--a-text)' }} /></span>)}
          </span>
        </button>
      </HoverCard.Trigger>
      <HoverCard.Portal>
        <HoverCard.Content side="top" align="end" sideOffset={8} className="z-float flex w-[260px] flex-col gap-3.5 rounded-2xl bg-box p-4 shadow-pop outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-[.98]" data-cmp-menu="usage">
          <b className="text-[13px] font-semibold text-ink">{t('composer.usage.title')}</b>
          {list.map((x) => (
            <div key={x.id} className="flex flex-col gap-2" data-cmp-usage-engine={x.id}>
              <Tip label={x.u.at ? t('composer.usageAsOf', { when: when(x.u.at) }) : ''}><span className="w-max text-[12.5px] font-medium text-sub" data-cmp-usage-at={x.u.at || ''}>{x.name}</span></Tip>
              {limitRows(x.u).map((l, i) => (
                <div key={i} className="flex flex-col gap-1">
                  <div data-k="cmp-ul" className="flex items-baseline gap-2 text-[12.5px]"><span className="flex-1 text-sub">{limitName(l)}</span><span className="font-medium text-ink tabular-nums">{l.percent}%</span></div>
                  <span className="h-[3px] overflow-hidden rounded-full bg-off"><span className="block h-full rounded-full" style={{ width: pct(l.percent), background: ENGINE_COLOR[x.id] || 'var(--a-text)' }} /></span>
                  {resetIn(l.resetsAt) && <span className="text-[11.5px] text-faint">{resetIn(l.resetsAt)}</span>}
                </div>
              ))}
            </div>
          ))}
        </HoverCard.Content>
      </HoverCard.Portal>
    </HoverCard.Root>
  );
}

// 대화 히스토리 목록 (시안 Chat HistoryList · 주인 12-14): 내 말 (최근이 아래), 열면 마지막 줄 골라 둠 · ↑↓ Enter Esc · 바깥으로 초점이 나가면 닫힘
//   줄 누름·Enter = 그 자리로 · 고른(가리킨) 줄 오른쪽 아이콘 둘 = 입력칸에 붙여넣기 · 여기서부터 다시 (되돌리기)
const HIST_IB = 'grid size-7 shrink-0 place-items-center rounded-lg text-sub transition-colors snap hover:bg-sel hover:text-ink';
function HistoryList({ items, onGo, onPaste, onRewind, onClose }) {
  const [sel, setSel] = useState(items.length - 1);
  const box = useRef(null);
  useEffect(() => { box.current?.focus(); }, []);
  useEffect(() => { box.current?.querySelector(`[data-i="${sel}"]`)?.scrollIntoView({ block: 'nearest' }); }, [sel]);
  const act = (f, m) => (e) => { e.stopPropagation(); f(m); };
  return (
    <div ref={box} tabIndex={-1} role="listbox" aria-label={t('composer.history')} data-cmp-hist-list onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && onClose(false)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp') { e.preventDefault(); setSel((n) => Math.max(0, n - 1)); }
        if (e.key === 'ArrowDown') { e.preventDefault(); setSel((n) => Math.min(items.length - 1, n + 1)); }
        if (e.key === 'Enter') { e.preventDefault(); onGo(items[sel]); }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(true); }
      }}
      className="absolute inset-x-0 bottom-[calc(100%+8px)] z-30 max-h-[46vh] overflow-y-auto rounded-2xl bg-box p-1.5 shadow-pop outline-none snap animate-in fade-in-0 zoom-in-95 origin-bottom">
      <div className="flex h-8 items-center gap-1.5 px-2.5 text-[12.5px] font-medium text-sub"><History className="size-3.5" strokeWidth={1.9} />{t('composer.history')}</div>
      {items.map((m, n) => (
        <div key={m.id} role="option" aria-selected={sel === n} data-i={n} data-hist-item={m.id} {...(m.wf ? { 'data-hist-wf': '' } : {})} onMouseEnter={() => setSel(n)} onClick={() => onGo(m)}
          className={cn('flex min-h-10 w-full cursor-pointer items-center gap-3 rounded-xl py-1.5 pr-1.5 pl-3 text-left text-[14px] text-ink', sel === n && 'bg-hover')}>
          {m.wf && <Workflow className="size-4 shrink-0 text-sub" strokeWidth={1.8} />}
          <span className="line-clamp-2 flex-1">{m.text}</span>
          {sel === n && <span className="flex shrink-0 items-center gap-0.5">
            <Tip label={t('composer.histPaste')}><button type="button" tabIndex={-1} className={HIST_IB} data-hist-paste aria-label={t('composer.histPaste')} onClick={act(onPaste, m)}><ArrowDownToLine className="size-4" strokeWidth={1.8} /></button></Tip>
            <Tip label={t('composer.rewindTip')}><button type="button" tabIndex={-1} className={HIST_IB} data-hist-rewind aria-label={t('composer.rewindTip')} onClick={act(onRewind, m)}><Undo2 className="size-4" strokeWidth={1.8} /></button></Tip>
          </span>}
        </div>
      ))}
    </div>
  );
}

export default function Composer({ convId, conv, agent, started = false, ME, mode, setMode, text, setText, onSend, onStop, working, placeholder, planEditor, flash, inputId, inputProps = {}, sendProps = {}, onChanged, fold = false, onPick, lite = false, attachKey = null, history = [], onRewind, onGo, onHistPaste, suggest = '' }) {
  const eng = conv?.engine || 'claude' /* 엔진이 안 적힌 옛 대화 = claude */, E = useEngines(eng), info = E.info[eng] || null, appMode = useAppMode();
  const [menu, setMenu] = useState(null); // 'plus' (사용량 카드는 Usage 안 · 실행 설정 메뉴는 따로: run · 그 안 Mode ▸ = runMode)
  const [run, setRun] = useState(false), [runMode, setRunMode] = useState(false);
  const runOpen = (o) => { setRun(o); if (!o) setRunMode(false); };
  const [hi, setHi] = useState(null); // ↑ 지난 말: 넘겨 보는 history 칸 (null = 아님)
  const [shownMenu, menuLeaving, menuBox] = useExit(menu); // 닫힐 때 나가는 움직임 뒤 지움 (src/motion.js)
  const [files, setFiles] = useState([]); // 첨부 조각 [{key, type, name, path?, media?, plan?, title?, busy?}]
  const [slashI, setSlashI] = useState(0);
  const [open, setOpen] = useState(false); // 접힘(fold)일 때 아래 줄 보임 = 입력칸 안에 초점
  const canUpload = !!convId || !!onPick, pickable = canUpload && !lite;
  const { disabled: inputDisabled, ...inputRest } = inputProps;
  const ta = useRef(null) /* 글 칸 EditorView (LiveMd) */, fileIn = useRef(null), wrap = useRef(null), boxRef = useRef(null), barRef = useRef(null);
  const inside = (el) => !!el && (!!wrap.current?.contains(el) || !!el.closest?.('[data-radix-popper-content-wrapper]')); // body에 뜬 실행 설정 메뉴도 입력칸 안으로 침
  const desk = typeof window !== 'undefined' && typeof window.acoraDesktop?.voiceType === 'function';
  useEffect(() => {
    if (!menu) return undefined;
    const down = (e) => { if (wrap.current && !wrap.current.contains(e.target)) setMenu(null); };
    document.addEventListener('mousedown', down); return () => document.removeEventListener('mousedown', down);
  }, [menu]);
  const filled = useRef(false); // 쓰던 글·조각이 있음 (바깥 누름 손잡이가 최신 값을 읽음)
  filled.current = !!String(text || '').trim() || files.length > 0;
  const shut = () => { if (mode !== 'plan' && !filled.current) setOpen(false); setMenu(null); runOpen(false); }; // 접힘 = 비었고 workflow 칸 아닐 때만 (시안 Composer, P4: 쓰던 글이 가려지지 않게)
  useEffect(() => { // 접힘: 바깥을 누르면 접음 (메뉴 항목을 눌러 초점이 사라진 뒤에도)
    if (!fold || !open) return undefined;
    const down = (e) => { if (!inside(e.target)) shut(); };
    document.addEventListener('mousedown', down); return () => document.removeEventListener('mousedown', down);
  }, [fold, open]);
  const addPart = (p) => setFiles((l) => [...l, { ...p, key: `${Date.now()}-${l.length}` }]);
  const slot = convId || attachKey; // 붙이는 길의 받는 열쇠
  const dkey = slot ? `${lite ? 'btw:' : ''}${slot}` : ''; // 입력 임시 저장 열쇠
  useEffect(() => { setFiles([]); setMenu(null); setHi(null); }, [dkey]);
  const [sending, setSending] = useState(false);
  const ready = files.filter((f) => !f.busy); // 올리는 중인 것만 뺌 (조각은 종류마다 칸이 다름)
  const readyParts = ready.map(({ key, busy, ...p }) => p); // eslint-disable-line no-unused-vars
  const [synced, forgetDraft] = useComposerDraft(dkey, ME, text, setText, readyParts, (ps) => setFiles(ps.map((p, i) => ({ ...p, key: `d${Date.now()}-${i}` }))), sending);
  useEffect(() => { // 붙여넣기 대상 '입력칸' (S3·S4·A2): 이 대화로 온 조각 = 칩, 글 = 입력 글. 뜨기 전에 온 몫도 받음
    if (!slot || lite) return undefined;
    const take = (d) => { const k = KINDS[d.part?.type], p = k && k(d.part); if (p) addPart(p); if (typeof d.text === 'string' && d.text) setText(d.text); };
    const on = (e) => { const d = e.detail || {}; if (d.convId === slot) take(d); };
    attachLive.set(slot, (attachLive.get(slot) || 0) + 1);
    for (const d of attachWait.get(slot) || []) take(d);
    attachWait.delete(slot);
    window.addEventListener('acora:attach', on);
    return () => { window.removeEventListener('acora:attach', on); attachLive.set(slot, attachLive.get(slot) - 1); };
  }, [slot, lite]); // eslint-disable-line react-hooks/exhaustive-deps

  // Mode: 대화 > agent > 앱 기본값 > ('claude' = 엔진 기본이면) 그 엔진의 기본 모드
  const agentMode = agent?.permMode || null;
  const baseMode = agentMode || (appMode !== 'claude' ? appMode : info?.defaults?.mode || '');
  const curMode = conv?.permMode || baseMode;
  const override = !!conv?.permMode;
  const putJson = (url, body) => api('PUT', url, { as: ME, ...body });
  const pickMode = (m) => { setMenu(null); runOpen(false); const v = m && m !== baseMode ? m : null; if (!convId) { onPick?.({ permMode: v }); return; } putJson(`/api/convs/${convId}/mode`, { mode: v }).then(() => onChanged?.()).catch((e) => flash?.(t('composer.modeChangeFail', { v: e.reason || e.message }))); };
  useEffect(() => { // Mode ▸ 가 열려 있을 때 숫자 1~4 (메뉴 글자 찾기보다 먼저)
    if (!runMode) return undefined;
    const k = (e) => { const i = '1234'.indexOf(e.key); if (i >= 0) { e.preventDefault(); e.stopPropagation(); pickMode(MODE_ITEMS[i][0]); } };
    window.addEventListener('keydown', k, true); return () => window.removeEventListener('keydown', k, true);
  });
  // 엔진 · 모델 · 생각 깊이 (이 대화만). 기본 = conv.aiBase (agent → 앱 기본값, 서버가 계산) → 엔진 자체 설정
  const models = info?.models || [];
  const baseModel = conv?.aiBase?.model || 'default', baseEffort = conv?.aiBase?.effort || info?.defaults?.effort || '';
  const curModelV = conv?.model || baseModel;
  const curModel = models.find((m) => m.value === curModelV) || (models.length ? { value: curModelV, name: curModelV, desc: '', efforts: models[0].efforts } : null);
  const efforts = curModel?.efforts || [];
  const curEffort = conv?.effort || baseEffort;
  const groups = modelGroups(E, eng); // 모델 메뉴 = 설치된 엔진의 모델 전부 (엔진은 모델에 딸림, 첫 말 뒤에도 바꿈 = 기록 넘기기, v19 E)
  const putOpts = (body) => { setMenu(null); if (!convId) { onPick?.(body); return; } putJson(`/api/convs/${convId}/opts`, body).then(() => onChanged?.()).catch((e) => flash?.(t('composer.optsChangeFail', { v: e.reason || e.message }))); };
  // 명령·스킬: 입력이 '/이름'(띄어쓰기 전)일 때
  const slashQ = !lite && mode === 'text' && /^\/[^\s]*$/.test(text) ? text.slice(1).toLowerCase() : null;
  const cmds = slashQ === null ? [] : (info?.commands || []).filter((c) => c.name.toLowerCase().includes(slashQ)).slice(0, 8);
  const pickCmd = (c) => { setText(`/${c.name} `); ta.current?.focus(); };

  const upload = async (list) => {
    if (!canUpload) return;
    const all = [...list], room = Math.max(0, PARTS_MAX - files.length); // 전체 상한 = 서버와 같은 값 (shared/parts.mjs)
    if (all.length > room) flash?.(t('composer.tooManyParts', { n: PARTS_MAX }));
    for (const f of all.slice(0, room)) {
      const abs = window.acoraDesktop?.pathOfDropped?.(f) || '';
      if (abs) { addPart({ type: kindOf(f.name) === 'img' ? 'image' : 'file', path: abs, name: f.name }); continue; } // 원본 경로 그대로 (복사·올리기 없음: 엔진이 경로로 읽음)
      if (!convId && !dkey) continue;
      if (f.size > 10 * 1024 * 1024) { flash?.(t('composer.fileTooBig', { name: f.name })); continue; } // 경로 없는 것만 저장 (서버 상한과 같음)
      const key = `${Date.now()}-${f.name}`;
      setFiles((l) => [...l, { key, type: 'file', name: f.name, busy: true }]);
      try {
        const part = await uploadPart(convId, ME, f, dkey);
        setFiles((l) => l.map((x) => (x.key === key ? { key, ...part } : x)));
      } catch (e) { setFiles((l) => l.filter((x) => x.key !== key)); flash?.(t('composer.uploadFail', { name: f.name, v: e.reason || e.message })); }
    }
  };
  const canSendOf = (s) => (!!s.trim() || ready.length > 0) && !files.some((f) => f.busy) && !sending, canSend = canSendOf(text);
  const send = async (s = text) => { // 첨부는 성공한 뒤에만 비움 (실패 = 글·첨부 그대로, v19 A2). onSend가 false = 실패 · s = 글 칸의 지금 글 (Enter: 화면이 아직 못 따라온 글까지)
    if (!canSendOf(s)) return;
    setSending(true); setHi(null); forgetDraft();
    try { if ((await onSend(s.trim(), readyParts)) !== false) setFiles([]); } catch { /* 부르는 쪽이 한 줄로 알림 */ } finally { setSending(false); }
  };
  const said = history.filter((m) => !m.wf); // ↑ 지난 말 = 글 줄만
  const browse = (i) => { setHi(i); setText(i === null ? '' : said[i].text); };
  const pickSlash = () => { pickCmd(cmds[Math.min(slashI, cmds.length - 1)]); return true; };
  // 대화 히스토리 (C4): 열기 = Esc 두 번 · 위 글자. 첫 Esc는 전처럼 칸을 떠나고(창의 다른 Esc도 그대로) 둘째 Esc는 칸 또는 창에서 받음 (escAt = 첫 Esc 시각, 칸 안에서 온 Esc는 창에서 셈 안 함)
  const [hist, setHist] = useState(false), [focused, setFocused] = useState(false);
  const canRewind = !!onRewind && !working && history.length > 0 && mode !== 'plan';
  const escAt = useRef(0);
  const openHist = () => { escAt.current = 0; if (hi !== null) browse(null); setHist(true); };
  useEffect(() => {
    if (!canRewind) return undefined;
    const k = (e) => { if (e.key !== 'Escape' || wrap.current?.contains(e.target)) return; if (escAt.current && Date.now() - escAt.current < 600) openHist(); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  });
  const ghost = !!suggest && !text && !working && mode !== 'plan'; // 다음 말 추천 (C5)
  // 글 칸 키 (LiveMd keys = 맨 먼저, 한글 조합 중에는 안 부름). 이름 목록은 늘 같게 (run이 그때 상태로 정함)
  //   ↑ 지난 말: 빈 칸에서만 시작 (글이 있으면 · / 목록이면 ↑ 그대로) · / 목록: ↑↓ 고르기, Enter·Tab = 넣기 · Tab = 추천 채우기 · Enter(Ctrl+Enter) = 보내기, Shift+Enter = 줄바꿈 · Ctrl+U = 파일
  const keys = [
    { key: 'ArrowUp', run: () => { if (said.length && (hi !== null || !text)) { browse(hi === null ? said.length - 1 : Math.max(0, hi - 1)); return true; } if (!cmds.length) return false; setSlashI((i) => (i - 1 + cmds.length) % cmds.length); return true; } },
    { key: 'ArrowDown', run: () => { if (hi !== null) { browse(hi + 1 < said.length ? hi + 1 : null); return true; } if (!cmds.length) return false; setSlashI((i) => (i + 1) % cmds.length); return true; } },
    { key: 'Escape', stopPropagation: true, run: () => {
      if (hi !== null) { browse(null); return true; }
      if (!canRewind || text) return false;
      if (escAt.current && Date.now() - escAt.current < 600) { openHist(); return true; }
      escAt.current = Date.now(); return false;
    } },
    { key: 'Enter', run: (v) => (cmds.length ? pickSlash() : (send(v.state.doc.toString()), true)) },
    { key: 'Mod-Enter', run: (v) => (send(v.state.doc.toString()), true) },
    { key: 'Tab', run: () => (cmds.length > 0 ? pickSlash() : ghost ? (setText(suggest), true) : false) },
    { key: 'Mod-u', run: () => { fileIn.current?.click(); return true; } },
  ];
  const onPaste = (e) => { // true = 여기서 처리: 파일·사진 = 올리기 · 복사한 조각(workflow 등, partToClip) = 칩 (A1) · 긴 글 = 인용 조각. 빈칸 있는 경로 = 글 칸이 따옴표로 감쌈 (LiveMd) · 그 밖 = 보통 붙여넣기
    const fs = [...(e.clipboardData?.files || [])]; if (fs.length) { upload(fs); return true; }
    const s = e.clipboardData?.getData('text/plain') || '';
    const part = clipToPart(s); if (part) { addPart(part); return true; }
    if (quotePath(s) || s.length < PASTE_ATTACH) return false;
    // 긴 글 = 인용 조각 (칩 미리보기·AI에게 펼치기 = 있는 quote 그대로)
    if (new TextEncoder().encode(s).length > PART_BYTES_MAX) flash?.(t('composer.pasteTooLong', { v: PART_BYTES_MAX / 1024 }));
    else addPart(KINDS.quote({ text: s, source: t('composer.pastedSource') }));
    return true;
  };
  const onDrop = (e) => { const fs = [...(e.dataTransfer?.files || [])]; if (fs.length) { e.preventDefault(); upload(fs); } };
  const voice = () => { ta.current?.focus(); window.acoraDesktop?.voiceType?.(); };
  const toggleMenu = (m) => setMenu(menu === m ? null : m);
  const plan = mode === 'plan';
  useLayoutEffect(() => { // 펼침 목록 자리 (실행 설정 메뉴 빼고 모두 한 곳, 12-01 G2): 붙은 줄 위·아래 보이는 높이를 재서 넓은 쪽으로 · 최대 높이 = 그 높이 (넘치면 목록 안 스크롤)
    for (const el of wrap.current?.querySelectorAll('[data-cmp-menu]') || []) {
      const at = el.offsetParent?.getBoundingClientRect(); if (!at) continue;
      let top = 0, bottom = window.innerHeight; // 보이는 범위 = 창 ∩ 잘라 내는 조상(overflow)
      for (let p = el.offsetParent.parentElement; p; p = p.parentElement) { if (getComputedStyle(p).overflowY !== 'visible') { const b = p.getBoundingClientRect(); top = Math.max(top, b.top); bottom = Math.min(bottom, b.bottom); } }
      const up = at.top - top, down = bottom - at.bottom;
      el.dataset.side = down > up ? 'down' : 'up';
      el.style.setProperty('--cmp-room', `${Math.max(0, Math.floor(Math.max(up, down)) - 14)}px`); // 띄움 6 + 여백 8
    }
  }, [menu, cmds.length]);

  const shutNow = fold && !open;
  // workflow 캔버스 = 입력칸 위에 뜸 (시안 Composer): 넓이 최대 1120 · 높이 = 입력칸 위 남은 자리(최대 640, 편집기 최소 280) · 아래 끝 = 아래 줄 바로 위 (글 줄 자리를 덮음)
  const [cv, setCv] = useState(null); // {left, top, width, h} = 입력칸 상자 기준
  const canvasOn = plan && !!planEditor && !shutNow;
  useLayoutEffect(() => {
    if (!canvasOn) { setCv(null); return undefined; }
    const box = boxRef.current, A = box.closest('[data-pane]') || document.body; // 자리 = 그 탭 칸 전체 (대화 + 옆 창, 시안 Composer P15). 칸 밖(시작 화면 등) = 창
    const fit = () => {
      const a = A.getBoundingClientRect(), f = box.getBoundingClientRect(), w = Math.min(1120, a.width - 48), bottom = barRef.current.offsetTop - 6;
      const h = Math.max(280, Math.min(640, f.top + bottom - a.top - 36));
      setCv({ left: a.left + (a.width - w) / 2 - f.left, top: bottom - h - 12, width: w, h });
    };
    fit();
    const ro = new ResizeObserver(fit); ro.observe(A); ro.observe(box);
    return () => ro.disconnect();
  }, [canvasOn]);
  const floating = canvasOn && !!cv;
  const stop = <Tip label={t('composer.stop')}><button type="button" className="grid size-[34px] place-items-center rounded-full bg-accent text-ink transition-colors snap hover:bg-sel" data-stop aria-label={t('composer.stop')} onClick={onStop}><Square className="size-3 fill-current" /></button></Tip>;
  return (
    <div data-k={`${plan ? 'cmp-plan' : ''}`} className="relative mx-auto w-full max-w-[var(--cmp-w,720px)] outline-none" ref={wrap} data-composer data-browsing={hi !== null || undefined} {...(fold ? { tabIndex: -1, 'data-cmp-open': open ? '1' : '0', onFocus: () => setOpen(true), onBlur: (e) => { if (e.relatedTarget && !inside(e.relatedTarget)) shut(); } } : {})} onDragOver={(e) => e.preventDefault()} onDrop={onDrop}
      onFocusCapture={() => setFocused(true)} onBlurCapture={(e) => { if (!wrap.current?.contains(e.relatedTarget)) setFocused(false); }}>
      {/* 대화 히스토리 (시안): 넘겨 보는 중이거나 입력칸에 초점이 있으면 위에 글자 하나 → 목록 */}
      {canRewind && !hist && (hi !== null || focused) && <button type="button" data-cmp-history className="absolute -top-8 left-5 flex h-7 items-center gap-1.5 rounded-md px-1 text-[12.5px] font-medium text-sub transition-colors snap hover:text-ink animate-in fade-in-0" onMouseDown={(e) => e.preventDefault()} onClick={openHist}><History className="size-3.5" strokeWidth={1.9} />{t('composer.history')}</button>}
      {canRewind && hist && <HistoryList items={history} onGo={(m) => { setHist(false); onGo?.(m); }} onPaste={(m) => { setHist(false); onHistPaste?.(m); ta.current?.focus(); }} onRewind={(m) => { setHist(false); onRewind(m); ta.current?.focus(); }} onClose={(back) => { setHist(false); if (back) ta.current?.focus(); }} />}
      <div ref={boxRef} data-k="aw-composer cmp-box" className={cn('relative flex flex-col rounded-[26px] transition-[box-shadow,padding] snap', floating ? 'bg-transparent' : 'bg-box', shutNow ? 'px-[22px] py-[14px] shadow-soft hover:shadow-[0_0_0_1px_color-mix(in_srgb,var(--a-text)_14%,transparent)]' : cn('px-[18px] pt-4 pb-2.5', !floating && 'shadow-input'))}>
        {floating && <div className="absolute bottom-0 z-10 rounded-[26px] bg-box p-3 shadow-input" style={{ left: cv.left, top: cv.top, width: cv.width }} data-cmp-canvas>{React.cloneElement(planEditor, { height: cv.h })}</div>}
        {plan ? <div className="h-[1lh] text-[16px] leading-[1.55]" aria-hidden="true" /> : <div className="flex flex-col gap-2">
          {files.length > 0 && <div className="pt-0.5" data-cmp-attach><PartList parts={files} srcOf={(p) => (p.path && !p.busy && synced ? draftFileUrl(p.path, ME) : null)} onRemove={(p) => setFiles((l) => l.filter((x) => x.key !== p.key))} /></div>}
          <div className="relative">{/* 다음 말 추천 = 빈 칸 위 흐린 글 + Tab (시안) */}
          {ghost && <span aria-hidden="true" data-cmp-suggest className="pointer-events-none absolute inset-0 flex items-start gap-2 text-[16px] leading-[1.55] text-faint"><span className="truncate">{suggest}</span><kbd className="mt-[3px] shrink-0 rounded-md bg-chip px-1.5 py-px font-sans text-[11px] font-semibold text-sub">Tab</kbd></span>}
          <LiveMd plain value={text} onChange={(v) => { setText(v); setSlashI(0); setHi(null); }} placeholder={ghost ? '' : placeholder} keys={keys} onPaste={onPaste} onView={(v) => { ta.current = v; }} editable={!inputDisabled}
            id={inputId} data-slot="composer-input" className={cn('max-h-[10lh] w-full cursor-text overflow-y-auto text-[16px] leading-[1.55] text-ink transition-[min-height] snap', inputDisabled && 'opacity-60', fold && !shutNow ? 'min-h-[50px]' : 'min-h-[1lh]')} {...inputRest} />
          </div>
        </div>}
        {cmds.length > 0 && (
          <div className={cn(MENU, 'inset-x-0 max-h-[min(300px,var(--cmp-room,300px))] origin-bottom-left data-[side=down]:origin-top-left')} role="listbox" data-cmp-menu="slash">
            {cmds.map((c, i) => <button type="button" key={c.name} role="option" aria-selected={i === slashI} data-k={i === slashI ? 'on' : ''} className={cn(MENU_ITEM, 'gap-3', i === slashI && 'bg-hover')} onMouseDown={(e) => { e.preventDefault(); pickCmd(c); }}><b className="shrink-0 font-semibold">/{c.name}</b><span className="min-w-0 flex-1 truncate text-[12px] text-ink-2">{c.desc}</span></button>)}
          </div>
        )}
        {/* 아래 줄 = 상자 안 (시안 v3). 접힘이면 높이 0 → 초점이 오면 아래로 펼침. 왼쪽 8px 당김 = 첫 아이콘이 글 줄에 맞음 (시안). workflow 캔버스는 위에 떠서 아이콘 자리 같음 */}
        <div className={cn('-ml-2 grid transition-[grid-template-rows,opacity] snap', shutNow ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100')} inert={shutNow || undefined}>
          <div className={cn(!shownMenu && 'min-h-0 overflow-hidden')}>{/* 펼친 목록은 줄 밖으로 나옴 */}
      <div ref={barRef} data-k="cmp-bar" className={cn('relative z-20 mt-1.5 flex flex-wrap items-center gap-0.5', shutNow && 'invisible')}>
        <Tip label={t('composer.addMenu')}><button type="button" className={ICON_TOOL} data-cmp-plus aria-label={t('composer.addMenu')} aria-haspopup="menu" aria-expanded={menu === 'plus'} onClick={() => toggleMenu('plus')}><Plus className="size-[18px]" strokeWidth={1.8} /></button></Tip>
        <Tip label={plan ? t('composer.writeAsText') : t('composer.writeAsWorkflow')}><button type="button" data-k={`${plan ? 'on' : ''}`} className={cn(ICON_TOOL, plan && 'bg-sel text-ink')} data-mode-toggle data-mode={plan ? 'text' : 'plan'} aria-pressed={plan}
          aria-label={plan ? t('composer.writeAsText') : t('composer.writeAsWorkflow')} onClick={() => setMode(plan ? 'text' : 'plan')}>
          {plan ? <Keyboard className="size-[17px]" strokeWidth={1.8} /> : <Workflow className="size-4" strokeWidth={1.8} />}
        </button></Tip>
        {desk && <Tip label={t('composer.voiceInputTip')}><button type="button" className={ICON_TOOL} data-cmp-mic aria-label={t('composer.voiceInput')} onClick={voice}><Mic className="size-4" strokeWidth={1.8} /></button></Tip>}
        <span className="flex-1" />
        {pickable && <RunMenu open={run} setOpen={runOpen} modeOpen={runMode} setModeOpen={setRunMode} tip={plan ? t('composer.runTipPlan') : t('composer.runTip')}
          name={curModel ? modelName({ ...curModel, id: curModel.value }) : 'Mode'} groups={groups} cur={{ engine: eng, model: curModelV, effort: curEffort }} efforts={efforts} err={engineErr(E, eng)}
          onModel={(e, m) => putOpts(e === eng ? { model: m === baseModel ? null : m } : { engine: e, model: m })} onEffort={(e) => putOpts({ effort: e === baseEffort ? null : e })}
          mode={{ cur: curMode, base: baseMode, override, pick: pickMode, foot: agentMode ? t('composer.modeFoot.agent', { v: MODE_NAME[agentMode] }) : appMode !== 'claude' ? t('composer.modeFoot.app', { v: MODE_NAME[appMode] || appMode }) : t('composer.modeFoot.engine', { engineLabel: engineLabel(E.engines, eng) }) }}
          afterClose={(e) => { e.preventDefault(); ta.current?.focus(); }} />}
        {!lite && <Usage E={E} eng={eng} />}
        <span className="ml-1 flex size-[34px] shrink-0">{/* 보내기 자리: workflow 상자는 제 보내기가 있어 비지만 자리는 남김 (아이콘 x 그대로) */}
          {working && (!canSend || plan) ? stop : !plan && <Tip label={t('composer.inputTip')}><button type="button" data-k="aw-send" className="grid size-[34px] place-items-center rounded-full bg-primary text-primary-foreground transition-[background-color,scale] snap active:scale-95 disabled:bg-off disabled:text-box" aria-label={t('common.send')} disabled={!canSend || inputDisabled} onClick={() => send()} {...sendProps}><ArrowUp className="size-[18px]" strokeWidth={2.3} /></button></Tip>}
        </span>

        {shownMenu === 'plus' && (
          <div className={cn(MENU, 'left-0 origin-bottom-left data-[side=down]:origin-top-left', !lite && 'w-[280px]')} role="menu" data-cmp-menu="plus" ref={menuBox} data-leaving={menuLeaving || undefined}>
            <button type="button" role="menuitem" className={MENU_ITEM} data-cmp-file onClick={() => { setMenu(null); fileIn.current?.click(); }}><Paperclip /><span>{t('composer.menu.uploadFile')}</span><kbd>{kbd('Ctrl+U')}</kbd></button>
            {!lite && <button type="button" role="menuitem" className={MENU_ITEM} data-cmp-cmd disabled={plan} onClick={() => { setMenu(null); setText('/'); setTimeout(() => ta.current?.focus(), 0); }}><Slash /><span>{t('composer.menu.commandsSkills')}</span><kbd>/</kbd></button>}
            {!lite && <CapMenu eng={eng} canSkill={!plan && canUpload} onSkill={(name) => { if (!files.some((f) => f.type === 'skill' && f.name === name)) addPart({ type: 'skill', name }); ta.current?.focus(); }} onMode={pickable ? () => { setMenu(null); setRun(true); setRunMode(true); } : null} onClose={() => setMenu(null)} />}
          </div>
        )}
        <input ref={fileIn} type="file" multiple hidden onChange={(e) => { upload(e.target.files || []); e.target.value = ''; }} />
      </div>
          </div>
        </div>
      </div>
    </div>
  );
}
