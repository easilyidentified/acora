import React, { useCallback, useEffect, useState } from 'react';
import { api } from './awUtil.js';
import { ExternalLink, Plug, Search, ShieldCheck, Sparkles, TriangleAlert } from 'lucide-react';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import { Tip } from '@/components/Tip';
import { openOut, toggleCap } from '../apps/pluginParts.jsx';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 입력칸 + 메뉴의 능력 칸 (v19 U2, Claude 앱 [+] > Plugins와 같게): 검색 · Connectors(켜기·끄기, 엔진 켜기 칸 포함, 로그인 필요 = 경고) · skill 목록(누르면 입력칸 칩) · 계정에서 추가 · 플러그인 관리 · Tool access
 * - 원본 = Plugins 화면과 같은 '사용 중' 목록 (GET /api/plugins/inuse, server/pluginlist.mjs): 줄·켜짐·스위치 적는 곳(toggle)이 그대로 → 스위치 길도 같음 (pluginParts toggleCap = set-enabled)
 *   이 대화 엔진의 줄만. 메뉴를 열 때마다 읽음 (사본 없음)
 * - 켜고 끈 뒤 = 서버가 능력 묶음 지문으로 쉬는 세션을 다시 띄움 (다음 말부터, workspace capKey)
 * - Tool access = Acora Mode 메뉴로 (onMode) · Design system = claude.ai 기능이라 없음
 * 선택자: [data-cap-search] [data-cap-row=<key>] (data-on) [data-cap-toggle=<key>] [data-cap-warn=<key>] [data-cap-skill=<이름>] [data-cap-account] [data-cap-manage] [data-cap-tools] [data-cap-err]
 */
// 입력칸 펼침 목록 모양 (Composer의 + · Mode · 사용량 · / 목록도 같이 씀)
export const MENU_ITEM = 'flex min-h-9 w-full shrink-0 items-center gap-2.5 rounded-lg px-2.5 text-left text-[13.5px] text-ink hover:bg-hover disabled:opacity-40 disabled:hover:bg-transparent [&>svg]:size-[15px] [&>svg]:shrink-0 [&>svg]:text-sub [&>kbd]:ml-auto [&>kbd]:font-[inherit] [&>kbd]:text-[11px] [&>kbd]:text-faint';
export const MENU_HEAD = 'shrink-0 px-2.5 pt-1.5 pb-1 text-[12px] text-faint';
const hit = (q, ...xs) => !q || xs.some((x) => String(x || '').toLowerCase().includes(q));
export default function CapMenu({ eng, canSkill, onSkill, onMode, onClose }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState('');
  const load = useCallback(() => api('GET', '/api/plugins/inuse').then((d) => { setData(d); setErr(''); }, (e) => setErr(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const flip = async (x, on) => {
    setBusy(x.key); setErr('');
    try { await toggleCap(x, on); await load(); } catch (e) { setErr(e.message); }
    setBusy('');
  };
  const qs = q.trim().toLowerCase(), mine = (x) => x.engines.includes(eng);
  const engine = data?.engines.find((e) => e.id === eng);
  const conns = (data?.items || []).filter((x) => x.kind === 'connector' && mine(x) && hit(qs, x.name, x.description));
  const skills = (data?.items || []).filter((x) => x.kind === 'skill' && x.on && mine(x) && hit(qs, x.name, x.description));
  return <>
    <label className="mb-1 flex h-8 shrink-0 items-center gap-2 rounded-lg bg-tint px-2.5 text-faint"><Search className="size-3.5 shrink-0" />
      <input className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-faint" data-slot="input" data-cap-search placeholder={t('capMenu.search')} aria-label={t('capMenu.search')} value={q} onChange={(e) => setQ(e.target.value)} /></label>
    {(err || engine?.error) && <div className="mx-2.5 mt-0.5 mb-1 shrink-0 text-[12px] text-err" data-cap-err>{err || engine.error}</div>}
    {!data && !err && <div className={MENU_HEAD}>{t('common.loading')}</div>}
    {data && <>
      <div className={MENU_HEAD}>{t('capMenu.connectors')}</div>
      {conns.map((x) => (
        <div key={x.key} data-k={`${x.on ? '' : 'off'}`} className={cn('flex min-h-[34px] shrink-0 items-center gap-2.5 px-2.5 text-[13.5px]', x.on ? 'text-ink' : 'text-faint')} data-cap-row={x.key} data-on={String(x.on)}>
          <Plug className="size-[15px] shrink-0 text-sub" /><Tip label={x.description || x.name}><span className="min-w-0 flex-1 truncate">{x.name}</span></Tip>
          {x.on && x.status === 'auth' && <Tip label={t('pluginParts.status.loginRequired')}><button type="button" className="grid size-[22px] shrink-0 place-items-center rounded-md text-warn hover:bg-hover" data-cap-warn={x.key} aria-label={t('pluginParts.status.loginRequired')} onClick={() => x.manage && openOut(x.manage.url)}><TriangleAlert className="size-3.5" /></button></Tip>}
          {x.toggle ? <Switch checked={!!x.on} disabled={!!busy} aria-label={x.name} data-cap-toggle={x.key} onCheckedChange={(v) => flip(x, v)} /> : <span className="w-8 shrink-0" />}
        </div>))}
      {engine?.account && <Tip label={t('capMenu.addAccountTip', { label: engine.account.label })}><button type="button" role="menuitem" className={MENU_ITEM} data-cap-account onClick={() => { onClose(); openOut(engine.account.url); }}><ExternalLink /><span>{t('capMenu.addAccount')}</span></button></Tip>}
      {skills.length > 0 && <div className={MENU_HEAD}>{t('term.skills')}</div>}
      {skills.map((x) => <Tip key={x.key} label={x.description || x.name}><button type="button" role="menuitem" className={MENU_ITEM} data-cap-skill={x.name} disabled={!canSkill} onClick={() => { onClose(); onSkill(x.name); }}><Sparkles /><span className="min-w-0 flex-1 truncate">{x.name}</span></button></Tip>)}
      <div className="mx-1 my-1 h-px shrink-0 bg-line" />
      <button type="button" role="menuitem" className={MENU_ITEM} data-cap-manage onClick={() => { onClose(); window.dispatchEvent(new CustomEvent('acora:open-page', { detail: { page: 'plugins' } })); }}><Plug /><span>{t('capMenu.managePlugins')}</span></button>
      {onMode && <Tip label={t('capMenu.toolAccessTip')}><button type="button" role="menuitem" className={MENU_ITEM} data-cap-tools onClick={onMode}><ShieldCheck /><span>{t('capMenu.toolAccess')}</span></button></Tip>}
    </>}
  </>;
}
