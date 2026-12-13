# Phase D Implementation Plan — Passes, Person View & Offline Booth (T10, T11, T12, T13, T17)

**Status:** Plan only — do NOT write SQL or application code until approved by the owner.  
**Predecessor:** Phase C (`v2-25-t14-registration-switch.sql`, `v2-26-t9-archive-restore.sql`), including nullable `archived_at` / `archived_by` / `archive_reason` columns on `profiles` and `registrations`.

---

## 1. Scope Overview

Phase D moves NTC 1.0 from **one-shot per-registration QR codes** to a **unified per-person daily gate pass model**, completes **volunteer approval safeguards & refund queueing**, adds **admin person inspection + PNG pass download**, and introduces the **on-site offline booth flow** for `booth_desk` and `super_admin`.

1. **T10 — Per-person daily gate pass (1 scan/day):** One persistent pass per participant (`profiles`), allowing at most **1 confirmed scan per calendar day** (`Asia/Dhaka` date, across the carnival days).
2. **T11 — Volunteer pass rules & auto-archiving:** Volunteer gate pass (`VOL-...`) limited to **3 scans total, at most 1 scan per day**. On volunteer approval, archive existing active competition registrations (using T9 columns), queue any paid ones for manual refund (tracking `payment_method`: `online` / `cash`), and block approved volunteers in DB functions from new online or booth competition registrations. (`pending` and `shortlisted` applicants may still register until approved.)
3. **T12 — Admin PNG pass download:** Allow admins (in T13 person view and T17 booth confirmation) to download the participant's unified Gate Pass card as a PNG (`760x1020`, QR rendered via bundled `qrcode.min.js`).
4. **T13 — Admin Person View:** Unified inspection drawer/modal per person showing full profile, registration source (`online` / `booth`), all event registrations (including team details & archived rows badge if super_admin), Cyber Pass status, daily gate pass & scan history, volunteer/CA status, notifications, certificates, and Pass PNG download.
5. **T17 — Offline Booth Registration:** Full `booth_desk` screen (plus `super_admin`) using the same `profiles` + `registrations` + `cyber_pass_orders` model (`source = 'booth'`), receipt numbers, cash collection reporting, Cyber Pass cart bundle, under-13 desk consent tracking, and daily cash summary. Legacy walk-in tables remain intact (read-only), with `"Add walk-in"` replaced by a link to the Booth desk.

---

## 2. Written Migration Plan for Reissuing Old Passes (T10)

Currently (`supabase/v2-08-team-gate-pass-upgrade.sql`), `registrations` and `walk_in_registrations` each issue a `GP-XXXXXXXXXXXX` token constrained to `gate_pass_scan_count in (0, 1)`. Any participant registered for 3 events currently holds 3 separate single-use codes.

### Migration Strategy
1. **Add per-person pass storage without destructive removal:**
   - Add `gate_pass_code text unique` (prefix `GP-` or `NTC-` / `GP-` 12-hex) and `gate_pass_issued_at timestamptz` directly on `public.profiles`, **OR** create a dedicated `public.person_passes` + `public.gate_pass_scans` table. Putting canonical `gate_pass_code` on `public.profiles` (auto-generated on `INSERT` by trigger and backfilled for every non-deleted profile) plus a normalized `public.gate_pass_scans` append-only table `(id, target_kind ['participant'|'volunteer'|'walkin'], target_id uuid, pass_code text, scan_date date, scanned_at timestamptz, scanned_by text, gate_note text)` with `unique(target_kind, target_id, scan_date)` enforces the 1-scan-per-day invariant at the database constraint level.
   - Because teammates in legacy `registrations` only had an owner `user_id` (`registrations.user_id`), and v2-09 already shifted team rosters to leader `user_id` + `member_names[]` (with teammates who have their own NTC accounts holding their own `profiles`), every individual account holder gets their own single `profiles.gate_pass_code`.
