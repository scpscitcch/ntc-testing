-- Copied from scpscitcch/ntc-testing@668ce84 supabase/registration-overhaul.sql for NTC v2 (12 Dec 2026).
-- Registration overhaul
-- * Name-based team rosters (no teammate emails): registrations.member_names
--   (leader name first, then teammates). The legacy members table now stores
--   only the leader's email row for admin/gate-pass ownership parity.
-- * Leader contact capture: leader_email / leader_phone.
-- * Solo participant name capture: participant_name.
-- * Direct entry upload: new private-write/public-read `entries` storage
--   bucket; registrations.entry_path / entry_name store the uploaded file.
-- * New register() overload (11 args) implements all of the above while
--   preserving fee/promo/CA/txn/guardian/class rules of the 6-arg version.
--   The old 4-arg and 6-arg email-based overloads have their EXECUTE revoked
--   so the new rules cannot be bypassed via direct RPC calls.
-- * my_gate_passes prefers the entered participant_name.
-- * admin_update_team keeps member_names[1] / leader_email in sync when an
--   admin reassigns the leader.
-- Existing rows are untouched: new columns are nullable / default-filled.

alter table public.registrations
  add column if not exists participant_name text,
  add column if not exists leader_email text,
  add column if not exists leader_phone text,
  add column if not exists entry_path text,
  add column if not exists entry_name text,
  add column if not exists member_names text[] not null default '{}';

alter table public.registrations drop constraint if exists registrations_participant_name_len;
alter table public.registrations drop constraint if exists registrations_leader_phone_len;
alter table public.registrations drop constraint if exists registrations_entry_name_len;
alter table public.registrations drop constraint if exists registrations_member_names_card;
alter table public.registrations
  add constraint registrations_participant_name_len
    check (participant_name is null or (length(participant_name) >= 1 and length(participant_name) <= 120)),
  add constraint registrations_leader_phone_len
    check (leader_phone is null or length(leader_phone) <= 30),
  add constraint registrations_entry_name_len
    check (entry_name is null or length(entry_name) <= 300),
  add constraint registrations_member_names_card
    check (cardinality(member_names) <= 100);

