# Painting calculator

A quote calculator for painters. Anyone can use the calculator; invited painters sign in with Google to keep their quote history, company logo, prices and extra options on their account.

- `index.html` — the whole app (calculator, PDF quotes, admin panel at `#admin`)
- `config.js` — Supabase address and public anon key
- `supabase/schema.sql` — tables, invite-only sign-in and row level security

## Setup

1. **Supabase** — create a project at supabase.com. In **SQL Editor**, paste `supabase/schema.sql`, uncomment the last line with your own Google email, and run it.
2. **Google sign-in** — in Google Cloud Console create an OAuth client (type *Web application*) with the redirect URI `https://<project>.supabase.co/auth/v1/callback`. Paste its client ID and secret in Supabase → **Authentication → Providers → Google**, and enable it.
3. **Config** — copy the project URL and `anon` key from Supabase → **Project Settings → API** into `config.js`.
4. **Hosting** — import this GitHub repo in Vercel (framework preset *Other*, no build command). Then add the Vercel address to Supabase → **Authentication → URL Configuration** (Site URL and Redirect URLs).

## Inviting painters

Sign in, open **Admin panel**, and add the painter's Google email under *Painters with access*. Removing an email stops their access at once.
