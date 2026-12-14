// 이름 규칙 원본 하나 (v19 A3): agent 이름 = Community 닉네임 = 같은 규칙. 서버(registry·workspace·wfcommunity·apptools 제안)와 화면(올리기 창 닉네임)이 같이 씀
//   2~20자 · 공백·제어 문자·기호 @,.!?:;()[]{}"'` 없음 · 이름이 정확히 "AI"(대소문자 무시)만 금지
//   없앤 것: 'AI'로 시작 금지(한글 뒤붙임 'AI비서'만 막던 것) · 닉네임 금지어(acora·공식·claude …)
// Supabase(운영 DB 경계)는 사본이 불가피 → supabase/007_names.sql nickname_ok. 같은지는 시험이 봄 (tests/i18n_engine.mjs: 아래 상수로 만든 조건 글이 SQL에 그대로 있는지 + 사례)
export const NAME_MIN = 2, NAME_MAX = 20;
export const NAME_SYMBOLS = '@,.!?:;()[]{}"\'`'; // 금지 기호 (공백·제어 문자는 따로)
export const NAME_ONLY_BAD = 'ai'; // 이 한 단어만은 안 됨 (소문자로 견줌)
const BAD_CHAR = new RegExp(`[\\s\\p{Cc}${NAME_SYMBOLS.replace(/[\]\\^-]/g, '\\$&')}]`, 'u');
export const badName = (n) => typeof n !== 'string' || n.length < NAME_MIN || n.length > NAME_MAX || BAD_CHAR.test(n) || n.toLowerCase() === NAME_ONLY_BAD;
// AI에게 주는 한 줄 (도구 설명·도구 오류)
export const NAME_RULE_AI = `이름은 ${NAME_MIN}~${NAME_MAX}자, 공백·기호(${NAME_SYMBOLS}) 없이. "AI" 한 단어만은 안 됨`;
