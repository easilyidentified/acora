// 익명 사용 통계, server 쪽 한 인스턴스 (docs/specs/telemetry-v0.md). 켜짐·ID·버전은 main이 정해 ACORA_TELEMETRY_CFG로 넘김 → 여기서는 받기만
//   없으면(개발·시험 서버·끈 경우) capture·error 모두 아무것도 안 함
import { createRequire } from 'node:module';
import { getLang } from '../shared/i18n/index.mjs';
const { createTelemetry, errFields } = createRequire(import.meta.url)('../shared/telemetry.cjs');
const cfg = (() => { try { return JSON.parse(process.env.ACORA_TELEMETRY_CFG || 'null'); } catch { return null; } })();
delete process.env.ACORA_TELEMETRY_CFG; // AI·도구 자식 프로세스에 넘기지 않음
const tm = createTelemetry(cfg, { lang: getLang });
export const capture = tm.capture, reportError = tm.error;
export { errFields };
