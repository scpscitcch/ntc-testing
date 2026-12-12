-- 002-admin-v2.sql (T6: Admin v2 columns, hidden events, official schedule, duplicates fix)
-- Idempotent migration; excludes v2-15 (admin_login_with_account) and v2-17 (email-only login).

-- 1) site_config additions (from v2-01, v2-19)
alter table public.site_config add column if not exists registration_opens timestamptz;
alter table public.site_config add column if not exists event_end timestamptz;
alter table public.site_config add column if not exists notify_open boolean not null default true;
alter table public.site_config add column if not exists typing_exam_open boolean not null default false;

update public.site_config set
  registration_opens    = coalesce(registration_opens,    '2026-12-25 10:00:00+06'),
  registration_deadline = coalesce(registration_deadline, '2027-01-25 23:59:59+06'),
  event_start           = coalesce(event_start,           '2027-02-04 09:00:00+06'),
  event_end             = coalesce(event_end,             '2027-02-06 20:00:00+06')
where id = true;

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
 typing_exam_open=case when p_config ? 'typing_exam_open' then coalesce((p_config->>'typing_exam_open')::pg_catalog.bool,false) else typing_exam_open end,
 updated_at=pg_catalog.now() where id=true;
end $$;

-- 2) Hidden events (from v2-02, v2-04)
alter table public.events add column if not exists is_hidden boolean not null default false;
update public.events set is_hidden=true, is_open=false
 where slug in ('valorant','minecraft','digital-art-display','tech-crack','chrome-dino-run','quiz-tv-series');

create or replace function public.v2_guard_hidden_event() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if coalesce(pg_catalog.current_setting('app.admin_id', true),'') <> '' then return new; end if;
  if exists (select 1 from public.events where slug = new.event_slug and is_hidden) then
    raise exception 'This event is not available';
  end if;
  return new;
end $$;
drop trigger if exists v2_guard_hidden_event on public.registrations;
create trigger v2_guard_hidden_event before insert on public.registrations
  for each row execute function public.v2_guard_hidden_event();

create or replace function public.admin_set_event_hidden(t uuid, p_slug text, p_hidden boolean) returns void
language plpgsql security definer set search_path='' as $$ begin
  perform public.admin_check(t, array['cms_editor']);
  update public.events set is_hidden = coalesce(p_hidden,false) where slug = p_slug;
  if not found then raise exception 'Event not found'; end if;
end $$;
revoke all on function public.admin_set_event_hidden(uuid,text,boolean) from public;
grant execute on function public.admin_set_event_hidden(uuid,text,boolean) to anon, authenticated;

