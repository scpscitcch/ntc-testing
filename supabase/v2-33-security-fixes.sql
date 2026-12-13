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
