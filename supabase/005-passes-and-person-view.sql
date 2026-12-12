-- 005-passes-and-person-view.sql (T10: One pass/person + daily Dhaka scan, T11: Volunteer pass & refund queue, T12: Own-pass download, T13: Admin Person View)
-- Idempotent migration.

create table if not exists public.passes(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  pass_code text not null unique,
  pass_type text not null default 'participant' check (pass_type in ('participant','volunteer')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.passes enable row level security;
revoke all on public.passes from public, anon, authenticated;

create table if not exists public.pass_scans(
  id uuid primary key default gen_random_uuid(),
  pass_id uuid not null references public.passes(id) on delete cascade,
  event_day date not null,
  scanned_at timestamptz not null default now(),
  scanner_admin text not null default '',
  unique (pass_id, event_day)
);
alter table public.pass_scans enable row level security;
revoke all on public.pass_scans from public, anon, authenticated;

create table if not exists public.refund_queue(
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null unique references public.registrations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount_bdt numeric(10,2),
  txn_id text,
  reason text not null default 'Volunteer approval',
  status text not null default 'pending_manual_refund' check (status in ('pending_manual_refund','refunded_manually')),
  created_at timestamptz not null default now()
);
alter table public.refund_queue enable row level security;
revoke all on public.refund_queue from public, anon, authenticated;

create or replace function public.new_person_pass_code()
returns text language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  loop
    c := 'NTC-' || pg_catalog.upper(pg_catalog.encode(extensions.gen_random_bytes(5), 'hex'));
    exit when not exists (select 1 from public.passes where pass_code = c);
  end loop;
  return c;
end $$;
revoke all on function public.new_person_pass_code() from public, anon, authenticated;

-- Reissue every existing profile with an approved registration or approved volunteer status as a single per-person pass,
-- and invalidate legacy per-registration gate_pass_code values.
insert into public.passes (user_id, pass_code, pass_type)
select distinct p.id, public.new_person_pass_code(),
  case when exists (select 1 from public.volunteer_applications va where va.user_id = p.id and va.status = 'approved')
    then 'volunteer' else 'participant' end
from public.profiles p
where p.deleted_at is null
  and (
    exists (select 1 from public.registrations r where r.user_id = p.id and r.status = 'approved' and r.archived_at is null)
    or exists (select 1 from public.volunteer_applications va where va.user_id = p.id and va.status = 'approved')
  )
on conflict (user_id) do nothing;

update public.registrations set gate_pass_code = null where gate_pass_code is not null;

-- T11: Database-level block preventing approved volunteers from inserting competition registrations.
create or replace function public.guard_volunteer_no_competition()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.volunteer_applications where user_id = new.user_id and status = 'approved') then
    raise exception 'Approved volunteers cannot register for competitions';
  end if;
  return new;
end $$;
drop trigger if exists guard_volunteer_no_competition on public.registrations;
create trigger guard_volunteer_no_competition before insert on public.registrations
  for each row execute function public.guard_volunteer_no_competition();

-- T11: Approve/update volunteer in one transaction (issue volunteer pass, archive competition regs, queue paid ones for manual refund).
create or replace function public.admin_update_volunteer(t uuid, p_id uuid, p_status text, p_note text, p_department text, p_shift text, p_kit boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  perform public.admin_check(t, array['super_admin','volunteer_ca_lead']);
  if p_status not in ('pending','shortlisted','approved','rejected','revoked') then
    raise exception 'Invalid volunteer status';
  end if;
  update public.volunteer_applications
  set status = p_status,
      admin_note = pg_catalog.left(coalesce(p_note,''), 1000),
      assigned_department = nullif(pg_catalog.btrim(coalesce(p_department,'')), ''),
      assigned_shift = nullif(pg_catalog.btrim(coalesce(p_shift,'')), ''),
      kit_issued = coalesce(p_kit, false),
      updated_at = pg_catalog.now()
  where user_id = p_id;
  if not found then raise exception 'Volunteer application not found'; end if;

  if p_status = 'approved' then
    insert into public.passes (user_id, pass_code, pass_type, is_active)
    values (p_id, public.new_person_pass_code(), 'volunteer', true)
    on conflict (user_id) do update set pass_type = 'volunteer', is_active = true, updated_at = pg_catalog.now();

    for r in
      select id, payment_amount_bdt, txn_id, status
      from public.registrations
      where user_id = p_id and archived_at is null
    loop
      update public.registrations set archived_at = pg_catalog.now() where id = r.id;
      if coalesce(r.payment_amount_bdt, 0) > 0 or coalesce(pg_catalog.btrim(coalesce(r.txn_id,'')), '') <> '' then
        insert into public.refund_queue (registration_id, user_id, amount_bdt, txn_id, reason)
        values (r.id, p_id, r.payment_amount_bdt, r.txn_id, 'Volunteer approved — manual refund required')
        on conflict (registration_id) do nothing;
      end if;
    end loop;
  end if;
end $$;

-- T10/T12: Participant's own single pass (enforced by auth.uid()).
create or replace function public.my_person_pass()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); ps public.passes; p public.profiles; segs jsonb;
begin
  if uid is null then return null; end if;
  select * into p from public.profiles where id = uid and deleted_at is null;
  if p.id is null or p.banned_at is not null then return null; end if;
  select * into ps from public.passes where user_id = uid and is_active;
  if ps.id is null then
    if exists (select 1 from public.registrations r where r.user_id = uid and r.status = 'approved' and r.archived_at is null) then
      insert into public.passes (user_id, pass_code, pass_type)
      values (uid, public.new_person_pass_code(), 'participant')
      on conflict (user_id) do update set is_active = true
      returning * into ps;
    else
      return null;
    end if;
  end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('slug', e.slug, 'name', e.name, 'room', e.room_number) order by e.name), '[]'::pg_catalog.jsonb)
  into segs
  from public.registrations r join public.events e on e.slug = r.event_slug
  where r.user_id = uid and r.status = 'approved' and r.archived_at is null;

  return pg_catalog.jsonb_build_object(
    'pass_id', ps.id, 'pass_code', ps.pass_code, 'pass_type', ps.pass_type,
    'full_name', p.full_name, 'exam_code', p.exam_code, 'school', p.school, 'class', p.class,
    'segments', segs,
    'scans', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('event_day', s.event_day, 'scanned_at', s.scanned_at) order by s.event_day), '[]'::pg_catalog.jsonb) from public.pass_scans s where s.pass_id = ps.id)
  );
