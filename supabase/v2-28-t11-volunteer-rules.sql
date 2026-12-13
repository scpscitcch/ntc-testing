-- v2-28 (Phase D, T11): Volunteer application & participation rules, 3-scan volunteer pass, and finance refund queue
-- Run after v2-27-t10-per-person-passes.sql in the Supabase SQL Editor.
-- Idempotent (CREATE OR REPLACE / IF NOT EXISTS).

-- ---------------------------------------------------------------------------
-- 1. Cyber Pass archive columns + exclusion across helpers and triggers
-- ---------------------------------------------------------------------------
alter table public.cyber_pass_orders
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by text,
  add column if not exists archive_reason text not null default '';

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
      and o.archived_at is null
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
    'id', o.id,
    'status', case when o.archived_at is not null then 'archived' else o.status end,
    'archived_at', o.archived_at,
    'archive_reason', coalesce(o.archive_reason, ''),
    'txn_id', o.txn_id,
    'amount', o.amount,
    'created_at', o.created_at,
    'reviewed_at', o.reviewed_at,
    'admin_note', o.admin_note
  ) end
  from (select auth.uid() as uid) u
  left join public.profiles p on p.id = u.uid
  left join public.cyber_pass_orders o on o.user_id = u.uid
$$;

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
  where o.archived_at is null
    and p.deleted_at is null
    and p.archived_at is null;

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

