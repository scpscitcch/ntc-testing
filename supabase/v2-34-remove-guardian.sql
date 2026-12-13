CREATE OR REPLACE FUNCTION public.register(p_event text, p_team text, p_members text[], p_txn text, p_payer_phone text, p_promo text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  p public.profiles; e public.events; emails pg_catalog.text[]; rid pg_catalog.uuid;
  pc public.promo_codes; ca public.ca_applications;
  amount pg_catalog.numeric(10,2); disc pg_catalog.numeric(10,2) := 0;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if exists(select 1 from public.profiles where id = auth.uid() and archived_at is not null) then
    raise exception 'This account is archived. Contact the organising team.';
  end if;
  if exists(select 1 from public.profiles where id = auth.uid() and (banned_at is not null or deleted_at is not null)) then
    raise exception 'This account is suspended or deleted';
  end if;
  if not exists(select 1 from public.site_config where id = true and registrations_open and (registration_deadline is null or registration_deadline > pg_catalog.now())) then
    raise exception 'Registration is closed';
  end if;
  select * into p from public.profiles where id = auth.uid();
  if p.id is null then raise exception 'Complete your profile first'; end if;
  select * into e from public.events where slug = p_event;
  if e.slug is null or not e.is_open then raise exception 'This event is closed'; end if;
  if p.class < 13 and ((e.min_class is not null and p.class < e.min_class) or (e.max_class is not null and p.class > e.max_class)) then raise exception 'Your class is not eligible'; end if;
  select pg_catalog.array_agg(pg_catalog.lower(trim(x))) into emails from pg_catalog.unnest(array[(select email::pg_catalog.text from auth.users where id = auth.uid())] || coalesce(p_members, '{}')) x;
  if pg_catalog.cardinality(emails) < e.team_min or pg_catalog.cardinality(emails) > e.team_max then raise exception 'Wrong team size'; end if;
  if exists(select 1 from public.volunteers v join auth.users u on u.id = v.user_id where v.status = 'approved' and pg_catalog.lower(u.email) = any(emails))
     or exists(select 1 from public.volunteer_applications v join auth.users u on u.id = v.user_id where v.status = 'approved' and pg_catalog.lower(u.email) = any(emails)) then
    raise exception 'Approved volunteers cannot register for competition segments';
  end if;
  if exists(select 1 from public.registrations where event_slug = p_event and user_id = auth.uid() and archived_at is not null) then
    raise exception 'Your registration for this segment is archived. Contact an organizer to restore it.';
  end if;
  delete from public.members m using public.registrations r where m.registration_id = r.id and r.event_slug = p_event and r.status = 'rejected' and r.archived_at is null;
  delete from public.registrations where event_slug = p_event and user_id = auth.uid() and status = 'rejected' and archived_at is null;
  amount := coalesce(e.fee, 0);
  if nullif(trim(p_promo), '') is not null then
    select * into pc from public.promo_codes where code = pg_catalog.upper(trim(p_promo)) and active and (expires_at is null or expires_at > pg_catalog.now()) and (max_uses is null or uses < max_uses) for update;
    if pc.code is not null then
      disc := case pc.discount_type when 'percent' then pg_catalog.round(amount * pc.discount_value / 100, 2) else least(amount, pc.discount_value) end;
      update public.promo_codes set uses = uses + 1 where code = pc.code;
    else
      select * into ca from public.ca_applications where ca_code = pg_catalog.upper(trim(p_promo)) and status = 'approved';
      if ca.ca_code is null then raise exception 'Promo or CA code is invalid or expired'; end if;
      if ca.user_id = auth.uid() then raise exception 'You cannot use your own CA code'; end if;
      disc := case ca.discount_type when 'percent' then pg_catalog.round(amount * ca.discount_value / 100, 2) else least(amount, ca.discount_value) end;
    end if;
  end if;
  if amount - disc > 0 and coalesce(trim(p_txn), '') = '' then raise exception 'Transaction ID is required'; end if;
  if amount - disc > 0 and pg_catalog.length(trim(coalesce(p_payer_phone, ''))) < 5 then raise exception 'Enter the sender phone number'; end if;
  if nullif(trim(p_txn), '') is not null then perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(pg_catalog.lower(trim(p_txn)))); end if;
  if exists(select 1 from public.registrations where pg_catalog.lower(trim(txn_id)) = pg_catalog.lower(trim(p_txn)) and nullif(trim(p_txn), '') is not null and status <> 'rejected' and archived_at is null) then raise exception 'Transaction ID already submitted'; end if;
  insert into public.registrations(event_slug, user_id, team_name, txn_id, payer_phone, promo_code, payment_amount_bdt)
  values (p_event, auth.uid(), p_team, case when amount - disc > 0 then nullif(trim(p_txn), '') end, nullif(trim(p_payer_phone), ''), nullif(pg_catalog.upper(trim(p_promo)), ''), amount - disc)
  returning id into rid;
  insert into public.members select rid, p_event, x from pg_catalog.unnest(emails) x;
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
  if exists(select 1 from public.profiles where id = auth.uid() and archived_at is not null) then
    raise exception 'This account is archived. Contact the organising team.';
  end if;
  if exists(select 1 from public.profiles where id = auth.uid() and (banned_at is not null or deleted_at is not null)) then
    raise exception 'This account is suspended or deleted';
  end if;
  if not exists(select 1 from public.site_config where id = true and registrations_open and (registration_deadline is null or registration_deadline > pg_catalog.now())) then
    raise exception 'Registration is closed';
  end if;
  select * into p from public.profiles where id = auth.uid();
  if p.id is null then raise exception 'Complete your profile first'; end if;
  select * into e from public.events where slug = p_event;
  if e.slug is null or not e.is_open then raise exception 'This event is closed'; end if;
  if p.class < 13 and ((e.min_class is not null and p.class < e.min_class) or (e.max_class is not null and p.class > e.max_class)) then raise exception 'Your class is not eligible'; end if;

  select coalesce(pg_catalog.array_agg(pg_catalog.btrim(x)), '{}') into mates
    from pg_catalog.unnest(coalesce(p_member_names, '{}')) x where pg_catalog.btrim(x) <> '';
  if exists(select 1 from pg_catalog.unnest(mates) x where pg_catalog.length(x) < 2 or pg_catalog.length(x) > 120) then
    raise exception 'Enter every team member name (2-120 characters)';
  end if;
  if 1 + pg_catalog.cardinality(mates) < e.team_min or 1 + pg_catalog.cardinality(mates) > e.team_max then
    raise exception 'Wrong team size';
  end if;

  select pg_catalog.lower(email::pg_catalog.text) into auth_email from auth.users where id = auth.uid();
  lead_email := pg_catalog.lower(pg_catalog.btrim(coalesce(
    nullif(pg_catalog.btrim(coalesce(p_leader_email, '')), ''), auth_email)));
  if lead_email is null or lead_email = '' then raise exception 'Enter the team leader email'; end if;
  if lead_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid team leader email'; end if;
  lead_name := coalesce(nullif(pg_catalog.btrim(coalesce(p_participant_name, '')), ''), p.full_name);
  if pg_catalog.length(lead_name) > 120 then raise exception 'Name is too long (maximum 120 characters)'; end if;
  if e.team_max > 1 then
    if pg_catalog.length(pg_catalog.btrim(coalesce(p_team, ''))) < 2 then raise exception 'Enter your team name'; end if;
    if pg_catalog.length(pg_catalog.regexp_replace(coalesce(p_leader_phone, ''), '[^0-9]', '', 'g')) < 7 then
      raise exception 'Enter a valid team leader phone number';
    end if;
  elsif pg_catalog.length(pg_catalog.btrim(coalesce(p_participant_name, ''))) < 2 then
    raise exception 'Enter the participant name';
  end if;
  if pg_catalog.length(coalesce(p_entry_name, '')) > 300 then raise exception 'Entry file name is too long'; end if;
  all_names := array[lead_name] || mates;

  if exists(select 1 from public.volunteers v join auth.users u on u.id = v.user_id where v.status = 'approved' and pg_catalog.lower(u.email) = auth_email)
     or exists(select 1 from public.volunteer_applications v join auth.users u on u.id = v.user_id where v.status = 'approved' and pg_catalog.lower(u.email) = auth_email) then
    raise exception 'Approved volunteers cannot register for competition segments';
  end if;

  if e.category = 'subm' and coalesce(pg_catalog.btrim(coalesce(p_entry_path, '')), '') = '' then
    raise exception 'Upload your entry file to complete this registration';
  end if;
  if p_entry_path is not null and pg_catalog.btrim(p_entry_path) <> '' then
    if pg_catalog.left(pg_catalog.btrim(p_entry_path), pg_catalog.length(auth.uid()::text) + 1) <> (auth.uid()::text || '/') then
      raise exception 'Invalid entry file';
    end if;
    if e.category = 'subm' then
      if pg_catalog.left(pg_catalog.btrim(p_entry_path), pg_catalog.length(auth.uid()::text) + 1 + pg_catalog.length(p_event) + 1)
         <> (auth.uid()::text || '/' || p_event || '/') then
        raise exception 'Invalid entry file';
      end if;
      if not exists(select 1 from storage.objects o where o.bucket_id = 'entries' and o.name = pg_catalog.btrim(p_entry_path)) then
        raise exception 'Entry file not found — please upload it again';
      end if;
    end if;
  end if;

  if exists(select 1 from public.registrations where event_slug = p_event and user_id = auth.uid() and archived_at is not null) then
    raise exception 'Your registration for this segment is archived. Contact an organizer to restore it.';
  end if;
  delete from public.members m using public.registrations r where m.registration_id = r.id and r.event_slug = p_event and r.status = 'rejected' and r.archived_at is null;
  delete from public.registrations where event_slug = p_event and user_id = auth.uid() and status = 'rejected' and archived_at is null;

  amount := coalesce(e.fee, 0);
  if nullif(pg_catalog.btrim(coalesce(p_promo, '')), '') is not null then
    select * into pc from public.promo_codes where code = pg_catalog.upper(pg_catalog.btrim(p_promo)) and active and (expires_at is null or expires_at > pg_catalog.now()) and (max_uses is null or uses < max_uses) for update;
    if pc.code is not null then
      disc := case pc.discount_type when 'percent' then pg_catalog.round(amount * pc.discount_value / 100, 2) else least(amount, pc.discount_value) end;
      update public.promo_codes set uses = uses + 1 where code = pc.code;
    else
      select * into ca from public.ca_applications where ca_code = pg_catalog.upper(pg_catalog.btrim(p_promo)) and status = 'approved';
      if ca.ca_code is null then raise exception 'Promo or CA code is invalid or expired'; end if;
      if ca.user_id = auth.uid() then raise exception 'You cannot use your own CA code'; end if;
      disc := case ca.discount_type when 'percent' then pg_catalog.round(amount * ca.discount_value / 100, 2) else least(amount, ca.discount_value) end;
    end if;
  end if;
  if amount - disc > 0 and coalesce(pg_catalog.btrim(coalesce(p_txn, '')), '') = '' then raise exception 'Transaction ID is required'; end if;
  if amount - disc > 0 and pg_catalog.length(pg_catalog.btrim(coalesce(p_payer_phone, ''))) < 5 then raise exception 'Enter the sender phone number'; end if;
  if nullif(pg_catalog.btrim(coalesce(p_txn, '')), '') is not null then perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(pg_catalog.lower(pg_catalog.btrim(p_txn)))); end if;
  if exists(select 1 from public.registrations where pg_catalog.lower(pg_catalog.btrim(txn_id)) = pg_catalog.lower(pg_catalog.btrim(coalesce(p_txn, ''))) and nullif(pg_catalog.btrim(coalesce(p_txn, '')), '') is not null and status <> 'rejected' and archived_at is null) then raise exception 'Transaction ID already submitted'; end if;

  insert into public.registrations(event_slug, user_id, team_name, txn_id, payer_phone, promo_code, payment_amount_bdt, participant_name, leader_email, leader_phone, entry_path, entry_name, member_names)
  values (p_event, auth.uid(), nullif(pg_catalog.btrim(coalesce(p_team, '')), ''),
    case when amount - disc > 0 then nullif(pg_catalog.btrim(p_txn), '') end,
    nullif(pg_catalog.btrim(coalesce(p_payer_phone, '')), ''),
    nullif(pg_catalog.upper(pg_catalog.btrim(coalesce(p_promo, ''))), ''),
    amount - disc, lead_name, lead_email,
    nullif(pg_catalog.btrim(coalesce(p_leader_phone, '')), ''),
    nullif(pg_catalog.btrim(coalesce(p_entry_path, '')), ''),
    nullif(pg_catalog.btrim(coalesce(p_entry_name, '')), ''),
    all_names)
  returning id into rid;

  insert into public.members(registration_id, event_slug, email) values (rid, p_event, auth_email);
  return rid;