-- ---------------------------------------------------------------------------
-- New register() overload: name-based roster + leader contacts + entry upload
-- ---------------------------------------------------------------------------
create or replace function public.register(
  p_event text, p_team text, p_txn text, p_payer_phone text, p_promo text,
  p_member_names text[], p_participant_name text, p_leader_email text,
  p_leader_phone text, p_entry_path text, p_entry_name text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  p public.profiles; e public.events; rid pg_catalog.uuid;
  pc public.promo_codes; ca public.ca_applications;
  amount pg_catalog.numeric(10,2); disc pg_catalog.numeric(10,2) := 0;
  mates pg_catalog.text[]; all_names pg_catalog.text[];
  lead_email pg_catalog.text; lead_name pg_catalog.text; auth_email pg_catalog.text;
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

  -- Roster: p_member_names holds teammate names (leader excluded).
  select coalesce(pg_catalog.array_agg(pg_catalog.btrim(x)), '{}') into mates
    from pg_catalog.unnest(coalesce(p_member_names,'{}')) x where pg_catalog.btrim(x)<>'';
  if exists(select 1 from pg_catalog.unnest(mates) x where pg_catalog.length(x) < 2 or pg_catalog.length(x) > 120) then
    raise exception 'Enter every team member name (2-120 characters)';
  end if;
  if 1 + pg_catalog.cardinality(mates) < e.team_min or 1 + pg_catalog.cardinality(mates) > e.team_max then
    raise exception 'Wrong team size';
  end if;

  select pg_catalog.lower(email::pg_catalog.text) into auth_email from auth.users where id=auth.uid();
  lead_email := pg_catalog.lower(pg_catalog.btrim(coalesce(
    nullif(pg_catalog.btrim(coalesce(p_leader_email,'')), ''), auth_email)));
  if lead_email is null or lead_email='' then raise exception 'Enter the team leader email'; end if;
  if lead_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid team leader email'; end if;
  lead_name := coalesce(nullif(pg_catalog.btrim(coalesce(p_participant_name,'')), ''), p.full_name);
  if pg_catalog.length(lead_name) > 120 then raise exception 'Name is too long (maximum 120 characters)'; end if;
  if e.team_max > 1 then
    if pg_catalog.length(pg_catalog.btrim(coalesce(p_team,''))) < 2 then raise exception 'Enter your team name'; end if;
    if pg_catalog.length(pg_catalog.regexp_replace(coalesce(p_leader_phone,''),'[^0-9]','','g')) < 7 then
      raise exception 'Enter a valid team leader phone number';
    end if;
  elsif pg_catalog.length(pg_catalog.btrim(coalesce(p_participant_name,''))) < 2 then
    raise exception 'Enter the participant name';
  end if;
  if pg_catalog.length(coalesce(p_entry_name,'')) > 300 then raise exception 'Entry file name is too long'; end if;
  all_names := array[lead_name] || mates;

  -- Volunteer gate is tied to the signed-in account, never to a typed-in email.
  if exists(select 1 from public.volunteers v join auth.users u on u.id=v.user_id where v.status<>'rejected' and pg_catalog.lower(u.email)=auth_email)
     or exists(select 1 from public.volunteer_applications v join auth.users u on u.id=v.user_id where v.status='approved' and pg_catalog.lower(u.email)=auth_email) then
    raise exception 'Volunteers cannot register';
  end if;

  -- Submission segments require a directly uploaded entry file that exists
  -- in the entries bucket under this user's/event's folder.
  if e.category='subm' and coalesce(pg_catalog.btrim(coalesce(p_entry_path,'')),'')='' then
    raise exception 'Upload your entry file to complete this registration';
  end if;
  if p_entry_path is not null and pg_catalog.btrim(p_entry_path)<>'' then
    if pg_catalog.left(pg_catalog.btrim(p_entry_path), pg_catalog.length(auth.uid()::text)+1) <> (auth.uid()::text || '/') then
      raise exception 'Invalid entry file';
    end if;
    if e.category='subm' then
      if pg_catalog.left(pg_catalog.btrim(p_entry_path), pg_catalog.length(auth.uid()::text)+1+pg_catalog.length(p_event)+1)
         <> (auth.uid()::text || '/' || p_event || '/') then
        raise exception 'Invalid entry file';
      end if;
      if not exists(select 1 from storage.objects o where o.bucket_id='entries' and o.name=pg_catalog.btrim(p_entry_path)) then
        raise exception 'Entry file not found — please upload it again';
      end if;
    end if;
  end if;

  delete from public.members m using public.registrations r where m.registration_id=r.id and r.event_slug=p_event and r.status='rejected';
  delete from public.registrations where event_slug=p_event and user_id=auth.uid() and status='rejected';

  amount:=coalesce(e.fee,0);
  if nullif(pg_catalog.btrim(coalesce(p_promo,'')),'') is not null then
    select * into pc from public.promo_codes where code=pg_catalog.upper(pg_catalog.btrim(p_promo)) and active and (expires_at is null or expires_at>pg_catalog.now()) and (max_uses is null or uses<max_uses) for update;
    if pc.code is not null then
      disc:=case pc.discount_type when 'percent' then pg_catalog.round(amount*pc.discount_value/100,2) else least(amount,pc.discount_value) end;
      update public.promo_codes set uses=uses+1 where code=pc.code;
    else
      select * into ca from public.ca_applications where ca_code=pg_catalog.upper(pg_catalog.btrim(p_promo)) and status='approved';
      if ca.ca_code is null then raise exception 'Promo or CA code is invalid or expired'; end if;
      if ca.user_id=auth.uid() then raise exception 'You cannot use your own CA code'; end if;
      disc:=case ca.discount_type when 'percent' then pg_catalog.round(amount*ca.discount_value/100,2) else least(amount,ca.discount_value) end;
    end if;
  end if;
  if amount-disc>0 and coalesce(pg_catalog.btrim(coalesce(p_txn,'')),'')='' then raise exception 'Transaction ID is required'; end if;
  if amount-disc>0 and pg_catalog.length(pg_catalog.btrim(coalesce(p_payer_phone,'')))<5 then raise exception 'Enter the sender phone number'; end if;
  if nullif(pg_catalog.btrim(coalesce(p_txn,'')),'') is not null then perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(pg_catalog.lower(pg_catalog.btrim(p_txn)))); end if;
  if exists(select 1 from public.registrations where pg_catalog.lower(pg_catalog.btrim(txn_id))=pg_catalog.lower(pg_catalog.btrim(coalesce(p_txn,''))) and nullif(pg_catalog.btrim(coalesce(p_txn,'')),'') is not null and status<>'rejected') then raise exception 'Transaction ID already submitted'; end if;

  insert into public.registrations(event_slug,user_id,team_name,txn_id,payer_phone,promo_code,payment_amount_bdt,participant_name,leader_email,leader_phone,entry_path,entry_name,member_names)
  values(p_event,auth.uid(),nullif(pg_catalog.btrim(coalesce(p_team,'')),''),
    case when amount-disc>0 then nullif(pg_catalog.btrim(p_txn),'') end,
    nullif(pg_catalog.btrim(coalesce(p_payer_phone,'')),''),
    nullif(pg_catalog.upper(pg_catalog.btrim(coalesce(p_promo,''))),''),
    amount-disc, lead_name, lead_email,
    nullif(pg_catalog.btrim(coalesce(p_leader_phone,'')),''),
    nullif(pg_catalog.btrim(coalesce(p_entry_path,'')),''),
    nullif(pg_catalog.btrim(coalesce(p_entry_name,'')),''),
    all_names)
  returning id into rid;

  -- Legacy members table: the signed-in account's email row only (admin
  -- ownership + gate-pass visibility parity). Never a user-typed email.
  insert into public.members(registration_id,event_slug,email) values(rid,p_event,auth_email);
  return rid;
