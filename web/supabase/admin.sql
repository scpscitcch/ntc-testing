-- Run once, after schema.sql.
create extension if not exists pgcrypto with schema extensions;
alter table public.profiles add column exam_code text unique;
alter table public.registrations add column score numeric(7,2) check(score>=0), add column attended boolean not null default false;

create or replace function public.set_exam_code() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and old.exam_code is not null then new.exam_code:=old.exam_code; return new; end if;
 loop
  new.exam_code:=(100000+pg_catalog.floor(pg_catalog.random()*900000))::pg_catalog.int4::pg_catalog.text;
  exit when not exists(select 1 from public.profiles where exam_code=new.exam_code);
 end loop;
 return new;
end $$;
create trigger exam_code before insert or update on public.profiles for each row execute function public.set_exam_code();
do $$ declare r record; begin for r in select id from public.profiles loop update public.profiles set exam_code=null where id=r.id; end loop; end $$;

create table public.admin_secret(id int primary key default 1 check(id=1), hash text not null);
create table public.admin_sessions(token uuid primary key default gen_random_uuid(), expires timestamptz not null default now()+interval '8 hours');
alter table public.admin_secret enable row level security;
alter table public.admin_sessions enable row level security;

create or replace function public.set_admin_password(p text) returns void language plpgsql security definer set search_path='' as $$
begin
 if pg_catalog.length(p)<20 then raise exception 'Use at least 20 characters'; end if;
 insert into public.admin_secret(id,hash) values(1,extensions.crypt(pg_catalog.encode(extensions.digest(p,'sha256'),'hex'),extensions.gen_salt('bf',10)))
 on conflict(id) do update set hash=excluded.hash;
 delete from public.admin_sessions where true;
end $$;
revoke execute on function public.set_admin_password(text) from public,anon,authenticated;

create or replace function public.admin_login(p text) returns uuid language plpgsql security definer set search_path='' as $$
declare h pg_catalog.text; t pg_catalog.uuid; x pg_catalog.text:=pg_catalog.encode(extensions.digest(p,'sha256'),'hex');
begin
 select hash into h from public.admin_secret;
 if h is null or extensions.crypt(x,h)<>h then return null; end if;
 delete from public.admin_sessions where expires<pg_catalog.now();
 insert into public.admin_sessions default values returning token into t;
 return t;
end $$;

create or replace function public.admin_check(t uuid) returns void language plpgsql security definer set search_path='' as $$
begin if not exists(select 1 from public.admin_sessions where token=t and expires>pg_catalog.now()) then raise exception 'Session expired'; end if; end $$;
revoke execute on function public.admin_check(uuid) from public,anon,authenticated;

create or replace function public.admin_data(t uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform public.admin_check(t);
 return pg_catalog.jsonb_build_object(
 'people',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(p)||pg_catalog.jsonb_build_object('email',u.email,'volunteer',v.status,
  'regs',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(r)||pg_catalog.jsonb_build_object('event',e.name,'person',(select pg_catalog.jsonb_build_object('exam_code',pp.exam_code,'full_name',pp.full_name) from public.profiles pp where pp.id=r.user_id),'team',
      (select pg_catalog.jsonb_agg(m2.email) from public.members m2 where m2.registration_id=r.id)) order by e.name),'[]')
    from public.registrations r join public.events e on e.slug=r.event_slug
    where r.user_id=p.id or exists(select 1 from public.members m where m.registration_id=r.id and m.email=pg_catalog.lower(u.email)))
  ) order by p.full_name),'[]')
 from public.profiles p join auth.users u on u.id=p.id left join public.volunteers v on v.user_id=p.id),
 'events',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(e) order by e.category,e.name),'[]') from public.events e),
 'volunteers',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(v)||pg_catalog.jsonb_build_object('full_name',p.full_name,'email',u.email,'phone',p.phone) order by v.status,p.full_name),'[]')
   from public.volunteers v join public.profiles p on p.id=v.user_id join auth.users u on u.id=v.user_id));
end $$;

