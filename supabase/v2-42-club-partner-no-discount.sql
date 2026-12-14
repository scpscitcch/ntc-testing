-- Stage 1: explicit no-discount Club Partner codes. Based on the live ntc-test payment functions and v2-41 definitions.
alter table public.promo_codes add column if not exists no_discount boolean not null default false;

create or replace function public.register(
  p_event text,
  p_team text,
  p_members text[],
  p_txn text,
  p_payer_phone text,
  p_promo text
)
 returns uuid
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
      disc := case when pc.no_discount then 0 else case pc.discount_type when 'percent' then pg_catalog.round(amount * pc.discount_value / 100, 2) else least(amount, pc.discount_value) end end;
      update public.promo_codes set uses = uses + 1 where code = pc.code;
    else
      select * into ca from public.ca_applications where ca_code = pg_catalog.upper(trim(p_promo)) and status = 'approved';
      if ca.ca_code is null then raise exception 'CP code (Club Partner code) or CA code is invalid or expired'; end if;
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

create or replace function public.register(
  p_event text,
  p_team text,
  p_txn text,
  p_payer_phone text,
  p_promo text,
  p_member_names text[],
  p_participant_name text,
  p_leader_email text,
  p_leader_phone text,
  p_entry_path text,
  p_entry_name text
)
 returns uuid
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
      disc := case when pc.no_discount then 0 else case pc.discount_type when 'percent' then pg_catalog.round(amount * pc.discount_value / 100, 2) else least(amount, pc.discount_value) end end;
      update public.promo_codes set uses = uses + 1 where code = pc.code;
    else
      select * into ca from public.ca_applications where ca_code = pg_catalog.upper(pg_catalog.btrim(p_promo)) and status = 'approved';
      if ca.ca_code is null then raise exception 'CP code (Club Partner code) or CA code is invalid or expired'; end if;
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

create or replace function public.request_cyber_pass(
  p_txn text default null,
  p_payer_phone text default null,
  p_promo text default null
)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_user uuid := auth.uid();
  v_settings public.cyber_pass_settings;
  v_order public.cyber_pass_orders;
  v_txn pg_catalog.text := nullif(pg_catalog.btrim(coalesce(p_txn, '')), '');
  v_payer pg_catalog.text := nullif(pg_catalog.btrim(coalesce(p_payer_phone, '')), '');
  v_promo pg_catalog.text := nullif(pg_catalog.upper(pg_catalog.btrim(coalesce(p_promo, ''))), '');
  pc public.promo_codes;
  ca public.ca_applications;
  v_base pg_catalog.numeric(10,2);
  v_disc pg_catalog.numeric(10,2) := 0;
  v_final pg_catalog.int4;
