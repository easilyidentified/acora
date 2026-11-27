-- Acora Community 서버 (Supabase, 11-27). 대시보드 → SQL Editor에서 한 번 실행
-- 서버에는 Community에 올린 workflow와 좋아요만 둠. 대화·agent·파일·실행은 모두 사용자 PC (docs/specs/community-server-v0.md)
-- 권한 = 행 보안 규칙(RLS). 앱에는 공개 키(anon)만 들어감. 검수(승인)는 대시보드 Table Editor에서 status를 'approved'로 (관리자 권한)

-- 1) workflow: 올리면 검수 대기(pending) → 관리자가 approved / rejected
create table if not exists public.workflows (
  id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*(\.[a-z0-9]+(-[a-z0-9]+)*)+$' and id !~ '^acora\.' and char_length(id) <= 80),
  version text not null default '1.0.0' check (version ~ '^\d{1,6}\.\d{1,6}\.\d{1,6}$'),
  title text not null check (char_length(title) between 1 and 40),
  summary text not null default '' check (char_length(summary) <= 120),
  industries text[] not null default '{}' check (cardinality(industries) <= 8),
  time_min int not null check (time_min between 1 and 600),
  time_max int not null check (time_max between 1 and 600 and time_max >= time_min),
  unit text not null default '' check (char_length(unit) <= 20),
  setup text[] not null default '{}' check (cardinality(setup) <= 5),
  pack jsonb not null check (octet_length(pack::text) <= 262144),      -- workflow.json 그대로 (shared/wfpack.mjs 규격, 앱이 받을 때 다시 검사)
  author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  author_name text not null default '' check (char_length(author_name) <= 40),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed boolean not null default false,                              -- '검수됨' 표시 (관리자가 내용 확인)
  review_note text not null default '' check (char_length(review_note) <= 300),
  likes int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists workflows_list on public.workflows (status, likes desc, created_at desc);
alter table public.workflows enable row level security;

drop policy if exists "공개된 것은 누구나 읽음" on public.workflows;
create policy "공개된 것은 누구나 읽음" on public.workflows for select using (status = 'approved');
drop policy if exists "내가 올린 것은 내가 읽음" on public.workflows;
create policy "내가 올린 것은 내가 읽음" on public.workflows for select to authenticated using (author_id = auth.uid());
drop policy if exists "이메일 로그인한 사람만 올림" on public.workflows;
create policy "이메일 로그인한 사람만 올림" on public.workflows for insert to authenticated
  with check (author_id = auth.uid() and status = 'pending' and reviewed = false and likes = 0 and review_note = ''
    and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false);
drop policy if exists "내 것 고치기" on public.workflows;
create policy "내 것 고치기" on public.workflows for update to authenticated using (author_id = auth.uid()) with check (author_id = auth.uid());
drop policy if exists "내 것 지우기" on public.workflows;
create policy "내 것 지우기" on public.workflows for delete to authenticated using (author_id = auth.uid());

-- 작성자가 고치면 다시 검수 대기 · 검수·좋아요·작성자 칸은 못 바꿈 (관리자·좋아요 집계는 current_user가 authenticated가 아님)
create or replace function public.workflows_guard() returns trigger language plpgsql as $$
begin
  if current_user = 'authenticated' then
    new.id := old.id; new.author_id := old.author_id; new.created_at := old.created_at; new.likes := old.likes;
    new.status := 'pending'; new.reviewed := false; new.review_note := '';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists workflows_guard on public.workflows;
create trigger workflows_guard before update on public.workflows for each row execute function public.workflows_guard();

-- 2) 좋아요: 한 사람(익명 기기 포함) 한 workflow에 하나
create table if not exists public.likes (
  workflow_id text not null references public.workflows(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (workflow_id, user_id)
);
alter table public.likes enable row level security;
drop policy if exists "내 좋아요 읽기" on public.likes;
create policy "내 좋아요 읽기" on public.likes for select to authenticated using (user_id = auth.uid());
drop policy if exists "공개된 것에 좋아요" on public.likes;
create policy "공개된 것에 좋아요" on public.likes for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.workflows w where w.id = workflow_id and w.status = 'approved'));
drop policy if exists "내 좋아요 취소" on public.likes;
create policy "내 좋아요 취소" on public.likes for delete to authenticated using (user_id = auth.uid());

-- 좋아요 수 집계 (함수 주인 권한으로 실행 → 위 guard에 안 걸림)
create or replace function public.likes_count() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then update public.workflows set likes = likes + 1 where id = new.workflow_id;
  elsif tg_op = 'DELETE' then update public.workflows set likes = greatest(likes - 1, 0) where id = old.workflow_id;
  end if;
  return null;
end $$;
drop trigger if exists likes_count on public.likes;
create trigger likes_count after insert or delete on public.likes for each row execute function public.likes_count();

-- 3) Data API 권한 (11-27: 프로젝트를 'Grant API access to new tables automatically' 끄고 만들어서 직접 줌. 실제로 무엇을 할 수 있는지는 위 행 보안 규칙이 정함)
grant usage on schema public to anon, authenticated;
grant select on public.workflows to anon, authenticated;
grant insert, update, delete on public.workflows to authenticated;
grant select, insert, delete on public.likes to authenticated;
