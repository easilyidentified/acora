-- 이름 규칙 하나 (v19 A3, 2026-12-12, docs/specs/next-build-v19.md A3). 대시보드 → SQL Editor에서 006_i18n.sql 다음에 한 번 실행
-- 다시 실행해도 됨 (drop constraint if exists). 앱 원본: shared/names.mjs (badName) — 이 파일은 운영 DB 경계의 사본, 같은지는 tests/i18n_engine.mjs I9가 봄
-- 바뀌는 것: 닉네임 = agent 이름과 같은 규칙 (2~20자 · 공백·제어 문자·기호 @,.!?:;()[]{}"'` 없음 · 'AI' 한 단어만 금지)
--            없앰 = 금지어 (acora|아코라|공식|official|anthropic|claude): 004 nickname_ok · 002 author_name_not_official

-- 1) 닉네임 규칙 (004 nickname_ok를 같은 이름으로 다시 만듦)
--    not valid = 이미 있는 행은 다시 검사하지 않음 (옛 규칙으로 통과한 닉네임에 빈칸·기호가 있어도 실행이 실패하지 않게). 새로 넣거나 바꾸는 행부터 적용
alter table public.profiles drop constraint if exists nickname_ok;
alter table public.profiles add constraint nickname_ok check (
  char_length(nickname) between 2 and 20
  and nickname !~ '[[:space:][:cntrl:]]'
  and nickname !~ '[][@,.!?:;(){}"''`]'
  and lower(nickname) <> 'ai') not valid;

-- 2) 옛 author_name 칸의 금지어 조건 없앰 (새 앱은 author_name을 안 씀, 이름 = profiles)
alter table public.workflows drop constraint if exists author_name_not_official;

-- 확인 (실행 전): 새 규칙에 걸리는 기존 닉네임 (있어도 실행은 됨. 그 사람이 닉네임을 바꿀 때 새 규칙을 따름)
-- select id, nickname from public.profiles
--   where char_length(nickname) not between 2 and 20 or nickname ~ '[[:space:][:cntrl:]]' or nickname ~ '[][@,.!?:;(){}"''`]' or lower(nickname) = 'ai';