exception when unique_violation then raise exception 'Already registered';
end $function$;

CREATE OR REPLACE FUNCTION public.admin_booth_lookup_phone(t uuid, p_phone text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_norm pg_catalog.text := public.normalize_phone(p_phone);
  p_rec public.profiles;
  v_email pg_catalog.text;
  v_cp_active pg_catalog.bool := false;
  v_vol_approved pg_catalog.bool := false;
  v_existing_slugs pg_catalog.text[];
begin
  perform public.admin_check(t, array['booth_desk']);

  if pg_catalog.length(v_norm) < 7 then
    raise exception 'Enter a valid phone number (at least 7 digits)';
  end if;

  select * into p_rec
  from public.profiles p
  where p.deleted_at is null
    and public.normalize_phone(p.phone) = v_norm
  order by (p.claimed_at is not null) desc, (p.source = 'online') desc, p.id asc
  limit 1;

  if p_rec.id is null then
    return pg_catalog.jsonb_build_object('found', false);
  end if;

  select pg_catalog.lower(u.email) into v_email
  from auth.users u
  where u.id = p_rec.id;

  v_vol_approved := exists(
    select 1 from public.volunteer_applications va where va.user_id = p_rec.id and va.status = 'approved'
  ) or exists(
    select 1 from public.volunteers v where v.user_id = p_rec.id and v.status = 'approved'
  );

  v_cp_active := exists(
    select 1 from public.cyber_pass_orders o
    where o.user_id = p_rec.id and o.status = 'approved' and o.archived_at is null
  );

  select coalesce(pg_catalog.array_agg(r.event_slug), '{}')
    into v_existing_slugs
  from public.registrations r
  where r.user_id = p_rec.id
    and r.status <> 'rejected'
    and r.archived_at is null;

  return pg_catalog.jsonb_build_object(
    'found', true,
    'profile', pg_catalog.jsonb_build_object(
      'id', p_rec.id,
      'exam_code', p_rec.exam_code,
      'full_name', p_rec.full_name,
      'phone', p_rec.phone,
      'school', p_rec.school,
      'class', p_rec.class,
      'email', coalesce(v_email, p_rec.booth_email, ''),
      'source', coalesce(p_rec.source, 'online'),
      'claimed', (v_email is not null or p_rec.claimed_at is not null),
      'archived', (p_rec.archived_at is not null),
      'banned', (p_rec.banned_at is not null),
      'approved_volunteer', v_vol_approved,
      'cyber_pass_active', v_cp_active,
      'gate_pass_code', p_rec.gate_pass_code,
      'registered_slugs', coalesce(v_existing_slugs, '{}')
    )
  );
end $function$;

CREATE OR REPLACE FUNCTION public.admin_booth_register(t uuid, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_aid pg_catalog.text;
  v_now pg_catalog.timestamptz := pg_catalog.now();
  v_today pg_catalog.date := (v_now at time zone 'Asia/Dhaka')::pg_catalog.date;
  v_name pg_catalog.text := pg_catalog.btrim(coalesce(p_payload->>'full_name', ''));
  v_school pg_catalog.text := pg_catalog.btrim(coalesce(p_payload->>'school', ''));
  v_class_raw pg_catalog.text := pg_catalog.btrim(coalesce(p_payload->>'class', ''));
  v_class pg_catalog.int4;
  v_phone pg_catalog.text := pg_catalog.btrim(coalesce(p_payload->>'phone', ''));
  v_norm_phone pg_catalog.text := public.normalize_phone(v_phone);
  v_email pg_catalog.text := nullif(pg_catalog.lower(pg_catalog.btrim(coalesce(p_payload->>'email', ''))), '');
  v_include_cp pg_catalog.bool := coalesce((p_payload->>'include_cyber_pass')::pg_catalog.bool, false);
  v_promo_in pg_catalog.text := nullif(pg_catalog.upper(pg_catalog.btrim(coalesce(p_payload->>'promo_code', ''))), '');
  v_cash_in pg_catalog.numeric(10,2);
  v_events_in pg_catalog.jsonb := coalesce(p_payload->'events', '[]'::pg_catalog.jsonb);

  p_rec public.profiles;
  v_auth_email pg_catalog.text;
  v_claim_plain pg_catalog.text;
  v_claim_hash pg_catalog.text;
  v_is_unclaimed pg_catalog.bool := false;

  v_cp_settings public.cyber_pass_settings;
  v_cp_price pg_catalog.int4 := 0;
  v_has_cp pg_catalog.bool := false;
  v_quiz_slugs pg_catalog.text[] := array['it-olympiad','quiz-marvel-dc','quiz-anime','quiz-gaming'];

  pc public.promo_codes;
  ca public.ca_applications;
  v_promo_kind pg_catalog.text := '';
  v_promo_type pg_catalog.text := '';
  v_promo_val pg_catalog.numeric(10,2) := 0;

  v_item pg_catalog.jsonb;
  v_slug pg_catalog.text;
  v_seen_slugs pg_catalog.text[] := '{}';
  v_ev public.events;
  v_team pg_catalog.text;
  v_mates pg_catalog.text[];
  v_all_names pg_catalog.text[];

  v_events_gross pg_catalog.numeric(10,2) := 0;
  v_events_disc pg_catalog.numeric(10,2) := 0;
  v_flat_rem pg_catalog.numeric(10,2) := 0;
  v_subtotal pg_catalog.numeric(10,2) := 0;
  v_net_total pg_catalog.numeric(10,2) := 0;
  v_change pg_catalog.numeric(10,2) := 0;

  v_receipt_no pg_catalog.text;
  v_line_gross pg_catalog.numeric(10,2);
  v_line_disc pg_catalog.numeric(10,2);
  v_line_net pg_catalog.numeric(10,2);
  v_rid pg_catalog.uuid;
  v_reg_count pg_catalog.int4 := 0;
  v_items_out pg_catalog.jsonb := '[]'::pg_catalog.jsonb;
  v_qslug pg_catalog.text;
  v_qev public.events;
  v_lead_email pg_catalog.text;
  v_pass_segs pg_catalog.jsonb;
begin
  perform public.admin_check(t, array['booth_desk']);
  v_aid := pg_catalog.current_setting('app.admin_id', true);

  if p_payload is null or pg_catalog.jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Invalid registration payload';
  end if;

  -- 1. Validate participant details (minimum matching online signup, classes 5-12 strictly)
  if pg_catalog.length(v_name) < 2 or pg_catalog.length(v_name) > 100 then
    raise exception 'Enter participant full name (2-100 characters)';
  end if;
  if pg_catalog.length(v_school) < 2 or pg_catalog.length(v_school) > 150 then
    raise exception 'Enter school or college name (2-150 characters)';
  end if;
  if v_class_raw !~ '^\d+$' then
    raise exception 'Select a valid class (5 to 12)';
  end if;
  v_class := v_class_raw::pg_catalog.int4;
  if v_class < 5 or v_class > 12 then
    raise exception 'Only classes 5 to 12 can register at the booth';
  end if;
  if pg_catalog.length(v_norm_phone) < 7 or pg_catalog.length(v_phone) > 20 then
    raise exception 'Enter a valid mobile number';
  end if;
  if v_email is not null and (v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or pg_catalog.length(v_email) > 200) then
    raise exception 'Enter a valid email address or leave it blank';
  end if;

  if pg_catalog.jsonb_typeof(v_events_in) <> 'array' then
    raise exception 'Invalid events selection';
  end if;
  if pg_catalog.jsonb_array_length(v_events_in) = 0 and not v_include_cp then
    raise exception 'Select at least one segment or Cyber Pass';
  end if;

  -- 2. Find existing person by phone or create booth profile
  select * into p_rec
  from public.profiles p
  where p.deleted_at is null
    and public.normalize_phone(p.phone) = v_norm_phone
  order by (p.claimed_at is not null) desc, (p.source = 'online') desc, p.id asc
  limit 1
  for update;

  if p_rec.id is not null then
    if p_rec.archived_at is not null then
      raise exception 'This participant record is archived. A Super Admin must restore it first.';
    end if;
    if p_rec.banned_at is not null then
      raise exception 'This participant account is suspended.';
    end if;
    if v_email is not null and exists(
      select 1 from auth.users u where pg_catalog.lower(u.email) = v_email and u.id <> p_rec.id
    ) then
      raise exception 'This email already belongs to a different online account';
    end if;

    select pg_catalog.lower(u.email) into v_auth_email from auth.users u where u.id = p_rec.id;
    v_is_unclaimed := (v_auth_email is null and p_rec.source = 'booth' and p_rec.claimed_at is null);

    update public.profiles
    set full_name = case when v_is_unclaimed then v_name else p_rec.full_name end,
        school = case when v_is_unclaimed then v_school else p_rec.school end,
        class = case when v_is_unclaimed then v_class else p_rec.class end,
        booth_email = coalesce(nullif(p_rec.booth_email, ''), v_email)
    where id = p_rec.id
    returning * into p_rec;
  else
    if v_email is not null and exists(
      select 1 from auth.users u where pg_catalog.lower(u.email) = v_email
    ) then
      raise exception 'An online account already uses this email. Look them up by their registered phone number.';
    end if;

    insert into public.profiles(
      full_name, address, phone, school, class
    ) values (
      v_name, '', v_phone, v_school, v_class
    )
    returning * into p_rec;

    v_is_unclaimed := true;
  end if;

  -- Check volunteer restriction (approved volunteers blocked; pending/shortlisted allowed)
  if exists(select 1 from public.volunteer_applications va where va.user_id = p_rec.id and va.status = 'approved')
     or exists(select 1 from public.volunteers v where v.user_id = p_rec.id and v.status = 'approved') then
    raise exception 'Approved volunteers cannot register for competition segments or Cyber Pass';
  end if;

  if v_is_unclaimed then
    v_claim_plain := public.new_booth_claim_code();
    v_claim_hash := pg_catalog.encode(extensions.digest(v_claim_plain || ':ntc-booth-claim', 'sha256'), 'hex');
    insert into public.booth_claim_codes(profile_id, claim_code_hash)
    values (p_rec.id, v_claim_hash)
    on conflict (profile_id) do update
      set claim_code_hash = excluded.claim_code_hash,
          created_at = v_now;
  end if;

  v_lead_email := coalesce(v_auth_email, nullif(p_rec.booth_email, ''), v_email);

  -- 3. Cyber Pass validation
  v_has_cp := exists(
    select 1 from public.cyber_pass_orders o
    where o.user_id = p_rec.id and o.status = 'approved' and o.archived_at is null
  );

  if v_include_cp then
    if v_has_cp then
      raise exception 'This participant already has an active Cyber Pass';
    end if;
    select * into v_cp_settings from public.cyber_pass_settings where id = 1;
    if not coalesce(v_cp_settings.active, false) then
      raise exception 'Cyber Pass purchases are currently paused';
    end if;
    v_cp_price := v_cp_settings.price;
  end if;

  -- 4. Validate every selected segment & compute gross paid event total
  for v_item in select * from pg_catalog.jsonb_array_elements(v_events_in) loop
    v_slug := pg_catalog.btrim(coalesce(v_item->>'event_slug', ''));
    if v_slug = '' then
      raise exception 'Invalid event selected';
    end if;
    if v_slug = any(v_seen_slugs) then
      raise exception 'Duplicate segment in booth cart: %', v_slug;
    end if;
    v_seen_slugs := v_seen_slugs || v_slug;

    select * into v_ev from public.events where slug = v_slug;
    if v_ev.slug is null or coalesce(v_ev.is_hidden, false) then
      raise exception 'Segment "%" is hidden or unavailable', v_slug;
    end if;
    if not coalesce(v_ev.is_open, false) then
      raise exception 'Segment "%" is closed', v_ev.name;
    end if;

    if (v_ev.min_class is not null and v_class < v_ev.min_class)
       or (v_ev.max_class is not null and v_class > v_ev.max_class) then
      raise exception '"%" is not open for Class %', v_ev.name, v_class;
    end if;

    if v_slug = any(v_quiz_slugs) and not v_has_cp and not v_include_cp then
      raise exception '"%" requires Cyber Pass — tick Cyber Pass in the booth cart', v_ev.name;
    end if;

    if exists(
      select 1 from public.registrations r
      where r.event_slug = v_slug and r.user_id = p_rec.id and r.archived_at is not null
    ) then
      raise exception 'Participant has an archived registration for "%"', v_ev.name;
    end if;

    if exists(
      select 1 from public.registrations r
      where r.event_slug = v_slug and r.user_id = p_rec.id and r.status <> 'rejected' and r.archived_at is null
    ) then
      raise exception 'Participant is already registered for "%"', v_ev.name;
    end if;

    v_team := nullif(pg_catalog.btrim(coalesce(v_item->>'team_name', '')), '');
    select coalesce(pg_catalog.array_agg(pg_catalog.btrim(x)), '{}')
      into v_mates
    from pg_catalog.jsonb_array_elements_text(coalesce(v_item->'member_names', '[]'::pg_catalog.jsonb)) x
    where pg_catalog.btrim(x) <> '';

    if exists(select 1 from pg_catalog.unnest(v_mates) m where pg_catalog.length(m) < 2 or pg_catalog.length(m) > 120) then
      raise exception 'Enter every teammate name (2-120 characters) for "%"', v_ev.name;
    end if;
    if v_ev.team_max > 1 then
      if v_team is null or pg_catalog.length(v_team) < 2 or pg_catalog.length(v_team) > 80 then
        raise exception 'Enter team name (2-80 characters) for "%"', v_ev.name;
      end if;
    end if;
    if 1 + pg_catalog.cardinality(v_mates) < v_ev.team_min
       or 1 + pg_catalog.cardinality(v_mates) > v_ev.team_max then
      raise exception 'Wrong team size for "%" (% to % members including participant)', v_ev.name, v_ev.team_min, v_ev.team_max;
    end if;

    v_events_gross := v_events_gross + coalesce(v_ev.fee, 0);
  end loop;

  -- 5. Promo / CA discount (percent applies to each eligible paid event; flat applies once across cart total;
  --    Cyber Pass mirrors online request_cyber_pass() which accepts no promo/CA discount)
  if v_promo_in is not null and v_events_gross > 0 then
    select * into pc
    from public.promo_codes
    where code = v_promo_in
      and active = true
      and (expires_at is null or expires_at > v_now)
      and (max_uses is null or uses < max_uses)
    for update;

    if pc.code is not null then
      v_promo_kind := 'promo';
      v_promo_type := pc.discount_type;
      v_promo_val := pc.discount_value;
    else
      select * into ca
      from public.ca_applications
      where ca_code = v_promo_in
        and status = 'approved';

      if ca.ca_code is null or ca.discount_value <= 0 then
        raise exception 'Promo or CA code is invalid or expired';
      end if;
      if ca.user_id = p_rec.id then
        raise exception 'Participant cannot use their own CA code';
      end if;
      v_promo_kind := 'ca';
      v_promo_type := ca.discount_type;
      v_promo_val := ca.discount_value;
    end if;
  elsif v_promo_in is not null and v_events_gross = 0 then
    -- Validate code exists so invalid typo fails clearly even if cart only has free items/Cyber Pass
    if not exists(
      select 1 from public.promo_codes
      where code = v_promo_in and active = true
        and (expires_at is null or expires_at > v_now)
        and (max_uses is null or uses < max_uses)
    ) and not exists(
      select 1 from public.ca_applications
      where ca_code = v_promo_in and status = 'approved' and discount_value > 0
    ) then
      raise exception 'Promo or CA code is invalid or expired';
    end if;
  end if;

  if v_promo_kind <> '' and v_promo_type = 'flat_bdt' then
    v_events_disc := least(v_events_gross, v_promo_val);
    v_flat_rem := v_events_disc;
  elsif v_promo_kind <> '' and v_promo_type = 'percent' then
    -- Sum per-event rounded percent discounts cleanly
    select coalesce(pg_catalog.sum(
      least(coalesce(e.fee, 0)::numeric, pg_catalog.round(coalesce(e.fee, 0)::numeric * v_promo_val / 100, 2))
    ), 0)
    into v_events_disc
    from pg_catalog.unnest(v_seen_slugs) s
    join public.events e on e.slug = s
    where coalesce(e.fee, 0) > 0;
  end if;

  v_subtotal := v_events_gross + v_cp_price;
  v_net_total := greatest(0, v_events_gross - v_events_disc) + v_cp_price;

  begin
    v_cash_in := pg_catalog.round((p_payload->>'cash_received')::pg_catalog.numeric, 2);
  exception when others then
    v_cash_in := null;
  end;
  if v_cash_in is null or v_cash_in < v_net_total then
    raise exception 'Cash received must be at least ৳%', v_net_total;
  end if;
  v_change := greatest(0, v_cash_in - v_net_total);

  -- Increment promo uses ONCE per booth order atomically
  if v_promo_kind = 'promo' then
    update public.promo_codes set uses = uses + 1 where code = pc.code;
  end if;

  -- 6. Generate unique receipt number & insert all approved booth records
  v_receipt_no := public.next_booth_receipt_no();

  if v_include_cp then
    insert into public.cyber_pass_orders(
      user_id, txn_id, amount, status, admin_note, reviewed_by, reviewed_at,
      archived_at, archived_by, archive_reason,
      source, receipt_no, collected_by_admin, collected_at, payment_method
    ) values (
      p_rec.id, null, v_cp_price, 'approved', 'Booth cash receipt ' || v_receipt_no, v_aid, v_now,
      null, null, '',
      'booth', v_receipt_no, v_aid, v_now, 'cash'
    )
    on conflict (user_id) do update
      set txn_id = null,
          amount = excluded.amount,
          status = 'approved',
          admin_note = excluded.admin_note,
          reviewed_by = v_aid,
          reviewed_at = v_now,
          archived_at = null,
          archived_by = null,
          archive_reason = '',
          source = 'booth',
          receipt_no = v_receipt_no,
          collected_by_admin = v_aid,
          collected_at = v_now,
          payment_method = 'cash',
          updated_at = v_now;

    v_items_out := v_items_out || pg_catalog.jsonb_build_object(
      'kind', 'cyber_pass',
      'event_slug', 'cyber-pass',
      'name', 'Cyber Pass (unlocks 4 quizzes)',
      'gross_bdt', v_cp_price,
      'discount_bdt', 0,
      'net_bdt', v_cp_price
    );

    -- Register the 4 quizzes at fee 0 if not already actively registered
    foreach v_qslug in array v_quiz_slugs loop
      select * into v_qev from public.events where slug = v_qslug;
      if v_qev.slug is not null
         and not coalesce(v_qev.is_hidden, false)
         and not (v_qslug = any(v_seen_slugs))
         and not exists(
           select 1 from public.registrations r
           where r.event_slug = v_qslug and r.user_id = p_rec.id and r.status <> 'rejected' and r.archived_at is null
         )
         and not exists(
           select 1 from public.registrations r
           where r.event_slug = v_qslug and r.user_id = p_rec.id and r.archived_at is not null
         ) then
        delete from public.members m using public.registrations r
        where m.registration_id = r.id and r.event_slug = v_qslug and r.user_id = p_rec.id and r.status = 'rejected' and r.archived_at is null;
        delete from public.registrations
        where event_slug = v_qslug and user_id = p_rec.id and status = 'rejected' and archived_at is null;

        insert into public.registrations(
          event_slug, user_id, team_name, txn_id, payer_phone, promo_code, payment_amount_bdt,
          status, participant_name, leader_email, leader_phone, member_names,
          source, receipt_no, collected_by_admin, collected_at, payment_method
        ) values (
          v_qslug, p_rec.id, null, null, null, null, 0,
          'approved', p_rec.full_name, v_lead_email, p_rec.phone, array[p_rec.full_name],
          'booth', v_receipt_no, v_aid, v_now, 'free'
        ) returning id into v_rid;

        if v_lead_email is not null then
          insert into public.members(registration_id, event_slug, email)
          values (v_rid, v_qslug, v_lead_email)
          on conflict (event_slug, email) do nothing;
        end if;

        v_reg_count := v_reg_count + 1;
        v_items_out := v_items_out || pg_catalog.jsonb_build_object(
          'kind', 'cyber_pass_quiz',
          'event_slug', v_qslug,
          'name', v_qev.name,
          'gross_bdt', 0,
          'discount_bdt', 0,
          'net_bdt', 0
        );
      end if;
    end loop;
  end if;

  for v_item in select * from pg_catalog.jsonb_array_elements(v_events_in) loop
    v_slug := pg_catalog.btrim(coalesce(v_item->>'event_slug', ''));
    select * into v_ev from public.events where slug = v_slug;
    v_team := nullif(pg_catalog.btrim(coalesce(v_item->>'team_name', '')), '');
    select coalesce(pg_catalog.array_agg(pg_catalog.btrim(x)), '{}')
      into v_mates
    from pg_catalog.jsonb_array_elements_text(coalesce(v_item->'member_names', '[]'::pg_catalog.jsonb)) x
    where pg_catalog.btrim(x) <> '';
    v_all_names := array[p_rec.full_name] || v_mates;

    delete from public.members m using public.registrations r
    where m.registration_id = r.id and r.event_slug = v_slug and r.user_id = p_rec.id and r.status = 'rejected' and r.archived_at is null;
    delete from public.registrations
    where event_slug = v_slug and user_id = p_rec.id and status = 'rejected' and archived_at is null;

    v_line_gross := case when v_slug = any(v_quiz_slugs) and (v_has_cp or v_include_cp) then 0 else coalesce(v_ev.fee, 0) end;
    v_line_disc := 0;
    if v_line_gross > 0 and v_promo_kind <> '' then
      if v_promo_type = 'percent' then
        v_line_disc := least(v_line_gross, pg_catalog.round(v_line_gross * v_promo_val / 100, 2));
      elsif v_promo_type = 'flat_bdt' and v_flat_rem > 0 then
        v_line_disc := least(v_line_gross, v_flat_rem);
        v_flat_rem := v_flat_rem - v_line_disc;
      end if;
    end if;
    v_line_net := greatest(0, v_line_gross - v_line_disc);

    insert into public.registrations(
      event_slug, user_id, team_name, txn_id, payer_phone, promo_code, payment_amount_bdt,
      status, participant_name, leader_email, leader_phone, member_names,
      source, receipt_no, collected_by_admin, collected_at, payment_method
    ) values (
      v_slug, p_rec.id, v_team, null, null,
      case when v_line_disc > 0 then v_promo_in end,
      v_line_net,
      'approved', p_rec.full_name, v_lead_email, p_rec.phone, v_all_names,
      'booth', v_receipt_no, v_aid, v_now,
      case when v_line_net > 0 then 'cash' else 'free' end
    ) returning id into v_rid;

    if v_lead_email is not null then
      insert into public.members(registration_id, event_slug, email)
      values (v_rid, v_slug, v_lead_email)
      on conflict (event_slug, email) do nothing;
    end if;

    v_reg_count := v_reg_count + 1;
    v_items_out := v_items_out || pg_catalog.jsonb_build_object(
      'kind', 'event',
      'event_slug', v_slug,
      'name', v_ev.name,
      'team_name', v_team,
      'member_names', v_all_names,
      'gross_bdt', v_line_gross,
      'discount_bdt', v_line_disc,
      'net_bdt', v_line_net
    );
  end loop;

  insert into public.booth_receipts(
    receipt_no, user_id, collected_by_admin, collected_at, collected_date,
    subtotal_bdt, discount_bdt, net_total_bdt, cash_received_bdt, change_bdt,
    promo_code, includes_cyber_pass, cyber_pass_amount_bdt, registrations_count
  ) values (
    v_receipt_no, p_rec.id, v_aid, v_now, v_today,
    v_subtotal, v_events_disc, v_net_total, v_cash_in, v_change,
    case when v_events_disc > 0 then v_promo_in end, v_include_cp, v_cp_price, v_reg_count
  );

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'event_slug', r.event_slug,
    'event_name', e.name,
    'status', r.status,
    'team_name', r.team_name
  ) order by e.name), '[]'::pg_catalog.jsonb)
  into v_pass_segs
  from public.registrations r
  join public.events e on e.slug = r.event_slug
  where r.user_id = p_rec.id
    and r.status <> 'rejected'
    and r.archived_at is null;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'receipt_no', v_receipt_no,
    'collected_by', v_aid,
    'collected_at', v_now,
    'subtotal_bdt', v_subtotal,
    'discount_bdt', v_events_disc,
    'net_total_bdt', v_net_total,
    'cash_received_bdt', v_cash_in,
    'change_bdt', v_change,
    'promo_code', case when v_events_disc > 0 then v_promo_in else null end,
    'includes_cyber_pass', v_include_cp,
    'items', v_items_out,
    'claim_code', v_claim_plain,
    'email_or_sms_sent', false,
    'pass', pg_catalog.jsonb_build_object(
      'profile_id', p_rec.id,
      'exam_code', p_rec.exam_code,
      'full_name', p_rec.full_name,
      'participant_name', p_rec.full_name,
      'school', p_rec.school,
      'class', p_rec.class,
      'phone', p_rec.phone,
      'email', v_lead_email,
      'gate_pass_code', p_rec.gate_pass_code,
      'gate_pass_issued_at', p_rec.gate_pass_issued_at,
      'segments', v_pass_segs
    )
  );
