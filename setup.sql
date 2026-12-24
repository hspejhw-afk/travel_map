-- 여행 사진 지도: Supabase 설정
-- Supabase 화면의 SQL Editor에 전체를 붙여 넣고 한 번 실행합니다. 다시 실행해도 저장된 사진은 지워지지 않습니다.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- ---------- 표 ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null default '' check (char_length(name) <= 20)
);
create table if not exists public.maps (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 30),
  owner uuid not null references auth.users on delete cascade,
  personal boolean not null default false,
  code text unique,
  created_at timestamptz not null default now()
);
create unique index if not exists maps_one_personal on public.maps (owner) where personal;
create table if not exists public.members (
  map_id uuid not null references public.maps on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  primary key (map_id, user_id)
);
create index if not exists members_user on public.members (user_id);
create table if not exists public.cells (
  map_id uuid not null references public.maps on delete cascade,
  code text not null check (code ~ '^r[0-9]{5}$'),
  data jsonb not null check (pg_column_size(data) < 20000),
  updated_at timestamptz not null default now(),
  primary key (map_id, code)
);

-- ---------- 권한 확인 함수 ----------
create or replace function private.is_member(m uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members where map_id = m and user_id = (select auth.uid()));
$$;
create or replace function private.is_member_path(p text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members where map_id::text = split_part(p, '/', 1) and user_id = (select auth.uid()));
$$;
create or replace function private.knows(u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members a join public.members b using (map_id) where a.user_id = (select auth.uid()) and b.user_id = u);
$$;
create or replace function private.new_code() returns text
language sql volatile set search_path = '' as $$
  select replace(gen_random_uuid()::text, '-', '');
$$;
revoke all on all functions in schema private from public, anon;
grant execute on function private.is_member(uuid), private.is_member_path(text), private.knows(uuid) to authenticated;

-- ---------- 접근 규칙: 지도 구성원만 읽고 고칠 수 있음 ----------
alter table public.profiles enable row level security;
alter table public.maps enable row level security;
alter table public.members enable row level security;
alter table public.cells enable row level security;

revoke all on public.profiles, public.maps, public.members, public.cells from anon, authenticated;
grant select on public.profiles, public.maps, public.members, public.cells to authenticated;
grant delete on public.maps, public.members to authenticated;
grant insert, update, delete on public.cells to authenticated;

drop policy if exists "read known names" on public.profiles;
create policy "read known names" on public.profiles for select to authenticated using (id = (select auth.uid()) or private.knows(id));

drop policy if exists "read my maps" on public.maps;
create policy "read my maps" on public.maps for select to authenticated using (private.is_member(id));
drop policy if exists "owner deletes shared map" on public.maps;
create policy "owner deletes shared map" on public.maps for delete to authenticated using (owner = (select auth.uid()) and not personal);

drop policy if exists "read members" on public.members;
create policy "read members" on public.members for select to authenticated using (private.is_member(map_id));
-- 만든 사람은 다른 사람을 내보낼 수 있고, 다른 사람은 스스로 나갈 수 있음
drop policy if exists "leave or remove" on public.members;
create policy "leave or remove" on public.members for delete to authenticated using (
  exists (select 1 from public.maps m where m.id = map_id and m.owner <> user_id and (user_id = (select auth.uid()) or m.owner = (select auth.uid()))));

drop policy if exists "members use cells" on public.cells;
create policy "members use cells" on public.cells for all to authenticated using (private.is_member(map_id)) with check (private.is_member(map_id));

-- ---------- 화면에서 부르는 함수 ----------
-- 처음 로그인하면 이름과 '내 지도'를 만들고 내 지도의 id를 돌려줌
create or replace function public.ensure_me() returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); m uuid;
begin
  if u is null then raise exception 'login required' using errcode = '28000'; end if;
  insert into public.profiles (id, name)
    select u, left(coalesce(raw_user_meta_data ->> 'name', ''), 20) from auth.users where id = u
    on conflict (id) do nothing;
  insert into public.maps (name, owner, personal) values ('내 지도', u, true) on conflict (owner) where personal do nothing;
  select id into m from public.maps where owner = u and personal;
  insert into public.members (map_id, user_id) values (m, u) on conflict do nothing;
  return m;
end $$;
create or replace function public.create_map(map_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); m uuid;
begin
  if u is null then raise exception 'login required' using errcode = '28000'; end if;
  insert into public.maps (name, owner, code) values (btrim(map_name), u, private.new_code()) returning id into m;
  insert into public.members (map_id, user_id) values (m, u);
  return m;
end $$;
create or replace function public.join_map(invite text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); m uuid;
begin
  if u is null then raise exception 'login required' using errcode = '28000'; end if;
  select id into m from public.maps where code = invite and not personal;
  if m is not null then insert into public.members (map_id, user_id) values (m, u) on conflict do nothing; end if;
  return m;
end $$;
-- 초대 링크를 새로 만들면 예전 링크로는 들어올 수 없음
create or replace function public.renew_code(map uuid) returns text
language sql security definer set search_path = '' as $$
  update public.maps set code = private.new_code() where id = map and owner = (select auth.uid()) and not personal returning code;
$$;
revoke all on function public.ensure_me(), public.create_map(text), public.join_map(text), public.renew_code(uuid) from public, anon;
grant execute on function public.ensure_me(), public.create_map(text), public.join_map(text), public.renew_code(uuid) to authenticated;

-- ---------- 사진 저장소: 비공개, '지도id/파일' 경로를 그 지도 구성원만 사용 ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('photos', 'photos', false, 5242880, array['image/jpeg'])
  on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "map photos read" on storage.objects;
create policy "map photos read" on storage.objects for select to authenticated using (bucket_id = 'photos' and private.is_member_path(name));
drop policy if exists "map photos add" on storage.objects;
create policy "map photos add" on storage.objects for insert to authenticated with check (bucket_id = 'photos' and private.is_member_path(name));
drop policy if exists "map photos delete" on storage.objects;
create policy "map photos delete" on storage.objects for delete to authenticated using (bucket_id = 'photos' and private.is_member_path(name));

-- ---------- 다른 기기에 바로 알리기 ----------
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'cells') then alter publication supabase_realtime add table public.cells; end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'maps') then alter publication supabase_realtime add table public.maps; end if;
end $$;
