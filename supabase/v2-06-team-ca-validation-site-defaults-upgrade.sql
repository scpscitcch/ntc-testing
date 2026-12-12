-- Copied from scpscitcch/ntc-testing@668ce84 supabase/ca-validation-site-defaults-upgrade.sql for NTC v2 (12 Dec 2026).
-- CA application field-specific validation + site defaults (idempotent)
-- Safe to run repeatedly; never overwrites non-empty admin-entered data.
-- NOTE: admin_cms_save already persists site_content.contact_phone /
-- contact_email (see admin.sql / admin-upgrade.sql, 'site_content' branch).

-- =====================================================================
-- 1. submit_ca_application: field-specific validation messages
-- =====================================================================
create or replace function public.submit_ca_application(p_data jsonb) returns void language plpgsql security definer set search_path='' as $$
declare
 uid pg_catalog.uuid:=auth.uid();
 phone_t pg_catalog.text:=pg_catalog.btrim(coalesce(p_data->>'phone',''));
 institution_t pg_catalog.text:=pg_catalog.btrim(coalesce(p_data->>'institution',''));
 class_t pg_catalog.text:=pg_catalog.btrim(coalesce(p_data->>'class_grade',''));
 social_t pg_catalog.text:=pg_catalog.btrim(coalesce(p_data->>'social_url',''));
 outreach_t pg_catalog.text:=pg_catalog.btrim(coalesce(p_data->>'outreach_plan',''));
 reach_t pg_catalog.text:=pg_catalog.btrim(coalesce(p_data->>'expected_reach',''));
 reach_i pg_catalog.int4;
begin
 if uid is null then raise exception 'Sign in first'; end if;
 if exists(select 1 from public.profiles where id=uid and (banned_at is not null or deleted_at is not null)) then raise exception 'This account is suspended or deleted'; end if;
 if not exists(select 1 from public.site_config where id=true and ca_apps_open) then raise exception 'Campus Ambassador applications are closed'; end if;
 if pg_catalog.length(phone_t)<5 then raise exception 'Enter a valid phone or WhatsApp number (at least 5 characters).'; end if;
 if pg_catalog.length(institution_t)<2 then raise exception 'Enter your institution name (at least 2 characters).'; end if;
 if pg_catalog.length(class_t)<1 then raise exception 'Enter your class or grade.'; end if;
 if pg_catalog.length(social_t)<8 or social_t !~* '^https?://' then raise exception 'Enter a valid social profile URL starting with https:// or http://.'; end if;
 if reach_t !~ '^[0-9]+$' or pg_catalog.length(reach_t)>7 or reach_t::pg_catalog.int8>1000000 then raise exception 'Enter a whole number between 0 and 1,000,000 for expected student reach.'; end if;
 reach_i:=reach_t::pg_catalog.int4;
 if pg_catalog.length(outreach_t)<20 then raise exception 'Please write at least 20 characters for your outreach plan.'; end if;
 insert into public.ca_applications(user_id,phone,institution,class_grade,social_url,club_roles,expected_reach,outreach_plan)
 values(uid,pg_catalog.left(phone_t,30),pg_catalog.left(institution_t,150),pg_catalog.left(class_t,40),pg_catalog.left(social_t,300),pg_catalog.left(coalesce(p_data->>'club_roles',''),1500),reach_i,pg_catalog.left(outreach_t,2000))
 on conflict(user_id) do update set phone=excluded.phone,institution=excluded.institution,class_grade=excluded.class_grade,social_url=excluded.social_url,club_roles=excluded.club_roles,expected_reach=excluded.expected_reach,outreach_plan=excluded.outreach_plan,updated_at=pg_catalog.now()
 where public.ca_applications.status='pending';
 if not found then raise exception 'Your Campus Ambassador application has already been reviewed and can no longer be edited.'; end if;
end $$;
revoke all on function public.submit_ca_application(jsonb) from public, anon;
grant execute on function public.submit_ca_application(jsonb) to authenticated;

-- =====================================================================
-- 2. site_content contact defaults (backfill only empty values)
-- =====================================================================
alter table public.site_content alter column contact_phone set default '01711-988862';
alter table public.site_content alter column contact_email set default 'contact@scpscntc.com';
insert into public.site_content(id) values(true) on conflict(id) do nothing;
update public.site_content set contact_phone='01711-988862' where contact_phone='';
update public.site_content set contact_email='contact@scpscntc.com' where contact_email='';

-- =====================================================================
-- 3. site_config: show_faqs default true; teaser_video_url column
--    The default below is the current Facebook /share/r/ link. Such links
--    cannot embed in an iframe -- the frontend opens them in a new tab.
--    For inline playback, set teaser_video_url (Admin > Site Controls) to
--    a direct .mp4/.webm URL or a YouTube URL; the player handles both,
--    and canonical facebook.com/reel/<id> URLs via the plugin embed.
-- =====================================================================
alter table public.site_config alter column show_faqs set default true;
alter table public.site_config add column if not exists teaser_video_url text not null default 'https://www.facebook.com/share/r/1CWLD845Nu/';
alter table public.site_config alter column teaser_video_url set default 'https://www.facebook.com/share/r/1CWLD845Nu/';

-- =====================================================================
-- 4. events categories: only prog/robo/pass/disp/subm/conf/game/spec
--    (matching admin_save_event). Remap common long-form aliases;
--    rows already using valid keys are untouched.
-- =====================================================================
update public.events set category='prog' where category='programming';
update public.events set category='robo' where category='robotics';
update public.events set category='pass' where category='quiz';
update public.events set category='disp' where category='display';
update public.events set category='subm' where category='submission';
update public.events set category='conf' where category='conference';
update public.events set category='game' where category='gaming';
update public.events set category='spec' where category='special';
