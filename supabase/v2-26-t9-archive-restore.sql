-- v2-26 (Phase C, T9): soft archive & restore for profiles and registrations
-- Run after v2-25-t14-registration-switch.sql in the Supabase SQL Editor.
-- Idempotent (safe to re-run). Does NOT touch walk-in tables or refund logic.

-- ---------------------------------------------------------------------------
-- 1. Nullable archive columns on profiles and registrations + indexes
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by text,
  add column if not exists archive_reason text;

alter table public.registrations
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by text,
  add column if not exists archive_reason text;

create index if not exists profiles_archived_at_idx
  on public.profiles(archived_at);

create index if not exists registrations_archived_at_idx
  on public.registrations(archived_at);

-- Protect archived_* fields from self-modification via direct client updates
create or replace function public.protect_profile_admin_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(pg_catalog.current_setting('app.admin_id', true), '') = '' then
    if tg_op = 'INSERT' then
      new.ban_reason := '';
      new.banned_at := null;
      new.deleted_at := null;
      new.archived_at := null;
      new.archived_by := null;
      new.archive_reason := null;
      new.student_id := '';
      new.institution_normalized := pg_catalog.regexp_replace(pg_catalog.lower(trim(coalesce(new.school, ''))), '\s+', ' ', 'g');
    else
      new.ban_reason := old.ban_reason;
      new.banned_at := old.banned_at;
      new.deleted_at := old.deleted_at;
      new.archived_at := old.archived_at;
      new.archived_by := old.archived_by;
      new.archive_reason := old.archive_reason;
      new.student_id := old.student_id;
      new.institution_normalized := old.institution_normalized;
    end if;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Super-admin-only Archive, Restore, and Archived List RPCs (audit-logged)
-- ---------------------------------------------------------------------------
create or replace function public.admin_archive_person(
  t uuid,
  p_user_id uuid,
  p_reason text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  aid pg_catalog.text;
  v_now pg_catalog.timestamptz := pg_catalog.clock_timestamp();
  v_reason pg_catalog.text := nullif(pg_catalog.btrim(pg_catalog.left(coalesce(p_reason, ''), 500)), '');
  v_regs pg_catalog.int4 := 0;
begin
  perform public.admin_check(t, array['super_admin']);
  aid := pg_catalog.current_setting('app.admin_id', true);

  if not exists(select 1 from public.profiles where id = p_user_id and deleted_at is null) then
    raise exception 'Participant not found';
  end if;
  if exists(select 1 from public.profiles where id = p_user_id and archived_at is not null) then
    raise exception 'Participant is already archived';
  end if;

  update public.profiles
  set archived_at = v_now,
      archived_by = aid,
      archive_reason = v_reason
  where id = p_user_id
    and archived_at is null;

  update public.registrations
  set archived_at = v_now,
      archived_by = aid,
      archive_reason = coalesce(v_reason, 'Archived with participant')
  where user_id = p_user_id
    and archived_at is null;
  get diagnostics v_regs = row_count;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'user_id', p_user_id,
    'archived_at', v_now,
    'archived_by', aid,
    'registrations_archived', v_regs
  );
end $$;

revoke all on function public.admin_archive_person(uuid, uuid, text) from public;
grant execute on function public.admin_archive_person(uuid, uuid, text) to anon, authenticated;

create or replace function public.admin_restore_person(
  t uuid,
  p_user_id uuid,
  p_reason text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  aid pg_catalog.text;
  v_prev pg_catalog.timestamptz;
  v_note pg_catalog.text := nullif(pg_catalog.btrim(pg_catalog.left(coalesce(p_reason, ''), 500)), '');
  v_regs pg_catalog.int4 := 0;
begin
  perform public.admin_check(t, array['super_admin']);
  aid := pg_catalog.current_setting('app.admin_id', true);

  select archived_at into v_prev
  from public.profiles
  where id = p_user_id
  for update;

  if v_prev is null then
    raise exception 'Archived participant not found';
  end if;

  update public.profiles
  set archived_at = null,
      archived_by = null,
      archive_reason = null
  where id = p_user_id;

  update public.registrations
  set archived_at = null,
      archived_by = null,
      archive_reason = null
  where user_id = p_user_id
    and archived_at = v_prev;
  get diagnostics v_regs = row_count;

  if v_note is not null then
    insert into public.audit_logs(admin_id, action, table_name, record_id, old_data, new_data)
    values (
      aid,
      'RESTORE',
      'profiles',
      p_user_id::pg_catalog.text,
      pg_catalog.jsonb_build_object('archived_at', v_prev),
      pg_catalog.jsonb_build_object('restore_reason', v_note, 'registrations_restored', v_regs)
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'user_id', p_user_id,
    'registrations_restored', v_regs
  );
end $$;

revoke all on function public.admin_restore_person(uuid, uuid, text) from public;
grant execute on function public.admin_restore_person(uuid, uuid, text) to anon, authenticated;

create or replace function public.admin_archive_registration(
  t uuid,
  p_registration uuid,
  p_reason text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  aid pg_catalog.text;
  v_now pg_catalog.timestamptz := pg_catalog.clock_timestamp();
  v_reason pg_catalog.text := nullif(pg_catalog.btrim(pg_catalog.left(coalesce(p_reason, ''), 500)), '');
begin
  perform public.admin_check(t, array['super_admin']);
  aid := pg_catalog.current_setting('app.admin_id', true);

  update public.registrations
  set archived_at = v_now,
      archived_by = aid,
      archive_reason = v_reason
  where id = p_registration
    and archived_at is null;

  if not found then
    raise exception 'Active registration not found';
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'registration_id', p_registration,
    'archived_at', v_now,
    'archived_by', aid
  );
end $$;

revoke all on function public.admin_archive_registration(uuid, uuid, text) from public;
grant execute on function public.admin_archive_registration(uuid, uuid, text) to anon, authenticated;

create or replace function public.admin_restore_registration(
  t uuid,
  p_registration uuid,
  p_reason text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  aid pg_catalog.text;
  v_uid pg_catalog.uuid;
  v_prev pg_catalog.timestamptz;
  v_note pg_catalog.text := nullif(pg_catalog.btrim(pg_catalog.left(coalesce(p_reason, ''), 500)), '');
begin
  perform public.admin_check(t, array['super_admin']);
  aid := pg_catalog.current_setting('app.admin_id', true);

  select user_id, archived_at into v_uid, v_prev
  from public.registrations
  where id = p_registration
  for update;

  if v_prev is null then
    raise exception 'Archived registration not found';
  end if;

  if exists(select 1 from public.profiles where id = v_uid and archived_at is not null) then
    raise exception 'Restore the participant profile first before restoring this registration';
  end if;

  update public.registrations
  set archived_at = null,
      archived_by = null,
      archive_reason = null
  where id = p_registration;

  if v_note is not null then
    insert into public.audit_logs(admin_id, action, table_name, record_id, old_data, new_data)
    values (
      aid,
      'RESTORE',
      'registrations',
      p_registration::pg_catalog.text,
      pg_catalog.jsonb_build_object('archived_at', v_prev),
      pg_catalog.jsonb_build_object('restore_reason', v_note)
    );
  end if;

  return pg_catalog.jsonb_build_object('ok', true, 'registration_id', p_registration);
end $$;

revoke all on function public.admin_restore_registration(uuid, uuid, text) from public;
grant execute on function public.admin_restore_registration(uuid, uuid, text) to anon, authenticated;

create or replace function public.admin_archived_list(t uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.admin_check(t, array['super_admin']);
  return pg_catalog.jsonb_build_object(
    'people', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', p.id,
        'exam_code', p.exam_code,
        'full_name', p.full_name,
        'email', u.email,
        'phone', p.phone,
        'school', p.school,
        'class', p.class,
        'archived_at', p.archived_at,
        'archived_by', p.archived_by,
        'archive_reason', p.archive_reason,
        'regs_count', (select pg_catalog.count(*) from public.registrations r where r.user_id = p.id)
      ) order by p.archived_at desc), '[]'::pg_catalog.jsonb)
      from public.profiles p
      join auth.users u on u.id = p.id
      where p.archived_at is not null
    ),
    'registrations', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', r.id,
        'user_id', r.user_id,
        'event_slug', r.event_slug,
        'event_name', e.name,
        'status', r.status,
        'exam_code', p.exam_code,
        'full_name', p.full_name,
        'archived_at', r.archived_at,
        'archived_by', r.archived_by,
        'archive_reason', r.archive_reason
      ) order by r.archived_at desc), '[]'::pg_catalog.jsonb)
      from public.registrations r
      join public.profiles p on p.id = r.user_id
      join public.events e on e.slug = r.event_slug
      where r.archived_at is not null
        and p.archived_at is null
        and p.deleted_at is null
    )
  );
end $$;

