import React from 'react';
import { IconOpen, IconLock } from '../slots/icons.jsx';

// 플러그인 화면 공용 조각 (목록 PluginsPage.jsx · 자세히 보기 PluginDetail.jsx가 같이 씀)
const ERR = {
  DESKTOP_ONLY: '바탕화면 앱에서만 할 수 있어요', HUMAN_ONLY: 'Acora 화면에서만 할 수 있어요', INVALID_SOURCE: 'GitHub owner/repo · https zip 주소 · 폴더 경로',
  PREVIEW_EXPIRED: '다시 불러와 주세요', NOT_A_PLUGIN: '플러그인을 찾지 못했어요',
};
export const msgOf = (e) => e?.reason || ERR[e?.message] || e?.message || String(e);
export const openOut = (url) => window.open(url, '_blank', 'noopener'); // 바깥 브라우저
export const hostOf = (url) => { try { return new URL(url).origin; } catch { return ''; } };
export const KIND = { plugin: '플러그인', mcp: 'MCP', connector: '커넥터' };
// 연결 상태 → [모양, 글자] (ok·모름·확인 전은 표시 없음)
export const statusTag = (it) => ({ auth: ['warn', '로그인 필요'], failed: ['err', it.local ? '시작 안 됨' : '연결 안 됨'], unconfigured: ['', '설정 안 됨'], pending: ['warn', '승인 대기'] }[it.status] || null);

export function Switch({ on, onChange, title, disabled, ...rest }) {
  return <button type="button" role="switch" aria-checked={!!on} className={`pg-sw ${on ? 'on' : ''}`} title={title} aria-label={title} disabled={disabled}
    onClick={(e) => { e.stopPropagation(); onChange(!on); }} {...rest} />;
}
// 엔진 라벨 (그 엔진 대화에서 쓰임). 설치된 엔진이 하나면 부르는 쪽이 칸째 숨김
//   linked = 원본을 가리켜 같이 쓰는 엔진 (다른 모델에서도 쓰기) → 점선 라벨
export const EngLabels = ({ ids, engines, linked = [] }) => <span className="pg-engs">{engines.filter((e) => ids.includes(e.id) || linked.includes(e.id)).map((e) => (ids.includes(e.id)
  ? <span key={e.id} className="pg-eng" data-pg-eng={e.id}>{e.label}</span>
  : <span key={e.id} className="pg-eng pg-eng-link" data-pg-eng={e.id} data-pg-eng-link={e.id} title="원본 폴더를 가리켜 같이 씀 (사본 없음)">{e.label}</span>))}</span>;
// 점선 버튼 (바깥으로 나가는 일)
export const Out = ({ children, ...rest }) => <button type="button" className="pg-out" {...rest}>{children}<IconOpen size={11} /></button>;
// [<엔진·계정>에서 관리]: 그 항목을 관리하는 곳을 바깥 브라우저로 (m = 목록의 manage {label, url, title?})
export const Manage = ({ m, ...rest }) => <Out title={`${m.title || `${m.label}에서 연결·켜고 끔`} (바깥 브라우저)`} onClick={(e) => { e.stopPropagation(); openOut(m.url); }} {...rest}>{m.label}에서 관리</Out>;

// 줄 아래 작은 글: 어디서 온 것인지 (+ 꺼짐). 커넥터 = 엔진이 알려 준 출처 그대로 (계정 · 플러그인 · 내 MCP) · 전에 Acora에서 추가한 MCP
export function sourceText(it, engines) {
  const acct = () => engines.filter((e) => it.engines.includes(e.id) && e.account).map((e) => e.account.label).join(' · ');
  const from = it.origin === 'account' ? `${acct()} 계정` : it.origin === 'user' ? '내 MCP' : it.origin === 'personal' ? '개인 제작'
    : it.kind === 'connector' ? (it.origin === 'acora' ? '이전에 Acora에서 추가' : `${it.plugin.name} 플러그인`)
      : [it.origin === 'acora' && 'Acora에서 추가', it.plugin && `플러그인 ${it.plugin.name}`].filter(Boolean).join(' · ');
  return it.enabled ? from : `${from} · 꺼짐`;
}
// 스위치 툴팁 = 적는 곳
export const switchTitle = (toggle, engines) => (toggle[0].target === 'acora' ? 'Acora에서 켜고 끔 (모든 엔진)'
  : `${toggle.map((t) => engines.find((e) => e.id === t.target)?.label || t.target).join('·')} 설정에서 켜고 끔`);
// 줄의 스위치 자리 (원본 한 곳): 켜고 끄는 곳이 있으면 스위치 · 계정 소유(origin 'account')면 자물쇠 '계정' (계정 앱·웹에서만 켜고 끔) · 그 밖 = 빈 자리
//   x = 사용 중 줄 또는 플러그인 묶음 · rest = 스위치 칸 (data-pg-toggle 등)
export function SwitchSlot({ x, engines, on, disabled, onChange, ...rest }) {
  if (x.toggle) return <Switch on={on} disabled={disabled} title={switchTitle(x.toggle, engines)} onChange={onChange} {...rest} />;
  if (x.origin !== 'account') return <span className="pg-sw-sp" />;
  const names = engines.filter((e) => x.engines.includes(e.id)).map((e) => e.label).join('·');
  return <span className="pg-st pg-acct" data-pg-acct={x.key} title={`계정에 연결된 항목은 ${names} 앱·웹에서만 켜고 꺼요`}><IconLock size={11} />계정</span>;
}
