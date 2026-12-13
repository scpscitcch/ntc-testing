-- v2-30 (Phase D, T17): Offline Booth Desk & Claimable Profiles (Option A)
-- Run AFTER v2-29-t13-person-view.sql and STRICTLY BEFORE v2-31-t15-database-reset.sql.
-- Idempotent (CREATE OR REPLACE / IF NOT EXISTS). Leaves legacy walk-in tables untouched.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- 1. Option A Schema Adjustments: detach profiles.id from auth.users FK,
--    enable ON UPDATE CASCADE across child tables, add booth/receipt/claim tables
-- ---------------------------------------------------------------------------
alter table public.profiles
  drop constraint if exists profiles_id_fkey;

alter table public.profiles
  alter column id set default pg_catalog.gen_random_uuid();

alter table public.profiles
  add column if not exists source text not null default 'online',
  add column if not exists created_by_admin text,
  add column if not exists claimed_at timestamptz,
  add column if not exists booth_email text;

alter table public.profiles drop constraint if exists profiles_source_check;
alter table public.profiles
  add constraint profiles_source_check check (source in ('online', 'booth'));

alter table public.profiles drop constraint if exists profiles_booth_email_len;
alter table public.profiles
  add constraint profiles_booth_email_len check (booth_email is null or pg_catalog.length(booth_email) <= 200);

create index if not exists profiles_booth_email_idx
  on public.profiles(pg_catalog.lower(booth_email))
  where booth_email is not null;

-- Private hashed claim codes (never exposed on profiles or list RPCs)
create table if not exists public.booth_claim_codes (
  profile_id uuid primary key references public.profiles(id) on update cascade on delete cascade,
  claim_code_hash text not null,
  created_at timestamptz not null default pg_catalog.now()
);
alter table public.booth_claim_codes enable row level security;
revoke all on public.booth_claim_codes from public, anon, authenticated;

-- Rate-limit claim attempts (mirrors v2-16 login_lookups: 20 per 15 minutes)
create table if not exists public.claim_attempts (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  user_id uuid,
  at timestamptz not null default pg_catalog.now()
);
create index if not exists claim_attempts_ip_at_idx on public.claim_attempts(ip_hash, at);
alter table public.claim_attempts enable row level security;
revoke all on public.claim_attempts from public, anon, authenticated;

-- Convert all child FKs referencing public.profiles(id) to ON UPDATE CASCADE,
-- and re-point cyber_pass_orders.user_id from auth.users(id) to public.profiles(id).
do $$
declare
  c record;
begin
  -- Drop any existing FK on each target column cleanly regardless of auto-generated name
  for c in
    select conrelid::regclass as tbl, conname
    from pg_constraint
    where contype = 'f'
      and conrelid in (
        'public.registrations'::regclass,
        'public.cyber_pass_orders'::regclass,
        'public.gate_pass_scans'::regclass,
        'public.refund_queue'::regclass,
        'public.certificates'::regclass,
        'public.user_notifications'::regclass,
        'public.support_tickets'::regclass,
        'public.volunteers'::regclass,
        'public.volunteer_applications'::regclass,
        'public.ca_applications'::regclass,
        'public.typing_attempts'::regclass
      )
      and confrelid in ('public.profiles'::regclass, 'auth.users'::regclass)
  loop
    execute pg_catalog.format('alter table %s drop constraint if exists %I', c.tbl, c.conname);
  end loop;
end $$;

alter table public.registrations
  add constraint registrations_user_id_fkey
  foreign key (user_id) references public.profiles(id) on update cascade on delete cascade;

alter table public.cyber_pass_orders
  add constraint cyber_pass_orders_user_id_fkey
  foreign key (user_id) references public.profiles(id) on update cascade on delete cascade;

alter table public.gate_pass_scans
  add constraint gate_pass_scans_user_id_fkey
  foreign key (user_id) references public.profiles(id) on update cascade on delete cascade;

alter table public.refund_queue
  add constraint refund_queue_user_id_fkey
  foreign key (user_id) references public.profiles(id) on update cascade on delete cascade;

alter table public.certificates
  add constraint certificates_recipient_id_fkey
  foreign key (recipient_id) references public.profiles(id) on update cascade on delete set null;

alter table public.user_notifications
  add constraint user_notifications_user_id_fkey
  foreign key (user_id) references public.profiles(id) on update cascade on delete cascade;

