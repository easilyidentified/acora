// 공통 AI (제목·요약·Workflows 도우미) = 엔진 연결층 한 곳. 엔진별 호출은 번역기 complete() (server/engines/<id>/)
// 앱 AI = 앱 기본 엔진을 따름 (state.json ai.engine, 설정 'AI 엔진'의 기본 모델 줄). 모델은 그 엔진의 fastModel. 엔진이 설치 안 됐으면 기본 엔진 (v3 S5: 따로 고르는 앱 AI 줄 없음)
// returns { ok, output, model, api_ms, ttft_ms, wall_ms, cost_usd, usage, error }
import { getEngine, pickEngine } from '../engines/index.mjs';

let source = () => null; // 앱 기본값 읽기 (server.mjs가 연결: 저장소의 ai {engine, model?, effort?})
let last = null; // 마지막으로 읽은 설정 (appAiReady는 동기)
export const setDefaultAiSource = (fn) => { source = fn; };
const pick = (s) => { const e = getEngine(pickEngine(s?.engine)); return { e, model: e.fastModel }; };
export async function callModel(o) {
  last = (await source()) || null;
  const { e, model } = pick(last);
  return e.complete({ ...o, model: o.model || model });
}
export const appAiReady = () => pick(last).e.installed();