create or replace function public.admin_update(t uuid,reg uuid,p_status text,p_score numeric,p_attended boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform public.admin_check(t);
 update public.registrations set status=p_status,score=p_score,attended=p_attended where id=reg;
 if not found then raise exception 'Registration not found'; end if;
end $$;

create or replace function public.admin_logout(t uuid) returns void language sql security definer set search_path='' as
$$ delete from public.admin_sessions where token=t $$;

create or replace function public.admin_update_profile(t uuid,p_id uuid,p_name text,p_phone text,p_school text,p_class int,p_guardian text,p_consent boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform public.admin_check(t);
 if pg_catalog.length(trim(p_name)) not between 2 and 100 or pg_catalog.length(trim(p_phone))>20 or pg_catalog.length(trim(p_school))>150 or p_class not between 5 and 13 then
  raise exception 'Check the participant details and length limits';
 end if;
 update public.profiles set full_name=trim(p_name),phone=trim(p_phone),school=trim(p_school),class=p_class,
  guardian_phone=nullif(trim(coalesce(p_guardian,'')),''),consent=coalesce(p_consent,false) where id=p_id;
 if not found then raise exception 'Participant not found'; end if;
end $$;

create or replace function public.admin_update_volunteer(t uuid,p_id uuid,p_status text)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform public.admin_check(t);
 if p_status not in ('pending','approved','rejected') then raise exception 'Invalid volunteer status'; end if;
 update public.volunteers set status=p_status where user_id=p_id;
 if not found then raise exception 'Volunteer application not found'; end if;
end $$;

create or replace function public.admin_save_event(t uuid,p_event jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare s pg_catalog.text:=p_event->>'slug';
begin
 perform public.admin_check(t);
 if s !~ '^[a-z0-9][a-z0-9-]{1,79}$' or coalesce(pg_catalog.length(trim(p_event->>'name')),0) not between 2 and 120 or
  coalesce(pg_catalog.length(trim(p_event->>'category')),0)>40 then raise exception 'Check the segment name, key, and category'; end if;
 if (p_event->>'team_min')::pg_catalog.int4<1 or (p_event->>'team_max')::pg_catalog.int4<(p_event->>'team_min')::pg_catalog.int4 or (p_event->>'team_max')::pg_catalog.int4>100 then
  raise exception 'Team size must be between 1 and 100'; end if;
 if nullif(p_event->>'fee','') is not null and (p_event->>'fee')::pg_catalog.int4<0 then raise exception 'Fee cannot be negative'; end if;
 if nullif(p_event->>'min_class','') is not null and ((p_event->>'min_class')::pg_catalog.int4<5 or (p_event->>'min_class')::pg_catalog.int4>13) then
  raise exception 'Minimum class must be between 5 and 13'; end if;
 if nullif(p_event->>'max_class','') is not null and ((p_event->>'max_class')::pg_catalog.int4<5 or (p_event->>'max_class')::pg_catalog.int4>13) then
  raise exception 'Maximum class must be between 5 and 13'; end if;
 if nullif(p_event->>'min_class','') is not null and nullif(p_event->>'max_class','') is not null and
  (p_event->>'min_class')::pg_catalog.int4>(p_event->>'max_class')::pg_catalog.int4 then raise exception 'Minimum class cannot exceed maximum class'; end if;
 insert into public.events(slug,name,category,team_min,team_max,fee,min_class,max_class,is_open)
 values(s,trim(p_event->>'name'),trim(p_event->>'category'),(p_event->>'team_min')::pg_catalog.int4,(p_event->>'team_max')::pg_catalog.int4,
  nullif(p_event->>'fee','')::pg_catalog.int4,nullif(p_event->>'min_class','')::pg_catalog.int4,nullif(p_event->>'max_class','')::pg_catalog.int4,coalesce((p_event->>'is_open')::pg_catalog.bool,false))
 on conflict(slug) do update set name=excluded.name,category=excluded.category,team_min=excluded.team_min,team_max=excluded.team_max,
  fee=excluded.fee,min_class=excluded.min_class,max_class=excluded.max_class,is_open=excluded.is_open;
end $$;

-- Role-checked admin operations and public CMS RPCs.
create extension if not exists pgcrypto with schema extensions;

insert into public.events(slug,name,category,team_min,team_max,fee,min_class,max_class,is_open) values ('quiz-tv-series','TV Series Quiz','pass',1,1,null,7,12,false),('valorant','Valorant','game',5,5,500,null,null,true),('minecraft','Minecraft','game',1,1,250,null,null,true) on conflict(slug) do nothing;

create table if not exists public.site_config(
 id boolean primary key default true check(id), maintenance_mode boolean not null default false,
 maintenance_message text not null default 'We will be back shortly.', registrations_open boolean not null default true,
 volunteer_apps_open boolean not null default true, ca_apps_open boolean not null default true,
 results_public boolean not null default false, announcement_enabled boolean not null default false,
 announcement_text text not null default '', announcement_url text not null default '', teaser_video_url text not null default 'https://www.facebook.com/share/r/1CWLD845Nu/',
 event_start timestamptz, registration_deadline timestamptz,
 bkash_number text not null default '', nagad_number text not null default '', rocket_number text not null default '', payment_instructions text not null default '',
 show_schedule boolean not null default true, show_sponsors boolean not null default true, show_faqs boolean not null default true,
 show_gallery boolean not null default true, show_notices boolean not null default true, show_certificate_verification boolean not null default true,
 updated_at timestamptz not null default now());
alter table public.site_config add column if not exists teaser_video_url text not null default 'https://www.facebook.com/share/r/1CWLD845Nu/';
insert into public.site_config(id) values(true) on conflict(id) do nothing;
alter table public.site_config alter column show_faqs set default true;
alter table public.site_config add column if not exists teaser_video_url text not null default 'https://www.facebook.com/share/r/1CWLD845Nu/';
alter table public.site_config alter column teaser_video_url set default 'https://www.facebook.com/share/r/1CWLD845Nu/';

alter table public.profiles add column if not exists referred_by_ca text;
alter table public.events add column if not exists results_public boolean not null default false;
alter table public.registrations add column if not exists payer_phone text;
alter table public.registrations add column if not exists promo_code text;
alter table public.registrations add column if not exists payment_amount_bdt numeric(10,2);
alter table public.registrations add column if not exists admin_note text;
alter table public.registrations add column if not exists score numeric(7,2) check(score>=0);
alter table public.registrations add column if not exists attended boolean not null default false;
alter table public.events add column if not exists description text not null default '';
alter table public.events add column if not exists rulebook_url text not null default '';
alter table public.events add column if not exists prize_breakdown text not null default '';
alter table public.events add column if not exists room_number text not null default '';
alter table public.events add column if not exists schedule_slot_id uuid;
alter table public.events add column if not exists scores_locked boolean not null default false;
alter table public.events add column if not exists tie_breaker_rank_enabled boolean not null default false;
alter table public.registrations add column if not exists tie_breaker_rank integer;
alter table public.registrations add column if not exists id_card_picked boolean not null default false;
alter table public.registrations add column if not exists kit_picked boolean not null default false;
alter table public.registrations add column if not exists tshirt_picked boolean not null default false;
alter table public.registrations add column if not exists food_token_picked boolean not null default false;
alter table public.profiles add column if not exists ban_reason text not null default '';
alter table public.profiles add column if not exists banned_at timestamptz;
alter table public.profiles add column if not exists deleted_at timestamptz;
alter table public.profiles add column if not exists student_id text not null default '';
alter table public.profiles add column if not exists institution_normalized text not null default '';
alter table public.registrations drop constraint if exists registrations_txn_id_key;
create index if not exists registrations_txn_id_idx on public.registrations(txn_id);
create index if not exists registrations_payer_phone_idx on public.registrations(payer_phone);
create index if not exists profiles_referred_by_ca_idx on public.profiles(referred_by_ca);

create table if not exists public.volunteer_applications(
 user_id uuid primary key references public.profiles(id) on delete cascade,
 phone text not null, institution text not null, class_grade text not null,
 preferred_department text not null check(preferred_department in('Logistics','Media','Tech','Hospitality','Registration Desk')),
 past_experience text not null default '', availability text not null, tshirt_size text not null check(tshirt_size in('XS','S','M','L','XL','2XL','3XL')),
 motivation text not null, status text not null default 'pending' check(status in('pending','shortlisted','approved','rejected','revoked')),
 admin_note text not null default '', assigned_department text, assigned_shift text, kit_issued boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists public.ca_applications(
 user_id uuid primary key references public.profiles(id) on delete cascade,
 phone text not null, institution text not null, class_grade text not null, social_url text not null,
 club_roles text not null default '', expected_reach int not null check(expected_reach between 0 and 1000000), outreach_plan text not null,
 status text not null default 'pending' check(status in('pending','shortlisted','approved','rejected','revoked')),
 admin_note text not null default '', ca_code text unique, created_at timestamptz not null default now(), updated_at timestamptz not null default now());

create table if not exists public.admin_accounts(
 username text primary key check(username ~ '^[a-zA-Z0-9._-]{3,40}$'), password_hash text not null,
 role text not null check(role in('super_admin','finance_admin','volunteer_ca_lead','segment_judge','cms_editor','checkin_desk')),
 active boolean not null default true, created_at timestamptz not null default now());
insert into public.admin_accounts(username,password_hash,role,active)
 select 'admin',hash,'super_admin',true from public.admin_secret where id=1
 on conflict(username) do nothing;
alter table public.admin_sessions add column if not exists admin_id text;
alter table public.admin_sessions add column if not exists role text;
create table if not exists public.audit_logs(
 id bigint generated always as identity primary key, admin_id text not null, action text not null,
 table_name text not null, record_id text, old_data jsonb, new_data jsonb, created_at timestamptz not null default now());
create index if not exists audit_logs_created_at_idx on public.audit_logs(created_at desc);
create table if not exists public.payment_review_log(
 id bigint generated always as identity primary key, registration_id uuid not null references public.registrations(id),
 admin_id text not null, action text not null check(action in('approved','rejected','waived','refund_logged')),
 reason text not null default '', amount_bdt numeric(10,2), created_at timestamptz not null default now());
create table if not exists public.promo_codes(
 code text primary key check(code ~ '^[A-Z0-9_-]{3,32}$'), discount_type text not null check(discount_type in('percent','flat_bdt')),
 discount_value numeric(10,2) not null check(discount_value>0), expires_at timestamptz,
 max_uses int check(max_uses is null or max_uses>0), uses int not null default 0 check(uses>=0), active boolean not null default true,
 created_at timestamptz not null default now());

create table if not exists public.schedule_slots(
 id uuid primary key default gen_random_uuid(), day text not null, starts_at text not null default '', ends_at text not null default '',
 title text not null, room text not null default '', event_slug text references public.events(slug) on delete set null,
 status text not null default 'upcoming' check(status in('upcoming','live','delayed','completed')),
 sort_order int not null default 0, visible boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists public.sponsors(
 id uuid primary key default gen_random_uuid(), name text not null, tier text not null check(tier in('Title','Gold','Media','Club Partner')),
 logo_url text not null default '', website_url text not null default '', sort_order int not null default 0, active boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists public.faqs(
 id uuid primary key default gen_random_uuid(), category text not null, question text not null, answer text not null,
 sort_order int not null default 0, active boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists public.notices(
 id uuid primary key default gen_random_uuid(), title text not null, summary text not null default '', file_url text not null default '',
 publish_at timestamptz not null default now(), pinned boolean not null default false, active boolean not null default true,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists public.site_content(
 id boolean primary key default true check(id), organizers jsonb not null default '[]', contact_phone text not null default '01711-988862', contact_email text not null default 'scpscitcch@gmail.com',
 social_links jsonb not null default '[]', venue_name text not null default '', venue_address text not null default '', venue_url text not null default '', updated_at timestamptz not null default now());
insert into public.site_content(id) values(true) on conflict(id) do nothing;
alter table public.site_content alter column contact_phone set default '01711-988862';
alter table public.site_content alter column contact_email set default 'scpscitcch@gmail.com';
update public.site_content set contact_phone='01711-988862' where contact_phone='';
update public.site_content set contact_email='scpscitcch@gmail.com' where contact_email='';
update public.site_content set organizers='[{"name":"Anis Hossain","role":"Organizer"},{"name":"Ahnaf Hassan Orko","role":"Organizer"},{"name":"Rayeed Ashrafee","role":"Organizer"},{"name":"Akm Shajadul Haque Alif","role":"Organizer"},{"name":"Sayara Zaman","role":"Organizer"},{"name":"Ibtesam Rahman","role":"Organizer"}]'::jsonb where id=true and organizers='[]'::jsonb;
create table if not exists public.walk_in_participants(
 id uuid primary key default gen_random_uuid(), exam_code text not null unique check(exam_code ~ '^[0-9]{6}$'), full_name text not null,
 email text not null default '', phone text not null default '', school text not null default '', class int check(class between 5 and 13),
 student_id text not null default '', institution_normalized text not null default '', ban_reason text not null default '', banned_at timestamptz,
 deleted_at timestamptz, created_at timestamptz not null default now());
create table if not exists public.walk_in_registrations(
 id uuid primary key default gen_random_uuid(), walkin_id uuid not null references public.walk_in_participants(id) on delete cascade,
 event_slug text not null references public.events(slug), team_name text not null default '', status text not null default 'approved' check(status in('pending','approved','rejected')),
 score numeric(7,2) check(score>=0), attended boolean not null default false, id_card_picked boolean not null default false,
 kit_picked boolean not null default false, tshirt_picked boolean not null default false, food_token_picked boolean not null default false,
 tie_breaker_rank integer, created_at timestamptz not null default now(), unique(walkin_id,event_slug));
alter table public.walk_in_registrations add column if not exists txn_id text not null default '';
alter table public.walk_in_registrations add column if not exists payment_amount_bdt numeric(10,2) not null default 0;
alter table public.walk_in_registrations add column if not exists admin_note text not null default '';
create table if not exists public.certificates(
 id uuid primary key default gen_random_uuid(), code text not null unique check(code ~ '^[A-Z0-9-]{10,40}$'), recipient_id uuid references public.profiles(id) on delete set null,
 walkin_id uuid references public.walk_in_participants(id) on delete set null, recipient_name text not null, recipient_type text not null check(recipient_type in('participant','volunteer','ca','winner')),
 event_slug text references public.events(slug) on delete set null, revoked boolean not null default false, issued_at timestamptz not null default now(), issued_by text not null,
 check((case when recipient_id is not null then 1 else 0 end)+(case when walkin_id is not null then 1 else 0 end)=1));
create table if not exists public.user_notifications(
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade,
 title text not null, body text not null, link text not null default '', created_at timestamptz not null default now(), read_at timestamptz);
create table if not exists public.support_tickets(
 id uuid primary key default gen_random_uuid(), user_id uuid references public.profiles(id) on delete set null, name text not null, email text not null,
 subject text not null, message text not null, status text not null default 'open' check(status in('open','in_progress','resolved')),
 admin_note text not null default '', created_at timestamptz not null default now(), updated_at timestamptz not null default now());

alter table public.schedule_slots enable row level security;
alter table public.sponsors enable row level security;
alter table public.faqs enable row level security;
alter table public.notices enable row level security;
alter table public.site_content enable row level security;
alter table public.walk_in_participants enable row level security;
alter table public.walk_in_registrations enable row level security;
alter table public.certificates enable row level security;
alter table public.user_notifications enable row level security;
alter table public.support_tickets enable row level security;
drop policy if exists notification_own_read on public.user_notifications;
create policy notification_own_read on public.user_notifications for select using(user_id=auth.uid());
drop policy if exists notification_own_update on public.user_notifications;
create policy notification_own_update on public.user_notifications for update using(user_id=auth.uid()) with check(user_id=auth.uid());
revoke all on public.schedule_slots,public.sponsors,public.faqs,public.notices,public.site_content,public.walk_in_participants,public.walk_in_registrations,public.certificates,public.user_notifications,public.support_tickets from public,anon,authenticated;
grant select,update(read_at) on public.user_notifications to authenticated;
grant insert on public.support_tickets to anon,authenticated;
drop policy if exists support_public_insert on public.support_tickets;
create policy support_public_insert on public.support_tickets for insert with check(status='open' and admin_note='' and (user_id is null or user_id=auth.uid()));

create or replace function public.register(p_event text,p_team text,p_members text[],p_txn text,p_payer_phone text,p_promo text)
returns uuid language plpgsql security definer set search_path='' as $$
declare p public.profiles; e public.events; emails pg_catalog.text[]; rid pg_catalog.uuid; pc public.promo_codes; amount pg_catalog.numeric(10,2); disc pg_catalog.numeric(10,2):=0;
begin
 if auth.uid() is null then raise exception 'Sign in first'; end if;
 if exists(select 1 from public.profiles where id=auth.uid() and (banned_at is not null or deleted_at is not null)) then raise exception 'This account is suspended or deleted'; end if;
 if not exists(select 1 from public.site_config where id=true and registrations_open and (registration_deadline is null or registration_deadline>pg_catalog.now())) then raise exception 'Registration is closed'; end if;
 select * into p from public.profiles where id=auth.uid();
 if p.id is null then raise exception 'Complete your profile first'; end if;
 select * into e from public.events where slug=p_event;
 if e.slug is null or not e.is_open then raise exception 'This event is closed'; end if;
 if p.class<13 and (not p.consent or coalesce(p.guardian_phone,'')='') then raise exception 'Guardian phone and consent are required'; end if;
 if p.class=13 and e.category<>'robo' then raise exception 'University students may join robotics only'; end if;
 if p.class<13 and ((e.min_class is not null and p.class<e.min_class) or (e.max_class is not null and p.class>e.max_class)) then raise exception 'Your class is not eligible'; end if;
 select pg_catalog.array_agg(pg_catalog.lower(trim(x))) into emails from pg_catalog.unnest(array[(select email::pg_catalog.text from auth.users where id=auth.uid())]||coalesce(p_members,'{}')) x;
 if pg_catalog.cardinality(emails)<e.team_min or pg_catalog.cardinality(emails)>e.team_max then raise exception 'Wrong team size'; end if;
 if exists(select 1 from public.volunteers v join auth.users u on u.id=v.user_id where v.status<>'rejected' and pg_catalog.lower(u.email)=any(emails)) or exists(select 1 from public.volunteer_applications v join auth.users u on u.id=v.user_id where v.status='approved' and pg_catalog.lower(u.email)=any(emails)) then raise exception 'Volunteers cannot register'; end if;
 delete from public.members m using public.registrations r where m.registration_id=r.id and r.event_slug=p_event and r.status='rejected';
 delete from public.registrations where event_slug=p_event and user_id=auth.uid() and status='rejected';
 amount:=coalesce(e.fee,0);
 if nullif(trim(p_promo),'') is not null then
  select * into pc from public.promo_codes where code=pg_catalog.upper(trim(p_promo)) and active and (expires_at is null or expires_at>pg_catalog.now()) and (max_uses is null or uses<max_uses) for update;
  if pc.code is null then raise exception 'Promo code is invalid or expired'; end if;
  disc:=case pc.discount_type when 'percent' then pg_catalog.round(amount*pc.discount_value/100,2) else least(amount,pc.discount_value) end;
  update public.promo_codes set uses=uses+1 where code=pc.code;
 end if;
 if amount-disc>0 and coalesce(trim(p_txn),'')='' then raise exception 'Transaction ID is required'; end if;
 if amount-disc>0 and pg_catalog.length(trim(coalesce(p_payer_phone,'')))<5 then raise exception 'Enter the sender phone number'; end if;
 if nullif(trim(p_txn),'') is not null then perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(pg_catalog.lower(trim(p_txn)))); end if;
 if exists(select 1 from public.registrations where pg_catalog.lower(trim(txn_id))=pg_catalog.lower(trim(p_txn)) and nullif(trim(p_txn),'') is not null and status<>'rejected') then raise exception 'Transaction ID already submitted'; end if;
 insert into public.registrations(event_slug,user_id,team_name,txn_id,payer_phone,promo_code,payment_amount_bdt)
 values(p_event,auth.uid(),p_team,case when amount-disc>0 then nullif(trim(p_txn),'') end,nullif(trim(p_payer_phone),''),nullif(pg_catalog.upper(trim(p_promo)),''),amount-disc) returning id into rid;
 insert into public.members select rid,p_event,x from pg_catalog.unnest(emails) x;
 return rid;
exception when unique_violation then raise exception 'Already registered';
end $$;
revoke execute on function public.register(text,text,text[],text,text,text) from public,anon;
grant execute on function public.register(text,text,text[],text,text,text) to authenticated;
create or replace function public.register(p_event text,p_team text,p_members text[],p_txn text) returns uuid language sql security definer set search_path='' as $$
 select public.register(p_event,p_team,p_members,p_txn,null,null)
$$;
revoke execute on function public.register(text,text,text[],text) from public,anon;
grant execute on function public.register(text,text,text[],text) to authenticated;

alter table public.site_config enable row level security;
alter table public.volunteer_applications enable row level security;
alter table public.ca_applications enable row level security;
alter table public.admin_accounts enable row level security;
alter table public.audit_logs enable row level security;
alter table public.payment_review_log enable row level security;
alter table public.promo_codes enable row level security;
drop policy if exists site_config_public_read on public.site_config;
create policy site_config_public_read on public.site_config for select using(true);
drop policy if exists volunteer_application_self_read on public.volunteer_applications;
create policy volunteer_application_self_read on public.volunteer_applications for select using(user_id=auth.uid());
drop policy if exists volunteer_application_self_insert on public.volunteer_applications;
create policy volunteer_application_self_insert on public.volunteer_applications for insert with check(user_id=auth.uid() and status='pending' and admin_note='' and assigned_department is null and assigned_shift is null and kit_issued=false);
drop policy if exists volunteer_application_self_update on public.volunteer_applications;
create policy volunteer_application_self_update on public.volunteer_applications for update using(user_id=auth.uid() and status='pending') with check(user_id=auth.uid() and status='pending' and admin_note='' and assigned_department is null and assigned_shift is null and kit_issued=false);
drop policy if exists ca_application_self_read on public.ca_applications;
create policy ca_application_self_read on public.ca_applications for select using(user_id=auth.uid());
drop policy if exists ca_application_self_insert on public.ca_applications;
create policy ca_application_self_insert on public.ca_applications for insert with check(user_id=auth.uid() and status='pending' and admin_note='' and ca_code is null);
drop policy if exists ca_application_self_update on public.ca_applications;
create policy ca_application_self_update on public.ca_applications for update using(user_id=auth.uid() and status='pending') with check(user_id=auth.uid() and status='pending' and admin_note='' and ca_code is null);
-- No browser policies permit writes to admin_accounts, audit_logs, payment_review_log, promo_codes.
grant select on public.site_config to anon,authenticated;
grant select,insert,update on public.volunteer_applications,public.ca_applications to authenticated;
revoke all on public.audit_logs from public,anon,authenticated;

create or replace function public.protect_profile_ca_referral() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and coalesce(pg_catalog.current_setting('app.admin_id',true),'')='' then new.referred_by_ca:=old.referred_by_ca; end if;
 if tg_op='INSERT' and not exists(select 1 from public.ca_applications a where a.ca_code=new.referred_by_ca and a.status='approved' and a.user_id<>new.id) then new.referred_by_ca:=null; end if;
 return new;
end $$;
drop trigger if exists protect_profile_ca_referral on public.profiles;
create trigger protect_profile_ca_referral before insert or update of referred_by_ca on public.profiles for each row execute function public.protect_profile_ca_referral();
create or replace function public.protect_profile_admin_fields() returns trigger language plpgsql security definer set search_path='' as $$ begin
 if coalesce(pg_catalog.current_setting('app.admin_id',true),'')='' then
  if tg_op='INSERT' then new.ban_reason:='';new.banned_at:=null;new.deleted_at:=null;new.student_id:='';new.institution_normalized:=pg_catalog.regexp_replace(pg_catalog.lower(trim(coalesce(new.school,''))),'\s+',' ','g');
  else new.ban_reason:=old.ban_reason;new.banned_at:=old.banned_at;new.deleted_at:=old.deleted_at;new.student_id:=old.student_id;new.institution_normalized:=old.institution_normalized;end if;
 end if; return new;
end $$;
drop trigger if exists protect_profile_admin_fields on public.profiles;
create trigger protect_profile_admin_fields before insert or update on public.profiles for each row execute function public.protect_profile_admin_fields();

create or replace function public.audit_admin_write() returns trigger language plpgsql security definer set search_path='' as $$
declare aid pg_catalog.text:=pg_catalog.current_setting('app.admin_id',true); oldj pg_catalog.jsonb; newj pg_catalog.jsonb; rid pg_catalog.text;
begin
 if coalesce(aid,'')='' then if tg_op='DELETE' then return old; else return new; end if; end if;
 if tg_op<>'INSERT' then oldj:=pg_catalog.to_jsonb(old); end if;
 if tg_op<>'DELETE' then newj:=pg_catalog.to_jsonb(new); end if;
 if tg_table_name='admin_accounts' then oldj:=oldj-'password_hash'; newj:=newj-'password_hash'; end if;
 rid:=coalesce(newj->>'id',newj->>'user_id',newj->>'username',oldj->>'id',oldj->>'user_id',oldj->>'username');
 insert into public.audit_logs(admin_id,action,table_name,record_id,old_data,new_data)
 values(aid,tg_op,tg_table_name,rid,oldj,newj);
 if tg_op='DELETE' then return old; else return new; end if;
end $$;
do $$ declare tab text; begin
 foreach tab in array array['profiles','registrations','events','site_config','volunteer_applications','ca_applications','promo_codes','admin_accounts','payment_review_log'] loop
  execute format('drop trigger if exists audit_admin_write on public.%I',tab);
  execute format('create trigger audit_admin_write after insert or update or delete on public.%I for each row execute function public.audit_admin_write()',tab);
 end loop;
end $$;

drop function if exists public.admin_check(uuid);
create or replace function public.admin_check(t uuid, allowed text[] default null) returns text
language plpgsql security definer set search_path='' as $$
declare a public.admin_sessions;
begin
 select * into a from public.admin_sessions where token=t and expires>pg_catalog.now();
 if a.token is null or a.role is null or a.admin_id is null then raise exception 'Admin session expired. Sign in again.'; end if;
 if allowed is not null and not (a.role='super_admin' or a.role=any(allowed)) then raise exception 'Your admin role cannot perform this action'; end if;
 perform pg_catalog.set_config('app.admin_id',a.admin_id,true);
 return a.role;
end $$;
revoke execute on function public.admin_check(uuid,text[]) from public,anon,authenticated;

create or replace function public.set_admin_password(p text) returns void language plpgsql security definer set search_path='' as $$
declare h pg_catalog.text;
begin
 if pg_catalog.length(p)<20 then raise exception 'Use at least 20 characters'; end if;
 h:=extensions.crypt(pg_catalog.encode(extensions.digest(p,'sha256'),'hex'),extensions.gen_salt('bf',10));
 insert into public.admin_secret(id,hash) values(1,h) on conflict(id) do update set hash=excluded.hash;
 insert into public.admin_accounts(username,password_hash,role,active) values('admin',h,'super_admin',true)
 on conflict(username) do update set password_hash=excluded.password_hash,role='super_admin',active=true;
 delete from public.admin_sessions;
end $$;
revoke execute on function public.set_admin_password(text) from public,anon,authenticated;

create or replace function public.admin_login(p_username text,p_password text) returns uuid language plpgsql security definer set search_path='' as $$
declare a public.admin_accounts; tok pg_catalog.uuid; x pg_catalog.text:=pg_catalog.encode(extensions.digest(p_password,'sha256'),'hex');
begin
 select * into a from public.admin_accounts where username=p_username and active;
 if a.username is null or extensions.crypt(x,a.password_hash)<>a.password_hash then return null; end if;
 delete from public.admin_sessions where expires<pg_catalog.now();
 insert into public.admin_sessions(admin_id,role) values(a.username,a.role) returning token into tok;
 return tok;
end $$;

create or replace function public.admin_login(p text) returns uuid language plpgsql security definer set search_path='' as $$
declare h pg_catalog.text; tok pg_catalog.uuid; x pg_catalog.text:=pg_catalog.encode(extensions.digest(p,'sha256'),'hex');
begin
 select password_hash into h from public.admin_accounts where username='admin' and active and role='super_admin';
 if h is null or extensions.crypt(x,h)<>h then return null; end if;
 insert into public.admin_sessions(admin_id,role) values('admin','super_admin') returning token into tok;
 return tok;
end $$;

create or replace function public.admin_data(t uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare role_ pg_catalog.text;
begin
 role_:=public.admin_check(t,array['super_admin','finance_admin','segment_judge','checkin_desk','volunteer_ca_lead','cms_editor']);
 return pg_catalog.jsonb_build_object('role',role_,
 'people',case when role_ in('super_admin','finance_admin','segment_judge','checkin_desk') then
  (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(p)||case when role_ in('segment_judge','checkin_desk') then pg_catalog.jsonb_build_object('phone',null,'guardian_phone',null,'consent',false) else '{}'::pg_catalog.jsonb end||pg_catalog.jsonb_build_object('email',case when role_ in('super_admin','finance_admin') then u.email else null end,'volunteer',case when role_ in('super_admin','finance_admin') then (select va.status from public.volunteer_applications va where va.user_id=p.id) else null end,'volunteer_department',case when role_ in('super_admin','finance_admin') then (select va.assigned_department from public.volunteer_applications va where va.user_id=p.id) else null end,'volunteer_shift',case when role_ in('super_admin','finance_admin') then (select va.assigned_shift from public.volunteer_applications va where va.user_id=p.id) else null end,'volunteer_kit_issued',case when role_ in('super_admin','finance_admin') then (select va.kit_issued from public.volunteer_applications va where va.user_id=p.id) else null end,'ca_status',case when role_ in('super_admin','finance_admin') then (select ca.status from public.ca_applications ca where ca.user_id=p.id) else null end,'ca_code',case when role_ in('super_admin','finance_admin') then (select ca.ca_code from public.ca_applications ca where ca.user_id=p.id) else null end,
   'regs',(select coalesce(pg_catalog.jsonb_agg((case when role_='checkin_desk' then pg_catalog.to_jsonb(r)-'txn_id'-'payer_phone'-'promo_code'-'admin_note'-'payment_amount_bdt'-'score'-'tie_breaker_rank' when role_='segment_judge' then pg_catalog.to_jsonb(r)-'txn_id'-'payer_phone'-'promo_code'-'admin_note'-'payment_amount_bdt' else pg_catalog.to_jsonb(r) end)||pg_catalog.jsonb_build_object('event',e.name,'person',(select pg_catalog.jsonb_build_object('exam_code',pp.exam_code,'full_name',pp.full_name) from public.profiles pp where pp.id=r.user_id),'team',
    (select case when role_ in('segment_judge','checkin_desk') then '[]'::pg_catalog.jsonb else pg_catalog.jsonb_agg(m.email) end from public.members m where m.registration_id=r.id)) order by e.name),'[]') from public.registrations r join public.events e on e.slug=r.event_slug where r.user_id=p.id or exists(select 1 from public.members m where m.registration_id=r.id and m.email=pg_catalog.lower(u.email)))) order by p.full_name),'[]')
   from public.profiles p join auth.users u on u.id=p.id where p.deleted_at is null) else '[]'::pg_catalog.jsonb end,
 'events',case when role_='checkin_desk' then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('slug',slug,'name',name) order by name),'[]') from public.events) else (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(e) order by e.category,e.name),'[]') from public.events e) end,
 'volunteers',case when role_ in('super_admin','volunteer_ca_lead') then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(a)||pg_catalog.jsonb_build_object('full_name',p.full_name,'email',u.email,'exam_code',p.exam_code) order by a.status,p.full_name),'[]') from public.volunteer_applications a join public.profiles p on p.id=a.user_id join auth.users u on u.id=a.user_id) else '[]'::pg_catalog.jsonb end,
 'cas',case when role_ in('super_admin','volunteer_ca_lead') then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(a)||pg_catalog.jsonb_build_object('full_name',p.full_name,'email',u.email,'exam_code',p.exam_code,'referrals_total',(select pg_catalog.count(*) from public.profiles rp where rp.referred_by_ca=a.ca_code),'referrals_confirmed',(select pg_catalog.count(distinct rp.id) from public.profiles rp join public.registrations rr on rr.user_id=rp.id and rr.status='approved' where rp.referred_by_ca=a.ca_code)) order by a.status,p.full_name),'[]') from public.ca_applications a join public.profiles p on p.id=a.user_id join auth.users u on u.id=a.user_id) else '[]'::pg_catalog.jsonb end,
 'site_config',case when role_ in('super_admin','cms_editor') then (select pg_catalog.to_jsonb(c) from public.site_config c where id=true) else '{}'::pg_catalog.jsonb end,
 'promos',case when role_ in('super_admin','finance_admin') then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.created_at desc),'[]') from public.promo_codes x) else '[]'::pg_catalog.jsonb end,
 'accounts',case when role_='super_admin' then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('username',username,'role',role,'active',active,'created_at',created_at) order by username),'[]') from public.admin_accounts) else '[]'::pg_catalog.jsonb end);
