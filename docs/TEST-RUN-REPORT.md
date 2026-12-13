# Test Run Report — `ntc-test` (`juhphbnoiuvenxinspgx`)

**Branch:** `feat/v2-ui-and-admin`  
**Test Supabase Project:** `ntc-test` (`juhphbnoiuvenxinspgx`, `ap-northeast-1`)  
**Safety Verification:** Confirmed empty pre-run (`0` tables in `public`, `0` rows in `auth.users`). Neither `plwjtngjtkhjqyrhjwqy` (team data) nor `irdffoyzzjhhbbgbyoqn` (live/production in `web/src/js/config.js`) was queried, modified, or targeted. No credentials or keys were written or logged, `web/src/js/config.js` was left untouched, no admin password was set, and `public.reset_ntc_data()` was not executed.

---

## 1. Migration Execution Table (`ntc-test` / `juhphbnoiuvenxinspgx`)

| Order | Script | Status | Notes |
|---|---|---|---|
| 1 | `supabase/schema.sql` | OK | Base tables and RLS policies created |
| 2 | `supabase/admin.sql` | OK | Initial admin tables/functions created (`admin_cms_save` & `admin_create_walkin` typo later fixed in `v2-32`) |
| 3 | `supabase/release-auth-upgrade.sql` | OK | Auth user sync triggers and storage policies created |
| 4 | `supabase/seed.sql` | OK | Initial event/site/CMS seed rows inserted |
| — | `supabase/admin-upgrade.sql` | Skipped | Skipped per run order |
| 5–33 | `supabase/v2-01` .. `supabase/v2-29` | OK | Executed sequentially; `v2-24-seed-admin-mapping.sql` kept with intentionally empty super-admin email list; `v2-26` (`3` chunks) & `v2-28` (`2` chunks) split cleanly at statement boundaries |
| 34 | `supabase/v2-30-t17-offline-booth.sql` | OK (after fix commit `2c2e21f`) | Initial run failed at line 348 (`type "pg_catalog.bigint" does not exist`); updated to `pg_catalog.int8` in commit `2c2e21f` and re-ran cleanly across 4 chunks |
| 35 | `supabase/v2-31-t15-database-reset.sql` | OK (after fix commit `2c2e21f`) | Updated lines 13–14 (`pg_catalog.bigint` -> `pg_catalog.int8`) in commit `2c2e21f`; definition created cleanly (function not executed) |
| 36 | `supabase/v2-32-fix-plpgsql-errors.sql` | OK (commit `c6b507b`) | Added idempotent `CREATE OR REPLACE FUNCTION` fixes for the 4 error-level bugs found by `plpgsql_check` (`admin_cms_save`, `admin_create_walkin`, `admin_import_marks`, `reset_ntc_data`) plus clearing `claim_attempts` in `reset_ntc_data` |

---

## 2. Static SQL Scan & `plpgsql_check` Results

### Static Scan (`supabase/*.sql`)
- Zero executable occurrences of invalid `pg_catalog` qualifiers such as `pg_catalog.coalesce`, `pg_catalog.nullif`, `pg_catalog.greatest`, `pg_catalog.least`, `pg_catalog.extract`, `pg_catalog.trim`, `pg_catalog.substring`, or `pg_catalog.bigint` (`v2-11` line 187 mentions `pg_catalog.least` in a comment only).
- Identified:
  - `pg_catalog.gen_random_pg_catalog.uuid()` typo in `admin.sql` lines `622`, `686` (twice), `822` (plus unused `admin-upgrade.sql` lines `511`, `575`, `711`).
  - Schema-qualified SQL keyword `pg_catalog.current_user` in `v2-31-t15-database-reset.sql:15`.

