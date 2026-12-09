// 화면 비밀값 (명령 단계 승인 경계): 바탕화면 앱 메인 프로세스가 실행마다 새로 만들어 서버에 환경변수 ACORA_UI_SECRET로 넘김
// 서버는 읽자마자 process.env에서 지움 → 서버가 띄우는 claude·명령 실행 프로세스는 상속하지 못함 (childEnv로 한 번 더 뺌)
// 화면은 preload(contextBridge)로만 받아 승인 요청 머리 X-Acora-UI에 실음. GET 응답·로그·index.html에는 절대 넣지 않음
// 일반 서버 모드(npm start)에서 값이 없으면 승인 자체를 거절 ('바탕화면 앱에서만 승인할 수 있어요.')
import crypto from 'node:crypto';
import rawpath from '../shared/rawpath.cjs'; // 기본 앱에서 보기 주소 모양 하나 (메인 다리와 같이 씀)
import { t } from '../shared/i18n/index.mjs';

const SECRET = process.env.ACORA_UI_SECRET || '';
delete process.env.ACORA_UI_SECRET;
const DIGEST = SECRET ? crypto.createHash('sha256').update(SECRET).digest() : null;
// API 출입증 (11-27 공개 전 점검 G): 바탕화면 앱이 실행마다 새로 만들어 넘김. 있으면 /api 전체가 출입증을 요구
//   - 화면: 메인 프로세스가 넣어 둔 쿠키(HttpOnly·SameSite=Strict) → 같은 출처 요청에 브라우저가 자동으로 붙임 (JS로 못 읽음)
//   - 서버 안 도구(apptools)·메인 프로세스: 머리 X-Acora-Token
//   - 같은 PC의 다른 프로그램·AI가 실행한 명령(curl 등)은 값을 모름 → 401. 자식 프로세스에는 childEnv가 빼서 안 넘김
//   - 예외: 설치 앱·블록의 정적 파일(GET /api/apps|blocks/<id>/<버전>/<파일>) = 공개 코드. 격리 iframe(출처 없음)이 불러서 쿠키가 안 붙음
const TOKEN = process.env.ACORA_API_TOKEN || '';
delete process.env.ACORA_API_TOKEN;
const TOKEN_DIGEST = TOKEN ? crypto.createHash('sha256').update(TOKEN).digest() : null;
export const API_COOKIE = 'acora_t';
export const internalHeaders = () => (TOKEN ? { 'X-Acora-Token': TOKEN } : {});
const same = (v) => typeof v === 'string' && !!v && crypto.timingSafeEqual(crypto.createHash('sha256').update(v).digest(), TOKEN_DIGEST);
const cookieOf = (req) => { const m = String(req.headers.cookie || '').match(/(?:^|;\s*)acora_t=([^;]*)/); return m ? m[1] : ''; };
const STATIC = /^\/api\/(apps\/(?!_\/)[^/]+|blocks\/[^/]+)\/[^/]+\/(?!adapter(\/|$)).+$/;
// 기본 앱(브라우저)에서 아티팩트 보기: 쿠키가 없으니 메인 프로세스가 주소에 k = HMAC(출입증, 경로)를 붙여 엶 (그 아티팩트·이번 실행만). 저장본·대화 메시지 속 아티팩트 둘 다 (shared/rawpath.cjs)
export const rawKey = (token, pathname) => crypto.createHmac('sha256', token).update(pathname).digest('hex');
export function apiAllowed(req, url) {
  if (!TOKEN_DIGEST) return true; // 일반 서버 모드(npm start·시험)
  const get = req.method === 'GET' || req.method === 'HEAD', pathname = url.pathname;
  if (get && STATIC.test(pathname)) return true;
  const k = url.searchParams.get('k');
  if (get && k && rawpath.RAW_PATH.test(pathname) && k.length === 64
    && crypto.timingSafeEqual(Buffer.from(k), Buffer.from(rawKey(TOKEN, pathname)))) return true;
  return same(req.headers['x-acora-token']) || same(cookieOf(req));
}