begin
  if v_user is null then
    raise exception 'Log in before purchasing a Cyber Pass';
  end if;
  if exists(select 1 from public.profiles where id = v_user and archived_at is not null) then
    raise exception 'This account is archived. Contact the organising team.';
  end if;
  if exists(select 1 from public.profiles where id = v_user and (banned_at is not null or deleted_at is not null)) then
    raise exception 'This account is suspended or deleted';
  end if;
  if not exists(select 1 from public.profiles where id = v_user) then
    raise exception 'Complete your participant profile first';
  end if;
  if exists(select 1 from public.volunteer_applications where user_id = v_user and status = 'approved')
     or exists(select 1 from public.volunteers where user_id = v_user and status = 'approved') then
    raise exception 'Approved volunteers cannot purchase a Cyber Pass';
  end if;
  if not exists(
    select 1 from public.site_config
    where id = true
      and registrations_open
      and (registration_deadline is null or registration_deadline > pg_catalog.now())
  ) then
    raise exception 'Registrations are closed';
  end if;

  select * into v_settings from public.cyber_pass_settings where id = 1;
  if not coalesce(v_settings.active, false) then
    raise exception 'Cyber Pass purchases are currently paused';
  end if;

  select * into v_order from public.cyber_pass_orders where user_id = v_user;
  if v_order.status = 'approved' and v_order.archived_at is null then
    raise exception 'Your Cyber Pass is already active';
  end if;

  v_base := coalesce(v_settings.price, 250);
  if v_promo is not null then
    select * into pc
    from public.promo_codes
    where code = v_promo
      and active
      and (expires_at is null or expires_at > pg_catalog.now())
      and (max_uses is null or uses < max_uses)
    for update;
    if pc.code is not null then
      v_disc := case when pc.no_discount then 0 else case pc.discount_type
        when 'percent' then pg_catalog.round(v_base * pc.discount_value / 100, 2)
        else least(v_base, pc.discount_value)
      end end;
      update public.promo_codes set uses = uses + 1 where code = pc.code;
    else
      select * into ca
      from public.ca_applications
      where ca_code = v_promo and status = 'approved';
      if ca.ca_code is null then
        raise exception 'CP code (Club Partner code) or CA code is invalid or expired';
      end if;
      if ca.user_id = v_user then
        raise exception 'You cannot use your own CA code';
      end if;
      v_disc := case ca.discount_type
        when 'percent' then pg_catalog.round(v_base * ca.discount_value / 100, 2)
        else least(v_base, ca.discount_value)
      end;
    end if;
  end if;

  v_final := greatest(0, pg_catalog.round(v_base - v_disc)::pg_catalog.int4);

  if v_final > 0 then
    if v_txn is null or pg_catalog.length(v_txn) < 4 or pg_catalog.length(v_txn) > 80 then
      raise exception 'Enter a valid payment transaction ID';
    end if;
    if v_payer is null or pg_catalog.length(pg_catalog.regexp_replace(v_payer, '\D', '', 'g')) < 5 then
      raise exception 'Enter the sender phone number';
    end if;
  end if;

  if v_txn is not null then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(pg_catalog.lower(v_txn)));
    if exists(
      select 1 from public.cyber_pass_orders
      where pg_catalog.lower(txn_id) = pg_catalog.lower(v_txn)
        and user_id <> v_user
        and archived_at is null
    ) then
      raise exception 'This transaction ID has already been submitted';
    end if;
  end if;

  insert into public.cyber_pass_orders(
    user_id, txn_id, payer_phone, promo_code, amount, status,
    admin_note, reviewed_by, reviewed_at, archived_at, archived_by, archive_reason
  ) values (
    v_user,
    case when v_final > 0 then v_txn else null end,
    v_payer,
    v_promo,
    v_final,
    'pending',
    '', null, null, null, null, ''
  )
  on conflict (user_id) do update
    set txn_id = excluded.txn_id,
        payer_phone = excluded.payer_phone,
        promo_code = excluded.promo_code,
        amount = excluded.amount,
        status = 'pending',
        admin_note = '',
        reviewed_by = null,
        reviewed_at = null,
        archived_at = null,
        archived_by = null,
        archive_reason = '',
        updated_at = pg_catalog.now()
  returning * into v_order;

  return pg_catalog.jsonb_build_object(
    'id', v_order.id,
    'status', v_order.status,
    'amount', v_order.amount
  );
exception
  when unique_violation then
    raise exception 'This transaction ID has already been submitted';
end $function$;

