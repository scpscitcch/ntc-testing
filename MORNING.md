# Morning notes (12 Dec 2026, overnight run)

## Done and live (v2.8.0, https://ntc-v2-chi.vercel.app)
- Admin console: menu search, NTC logo, phone-friendly tables, missing site controls (registration opens, event end, Notify-me), Dhaka time, friendlier errors. Nothing removed. Details: ADMIN-PLAN.md
- Security (database v2-16, applied and tested): phone lookup limits, contact spam limits + bot trap, one account per phone, old single-password admin login switched off, CSP header (no violations found)
- Installable app (public + separate admin app), offline page
- About: address instead of repeating the school name; picture upload labelled for screen readers; lighter home title image

## Needs your decision / action
1. **Change your password**: it was posted in chat. I did not use it.
2. **Make your account an admin + "Continue with my NTC account" on the admin page**: the database step was held for your OK (file to apply: supabase/v2-15-admin-account-login.sql, plus adding your account to `admins`). The button is already built and waiting for it.
3. **Phone login still reveals one email per lookup** (now rate-limited). A full fix needs server-side login. Do you want that?
4. **Teaser video**: a Facebook "share" link can't play inside the page, so it opens Facebook. Paste a YouTube or MP4 link in Site controls for in-page playback.
5. Still waiting: payment numbers, official About texts, real emergency contacts, "per frame" fee wording, Club Partner fields.

## Not done yet
- Real signed-in admin check (needs item 2)
- Full flow test: sign-up → register → approve → check-in → certificate (needs item 2)
- Handover notes (ROADMAP 8.5)

## Update (12 Dec, morning)
- Vercel paused all 3 sites on the account (402 DEPLOYMENT_DISABLED, usage limit). Code is fine. Moving the NTC demo to a new host.
- Talha is now admin; "Continue with my NTC account" is live in the database (v2-15).
- Login is email only (v2-17 removes public access to the phone lookup; function kept).
- Teaser: waiting for the YouTube link.
- **New demo address (Cloudflare, free, no bandwidth cap): https://ntc-v2.me-talhajubair.workers.dev** - all pages, live data and security headers checked. Deployed from this Mac with `wrangler deploy` (see HOSTING.md). The Vercel address comes back by itself if the Vercel account is restored.
- Done: Supabase Site URL is now the Cloudflare address; `https://ntc-v2.me-talhajubair.workers.dev/**` added to Redirect URLs (Vercel URLs kept).
