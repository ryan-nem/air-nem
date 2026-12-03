-- Air Nem: initial schema
-- Family-only flight log with invite-only access and two roles.
--   owner  : first person to sign in. Can invite/remove people.
--   editor : can add/edit flights, kids and photos.
--   viewer : read-only.

-- ───────────────────────── helpers ─────────────────────────
create or replace function public.current_email()
returns text language sql stable as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''))
$$;

-- ───────────────────────── members ─────────────────────────
create table if not exists public.members (
  email      text primary key check (email = lower(email)),
  role       text not null check (role in ('owner','editor','viewer')),
  name       text,
  added_at   timestamptz not null default now()
);

create or replace function public.my_role()
returns text language sql stable security definer set search_path = public as $$
  select role from public.members where email = public.current_email()
$$;

create or replace function public.is_member()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members where email = public.current_email())
$$;

create or replace function public.is_editor()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members
                 where email = public.current_email() and role in ('owner','editor'))
$$;

create or replace function public.is_owner()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members
                 where email = public.current_email() and role = 'owner')
$$;

-- The very first signed-in person becomes the owner. After that, invite only.
create or replace function public.claim_owner()
returns text language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.current_email() = '' then
    return null;
  end if;
  if not exists (select 1 from public.members) then
    insert into public.members(email, role) values (public.current_email(), 'owner');
  end if;
  return public.my_role();
end $$;

revoke all on function public.claim_owner() from anon;
grant execute on function public.claim_owner() to authenticated;

-- ───────────────────────── data ─────────────────────────
create table if not exists public.kids (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  color      text not null default '#FFB547',
  birthdate  date,
  sort       int  not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.airports (
  code text primary key check (code = upper(code)),
  name text,
  city text,
  lat  double precision not null,
  lon  double precision not null
);

create table if not exists public.flights (
  id            uuid primary key default gen_random_uuid(),
  flight_date   date not null,
  origin        text not null check (origin = upper(origin)),
  destination   text not null check (destination = upper(destination)),
  airline       text,
  flight_number text,
  seat          text,
  notes         text,
  kid_ids       uuid[] not null default '{}',
  duration_min  int,
  created_by    uuid default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists flights_date_idx on public.flights (flight_date desc);

create table if not exists public.photos (
  id         uuid primary key default gen_random_uuid(),
  flight_id  uuid not null references public.flights(id) on delete cascade,
  path       text not null,
  thumb_path text not null,
  caption    text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists photos_flight_idx on public.photos (flight_id);

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists flights_touch on public.flights;
create trigger flights_touch before update on public.flights
  for each row execute function public.touch_updated_at();

-- ───────────────────────── row level security ─────────────────────────
alter table public.members  enable row level security;
alter table public.kids     enable row level security;
alter table public.airports enable row level security;
alter table public.flights  enable row level security;
alter table public.photos   enable row level security;

-- members: everyone in the family can see the list; only the owner manages it
drop policy if exists members_read  on public.members;
drop policy if exists members_write on public.members;
create policy members_read  on public.members for select to authenticated using (public.is_member());
create policy members_write on public.members for all    to authenticated
  using (public.is_owner()) with check (public.is_owner());

-- kids / airports / flights / photos: members read, editors write
do $$
declare t text;
begin
  foreach t in array array['kids','airports','flights','photos'] loop
    execute format('drop policy if exists %I_read  on public.%I', t, t);
    execute format('drop policy if exists %I_write on public.%I', t, t);
    execute format('create policy %I_read  on public.%I for select to authenticated using (public.is_member())', t, t);
    execute format('create policy %I_write on public.%I for all to authenticated using (public.is_editor()) with check (public.is_editor())', t, t);
  end loop;
end $$;

-- ───────────────────────── photo storage (private) ─────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('flight-photos', 'flight-photos', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists "air-nem photos read"   on storage.objects;
drop policy if exists "air-nem photos insert" on storage.objects;
drop policy if exists "air-nem photos update" on storage.objects;
drop policy if exists "air-nem photos delete" on storage.objects;

create policy "air-nem photos read" on storage.objects for select to authenticated
  using (bucket_id = 'flight-photos' and public.is_member());
create policy "air-nem photos insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'flight-photos' and public.is_editor());
create policy "air-nem photos update" on storage.objects for update to authenticated
  using (bucket_id = 'flight-photos' and public.is_editor());
create policy "air-nem photos delete" on storage.objects for delete to authenticated
  using (bucket_id = 'flight-photos' and public.is_editor());

-- ───────────────────────── keep-alive ping target ─────────────────────────
-- A tiny public function the weekly GitHub Action calls so the free project
-- never pauses. Returns nothing sensitive.
create or replace function public.ping()
returns text language sql stable as $$ select 'pong'::text $$;
grant execute on function public.ping() to anon;
