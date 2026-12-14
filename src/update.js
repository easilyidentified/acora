// 새 버전 상태 (v19 B3): 원본 = 바탕화면 앱 메인 프로세스 하나 (desktop/updater.cjs) → 화면은 다리(acoraDesktop.update)로 받기만
//   {status, version}: off(확인 안 함: 개발 실행·브라우저) · idle · latest · downloading · available(Mac: 릴리스에서 받기) · ready(다시 시작하면 설치) · failed(확인 못 함)
import { useSyncExternalStore } from 'react';
import { RELEASES } from '../shared/community-config.mjs';

const OFF = { status: 'off', version: '' };
let cur = OFF, bridge = null;
const subs = new Set();
const put = (st) => { if (!st || typeof st.status !== 'string') return; cur = { status: st.status, version: String(st.version || '') }; for (const f of subs) f(); };
// 다리는 처음 쓸 때 한 번만 이음 (듣는 곳 하나)
const link = () => {
  const b = window.acoraDesktop?.update;
  if (!b || b === bridge) return b || null;
  bridge = b; b.onState(put); b.state().then(put).catch(() => {});
  return b;
};
const sub = (f) => { link(); subs.add(f); return () => subs.delete(f); };

export const useAppUpdate = () => useSyncExternalStore(sub, () => cur);
// 지금 확인 → 끝난 뒤의 상태. 다리가 없거나 부르지 못하면 확인 못 함
export const checkUpdate = () => { const b = link(); return b ? b.check().then((st) => { put(st); return cur; }).catch(() => { put({ status: 'failed', version: cur.version }); return cur; }) : Promise.resolve(OFF); };
// 다시 시작해 설치 (받아 둔 것이 있을 때만 동작, 메인이 확인)
export const installUpdate = () => link()?.install();
// Mac(available)이 여는 곳 = 릴리스 페이지
export const RELEASE_URL = `https://github.com/${RELEASES.repo}/releases/latest`;
