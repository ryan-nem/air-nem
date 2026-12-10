// ─── Air Nem settings ───────────────────────────────────────────
// Paste these two values from Supabase → Project Settings → API (or "Connect").
// The anon / publishable key is designed to be public: the database's
// row-level security rules are what keep the family's data private.
export const SUPABASE_URL = 'https://rlrhiorkdczmugpnspib.supabase.co';       // e.g. https://abcdxyz.supabase.co
export const SUPABASE_ANON_KEY = 'sb_publishable_BO4tJ8jxRtC3DjakcRP-rg_e-OTOTPS';

// Home airport (drawn as the hub on the route map)
export const HOME_AIRPORT = 'DEN';

// Public half of the push-notification key pair (safe to share).
// The private half is generated and kept inside Supabase (app_settings).
export const VAPID_PUBLIC_KEY = 'BDYk9NQPoWcV-zNxiSJgjpv3XoKxW82_-2-mZ6JNpJ91xY-IBcSMPZF1f5RSRqGKCYAYuesUgDgWMWRcOjdmc2s';