end $$;

create or replace function public.admin_update_profile(t uuid,p_id uuid,p_name text,p_phone text,p_school text,p_class int,p_guardian text,p_consent boolean)
returns void language plpgsql security definer set search_path='' as $$ begin
 perform public.admin_check(t,array[]::pg_catalog.text[]);
 if pg_catalog.length(trim(p_name)) not between 2 and 100 or pg_catalog.length(trim(p_phone))>20 or pg_catalog.length(trim(p_school))>150 or p_class not between 5 and 13 then raise exception 'Check participant details'; end if;
 update public.profiles set full_name=trim(p_name),phone=trim(p_phone),school=trim(p_school),class=p_class,guardian_phone=nullif(trim(coalesce(p_guardian,'')),''),consent=coalesce(p_consent,false),institution_normalized=pg_catalog.regexp_replace(pg_catalog.lower(trim(p_school)),'\s+',' ','g') where id=p_id;
 if not found then update public.walk_in_participants set full_name=trim(p_name),phone=pg_catalog.left(trim(p_phone),30),school=trim(p_school),class=p_class,institution_normalized=pg_catalog.regexp_replace(pg_catalog.lower(trim(p_school)),'\s+',' ','g') where id=p_id; end if;
 if not found then raise exception 'Participant not found'; end if;
end $$;

create or replace function public.admin_update(t uuid,reg uuid,p_status text,p_score numeric,p_attended boolean) returns void language plpgsql security definer set search_path='' as $$ declare role_ pg_catalog.text; ev pg_catalog.text; locked pg_catalog.bool; begin
 role_:=public.admin_check(t,array['segment_judge']);
 select event_slug into ev from public.registrations where id=reg;
 if not found then select event_slug into ev from public.walk_in_registrations where id=reg;end if;
 if ev is null then raise exception 'Registration not found'; end if;
 select scores_locked into locked from public.events where slug=ev for share;
 if role_<>'super_admin' and locked then raise exception 'Marks are frozen for this segment'; end if;
 if exists(select 1 from public.registrations where id=reg) then
  if role_='super_admin' then update public.registrations set status=p_status,score=p_score,attended=p_attended where id=reg; else update public.registrations set score=p_score where id=reg and status=p_status and attended=p_attended; end if;
 else if role_='super_admin' then update public.walk_in_registrations set status=p_status,score=p_score,attended=p_attended where id=reg; else update public.walk_in_registrations set score=p_score where id=reg and status=p_status and attended=p_attended; end if; end if;
 if not found then raise exception 'Registration not found'; end if;
end $$;
create or replace function public.admin_set_attendance(t uuid,p_registration uuid,p_attended boolean) returns void language plpgsql security definer set search_path='' as $$ begin
 perform public.admin_check(t,array['checkin_desk']);
 update public.registrations set attended=p_attended where id=p_registration;
 if not found then raise exception 'Registration not found'; end if;
end $$;

create or replace function public.admin_update_volunteer(t uuid,p_id uuid,p_status text,p_note text,p_department text,p_shift text,p_kit boolean)
returns void language plpgsql security definer set search_path='' as $$ begin
 perform public.admin_check(t,array['volunteer_ca_lead']);
 if p_status not in('pending','shortlisted','approved','rejected','revoked') then raise exception 'Invalid application status'; end if;
 if p_department not in('','Logistics','Media','Tech','Hospitality','Registration Desk') then raise exception 'Invalid department'; end if;
 update public.volunteer_applications set status=p_status,admin_note=coalesce(p_note,''),assigned_department=nullif(p_department,''),assigned_shift=nullif(p_shift,''),kit_issued=coalesce(p_kit,false),updated_at=pg_catalog.now() where user_id=p_id;
 if not found then raise exception 'Volunteer application not found'; end if;
end $$;

create or replace function public.admin_update_ca(t uuid,p_id uuid,p_status text,p_note text)
returns void language plpgsql security definer set search_path='' as $$ declare code pg_catalog.text; begin
 perform public.admin_check(t,array['volunteer_ca_lead']);
 if p_status not in('pending','shortlisted','approved','rejected','revoked') then raise exception 'Invalid application status'; end if;
 if p_status='approved' then
  select ca_code into code from public.ca_applications where user_id=p_id;
  if code is null then loop code:='CA'||(100000+pg_catalog.floor(pg_catalog.random()*900000))::pg_catalog.int4::pg_catalog.text; exit when not exists(select 1 from public.ca_applications where ca_code=code); end loop; end if;
 end if;
 update public.ca_applications set status=p_status,admin_note=coalesce(p_note,''),ca_code=case when p_status='approved' then coalesce(ca_code,code) else ca_code end,updated_at=pg_catalog.now() where user_id=p_id;
 if not found then raise exception 'CA application not found'; end if;
end $$;

create or replace function public.admin_save_site_config(t uuid,p_config jsonb) returns void language plpgsql security definer set search_path='' as $$ begin
 perform public.admin_check(t,array['cms_editor']);
 update public.site_config set maintenance_mode=coalesce((p_config->>'maintenance_mode')::pg_catalog.bool,false),maintenance_message=pg_catalog.left(coalesce(p_config->>'maintenance_message',''),500),
 registrations_open=coalesce((p_config->>'registrations_open')::pg_catalog.bool,false),volunteer_apps_open=coalesce((p_config->>'volunteer_apps_open')::pg_catalog.bool,false),ca_apps_open=coalesce((p_config->>'ca_apps_open')::pg_catalog.bool,false),results_public=coalesce((p_config->>'results_public')::pg_catalog.bool,false),
 announcement_enabled=coalesce((p_config->>'announcement_enabled')::pg_catalog.bool,false),announcement_text=pg_catalog.left(coalesce(p_config->>'announcement_text',''),500),announcement_url=pg_catalog.left(coalesce(p_config->>'announcement_url',''),500),teaser_video_url=pg_catalog.left(coalesce(p_config->>'teaser_video_url',''),500),
 event_start=nullif(p_config->>'event_start','')::pg_catalog.timestamptz,registration_deadline=nullif(p_config->>'registration_deadline','')::pg_catalog.timestamptz,
 bkash_number=pg_catalog.left(coalesce(p_config->>'bkash_number',''),40),nagad_number=pg_catalog.left(coalesce(p_config->>'nagad_number',''),40),rocket_number=pg_catalog.left(coalesce(p_config->>'rocket_number',''),40),payment_instructions=pg_catalog.left(coalesce(p_config->>'payment_instructions',''),1000),
 show_schedule=coalesce((p_config->>'show_schedule')::pg_catalog.bool,true),show_sponsors=coalesce((p_config->>'show_sponsors')::pg_catalog.bool,true),show_faqs=coalesce((p_config->>'show_faqs')::pg_catalog.bool,true),show_gallery=coalesce((p_config->>'show_gallery')::pg_catalog.bool,true),show_notices=coalesce((p_config->>'show_notices')::pg_catalog.bool,true),show_certificate_verification=coalesce((p_config->>'show_certificate_verification')::pg_catalog.bool,true),updated_at=pg_catalog.now() where id=true;
end $$;

create or replace function public.admin_save_event(t uuid,p_event jsonb) returns void language plpgsql security definer set search_path='' as $$ declare s pg_catalog.text:=p_event->>'slug'; begin
 perform public.admin_check(t,array['cms_editor']);
 if s !~ '^[a-z0-9][a-z0-9-]{1,79}$' or coalesce(pg_catalog.length(trim(p_event->>'name')),0) not between 2 and 120 then raise exception 'Check the segment key and name'; end if;
 if p_event->>'category' not in('prog','robo','pass','disp','subm','conf','game','spec') then raise exception 'Choose a valid segment category'; end if;
 if (p_event->>'team_min')::pg_catalog.int4<1 or (p_event->>'team_max')::pg_catalog.int4<(p_event->>'team_min')::pg_catalog.int4 or (p_event->>'team_max')::pg_catalog.int4>100 then raise exception 'Invalid team size'; end if;
 if nullif(p_event->>'fee','') is not null and (p_event->>'fee')::pg_catalog.int4<0 then raise exception 'Fee cannot be negative'; end if;
 if nullif(p_event->>'min_class','') is not null and (p_event->>'min_class')::pg_catalog.int4 not between 5 and 13 then raise exception 'Minimum class must be between 5 and 13'; end if;
 if nullif(p_event->>'max_class','') is not null and (p_event->>'max_class')::pg_catalog.int4 not between 5 and 13 then raise exception 'Maximum class must be between 5 and 13'; end if;
 if nullif(p_event->>'min_class','') is not null and nullif(p_event->>'max_class','') is not null and (p_event->>'min_class')::pg_catalog.int4>(p_event->>'max_class')::pg_catalog.int4 then raise exception 'Minimum class cannot exceed maximum class'; end if;
 insert into public.events(slug,name,category,team_min,team_max,fee,min_class,max_class,is_open,results_public)
 values(s,trim(p_event->>'name'),trim(p_event->>'category'),(p_event->>'team_min')::pg_catalog.int4,(p_event->>'team_max')::pg_catalog.int4,nullif(p_event->>'fee','')::pg_catalog.int4,nullif(p_event->>'min_class','')::pg_catalog.int4,nullif(p_event->>'max_class','')::pg_catalog.int4,coalesce((p_event->>'is_open')::pg_catalog.bool,false),coalesce((p_event->>'results_public')::pg_catalog.bool,false))
 on conflict(slug) do update set name=excluded.name,category=excluded.category,team_min=excluded.team_min,team_max=excluded.team_max,fee=excluded.fee,min_class=excluded.min_class,max_class=excluded.max_class,is_open=excluded.is_open,results_public=excluded.results_public;
