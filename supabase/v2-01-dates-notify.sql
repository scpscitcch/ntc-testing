-- NTC 1.0 v2 · migration 01 — registration window dates + "Notify me" list
-- Safe to run more than once. Run after schema.sql, admin.sql, release-auth-upgrade.sql, seed.sql.

-- 1) Dates -----------------------------------------------------------------
alter table public.site_config add column if not exists registration_opens timestamptz;
alter table public.site_config add column if not exists event_end timestamptz;
alter table public.site_config add column if not exists notify_open boolean not null default true;

-- Decided 10 Dec 2026 (Asia/Dhaka = +06)
update public.site_config set
  registration_opens   = coalesce(registration_opens,   '2026-12-25 10:00:00+06'),
  registration_deadline= coalesce(registration_deadline,'2027-01-25 23:59:59+06'),
  event_start          = coalesce(event_start,          '2027-02-04 09:00:00+06'),
  event_end            = coalesce(event_end,            '2027-02-06 20:00:00+06')
where id = true;

-- Admin "Site settings" save: keep every existing field exactly as before and also accept the
-- new keys. A key that is missing from the payload leaves the stored value untouched, so the
-- current admin form (which does not send them yet) cannot wipe them.
create or replace function public.admin_save_site_config(t uuid,p_config jsonb) returns void language plpgsql security definer set search_path='' as $$ begin
 perform public.admin_check(t,array['cms_editor']);
 update public.site_config set maintenance_mode=coalesce((p_config->>'maintenance_mode')::pg_catalog.bool,false),maintenance_message=pg_catalog.left(coalesce(p_config->>'maintenance_message',''),500),
 registrations_open=coalesce((p_config->>'registrations_open')::pg_catalog.bool,false),volunteer_apps_open=coalesce((p_config->>'volunteer_apps_open')::pg_catalog.bool,false),ca_apps_open=coalesce((p_config->>'ca_apps_open')::pg_catalog.bool,false),results_public=coalesce((p_config->>'results_public')::pg_catalog.bool,false),
 announcement_enabled=coalesce((p_config->>'announcement_enabled')::pg_catalog.bool,false),announcement_text=pg_catalog.left(coalesce(p_config->>'announcement_text',''),500),announcement_url=pg_catalog.left(coalesce(p_config->>'announcement_url',''),500),teaser_video_url=pg_catalog.left(coalesce(p_config->>'teaser_video_url',''),500),
 event_start=nullif(p_config->>'event_start','')::pg_catalog.timestamptz,registration_deadline=nullif(p_config->>'registration_deadline','')::pg_catalog.timestamptz,
 bkash_number=pg_catalog.left(coalesce(p_config->>'bkash_number',''),40),nagad_number=pg_catalog.left(coalesce(p_config->>'nagad_number',''),40),rocket_number=pg_catalog.left(coalesce(p_config->>'rocket_number',''),40),payment_instructions=pg_catalog.left(coalesce(p_config->>'payment_instructions',''),1000),
 show_schedule=coalesce((p_config->>'show_schedule')::pg_catalog.bool,true),show_sponsors=coalesce((p_config->>'show_sponsors')::pg_catalog.bool,true),show_faqs=coalesce((p_config->>'show_faqs')::pg_catalog.bool,true),show_gallery=coalesce((p_config->>'show_gallery')::pg_catalog.bool,true),show_notices=coalesce((p_config->>'show_notices')::pg_catalog.bool,true),show_certificate_verification=coalesce((p_config->>'show_certificate_verification')::pg_catalog.bool,true),
 registration_opens=case when p_config ? 'registration_opens' then nullif(p_config->>'registration_opens','')::pg_catalog.timestamptz else registration_opens end,
 event_end=case when p_config ? 'event_end' then nullif(p_config->>'event_end','')::pg_catalog.timestamptz else event_end end,
 notify_open=case when p_config ? 'notify_open' then coalesce((p_config->>'notify_open')::pg_catalog.bool,true) else notify_open end,
 updated_at=pg_catalog.now() where id=true;
end $$;

-- 2) "Notify me when registration opens" list ------------------------------
create table if not exists public.notify_signups(
  id bigint generated always as identity primary key,
  email text not null check (pg_catalog.length(email) between 5 and 200),
  name text not null default '',
  source text not null default 'home',
  created_at timestamptz not null default now(),
  notified_at timestamptz);
create unique index if not exists notify_signups_email_key on public.notify_signups (pg_catalog.lower(email));
alter table public.notify_signups enable row level security;   -- no policies: reachable only through the functions below
revoke all on public.notify_signups from public, anon, authenticated;

create or replace function public.subscribe_notify(p_email text, p_name text default '') returns jsonb
language plpgsql security definer set search_path='' as $$
declare e pg_catalog.text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_email,'')));
        n pg_catalog.text := pg_catalog.left(pg_catalog.btrim(coalesce(p_name,'')),100);
begin
  if not coalesce((select notify_open from public.site_config where id=true),true) then raise exception 'The notify list is closed'; end if;
  if pg_catalog.length(e) > 200 or e !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' then raise exception 'Enter a valid email address'; end if;
  -- flood guard for the public endpoint
  if (select pg_catalog.count(*) from public.notify_signups where created_at > pg_catalog.now() - interval '1 minute') >= 40 then
    raise exception 'Too many sign-ups right now. Please try again in a minute.'; end if;
  insert into public.notify_signups(email,name) values(e,n) on conflict ((pg_catalog.lower(email))) do nothing;
  return pg_catalog.jsonb_build_object('ok',true);   -- same answer whether new or already on the list (no email probing)
end $$;
revoke all on function public.subscribe_notify(text,text) from public;
grant execute on function public.subscribe_notify(text,text) to anon, authenticated;

create or replace function public.admin_notify_list(t uuid) returns jsonb
language plpgsql security definer set search_path='' as $$ begin
  perform public.admin_check(t,array['cms_editor']);
  return (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',id,'email',email,'name',name,'source',source,'created_at',created_at,'notified_at',notified_at) order by created_at desc),'[]'::pg_catalog.jsonb) from public.notify_signups);
end $$;
revoke all on function public.admin_notify_list(uuid) from public;
grant execute on function public.admin_notify_list(uuid) to anon, authenticated;

create or replace function public.admin_notify_delete(t uuid, p_id bigint) returns void
language plpgsql security definer set search_path='' as $$ begin
  perform public.admin_check(t,array['cms_editor']);
  delete from public.notify_signups where id = p_id;
end $$;
revoke all on function public.admin_notify_delete(uuid,bigint) from public;
grant execute on function public.admin_notify_delete(uuid,bigint) to anon, authenticated;

-- 3) Server-side guard: online registrations cannot start before registration_opens -------
-- (register() already checks registrations_open + registration_deadline; this adds the opening time.
--  Inserts made inside an admin session — offline/cash registrations — are not blocked.)
create or replace function public.v2_guard_registration_window() returns trigger
language plpgsql security definer set search_path='' as $$
declare opens pg_catalog.timestamptz;
begin
  if coalesce(pg_catalog.current_setting('app.admin_id', true),'') <> '' then return new; end if;
  select registration_opens into opens from public.site_config where id = true;
  if opens is not null and pg_catalog.now() < opens then
    raise exception 'Registration opens on %', pg_catalog.to_char(opens at time zone 'Asia/Dhaka','DD Mon YYYY, HH12:MI AM');
  end if;
  return new;
end $$;
drop trigger if exists v2_guard_registration_window on public.registrations;
create trigger v2_guard_registration_window before insert on public.registrations
  for each row execute function public.v2_guard_registration_window();