end $$;
revoke all on function public.my_person_pass() from public;
grant execute on function public.my_person_pass() to authenticated;

-- T10/T11: Daily scan in Asia/Dhaka (locks pass row, rejects banned/deleted/archived/duplicate day, enforces 3-scan max for volunteers).
create or replace function public.admin_scan_pass(t uuid, p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  adm text;
  ps public.passes;
  p public.profiles;
  dhaka_day date := (pg_catalog.now() at time zone 'Asia/Dhaka')::date;
  scan_count int;
  segs jsonb;
begin
  perform public.admin_check(t, array['super_admin','checkin_desk','volunteer_ca_lead']);
  adm := pg_catalog.current_setting('app.admin_id', true);

  select * into ps from public.passes where pg_catalog.upper(pass_code) = pg_catalog.upper(pg_catalog.btrim(coalesce(p_code,''))) for update;
  if ps.id is null or not ps.is_active then
    raise exception 'Invalid or inactive pass';
  end if;

  select * into p from public.profiles where id = ps.user_id;
  if p.id is null or p.deleted_at is not null or p.banned_at is not null then
    raise exception 'Participant is banned or deleted';
  end if;

  if ps.pass_type = 'participant' then
    if not exists (select 1 from public.registrations where user_id = ps.user_id and status = 'approved' and archived_at is null) then
      raise exception 'No active approved registration (archived or unapproved)';
    end if;
  else
    if not exists (select 1 from public.volunteer_applications where user_id = ps.user_id and status = 'approved') then
      raise exception 'Volunteer status is not active';
    end if;
    select pg_catalog.count(*) into scan_count from public.pass_scans where pass_id = ps.id;
    if scan_count >= 3 then
      raise exception 'Volunteer pass scan limit reached (3 scans total)';
    end if;
  end if;

  if exists (select 1 from public.pass_scans where pass_id = ps.id and event_day = dhaka_day) then
    raise exception 'Pass already scanned today (%)', dhaka_day;
  end if;

  insert into public.pass_scans (pass_id, event_day, scanner_admin)
  values (ps.id, dhaka_day, coalesce(adm,''));

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('slug', e.slug, 'name', e.name, 'room', e.room_number) order by e.name), '[]'::pg_catalog.jsonb)
  into segs
  from public.registrations r join public.events e on e.slug = r.event_slug
  where r.user_id = ps.user_id and r.status = 'approved' and r.archived_at is null;

  return pg_catalog.jsonb_build_object(
    'ok', true, 'event_day', dhaka_day, 'pass_code', ps.pass_code, 'pass_type', ps.pass_type,
    'full_name', p.full_name, 'exam_code', p.exam_code, 'school', p.school, 'class', p.class,
    'segments', segs,
    'scans_total', (select pg_catalog.count(*) from public.pass_scans where pass_id = ps.id)
  );
