-- Community 보안 보강 (2026-11-27, 공개 전 점검 M5). 대시보드 → SQL Editor에서 schema.sql 다음에 한 번 실행
-- 다시 실행해도 됨 (if exists / or replace). 기존 행이 새 조건을 어기면 실패 → 먼저 맨 아래 '확인' 질의로 보고 고치거나 지움

-- 1) 카드용 단계 이름 칸 (앱 목록은 꾸러미 전체 대신 이 칸만 받음)
alter table public.workflows add column if not exists step_names text[] not null default '{}';
update public.workflows set step_names = coalesce((select array_agg(coalesce(n->>'name', '단계')) from jsonb_array_elements(pack->'plan'->'nodes') n where coalesce(n->>'kind', 'step') <> 'branch'), '{}')
  where step_names = '{}';

-- 2) 올린 뒤 고치기 없음 (검수 중 바꿔치기 방지). 고치려면 지우고 새로 올림
drop policy if exists "내 것 고치기" on public.workflows;
revoke update on public.workflows from authenticated, anon;

-- 3) 올릴 때 서버가 정하는 칸은 강제 + 검수 대기는 1인 3개까지
create or replace function public.workflows_insert_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.author_id := auth.uid(); new.status := 'pending'; new.reviewed := false; new.review_note := ''; new.likes := 0;
    new.created_at := now(); new.updated_at := now();
    if (select count(*) from public.workflows w where w.author_id = auth.uid() and w.status = 'pending') >= 3 then
      raise exception '검수 대기 중인 workflow가 3개예요';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists workflows_insert_guard on public.workflows;
create trigger workflows_insert_guard before insert on public.workflows for each row execute function public.workflows_insert_guard();

-- 4) 꾸러미 크기 상한 축소 (256KB → 64KB) · 앱이 정하는 칸은 꾸러미에 못 넣음 · 작성자 이름 사칭 금지
alter table public.workflows drop constraint if exists pack_small;
alter table public.workflows add constraint pack_small check (octet_length(pack::text) <= 65536);
alter table public.workflows drop constraint if exists pack_no_extra;
alter table public.workflows add constraint pack_no_extra check (not (pack ?| array['rec', 'rank', 'official']));
alter table public.workflows drop constraint if exists author_name_not_official;
alter table public.workflows add constraint author_name_not_official check (author_name !~* '(acora|아코라|공식|official|anthropic|claude)');

-- 5) 함수 다듬기 (직접 호출 막기, 검색 경로 고정)
alter function public.likes_count() set search_path = '';
revoke execute on function public.likes_count(), public.workflows_guard(), public.workflows_insert_guard() from public, anon, authenticated;

-- 검수할 때: 대기 글 전체를 펼쳐 읽기 → 읽은 내용 그대로일 때만 승인 (sum = 읽을 때 나온 값)
-- select w.id, md5(w.pack::text) as sum, n->>'name' as step, i->>'type' as type, i->>'text' as text
--   from public.workflows w, jsonb_array_elements(w.pack->'plan'->'nodes') n, jsonb_array_elements(n->'items') i
--   where w.status = 'pending' order by w.created_at;
-- select id, pack->'result'->>'ex' as result_example from public.workflows where status = 'pending';
-- update public.workflows set status = 'approved', reviewed = true where id = '<id>' and md5(pack::text) = '<sum>';

-- 확인 (실행 전): 새 조건에 걸리는 기존 행
-- select id, octet_length(pack::text) as size, pack ?| array['rec','rank','official'] as extra, author_name from public.workflows
--   where octet_length(pack::text) > 65536 or pack ?| array['rec','rank','official'] or author_name ~* '(acora|아코라|공식|official|anthropic|claude)';
