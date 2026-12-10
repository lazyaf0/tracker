# Tracker

A small, private calorie and macro tracker. Describe a meal in plain language and it turns into foods, grams and per-ingredient macros. Built as a free PWA for desktop and mobile.

**Live target:** https://tracker.lazyaf.party

## What works

- Natural-language meal logging with Gemini Flash-Lite, then Groq fallback.
- Ingredient memory: known foods and aliases are resolved from your food library before AI is called.
- Saved meals/combos that expand into one entry with separate ingredient macros.
- Composite recipes: describe a dish with its ingredients and, ideally, the total cooked weight. It is logged as one item scaled to the portion you ate, not one item per ingredient.
- A searchable food-items library for individual ingredients, with manual foods and Open Food Facts barcode lookup.
- Calories, carbs, protein, fat, fibre, sugar, sodium and the full nutrient detail table.
- Water, weight, exercise, goal calculator, streaks/leaderboard, calendar and 30-day progress.
- Custom day start (default 6:00 AM), timezone, light/dark/system theme.
- Email OTP sign-in via Supabase + Resend, private logs with RLS, admin sharing.
- Installable PWA with offline entry queue, camera barcode scanning and optional push reminders.
- JSON export, data reset and account deletion.

## Stack

- React + Vite + TypeScript + Tailwind CSS
- Cloudflare Pages + Pages Functions
- Supabase Postgres, Auth, RLS
- Gemini Flash-Lite primary, Groq fallback
- Open Food Facts for barcodes
- Resend for email OTP
- GitHub Actions for the 8:00 PM reminder and optional backups

## Before you deploy

This repo is built for Cloudflare Pages. The production build runs in Cloudflare; you do not need to run the app on your server or laptop. Push to GitHub, let Pages build `dist/`, and use the steps below once for Supabase, Resend and the environment variables.

## 1. Database

Create a Supabase project (Singapore is fine). In the SQL editor, run these in order:

1. `supabase/migrations/0001_init.sql`
2. `supabase/migrations/0002_seed_foods.sql`
3. `supabase/migrations/0003_ensure_profile.sql`
4. `supabase/migrations/0004_goals_repair.sql`
5. `supabase/migrations/0005_grants.sql`
6. `supabase/migrations/0006_strict_food_match.sql`

`0003` repairs accounts that signed in before the profile trigger existed. `0004` repairs the goals table and its RLS policies. `0005` restores the table grants to the API roles. `0006` adds exact cache matching for meal parsing while keeping fuzzy search in the food library. They are safe to run more than once.

The first account to sign in becomes `admin`. The profile row is created by a trigger. Signups are open by default; the admin can close them later in **Admin → Allow new signups**.

New Supabase projects use a publishable key (`sb_publishable_...`) in the browser and a secret key (`sb_secret_...`) on the server only. Legacy anon/service-role keys still work but are not needed.

## 2. Email OTP with Resend

1. In Resend, add domain `mail.lazyaf.party`.
2. Copy the MX, SPF, DKIM and DMARC records Resend gives you into Cloudflare DNS.
3. Set those records to **DNS only** (grey cloud), not proxied.
4. Wait for Resend to show the domain as verified.
5. Create a Resend **Sending access** API key.

In Supabase → Authentication → SMTP:

- Host: `smtp.resend.com`
- Port: `465`
- Username: `resend`
- Password: the Resend API key
- Sender email: `noreply@mail.lazyaf.party`
- Sender name: `Tracker`

In Supabase → Authentication → Email Templates → Magic Link, use a six-digit code template such as:

```html
<h2>Your Tracker code</h2>
<p>Enter this code in the app:</p>
<p style="font-size:32px;letter-spacing:6px;font-weight:700">{{ .Token }}</p>
<p>This code expires in 10 minutes.</p>
```

Set OTP length to 6 and expiry to 600 seconds. Set Site URL to `https://tracker.lazyaf.party`. Add only production redirect URLs unless you separately run another environment.

Also check **Authentication → Email Templates → Confirm signup**. A first-time account uses this template, while later sign-ins use **Magic Link**. The app supports both flows: leaving the default confirmation-link template works because opening the link signs the user in, and the login screen tells first-time users to click it. If you want a code on the very first email too, put the same `{{ .Token }}` template in **Confirm signup**.

Supabase does not always expose a “send test email” button. Test by signing in with a real email and checking the inbox. If the email does not arrive, check Resend → Emails for a delivery log, then re-check SMTP values.

**Friends joining:** keep signups enabled until everyone has signed in, then turn them off in **Admin**. Existing users can still request codes. If you want a manual allowlist instead, add addresses to `allowed_emails`; the signup trigger checks that table even when public signups are off.

## 3. AI parsing

Create a Gemini API key and put it in Cloudflare as `GEMINI_API_KEY`. The default model is `gemini-2.5-flash-lite`; change `GEMINI_MODEL` if your project offers a newer Flash-Lite ID.

Create a Groq key for `GROQ_API_KEY`. Default model: `openai/gpt-oss-20b`. The API tries Gemini first and Groq only if Gemini fails or is rate-limited. Successful parses are cached for 30 days, and the client resolves known foods before calling either provider.

