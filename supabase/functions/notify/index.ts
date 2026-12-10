// Air Nem push sender (Supabase Edge Function "notify").
// Called by the notifications_push trigger on INSERT into public.notifications.
// Sends an iPhone/Android/desktop push to every subscribed family member
// except the person who caused it.
//
// No manual secrets: the webhook password and the push (VAPID) key pair live
// in public.app_settings, which only the service role can read. The key pair
// is generated here on first use, so the private key never leaves Supabase.
// POST {"action":"setup"} (with the webhook header) returns the public key.
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';

const SUBJECT = 'mailto:ryan.nemethy@gmail.com';
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

let cache: Record<string, string> | null = null;
async function settings() {
  if (cache) return cache;
  const { data, error } = await db.from('app_settings').select('key, value');
  if (error) throw error;
  const s = Object.fromEntries((data ?? []).map((r) => [r.key, r.value]));
  if (!s.vapid_public || !s.vapid_private) {
    const k = webpush.generateVAPIDKeys();
    // ignoreDuplicates: if two calls race, the first pair wins
    await db.from('app_settings').upsert(
      [{ key: 'vapid_public', value: k.publicKey }, { key: 'vapid_private', value: k.privateKey }],
      { onConflict: 'key', ignoreDuplicates: true },
    );
    const again = await db.from('app_settings').select('key, value');
    Object.assign(s, Object.fromEntries((again.data ?? []).map((r) => [r.key, r.value])));
  }
  webpush.setVapidDetails(SUBJECT, s.vapid_public, s.vapid_private);
  return (cache = s);
}

Deno.serve(async (req) => {
  const s = await settings();
  if (!s.webhook_secret || req.headers.get('x-airnem-secret') !== s.webhook_secret) {
    return new Response('forbidden', { status: 403 });
  }
  const body = await req.json();
  if (body?.action === 'setup') return Response.json({ vapid_public: s.vapid_public });

  const n = body?.record;
  if (!n?.title) return new Response('no record', { status: 400 });

  let q = db.from('push_subscriptions').select('*');
  if (n.for_email) q = q.eq('email', n.for_email);
  if (n.actor_email) q = q.neq('email', n.actor_email);
  const { data: subs, error } = await q;
  if (error) return new Response(error.message, { status: 500 });

  const payload = JSON.stringify({ title: n.title, body: n.body ?? '', url: n.url ?? '', tag: n.flight_id ?? n.id });
  const gone: string[] = [];
  await Promise.all((subs ?? []).map(async (sub) => {
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, { TTL: 60 * 60 * 24 });
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) gone.push(sub.endpoint); // phone unsubscribed or app removed
      else console.error('push failed', code, (e as Error).message);
    }
  }));
  if (gone.length) await db.from('push_subscriptions').delete().in('endpoint', gone);
  return Response.json({ sent: (subs?.length ?? 0) - gone.length, removed: gone.length });
});
