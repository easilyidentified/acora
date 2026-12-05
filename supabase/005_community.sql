-- Community = workflow + skill (v13, 2026-12-04, docs/specs/next-build-v13-community.md). 대시보드 → SQL Editor에서 004_profiles.sql 다음에 한 번 실행
-- 다시 실행해도 됨 (if not exists / or replace / drop … if exists). 더하기만 함: 깔려 있는 옛 앱(0.3.8~0.3.10)은 그대로 동작
--   옛 앱은 workflows에서 자기 칸만 고르고 skills 표는 읽지 않음. types에 design·video가 든 workflow는 옛 앱에서 '추천'에만 보임 (깨지지 않음)
-- 앱 원본: shared/wfpack.mjs (TYPES 7개 · SKILL_ID · SKILL_REPO · checkSkill · README_MAX) · server/wfcommunity.mjs

-- 1) 작업 유형 7개 (지금 5 + 디자인·영상)
alter table public.workflows drop constraint if exists types_known;
alter table public.workflows add constraint types_known check (types <@ array['research', 'marketing', 'sales', 'ops', 'dev', 'design', 'video']::text[]);

-- 2) skill 표: 주인이 등록 (관리자 키로만 씀 = 쓰기 규칙 없음). 읽기 = 공개된 것 누구나
--    id 'skill.<이름>' · repo 'owner/repo' (겹침 금지) · ref = 등록한 커밋 40자 (설치는 이 판으로 고정) · plugin = 저장소 안 플러그인 이름
--    stars = GitHub 값의 사본 (stars_at = 읽은 때, 고치는 곳 = 등록 도구 하나) · readme = workflow와 같은 md
create table if not exists public.skills (
  id text primary key check (id ~ '^skill\.[a-z0-9]+(-[a-z0-9]+)*$' and char_length(id) <= 80),
  repo text not null unique check (repo ~ '^[a-z0-9][a-z0-9-]{0,38}/[a-z0-9._-]{1,100}$'),
  ref text not null check (ref ~ '^[0-9a-f]{40}$'),
  plugin text not null check (char_length(plugin) between 1 and 80),
  title text not null check (char_length(title) between 1 and 40),
  summary text not null default '' check (char_length(summary) <= 120),
  types text[] not null default '{}' check (types <@ array['research', 'marketing', 'sales', 'ops', 'dev', 'design', 'video']::text[]),
  readme text not null default '' check (octet_length(readme) <= 204800),
  stars int not null default 0,
  stars_at timestamptz,
  likes int not null default 0,
  tries int not null default 0,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists skills_list on public.skills (status, likes desc, created_at desc);
alter table public.skills enable row level security;
drop policy if exists "공개된 skill 읽기" on public.skills;
create policy "공개된 skill 읽기" on public.skills for select to anon, authenticated using (status = 'approved');
grant select on public.skills to anon, authenticated;

-- 3) skill 좋아요: likes 표와 같은 모양 (한 사람 한 skill에 하나, 익명 기기 포함)
create table if not exists public.skill_likes (
  skill_id text not null references public.skills(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (skill_id, user_id)
);
alter table public.skill_likes enable row level security;
drop policy if exists "내 skill 좋아요 읽기" on public.skill_likes;
create policy "내 skill 좋아요 읽기" on public.skill_likes for select to authenticated using (user_id = auth.uid());
drop policy if exists "공개된 skill에 좋아요" on public.skill_likes;
create policy "공개된 skill에 좋아요" on public.skill_likes for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.skills s where s.id = skill_id and s.status = 'approved'));
drop policy if exists "내 skill 좋아요 취소" on public.skill_likes;
create policy "내 skill 좋아요 취소" on public.skill_likes for delete to authenticated using (user_id = auth.uid());
grant select, insert, delete on public.skill_likes to authenticated;

create or replace function public.skill_likes_count() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then update public.skills set likes = likes + 1 where id = new.skill_id;
  elsif tg_op = 'DELETE' then update public.skills set likes = greatest(likes - 1, 0) where id = old.skill_id;
  end if;
  return null;
end $$;
revoke execute on function public.skill_likes_count() from public, anon, authenticated;
drop trigger if exists skill_likes_count on public.skill_likes;
create trigger skill_likes_count after insert or delete on public.skill_likes for each row execute function public.skill_likes_count();

-- 4) 설치 횟수: 앱이 [설치]를 끝낼 때마다 +1 (wf_tried와 같은 모양, 공개된 것만, 로그인 없이)
create or replace function public.skill_tried(sk_id text) returns void language sql security definer set search_path = '' as $$
  update public.skills set tries = tries + 1 where id = sk_id and status = 'approved';
$$;
revoke execute on function public.skill_tried(text) from public;
grant execute on function public.skill_tried(text) to anon, authenticated;

-- 확인 (실행 뒤)
-- select pg_get_constraintdef(oid) from pg_constraint where conname = 'types_known';                    -- 7개 키
-- select column_name from information_schema.columns where table_name = 'skills' order by ordinal_position; -- id … updated_at 15칸
-- select policyname, cmd from pg_policies where tablename in ('skills', 'skill_likes') order by 1;        -- 읽기 1 + 좋아요 3
-- select proname from pg_proc where proname in ('skill_tried', 'skill_likes_count');                     -- 2줄
-- select count(*) from public.workflows;                                                                 -- 실행 전과 같음