2. **Backfill existing participants cleanly (idempotent SQL in `v2-27`):**
   - For every existing row in `public.profiles` where `gate_pass_code is null`, generate a fresh unique `GP-` code.
   - Migrate any historical single-use scan state: if an existing `registrations` row had `gate_pass_used_at is not null` before migration (expected `0` before Feb 2027 live carnival), record its timestamp in `gate_pass_scans` only if `gate_pass_used_at::date` falls on an actual event day so pre-launch tests do not accidentally burn carnival Day 1 scans.
   - Keep `registrations.gate_pass_code` column readable (do NOT drop it) during transition so legacy lookup prints an explicit deprecation/reissue notice OR resolves to the owner's unified person pass:
     - **Recommended transition behaviour in `admin_lookup_gate_pass` / `admin_confirm_gate_pass`:**
       - If scanned code matches `profiles.gate_pass_code`: validate & apply **1-scan-per-day** (`Asia/Dhaka`) rule.
       - If scanned code matches an old per-registration `registrations.gate_pass_code` (from a screenshot saved before Phase D): return a clear status (`legacy_reissued: true`, resolved owner's current person pass & today's scan status, prompting the desk / user that passes were unified to 1 per person) **or** reject old codes with `"Pass reissued: download your updated personal pass from Profile → Passes"`. Wait — see **Open Question Q2**.
3. **Participant Communication:**
   - Profile → Passes (`account.js`, `renderGatePasses`) renders **one unified Participant Gate Pass card** listing all active/approved segments on that card + today's scan status (`0/1 scanned today · active across all event days`), replacing the N separate event cards.
   - Public banner / optional admin notification helper informs pre-Phase-D registrants to re-download their unified pass PNG.

---

## 3. Database Changes: Tables, Columns, Triggers & Functions

### 3.1 Tables & Columns

| Table | Additions / Changes | Purpose |
|---|---|---|
| `public.profiles` | `source text not null default 'online' check (source in ('online','booth'))`, `created_by_admin text`, `claimed_at timestamptz`, `gate_pass_code text`, `gate_pass_issued_at timestamptz`, nullable `email_optional` / synthetic placeholder auth user Strategy *(see Design Choice below)* | Allow passwordless/claimable booth participants in the exact same `profiles` table without breaking foreign keys to `auth.users(id)`. |
| `public.gate_pass_scans` *(new)* | `id uuid pk`, `pass_kind text check (pass_kind in ('participant','volunteer'))`, `user_id uuid references profiles(id)`, `pass_code text not null`, `scan_date date not null`, `scanned_at timestamptz not null default now()`, `scanned_by text not null`, `unique (pass_kind, user_id, scan_date)` | Atomic 1-scan-per-day guarantee (plus total count `<= 3` for volunteers via trigger/check). |
| `public.registrations` | `source text not null default 'online' check (source in ('online','booth'))`, `receipt_no text unique`, `collected_by_admin text`, `collected_at timestamptz`, `payment_method text not null default 'online' check (payment_method in ('online','cash','free'))`, `guardian_consent_at_desk boolean not null default false`, `guardian_consent_by text`, `guardian_consent_at timestamptz` | Booth attribution, cash/online distinction, receipt numbers, under-13 desk guardian consent audit. |
| `public.cyber_pass_orders` | `source text not null default 'online' check (source in ('online','booth'))`, `receipt_no text unique`, `collected_by_admin text`, `payment_method text not null default 'online' check (payment_method in ('online','cash'))`, make `txn_id` nullable when `source = 'booth'` (`check (source = 'booth' or txn_id is not null)`) | Booth Cyber Pass orders approved immediately on cash payment without bKash/Nagad TxID. |
| `public.refund_queue` *(new)* | `id uuid pk`, `user_id uuid references profiles(id)`, `registration_id uuid references registrations(id)`, `cyber_pass_order_id uuid references cyber_pass_orders(id)`, `amount_bdt numeric(10,2) not null`, `payment_method text not null check (payment_method in ('online','cash'))`, `receipt_or_txn text`, `reason text not null`, `status text not null default 'pending' check (status in ('pending','refunded','waived','dismissed'))`, `created_by text`, `resolved_by text`, `resolved_at timestamptz`, `note text`, `created_at timestamptz not null default now()` | Tracks manual refunds queued when an approved volunteer's paid online/cash registrations are auto-archived (`T11`). Shows payment method (`online` / `cash`). |

