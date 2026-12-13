-- v2-36: Set registration_opens back to 25 December 2026 (10:00 AM Asia/Dhaka),
-- preserving the existing registration_deadline (closing date). Safe to re-run (idempotent).

begin;

update public.site_config
set
  registration_opens = '2026-12-25 10:00:00+06',
  updated_at = pg_catalog.now()
where id = true;

commit;
