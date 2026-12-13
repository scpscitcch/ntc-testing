-- Phase B (T8): Security hardening & role enforcement
-- Safe / idempotent: uses CREATE OR REPLACE, DROP IF EXISTS, and constraint replacement.
-- Run AFTER v2-22-support-email-data.sql in the Supabase SQL Editor.
-- Does NOT modify v2-12-team-security-hardening.sql (5-wrong-tries-in-15m lockout stays intact).

-- ---------------------------------------------------------------------------
-- 1. Remove the v2-15 NTC-account auto-super_admin bypass & purge old tokens
-- ---------------------------------------------------------------------------
drop function if exists public.admin_login_with_account();
delete from public.admin_sessions where admin_id like 'acct:%';

do $$
begin
  if pg_catalog.to_regprocedure('public.admin_login(text)') is not null then
    execute 'revoke all on function public.admin_login(text) from public, anon, authenticated';
  end if;
  if pg_catalog.to_regprocedure('public.set_admin_password(text)') is not null then
    execute 'revoke all on function public.set_admin_password(text) from public, anon, authenticated';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Add booth_desk role to admin_accounts constraint
-- ---------------------------------------------------------------------------
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.admin_accounts'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%role%'
  loop
    execute format('alter table public.admin_accounts drop constraint if exists %I', c.conname);
  end loop;
end $$;

alter table public.admin_accounts
  add constraint admin_accounts_role_check
  check (role in (
    'super_admin',
    'finance_admin',
    'volunteer_ca_lead',
    'segment_judge',
    'cms_editor',
    'checkin_desk',
    'booth_desk'
  ));