create or replace function public.admin_booth_register(t uuid, p_payload jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
      full_name, address, phone, school, class, source, created_by_admin, booth_email
    ) values (
      v_name, '', v_phone, v_school, v_class, 'booth', v_aid, v_email
    )
    returning * into p_rec;

    v_is_unclaimed := true;
  end if;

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
        raise exception 'CP code (Club Partner code) or CA code is invalid or expired';
      end if;
      if ca.user_id = p_rec.id then
        raise exception 'Participant cannot use their own CA code';
      end if;
      v_promo_kind := 'ca';
      v_promo_type := ca.discount_type;
      v_promo_val := ca.discount_value;
    end if;
  elsif v_promo_in is not null and v_events_gross = 0 then
    if not exists(
      select 1 from public.promo_codes
      where code = v_promo_in and active = true
        and (expires_at is null or expires_at > v_now)
        and (max_uses is null or uses < max_uses)
    ) and not exists(
      select 1 from public.ca_applications
      where ca_code = v_promo_in and status = 'approved' and discount_value > 0
    ) then
      raise exception 'CP code (Club Partner code) or CA code is invalid or expired';
    end if;
  end if;

  if v_promo_kind <> '' and v_promo_type = 'flat_bdt' then
    v_events_disc := least(v_events_gross, v_promo_val);
    v_flat_rem := v_events_disc;
  elsif v_promo_kind <> '' and v_promo_type = 'percent' then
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

  if v_promo_kind = 'promo' then
    update public.promo_codes set uses = uses + 1 where code = pc.code;
  end if;

  v_receipt_no := public.next_booth_receipt_no();

  if v_include_cp then
    insert into public.cyber_pass_orders(
      user_id, txn_id, amount, status, admin_note, reviewed_by, reviewed_at,
      archived_at, archived_by, archive_reason,
      source, receipt_no, registered_by_admin, collected_by_admin, collected_at, payment_method
    ) values (
      p_rec.id, null, v_cp_price, 'approved', 'Booth cash receipt ' || v_receipt_no, v_aid, v_now,
      null, null, '',
      'booth', v_receipt_no, v_aid, v_aid, v_now, 'cash'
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
          registered_by_admin = v_aid,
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
          source, receipt_no, registered_by_admin, collected_by_admin, collected_at, payment_method
        ) values (
          v_qslug, p_rec.id, null, null, null, null, 0,
          'approved', p_rec.full_name, v_lead_email, p_rec.phone, array[p_rec.full_name],
          'booth', v_receipt_no, v_aid, v_aid, v_now, 'free'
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
      source, receipt_no, registered_by_admin, collected_by_admin, collected_at, payment_method
    ) values (
      v_slug, p_rec.id, v_team, null, null,
      case when v_line_disc > 0 then v_promo_in end,
      v_line_net,
      'approved', p_rec.full_name, v_lead_email, p_rec.phone, v_all_names,
      'booth', v_receipt_no, v_aid, v_aid, v_now,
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
    receipt_no, user_id, registered_by_admin, collected_by_admin, collected_at, collected_date,
    subtotal_bdt, discount_bdt, net_total_bdt, cash_received_bdt, change_bdt,
    promo_code, includes_cyber_pass, cyber_pass_amount_bdt, registrations_count, items
  ) values (
    v_receipt_no, p_rec.id, v_aid, v_aid, v_now, v_today,
    v_subtotal, v_events_disc, v_net_total, v_cash_in, v_change,
    case when v_events_disc > 0 then v_promo_in end, v_include_cp, v_cp_price, v_reg_count, v_items_out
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
    'registered_by', v_aid,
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

create or replace function public.admin_save_promo(t uuid,p_code text,p_type text,p_value numeric,p_expires timestamptz,p_max_uses int,p_active boolean,p_no_discount boolean) returns void language plpgsql security definer set search_path='' as $function$
begin
 perform public.admin_check(t,array['finance_admin']);
 if not coalesce(p_no_discount,false) and p_type='percent' and p_value>100 then raise exception 'Percent discount cannot exceed 100'; end if;
 insert into public.promo_codes(code,discount_type,discount_value,expires_at,max_uses,active,no_discount)
 values(pg_catalog.upper(trim(p_code)),case when coalesce(p_no_discount,false) then 'percent' else p_type end,case when coalesce(p_no_discount,false) then 0 else p_value end,p_expires,p_max_uses,coalesce(p_active,true),coalesce(p_no_discount,false))
 on conflict(code) do update set discount_type=excluded.discount_type,discount_value=excluded.discount_value,expires_at=excluded.expires_at,max_uses=excluded.max_uses,active=excluded.active,no_discount=excluded.no_discount;
end $function$;

create or replace function public.admin_save_promo(t uuid,p_code text,p_type text,p_value numeric,p_expires timestamptz,p_max_uses int,p_active boolean) returns void language sql security definer set search_path='' as $function$ select public.admin_save_promo(t,p_code,p_type,p_value,p_expires,p_max_uses,p_active,false) $function$;