end $function$;

CREATE OR REPLACE FUNCTION public.admin_data(t uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  role_ pg_catalog.text;
begin
  role_ := public.admin_check(t, array[
    'super_admin',
    'finance_admin',
    'segment_judge',
    'checkin_desk',
    'volunteer_ca_lead',
    'cms_editor',
    'booth_desk'
  ]);

  if role_ = 'booth_desk' then
    return pg_catalog.jsonb_build_object(
      'role', role_,
      'people', '[]'::pg_catalog.jsonb,
      'events', '[]'::pg_catalog.jsonb,
      'volunteers', '[]'::pg_catalog.jsonb,
      'cas', '[]'::pg_catalog.jsonb,
      'site_config', '{}'::pg_catalog.jsonb,
      'promos', '[]'::pg_catalog.jsonb,
      'accounts', '[]'::pg_catalog.jsonb
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'role', role_,
    'people', case when role_ in ('super_admin', 'finance_admin', 'segment_judge', 'checkin_desk') then
      (select coalesce(pg_catalog.jsonb_agg(
        (pg_catalog.to_jsonb(p) - 'guardian_phone' - 'consent')
        || case when role_ in ('segment_judge', 'checkin_desk')
             then pg_catalog.jsonb_build_object('phone', null, 'booth_email', null)
             else '{}'::pg_catalog.jsonb end
        || pg_catalog.jsonb_build_object(
          'email', case when role_ in ('super_admin', 'finance_admin') then coalesce(u.email, p.booth_email) else null end,
          'volunteer', case when role_ in ('super_admin', 'finance_admin') then (select va.status from public.volunteer_applications va where va.user_id = p.id) else null end,
          'volunteer_department', case when role_ in ('super_admin', 'finance_admin') then (select va.assigned_department from public.volunteer_applications va where va.user_id = p.id) else null end,
          'volunteer_shift', case when role_ in ('super_admin', 'finance_admin') then (select va.assigned_shift from public.volunteer_applications va where va.user_id = p.id) else null end,
          'volunteer_kit_issued', case when role_ in ('super_admin', 'finance_admin') then (select va.kit_issued from public.volunteer_applications va where va.user_id = p.id) else null end,
          'ca_status', case when role_ in ('super_admin', 'finance_admin') then (select ca.status from public.ca_applications ca where ca.user_id = p.id) else null end,
          'ca_code', case when role_ in ('super_admin', 'finance_admin') then (select ca.ca_code from public.ca_applications ca where ca.user_id = p.id) else null end,
          'regs', (select coalesce(pg_catalog.jsonb_agg(
            (case
              when role_ = 'checkin_desk' then pg_catalog.to_jsonb(r) - 'guardian_consent_at_desk' - 'guardian_consent_by' - 'guardian_consent_at' - 'txn_id' - 'payer_phone' - 'promo_code' - 'admin_note' - 'payment_amount_bdt' - 'score' - 'tie_breaker_rank' - 'leader_email' - 'leader_phone' - 'member_names'
              when role_ = 'segment_judge' then pg_catalog.to_jsonb(r) - 'guardian_consent_at_desk' - 'guardian_consent_by' - 'guardian_consent_at' - 'txn_id' - 'payer_phone' - 'promo_code' - 'admin_note' - 'payment_amount_bdt' - 'leader_email' - 'leader_phone' - 'member_names'
              else (pg_catalog.to_jsonb(r) - 'guardian_consent_at_desk' - 'guardian_consent_by' - 'guardian_consent_at')
            end)
            || pg_catalog.jsonb_build_object(
              'event', e.name,
              'person', (select pg_catalog.jsonb_build_object('exam_code', pp.exam_code, 'full_name', pp.full_name) from public.profiles pp where pp.id = r.user_id),
              'team', (select case when role_ in ('segment_judge', 'checkin_desk') then '[]'::pg_catalog.jsonb else coalesce(pg_catalog.jsonb_agg(m.email), '[]'::pg_catalog.jsonb) end from public.members m where m.registration_id = r.id)
            ) order by e.name), '[]')
            from public.registrations r
            join public.events e on e.slug = r.event_slug
            join public.profiles owner on owner.id = r.user_id
            where r.archived_at is null
              and owner.deleted_at is null
              and owner.archived_at is null
              and (r.user_id = p.id
                or (u.email is not null and exists (select 1 from public.members m where m.registration_id = r.id and m.email = pg_catalog.lower(u.email)))))
        ) order by p.full_name), '[]')
       from public.profiles p left join auth.users u on u.id = p.id
       where p.deleted_at is null and p.archived_at is null)
      else '[]'::pg_catalog.jsonb end,
    'events', case
      when role_ = 'checkin_desk' then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('slug', slug, 'name', name) order by name), '[]') from public.events)
      when role_ in ('super_admin', 'finance_admin', 'segment_judge', 'cms_editor', 'volunteer_ca_lead') then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(e) order by e.category, e.name), '[]') from public.events e)
      else '[]'::pg_catalog.jsonb end,
    'volunteers', case when role_ in ('super_admin', 'volunteer_ca_lead') then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(a) || pg_catalog.jsonb_build_object('full_name', p.full_name, 'email', coalesce(u.email, p.booth_email), 'exam_code', p.exam_code) order by a.status, p.full_name), '[]') from public.volunteer_applications a join public.profiles p on p.id = a.user_id left join auth.users u on u.id = a.user_id where p.deleted_at is null and p.archived_at is null) else '[]'::pg_catalog.jsonb end,
    'cas', case when role_ in ('super_admin', 'volunteer_ca_lead') then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(a) || pg_catalog.jsonb_build_object('full_name', p.full_name, 'email', coalesce(u.email, p.booth_email), 'exam_code', p.exam_code, 'referrals_total', (select pg_catalog.count(*) from public.profiles rp where rp.referred_by_ca = a.ca_code and rp.deleted_at is null and rp.archived_at is null), 'referrals_confirmed', (select pg_catalog.count(distinct rp.id) from public.profiles rp join public.registrations rr on rr.user_id = rp.id and rr.status = 'approved' and rr.archived_at is null where rp.referred_by_ca = a.ca_code and rp.deleted_at is null and rp.archived_at is null)) order by a.status, p.full_name), '[]') from public.ca_applications a join public.profiles p on p.id = a.user_id left join auth.users u on u.id = a.user_id where p.deleted_at is null and p.archived_at is null) else '[]'::pg_catalog.jsonb end,
    'site_config', case when role_ = 'super_admin' then (select pg_catalog.to_jsonb(c) from public.site_config c where id = true) else '{}'::pg_catalog.jsonb end,
    'promos', case when role_ in ('super_admin', 'finance_admin') then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.created_at desc), '[]') from public.promo_codes x) else '[]'::pg_catalog.jsonb end,
    'accounts', case when role_ = 'super_admin' then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('username', username, 'role', role, 'active', active, 'created_at', created_at) order by username), '[]') from public.admin_accounts) else '[]'::pg_catalog.jsonb end
  );
