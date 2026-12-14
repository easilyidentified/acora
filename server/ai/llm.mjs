// 공통 AI (제목·요약·Workflows 도우미) = 엔진 연결층 한 곳. 엔진별 호출은 번역기 complete() (server/engines/<id>/)
// 앱 AI = 대화와 같은 고르기 (engine.mjs pickEngine: 설정 'AI 엔진' 순서 state.json aiOrder에서 준비된 첫 엔진, v19 B1). 모델은 그 엔진의 fastModel (v3 S5: 따로 고르는 앱 AI 줄 없음)
// returns { ok, output, model, api_ms, ttft_ms, wall_ms, cost_usd, usage, error }
import { getEngine, pickEngine } from '../engines/index.mjs';

let source = () => null; // 엔진 순서 읽기 (server.mjs가 연결: 저장소의 aiOrder)
let last = null; // 마지막으로 읽은 설정 (appAiReady는 동기)
export const setDefaultAiSource = (fn) => { source = fn; };
const pick = (order) => { const e = getEngine(pickEngine(undefined, order)); return { e, model: e.fastModel }; };
export async function callModel(o) {
  last = (await source()) || null;
  const { e, model } = pick(last);
  return e.complete({ ...o, model: o.model || model });
}
export const appAiReady = () => pick(last).e.installed();
