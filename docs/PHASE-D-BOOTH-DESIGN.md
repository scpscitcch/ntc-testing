# Phase D4 (`T17`) Booth Desk Design & Schema Impact Audit

**Status:** STOP-AND-ASK triggered per `FINAL-PROMPT.md` ("Detach `profiles.id` from `auth.users(id)` (`auth_user_id` design)" checkpoint).  
D1 (`T10`), D2 (`T11`), D3 (`T12` + `T13`), Phase E (`T15`), and Phase F are implemented without modifying `profiles.id` FK structure. D4 awaits explicit sign-off on the schema change before rewriting the affected layers.

---

## 1. Why the Stop-and-Ask Condition Fired

Currently, `public.profiles.id` is a `primary key references auth.users on delete cascade` (`supabase/schema.sql:2`). Across the codebase, `profiles.id` and `auth.uid()` are assumed identical everywhere. Creating booth participant profiles **without** a pre-existing `auth.users` row (and later letting the participant claim that profile when signing up) requires detaching `profiles.id` from `auth.users(id)` (`profiles.auth_user_id uuid unique references auth.users(id) on delete set null`).

Before touching production-critical auth/profile coupling, here is the verified impact inventory from this repository.

---

## 2. Exact Codebase & Database Impact List

### A. Foreign Keys (2 primary auth-coupled FKs)
1. **`public.profiles(id)`** (`supabase/schema.sql:2`) — currently `references auth.users on delete cascade`. Must be dropped so `profiles.id` is a standalone `uuid default gen_random_uuid()`, and `profiles.auth_user_id uuid unique references auth.users(id) on delete set null` is added and backfilled (`auth_user_id = id`).
2. **`public.cyber_pass_orders(user_id)`** (`supabase/v2-07-team-cyber-pass-upgrade.sql:16`) — verify whether it references `auth.users` or `public.profiles(id)` (`references auth.users` blocks Cyber Pass orders for unclaimed booth profiles unless pointed to `public.profiles(id)`).
   - Child tables (`registrations.user_id`, `volunteer_applications.user_id`, `ca_applications.user_id`, `user_notifications.user_id`, `certificates.recipient_id`, `gate_pass_scans.user_id`, `refund_queue.user_id`) already reference `public.profiles(id)`!

### B. Triggers (3 triggers affected)
1. **`handle_new_auth_user`** (`supabase/admin-upgrade.sql` / `v2-01` / `auth` signup trigger) — currently inserts into `profiles(id, ...)` using `new.id`. Must instead match/claim an existing unclaimed booth profile (via normalized phone / claim token) or generate a new profile with `auth_user_id = new.id`, updating `profiles.id` vs `auth_user_id` cleanly.
2. **`v2_profile_phone_unique` / `normalize_bd_phone`** (`supabase/release-auth-upgrade.sql` / `v2-26`) — when a booth participant later signs up via Supabase Auth, if `handle_new_auth_user` inserts a second profile with the same phone before claiming, the unique phone index throws a conflict unless handled atomically inside the signup/claim trigger.
3. **`protect_profile_admin_fields`** (`supabase/v2-26-t9-archive-restore.sql:25`) — must protect `auth_user_id` as well as admin/archive/gate-pass fields from direct client `UPDATE`, and update any `auth.uid()` check to compare against `coalesce(new.auth_user_id, old.auth_user_id)`.

### C. RLS Policies & Storage Policies (14+ policies)
All owner-based RLS checks assume `user_id = auth.uid()` or `id = auth.uid()` (1-to-1 with `profiles.id`):
- `public.profiles`: `p_read`, `p_add`, `p_edit` (`schema.sql:72-74`) — must use `auth_user_id = auth.uid()` (or `id = public.current_profile_id()`).
- `public.registrations`, `public.members`, `public.volunteers` (`schema.sql:77-83`).
- `public.volunteer_applications` (`volunteer_application_self_read/insert/update`, `admin-upgrade.sql:214-218`), `public.ca_applications` (`ca_application_self_read/insert/update`, `admin-upgrade.sql:220-224`).
- `public.user_notifications` (`notification_own_read/update`, `admin-upgrade.sql:151-153`).
- `public.support_tickets` (`support_public_insert`, `admin-upgrade.sql:158`).
- **Storage policies on `storage.objects`**:
  - `avatars_owner_insert/update/delete` (`admin.sql:1028-1032`) check `(storage.foldername(name))[1] = auth.uid()::text`.
  - `entries_owner_insert/select` (`v2-09-team-registration-overhaul.sql:306-310`) check `auth.uid()::text` path prefix.
  - Note: storage folder checks can stay keyed by `auth.uid()` **if** upload paths always use `user.id` (`auth.users.id`) cleanly, OR switch to `public.current_profile_id()::text`. Keeping storage keyed by `auth.uid()` avoids breaking existing uploaded files in `avatars` and `entries`.

