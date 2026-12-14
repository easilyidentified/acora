import React, { useCallback, useEffect, useState } from 'react';
import { cn } from 'cn';
import { api, q, when, onSse, hostOf } from '../slots/awUtil.js';
import { useItemMenu, artItem, ItemMore, MORE_HOVER } from '../slots/ItemMenu.jsx';
import { Thumb, useArtView } from '../slots/ChatSidePanel.jsx';
import ViewToggle from '../slots/ViewToggle.jsx';
import AgentAv from '../slots/AgentAv.jsx';
import { ROW, META, CHIP, RING, PAGE, PAGE_IN, H1, H2 } from '../slots/pageStyle.js';
import { t } from '../../shared/i18n/index.mjs';

/**
 * Library 화면 (v19 B2 · 12-14 T9 · S4 C8 시안 v3 Library). 페이지 'artifacts' (Community·Automation·Plugins와 같은 page 탭) = AutomationsPage 틀
 * - 목록 = GET /api/dashboards (내가 볼 수 있는 아티팩트 전부: 모든 agent + agent 없는 것, 줄마다 role = owner|member). agent 이름별 묶음 + '소속 없음'(projectId 없음, 맨 끝)
 * - 위 칩 = agent로 거르기 (얼굴 + 이름 + 개수, 묶음이 둘 이상일 때만) · 머리 오른쪽 = 리스트 / 갤러리 (ViewToggle, 자동화 목록과 같은 알약)
 * - 전체 보기: 묶음마다 최대 높이 + 그 안에서 스크롤 (리스트 254 · 갤러리 372, 시안). agent 하나를 고르면 높이 제한 없음. 묶음 머리 = 얼굴 + 이름 (개수 없음)
 * - 줄 = 제목 · (주소면 호스트) · 고친 때 · ⋯ / 카드 = 표지(본문을 1/3로 줄여 그대로) · 제목 / 호스트 · 고친 때 · ⋯. 누르면 그 아티팩트 화면 (DashboardTab, kind 'dash')
 * - 항목 메뉴 = 우클릭 + ⋯ (ItemMenu.jsx artItem). 이름 바꾸기 = 그 줄·카드 제자리 입력 (Enter·바깥 누름 = 저장 · Esc = 그대로)
 * - 다시 읽기: 저장·지우기·이름 바꾸기 (DOMAIN_MUTATED DASHBOARDS_UPDATED) · 폴더를 밖에서 바꿈 (ARTIFACTS_UPDATED, server/artwatch.mjs). 보기·거르기 바꾸면 rise
 * 선택자: [data-arts-page] [data-view-mode] [data-arts-filter=all|agentId|none] [data-arts-group=agentId|none] [data-arts-row=id] [data-arts-card] [data-arts-kind=html|url] [data-arts-rename] [data-arts-empty]
 */
const VIEW_KEY = 'acora.artifactsPage.view';
const press = (open) => ({ role: 'button', tabIndex: 0, onClick: open, onKeyDown: (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) open(); } });
const stop = (e) => e.stopPropagation();

// 제자리 이름 칸 (시안 Library Rename)
function Rename({ b, onDone, className }) {
  const end = (v) => onDone(v?.trim() && v.trim() !== b.title ? v.trim() : null);
  return (
    <input autoFocus defaultValue={b.title} aria-label={t('common.rename')} data-arts-rename onFocus={(e) => e.target.select()} onClick={stop}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.nativeEvent.isComposing) end(e.target.value); if (e.key === 'Escape') end(null); }}
      onBlur={(e) => end(e.target.value)}
      className={cn('h-8 min-w-0 flex-1 rounded-lg bg-box px-2 text-[14px] text-ink shadow-[0_0_0_1.5px_var(--a-text)] outline-none', className)} />
  );
}

