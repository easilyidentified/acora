// 현재 사용자 (로그인 없음): URL ?as=@지훈, 없으면 @나
const raw = new URLSearchParams(window.location.search).get('as');
export const ME = raw ? (raw.startsWith('@') ? raw : `@${raw}`) : '@나';