create or replace function public.admin_cyber_pass_update(t uuid, p_order uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin pg_catalog.text;
begin
  perform public.admin_check(t, array['finance_admin']);
  v_admin := pg_catalog.current_setting('app.admin_id', true);
  if p_status not in ('approved', 'rejected') then
    raise exception 'Invalid Cyber Pass decision';
  end if;
  update public.cyber_pass_orders
  set status = p_status,
      reviewed_by = coalesce(nullif(v_admin, ''), 'admin'),
      reviewed_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  where id = p_order
    and archived_at is null;
  if not found then
    raise exception 'Cyber Pass order not found or archived';
  end if;
end $$;
revoke all on function public.admin_cyber_pass_update(uuid, uuid, text) from public;
grant execute on function public.admin_cyber_pass_update(uuid, uuid, text) to anon, authenticated;

create or replace function public.require_cyber_pass_for_quiz()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.event_slug in ('it-olympiad','quiz-marvel-dc','quiz-anime','quiz-gaming')
     and not exists(
       select 1 from public.cyber_pass_orders o
       where o.user_id = new.user_id
         and o.status = 'approved'
         and o.archived_at is null
     ) then
    raise exception 'An approved Cyber Pass is required for this quiz';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Refund queue table (for Finance Admin reconciliation)
-- ---------------------------------------------------------------------------
create table if not exists public.refund_queue (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  registration_id uuid references public.registrations(id) on delete set null,
  cyber_pass_order_id uuid references public.cyber_pass_orders(id) on delete set null,
  item_label text not null default '',
  amount_bdt numeric(10,2) not null check (amount_bdt > 0),
  payment_method text not null check (payment_method in ('online', 'cash')),
  receipt_or_txn text not null default '',
  reason text not null default '',
  status text not null default 'pending' check (status in ('pending', 'refunded', 'waived', 'dismissed')),
  created_by text not null default '',
  resolved_by text,
  resolved_at timestamptz,
  note text not null default '',
  created_at timestamptz not null default pg_catalog.now()
);

create unique index if not exists refund_queue_pending_reg_key
  on public.refund_queue(registration_id)
  where registration_id is not null and status = 'pending';

create unique index if not exists refund_queue_pending_cp_key
  on public.refund_queue(cyber_pass_order_id)
  where cyber_pass_order_id is not null and status = 'pending';

create index if not exists refund_queue_status_created_idx
  on public.refund_queue(status, created_at asc);

alter table public.refund_queue enable row level security;
revoke all on public.refund_queue from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Volunteer eligibility rules across registrations, Cyber Pass & legacy trigger
--    Pending/shortlisted applicants CAN register; ONLY approved volunteers are blocked.
-- ---------------------------------------------------------------------------
create or replace function public.volunteer_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'approved' and exists(
    select 1
    from public.members m
    join public.registrations r on r.id = m.registration_id
    join auth.users u on pg_catalog.lower(u.email) = m.email
    where u.id = new.user_id
      and r.status <> 'rejected'
      and r.archived_at is null
  ) then
    raise exception 'Archive existing registrations before approving volunteer status';
  end if;
  return new;
end $$;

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
  if pg_catalog.length(trim(coalesce(p_txn, ''))) < 4 or pg_catalog.length(trim(p_txn)) > 80 then
    raise exception 'Enter a valid payment transaction ID';
  end if;

  select * into v_settings from public.cyber_pass_settings where id = 1;
  if not coalesce(v_settings.active, false) then
    raise exception 'Cyber Pass purchases are currently paused';
  end if;

  select * into v_order from public.cyber_pass_orders where user_id = v_user;
  if v_order.status = 'approved' and v_order.archived_at is null then
    raise exception 'Your Cyber Pass is already active';
  end if;
  if exists(select 1 from public.cyber_pass_orders where txn_id = trim(p_txn) and user_id <> v_user) then
    raise exception 'This transaction ID has already been submitted';
  end if;

  insert into public.cyber_pass_orders(user_id, txn_id, amount, status, admin_note, reviewed_by, reviewed_at, archived_at, archived_by, archive_reason)
  values (v_user, trim(p_txn), v_settings.price, 'pending', '', null, null, null, null, '')
  on conflict (user_id) do update
    set txn_id = excluded.txn_id,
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

  return pg_catalog.jsonb_build_object('id', v_order.id, 'status', v_order.status, 'amount', v_order.amount);
exception
  when unique_violation then
    raise exception 'This transaction ID has already been submitted';
end $$;

-- ---------------------------------------------------------------------------
-- 4. Volunteer approval: archive active registrations & Cyber Pass, queue refunds
-- ---------------------------------------------------------------------------
create or replace function public.admin_update_volunteer(
  t uuid,
  p_id uuid,
  p_status text,
  p_note text,
  p_department text,
  p_shift text,
  p_kit boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  aid pg_catalog.text;
  pid pg_catalog.text;
  v_prev_status pg_catalog.text;
  v_reg record;
  v_cp public.cyber_pass_orders;
  v_archived_regs pg_catalog.int4 := 0;
  v_queued_refunds pg_catalog.int4 := 0;
  v_cp_archived pg_catalog.bool := false;
  v_method pg_catalog.text;
begin
  perform public.admin_check(t, array['volunteer_ca_lead']);
  aid := pg_catalog.current_setting('app.admin_id', true);

  if p_status not in ('pending', 'shortlisted', 'approved', 'rejected', 'revoked') then
    raise exception 'Invalid application status';
  end if;
  if coalesce(p_department, '') not in ('', 'Logistics', 'Media', 'Tech', 'Hospitality', 'Registration Desk') then
    raise exception 'Invalid department';
  end if;

  select status, pass_id into v_prev_status, pid
  from public.volunteer_applications
  where user_id = p_id
  for update;
  if not found then
    raise exception 'Volunteer application not found';
  end if;

  if p_status = 'approved' and pid is null then
    loop
      pid := 'VOL-' || pg_catalog.upper(pg_catalog.encode(extensions.gen_random_bytes(12), 'hex'));
      exit when not exists(select 1 from public.volunteer_applications where pass_id = pid);
    end loop;
  end if;

  update public.volunteer_applications
  set status = p_status,
      admin_note = coalesce(p_note, ''),
      assigned_department = nullif(p_department, ''),
      assigned_shift = nullif(p_shift, ''),
      kit_issued = coalesce(p_kit, false),
      pass_id = case when p_status = 'approved' then coalesce(pass_id, pid) else pass_id end,
      updated_at = pg_catalog.now()
  where user_id = p_id;

  if p_status = 'approved' then
    -- Archive all non-archived competition registrations for this user and queue paid non-waived ones for refund
    for v_reg in
      select r.*, e.name as event_name
      from public.registrations r
      join public.events e on e.slug = r.event_slug
      where r.user_id = p_id
        and r.archived_at is null
      for update of r
    loop
      update public.registrations
      set archived_at = pg_catalog.now(),
          archived_by = aid,
          archive_reason = 'Approved as volunteer'
      where id = v_reg.id;

      v_archived_regs := v_archived_regs + 1;

      if coalesce(v_reg.payment_amount_bdt, 0) > 0
         and v_reg.status <> 'rejected'
         and not exists(
           select 1 from public.payment_review_log l
           where l.registration_id = v_reg.id and l.action = 'waived'
         )
         and not exists(
           select 1 from public.refund_queue rq
           where rq.registration_id = v_reg.id
             and rq.status in ('pending', 'refunded')
         ) then
        v_method := case when coalesce(v_reg.txn_id, '') ~* '^(cash|booth)' then 'cash' else 'online' end;
        insert into public.refund_queue(
          user_id, registration_id, item_label, amount_bdt, payment_method,
          receipt_or_txn, reason, status, created_by
        )
        values (
          p_id,
          v_reg.id,
          coalesce(v_reg.event_name, v_reg.event_slug),
          v_reg.payment_amount_bdt,
          v_method,
          coalesce(v_reg.txn_id, ''),
          'Approved as volunteer',
          'pending',
          coalesce(nullif(aid, ''), 'volunteer_ca_lead')
        );
        v_queued_refunds := v_queued_refunds + 1;
      end if;
    end loop;

    -- Archive Cyber Pass order if present and non-archived; queue approved paid Cyber Pass for refund
    select * into v_cp
    from public.cyber_pass_orders
    where user_id = p_id
      and archived_at is null
    for update;

    if found then
      update public.cyber_pass_orders
      set archived_at = pg_catalog.now(),
          archived_by = aid,
          archive_reason = 'Approved as volunteer',
          updated_at = pg_catalog.now()
      where id = v_cp.id;

      v_cp_archived := true;

      if v_cp.status = 'approved'
         and coalesce(v_cp.amount, 0) > 0
         and not exists(
           select 1 from public.refund_queue rq
           where rq.cyber_pass_order_id = v_cp.id
             and rq.status in ('pending', 'refunded')
         ) then
        insert into public.refund_queue(
          user_id, cyber_pass_order_id, item_label, amount_bdt, payment_method,
          receipt_or_txn, reason, status, created_by
        )
        values (
          p_id,
          v_cp.id,
          'Cyber Pass',
          v_cp.amount,
          'online',
          coalesce(v_cp.txn_id, ''),
          'Approved as volunteer',
          'pending',
          coalesce(nullif(aid, ''), 'volunteer_ca_lead')
        );
        v_queued_refunds := v_queued_refunds + 1;
      end if;
    end if;

    insert into public.user_notifications(user_id, title, body, link)
    values (
      p_id,
      'Volunteer application approved!',
      'Your Volunteer Gate Pass (' || coalesce(pid, '') || ') is ready in your profile.'
      || case when v_archived_regs > 0 or v_cp_archived then ' Any prior competition registrations or Cyber Pass were archived' || case when v_queued_refunds > 0 then ' and queued for refund.' else '.' end else '' end,
      '#my'
    );
  end if;

  insert into public.audit_logs(admin_id, action, table_name, record_id, old_data, new_data)
  values (
    coalesce(nullif(aid, ''), 'volunteer_ca_lead'),
    'UPDATE',
    'volunteer_applications',
    p_id::pg_catalog.text,
    pg_catalog.jsonb_build_object('status', v_prev_status),
    pg_catalog.jsonb_build_object(
      'status', p_status,
      'pass_id', pid,
      'archived_registrations', v_archived_regs,
      'cyber_pass_archived', v_cp_archived,
      'refunds_queued', v_queued_refunds
    )
  );
end $$;

-- ---------------------------------------------------------------------------
-- 5. Volunteer pass: max 3 scans total, max 1 scan per Asia/Dhaka day
-- ---------------------------------------------------------------------------
create or replace function public.my_volunteer_pass()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid pg_catalog.uuid := auth.uid();
  v_today pg_catalog.date := (pg_catalog.now() at time zone 'Asia/Dhaka')::pg_catalog.date;
  app record;
  v_scans pg_catalog.jsonb;
  v_today_scan pg_catalog.jsonb;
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

  select coalesce(pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'scan_date', s.scan_date,
      'scanned_at', s.scanned_at,
      'scanned_by', s.scanned_by
    ) order by s.scan_date desc, s.scanned_at desc
  ), '[]'::pg_catalog.jsonb)
  into v_scans
  from public.gate_pass_scans s
  where s.pass_kind = 'volunteer'
    and s.user_id = uid;

  select pg_catalog.jsonb_build_object(
    'scan_date', s.scan_date,
    'scanned_at', s.scanned_at,
    'scanned_by', s.scanned_by
  )
  into v_today_scan
  from public.gate_pass_scans s
  where s.pass_kind = 'volunteer'
    and s.user_id = uid
    and s.scan_date = v_today
  limit 1;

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
    'kit_issued', app.kit_issued,
    'today_dhaka', v_today,
    'scanned_today', (v_today_scan is not null),
    'today_scan', v_today_scan,
    'total_scans', pg_catalog.jsonb_array_length(v_scans),
    'max_scans', 3,
    'scans', v_scans
  );
