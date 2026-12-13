# Hosting (from 12 Dec 2026)

Vercel paused every project on the account (402 DEPLOYMENT_DISABLED: usage limit on the free plan). The NTC v2 demo now also runs on Cloudflare (Talha's existing account, free static hosting, no bandwidth cap):

**https://ntc-v2.me-talhajubair.workers.dev**

- Files: everything in `web/` except `web/supabase`. Security headers come from `web/_headers` (same as `vercel.json`).
- Cloudflare drops `.html` from addresses (`/offline.html` -> `/offline`) and serves `/admin2k7q/index.html` cleanly at `/admin2k7q`; links and the service worker handle this.
- Deploy: `cd cloudflare && wrangler deploy`. `cloudflare/wrangler.jsonc` serves `../web`; `web/.assetsignore` keeps `web/supabase` out.
- Auto-deploy on every GitHub push is not set up yet: it needs Cloudflare dashboard -> Workers & Pages -> ntc-v2 -> Settings -> Builds -> connect GitHub (Talha's login).
- Supabase Auth: Site URL = this address, and it is in Redirect URLs (set 12 Dec 2026; Vercel URLs kept in the list).
