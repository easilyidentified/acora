import React, { useCallback, useEffect, useState } from 'react';
import { api, q, when, onSse } from '../slots/awUtil.js';
import { IconClock, IconPlay } from '../slots/icons.jsx';
import { StatusMark, tipOf } from '../status.jsx';
import { whenText } from '../../shared/plan.mjs';
import { useItemMenu, autoItem } from '../slots/ItemMenu.jsx';
import '../slots/agentPage.css';
import './automations.css';
import { t } from '../../shared/i18n/index.mjs';

/**
 * Automation 화면 (12-01 C, docs/specs/sidebar-automation-build-v1.md 6번). 페이지 'automations' (Workflows·Plugins와 같은 page 탭)
 * - 목록 = GET /api/automations (내 것 전부). agent 이름별 묶음 + '소속 없음'(agentId 없음)
 * - 줄: 시계 · 이름 · 언제 + 다음 실행 · 상태(마지막 실행 · 실행 중 · 꺼짐) · 지금 실행 · 켜기 스위치 (agent 페이지 Automation 줄과 같은 API)
 * - 줄 누르면 그 Automation 화면 (AutomationTab, kind 'auto'). SSE AUTOMATIONS_UPDATED로 다시 읽음
 * - 줄 우클릭 = 항목 메뉴 (새 창에서 열기 · 삭제, ItemMenu.jsx 12-01 G3)
 * 선택자: [data-autos-page] [data-autos-group=agentId|none] [data-autos-row=id] [data-autos-st=off|running|last] [data-auto-when] [data-auto-run] [data-auto-sw] [data-autos-empty]
 */
export default function AutomationsPage({ ME, flash, stOf = () => ({ s: '' }), nameOf = () => 'agent', onOpenAuto }) {
  const [list, setList] = useState(null); // null = 아직 못 읽음
  const menuOf = useItemMenu();
  const load = useCallback(() => api('GET', `/api/automations?${q(ME)}`).then((x) => setList(x.automations || [])).catch(() => setList([])), [ME]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => onSse((m) => { if (m.type === 'AUTOMATIONS_UPDATED' || (m.type === 'DOMAIN_MUTATED' && m.mutation === 'AUTOMATIONS_UPDATED')) load(); }), [load]);
  const toggle = (a) => api('PUT', `/api/automations/${encodeURIComponent(a.id)}`, { as: ME, enabled: !a.enabled }).then(load)
    .catch((e) => flash(t('automationsPage.changeFail', { message: e.message })));
  const run = (a) => api('POST', `/api/automations/${encodeURIComponent(a.id)}/run`, { as: ME }).then(() => { flash(t('automationsPage.ran')); load(); })
    .catch((e) => flash(t('automationsPage.runFail', { message: e.message })));

  // agent별 묶음 (이름 순) · 소속 없음은 맨 끝
  const groups = [];
  for (const a of list || []) {
    const k = a.agentId || '';
    let g = groups.find((x) => x.k === k);
    if (!g) groups.push((g = { k, name: k ? nameOf(k) : t('automationsPage.noGroup'), items: [] }));
    g.items.push(a);
  }
  groups.sort((x, y) => (!x.k - !y.k) || x.name.localeCompare(y.name));

  return (
    <div className="aup" data-autos-page>
      <div className="aup-in">
        <div className="aup-head"><h1>Automation</h1></div>
        {groups.map((g) => (
          <section key={g.k || '-'} className="aup-grp" data-autos-group={g.k || 'none'}>
            <div className="aup-sub">{g.name}<span className="aup-count">{g.items.length}</span></div>
            {g.items.map((a) => <Row key={a.id} a={a} st={stOf(a.convId, a)} onOpen={() => onOpenAuto(a)} onToggle={() => toggle(a)} onRun={() => run(a)} menu={menuOf(autoItem(a, ME, onOpenAuto))} />)}
          </section>
        ))}
        {list && !list.length && <div className="aw-muted" data-autos-empty>{t('automationsPage.empty')}</div>}
      </div>
    </div>
  );
}

// 한 줄. 점 = 상태판과 같은 autoState (agent 페이지 줄과 같음) · 상태 글 = 꺼짐 · 실행 중 · 마지막 실행 시각
function Row({ a, st, onOpen, onToggle, onRun, menu }) {
  const stop = (e) => e.stopPropagation();
  const k = !a.enabled ? 'off' : st?.s === 'working' ? 'running' : a.runs?.[0]?.at ? 'last' : '';
  const text = { off: t('common.off'), running: t('automationsPage.row.running'), last: a.runs?.[0]?.at && t('automationsPage.row.last', { when: when(a.runs[0].at) }) }[k];
  return (
    <div className={`aup-row ${a.enabled ? '' : 'off'}`} data-autos-row={a.id} role="button" tabIndex={0} {...menu}
      onClick={onOpen} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onOpen(); }}>
      <span className="aup-ic"><IconClock size={15} /></span>
      <span className="aup-main">
        <span className="aup-name">{a.title}</span>
        <span className="aup-meta" data-auto-when>{whenText(a.when)}{a.nextAt && <span title={t('automationsPage.row.nextRunTip')}>{t('automationsPage.row.nextPrefix', { when: when(a.nextAt) })}</span>}</span>
      </span>
      <StatusMark st={st} tip={st?.s ? tipOf(st) : undefined} />
      {k && <span className={`aup-st ${k}`} data-autos-st={k}>{text}</span>}
      <button className="ib ag-act" title={t('common.runNow')} aria-label={t('common.runNow')} data-auto-run onClick={(e) => { stop(e); onRun(); }}><IconPlay size={13} /></button>
      <button className={`ag-sw ${a.enabled ? 'on' : ''}`} role="switch" aria-checked={!!a.enabled} title={a.enabled ? t('common.on') : t('common.off')} data-auto-sw
        onClick={(e) => { stop(e); onToggle(); }} />
    </div>
  );
}
