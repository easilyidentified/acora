import React, { Suspense, lazy, useContext, useMemo } from 'react';
import { parseWidget } from './parse.js';
import WidgetView from './Widget.jsx';
import { VizBox, Broken } from '../genui/Box.jsx';
import { useVizSave } from '../genui/vizSave.js';
import { UiState } from '../genui/uiState.js';
const UiBlock = lazy(() => import('../genui/UiBlock.jsx')); // 생성형 UI (처음 쓸 때만 불러옴)

/**
 * 채팅 속 옛 ```widget 블록 (옛 대화를 그릴 때. 새 차트 통로는 ```ui chart 묶음): 대화 속 요소 상자(VizBox) + 본문(WidgetView)
 * - type ui = ```ui 블록 그대로 → UiBlock이 자기 상자를 고름
 * - JSON 오류·모르는 종류 → 한 줄만 (data-widget-error, 까닭은 툴팁). '코드' 단추 없음 (12-13 주인)
 * - '보드에 올리기'는 보드와 함께 2026-11-28 제거
 * - 아티팩트로 저장 (T5 V6, src/genui/vizSave.js): src {convId, msgId, index}를 받은 대화 화면만. 옛 image 위젯은 저장 없음 (앱 안 파일 = 아티팩트가 못 읽음). 실패 = 상자 아래 한 줄
 */
export default function WidgetCard({ raw, as, stateKey, src = null, agentId, onOpen }) { // stateKey = 주인이 누르는 요소의 상태 열쇠 (UiBlock, T5 V5)
  const parsed = useMemo(() => parseWidget(raw), [raw]);
  const store = useContext(UiState);
  const sv = useVizSave({ raw, src, agentId, as, onOpen, state: () => (stateKey ? store?.get(stateKey) : undefined) }); // 저장 = 지금 보이는 값 그대로 (12-14 주인)
  if (parsed.error) return <Broken why={parsed.error} data-widget-error />;
  const w = parsed.widget;
  const err = sv?.err && <p className="m-0 text-[12px] text-err" data-viz-save-err>{sv.err}</p>;
  if (w.type === 'ui') return <><Suspense fallback={null}><UiBlock raw={w.data.raw} boxed stateKey={stateKey} saved={sv?.saved} onSave={sv?.act} /></Suspense>{err}</>;
  return <><VizBox title={w.title} box="save" saved={sv?.saved} onSave={sv && w.type !== 'image' ? () => sv.act(w.title) : undefined} data-widget={w.type}>{(big) => <WidgetView widget={w} as={as} big={big} />}</VizBox>{err}</>;
}
