// Air Nem push sender (Supabase Edge Function "notify").
// Called by a Database Webhook on INSERT into public.notifications.
// Sends an iPhone/Android/desktop push to every subscribed family member
// except the person who caused it.
//
// Secrets (Edge Functions → Secrets): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY,
// VAPID_SUBJECT (mailto:you@example.com), WEBHOOK_SECRET.
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';

const env = (k: string) => Deno.env.get(k) ?? '';
webpush.setVapidDetails(env('VAPID_SUBJECT') || 'mailto:airnem@example.com', env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY'));
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

Deno.serve(async (req) => {
  if (req.headers.get('x-airnem-secret') !== env('WEBHOOK_SECRET')) return new Response('forbidden', { status: 403 });
  const { record: n } = await req.json();
  if (!n?.title) return new Response('no record', { status: 400 });

  let q = db.from('push_subscriptions').select('*');
  if (n.for_email) q = q.eq('email', n.for_email);
  if (n.actor_email) q = q.neq('email', n.actor_email);
  const { data: subs, error } = await q;
  if (error) return new Response(error.message, { status: 500 });

  const payload = JSON.stringify({ title: n.title, body: n.body ?? '', url: n.url ?? '', tag: n.flight_id ?? n.id });
  const gone: string[] = [];
  await Promise.all((subs ?? []).map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 24 });
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) gone.push(s.endpoint); // phone unsubscribed or app removed
      else console.error('push failed', code, (e as Error).message);
    }
  }));
  if (gone.length) await db.from('push_subscriptions').delete().in('endpoint', gone);
  return Response.json({ sent: (subs?.length ?? 0) - gone.length, removed: gone.length });
});