end $function$;

CREATE OR REPLACE FUNCTION public.admin_import_participants(t uuid, p_rows jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare row_ pg_catalog.jsonb; uid pg_catalog.uuid; wid pg_catalog.uuid; code pg_catalog.text; imported pg_catalog.int4:=0; errors pg_catalog.jsonb:='[]'; ev pg_catalog.text; begin
 perform public.admin_check(t,array['super_admin']);
 if pg_catalog.jsonb_typeof(p_rows)<>'array' or pg_catalog.jsonb_array_length(p_rows)>500 then raise exception 'Upload at most 500 validated rows'; end if;
 for row_ in select value from pg_catalog.jsonb_array_elements(p_rows) loop
  if pg_catalog.length(trim(row_->>'full_name')) not between 2 and 100 or nullif(row_->>'class','') is not null and (row_->>'class')::pg_catalog.int4 not between 5 and 13 then raise exception 'Each participant needs a valid name and class (5 to 13)'; end if;
  if coalesce(row_->>'status','pending') not in('pending','approved','rejected') then raise exception 'Registration status must be pending, approved or rejected'; end if;
  ev:=nullif(row_->>'event_slug',''); if ev is not null and not exists(select 1 from public.events where slug=ev) then raise exception 'Unknown segment in participant import'; end if;
  uid:=null; if nullif(trim(row_->>'email'),'') is not null then select id into uid from auth.users where pg_catalog.lower(email)=pg_catalog.lower(trim(row_->>'email')) limit 1; end if;
  if uid is not null then
   insert into public.profiles(id,full_name,phone,school,class,student_id,institution_normalized) values(uid,trim(row_->>'full_name'),pg_catalog.left(coalesce(row_->>'phone',''),20),pg_catalog.left(coalesce(row_->>'school',''),150),coalesce(nullif(row_->>'class','')::pg_catalog.int4,13),pg_catalog.left(coalesce(row_->>'student_id',''),100),pg_catalog.regexp_replace(pg_catalog.lower(trim(coalesce(row_->>'school',''))),'\s+',' ','g')) on conflict(id) do update set full_name=excluded.full_name,phone=excluded.phone,school=excluded.school,class=excluded.class,student_id=excluded.student_id,institution_normalized=excluded.institution_normalized;
   if ev is not null then insert into public.registrations(event_slug,user_id,team_name,status) values(ev,uid,pg_catalog.left(coalesce(row_->>'team_name',''),80),coalesce(row_->>'status','pending')) on conflict(event_slug,user_id) do nothing; end if;
  else
   wid:=pg_catalog.gen_random_uuid(); code:=public.new_exam_code();
   insert into public.walk_in_participants(id,exam_code,full_name,email,phone,school,class,student_id,institution_normalized) values(wid,code,trim(row_->>'full_name'),pg_catalog.lower(coalesce(row_->>'email','')),pg_catalog.left(coalesce(row_->>'phone',''),30),pg_catalog.left(coalesce(row_->>'school',''),150),nullif(row_->>'class','')::pg_catalog.int4,pg_catalog.left(coalesce(row_->>'student_id',''),100),pg_catalog.regexp_replace(pg_catalog.lower(trim(coalesce(row_->>'school',''))),'\s+',' ','g'));
   if ev is not null then insert into public.walk_in_registrations(walkin_id,event_slug,team_name,status) values(wid,ev,pg_catalog.left(coalesce(row_->>'team_name',''),80),coalesce(row_->>'status','pending')); end if;
  end if; imported:=imported+1;
 end loop;
 return pg_catalog.jsonb_build_object('imported',imported,'errors',errors);
end $function$;

CREATE OR REPLACE FUNCTION public.admin_person_view(t uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  role_ pg_catalog.text;
  p_rec public.profiles;
  v_email pg_catalog.text;
  v_today pg_catalog.date := (pg_catalog.now() at time zone 'Asia/Dhaka')::pg_catalog.date;
  v_see_contact pg_catalog.bool := false;
  v_see_profile_details pg_catalog.bool := false;
  v_see_finance pg_catalog.bool := false;
  v_see_scores pg_catalog.bool := false;
  v_see_pass pg_catalog.bool := false;
  v_see_vol pg_catalog.bool := false;
  v_see_ca pg_catalog.bool := false;
  v_see_archived pg_catalog.bool := false;
  v_see_notes pg_catalog.bool := false;
  v_regs pg_catalog.jsonb;
  v_gp_scans pg_catalog.jsonb;
  v_vol_scans pg_catalog.jsonb;
  v_vol pg_catalog.jsonb;
  v_ca pg_catalog.jsonb;
  v_cp pg_catalog.jsonb;
  v_certs pg_catalog.jsonb;
  v_refunds pg_catalog.jsonb;
  v_notifs pg_catalog.jsonb;
begin
  role_ := public.admin_check(t, array['finance_admin', 'checkin_desk', 'segment_judge', 'volunteer_ca_lead']);

  select * into p_rec
  from public.profiles p
  where p.id = p_user_id;

  if not found then
    raise exception 'Participant not found';
  end if;

  if role_ <> 'super_admin' and (p_rec.deleted_at is not null or p_rec.archived_at is not null) then
    raise exception 'Participant record is archived or deleted';
  end if;

  select pg_catalog.lower(u.email::pg_catalog.text) into v_email
  from auth.users u
  where u.id = p_rec.id;
  v_email := coalesce(v_email, nullif(p_rec.booth_email, ''));

  v_see_contact  := role_ in ('super_admin', 'finance_admin', 'volunteer_ca_lead');
  v_see_profile_details := role_ = 'super_admin';
  v_see_finance  := role_ in ('super_admin', 'finance_admin');
  v_see_scores   := role_ in ('super_admin', 'segment_judge');
  v_see_pass     := role_ in ('super_admin', 'checkin_desk');
  v_see_vol      := role_ in ('super_admin', 'volunteer_ca_lead', 'checkin_desk');
  v_see_ca       := role_ in ('super_admin', 'volunteer_ca_lead');
  v_see_archived := role_ = 'super_admin';
  v_see_notes    := role_ = 'super_admin';

  select coalesce(pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'id', r.id,
      'event_slug', r.event_slug,
      'event_name', e.name,
      'category', e.category,
      'room_number', e.room_number,
      'team_name', r.team_name,
      'is_leader', (r.user_id = p_rec.id),
      'status', r.status,
      'attended', r.attended,
      'source', coalesce(r.source, 'online'),
      'payment_method', coalesce(r.payment_method, 'online'),
      'created_at', r.created_at,
      'archived_at', case when v_see_archived then r.archived_at else null end,
      'archive_reason', case when v_see_archived then r.archive_reason else null end,
      'participant_name', r.participant_name,
      'member_names', r.member_names,
      'entry_name', r.entry_name,
      'entry_path', r.entry_path,
      'txn_id', case when v_see_finance then r.txn_id else null end,
      'receipt_no', case when v_see_finance then r.receipt_no else null end,
      'collected_by_admin', case when v_see_finance then r.collected_by_admin else null end,
      'payer_phone', case when v_see_finance then r.payer_phone else null end,
      'promo_code', case when v_see_finance then r.promo_code else null end,
      'payment_amount_bdt', case when v_see_finance then r.payment_amount_bdt else null end,
      'admin_note', case when v_see_finance or role_ = 'super_admin' then r.admin_note else null end,
      'leader_email', case when v_see_contact then r.leader_email else null end,
      'leader_phone', case when v_see_contact then r.leader_phone else null end,
      'score', case when v_see_scores then r.score else null end,
      'tie_breaker_rank', case when v_see_scores then r.tie_breaker_rank else null end
    )
    order by (r.archived_at is not null) asc, r.created_at desc
  ), '[]'::pg_catalog.jsonb)
  into v_regs
  from public.registrations r
  join public.events e on e.slug = r.event_slug
  where (v_see_archived or r.archived_at is null)
    and (
      r.user_id = p_rec.id
      or (v_email is not null and exists(
        select 1 from public.members m
        where m.registration_id = r.id and pg_catalog.lower(m.email) = v_email
      ))
    );

  if v_see_pass then
    select coalesce(pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'scan_date', s.scan_date,
        'scanned_at', s.scanned_at,
        'scanned_by', s.scanned_by,
        'note', s.note
      )
      order by s.scan_date desc, s.scanned_at desc
    ), '[]'::pg_catalog.jsonb)
    into v_gp_scans
    from public.gate_pass_scans s
    where s.pass_kind = 'participant'
      and s.user_id = p_rec.id;
  else
    v_gp_scans := '[]'::pg_catalog.jsonb;
  end if;

  if v_see_vol then
    select coalesce(pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'scan_date', s.scan_date,
        'scanned_at', s.scanned_at,
        'scanned_by', s.scanned_by
      )
      order by s.scan_date desc, s.scanned_at desc
    ), '[]'::pg_catalog.jsonb)
    into v_vol_scans
    from public.gate_pass_scans s
    where s.pass_kind = 'volunteer'
      and s.user_id = p_rec.id;

    select pg_catalog.jsonb_build_object(
      'status', a.status,
      'pass_id', case when v_see_pass or role_ = 'volunteer_ca_lead' then a.pass_id else null end,
      'school_id', a.school_id,
      'is_scpsc_student', a.is_scpsc_student,
      'tshirt_size', a.tshirt_size,
      'contact_number', case when v_see_contact then coalesce(nullif(a.contact_number, ''), a.phone) else null end,
      'assigned_department', a.assigned_department,
      'assigned_shift', a.assigned_shift,
      'kit_issued', a.kit_issued,
      'admin_note', case when role_ in ('super_admin', 'volunteer_ca_lead') then a.admin_note else null end,
      'total_scans', pg_catalog.jsonb_array_length(v_vol_scans),
      'max_scans', 3,
      'scanned_today', exists(select 1 from public.gate_pass_scans s where s.pass_kind = 'volunteer' and s.user_id = p_rec.id and s.scan_date = v_today),
      'scans', v_vol_scans
    )
    into v_vol
    from public.volunteer_applications a
    where a.user_id = p_rec.id;
  end if;

  if v_see_ca then
    select pg_catalog.jsonb_build_object(
      'status', c.status,
      'ca_code', c.ca_code,
      'institution', c.institution,
      'class_grade', c.class_grade,
      'discount_type', c.discount_type,
      'discount_value', c.discount_value,
      'referrals_total', (
        select pg_catalog.count(*)::pg_catalog.int4
        from public.profiles rp
        where rp.referred_by_ca = c.ca_code and rp.deleted_at is null and rp.archived_at is null
      ),
      'referrals_confirmed', (
        select pg_catalog.count(distinct rp.id)::pg_catalog.int4
        from public.profiles rp
        join public.registrations rr on rr.user_id = rp.id and rr.status = 'approved' and rr.archived_at is null
        where rp.referred_by_ca = c.ca_code and rp.deleted_at is null and rp.archived_at is null
      )
    )
    into v_ca
    from public.ca_applications c
    where c.user_id = p_rec.id;
  end if;

  if v_see_finance then
    select pg_catalog.jsonb_build_object(
      'id', o.id,
      'status', case when o.archived_at is not null then 'archived' else o.status end,
      'source', coalesce(o.source, 'online'),
      'payment_method', coalesce(o.payment_method, 'online'),
      'receipt_no', o.receipt_no,
      'txn_id', o.txn_id,
      'amount', o.amount,
      'created_at', o.created_at,
      'reviewed_by', o.reviewed_by,
      'reviewed_at', o.reviewed_at,
      'archived_at', o.archived_at,
      'archive_reason', o.archive_reason
    )
    into v_cp
    from public.cyber_pass_orders o
    where o.user_id = p_rec.id;

    select coalesce(pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', rq.id,
        'item_label', rq.item_label,
        'amount_bdt', rq.amount_bdt,
        'payment_method', rq.payment_method,
        'receipt_or_txn', rq.receipt_or_txn,
        'reason', rq.reason,
        'status', rq.status,
        'resolved_by', rq.resolved_by,
        'resolved_at', rq.resolved_at,
        'note', rq.note,
        'created_at', rq.created_at
      )
      order by rq.created_at desc
    ), '[]'::pg_catalog.jsonb)
    into v_refunds
    from public.refund_queue rq
    where rq.user_id = p_rec.id;
  else
    v_refunds := '[]'::pg_catalog.jsonb;
  end if;

  select coalesce(pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'id', ct.id,
      'code', ct.code,
      'recipient_type', ct.recipient_type,
      'event_slug', ct.event_slug,
      'revoked', ct.revoked,
      'issued_at', ct.issued_at
    )
    order by ct.issued_at desc
  ), '[]'::pg_catalog.jsonb)
  into v_certs
  from public.certificates ct
  where ct.recipient_id = p_rec.id;

  if v_see_notes then
    select coalesce(pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', n.id,
        'title', n.title,
        'body', n.body,
        'link', n.link,
        'created_at', n.created_at,
        'read_at', n.read_at
      )
      order by n.created_at desc
    ), '[]'::pg_catalog.jsonb)
    into v_notifs
    from (
      select * from public.user_notifications n
      where n.user_id = p_rec.id
      order by n.created_at desc
      limit 25
    ) n;
  else
    v_notifs := '[]'::pg_catalog.jsonb;
  end if;

  return pg_catalog.jsonb_build_object(
    'viewer_role', role_,
    'profile', pg_catalog.jsonb_build_object(
      'id', p_rec.id,
      'exam_code', p_rec.exam_code,
      'full_name', p_rec.full_name,
      'school', p_rec.school,
      'class', p_rec.class,
      'source', coalesce(p_rec.source, 'online'),
      'created_by_admin', p_rec.created_by_admin,
      'claimed_at', p_rec.claimed_at,
      'avatar_url', coalesce(p_rec.avatar_url, ''),
      'email', case when v_see_contact then v_email else null end,
      'phone', case when v_see_contact then p_rec.phone else null end,
      'address', case when v_see_profile_details then p_rec.address else null end,
      'facebook_url', case when v_see_profile_details then p_rec.facebook_url else null end,
      'instagram_url', case when v_see_profile_details then p_rec.instagram_url else null end,
      'referred_by_ca', case when v_see_ca or v_see_finance then p_rec.referred_by_ca else null end,
      'archived_at', p_rec.archived_at,
      'archive_reason', case when v_see_archived then p_rec.archive_reason else null end,
      'banned_at', p_rec.banned_at,
      'ban_reason', case when role_ = 'super_admin' then p_rec.ban_reason else null end
    ),
    'gate_pass', case when v_see_pass then pg_catalog.jsonb_build_object(
      'gate_pass_code', p_rec.gate_pass_code,
      'gate_pass_issued_at', p_rec.gate_pass_issued_at,
      'today_dhaka', v_today,
      'scanned_today', exists(select 1 from public.gate_pass_scans s where s.pass_kind = 'participant' and s.user_id = p_rec.id and s.scan_date = v_today),
      'total_scans', pg_catalog.jsonb_array_length(v_gp_scans),
      'scans', v_gp_scans
    ) else null end,
    'registrations', v_regs,
    'cyber_pass', v_cp,
    'volunteer_application', v_vol,
    'ca_application', v_ca,
    'certificates', v_certs,
    'refunds', v_refunds,
    'notifications', v_notifs
  );