-- 3) Official 3-day schedule_slots (from v2-03, v2-04)
update public.events set schedule_slot_id = null where schedule_slot_id is not null;
delete from public.schedule_slots;
insert into public.schedule_slots(day,starts_at,ends_at,title,event_slug,sort_order)
select v.day, v.starts_at, v.ends_at, v.title, nullif(v.event_slug,''), v.sort_order
from (values
 ('Day 1 · Thursday, 4 Feb 2027','11:00','','Reporting','',1),
 ('Day 1 · Thursday, 4 Feb 2027','11:30','12:00','Opening Ceremony','',2),
 ('Day 1 · Thursday, 4 Feb 2027','12:10','12:30','IT Olympiad','it-olympiad',3),
 ('Day 1 · Thursday, 4 Feb 2027','12:40','1:00','Marvel/DC','quiz-marvel-dc',4),
 ('Day 1 · Thursday, 4 Feb 2027','1:00','2:00','Break','',5),
 ('Day 1 · Thursday, 4 Feb 2027','2:00','4:00','Project Display Setup','project-display',6),
 ('Day 1 · Thursday, 4 Feb 2027','2:00','5:00','Workshop / Stage — Robotics','',7),
 ('Day 1 · Thursday, 4 Feb 2027','2:10','2:30','Gaming Quiz','quiz-gaming',8),
 ('Day 1 · Thursday, 4 Feb 2027','2:30','3:30','Clash Royale','clash-royale',9),
 ('Day 1 · Thursday, 4 Feb 2027','3:40','4:00','Anime Quiz','quiz-anime',10),
 ('Day 2 · Friday, 5 Feb 2027','9:30','','Reporting','',11),
 ('Day 2 · Friday, 5 Feb 2027','10:00','11:00','Wall Magazine Setup','wall-magazine',12),
 ('Day 2 · Friday, 5 Feb 2027','10:00','12:00','Startup Pitch','startup-pitch',13),
 ('Day 2 · Friday, 5 Feb 2027','10:00','12:00','Line Follower Robot (LFR)','lfr',14),
 ('Day 2 · Friday, 5 Feb 2027','10:00','4:00','Project Display (Silent Judging)','project-display',15),
 ('Day 2 · Friday, 5 Feb 2027','11:00','12:00','Wall Magazine Judging','wall-magazine',16),
 ('Day 2 · Friday, 5 Feb 2027','11:00','12:30','MLBB Final','mlbb',17),
 ('Day 2 · Friday, 5 Feb 2027','12:30','2:00','Break','',18),
 ('Day 2 · Friday, 5 Feb 2027','2:00','3:00','E-football Final','e-football',19),
 ('Day 2 · Friday, 5 Feb 2027','3:20','3:50','Speed Typing','speed-typing',20),
 ('Day 2 · Friday, 5 Feb 2027','4:00','5:00','Workshop / Stage — Celebrity','',21),
 ('Day 3 · Saturday, 6 Feb 2027','8:30','','Reporting','',22),
 ('Day 3 · Saturday, 6 Feb 2027','9:00','11:00','Competitive Programming','cp',23),
 ('Day 3 · Saturday, 6 Feb 2027','10:00','11:00','Rubik’s Cube','rubiks-cube',24),
 ('Day 3 · Saturday, 6 Feb 2027','10:00','12:00','Project Display Judging','project-display',25),
 ('Day 3 · Saturday, 6 Feb 2027','11:10','12:00','Prompt Challenge','prompt-challenge',26),
 ('Day 3 · Saturday, 6 Feb 2027','1:00','2:00','Break','',27),
 ('Day 3 · Saturday, 6 Feb 2027','2:05','3:00','Code Debugging','code-debugging',28),
 ('Day 3 · Saturday, 6 Feb 2027','3:00','4:00','Workshop / Stage — Celebrity','',29),
 ('Day 3 · Saturday, 6 Feb 2027','4:00','5:30','Prize Giving','',30),
 ('Day 3 · Saturday, 6 Feb 2027','6:00','8:00','Speech & Performance','',31)
) as v(day,starts_at,ends_at,title,event_slug,sort_order);

-- 4) Fix admin_duplicates ambiguous id (from v2-18)
create or replace function public.admin_duplicates(t uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
begin
 perform public.admin_check(t,array['super_admin','finance_admin']);
 return pg_catalog.jsonb_build_object(
  'phones',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('value',k,'people',items)),'[]') from (
    select p.phone as k, pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',p.id,'exam_code',p.exam_code,'full_name',p.full_name,'email',u.email,'school',p.school,'class',p.class,'phone',p.phone) order by p.created_at) as items
    from public.profiles p join auth.users u on u.id=p.id where p.deleted_at is null and coalesce(p.phone,'')<>'' group by p.phone having pg_catalog.count(*)>1) x),
  'emails',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('value',k,'people',items)),'[]') from (
    select pg_catalog.lower(u.email) as k, pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',p.id,'exam_code',p.exam_code,'full_name',p.full_name,'email',u.email,'school',p.school,'class',p.class,'phone',p.phone) order by p.created_at) as items
    from public.profiles p join auth.users u on u.id=p.id where p.deleted_at is null and coalesce(u.email,'')<>'' group by pg_catalog.lower(u.email) having pg_catalog.count(*)>1) x),
  'student_ids',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('value',k,'people',items)),'[]') from (
    select pg_catalog.lower(p.student_id) as k, pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',p.id,'exam_code',p.exam_code,'full_name',p.full_name,'email',u.email,'school',p.school,'class',p.class,'phone',p.phone) order by p.created_at) as items
    from public.profiles p join auth.users u on u.id=p.id where p.deleted_at is null and coalesce(p.student_id,'')<>'' group by pg_catalog.lower(p.student_id) having pg_catalog.count(*)>1) x));
end $$;

notify pgrst, 'reload schema';