alter table public.support_tickets
  add constraint support_tickets_user_id_fkey
  foreign key (user_id) references public.profiles(id) on update cascade on delete set null;

alter table public.volunteers
  add constraint volunteers_user_id_fkey
  foreign key (user_id) references public.profiles(id) on update cascade on delete cascade;

alter table public.volunteer_applications
  add constraint volunteer_applications_user_id_fkey
  foreign key (user_id) references public.profiles(id) on update cascade on delete cascade;

alter table public.ca_applications
  add constraint ca_applications_user_id_fkey
  foreign key (user_id) references public.profiles(id) on update cascade on delete cascade;

alter table public.typing_attempts
  add constraint typing_attempts_user_id_fkey
  foreign key (user_id) references public.profiles(id) on update cascade on delete cascade;

-- Registrations booth attribution, consent tracking & payment method
alter table public.registrations
  add column if not exists source text not null default 'online',
  add column if not exists receipt_no text,
  add column if not exists collected_by_admin text,
  add column if not exists collected_at timestamptz,
  add column if not exists payment_method text not null default 'online',
  add column if not exists guardian_consent_at_desk boolean not null default false,
  add column if not exists guardian_consent_by text,
  add column if not exists guardian_consent_at timestamptz;

alter table public.registrations drop constraint if exists registrations_source_check;
alter table public.registrations
  add constraint registrations_source_check check (source in ('online', 'booth'));

alter table public.registrations drop constraint if exists registrations_payment_method_check;
alter table public.registrations
  add constraint registrations_payment_method_check check (payment_method in ('online', 'cash', 'free'));

create index if not exists registrations_receipt_no_idx
  on public.registrations(receipt_no)
  where receipt_no is not null;

-- Cyber Pass orders booth attribution & nullable txn_id when source = 'booth'
alter table public.cyber_pass_orders
  add column if not exists source text not null default 'online',
  add column if not exists receipt_no text,
  add column if not exists collected_by_admin text,
  add column if not exists collected_at timestamptz,
  add column if not exists payment_method text not null default 'online';

alter table public.cyber_pass_orders alter column txn_id drop not null;

do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.cyber_pass_orders'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%txn_id%'
  loop
    execute pg_catalog.format('alter table public.cyber_pass_orders drop constraint if exists %I', c.conname);
  end loop;
end $$;

alter table public.cyber_pass_orders drop constraint if exists cyber_pass_orders_source_check;
alter table public.cyber_pass_orders
  add constraint cyber_pass_orders_source_check check (source in ('online', 'booth'));

alter table public.cyber_pass_orders drop constraint if exists cyber_pass_orders_payment_method_check;
alter table public.cyber_pass_orders
  add constraint cyber_pass_orders_payment_method_check check (payment_method in ('online', 'cash'));

alter table public.cyber_pass_orders drop constraint if exists cyber_pass_orders_txn_source_check;
alter table public.cyber_pass_orders
  add constraint cyber_pass_orders_txn_source_check check (
    (source = 'booth' and txn_id is null)
    or (source = 'online' and txn_id is not null and pg_catalog.length(pg_catalog.btrim(txn_id)) between 4 and 80)
  );

-- Master booth receipts ledger (one unique receipt number per booth checkout; cascades on profile reset)
create sequence if not exists public.booth_receipt_seq;

create table if not exists public.booth_receipts (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  receipt_no text not null unique,
  user_id uuid not null references public.profiles(id) on update cascade on delete cascade,
  collected_by_admin text not null,
  collected_at timestamptz not null default pg_catalog.now(),
  collected_date date not null default ((pg_catalog.now() at time zone 'Asia/Dhaka')::date),
  subtotal_bdt numeric(10,2) not null check (subtotal_bdt >= 0),
  discount_bdt numeric(10,2) not null default 0 check (discount_bdt >= 0),
  net_total_bdt numeric(10,2) not null check (net_total_bdt >= 0),
  cash_received_bdt numeric(10,2) not null check (cash_received_bdt >= 0),
  change_bdt numeric(10,2) not null default 0 check (change_bdt >= 0),
  promo_code text,
  includes_cyber_pass boolean not null default false,
  cyber_pass_amount_bdt integer not null default 0,
  registrations_count int not null default 0,
  guardian_consent_at_desk boolean not null default false,
  under_13 boolean not null default false,
  consent_confirmed_by text,
  consent_confirmed_at timestamptz,
  items jsonb not null default '[]'::jsonb
);

