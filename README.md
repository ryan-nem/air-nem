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

1. **Database:** Supabase → SQL Editor → paste all of `supabase/migrations/20261203170000_init.sql` → Run. It's safe to run more than once.
2. **Sign-in codes:** Supabase → Authentication → Emails → **Magic Link** template. Replace the body with:
   ```html
   <h2>Your Air Nem code</h2>
   <p style="font-size:28px;letter-spacing:6px"><b>{{ .Token }}</b></p>
   ```
   (The app uses a 6-digit code instead of a link, because links open in Safari instead of the Home Screen app.)
3. **Keys:** Supabase → Project Settings → API. Copy the **Project URL** and the **anon / publishable** key into `config.js` and commit.
4. **Hosting:** GitHub repo → Settings → Pages → Source: *Deploy from a branch* → `main` / `(root)` → Save. The app will be at `https://ryan-nem.github.io/air-nem/`.
5. **Install:** open that link in Safari → Share → **Add to Home Screen**.
6. **First sign-in:** the first person to sign in becomes the **owner**. Then go to Crew to add the boys and invite family.

## Inviting family (up to ~5 people)

Crew → Family access → enter their email and choose **Editor** (can add flights and photos) or **Viewer** (can only look). Send them the link. People who aren't invited can sign in but see nothing.

> **Email delivery:** Supabase's built-in email sender only delivers to members of your Supabase team, and only a few emails per hour. Before inviting others, either add them to the Supabase org or connect a free SMTP sender like [Resend](https://resend.com) (Supabase → Authentication → SMTP Settings).

## Editing from your phone

Open a file on github.com (or in the GitHub app) → ✏️ → edit → Commit. Pages redeploys in about a minute. Because the app is cached for speed, the update appears the **second** time you open it.
After big changes, bump `CACHE` in `sw.js` (e.g. `airnem-shell-v2`).

## Free-plan limits

1 GB photo storage. Photos are shrunk on the phone to about 300 KB plus a small thumbnail, so that's roughly 3,000 photos. The database itself holds years of flights in a few MB.