revoke all on function public.admin_archived_list(uuid) from public;
grant execute on function public.admin_archived_list(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Block archived profiles/registrations on auth, registration & self-reads
-- ---------------------------------------------------------------------------
create or replace function public.resolve_login_email(p_identifier text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $function$
declare
  q text := trim(coalesce(p_identifier, ''));
  norm text;
  matched_emails text[];
  has_archived boolean := false;
  ip text := public.v2_client_ip_hash();
begin
  if q = '' then return null; end if;
  if pg_catalog.strpos(q, '@') > 0 then return pg_catalog.lower(q); end if;

  delete from public.login_lookups where at < pg_catalog.now() - interval '1 hour';
  if (select pg_catalog.count(*) from public.login_lookups where ip_hash = ip and at > pg_catalog.now() - interval '15 minutes') >= 20 then
    raise exception 'Too many attempts. Please wait a few minutes, or log in with your email address.';
  end if;
  insert into public.login_lookups(ip_hash) values (ip);

  norm := public.normalize_phone(q);
  if pg_catalog.length(norm) < 7 then return null; end if;

  select
    pg_catalog.array_agg(pg_catalog.lower(u.email)) filter (where p.archived_at is null),
    coalesce(pg_catalog.bool_or(p.archived_at is not null), false)
  into matched_emails, has_archived
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.deleted_at is null
    and public.normalize_phone(p.phone) = norm;

  if has_archived and (matched_emails is null or pg_catalog.cardinality(matched_emails) = 0) then
    raise exception 'This account has been archived. Contact the organising team.';
  end if;
  if matched_emails is null or pg_catalog.cardinality(matched_emails) = 0 then return null; end if;
  if pg_catalog.cardinality(matched_emails) > 1 then
    raise exception 'Multiple accounts use this phone number. Please log in with your email address.';
  end if;
  return matched_emails[1];
end $function$;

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
set search_path = ''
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
  if p.class < 13 and (not p.consent or coalesce(p.guardian_phone, '') = '') then raise exception 'Guardian phone and consent are required'; end if;
  if p.class < 13 and ((e.min_class is not null and p.class < e.min_class) or (e.max_class is not null and p.class > e.max_class)) then raise exception 'Your class is not eligible'; end if;
  select pg_catalog.array_agg(pg_catalog.lower(trim(x))) into emails from pg_catalog.unnest(array[(select email::pg_catalog.text from auth.users where id = auth.uid())] || coalesce(p_members, '{}')) x;
  if pg_catalog.cardinality(emails) < e.team_min or pg_catalog.cardinality(emails) > e.team_max then raise exception 'Wrong team size'; end if;
  if exists(select 1 from public.volunteers v join auth.users u on u.id = v.user_id where v.status <> 'rejected' and pg_catalog.lower(u.email) = any(emails))
     or exists(select 1 from public.volunteer_applications v join auth.users u on u.id = v.user_id where v.status = 'approved' and pg_catalog.lower(u.email) = any(emails)) then
    raise exception 'Volunteers cannot register';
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
set search_path = ''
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
  if p.class < 13 and (not p.consent or coalesce(p.guardian_phone, '') = '') then raise exception 'Guardian phone and consent are required'; end if;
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

  if exists(select 1 from public.volunteers v join auth.users u on u.id = v.user_id where v.status <> 'rejected' and pg_catalog.lower(u.email) = auth_email)
     or exists(select 1 from public.volunteer_applications v join auth.users u on u.id = v.user_id where v.status = 'approved' and pg_catalog.lower(u.email) = auth_email) then
    raise exception 'Volunteers cannot register';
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

create or replace function public.request_cyber_pass(p_txn text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_settings public.cyber_pass_settings;
  v_order public.cyber_pass_orders;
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
  if not exists(
    select 1 from public.site_config
    where id = true
      and registrations_open
      and (registration_deadline is null or registration_deadline > pg_catalog.now())
  ) then
    raise exception 'Registrations are closed';
  end if;
  if pg_catalog.length(trim(coalesce(p_txn, ''))) < 4 or pg_catalog.length(trim(p_txn)) > 80 then
    raise exception 'Enter a valid payment transaction ID';
  end if;

  select * into v_settings from public.cyber_pass_settings where id = 1;
  if not coalesce(v_settings.active, false) then
    raise exception 'Cyber Pass purchases are currently paused';
  end if;

  select * into v_order from public.cyber_pass_orders where user_id = v_user;
  if v_order.status = 'approved' then
    raise exception 'Your Cyber Pass is already active';
  end if;
  if exists(select 1 from public.cyber_pass_orders where txn_id = trim(p_txn) and user_id <> v_user) then
    raise exception 'This transaction ID has already been submitted';
  end if;

  insert into public.cyber_pass_orders(user_id, txn_id, amount, status, admin_note, reviewed_by, reviewed_at)
  values (v_user, trim(p_txn), v_settings.price, 'pending', '', null, null)
  on conflict (user_id) do update
    set txn_id = excluded.txn_id,
        amount = excluded.amount,
        status = 'pending',
        admin_note = '',
        reviewed_by = null,
        reviewed_at = null,
        updated_at = pg_catalog.now()
  returning * into v_order;

  return pg_catalog.jsonb_build_object('id', v_order.id, 'status', v_order.status, 'amount', v_order.amount);
exception
  when unique_violation then
    raise exception 'This transaction ID has already been submitted';
end $$;

create or replace function public.submit_volunteer_application(p_data jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid pg_catalog.uuid := auth.uid();
  contact pg_catalog.text := pg_catalog.regexp_replace(coalesce(p_data->>'contact_number', p_data->>'phone', ''), '[\s\-()]', '', 'g');
  sid pg_catalog.text := pg_catalog.btrim(coalesce(p_data->>'school_id', ''));
  motivation pg_catalog.text := pg_catalog.btrim(coalesce(p_data->>'motivation', ''));
  shirt pg_catalog.text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_data->>'tshirt_size', '')));
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if exists(select 1 from public.profiles where id = uid and archived_at is not null) then
    raise exception 'This account is archived. Contact the organising team.';
  end if;
  if exists(select 1 from public.profiles where id = uid and (banned_at is not null or deleted_at is not null)) then
    raise exception 'This account is suspended or deleted';
  end if;
  if not exists(select 1 from public.site_config where id = true and volunteer_apps_open) then raise exception 'Volunteer applications are closed'; end if;
  if coalesce((p_data->>'is_scpsc_student')::pg_catalog.bool, false) is not true then raise exception 'Only SCPSC students can apply as volunteers. Please tick "I''m a student of SCPSC".'; end if;
  if contact !~ '^(\+880|880|0)1[3-9][0-9]{8}$' then raise exception 'Enter a valid Bangladeshi contact number (e.g. 01XXXXXXXXX).'; end if;
  if sid !~ '^[0-9]{6}$' then raise exception 'School ID must be exactly 6 digits.'; end if;
  if pg_catalog.length(motivation) < 20 then raise exception 'Please write at least 20 characters about why you want to volunteer.'; end if;
  if shirt = '2XL' then shirt := 'XXL'; end if;
  if shirt not in ('XS', 'S', 'M', 'L', 'XL', 'XXL') then raise exception 'Please choose a T-shirt size.'; end if;

  insert into public.volunteer_applications(user_id, phone, contact_number, school_id, is_scpsc_student, past_experience, tshirt_size, motivation)
  values (uid, pg_catalog.left(contact, 30), pg_catalog.left(contact, 30), sid, true, pg_catalog.left(coalesce(p_data->>'past_experience', ''), 1500), shirt, pg_catalog.left(motivation, 2000))
  on conflict (user_id) do update set
    phone = excluded.phone,
    contact_number = excluded.contact_number,
    school_id = excluded.school_id,
    is_scpsc_student = true,
    past_experience = excluded.past_experience,
    tshirt_size = excluded.tshirt_size,
    motivation = excluded.motivation,
    updated_at = pg_catalog.now()
  where public.volunteer_applications.status = 'pending';
  if not found then raise exception 'You already have a volunteer application, and only a pending application can be edited.'; end if;
end $$;

create or replace function public.submit_ca_application(p_data jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid pg_catalog.uuid := auth.uid();
  phone_t pg_catalog.text := pg_catalog.btrim(coalesce(p_data->>'phone', ''));
  institution_t pg_catalog.text := pg_catalog.btrim(coalesce(p_data->>'institution', ''));
  class_t pg_catalog.text := pg_catalog.btrim(coalesce(p_data->>'class_grade', ''));
  social_t pg_catalog.text := pg_catalog.btrim(coalesce(p_data->>'social_url', ''));
  outreach_t pg_catalog.text := pg_catalog.btrim(coalesce(p_data->>'outreach_plan', ''));
  reach_t pg_catalog.text := pg_catalog.btrim(coalesce(p_data->>'expected_reach', ''));
  reach_i pg_catalog.int4;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if exists(select 1 from public.profiles where id = uid and archived_at is not null) then
    raise exception 'This account is archived. Contact the organising team.';
  end if;
  if exists(select 1 from public.profiles where id = uid and (banned_at is not null or deleted_at is not null)) then
    raise exception 'This account is suspended or deleted';
  end if;
  if not exists(select 1 from public.site_config where id = true and ca_apps_open) then raise exception 'Campus Ambassador applications are closed'; end if;
  if pg_catalog.length(phone_t) < 5 then raise exception 'Enter a valid phone or WhatsApp number (at least 5 characters).'; end if;
  if pg_catalog.length(institution_t) < 2 then raise exception 'Enter your institution name (at least 2 characters).'; end if;
  if pg_catalog.length(class_t) < 1 then raise exception 'Enter your class or grade.'; end if;
  if pg_catalog.length(social_t) < 8 or social_t !~* '^https?://' then raise exception 'Enter a valid social profile URL starting with https:// or http://.'; end if;
  if reach_t !~ '^[0-9]+$' or pg_catalog.length(reach_t) > 7 or reach_t::pg_catalog.int8 > 1000000 then raise exception 'Enter a whole number between 0 and 1,000,000 for expected student reach.'; end if;
  reach_i := reach_t::pg_catalog.int4;
  if pg_catalog.length(outreach_t) < 20 then raise exception 'Please write at least 20 characters for your outreach plan.'; end if;
  insert into public.ca_applications(user_id, phone, institution, class_grade, social_url, club_roles, expected_reach, outreach_plan)
  values (uid, pg_catalog.left(phone_t, 30), pg_catalog.left(institution_t, 150), pg_catalog.left(class_t, 40), pg_catalog.left(social_t, 300), pg_catalog.left(coalesce(p_data->>'club_roles', ''), 1500), reach_i, pg_catalog.left(outreach_t, 2000))
  on conflict (user_id) do update set
    phone = excluded.phone,
    institution = excluded.institution,
    class_grade = excluded.class_grade,
    social_url = excluded.social_url,
    club_roles = excluded.club_roles,
    expected_reach = excluded.expected_reach,
    outreach_plan = excluded.outreach_plan,
    updated_at = pg_catalog.now()
  where public.ca_applications.status = 'pending';
  if not found then raise exception 'Your Campus Ambassador application has already been reviewed and can no longer be edited.'; end if;
end $$;

create or replace function public.cyber_pass_has_access()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists(
    select 1
    from public.cyber_pass_orders o
    join public.profiles p on p.id = o.user_id
    where o.user_id = auth.uid()
      and o.status = 'approved'
      and p.deleted_at is null
      and p.archived_at is null
  )
$$;

create or replace function public.my_cyber_pass_status()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when o.id is null or p.id is null or p.deleted_at is not null or p.archived_at is not null then null else jsonb_build_object(
    'id', o.id, 'status', o.status, 'txn_id', o.txn_id, 'amount', o.amount,
    'created_at', o.created_at, 'reviewed_at', o.reviewed_at, 'admin_note', o.admin_note
  ) end
  from (select auth.uid() as uid) u
  left join public.profiles p on p.id = u.uid
  left join public.cyber_pass_orders o on o.user_id = u.uid
$$;

create or replace function public.my_gate_passes()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid pg_catalog.uuid := auth.uid();
  uemail pg_catalog.text;
begin
  if uid is null then
    raise exception 'Sign in first';
  end if;
  if exists(select 1 from public.profiles where id = uid and (deleted_at is not null or archived_at is not null)) then
    return '[]'::pg_catalog.jsonb;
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
        'participant_name', coalesce(nullif(r.participant_name, ''), me.full_name, lead.full_name),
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
    where r.archived_at is null
      and lead.deleted_at is null
      and lead.archived_at is null
      and (
        r.user_id = uid
        or exists (
          select 1 from public.members m
          where m.registration_id = r.id and pg_catalog.lower(m.email) = uemail
        )
      )
  );
end $$;

create or replace function public.my_volunteer_pass()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid pg_catalog.uuid := auth.uid();
  app record;
begin
  if uid is null then return pg_catalog.jsonb_build_object('found', false); end if;
  select a.*, p.full_name, p.exam_code, p.school as profile_school
  into app
  from public.volunteer_applications a
  join public.profiles p on p.id = a.user_id
  where a.user_id = uid
    and p.deleted_at is null
    and p.archived_at is null;
  if not found then return pg_catalog.jsonb_build_object('found', false); end if;
  return pg_catalog.jsonb_build_object(
    'found', true,
    'status', app.status,
    'pass_id', case when app.status = 'approved' then app.pass_id else null end,
    'full_name', app.full_name,
    'exam_code', app.exam_code,
    'school', app.profile_school,
    'school_id', app.school_id,
    'tshirt_size', app.tshirt_size,
    'contact_number', coalesce(nullif(app.contact_number, ''), app.phone),
    'is_scpsc_student', app.is_scpsc_student,
    'assigned_department', app.assigned_department,
    'assigned_shift', app.assigned_shift,
    'kit_issued', app.kit_issued
  );
end $$;

-- ---------------------------------------------------------------------------
-- 4. Exclude archived people and registrations across all reads, scans & exports
-- ---------------------------------------------------------------------------
create or replace function public.admin_data(t uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
        pg_catalog.to_jsonb(p)
        || case when role_ in ('segment_judge', 'checkin_desk')
             then pg_catalog.jsonb_build_object('phone', null, 'guardian_phone', null, 'consent', false)
             else '{}'::pg_catalog.jsonb end
        || pg_catalog.jsonb_build_object(
          'email', case when role_ in ('super_admin', 'finance_admin') then u.email else null end,
          'volunteer', case when role_ in ('super_admin', 'finance_admin') then (select va.status from public.volunteer_applications va where va.user_id = p.id) else null end,
          'volunteer_department', case when role_ in ('super_admin', 'finance_admin') then (select va.assigned_department from public.volunteer_applications va where va.user_id = p.id) else null end,
          'volunteer_shift', case when role_ in ('super_admin', 'finance_admin') then (select va.assigned_shift from public.volunteer_applications va where va.user_id = p.id) else null end,
          'volunteer_kit_issued', case when role_ in ('super_admin', 'finance_admin') then (select va.kit_issued from public.volunteer_applications va where va.user_id = p.id) else null end,
          'ca_status', case when role_ in ('super_admin', 'finance_admin') then (select ca.status from public.ca_applications ca where ca.user_id = p.id) else null end,
          'ca_code', case when role_ in ('super_admin', 'finance_admin') then (select ca.ca_code from public.ca_applications ca where ca.user_id = p.id) else null end,
          'regs', (select coalesce(pg_catalog.jsonb_agg(
            (case
              when role_ = 'checkin_desk' then pg_catalog.to_jsonb(r) - 'txn_id' - 'payer_phone' - 'promo_code' - 'admin_note' - 'payment_amount_bdt' - 'score' - 'tie_breaker_rank' - 'leader_email' - 'leader_phone' - 'member_names'
              when role_ = 'segment_judge' then pg_catalog.to_jsonb(r) - 'txn_id' - 'payer_phone' - 'promo_code' - 'admin_note' - 'payment_amount_bdt' - 'leader_email' - 'leader_phone' - 'member_names'
              else pg_catalog.to_jsonb(r)
            end)
            || pg_catalog.jsonb_build_object(
              'event', e.name,
              'person', (select pg_catalog.jsonb_build_object('exam_code', pp.exam_code, 'full_name', pp.full_name) from public.profiles pp where pp.id = r.user_id),
              'team', (select case when role_ in ('segment_judge', 'checkin_desk') then '[]'::pg_catalog.jsonb else pg_catalog.jsonb_agg(m.email) end from public.members m where m.registration_id = r.id)
            ) order by e.name), '[]')
            from public.registrations r
            join public.events e on e.slug = r.event_slug
            join public.profiles owner on owner.id = r.user_id
            where r.archived_at is null
              and owner.deleted_at is null
              and owner.archived_at is null
              and (r.user_id = p.id
                or exists (select 1 from public.members m where m.registration_id = r.id and m.email = pg_catalog.lower(u.email))))
        ) order by p.full_name), '[]')
       from public.profiles p join auth.users u on u.id = p.id
       where p.deleted_at is null and p.archived_at is null)
      else '[]'::pg_catalog.jsonb end,
    'events', case
      when role_ = 'checkin_desk' then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('slug', slug, 'name', name) order by name), '[]') from public.events)
      when role_ in ('super_admin', 'finance_admin', 'segment_judge', 'cms_editor', 'volunteer_ca_lead') then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(e) order by e.category, e.name), '[]') from public.events e)
      else '[]'::pg_catalog.jsonb end,
    'volunteers', case when role_ in ('super_admin', 'volunteer_ca_lead') then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(a) || pg_catalog.jsonb_build_object('full_name', p.full_name, 'email', u.email, 'exam_code', p.exam_code) order by a.status, p.full_name), '[]') from public.volunteer_applications a join public.profiles p on p.id = a.user_id join auth.users u on u.id = a.user_id where p.deleted_at is null and p.archived_at is null) else '[]'::pg_catalog.jsonb end,
    'cas', case when role_ in ('super_admin', 'volunteer_ca_lead') then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(a) || pg_catalog.jsonb_build_object('full_name', p.full_name, 'email', u.email, 'exam_code', p.exam_code, 'referrals_total', (select pg_catalog.count(*) from public.profiles rp where rp.referred_by_ca = a.ca_code and rp.deleted_at is null and rp.archived_at is null), 'referrals_confirmed', (select pg_catalog.count(distinct rp.id) from public.profiles rp join public.registrations rr on rr.user_id = rp.id and rr.status = 'approved' and rr.archived_at is null where rp.referred_by_ca = a.ca_code and rp.deleted_at is null and rp.archived_at is null)) order by a.status, p.full_name), '[]') from public.ca_applications a join public.profiles p on p.id = a.user_id join auth.users u on u.id = a.user_id where p.deleted_at is null and p.archived_at is null) else '[]'::pg_catalog.jsonb end,
    'site_config', case when role_ = 'super_admin' then (select pg_catalog.to_jsonb(c) from public.site_config c where id = true) else '{}'::pg_catalog.jsonb end,
    'promos', case when role_ in ('super_admin', 'finance_admin') then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.created_at desc), '[]') from public.promo_codes x) else '[]'::pg_catalog.jsonb end,
    'accounts', case when role_ = 'super_admin' then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('username', username, 'role', role, 'active', active, 'created_at', created_at) order by username), '[]') from public.admin_accounts) else '[]'::pg_catalog.jsonb end
  );