end $function$;

CREATE OR REPLACE FUNCTION public.admin_update_profile(t uuid, p_id uuid, p_name text, p_phone text, p_school text, p_class integer, p_guardian text, p_consent boolean, p_avatar text DEFAULT NULL::text, p_facebook text DEFAULT NULL::text, p_instagram text DEFAULT NULL::text, p_address text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform public.admin_check(t, array[]::pg_catalog.text[]);
  if pg_catalog.length(trim(p_name)) not between 2 and 100
     or pg_catalog.length(trim(p_phone)) > 20
     or pg_catalog.length(trim(p_school)) > 150
     or p_class not between 5 and 13 then
    raise exception 'Check participant details';
  end if;
  update public.profiles
  set full_name = trim(p_name),
      phone = trim(p_phone),
      school = trim(p_school),
      class = p_class,
      avatar_url = case when p_avatar is null then avatar_url else pg_catalog.left(trim(p_avatar), 250000) end,
      facebook_url = case when p_facebook is null then facebook_url else pg_catalog.left(trim(p_facebook), 300) end,
      instagram_url = case when p_instagram is null then instagram_url else pg_catalog.left(trim(p_instagram), 300) end,
      address = case when p_address is null then address else pg_catalog.left(trim(p_address), 300) end,
      institution_normalized = pg_catalog.regexp_replace(pg_catalog.lower(trim(p_school)), '\s+', ' ', 'g')
  where id = p_id;
  if not found then
    update public.walk_in_participants
    set full_name = trim(p_name),
        phone = pg_catalog.left(trim(p_phone), 30),
        school = trim(p_school),
        class = p_class,
        institution_normalized = pg_catalog.regexp_replace(pg_catalog.lower(trim(p_school)), '\s+', ' ', 'g')
    where id = p_id;
  end if;
  if not found then
    raise exception 'Participant not found';
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.admin_walkin_data(t uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ declare role_ pg_catalog.text; begin
 role_:=public.admin_check(t,array['super_admin','finance_admin','segment_judge']);
 return (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(w)||pg_catalog.jsonb_build_object('id',w.id,'id_kind','walkin','email',case when role_='segment_judge' then null else w.email end,'phone',case when role_='segment_judge' then null else w.phone end,'school',w.school,'class',w.class,'regs',(select coalesce(pg_catalog.jsonb_agg((case when role_='segment_judge' then pg_catalog.to_jsonb(r)-'txn_id'-'payment_amount_bdt'-'admin_note' else pg_catalog.to_jsonb(r) end)||pg_catalog.jsonb_build_object('event',e.name,'person',pg_catalog.jsonb_build_object('exam_code',w.exam_code,'full_name',w.full_name),'team','[]'::pg_catalog.jsonb,'user_id',w.id) order by e.name),'[]') from public.walk_in_registrations r join public.events e on e.slug=r.event_slug where r.walkin_id=w.id)) order by w.full_name),'[]') from public.walk_in_participants w where w.deleted_at is null);