create index if not exists booth_receipts_admin_date_idx
  on public.booth_receipts(collected_by_admin, collected_date desc, collected_at desc);

alter table public.booth_receipts enable row level security;
revoke all on public.booth_receipts from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Protect booth fields on profiles & keep online phone-unique intact
-- ---------------------------------------------------------------------------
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
      new.source := 'online';
      new.created_by_admin := null;
      new.claimed_at := null;
      new.booth_email := null;
      new.institution_normalized := pg_catalog.regexp_replace(pg_catalog.lower(trim(coalesce(new.school, ''))), '\s+', ' ', 'g');
    else
      new.ban_reason := old.ban_reason;
      new.banned_at := old.banned_at;
      new.deleted_at := old.deleted_at;
      new.archived_at := old.archived_at;
      new.archived_by := old.archived_by;
      new.archive_reason := old.archive_reason;
      new.student_id := old.student_id;
      new.source := old.source;
      new.created_by_admin := old.created_by_admin;
      new.claimed_at := old.claimed_at;
      new.booth_email := old.booth_email;
      new.institution_normalized := old.institution_normalized;
    end if;
  end if;
  return new;
end $$;

create or replace function public.v2_profile_phone_unique()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_norm pg_catalog.text := public.normalize_phone(new.phone);
  v_is_online pg_catalog.bool := (coalesce(new.source, 'online') <> 'booth' or new.claimed_at is not null);
begin
  if new.deleted_at is null
     and new.phone is not null
     and pg_catalog.length(v_norm) >= 7
     and (tg_op = 'INSERT' or v_norm is distinct from public.normalize_phone(old.phone) or coalesce(new.source, 'online') is distinct from coalesce(old.source, 'online') or new.claimed_at is distinct from old.claimed_at) then
    if v_is_online then
      if exists(
        select 1 from public.profiles p
        where p.id <> new.id
          and p.deleted_at is null
          and (coalesce(p.source, 'online') <> 'booth' or p.claimed_at is not null)
          and public.normalize_phone(p.phone) = v_norm
      ) then
        raise exception 'This phone number is already used by another account.';
      end if;
    else
      if exists(
        select 1 from public.profiles p
        where p.id <> new.id
          and p.deleted_at is null
          and p.source = 'booth'
          and p.claimed_at is null
          and public.normalize_phone(p.phone) = v_norm
      ) then
        raise exception 'An unclaimed booth profile already exists for this phone number.';
      end if;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists v2_profile_phone_unique on public.profiles;
create trigger v2_profile_phone_unique
  before insert or update of phone, source, claimed_at on public.profiles
  for each row execute function public.v2_profile_phone_unique();