end $$;
revoke all on function public.admin_data(uuid) from public;
grant execute on function public.admin_data(uuid) to anon, authenticated;

create or replace function public.admin_payment_queue(t uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.admin_check(t, array['finance_admin']);
  return (
    select pg_catalog.jsonb_build_object(
      'rows', coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(r) || pg_catalog.jsonb_build_object(
        'participant', p.full_name,
        'exam_code', p.exam_code,
        'email', u.email,
        'phone', p.phone,
        'duplicate_txn', (
          select pg_catalog.count(*) > 1
          from public.registrations x
          join public.profiles px on px.id = x.user_id
          where x.archived_at is null and px.deleted_at is null and px.archived_at is null
            and nullif(pg_catalog.lower(trim(x.txn_id)), '') = nullif(pg_catalog.lower(trim(r.txn_id)), '')
        ),
        'duplicate_phone', (
          select pg_catalog.count(*) > 1
          from public.registrations x
          join public.profiles px on px.id = x.user_id
          where x.archived_at is null and px.deleted_at is null and px.archived_at is null
            and nullif(pg_catalog.regexp_replace(coalesce(x.payer_phone, px.phone), '\D', '', 'g'), '') = nullif(pg_catalog.regexp_replace(coalesce(r.payer_phone, p.phone), '\D', '', 'g'), '')
        )
      ) order by r.created_at), '[]'),
      'revenue', (
        select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(q) order by q.name, q.status), '[]')
        from (
          select e.name, r.status, pg_catalog.count(*) total,
            pg_catalog.sum(case when r.status = 'approved' then greatest(0, coalesce(r.payment_amount_bdt, e.fee, 0) - coalesce((select pg_catalog.sum(l.amount_bdt) from public.payment_review_log l where l.registration_id = r.id and l.action = 'refund_logged'), 0)) else 0 end) amount_bdt
          from public.registrations r
          join public.events e on e.slug = r.event_slug
          join public.profiles p on p.id = r.user_id
          where r.archived_at is null and p.deleted_at is null and p.archived_at is null
          group by e.name, r.status
        ) q
      )
    )
    from public.registrations r
    join public.profiles p on p.id = r.user_id
    join auth.users u on u.id = p.id
    where coalesce(r.txn_id, '') <> ''
      and r.status = 'pending'
      and r.archived_at is null
      and p.deleted_at is null
      and p.archived_at is null
  );
