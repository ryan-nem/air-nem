-- Air Nem: read-only view + change fingerprint used by the monthly
-- Google Sheets backup (a scheduled Claude task). Not exposed to app users.
create or replace view public.flight_backup with (security_invoker = true) as
select f.flight_date as "Date",
       f.origin as "From",
       f.destination as "To",
       coalesce(f.airline, '') as "Airline",
       coalesce(f.flight_number, '') as "Flight",
       coalesce(f.seat, '') as "Seat",
       f.duration_min as "Minutes",
       coalesce((select string_agg(k.name, ' & ' order by k.sort) from public.kids k where k.id = any(f.kid_ids)), '') as "Boys",
       coalesce(f.notes, '') as "Notes",
       f.id::text as "Flight ID",
       f.created_at as "Added",
       f.updated_at as "Last edited"
from public.flights f;
revoke all on public.flight_backup from anon, authenticated;

create or replace function public.flight_backup_fingerprint()
returns text language sql stable set search_path = public as $$
  select md5(coalesce(string_agg(to_jsonb(b)::text, '|' order by b."Flight ID"), ''))
  from public.flight_backup b
$$;
revoke execute on function public.flight_backup_fingerprint() from public, anon, authenticated;