end $$;
revoke all on function public.admin_scan_pass(uuid, text) from public;
grant execute on function public.admin_scan_pass(uuid, text) to anon, authenticated;

-- T13: Single security definer admin-only Person View RPC (includes archived items marked as such).
create or replace function public.admin_person_view(t uuid, p_user_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.profiles; u_email text; ps public.passes;
begin
  perform public.admin_check(t, array['super_admin','finance_admin','volunteer_ca_lead','segment_judge','checkin_desk']);
  select * into p from public.profiles where id = p_user_id;
  if p.id is null then raise exception 'Person not found'; end if;
  select email into u_email from auth.users where id = p_user_id;
  select * into ps from public.passes where user_id = p_user_id;

  return pg_catalog.jsonb_build_object(
    'profile', pg_catalog.to_jsonb(p) || pg_catalog.jsonb_build_object('email', u_email),
    'registrations', (
      select coalesce(pg_catalog.jsonb_agg(
        pg_catalog.to_jsonb(r) || pg_catalog.jsonb_build_object('event', e.name, 'room_number', e.room_number, 'is_archived', r.archived_at is not null)
        order by (r.archived_at is not null), r.created_at desc
      ), '[]'::pg_catalog.jsonb)
      from public.registrations r join public.events e on e.slug = r.event_slug
      where r.user_id = p_user_id
    ),
    'payments', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(l) order by l.created_at desc), '[]'::pg_catalog.jsonb)
      from public.payment_review_log l join public.registrations r on r.id = l.registration_id
      where r.user_id = p_user_id
    ),
    'refund_queue', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(rq) order by rq.created_at desc), '[]'::pg_catalog.jsonb)
      from public.refund_queue rq where rq.user_id = p_user_id
    ),
    'pass', case when ps.id is not null then pg_catalog.to_jsonb(ps) else null end,
    'scan_history', case when ps.id is not null then (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(s) order by s.scanned_at desc), '[]'::pg_catalog.jsonb)
      from public.pass_scans s where s.pass_id = ps.id
    ) else '[]'::pg_catalog.jsonb end,
    'certificates', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(c) order by c.created_at desc), '[]'::pg_catalog.jsonb)
      from public.certificates c where c.user_id = p_user_id
    ),
    'typing_score', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(ta) order by ta.created_at desc), '[]'::pg_catalog.jsonb)
      from public.typing_attempts ta where ta.user_id = p_user_id
    ),
    'applications', pg_catalog.jsonb_build_object(
      'volunteer', (select pg_catalog.to_jsonb(va) from public.volunteer_applications va where va.user_id = p_user_id),
      'ca', (select pg_catalog.to_jsonb(ca) from public.ca_applications ca where ca.user_id = p_user_id)
    )
  );
end $$;
revoke all on function public.admin_person_view(uuid, uuid) from public;
grant execute on function public.admin_person_view(uuid, uuid) to anon, authenticated;

notify pgrst, 'reload schema';