// 바탕화면 메인 프로세스만 (작업 폴더 resolve 등, 12-02 F6): 바탕화면 앱이면 출입증 머리 X-Acora-Token이 맞아야 함 (화면 쿠키로는 안 됨)
// AI 도구 요청(X-Agent-Id·app-tools, 서버 안 도구도 출입증 머리를 실음)은 언제나 거절. 일반 서버 모드(출입증 없음)는 /api 전체가 열려 있어 도구 머리만 봄
export function mainCaller(req) {
  if (req.headers['x-origin-id'] === 'app-tools' || req.headers['x-agent-id'] || (TOKEN_DIGEST && !same(req.headers['x-acora-token'])))
    throw Object.assign(new Error('MAIN_ONLY'), { statusCode: 403 });
}

export const UI_HEADER = 'x-acora-ui';
// 앱 요청 표시 (앱 규격 4절): 호스트(src/apps/host.js)가 앱 대신 /api/app-rpc에 보낼 때만 붙임. 붙은 요청은 사람 전용 API에서 무조건 거절
export const APP_HEADER = 'x-acora-app';
export const fromApp = (req) => req.headers[APP_HEADER] !== undefined;
const appDenied = () => Object.assign(new Error('APP_FORBIDDEN'), { statusCode: 403, reason: t('uisecret.err.appForbidden') });
export const hasUiSecret = () => !!DIGEST;
// 같은 길이 다이제스트끼리 비교 (시간 차로 값을 알아내지 못하게). 앱 요청 표시가 있으면 비밀값이 맞아도 거절
export function uiOk(req) {
  if (!DIGEST || fromApp(req)) return false;
  return secretOk(req);
}
function secretOk(req) {
  if (!DIGEST) return false;
  const v = req.headers[UI_HEADER];
  if (typeof v !== 'string' || !v) return false;
  return crypto.timingSafeEqual(crypto.createHash('sha256').update(v).digest(), DIGEST);
}
// 사람만 (도구 승인·권한 모드 바꾸기): AI 도구 요청(X-Origin-Id app-tools / X-Agent-Id)·Origin 없는 요청 → 403 HUMAN_ONLY
// 바탕화면 앱(비밀값 있음)이면 X-Acora-UI도 맞아야 함. desktop: 일반 서버 모드(npm start, 비밀값 없음)면 403 DESKTOP_ONLY (명령 승인과 같음: Origin 머리는 AI도 흉내 냄)
// desktop 아닌 것(권한 모드를 manual로 되돌리기 등 안전한 쪽)은 일반 서버 모드에서 Origin까지만 봄
// 앱 요청(X-Acora-App)은 무조건 403 APP_FORBIDDEN (승인·권한 모드·설정·설치 등 사람 전용 API 공통 경계)
export function humanOnly(req, { desktop = false } = {}) {
  if (fromApp(req)) throw appDenied();
  uiCaller(req, { desktop });
}
// Acora 화면에서 온 요청인지 (사람 전용 API와 앱 통로 /api/app-rpc 공용): AI 도구 머리·Origin 없음 → 403, 바탕화면 앱이면 화면 비밀값까지
export function uiCaller(req, { desktop = false } = {}) {
  if (req.headers['x-origin-id'] === 'app-tools' || req.headers['x-agent-id'] || !req.headers.origin)
    throw Object.assign(new Error('HUMAN_ONLY'), { statusCode: 403, reason: t('uisecret.err.humanOnly') });
  if (!DIGEST && desktop) throw Object.assign(new Error('DESKTOP_ONLY'), { statusCode: 403, reason: t('uisecret.err.desktopOnly') });
  if (DIGEST && !secretOk(req)) throw Object.assign(new Error('HUMAN_ONLY'), { statusCode: 403, reason: t('uisecret.err.humanOnly') });
}
// 자식 프로세스 환경: 비밀값·API 키 원본 이름은 빼고 복사 (extra는 그 뒤에 덮음)
const DROP = ['ACORA_UI_SECRET', 'ACORA_API_TOKEN', 'ACORA_ANTHROPIC_API_KEY'];
export function childEnv(extra = {}) {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (DROP.includes(k.toUpperCase())) delete env[k];
  return { ...env, ...extra };
}
