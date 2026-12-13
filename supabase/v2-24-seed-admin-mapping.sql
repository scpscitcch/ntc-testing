-- Phase B (T8) Seed: Migrate legacy public.admins rows into public.admin_accounts.
-- Run AFTER v2-23-phase-b-security.sql in the Supabase SQL Editor.
--
-- Schema link explanation:
--   Legacy `public.admins` has only `(user_id uuid)` referencing `auth.users(id)`.
--   `public.admin_accounts` previously had only `(username, password_hash, role, active)`
--   with no `user_id` or `email` column. This script adds nullable `user_id` and `email`
--   columns to `public.admin_accounts` so `public.admins.user_id -> auth.users.id -> email`
--   links deterministically and idempotently (`ON CONFLICT (user_id)` preserves any password
--   set later in the Admin accounts panel).
--
-- IMPORTANT:
--   super_admin_emails below is intentionally EMPTY because no super_admin email list was
--   provided yet. Every unmapped legacy row receives the lowest-privilege role `checkin_desk`,
--   NEVER `super_admin` by default. Fill in approved lowercase super_admin emails before
--   running this script in production, or run as-is if all legacy rows should start as
--   checkin_desk.

alter table public.admin_accounts
  add column if not exists user_id uuid unique references auth.users(id) on delete set null,
  add column if not exists email text;

do $$
declare
  -- <<< PUT APPROVED LOWERCASE SUPER ADMIN EMAILS HERE (e.g. array['lead@example.com']) >>>
  super_admin_emails pg_catalog.text[] := array[]::pg_catalog.text[];
  rec record;
  base_name pg_catalog.text;
  uname pg_catalog.text;
  target_role pg_catalog.text;
  locked_hash pg_catalog.text;
begin
  for rec in
    select a.user_id, pg_catalog.lower(coalesce(u.email, '')) as email
    from public.admins a
    join auth.users u on u.id = a.user_id
  loop
    if rec.email <> '' and rec.email = any(super_admin_emails) then
      target_role := 'super_admin';
    else
      target_role := 'checkin_desk';
    end if;

    base_name := pg_catalog.regexp_replace(
      pg_catalog.split_part(coalesce(nullif(rec.email, ''), 'legacy'), '@', 1),
      '[^a-zA-Z0-9._-]',
      '_',
      'g'
    );
    if pg_catalog.length(base_name) < 1 then
      base_name := 'legacy';
    end if;
    uname := pg_catalog.left(base_name, 31) || '_' || pg_catalog.left(pg_catalog.replace(rec.user_id::pg_catalog.text, '-', ''), 8);

    -- Unguessable random bcrypt placeholder: legacy accounts cannot sign in with a password
    -- until a Super Admin explicitly assigns a 20+ character password in Admin accounts.
    locked_hash := extensions.crypt(
      pg_catalog.gen_random_uuid()::pg_catalog.text || pg_catalog.clock_timestamp()::pg_catalog.text,
      extensions.gen_salt('bf', 10)
    );

    insert into public.admin_accounts (username, password_hash, role, active, user_id, email)
    values (uname, locked_hash, target_role, true, rec.user_id, nullif(rec.email, ''))
    on conflict (user_id) do update
      set email = excluded.email,
          role = excluded.role;
  end loop;
end $$;