end $$;

create or replace function public.admin_lookup_volunteer_pass(t uuid, p_pass_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  code_ pg_catalog.text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_pass_id, '')));
  v_today pg_catalog.date := (pg_catalog.now() at time zone 'Asia/Dhaka')::pg_catalog.date;
  app record;
  v_scans pg_catalog.jsonb;
  v_today_scan pg_catalog.jsonb;
  v_total_scans pg_catalog.int4 := 0;
  v_blocked pg_catalog.bool := false;
  v_archived pg_catalog.bool := false;
begin
  perform public.admin_check(t, array['super_admin', 'checkin_desk', 'volunteer_ca_lead']);
  if code_ like 'VOL-%' then code_ := pg_catalog.substr(code_, 5); end if;
  if pg_catalog.length(code_) < 6 then
    return pg_catalog.jsonb_build_object('found', false, 'reason', 'Enter or scan a valid Volunteer Pass ID.');
  end if;

  select a.user_id, a.pass_id, a.status, a.school_id, a.tshirt_size,
         coalesce(nullif(a.contact_number, ''), a.phone) as contact_number,
         a.is_scpsc_student, a.assigned_department, a.assigned_shift, a.kit_issued,
         p.full_name, p.exam_code, p.school, p.class, p.avatar_url,
         p.archived_at, p.deleted_at, p.banned_at, p.ban_reason
  into app
  from public.volunteer_applications a
  join public.profiles p on p.id = a.user_id
  where a.pass_id = 'VOL-' || code_ or a.pass_id = code_;

  if not found then
    return pg_catalog.jsonb_build_object('found', false, 'reason', 'No volunteer pass matches ID ' || coalesce(p_pass_id, '') || '.');
  end if;

  v_archived := (app.archived_at is not null);
  v_blocked := (app.banned_at is not null or app.deleted_at is not null);

  select coalesce(pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'scan_date', s.scan_date,
      'scanned_at', s.scanned_at,
      'scanned_by', s.scanned_by
    ) order by s.scan_date desc, s.scanned_at desc
  ), '[]'::pg_catalog.jsonb)
  into v_scans
  from public.gate_pass_scans s
  where s.pass_kind = 'volunteer'
    and s.user_id = app.user_id;

  select pg_catalog.jsonb_build_object(
    'scan_date', s.scan_date,
    'scanned_at', s.scanned_at,
    'scanned_by', s.scanned_by
  )
  into v_today_scan
  from public.gate_pass_scans s
  where s.pass_kind = 'volunteer'
    and s.user_id = app.user_id
    and s.scan_date = v_today
  limit 1;

  v_total_scans := pg_catalog.jsonb_array_length(v_scans);

  return pg_catalog.jsonb_build_object(
    'found', true,
    'kind', 'volunteer',
    'pass_kind', 'volunteer',
    'pass_id', app.pass_id,
    'gate_pass_code', app.pass_id,
    'full_name', app.full_name,
    'exam_code', app.exam_code,
    'status', app.status,
    'school_id', app.school_id,
    'tshirt_size', app.tshirt_size,
    'contact_number', app.contact_number,
    'school', app.school,
    'is_scpsc_student', app.is_scpsc_student,
    'assigned_department', app.assigned_department,
    'department', app.assigned_department,
    'assigned_shift', app.assigned_shift,
    'kit_issued', app.kit_issued,
    'archived', v_archived,
    'blocked', v_blocked,
    'today_dhaka', v_today,
    'scanned_today', (v_today_scan is not null),
    'already_used', (v_today_scan is not null),
    'today_scan', v_today_scan,
    'gate_pass_used_at', v_today_scan->>'scanned_at',
    'gate_pass_used_by', v_today_scan->>'scanned_by',
    'total_scans', v_total_scans,
    'max_scans', 3,
    'volunteer_limit_reached', (v_total_scans >= 3),
    'scans', v_scans,
    'can_confirm', (not v_archived and not v_blocked and app.status = 'approved' and v_total_scans < 3 and v_today_scan is null),
    'participant', pg_catalog.jsonb_build_object(
      'id', app.user_id,
      'exam_code', app.exam_code,
      'full_name', app.full_name,
      'school', app.school,
      'class', app.class,
      'avatar_url', coalesce(app.avatar_url, ''),
      'blocked', v_blocked,
      'archived', v_archived,
      'ban_reason', coalesce(app.ban_reason, '')
    )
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
  v_today pg_catalog.date := (pg_catalog.now() at time zone 'Asia/Dhaka')::pg_catalog.date;
  p_rec public.profiles;
  v_legacy pg_catalog.bool := false;
  v_email pg_catalog.text;
  v_segments pg_catalog.jsonb;
  v_scans pg_catalog.jsonb;
  v_today_scan pg_catalog.jsonb;
  v_blocked pg_catalog.bool := false;
  v_archived pg_catalog.bool := false;
  v_seg_count pg_catalog.int4 := 0;
  rec record;
begin
  role_ := public.admin_check(t, array['checkin_desk', 'finance_admin', 'segment_judge']);
  if pg_catalog.length(code_) < 6 then
    return pg_catalog.jsonb_build_object('found', false, 'reason', 'Enter or scan a valid Gate Pass QR code.');
  end if;

  if code_ like 'VOL-%' then
    return public.admin_lookup_volunteer_pass(t, code_);
  end if;

  -- 1) Canonical per-person gate pass lookup
  select * into p_rec
  from public.profiles p
  where p.gate_pass_code = code_;

  -- 2) Legacy per-registration GP- code fallback (Q2: resolve to personal pass)
  if p_rec.id is null then
    select p.*
    into p_rec
    from public.registrations r
    join public.profiles p on p.id = r.user_id
    where r.gate_pass_code = code_
    limit 1;
    if p_rec.id is not null then
      v_legacy := true;
    end if;
  end if;

  if p_rec.id is not null then
    v_blocked := (p_rec.banned_at is not null or p_rec.deleted_at is not null);
    v_archived := (p_rec.archived_at is not null);
    select pg_catalog.lower(u.email) into v_email from auth.users u where u.id = p_rec.id;

    select coalesce(pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', r.id,
        'event_slug', r.event_slug,
        'event_name', e.name,
        'room_number', e.room_number,
        'team_name', r.team_name,
        'status', r.status,
        'attended', r.attended
      ) order by e.name
    ), '[]'::pg_catalog.jsonb)
    into v_segments
    from public.registrations r
    join public.events e on e.slug = r.event_slug
    join public.profiles lead on lead.id = r.user_id
    where r.archived_at is null
      and r.status <> 'rejected'
      and lead.deleted_at is null
      and lead.archived_at is null
      and (
        r.user_id = p_rec.id
        or (v_email is not null and exists(
          select 1 from public.members m
          where m.registration_id = r.id and pg_catalog.lower(m.email) = v_email
        ))
      );

    v_seg_count := pg_catalog.jsonb_array_length(v_segments);

    select coalesce(pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'scan_date', s.scan_date,
        'scanned_at', s.scanned_at,
        'scanned_by', s.scanned_by
      ) order by s.scan_date desc, s.scanned_at desc
    ), '[]'::pg_catalog.jsonb)
    into v_scans
    from public.gate_pass_scans s
    where s.pass_kind = 'participant'
      and s.user_id = p_rec.id;

    select pg_catalog.jsonb_build_object(
      'scan_date', s.scan_date,
      'scanned_at', s.scanned_at,
      'scanned_by', s.scanned_by
    )
    into v_today_scan
    from public.gate_pass_scans s
    where s.pass_kind = 'participant'
      and s.user_id = p_rec.id
      and s.scan_date = v_today
    limit 1;

    return pg_catalog.jsonb_build_object(
      'found', true,
      'kind', 'account',
      'pass_kind', 'participant',
      'gate_pass_code', p_rec.gate_pass_code,
      'gate_pass_issued_at', p_rec.gate_pass_issued_at,
      'legacy_reissued', v_legacy,
      'legacy_code', case when v_legacy then code_ else null end,
      'today_dhaka', v_today,
      'scanned_today', (v_today_scan is not null),
      'today_scan', v_today_scan,
      'gate_pass_used_at', v_today_scan->>'scanned_at',
      'gate_pass_used_by', v_today_scan->>'scanned_by',
      'total_scans', pg_catalog.jsonb_array_length(v_scans),
      'scans', v_scans,
      'already_used', (v_today_scan is not null),
      'archived', v_archived,
      'archive_reason', coalesce(p_rec.archive_reason, ''),
      'no_active_registrations', (v_seg_count = 0),
      'can_confirm', (not v_archived and not v_blocked and v_seg_count > 0 and v_today_scan is null),
      'segments', v_segments,
      'status', case when v_seg_count = 0 then 'none' when exists(select 1 from pg_catalog.jsonb_array_elements(v_segments) x where x->>'status' = 'approved') then 'approved' else 'pending' end,
      'event_name', (select pg_catalog.string_agg(x->>'event_name', ', ') from pg_catalog.jsonb_array_elements(v_segments) x),
      'participant', pg_catalog.jsonb_build_object(
        'id', p_rec.id,
        'exam_code', p_rec.exam_code,
        'full_name', p_rec.full_name,
        'school', p_rec.school,
        'class', p_rec.class,
        'avatar_url', coalesce(p_rec.avatar_url, ''),
        'blocked', v_blocked,
        'archived', v_archived,
        'ban_reason', coalesce(p_rec.ban_reason, '')
      )
    );
  end if;

  -- 3) Legacy walk-in pass lookup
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
    w.ban_reason
  into rec
  from public.walk_in_registrations r
  join public.events e on e.slug = r.event_slug
  join public.walk_in_participants w on w.id = r.walkin_id
  where r.gate_pass_code = code_;

  if not found then
    return pg_catalog.jsonb_build_object('found', false, 'reason', 'No competition or volunteer pass matches code ' || code_ || '.');
  end if;

  return pg_catalog.jsonb_build_object(
    'found', true,
    'kind', rec.kind,
    'pass_kind', 'walkin',
    'registration_id', rec.registration_id,
    'gate_pass_code', rec.gate_pass_code,
    'gate_pass_issued_at', rec.gate_pass_issued_at,
    'gate_pass_used_at', rec.gate_pass_used_at,
    'gate_pass_used_by', rec.gate_pass_used_by,
    'gate_pass_scan_count', rec.gate_pass_scan_count,
    'scanned_today', (rec.gate_pass_used_at is not null or rec.gate_pass_scan_count >= 1),
    'already_used', (rec.gate_pass_used_at is not null or rec.gate_pass_scan_count >= 1),
    'archived', false,
    'can_confirm', (not rec.blocked and rec.status <> 'rejected' and rec.gate_pass_used_at is null and rec.gate_pass_scan_count = 0),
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
      'avatar_url', '',
      'blocked', rec.blocked,
      'archived', false,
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
  v_today pg_catalog.date := (pg_catalog.now() at time zone 'Asia/Dhaka')::pg_catalog.date;
  p_rec public.profiles;
  v_vol public.volunteer_applications;
  v_legacy pg_catalog.bool := false;
  v_email pg_catalog.text;
  v_segments pg_catalog.jsonb;
  v_seg_count pg_catalog.int4 := 0;
  v_scanned_ts pg_catalog.timestamptz;
  v_existing record;
  v_total_scans pg_catalog.int4 := 0;
  rec record;
  used_ts pg_catalog.timestamptz;
begin
  role_ := public.admin_check(t, array['checkin_desk']);
  aid := pg_catalog.current_setting('app.admin_id', true);

  if pg_catalog.length(code_) < 6 then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'INVALID', 'message', 'Invalid gate pass QR code.');
  end if;

  -- 0) Volunteer Gate Pass confirmation (VOL-..., max 3 total scans, max 1 per Dhaka day)
  if code_ like 'VOL-%' then
    select a.* into v_vol
    from public.volunteer_applications a
    where a.pass_id = code_
    for update;

    if not found then
      return pg_catalog.jsonb_build_object('ok', false, 'pass_kind', 'volunteer', 'code', 'NOT_FOUND', 'message', 'Invalid volunteer pass QR code (' || code_ || ').');
    end if;

    select * into p_rec from public.profiles where id = v_vol.user_id for update;

    if p_rec.archived_at is not null then
      return pg_catalog.jsonb_build_object(
        'ok', false, 'pass_kind', 'volunteer', 'code', 'ARCHIVED',
        'message', 'This volunteer account is archived. Entry denied.',
        'gate_pass_code', v_vol.pass_id,
        'participant', pg_catalog.jsonb_build_object(
          'id', p_rec.id, 'exam_code', p_rec.exam_code, 'full_name', p_rec.full_name,
          'school', p_rec.school, 'class', p_rec.class, 'avatar_url', coalesce(p_rec.avatar_url, '')
        )
      );
    end if;

    if p_rec.banned_at is not null or p_rec.deleted_at is not null then
      return pg_catalog.jsonb_build_object(
        'ok', false, 'pass_kind', 'volunteer', 'code', 'BLOCKED',
        'message', 'Volunteer account is suspended or deleted. Entry denied.',
        'gate_pass_code', v_vol.pass_id,
        'participant', pg_catalog.jsonb_build_object(
          'id', p_rec.id, 'exam_code', p_rec.exam_code, 'full_name', p_rec.full_name,
          'school', p_rec.school, 'class', p_rec.class, 'avatar_url', coalesce(p_rec.avatar_url, '')
        )
      );
    end if;

    if v_vol.status <> 'approved' then
      return pg_catalog.jsonb_build_object(
        'ok', false, 'pass_kind', 'volunteer', 'code', 'VOLUNTEER_NOT_APPROVED',
        'message', 'Volunteer pass is ' || coalesce(v_vol.status, 'not approved') || '. Entry denied.',
        'gate_pass_code', v_vol.pass_id,
        'status', v_vol.status,
        'participant', pg_catalog.jsonb_build_object(
          'id', p_rec.id, 'exam_code', p_rec.exam_code, 'full_name', p_rec.full_name,
          'school', p_rec.school, 'class', p_rec.class, 'avatar_url', coalesce(p_rec.avatar_url, '')
        )
      );
    end if;

    select pg_catalog.count(*)::pg_catalog.int4 into v_total_scans
    from public.gate_pass_scans s
    where s.pass_kind = 'volunteer' and s.user_id = v_vol.user_id;

    if v_total_scans >= 3 then
      return pg_catalog.jsonb_build_object(
        'ok', false, 'pass_kind', 'volunteer', 'code', 'VOLUNTEER_LIMIT_REACHED',
        'message', 'Volunteer entry limit reached (3/3 scans used).',
        'gate_pass_code', v_vol.pass_id,
        'total_scans', v_total_scans,
        'max_scans', 3,
        'status', v_vol.status,
        'participant', pg_catalog.jsonb_build_object(
          'id', p_rec.id, 'exam_code', p_rec.exam_code, 'full_name', p_rec.full_name,
          'school', p_rec.school, 'class', p_rec.class, 'avatar_url', coalesce(p_rec.avatar_url, '')
        )
      );
    end if;

    insert into public.gate_pass_scans(pass_kind, user_id, pass_code, scan_date, scanned_at, scanned_by, note)
    values ('volunteer', v_vol.user_id, v_vol.pass_id, v_today, pg_catalog.now(), aid, coalesce(v_vol.assigned_department, ''))
    on conflict (pass_kind, user_id, scan_date) do nothing
    returning scanned_at into v_scanned_ts;

    if v_scanned_ts is null then
      select scanned_at, scanned_by into v_existing
      from public.gate_pass_scans
      where pass_kind = 'volunteer' and user_id = v_vol.user_id and scan_date = v_today
      limit 1;

      return pg_catalog.jsonb_build_object(
        'ok', false, 'pass_kind', 'volunteer', 'code', 'TODAY_ALREADY_SCANNED',
        'message', 'Volunteer already scanned today (' || pg_catalog.to_char(v_today, 'DD Mon YYYY') || '). 1 scan per day is allowed.',
        'gate_pass_code', v_vol.pass_id,
        'today_dhaka', v_today,
        'gate_pass_used_at', v_existing.scanned_at,
        'gate_pass_used_by', v_existing.scanned_by,
        'total_scans', v_total_scans,
        'max_scans', 3,
        'status', v_vol.status,
        'participant', pg_catalog.jsonb_build_object(
          'id', p_rec.id, 'exam_code', p_rec.exam_code, 'full_name', p_rec.full_name,
          'school', p_rec.school, 'class', p_rec.class, 'avatar_url', coalesce(p_rec.avatar_url, '')
        )
      );
    end if;

    v_total_scans := v_total_scans + 1;

    insert into public.user_notifications(user_id, title, body, link)
    values (
      v_vol.user_id,
      'Volunteer check-in confirmed (' || v_total_scans || '/3)',
      'Your Volunteer Gate Pass (' || v_vol.pass_id || ') was scanned on ' || pg_catalog.to_char(v_today, 'DD Mon YYYY') || '.',
      '#my'
    );

    return pg_catalog.jsonb_build_object(
      'ok', true,
      'code', 'CONFIRMED',
      'message', 'Volunteer entry confirmed (' || v_total_scans || '/3)!',
      'kind', 'volunteer',
      'pass_kind', 'volunteer',
      'gate_pass_code', v_vol.pass_id,
      'today_dhaka', v_today,
      'gate_pass_used_at', v_scanned_ts,
      'gate_pass_used_by', aid,
      'total_scans', v_total_scans,
      'max_scans', 3,
      'status', v_vol.status,
      'event_name', coalesce('Volunteer · ' || nullif(v_vol.assigned_department, ''), 'Volunteer Pass'),
      'participant', pg_catalog.jsonb_build_object(
        'id', p_rec.id, 'exam_code', p_rec.exam_code, 'full_name', p_rec.full_name,
        'school', p_rec.school, 'class', p_rec.class, 'avatar_url', coalesce(p_rec.avatar_url, '')
      )
    );
  end if;

  -- 1) Canonical personal pass lookup (row locked)
  select * into p_rec
  from public.profiles p
  where p.gate_pass_code = code_
  for update;

  -- 2) Legacy GP- registration code fallback (Q2)
  if p_rec.id is null then
    select p.* into p_rec
    from public.registrations r
    join public.profiles p on p.id = r.user_id
    where r.gate_pass_code = code_
    limit 1
    for update of p;
    if p_rec.id is not null then
      v_legacy := true;
    end if;
  end if;

  if p_rec.id is not null then
    if p_rec.archived_at is not null then
      return pg_catalog.jsonb_build_object(
        'ok', false, 'code', 'ARCHIVED',
        'message', 'This participant is archived. Entry denied.',
        'gate_pass_code', p_rec.gate_pass_code,
        'legacy_reissued', v_legacy,
        'archive_reason', coalesce(p_rec.archive_reason, ''),
        'participant', pg_catalog.jsonb_build_object(
          'id', p_rec.id, 'exam_code', p_rec.exam_code, 'full_name', p_rec.full_name,
          'school', p_rec.school, 'class', p_rec.class, 'avatar_url', coalesce(p_rec.avatar_url, '')
        )
      );
    end if;

    if p_rec.banned_at is not null or p_rec.deleted_at is not null then
      return pg_catalog.jsonb_build_object(
        'ok', false, 'code', 'BLOCKED',
        'message', 'Participant account is suspended or deleted. Entry denied.',
        'gate_pass_code', p_rec.gate_pass_code,
        'legacy_reissued', v_legacy,
        'participant', pg_catalog.jsonb_build_object(
          'id', p_rec.id, 'exam_code', p_rec.exam_code, 'full_name', p_rec.full_name,
          'school', p_rec.school, 'class', p_rec.class, 'avatar_url', coalesce(p_rec.avatar_url, '')
        )
      );
    end if;

    select pg_catalog.lower(u.email) into v_email from auth.users u where u.id = p_rec.id;

    select coalesce(pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', r.id,
        'event_slug', r.event_slug,
        'event_name', e.name,
        'room_number', e.room_number,
        'team_name', r.team_name,
        'status', r.status,
        'attended', r.attended
      ) order by e.name
    ), '[]'::pg_catalog.jsonb)
    into v_segments
    from public.registrations r
    join public.events e on e.slug = r.event_slug
    join public.profiles lead on lead.id = r.user_id
    where r.archived_at is null
      and r.status <> 'rejected'
      and lead.deleted_at is null
      and lead.archived_at is null
      and (
        r.user_id = p_rec.id
        or (v_email is not null and exists(
          select 1 from public.members m
          where m.registration_id = r.id and pg_catalog.lower(m.email) = v_email
        ))
      );

    v_seg_count := pg_catalog.jsonb_array_length(v_segments);
    if v_seg_count = 0 then
      return pg_catalog.jsonb_build_object(
        'ok', false, 'code', 'NO_ACTIVE_REG',
        'message', 'No active (non-rejected, non-archived) competition registration found for this participant.',
        'gate_pass_code', p_rec.gate_pass_code,
        'legacy_reissued', v_legacy,
        'participant', pg_catalog.jsonb_build_object(
          'id', p_rec.id, 'exam_code', p_rec.exam_code, 'full_name', p_rec.full_name,
          'school', p_rec.school, 'class', p_rec.class, 'avatar_url', coalesce(p_rec.avatar_url, '')
        )
      );
    end if;

    insert into public.gate_pass_scans(pass_kind, user_id, pass_code, scan_date, scanned_at, scanned_by, note)
    values (
      'participant',
      p_rec.id,
      p_rec.gate_pass_code,
      v_today,
      pg_catalog.now(),
      aid,
      case when v_legacy then 'Old pass code ' || code_ || ' resolved to personal pass' else '' end
    )
    on conflict (pass_kind, user_id, scan_date) do nothing
    returning scanned_at into v_scanned_ts;

    if v_scanned_ts is null then
      select scanned_at, scanned_by into v_existing
      from public.gate_pass_scans
      where pass_kind = 'participant' and user_id = p_rec.id and scan_date = v_today
      limit 1;

      select pg_catalog.count(*)::pg_catalog.int4 into v_total_scans
      from public.gate_pass_scans
      where pass_kind = 'participant' and user_id = p_rec.id;

      return pg_catalog.jsonb_build_object(
        'ok', false,
        'code', 'TODAY_ALREADY_SCANNED',
        'message', 'Already scanned today (' || pg_catalog.to_char(v_today, 'DD Mon YYYY') || '). 1 scan per day is allowed.',
        'kind', 'account',
        'pass_kind', 'participant',
        'gate_pass_code', p_rec.gate_pass_code,
        'legacy_reissued', v_legacy,
        'legacy_code', case when v_legacy then code_ else null end,
        'today_dhaka', v_today,
        'gate_pass_used_at', v_existing.scanned_at,
        'gate_pass_used_by', v_existing.scanned_by,
        'total_scans', v_total_scans,
        'segments', v_segments,
        'event_name', (select pg_catalog.string_agg(x->>'event_name', ', ') from pg_catalog.jsonb_array_elements(v_segments) x),
        'participant', pg_catalog.jsonb_build_object(
          'id', p_rec.id, 'exam_code', p_rec.exam_code, 'full_name', p_rec.full_name,
          'school', p_rec.school, 'class', p_rec.class, 'avatar_url', coalesce(p_rec.avatar_url, '')
        )
      );
    end if;

    update public.registrations
    set attended = true
    where user_id = p_rec.id
      and archived_at is null
      and status <> 'rejected'
      and not attended;

    select pg_catalog.count(*)::pg_catalog.int4 into v_total_scans
    from public.gate_pass_scans
    where pass_kind = 'participant' and user_id = p_rec.id;

    insert into public.user_notifications(user_id, title, body, link)
    values (
      p_rec.id,
      'Gate pass entry confirmed · ' || pg_catalog.to_char(v_today, 'DD Mon YYYY'),
      'Your personal gate pass (' || p_rec.gate_pass_code || ') was scanned at the check-in desk on ' || pg_catalog.to_char(v_today, 'DD Mon YYYY') || '.',
      '#my'
    );

    return pg_catalog.jsonb_build_object(
      'ok', true,
      'code', 'CONFIRMED',
      'message', 'Entry confirmed for ' || pg_catalog.to_char(v_today, 'DD Mon YYYY') || '!',
      'kind', 'account',
      'pass_kind', 'participant',
      'gate_pass_code', p_rec.gate_pass_code,
      'legacy_reissued', v_legacy,
      'legacy_code', case when v_legacy then code_ else null end,
      'today_dhaka', v_today,
      'gate_pass_used_at', v_scanned_ts,
      'gate_pass_used_by', aid,
      'total_scans', v_total_scans,
      'attended', true,
      'segments', v_segments,
      'status', case when exists(select 1 from pg_catalog.jsonb_array_elements(v_segments) x where x->>'status' = 'approved') then 'approved' else 'pending' end,
      'event_name', (select pg_catalog.string_agg(x->>'event_name', ', ') from pg_catalog.jsonb_array_elements(v_segments) x),
      'participant', pg_catalog.jsonb_build_object(
        'id', p_rec.id, 'exam_code', p_rec.exam_code, 'full_name', p_rec.full_name,
        'school', p_rec.school, 'class', p_rec.class, 'avatar_url', coalesce(p_rec.avatar_url, '')
      )
    );
  end if;

  -- 3) Legacy walk-in confirmation
  select
    r.id, r.walkin_id as owner_id, r.gate_pass_code, r.gate_pass_used_at, r.gate_pass_used_by,
    r.gate_pass_scan_count, r.status, r.team_name,
    e.slug as event_slug, e.name as event_name, e.room_number,
    w.exam_code, w.full_name, w.school, w.class,
    (w.banned_at is not null or w.deleted_at is not null) as blocked,
    w.ban_reason
  into rec
  from public.walk_in_registrations r
  join public.events e on e.slug = r.event_slug
  join public.walk_in_participants w on w.id = r.walkin_id
  where r.gate_pass_code = code_
  for update of r;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', 'Invalid gate pass QR code (' || code_ || ').');
  end if;
  if rec.blocked then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'BLOCKED', 'message', 'Participant account is suspended or deleted. Entry denied.', 'gate_pass_code', rec.gate_pass_code, 'event_name', rec.event_name, 'participant', pg_catalog.jsonb_build_object('exam_code', rec.exam_code, 'full_name', rec.full_name, 'school', rec.school, 'class', rec.class, 'avatar_url', ''));
  end if;
  if rec.status = 'rejected' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'REJECTED', 'message', 'This registration was rejected and cannot be used for entry.', 'gate_pass_code', rec.gate_pass_code, 'event_name', rec.event_name, 'status', rec.status, 'participant', pg_catalog.jsonb_build_object('exam_code', rec.exam_code, 'full_name', rec.full_name, 'school', rec.school, 'class', rec.class, 'avatar_url', ''));
  end if;
  if rec.gate_pass_used_at is not null or rec.gate_pass_scan_count >= 1 then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ALREADY_USED', 'message', 'Walk-in pass already used!', 'gate_pass_code', rec.gate_pass_code, 'gate_pass_used_at', rec.gate_pass_used_at, 'gate_pass_used_by', rec.gate_pass_used_by, 'event_name', rec.event_name, 'participant', pg_catalog.jsonb_build_object('exam_code', rec.exam_code, 'full_name', rec.full_name, 'school', rec.school, 'class', rec.class, 'avatar_url', ''));
  end if;

  perform pg_catalog.set_config('app.gate_pass_rpc', '1', true);
  update public.walk_in_registrations
  set gate_pass_used_at = pg_catalog.now(), gate_pass_used_by = aid, gate_pass_scan_count = 1, attended = true
  where id = rec.id and gate_pass_used_at is null and gate_pass_scan_count = 0
  returning gate_pass_used_at into used_ts;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'ALREADY_USED', 'message', 'Walk-in pass was just scanned by another admin.');
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true, 'code', 'CONFIRMED', 'message', 'Walk-in entry confirmed!', 'kind', 'walkin', 'pass_kind', 'walkin',
    'registration_id', rec.id, 'gate_pass_code', rec.gate_pass_code, 'gate_pass_used_at', used_ts, 'gate_pass_used_by', aid,
    'attended', true, 'status', rec.status, 'team_name', rec.team_name, 'event_slug', rec.event_slug, 'event_name', rec.event_name, 'room_number', rec.room_number,
    'participant', pg_catalog.jsonb_build_object('exam_code', rec.exam_code, 'full_name', rec.full_name, 'school', rec.school, 'class', rec.class, 'avatar_url', '')
  );
