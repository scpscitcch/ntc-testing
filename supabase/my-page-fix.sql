-- Idempotent fix migration for #my ("My profile & applications") and promo code preview.
-- Safe to run multiple times in Supabase SQL Editor. Does not modify existing SQL files.

-- 1. Ensure columns referenced by my_gate_passes() and #my exist on registrations & events
alter table public.registrations
  add column if not exists payer_phone text,
  add column if not exists promo_code text,
  add column if not exists payment_amount_bdt numeric(10,2),
  add column if not exists admin_note text,
  add column if not exists attended boolean not null default false,
  add column if not exists gate_pass_code text,
  add column if not exists gate_pass_issued_at timestamptz not null default now(),
  add column if not exists gate_pass_used_at timestamptz,
  add column if not exists gate_pass_used_by text,
  add column if not exists gate_pass_scan_count int not null default 0;

alter table public.events
  add column if not exists room_number text not null default '';

alter table public.profiles
  add column if not exists exam_code text,
  add column if not exists avatar_url text not null default '';

-- 2. Ensure volunteer_applications table and self-only RLS policies exist
create table if not exists public.volunteer_applications(
  user_id uuid primary key references public.profiles(id) on delete cascade,
  phone text not null,
  institution text not null,
  class_grade text not null,
  preferred_department text not null check(preferred_department in('Logistics','Media','Tech','Hospitality','Registration Desk')),
  past_experience text not null default '',
  availability text not null,
  tshirt_size text not null check(tshirt_size in('XS','S','M','L','XL','2XL','3XL')),
  motivation text not null,
  status text not null default 'pending' check(status in('pending','shortlisted','approved','rejected','revoked')),
  admin_note text not null default '',
  assigned_department text,
  assigned_shift text,
  kit_issued boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.volunteer_applications enable row level security;
drop policy if exists volunteer_application_self_read on public.volunteer_applications;
create policy volunteer_application_self_read
  on public.volunteer_applications for select
  using (user_id = auth.uid());

drop policy if exists volunteer_application_self_insert on public.volunteer_applications;
create policy volunteer_application_self_insert
  on public.volunteer_applications for insert
  with check (
    user_id = auth.uid()
    and status = 'pending'
    and admin_note = ''
    and assigned_department is null
    and assigned_shift is null
    and kit_issued = false
  );

drop policy if exists volunteer_application_self_update on public.volunteer_applications;
create policy volunteer_application_self_update
  on public.volunteer_applications for update
  using (user_id = auth.uid() and status = 'pending')
  with check (
    user_id = auth.uid()
    and status = 'pending'
    and admin_note = ''
    and assigned_department is null
    and assigned_shift is null
    and kit_issued = false
  );

grant select, insert, update on public.volunteer_applications to authenticated;

-- 3. Ensure ca_applications table and self-only RLS policies exist
create table if not exists public.ca_applications(
  user_id uuid primary key references public.profiles(id) on delete cascade,
  phone text not null,
  institution text not null,
  class_grade text not null,
  social_url text not null,
  club_roles text not null default '',
  expected_reach int not null check(expected_reach between 0 and 1000000),
  outreach_plan text not null,
  status text not null default 'pending' check(status in('pending','shortlisted','approved','rejected','revoked')),
  admin_note text not null default '',
  ca_code text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.ca_applications enable row level security;
drop policy if exists ca_application_self_read on public.ca_applications;
create policy ca_application_self_read
  on public.ca_applications for select
  using (user_id = auth.uid());

drop policy if exists ca_application_self_insert on public.ca_applications;
create policy ca_application_self_insert
  on public.ca_applications for insert
  with check (
    user_id = auth.uid()
    and status = 'pending'
    and admin_note = ''
    and ca_code is null
  );

drop policy if exists ca_application_self_update on public.ca_applications;
create policy ca_application_self_update
  on public.ca_applications for update
  using (user_id = auth.uid() and status = 'pending')
  with check (
    user_id = auth.uid()
    and status = 'pending'
    and admin_note = ''
    and ca_code is null
  );

grant select, insert, update on public.ca_applications to authenticated;

-- 4. Ensure user_notifications table and self-only RLS policies exist
create table if not exists public.user_notifications(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text not null,
  link text not null default '',
  created_at timestamptz not null default now(),
  read_at timestamptz
);

alter table public.user_notifications enable row level security;
drop policy if exists notification_own_read on public.user_notifications;
create policy notification_own_read
  on public.user_notifications for select
  using (user_id = auth.uid());

drop policy if exists notification_own_update on public.user_notifications;
create policy notification_own_update
  on public.user_notifications for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

revoke all on public.user_notifications from public, anon, authenticated;
grant select, update(read_at) on public.user_notifications to authenticated;

-- 5. Ensure certificates table and self-only RLS policy exist
create table if not exists public.certificates(
  id uuid primary key default gen_random_uuid(),
  code text not null unique check(code ~ '^[A-Z0-9-]{10,40}$'),
  recipient_id uuid references public.profiles(id) on delete set null,
  walkin_id uuid,
  recipient_name text not null,
  recipient_type text not null check(recipient_type in('participant','volunteer','ca','winner')),
  event_slug text references public.events(slug) on delete set null,
  revoked boolean not null default false,
  issued_at timestamptz not null default now(),
  issued_by text not null
);

alter table public.certificates enable row level security;
drop policy if exists certificate_own_read on public.certificates;
create policy certificate_own_read
  on public.certificates for select
  using (recipient_id = auth.uid() and not revoked);

grant select on public.certificates to authenticated;

-- 6. Ensure my_notifications(), my_certificates(), and my_gate_passes() RPCs exist with explicit grants
create or replace function public.my_notifications()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first';
  end if;
  return (
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(n) order by n.created_at desc), '[]'::pg_catalog.jsonb)
    from (
      select * from public.user_notifications
      where user_id = auth.uid()
      order by created_at desc
      limit 100
    ) n
  );
