# Team guide: working on NTC 1.0 v2

Welcome! This is the v2 redesign of the SCPSC National Tech Carnival 1.0 website and admin panel.
Please read this once before you start. It keeps your work easy to merge.

## How the copies work

| Copy | Who uses it | Notes |
|---|---|---|
| `t-jubair/ntc-v2` | Talha only | The main version. The team does not push here. |
| `t-jubair/ntc-v2-team` | The team | **Work here.** Talha later sends it to be checked and merged into the main version. |
| `scpscitcch/ntc` (ntc-jade.vercel.app) | Original site | Not part of this work. Don't change it from this code. |

Demo of the main version: https://ntc-v2.me-talhajubair.workers.dev (admin at `/admin`).

## 1. Set up your own database (required)

The code points at Talha's live database. **Do not use it.** Your tests would write into real data, and
the support inbox can send real SMS and emails. Make your own free one instead:

1. Create a project at https://supabase.com (free plan is fine).
2. In your project: **SQL Editor**, then run these files from `supabase/` **in this order**, one at a time:
   1. `schema.sql`
   2. `admin.sql`
   3. `release-auth-upgrade.sql`
   4. `seed.sql`
   5. `v2-01-…sql` through to the highest number (`v2-02`, `v2-03`, … in number order)

   Skip `admin-upgrade.sql` (only for old databases). If a file fails, stop and tell Talha which file and the error.
3. **Project Settings → API**: copy the Project URL and the publishable (anon) key.
4. Open `web/src/js/config.js` and put your URL and key in place of the ones there.
   Commit this **on its own**, with the message `Use team database`, so it can be left out at merge time.
5. **Authentication → URL Configuration**: set Site URL to where you run the site (for example
   `http://localhost:8080`) and add it to Redirect URLs.
6. Make yourself an admin: register an account on your copy of the site, then run in the SQL Editor:
   ```sql
   insert into public.admins(user_id)
   select id from auth.users where email = 'your-email@example.com';
   ```
   Then open `/admin.html` and choose "Continue as …".

Email and SMS replies (Support inbox) need API keys. Those are kept secret and are not shared, so on your
copy the inbox shows email/SMS as not set up. That is expected; everything else works.

## 2. Run the site on your computer

It's plain HTML, CSS and JavaScript. No build step. From the repo folder:

```bash
python3 -m http.server 8080 -d web
```

Open http://localhost:8080 (site) and http://localhost:8080/admin.html (admin).
The site uses a service worker, so after you change a file do a hard reload (Cmd/Ctrl + Shift + R).

If you put your copy online, use **your own** Vercel or Cloudflare account. Never deploy to Talha's.

## 3. Where things are

| What | Where |
|---|---|
| Public pages (home, events, FAQ, …) | `web/src/js/core/pages.js`, `home.js`, `router.js` |
| Sign-up, login, profile, registration | `web/src/js/account/account.js` |
| Admin panel | `web/admin.html`, `web/src/js/admin/` (`adminops.js`, `admin-v2.js`, `admin-extras.js`) |
| Styles | `web/src/styles/` (`v2.css` = the newest site styles, `admin.css` = admin) |
| Event data and site text | `web/src/js/core/data.js` |
| Version history shown on the site | `web/src/js/core/changelog.js` |
| Database changes | `supabase/*.sql` |
| Support email/SMS server code | `supabase/functions/support-send/` |
| What changed and why | `ADMIN-CHANGES.md`, `ADMIN-ROADMAP.md` |

## 4. Rules (please follow these, they make the merge possible)

1. **No secrets in the repo, ever.** No passwords, API keys or tokens in code, commits or notes.
2. **Don't remove or replace a feature without writing it down.** If you take something out, list it
   under "Removed" in `ADMIN-CHANGES.md` with the reason. Nothing should disappear silently.
3. **Keep the look.** Same theme and colours; improve, don't replace.
4. **Database changes go in a new file**, named with the next number, for example `supabase/v2-23-short-name.sql`.
   Never edit a file that already exists: those are already applied to the live database.
   Write the file so it can be run twice safely (`create or replace`, `if not exists`).
5. **Don't reformat files.** Many files are written as long lines on purpose. Running Prettier or a "format
   document" on a whole file changes every line and makes merging impossible. Change only the lines you need.
6. **Don't change version numbers** (`changelog.js` `SITE_VERSION`/`CHANGELOG`, and `VERSION` in `web/sw.js`).
   Talha's side assigns versions when merging. Describe your changes in `ADMIN-CHANGES.md` instead.
7. **Small commits with clear messages**, one change per commit (for example `Events page: add venue filter`).
8. **Keep the git history.** Always commit and push to the team repo; don't download a zip, edit it and
   upload it as new files. The history is what lets your work be merged cleanly.
9. Test on a phone size and a computer size before you push.
10. Test SMS only with your own phone number.

## 5. Writing your changes down

Add a section at the top of `ADMIN-CHANGES.md` (under the title) like this:

```markdown
## Team: <short name> (<date>, <your name>)
### Added
- …
### Changed
- …
### Removed
- … (and why)
### Database
- supabase/v2-23-….sql: what it does
```

## 6. Handing back for the merge

When a set of changes is ready, tell Talha:
- the repo (`t-jubair/ntc-v2-team`) and branch name,
- what you changed (the `ADMIN-CHANGES.md` section),
- any new SQL files,
- anything you are not sure about.

Each change is checked, merged into the main version, and tested before it goes live.