end $$;

-- ---------------------------------------------------------------------------
-- 6. Finance Admin RPCs for Refund Queue
-- ---------------------------------------------------------------------------
create or replace function public.admin_refund_queue(t uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.admin_check(t, array['finance_admin']);
  return coalesce((
    select pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', rq.id,
        'user_id', rq.user_id,
        'registration_id', rq.registration_id,
        'cyber_pass_order_id', rq.cyber_pass_order_id,
        'item_label', rq.item_label,
        'amount_bdt', rq.amount_bdt,
        'payment_method', rq.payment_method,
        'receipt_or_txn', rq.receipt_or_txn,
        'reason', rq.reason,
        'status', rq.status,
        'created_by', rq.created_by,
        'resolved_by', rq.resolved_by,
        'resolved_at', rq.resolved_at,
        'note', rq.note,
        'created_at', rq.created_at,
        'full_name', p.full_name,
        'exam_code', p.exam_code,
        'phone', p.phone,
        'email', u.email
      )
      order by (rq.status = 'pending') desc, rq.created_at asc
    )
    from public.refund_queue rq
    join public.profiles p on p.id = rq.user_id
    left join auth.users u on u.id = rq.user_id
  ), '[]'::pg_catalog.jsonb);
end $$;
revoke all on function public.admin_refund_queue(uuid) from public;
grant execute on function public.admin_refund_queue(uuid) to anon, authenticated;

