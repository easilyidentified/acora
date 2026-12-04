-- Workflows 하나 · 소개 글 · 올리기 (v7, 2026-12-03, docs/specs/next-build-v7.md W16). 대시보드 → SQL Editor에서 002_security.sql 다음에 한 번 실행
-- 다시 실행해도 됨 (if exists / or replace / on conflict). 앱 원본: shared/wfpack.mjs (TYPES · README_MAX · PACK_MAX · WF_FILES) · server/wfcommunity.mjs
-- 0.3.8 앱 목록 조회가 industries·time_max·step_names를 고르므로 세 칸은 지우지 않음 (새 앱은 안 씀)

-- 1) 기존 workflow 모두 지움 (12-03 결정: 옛 꾸러미 형식은 새 앱이 읽지 않음). 좋아요는 on delete cascade로 같이 지워짐
delete from public.workflows;

-- 2) 작업 유형 (업종 대신): 5개 키만
alter table public.workflows add column if not exists types text[] not null default '{}';
alter table public.workflows drop constraint if exists types_known;
alter table public.workflows add constraint types_known check (types <@ array['research', 'marketing', 'sales', 'ops', 'dev']::text[]);

-- 3) 카드 지도 (노드 id·kind·pos + 화살표, 글 없음)
alter table public.workflows add column if not exists map jsonb not null default '{"nodes":[],"edges":[]}'::jsonb;
alter table public.workflows drop constraint if exists map_small;
alter table public.workflows add constraint map_small check (octet_length(map::text) <= 16384);

-- 4) 시간 한 값: time_min = 분 하나 또는 null(요청에 따라 다름). time_max는 새 앱이 안 씀 → null 허용
alter table public.workflows alter column time_min drop not null;
alter table public.workflows alter column time_max drop not null;

-- 5) 써 본 횟수: 앱이 바로 써보기로 시작할 때마다 +1 (로그인 없이, 공개된 것만). 행 직접 고치기는 002에서 막혀 있으므로 함수로만
alter table public.workflows add column if not exists tries int not null default 0;
create or replace function public.wf_tried(wf_id text) returns void language sql security definer set search_path = '' as $$
  update public.workflows set tries = tries + 1 where id = wf_id and status = 'approved';
$$;
revoke execute on function public.wf_tried(text) from public;
grant execute on function public.wf_tried(text) to anon, authenticated;

-- 6) 올릴 때 서버가 정하는 칸에 tries 더함 (002 insert guard를 같은 내용 + tries로 다시 만듦)
create or replace function public.workflows_insert_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.author_id := auth.uid(); new.status := 'pending'; new.reviewed := false; new.review_note := ''; new.likes := 0; new.tries := 0;
    new.created_at := now(); new.updated_at := now();
    if (select count(*) from public.workflows w where w.author_id = auth.uid() and w.status = 'pending') >= 3 then
      raise exception '검수 대기 중인 workflow가 3개예요';
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.workflows_insert_guard() from public, anon, authenticated;

-- 7) 꾸러미 크기 상한 64KB → 1MB (소개 글 readme ≤ 200KB 포함)
alter table public.workflows drop constraint if exists pack_small;
alter table public.workflows add constraint pack_small check (octet_length(pack::text) <= 1048576);

-- 8) 소개 글 그림·첨부 = Storage 버킷 wf-media (읽기 공개 · 쓰기 = 로그인한 사람의 자기 폴더 <사용자 id>/… · 10MB · 그림·pdf·xlsx·csv·docx·pptx, zip 없음)
--    앱 주소 community:<사용자 id>/<꾸러미 id>/<n>.<확장자> → 앱 서버가 받아 흘려보냄 (화면은 Supabase를 직접 부르지 않음)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('wf-media', 'wf-media', true, 10485760, array['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf', 'text/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
-- 읽기 = 공개 버킷 주소(/storage/v1/object/public/wf-media/…)로만 (목록 보기 규칙은 만들지 않음)
drop policy if exists "wf-media 내 폴더에 올림" on storage.objects;
create policy "wf-media 내 폴더에 올림" on storage.objects for insert to authenticated
  with check (bucket_id = 'wf-media' and (storage.foldername(name))[1] = auth.uid()::text
    and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false);
drop policy if exists "wf-media 내 것 지우기" on storage.objects;
create policy "wf-media 내 것 지우기" on storage.objects for delete to authenticated using (bucket_id = 'wf-media' and (storage.foldername(name))[1] = auth.uid()::text);

-- 9) Data API 권한 (새 칸·함수)
grant select on public.workflows to anon, authenticated;

-- 확인 (실행 뒤)
-- select column_name, is_nullable from information_schema.columns where table_name = 'workflows' and column_name in ('types', 'map', 'time_min', 'time_max', 'tries');
-- select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'wf-media';
