// 공통 AI (제목·요약·Workflows 도우미) = 엔진 연결층 한 곳 (docs/specs/storage-engine-v0.md 4-3: 앱 AI 설정만 봄). 엔진별 호출은 번역기 complete() (server/engines/<id>/)
// 앱 AI 설정 = state.json appAi {engine, model?} (설정 화면, PUT /api/settings/ai). 엔진이 설치 안 됐으면 기본 엔진 · 모델을 안 골랐으면 그 엔진의 fastModel
// returns { ok, output, model, api_ms, ttft_ms, wall_ms, cost_usd, usage, error }
import { getEngine, pickEngine } from '../engines/index.mjs';

let source = () => null; // 앱 AI 설정 읽기 (server.mjs가 연결: 저장소의 appAi)
let last = null; // 마지막으로 읽은 설정 (appAiReady는 동기)
export const setAppAiSource = (fn) => { source = fn; };
const pick = (s) => { const e = getEngine(pickEngine(s?.engine)); return { e, model: (s?.engine === e.id && s.model) || e.fastModel }; };
export async function callModel(o) {
  last = (await source()) || null;
  const { e, model } = pick(last);
  return e.complete({ ...o, model: o.model || model });
}
export const appAiReady = () => pick(last).e.installed();
