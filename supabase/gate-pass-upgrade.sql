-- Idempotent migration for single-use Competition Entry Gate Pass QR codes
-- and Admin Panel QR Scan Entry Confirmation.
-- Run in Supabase SQL Editor after schema.sql and admin.sql / admin-upgrade.sql.

create extension if not exists pgcrypto with schema extensions;

-- 1. Gate pass tracking columns on registrations and walk_in_registrations
alter table public.registrations
  add column if not exists gate_pass_code text,
  add column if not exists gate_pass_issued_at timestamptz not null default now(),
  add column if not exists gate_pass_used_at timestamptz,
  add column if not exists gate_pass_used_by text,
  add column if not exists gate_pass_scan_count int not null default 0;

alter table public.registrations drop constraint if exists registrations_gate_pass_scan_count_chk;
alter table public.registrations add constraint registrations_gate_pass_scan_count_chk
  check (gate_pass_scan_count in (0, 1));

create unique index if not exists registrations_gate_pass_code_key
  on public.registrations(gate_pass_code) where gate_pass_code is not null;

alter table public.walk_in_registrations
  add column if not exists gate_pass_code text,
  add column if not exists gate_pass_issued_at timestamptz not null default now(),
  add column if not exists gate_pass_used_at timestamptz,
  add column if not exists gate_pass_used_by text,
  add column if not exists gate_pass_scan_count int not null default 0;

alter table public.walk_in_registrations drop constraint if exists walk_in_registrations_gate_pass_scan_count_chk;
alter table public.walk_in_registrations add constraint walk_in_registrations_gate_pass_scan_count_chk
  check (gate_pass_scan_count in (0, 1));

create unique index if not exists walk_in_registrations_gate_pass_code_key
  on public.walk_in_registrations(gate_pass_code) where gate_pass_code is not null;

-- 2. Cryptographically random, unguessable Gate Pass code generator
create or replace function public.new_gate_pass_code()
returns text language plpgsql volatile security definer set search_path='' as $$
declare
  c pg_catalog.text;
begin
  loop
    c := 'GP-' || pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(pg_catalog.gen_random_uuid()::pg_catalog.text, '-', ''), 1, 12));
    exit when not exists(select 1 from public.registrations where gate_pass_code = c)
          and not exists(select 1 from public.walk_in_registrations where gate_pass_code = c);
  end loop;
  return c;
end $$;
revoke all on function public.new_gate_pass_code() from public, anon, authenticated;

-- 3. Trigger to auto-issue gate pass on registration & lock single-use state immutably
create or replace function public.manage_gate_pass_fields()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op = 'INSERT' then
    new.gate_pass_code := public.new_gate_pass_code();
    new.gate_pass_issued_at := pg_catalog.now();
    new.gate_pass_used_at := null;
    new.gate_pass_used_by := null;
    new.gate_pass_scan_count := 0;
    return new;
  end if;

  -- Backfill case when existing rows have NULL gate_pass_code
  if old.gate_pass_code is null then
    new.gate_pass_code := public.new_gate_pass_code();
    new.gate_pass_issued_at := coalesce(old.gate_pass_issued_at, pg_catalog.now());
  else
    new.gate_pass_code := old.gate_pass_code;
    new.gate_pass_issued_at := old.gate_pass_issued_at;
  end if;

  -- Once used, a gate pass can NEVER be reset or reused
  if old.gate_pass_used_at is not null or old.gate_pass_scan_count >= 1 then
    new.gate_pass_used_at := old.gate_pass_used_at;
    new.gate_pass_used_by := old.gate_pass_used_by;
    new.gate_pass_scan_count := old.gate_pass_scan_count;
    return new;
  end if;

  -- Only the dedicated gate pass confirmation RPC may consume a pass
  if coalesce(pg_catalog.current_setting('app.gate_pass_rpc', true), '') <> '1' then
    new.gate_pass_used_at := old.gate_pass_used_at;
    new.gate_pass_used_by := old.gate_pass_used_by;
    new.gate_pass_scan_count := old.gate_pass_scan_count;
  end if;

  return new;
