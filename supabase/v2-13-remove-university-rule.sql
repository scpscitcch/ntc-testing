-- v2-13: remove the 'university students may join robotics only' rule.
-- Decided by Talha on 12 Dec 2026 (the website text was already removed).
-- Both register() versions are redefined unchanged except for that one line.

CREATE OR REPLACE FUNCTION public.register(p_event text, p_team text, p_members text[], p_txn text, p_payer_phone text, p_promo text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.profiles; e public.events; emails pg_catalog.text[]; rid pg_catalog.uuid; pc public.promo_codes; ca public.ca_applications; amount pg_catalog.numeric(10,2); disc pg_catalog.numeric(10,2):=0;
begin
 if auth.uid() is null then raise exception 'Sign in first'; end if;
 if exists(select 1 from public.profiles where id=auth.uid() and (banned_at is not null or deleted_at is not null)) then raise exception 'This account is suspended or deleted'; end if;
 if not exists(select 1 from public.site_config where id=true and registrations_open and (registration_deadline is null or registration_deadline>pg_catalog.now())) then raise exception 'Registration is closed'; end if;
 select * into p from public.profiles where id=auth.uid();
 if p.id is null then raise exception 'Complete your profile first'; end if;
 select * into e from public.events where slug=p_event;
 if e.slug is null or not e.is_open then raise exception 'This event is closed'; end if;
 if p.class<13 and (not p.consent or coalesce(p.guardian_phone,'')='') then raise exception 'Guardian phone and consent are required'; end if;
 if p.class<13 and ((e.min_class is not null and p.class<e.min_class) or (e.max_class is not null and p.class>e.max_class)) then raise exception 'Your class is not eligible'; end if;
 select pg_catalog.array_agg(pg_catalog.lower(trim(x))) into emails from pg_catalog.unnest(array[(select email::pg_catalog.text from auth.users where id=auth.uid())]||coalesce(p_members,'{}')) x;
 if pg_catalog.cardinality(emails)<e.team_min or pg_catalog.cardinality(emails)>e.team_max then raise exception 'Wrong team size'; end if;
 if exists(select 1 from public.volunteers v join auth.users u on u.id=v.user_id where v.status<>'rejected' and pg_catalog.lower(u.email)=any(emails)) or exists(select 1 from public.volunteer_applications v join auth.users u on u.id=v.user_id where v.status='approved' and pg_catalog.lower(u.email)=any(emails)) then raise exception 'Volunteers cannot register'; end if;
 delete from public.members m using public.registrations r where m.registration_id=r.id and r.event_slug=p_event and r.status='rejected';
 delete from public.registrations where event_slug=p_event and user_id=auth.uid() and status='rejected';
 amount:=coalesce(e.fee,0);
 if nullif(trim(p_promo),'') is not null then
  select * into pc from public.promo_codes where code=pg_catalog.upper(trim(p_promo)) and active and (expires_at is null or expires_at>pg_catalog.now()) and (max_uses is null or uses<max_uses) for update;
  if pc.code is not null then
   disc:=case pc.discount_type when 'percent' then pg_catalog.round(amount*pc.discount_value/100,2) else least(amount,pc.discount_value) end;
   update public.promo_codes set uses=uses+1 where code=pc.code;
  else
   -- not a normal promo code: try an approved Campus Ambassador code (e.g. CA123)
   select * into ca from public.ca_applications where ca_code=pg_catalog.upper(trim(p_promo)) and status='approved';
   if ca.ca_code is null then raise exception 'Promo or CA code is invalid or expired'; end if;
   if ca.user_id=auth.uid() then raise exception 'You cannot use your own CA code'; end if;
   disc:=case ca.discount_type when 'percent' then pg_catalog.round(amount*ca.discount_value/100,2) else least(amount,ca.discount_value) end;
  end if;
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
end $function$;

CREATE OR REPLACE FUNCTION public.register(p_event text, p_team text, p_txn text, p_payer_phone text, p_promo text, p_member_names text[], p_participant_name text, p_leader_email text, p_leader_phone text, p_entry_path text, p_entry_name text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end $function$;
