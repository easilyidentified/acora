import React, { useCallback, useEffect, useState } from 'react';
import { Play, Plus } from 'lucide-react';
import { cn } from 'cn';
import { api, q, when, onSse } from '../slots/awUtil.js';
import { StatusMark, tipOf } from '../status.jsx';
import { whenText } from '../../shared/plan.mjs';
import { useItemMenu, autoItem, ItemMore, MORE_HOVER } from '../slots/ItemMenu.jsx';
import RunStrip from '../slots/RunStrip.jsx';
import ViewToggle from '../slots/ViewToggle.jsx';
import WorkflowMini from '../slots/WorkflowMini.jsx';
import AgentAv from '../slots/AgentAv.jsx';
import { useArtView } from '../slots/ChatSidePanel.jsx';
import { Tip } from '@/components/Tip';
import { Switch } from '@/components/ui/switch';
import { ROW, ICB, RING, CHIP, PAGE, PAGE_IN, H1, H2 } from '../slots/pageStyle.js';
import { t } from '../../shared/i18n/index.mjs';

/**
 * Automation 화면 (12-01 C · 12-14 S4 시안 v3 Automations, Library와 같은 틀). 페이지 'automations' (Workflows·Plugins와 같은 page 탭)
 * - 목록 = GET /api/automations (내 것 전부). 머리 = 제목 · 리스트/갤러리(ViewToggle, 이 PC 기억) · [+]
 * - agent 거르기 칩(얼굴 + 이름 + 개수, 묶음 둘 이상일 때) + agent 이름별 묶음(머리 = 얼굴 + 이름) + '소속 없음'(agentId 없음, 맨 끝)
 * - '확인 필요' 칸 = 켜져 있고 상태(autoState)가 기다림·실패인 것을 맨 위로 옮김 (agent 묶음에서는 빠짐, 없으면 칸도 없음)
 * - 줄: 이름 · workflow 아이콘 띠(RunStrip) · 언제(다음 실행 = 툴팁) · 상태 점(꺼지면 없음) · ▷ 지금 실행 · 켜기 스위치 · ⋯ (우클릭 = 같은 메뉴: 새 창 · 이름 바꾸기 · 삭제)
 * - 카드(갤러리): 표지 4:3 = workflow 그림 축소(WorkflowMini) · 제목 + 상태 점 / 언제 · ▷ · 스위치 · ⋯. 꺼진 카드 표지 흐림
 *   shortcut: 캔버스에서 '고정'한 아티팩트·메모 표지는 저장 칸(plan.pin)이 없어 미룸 (계획 §5), 고정 기능 생기면 Cover에 더함
 * - 줄·카드 누르면 그 Automation 화면 (AutomationTab, kind 'auto'). SSE AUTOMATIONS_UPDATED로 다시 읽음 · 보기·거르기 바꾸면 rise
 * - [+] (v19 U9, 머리 + 빈 화면) = Automation 화면을 저장 안 된 초안으로 엶 (AutomationTab id 'new')
 * 선택자: [data-autos-page] [data-view-mode] [data-autos-filter=all|agentId|none] [data-autos-todo] [data-autos-group=agentId|none] [data-autos-row=id] [data-autos-card=id] [data-auto-when] [data-auto-run] [data-auto-sw] [data-run-strip] [data-autos-empty] [data-autos-new] [data-autos-new-empty]
 */
const VIEW_KEY = 'acora.automationsPage.view';
const stop = (e) => e.stopPropagation();
const press = (open) => ({ role: 'button', tabIndex: 0, onClick: open, onKeyDown: (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) open(); } });
const FACE = 'rounded-full';

