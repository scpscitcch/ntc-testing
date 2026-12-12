-- v2-16: security hardening (ROADMAP 7.1, 7.2, 7.3, 7.5). Additive; no data is deleted.

-- Helper: short hash of the caller's IP (from PostgREST request headers). Never stores the raw IP.
create or replace function public.v2_client_ip_hash()
returns text language plpgsql stable set search_path to '' as $$
declare h text := current_setting('request.headers', true); ip text;
begin
  if h is null or h = '' then return 'none'; end if;
  ip := pg_catalog.split_part(coalesce((h::json->>'x-forwarded-for'), (h::json->>'x-real-ip'), ''), ',', 1);
  return pg_catalog.left(pg_catalog.encode(extensions.digest(pg_catalog.btrim(ip) || ':ntc', 'sha256'), 'hex'), 24);
exception when others then return 'none';
end $$;
revoke all on function public.v2_client_ip_hash() from public, anon, authenticated;

-- 7.1 Phone -> email lookup: limit lookups per IP (20 per 15 minutes) so emails can't be harvested in bulk.
create table if not exists public.login_lookups(ip_hash text not null, at timestamptz not null default now());
create index if not exists login_lookups_ip_at on public.login_lookups(ip_hash, at);
alter table public.login_lookups enable row level security;
revoke all on public.login_lookups from anon, authenticated;

create or replace function public.resolve_login_email(p_identifier text)
returns text language plpgsql volatile security definer set search_path to '' as $function$
declare
  q text := trim(coalesce(p_identifier, ''));
  norm text;
  matched_emails text[];
  ip text := public.v2_client_ip_hash();
begin
  if q = '' then return null; end if;
  if pg_catalog.strpos(q,'@') > 0 then return pg_catalog.lower(q); end if;
  delete from public.login_lookups where at < pg_catalog.now() - interval '1 hour';
  if (select pg_catalog.count(*) from public.login_lookups where ip_hash = ip and at > pg_catalog.now() - interval '15 minutes') >= 20 then
    raise exception 'Too many attempts. Please wait a few minutes, or log in with your email address.';
  end if;
  insert into public.login_lookups(ip_hash) values (ip);
  norm := public.normalize_phone(q);
  if pg_catalog.length(norm) < 7 then return null; end if;
  select pg_catalog.array_agg(pg_catalog.lower(u.email)) into matched_emails
  from public.profiles p join auth.users u on u.id = p.id
  where p.deleted_at is null and public.normalize_phone(p.phone) = norm;
  if matched_emails is null or pg_catalog.cardinality(matched_emails) = 0 then return null; end if;
  if pg_catalog.cardinality(matched_emails) > 1 then
    raise exception 'Multiple accounts use this phone number. Please log in with your email address.';
  end if;
  return matched_emails[1];
end $function$;

-- 7.2 Old single-password admin login (approved to disable). Function is kept, only its access is removed.
revoke all on function public.admin_login(text) from public, anon, authenticated;

-- 7.3 Contact form spam: per-IP, per-email and overall hourly limits, plus length limits.
alter table public.support_tickets add column if not exists ip_hash text;
create or replace function public.v2_support_ticket_guard()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  new.ip_hash := public.v2_client_ip_hash();
  if pg_catalog.length(coalesce(new.message,'')) > 5000 or pg_catalog.length(coalesce(new.subject,'')) > 200
     or pg_catalog.length(coalesce(new.name,'')) > 120 or pg_catalog.length(coalesce(new.email,'')) > 200 then
    raise exception 'Your message is too long.';
  end if;
  if (select pg_catalog.count(*) from public.support_tickets where ip_hash = new.ip_hash and new.ip_hash <> 'none' and created_at > pg_catalog.now() - interval '1 hour') >= 5
     or (select pg_catalog.count(*) from public.support_tickets where pg_catalog.lower(email) = pg_catalog.lower(new.email) and created_at > pg_catalog.now() - interval '1 hour') >= 3
     or (select pg_catalog.count(*) from public.support_tickets where created_at > pg_catalog.now() - interval '1 hour') >= 200 then
    raise exception 'You have sent several messages already. Please wait a while before sending another.';
  end if;
  return new;
end $$;
drop trigger if exists v2_support_ticket_guard on public.support_tickets;
create trigger v2_support_ticket_guard before insert on public.support_tickets for each row execute function public.v2_support_ticket_guard();

-- 7.5 One account per phone number (existing data has no duplicates).
create or replace function public.v2_profile_phone_unique()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.phone is not null and pg_catalog.length(public.normalize_phone(new.phone)) >= 7
     and (tg_op = 'INSERT' or public.normalize_phone(new.phone) is distinct from public.normalize_phone(old.phone))
     and exists(select 1 from public.profiles p where p.id <> new.id and p.deleted_at is null
                and public.normalize_phone(p.phone) = public.normalize_phone(new.phone)) then
    raise exception 'This phone number is already used by another account.';
  end if;
  return new;
end $$;
drop trigger if exists v2_profile_phone_unique on public.profiles;
create trigger v2_profile_phone_unique before insert or update of phone on public.profiles for each row execute function public.v2_profile_phone_unique();
