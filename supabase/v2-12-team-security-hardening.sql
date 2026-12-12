-- Copied from scpscitcch/ntc-testing@668ce84 supabase/security-hardening.sql for NTC v2 (12 Dec 2026).
-- Security hardening pass (from authorized external audit).
-- Run in Supabase SQL Editor AFTER admin.sql / admin-upgrade.sql and all
-- other upgrade files. Idempotent: safe to re-run.
--
-- What this changes:
--  1. Brute-force throttling on admin_login(username, password):
--     5 failed attempts for the same username within 15 minutes locks that
--     username out (previously unlimited online password guessing was possible
--     against the public RPC endpoint).
--  2. The legacy single-password admin_login(text) endpoint is revoked from
--     anon/authenticated (the panel uses the username+password version only).
--  3. Defense-in-depth lockdown re-asserted: RLS enabled and anon (plus
--     authenticated where the browser has no business reading the table)
--     revoked on every sensitive table, in case of drift between the
--     admin.sql / admin-upgrade.sql / release-auth-upgrade.sql variants.
--     Tables the site intentionally reads as authenticated users keep their
--     existing own-row RLS policies untouched.
--  4. set_admin_password stays callable only by postgres/service_role.

-- ---------------------------------------------------------------------------
-- 1. Login throttling
-- ---------------------------------------------------------------------------
create table if not exists public.admin_login_attempts(
  username text not null,
  attempted_at timestamptz not null default now(),
  success boolean not null default false
);
create index if not exists admin_login_attempts_user_time_idx
  on public.admin_login_attempts(username, attempted_at);
alter table public.admin_login_attempts enable row level security;
revoke all on public.admin_login_attempts from public, anon, authenticated;

create or replace function public.admin_login(p_username text, p_password text)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  a public.admin_accounts;
  tok pg_catalog.uuid;
  x pg_catalog.text := pg_catalog.encode(extensions.digest(p_password, 'sha256'), 'hex');
  fails pg_catalog.int4;
begin
  delete from public.admin_login_attempts where attempted_at < pg_catalog.now() - interval '1 hour';

  select pg_catalog.count(*) into fails
  from public.admin_login_attempts
  where username = p_username and not success
    and attempted_at > pg_catalog.now() - interval '15 minutes';
  if fails >= 5 then
    raise exception 'Too many failed login attempts for this account. Try again in 15 minutes.';
  end if;

  select * into a from public.admin_accounts where username = p_username and active;
  if a.username is null or extensions.crypt(x, a.password_hash) <> a.password_hash then
    insert into public.admin_login_attempts(username, success) values (p_username, false);
    return null;
  end if;

  delete from public.admin_login_attempts where username = p_username;
  delete from public.admin_sessions where expires < pg_catalog.now();
  insert into public.admin_sessions(admin_id, role) values (a.username, a.role) returning token into tok;
  return tok;
end $$;
revoke all on function public.admin_login(text, text) from public;
grant execute on function public.admin_login(text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2 + 4. Revoke legacy/over-privileged endpoints (guarded: no-op if absent)
-- ---------------------------------------------------------------------------
do $$
begin
  if pg_catalog.to_regprocedure('public.admin_login(text)') is not null then
    execute 'revoke all on function public.admin_login(text) from public, anon, authenticated';
  end if;
  if pg_catalog.to_regprocedure('public.set_admin_password(text)') is not null then
    execute 'revoke all on function public.set_admin_password(text) from public, anon, authenticated';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Table lockdown (RLS on; browser roles revoked where they have no
--    legitimate direct access). Security-definer RPCs (owned by postgres)
--    are unaffected: they do not go through these grants/policies.
-- ---------------------------------------------------------------------------
do $$
declare
  t pg_catalog.text;
begin
  -- Owner-only tables: no browser role may read/write them directly at all.
  foreach t in array array[
    'admin_accounts', 'admin_sessions', 'admin_secret', 'audit_logs',
    'payment_review_log', 'promo_codes', 'certificates',
    'walk_in_participants', 'walk_in_registrations',
    'typing_attempts', 'typing_passages', 'admin_login_attempts'
  ] loop
    if pg_catalog.to_regclass('public.' || t) is not null then
      execute pg_catalog.format('alter table public.%I enable row level security', t);
      execute pg_catalog.format('revoke all on public.%I from public, anon, authenticated', t);
    end if;
  end loop;

  -- Participant tables: authenticated users keep their own-row policies;
  -- the anon role gets nothing.
  foreach t in array array[
    'profiles', 'registrations', 'members', 'volunteers',
    'volunteer_applications', 'ca_applications', 'user_notifications'
  ] loop
    if pg_catalog.to_regclass('public.' || t) is not null then
      execute pg_catalog.format('alter table public.%I enable row level security', t);
      execute pg_catalog.format('revoke all on public.%I from anon', t);
    end if;
  end loop;

  -- Support tickets: public may INSERT (contact form, own-row policy checks),
  -- but nobody browser-side may read or modify them.
  if pg_catalog.to_regclass('public.support_tickets') is not null then
    execute 'alter table public.support_tickets enable row level security';
    execute 'revoke select, update, delete on public.support_tickets from anon, authenticated';
  end if;
end $$;

notify pgrst, 'reload schema';
