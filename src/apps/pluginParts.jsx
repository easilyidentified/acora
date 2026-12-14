import React from 'react';
import { ExternalLink, Lock } from 'lucide-react';
import { cn } from 'cn';
import { api } from '../slots/awUtil.js';
import { Tip } from '@/components/Tip';
import { Switch as UiSwitch } from '@/components/ui/switch';
import { RING } from '../slots/pageStyle.js';
import { t } from '../../shared/i18n/index.mjs';

// 플러그인 화면 공용 조각 (목록 PluginsPage.jsx · 자세히 보기 PluginDetail.jsx가 같이 씀) · 12-14 T9 시안 v3 모양 (Tailwind)
const ERR = {
  DESKTOP_ONLY: t('pluginParts.err.desktopOnly'), HUMAN_ONLY: t('pluginParts.err.humanOnly'), INVALID_SOURCE: t('pluginParts.err.invalidSource'),
  PREVIEW_EXPIRED: t('pluginParts.err.previewExpired'), NOT_A_PLUGIN: t('pluginParts.err.notAPlugin'),
};
export const msgOf = (e) => e?.reason || ERR[e?.code] || e?.message || String(e);
// 줄 하나 켜고 끄기 = 목록의 toggle 그대로 (Plugins 화면 · 입력칸 + 메뉴가 같이 씀, v19 U2)
export const toggleCap = (x, on) => api('POST', '/api/plugins/action', { action: 'set-enabled', targets: x.toggle, on });
export const openOut = (url) => window.open(url, '_blank', 'noopener'); // 바깥 브라우저
export const hostOf = (url) => { try { return new URL(url).origin; } catch { return ''; } };
export const KIND = { plugin: t('pluginParts.kind.plugin'), mcp: 'MCP', connector: t('pluginParts.kind.connector') };
// 연결 상태 → [모양, 글자] (ok·모름·확인 전은 표시 없음)
export const statusTag = (it) => ({ auth: ['warn', t('pluginParts.status.loginRequired')], failed: ['err', it.local ? t('pluginParts.status.notStarted') : t('pluginParts.status.notConnected')], unconfigured: ['', t('pluginParts.status.notConfigured')], pending: ['warn', t('pluginParts.status.pendingApproval')] }[it.status] || null);
// 작은 글자 표시 (상태·출처). 색 = 주의가 필요한 것만 (warn·err·new)
export const ST = 'inline-flex h-5 shrink-0 items-center gap-1 rounded-full bg-tint px-2 text-[11.5px] text-sub';
export const ST_TONE = { warn: 'bg-warn-soft text-warn', err: 'bg-err-soft text-err', new: 'bg-ok-soft text-ok' };
export const StTag = ({ tag, tip, ...rest }) => <Tip label={tip}><span data-k={tag[0]} className={cn(ST, ST_TONE[tag[0]])} {...rest}>{tag[1]}</span></Tip>;
// 글자 아바타
export const Av = ({ name, big }) => <span className={cn('grid shrink-0 place-items-center bg-tint font-bold text-ink-2', big ? 'size-14 rounded-2xl text-[22px]' : 'size-8 rounded-lg text-[13px]')}>{name.slice(0, 1).toUpperCase()}</span>;

export function Switch({ on, onChange, title, disabled, ...rest }) {
  return <Tip label={title}><UiSwitch size="sm" checked={!!on} data-k={`pg-sw ${on ? 'on' : ''}`} aria-label={title} disabled={disabled}
    onClick={(e) => e.stopPropagation()} onCheckedChange={onChange} {...rest} /></Tip>;
}
// 엔진 라벨 (그 엔진 대화에서 쓰임). 설치된 엔진이 하나면 부르는 쪽이 칸째 숨김
//   linked = 원본을 가리켜 같이 쓰는 엔진 (다른 모델에서도 쓰기) → 점선 라벨
const ENG = 'inline-flex h-5 items-center rounded-full px-2 text-[11.5px] font-medium';
export const EngLabels = ({ ids, engines, linked = [] }) => <span className="flex w-[104px] shrink-0 gap-1.5">{engines.filter((e) => ids.includes(e.id) || linked.includes(e.id)).map((e) => (ids.includes(e.id)
  ? <span key={e.id} className={cn(ENG, 'bg-chip text-sub')} data-pg-eng={e.id}>{e.label}</span>
  : <Tip key={e.id} label={t('pluginParts.eng.linkedTitle')}><span className={cn(ENG, 'border border-dashed border-current text-faint')} data-pg-eng={e.id} data-pg-eng-link={e.id}>{e.label}</span></Tip>))}</span>;
