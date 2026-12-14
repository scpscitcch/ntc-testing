-- v2-38: Admin profile details (name, email, phone, club, school/college ID, compressed photo)
-- and server-session desk registration attribution (registered_by_admin, collected_by_admin, amount, time).
-- Idempotent. Run on ntc-test only.

-- ---------------------------------------------------------------------------
-- 1. Admin account profile columns (private to public.admin_accounts, RLS enabled)
-- ---------------------------------------------------------------------------
alter table public.admin_accounts
  add column if not exists full_name text,
  add column if not exists phone text,
  add column if not exists club text,
  add column if not exists school_college_id text,
  add column if not exists photo_data text;

alter table public.admin_accounts drop constraint if exists admin_accounts_club_check;
alter table public.admin_accounts
  add constraint admin_accounts_club_check
  check (club is null or club in ('ITC', 'CH'));

alter table public.admin_accounts drop constraint if exists admin_accounts_photo_check;
alter table public.admin_accounts
  add constraint admin_accounts_photo_check
  check (
    photo_data is null
    or (
      pg_catalog.length(photo_data) <= 200000
      and photo_data ~ '^data:image/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$'
    )
  );

-- ---------------------------------------------------------------------------
-- 2. Desk registration attribution columns (backfill stays null for old records
--    so UI shows existing values and "Not provided" for missing fields)
-- ---------------------------------------------------------------------------
alter table public.registrations
  add column if not exists registered_by_admin text;

alter table public.cyber_pass_orders
  add column if not exists registered_by_admin text;

alter table public.booth_receipts
  add column if not exists registered_by_admin text;

alter table public.walk_in_registrations
  add column if not exists registered_by_admin text,
  add column if not exists collected_by_admin text,
  add column if not exists collected_at timestamptz;

-- ---------------------------------------------------------------------------
-- 3. Keep audit_logs clean: strip password_hash and photo_data from admin_accounts audit
-- ---------------------------------------------------------------------------
create or replace function public.audit_admin_write()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  aid pg_catalog.text := pg_catalog.current_setting('app.admin_id', true);
  oldj pg_catalog.jsonb;
  newj pg_catalog.jsonb;
  rid pg_catalog.text;
begin
  if coalesce(aid, '') = '' then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  if tg_op <> 'INSERT' then oldj := pg_catalog.to_jsonb(old); end if;
  if tg_op <> 'DELETE' then newj := pg_catalog.to_jsonb(new); end if;
  if tg_table_name = 'admin_accounts' then
    oldj := oldj - 'password_hash' - 'photo_data';
    newj := newj - 'password_hash' - 'photo_data';
  end if;
  rid := coalesce(newj->>'id', newj->>'user_id', newj->>'username', oldj->>'id', oldj->>'user_id', oldj->>'username');
  insert into public.audit_logs(admin_id, action, table_name, record_id, old_data, new_data)
  values (aid, tg_op, tg_table_name, rid, oldj, newj);
  if tg_op = 'DELETE' then return old; else return new; end if;
end $function$;

-- ---------------------------------------------------------------------------
-- 4. Update admin_set_account() with profile fields & compressed photo support
-- ---------------------------------------------------------------------------
drop function if exists public.admin_set_account(uuid, text, text, text, boolean);

