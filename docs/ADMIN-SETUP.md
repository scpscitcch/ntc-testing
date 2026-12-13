# Admin Sign-In Setup

Follow these steps to initialize admin access without storing credentials in the repository or website code.

## 1. Set the initial `admin` (`super_admin`) password in Supabase

The `public.set_admin_password(text)` function creates or updates the `admin` account in `public.admin_accounts` with role `super_admin` and `active = true`. Execute permissions are intentionally revoked from `public`, `anon`, and `authenticated` (`supabase/admin-upgrade.sql`, `supabase/v2-12-team-security-hardening.sql`), so it can only run inside the Supabase SQL Editor.

1. Open your Supabase project's **SQL Editor**.
2. Generate a strong, unique password of **at least 20 characters** offline (never reuse a personal password and never paste real credentials into git, docs, or chat).
3. Run:

   ```sql
   select public.set_admin_password('<a long password, at least 20 characters>');
   ```

## 2. Sign in at `/admin2k7q`

1. Open `/admin2k7q` in your browser (old paths `/admin.html` and `/adminops/` are removed and return `404`).
2. Sign in under **organizer username** using:
   - Username: `admin`
   - Password: the password you just set in Step 1.
3. Repeated failed sign-in attempts trigger the database lockout enforced in `supabase/v2-12-team-security-hardening.sql` (5 wrong tries in 15 minutes).

## 3. Create individual organizer accounts (one role each)

1. Once signed in as `admin`, open the **Admin accounts** panel (`Admins` in the sidebar).
2. Create a separate account for each organizer with only the role they need (e.g., `finance_admin`, `volunteer_ca_lead`, `segment_judge`, `cms_editor`, `checkin_desk`, or `super_admin` only where strictly required).
3. You can deactivate or rotate passwords for individual accounts from the same panel without touching SQL.

## 4. Security note on "Continue with my NTC account" (`v2-15`)

- The login screen currently shows a **"Continue with my NTC account"** button backed by `public.admin_login_with_account()` (`supabase/v2-15-admin-account-login.sql`).
- **Known Phase B issue:** `v2-15` currently grants `super_admin` to every row in `public.admins` instead of reading per-user role assignments.
- Until **Phase B (T8)** is applied, do not add accounts to `public.admins` unless they are meant to hold `super_admin`, and prefer the organizer username/password accounts created in Step 3.
