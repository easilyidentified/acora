-- 올린 workflow 고치기 (v19 U10, 2026-12-12). 대시보드 → SQL Editor에서 007 다음에 한 번 실행. 다시 실행해도 됨 (or replace / if exists)
-- 바뀌는 것
--   1) 내가 올린 workflow를 고칠 수 있음. 고치면 무조건 검수 대기(pending)로 돌아감 = 다시 검수 (공개 목록에서 빠짐: 읽기 규칙이 approved만 보여 줌)
--      11-27에 고치기를 막은 이유(002: 검수 중 바꿔치기)는 '고치면 다시 검수'로 없어짐. 작성자·좋아요·써 본 수·만든 때는 사용자가 못 바꿈 (좋아요·써 본 수는 그대로 남음)
--   2) 검수 대기 1인 3개 제한 없앰 (002·003·004·006의 workflows_insert_guard에서 그 줄만 뺌)
-- 지우기(schema.sql "내 것 지우기") · 첨부 지우기(003 "wf-media 내 것 지우기")는 이미 됨

-- 1) 고치기: 이메일 로그인한 작성자만 자기 행을
drop policy if exists "내 것 고치기" on public.workflows;
create policy "내 것 고치기" on public.workflows for update to authenticated
  using (author_id = auth.uid() and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false)
  with check (author_id = auth.uid());
grant update on public.workflows to authenticated;

-- 사용자가 고칠 때: 서버가 정하는 칸은 옛 값 그대로 · 상태는 검수 대기 · 번역은 비움 (글이 바뀌었으니 다시 번역, push_tr)
-- 관리자(대시보드)·집계 함수(likes_count · wf_tried · push_tr = security definer)는 current_user가 authenticated·anon이 아니라 그대로 지나감
create or replace function public.workflows_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.id := old.id; new.author_id := old.author_id; new.created_at := old.created_at; new.likes := old.likes; new.tries := old.tries;
    new.status := 'pending'; new.reviewed := false; new.review_note := '';
    new.tr := '{}'::jsonb; new.tr_readme := '{}'::jsonb;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists workflows_guard on public.workflows;
create trigger workflows_guard before update on public.workflows for each row execute function public.workflows_guard();
revoke execute on function public.workflows_guard() from public, anon, authenticated;

-- 2) 올릴 때: 006과 같은 내용에서 '검수 대기 3개' 줄만 뺌
create or replace function public.workflows_insert_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.author_id := auth.uid(); new.status := 'pending'; new.reviewed := false; new.review_note := ''; new.likes := 0; new.tries := 0;
    new.created_at := now(); new.updated_at := now();
    new.tr := '{}'::jsonb; new.tr_readme := '{}'::jsonb;
    if not exists (select 1 from public.profiles p where p.id = auth.uid()) then
      raise exception '닉네임을 먼저 정해 주세요';
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.workflows_insert_guard() from public, anon, authenticated;
notify pgrst, 'reload schema';

-- 확인 (실행 뒤)
-- select policyname, cmd from pg_policies where tablename = 'workflows' order by 1;   -- 고치기(UPDATE) 줄이 있어야 함
-- select has_table_privilege('authenticated', 'public.workflows', 'update');            -- true
-- 검수할 때 (002 맨 아래 질의 그대로): 고친 글도 pending으로 올라오므로 같은 방법으로 읽고 승인
