-- v2-27 (Phase D, T10): Per-person unified daily gate pass (1 scan per Dhaka day)
-- Run after v2-26-t9-archive-restore.sql in the Supabase SQL Editor.
-- Idempotent (CREATE OR REPLACE / IF NOT EXISTS). Keeps legacy registration gate_pass_* columns readable.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- 1. Personal gate pass columns on profiles + generator + immutable trigger
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column if not exists gate_pass_code text,
  add column if not exists gate_pass_issued_at timestamptz;

create unique index if not exists profiles_gate_pass_code_key
  on public.profiles(gate_pass_code)
  where gate_pass_code is not null;

create or replace function public.new_person_gate_pass_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c pg_catalog.text;
begin
  loop
    c := 'GP-' || pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(pg_catalog.gen_random_uuid()::pg_catalog.text, '-', ''), 1, 12));
    exit when not exists(select 1 from public.profiles where gate_pass_code = c)
          and not exists(select 1 from public.registrations where gate_pass_code = c)
          and not exists(select 1 from public.walk_in_registrations where gate_pass_code = c);
  end loop;
  return c;
end $$;

revoke all on function public.new_person_gate_pass_code() from public, anon, authenticated;

create or replace function public.manage_profile_gate_pass()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if coalesce(pg_catalog.current_setting('app.admin_id', true), '') = '' or nullif(pg_catalog.btrim(coalesce(new.gate_pass_code, '')), '') is null then
      new.gate_pass_code := public.new_person_gate_pass_code();
    end if;
    new.gate_pass_issued_at := coalesce(new.gate_pass_issued_at, pg_catalog.now());
    return new;
  end if;

  if old.gate_pass_code is null then
    new.gate_pass_code := public.new_person_gate_pass_code();
    new.gate_pass_issued_at := coalesce(old.gate_pass_issued_at, pg_catalog.now());
  else
    new.gate_pass_code := old.gate_pass_code;
    new.gate_pass_issued_at := coalesce(old.gate_pass_issued_at, pg_catalog.now());
  end if;
  return new;
end $$;

drop trigger if exists manage_profile_gate_pass on public.profiles;
create trigger manage_profile_gate_pass
  before insert or update on public.profiles
  for each row execute function public.manage_profile_gate_pass();

-- Backfill every existing profile without touching other fields
do $$
declare
  r record;
begin
  perform pg_catalog.set_config('app.admin_id', 'migration-v2-27', true);
  for r in select id from public.profiles where gate_pass_code is null loop
    update public.profiles set gate_pass_code = null where id = r.id;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Daily gate pass scan log (enforces max 1 scan per Asia/Dhaka date)
-- ---------------------------------------------------------------------------
create table if not exists public.gate_pass_scans (
  id uuid primary key default gen_random_uuid(),
  pass_kind text not null check (pass_kind in ('participant', 'volunteer')),
  user_id uuid not null references public.profiles(id) on delete cascade,
  pass_code text not null,
  scan_date date not null default ((pg_catalog.now() at time zone 'Asia/Dhaka')::date),
  scanned_at timestamptz not null default pg_catalog.now(),
  scanned_by text not null,
  note text not null default ''
);

create unique index if not exists gate_pass_scans_daily_key
  on public.gate_pass_scans(pass_kind, user_id, scan_date);

create index if not exists gate_pass_scans_date_idx
  on public.gate_pass_scans(scan_date desc, scanned_at desc);

alter table public.gate_pass_scans enable row level security;
revoke all on public.gate_pass_scans from public, anon, authenticated;

-- Migrate historical scans ONLY if they occurred on/after the carnival start date in Asia/Dhaka
insert into public.gate_pass_scans(pass_kind, user_id, pass_code, scan_date, scanned_at, scanned_by, note)
select distinct on (r.user_id, ((r.gate_pass_used_at at time zone 'Asia/Dhaka')::date))
  'participant',
  r.user_id,
  coalesce(p.gate_pass_code, r.gate_pass_code),
  (r.gate_pass_used_at at time zone 'Asia/Dhaka')::date,
  r.gate_pass_used_at,
  coalesce(nullif(r.gate_pass_used_by, ''), 'legacy-migration'),
  'Migrated from legacy registration pass ' || coalesce(r.gate_pass_code, '')
from public.registrations r
join public.profiles p on p.id = r.user_id
where r.gate_pass_used_at is not null
  and (r.gate_pass_used_at at time zone 'Asia/Dhaka')::date >= coalesce(
    (select (sc.event_start at time zone 'Asia/Dhaka')::date from public.site_config sc where sc.id = true),
    date '2027-02-04'
  )
order by r.user_id, ((r.gate_pass_used_at at time zone 'Asia/Dhaka')::date), r.gate_pass_used_at asc
on conflict (pass_kind, user_id, scan_date) do nothing;

