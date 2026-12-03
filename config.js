// ─── Air Nem settings ───────────────────────────────────────────
// Paste these two values from Supabase → Project Settings → API (or "Connect").
// The anon / publishable key is designed to be public: the database's
// row-level security rules are what keep the family's data private.
export const SUPABASE_URL = 'PASTE_YOUR_SUPABASE_URL';       // e.g. https://abcdxyz.supabase.co
export const SUPABASE_ANON_KEY = 'PASTE_YOUR_SUPABASE_ANON_KEY';

// Home airport (drawn as the hub on the route map)
export const HOME_AIRPORT = 'DEN';

// Public half of the push-notification key pair (safe to share).
// The private half lives only in Supabase → Edge Functions → Secrets.
export const VAPID_PUBLIC_KEY = 'BDG2mi80ri2_JUDiOpstiCcEHEVvFvbXSaM2eK-VZKIjTVAs3prMp_ytbGRZg-TTcP7W-y8IiMmtMQeZ-VKo4vo';