### `plpgsql_check` (v2.8, temporary on `ntc-test`, dropped after verification)
- **Before `v2-32`:** `32` trigger bindings checked (`0` findings); standalone PL/pgSQL functions had `4` errors (`admin_cms_save`, `admin_create_walkin`, `admin_import_marks`, `reset_ntc_data` line 15), `6` warnings, `7` extra warnings, `21` performance notices.
- **After `v2-32`:**
  - All `32` `public` trigger bindings: **0 errors, 0 warnings**.
  - All `3` fixed admin functions (`admin_cms_save`, `admin_create_walkin`, `admin_import_marks`) and all booth/pass/archive/security functions: **0 errors**.
  - `reset_ntc_data(text)`: **0 errors** at `v_caller` (`current_user` fix verified); `plpgsql_check` reported **1 static-analyzer error** at line 43 (`42P01: relation "public.{support_replies,support_tickets,typing_attempts,gate_pass_scan" does not exist`) because `plpgsql_check`'s static evaluator passes `v_clear_tables::text` instead of iterating array elements in `FOREACH v_tbl IN ARRAY v_clear_tables` when checking `EXECUTE pg_catalog.format('delete from public.%I', v_tbl)`. `reset_ntc_data` was not modified further or executed.
  - `6` pre-existing `warning` items intentionally left unchanged: `3` untyped string-literal coercions (`42804` in `admin_booth_register`, `admin_checkin_lookup`, `admin_import_participants`) and `3` unused loop variables (`00000` in `new_booth_claim_code`, `typing_score_text` x2).
- Cleanup: executed `DROP EXTENSION IF EXISTS plpgsql_check;` on `ntc-test`.

---

## 3. Verification Results (`4a`–`4f`)

### 4a. Functions & `EXECUTE` Grants
- `admin_booth_bootstrap(uuid)`: exists (`anon=true`, `authenticated=true`, `public=false`)
- `admin_booth_lookup_phone(uuid,text)`: exists (`anon=true`, `authenticated=true`, `public=false`)
- `admin_booth_register(uuid,jsonb)`: exists (`anon=true`, `authenticated=true`, `public=false`)
- `admin_booth_daily_report(uuid,date)`: exists (`anon=true`, `authenticated=true`, `public=false`)
- `admin_person_view(uuid,uuid)`: exists (`anon=true`, `authenticated=true`, `public=false`)
- `admin_set_registrations_open(uuid,boolean)`: exists (`anon=true`, `authenticated=true`, `public=false`)
- `claim_booth_profile(text,text)`: exists (`anon=false`, `authenticated=true`, `public=false`)
- `reset_ntc_data(text)`: exists (`anon=false`, `authenticated=false`, `public=false`) — preserved across `v2-32`
- `admin_cms_save(uuid,text,uuid,jsonb)`, `admin_create_walkin(uuid,jsonb)`, `admin_import_marks(uuid,jsonb)`: preserved exact prior grants (`anon=true`, `authenticated=true`, `public=true`)

### 4b. `profiles` Primary Key & Foreign Keys
- `profiles_id_fkey` to `auth.users(id)`: removed (`false`).
- `profiles.id` default: `gen_random_uuid()`.
- All `13` foreign keys referencing `public.profiles(id)` have `ON UPDATE CASCADE` (`update_action = 'c'`): `booth_claim_codes`, `booth_receipts`, `ca_applications`, `certificates`, `cyber_pass_orders`, `gate_pass_scans`, `refund_queue`, `registrations`, `support_tickets`, `typing_attempts`, `user_notifications`, `volunteer_applications`, `volunteers`.

### 4c. `booth_claim_codes` RLS & Privileges
- `relrowsecurity = true`.
- `anon`, `authenticated`, and `PUBLIC` have zero privileges on `public.booth_claim_codes`.

### 4d. Role Constraint
- `admin_accounts_role_check` enforces `role = ANY (ARRAY['super_admin', 'finance_admin', 'volunteer_ca_lead', 'segment_judge', 'cms_editor', 'checkin_desk', 'booth_desk'])`.

### 4e. Security Advisors (`get_advisors`, after dropping `plpgsql_check`)
- **ERROR findings:** **0**
- **WARN findings (`2` types):**
  - `anon_security_definer_function_executable` (`95` functions — expected for token-based admin RPCs and public read/signup RPCs whose authorization is enforced inside Postgres via `admin_check()` or explicit guards)
  - `authenticated_security_definer_function_executable` (`108` functions)
- **INFO findings (`1` type):**
  - `rls_enabled_no_policy` (`28` tables — internal/service tables locked down for RPC-only access)

