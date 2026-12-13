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
2. Create a separate account for each organizer with only the role they need (e.g., `finance_admin`, `volunteer_ca_lead`, `segment_judge`, `cms_editor`, `checkin_desk`, `booth_desk`, or `super_admin` only where strictly required).
3. You can deactivate or rotate passwords for individual accounts from the same panel without touching SQL.

## 4. Legacy NTC-account admin sign-in (`v2-15`) — Fixed in Phase B

- **Fixed in `supabase/v2-23-phase-b-security.sql`:** The `v2-15` `public.admin_login_with_account()` function and the **"Continue with my NTC account"** login button have been removed, and any old `acct:*` admin sessions are invalidated. Sign in now works strictly via `admin_accounts` organizer username + password (with the 5-wrong-tries-in-15-minutes lockout from `v2-12`).
- **Legacy `public.admins` migration (`supabase/v2-24-seed-admin-mapping.sql`):** Legacy `public.admins` rows (`user_id` -> `auth.users.email`) are mapped into `public.admin_accounts` at the lowest-privilege role `checkin_desk` by default, with `super_admin` granted only to emails explicitly listed in `super_admin_emails`. Migrated legacy rows are initialized with random locked hashes so a `super_admin` must explicitly assign a 20+ character password in **Admin accounts** before they can sign in.