end $$;

create or replace function public.admin_checkin_counts(t uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.admin_check(t, array['checkin_desk']);
  return (
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'slug', e.slug,
      'name', e.name,
      'expected', coalesce(x.expected, 0),
      'checked_in', coalesce(x.checked_in, 0)
    ) order by e.name), '[]')
    from public.events e
    left join (
      select event_slug,
        pg_catalog.count(*) filter (where status = 'approved') expected,
        pg_catalog.count(*) filter (where status = 'approved' and attended) checked_in
      from (
        select r.event_slug, r.status, r.attended
        from public.registrations r
        join public.profiles p on p.id = r.user_id
        where r.archived_at is null and p.deleted_at is null and p.archived_at is null
        union all
        select wreg.event_slug, wreg.status, wreg.attended
        from public.walk_in_registrations wreg
        join public.walk_in_participants wp on wp.id = wreg.walkin_id
        where wp.deleted_at is null
      ) q
      group by event_slug
    ) x on x.event_slug = e.slug
  );
end $$;

create or replace function public.admin_checkin_lookup(t uuid, p_query text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  role_ pg_catalog.text;
  q pg_catalog.text := trim(coalesce(p_query, ''));
begin
  role_ := public.admin_check(t, array['checkin_desk']);
  if pg_catalog.length(q) < 2 then return '[]'; end if;
  return pg_catalog.jsonb_build_array(
    coalesce((
      select pg_catalog.jsonb_build_object(
        'kind', 'account',
        'id', p.id,
        'exam_code', p.exam_code,
        'name', p.full_name,
        'phone', p.phone,
        'school', p.school,
        'avatar_url', p.avatar_url,
        'registrations', coalesce((
          select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
            'id', r.id, 'event_slug', r.event_slug, 'event', e.name, 'team', r.team_name,
            'status', r.status, 'attended', r.attended, 'id_card_picked', r.id_card_picked,
            'kit_picked', r.kit_picked, 'tshirt_picked', r.tshirt_picked, 'food_token_picked', r.food_token_picked
          ))
          from public.registrations r join public.events e on e.slug = r.event_slug
          where r.user_id = p.id and r.archived_at is null
        ), '[]')
      )
      from public.profiles p join auth.users u on u.id = p.id
      where p.deleted_at is null
        and p.archived_at is null
        and (p.exam_code = q or pg_catalog.lower(u.email) = pg_catalog.lower(q) or public.normalize_phone(p.phone) = public.normalize_phone(q))
    ), 'null'::pg_catalog.jsonb),
    coalesce((
      select pg_catalog.jsonb_build_object(
        'kind', 'walkin',
        'id', w.id,
        'exam_code', w.exam_code,
        'name', w.full_name,
        'phone', w.phone,
        'school', w.school,
        'avatar_url', '',
        'registrations', coalesce((
          select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
            'id', r.id, 'event_slug', r.event_slug, 'event', e.name, 'team', r.team_name,
            'status', r.status, 'attended', r.attended, 'id_card_picked', r.id_card_picked,
            'kit_picked', r.kit_picked, 'tshirt_picked', r.tshirt_picked, 'food_token_picked', r.food_token_picked
          ))
          from public.walk_in_registrations r join public.events e on e.slug = r.event_slug where r.walkin_id = w.id
        ), '[]')
      )
      from public.walk_in_participants w
      where w.deleted_at is null
        and (w.exam_code = q or pg_catalog.lower(w.email) = pg_catalog.lower(q) or public.normalize_phone(w.phone) = public.normalize_phone(q))
    ), 'null'::pg_catalog.jsonb)
  );
end $$;