### D. SQL Functions / RPCs (22+ RPCs)
Every `SECURITY DEFINER` RPC that joins `auth.users u on u.id = p.id` or filters `where id = auth.uid()` / `user_id = auth.uid()` must change to `left join auth.users u on u.id = p.auth_user_id` (plus fallback `p.email` / `p.phone` for unclaimed booth profiles) and resolve `v_profile_id := public.current_profile_id()`:
- Registration & Pass RPCs: `register` (both 6-arg and 11-arg overloads in `v2-26`/`v2-28`), `request_cyber_pass`, `cyber_pass_has_access`, `my_cyber_pass_status`, `my_gate_passes` (`v2-27`), `my_volunteer_pass` (`v2-28`).
- Volunteer / CA / Archive RPCs: `submit_volunteer_application`, `submit_ca_application`, `my_ca_dashboard`, `admin_data`, `admin_archived_list`, `admin_archive_person`, `admin_restore_person`, `admin_trash`, `admin_duplicates`, `admin_person_view` (`v2-29`), `admin_refund_queue` (`v2-28`), `admin_lookup_gate_pass`, `admin_confirm_gate_pass`, `admin_gate_pass_history` (`v2-27`), `admin_cyber_pass_data`, `admin_payment_queue`, `admin_backup`, `admin_checkin_lookup`, `admin_certificates`.

### E. Client Direct Table Queries (`web/src/js/account/account.js`, 7+ sites)
Because `account.js` issues direct `.from(...)` queries using `user.id` (`auth.users.id`), these break if `profiles.id !== auth.users.id`:
- `account.js:105, 112` — `sb.from("profiles").upsert(row)`
- `account.js:126` — `sb.from("profiles").select("*").eq("id", u.id)`
- `account.js:1113` — fallback `sb.from("registrations")...eq("user_id", user.id)`
- `account.js:1153-1155` — `profiles.eq("id", uid)`, `volunteer_applications.eq("user_id", uid)`, `ca_applications.eq("user_id", uid)`
- `account.js:1911, 2075` — `profiles.update(...).eq("id", user.id)`
- `account.js:1956` — `profiles.select(...).eq("id", user.id)`
- `account.js:1574` — `support_tickets.insert({ user_id: user?.id || null, ... })`

---

## 3. Recommended Safe Implementation Plan (Once Approved)

1. **Introduce `public.current_profile_id()` (`SECURITY DEFINER STABLE`)**:
   ```sql
   select p.id from public.profiles p where p.auth_user_id = auth.uid() limit 1;
   ```
   Backfill existing rows with `auth_user_id = id` (`id` remains identical for every already-registered user, so **zero existing avatar/entry paths or UUID links break**!).
2. **Alter `public.profiles`**:
   - Drop FK `profiles_id_fkey` (`references auth.users`).
   - Set default `id uuid default gen_random_uuid()`.
   - Add `auth_user_id uuid unique references auth.users(id) on delete set null`, `email text not null default ''`, `created_via text not null default 'self' check (created_via in ('self','booth','walkin'))`, `claim_code_hash text`.
3. **Update `profiles` client lookups to return/cache `myProfile.id`** (via `my_profile()` RPC or `.eq("auth_user_id", uid)`) and update the 7 `.eq("id"/"user_id", uid)` calls in `account.js` to use `profileId` instead of `auth.uid()`.
4. **Build `booth_desk` in SQL (`v2-30`) & `adminops.js`**:
   - **`booth_desk` isolation**: Already isolated in `web/src/js/admin/adminops.js:50` (`role === "booth_desk" ? x[0] === "booth" : ...`) and `admin_check` denies `booth_desk` access to every other admin RPC.
   - **Duplicate check & reuse (Q4)**: `admin_booth_search(t, p_query)` checks `profiles` + `walk_in_participants` by normalized phone, email, or `exam_code`. Reuses existing profile if found cleanly; blocks suspended/deleted/archived profiles and **approved volunteers** (per D2!).
   - **Booth registration (`admin_booth_register(t, p_data)`)**:
     - Enforces eligibility (class bounds, guardian phone/consent under class 13, team size, Cyber Pass requirement for quizzes, optional `p_promo` promo/CA code).
     - Issues personal `GP-...` gate pass on `profiles` if missing, records cash/receipt payment on `registrations` (`payment_method = 'cash'` / `collected_by = aid` / `receipt_no = 'BOOTH-...'`), logs to `audit_logs`.
   - **Cash / Online Accounting Separation (Q5)**: Finance Admin sees Booth Desk daily cash totals + receipt numbers separated from online bKash/Nagad/Rocket TrxIDs in Payment Verification / Revenue breakdown.
   - **Instant Pass Handoff (Q3/T12)**: Returns the unified daily pass payload so Booth Desk immediately renders **"Print Pass"** & **"Download Pass PNG"** (via shared `window.PassCard`) plus an optional claim slip/phone hint.
   - **Check-in Desk Cleanliness (Q6)**: Remove or gate the old `"Add walk-in"` button in `web/src/js/admin/admin-extras.js` behind a clear note: *"Register offline participants at the Booth Desk; Check-in Desk is for entry & handouts."*
   - **Account Claiming**: On signup / profile completion, if a phone matches an unclaimed booth profile (`auth_user_id is null`) + secondary verifier (name/claim code or OTP), `claim_booth_profile()` links `auth_user_id = auth.uid()` and merges/activates their passes in `#my`.

---

## 4. Question for Owner

> **Should I proceed with rewriting the 2 FKs, 3 triggers, 14+ RLS/storage policies, 22+ SQL RPCs, and 7+ `account.js` queries to add `profiles.auth_user_id` and build D4 (`booth_desk`), or would you prefer an isolated `booth_profiles` alternative / defer D4 to its own PR?**
