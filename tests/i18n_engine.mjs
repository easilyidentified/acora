// 화면 글 사전 시험 (v15 4단계, shared/i18n). 서버 없음
// I1 ko·en 열쇠가 같음 · I2 `{n}` 자리가 같음 · I3 t(): 값 끼움·없는 값은 자리 그대로 · I4 없는 열쇠 = 열쇠 그대로 + 콘솔 오류(열쇠마다 한 번)
// I8 기본 agent 이름(번역 값)이 서버 이름 규칙 통과 (ko·en, 1~99번)
// I5 언어 고르기: 저장값 → 그 언어, 없으면 OS 언어(ko로 시작하면 ko, 아니면 en) · I6 날짜·숫자 = 지금 언어 · I7 열쇠 이름 `<곳>.<무엇>`
import fs from 'node:fs';
import ko from '../shared/i18n/ko.mjs';
import en from '../shared/i18n/en.mjs';
import { badName, NAME_MIN, NAME_MAX, NAME_SYMBOLS, NAME_ONLY_BAD } from '../shared/names.mjs';
import { nickOf } from '../shared/wfpack.mjs';
import { t, setLang, getLang, langOf, osLang, locale, fmtDate, fmtTime, fmtNum } from '../shared/i18n/index.mjs';

const r = {};
const log = (k, ok, extra = '') => { r[k] = !!ok; console.log(`${ok ? 'PASS' : 'FAIL'} ${k}${extra ? ' — ' + extra : ''}`); };
const slots = (s) => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort().join(',');

const kk = Object.keys(ko), ek = Object.keys(en);
const onlyKo = kk.filter((k) => !(k in en)), onlyEn = ek.filter((k) => !(k in ko));
log('I1 ko·en 열쇠가 같음', kk.length > 0 && !onlyKo.length && !onlyEn.length, [...onlyKo, ...onlyEn].slice(0, 5).join(', '));
const diff = kk.filter((k) => k in en && slots(ko[k]) !== slots(en[k]));
log('I2 {n} 자리가 같음', !diff.length, diff.slice(0, 5).join(', '));

setLang('ko');
const key = kk.find((k) => /\{\w+\}/.test(ko[k])), name = key && ko[key].match(/\{(\w+)\}/)[1];
log('I3 t() 값 끼움 · 없는 값은 자리 그대로', key && t(key, { [name]: 'X9' }).includes('X9') && !t(key, { [name]: 'X9' }).includes(`{${name}}`) && t(key, {}).includes(`{${name}}`) && t(kk[0]) === ko[kk[0]]);

const errs = []; const orig = console.error; console.error = (...a) => errs.push(a.join(' '));
const miss = [t('no.such.key'), t('no.such.key'), t('no.other.key', { n: 1 })]; console.error = orig;
log('I4 없는 열쇠 = 열쇠 그대로 + 콘솔 오류 한 번씩', miss[0] === 'no.such.key' && miss[2] === 'no.other.key' && errs.length === 2 && errs[0].includes('no.such.key'), errs.join(' | '));

log('I5 언어 고르기', langOf('en', 'ko-KR') === 'en' && langOf('ko', 'en-US') === 'ko' && langOf(undefined, 'ko-KR') === 'ko' && langOf(undefined, 'en-GB') === 'en' && langOf('fr', 'ja-JP') === 'en' && osLang('ko') === 'ko'
  && setLang('en') === 'en' && getLang() === 'en' && setLang('ko') === 'ko');

const d = new Date(2026, 11, 7, 15, 5);
setLang('ko'); const a = [locale(), fmtDate(d, { month: 'long', day: 'numeric' }), fmtTime(d), fmtNum(1234567.5)];
setLang('en'); const b = [locale(), fmtDate(d, { month: 'long', day: 'numeric' }), fmtTime(d), fmtNum(1234567.5)];
setLang('ko');
log('I6 날짜·숫자 = 지금 언어', a[0] === 'ko-KR' && a[1] === '12월 7일' && a[2].includes('3:05') && a[2] !== b[2] && a[3] === '1,234,567.5' && b[0] === 'en-US' && b[1] === 'December 7' && /3:05\sPM/.test(b[2]) && b[3] === '1,234,567.5', [...a, ...b].join(' | '));

const badKey = kk.filter((k) => !/^[a-z][A-Za-z0-9]*(\.[A-Za-z0-9_]+)+$/.test(k));
log('I7 열쇠 이름 <곳>.<무엇>', !badKey.length, badKey.slice(0, 5).join(', '));

const badDefault = [];
for (const L of ['ko', 'en']) { setLang(L); for (let i = 1; i < 100; i++) { const nm = i === 1 ? t('agentWorkspace.agentName.first') : t('agentWorkspace.agentName.numbered', { n: i }); if (badName(nm)) badDefault.push(`${L}:${nm}`); } }
setLang('ko');
log('I8 기본 agent 이름이 이름 규칙 통과', !badDefault.length, badDefault.slice(0, 3).join(', '));

// I9 이름 규칙 하나 (v19 A3): agent 이름 = 닉네임 = shared/names.mjs · Supabase 007 nickname_ok = 같은 규칙의 사본 (JS 상수로 만든 조건 글이 SQL에 그대로)
{
  const ok = ['AI비서', 'AI_bot', 'Claudia', '비공식', '새agent', 'ab', 'a'.repeat(NAME_MAX)], bad = ['AI', 'ai', 'Ai', '마케팅 봇', 'a', 'a'.repeat(NAME_MAX + 1), 'a.b', 'me@x', '따옴"표', "it's", '탭\t칸', '줄\n바꿈', '(주)회사', ''];
  const sql = fs.readFileSync(new URL('../supabase/007_names.sql', import.meta.url), 'utf8').split(/\r?\n/).filter((l) => !l.trimStart().startsWith('--')).join('\n');
  const sym = `'[][${[...NAME_SYMBOLS].filter((c) => c !== '[' && c !== ']').join('').replace(/'/g, "''")}]'`;
  const want = [`char_length(nickname) between ${NAME_MIN} and ${NAME_MAX}`, "nickname !~ '[[:space:][:cntrl:]]'", `nickname !~ ${sym}`, `lower(nickname) <> '${NAME_ONLY_BAD}'`, 'drop constraint if exists author_name_not_official'];
  const miss = want.filter((w) => !sql.includes(w));
  log('I9 이름 규칙 하나 (JS = SQL 사본)', ok.every((x) => !badName(x) && nickOf(x).nick === x) && bad.every((x) => badName(x) && nickOf(x).error === 'INVALID_NICK') && nickOf('  Claudia ').nick === 'Claudia'
    && NAME_SYMBOLS.includes('[') && NAME_SYMBOLS.includes(']') && !miss.length && !/acora/.test(sql), JSON.stringify({ ok: ok.filter((x) => badName(x)), bad: bad.filter((x) => !badName(x)), miss }));
}

const n = Object.values(r).filter(Boolean).length, all = Object.keys(r).length;
console.log(`\n${n}/${all} 통과`);
process.exit(n === all ? 0 : 1);
