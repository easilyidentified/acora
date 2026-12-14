-- 훅 시작 (노드 v2 N5, 2026-12-13, docs/specs/hook-start-v0.md). 대시보드 → SQL Editor에서 008 다음에 한 번 실행. 다시 실행해도 됨 (if not exists / or replace)
-- 길: 노션 webhook → Edge Function notion-hook(?k=열쇠) → hook_signals 한 행 → 그 사람의 Acora(PC)가 20초마다 읽고 지움
--   hook_links  = 사람(기기 신원, 익명 포함)마다 받는 열쇠 하나. 열쇠가 든 주소 = 비밀. notion_secret = 노션이 처음 보낸 verification_token (서명 확인 키, 처음 한 번만 적힘)
--   hook_signals = 아직 PC가 안 읽은 신호. 행 넣기 = Edge Function(service_role)만. 읽기·지우기 = 그 사람만

create table if not exists public.hook_links (
  token uuid primary key default gen_random_uuid(),
  user_id uuid not null unique default auth.uid() references auth.users on delete cascade,
  notion_secret text,
  created_at timestamptz not null default now()
);
alter table public.hook_links enable row level security;
drop policy if exists "내 받는 주소 읽기" on public.hook_links;
create policy "내 받는 주소 읽기" on public.hook_links for select to authenticated using (user_id = auth.uid());
drop policy if exists "내 받는 주소 만들기" on public.hook_links;
create policy "내 받는 주소 만들기" on public.hook_links for insert to authenticated with check (user_id = auth.uid() and notion_secret is null);
drop policy if exists "내 받는 주소 지우기" on public.hook_links;
create policy "내 받는 주소 지우기" on public.hook_links for delete to authenticated using (user_id = auth.uid());
revoke all on public.hook_links from anon, authenticated; -- Supabase 기본 권한(모든 칸)을 걷고 필요한 칸만
grant select (token, user_id, created_at), insert (user_id), delete on public.hook_links to authenticated; -- notion_secret은 사람이 못 읽고 못 씀 (Edge Function만)

create table if not exists public.hook_signals (
  id bigint generated always as identity primary key,
  link uuid not null references public.hook_links(token) on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  event_id text not null,
  signal jsonb not null,
  created_at timestamptz not null default now(),
  unique (link, event_id)
);
create index if not exists hook_signals_user on public.hook_signals (user_id, id);
alter table public.hook_signals enable row level security;
drop policy if exists "내 신호 읽기" on public.hook_signals;
create policy "내 신호 읽기" on public.hook_signals for select to authenticated using (user_id = auth.uid());
drop policy if exists "내 신호 지우기" on public.hook_signals;
create policy "내 신호 지우기" on public.hook_signals for delete to authenticated using (user_id = auth.uid());
revoke all on public.hook_signals from anon, authenticated;
grant select, delete on public.hook_signals to authenticated;