create or replace function public.admin_lookup_gate_pass(t uuid, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  role_ pg_catalog.text;
  code_ pg_catalog.text := public.normalize_gate_pass_code(p_code);
  rec record;
begin
  role_ := public.admin_check(t, array['checkin_desk', 'finance_admin', 'segment_judge']);
  if pg_catalog.length(code_) < 6 then
    return pg_catalog.jsonb_build_object('found', false, 'reason', 'Enter or scan a valid Gate Pass QR code.');
  end if;

  select
    'account'::pg_catalog.text as kind,
    r.id as registration_id,
    r.gate_pass_code,
    r.gate_pass_issued_at,
    r.gate_pass_used_at,
    r.gate_pass_used_by,
    r.gate_pass_scan_count,
    r.status,
    r.attended,
    r.team_name,
    e.slug as event_slug,
    e.name as event_name,
    e.room_number,
    p.id as participant_id,
    p.exam_code,
    p.full_name,
    p.school,
    p.class,
    p.avatar_url,
    (p.banned_at is not null or p.deleted_at is not null) as blocked,
    p.ban_reason,
    (p.archived_at is not null or r.archived_at is not null) as is_archived,
    coalesce(r.archive_reason, p.archive_reason, '') as archive_reason
  into rec
  from public.registrations r
  join public.events e on e.slug = r.event_slug
  join public.profiles p on p.id = r.user_id
  where r.gate_pass_code = code_;

  if not found then
    select
      'walkin'::pg_catalog.text as kind,
      r.id as registration_id,
      r.gate_pass_code,
      r.gate_pass_issued_at,
      r.gate_pass_used_at,
      r.gate_pass_used_by,
      r.gate_pass_scan_count,
      r.status,
      r.attended,
      r.team_name,
      e.slug as event_slug,
      e.name as event_name,
      e.room_number,
      w.id as participant_id,
      w.exam_code,
      w.full_name,
      w.school,
      w.class,
      ''::pg_catalog.text as avatar_url,
      (w.banned_at is not null or w.deleted_at is not null) as blocked,
      w.ban_reason,
      false as is_archived,
      ''::pg_catalog.text as archive_reason
    into rec
    from public.walk_in_registrations r
    join public.events e on e.slug = r.event_slug
    join public.walk_in_participants w on w.id = r.walkin_id
    where r.gate_pass_code = code_;
  end if;

  if not found then
    return pg_catalog.jsonb_build_object('found', false, 'reason', 'No competition gate pass matches code ' || code_ || '.');
  end if;

  return pg_catalog.jsonb_build_object(
    'found', true,
    'kind', rec.kind,
    'registration_id', rec.registration_id,
    'gate_pass_code', rec.gate_pass_code,
    'gate_pass_issued_at', rec.gate_pass_issued_at,
    'gate_pass_used_at', rec.gate_pass_used_at,
    'gate_pass_used_by', rec.gate_pass_used_by,
    'gate_pass_scan_count', rec.gate_pass_scan_count,
    'already_used', (rec.gate_pass_used_at is not null or rec.gate_pass_scan_count >= 1),
    'archived', rec.is_archived,
    'archive_reason', rec.archive_reason,
    'can_confirm', (not rec.is_archived and not rec.blocked and rec.status <> 'rejected' and rec.gate_pass_used_at is null and rec.gate_pass_scan_count = 0),
    'status', rec.status,
    'attended', rec.attended,
    'team_name', rec.team_name,
    'event_slug', rec.event_slug,
    'event_name', rec.event_name,
    'room_number', rec.room_number,
    'participant', pg_catalog.jsonb_build_object(
      'id', rec.participant_id,
      'exam_code', rec.exam_code,
      'full_name', rec.full_name,
      'school', rec.school,
      'class', rec.class,
      'avatar_url', coalesce(rec.avatar_url, ''),
      'blocked', rec.blocked,
      'archived', rec.is_archived,
      'ban_reason', coalesce(rec.ban_reason, '')
    )
  );
end $$;

create or replace function public.admin_confirm_gate_pass(t uuid, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  role_ pg_catalog.text;
  aid pg_catalog.text;
  code_ pg_catalog.text := public.normalize_gate_pass_code(p_code);
  kind_ pg_catalog.text := 'account';
  rec record;
  used_ts pg_catalog.timestamptz;
begin
  role_ := public.admin_check(t, array['checkin_desk']);
  aid := pg_catalog.current_setting('app.admin_id', true);

  if pg_catalog.length(code_) < 6 then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'INVALID', 'message', 'Invalid gate pass QR code.');
  end if;

  select
    r.id, r.user_id as owner_id, r.gate_pass_code, r.gate_pass_used_at, r.gate_pass_used_by,
    r.gate_pass_scan_count, r.status, r.team_name,
    e.slug as event_slug, e.name as event_name, e.room_number,
    p.exam_code, p.full_name, p.school, p.class, p.avatar_url,
    (p.banned_at is not null or p.deleted_at is not null) as blocked,
    p.ban_reason,
    (p.archived_at is not null or r.archived_at is not null) as is_archived,
    coalesce(r.archive_reason, p.archive_reason, '') as archive_reason
  into rec
  from public.registrations r
  join public.events e on e.slug = r.event_slug
  join public.profiles p on p.id = r.user_id
  where r.gate_pass_code = code_
  for update of r;

  if not found then
    kind_ := 'walkin';
    select
      r.id, r.walkin_id as owner_id, r.gate_pass_code, r.gate_pass_used_at, r.gate_pass_used_by,
      r.gate_pass_scan_count, r.status, r.team_name,
      e.slug as event_slug, e.name as event_name, e.room_number,
      w.exam_code, w.full_name, w.school, w.class, ''::pg_catalog.text as avatar_url,
      (w.banned_at is not null or w.deleted_at is not null) as blocked,
      w.ban_reason,
      false as is_archived,
      ''::pg_catalog.text as archive_reason
    into rec
    from public.walk_in_registrations r
    join public.events e on e.slug = r.event_slug
    join public.walk_in_participants w on w.id = r.walkin_id
    where r.gate_pass_code = code_
    for update of r;
  end if;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', 'Invalid gate pass QR code (' || code_ || ').');
  end if;

  if rec.is_archived then
    return pg_catalog.jsonb_build_object(
      'ok', false, 'code', 'ARCHIVED',
      'message', 'This participant or registration is archived. Entry denied.',
      'gate_pass_code', rec.gate_pass_code,
      'event_name', rec.event_name,
      'archive_reason', rec.archive_reason,
      'participant', pg_catalog.jsonb_build_object('exam_code', rec.exam_code, 'full_name', rec.full_name, 'school', rec.school, 'class', rec.class, 'avatar_url', coalesce(rec.avatar_url, ''))
    );
  end if;

  if rec.blocked then
    return pg_catalog.jsonb_build_object(
      'ok', false, 'code', 'BLOCKED',
      'message', 'Participant account is suspended or deleted. Entry denied.',
      'gate_pass_code', rec.gate_pass_code,
      'event_name', rec.event_name,
      'participant', pg_catalog.jsonb_build_object('exam_code', rec.exam_code, 'full_name', rec.full_name, 'school', rec.school, 'class', rec.class, 'avatar_url', coalesce(rec.avatar_url, ''))
    );
  end if;

  if rec.status = 'rejected' then
    return pg_catalog.jsonb_build_object(
      'ok', false, 'code', 'REJECTED',
      'message', 'This registration was rejected and cannot be used for entry.',
      'gate_pass_code', rec.gate_pass_code,
      'event_name', rec.event_name,
      'status', rec.status,
      'participant', pg_catalog.jsonb_build_object('exam_code', rec.exam_code, 'full_name', rec.full_name, 'school', rec.school, 'class', rec.class, 'avatar_url', coalesce(rec.avatar_url, ''))
    );
  end if;

  if rec.gate_pass_used_at is not null or rec.gate_pass_scan_count >= 1 then
    return pg_catalog.jsonb_build_object(
      'ok', false, 'code', 'ALREADY_USED',
      'message', 'Gate pass already used! This QR pass cannot be used anymore.',
      'gate_pass_code', rec.gate_pass_code,
      'gate_pass_used_at', rec.gate_pass_used_at,
      'gate_pass_used_by', rec.gate_pass_used_by,
      'gate_pass_scan_count', rec.gate_pass_scan_count,
      'status', rec.status,
      'team_name', rec.team_name,
      'event_slug', rec.event_slug,
      'event_name', rec.event_name,
      'room_number', rec.room_number,
      'participant', pg_catalog.jsonb_build_object('exam_code', rec.exam_code, 'full_name', rec.full_name, 'school', rec.school, 'class', rec.class, 'avatar_url', coalesce(rec.avatar_url, ''))
    );
  end if;

  perform pg_catalog.set_config('app.gate_pass_rpc', '1', true);

  if kind_ = 'account' then
    update public.registrations
    set gate_pass_used_at = pg_catalog.now(),
        gate_pass_used_by = aid,
        gate_pass_scan_count = 1,
        attended = true
    where id = rec.id
      and gate_pass_used_at is null
      and gate_pass_scan_count = 0
    returning gate_pass_used_at into used_ts;
  else
    update public.walk_in_registrations
    set gate_pass_used_at = pg_catalog.now(),
        gate_pass_used_by = aid,
        gate_pass_scan_count = 1,
        attended = true
    where id = rec.id
      and gate_pass_used_at is null
      and gate_pass_scan_count = 0
    returning gate_pass_used_at into used_ts;
  end if;

  if not found then
    return pg_catalog.jsonb_build_object(
      'ok', false, 'code', 'ALREADY_USED',
      'message', 'Gate pass was just scanned by another admin and cannot be used anymore.',
      'gate_pass_code', rec.gate_pass_code
    );
  end if;

  if kind_ = 'account' then
    insert into public.user_notifications(user_id, title, body, link)
    values (
      rec.owner_id,
      'Gate pass entry confirmed · ' || rec.event_name,
      'Your single-use gate pass (' || rec.gate_pass_code || ') was scanned at the check-in desk and your entry is confirmed.',
      '#my'
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'code', 'CONFIRMED',
    'message', 'Entry confirmed! This gate pass is now locked and cannot be reused.',
    'kind', kind_,
    'registration_id', rec.id,
    'gate_pass_code', rec.gate_pass_code,
    'gate_pass_used_at', used_ts,
    'gate_pass_used_by', aid,
    'gate_pass_scan_count', 1,
    'attended', true,
    'status', rec.status,
    'team_name', rec.team_name,
    'event_slug', rec.event_slug,
    'event_name', rec.event_name,
    'room_number', rec.room_number,
    'participant', pg_catalog.jsonb_build_object(
      'exam_code', rec.exam_code,
      'full_name', rec.full_name,
      'school', rec.school,
      'class', rec.class,
      'avatar_url', coalesce(rec.avatar_url, '')
    )
  );
end $$;

create or replace function public.admin_gate_pass_history(t uuid, p_limit int default 150)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  role_ pg_catalog.text;
  lim pg_catalog.int4 := greatest(1, least(coalesce(p_limit, 150), 500));
begin
  role_ := public.admin_check(t, array['checkin_desk', 'finance_admin', 'segment_judge']);
  return pg_catalog.jsonb_build_object(
    'stats', (
      select pg_catalog.jsonb_build_object(
        'total', pg_catalog.count(*) filter (where status <> 'rejected'),
        'used', pg_catalog.count(*) filter (where status <> 'rejected' and gate_pass_used_at is not null),
        'active', pg_catalog.count(*) filter (where status <> 'rejected' and gate_pass_used_at is null)
      )
      from (
        select r.status, r.gate_pass_used_at
        from public.registrations r
        join public.profiles p on p.id = r.user_id
        where p.deleted_at is null and p.archived_at is null and r.archived_at is null
        union all
        select r.status, r.gate_pass_used_at
        from public.walk_in_registrations r
        join public.walk_in_participants w on w.id = r.walkin_id
        where w.deleted_at is null
      ) q
    ),
    'rows', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x)), '[]'::pg_catalog.jsonb)
      from (
        select * from (
          select
            'account'::pg_catalog.text as kind,
            r.id as registration_id,
            r.gate_pass_code,
            r.gate_pass_issued_at,
            r.gate_pass_used_at,
            r.gate_pass_used_by,
            r.gate_pass_scan_count,
            r.status,
            r.team_name,
            e.slug as event_slug,
            e.name as event_name,
            p.exam_code,
            p.full_name,
            p.school
          from public.registrations r
          join public.events e on e.slug = r.event_slug
          join public.profiles p on p.id = r.user_id
          where p.deleted_at is null and p.archived_at is null and r.archived_at is null and r.status <> 'rejected'
          union all
          select
            'walkin'::pg_catalog.text as kind,
            r.id as registration_id,
            r.gate_pass_code,
            r.gate_pass_issued_at,
            r.gate_pass_used_at,
            r.gate_pass_used_by,
            r.gate_pass_scan_count,
            r.status,
            r.team_name,
            e.slug as event_slug,
            e.name as event_name,
            w.exam_code,
            w.full_name,
            w.school
          from public.walk_in_registrations r
          join public.events e on e.slug = r.event_slug
          join public.walk_in_participants w on w.id = r.walkin_id
          where w.deleted_at is null and r.status <> 'rejected'
        ) all_passes
        order by gate_pass_used_at desc nulls last, gate_pass_issued_at desc
        limit lim
      ) x
    )
  );
end $$;

create or replace function public.public_results(p_event text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists(select 1 from public.site_config where id = true and results_public)
     or not exists(select 1 from public.events where slug = p_event and results_public) then
    return '[]'::pg_catalog.jsonb;
  end if;
  return (
    with entrants as (
      select p.exam_code, p.full_name, r.score, r.tie_breaker_rank
      from public.registrations r
      join public.profiles p on p.id = r.user_id
      where r.event_slug = p_event
        and r.status = 'approved'
        and r.score is not null
        and r.archived_at is null
        and p.deleted_at is null
        and p.archived_at is null
      union all
      select p.exam_code, p.full_name, r.score, r.tie_breaker_rank
      from public.walk_in_registrations r
      join public.walk_in_participants p on p.id = r.walkin_id
      where r.event_slug = p_event
        and r.status = 'approved'
        and r.score is not null
        and p.deleted_at is null
    ), ranked as (
      select coalesce(tie_breaker_rank, pg_catalog.dense_rank() over (order by score desc)) rank, exam_code, full_name, score
      from entrants
    )
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(q) order by q.rank, q.exam_code), '[]')
    from ranked q
  );
end $$;