export default function AutomationsPage({ ME, flash, stOf = () => ({ s: '' }), nameOf = () => t('term.agent'), agentOf = () => null, onOpenAuto, onNew }) {
  const [list, setList] = useState(null); // null = 아직 못 읽음
  const [only, setOnly] = useState('all'); // 'all' | agent id | '' (소속 없음)
  const [view, setView] = useArtView(VIEW_KEY);
  const menuOf = useItemMenu();
  const load = useCallback(() => api('GET', `/api/automations?${q(ME)}`).then((x) => setList(x.automations || [])).catch(() => setList([])), [ME]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => onSse((m) => { if (m.type === 'AUTOMATIONS_UPDATED' || (m.type === 'DOMAIN_MUTATED' && m.mutation === 'AUTOMATIONS_UPDATED')) load(); }), [load]);
  const toggle = (a) => api('PUT', `/api/automations/${encodeURIComponent(a.id)}`, { as: ME, enabled: !a.enabled }).then(load)
    .catch((e) => flash(t('automationsPage.changeFail', { message: e.message })));
  const run = (a) => api('POST', `/api/automations/${encodeURIComponent(a.id)}/run`, { as: ME }).then(() => { flash(t('automationsPage.ran')); load(); })
    .catch((e) => flash(t('automationsPage.runFail', { message: e.message })));

  const all = list || [];
  const stIn = (a) => stOf(a.convId, a);
  const check = (a) => a.enabled && ['needs', 'failed'].includes(stIn(a)?.s); // 확인 필요
  const keyOf = (a) => a.agentId || '';
  const nameFor = (k) => (k ? nameOf(k) : t('automationsPage.noGroup'));
  const face = (k, cls) => { const g = k && agentOf(k); return g ? <AgentAv a={g} className={cn(FACE, cls)} /> : null; }; // 얼굴 = 회색 첫 글자 (사진 있으면 사진, 주인 12-14)
  // agent 칩 = 전부(확인 필요 포함) 기준 · 묶음 = 확인 필요를 뺀 나머지. 둘 다 이름 순, 소속 없음은 맨 끝
  const order = (x, y) => (!x.k - !y.k) || x.name.localeCompare(y.name);
  const agents = [...new Set(all.map(keyOf))].map((k) => ({ k, name: nameFor(k), n: all.filter((a) => keyOf(a) === k).length })).sort(order);
  const pick = agents.some((g) => g.k === only) ? only : 'all';
  const mine = (a) => pick === 'all' || keyOf(a) === pick;
  const groups = [];
  for (const a of all.filter((x) => !check(x) && mine(x))) {
    const k = keyOf(a);
    let g = groups.find((x) => x.k === k);
    if (!g) groups.push((g = { k, name: nameFor(k), items: [] }));
    g.items.push(a);
  }
  groups.sort(order);
  const todo = all.filter((a) => check(a) && mine(a));
  const item = (a) => {
    const it = autoItem(a, ME, onOpenAuto);
    const p = { key: a.id, a, st: a.enabled ? stIn(a) : null, item: it, menu: menuOf(it), onOpen: () => onOpenAuto(a), onToggle: () => toggle(a), onRun: () => run(a) };
    return view === 'gallery' ? <Card {...p} /> : <Row {...p} />;
  };
  const body = (as) => <div className={view === 'gallery' ? 'grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-x-2 gap-y-3' : 'flex flex-col gap-0.5'}>{as.map(item)}</div>;
  const chip = (k, name, n) => (
    <button key={k || '-'} type="button" className={CHIP} aria-pressed={pick === k} data-autos-filter={k === 'all' ? 'all' : k || 'none'} onClick={() => setOnly(k)}>
      {face(k)}<span className="max-w-[200px] truncate">{name}</span><span className="text-faint tabular-nums">{n}</span>
    </button>
  );
  const newBtn = 'flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-[14px] font-semibold text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring';

  return (
    <div className={PAGE} data-autos-page>
      <div className={cn(PAGE_IN, 'max-w-[980px]')}>
        <div className="flex items-center gap-2">
          <h1 className={H1}>{t('term.automation')}</h1>
          <ViewToggle view={view} setView={setView} />
          <Tip label={t('automationsPage.new')}><button type="button" data-k="ib" className={cn(ICB, 'size-8')} data-autos-new aria-label={t('automationsPage.new')} onClick={onNew}><Plus className="size-[18px]" strokeWidth={1.9} /></button></Tip>
        </div>
        {agents.length > 1 && (
          <div className="mt-4 -ml-1 flex flex-wrap gap-1" role="group" aria-label={t('artifactsPage.filter')}>
            {chip('all', t('artifactsPage.all'), all.length)}
            {agents.map((g) => chip(g.k, g.name, g.n))}
          </div>
        )}
        <div key={`${pick}:${view}`} className="rise mt-5 flex flex-col">
          {todo.length > 0 && (
            <section aria-label={t('automationsPage.todo')} className="mb-5 flex flex-col gap-1 rounded-2xl border border-line p-2 pt-3" data-autos-todo>
              <h2 className={H2}>{t('automationsPage.todo')}<span className="font-normal text-faint tabular-nums">{todo.length}</span></h2>
              {body(todo)}
            </section>
          )}
          {groups.map((g) => (
            <section key={g.k || '-'} aria-label={g.name} className="flex flex-col gap-1 border-t border-line py-5 first:border-0 first:pt-0" data-autos-group={g.k || 'none'}>
              {pick === 'all' && <h2 data-k="aup-sub" className={H2}>{face(g.k, 'size-5')}{g.name}</h2>}
              {body(g.items)}
            </section>
          ))}
          {list && !list.length && (
            <div className="flex flex-col items-center gap-3 py-16" data-autos-empty>
              <button type="button" data-k="aw-btn pri" className={newBtn} data-autos-new-empty onClick={onNew}><Plus className="size-4" strokeWidth={2} />{t('automationTab.newTitle')}</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// 언제 = 글만 (다음 실행 시각은 툴팁)
function When({ a, className }) {
  const el = <span className={cn('truncate text-[12.5px] text-faint tabular-nums', className)} data-auto-when>{whenText(a.when)}</span>;
  return a.nextAt ? <Tip label={`${t('automationsPage.row.nextRunTip')} ${when(a.nextAt)}`}>{el}</Tip> : el;
}
const Mark = ({ st }) => <StatusMark st={st || { s: '' }} tip={st?.s ? tipOf(st) : undefined} />;
function Controls({ a, onRun, onToggle }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5" onClick={stop} onKeyDown={stop}>
      <Tip label={t('common.runNow')}><button type="button" data-k="ib" className={cn(ICB, 'size-8')} aria-label={t('common.runNow')} data-auto-run onClick={onRun}><Play className="size-4" strokeWidth={1.9} /></button></Tip>
      <Switch checked={!!a.enabled} onCheckedChange={onToggle} data-auto-sw aria-label={a.enabled ? t('common.on') : t('common.off')} />
    </span>
  );
}
// 한 줄 (시안 Automations Row). 점 = 상태판과 같은 autoState, 꺼진 줄 = 이름 흐림 · 띠 반투명 · 점 없음
function Row({ a, st, item, menu, onOpen, ...c }) {
  return (
    <div data-k={a.enabled ? '' : 'off'} className={cn(ROW, 'group h-12 pr-1.5')} data-autos-row={a.id} {...menu} {...press(onOpen)}>
      <span data-k="aup-name" className={cn('min-w-0 flex-1 truncate', !a.enabled && 'text-sub')}>{a.title}</span>
      <RunStrip plan={a.plan} className={cn('shrink-0', !a.enabled && 'opacity-50')} />
      <When a={a} className="w-[104px] shrink-0 text-right" />
      <span className="grid w-4 shrink-0 place-items-center"><Mark st={st} /></span>
      <Controls a={a} {...c} />
      <span className="contents" onClick={stop}><ItemMore item={item} className={MORE_HOVER} /></span>
    </div>
  );
}
// 카드 (시안 Automations Card): 표지 = workflow 그림 축소
function Card({ a, st, item, menu, onOpen, ...c }) {
  return (
    <div className={cn('group flex min-w-0 cursor-pointer flex-col gap-2 rounded-2xl p-1.5 transition-colors snap hover:bg-hover', RING)} data-autos-row={a.id} data-autos-card={a.id} {...menu} {...press(onOpen)}>
      <div className={cn('relative aspect-[4/3] overflow-hidden rounded-xl bg-tint', !a.enabled && 'opacity-60')}><div className="absolute inset-4 grid"><WorkflowMini plan={a.plan} className="size-full" /></div></div>
      <div className="flex min-h-10 items-center gap-1 pl-1.5">
        <span className="flex min-w-0 flex-1 flex-col">
          <b data-k="aup-name" className={cn('flex items-center gap-1.5 truncate text-[14px] font-medium', a.enabled ? 'text-ink' : 'text-sub')}><span className="truncate">{a.title}</span><Mark st={st} /></b>
          <When a={a} />
        </span>
        <Controls a={a} {...c} />
        <span className="contents" onClick={stop}><ItemMore item={item} className={MORE_HOVER} /></span>
      </div>
    </div>
  );
}