-- ---------------------------------------------------------------------------
-- 3. Strengthen admin_check() to verify active account + current role
-- ---------------------------------------------------------------------------
create or replace function public.admin_check(t uuid, allowed text[] default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.admin_sessions;
  acc public.admin_accounts;
  eff_role pg_catalog.text;
begin
  select * into s
  from public.admin_sessions
  where token = t and expires > pg_catalog.now();

  if s.token is null or s.role is null or s.admin_id is null then
    raise exception 'Admin session expired. Sign in again.';
  end if;

  select * into acc
  from public.admin_accounts
  where username = s.admin_id and active;

  if acc.username is null then
    delete from public.admin_sessions where token = t;
    raise exception 'Admin account is inactive or no longer exists. Sign in again.';
  end if;

  eff_role := acc.role;
  if eff_role <> s.role then
    update public.admin_sessions set role = eff_role where token = t;
  end if;

  if allowed is not null and not (eff_role = 'super_admin' or eff_role = any(allowed)) then
    raise exception 'Your admin role cannot perform this action';
  end if;

  perform pg_catalog.set_config('app.admin_id', acc.username, true);
  return eff_role;
end $$;
revoke all on function public.admin_check(uuid, text[]) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Update admin_set_account() to allow booth_desk (still super_admin-only)
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_account(
  t uuid,
  p_username text,
  p_password text,
  p_role text,
  p_active boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.admin_check(t, array['super_admin']);
  if p_username !~ '^[a-zA-Z0-9._-]{3,40}$' then
    raise exception 'Username must be 3–40 characters (letters, numbers, ., _, -)';
  end if;
  if p_role not in (
    'super_admin',
    'finance_admin',
    'volunteer_ca_lead',
    'segment_judge',
    'cms_editor',
    'checkin_desk',
    'booth_desk'
  ) then
    raise exception 'Invalid admin role';
  end if;
  if p_username = 'admin' and p_active = false then
    raise exception 'The bootstrap admin cannot be disabled here';
  end if;
  if exists (
    select 1 from public.admin_accounts
    where username = p_username and role = 'super_admin' and active
  )
  and (p_role <> 'super_admin' or not coalesce(p_active, true))
  and (
    select pg_catalog.count(*) from public.admin_accounts
    where role = 'super_admin' and active
  ) <= 1 then
    raise exception 'Keep at least one active Super Admin';
  end if;
  if pg_catalog.length(coalesce(p_password, '')) > 0 and pg_catalog.length(p_password) < 20 then
    raise exception 'Admin passwords must be at least 20 characters';
  end if;

  if pg_catalog.length(coalesce(p_password, '')) > 0 then
    insert into public.admin_accounts(username, password_hash, role, active)
    values (
      p_username,
      extensions.crypt(pg_catalog.encode(extensions.digest(p_password, 'sha256'), 'hex'), extensions.gen_salt('bf', 10)),
      p_role,
      coalesce(p_active, true)
    )
    on conflict (username) do update
      set password_hash = excluded.password_hash,
          role = excluded.role,
          active = excluded.active;
  else
    update public.admin_accounts
    set role = p_role,
        active = coalesce(p_active, true)
    where username = p_username;
    if not found then
      raise exception 'Set a password when adding an admin';
    end if;
  end if;

  delete from public.admin_sessions where admin_id = p_username;
end $$;
revoke all on function public.admin_set_account(uuid, text, text, text, boolean) from public;
grant execute on function public.admin_set_account(uuid, text, text, text, boolean) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Update admin_data() for booth_desk (minimal payload) & site_config isolation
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
            where r.user_id = p.id
               or exists (select 1 from public.members m where m.registration_id = r.id and m.email = pg_catalog.lower(u.email)))
        ) order by p.full_name), '[]')
       from public.profiles p join auth.users u on u.id = p.id where p.deleted_at is null)
      else '[]'::pg_catalog.jsonb end,
    'events', case
      when role_ = 'checkin_desk' then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('slug', slug, 'name', name) order by name), '[]') from public.events)
      when role_ in ('super_admin', 'finance_admin', 'segment_judge', 'cms_editor', 'volunteer_ca_lead') then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(e) order by e.category, e.name), '[]') from public.events e)
      else '[]'::pg_catalog.jsonb end,
    'volunteers', case when role_ in ('super_admin', 'volunteer_ca_lead') then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(a) || pg_catalog.jsonb_build_object('full_name', p.full_name, 'email', u.email, 'exam_code', p.exam_code) order by a.status, p.full_name), '[]') from public.volunteer_applications a join public.profiles p on p.id = a.user_id join auth.users u on u.id = a.user_id) else '[]'::pg_catalog.jsonb end,
    'cas', case when role_ in ('super_admin', 'volunteer_ca_lead') then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(a) || pg_catalog.jsonb_build_object('full_name', p.full_name, 'email', u.email, 'exam_code', p.exam_code, 'referrals_total', (select pg_catalog.count(*) from public.profiles rp where rp.referred_by_ca = a.ca_code), 'referrals_confirmed', (select pg_catalog.count(distinct rp.id) from public.profiles rp join public.registrations rr on rr.user_id = rp.id and rr.status = 'approved' where rp.referred_by_ca = a.ca_code)) order by a.status, p.full_name), '[]') from public.ca_applications a join public.profiles p on p.id = a.user_id join auth.users u on u.id = a.user_id) else '[]'::pg_catalog.jsonb end,
    'site_config', case when role_ = 'super_admin' then (select pg_catalog.to_jsonb(c) from public.site_config c where id = true) else '{}'::pg_catalog.jsonb end,
    'promos', case when role_ in ('super_admin', 'finance_admin') then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.created_at desc), '[]') from public.promo_codes x) else '[]'::pg_catalog.jsonb end,
    'accounts', case when role_ = 'super_admin' then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('username', username, 'role', role, 'active', active, 'created_at', created_at) order by username), '[]') from public.admin_accounts) else '[]'::pg_catalog.jsonb end
  );