export default function ArtifactsPage({ ME, flash, nameOf = () => t('term.agent'), agentOf = () => null, onOpenDash }) {
  const [list, setList] = useState(null); // null = 아직 못 읽음
  const [only, setOnly] = useState('all'); // 'all' | agent id | '' (소속 없음)
  const [edit, setEdit] = useState(null); // 이름 바꾸는 중인 id
  const [view, setView] = useArtView(VIEW_KEY);
  const menuOf = useItemMenu();
  const load = useCallback(() => api('GET', `/api/dashboards?${q(ME)}`).then((x) => setList(x.dashboards || [])).catch(() => setList([])), [ME]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => onSse((m) => { if (m.type === 'ARTIFACTS_UPDATED' || (m.type === 'DOMAIN_MUTATED' && m.mutation === 'DASHBOARDS_UPDATED')) load(); }), [load]);

  // agent별 묶음 (이름 순) · 소속 없음은 맨 끝 (AutomationsPage와 같은 차례)
  const groups = [];
  for (const b of list || []) {
    const k = b.projectId || '';
    let g = groups.find((x) => x.k === k);
    if (!g) groups.push((g = { k, name: k ? nameOf(k) : t('artifactsPage.noGroup'), items: [] }));
    g.items.push(b);
  }
  groups.sort((x, y) => (!x.k - !y.k) || x.name.localeCompare(y.name));
  const pick = groups.some((g) => g.k === only) ? only : 'all'; // 고른 묶음이 없어지면 전체
  const shown = pick === 'all' ? groups : groups.filter((g) => g.k === pick);
  const cap = pick === 'all';
  const face = (k, cls) => { const g = k && agentOf(k); return g ? <AgentAv a={g} className={cn('rounded-full', cls)} /> : null; };
  const chip = (k, name, n) => (
    <button key={k || '-'} type="button" className={CHIP} aria-pressed={pick === k} data-arts-filter={k === 'all' ? 'all' : k || 'none'} onClick={() => setOnly(k)}>
      {face(k)}<span className="max-w-[200px] truncate">{name}</span><span className="text-faint tabular-nums">{n}</span>
    </button>
  );
  const rename = (b, v) => {
    setEdit(null);
    if (v) api('PATCH', `/api/dashboards/${encodeURIComponent(b.id)}?${q(ME)}`, { as: ME, title: v }).then(() => { flash?.(t('itemMenu.renamed')); load(); })
      .catch((e) => flash?.(t('itemMenu.renameFail', { v: e.reason || e.message })));
  };
  const item = (b) => {
    const it = { ...artItem(b, ME, onOpenDash, b.role === 'owner'), renameHere: () => setEdit(b.id) }, url = b.kind === 'url', editing = edit === b.id;
    const p = { key: b.id, 'data-arts-row': b.id, 'data-arts-kind': url ? 'url' : 'html', ...menuOf(it), ...press(() => !editing && onOpenDash(b)) };
    const name = editing ? <Rename b={b} onDone={(v) => rename(b, v)} className={view === 'list' ? '-ml-2' : undefined} /> : null;
    const more = <span className="contents" onClick={stop}><ItemMore item={it} className={MORE_HOVER} /></span>;
    if (view === 'gallery') {
      return (
        <div {...p} data-arts-card className={cn('group flex min-w-0 cursor-pointer flex-col gap-2 rounded-2xl p-1.5 transition-colors snap hover:bg-hover', RING)}>
          <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-tint">
            <div className="absolute inset-x-3 top-3 bottom-0 overflow-hidden rounded-t-lg bg-box shadow-soft">
              <Thumb item={{ key: b.id, title: b.title, kind: b.kind, dash: b }} ME={ME} third className="absolute inset-0 h-auto" />
            </div>
          </div>
          <div className="flex min-h-10 items-center gap-1 pl-1.5">
            {name || (
              <span className="flex min-w-0 flex-1 flex-col">
                <b data-k="aup-name" className="truncate text-[14px] font-medium text-ink">{b.title}</b>
                <span className="truncate text-[12.5px] text-faint">{[url && hostOf(b.url), when(b.updatedAt)].filter(Boolean).join(' · ')}</span>
              </span>
            )}
            {more}
          </div>
        </div>
      );
    }
    return (
      <div {...p} className={cn(ROW, 'group h-11 pr-1.5')}>
        {name || <span data-k="aup-name" className="min-w-0 flex-1 truncate">{b.title}</span>}
        {url && hostOf(b.url) && <span className={META}>{hostOf(b.url)}</span>}
        <span className={cn(META, 'w-16 text-right')}>{when(b.updatedAt)}</span>
        {more}
      </div>
    );
  };

  return (
    <div className={PAGE} data-arts-page>
      <div className={cn(PAGE_IN, 'max-w-[940px]')}>
        <div className="flex items-center gap-3"><h1 className={H1}>{t('term.library')}</h1><ViewToggle view={view} setView={setView} /></div>
        {groups.length > 1 && (
          <div className="mt-4 -ml-1 flex flex-wrap gap-1" role="group" aria-label={t('artifactsPage.filter')}>
            {chip('all', t('artifactsPage.all'), list.length)}
            {groups.map((g) => chip(g.k, g.name, g.items.length))}
          </div>
        )}
        <div key={`${pick}:${view}`} className="rise mt-5 flex flex-col">
          {shown.map((g) => (
            <section key={g.k || '-'} aria-label={g.name} className="flex flex-col gap-1 border-t border-line py-5 first:border-0 first:pt-0" data-arts-group={g.k || 'none'}>
              {cap && <h2 data-k="aup-sub" className={H2}>{face(g.k, 'size-5')}{g.name}</h2>}
              <div className={cn('-mx-1 px-1', cap && 'overflow-y-auto [scrollbar-gutter:stable]', cap && (view === 'list' ? 'max-h-[254px]' : 'max-h-[372px]'),
                view === 'list' ? 'flex flex-col gap-0.5' : 'grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-x-2 gap-y-3')}>
                {g.items.map(item)}
              </div>
            </section>
          ))}
          {list && !list.length && <p className="m-0 py-16 text-center text-[14px] text-faint" data-arts-empty>{t('artifactsPage.empty')}</p>}
        </div>
      </div>
    </div>
  );
}