exception when unique_violation then raise exception 'Already registered';
end $$;

grant execute on function public.register(text,text,text,text,text,text[],text,text,text,text,text) to authenticated;
revoke execute on function public.register(text,text,text,text,text,text[],text,text,text,text,text) from public, anon;
-- Retire the legacy email-based overloads so the new rules cannot be bypassed
-- via direct RPC calls (the web frontend only calls the 11-arg version now).
revoke execute on function public.register(text,text,text[],text) from public, anon, authenticated;
revoke execute on function public.register(text,text,text[],text,text,text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- my_gate_passes: prefer the name entered at registration
-- ---------------------------------------------------------------------------
create or replace function public.my_gate_passes()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  uid pg_catalog.uuid := auth.uid();
  uemail pg_catalog.text;
begin
  if uid is null then
    raise exception 'Sign in first';
  end if;
  select pg_catalog.lower(email) into uemail from auth.users where id = uid;

  return (
    select coalesce(pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', r.id,
        'event_slug', r.event_slug,
        'event_name', e.name,
        'category', e.category,
        'room_number', e.room_number,
        'team_name', r.team_name,
        'is_leader', (r.user_id = uid),
        'txn_id', r.txn_id,
        'admin_note', r.admin_note,
        'status', r.status,
        'attended', r.attended,
        'created_at', r.created_at,
        'gate_pass_code', case when r.status = 'rejected' then null else r.gate_pass_code end,
        'gate_pass_issued_at', r.gate_pass_issued_at,
        'gate_pass_used_at', r.gate_pass_used_at,
        'gate_pass_used_by', r.gate_pass_used_by,
        'gate_pass_scan_count', r.gate_pass_scan_count,
        'participant_name', coalesce(nullif(r.participant_name,''), me.full_name, lead.full_name),
        'exam_code', coalesce(me.exam_code, lead.exam_code),
        'school', coalesce(me.school, lead.school),
        'class', coalesce(me.class, lead.class),
        'avatar_url', coalesce(me.avatar_url, lead.avatar_url, '')
      ) order by r.created_at asc
    ), '[]'::pg_catalog.jsonb)
    from public.registrations r
    join public.events e on e.slug = r.event_slug
    join public.profiles lead on lead.id = r.user_id
    left join public.profiles me on me.id = uid
    where r.user_id = uid
       or exists (
         select 1 from public.members m
         where m.registration_id = r.id and pg_catalog.lower(m.email) = uemail
       )
  );
end $$;

grant execute on function public.my_gate_passes() to authenticated;

