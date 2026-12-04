-- 닉네임 · 시간 범위 (v9, 2026-12-04, docs/specs/next-build-v9.md B1~B3·B7·E1·E4). 대시보드 → SQL Editor에서 003_readme.sql 다음에 한 번 실행
-- 다시 실행해도 됨 (if exists / or replace). 앱 원본: shared/wfpack.mjs (nickOf · timeOf) · server/wfcommunity.mjs (profiles 두 번 읽기 · POST nickname)
-- author_name 칸은 0.3.8 앱 목록 호환 때문에 남김 (새 앱은 안 씀, 이름 = profiles)

-- 1) 닉네임 원본 하나: profiles(id = 로그인 사용자 id, nickname). workflows와 FK 연결 없음 (앱이 author_id로 한 번 더 읽음, 닉네임 없는 옛 작성자 행이 있어도 됨)
create table if not exists public.profiles (
  id uuid primary key default auth.uid(),
  nickname text not null,
  created_at timestamptz not null default now()
);
-- 2~20자 · 앞뒤 빈칸·제어 문자 없음 · 공식처럼 보이는 이름 금지 (002 author_name_not_official과 같은 글자)
alter table public.profiles drop constraint if exists nickname_ok;
alter table public.profiles add constraint nickname_ok check (
  char_length(nickname) between 2 and 20 and nickname = btrim(nickname) and nickname !~ '[[:cntrl:]]'
  and nickname !~* '(acora|아코라|공식|official|anthropic|claude)');
-- 같은 이름 금지 (대소문자 무시) → 앱 오류 NICK_TAKEN
create unique index if not exists profiles_nickname_lower on public.profiles (lower(nickname));

-- 2) 행 보안: 읽기 공개 (id·nickname) · 쓰기 = 이메일 로그인한 사람의 자기 행만 (익명 기기 신원 = 좋아요용, 닉네임 없음)
alter table public.profiles enable row level security;
drop policy if exists "닉네임은 누구나 읽음" on public.profiles;
create policy "닉네임은 누구나 읽음" on public.profiles for select using (true);
drop policy if exists "내 닉네임 정하기" on public.profiles;
create policy "내 닉네임 정하기" on public.profiles for insert to authenticated
  with check (id = auth.uid() and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false);
drop policy if exists "내 닉네임 바꾸기" on public.profiles;
create policy "내 닉네임 바꾸기" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
revoke all on public.profiles from anon, authenticated;
grant select (id, nickname) on public.profiles to anon, authenticated;
grant insert (id, nickname), update (id, nickname) on public.profiles to authenticated; -- upsert(on_conflict=id)는 id도 다시 씀 (규칙이 자기 id만 허용)

-- 3) 올리기 막음: 닉네임이 없으면 거절 (003 insert guard를 같은 내용 + 닉네임 확인으로 다시 만듦)
create or replace function public.workflows_insert_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.author_id := auth.uid(); new.status := 'pending'; new.reviewed := false; new.review_note := ''; new.likes := 0; new.tries := 0;
    new.created_at := now(); new.updated_at := now();
    if not exists (select 1 from public.profiles p where p.id = auth.uid()) then
      raise exception '닉네임을 먼저 정해 주세요';
    end if;
    if (select count(*) from public.workflows w where w.author_id = auth.uid() and w.status = 'pending') >= 3 then
      raise exception '검수 대기 중인 workflow가 3개예요';
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.workflows_insert_guard() from public, anon, authenticated;

-- 4) 이미 올린 것: 이름 칸에 남은 이메일 비움 (B7) · 시간 한 값 n → {max: n} (예전 화면 '~n분'과 같은 뜻, E4). 칸과 꾸러미 둘 다
update public.workflows set author_name = '' where author_name <> '';
update public.workflows set time_max = time_min, time_min = null, pack = jsonb_set(pack, '{time}', jsonb_build_object('max', time_min))
  where time_min is not null and time_max is null and jsonb_typeof(pack -> 'time') = 'number';

-- 확인 (실행 뒤)
-- select id, author_name, time_min, time_max, pack -> 'time' as pack_time, status from public.workflows order by created_at;
-- select policyname, cmd from pg_policies where tablename = 'profiles';
-- select indexname from pg_indexes where tablename = 'profiles';
