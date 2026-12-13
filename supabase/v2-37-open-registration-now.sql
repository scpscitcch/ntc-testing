-- v2-37: Open registration immediately on ntc-test by setting registration_opens to now()
-- and ensuring registrations_open = true, keeping registration_deadline (closing date) unchanged.
-- Safe to re-run (idempotent).

begin;

update public.site_config
set
  registration_opens = pg_catalog.now(),
  registrations_open = true,
  updated_at = pg_catalog.now()
where id = true;

commit;