end $$;

create or replace function public.admin_payment_queue(t uuid) returns jsonb language plpgsql security definer set search_path='' as $$ begin
 perform public.admin_check(t,array['finance_admin']);
 return (select pg_catalog.jsonb_build_object('rows',coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(r)||pg_catalog.jsonb_build_object('participant',p.full_name,'exam_code',p.exam_code,'email',u.email,'phone',p.phone,
 'duplicate_txn',(select pg_catalog.count(*)>1 from public.registrations x where nullif(pg_catalog.lower(trim(x.txn_id)),'')=nullif(pg_catalog.lower(trim(r.txn_id)),'')),
 'duplicate_phone',(select pg_catalog.count(*)>1 from public.registrations x join public.profiles px on px.id=x.user_id where nullif(pg_catalog.regexp_replace(coalesce(x.payer_phone,px.phone), '\D','','g'),'')=nullif(pg_catalog.regexp_replace(coalesce(r.payer_phone,p.phone), '\D','','g'),''))) order by r.created_at),'[]'),
 'revenue',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(q) order by q.name,q.status),'[]') from (select e.name,r.status,pg_catalog.count(*) total,pg_catalog.sum(case when r.status='approved' then greatest(0,coalesce(r.payment_amount_bdt,e.fee,0)-coalesce((select pg_catalog.sum(l.amount_bdt) from public.payment_review_log l where l.registration_id=r.id and l.action='refund_logged'),0)) else 0 end) amount_bdt from public.registrations r join public.events e on e.slug=r.event_slug group by e.name,r.status) q))
 from public.registrations r join public.profiles p on p.id=r.user_id join auth.users u on u.id=p.id where coalesce(r.txn_id,'')<>'' and r.status='pending');
end $$;

create or replace function public.admin_review_payment(t uuid,p_registration uuid,p_action text,p_reason text,p_amount numeric default null) returns void language plpgsql security definer set search_path='' as $$
declare aid pg_catalog.text; begin aid:=public.admin_check(t,array['finance_admin']);
 if p_action not in('approved','rejected','waived','refund_logged') then raise exception 'Invalid payment action'; end if;
 if p_action in('rejected','waived','refund_logged') and pg_catalog.length(trim(coalesce(p_reason,'')))<3 then raise exception 'Enter a reason'; end if;
 if p_amount is not null and p_amount<0 then raise exception 'Amount cannot be negative'; end if;
 if p_action='refund_logged' and coalesce(p_amount,0)<=0 then raise exception 'Enter a refund amount greater than zero'; end if;
 if p_action in('approved','rejected') then update public.registrations set status=p_action,admin_note=coalesce(p_reason,'') where id=p_registration and status='pending';
 elsif p_action='waived' then update public.registrations set status='approved',payment_amount_bdt=0,admin_note='Fee waived: '||p_reason where id=p_registration and status='pending';
 elsif p_action='refund_logged' and not exists(
  select 1 from public.registrations r join public.events e on e.slug=r.event_slug where r.id=p_registration and r.status='approved' and coalesce(r.admin_note,'') not like 'Fee waived:%'
   and coalesce(r.payment_amount_bdt,e.fee,0)-coalesce((select pg_catalog.sum(l.amount_bdt) from public.payment_review_log l where l.registration_id=r.id and l.action='refund_logged'),0)>=p_amount
 ) then raise exception 'Refund exceeds the remaining amount collected, or registration is not approved';
 end if;
 if not found and p_action<>'refund_logged' then raise exception 'Registration not found'; end if;
 insert into public.payment_review_log(registration_id,admin_id,action,reason,amount_bdt) values(p_registration,aid,p_action,coalesce(p_reason,''),p_amount);
end $$;

create or replace function public.admin_save_promo(t uuid,p_code text,p_type text,p_value numeric,p_expires timestamptz,p_max_uses int,p_active boolean) returns void language plpgsql security definer set search_path='' as $$ begin
 perform public.admin_check(t,array['finance_admin']);
 if p_type='percent' and p_value>100 then raise exception 'Percent discount cannot exceed 100'; end if;
 insert into public.promo_codes(code,discount_type,discount_value,expires_at,max_uses,active) values(pg_catalog.upper(trim(p_code)),p_type,p_value,p_expires,p_max_uses,coalesce(p_active,true))
 on conflict(code) do update set discount_type=excluded.discount_type,discount_value=excluded.discount_value,expires_at=excluded.expires_at,max_uses=excluded.max_uses,active=excluded.active;
end $$;

create or replace function public.admin_set_account(t uuid,p_username text,p_password text,p_role text,p_active boolean) returns void language plpgsql security definer set search_path='' as $$ begin
 perform public.admin_check(t,array['super_admin']);
 if p_role not in('super_admin','finance_admin','volunteer_ca_lead','segment_judge','cms_editor','checkin_desk') then raise exception 'Invalid admin role'; end if;
 if p_username='admin' and p_active=false then raise exception 'The bootstrap admin cannot be disabled here'; end if;
 if exists(select 1 from public.admin_accounts where username=p_username and role='super_admin' and active) and (p_role<>'super_admin' or not coalesce(p_active,true)) and (select pg_catalog.count(*) from public.admin_accounts where role='super_admin' and active)<=1 then raise exception 'Keep at least one active Super Admin'; end if;
 if pg_catalog.length(coalesce(p_password,''))>0 and pg_catalog.length(p_password)<20 then raise exception 'Admin passwords must be at least 20 characters'; end if;
 if pg_catalog.length(coalesce(p_password,''))>0 then
  insert into public.admin_accounts(username,password_hash,role,active) values(p_username,extensions.crypt(pg_catalog.encode(extensions.digest(p_password,'sha256'),'hex'),extensions.gen_salt('bf',10)),p_role,coalesce(p_active,true))
  on conflict(username) do update set password_hash=excluded.password_hash,role=excluded.role,active=excluded.active;
 else update public.admin_accounts set role=p_role,active=coalesce(p_active,true) where username=p_username; if not found then raise exception 'Set a password when adding an admin'; end if; end if;
 delete from public.admin_sessions where admin_id=p_username;
end $$;
create or replace function public.admin_revoke_sessions(t uuid) returns void language plpgsql security definer set search_path='' as $$ begin
 insert into public.audit_logs(admin_id,action,table_name,record_id,new_data) values(public.admin_check(t,array['super_admin']),'REVOKE_ALL','admin_sessions',null,pg_catalog.jsonb_build_object('at',pg_catalog.now()));
 delete from public.admin_sessions;
end $$;

create or replace function public.submit_volunteer_application(p_data jsonb) returns void language plpgsql security definer set search_path='' as $$ declare uid pg_catalog.uuid:=auth.uid(); begin
 if uid is null then raise exception 'Sign in first'; end if;
 if exists(select 1 from public.profiles where id=uid and (banned_at is not null or deleted_at is not null)) then raise exception 'This account is suspended or deleted'; end if;
 if not exists(select 1 from public.site_config where id=true and volunteer_apps_open) then raise exception 'Volunteer applications are closed'; end if;
 if pg_catalog.length(trim(p_data->>'phone'))<5 or pg_catalog.length(trim(p_data->>'institution'))<2 or pg_catalog.length(trim(p_data->>'availability'))<2 or pg_catalog.length(trim(p_data->>'motivation'))<20 then raise exception 'Complete the required fields'; end if;
 insert into public.volunteer_applications(user_id,phone,institution,class_grade,preferred_department,past_experience,availability,tshirt_size,motivation)
 values(uid,pg_catalog.left(trim(p_data->>'phone'),30),pg_catalog.left(trim(p_data->>'institution'),150),pg_catalog.left(trim(p_data->>'class_grade'),40),p_data->>'preferred_department',pg_catalog.left(coalesce(p_data->>'past_experience',''),1500),pg_catalog.left(trim(p_data->>'availability'),500),p_data->>'tshirt_size',pg_catalog.left(trim(p_data->>'motivation'),2000))
 on conflict(user_id) do update set phone=excluded.phone,institution=excluded.institution,class_grade=excluded.class_grade,preferred_department=excluded.preferred_department,past_experience=excluded.past_experience,availability=excluded.availability,tshirt_size=excluded.tshirt_size,motivation=excluded.motivation,updated_at=pg_catalog.now()
 where public.volunteer_applications.status='pending';
 if not found then raise exception 'You can edit only a pending application'; end if;
end $$;

create or replace function public.submit_ca_application(p_data jsonb) returns void language plpgsql security definer set search_path='' as $$
declare
 uid pg_catalog.uuid:=auth.uid();
 phone_t pg_catalog.text:=trim(coalesce(p_data->>'phone',''));
 institution_t pg_catalog.text:=trim(coalesce(p_data->>'institution',''));
 class_t pg_catalog.text:=trim(coalesce(p_data->>'class_grade',''));
 social_t pg_catalog.text:=trim(coalesce(p_data->>'social_url',''));
 outreach_t pg_catalog.text:=trim(coalesce(p_data->>'outreach_plan',''));
 reach_t pg_catalog.text:=trim(coalesce(p_data->>'expected_reach',''));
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

create or replace function public.get_public_config() returns jsonb language sql stable security definer set search_path='' as $$
 select pg_catalog.to_jsonb(c) from public.site_config c where id=true
$$;
create or replace function public.public_results(p_event text) returns jsonb language plpgsql stable security definer set search_path='' as $$ begin
 if not exists(select 1 from public.site_config where id=true and results_public) or not exists(select 1 from public.events where slug=p_event and results_public) then return '[]'::pg_catalog.jsonb; end if;
 return (with entrants as (select p.exam_code,p.full_name,r.score,r.tie_breaker_rank from public.registrations r join public.profiles p on p.id=r.user_id where r.event_slug=p_event and r.status='approved' and r.score is not null union all select p.exam_code,p.full_name,r.score,r.tie_breaker_rank from public.walk_in_registrations r join public.walk_in_participants p on p.id=r.walkin_id where r.event_slug=p_event and r.status='approved' and r.score is not null), ranked as (select coalesce(tie_breaker_rank,pg_catalog.dense_rank() over(order by score desc)) rank,exam_code,full_name,score from entrants) select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(q) order by q.rank,q.exam_code),'[]') from ranked q);
end $$;

create or replace function public.my_ca_referral_counts(p_code text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid pg_catalog.uuid:=auth.uid();
begin
 if uid is null or not exists(select 1 from public.ca_applications where user_id=uid and ca_code=p_code and status='approved') then raise exception 'CA code not found'; end if;
 return (select pg_catalog.jsonb_build_object('total_signups',pg_catalog.count(*),'confirmed_signups',pg_catalog.count(*) filter(where exists(select 1 from public.registrations r where r.user_id=p.id and r.status='approved')))
  from public.profiles p where p.referred_by_ca=p_code);
end $$;

create or replace function public.admin_audit_data(t uuid,p_limit int default 200) returns jsonb language plpgsql security definer set search_path='' as $$ begin
 perform public.admin_check(t,array['super_admin']);
 return (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(a) order by a.created_at desc),'[]') from (select * from public.audit_logs order by created_at desc limit greatest(1,least(p_limit,500))) a);
end $$;

do $$ declare tab text; begin
 foreach tab in array array['schedule_slots','sponsors','faqs','notices','site_content','walk_in_participants','walk_in_registrations','certificates','user_notifications','support_tickets'] loop
  execute format('drop trigger if exists audit_admin_write on public.%I',tab);
  execute format('create trigger audit_admin_write after insert or update or delete on public.%I for each row execute function public.audit_admin_write()',tab);
 end loop;
end $$;

create or replace function public.new_exam_code() returns text language plpgsql volatile security definer set search_path='' as $$ declare c pg_catalog.text; begin
 loop c:=(100000+pg_catalog.floor(pg_catalog.random()*900000))::pg_catalog.int4::pg_catalog.text; exit when not exists(select 1 from public.profiles where exam_code=c) and not exists(select 1 from public.walk_in_participants where exam_code=c); end loop; return c;
end $$;
revoke all on function public.new_exam_code() from public,anon,authenticated;
alter table public.events drop constraint if exists events_schedule_slot_id_fkey;
alter table public.events add constraint events_schedule_slot_id_fkey foreign key(schedule_slot_id) references public.schedule_slots(id) on delete set null;

