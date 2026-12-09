// 화면 글 사전 (v15 4단계). 원본 = shared/i18n/ko.mjs · en.mjs (열쇠 `<곳>.<무엇>`), 화면·서버·desktop이 같은 t()를 씀
// 언어 원본 = 데이터 폴더 settings.json lang 'ko'|'en' 하나 (없으면 OS 언어: ko로 시작하면 ko, 아니면 en). 읽는 곳: 서버 server/settings.mjs · 화면 src/boot.js · desktop main.cjs → setLang
// AI에게 가는 글(지침·도구 설명·도구 오류·계획 턴 글)은 여기 없음 (4-4)
import ko from './ko.mjs';
import en from './en.mjs';

export const LANGS = ['ko', 'en'];
const DICT = { ko, en };
const LOCALE = { ko: 'ko-KR', en: 'en-US' };
export const osLang = (locale = Intl.DateTimeFormat().resolvedOptions().locale) => (/^ko/i.test(locale || '') ? 'ko' : 'en');
export const langOf = (saved, locale) => (LANGS.includes(saved) ? saved : osLang(locale)); // settings.json lang → 쓸 언어
let lang = osLang();
export const setLang = (l) => { lang = langOf(l); return lang; };
export const getLang = () => lang;
export const locale = () => LOCALE[lang]; // 날짜·숫자·음성

const missed = new Set();
// 없는 열쇠 = 열쇠를 그대로 보임 + 콘솔 오류 (열쇠마다 한 번, tests/i18n_ui.mjs가 0건 확인)
const say = (l, key, vars) => {
  const s = DICT[l][key];
  if (s === undefined) { if (!missed.has(key)) { missed.add(key); console.error(`[i18n] 없는 열쇠: ${key}`); } return key; }
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? (vars[k] == null ? '' : String(vars[k])) : m)) : s;
};
export const t = (key, vars) => say(lang, key, vars);
// AI에게 가는 글에 끼우는 이름(용어·칸 이름·언제 글) = 한국어 고정: 지침이 한국어인 동안(4-4 전) 화면 언어를 따라가지 않게. 같은 사전을 읽음 (원본 하나)
export const tAi = (key, vars) => say('ko', key, vars);
// 사전의 한 부분 (열쇠 앞머리로): desktop 첫 실행 창처럼 사전 모듈을 직접 못 읽는 화면에 넘김
export const texts = (prefixes) => Object.fromEntries(Object.entries(DICT[lang]).filter(([k]) => prefixes.some((p) => k.startsWith(p))));
export const fmtDate = (d, opts) => new Intl.DateTimeFormat(locale(), opts).format(new Date(d));
export const fmtTime = (d, opts = { hour: 'numeric', minute: '2-digit' }) => new Intl.DateTimeFormat(locale(), opts).format(new Date(d));
export const fmtNum = (n, opts) => new Intl.NumberFormat(locale(), opts).format(n);
