-- Air Nem: notifications (in-app bell + iPhone push)
-- Every row in `notifications` shows in the bell, and a Database Webhook
-- sends it to the `notify` Edge Function, which pushes it to phones.

create table if not exists public.notifications (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  kind        text not null,                 -- flight_added | photos_added | trip_tomorrow | add_photos | tier_up
  title       text not null,
  body        text,
  url         text,                          -- where tapping goes, e.g. '#flight=<id>'
  flight_id   uuid references public.flights(id) on delete cascade,
  actor_email text,                          -- who caused it (they don't get pushed)
  for_email   text                           -- null = everyone in the family
);
create index if not exists notifications_created_idx on public.notifications (created_at desc);

create table if not exists public.push_subscriptions (
  endpoint   text primary key,
  email      text not null,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);

alter table public.notifications      enable row level security;
alter table public.push_subscriptions enable row level security;

drop policy if exists notifications_read on public.notifications;
create policy notifications_read on public.notifications for select to authenticated
  using (public.is_member() and (for_email is null or for_email = public.current_email()));

drop policy if exists push_own on public.push_subscriptions;
create policy push_own on public.push_subscriptions for all to authenticated
  using (email = public.current_email())
  with check (email = public.current_email() and public.is_member());

-- who's who, for friendly wording ("Ari logged a flight")
create or replace function public.member_label(e text)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select nullif(m.name, '') from public.members m where m.email = e), split_part(e, '@', 1))
$$;

create or replace function public.kid_names(ids uuid[])
returns text language sql stable security definer set search_path = public as $$
  select coalesce(string_agg(name, ' & ' order by sort), 'the boys') from public.kids where id = any(ids)
$$;

-- new flight → tell the rest of the family
create or replace function public.on_flight_added()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications(kind, title, body, url, flight_id, actor_email)
  values ('flight_added',
          new.origin || ' → ' || new.destination || ' added ✈︎',
          public.member_label(public.current_email()) || ' logged ' || public.kid_names(new.kid_ids)
            || '''s flight on ' || to_char(new.flight_date, 'Mon FMDD, YYYY') || '.',
          '#flight=' || new.id, new.id, public.current_email());
  return new;
end $$;
drop trigger if exists flights_notify on public.flights;
create trigger flights_notify after insert on public.flights
  for each row execute function public.on_flight_added();

-- new photos → one notification per flight per 15 minutes (not one per photo)
create or replace function public.on_photo_added()
returns trigger language plpgsql security definer set search_path = public as $$
declare f public.flights;
begin
  if exists (select 1 from public.notifications where kind = 'photos_added' and flight_id = new.flight_id
             and created_at > now() - interval '15 minutes') then
    return new;
  end if;
  select * into f from public.flights where id = new.flight_id;
  insert into public.notifications(kind, title, body, url, flight_id, actor_email)
  values ('photos_added', 'New photos 📸',
          public.member_label(public.current_email()) || ' added photos to ' || f.origin || ' → ' || f.destination || '.',
          '#flight=' || f.id, f.id, public.current_email());
  return new;
end $$;
drop trigger if exists photos_notify on public.photos;
create trigger photos_notify after insert on public.photos
  for each row execute function public.on_photo_added();

-- daily nudges (runs every evening, Denver time)
create or replace function public.daily_nudges()
returns void language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'America/Denver')::date;
begin
  -- trip tomorrow
  insert into public.notifications(kind, title, body, url, flight_id)
  select 'trip_tomorrow', 'Wheels up tomorrow 🧳',
         public.kid_names(f.kid_ids) || ' fly ' || f.origin || ' → ' || f.destination || ' tomorrow.',
         '#flight=' || f.id, f.id
  from public.flights f
  where f.flight_date = d + 1
    and not exists (select 1 from public.notifications n where n.kind = 'trip_tomorrow' and n.flight_id = f.id);

  -- flew today, no photos yet
  insert into public.notifications(kind, title, body, url, flight_id)
  select 'add_photos', 'Landed! Add today’s photos?',
         'Snap any pictures from ' || f.origin || ' → ' || f.destination || ' into the logbook.',
         '#flight=' || f.id, f.id
  from public.flights f
  where f.flight_date = d
    and not exists (select 1 from public.photos p where p.flight_id = f.id)
    and not exists (select 1 from public.notifications n where n.kind = 'add_photos' and n.flight_id = f.id);
end $$;

create extension if not exists pg_cron;
select cron.unschedule('airnem-daily-nudges') where exists (select 1 from cron.job where jobname = 'airnem-daily-nudges');
select cron.schedule('airnem-daily-nudges', '0 2 * * *', 'select public.daily_nudges()');  -- ~7pm Denver
