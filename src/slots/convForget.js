// 지운 대화 id를 이 PC 저장(localStorage)에서 지우는 곳 = 이 표 하나 (B3a, 12-02). 서버 쪽 표는 server/agents/workspace.mjs CONV_REFS
//   서버가 대화를 지우면 주인 창마다 SSE CONV_DELETED {convId} → 여기서 표를 모두 돎. 열린 탭은 AgentWorkspace가 같은 알림으로 닫음 (탭 기억 acora.tabs.v2도 따라 바뀜)
import { forgetSeen } from '../status.jsx';
import { dropPlanDrafts } from './Plan.jsx';
import { t } from '../../shared/i18n/index.mjs';

const PANEL_PREFIX = 'acora.panelConv.'; // 패널별 마지막 대화 (PanelChat storeKey) = 값이 대화 id
const LOCAL_REFS = [
  [t('convForget.refs.seen'), (id) => forgetSeen(id)],
  [t('convForget.refs.drafts'), (id) => dropPlanDrafts((k) => k === `conv:${id}` || k.endsWith(`:${id}`))],
  [t('convForget.refs.panelConv'), (id) => { try { for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k?.startsWith(PANEL_PREFIX) && localStorage.getItem(k) === id) localStorage.removeItem(k); } } catch { /* 저장소 못 씀 */ } }],
];
export const forgetConv = (id) => { for (const [, f] of LOCAL_REFS) try { f(id); } catch { /* 하나 못 지워도 나머지 */ } };
window.addEventListener('mmp:sse', (ev) => { const m = ev.detail || {}; if (m.type === 'CONV_DELETED' && m.convId) forgetConv(m.convId); });