end $$;
revoke all on function public.my_notifications() from public, anon;
grant execute on function public.my_notifications() to authenticated;

create or replace function public.my_certificates()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first';
  end if;
  return (
    select coalesce(pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'code', c.code,
        'recipient_name', c.recipient_name,
        'recipient_type', c.recipient_type,
        'event', e.name,
        'issued_at', c.issued_at
      ) order by c.issued_at desc
    ), '[]'::pg_catalog.jsonb)
    from public.certificates c
    left join public.events e on e.slug = c.event_slug
    where c.recipient_id = auth.uid()
      and not c.revoked
  );
end $$;
revoke all on function public.my_certificates() from public, anon;
grant execute on function public.my_certificates() to authenticated;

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
    left join public.profiles lead on lead.id = r.user_id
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

-- 7. Safe promo code preview RPC for the registration payment step (does not expose promo_codes table)
create table if not exists public.promo_codes(
  code text primary key check(code ~ '^[A-Z0-9_-]{3,32}$'),
  discount_type text not null check(discount_type in('percent','flat_bdt')),
  discount_value numeric(10,2) not null check(discount_value > 0),
  expires_at timestamptz,
  max_uses int check(max_uses is null or max_uses > 0),
  uses int not null default 0 check(uses >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.promo_codes enable row level security;

create or replace function public.preview_promo_code(p_event text, p_code text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  e public.events;
  pc public.promo_codes;
  clean_code pg_catalog.text := pg_catalog.upper(trim(coalesce(p_code, '')));
  amount pg_catalog.numeric(10,2);
  disc pg_catalog.numeric(10,2) := 0;
begin
  if auth.uid() is null then
    raise exception 'Sign in first';
  end if;
  if clean_code = '' then
    return pg_catalog.jsonb_build_object('valid', false, 'message', 'Enter a promo code');
  end if;
  select * into e from public.events where slug = p_event;
  if e.slug is null then
    return pg_catalog.jsonb_build_object('valid', false, 'message', 'Event not found');
  end if;
  amount := coalesce(e.fee, 0);
  select * into pc
  from public.promo_codes
  where code = clean_code
    and active
    and (expires_at is null or expires_at > pg_catalog.now())
    and (max_uses is null or uses < max_uses);
  if pc.code is null then
    return pg_catalog.jsonb_build_object('valid', false, 'message', 'Promo code is invalid or expired');
  end if;
  disc := case pc.discount_type
    when 'percent' then pg_catalog.round(amount * pc.discount_value / 100, 2)
    else least(amount, pc.discount_value)
  end;
  return pg_catalog.jsonb_build_object(
    'valid', true,
    'code', pc.code,
    'discount_type', pc.discount_type,
    'discount_value', pc.discount_value,
    'discount_bdt', disc,
    'final_bdt', greatest(0, amount - disc)
  );
end $$;
revoke all on function public.preview_promo_code(text, text) from public, anon;
grant execute on function public.preview_promo_code(text, text) to authenticated;

-- 8. Ensure execute grants on application & referral RPCs if already created
do $$ begin
  grant execute on function public.submit_volunteer_application(jsonb) to authenticated;
exception when undefined_function then null;
end $$;
do $$ begin
  grant execute on function public.submit_ca_application(jsonb) to authenticated;
exception when undefined_function then null;
end $$;
do $$ begin
  grant execute on function public.my_ca_referral_counts(text) to authenticated;
exception when undefined_function then null;
end $$;