> **Important Architectural Note on `profiles.id -> auth.users(id)` for Booth Participants (`T17`):**  
> Currently `public.profiles(id)` has a foreign key `references auth.users(id) on delete cascade`. A booth participant has **no login at registration time** and **email is optional**, yet prompt rules require:  
> *"Same person system. A booth person is a normal participant record marked as registered at the booth (`source = 'booth'`). They get the same per-person pass, scans, archive, counts and admin person view as online users. They have no login. They can claim an online account later with their phone number or email."*  
> **Recommended SQL approach (no edge function needed):**  
> Option A (cleanest schema change): Drop `profiles_id_fkey` (`references auth.users`) OR add nullable `auth_user_id uuid unique references auth.users(id)` while keeping `profiles.id uuid primary key default gen_random_uuid()`! When an online user signs up, `auth.uid() = id` (if unclaimed) **or** a claim RPC/trigger links `profiles.auth_user_id = auth.uid()` and updates helpers from `where id = auth.uid()` to `public.current_profile_id()` (which checks `auth.uid()` against `id` and `auth_user_id`). Wait — if `registrations.user_id` references `profiles(id)` instead of `auth.users(id)`, existing online rows keep `profiles.id = auth.uid()` unchanged and booth rows simply generate a new `profiles.id` with `auth_user_id = null` until claimed!  
> *(Let's inspect all foreign keys referencing `auth.users(id)` in `schema.sql` and `admin-upgrade.sql` before writing Phase D SQL — flagged in Section 6.)*

### 3.2 SQL Functions to Create / Update

1. **`v2-27-t10-per-person-passes.sql` (T10)**
   - Add `profiles.gate_pass_code` / `gate_pass_issued_at` + auto-issue trigger + backfill.
   - Create `public.gate_pass_scans` with `(pass_kind, user_id, scan_date)` unique index.
   - Update `public.my_gate_passes()` to return both the participant's single personal pass + daily scan history (`scans_today`, `total_scans`, `scans[]`) + list of active segments included on that pass.
   - Update `public.admin_lookup_gate_pass(t, p_code)` and `public.admin_confirm_gate_pass(t, p_code)` to check archive/ban, check at least one non-rejected active registration (excluding Cyber Pass dummy row if none — wait: Cyber Pass itself isn't a registration unless 4 quizzes are registered!), enforce `unique(pass_kind, user_id, scan_date)` in `Asia/Dhaka` (`(pg_catalog.now() at time zone 'Asia/Dhaka')::date`), record `attended` as needed, and return today's scan stamp (`TODAY_ALREADY_SCANNED` if already scanned on that Dhaka calendar date). Keep walk-in pass lookup working read-only.
   - Update `public.admin_gate_pass_history(t, p_limit)` to read from `gate_pass_scans` joined to `profiles` (plus historical walk-ins).

2. **`v2-28-t11-volunteer-rules.sql` (T11)**
   - Enforce volunteer scan limits in `admin_lookup_volunteer_pass(t, p_pass_id)` and add/merge **`admin_confirm_volunteer_pass(t, p_pass_id)`** (or support `VOL-...` inside `admin_confirm_gate_pass` directly so one scanner handles both QR types!):
     - Enforce **max 3 scans total** across carnival (`count(*) >= 3` -> `'VOLUNTEER_LIMIT_REACHED'`), **max 1 scan per day** (`(now() at time zone 'Asia/Dhaka')::date` -> `'ALREADY_SCANNED_TODAY'`), active `status = 'approved'`, not archived/deleted/banned.
   - Update `public.my_volunteer_pass()` to return total scans (`0..3`), `scanned_today`, and `scans[]`.
   - Update `public.admin_update_volunteer(...)`:
     - When status transitions to `'approved'`:
       - Issue `VOL-...` pass if absent.
       - Automatically **archive** all non-archived competition `registrations` for `p_id` (`archived_at = now()`, `archived_by = aid`, `archive_reason = 'Approved as volunteer'`) and record `audit_logs`.
       - For every archived paid registration (`coalesce(payment_amount_bdt, fee, 0) > 0` and `status = 'approved'` and not fee-waived), insert a row into `public.refund_queue` with `payment_method` (`'cash'` for booth / `'online'` for online), `receipt_or_txn`, and `amount_bdt`.
       - *(Check Q3 in Section 6 regarding Cyber Pass orders held by an approved volunteer!)*
   - Competition registration guards (`register()`, both signatures, `request_cyber_pass()`, and booth registration RPC):
     - Allow `pending` and `shortlisted` volunteer applicants to register normally.
     - Block `approved` volunteers (`and v.status = 'approved'`) consistently across both `volunteers` and `volunteer_applications` (`v2-13` previously checked `volunteers.status <> 'rejected'`, verify whether `volunteers` legacy table needs alignment too).
   - Add `admin_refund_queue(t)` & `admin_mark_refund_done(t, p_refund_id, p_note)` (`finance_admin` & `super_admin`) to view/settle manual refunds cleanly.

3. **`v2-29-t13-person-view.sql` (T13)**
   - Add `public.admin_person_view(t uuid, p_user_id uuid)` (`super_admin`, `finance_admin`, `checkin_desk`, `segment_judge`, `volunteer_ca_lead`, with the exact existing role field redactions applied — e.g. `checkin_desk` and `segment_judge` do not receive financial refs/phone/guardian contact unless needed): returns complete person object, `gate_pass` + `scans`, active & archived `registrations` (archived shown only to `super_admin`), `cyber_pass` order, `volunteer_application`, `ca_application`, `certificates`, `notifications`, and `refunds`.
   - `adminops.js` adds `"View full record"` button in `participants()` / `profileEditor()` + **T12** `"Download Pass PNG"` button reusing a shared `web/src/js/core/pass-card.js` (extracted cleanly from `account.js` so zero code is duplicated).

4. **`v2-30-t17-offline-booth.sql` (T17)**
   - Table adjustments for `source`, `auth_user_id`, `receipt_no`, nullable `txn_id` for booth Cyber Pass, `guardian_consent_at_desk` + who/when.
   - Daily sequential / unique receipt generator (`BOOTH-YYYYMMDD-XXXX` or `BTH-XXXXXXXX`).
   - RPC `public.admin_booth_lookup_phone(t, p_phone)`: callable by `booth_desk` & `super_admin` to search existing `profiles` by normalized phone BEFORE creating a duplicate person (returns minimal identity + already-registered `event_slug[]` + active `cyber_pass` boolean so desk avoids duplicate segment entries).
   - RPC `public.admin_booth_bootstrap(t)`: returns open non-hidden `events`, `cyber_pass_settings`, active `promo_codes`/`ca_applications` lookup validator, so `booth_desk` UI knows prices/rules without exposing other participants' full directory (`admin_data` stays clean!).
   - RPC `public.admin_booth_register(t, p_payload jsonb)` (`booth_desk` & `super_admin`):
     - Validates student details: full name (2–100 chars), school (2–150 chars), class (`5..12` strict!), phone (normalized valid BD/intl >= 7 digits), optional email.
     - Under-13 check: guardian phone optional at booth, **mandatory** `p_guardian_consent = true` if `class <= 7` or age `< 13` (wait — let's confirm exact "under 13" age vs class rule in Section 6 Question Q4!). Records `guardian_consent_at_desk = true`, `guardian_consent_by = aid`, `guardian_consent_at = now()`.
     - Blocks if profile is banned, deleted, archived, or an **approved** volunteer (`T11`).
     - Allows registration even when `site_config.registrations_open = false` or outside `registration_opens..registration_deadline`. Still strictly blocks `events.is_hidden = true` or `events.is_open = false` (except if Cyber Pass cart item is selected and `cyber_pass_settings.active = true`).
     - Supports multiple selected event slugs + optional `include_cyber_pass: boolean`:
       - When `include_cyber_pass = true`: inserts/approves `cyber_pass_orders(source='booth', payment_method='cash', status='approved', receipt_no=..., collected_by_admin=aid, amount=settings.price)` AND inserts the 4 quiz registrations (`it-olympiad`, `quiz-marvel-dc`, `quiz-anime`, `quiz-gaming`) with `fee = 0`, `payment_amount_bdt = 0`, `status = 'approved'`, `source = 'booth'`, `receipt_no = ...`!
     - Reuses promo code / CA code discount calculation (`promo_codes` increment `uses` / `ca_applications` validation).
     - Enforces total cash expected vs `cash_received` entered (`>= net_total`), NO bKash/Nagad TxID stored, NO email/SMS queued or promised.
     - Enforces unique `(event_slug, user_id)` (non-archived) — no duplicate segment registrations.
     - Returns full receipt JSON + unified `profiles.gate_pass_code` ready for immediate screen preview, print, and PNG download (`T12`).
   - RPC `public.admin_booth_daily_report(t, p_date date default null)` (`booth_desk` sees ONLY rows where `collected_by_admin = app.admin_id`; `super_admin` sees all booth admins broken down per admin + per day: people count, registrations count, Cyber Pass count, total cash collected, plus individual receipt rows).
   - RPC `public.claim_booth_profile(p_phone text, p_email text)` *(or automatic link on signup/profile completion in `syncProfileForUser`)* so booth participants can claim their online account later using their verified phone number or email without losing passes/registrations.

---

## 4. Exact SQL Execution Order

1. `supabase/v2-27-t10-per-person-passes.sql` (Person pass + `gate_pass_scans` + 1-scan/day rules + backfill)
2. `supabase/v2-28-t11-volunteer-rules.sql` (Volunteer 3-scan/1-per-day cap + auto-archive on approval + `refund_queue` + approved-volunteer DB block)
3. `supabase/v2-29-t13-person-view.sql` (`admin_person_view` RPC + read refinements)
4. `supabase/v2-30-t17-offline-booth.sql` (Booth `source`, `auth_user_id`/claim columns, booth RPCs, daily cash report, Cyber Pass cart integration)

Frontend changes will live in:
- `web/src/js/core/pass-card.js` (new shared canvas PNG + QR card helper for T12 + T17 + Profile)
- `web/src/js/account/account.js` (unified T10 pass display, T11 volunteer 3-scan meter, booth profile claim prompt, use shared `pass-card.js`)
- `web/src/js/admin/adminops.js` (wire `boothDesk`, Person View trigger & dialog T13, Download Pass PNG T12, updated dashboard & refund queue UI)
- `web/src/js/admin/admin-extras.js` (daily scan handling in `gatePass` for both participant `GP-` and volunteer `VOL-` 1/day + 3-scan limit; replace `"Add walk-in"` button with `"Open Booth desk"` link navigating to `booth` tab cleanly — check access by role)
- `web/admin2k7q/index.html`, `web/index.html`, `web/sw.js` precache list (register `pass-card.js`)

---

## 5. Risks & Mitigations

| Risk | Severity | Mitigation |
|---|---|---|
| **FK breakage when detaching `profiles.id` from `auth.users(id)`** for booth participants with no email/login | High | Inspect every table FK & trigger referencing `auth.users(id)` (`registrations`, `cyber_pass_orders`, `volunteer_applications`, `ca_applications`, `user_notifications`, `certificates`, `typing_attempts`) and migrate those pointing to `auth.users` onto `profiles(id)` first if any remain, plus test online signup & claim carefully on the test Supabase project. |
| **Time zone drift on "one scan per day"** (`UTC` vs `Asia/Dhaka` `+06:00`) | High | Compute `scan_date := (pg_catalog.now() at time zone 'Asia/Dhaka')::date` strictly inside Postgres, never trusting client clock. |
| **Race condition on concurrent QR scans** at two gate tablets | Medium | Insert into `gate_pass_scans` relying on `unique(pass_kind, user_id, scan_date)` + `ON CONFLICT DO NOTHING RETURNING id` inside transaction so a simultaneous double scan at two phones succeeds only once. |
| **Online claim hijacking** (someone typing another student's phone/email to hijack their booth pass) | High | Never let `claim` run unverified on arbitrary phone alone without OTP/verified phone match or matching name + school + DOB/PIN; require authenticated verified email match OR phone OTP / admin verification, or bind via verified phone/email flow carefully reviewed before execution. |
| **Approved volunteer refunds missing Cyber Pass orders** | Medium | Handle Cyber Pass orders explicitly alongside `registrations` in `v2-28` if approved volunteers hold paid Cyber Passes (see Q3). |
| **Double promo consumption on multi-event booth carts** | Medium | Compute promo/CA discount **once** per booth order / apply per eligible paid item consistently and increment `promo_codes.uses` atomically inside `admin_booth_register` transaction (`for update`). |

---

## 6. Open Questions (Need Owner Confirmation Before Coding Phase D)

1. **Q1 — Booth claim verification (`T17`):** When a booth-registered participant later signs up online to claim their record (matched by phone number or email), since Supabase Auth verifies email via confirmation link (not phone SMS OTP yet), is matching on **verified `auth.users.email`** (when optional email was given at booth) sufficient, or if no email was given at the booth should claiming by phone also require them to enter their `6-digit ID` (printed on their booth receipt/pass) so nobody can hijack another student's record by guessing a phone number?
2. **Q2 — Legacy `GP-` codes vs new personal `GP-` code (`T10`):** When a previously issued per-registration `GP-` code is scanned at the gate after Phase D goes live, should `admin_lookup_gate_pass` / `admin_confirm_gate_pass` automatically resolve it to the owner's unified person pass (respecting 1 scan per day), OR refuse old codes with `"Passes were updated — please download your unified personal pass from Profile → Passes"`?
3. **Q3 — Volunteer Cyber Pass auto-archive/refund (`T11`):** When a participant is approved as a volunteer, their competition `registrations` are archived and paid ones enter `refund_queue`. If they also purchased an approved **Cyber Pass** (which unlocks quizzes), should T11 also revoke/archive their `cyber_pass_orders` row and queue the Cyber Pass payment in `refund_queue` alongside event registrations?
4. **Q4 — "Under 13" check at the booth (`T17`):** `profiles` currently stores `class` (`5..12`) rather than `date_of_birth` or `age`. Should "under 13" at the booth trigger for **Classes 5–7** (typical age <= 13), **all booth students (`5–12`)**, or should we add an optional `age` / `"Student is under 13"` toggle in the booth form so the guardian-consent checkbox appears automatically whenever checked (or for Classes 5–7)?
5. **Q5 — Promo/CA discount across multi-segment booth cart (`T17`):** If a student registers for 3 events in one booth visit and enters a percentage promo/CA code (e.g. `10% off`) vs a fixed BDT discount (e.g. `৳50 off`), should a fixed discount apply once to the **cart total** or per **eligible paid event**, and does Cyber Pass (`cyber_pass_settings.price`) accept promo/CA discounts at the booth or stay fixed price as online?
6. **Q6 — Booth access to Check-in / Walk-in link (`T17`):** Since `booth_desk` is restricted strictly to the Booth desk section (`adminops.js`), when we replace `"Add walk-in"` on the Check-in desk (`admin-extras.js`, used by `checkin_desk` & `super_admin`) with `"Open Booth desk"`, `super_admin` can jump straight to `#booth` — what should `checkin_desk` see there (hide the button since `checkin_desk` cannot use Booth desk, or show a note `"Offline registrations are handled at the Booth desk"`)?
