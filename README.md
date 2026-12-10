# ✈︎ Air Nem

The Nemethy family flight log: every flight the boys take, on a route map, in a logbook with photos, with frequent-flyer tiers and stats.

- **Fast:** the app is stored on your phone and opens immediately. Data syncs from Supabase in the background.
- **No build step:** plain HTML/CSS/JS. Edit any file on GitHub (from your phone, too), commit, and the change is live about a minute later.
- **Private:** invite-only sign-in. Database rules control who can see or change anything.

## Files

| File | What it is |
| --- | --- |
| `config.js` | Supabase URL + anon key, home airport |
| `js/app.js` | The whole app: screens, charts, map, photos |
| `js/airports.js` | Built-in airport list (code, city, lat/lon) |
| `styles.css` | Look and feel (colors at the top) |
| `sw.js` | Offline caching: makes the app open instantly |
| `supabase/migrations/` | Database tables + security rules |
| `.github/workflows/keep-alive.yml` | Pings Supabase twice a week so the free plan never pauses |

## One-time setup

1. **Database:** Supabase → SQL Editor → paste all of `supabase/migrations/20261203170000_init.sql` → Run, then do the same with `20261210170000_grants.sql` (newer projects need it for table access). Both are safe to run more than once.
2. **Sign-in:** Supabase → Authentication → Sign In / Providers → **Email**. Keep Email enabled and turn **off** "Confirm email". Air Nem uses email + password, so it never has to send sign-in emails. On the free plan, Supabase only sends email to your own team and won't let you edit the templates without a custom email sender.
3. **Keys:** Supabase → Project Settings → API. Copy the **Project URL** and the **anon / publishable** key into `config.js` and commit.
4. **Hosting:** GitHub repo → Settings → Pages → Source: *Deploy from a branch* → `main` / `(root)` → Save. The app will be at `https://ryan-nem.github.io/air-nem/`.
5. **Install:** open that link in Safari → Share → **Add to Home Screen**.
6. **First sign-in:** tap *First time? Create your password*. The first account created becomes the **owner**. Then go to Crew to add the boys and invite family.

## Notifications (🔔 bell + iPhone push)

The app sends a push and shows an item in the bell when someone adds a flight or photos, the evening before a trip, and on the evening of a flight with no photos yet. The app icon also gets a red badge.

Server side is already set up (Dec 2026). To rebuild it on a fresh project:

1. **SQL:** run, in order, `20261203180000_notifications.sql`, `20261210170000_grants.sql` and `20261210180000_push_wiring.sql`. The last one enables `pg_net`, creates the server-only `app_settings` table with a random webhook password, and adds a trigger that posts every new notification to `notify` (no dashboard webhook or secrets needed). If the project URL changes, update it in `push_notification()`.
2. **Sender:** deploy `supabase/functions/notify/index.ts` as `notify` with "Verify JWT" **off** (the webhook password protects it).
3. **Push keys:** call the function once with `{"action":"setup"}` and the `x-airnem-secret` header. It generates the VAPID key pair inside Supabase and returns the **public** key; put that in `config.js`. The private key never leaves the database.
4. **On each phone:** open Air Nem **from the Home Screen** → 🔔 → *Turn on iPhone notifications*. iPhone needs iOS 16.4 or later.

The daily email check (a scheduled Claude task) also adds a `confirm_flight` notification for each flight it finds, so its alerts arrive through Air Nem.

## Importing Flightradar24 history

my.flightradar24.com → Settings → Export → **Download CSV**. In Air Nem: Crew → **Import from Flightradar24 (CSV)**. You'll see a preview where you pick which boys and uncheck any flights they weren't on. Flights already in Air Nem are skipped. Every flight can still be edited afterwards.

## Pre-filled flight links

`https://ryan-nem.github.io/air-nem/#new?date=2026-12-25&from=DEN&to=SEA&airline=Alaska&flight=AS%20123&min=161&kids=all`
opens the "Confirm flight" form with those details filled in. `kids` can be `all` or names, e.g. `kids=leo`. The daily email check uses these links.

## Inviting family (up to ~5 people)

Crew → Family access → enter their email and choose **Editor** (can add flights and photos) or **Viewer** (can only look). Send them the link. People who aren't invited can sign in but see nothing.

> New people tap *First time? Create your password* and use the exact email you invited. Anyone who isn't invited can create an account but sees nothing. If someone forgets their password, the owner can delete their user in Supabase → Authentication → Users, and they create it again.

## Editing from your phone

Open a file on github.com (or in the GitHub app) → ✏️ → edit → Commit. Pages redeploys in about a minute. Because the app is cached for speed, the update appears the **second** time you open it.
After big changes, bump `CACHE` in `sw.js` (e.g. `airnem-shell-v2`).

## Free-plan limits

1 GB photo storage. Photos are shrunk on the phone to about 300 KB plus a small thumbnail, so that's roughly 3,000 photos. The database itself holds years of flights in a few MB.