-- ---------------------------------------------------------------------------
-- 3. Participant RPC: unified personal pass + active segments + daily scans
-- ---------------------------------------------------------------------------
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
  me public.profiles;
  v_today pg_catalog.date := (pg_catalog.now() at time zone 'Asia/Dhaka')::pg_catalog.date;
  v_regs pg_catalog.jsonb;
  v_segs pg_catalog.jsonb;
  v_scans pg_catalog.jsonb;
  v_today_scan pg_catalog.jsonb;
begin
  if uid is null then
    raise exception 'Sign in first';
  end if;

  select * into me from public.profiles where id = uid;
  if me.id is null or me.deleted_at is not null or me.archived_at is not null then
    return pg_catalog.jsonb_build_object(
      'found', false,
      'today_dhaka', v_today,
      'scanned_today', false,
      'total_scans', 0,
      'scans', '[]'::pg_catalog.jsonb,
      'segments', '[]'::pg_catalog.jsonb,
      'registrations', '[]'::pg_catalog.jsonb
    );
  end if;

  select pg_catalog.lower(email) into uemail from auth.users where id = uid;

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
      'gate_pass_code', case when r.status = 'rejected' then null else coalesce(me.gate_pass_code, r.gate_pass_code) end,
      'participant_name', coalesce(nullif(r.participant_name, ''), me.full_name),
      'exam_code', me.exam_code,
      'school', me.school,
      'class', me.class,
      'avatar_url', coalesce(me.avatar_url, '')
    ) order by r.created_at asc
  ), '[]'::pg_catalog.jsonb)
  into v_regs
  from public.registrations r
  join public.events e on e.slug = r.event_slug
  join public.profiles lead on lead.id = r.user_id
  where r.archived_at is null
    and lead.deleted_at is null
    and lead.archived_at is null
    and (
      r.user_id = uid
      or exists (
        select 1 from public.members m
        where m.registration_id = r.id and pg_catalog.lower(m.email) = uemail
      )
    );

  select coalesce(pg_catalog.jsonb_agg(elem), '[]'::pg_catalog.jsonb)
  into v_segs
  from pg_catalog.jsonb_array_elements(v_regs) elem
  where elem->>'status' <> 'rejected';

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
    and s.user_id = uid;

  select pg_catalog.jsonb_build_object(
    'scan_date', s.scan_date,
    'scanned_at', s.scanned_at,
    'scanned_by', s.scanned_by
  )
  into v_today_scan
  from public.gate_pass_scans s
  where s.pass_kind = 'participant'
    and s.user_id = uid
    and s.scan_date = v_today
  limit 1;

  return pg_catalog.jsonb_build_object(
    'found', true,
    'gate_pass_code', me.gate_pass_code,
    'gate_pass_issued_at', me.gate_pass_issued_at,
    'participant_name', me.full_name,
    'exam_code', me.exam_code,
    'school', me.school,
    'class', me.class,
    'avatar_url', coalesce(me.avatar_url, ''),
    'today_dhaka', v_today,
    'scanned_today', (v_today_scan is not null),
    'today_scan', v_today_scan,
    'total_scans', pg_catalog.jsonb_array_length(v_scans),
    'scans', v_scans,
    'segments', v_segs,
    'registrations', v_regs
  );
end $$;

revoke all on function public.my_gate_passes() from public, anon;
grant execute on function public.my_gate_passes() to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Admin RPCs: lookup, daily confirm (atomic ON CONFLICT), and scan history
-- ---------------------------------------------------------------------------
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

  -- 3) Legacy walk-in pass lookup (kept read-only as in Phase C)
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
    return pg_catalog.jsonb_build_object('found', false, 'reason', 'No competition gate pass matches code ' || code_ || '.');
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

    -- Mark active registrations attended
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

  -- 3) Legacy walk-in confirmation (kept read-only/legacy compatible)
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

create or replace function public.admin_gate_pass_history(t uuid, p_limit int default 150)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  role_ pg_catalog.text;
  lim pg_catalog.int4 := greatest(1, least(coalesce(p_limit, 150), 500));
  v_today pg_catalog.date := (pg_catalog.now() at time zone 'Asia/Dhaka')::pg_catalog.date;
  v_total_passes pg_catalog.int4 := 0;
  v_scanned_today pg_catalog.int4 := 0;
  v_total_scans pg_catalog.int4 := 0;