create or replace function public.my_ca_referral_counts(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid pg_catalog.uuid := auth.uid();
begin
  if uid is null or not exists(select 1 from public.ca_applications where user_id = uid and ca_code = p_code and status = 'approved') then
    raise exception 'CA code not found';
  end if;
  return (
    select pg_catalog.jsonb_build_object(
      'total_signups', pg_catalog.count(*),
      'confirmed_signups', pg_catalog.count(*) filter (
        where exists(
          select 1 from public.registrations r
          where r.user_id = p.id and r.status = 'approved' and r.archived_at is null
        )
      )
    )
    from public.profiles p
    where p.referred_by_ca = p_code
      and p.deleted_at is null
      and p.archived_at is null
  );
end $$;

create or replace function public.admin_duplicates(t uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
begin
  perform public.admin_check(t, array['super_admin']);
  return (
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('field', field, 'value', value, 'records', records)), '[]')
    from (
      select 'phone' field, pg_catalog.regexp_replace(phone, '\D', '', 'g') value,
        pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind', kind, 'id', id, 'exam_code', exam_code, 'name', name, 'email', email)) records
      from (
        select 'account' kind, p.id, p.exam_code, p.full_name name, p.phone, pg_catalog.lower(u.email) email
        from public.profiles p join auth.users u on u.id = p.id
        where p.deleted_at is null and p.archived_at is null
        union all
        select 'walkin', w.id, w.exam_code, w.full_name, w.phone, pg_catalog.lower(w.email)
        from public.walk_in_participants w where w.deleted_at is null
      ) allp where phone <> '' group by pg_catalog.regexp_replace(phone, '\D', '', 'g') having pg_catalog.count(*) > 1
      union all
      select 'email', pg_catalog.lower(email),
        pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind', kind, 'id', id, 'exam_code', exam_code, 'name', name, 'email', email))
      from (
        select 'account' kind, p.id, p.exam_code, p.full_name name, pg_catalog.lower(u.email) email
        from public.profiles p join auth.users u on u.id = p.id
        where p.deleted_at is null and p.archived_at is null
        union all
        select 'walkin', w.id, w.exam_code, w.full_name, pg_catalog.lower(w.email)
        from public.walk_in_participants w where w.deleted_at is null and w.email <> ''
      ) e group by pg_catalog.lower(email) having pg_catalog.count(*) > 1
      union all
      select 'student_id', pg_catalog.lower(student_id),
        pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind', kind, 'id', id, 'exam_code', exam_code, 'name', name, 'email', email))
      from (
        select 'account' kind, p.id, p.exam_code, p.full_name name, p.student_id, pg_catalog.lower(u.email) email
        from public.profiles p join auth.users u on u.id = p.id
        where p.deleted_at is null and p.archived_at is null and p.student_id <> ''
        union all
        select 'walkin', w.id, w.exam_code, w.full_name, w.student_id, pg_catalog.lower(w.email)
        from public.walk_in_participants w where w.deleted_at is null and w.student_id <> ''
      ) s group by pg_catalog.lower(student_id) having pg_catalog.count(*) > 1
    ) d
  );
end $function$;

create or replace function public.admin_issue_certificate(t uuid, p_recipient uuid, p_kind text, p_type text, p_event text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  nm pg_catalog.text;
  code pg_catalog.text;
  ok pg_catalog.bool := false;
begin
  perform public.admin_check(t, array['super_admin']);
  if p_kind = 'account' then
    select full_name into nm from public.profiles
    where id = p_recipient and deleted_at is null and archived_at is null;
    if p_type = 'participant' then
      select exists(select 1 from public.registrations where user_id = p_recipient and event_slug = p_event and status = 'approved' and attended and archived_at is null) into ok;
    elsif p_type = 'winner' then
      select exists(
        select 1 from public.registrations r
        where r.user_id = p_recipient and r.event_slug = p_event and r.status = 'approved' and r.attended and r.archived_at is null and r.score is not null
          and coalesce(r.tie_breaker_rank, 1
            + (select pg_catalog.count(*) from public.registrations x join public.profiles px on px.id = x.user_id where x.event_slug = r.event_slug and x.status = 'approved' and x.archived_at is null and px.deleted_at is null and px.archived_at is null and x.score > r.score)
            + (select pg_catalog.count(*) from public.walk_in_registrations x join public.walk_in_participants wp on wp.id = x.walkin_id where x.event_slug = r.event_slug and x.status = 'approved' and wp.deleted_at is null and x.score > r.score)
          ) <= 3
      ) into ok;
    elsif p_type = 'volunteer' then
      select exists(select 1 from public.volunteer_applications where user_id = p_recipient and status = 'approved')
          or exists(select 1 from public.volunteers where user_id = p_recipient and status = 'approved') into ok;
    elsif p_type = 'ca' then
      select exists(select 1 from public.ca_applications where user_id = p_recipient and status = 'approved') into ok;
    end if;
  elsif p_kind = 'walkin' then
    select full_name into nm from public.walk_in_participants where id = p_recipient and deleted_at is null;
    if p_type = 'participant' then
      select exists(select 1 from public.walk_in_registrations where walkin_id = p_recipient and event_slug = p_event and status = 'approved' and attended) into ok;
    elsif p_type = 'winner' then
      select exists(
        select 1 from public.walk_in_registrations r
        where r.walkin_id = p_recipient and r.event_slug = p_event and r.status = 'approved' and r.attended and r.score is not null
          and coalesce(r.tie_breaker_rank, 1
            + (select pg_catalog.count(*) from public.registrations x join public.profiles px on px.id = x.user_id where x.event_slug = r.event_slug and x.status = 'approved' and x.archived_at is null and px.deleted_at is null and px.archived_at is null and x.score > r.score)
            + (select pg_catalog.count(*) from public.walk_in_registrations x join public.walk_in_participants wp on wp.id = x.walkin_id where x.event_slug = r.event_slug and x.status = 'approved' and wp.deleted_at is null and x.score > r.score)
          ) <= 3
      ) into ok;
    end if;
  else
    raise exception 'Invalid recipient type';
  end if;
  if nm is null or not ok then raise exception 'Recipient does not meet the certificate eligibility rules'; end if;
  if p_type not in ('participant', 'volunteer', 'ca', 'winner') then raise exception 'Invalid certificate type'; end if;
  code := 'SCPSC-' || pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(pg_catalog.gen_random_uuid()::pg_catalog.text, '-', ''), 1, 16));
  insert into public.certificates(code, recipient_id, walkin_id, recipient_name, recipient_type, event_slug, issued_by)
  values (code, case when p_kind = 'account' then p_recipient end, case when p_kind = 'walkin' then p_recipient end, nm, p_type, nullif(p_event, ''), pg_catalog.current_setting('app.admin_id', true));
  return code;
end $$;

create or replace function public.admin_certificates(t uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.admin_check(t, array['super_admin']);
  return (
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(c) order by c.issued_at desc), '[]')
    from public.certificates c
    left join public.profiles p on p.id = c.recipient_id
    where (c.recipient_id is null or (p.deleted_at is null and p.archived_at is null))
      and (c.event_slug is null or c.recipient_id is null or not exists(
        select 1 from public.registrations r
        where r.user_id = c.recipient_id and r.event_slug = c.event_slug and r.archived_at is not null
      ))
  );
end $$;

create or replace function public.my_certificates()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if exists(select 1 from public.profiles where id = auth.uid() and (deleted_at is not null or archived_at is not null)) then
    return '[]'::pg_catalog.jsonb;
  end if;
  return (
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'code', c.code, 'recipient_name', c.recipient_name, 'recipient_type', c.recipient_type, 'event', e.name, 'issued_at', c.issued_at
    ) order by c.issued_at desc), '[]')
    from public.certificates c
    left join public.events e on e.slug = c.event_slug
    where c.recipient_id = auth.uid()
      and not c.revoked
      and (c.event_slug is null or not exists(
        select 1 from public.registrations r
        where r.user_id = c.recipient_id and r.event_slug = c.event_slug and r.archived_at is not null
      ))
  );
end $$;