create or replace function public.admin_set_account(
  t uuid,
  p_username text,
  p_password text,
  p_role text,
  p_active boolean,
  p_full_name text default null,
  p_email text default null,
  p_phone text default null,
  p_club text default null,
  p_school_college_id text default null,
  p_photo_data text default null,
  p_clear_photo boolean default false
)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_name pg_catalog.text := nullif(pg_catalog.btrim(coalesce(p_full_name, '')), '');
  v_email pg_catalog.text := nullif(pg_catalog.lower(pg_catalog.btrim(coalesce(p_email, ''))), '');
  v_phone pg_catalog.text := nullif(pg_catalog.btrim(coalesce(p_phone, '')), '');
  v_club pg_catalog.text := nullif(pg_catalog.upper(pg_catalog.btrim(coalesce(p_club, ''))), '');
  v_sid pg_catalog.text := nullif(pg_catalog.btrim(coalesce(p_school_college_id, '')), '');
  v_photo pg_catalog.text := nullif(pg_catalog.btrim(coalesce(p_photo_data, '')), '');
  v_prev public.admin_accounts;
  v_pw_changed pg_catalog.bool := pg_catalog.length(coalesce(p_password, '')) > 0;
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
  if v_pw_changed and pg_catalog.length(p_password) < 20 then
    raise exception 'Admin passwords must be at least 20 characters';
  end if;
  if v_name is not null and pg_catalog.length(v_name) > 120 then
    raise exception 'Full name must be 120 characters or fewer';
  end if;
  if v_email is not null and (v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or pg_catalog.length(v_email) > 200) then
    raise exception 'Enter a valid email address';
  end if;
  if v_phone is not null and pg_catalog.length(v_phone) > 30 then
    raise exception 'Phone number must be 30 characters or fewer';
  end if;
  if v_club is not null and v_club not in ('ITC', 'CH') then
    raise exception 'Club must be ITC or CH';
  end if;
  if v_sid is not null and pg_catalog.length(v_sid) > 80 then
    raise exception 'School or college ID must be 80 characters or fewer';
  end if;
  if v_photo is not null and (
    pg_catalog.length(v_photo) > 200000
    or v_photo !~ '^data:image/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$'
  ) then
    raise exception 'Admin photo must be a compressed PNG, JPG, or WebP image (under 150 KB)';
  end if;

  select * into v_prev from public.admin_accounts where username = p_username;

  if v_pw_changed then
    insert into public.admin_accounts(
      username, password_hash, role, active,
      full_name, email, phone, club, school_college_id, photo_data
    ) values (
      p_username,
      extensions.crypt(pg_catalog.encode(extensions.digest(p_password, 'sha256'), 'hex'), extensions.gen_salt('bf', 10)),
      p_role,
      coalesce(p_active, true),
      v_name,
      v_email,
      v_phone,
      v_club,
      v_sid,
      case when coalesce(p_clear_photo, false) then null else v_photo end
    )
    on conflict (username) do update
      set password_hash = excluded.password_hash,
          role = excluded.role,
          active = excluded.active,
          full_name = excluded.full_name,
          email = excluded.email,
          phone = excluded.phone,
          club = excluded.club,
          school_college_id = excluded.school_college_id,
          photo_data = case
            when coalesce(p_clear_photo, false) then null
            when v_photo is not null then v_photo
            else public.admin_accounts.photo_data
          end;
  else
    update public.admin_accounts
    set role = p_role,
        active = coalesce(p_active, true),
        full_name = v_name,
        email = v_email,
        phone = v_phone,
        club = v_club,
        school_college_id = v_sid,
        photo_data = case
          when coalesce(p_clear_photo, false) then null
          when v_photo is not null then v_photo
          else photo_data
        end
    where username = p_username;
    if not found then
      raise exception 'Set a password when adding an admin';
    end if;
  end if;

  -- Revoke sessions only if credentials, role, or active status changed
  if v_pw_changed or v_prev.username is null or v_prev.role <> p_role or v_prev.active <> coalesce(p_active, true) then
    delete from public.admin_sessions where admin_id = p_username;
  end if;
end $function$;

revoke all on function public.admin_set_account(uuid, text, text, text, boolean, text, text, text, text, text, text, boolean) from public;
grant execute on function public.admin_set_account(uuid, text, text, text, boolean, text, text, text, text, text, text, boolean) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Private admin detail lookup (only super_admin can view other admins' details)
-- ---------------------------------------------------------------------------
create or replace function public.admin_get_admin_detail(t uuid, p_username text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_role pg_catalog.text;
  v_aid pg_catalog.text;
  v_acc public.admin_accounts;
  v_target pg_catalog.text := pg_catalog.btrim(coalesce(p_username, ''));
begin
  v_role := public.admin_check(t, array[
    'super_admin',
    'finance_admin',
    'volunteer_ca_lead',
    'segment_judge',
    'cms_editor',
    'checkin_desk',
    'booth_desk'
  ]);
  v_aid := pg_catalog.current_setting('app.admin_id', true);

  if v_target = '' then
    raise exception 'Admin username is required';
  end if;

  if v_role <> 'super_admin' and v_target <> v_aid then
    raise exception 'Only Super Admin can see other admins'' details';
  end if;

  select * into v_acc
  from public.admin_accounts
  where username = v_target;

  if v_acc.username is null then
    return pg_catalog.jsonb_build_object(
      'found', false,
      'username', v_target
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'found', true,
    'username', v_acc.username,
    'role', v_acc.role,
    'active', v_acc.active,
    'full_name', nullif(pg_catalog.btrim(coalesce(v_acc.full_name, '')), ''),
    'email', nullif(pg_catalog.btrim(coalesce(v_acc.email, '')), ''),
    'phone', nullif(pg_catalog.btrim(coalesce(v_acc.phone, '')), ''),
    'club', nullif(pg_catalog.btrim(coalesce(v_acc.club, '')), ''),
    'school_college_id', nullif(pg_catalog.btrim(coalesce(v_acc.school_college_id, '')), ''),
    'photo_data', v_acc.photo_data
  );
end $function$;

revoke all on function public.admin_get_admin_detail(uuid, text) from public;
grant execute on function public.admin_get_admin_detail(uuid, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Update admin_data() to include current_admin and super_admin account fields
-- ---------------------------------------------------------------------------
create or replace function public.admin_data(t uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  role_ pg_catalog.text;
  aid_ pg_catalog.text;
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
  aid_ := pg_catalog.current_setting('app.admin_id', true);

  if role_ = 'booth_desk' then
    return pg_catalog.jsonb_build_object(
      'role', role_,
      'current_admin', aid_,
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
    'current_admin', aid_,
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
              'registered_by_admin', coalesce(r.registered_by_admin, r.collected_by_admin),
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
    'accounts', case when role_ = 'super_admin' then (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'username', username,
        'role', role,
        'active', active,
        'created_at', created_at,
        'full_name', full_name,
        'email', email,
        'phone', phone,
        'club', club,
        'school_college_id', school_college_id,
        'photo_data', photo_data
      ) order by username), '[]')
      from public.admin_accounts
    ) else '[]'::pg_catalog.jsonb end
  );
end $function$;

-- ---------------------------------------------------------------------------
-- 7. Update admin_booth_register() to record source='booth', created_by_admin,
--    and registered_by_admin / collected_by_admin strictly from server session
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- 8. Update admin_booth_daily_report(), admin_person_view(), admin_cyber_pass_data(),
--    and admin_create_walkin() for complete desk attribution
-- ---------------------------------------------------------------------------
create or replace function public.admin_booth_daily_report(t uuid, p_date date default null)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
    'registered_by_admin', coalesce(br.registered_by_admin, br.collected_by_admin),
    'collected_by_admin', br.collected_by_admin,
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
    'current_admin', v_aid,
    'today_dhaka', v_today,
    'filter_date', p_date,
    'by_admin_day', v_summary,
    'receipts', v_receipts
  );
