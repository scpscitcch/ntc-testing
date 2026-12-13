# Database Launch Reset Runbook (Phase E / `T15`)

> **WARNING:** Never run `reset_ntc_data('RESET NTC 1.0')` directly on production until you have tested the full reset and post-reset checks on your separate test Supabase project first.

## 1. Mandatory Pre-Reset Backups
1. In Admin Console (`/admin2k7q`) → **Bulk tools**, click **Download full JSON backup** and verify the file opens cleanly.
2. In **Supabase Dashboard → Database → Backups**, take a manual snapshot / verify a recent backup exists.
3. Export Storage buckets (`avatars` and `entries`) if any test/reference assets need to be kept locally.

---

## 2. Exact Table Inventory (`CLEARED` vs `KEPT`)

### Cleared Tables (FK-safe child-to-parent order inside `public.reset_ntc_data`)
| Table | Action | Why |
|---|---|---|
| `public.support_replies` | Deleted | Admin/email/SMS replies tied to `support_tickets`. |
| `public.support_tickets` | Deleted | Test support messages and contact submissions. |
| `public.typing_attempts` | Deleted | Speed Typing exam submissions & telemetry. |
| `public.gate_pass_scans` | Deleted | Participant & volunteer daily QR entry scan logs. |
| `public.refund_queue` | Deleted | Volunteer/archived pass refund queue items. |
| `public.payment_review_log` | Deleted | Registration payment approvals/rejections/waivers (no cascade FK to `registrations`). |
| `public.certificates` | Deleted | Issued participant/volunteer/CA/winner certificates. |
| `public.user_notifications` | Deleted | Per-user notification inbox messages. |
| `public.members` | Deleted | Registration team member email rows. |
| `public.registrations` | Deleted | Competition segment registrations & scores. |
| `public.walk_in_registrations` | Deleted | Legacy walk-in registrations. |
| `public.walk_in_participants` | Deleted | Legacy walk-in participant records. |
| `public.cyber_pass_orders` | Deleted | Cyber Pass purchase requests and approvals. |
| `public.volunteer_applications` | Deleted | Volunteer applications, duty rosters, `VOL-` pass IDs. |
| `public.ca_applications` | Deleted | Campus Ambassador applications and `CA` codes. |
| `public.volunteers` | Deleted | Legacy volunteer table rows. |
| `public.notify_signups` | Deleted | "Notify me" email leads. |
| `public.admin_login_attempts` | Deleted | Rate-limiter brute-force history. |
| `public.login_lookups` | Deleted | Public email-lookup rate-limiter history. |
| `public.admin_sessions` | Deleted | Forces admins to sign in cleanly after reset. |
| `public.profiles` | Deleted | Participant profiles (`exam_code`, `gate_pass_code`, phones, schools). |

### Kept / Reset Tables
| Table | Action | Why |
|---|---|---|
| `public.promo_codes` | Kept (`uses` reset to `0`) | Preserves configured discount coupons ready for reuse. |
| `public.events` | Kept | Segment setup, fees, team limits, room numbers. |
| `public.schedule_slots` | Kept | Published event timetable. |
| `public.site_config` | Kept | Registration windows, bKash/Nagad/Rocket numbers, feature switches. |
| `public.site_content` | Kept | Editable CMS text copy. |
| `public.sponsors` | Kept | Sponsors and partner logos. |
| `public.faqs` | Kept | Public FAQ entries. |
| `public.notices` | Kept | Public announcements and downloadable notices. |
| `public.cyber_pass_settings` | Kept | Cyber Pass price, active flag, payment instructions. |
| `public.typing_passages` | Kept | Speed Typing competition passages. |
| `public.admin_accounts` | Kept | Role-based admin accounts (`super_admin`, `finance_admin`, etc.). |
| `public.admin_secret` | Kept | Legacy admin secret hash table. |
| `public.admins` | Kept | Linked Supabase Auth super-admin user IDs. |
| `public.audit_logs` | Kept (+1 `RESET` summary row) | Preserves append-only audit log and records exact reset counts & executor. |
| `auth.users` | Kept by SQL RPC | Auth users live in `auth` schema; handle separately below if purging test signups. |

---

## 3. Exact Execution Steps (SQL Editor ONLY)

1. Install the function once by running [`supabase/v2-31-t15-database-reset.sql`](../supabase/v2-31-t15-database-reset.sql) in the Supabase SQL Editor.
2. Execute the reset with the exact confirmation phrase:
   ```sql
   select public.reset_ntc_data('RESET NTC 1.0');
   ```
   Verify the returned JSON shows `"ok": true` and expected row counts in `"cleared_by_table"`.

---

## 4. Manual Dashboard Steps After Running SQL

1. **Empty Storage Buckets (Supabase Dashboard → Storage):**
   - Empty `avatars` bucket (uploaded profile photos).
   - Empty `entries` bucket (creative submission uploads).
   - Do **not** delete the buckets themselves — only their test files.
2. **Clean Test Accounts in `auth.users` (Supabase Dashboard → Authentication → Users):**
   - `reset_ntc_data()` intentionally does **not** touch `auth.users` so admin/owner auth accounts are never locked out.
   - Manually delete test participant users in **Authentication → Users** if you want those emails reusable as fresh signups (make sure you do NOT delete any owner/admin user listed in `public.admins` or `public.admin_accounts.user_id`).

---

## 5. Post-Reset Verification Checklist (Run in SQL Editor)

```sql
select
  (select count(*) from public.profiles)          as profiles_left,
  (select count(*) from public.registrations)     as regs_left,
  (select count(*) from public.members)           as members_left,
  (select count(*) from public.gate_pass_scans)   as gp_scans_left,
  (select count(*) from public.refund_queue)      as refunds_left,
  (select count(*) from public.cyber_pass_orders) as cyber_orders_left,
  (select count(*) from public.volunteer_applications) as vol_apps_left,
  (select count(*) from public.ca_applications)   as ca_apps_left,
  (select count(*) from public.events)            as events_kept,
  (select count(*) from public.admin_accounts)    as admins_kept,
  (select coalesce(sum(uses), 0) from public.promo_codes) as promo_uses_reset;

-- Confirm reset audit row was written:
select admin_id, action, table_name, record_id, new_data, created_at
from public.audit_logs
where action = 'RESET'
order by created_at desc
limit 3;
```
Expected: all `*_left` counts = `0`, `promo_uses_reset` = `0`, `events_kept > 0`, `admins_kept > 0`, and 1 new `RESET` row in `audit_logs`.