create or replace function public.check_phone_available(p_phone text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  norm pg_catalog.text := public.normalize_phone(p_phone);
begin
  if pg_catalog.length(norm) < 7 then
    return false;
  end if;
  return not exists(
    select 1
    from public.profiles p
    where p.deleted_at is null
      and (coalesce(p.source, 'online') <> 'booth' or p.claimed_at is not null)
      and public.normalize_phone(p.phone) = norm
      and (auth.uid() is null or p.id <> auth.uid())
  );
end $$;
revoke all on function public.check_phone_available(text) from public;
grant execute on function public.check_phone_available(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Helpers for receipt & claim codes
-- ---------------------------------------------------------------------------
create or replace function public.next_booth_receipt_no()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_date pg_catalog.text := pg_catalog.to_char((pg_catalog.now() at time zone 'Asia/Dhaka'), 'YYYYMMDD');
  v_seq pg_catalog.bigint;
  v_cand pg_catalog.text;
begin
  loop
    v_seq := pg_catalog.nextval('public.booth_receipt_seq');
    v_cand := 'BTH-' || v_date || '-' || pg_catalog.lpad(v_seq::pg_catalog.text, 4, '0');
    exit when not exists(select 1 from public.booth_receipts where receipt_no = v_cand);
  end loop;
  return v_cand;
end $$;
revoke all on function public.next_booth_receipt_no() from public, anon, authenticated;

create or replace function public.new_booth_claim_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_alphabet pg_catalog.text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_code pg_catalog.text := '';
  v_bytes pg_catalog.bytea := extensions.gen_random_bytes(8);
  i int;
begin
  for i in 0..7 loop
    v_code := v_code || pg_catalog.substr(v_alphabet, (pg_catalog.get_byte(v_bytes, i) % 31) + 1, 1);
  end loop;
  return v_code;
end $$;
revoke all on function public.new_booth_claim_code() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Booth RPCs (booth_desk and super_admin only)
-- ---------------------------------------------------------------------------
create or replace function public.admin_booth_bootstrap(t uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role pg_catalog.text;
  v_cp public.cyber_pass_settings;
begin
  v_role := public.admin_check(t, array['booth_desk']);
  select * into v_cp from public.cyber_pass_settings where id = 1;

  return pg_catalog.jsonb_build_object(
    'role', v_role,
    'admin_id', pg_catalog.current_setting('app.admin_id', true),
    'today_dhaka', (pg_catalog.now() at time zone 'Asia/Dhaka')::pg_catalog.date,
    'events', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'slug', e.slug,
        'name', e.name,
        'category', e.category,
        'team_min', e.team_min,
        'team_max', e.team_max,
        'fee', e.fee,
        'min_class', e.min_class,
        'max_class', e.max_class,
        'is_open', e.is_open
      ) order by e.category, e.name)
      from public.events e
      where coalesce(e.is_hidden, false) = false
        and e.is_open = true
    ), '[]'::pg_catalog.jsonb),
    'cyber_pass', pg_catalog.jsonb_build_object(
      'active', coalesce(v_cp.active, false),
      'price', coalesce(v_cp.price, 250),
      'quiz_slugs', array['it-olympiad','quiz-marvel-dc','quiz-anime','quiz-gaming']
    ),
    'promos', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'code', x.code,
        'discount_type', x.discount_type,
        'discount_value', x.discount_value,
        'scope', x.scope
      ) order by x.code)
      from (
        select p.code, p.discount_type, p.discount_value, 'promo' as scope
        from public.promo_codes p
        where p.active = true
          and (p.expires_at is null or p.expires_at > pg_catalog.now())
          and (p.max_uses is null or p.uses < p.max_uses)
        union all
        select ca.ca_code as code, ca.discount_type, ca.discount_value, 'ca' as scope
        from public.ca_applications ca
        where ca.status = 'approved'
          and ca.ca_code is not null
          and ca.discount_value > 0
      ) x
    ), '[]'::pg_catalog.jsonb)
  );
end $$;
revoke all on function public.admin_booth_bootstrap(uuid) from public;
grant execute on function public.admin_booth_bootstrap(uuid) to anon, authenticated;

