-- 앱 언어대로 보이기 (v17, 2026-12-08, docs/specs/next-build-v17.md). 대시보드 → SQL Editor에서 005_community.sql(+ 운영도구 006_site·007_push_skills) 다음에 한 번 실행
-- 다시 실행해도 됨. 더하기만 함: 옛 앱(0.3.x)은 자기 칸만 골라 읽음 → 그대로 동작. 앱 배포보다 먼저 실행 (새 앱은 이 칸을 고름)
-- 앱 원본: shared/wftr.mjs (모양·고르기) · tools/i18n-fill.mjs (채우기)

-- 1) 번역 칸 둘 (원문 칸 title·summary·readme는 그대로, 원문 언어는 저장 안 함 = 칸마다 글에서 판정)
--    tr        = {"src": "<원문 지문>", "en": {"title": "..."}, "ko": {"summary": "..."}}  언어 키 = 그 언어가 아닌 원문 칸의 번역만
--    tr_readme = {"en": "<소개 글>"} 또는 {"ko": ...}   (목록은 tr만 읽음 → 가볍게, 패널만 tr_readme)
--    tr_readme 상한 1MB: 원문 readme 200KB(영어 1바이트/글자)를 한국어(3바이트/글자)로 옮기면 커짐 + JSON 이스케이프
alter table public.workflows add column if not exists tr jsonb not null default '{}'::jsonb;
alter table public.workflows add column if not exists tr_readme jsonb not null default '{}'::jsonb;
alter table public.skills add column if not exists tr jsonb not null default '{}'::jsonb;
alter table public.skills add column if not exists tr_readme jsonb not null default '{}'::jsonb;
alter table public.workflows drop constraint if exists tr_small;
alter table public.workflows add constraint tr_small check (octet_length(tr::text) <= 16384 and octet_length(tr_readme::text) <= 1048576);
alter table public.skills drop constraint if exists tr_small;
alter table public.skills add constraint tr_small check (octet_length(tr::text) <= 16384 and octet_length(tr_readme::text) <= 1048576);

-- 2) 사용자가 올릴 때 번역 칸은 비움 (insert 권한이 표 단위 → 막지 않으면 사용자가 번역 칸에 아무 글이나 넣음). 004 guard에 두 줄 더함, 나머지 그대로
create or replace function public.workflows_insert_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.author_id := auth.uid(); new.status := 'pending'; new.reviewed := false; new.review_note := ''; new.likes := 0; new.tries := 0;
    new.created_at := now(); new.updated_at := now();
    new.tr := '{}'::jsonb; new.tr_readme := '{}'::jsonb;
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

-- 3) 번역 넣기 함수: push_skills(007)와 같은 토큰(credentials/keys.env SKILL_PUSH_TOKEN, DB에는 sha256만). 번역 두 칸만 씀
--    kind = 'workflow' | 'skill' · rows = [{id, tr, tr_readme}] 60행까지 · 반환 = 고친 행 수
create or replace function public.push_tr(tok text, kind text, rows jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if tok is null or encode(sha256(convert_to(tok, 'UTF8')), 'hex') <> '7446c1968df923433f9cf21a03806c1e690d6080e763dc0ad0260924e0cf40da' then raise exception 'denied'; end if;
  if jsonb_typeof(rows) <> 'array' or jsonb_array_length(rows) > 60 then raise exception 'rows must be an array of at most 60'; end if;
  if kind = 'workflow' then
    update public.workflows w set tr = coalesce(r->'tr', '{}'::jsonb), tr_readme = coalesce(r->'tr_readme', '{}'::jsonb)
    from jsonb_array_elements(rows) r where w.id = r->>'id';
  elsif kind = 'skill' then
    update public.skills s set tr = coalesce(r->'tr', '{}'::jsonb), tr_readme = coalesce(r->'tr_readme', '{}'::jsonb)
    from jsonb_array_elements(rows) r where s.id = r->>'id';
  else raise exception 'kind must be workflow or skill'; end if;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.push_tr(text, text, jsonb) from public;
grant execute on function public.push_tr(text, text, jsonb) to anon;
notify pgrst, 'reload schema';

-- 확인: select id, tr->'src', jsonb_object_keys(tr_readme) from public.skills where tr <> '{}' limit 5;