-- ---------------------------------------------------------------------------
-- admin_update_team: keep member_names[1] + leader contacts in sync
-- ---------------------------------------------------------------------------
create or replace function public.admin_update_team(t uuid, p_registration uuid, p_leader uuid, p_team text, p_emails text[])
returns void
language plpgsql security definer set search_path = ''
as $$
declare slug pg_catalog.text; mn pg_catalog.int4; mx pg_catalog.int4; lead_email pg_catalog.text; normalized pg_catalog.text[]; lead_name pg_catalog.text; lead_phone pg_catalog.text; old_leader pg_catalog.uuid; name_count pg_catalog.int4;
begin
  perform public.admin_check(t,array['super_admin']);
  select r.event_slug,e.team_min,e.team_max,r.user_id,pg_catalog.cardinality(r.member_names) into slug,mn,mx,old_leader,name_count from public.registrations r join public.events e on e.slug=r.event_slug where r.id=p_registration for update of r;
  if slug is null or not exists(select 1 from public.profiles where id=p_leader and banned_at is null and deleted_at is null) then raise exception 'Registration or team leader unavailable'; end if;
  select pg_catalog.lower(email) into lead_email from auth.users where id=p_leader;
  select full_name,phone into lead_name,lead_phone from public.profiles where id=p_leader;
  select pg_catalog.array_agg(distinct pg_catalog.lower(pg_catalog.btrim(x))) into normalized from pg_catalog.unnest(coalesce(p_emails,'{}')||array[lead_email]) x where pg_catalog.btrim(x)<>'';
  -- Name-based rosters (member_names present) validate by name count, so the
  -- legacy email editor keeps working for them; legacy rows validate by email.
  if name_count >= 1 then
    if name_count < mn or name_count > mx then raise exception 'Roster must match segment team size'; end if;
  elsif pg_catalog.cardinality(normalized)<mn or pg_catalog.cardinality(normalized)>mx then
    raise exception 'Roster must match segment team size';
  end if;
  -- Leader-linked fields only move when the leader actually changes; a
  -- same-leader save must not clobber the name entered at registration.
  update public.registrations set user_id=p_leader,team_name=pg_catalog.left(coalesce(p_team,''),80),
    leader_email=case when p_leader<>old_leader then lead_email else leader_email end,
    leader_phone=case when p_leader<>old_leader then lead_phone else leader_phone end,
    participant_name=case when p_leader<>old_leader then coalesce(lead_name, participant_name) else participant_name end,
    member_names=case when p_leader<>old_leader and cardinality(member_names)>=1
      then array[lead_name] || member_names[2:cardinality(member_names)]
      else member_names end
    where id=p_registration;
  delete from public.members where registration_id=p_registration;
  insert into public.members(registration_id,event_slug,email) select p_registration,slug,x from pg_catalog.unnest(normalized) x;
end $$;