`AI_DAILY_LIMIT_PER_USER` defaults to 30 requests/day per user. Cached results do not count.

### Check the AI wiring after deploy

Open:

```text
https://tracker.lazyaf.party/api/health
```

It returns booleans only, never secret values. If `ai.ready` is `false`, at least one of `GEMINI_API_KEY` or `GROQ_API_KEY` is missing in Cloudflare. If `supabase.ok` is `false`, check `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SECRET_KEY`.

When parsing fails, the app now shows the real reason: `AI is not configured`, a provider failure, or a daily-limit message. Known foods still resolve from your food library without calling AI.

## 4. Cloudflare Pages

Connect the GitHub repo to Cloudflare Pages:

- Framework preset: Vite
- Build command: `npm run build:safe` (build + secret scan; Cloudflare will fail the deploy if a secret reaches `dist/`)
- Build output directory: `dist`
- Root directory: `/`

Add the custom domain `tracker.lazyaf.party` (CNAME to your Pages project, proxied) and set SSL to **Full (strict)**.

### Build-time variables

These are embedded in the browser bundle and are safe to expose:

```text
VITE_SUPABASE_URL
VITE_SUPABASE_PUBLISHABLE_KEY
VITE_APP_URL=https://tracker.lazyaf.party
VITE_AI_DAILY_LIMIT=30
VITE_VAPID_PUBLIC_KEY
```

### Server-only variables

Add these in Cloudflare Pages → Settings → Environment variables. Do **not** prefix them with `VITE_` and do not put them in a committed `.env` file.

```text
SUPABASE_URL
SUPABASE_PUBLISHABLE_KEY
SUPABASE_SECRET_KEY
GEMINI_API_KEY
GEMINI_MODEL
GROQ_API_KEY
GROQ_MODEL
AI_DAILY_LIMIT_PER_USER
APP_URL
ALLOWED_ORIGIN
VAPID_PUBLIC_KEY
VAPID_PRIVATE_KEY
VAPID_SUBJECT=mailto:noreply@mail.lazyaf.party
RESEND_API_KEY
```

Pages picks up `functions/` automatically. `public/_redirects` handles SPA routes and `public/_headers` sets security/cache headers.

### Check that secrets did not leak into `dist/`

This is the command to use:

```bash
npm run build:safe
```

`build:safe` builds and then scans `dist/` for `sb_secret_…`, Resend `re_…`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `SUPABASE_SECRET_KEY`, `VAPID_PRIVATE_KEY` and `RESEND_API_KEY`. It exits non-zero if anything matches, so a failed scan means do not deploy. The only values that should appear in the browser are `VITE_*` variables plus the Supabase publishable key.

## 5. Barcode lookup

The app calls `/api/barcode`, which checks your cached `foods` table first and then Open Food Facts. It sends a proper User-Agent and stores successful products as public foods.

Test with a known barcode such as `3017620422003` (Nutella) from **Food items → Scan barcode**. Many Indian packaged products are missing or have incomplete Open Food Facts data; the UI falls back to manual entry. A barcode test that works in another app does not guarantee this API has Indian coverage.

## 6. Push reminders

The browser subscription is saved to Supabase when a user taps **Enable notifications**. The scheduled send is a GitHub Action:

- Workflow: `.github/workflows/reminders.yml`
- Script: `scripts/send-reminders.mjs`
- Runs hourly and sends only when the user’s local hour is 20:00.
- Skips users who already logged that tracker day.
- Removes expired subscriptions automatically.

Add these GitHub repository secrets: `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.

Generate VAPID keys once:

```bash
npx web-push generate-vapid-keys
```

The public key goes in both Cloudflare (`VAPID_PUBLIC_KEY` and `VITE_VAPID_PUBLIC_KEY`) and the browser build. The private key only goes to Cloudflare/GitHub Secrets. iOS requires the PWA to be added to the Home Screen before web push works.

## 7. After deploy

1. Open `https://tracker.lazyaf.party`.
2. Sign in with your email and the OTP from Resend.
3. The first account becomes admin.
4. Open **Admin** to confirm signups and the leaderboard are on.
5. Open **Food items** and test search, manual add, and a known barcode.
6. Open **Settings** and set water goal, cup size, day start and targets.

The app does not need a local development server. Cloudflare Pages builds the client and deploys the functions automatically from the repo.

## Useful commands

These are for the CI/hosted build and for checking a change before pushing:

```bash
npm run typecheck      # TypeScript
npm test               # Vitest
npm run build:safe     # production bundle + client secret scan
```

## Data and privacy

RLS keeps private logs private. Admins can read logs and explicitly publish a food or entry to the shared cache; publishing an entry creates a shared saved meal and makes its foods public. The leaderboard only exposes aggregate goal-hit days, never food logs. `resetMyData` and `deleteAccount` are available from Settings.

## Known limits

- AI nutrition is an estimate. Confirm unusual portions before saving.
- Open Food Facts coverage in India is uneven.
- iOS PWA support is good but push requires installation to the Home Screen.
- Supabase free projects pause after a week of inactivity; the app itself does not yet include a keep-alive job.
- The 30-day `parse_cache` and AI usage are best-effort, not a billing system.
