-- v2-14 (12 Dec 2026, decided by Talha)
-- 1) Before registration opens (25 Dec), only admins may register, so they can test.
--    Admins = rows in public.admins (same check as public.is_admin()).
-- 2) Classes 5 and 6 may join only Rubik's Cube: every other event without a
--    minimum class now starts at Class 7. Existing limits (7+, 9+) are unchanged.
--    University (class 13) is not affected by min_class.

create or replace function public.v2_guard_registration_window()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare opens pg_catalog.timestamptz;
begin
  if coalesce(pg_catalog.current_setting('app.admin_id', true),'') <> '' then return new; end if;
  if exists(select 1 from public.admins where user_id = auth.uid()) then return new; end if;
  select registration_opens into opens from public.site_config where id = true;
  if opens is not null and pg_catalog.now() < opens then
    raise exception 'Registration opens on %', pg_catalog.to_char(opens at time zone 'Asia/Dhaka','DD Mon YYYY, HH12:MI AM');
  end if;
  return new;
end $function$;

update public.events set min_class = 7 where min_class is null and slug <> 'rubiks-cube';
update public.events set min_class = null, max_class = null where slug = 'rubiks-cube';
