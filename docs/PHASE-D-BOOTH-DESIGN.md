# Phase D4 (`T17`) Booth Desk Design & Schema Impact Audit

**Status:** **APPROVED — Option A Selected** (`profiles.id` kept equal to `auth.uid()` for all online & claimed users; standalone random UUID for unclaimed booth profiles with atomic re-key on claim).  
**Predecessor SQL:** `supabase/v2-29-t13-person-view.sql`. **Target SQL:** `supabase/v2-30-t17-offline-booth.sql` (run strictly before `v2-31-t15-database-reset.sql`).

---

## 1. Option Evaluation & Decision

1. **Option A (Selected — Preferred):**
   - Keep `profiles.id = auth.uid()` for every existing and future online user, so all existing RLS policies, Storage policies, online RPCs, and `account.js` queries continue working without rewriting 22+ functions or client queries.
   - Drop **only** the `profiles_id_fkey` foreign key constraint from `public.profiles(id)` to `auth.users(id)` and add `default pg_catalog.gen_random_uuid()` on `public.profiles(id)`.
   - Also re-point `public.cyber_pass_orders(user_id)` FK from `auth.users(id)` to `public.profiles(id)` with `ON UPDATE CASCADE ON DELETE CASCADE` (every online Cyber Pass order already requires a `profiles` row first per `v2-07` & `v2-28`, and booth Cyber Pass orders belong to booth `profiles(id)` rows with no `auth.users` row).
   - Ensure every table referencing `public.profiles(id)` uses `ON UPDATE CASCADE` so when `claim_booth_profile()` verifies an email match or `phone + claim_code` and executes `UPDATE public.profiles SET id = auth.uid() ... WHERE id = v_booth_id` inside one transaction, every registration, Cyber Pass order, gate pass scan, refund queue entry, certificate, notification, support ticket, and audit state updates atomically without losing receipts, passes, or scan history.
   - Update existing admin/lookup RPCs (`admin_data`, `admin_archived_list`, `admin_payment_queue`, `admin_checkin_lookup`, `admin_duplicates`, `admin_cyber_pass_data`, `admin_person_view`) in `v2-30` from `JOIN auth.users` to `LEFT JOIN auth.users` (falling back to `p.booth_email`), so unclaimed booth profiles appear in every admin list, roster, count, and person view.

2. **Option B (Not Needed):**
   - A separate `booth_profiles` table was rejected because Option A passes all safety, integrity, trigger, and policy checks without duplicating counts, passes, scan logs, archive logic, refund queue, certificates, or Person View across two tables.

3. **Option C (Not Built):**
   - The full `auth_user_id` rewrite across 22+ SQL RPCs, 14+ policies, and `account.js` is unnecessary because Option A preserves 100% online compatibility safely.

---

## 2. Complete Table, Foreign Key, Trigger & Policy Audit (Option A)

### A. Tables Referencing `public.profiles(id)` or `auth.users(id)`