create or replace function public.admin_cms_save(t uuid,p_kind text,p_id uuid,p_data jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare rid pg_catalog.uuid:=coalesce(p_id,pg_catalog.gen_random_pg_catalog.uuid()); begin
 perform public.admin_check(t,array['cms_editor']);
 if p_kind='schedule' then
  if pg_catalog.length(trim(p_data->>'title')) not between 2 and 160 or coalesce(pg_catalog.length(trim(p_data->>'day')),0)<2 then raise exception 'Enter a schedule day and title'; end if;
  insert into public.schedule_slots(id,day,starts_at,ends_at,title,room,event_slug,status,sort_order,visible,updated_at) values(rid,trim(p_data->>'day'),pg_catalog.left(coalesce(p_data->>'starts_at',''),30),pg_catalog.left(coalesce(p_data->>'ends_at',''),30),trim(p_data->>'title'),pg_catalog.left(coalesce(p_data->>'room',''),100),nullif(p_data->>'event_slug',''),coalesce(p_data->>'status','upcoming'),coalesce((p_data->>'sort_order')::pg_catalog.int4,0),coalesce((p_data->>'visible')::pg_catalog.bool,true),pg_catalog.now()) on conflict(id) do update set day=excluded.day,starts_at=excluded.starts_at,ends_at=excluded.ends_at,title=excluded.title,room=excluded.room,event_slug=excluded.event_slug,status=excluded.status,sort_order=excluded.sort_order,visible=excluded.visible,updated_at=pg_catalog.now();
 elsif p_kind='sponsor' then
  insert into public.sponsors(id,name,tier,logo_url,website_url,sort_order,active,updated_at) values(rid,trim(p_data->>'name'),p_data->>'tier',pg_catalog.left(coalesce(p_data->>'logo_url',''),500),pg_catalog.left(coalesce(p_data->>'website_url',''),500),coalesce((p_data->>'sort_order')::pg_catalog.int4,0),coalesce((p_data->>'active')::pg_catalog.bool,true),pg_catalog.now()) on conflict(id) do update set name=excluded.name,tier=excluded.tier,logo_url=excluded.logo_url,website_url=excluded.website_url,sort_order=excluded.sort_order,active=excluded.active,updated_at=pg_catalog.now();
 elsif p_kind='faq' then
  insert into public.faqs(id,category,question,answer,sort_order,active,updated_at) values(rid,trim(p_data->>'category'),trim(p_data->>'question'),trim(p_data->>'answer'),coalesce((p_data->>'sort_order')::pg_catalog.int4,0),coalesce((p_data->>'active')::pg_catalog.bool,true),pg_catalog.now()) on conflict(id) do update set category=excluded.category,question=excluded.question,answer=excluded.answer,sort_order=excluded.sort_order,active=excluded.active,updated_at=pg_catalog.now();
 elsif p_kind='notice' then
  insert into public.notices(id,title,summary,file_url,publish_at,pinned,active,updated_at) values(rid,trim(p_data->>'title'),pg_catalog.left(coalesce(p_data->>'summary',''),1000),pg_catalog.left(coalesce(p_data->>'file_url',''),500),coalesce(nullif(p_data->>'publish_at','')::pg_catalog.timestamptz,pg_catalog.now()),coalesce((p_data->>'pinned')::pg_catalog.bool,false),coalesce((p_data->>'active')::pg_catalog.bool,true),pg_catalog.now()) on conflict(id) do update set title=excluded.title,summary=excluded.summary,file_url=excluded.file_url,publish_at=excluded.publish_at,pinned=excluded.pinned,active=excluded.active,updated_at=pg_catalog.now();
 elsif p_kind='site_content' then
  if pg_catalog.jsonb_typeof(coalesce(p_data->'organizers','[]'))<>'array' or pg_catalog.jsonb_typeof(coalesce(p_data->'social_links','[]'))<>'array' then raise exception 'Organizer and social link data must be lists'; end if;
  update public.site_content set organizers=coalesce(p_data->'organizers','[]'),contact_phone=pg_catalog.left(coalesce(p_data->>'contact_phone',''),60),contact_email=pg_catalog.left(coalesce(p_data->>'contact_email',''),200),social_links=coalesce(p_data->'social_links','[]'),venue_name=pg_catalog.left(coalesce(p_data->>'venue_name',''),150),venue_address=pg_catalog.left(coalesce(p_data->>'venue_address',''),500),venue_url=pg_catalog.left(coalesce(p_data->>'venue_url',''),500),updated_at=pg_catalog.now() where id=true;
 elsif p_kind='segment' then
  update public.events set description=pg_catalog.left(coalesce(p_data->>'description',''),4000),rulebook_url=pg_catalog.left(coalesce(p_data->>'rulebook_url',''),500),prize_breakdown=pg_catalog.left(coalesce(p_data->>'prize_breakdown',''),2000),room_number=pg_catalog.left(coalesce(p_data->>'room_number',''),100),schedule_slot_id=nullif(p_data->>'schedule_slot_id','')::pg_catalog.uuid where slug=p_data->>'slug';
  if not found then raise exception 'Segment not found'; end if;
 else raise exception 'Invalid CMS content type'; end if;
 return rid;
end $$;
create or replace function public.admin_cms_delete(t uuid,p_kind text,p_id uuid) returns void language plpgsql security definer set search_path='' as $$ begin
 perform public.admin_check(t,array['cms_editor']);
 if p_kind='schedule' then delete from public.schedule_slots where id=p_id;
 elsif p_kind='sponsor' then delete from public.sponsors where id=p_id;
 elsif p_kind='faq' then delete from public.faqs where id=p_id;
 elsif p_kind='notice' then delete from public.notices where id=p_id;
 else raise exception 'Invalid deletable CMS content type'; end if;
end $$;

create or replace function public.admin_set_ban(t uuid,p_kind text,p_id uuid,p_banned boolean,p_reason text) returns void language plpgsql security definer set search_path='' as $$ begin
 perform public.admin_check(t,array['super_admin']);
 if p_banned and pg_catalog.length(trim(coalesce(p_reason,'')))<3 then raise exception 'Enter a reason for the ban'; end if;
 if p_kind='account' then update public.profiles set banned_at=case when p_banned then pg_catalog.now() else null end,ban_reason=case when p_banned then pg_catalog.left(p_reason,500) else '' end where id=p_id;
 elsif p_kind='walkin' then update public.walk_in_participants set banned_at=case when p_banned then pg_catalog.now() else null end,ban_reason=case when p_banned then pg_catalog.left(p_reason,500) else '' end where id=p_id;
 else raise exception 'Invalid participant type'; end if;
 if not found then raise exception 'Participant not found'; end if;
end $$;
create or replace function public.admin_soft_delete(t uuid,p_kind text,p_id uuid,p_delete boolean) returns void language plpgsql security definer set search_path='' as $$ begin
 perform public.admin_check(t,array['super_admin']);
 if p_kind='account' then update public.profiles set deleted_at=case when p_delete then pg_catalog.now() else null end where id=p_id;
 elsif p_kind='walkin' then update public.walk_in_participants set deleted_at=case when p_delete then pg_catalog.now() else null end where id=p_id;
 else raise exception 'Invalid participant type'; end if;
 if not found then raise exception 'Participant not found'; end if;
end $$;
create or replace function public.admin_trash(t uuid) returns jsonb language plpgsql security definer set search_path='' as $$ begin
 perform public.admin_check(t,array['super_admin']);
 return pg_catalog.jsonb_build_object('accounts',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind','account','id',p.id,'exam_code',p.exam_code,'full_name',p.full_name,'email',u.email,'deleted_at',p.deleted_at)),'[]') from public.profiles p join auth.users u on u.id=p.id where p.deleted_at is not null),
  'walkins',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind','walkin','id',w.id,'exam_code',w.exam_code,'full_name',w.full_name,'email',w.email,'deleted_at',w.deleted_at)),'[]') from public.walk_in_participants w where w.deleted_at is not null));
end $$;
create or replace function public.admin_duplicates(t uuid) returns jsonb language plpgsql security definer set search_path='' as $$ begin
 perform public.admin_check(t,array['super_admin']);
 return (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('field',field,'value',value,'records',records)),'[]') from (
  select 'phone' field,pg_catalog.regexp_replace(phone,'\D','','g') value,pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind',kind,'id',id,'exam_code',exam_code,'name',name,'email',email)) records from (select 'account' kind,id,exam_code,full_name name,phone,pg_catalog.lower(u.email) email from public.profiles p join auth.users u on u.id=p.id where deleted_at is null union all select 'walkin',id,exam_code,full_name,phone,pg_catalog.lower(email) from public.walk_in_participants where deleted_at is null) allp where phone<>'' group by pg_catalog.regexp_replace(phone,'\D','','g') having pg_catalog.count(*)>1
  union all select 'email',pg_catalog.lower(email),pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind',kind,'id',id,'exam_code',exam_code,'name',name,'email',email)) from (select 'account' kind,id,exam_code,full_name name,pg_catalog.lower(u.email) email from public.profiles p join auth.users u on u.id=p.id where deleted_at is null union all select 'walkin',id,exam_code,full_name,pg_catalog.lower(email) from public.walk_in_participants where deleted_at is null and email<>'') e group by pg_catalog.lower(email) having pg_catalog.count(*)>1
  union all select 'student_id',pg_catalog.lower(student_id),pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind',kind,'id',id,'exam_code',exam_code,'name',name,'email',email)) from (select 'account' kind,id,exam_code,full_name name,student_id,pg_catalog.lower(u.email) email from public.profiles p join auth.users u on u.id=p.id where deleted_at is null and student_id<>'' union all select 'walkin',id,exam_code,full_name,student_id,pg_catalog.lower(email) from public.walk_in_participants where deleted_at is null and student_id<>'') s group by pg_catalog.lower(student_id) having pg_catalog.count(*)>1
 ) d);
end $$;
create or replace function public.admin_normalize_institutions(t uuid,p_from text,p_to text) returns integer language plpgsql security definer set search_path='' as $$ declare src pg_catalog.text:=pg_catalog.regexp_replace(pg_catalog.lower(trim(p_from)),'\s+',' ','g'); dst pg_catalog.text:=pg_catalog.regexp_replace(trim(p_to),'\s+',' ','g'); n pg_catalog.int4; m pg_catalog.int4; begin
 perform public.admin_check(t,array['super_admin']); if pg_catalog.length(src)<2 or pg_catalog.length(dst)<2 then raise exception 'Enter the source and canonical institution names'; end if;
 update public.profiles set school=dst,institution_normalized=pg_catalog.regexp_replace(pg_catalog.lower(dst),'\s+',' ','g') where pg_catalog.regexp_replace(pg_catalog.lower(trim(school)),'\s+',' ','g')=src or pg_catalog.lower(trim(institution_normalized))=src; get diagnostics n=row_count;
 update public.walk_in_participants set school=dst,institution_normalized=pg_catalog.regexp_replace(pg_catalog.lower(dst),'\s+',' ','g') where pg_catalog.regexp_replace(pg_catalog.lower(trim(school)),'\s+',' ','g')=src or pg_catalog.lower(trim(institution_normalized))=src; get diagnostics m=row_count; return n+m;
end $$;

create or replace function public.admin_create_walkin(t uuid,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare wid pg_catalog.uuid:=pg_catalog.gen_random_pg_catalog.uuid(); rid pg_catalog.uuid:=pg_catalog.gen_random_pg_catalog.uuid(); code pg_catalog.text; role_ pg_catalog.text; fee_ pg_catalog.numeric; begin
 role_:=public.admin_check(t,array['checkin_desk','finance_admin']);
 if pg_catalog.length(trim(p_data->>'full_name')) not between 2 and 100 or pg_catalog.length(trim(p_data->>'event_slug'))<2 then raise exception 'Enter the walk-in name and segment'; end if;
 select fee into fee_ from public.events where slug=p_data->>'event_slug'; if not found then raise exception 'Choose a valid segment'; end if;
 if coalesce(fee_,0)>0 and role_ not in('finance_admin','super_admin') then raise exception 'Only Finance or Super Admin can register a paid walk-in'; end if;
 if coalesce(fee_,0)>0 and (pg_catalog.length(trim(coalesce(p_data->>'txn_id','')))<3 or coalesce((p_data->>'payment_amount_bdt')::pg_catalog.numeric,0)<fee_) then raise exception 'Enter the transaction ID and full fee collected'; end if;
 code:=public.new_exam_code();
 insert into public.walk_in_participants(id,exam_code,full_name,email,phone,school,class,student_id,institution_normalized) values(wid,code,trim(p_data->>'full_name'),pg_catalog.lower(coalesce(p_data->>'email','')),pg_catalog.left(coalesce(p_data->>'phone',''),30),pg_catalog.left(coalesce(p_data->>'school',''),150),nullif(p_data->>'class','')::pg_catalog.int4,pg_catalog.left(coalesce(p_data->>'student_id',''),100),pg_catalog.regexp_replace(pg_catalog.lower(trim(coalesce(p_data->>'school',''))),'\s+',' ','g'));
 insert into public.walk_in_registrations(id,walkin_id,event_slug,team_name,status,txn_id,payment_amount_bdt) values(rid,wid,p_data->>'event_slug',pg_catalog.left(coalesce(p_data->>'team_name',''),80),'approved',pg_catalog.left(coalesce(p_data->>'txn_id',''),60),coalesce((p_data->>'payment_amount_bdt')::pg_catalog.numeric,0));
 return pg_catalog.jsonb_build_object('id',wid,'registration_id',rid,'exam_code',code);
end $$;

create or replace function public.admin_import_participants(t uuid,p_rows jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare row_ pg_catalog.jsonb; uid pg_catalog.uuid; wid pg_catalog.uuid; code pg_catalog.text; imported pg_catalog.int4:=0; errors pg_catalog.jsonb:='[]'; ev pg_catalog.text; begin
 perform public.admin_check(t,array['super_admin']);
 if pg_catalog.jsonb_typeof(p_rows)<>'array' or pg_catalog.jsonb_array_length(p_rows)>500 then raise exception 'Upload at most 500 validated rows'; end if;
 for row_ in select value from pg_catalog.jsonb_array_elements(p_rows) loop
  if pg_catalog.length(trim(row_->>'full_name')) not between 2 and 100 or nullif(row_->>'class','') is not null and (row_->>'class')::pg_catalog.int4 not between 5 and 13 then raise exception 'Each participant needs a valid name and class (5 to 13)'; end if;
  if coalesce(row_->>'status','pending') not in('pending','approved','rejected') then raise exception 'Registration status must be pending, approved or rejected'; end if;
  ev:=nullif(row_->>'event_slug',''); if ev is not null and not exists(select 1 from public.events where slug=ev) then raise exception 'Unknown segment in participant import'; end if;
  uid:=null; if nullif(trim(row_->>'email'),'') is not null then select id into uid from auth.users where pg_catalog.lower(email)=pg_catalog.lower(trim(row_->>'email')) limit 1; end if;
  if uid is not null then
   insert into public.profiles(id,full_name,phone,school,class,guardian_phone,consent,student_id,institution_normalized) values(uid,trim(row_->>'full_name'),pg_catalog.left(coalesce(row_->>'phone',''),20),pg_catalog.left(coalesce(row_->>'school',''),150),coalesce(nullif(row_->>'class','')::pg_catalog.int4,13),pg_catalog.left(nullif(row_->>'guardian_phone',''),20),coalesce((row_->>'consent')::pg_catalog.bool,false),pg_catalog.left(coalesce(row_->>'student_id',''),100),pg_catalog.regexp_replace(pg_catalog.lower(trim(coalesce(row_->>'school',''))),'\s+',' ','g')) on conflict(id) do update set full_name=excluded.full_name,phone=excluded.phone,school=excluded.school,class=excluded.class,guardian_phone=excluded.guardian_phone,consent=excluded.consent,student_id=excluded.student_id,institution_normalized=excluded.institution_normalized;
   if ev is not null then insert into public.registrations(event_slug,user_id,team_name,status) values(ev,uid,pg_catalog.left(coalesce(row_->>'team_name',''),80),coalesce(row_->>'status','pending')) on conflict(event_slug,user_id) do nothing; end if;
  else
   wid:=pg_catalog.gen_random_uuid(); code:=public.new_exam_code();
   insert into public.walk_in_participants(id,exam_code,full_name,email,phone,school,class,student_id,institution_normalized) values(wid,code,trim(row_->>'full_name'),pg_catalog.lower(coalesce(row_->>'email','')),pg_catalog.left(coalesce(row_->>'phone',''),30),pg_catalog.left(coalesce(row_->>'school',''),150),nullif(row_->>'class','')::pg_catalog.int4,pg_catalog.left(coalesce(row_->>'student_id',''),100),pg_catalog.regexp_replace(pg_catalog.lower(trim(coalesce(row_->>'school',''))),'\s+',' ','g'));
   if ev is not null then insert into public.walk_in_registrations(walkin_id,event_slug,team_name,status) values(wid,ev,pg_catalog.left(coalesce(row_->>'team_name',''),80),coalesce(row_->>'status','pending')); end if;
  end if; imported:=imported+1;
 end loop;
 return pg_catalog.jsonb_build_object('imported',imported,'errors',errors);
end $$;
create or replace function public.admin_import_marks(t uuid,p_rows jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare row_ pg_catalog.jsonb; code pg_catalog.text; slug pg_catalog.text; score_ pg_catalog.numeric; rid pg_catalog.uuid; count_ pg_catalog.int4:=0; role_ pg_catalog.text; begin
 role_:=public.admin_check(t,array['segment_judge']);
 if pg_catalog.jsonb_typeof(p_rows)<>'array' or pg_catalog.jsonb_array_length(p_rows)>1000 then raise exception 'Upload at most 1000 marks'; end if;
 for row_ in select value from pg_catalog.jsonb_array_elements(p_rows) loop
  code:=trim(row_->>'exam_code'); slug:=trim(row_->>'event_slug'); score_:=(row_->>'score')::pg_catalog.numeric;
  if score_<0 or pg_catalog.length(code)<>6 then raise exception 'Invalid mark row'; end if;
  perform e.slug from public.events e where e.slug=slug and not e.scores_locked for share; if not found then raise exception 'Invalid or frozen mark row'; end if;
  select r.id into rid from public.registrations r join public.profiles p on p.id=r.user_id where p.exam_code=code and r.event_slug=slug and r.status<>'rejected';
  if rid is not null then update public.registrations set score=score_ where id=rid;
  else select r.id into rid from public.walk_in_registrations r join public.walk_in_participants p on p.id=r.walkin_id where p.exam_code=code and r.event_slug=slug and r.status<>'rejected';
   if rid is null then raise exception 'Participant or registration missing for %',code; end if; update public.walk_in_registrations set score=score_ where id=rid; end if;
  count_:=count_+1;
 end loop;
 return pg_catalog.jsonb_build_object('updated',count_);
end $$;
create or replace function public.admin_bulk_registration_status(t uuid,p_ids uuid[],p_status text) returns integer language plpgsql security definer set search_path='' as $$ declare n pg_catalog.int4; begin
 perform public.admin_check(t,array['finance_admin']); if p_status not in('approved','rejected') or pg_catalog.cardinality(p_ids)>1000 then raise exception 'Invalid bulk review request'; end if;
 update public.registrations set status=p_status where id=any(p_ids) and status='pending'; get diagnostics n=row_count; return n;
end $$;
create or replace function public.admin_update_team(t uuid,p_registration uuid,p_leader uuid,p_team text,p_emails text[]) returns void language plpgsql security definer set search_path='' as $$
declare slug pg_catalog.text; mn pg_catalog.int4; mx pg_catalog.int4; lead_email pg_catalog.text; normalized pg_catalog.text[]; begin
 perform public.admin_check(t,array['super_admin']); select event_slug,e.team_min,e.team_max into slug,mn,mx from public.registrations r join public.events e on e.slug=r.event_slug where r.id=p_registration for update of r;
 if slug is null or not exists(select 1 from public.profiles where id=p_leader and banned_at is null and deleted_at is null) then raise exception 'Registration or team leader unavailable'; end if;
 select pg_catalog.lower(email) into lead_email from auth.users where id=p_leader;
 select pg_catalog.array_agg(distinct pg_catalog.lower(trim(x))) into normalized from pg_catalog.unnest(coalesce(p_emails,'{}')||array[lead_email]) x where trim(x)<>'';
 if pg_catalog.cardinality(normalized)<mn or pg_catalog.cardinality(normalized)>mx then raise exception 'Roster must match segment team size'; end if;
 update public.registrations set user_id=p_leader,team_name=pg_catalog.left(coalesce(p_team,''),80) where id=p_registration;
 delete from public.members where registration_id=p_registration;
 insert into public.members(registration_id,event_slug,email) select p_registration,slug,x from pg_catalog.unnest(normalized) x;
end $$;

create or replace function public.admin_checkin_counts(t uuid) returns jsonb language plpgsql security definer set search_path='' as $$ begin
 perform public.admin_check(t,array['checkin_desk']);
 return (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('slug',e.slug,'name',e.name,'expected',coalesce(x.expected,0),'checked_in',coalesce(x.checked_in,0)) order by e.name),'[]') from public.events e left join (select event_slug,pg_catalog.count(*) filter(where status='approved') expected,pg_catalog.count(*) filter(where status='approved' and attended) checked_in from (select event_slug,status,attended from public.registrations union all select event_slug,status,attended from public.walk_in_registrations) q group by event_slug) x on x.event_slug=e.slug);
end $$;

create or replace function public.admin_walkin_data(t uuid) returns jsonb language plpgsql security definer set search_path='' as $$ declare role_ pg_catalog.text; begin
 role_:=public.admin_check(t,array['super_admin','finance_admin','segment_judge']);
 return (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(w)||pg_catalog.jsonb_build_object('id',w.id,'id_kind','walkin','email',case when role_='segment_judge' then null else w.email end,'phone',case when role_='segment_judge' then null else w.phone end,'school',w.school,'class',w.class,'consent',false,'guardian_phone','','regs',(select coalesce(pg_catalog.jsonb_agg((case when role_='segment_judge' then pg_catalog.to_jsonb(r)-'txn_id'-'payment_amount_bdt'-'admin_note' else pg_catalog.to_jsonb(r) end)||pg_catalog.jsonb_build_object('event',e.name,'person',pg_catalog.jsonb_build_object('exam_code',w.exam_code,'full_name',w.full_name),'team','[]'::pg_catalog.jsonb,'user_id',w.id) order by e.name),'[]') from public.walk_in_registrations r join public.events e on e.slug=r.event_slug where r.walkin_id=w.id)) order by w.full_name),'[]') from public.walk_in_participants w where w.deleted_at is null);
