# SCPSC National Tech Carnival 1.0

Static website for the SCPSC National Tech Carnival 1.0. The root `index.html` and `admin7k2q/index.html` are the deployment entry points. `web/` is kept in sync as a secondary project copy.

## Supabase setup

1. Use the existing Supabase project and keep the current schema and admin setup.
2. In Supabase SQL Editor, run the existing migrations in the order documented by your project, including `supabase/schema.sql` and `supabase/admin.sql` if this is a fresh database.
3. Run `supabase/cyber-pass-upgrade.sql` after the existing schema and admin migrations.
4. Open `/admin7k2q` with a finance-admin or super-admin account. Open **Cyber Pass** and set the actual payment instructions (payment provider, account number and reference format). The public purchase page intentionally does not invent payment details.
5. Set the site's Supabase URL and anon key in `src/js/config.js` as already configured for the deployment.

Cyber Pass costs ৳250 by default. One approved order per account unlocks the four quiz registrations: IT Olympiad, Marvel / DC Quiz, Anime Quiz and Gaming Quiz. Payment verification is manual through the admin panel.

## Deployment

Deploy the repository root. `vercel.json` uses `outputDirectory: "."`. The `web/` directory is a synchronised copy, not the configured Vercel output directory.

## Merge note

The updated archive was used as the merge base because it already contains all files from the previous archive plus the newer changes. No Git remote or `.git` history was present in the uploaded ZIPs, so a live `git pull` was not possible from these snapshots.