// 바깥으로 나가는 일 (글자 + ↗)
export const Out = ({ children, title, ...rest }) => <Tip label={title}><button type="button" className={cn('inline-flex h-7 shrink-0 items-center gap-1 rounded-full bg-tint px-2.5 text-[12px] font-medium text-sub transition-colors snap hover:bg-hover hover:text-ink', RING)} {...rest}>{children}<ExternalLink className="size-3" strokeWidth={1.9} /></button></Tip>;
// [<엔진·계정>에서 관리]: 그 항목을 관리하는 곳을 바깥 브라우저로 (m = 목록의 manage {label, url, title?})
export const Manage = ({ m, ...rest }) => <Out title={t('pluginParts.manage.title', { v: m.title || t('pluginParts.manage.defaultTitle', { label: m.label }) })} onClick={(e) => { e.stopPropagation(); openOut(m.url); }} {...rest}>{t('pluginParts.manage.label', { label: m.label })}</Out>;

// 줄 아래 작은 글: 어디서 온 것인지 (+ 꺼짐). 커넥터 = 엔진이 알려 준 출처 그대로 (계정 · 플러그인 · 내 MCP) · 전에 Acora에서 추가한 MCP
export function sourceText(it, engines) {
  const acct = () => engines.filter((e) => it.engines.includes(e.id) && e.account).map((e) => e.account.label).join(' · ');
  const from = it.origin === 'option' ? engines.filter((e) => it.engines.includes(e.id)).map((e) => e.label).join(' · ') : it.origin === 'account' ? t('pluginParts.source.account', { acct: acct() }) : it.origin === 'user' ? t('pluginParts.source.myMcp') : it.origin === 'personal' ? t('pluginParts.source.personal')
    : it.kind === 'connector' ? (it.origin === 'acora' ? t('pluginParts.source.previouslyAdded') : t('pluginParts.source.pluginSuffix', { name: it.plugin.name }))
      : [it.origin === 'acora' && t('pluginParts.source.addedInAcora'), it.plugin && t('pluginParts.source.pluginPrefix', { name: it.plugin.name })].filter(Boolean).join(' · ');
  return it.enabled ? from : t('pluginParts.source.off', { from });
}
// 스위치 툴팁 = 적는 곳
export const switchTitle = (toggle, engines) => (toggle[0].target === 'acora' ? t('pluginParts.switch.acora')
  : t('pluginParts.switch.engines', { v: toggle.map((t) => engines.find((e) => e.id === t.target)?.label || t.target).join('·') }));
// 줄의 스위치 자리 (원본 한 곳): 켜고 끄는 곳이 있으면 스위치 · 계정 소유(origin 'account')면 자물쇠 '계정' (계정 앱·웹에서만 켜고 끔) · 그 밖 = 빈 자리
//   x = 사용 중 줄 또는 플러그인 묶음 · rest = 스위치 칸 (data-pg-toggle 등)
export function SwitchSlot({ x, engines, on, disabled, onChange, ...rest }) {
  if (x.toggle) return <Switch on={on} disabled={disabled} title={switchTitle(x.toggle, engines)} onChange={onChange} {...rest} />;
  if (x.origin !== 'account') return <span data-k="pg-sw-sp" className="w-6 shrink-0" />;
  const names = engines.filter((e) => x.engines.includes(e.id)).map((e) => e.label).join('·');
  return <Tip label={t('pluginParts.account.title', { names })}><span className={ST} data-pg-acct={x.key}><Lock className="size-3" strokeWidth={1.9} />{t('pluginParts.account.tag')}</span></Tip>;
}