create or replace function public.admin_booth_lookup_phone(t uuid, p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
      'guardian_phone', p_rec.guardian_phone,
      'consent', p_rec.consent,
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
end $$;
revoke all on function public.admin_booth_lookup_phone(uuid, text) from public;
grant execute on function public.admin_booth_lookup_phone(uuid, text) to anon, authenticated;

create or replace function public.admin_booth_register(t uuid, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
  v_gphone pg_catalog.text := nullif(pg_catalog.btrim(coalesce(p_payload->>'guardian_phone', '')), '');
  v_under13 pg_catalog.bool := coalesce((p_payload->>'under_13')::pg_catalog.bool, false);
  v_consent pg_catalog.bool := coalesce((p_payload->>'guardian_consent')::pg_catalog.bool, false);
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
  if v_gphone is not null and (pg_catalog.length(public.normalize_phone(v_gphone)) < 7 or pg_catalog.length(v_gphone) > 20) then
    raise exception 'Enter a valid guardian phone number or leave it blank';
  end if;
  if (v_under13 or v_class in (5, 6, 7)) and not v_consent then
    raise exception 'Guardian consent must be confirmed at the desk for students under 13 or in Classes 5-7';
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
        booth_email = coalesce(nullif(p_rec.booth_email, ''), v_email),
        guardian_phone = coalesce(v_gphone, p_rec.guardian_phone),
        consent = (p_rec.consent or v_consent)
    where id = p_rec.id
    returning * into p_rec;
  else
    if v_email is not null and exists(
      select 1 from auth.users u where pg_catalog.lower(u.email) = v_email
    ) then
      raise exception 'An online account already uses this email. Look them up by their registered phone number.';
    end if;

    insert into public.profiles(
      full_name, address, phone, school, class,
      guardian_phone, consent, source, created_by_admin, booth_email
    ) values (
      v_name, '', v_phone, v_school, v_class,
      v_gphone, v_consent, 'booth', v_aid, v_email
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
          source, receipt_no, collected_by_admin, collected_at, payment_method,
          guardian_consent_at_desk, guardian_consent_by, guardian_consent_at
        ) values (
          v_qslug, p_rec.id, null, null, null, null, 0,
          'approved', p_rec.full_name, v_lead_email, p_rec.phone, array[p_rec.full_name],
          'booth', v_receipt_no, v_aid, v_now, 'free',
          v_consent, case when v_consent then v_aid end, case when v_consent then v_now end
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
      source, receipt_no, collected_by_admin, collected_at, payment_method,
      guardian_consent_at_desk, guardian_consent_by, guardian_consent_at
    ) values (
      v_slug, p_rec.id, v_team, null, null,
      case when v_line_disc > 0 then v_promo_in end,
      v_line_net,
      'approved', p_rec.full_name, v_lead_email, p_rec.phone, v_all_names,
      'booth', v_receipt_no, v_aid, v_now,
      case when v_line_net > 0 then 'cash' else 'free' end,
      v_consent, case when v_consent then v_aid end, case when v_consent then v_now end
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
    promo_code, includes_cyber_pass, cyber_pass_amount_bdt, registrations_count,
    guardian_consent_at_desk, under_13, consent_confirmed_by, consent_confirmed_at, items
  ) values (
    v_receipt_no, p_rec.id, v_aid, v_now, v_today,
    v_subtotal, v_events_disc, v_net_total, v_cash_in, v_change,
    case when v_events_disc > 0 then v_promo_in end, v_include_cp, v_cp_price, v_reg_count,
    v_consent, v_under13, case when v_consent then v_aid end, case when v_consent then v_now end, v_items_out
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
end $$;
revoke all on function public.admin_booth_register(uuid, jsonb) from public;
grant execute on function public.admin_booth_register(uuid, jsonb) to anon, authenticated;

create or replace function public.admin_booth_daily_report(t uuid, p_date date default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role pg_catalog.text;
  v_aid pg_catalog.text;
  v_today pg_catalog.date := (pg_catalog.now() at time zone 'Asia/Dhaka')::pg_catalog.date;
  v_summary pg_catalog.jsonb;
  v_receipts pg_catalog.jsonb;
begin
  v_role := public.admin_check(t, array['booth_desk']);
  v_aid := pg_catalog.current_setting('app.admin_id', true);

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'collected_date', q.collected_date,
    'admin_id', q.collected_by_admin,
    'people_count', q.people_count,
    'registrations_count', q.registrations_count,
    'cyber_pass_count', q.cyber_pass_count,
    'total_cash', q.total_cash,
    'cash_received', q.cash_received
  ) order by q.collected_date desc, q.collected_by_admin asc), '[]'::pg_catalog.jsonb)
  into v_summary
  from (
    select
      br.collected_date,
      br.collected_by_admin,
      pg_catalog.count(distinct br.user_id)::pg_catalog.int4 as people_count,
      coalesce(pg_catalog.sum(br.registrations_count), 0)::pg_catalog.int4 as registrations_count,
      pg_catalog.count(*) filter (where br.includes_cyber_pass)::pg_catalog.int4 as cyber_pass_count,
      coalesce(pg_catalog.sum(br.net_total_bdt), 0)::pg_catalog.numeric(10,2) as total_cash,
      coalesce(pg_catalog.sum(br.cash_received_bdt), 0)::pg_catalog.numeric(10,2) as cash_received
    from public.booth_receipts br
    join public.profiles p on p.id = br.user_id
    where p.deleted_at is null
      and p.archived_at is null
      and (v_role = 'super_admin' or br.collected_by_admin = v_aid)
      and (p_date is null or br.collected_date = p_date)
    group by br.collected_date, br.collected_by_admin
  ) q;

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'receipt_no', br.receipt_no,
    'collected_at', br.collected_at,
    'collected_date', br.collected_date,
    'admin_id', br.collected_by_admin,
    'user_id', br.user_id,
    'exam_code', p.exam_code,
    'full_name', p.full_name,
    'phone', p.phone,
    'registrations_count', br.registrations_count,
    'includes_cyber_pass', br.includes_cyber_pass,
    'subtotal_bdt', br.subtotal_bdt,
    'discount_bdt', br.discount_bdt,
    'net_total_bdt', br.net_total_bdt,
    'cash_received_bdt', br.cash_received_bdt,
    'change_bdt', br.change_bdt,
    'promo_code', br.promo_code,
    'items', br.items
  ) order by br.collected_at desc), '[]'::pg_catalog.jsonb)
  into v_receipts
  from (
    select br.*
    from public.booth_receipts br
    join public.profiles p on p.id = br.user_id
    where p.deleted_at is null
      and p.archived_at is null
      and (v_role = 'super_admin' or br.collected_by_admin = v_aid)
      and (p_date is null or br.collected_date = p_date)
    order by br.collected_at desc
    limit 200
  ) br
  join public.profiles p on p.id = br.user_id;

  return pg_catalog.jsonb_build_object(
    'role', v_role,
    'today_dhaka', v_today,
    'filter_date', p_date,
    'by_admin_day', v_summary,
    'receipts', v_receipts
  );
