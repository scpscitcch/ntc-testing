-- v2-33-security-fixes.sql
-- Idempotent security audit fixes (rate-limiting check_phone_available per IP hash,
-- and keying admin_login failed attempts by username + IP hash).
-- Base function definitions taken from live ntc-test (pg_get_functiondef).

-- ---------------------------------------------------------------------------
-- 1. Rate-limit check_phone_available per IP hash (30 checks / 15 minutes)
-- ---------------------------------------------------------------------------
create table if not exists public.phone_check_attempts (
  ip_hash text not null,
  at timestamptz not null default now()
);

create index if not exists phone_check_attempts_ip_at_idx
  on public.phone_check_attempts(ip_hash, at);

alter table public.phone_check_attempts enable row level security;
revoke all on public.phone_check_attempts from public, anon, authenticated;

create or replace function public.check_phone_available(p_phone text)
 returns boolean
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
declare
  norm pg_catalog.text := public.normalize_phone(p_phone);
  v_ip pg_catalog.text := public.v2_client_ip_hash();
begin
  delete from public.phone_check_attempts where at < pg_catalog.now() - interval '1 hour';

  if (
    select pg_catalog.count(*)
    from public.phone_check_attempts
    where ip_hash = v_ip
      and at > pg_catalog.now() - interval '15 minutes'
  ) >= 30 then
    raise exception 'Too many phone checks from this network. Please try again later.';
  end if;

  insert into public.phone_check_attempts(ip_hash) values (v_ip);

  if pg_catalog.length(norm) < 7 then
    return false;
  end if;

  return not exists(
    select 1
    from public.profiles p
    where p.deleted_at is null
      and (coalesce(p.source, 'online') <> 'booth' or p.claimed_at is not null)
      and public.normalize_phone(p.phone) = norm
      and (auth.uid() is null or p.id <> auth.uid())
  );
end $function$;

revoke all on function public.check_phone_available(text) from public;
grant execute on function public.check_phone_available(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Admin login: key failed attempts by (ip_hash, username), 5 tries / 15m
-- ---------------------------------------------------------------------------
alter table public.admin_login_attempts
  add column if not exists ip_hash text not null default 'none';

create index if not exists admin_login_attempts_user_ip_time_idx
  on public.admin_login_attempts(username, ip_hash, attempted_at);

create or replace function public.admin_login(p_username text, p_password text)
 returns uuid
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  a public.admin_accounts;
  tok pg_catalog.uuid;
  x pg_catalog.text := pg_catalog.encode(extensions.digest(p_password, 'sha256'), 'hex');
  fails pg_catalog.int4;
  v_ip pg_catalog.text := public.v2_client_ip_hash();
begin
  delete from public.admin_login_attempts where attempted_at < pg_catalog.now() - interval '1 hour';

  select pg_catalog.count(*) into fails
  from public.admin_login_attempts
  where username = p_username
    and ip_hash = v_ip
    and not success
    and attempted_at > pg_catalog.now() - interval '15 minutes';
  if fails >= 5 then
    raise exception 'Too many failed login attempts for this account from this network. Try again in 15 minutes.';
  end if;

  select * into a from public.admin_accounts where username = p_username and active;
  if a.username is null or extensions.crypt(x, a.password_hash) <> a.password_hash then
    insert into public.admin_login_attempts(username, ip_hash, success) values (p_username, v_ip, false);
    return null;
  end if;

  delete from public.admin_login_attempts where username = p_username and ip_hash = v_ip;
  delete from public.admin_sessions where expires < pg_catalog.now();
  insert into public.admin_sessions(admin_id, role) values (a.username, a.role) returning token into tok;
  return tok;
end $function$;

revoke all on function public.admin_login(text, text) from public;
grant execute on function public.admin_login(text, text) to anon, authenticated;
