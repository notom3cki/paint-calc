# Painting calculator

A quote calculator for painters. Anyone can use the calculator and the **Settings & history** panel (`#admin`) straight from a link — no sign-in. By default the app has no accounts and no database: everything is stored in the visitor's own browser.

## Two modes (`authEnabled` in `config.js`)

| | `authEnabled: false` (default) | `authEnabled: true` |
|---|---|---|
| Sign-in | none; the panel is open | Google sign-in, invite-only |
| Where data lives | the visitor's browser (`localStorage`) | the painter's Supabase account (private by row level security) |
| Supabase / Google code | not loaded, not called (no request to Supabase at all) | supabase-js is loaded on demand with its SRI hash |
| Invitations, Sign in/out | hidden | shown |
| Backup | **Export / Import** a `.json` file in Settings & history | not needed (data is on the account) |

What is stored where in the default mode (all in the browser, per browser and per device):

- `paintcalc-eur-v1` — the quote being edited, business name and contact, logo, prices, extra options, default VAT;
- `paintcalc-quotes-v1` — the quote history (each saved quote keeps the prices it was made with).

Nobody else can see this data and it is not backed up anywhere: clearing browser data, a private window or another device means it is gone. The panel says so and offers **Export backup** (history + profile + prices, a JSON file) and **Import backup** (adds quotes that are not already there — a quote number that exists is never overwritten by a file — and, if you agree, restores the profile and prices). Quotes contain client names and addresses, so keep backup files private.

To switch sign-in on or off later, change one line in `config.js`: `authEnabled: true` (and fill in `supabaseUrl` / `supabaseAnonKey`, see Setup) or `authEnabled: false`. The database files (`supabase/schema.sql`) are untouched and not needed in the default mode. Data in the browser and data in an account are separate: switching the mode does not move quotes between them (export a backup first if you want to keep local ones).

- `index.html` — the whole app (calculator, PDF quotes, Settings & history panel at `#admin`)
- `config.js` — Supabase address and public anon key
- `calc.js` — the quote maths (pure functions, tested)
- `fonts/` — Roboto, embedded in PDF quotes
- `tests/` — `npm test`
- `supabase/schema.sql` — tables, invite-only sign-in and row level security

## Setup (only for `authEnabled: true`)

In the default mode there is nothing to set up: host the files (e.g. Vercel, step 4, or any static host).

1. **Supabase** — create a project at supabase.com. In **SQL Editor**, paste `supabase/schema.sql`, uncomment the last line with your own Google email, and run it.
2. **Google sign-in** — in Google Cloud Console create an OAuth client (type *Web application*) with the redirect URI `https://<project>.supabase.co/auth/v1/callback`. Paste its client ID and secret in Supabase → **Authentication → Providers → Google**, and enable it.
3. **Config** — set `authEnabled: true` in `config.js` and copy the project URL and `anon` key from Supabase → **Project Settings → API** into it.
4. **Hosting** — import this GitHub repo in Vercel (framework preset *Other*, no build command). Then add the Vercel address to Supabase → **Authentication → URL Configuration** (Site URL and Redirect URLs).

## Inviting painters (only with `authEnabled: true`)

Sign in, open **Settings & history**, and add the painter's Google email under *Painters with access*. Removing an email stops their access at once.

## Updating an existing database

`supabase/schema.sql` is idempotent, so the upgrade is the same as the first setup: open **SQL Editor**, paste the whole current file and run it again (do not re-run the last commented `insert` line unless you want to). It adds, without touching your data:

- size limits on `biz`, `prices`, `extras` and `state` (jsonb), length limits on `client`, `site` and `no`, non-negative and capped `total`, `net`, `area`, and a 0–100 range for `dvat`;
- a trigger limiting each painter to 5000 saved quotes (re-saving an existing quote is always allowed);
- an e-mail format check on `invites`;
- the function `quote_stats(month_start)` used for exact history totals (the app still works without it, but then totals only cover the loaded quotes and say so).

The constraints are created `not valid`: they apply to every new or changed row and never fail on rows already in the database. To also check old rows, run `alter table public.quotes validate constraint quotes_limits;` (same for `profiles_limits`, `invites_email_format`) and fix anything it reports.

## How the quote is calculated

The sums live in `calc.js` (no dependencies, covered by tests).

- **Rounding:** every line is rounded to whole cents, the net total is the sum of the lines, VAT is rounded once, and total = net + VAT. The screen and the PDF show cents and always add up.
- **Minimum job:** applied to the net amount *after* the discount, so the net total never drops below it. When it kicks in, a "Top-up to minimum job" line shows it.
- **Primer:** counts towards the litres shown (one coat, 10% waste, coverage is a price setting, default 10 m²/l). Its cost stays inside the "Priming incl. material" price, so it is not charged twice in the paint line.
- **Extra options** may have a negative price (a correction or discount); other prices cannot be negative.
- **VAT** and **discount** are limited to 0–100. An empty VAT field means "use my default rate" (20% if you never set one); 0 means no VAT.
- **Saved quotes keep their prices.** A quote stores the prices and extra options it was made with. Opening it from history freezes them (a banner says so and offers "Use current prices"), so the total matches what was saved, and your current price list is not touched. Quotes saved before this change have no stored prices: they open with your current prices and the app says so if the total differs.
- Opening a quote and changing it asks "Save as new quote / Overwrite"; quote numbers end in a random suffix so two quotes in the same second never collide.

## Tests

```
npm test
```

Uses the built-in Node test runner (Node 20+), nothing to install. CI (`.github/workflows/test.yml`) runs `npm test` on every pull request and on every push to `main`.

## Security notes

- The two CDN scripts (jsPDF 2.5.1 in `index.html`; supabase-js 2.45.4 added by `index.html` only when `authEnabled` is true, hash in `SB_SRI`) carry `integrity` hashes and `crossorigin="anonymous"`. When you bump a version, recompute the hash: `curl -sL <url> | openssl dgst -sha384 -binary | openssl base64 -A`, prefix with `sha384-`.
- A Content-Security-Policy meta tag restricts where scripts, styles, images and network calls may go. It allows `https://*.supabase.co`; if you use a Supabase custom domain, add it to `connect-src` in `index.html`.
- PDF fonts: `fonts/Roboto-*.ttf` (Apache 2.0) give the PDF full Latin Extended support (Polish, Czech, …). They are fetched only when a PDF is made.
