-- Air Nem: wires new notifications to the `notify` Edge Function.
-- Run after 20261203180000_notifications.sql. Replaces the manual
-- "Database Webhook + secrets" setup: the webhook password and the
-- push (VAPID) keys are generated and kept inside the database, so
-- nobody has to copy secrets around.

create extension if not exists pg_net with schema extensions;

-- Server-only settings. RLS on with no policies, and no grants:
-- only the service role (used by the Edge Function) can read it.
create table if not exists public.app_settings (
  key   text primary key,
  value text not null
);
alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated;

insert into public.app_settings(key, value)
values ('webhook_secret', encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (key) do nothing;

-- every new notification → POST it to the notify function
create or replace function public.push_notification()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform net.http_post(
    url     := 'https://rlrhiorkdczmugpnspib.supabase.co/functions/v1/notify',
    body    := jsonb_build_object('type', 'INSERT', 'record', to_jsonb(new)),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-airnem-secret', (select value from public.app_settings where key = 'webhook_secret'))
  );
  return new;
end $$;
revoke execute on function public.push_notification() from public, anon, authenticated;

drop trigger if exists notifications_push on public.notifications;
create trigger notifications_push after insert on public.notifications
  for each row execute function public.push_notification();

-- helper/cron functions aren't for anonymous callers
revoke execute on function public.member_label(text) from public, anon;
revoke execute on function public.kid_names(uuid[]) from public, anon;
revoke execute on function public.daily_nudges() from public, anon, authenticated;
revoke execute on function public.claim_owner(), public.is_editor(), public.is_member(), public.is_owner(), public.my_role() from public, anon;
grant execute on function public.claim_owner(), public.is_editor(), public.is_member(), public.is_owner(), public.my_role() to authenticated;
revoke execute on function public.on_flight_added(), public.on_photo_added() from public, anon, authenticated;
alter function public.touch_updated_at() set search_path = public;
alter function public.current_email() set search_path = public;
alter function public.ping() set search_path = public;