end $$;

drop trigger if exists manage_gate_pass_fields on public.registrations;
create trigger manage_gate_pass_fields
  before insert or update on public.registrations
  for each row execute function public.manage_gate_pass_fields();

drop trigger if exists manage_gate_pass_fields on public.walk_in_registrations;
create trigger manage_gate_pass_fields
  before insert or update on public.walk_in_registrations
  for each row execute function public.manage_gate_pass_fields();

-- Backfill existing registrations that do not have a gate_pass_code yet
do $$
declare
  r record;
begin
  for r in select id from public.registrations where gate_pass_code is null loop
    update public.registrations set gate_pass_code = null where id = r.id;
  end loop;
  for r in select id from public.walk_in_registrations where gate_pass_code is null loop
    update public.walk_in_registrations set gate_pass_code = null where id = r.id;
  end loop;
end $$;

-- 4. Normalize scanned QR payloads (supports bare code or URL with ?pass=GP-...)
create or replace function public.normalize_gate_pass_code(p_raw text)
returns text language sql immutable set search_path='' as $$
  select coalesce(
    (pg_catalog.regexp_match(pg_catalog.upper(trim(coalesce(p_raw, ''))), '(GP-[A-Z0-9]{8,24})'))[1],
    pg_catalog.upper(trim(coalesce(p_raw, '')))
  );
$$;

-- 5. Authenticated participant RPC: fetch all registrations & gate passes (leader or teammate)
create or replace function public.my_gate_passes()
returns jsonb language plpgsql stable security definer set search_path='' as $$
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
        'participant_name', coalesce(me.full_name, lead.full_name),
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
revoke all on function public.my_gate_passes() from public, anon;
grant execute on function public.my_gate_passes() to authenticated;

-- 6. Admin RPC: look up a gate pass without consuming it
create or replace function public.admin_lookup_gate_pass(t uuid, p_code text)
returns jsonb language plpgsql security definer set search_path='' as $$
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
    p.ban_reason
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
      w.ban_reason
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
      'avatar_url', coalesce(rec.avatar_url, ''),
      'blocked', rec.blocked,
      'ban_reason', coalesce(rec.ban_reason, '')
    )
  );
end $$;

-- 7. Admin RPC: atomically confirm entry & permanently consume the 1-time gate pass
create or replace function public.admin_confirm_gate_pass(t uuid, p_code text)
returns jsonb language plpgsql security definer set search_path='' as $$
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
    p.ban_reason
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
      w.ban_reason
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

-- 8. Admin RPC: Gate pass history & summary stats
create or replace function public.admin_gate_pass_history(t uuid, p_limit int default 150)
returns jsonb language plpgsql security definer set search_path='' as $$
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
        select r.status, r.gate_pass_used_at from public.registrations r join public.profiles p on p.id = r.user_id where p.deleted_at is null
        union all
        select r.status, r.gate_pass_used_at from public.walk_in_registrations r join public.walk_in_participants w on w.id = r.walkin_id where w.deleted_at is null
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
          where p.deleted_at is null and r.status <> 'rejected'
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

-- 9. Grants (admin panel calls these via the anon key + custom admin token `t`,
--    same pattern as admin_logout) and reload the PostgREST schema cache so
--    "Could not find the function ... in the schema cache" goes away immediately
--    without waiting for Supabase to restart the API.
revoke all on function public.admin_lookup_gate_pass(uuid, text) from public;
grant execute on function public.admin_lookup_gate_pass(uuid, text) to anon, authenticated;
revoke all on function public.admin_confirm_gate_pass(uuid, text) from public;
grant execute on function public.admin_confirm_gate_pass(uuid, text) to anon, authenticated;
revoke all on function public.admin_gate_pass_history(uuid, int) from public;
grant execute on function public.admin_gate_pass_history(uuid, int) to anon, authenticated;

notify pgrst, 'reload schema';