| Table / Column | Source File | Current Reference / Action | Option A Change in `v2-30` & Result |
|---|---|---|---|
| `public.profiles(id)` | `schema.sql:2` | `primary key references auth.users on delete cascade` | Drop `profiles_id_fkey`, set `default pg_catalog.gen_random_uuid()`. Add `source`, `created_by_admin`, `claimed_at`, `booth_email`, `claim_code_hash`. **Safe:** online users still insert `id = auth.uid()`. |
| `public.registrations(user_id)` | `schema.sql:18` | `references public.profiles on delete cascade` | Alter FK `registrations_user_id_fkey` to `on update cascade on delete cascade`. Re-keys automatically on claim. |
| `public.cyber_pass_orders(user_id)` | `v2-07:18` | `references auth.users(id) on delete cascade` | **Must re-point:** drop `cyber_pass_orders_user_id_fkey` and recreate `references public.profiles(id) on update cascade on delete cascade`. All existing online orders already have `profiles.id = auth.uid()`. |
| `public.gate_pass_scans(user_id)` | `v2-27:86` | `references public.profiles(id) on delete cascade` | Alter FK `gate_pass_scans_user_id_fkey` to `on update cascade on delete cascade`. Daily scan history stays preserved across claim. |
| `public.refund_queue(user_id)` | `v2-28:152` | `references public.profiles(id) on delete cascade` | Alter FK `refund_queue_user_id_fkey` to `on update cascade on delete cascade`. Manual refund queue stays linked across claim. |
| `public.certificates(recipient_id)` | `admin-upgrade.sql:128` | `references public.profiles(id) on delete set null` | Alter FK `certificates_recipient_id_fkey` to `on update cascade on delete set null`. |
| `public.user_notifications(user_id)` | `admin-upgrade.sql:133` | `references public.profiles(id) on delete cascade` | Alter FK `user_notifications_user_id_fkey` to `on update cascade on delete cascade`. |
| `public.support_tickets(user_id)` | `admin-upgrade.sql:136` | `references public.profiles(id) on delete set null` | Alter FK `support_tickets_user_id_fkey` to `on update cascade on delete set null`. |
| `public.volunteers(user_id)` | `schema.sql:14` | `references public.profiles on delete cascade` | Alter FK `volunteers_user_id_fkey` to `on update cascade on delete cascade`. |
| `public.volunteer_applications(user_id)` | `admin-upgrade.sql:56` | `references public.profiles(id) on delete cascade` | Alter FK `volunteer_applications_user_id_fkey` to `on update cascade on delete cascade`. |
| `public.ca_applications(user_id)` | `admin-upgrade.sql:64` | `references public.profiles(id) on delete cascade` | Alter FK `ca_applications_user_id_fkey` to `on update cascade on delete cascade`. |
| `public.typing_attempts(user_id)` | `v2-11:28` | `references public.profiles(id) on delete cascade` | Alter FK `typing_attempts_user_id_fkey` to `on update cascade on delete cascade`. |
| `public.members(registration_id)` | `schema.sql:22` | `references public.registrations on delete cascade`, PK `(event_slug, email)` | References `registrations(id)` (unchanged by profile re-key). `admin_booth_register` inserts `members` only when a non-empty email exists; `claim_booth_profile()` inserts `(r.id, r.event_slug, v_auth_email) on conflict do nothing`. |
| `public.payment_review_log(registration_id)` | `admin-upgrade.sql:84` | `references public.registrations(id)` | References `registrations(id)` (unchanged). |
| Archive columns (`archived_by`, `archived_at`, `archive_reason`) | `v2-26`, `v2-28` | `archived_by text` | Stores admin username string, not participant UUID; unaffected by claim. |
| Audit references (`public.audit_logs.record_id`) | `admin-upgrade.sql:80` | `record_id text` (non-FK) | Immutable log; `audit_admin_write` trigger logs the `UPDATE` on `profiles` during claim, and `claim_booth_profile()` also logs an explicit `CLAIM_BOOTH_PROFILE` record linking `old_profile_id` and `new_auth_uid`. |
| Legacy walk-in tables (`walk_in_participants`, `walk_in_registrations`) | `admin-upgrade.sql:113-126` | Standalone tables | Kept completely untouched; no rows migrated. |

### B. Triggers Checked

| Trigger / Function | Source File | Verification & Compatibility Result |
|---|---|---|
| `handle_new_auth_user()` on `auth.users` | `release-auth-upgrade.sql:107` | Keeps inserting `profiles(id = new.id, ...)` for online signups (`source` defaults to `'online'`). No changes needed. |
| `protect_profile_admin_fields()` on `public.profiles` | `v2-26:25` | Updated in `v2-30` to also guard `source`, `created_by_admin`, `claimed_at`, `booth_email`, `claim_code_hash` against direct client writes when `app.admin_id = ''`. Inside `admin_booth_register` and `claim_booth_profile()`, `set_config('app.admin_id', ..., true)` runs transaction-locally. Online self-inserts & updates remain identical. |
| `manage_profile_gate_pass()` on `public.profiles` | `v2-27:39` | Auto-generates `GP-...` on booth profile `INSERT` and preserves `old.gate_pass_code` on `UPDATE` (including re-keying `id = auth.uid()` in `claim_booth_profile()`). |
| `v2_profile_phone_unique()` & `check_phone_available()` | `v2-16:72`, `release-auth-upgrade.sql:53` | Updated in `v2-30` so: (1) online/claimed profiles (`source = 'online' or claimed_at is not null`) strictly maintain 1 phone per account, (2) unclaimed booth profiles (`source = 'booth' and claimed_at is null`) cannot duplicate each other at the booth, and (3) a booth student signing up online at `#register` with their own phone can create an auth session without a false duplicate error, then safely claim and merge/re-key their booth record inside `claim_booth_profile()` once verified by email match or `phone + claim_code`. |

### C. RLS & Storage Policies Checked