end $$;

create or replace function public.admin_issue_certificate(t uuid,p_recipient uuid,p_kind text,p_type text,p_event text) returns text language plpgsql security definer set search_path='' as $$
declare nm pg_catalog.text; code pg_catalog.text; ok pg_catalog.bool:=false; begin
 perform public.admin_check(t,array['super_admin']);
 if p_kind='account' then select full_name into nm from public.profiles where id=p_recipient and deleted_at is null;
  if p_type='participant' then select exists(select 1 from public.registrations where user_id=p_recipient and event_slug=p_event and status='approved' and attended) into ok;
  elsif p_type='winner' then select exists(select 1 from public.registrations r where r.user_id=p_recipient and r.event_slug=p_event and r.status='approved' and r.attended and r.score is not null and coalesce(r.tie_breaker_rank,1+(select pg_catalog.count(*) from public.registrations x where x.event_slug=r.event_slug and x.status='approved' and x.score>r.score)+(select pg_catalog.count(*) from public.walk_in_registrations x where x.event_slug=r.event_slug and x.status='approved' and x.score>r.score))<=3) into ok;
  elsif p_type='volunteer' then select exists(select 1 from public.volunteer_applications where user_id=p_recipient and status='approved') or exists(select 1 from public.volunteers where user_id=p_recipient and status='approved') into ok;
  elsif p_type='ca' then select exists(select 1 from public.ca_applications where user_id=p_recipient and status='approved') into ok; end if;
 elsif p_kind='walkin' then select full_name into nm from public.walk_in_participants where id=p_recipient and deleted_at is null;
  if p_type='participant' then select exists(select 1 from public.walk_in_registrations where walkin_id=p_recipient and event_slug=p_event and status='approved' and attended) into ok;
  elsif p_type='winner' then select exists(select 1 from public.walk_in_registrations r where r.walkin_id=p_recipient and r.event_slug=p_event and r.status='approved' and r.attended and r.score is not null and coalesce(r.tie_breaker_rank,1+(select pg_catalog.count(*) from public.registrations x where x.event_slug=r.event_slug and x.status='approved' and x.score>r.score)+(select pg_catalog.count(*) from public.walk_in_registrations x where x.event_slug=r.event_slug and x.status='approved' and x.score>r.score))<=3) into ok; end if;
 else raise exception 'Invalid recipient type'; end if;
 if nm is null or not ok then raise exception 'Recipient does not meet the certificate eligibility rules'; end if;
 if p_type not in('participant','volunteer','ca','winner') then raise exception 'Invalid certificate type'; end if;
 code:='SCPSC-'||pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(pg_catalog.gen_random_uuid()::pg_catalog.text,'-',''),1,16));
 insert into public.certificates(code,recipient_id,walkin_id,recipient_name,recipient_type,event_slug,issued_by) values(code,case when p_kind='account' then p_recipient end,case when p_kind='walkin' then p_recipient end,nm,p_type,nullif(p_event,''),pg_catalog.current_setting('app.admin_id',true));
 return code;
end $$;
create or replace function public.admin_certificates(t uuid) returns jsonb language plpgsql security definer set search_path='' as $$ begin perform public.admin_check(t,array['super_admin']); return (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(c) order by issued_at desc),'[]') from public.certificates c); end $$;
create or replace function public.my_certificates() returns jsonb language plpgsql stable security definer set search_path='' as $$ begin if auth.uid() is null then raise exception 'Sign in first'; end if; return (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('code',code,'recipient_name',recipient_name,'recipient_type',recipient_type,'event',e.name,'issued_at',issued_at) order by issued_at desc),'[]') from public.certificates c left join public.events e on e.slug=c.event_slug where c.recipient_id=auth.uid() and not c.revoked); end $$;
create or replace function public.admin_revoke_certificate(t uuid,p_id uuid,p_revoked boolean) returns void language plpgsql security definer set search_path='' as $$ begin perform public.admin_check(t,array['super_admin']); update public.certificates set revoked=coalesce(p_revoked,true) where id=p_id; if not found then raise exception 'Certificate not found'; end if; end $$;
create or replace function public.verify_certificate(p_code text) returns jsonb language sql stable security definer set search_path='' as $$
 select case when not exists(select 1 from public.site_config where id=true and show_certificate_verification) then pg_catalog.jsonb_build_object('valid',false,'disabled',true) when c.id is null then pg_catalog.jsonb_build_object('valid',false) else pg_catalog.jsonb_build_object('valid',not c.revoked,'revoked',c.revoked,'code',c.code,'recipient_name',c.recipient_name,'recipient_type',c.recipient_type,'event',e.name,'issued_at',c.issued_at) end from (select pg_catalog.upper(trim(p_code)) code) x left join public.certificates c on c.code=x.code left join public.events e on e.slug=c.event_slug
$$;

create or replace function public.admin_send_notification(t uuid,p_user uuid,p_filters jsonb,p_title text,p_body text,p_link text) returns integer language plpgsql security definer set search_path='' as $$ declare n pg_catalog.int4; begin
 perform public.admin_check(t,array['cms_editor']); if pg_catalog.length(trim(p_title)) not between 2 and 160 or pg_catalog.length(trim(p_body))<2 then raise exception 'Enter a notification title and message'; end if;
 insert into public.user_notifications(user_id,title,body,link) select p.id,pg_catalog.left(trim(p_title),160),pg_catalog.left(trim(p_body),3000),pg_catalog.left(coalesce(p_link,''),500) from public.profiles p where p.deleted_at is null and p.banned_at is null and (p_user is null or p.id=p_user) and (not (p_filters?'class') or p.class=(p_filters->>'class')::pg_catalog.int4) and (not (p_filters?'school') or pg_catalog.lower(p.school)=pg_catalog.lower(p_filters->>'school')) and (not (p_filters?'event_slug') or exists(select 1 from public.registrations r where r.user_id=p.id and r.event_slug=p_filters->>'event_slug' and (not (p_filters?'status') or r.status=p_filters->>'status')));
 get diagnostics n=row_count; return n;
end $$;
create or replace function public.my_notifications() returns jsonb language plpgsql stable security definer set search_path='' as $$ begin if auth.uid() is null then raise exception 'Sign in first'; end if; return (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(n) order by n.created_at desc),'[]') from (select * from public.user_notifications where user_id=auth.uid() order by created_at desc limit 100) n); end $$;
create or replace function public.admin_support_data(t uuid) returns jsonb language plpgsql security definer set search_path='' as $$ begin perform public.admin_check(t,array['cms_editor']); return (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(s) order by created_at desc),'[]') from public.support_tickets s); end $$;
create or replace function public.admin_support_update(t uuid,p_id uuid,p_status text,p_note text) returns void language plpgsql security definer set search_path='' as $$ begin perform public.admin_check(t,array['cms_editor']); if p_status not in('open','in_progress','resolved') then raise exception 'Invalid ticket status'; end if; update public.support_tickets set status=p_status,admin_note=pg_catalog.left(coalesce(p_note,''),2000),updated_at=pg_catalog.now() where id=p_id; if not found then raise exception 'Ticket not found'; end if; end $$;

create or replace function public.admin_backup(t uuid) returns jsonb language plpgsql security definer set search_path='' as $$ begin
 perform public.admin_check(t,array['super_admin']);
 return pg_catalog.jsonb_build_object('exported_at',pg_catalog.now(),'profiles',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(p)),'[]') from public.profiles p),'registrations',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(r)),'[]') from public.registrations r),'members',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(m)),'[]') from public.members m),'events',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(e)),'[]') from public.events e),'volunteers',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(v)),'[]') from public.volunteer_applications v),'campus_ambassadors',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(a)),'[]') from public.ca_applications a),'walkins',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(w)),'[]') from public.walk_in_participants w),'walkin_registrations',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(w)),'[]') from public.walk_in_registrations w),'schedule',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(s)),'[]') from public.schedule_slots s),'sponsors',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(s)),'[]') from public.sponsors s),'faqs',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(f)),'[]') from public.faqs f),'notices',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(n)),'[]') from public.notices n),'site_content',(select pg_catalog.to_jsonb(c) from public.site_content c),'payments',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x)),'[]') from public.payment_review_log x),'promo_codes',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x)),'[]') from public.promo_codes x),'certificates',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x)),'[]') from public.certificates x),'support_tickets',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x)),'[]') from public.support_tickets x),'audit_logs',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x)),'[]') from public.audit_logs x));
end $$;

-- Event CMS public data and admin editing.
create or replace function public.get_public_cms() returns jsonb language sql stable security definer set search_path='' as $$
 select pg_catalog.jsonb_build_object(
  'schedule',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(s) order by s.day,s.sort_order,s.starts_at),'[]') from public.schedule_slots s where s.visible),
  'sponsors',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(s) order by s.sort_order,s.name),'[]') from public.sponsors s where s.active),
  'faqs',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(f) order by f.sort_order,f.category),'[]') from public.faqs f where f.active),
  'notices',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(n) order by n.pinned desc,n.publish_at desc),'[]') from public.notices n where n.active and n.publish_at<=pg_catalog.now()),
  'site_content',(select pg_catalog.to_jsonb(c) from public.site_content c where c.id=true),
  'segments',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('slug',e.slug,'description',e.description,'rulebook_url',e.rulebook_url,'prize_breakdown',e.prize_breakdown,'room_number',e.room_number,'schedule_slot_id',e.schedule_slot_id,'scores_locked',e.scores_locked) order by e.name),'[]') from public.events e)
 )
$$;

create or replace function public.admin_cms_data(t uuid) returns jsonb language plpgsql security definer set search_path='' as $$ begin
 perform public.admin_check(t,array['cms_editor']);
 return pg_catalog.jsonb_build_object('schedule',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(s) order by s.day,s.sort_order,s.starts_at),'[]') from public.schedule_slots s),
  'sponsors',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(s) order by s.sort_order,s.name),'[]') from public.sponsors s),
  'faqs',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(f) order by f.sort_order,f.category),'[]') from public.faqs f),
  'notices',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(n) order by n.publish_at desc),'[]') from public.notices n),
  'site_content',(select pg_catalog.to_jsonb(c) from public.site_content c where c.id=true),
  'segments',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(e) order by e.name),'[]') from public.events e));
end $$;