create or replace function public.verify_certificate(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when not exists(select 1 from public.site_config where id = true and show_certificate_verification)
      then pg_catalog.jsonb_build_object('valid', false, 'disabled', true)
    when c.id is null
      or (c.recipient_id is not null and (p.id is null or p.deleted_at is not null or p.archived_at is not null))
      or (c.event_slug is not null and c.recipient_id is not null and exists(
        select 1 from public.registrations r
        where r.user_id = c.recipient_id and r.event_slug = c.event_slug and r.archived_at is not null
      ))
      then pg_catalog.jsonb_build_object('valid', false)
    else pg_catalog.jsonb_build_object('valid', not c.revoked, 'revoked', c.revoked, 'code', c.code, 'recipient_name', c.recipient_name, 'recipient_type', c.recipient_type, 'event', e.name, 'issued_at', c.issued_at)
  end
  from (select pg_catalog.upper(trim(p_code)) code) x
  left join public.certificates c on c.code = x.code
  left join public.profiles p on p.id = c.recipient_id
  left join public.events e on e.slug = c.event_slug
$$;

create or replace function public.admin_send_notification(t uuid, p_user uuid, p_filters jsonb, p_title text, p_body text, p_link text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare n pg_catalog.int4;
begin
  perform public.admin_check(t, array['cms_editor']);
  if pg_catalog.length(trim(p_title)) not between 2 and 160 or pg_catalog.length(trim(p_body)) < 2 then
    raise exception 'Enter a notification title and message';
  end if;
  insert into public.user_notifications(user_id, title, body, link)
  select p.id, pg_catalog.left(trim(p_title), 160), pg_catalog.left(trim(p_body), 3000), pg_catalog.left(coalesce(p_link, ''), 500)
  from public.profiles p
  where p.deleted_at is null
    and p.archived_at is null
    and p.banned_at is null
    and (p_user is null or p.id = p_user)
    and (not (p_filters ? 'class') or p.class = (p_filters->>'class')::pg_catalog.int4)
    and (not (p_filters ? 'school') or pg_catalog.lower(p.school) = pg_catalog.lower(p_filters->>'school'))
    and (not (p_filters ? 'event_slug') or exists(
      select 1 from public.registrations r
      where r.user_id = p.id
        and r.archived_at is null
        and r.event_slug = p_filters->>'event_slug'
        and (not (p_filters ? 'status') or r.status = p_filters->>'status')
    ));
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.typing_exam_access()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid pg_catalog.uuid := auth.uid();
  reg public.registrations;
  att public.typing_attempts;
  prof public.profiles;
  cfg public.site_config;
  adm pg_catalog.bool;
  base pg_catalog.jsonb;
begin
  if uid is null then
    return pg_catalog.jsonb_build_object('eligible', false, 'reason', 'Please log in first.');
  end if;

  select * into prof from public.profiles where id = uid;
  if prof.id is null or prof.deleted_at is not null or prof.banned_at is not null or prof.archived_at is not null then
    return pg_catalog.jsonb_build_object('eligible', false, 'reason', 'Your participant account is not active.');
  end if;

  select * into cfg from public.site_config where id;
  adm := exists(select 1 from public.admins where user_id = uid);

  select r.* into reg
  from public.registrations r
  where r.user_id = uid
    and r.archived_at is null
    and r.event_slug in ('speed-typing', 'fast-typing')
    and r.status <> 'rejected'
  order by r.created_at asc
  limit 1;

  select * into att from public.typing_attempts where user_id = uid;

  base := pg_catalog.jsonb_build_object(
    'open', coalesce(cfg.typing_exam_open, false),
    'is_admin', adm,
    'admin_test', adm and not coalesce(cfg.typing_exam_open, false),
    'registered', reg.id is not null,
    'registration_id', reg.id,
    'registration_status', reg.status,
    'duration_seconds', 120,
    'min_accuracy', coalesce(cfg.typing_min_accuracy, 85),
    'error_penalty', coalesce(cfg.typing_error_penalty, 1)
  );

  if att.id is null then
    if not coalesce(cfg.typing_exam_open, false) and not adm then
      return base || pg_catalog.jsonb_build_object('eligible', false, 'closed', true,
        'reason', 'The Fast Typing Exam opens on competition day. Organisers will switch it on when it starts.');
    end if;
    if reg.id is null and not adm then
      return base || pg_catalog.jsonb_build_object('eligible', false, 'need_registration', true,
        'reason', 'Register for Speed Typing first, then come back to this page to take the exam.');
    end if;
  end if;

  return base || pg_catalog.jsonb_build_object(
    'eligible', true,
    'attempt', case when att.id is null then null else pg_catalog.jsonb_build_object(
      'status', att.status,
      'started_at', att.started_at,
      'submitted_at', att.submitted_at,
      'duration_seconds', att.duration_seconds,
      'net_wpm', att.net_wpm,
      'raw_wpm', att.raw_wpm,
      'accuracy', att.accuracy,
      'correct_chars', att.correct_chars,
      'typed_chars', att.typed_chars,
      'errors', att.errors
    ) end
  );
end $$;

create or replace function public.typing_ranked()
returns table(id uuid, errors int, score numeric, qualified boolean, rank int)
language sql
stable
security definer
set search_path = ''
as $$
  with cfg as (
    select coalesce(typing_min_accuracy, 85) ma, coalesce(typing_error_penalty, 1) pen
    from public.site_config where id
  ), b as (
    select a.id, a.status, a.accuracy, a.raw_wpm, a.submitted_at,
      coalesce(a.errors, a.typed_chars - a.correct_chars, 0) errs,
      case when a.status = 'submitted' then
        greatest(0, pg_catalog.round(((coalesce(a.typed_chars, 0) / 5.0)
          - (select pen from cfg) * coalesce(a.errors, a.typed_chars - a.correct_chars, 0))
          / (a.duration_seconds / 60.0), 2))
      end sc,
      (a.status = 'submitted' and coalesce(a.accuracy, 0) >= (select ma from cfg)) q
    from public.typing_attempts a
    join public.profiles p on p.id = a.user_id
    left join public.registrations r on r.id = a.registration_id
    where p.deleted_at is null
      and p.archived_at is null
      and (r.id is null or r.archived_at is null)
  )
  select b.id, b.errs, b.sc, b.q,
    case when b.q then (pg_catalog.row_number() over (
      order by b.q desc, b.sc desc nulls last, b.accuracy desc nulls last, b.raw_wpm desc nulls last, b.submitted_at asc))::int end
  from b;
$$;

create or replace function public.admin_typing_rankings(t uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare cfg public.site_config;
begin
  perform public.admin_check(t, array['segment_judge']);
  select * into cfg from public.site_config where id;
  return pg_catalog.jsonb_build_object(
    'settings', pg_catalog.jsonb_build_object(
      'open', coalesce(cfg.typing_exam_open, false),
      'min_accuracy', coalesce(cfg.typing_min_accuracy, 85),
      'error_penalty', coalesce(cfg.typing_error_penalty, 1)),
    'stats', (
      select pg_catalog.jsonb_build_object(
        'total_attempts', pg_catalog.count(*),
        'submitted', pg_catalog.count(*) filter (where a.status = 'submitted'),
        'in_progress', pg_catalog.count(*) filter (where a.status = 'in_progress'),
        'top_wpm', pg_catalog.max(a.net_wpm),
        'avg_wpm', pg_catalog.round(pg_catalog.avg(a.net_wpm) filter (where a.status = 'submitted'), 2),
        'avg_accuracy', pg_catalog.round(pg_catalog.avg(a.accuracy) filter (where a.status = 'submitted'), 2),
        'flagged', pg_catalog.count(*) filter (where a.tab_switches > 0 or a.paste_attempts > 0 or a.resumes > 0)
      )
      from public.typing_attempts a
      join public.profiles p on p.id = a.user_id
      left join public.registrations r on r.id = a.registration_id
      where p.deleted_at is null and p.archived_at is null and (r.id is null or r.archived_at is null)
    ),
    'rows', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x)), '[]'::pg_catalog.jsonb)
      from (
        select
          rk.rank,
          rk.score,
          rk.errors,
          rk.qualified,
          a.user_id,
          a.registration_id,
          r.status as registration_status,
          p.exam_code,
          p.full_name,
          p.school,
          p.class,
          a.status,
          a.net_wpm,
          a.raw_wpm,
          a.accuracy,
          a.correct_chars,
          a.typed_chars,
          a.duration_seconds,
          a.started_at,
          a.submitted_at,
          a.typed_text,
          a.backspaces,
          a.tab_switches,
          a.paste_attempts,
          a.resumes,
          exists(select 1 from public.admins ad where ad.user_id = a.user_id) as is_admin_test
        from public.typing_attempts a
        join public.typing_ranked() rk on rk.id = a.id
        join public.profiles p on p.id = a.user_id
        left join public.registrations r on r.id = a.registration_id
        where p.deleted_at is null and p.archived_at is null and (r.id is null or r.archived_at is null)
        order by (a.status = 'submitted') desc,
                 rk.qualified desc,
                 rk.score desc nulls last,
                 a.accuracy desc nulls last,
                 a.raw_wpm desc nulls last,
                 a.submitted_at asc nulls last,
                 a.started_at asc
      ) x
    )
  );
end $$;

create or replace function public.admin_cyber_pass_data(t uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings public.cyber_pass_settings;
  v_orders jsonb;
begin
  perform public.admin_check(t, array['finance_admin']);
  select * into v_settings from public.cyber_pass_settings where id = 1;

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id', o.id,
    'user_id', o.user_id,
    'full_name', p.full_name,
    'email', u.email,
    'txn_id', o.txn_id,
    'amount', o.amount,
    'status', o.status,
    'admin_note', o.admin_note,
    'created_at', o.created_at,
    'reviewed_at', o.reviewed_at
  ) order by o.created_at desc), '[]'::jsonb)
  into v_orders
  from public.cyber_pass_orders o
  join auth.users u on u.id = o.user_id
  join public.profiles p on p.id = o.user_id
  where p.deleted_at is null and p.archived_at is null;

  return pg_catalog.jsonb_build_object(
    'settings', pg_catalog.jsonb_build_object(
      'price', v_settings.price,
      'active', v_settings.active,
      'payment_instructions', v_settings.payment_instructions
    ),
    'orders', v_orders
  );
end $$;
revoke all on function public.admin_cyber_pass_data(uuid) from public;
grant execute on function public.admin_cyber_pass_data(uuid) to anon, authenticated;

create or replace function public.admin_lookup_volunteer_pass(t uuid, p_pass_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  code_ pg_catalog.text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_pass_id, '')));
  app record;
begin
  perform public.admin_check(t, array['super_admin', 'checkin_desk', 'volunteer_ca_lead']);
  if code_ like 'VOL-%' then code_ := pg_catalog.substr(code_, 5); end if;
  if pg_catalog.length(code_) < 6 then
    return pg_catalog.jsonb_build_object('found', false, 'reason', 'Enter or scan a valid Volunteer Pass ID.');
  end if;

  select a.pass_id, a.status, a.school_id, a.tshirt_size,
         coalesce(nullif(a.contact_number, ''), a.phone) as contact_number,
         a.is_scpsc_student, a.assigned_department, a.assigned_shift, a.kit_issued,
         p.full_name, p.exam_code, p.school, p.archived_at, p.deleted_at
  into app
  from public.volunteer_applications a
  join public.profiles p on p.id = a.user_id
  where a.pass_id = 'VOL-' || code_ or a.pass_id = code_;

  if not found then
    return pg_catalog.jsonb_build_object('found', false, 'reason', 'No volunteer pass matches ID ' || coalesce(p_pass_id, '') || '.');
  end if;
  if app.archived_at is not null or app.deleted_at is not null then
    return pg_catalog.jsonb_build_object('found', false, 'archived', true, 'reason', 'This volunteer account is archived or deleted.');
  end if;

  return pg_catalog.jsonb_build_object(
    'found', true,
    'pass_id', app.pass_id,
    'full_name', app.full_name,
    'exam_code', app.exam_code,
    'status', app.status,
    'school_id', app.school_id,
    'tshirt_size', app.tshirt_size,
    'contact_number', app.contact_number,
    'school', app.school,
    'is_scpsc_student', app.is_scpsc_student,
    'assigned_department', app.assigned_department,
    'assigned_shift', app.assigned_shift,
    'kit_issued', app.kit_issued
  );
end $$;

