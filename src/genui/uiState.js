// 대화 속 요소 상태 (T5 V5): 체크·고친 값을 대화마다 서버에 남김 (conv.uiState, PUT /api/convs/:id/ui-state). 다시 열어도 그대로
// UiState = 대화 화면(ConvPane)이 주는 저장소 {get(열쇠), save(열쇠, 값)} · 열쇠 = '<글 id>:<글 속 요소 번호>'. 없으면(옆 창·보드) 요소 안에서만 기억
// Elem = 요소 하나(UiBlock)가 몸통 조각에 주는 {st, put, send}: 대화 안·전체 화면이 같은 상태를 씀
import { createContext, useMemo, useRef } from 'react';
import { api } from '../slots/awUtil.js';

export const UiState = createContext(null);
export const Elem = createContext(null);

export function useUiStore(convId, as, saved, onErr) {
  const live = useRef({}); live.current = { saved, onErr };
  return useMemo(() => {
    const local = {}, timers = {}; // local = 서버에 가기 전 값도 바로 (다시 그릴 때 옛 값으로 돌아가지 않게)
    return {
      get: (k) => (k in local ? local[k] : live.current.saved?.[k]),
      save: (k, v) => { // 끌기·타자마다 쓰지 않게 0.3초 모아서 한 번
        local[k] = v; clearTimeout(timers[k]);
        timers[k] = setTimeout(() => api('PUT', `/api/convs/${convId}/ui-state`, { as, key: k, state: v }).catch((e) => live.current.onErr?.(e)), 300);
      },
    };
  }, [convId, as]);
}