begin
  role_ := public.admin_check(t, array['checkin_desk', 'finance_admin', 'segment_judge']);

  select pg_catalog.count(*)::pg_catalog.int4
  into v_total_passes
  from public.profiles p
  left join auth.users u on u.id = p.id
  where p.deleted_at is null
    and p.archived_at is null
    and p.gate_pass_code is not null
    and exists(
      select 1 from public.registrations r
      join public.profiles lead on lead.id = r.user_id
      where r.archived_at is null and r.status <> 'rejected'
        and lead.deleted_at is null and lead.archived_at is null
        and (
          r.user_id = p.id
          or (u.email is not null and exists(
            select 1 from public.members m
            where m.registration_id = r.id and pg_catalog.lower(m.email) = pg_catalog.lower(u.email)
          ))
        )
    );

  select
    pg_catalog.count(*) filter (where s.scan_date = v_today)::pg_catalog.int4,
    pg_catalog.count(*)::pg_catalog.int4
  into v_scanned_today, v_total_scans
  from public.gate_pass_scans s
  join public.profiles p on p.id = s.user_id
  where s.pass_kind = 'participant'
    and p.deleted_at is null
    and p.archived_at is null;

  return pg_catalog.jsonb_build_object(
    'today_dhaka', v_today,
    'stats', pg_catalog.jsonb_build_object(
      'total', v_total_passes,
      'used', v_scanned_today,
      'active', greatest(0, v_total_passes - v_scanned_today),
      'total_scans', v_total_scans
    ),
    'rows', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x)), '[]'::pg_catalog.jsonb)
      from (
        select * from (
          select
            'scan'::pg_catalog.text as kind,
            s.pass_kind,
            s.pass_code as gate_pass_code,
            s.scan_date,
            (s.scan_date = v_today) as scanned_today,
            s.scanned_at as gate_pass_used_at,
            s.scanned_by as gate_pass_used_by,
            s.note,
            p.exam_code,
            p.full_name,
            p.school,
            coalesce((
              select pg_catalog.string_agg(e.name, ', ' order by e.name)
              from public.registrations r
              join public.events e on e.slug = r.event_slug
              join public.profiles lead on lead.id = r.user_id
              where r.archived_at is null and r.status <> 'rejected'
                and lead.deleted_at is null and lead.archived_at is null
                and (
                  r.user_id = p.id
                  or (u.email is not null and exists(
                    select 1 from public.members m
                    where m.registration_id = r.id and pg_catalog.lower(m.email) = pg_catalog.lower(u.email)
                  ))
                )
            ), case when s.pass_kind = 'volunteer' then 'Volunteer Pass' else '—' end) as event_name,
            case when s.pass_kind = 'volunteer' then 'approved' else 'active' end as status
          from public.gate_pass_scans s
          join public.profiles p on p.id = s.user_id
          left join auth.users u on u.id = p.id
          where p.deleted_at is null and p.archived_at is null
          union all
          select
            'account'::pg_catalog.text as kind,
            'participant'::pg_catalog.text as pass_kind,
            p.gate_pass_code,
            null::pg_catalog.date as scan_date,
            false as scanned_today,
            null::pg_catalog.timestamptz as gate_pass_used_at,
            null::pg_catalog.text as gate_pass_used_by,
            ''::pg_catalog.text as note,
            p.exam_code,
            p.full_name,
            p.school,
            coalesce((
              select pg_catalog.string_agg(e.name, ', ' order by e.name)
              from public.registrations r
              join public.events e on e.slug = r.event_slug
              join public.profiles lead on lead.id = r.user_id
              where r.archived_at is null and r.status <> 'rejected'
                and lead.deleted_at is null and lead.archived_at is null
                and (
                  r.user_id = p.id
                  or (u.email is not null and exists(
                    select 1 from public.members m
                    where m.registration_id = r.id and pg_catalog.lower(m.email) = pg_catalog.lower(u.email)
                  ))
                )
            ), '—') as event_name,
            'active'::pg_catalog.text as status
          from public.profiles p
          left join auth.users u on u.id = p.id
          where p.deleted_at is null
            and p.archived_at is null
            and p.gate_pass_code is not null
            and not exists(
              select 1 from public.gate_pass_scans s
              where s.pass_kind = 'participant' and s.user_id = p.id and s.scan_date = v_today
            )
            and exists(
              select 1 from public.registrations r
              join public.profiles lead on lead.id = r.user_id
              where r.archived_at is null and r.status <> 'rejected'
                and lead.deleted_at is null and lead.archived_at is null
                and (
                  r.user_id = p.id
                  or (u.email is not null and exists(
                    select 1 from public.members m
                    where m.registration_id = r.id and pg_catalog.lower(m.email) = pg_catalog.lower(u.email)
                  ))
                )
            )
          union all
          select
            'walkin'::pg_catalog.text as kind,
            'walkin'::pg_catalog.text as pass_kind,
            r.gate_pass_code,
            (r.gate_pass_used_at at time zone 'Asia/Dhaka')::pg_catalog.date as scan_date,
            (r.gate_pass_used_at is not null or r.gate_pass_scan_count >= 1) as scanned_today,
            r.gate_pass_used_at,
            r.gate_pass_used_by,
            ''::pg_catalog.text as note,
            w.exam_code,
            w.full_name,
            w.school,
            e.name as event_name,
            r.status
          from public.walk_in_registrations r
          join public.events e on e.slug = r.event_slug
          join public.walk_in_participants w on w.id = r.walkin_id
          where w.deleted_at is null and r.status <> 'rejected' and r.gate_pass_used_at is not null
        ) all_scans
        order by scanned_today desc, gate_pass_used_at desc nulls last
        limit lim
      ) x
    )
  );
end $$;

notify pgrst, 'reload schema';