create or replace function public.admin_cms_save(t uuid,p_kind text,p_id uuid,p_data jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare rid pg_catalog.uuid:=coalesce(p_id,pg_catalog.gen_random_pg_catalog.uuid()); begin
 perform public.admin_check(t,array['cms_editor']);
 if p_kind='schedule' then
  if pg_catalog.length(trim(p_data->>'title')) not between 2 and 160 or coalesce(pg_catalog.length(trim(p_data->>'day')),0)>80 then raise exception 'Enter a schedule day and title'; end if;
  insert into public.schedule_slots(id,day,starts_at,ends_at,title,room,event_slug,status,sort_order,visible,updated_at) values(rid,trim(p_data->>'day'),pg_catalog.left(coalesce(p_data->>'starts_at',''),30),pg_catalog.left(coalesce(p_data->>'ends_at',''),30),trim(p_data->>'title'),pg_catalog.left(coalesce(p_data->>'room',''),100),nullif(p_data->>'event_slug',''),coalesce(p_data->>'status','upcoming'),coalesce((p_data->>'sort_order')::pg_catalog.int4,0),coalesce((p_data->>'visible')::pg_catalog.bool,true),pg_catalog.now()) on conflict(id) do update set day=excluded.day,starts_at=excluded.starts_at,ends_at=excluded.ends_at,title=excluded.title,room=excluded.room,event_slug=excluded.event_slug,status=excluded.status,sort_order=excluded.sort_order,visible=excluded.visible,updated_at=pg_catalog.now();
 elsif p_kind='sponsor' then
  insert into public.sponsors(id,name,tier,logo_url,website_url,sort_order,active,updated_at) values(rid,trim(p_data->>'name'),p_data->>'tier',pg_catalog.left(coalesce(p_data->>'logo_url',''),500),pg_catalog.left(coalesce(p_data->>'website_url',''),500),coalesce((p_data->>'sort_order')::pg_catalog.int4,0),coalesce((p_data->>'active')::pg_catalog.bool,true),pg_catalog.now()) on conflict(id) do update set name=excluded.name,tier=excluded.tier,logo_url=excluded.logo_url,website_url=excluded.website_url,sort_order=excluded.sort_order,active=excluded.active,updated_at=pg_catalog.now();
 elsif p_kind='faq' then
  insert into public.faqs(id,category,question,answer,sort_order,active,updated_at) values(rid,trim(p_data->>'category'),trim(p_data->>'question'),trim(p_data->>'answer'),coalesce((p_data->>'sort_order')::pg_catalog.int4,0),coalesce((p_data->>'active')::pg_catalog.bool,true),pg_catalog.now()) on conflict(id) do update set category=excluded.category,question=excluded.question,answer=excluded.answer,sort_order=excluded.sort_order,active=excluded.active,updated_at=pg_catalog.now();
 elsif p_kind='notice' then
  insert into public.notices(id,title,summary,file_url,publish_at,pinned,active,updated_at) values(rid,trim(p_data->>'title'),pg_catalog.left(coalesce(p_data->>'summary',''),1000),pg_catalog.left(coalesce(p_data->>'file_url',''),500),coalesce(nullif(p_data->>'publish_at','')::pg_catalog.timestamptz,pg_catalog.now()),coalesce((p_data->>'pinned')::pg_catalog.bool,false),coalesce((p_data->>'active')::pg_catalog.bool,true),pg_catalog.now()) on conflict(id) do update set title=excluded.title,summary=excluded.summary,file_url=excluded.file_url,publish_at=excluded.publish_at,pinned=excluded.pinned,active=excluded.active,updated_at=pg_catalog.now();
 elsif p_kind='site_content' then
  update public.site_content set organizers=coalesce(p_data->'organizers','[]'),contact_phone=pg_catalog.left(coalesce(p_data->>'contact_phone',''),60),contact_email=pg_catalog.left(coalesce(p_data->>'contact_email',''),200),social_links=coalesce(p_data->'social_links','[]'),venue_name=pg_catalog.left(coalesce(p_data->>'venue_name',''),150),venue_address=pg_catalog.left(coalesce(p_data->>'venue_address',''),500),venue_url=pg_catalog.left(coalesce(p_data->>'venue_url',''),500),updated_at=pg_catalog.now() where id=true;
 elsif p_kind='segment' then
  update public.events set description=pg_catalog.left(coalesce(p_data->>'description',''),4000),rulebook_url=pg_catalog.left(coalesce(p_data->>'rulebook_url',''),500),prize_breakdown=pg_catalog.left(coalesce(p_data->>'prize_breakdown',''),2000),room_number=pg_catalog.left(coalesce(p_data->>'room_number',''),100),schedule_slot_id=nullif(p_data->>'schedule_slot_id','')::pg_catalog.uuid where slug=p_data->>'slug';
  if not found then raise exception 'Segment not found'; end if;
 else raise exception 'Invalid CMS content type'; end if;
 return rid;
end $$;

create or replace function public.admin_cms_delete(t uuid,p_kind text,p_id uuid) returns void language plpgsql security definer set search_path='' as $$ begin
 perform public.admin_check(t,array['cms_editor']);
 if p_kind='schedule' then delete from public.schedule_slots where id=p_id;
 elsif p_kind='sponsor' then delete from public.sponsors where id=p_id;
 elsif p_kind='faq' then delete from public.faqs where id=p_id;
 elsif p_kind='notice' then delete from public.notices where id=p_id;
 else raise exception 'Invalid deletable CMS content type'; end if;
end $$;

create or replace function public.admin_score_lock(t uuid,p_event text,p_locked boolean) returns void language plpgsql security definer set search_path='' as $$ begin
 perform public.admin_check(t,array['super_admin']);
 update public.events set scores_locked=coalesce(p_locked,false) where slug=p_event;
 if not found then raise exception 'Segment not found'; end if;
end $$;
create or replace function public.admin_tiebreak(t uuid,p_registration uuid,p_rank integer) returns void language plpgsql security definer set search_path='' as $$
declare score_ pg_catalog.numeric; slug_ pg_catalog.text; n pg_catalog.int4; kind_ pg_catalog.text:='account'; begin
 perform public.admin_check(t,array['super_admin']);
 if p_rank is not null and p_rank not between 1 and 100000 then raise exception 'Rank override must be positive'; end if;
 select score,event_slug into score_,slug_ from public.registrations where id=p_registration;
 if not found then kind_:='walkin';select score,event_slug into score_,slug_ from public.walk_in_registrations where id=p_registration;end if;
 if slug_ is null then raise exception 'Registration not found'; end if;
 if p_rank is not null then
  select pg_catalog.count(*) into n from (select score from public.registrations where event_slug=slug_ and status<>'rejected' union all select score from public.walk_in_registrations where event_slug=slug_ and status<>'rejected') q where q.score=score_;
  if score_ is null or n<2 then raise exception 'Tie-break order is available only for matching scores'; end if;
 end if;
 if kind_='account' then update public.registrations set tie_breaker_rank=p_rank where id=p_registration; else update public.walk_in_registrations set tie_breaker_rank=p_rank where id=p_registration; end if;
end $$;

create or replace function public.admin_checkin_lookup(t uuid,p_query text) returns jsonb language plpgsql security definer set search_path='' as $$
declare role_ pg_catalog.text; q pg_catalog.text:=trim(p_query); begin
 role_:=public.admin_check(t,array['checkin_desk']);
 if pg_catalog.length(q)<2 then return '[]'; end if;
 return pg_catalog.jsonb_build_array(
  coalesce((select pg_catalog.jsonb_build_object('kind','account','id',p.id,'exam_code',p.exam_code,'name',p.full_name,'phone',p.phone,'school',p.school,'registrations',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',r.id,'event_slug',r.event_slug,'event',e.name,'team',r.team_name,'status',r.status,'attended',r.attended,'id_card_picked',r.id_card_picked,'kit_picked',r.kit_picked,'tshirt_picked',r.tshirt_picked,'food_token_picked',r.food_token_picked)) from public.registrations r join public.events e on e.slug=r.event_slug where r.user_id=p.id),'[]')) from public.profiles p join auth.users u on u.id=p.id where p.deleted_at is null and (p.exam_code=q or pg_catalog.lower(u.email)=pg_catalog.lower(q) or pg_catalog.regexp_replace(p.phone,'\D','','g')=pg_catalog.regexp_replace(q,'\D','','g'))),'null'::pg_catalog.jsonb),
  coalesce((select pg_catalog.jsonb_build_object('kind','walkin','id',w.id,'exam_code',w.exam_code,'name',w.full_name,'phone',w.phone,'school',w.school,'registrations',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',r.id,'event_slug',r.event_slug,'event',e.name,'team',r.team_name,'status',r.status,'attended',r.attended,'id_card_picked',r.id_card_picked,'kit_picked',r.kit_picked,'tshirt_picked',r.tshirt_picked,'food_token_picked',r.food_token_picked)) from public.walk_in_registrations r join public.events e on e.slug=r.event_slug where r.walkin_id=w.id),'[]')) from public.walk_in_participants w where w.deleted_at is null and (w.exam_code=q or pg_catalog.lower(w.email)=pg_catalog.lower(q) or pg_catalog.regexp_replace(w.phone,'\D','','g')=pg_catalog.regexp_replace(q,'\D','','g'))),'null'::pg_catalog.jsonb)
 );
end $$;
create or replace function public.admin_checkin_save(t uuid,p_kind text,p_registration uuid,p_attended boolean,p_id_card boolean,p_kit boolean,p_tshirt boolean,p_food boolean) returns void language plpgsql security definer set search_path='' as $$ begin
 perform public.admin_check(t,array['checkin_desk']);
 if p_kind='account' then update public.registrations set attended=coalesce(p_attended,false),id_card_picked=coalesce(p_id_card,false),kit_picked=coalesce(p_kit,false),tshirt_picked=coalesce(p_tshirt,false),food_token_picked=coalesce(p_food,false) where id=p_registration;
 elsif p_kind='walkin' then update public.walk_in_registrations set attended=coalesce(p_attended,false),id_card_picked=coalesce(p_id_card,false),kit_picked=coalesce(p_kit,false),tshirt_picked=coalesce(p_tshirt,false),food_token_picked=coalesce(p_food,false) where id=p_registration;
 else raise exception 'Invalid roster type'; end if;
 if not found then raise exception 'Registration not found'; end if;
end $$;
create or replace function public.admin_checkin_counts(t uuid) returns jsonb language plpgsql security definer set search_path='' as $$ begin
 perform public.admin_check(t,array['checkin_desk']);
 return (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('slug',e.slug,'name',e.name,'expected',coalesce(x.expected,0),'checked_in',coalesce(x.checked_in,0)) order by e.name),'[]') from public.events e left join (select event_slug,pg_catalog.count(*) filter(where status='approved') expected,pg_catalog.count(*) filter(where status='approved' and attended) checked_in from (select event_slug,status,attended from public.registrations union all select event_slug,status,attended from public.walk_in_registrations) q group by event_slug) x on x.event_slug=e.slug);
end $$;

-- If the prior deployment never set an admin password, run this once in SQL Editor.
-- select public.set_admin_password($pw$PUT-A-NEW-PASSWORD-OF-AT-LEAST-20-CHARACTERS-HERE$pw$);

insert into public.events(slug,name,category,team_min,team_max,fee,min_class,max_class,is_open) values
('cp','Competitive Programming (CP)','prog',1,1,250,9,12,true),
('code-debugging','Code Debugging','prog',1,1,150,9,12,true),
('lfr','Line Follower Robot (LFR)','robo',1,3,600,null,null,true),
('quiz-marvel-dc','Marvel / DC Quiz','pass',1,1,null,7,12,false),
('quiz-anime','Anime Quiz','pass',1,1,null,null,null,false),
('quiz-tv-series','TV Series Quiz','pass',1,1,null,7,12,false),
('quiz-gaming','Gaming Quiz','pass',1,1,null,null,null,false),
('chrome-dino-run','Chrome Dino Run','pass',1,1,null,null,null,false),
('it-olympiad','IT Olympiad','pass',1,1,null,7,12,false),
('project-display','Project Display','disp',1,3,0,7,12,true),
('wall-magazine','Wall Magazine','disp',1,3,0,7,12,true),
('ai-video','AI-Generated Video','subm',1,1,0,null,null,true),
('poster-designing','Poster Designing','subm',1,1,0,null,null,true),
('gaming-montage','Gaming Montage','subm',1,1,0,null,null,true),
('mobile-photography','Mobile Photography','subm',1,1,250,null,null,true),
('digital-art-display','Digital Art Display','subm',1,1,250,null,null,true),
('tech-crack','Tech Crack','conf',1,4,1000,null,null,true),
('startup-pitch','Startup Pitch','conf',1,1,600,9,12,true),
('e-football','E-Football','game',1,1,200,null,null,true),
('mlbb','MLBB','game',5,5,350,null,null,true),
('valorant','Valorant','game',5,5,500,null,null,true),
('minecraft','Minecraft','game',1,1,250,null,null,true),
('clash-royale','Clash Royale','game',1,1,250,null,null,true),
('prompt-challenge','Prompt Challenge','spec',1,1,100,null,null,true),
('rubiks-cube','Rubik’s Cube','spec',1,1,100,null,null,true),
('speed-typing','Speed Typing','spec',1,1,0,null,null,true)
on conflict (slug) do nothing;

insert into public.schedule_slots(day,starts_at,ends_at,title,event_slug,sort_order) select v.day,v.starts_at,v.ends_at,v.title,nullif(v.event_slug,''),v.sort_order from (values
('Day 1 · Thursday, 4 Feb 2027','8:30','','Reporting','',1),
('Day 1 · Thursday, 4 Feb 2027','9:00','10:00','Opening Ceremony','',2),
('Day 1 · Thursday, 4 Feb 2027','10:00','4:00','Project Display Setup','project-display',3),
('Day 1 · Thursday, 4 Feb 2027','10:10','10:40','IT Olympiad','it-olympiad',4),
('Day 1 · Thursday, 4 Feb 2027','10:50','11:20','Marvel/DC Quiz','quiz-marvel-dc',5),
('Day 1 · Thursday, 4 Feb 2027','11:30','12:00','Speed Typing','speed-typing',6),
('Day 1 · Thursday, 4 Feb 2027','12:10','1:00','Clash Royale','clash-royale',7),
('Day 1 · Thursday, 4 Feb 2027','1:00','2:00','Break','',8),
('Day 1 · Thursday, 4 Feb 2027','2:00','3:00','MLBB Final','mlbb',9),
('Day 1 · Thursday, 4 Feb 2027','2:00','3:00','Prompt Challenge','prompt-challenge',10),
('Day 1 · Thursday, 4 Feb 2027','3:10','4:00','Minecraft','minecraft',11),
('Day 1 · Thursday, 4 Feb 2027','3:10','3:40','Gaming Quiz','quiz-gaming',12),
('Day 1 · Thursday, 4 Feb 2027','3:40','4:00','Rubik’s Cube','rubiks-cube',13),
('Day 1 · Thursday, 4 Feb 2027','4:00','5:00','Workshop / Stage','',14),
('Day 2 · Friday, 5 Feb 2027','8:30','','Reporting','',15),
('Day 2 · Friday, 5 Feb 2027','9:00','9:50','Code Debugging','code-debugging',16),
('Day 2 · Friday, 5 Feb 2027','10:00','4:00','Project Display (Silent Judging)','project-display',17),
('Day 2 · Friday, 5 Feb 2027','10:00','12:00','Competitive Programming','cp',18),
('Day 2 · Friday, 5 Feb 2027','10:00','12:00','Line Follower Robot (LFR)','lfr',19),
('Day 2 · Friday, 5 Feb 2027','10:00','11:00','Wall Magazine Setup','wall-magazine',20),
('Day 2 · Friday, 5 Feb 2027','10:30','11:00','TV Series Quiz','quiz-tv-series',21),
('Day 2 · Friday, 5 Feb 2027','11:00','12:00','Wall Magazine Judging','wall-magazine',22),
('Day 2 · Friday, 5 Feb 2027','12:30','2:00','Break','',23),
('Day 2 · Friday, 5 Feb 2027','2:00','4:00','Tech Crack','tech-crack',24),
('Day 2 · Friday, 5 Feb 2027','2:00','3:00','E-Football Final','e-football',25),
('Day 2 · Friday, 5 Feb 2027','3:10','4:00','Anime Quiz','quiz-anime',26),
('Day 2 · Friday, 5 Feb 2027','4:00','5:00','Workshop / Stage','',27),
('Day 3 · Saturday, 6 Feb 2027','8:30','','Reporting','',28),
('Day 3 · Saturday, 6 Feb 2027','9:30','11:30','Valorant','valorant',29),
('Day 3 · Saturday, 6 Feb 2027','10:00','12:00','Startup Pitch','startup-pitch',30),
('Day 3 · Saturday, 6 Feb 2027','10:00','12:00','Project Display Judging','project-display',31),
('Day 3 · Saturday, 6 Feb 2027','12:10','1:00','Chrome Dino Run','chrome-dino-run',32),
('Day 3 · Saturday, 6 Feb 2027','1:00','2:00','Break','',33),
('Day 3 · Saturday, 6 Feb 2027','2:05','3:00','Workshop / Stage','',34),
('Day 3 · Saturday, 6 Feb 2027','3:10','4:20','Speech, Performance','',35),
('Day 3 · Saturday, 6 Feb 2027','4:30','5:30','Prize Giving','',36),
('Day 3 · Saturday, 6 Feb 2027','5:30','6:00','Break','',37),
('Day 3 · Saturday, 6 Feb 2027','6:00','8:00','Concert','',38)) as v(day,starts_at,ends_at,title,event_slug,sort_order) where not exists(select 1 from public.schedule_slots);

-- Release timing & auth/profile extensions
alter table public.profiles
 add column if not exists address text not null default '',
 add column if not exists avatar_url text not null default '',
 add column if not exists facebook_url text not null default '',
 add column if not exists instagram_url text not null default '';
alter table public.profiles drop constraint if exists profiles_address_len;
alter table public.profiles add constraint profiles_address_len check(pg_catalog.length(address)<=300);
alter table public.profiles drop constraint if exists profiles_avatar_url_len;
alter table public.profiles add constraint profiles_avatar_url_len check(pg_catalog.length(avatar_url)<=250000);
alter table public.profiles drop constraint if exists profiles_facebook_url_len;
alter table public.profiles add constraint profiles_facebook_url_len check(pg_catalog.length(facebook_url)<=300);
alter table public.profiles drop constraint if exists profiles_instagram_url_len;
alter table public.profiles add constraint profiles_instagram_url_len check(pg_catalog.length(instagram_url)<=300);

create or replace function public.protect_profile_admin_fields() returns trigger language plpgsql security definer set search_path='' as $$ begin
 if coalesce(pg_catalog.current_setting('app.admin_id',true),'')='' then
  if tg_op='INSERT' then new.ban_reason:='';new.banned_at:=null;new.deleted_at:=null;new.student_id:='';new.institution_normalized:=pg_catalog.regexp_replace(pg_catalog.lower(trim(coalesce(new.school,''))),'\s+',' ','g');
  else new.ban_reason:=old.ban_reason;new.banned_at:=old.banned_at;new.deleted_at:=old.deleted_at;new.student_id:=old.student_id;new.institution_normalized:=pg_catalog.regexp_replace(pg_catalog.lower(trim(coalesce(new.school,''))),'\s+',' ','g');end if;
 end if; return new;
end $$;

create or replace function public.normalize_phone(p text) returns text language sql immutable set search_path='' as $$
 select pg_catalog.regexp_replace(pg_catalog.regexp_replace(coalesce(p,''),'\D','','g'),'^88(01\d{9})$','\1');
$$;
create or replace function public.check_phone_available(p_phone text) returns boolean language plpgsql stable security definer set search_path='' as $$
declare norm text:=public.normalize_phone(p_phone); begin
 if pg_catalog.length(norm)<7 then return false; end if;
 return not exists(select 1 from public.profiles p where p.deleted_at is null and public.normalize_phone(p.phone)=norm and (auth.uid() is null or p.id<>auth.uid()));
end $$;
revoke all on function public.check_phone_available(text) from public;
grant execute on function public.check_phone_available(text) to anon,authenticated;

create or replace function public.resolve_login_email(p_identifier text) returns text language plpgsql stable security definer set search_path='' as $$
declare q text:=trim(coalesce(p_identifier,'')); norm text; matched_emails text[]; begin
 if q='' then return null; end if;
 if pg_catalog.position('@' in q)>0 then return pg_catalog.lower(q); end if;
 norm:=public.normalize_phone(q);
 if pg_catalog.length(norm)<7 then return null; end if;
 select pg_catalog.array_agg(pg_catalog.lower(u.email)) into matched_emails from public.profiles p join auth.users u on u.id=p.id where p.deleted_at is null and public.normalize_phone(p.phone)=norm;
 if matched_emails is null or pg_catalog.cardinality(matched_emails)=0 then return null; end if;
 if pg_catalog.cardinality(matched_emails)>1 then raise exception 'Multiple accounts use this phone number. Please log in with your email address.'; end if;
 return matched_emails[1];
end $$;
revoke all on function public.resolve_login_email(text) from public;
grant execute on function public.resolve_login_email(text) to anon,authenticated;

create or replace function public.handle_new_auth_user() returns trigger language plpgsql security definer set search_path='' as $$
declare meta jsonb:=coalesce(new.raw_user_meta_data,'{}'::jsonb); v_name text:=pg_catalog.left(trim(coalesce(meta->>'full_name','')),100); v_address text:=pg_catalog.left(trim(coalesce(meta->>'address','')),300); v_phone text:=pg_catalog.left(trim(coalesce(meta->>'phone','')),20); v_school text:=pg_catalog.left(trim(coalesce(meta->>'school','')),150); v_class_raw text:=trim(coalesce(meta->>'class','')); v_class int; v_fb text:=pg_catalog.left(trim(coalesce(meta->>'facebook_url','')),300); v_ig text:=pg_catalog.left(trim(coalesce(meta->>'instagram_url','')),300); v_ca text:=nullif(trim(coalesce(meta->>'ca_code','')),''); begin
 if pg_catalog.length(v_name) between 2 and 100 and v_phone<>'' and pg_catalog.length(v_school) between 1 and 150 and v_class_raw ~ '^\d+$' then
  v_class:=v_class_raw::int;
  if v_class between 5 and 13 then
   insert into public.profiles(id,full_name,address,phone,school,class,facebook_url,instagram_url,referred_by_ca) values(new.id,v_name,v_address,v_phone,v_school,v_class,v_fb,v_ig,v_ca) on conflict(id) do nothing;
  end if;
 end if;
 return new;
end $$;
drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile after insert on auth.users for each row execute function public.handle_new_auth_user();

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('avatars','avatars',true,2097152,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=true,file_size_limit=2097152,allowed_mime_types=array['image/jpeg','image/png','image/webp'];
drop policy if exists "avatars_public_read" on storage.objects;
create policy "avatars_public_read" on storage.objects for select using(bucket_id='avatars');
drop policy if exists "avatars_owner_insert" on storage.objects;
create policy "avatars_owner_insert" on storage.objects for insert to authenticated with check(bucket_id='avatars' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "avatars_owner_update" on storage.objects;
create policy "avatars_owner_update" on storage.objects for update to authenticated using(bucket_id='avatars' and (storage.foldername(name))[1]=auth.uid()::text) with check(bucket_id='avatars' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "avatars_owner_delete" on storage.objects;
create policy "avatars_owner_delete" on storage.objects for delete to authenticated using(bucket_id='avatars' and (storage.foldername(name))[1]=auth.uid()::text);

create or replace function public.admin_data(t uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare role_ pg_catalog.text; begin
 role_:=public.admin_check(t,array['super_admin','finance_admin','segment_judge','checkin_desk','volunteer_ca_lead','cms_editor']);
 return pg_catalog.jsonb_build_object('role',role_,
 'people',case when role_ in('super_admin','finance_admin','segment_judge','checkin_desk') then
  (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(p)||case when role_ in('segment_judge','checkin_desk') then pg_catalog.jsonb_build_object('phone',null,'address','','guardian_phone',null,'consent',false,'facebook_url','','instagram_url','') else '{}'::pg_catalog.jsonb end||pg_catalog.jsonb_build_object('email',case when role_ in('super_admin','finance_admin') then u.email else null end,'volunteer',case when role_ in('super_admin','finance_admin') then (select va.status from public.volunteer_applications va where va.user_id=p.id) else null end,'volunteer_department',case when role_ in('super_admin','finance_admin') then (select va.assigned_department from public.volunteer_applications va where va.user_id=p.id) else null end,'volunteer_shift',case when role_ in('super_admin','finance_admin') then (select va.assigned_shift from public.volunteer_applications va where va.user_id=p.id) else null end,'volunteer_kit_issued',case when role_ in('super_admin','finance_admin') then (select va.kit_issued from public.volunteer_applications va where va.user_id=p.id) else null end,'ca_status',case when role_ in('super_admin','finance_admin') then (select ca.status from public.ca_applications ca where ca.user_id=p.id) else null end,'ca_code',case when role_ in('super_admin','finance_admin') then (select ca.ca_code from public.ca_applications ca where ca.user_id=p.id) else null end,
   'regs',(select coalesce(pg_catalog.jsonb_agg((case when role_='checkin_desk' then pg_catalog.to_jsonb(r)-'txn_id'-'payer_phone'-'promo_code'-'admin_note'-'payment_amount_bdt'-'score'-'tie_breaker_rank' when role_='segment_judge' then pg_catalog.to_jsonb(r)-'txn_id'-'payer_phone'-'promo_code'-'admin_note'-'payment_amount_bdt' else pg_catalog.to_jsonb(r) end)||pg_catalog.jsonb_build_object('event',e.name,'person',(select pg_catalog.jsonb_build_object('exam_code',pp.exam_code,'full_name',pp.full_name) from public.profiles pp where pp.id=r.user_id),'team',
    (select case when role_ in('segment_judge','checkin_desk') then '[]'::pg_catalog.jsonb else pg_catalog.jsonb_agg(m.email) end from public.members m where m.registration_id=r.id)) order by e.name),'[]') from public.registrations r join public.events e on e.slug=r.event_slug where r.user_id=p.id or exists(select 1 from public.members m where m.registration_id=r.id and m.email=pg_catalog.lower(u.email)))) order by p.full_name),'[]')
   from public.profiles p join auth.users u on u.id=p.id where p.deleted_at is null) else '[]'::pg_catalog.jsonb end,
 'events',case when role_='checkin_desk' then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('slug',slug,'name',name) order by name),'[]') from public.events) else (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(e) order by e.category,e.name),'[]') from public.events e) end,
 'volunteers',case when role_ in('super_admin','volunteer_ca_lead') then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(a)||pg_catalog.jsonb_build_object('full_name',p.full_name,'email',u.email,'exam_code',p.exam_code) order by a.status,p.full_name),'[]') from public.volunteer_applications a join public.profiles p on p.id=a.user_id join auth.users u on u.id=a.user_id) else '[]'::pg_catalog.jsonb end,
 'cas',case when role_ in('super_admin','volunteer_ca_lead') then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(a)||pg_catalog.jsonb_build_object('full_name',p.full_name,'email',u.email,'exam_code',p.exam_code,'referrals_total',(select pg_catalog.count(*) from public.profiles rp where rp.referred_by_ca=a.ca_code),'referrals_confirmed',(select pg_catalog.count(distinct rp.id) from public.profiles rp join public.registrations rr on rr.user_id=rp.id and rr.status='approved' where rp.referred_by_ca=a.ca_code)) order by a.status,p.full_name),'[]') from public.ca_applications a join public.profiles p on p.id=a.user_id join auth.users u on u.id=a.user_id) else '[]'::pg_catalog.jsonb end,
 'site_config',case when role_ in('super_admin','cms_editor') then (select pg_catalog.to_jsonb(c) from public.site_config c where id=true) else '{}'::pg_catalog.jsonb end,
 'promos',case when role_ in('super_admin','finance_admin') then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.created_at desc),'[]') from public.promo_codes x) else '[]'::pg_catalog.jsonb end,
 'accounts',case when role_='super_admin' then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('username',username,'role',role,'active',active,'created_at',created_at) order by username),'[]') from public.admin_accounts) else '[]'::pg_catalog.jsonb end);