end $$;
revoke all on function public.admin_booth_daily_report(uuid, date) from public;
grant execute on function public.admin_booth_daily_report(uuid, date) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Participant Claim RPC (verified auth email match OR phone + claim code)
-- ---------------------------------------------------------------------------
create or replace function public.claim_booth_profile(p_phone text default null, p_claim_code text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
          guardian_phone = coalesce(guardian_phone, v_booth.guardian_phone),
          consent = (consent or v_booth.consent),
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
end $$;
revoke all on function public.claim_booth_profile(text, text) from public, anon;
grant execute on function public.claim_booth_profile(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Update existing admin & lookup RPCs from INNER JOIN auth.users to LEFT JOIN auth.users
--    (so unclaimed booth participants appear in directory, check-in, archived, cyber pass, person view)
-- ---------------------------------------------------------------------------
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
        'email', coalesce(u.email, p.booth_email),
        'phone', p.phone,
        'school', p.school,
        'class', p.class,
        'source', coalesce(p.source, 'online'),
        'archived_at', p.archived_at,
        'archived_by', p.archived_by,
        'archive_reason', p.archive_reason,
        'regs_count', (select pg_catalog.count(*) from public.registrations r where r.user_id = p.id)
      ) order by p.archived_at desc), '[]'::pg_catalog.jsonb)
      from public.profiles p
      left join auth.users u on u.id = p.id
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
             then pg_catalog.jsonb_build_object('phone', null, 'guardian_phone', null, 'consent', false, 'booth_email', null)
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
              when role_ = 'checkin_desk' then pg_catalog.to_jsonb(r) - 'txn_id' - 'payer_phone' - 'promo_code' - 'admin_note' - 'payment_amount_bdt' - 'score' - 'tie_breaker_rank' - 'leader_email' - 'leader_phone' - 'member_names'
              when role_ = 'segment_judge' then pg_catalog.to_jsonb(r) - 'txn_id' - 'payer_phone' - 'promo_code' - 'admin_note' - 'payment_amount_bdt' - 'leader_email' - 'leader_phone' - 'member_names'
              else pg_catalog.to_jsonb(r)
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
    'email', coalesce(u.email, p.booth_email),
    'source', coalesce(o.source, 'online'),
    'payment_method', coalesce(o.payment_method, 'online'),
    'receipt_no', o.receipt_no,
    'txn_id', o.txn_id,
    'amount', o.amount,
    'status', o.status,
    'admin_note', o.admin_note,
    'created_at', o.created_at,
    'reviewed_at', o.reviewed_at
  ) order by o.created_at desc), '[]'::jsonb)
  into v_orders
  from public.cyber_pass_orders o
  join public.profiles p on p.id = o.user_id
  left join auth.users u on u.id = o.user_id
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
        'email', coalesce(u.email, p.booth_email),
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
    left join auth.users u on u.id = p.id
    where coalesce(r.txn_id, '') <> ''
      and r.status = 'pending'
      and r.archived_at is null
      and p.deleted_at is null
      and p.archived_at is null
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
      from public.profiles p left join auth.users u on u.id = p.id
      where p.deleted_at is null
        and p.archived_at is null
        and (
          p.exam_code = q
          or pg_catalog.lower(coalesce(u.email, p.booth_email, '')) = pg_catalog.lower(q)
          or public.normalize_phone(p.phone) = public.normalize_phone(q)
        )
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
        select 'account' kind, p.id, p.exam_code, p.full_name name, p.phone, pg_catalog.lower(coalesce(u.email, p.booth_email, '')) email
        from public.profiles p left join auth.users u on u.id = p.id
        where p.deleted_at is null and p.archived_at is null
        union all
        select 'walkin', w.id, w.exam_code, w.full_name, w.phone, pg_catalog.lower(w.email)
        from public.walk_in_participants w where w.deleted_at is null
      ) allp where phone <> '' group by pg_catalog.regexp_replace(phone, '\D', '', 'g') having pg_catalog.count(*) > 1
      union all
      select 'email', pg_catalog.lower(email),
        pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind', kind, 'id', id, 'exam_code', exam_code, 'name', name, 'email', email))
      from (
        select 'account' kind, p.id, p.exam_code, p.full_name name, pg_catalog.lower(coalesce(u.email, p.booth_email, '')) email
        from public.profiles p left join auth.users u on u.id = p.id
        where p.deleted_at is null and p.archived_at is null and coalesce(u.email, p.booth_email, '') <> ''
        union all
        select 'walkin', w.id, w.exam_code, w.full_name, pg_catalog.lower(w.email)
        from public.walk_in_participants w where w.deleted_at is null and w.email <> ''
      ) e group by pg_catalog.lower(email) having pg_catalog.count(*) > 1
      union all
      select 'student_id', pg_catalog.lower(student_id),
        pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind', kind, 'id', id, 'exam_code', exam_code, 'name', name, 'email', email))
      from (
        select 'account' kind, p.id, p.exam_code, p.full_name name, p.student_id, pg_catalog.lower(coalesce(u.email, p.booth_email, '')) email
        from public.profiles p left join auth.users u on u.id = p.id
        where p.deleted_at is null and p.archived_at is null and p.student_id <> ''
        union all
        select 'walkin', w.id, w.exam_code, w.full_name, w.student_id, pg_catalog.lower(w.email)
        from public.walk_in_participants w where w.deleted_at is null and w.student_id <> ''
      ) s group by pg_catalog.lower(student_id) having pg_catalog.count(*) > 1
    ) d
  );