end $function$;

CREATE OR REPLACE FUNCTION public.claim_booth_profile(p_phone text DEFAULT NULL::text, p_claim_code text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_ip pg_catalog.text := public.v2_client_ip_hash();
  v_auth_email pg_catalog.text;
  v_confirmed pg_catalog.bool := false;
  v_norm_phone pg_catalog.text := public.normalize_phone(p_phone);
  v_norm_code pg_catalog.text := pg_catalog.upper(pg_catalog.regexp_replace(coalesce(p_claim_code, ''), '\s+', '', 'g'));
  v_code_hash pg_catalog.text;
  v_booth public.profiles;
  v_stub public.profiles;
  v_stub_active pg_catalog.bool := false;
  v_regs_count pg_catalog.int4 := 0;
  v_has_cp pg_catalog.bool := false;
begin
  if v_uid is null then
    raise exception 'Log in before claiming your booth profile';
  end if;

  -- Rate limit claim attempts (20 per 15 minutes per IP hash / account)
  delete from public.claim_attempts where at < pg_catalog.now() - interval '1 hour';
  if (select pg_catalog.count(*) from public.claim_attempts
      where (ip_hash = v_ip or user_id = v_uid)
        and at > pg_catalog.now() - interval '15 minutes') >= 20 then
    raise exception 'Too many claim attempts. Please wait 15 minutes before trying again.';
  end if;
  insert into public.claim_attempts(ip_hash, user_id) values (v_ip, v_uid);

  select pg_catalog.lower(u.email::pg_catalog.text), (u.email_confirmed_at is not null)
    into v_auth_email, v_confirmed
  from auth.users u
  where u.id = v_uid;

  if v_norm_phone <> '' or v_norm_code <> '' then
    if pg_catalog.length(v_norm_phone) < 7 or pg_catalog.length(v_norm_code) not between 6 and 8 then
      raise exception 'Enter both your registered phone number and the 6-8 character claim code';
    end if;
    v_code_hash := pg_catalog.encode(extensions.digest(v_norm_code || ':ntc-booth-claim', 'sha256'), 'hex');

    select p.* into v_booth
    from public.profiles p
    join public.booth_claim_codes bcc on bcc.profile_id = p.id
    where p.deleted_at is null
      and p.archived_at is null
      and p.source = 'booth'
      and p.claimed_at is null
      and public.normalize_phone(p.phone) = v_norm_phone
      and bcc.claim_code_hash = v_code_hash
    for update of p;
  else
    if not coalesce(v_confirmed, false) or coalesce(v_auth_email, '') = '' then
      raise exception 'Confirm your email address first, or enter your phone number and booth claim code';
    end if;

    select p.* into v_booth
    from public.profiles p
    where p.deleted_at is null
      and p.archived_at is null
      and p.source = 'booth'
      and p.claimed_at is null
      and pg_catalog.lower(coalesce(p.booth_email, '')) = v_auth_email
    limit 1
    for update of p;
  end if;

  if v_booth.id is null then
    raise exception 'No matching unclaimed booth profile found, or the claim code is incorrect';
  end if;

  -- Verify no conflicting online/claimed profile shares the phone other than caller's own stub
  if exists(
    select 1 from public.profiles p
    where p.id <> v_booth.id
      and p.id <> v_uid
      and p.deleted_at is null
      and (coalesce(p.source, 'online') <> 'booth' or p.claimed_at is not null)
      and public.normalize_phone(p.phone) = public.normalize_phone(v_booth.phone)
  ) then
    raise exception 'An active account already uses this phone number. Please contact the organizer desk.';
  end if;

  perform pg_catalog.set_config('app.admin_id', 'booth-claim:' || v_uid::pg_catalog.text, true);

  select * into v_stub from public.profiles where id = v_uid for update;

  if v_stub.id is not null and v_stub.id <> v_booth.id then
    v_stub_active :=
      exists(select 1 from public.registrations r where r.user_id = v_uid and r.status <> 'rejected' and r.archived_at is null)
      or exists(select 1 from public.cyber_pass_orders o where o.user_id = v_uid and o.archived_at is null)
      or exists(select 1 from public.gate_pass_scans s where s.user_id = v_uid)
      or exists(select 1 from public.refund_queue rq where rq.user_id = v_uid)
      or exists(select 1 from public.certificates ct where ct.recipient_id = v_uid)
      or exists(select 1 from public.volunteer_applications va where va.user_id = v_uid)
      or exists(select 1 from public.ca_applications ca where ca.user_id = v_uid)
      or exists(select 1 from public.volunteers v where v.user_id = v_uid)
      or exists(select 1 from public.typing_attempts ta where ta.user_id = v_uid);

    if not v_stub_active then
      -- Transfer harmless tickets/notifications if any, delete empty signup stub, then re-key booth -> auth.uid() (Option A)
      update public.user_notifications set user_id = v_booth.id where user_id = v_uid;
      update public.support_tickets set user_id = v_booth.id where user_id = v_uid;
      delete from public.registrations where user_id = v_uid and status = 'rejected' and archived_at is null;
      delete from public.profiles where id = v_uid;

      update public.profiles
      set id = v_uid,
          source = 'online',
          claimed_at = pg_catalog.now(),
          booth_email = coalesce(booth_email, v_auth_email),
          avatar_url = coalesce(nullif(avatar_url, ''), coalesce(v_stub.avatar_url, '')),
          address = coalesce(nullif(address, ''), coalesce(v_stub.address, '')),
          facebook_url = coalesce(nullif(facebook_url, ''), coalesce(v_stub.facebook_url, '')),
          instagram_url = coalesce(nullif(instagram_url, ''), coalesce(v_stub.instagram_url, '')),
          referred_by_ca = coalesce(referred_by_ca, v_stub.referred_by_ca)
      where id = v_booth.id;
    else
      -- Caller already has active online activity; merge non-conflicting booth activity onto auth.uid()
      if exists(
        select 1 from public.registrations rb
        join public.registrations ro on ro.event_slug = rb.event_slug and ro.user_id = v_uid
        where rb.user_id = v_booth.id and rb.status <> 'rejected' and rb.archived_at is null
          and ro.status <> 'rejected' and ro.archived_at is null
      ) then
        raise exception 'Your online account already registered for one of the same segments. Contact the organizer desk to merge.';
      end if;
      if exists(select 1 from public.cyber_pass_orders where user_id = v_booth.id)
         and exists(select 1 from public.cyber_pass_orders where user_id = v_uid) then
        raise exception 'Both your online account and booth slip already have Cyber Pass orders. Contact the organizer desk to merge.';
      end if;

      delete from public.registrations r
      using public.registrations rb
      where r.user_id = v_uid and r.status = 'rejected' and r.archived_at is null
        and rb.user_id = v_booth.id and rb.event_slug = r.event_slug;

      update public.registrations set user_id = v_uid where user_id = v_booth.id;
      update public.cyber_pass_orders set user_id = v_uid where user_id = v_booth.id;
      insert into public.gate_pass_scans(pass_kind, user_id, pass_code, scan_date, scanned_at, scanned_by, note)
      select s.pass_kind, v_uid, s.pass_code, s.scan_date, s.scanned_at, s.scanned_by, s.note
      from public.gate_pass_scans s
      where s.user_id = v_booth.id
      on conflict (pass_kind, user_id, scan_date) do nothing;
      delete from public.gate_pass_scans where user_id = v_booth.id;
      update public.refund_queue set user_id = v_uid where user_id = v_booth.id;
      update public.certificates set recipient_id = v_uid where recipient_id = v_booth.id;
      update public.user_notifications set user_id = v_uid where user_id = v_booth.id;
      update public.support_tickets set user_id = v_uid where user_id = v_booth.id;
      update public.booth_receipts set user_id = v_uid where user_id = v_booth.id;
      update public.profiles
      set claimed_at = coalesce(claimed_at, pg_catalog.now()),
          booth_email = coalesce(booth_email, v_booth.booth_email, v_auth_email)
      where id = v_uid;
      delete from public.profiles where id = v_booth.id;
    end if;
  elsif v_stub.id is null then
    -- Direct Option A re-key (no stub profile existed yet)
    update public.profiles
    set id = v_uid,
        source = 'online',
        claimed_at = pg_catalog.now(),
        booth_email = coalesce(booth_email, v_auth_email)
    where id = v_booth.id;
  end if;

  delete from public.booth_claim_codes where profile_id = v_uid or profile_id = v_booth.id;

  if coalesce(v_auth_email, '') <> '' then
    update public.registrations
    set leader_email = coalesce(nullif(leader_email, ''), v_auth_email)
    where user_id = v_uid;

    insert into public.members(registration_id, event_slug, email)
    select r.id, r.event_slug, v_auth_email
    from public.registrations r
    where r.user_id = v_uid
    on conflict (event_slug, email) do nothing;
  end if;

  insert into public.audit_logs(admin_id, action, table_name, record_id, old_data, new_data)
  values (
    'booth-claim:' || v_uid::pg_catalog.text,
    'CLAIM_BOOTH_PROFILE',
    'profiles',
    v_uid::pg_catalog.text,
    pg_catalog.jsonb_build_object('old_profile_id', v_booth.id, 'phone', v_booth.phone),
    pg_catalog.jsonb_build_object('new_profile_id', v_uid, 'claimed_at', pg_catalog.now())
  );

  select pg_catalog.count(*)::pg_catalog.int4 into v_regs_count
  from public.registrations r
  where r.user_id = v_uid and r.archived_at is null;

  v_has_cp := exists(
    select 1 from public.cyber_pass_orders o
    where o.user_id = v_uid and o.status = 'approved' and o.archived_at is null
  );

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'profile_id', v_uid,
    'registrations_count', v_regs_count,
    'cyber_pass_active', v_has_cp,
    'gate_pass_code', (select p.gate_pass_code from public.profiles p where p.id = v_uid)
  );
end $function$;