-- ---------------------------------------------------------------------------
-- admin_data: strip the new leader-contact/roster columns from the payloads
-- given to segment_judge / checkin_desk roles (otherwise to_jsonb(r) would
-- leak them). Everything else is byte-identical to the live definition.
-- ---------------------------------------------------------------------------
create or replace function public.admin_data(t uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare role_ pg_catalog.text;
begin
 role_:=public.admin_check(t,array['super_admin','finance_admin','segment_judge','checkin_desk','volunteer_ca_lead','cms_editor']);
 return pg_catalog.jsonb_build_object('role',role_,
 'people',case when role_ in('super_admin','finance_admin','segment_judge','checkin_desk') then
  (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(p)||case when role_ in('segment_judge','checkin_desk') then pg_catalog.jsonb_build_object('phone',null,'guardian_phone',null,'consent',false) else '{}'::pg_catalog.jsonb end||pg_catalog.jsonb_build_object('email',case when role_ in('super_admin','finance_admin') then u.email else null end,'volunteer',case when role_ in('super_admin','finance_admin') then (select va.status from public.volunteer_applications va where va.user_id=p.id) else null end,'volunteer_department',case when role_ in('super_admin','finance_admin') then (select va.assigned_department from public.volunteer_applications va where va.user_id=p.id) else null end,'volunteer_shift',case when role_ in('super_admin','finance_admin') then (select va.assigned_shift from public.volunteer_applications va where va.user_id=p.id) else null end,'volunteer_kit_issued',case when role_ in('super_admin','finance_admin') then (select va.kit_issued from public.volunteer_applications va where va.user_id=p.id) else null end,'ca_status',case when role_ in('super_admin','finance_admin') then (select ca.status from public.ca_applications ca where ca.user_id=p.id) else null end,'ca_code',case when role_ in('super_admin','finance_admin') then (select ca.ca_code from public.ca_applications ca where ca.user_id=p.id) else null end,
   'regs',(select coalesce(pg_catalog.jsonb_agg((case when role_='checkin_desk' then pg_catalog.to_jsonb(r)-'txn_id'-'payer_phone'-'promo_code'-'admin_note'-'payment_amount_bdt'-'score'-'tie_breaker_rank'-'leader_email'-'leader_phone'-'member_names' when role_='segment_judge' then pg_catalog.to_jsonb(r)-'txn_id'-'payer_phone'-'promo_code'-'admin_note'-'payment_amount_bdt'-'leader_email'-'leader_phone'-'member_names' else pg_catalog.to_jsonb(r) end)||pg_catalog.jsonb_build_object('event',e.name,'person',(select pg_catalog.jsonb_build_object('exam_code',pp.exam_code,'full_name',pp.full_name) from public.profiles pp where pp.id=r.user_id),'team',
    (select case when role_ in('segment_judge','checkin_desk') then '[]'::pg_catalog.jsonb else pg_catalog.jsonb_agg(m.email) end from public.members m where m.registration_id=r.id)) order by e.name),'[]') from public.registrations r join public.events e on e.slug=r.event_slug where r.user_id=p.id or exists(select 1 from public.members m where m.registration_id=r.id and m.email=pg_catalog.lower(u.email)))) order by p.full_name),'[]')
   from public.profiles p join auth.users u on u.id=p.id where p.deleted_at is null) else '[]'::pg_catalog.jsonb end,
 'events',case when role_='checkin_desk' then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('slug',slug,'name',name) order by name),'[]') from public.events) else (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(e) order by e.category,e.name),'[]') from public.events e) end,
 'volunteers',case when role_ in('super_admin','volunteer_ca_lead') then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(a)||pg_catalog.jsonb_build_object('full_name',p.full_name,'email',u.email,'exam_code',p.exam_code) order by a.status,p.full_name),'[]') from public.volunteer_applications a join public.profiles p on p.id=a.user_id join auth.users u on u.id=a.user_id) else '[]'::pg_catalog.jsonb end,
 'cas',case when role_ in('super_admin','volunteer_ca_lead') then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(a)||pg_catalog.jsonb_build_object('full_name',p.full_name,'email',u.email,'exam_code',p.exam_code,'referrals_total',(select pg_catalog.count(*) from public.profiles rp where rp.referred_by_ca=a.ca_code),'referrals_confirmed',(select pg_catalog.count(distinct rp.id) from public.profiles rp join public.registrations rr on rr.user_id=rp.id and rr.status='approved' where rp.referred_by_ca=a.ca_code)) order by a.status,p.full_name),'[]') from public.ca_applications a join public.profiles p on p.id=a.user_id join auth.users u on u.id=a.user_id) else '[]'::pg_catalog.jsonb end,
 'site_config',case when role_ in('super_admin','cms_editor') then (select pg_catalog.to_jsonb(c) from public.site_config c where id=true) else '{}'::pg_catalog.jsonb end,
 'promos',case when role_ in('super_admin','finance_admin') then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.created_at desc),'[]') from public.promo_codes x) else '[]'::pg_catalog.jsonb end,
 'accounts',case when role_='super_admin' then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('username',username,'role',role,'active',active,'created_at',created_at) order by username),'[]') from public.admin_accounts) else '[]'::pg_catalog.jsonb end);
end $$;

-- ---------------------------------------------------------------------------
-- Entries storage bucket.
-- public=true makes direct object URLs resolve without a session (admin
-- "View entry" links + gallery use them), BUT there is deliberately NO
-- SELECT policy for anon/public, so the bucket CANNOT be listed — paths are
-- unguessable (<uid>/<event>/<uuid>-<filename>). Owners may only INSERT
-- (entries are immutable once submitted: no UPDATE/DELETE policies).
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('entries', 'entries', true, 209715200, array['video/mp4','video/webm','image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists entries_public_read on storage.objects;
drop policy if exists entries_owner_update on storage.objects;
drop policy if exists entries_owner_delete on storage.objects;

drop policy if exists entries_owner_insert on storage.objects;
create policy entries_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'entries' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists entries_owner_select on storage.objects;
create policy entries_owner_select on storage.objects for select to authenticated
  using (bucket_id = 'entries' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists entries_admin_all on storage.objects;
create policy entries_admin_all on storage.objects for all to authenticated
  using (bucket_id = 'entries' and public.is_admin())
  with check (bucket_id = 'entries' and public.is_admin());