end $function$;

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
  v_cp_method pg_catalog.text;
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
        v_method := case
          when v_reg.payment_method = 'cash' or v_reg.source = 'booth' or coalesce(v_reg.txn_id, '') ~* '^(cash|booth)' then 'cash'
          else 'online'
        end;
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
          coalesce(nullif(v_reg.receipt_no, ''), v_reg.txn_id, ''),
          'Approved as volunteer',
          'pending',
          coalesce(nullif(aid, ''), 'volunteer_ca_lead')
        );
        v_queued_refunds := v_queued_refunds + 1;
      end if;
    end loop;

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
        v_cp_method := case
          when v_cp.payment_method = 'cash' or v_cp.source = 'booth' then 'cash'
          else 'online'
        end;
        insert into public.refund_queue(
          user_id, cyber_pass_order_id, item_label, amount_bdt, payment_method,
          receipt_or_txn, reason, status, created_by
        )
        values (
          p_id,
          v_cp.id,
          'Cyber Pass',
          v_cp.amount,
          v_cp_method,
          coalesce(nullif(v_cp.receipt_no, ''), v_cp.txn_id, ''),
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

create or replace function public.admin_person_view(t uuid, p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  role_ pg_catalog.text;
  p_rec public.profiles;
  v_email pg_catalog.text;
  v_today pg_catalog.date := (pg_catalog.now() at time zone 'Asia/Dhaka')::pg_catalog.date;
  v_see_contact pg_catalog.bool := false;
  v_see_guardian pg_catalog.bool := false;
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
  v_see_guardian := role_ = 'super_admin';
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
      'guardian_phone', case when v_see_guardian then p_rec.guardian_phone else null end,
      'consent', case when v_see_guardian then p_rec.consent else null end,
      'address', case when v_see_guardian then p_rec.address else null end,
      'facebook_url', case when v_see_guardian then p_rec.facebook_url else null end,
      'instagram_url', case when v_see_guardian then p_rec.instagram_url else null end,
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
end $$;

notify pgrst, 'reload schema';