end $function$;

create or replace function public.admin_person_view(t uuid, p_user_id uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
      'registered_by_admin', case when v_see_finance then coalesce(r.registered_by_admin, r.collected_by_admin) else null end,
      'collected_by_admin', case when v_see_finance then r.collected_by_admin else null end,
      'collected_at', case when v_see_finance then r.collected_at else null end,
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
      'registered_by_admin', coalesce(o.registered_by_admin, o.collected_by_admin),
      'collected_by_admin', o.collected_by_admin,
      'collected_at', o.collected_at,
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

create or replace function public.admin_cyber_pass_data(t uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
    'registered_by_admin', coalesce(o.registered_by_admin, o.collected_by_admin),
    'collected_by_admin', o.collected_by_admin,
    'collected_at', o.collected_at,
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
end $function$;

create or replace function public.admin_create_walkin(t uuid, p_data jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  wid pg_catalog.uuid := pg_catalog.gen_random_uuid();
  rid pg_catalog.uuid := pg_catalog.gen_random_uuid();
  code pg_catalog.text;
  role_ pg_catalog.text;
  aid_ pg_catalog.text;
  fee_ pg_catalog.numeric;
begin
  role_ := public.admin_check(t, array['checkin_desk', 'finance_admin']);
  aid_ := pg_catalog.current_setting('app.admin_id', true);
  if pg_catalog.length(trim(p_data->>'full_name')) not between 2 and 100 or pg_catalog.length(trim(p_data->>'event_slug')) < 2 then
    raise exception 'Enter the walk-in name and segment';
  end if;
  select fee into fee_ from public.events where slug = p_data->>'event_slug';
  if not found then
    raise exception 'Choose a valid segment';
  end if;
  if coalesce(fee_, 0) > 0 and role_ not in ('finance_admin', 'super_admin') then
    raise exception 'Only Finance or Super Admin can register a paid walk-in';
  end if;
  if coalesce(fee_, 0) > 0 and (pg_catalog.length(trim(coalesce(p_data->>'txn_id', ''))) < 3 or coalesce((p_data->>'payment_amount_bdt')::pg_catalog.numeric, 0) < fee_) then
    raise exception 'Enter the transaction ID and full fee collected';
  end if;
  code := public.new_exam_code();
  insert into public.walk_in_participants(id, exam_code, full_name, email, phone, school, class, student_id, institution_normalized)
  values (
    wid, code, trim(p_data->>'full_name'), pg_catalog.lower(coalesce(p_data->>'email', '')),
    pg_catalog.left(coalesce(p_data->>'phone', ''), 30), pg_catalog.left(coalesce(p_data->>'school', ''), 150),
    nullif(p_data->>'class', '')::pg_catalog.int4, pg_catalog.left(coalesce(p_data->>'student_id', ''), 100),
    pg_catalog.regexp_replace(pg_catalog.lower(trim(coalesce(p_data->>'school', ''))), '\s+', ' ', 'g')
  );
  insert into public.walk_in_registrations(
    id, walkin_id, event_slug, team_name, status, txn_id, payment_amount_bdt,
    registered_by_admin, collected_by_admin, collected_at
  )
  values (
    rid, wid, p_data->>'event_slug', pg_catalog.left(coalesce(p_data->>'team_name', ''), 80),
    'approved', pg_catalog.left(coalesce(p_data->>'txn_id', ''), 60),
    coalesce((p_data->>'payment_amount_bdt')::pg_catalog.numeric, 0),
    aid_, case when coalesce(fee_, 0) > 0 then aid_ else null end, pg_catalog.now()
  );
  return pg_catalog.jsonb_build_object('id', wid, 'registration_id', rid, 'exam_code', code);
end $function$;