create or replace function public.admin_import_marks(t uuid, p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_ pg_catalog.jsonb; code pg_catalog.text; slug pg_catalog.text;
  score_ pg_catalog.numeric; rid pg_catalog.uuid; count_ pg_catalog.int4 := 0; role_ pg_catalog.text;
begin
  role_ := public.admin_check(t, array['segment_judge']);
  if pg_catalog.jsonb_typeof(p_rows) <> 'array' or pg_catalog.jsonb_array_length(p_rows) > 1000 then
    raise exception 'Upload at most 1000 marks';
  end if;
  for row_ in select value from pg_catalog.jsonb_array_elements(p_rows) loop
    code := trim(row_->>'exam_code');
    slug := trim(row_->>'event_slug');
    score_ := (row_->>'score')::pg_catalog.numeric;
    if score_ < 0 or pg_catalog.length(code) <> 6 then raise exception 'Invalid mark row'; end if;
    perform e.slug from public.events e where e.slug = slug and not e.scores_locked for share;
    if not found then raise exception 'Invalid or frozen mark row'; end if;
    select r.id into rid
    from public.registrations r
    join public.profiles p on p.id = r.user_id
    where p.exam_code = code
      and p.deleted_at is null
      and p.archived_at is null
      and r.archived_at is null
      and r.event_slug = slug
      and r.status <> 'rejected';
    if rid is not null then
      update public.registrations set score = score_ where id = rid;
    else
      select r.id into rid
      from public.walk_in_registrations r
      join public.walk_in_participants p on p.id = r.walkin_id
      where p.exam_code = code and p.deleted_at is null and r.event_slug = slug and r.status <> 'rejected';
      if rid is null then raise exception 'Participant or registration missing for %', code; end if;
      update public.walk_in_registrations set score = score_ where id = rid;
    end if;
    count_ := count_ + 1;
  end loop;
  return pg_catalog.jsonb_build_object('updated', count_);
end $$;

create or replace function public.admin_tiebreak(t uuid, p_registration uuid, p_rank integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  score_ pg_catalog.numeric; slug_ pg_catalog.text; n pg_catalog.int4; kind_ pg_catalog.text := 'account';
begin
  perform public.admin_check(t, array['super_admin']);
  if p_rank is not null and p_rank not between 1 and 100000 then raise exception 'Rank override must be positive'; end if;
  select r.score, r.event_slug into score_, slug_
  from public.registrations r
  join public.profiles p on p.id = r.user_id
  where r.id = p_registration and r.archived_at is null and p.deleted_at is null and p.archived_at is null;
  if not found then
    kind_ := 'walkin';
    select score, event_slug into score_, slug_ from public.walk_in_registrations where id = p_registration;
  end if;
  if slug_ is null then raise exception 'Registration not found'; end if;
  if p_rank is not null then
    select pg_catalog.count(*) into n from (
      select r.score from public.registrations r join public.profiles p on p.id = r.user_id
      where r.event_slug = slug_ and r.status <> 'rejected' and r.archived_at is null and p.deleted_at is null and p.archived_at is null
      union all
      select r.score from public.walk_in_registrations r join public.walk_in_participants w on w.id = r.walkin_id
      where r.event_slug = slug_ and r.status <> 'rejected' and w.deleted_at is null
    ) q where q.score = score_;
    if score_ is null or n < 2 then raise exception 'Tie-break order is available only for matching scores'; end if;
  end if;
  if kind_ = 'account' then
    update public.registrations set tie_breaker_rank = p_rank where id = p_registration;
  else
    update public.walk_in_registrations set tie_breaker_rank = p_rank where id = p_registration;
  end if;
end $$;

create or replace function public.admin_update_team(t uuid, p_registration uuid, p_leader uuid, p_team text, p_emails text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  slug pg_catalog.text; mn pg_catalog.int4; mx pg_catalog.int4;
  lead_email pg_catalog.text; normalized pg_catalog.text[];
  lead_name pg_catalog.text; lead_phone pg_catalog.text; old_leader pg_catalog.uuid; name_count pg_catalog.int4;
begin
  perform public.admin_check(t, array['super_admin']);
  select r.event_slug, e.team_min, e.team_max, r.user_id, pg_catalog.cardinality(r.member_names)
  into slug, mn, mx, old_leader, name_count
  from public.registrations r
  join public.events e on e.slug = r.event_slug
  where r.id = p_registration and r.archived_at is null
  for update of r;
  if slug is null or not exists(select 1 from public.profiles where id = p_leader and banned_at is null and deleted_at is null and archived_at is null) then
    raise exception 'Registration or team leader unavailable';
  end if;
  select pg_catalog.lower(email) into lead_email from auth.users where id = p_leader;
  select full_name, phone into lead_name, lead_phone from public.profiles where id = p_leader;
  select pg_catalog.array_agg(distinct pg_catalog.lower(pg_catalog.btrim(x))) into normalized
  from pg_catalog.unnest(coalesce(p_emails, '{}') || array[lead_email]) x where pg_catalog.btrim(x) <> '';
  if name_count >= 1 then
    if name_count < mn or name_count > mx then raise exception 'Roster must match segment team size'; end if;
  elsif pg_catalog.cardinality(normalized) < mn or pg_catalog.cardinality(normalized) > mx then
    raise exception 'Roster must match segment team size';
  end if;
  update public.registrations set
    user_id = p_leader,
    team_name = pg_catalog.left(coalesce(p_team, ''), 80),
    leader_email = case when p_leader <> old_leader then lead_email else leader_email end,
    leader_phone = case when p_leader <> old_leader then lead_phone else leader_phone end,
    participant_name = case when p_leader <> old_leader then coalesce(lead_name, participant_name) else participant_name end,
    member_names = case when p_leader <> old_leader and cardinality(member_names) >= 1
      then array[lead_name] || member_names[2:cardinality(member_names)]
      else member_names end
  where id = p_registration;
  delete from public.members where registration_id = p_registration;
  insert into public.members(registration_id, event_slug, email) select p_registration, slug, x from pg_catalog.unnest(normalized) x;
end $$;

create or replace function public.admin_bulk_registration_status(t uuid, p_ids uuid[], p_status text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare n pg_catalog.int4;
begin
  perform public.admin_check(t, array['finance_admin']);
  if p_status not in ('approved', 'rejected') or pg_catalog.cardinality(p_ids) > 1000 then
    raise exception 'Invalid bulk review request';
  end if;
  update public.registrations r
  set status = p_status
  from public.profiles p
  where r.id = any(p_ids)
    and r.status = 'pending'
    and r.archived_at is null
    and p.id = r.user_id
    and p.deleted_at is null
    and p.archived_at is null;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.admin_review_payment(t uuid, p_registration uuid, p_action text, p_reason text, p_amount numeric default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare aid pg_catalog.text;
begin
  aid := public.admin_check(t, array['finance_admin']);
  if p_action not in ('approved', 'rejected', 'waived', 'refund_logged') then raise exception 'Invalid payment action'; end if;
  if p_action in ('rejected', 'waived', 'refund_logged') and pg_catalog.length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Enter a reason'; end if;
  if p_amount is not null and p_amount < 0 then raise exception 'Amount cannot be negative'; end if;
  if p_action = 'refund_logged' and coalesce(p_amount, 0) <= 0 then raise exception 'Enter a refund amount greater than zero'; end if;
  if exists(
    select 1 from public.registrations r join public.profiles p on p.id = r.user_id
    where r.id = p_registration and (r.archived_at is not null or p.archived_at is not null)
  ) then
    raise exception 'This registration is archived';
  end if;
  if p_action in ('approved', 'rejected') then
    update public.registrations set status = p_action, admin_note = coalesce(p_reason, '') where id = p_registration and status = 'pending' and archived_at is null;
  elsif p_action = 'waived' then
    update public.registrations set status = 'approved', payment_amount_bdt = 0, admin_note = 'Fee waived: ' || p_reason where id = p_registration and status = 'pending' and archived_at is null;
  elsif p_action = 'refund_logged' and not exists(
    select 1 from public.registrations r join public.events e on e.slug = r.event_slug
    where r.id = p_registration and r.status = 'approved' and r.archived_at is null
      and coalesce(r.admin_note, '') not like 'Fee waived:%'
      and coalesce(r.payment_amount_bdt, e.fee, 0) - coalesce((select pg_catalog.sum(l.amount_bdt) from public.payment_review_log l where l.registration_id = r.id and l.action = 'refund_logged'), 0) >= p_amount
  ) then
    raise exception 'Refund exceeds the remaining amount collected, or registration is not approved';
  end if;
  if not found and p_action <> 'refund_logged' then raise exception 'Registration not found'; end if;
  insert into public.payment_review_log(registration_id, admin_id, action, reason, amount_bdt)
  values (p_registration, aid, p_action, coalesce(p_reason, ''), p_amount);
end $$;

create or replace function public.admin_backup(t uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.admin_check(t, array['super_admin']);
  return pg_catalog.jsonb_build_object(
    'exported_at', pg_catalog.now(),
    'profiles', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(p)), '[]') from public.profiles p where p.deleted_at is null and p.archived_at is null),
    'registrations', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(r)), '[]') from public.registrations r join public.profiles p on p.id = r.user_id where r.archived_at is null and p.deleted_at is null and p.archived_at is null),
    'members', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(m)), '[]') from public.members m join public.registrations r on r.id = m.registration_id join public.profiles p on p.id = r.user_id where r.archived_at is null and p.deleted_at is null and p.archived_at is null),
    'events', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(e)), '[]') from public.events e),
    'volunteers', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(v)), '[]') from public.volunteer_applications v join public.profiles p on p.id = v.user_id where p.deleted_at is null and p.archived_at is null),
    'campus_ambassadors', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(a)), '[]') from public.ca_applications a join public.profiles p on p.id = a.user_id where p.deleted_at is null and p.archived_at is null),
    'walkins', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(w)), '[]') from public.walk_in_participants w where w.deleted_at is null),
    'walkin_registrations', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(w)), '[]') from public.walk_in_registrations w),
    'schedule', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(s)), '[]') from public.schedule_slots s),
    'sponsors', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(s)), '[]') from public.sponsors s),
    'faqs', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(f)), '[]') from public.faqs f),
    'notices', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(n)), '[]') from public.notices n),
    'site_content', (select pg_catalog.to_jsonb(c) from public.site_content c),
    'payments', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x)), '[]') from public.payment_review_log x),
    'promo_codes', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x)), '[]') from public.promo_codes x),
    'certificates', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x)), '[]') from public.certificates x left join public.profiles p on p.id = x.recipient_id where x.recipient_id is null or (p.deleted_at is null and p.archived_at is null)),
    'support_tickets', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x)), '[]') from public.support_tickets x),
    'audit_logs', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x)), '[]') from public.audit_logs x)
  );
end $$;

notify pgrst, 'reload schema';