### 4f. Rollback-Safe Smoke Tests (`BEGIN; ... ROLLBACK;` on `ntc-test`)
1. **Booth + Passes + Volunteer Guard (`v2-27`..`v2-30`):**
   - `admin_booth_register` (throwaway `booth_desk` session, class `10`, `code-debugging`, fee `150`): succeeded (`ok: true`, `receipt_no: BTH-20261213-0003`, `gate_pass_code: GP-1B5D6462301A`, `net_total_bdt: 150`).
   - `admin_person_view` (`super_admin` session): returned the unclaimed booth profile (`source: "booth"`, `regs_cnt: 1`).
   - `admin_confirm_gate_pass` on same Dhaka calendar date: scan 1 `CONFIRMED`; scan 2 refused (`ok: false`, `code: TODAY_ALREADY_SCANNED`). Same verified for volunteer `VOL-SMOKE001` pass (scan 1 `CONFIRMED`, scan 2 `TODAY_ALREADY_SCANNED`).
   - Approved volunteer booth registration attempt: refused (`"Approved volunteers cannot register for competition segments or Cyber Pass"`).
2. **Fixed `v2-32` Admin Functions (`admin_cms_save`, `admin_create_walkin`, `admin_import_marks`):**
   - `admin_cms_save` (`cms_editor` session, new FAQ with `p_id = null`): succeeded, returned UUID `bbb6d659-078e-4804-ac71-409043d49905`.
   - `admin_create_walkin` (`checkin_desk` session, free segment `poster-designing`): succeeded (`exam_code: 129888`).
   - `admin_import_marks` (`segment_judge` session, `score: 42.5` for `exam_code: 129888` on `poster-designing`): succeeded (`updated: 1`, `verified_score: 42.5` read back before rollback).
3. **Post-rollback read-only check:** confirmed `0` rows remaining in `profiles`, `registrations`, `gate_pass_scans`, `booth_receipts`, `booth_claim_codes`, `walk_in_participants`, `walk_in_registrations`, `admin_sessions`, `admin_accounts`, and `volunteer_applications` (`WHERE category = 'Smoke'` also `0` in `faqs`).

---

## 4. Deviations vs Design Docs (`PHASE-D-PLAN.md` / `PHASE-D-BOOTH-DESIGN.md`)
- `docs/PHASE-D-PLAN.md` predated Step 1's Option A decision (`auth_user_id` column vs dropping `profiles_id_fkey`) and Q1 (`claim_booth_profile(phone, email)` vs `claim_booth_profile(phone, claim_code)`). Actual schema/functions match `docs/PHASE-D-BOOTH-DESIGN.md` and approved decisions Q1–Q6 cleanly.
- `v2-32-fix-plpgsql-errors.sql` adds `'claim_attempts'` to `reset_ntc_data`'s `v_clear_tables` list so booth claim rate-limit records clear alongside `login_lookups`.

---

## 5. Not Verified in This Session
1. Executing `public.reset_ntc_data('RESET NTC 1.0')` (forbidden by safety rule).
2. Setting a live admin password via `public.set_admin_password(...)` or logging in through `/admin2k7q` against `ntc-test` (forbidden by safety rule).
3. Calling `claim_booth_profile(...)` end-to-end with a real `authenticated` Supabase Auth session JWT.
4. Physical phone camera QR scanning over HTTPS on `/admin2k7q`.

---

## 6. Manual Steps Remaining for the Owner
1. **Set admin password on `ntc-test`:** open the Supabase SQL Editor on `juhphbnoiuvenxinspgx` and run `select public.set_admin_password('<password >= 20 chars>');`.
2. **Add real super-admin emails:** populate `supabase/v2-24-seed-admin-mapping.sql` when ready to elevate specific legacy `public.admins` accounts above `checkin_desk`.
3. **Include `v2-32` in run order:** apply `supabase/v2-32-fix-plpgsql-errors.sql` immediately after `v2-31-t15-database-reset.sql` when running the migration chain on another environment.
4. **QR scanner HTTPS phone check:** sign in at `/admin2k7q` on a phone over HTTPS and scan a test `GP-...` or `VOL-...` pass.
5. **Service worker cache version bump:** increment `VERSION` in `web/sw.js` at merge time (per `TEAM-GUIDE.md` rule 6).