end $$;

drop function if exists public.admin_update_profile(uuid,uuid,text,text,text,int,text,boolean);
drop function if exists public.admin_update_profile(uuid,uuid,text,text,text,int,text,boolean,text,text,text);
create or replace function public.admin_update_profile(t uuid,p_id uuid,p_name text,p_phone text,p_school text,p_class int,p_guardian text,p_consent boolean,p_avatar text default null,p_facebook text default null,p_instagram text default null,p_address text default null)
returns void language plpgsql security definer set search_path='' as $$ begin
 perform public.admin_check(t,array[]::pg_catalog.text[]);
 if pg_catalog.length(trim(p_name)) not between 2 and 100 or pg_catalog.length(trim(p_phone))>20 or pg_catalog.length(trim(p_school))>150 or p_class not between 5 and 13 then raise exception 'Check participant details'; end if;
 update public.profiles set full_name=trim(p_name),phone=trim(p_phone),school=trim(p_school),class=p_class,guardian_phone=nullif(trim(coalesce(p_guardian,'')),''),consent=coalesce(p_consent,false),avatar_url=case when p_avatar is null then avatar_url else pg_catalog.left(trim(p_avatar),250000) end,facebook_url=case when p_facebook is null then facebook_url else pg_catalog.left(trim(p_facebook),300) end,instagram_url=case when p_instagram is null then instagram_url else pg_catalog.left(trim(p_instagram),300) end,address=case when p_address is null then address else pg_catalog.left(trim(p_address),300) end,institution_normalized=pg_catalog.regexp_replace(pg_catalog.lower(trim(p_school)),'\s+',' ','g') where id=p_id;
 if not found then update public.walk_in_participants set full_name=trim(p_name),phone=pg_catalog.left(trim(p_phone),30),school=trim(p_school),class=p_class,institution_normalized=pg_catalog.regexp_replace(pg_catalog.lower(trim(p_school)),'\s+',' ','g') where id=p_id; end if;
 if not found then raise exception 'Participant not found'; end if;
end $$;

create or replace function public.admin_checkin_lookup(t uuid,p_query text) returns jsonb language plpgsql security definer set search_path='' as $$
declare role_ pg_catalog.text; q pg_catalog.text:=trim(p_query); begin
 role_:=public.admin_check(t,array['checkin_desk']);
 if pg_catalog.length(q)<2 then return '[]'; end if;
 return pg_catalog.jsonb_build_array(
  coalesce((select pg_catalog.jsonb_build_object('kind','account','id',p.id,'exam_code',p.exam_code,'name',p.full_name,'phone',p.phone,'school',p.school,'avatar_url',p.avatar_url,'registrations',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',r.id,'event_slug',r.event_slug,'event',e.name,'team',r.team_name,'status',r.status,'attended',r.attended,'id_card_picked',r.id_card_picked,'kit_picked',r.kit_picked,'tshirt_picked',r.tshirt_picked,'food_token_picked',r.food_token_picked)) from public.registrations r join public.events e on e.slug=r.event_slug where r.user_id=p.id),'[]')) from public.profiles p join auth.users u on u.id=p.id where p.deleted_at is null and (p.exam_code=q or pg_catalog.lower(u.email)=pg_catalog.lower(q) or public.normalize_phone(p.phone)=public.normalize_phone(q))),'null'::pg_catalog.jsonb),
  coalesce((select pg_catalog.jsonb_build_object('kind','walkin','id',w.id,'exam_code',w.exam_code,'name',w.full_name,'phone',w.phone,'school',w.school,'avatar_url','','registrations',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',r.id,'event_slug',r.event_slug,'event',e.name,'team',r.team_name,'status',r.status,'attended',r.attended,'id_card_picked',r.id_card_picked,'kit_picked',r.kit_picked,'tshirt_picked',r.tshirt_picked,'food_token_picked',r.food_token_picked)) from public.walk_in_registrations r join public.events e on e.slug=r.event_slug where r.walkin_id=w.id),'[]')) from public.walk_in_participants w where w.deleted_at is null and (w.exam_code=q or pg_catalog.lower(w.email)=pg_catalog.lower(q) or public.normalize_phone(w.phone)=public.normalize_phone(q))),'null'::pg_catalog.jsonb)
 );
end $$;