end $$;
revoke all on function public.admin_data(uuid) from public;
grant execute on function public.admin_data(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Make site_config writes strictly super_admin-only
-- ---------------------------------------------------------------------------
create or replace function public.admin_save_site_config(t uuid, p_config jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.admin_check(t, array['super_admin']);
  update public.site_config set
    maintenance_mode = coalesce((p_config->>'maintenance_mode')::pg_catalog.bool, false),
    maintenance_message = pg_catalog.left(coalesce(p_config->>'maintenance_message', ''), 500),
    registrations_open = coalesce((p_config->>'registrations_open')::pg_catalog.bool, false),
    volunteer_apps_open = coalesce((p_config->>'volunteer_apps_open')::pg_catalog.bool, false),
    ca_apps_open = coalesce((p_config->>'ca_apps_open')::pg_catalog.bool, false),
    results_public = coalesce((p_config->>'results_public')::pg_catalog.bool, false),
    announcement_enabled = coalesce((p_config->>'announcement_enabled')::pg_catalog.bool, false),
    announcement_text = pg_catalog.left(coalesce(p_config->>'announcement_text', ''), 500),
    announcement_url = pg_catalog.left(coalesce(p_config->>'announcement_url', ''), 500),
    teaser_video_url = pg_catalog.left(coalesce(p_config->>'teaser_video_url', ''), 500),
    registration_opens = case when p_config ? 'registration_opens' then nullif(p_config->>'registration_opens', '')::pg_catalog.timestamptz else registration_opens end,
    event_start = nullif(p_config->>'event_start', '')::pg_catalog.timestamptz,
    event_end = case when p_config ? 'event_end' then nullif(p_config->>'event_end', '')::pg_catalog.timestamptz else event_end end,
    registration_deadline = nullif(p_config->>'registration_deadline', '')::pg_catalog.timestamptz,
    bkash_number = pg_catalog.left(coalesce(p_config->>'bkash_number', ''), 40),
    nagad_number = pg_catalog.left(coalesce(p_config->>'nagad_number', ''), 40),
    rocket_number = pg_catalog.left(coalesce(p_config->>'rocket_number', ''), 40),
    payment_instructions = pg_catalog.left(coalesce(p_config->>'payment_instructions', ''), 1000),
    show_schedule = coalesce((p_config->>'show_schedule')::pg_catalog.bool, true),
    show_sponsors = coalesce((p_config->>'show_sponsors')::pg_catalog.bool, true),
    show_faqs = coalesce((p_config->>'show_faqs')::pg_catalog.bool, true),
    show_gallery = coalesce((p_config->>'show_gallery')::pg_catalog.bool, true),
    show_notices = coalesce((p_config->>'show_notices')::pg_catalog.bool, true),
    show_certificate_verification = coalesce((p_config->>'show_certificate_verification')::pg_catalog.bool, true),
    notify_open = coalesce((p_config->>'notify_open')::pg_catalog.bool, notify_open),
    updated_at = pg_catalog.now()
  where id = true;
end $$;
revoke all on function public.admin_save_site_config(uuid, jsonb) from public;
grant execute on function public.admin_save_site_config(uuid, jsonb) to anon, authenticated;

create or replace function public.admin_typing_settings(t uuid, p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  cfg public.site_config;
begin
  perform public.admin_check(t, array['super_admin']);
  update public.site_config set
    typing_exam_open = case when p ? 'open' then coalesce((p->>'open')::pg_catalog.bool, false) else typing_exam_open end,
    typing_min_accuracy = case when p ? 'min_accuracy' then greatest(0, least(100, (p->>'min_accuracy')::pg_catalog.numeric)) else typing_min_accuracy end,
    typing_error_penalty = case when p ? 'error_penalty' then greatest(0, least(10, (p->>'error_penalty')::pg_catalog.numeric)) else typing_error_penalty end,
    updated_at = pg_catalog.now()
  where id = true
  returning * into cfg;
  return pg_catalog.jsonb_build_object(
    'open', cfg.typing_exam_open,
    'min_accuracy', cfg.typing_min_accuracy,
    'error_penalty', cfg.typing_error_penalty
  );
end $$;
revoke all on function public.admin_typing_settings(uuid, jsonb) from public;
grant execute on function public.admin_typing_settings(uuid, jsonb) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 7. Tighten Cyber Pass admin RPCs to check allowed roles via admin_check()
-- ---------------------------------------------------------------------------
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
  ) order by o.created_at desc), '[]'::pg_catalog.jsonb)
  into v_orders
  from public.cyber_pass_orders o
  join auth.users u on u.id = o.user_id
  left join public.profiles p on p.id = o.user_id;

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

create or replace function public.admin_cyber_pass_settings_update(
  t uuid,
  p_price integer,
  p_active boolean,
  p_instructions text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.admin_check(t, array['finance_admin']);
  if p_price is null or p_price < 1 or p_price > 10000 then
    raise exception 'Price must be between ৳1 and ৳10,000';
  end if;
  if pg_catalog.length(coalesce(p_instructions, '')) > 2000 then
    raise exception 'Payment instructions are too long';
  end if;
  update public.cyber_pass_settings
  set price = p_price,
      active = coalesce(p_active, false),
      payment_instructions = trim(coalesce(p_instructions, '')),
      updated_at = pg_catalog.now()
  where id = 1;
end $$;
revoke all on function public.admin_cyber_pass_settings_update(uuid, integer, boolean, text) from public;
grant execute on function public.admin_cyber_pass_settings_update(uuid, integer, boolean, text) to anon, authenticated;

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
  where id = p_order;
  if not found then
    raise exception 'Cyber Pass order not found';
  end if;
end $$;
revoke all on function public.admin_cyber_pass_update(uuid, uuid, text) from public;
grant execute on function public.admin_cyber_pass_update(uuid, uuid, text) to anon, authenticated;

notify pgrst, 'reload schema';
