create table public.profiles(
 id uuid primary key references auth.users on delete cascade,
 full_name text not null check(length(full_name) between 2 and 100),
 address text not null default '' check(length(address)<=300),
 phone text not null check(length(phone)<=20), school text not null check(length(school)<=150),
 class int not null check(class between 5 and 13), -- 13 = university
 avatar_url text not null default '' check(length(avatar_url)<=250000),
 facebook_url text not null default '' check(length(facebook_url)<=300),
 instagram_url text not null default '' check(length(instagram_url)<=300),
 guardian_phone text check(length(guardian_phone)<=20), consent boolean not null default false);
create table public.admins(user_id uuid primary key references auth.users on delete cascade);
create table public.events(slug text primary key, name text not null, category text not null,
 team_min int not null, team_max int not null, fee int, min_class int, max_class int, is_open boolean not null);
create table public.volunteers(user_id uuid primary key references public.profiles on delete cascade,
 student_id text not null, section text, shift text,
 status text not null default 'pending' check(status in('pending','approved','rejected')));
create table public.registrations(id uuid primary key default gen_random_uuid(),
 event_slug text not null references public.events, user_id uuid not null references public.profiles on delete cascade,
 team_name text check(length(team_name)<=80), txn_id text unique check(length(txn_id)<=60),
 status text not null default 'pending' check(status in('pending','approved','rejected')),
 created_at timestamptz not null default now(), unique(event_slug,user_id));
create table public.members(registration_id uuid not null references public.registrations on delete cascade,
 event_slug text not null, email text not null, primary key(event_slug,email));

create function public.is_admin() returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from public.admins where user_id=auth.uid()) $$;

create function public.register(p_event text,p_team text,p_members text[],p_txn text) returns uuid
language plpgsql security definer set search_path='' as $$
declare p public.profiles; e public.events; emails pg_catalog.text[]; rid pg_catalog.uuid;
begin
 -- Release timing open; site_config controls registration availability in admin.sql.
 select * into p from public.profiles where id=auth.uid();
 if p.id is null then raise exception 'Complete your profile first'; end if;
 select * into e from public.events where slug=p_event;
 if e.slug is null or not e.is_open then raise exception 'This event is closed'; end if;
 if p.class<13 and (not p.consent or coalesce(p.guardian_phone,'')='') then raise exception 'Guardian phone and consent are required'; end if;
 if p.class=13 and e.category<>'robo' then raise exception 'University students may join robotics only'; end if;
 if p.class<13 and (p.class<e.min_class or p.class>e.max_class) then raise exception 'Your class is not eligible'; end if;
 select pg_catalog.array_agg(pg_catalog.lower(trim(x))) into emails from pg_catalog.unnest(
   array[(select email::pg_catalog.text from auth.users where id=auth.uid())] || coalesce(p_members,'{}')) x;
 if pg_catalog.cardinality(emails)<e.team_min or pg_catalog.cardinality(emails)>e.team_max then raise exception 'Wrong team size'; end if;
 if exists(select 1 from public.volunteers v join auth.users u on u.id=v.user_id
   where v.status<>'rejected' and pg_catalog.lower(u.email)=any(emails)) then raise exception 'Volunteers cannot register'; end if;
 delete from public.members m using public.registrations r where m.registration_id=r.id and r.event_slug=p_event and r.status='rejected';
 delete from public.registrations where event_slug=p_event and user_id=auth.uid() and status='rejected';
 insert into public.registrations(event_slug,user_id,team_name,txn_id)
   values(p_event,auth.uid(),p_team,case when e.fee>0 then nullif(trim(p_txn),'') end) returning id into rid;
 if e.fee>0 and coalesce(trim(p_txn),'')='' then raise exception 'Transaction ID is required'; end if;
 insert into public.members select rid,p_event,x from pg_catalog.unnest(emails) x;
 return rid;
exception when unique_violation then raise exception 'Already registered, or transaction ID already used';
end $$;
revoke execute on function public.register(text,text,text[],text) from public,anon;
grant execute on function public.register(text,text,text[],text) to authenticated;

create function public.volunteer_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status<>'rejected' and exists(select 1 from public.members m join public.registrations r on r.id=m.registration_id
   join auth.users u on pg_catalog.lower(u.email)=m.email where u.id=new.user_id and r.status<>'rejected')
 then raise exception 'Registered participants cannot volunteer'; end if;
 return new;
end $$;
create trigger volunteer_guard before insert or update on public.volunteers for each row execute function public.volunteer_guard();

alter table public.profiles enable row level security;
alter table public.admins enable row level security;
alter table public.events enable row level security;
alter table public.volunteers enable row level security;
alter table public.registrations enable row level security;
alter table public.members enable row level security;
create policy p_read on public.profiles for select using(id=auth.uid() or public.is_admin());
create policy p_add on public.profiles for insert with check(id=auth.uid());
create policy p_edit on public.profiles for update using(id=auth.uid()) with check(id=auth.uid());
create policy e_read on public.events for select using(true);
create policy e_admin on public.events for all using(public.is_admin()) with check(public.is_admin());
create policy v_read on public.volunteers for select using(user_id=auth.uid() or public.is_admin());
create policy v_add on public.volunteers for insert with check(user_id=auth.uid() and status='pending');
create policy v_admin on public.volunteers for update using(public.is_admin());
create policy r_read on public.registrations for select using(user_id=auth.uid() or public.is_admin());
create policy r_admin on public.registrations for update using(public.is_admin()) with check(public.is_admin());
create policy m_read on public.members for select using(public.is_admin() or exists(
 select 1 from public.registrations r where r.id=registration_id and r.user_id=auth.uid()));