create or replace function public.admin_mark_refund_done(
  t uuid,
  p_refund_id uuid,
  p_status text,
  p_note text default ''
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  aid pg_catalog.text;
  rq public.refund_queue;
begin
  perform public.admin_check(t, array['finance_admin']);
  aid := pg_catalog.current_setting('app.admin_id', true);

  if p_status not in ('refunded', 'waived', 'dismissed') then
    raise exception 'Invalid refund status';
  end if;

  select * into rq
  from public.refund_queue
  where id = p_refund_id
  for update;

  if not found then
    raise exception 'Refund queue item not found';
  end if;
  if rq.status <> 'pending' then
    raise exception 'Refund queue item has already been resolved (%)', rq.status;
  end if;

  update public.refund_queue
  set status = p_status,
      note = coalesce(pg_catalog.btrim(p_note), ''),
      resolved_by = coalesce(nullif(aid, ''), 'finance_admin'),
      resolved_at = pg_catalog.now()
  where id = p_refund_id;

  if p_status = 'refunded' and rq.registration_id is not null then
    insert into public.payment_review_log(registration_id, admin_id, action, reason, amount_bdt)
    values (rq.registration_id, coalesce(nullif(aid, ''), 'finance_admin'), 'refund_logged', coalesce(nullif(pg_catalog.btrim(p_note), ''), rq.reason), rq.amount_bdt);
  end if;

  insert into public.user_notifications(user_id, title, body, link)
  values (
    rq.user_id,
    case p_status
      when 'refunded' then 'Refund processed · ' || rq.item_label
      when 'waived' then 'Fee waived · ' || rq.item_label
      else 'Refund request closed · ' || rq.item_label
    end,
    'Amount: ৳' || rq.amount_bdt::pg_catalog.text || case when coalesce(pg_catalog.btrim(p_note), '') <> '' then ' · ' || pg_catalog.btrim(p_note) else '' end,
    '#my'
  );

  insert into public.audit_logs(admin_id, action, table_name, record_id, old_data, new_data)
  values (
    coalesce(nullif(aid, ''), 'finance_admin'),
    'UPDATE',
    'refund_queue',
    rq.id::pg_catalog.text,
    pg_catalog.jsonb_build_object('status', rq.status),
    pg_catalog.jsonb_build_object('status', p_status, 'note', coalesce(pg_catalog.btrim(p_note), ''), 'amount_bdt', rq.amount_bdt)
  );
end $$;
revoke all on function public.admin_mark_refund_done(uuid, uuid, text, text) from public;
grant execute on function public.admin_mark_refund_done(uuid, uuid, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