| Policy Target | Policies Checked | Result Under Option A |
|---|---|---|
| `public.profiles` | `p_read`, `p_add`, `p_edit` (`schema.sql:72-74`) | Remain `id = auth.uid()`. Unclaimed booth rows have no login (`auth.uid()` is null), and claimed booth rows have `profiles.id = auth.uid()`. |
| `public.registrations`, `public.members`, `public.volunteers` | `r_read`, `r_admin`, `m_read`, `v_read`, `v_add`, `v_admin` (`schema.sql:77-83`) | Remain `user_id = auth.uid()` — works identically pre- and post-claim. |
| `public.volunteer_applications`, `public.ca_applications` | `*_self_read/insert/update` (`admin-upgrade.sql:214-224`) | Remain `user_id = auth.uid()`. |
| `public.user_notifications`, `public.support_tickets` | `notification_own_*`, `support_public_insert` (`admin-upgrade.sql:151-158`) | Remain `user_id = auth.uid()`. |
| `storage.objects` (`avatars` & `entries`) | `avatars_owner_*` (`release-auth-upgrade.sql:158-172`), `entries_owner_*` (`v2-09:305-311`) | Keyed by `(storage.foldername(name))[1] = auth.uid()::text`. Online and claimed booth users upload under `<auth.uid()>/...` with zero storage policy changes required. |
| Locked-down tables (`cyber_pass_orders`, `gate_pass_scans`, `refund_queue`, `typing_attempts`, `certificates`, `audit_logs`, `login_lookups`, `claim_attempts`) | RLS enabled, client privileges revoked | Accessed exclusively via `SECURITY DEFINER` RPCs. |

---

## 3. Booth & Claim Flow Architecture (`v2-30` + UI)

1. **`admin_booth_bootstrap(t)` & `admin_booth_lookup_phone(t, p_phone)`** (`booth_desk` & `super_admin` only):
   - Bootstraps open non-hidden events (`is_hidden = false`, `is_open = true`, ignoring `registrations_open` and date window per Q4), `cyber_pass_settings`, and active promo/CA discount catalog metadata needed for live total calculation without exposing full `admin_data`.
   - `admin_booth_lookup_phone` normalizes the entered phone (`normalize_phone`), matches non-deleted `profiles` (online or booth), and returns `found`, archived/banned/approved-volunteer blocks, existing `event_slug[]` registrations, `cyber_pass` status, and minimal identity fields (never returning `claim_code_hash`).
2. **`admin_booth_register(t, p_payload)`** (`booth_desk` & `super_admin` only):
   - Creates or reuses the person's `profiles` row (blocking deleted, banned, archived, and approved volunteers; classes `5–12` strictly; optional guardian phone; requiring `"Guardian consent confirmed at the desk"` if `"Student is under 13"` toggle is on OR `class in (5, 6, 7)`, storing `guardian_consent_at_desk = true`, `guardian_consent_by`, `guardian_consent_at`).
   - Registers 1+ open non-hidden segments (with team name & teammate names for team events, rejecting duplicate `(event, user)`), plus optional Cyber Pass bundle (`source = 'booth'`, `payment_method = 'cash'`, nullable `txn_id`, approving order + registering the 4 quiz events at fee `0`).
   - Promo/CA discount: percentage applies per eligible paid event, flat BDT applies once to cart total (never below `0`), Cyber Pass mirrors online `request_cyber_pass()` (no promo/CA discount), incrementing `promo_codes.uses` once atomically per order.
   - Enforces `cash_received >= net_total`, generates unique receipt number (`BTH-YYYYMMDD-XXXXXX`), issues/returns `gate_pass_code` (`GP-...`) and one-time 6–8 char claim code (stored SHA-256 hashed in `claim_code_hash`, never returned by list RPCs). No email/SMS sent or queued.
3. **`admin_booth_daily_report(t, p_date)`**:
   - Returns per-admin per-day aggregates (`people_count`, `registrations_count`, `cyber_pass_count`, `total_cash`) and individual receipt rows (`source = 'booth'`, `archived_at is null`). `booth_desk` sees only `collected_by_admin = app.admin_id`; `super_admin` sees all.
4. **`claim_booth_profile(p_phone, p_claim_code)`** (`authenticated` only):
   - Rate-limited cleanly (`20` attempts per `15` minutes per IP hash / user via `public.claim_attempts` mirroring `login_lookups` in `v2-16`).
   - Matches either:
     - **Verified auth email:** caller's `auth.users` email (`email_confirmed_at is not null`) equals `booth_profile.booth_email`, OR
     - **Phone + claim code:** `normalize_phone(p_phone)` matches an unclaimed booth profile AND `claim_code_hash` equals SHA-256 hash of uppercased trimmed `p_claim_code`. Never claims by phone alone.
   - Inside one atomic transaction: merges/clears empty signup stub (or checks non-conflict if online activity exists) and re-keys `profiles.id = auth.uid()` (`ON UPDATE CASCADE` preserves all registrations, Cyber Pass order, gate pass, scan history, receipts, notifications, certificates, and audit trail).
