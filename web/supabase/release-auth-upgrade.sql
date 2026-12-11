-- Idempotent migration for Release Timing (open registration/auth),
-- full Login (email or phone) + Register (with picture & optional social profiles),
-- and Admin Panel support for the new profile fields.
-- Run in Supabase SQL Editor after schema.sql and admin.sql (or admin-upgrade.sql).

-- 1. Profile columns for Picture and optional Social Profiles
alter table public.profiles
  add column if not exists address text not null default '',
  add column if not exists avatar_url text not null default '',
  add column if not exists facebook_url text not null default '',
  add column if not exists instagram_url text not null default '';

alter table public.profiles drop constraint if exists profiles_address_len;
alter table public.profiles add constraint profiles_address_len check (pg_catalog.length(address) <= 300);
alter table public.profiles drop constraint if exists profiles_avatar_url_len;
alter table public.profiles add constraint profiles_avatar_url_len check (pg_catalog.length(avatar_url) <= 250000);
alter table public.profiles drop constraint if exists profiles_facebook_url_len;
alter table public.profiles add constraint profiles_facebook_url_len check (pg_catalog.length(facebook_url) <= 300);
alter table public.profiles drop constraint if exists profiles_instagram_url_len;
alter table public.profiles add constraint profiles_instagram_url_len check (pg_catalog.length(instagram_url) <= 300);

-- Keep institution_normalized synced when a participant updates their own school.
create or replace function public.protect_profile_admin_fields() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if coalesce(pg_catalog.current_setting('app.admin_id', true), '') = '' then
    if tg_op = 'INSERT' then
      new.ban_reason := '';
      new.banned_at := null;
      new.deleted_at := null;
      new.student_id := '';
      new.institution_normalized := pg_catalog.regexp_replace(pg_catalog.lower(trim(coalesce(new.school, ''))), '\s+', ' ', 'g');
    else
      new.ban_reason := old.ban_reason;
      new.banned_at := old.banned_at;
      new.deleted_at := old.deleted_at;
      new.student_id := old.student_id;
      new.institution_normalized := pg_catalog.regexp_replace(pg_catalog.lower(trim(coalesce(new.school, ''))), '\s+', ' ', 'g');
    end if;
  end if;
  return new;
end $$;

-- 2. Phone normalization & Email-or-Phone login lookup
create or replace function public.normalize_phone(p text)
returns text language sql immutable set search_path='' as $$
  select pg_catalog.regexp_replace(
    pg_catalog.regexp_replace(coalesce(p, ''), '\D', '', 'g'),
    '^88(01\d{9})$',
    '\1'
  );
$$;

create or replace function public.check_phone_available(p_phone text)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare
  norm text := public.normalize_phone(p_phone);
begin
  if pg_catalog.length(norm) < 7 then
    return false;
  end if;
  return not exists(
    select 1
    from public.profiles p
    where p.deleted_at is null
      and public.normalize_phone(p.phone) = norm
      and (auth.uid() is null or p.id <> auth.uid())
  );
end $$;
revoke all on function public.check_phone_available(text) from public;
grant execute on function public.check_phone_available(text) to anon, authenticated;

create or replace function public.resolve_login_email(p_identifier text)
returns text language plpgsql stable security definer set search_path='' as $$
declare
  q text := trim(coalesce(p_identifier, ''));
  norm text;
  matched_emails text[];
begin
  if q = '' then
    return null;
  end if;
  if pg_catalog.position('@' in q) > 0 then
    return pg_catalog.lower(q);
  end if;
  norm := public.normalize_phone(q);
  if pg_catalog.length(norm) < 7 then
    return null;
  end if;
  select pg_catalog.array_agg(pg_catalog.lower(u.email))
    into matched_emails
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.deleted_at is null
    and public.normalize_phone(p.phone) = norm;
  if matched_emails is null or pg_catalog.cardinality(matched_emails) = 0 then
    return null;
  end if;
  if pg_catalog.cardinality(matched_emails) > 1 then
    raise exception 'Multiple accounts use this phone number. Please log in with your email address.';
  end if;
  return matched_emails[1];
end $$;
revoke all on function public.resolve_login_email(text) from public;
grant execute on function public.resolve_login_email(text) to anon, authenticated;

-- 3. Auto-create profile row from Auth sign-up metadata (works even when email confirmation is enabled)
create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_name text := pg_catalog.left(trim(coalesce(meta->>'full_name', '')), 100);
  v_address text := pg_catalog.left(trim(coalesce(meta->>'address', '')), 300);
  v_phone text := pg_catalog.left(trim(coalesce(meta->>'phone', '')), 20);
  v_school text := pg_catalog.left(trim(coalesce(meta->>'school', '')), 150);
  v_class_raw text := trim(coalesce(meta->>'class', ''));
  v_class int;
  v_fb text := pg_catalog.left(trim(coalesce(meta->>'facebook_url', '')), 300);
  v_ig text := pg_catalog.left(trim(coalesce(meta->>'instagram_url', '')), 300);
  v_ca text := nullif(trim(coalesce(meta->>'ca_code', '')), '');
begin
  if pg_catalog.length(v_name) between 2 and 100
     and v_phone <> ''
     and pg_catalog.length(v_school) between 1 and 150
     and v_class_raw ~ '^\d+$' then
    v_class := v_class_raw::int;
    if v_class between 5 and 13 then
      insert into public.profiles(
        id, full_name, address, phone, school, class,
        facebook_url, instagram_url, referred_by_ca
      ) values (
        new.id, v_name, v_address, v_phone, v_school, v_class,
        v_fb, v_ig, v_ca
      )
      on conflict (id) do nothing;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- 4. Supabase Storage bucket for participant profile pictures
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true,
      file_size_limit = 2097152,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "avatars_public_read" on storage.objects;
create policy "avatars_public_read"
  on storage.objects for select
  using (bucket_id = 'avatars');

drop policy if exists "avatars_owner_insert" on storage.objects;
create policy "avatars_owner_insert"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "avatars_owner_update" on storage.objects;
create policy "avatars_owner_update"
  on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "avatars_owner_delete" on storage.objects;
create policy "avatars_owner_delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- 5. Release timing: open registrations, volunteer apps, and CA apps
alter table public.site_config
  alter column registrations_open set default true,
  alter column volunteer_apps_open set default true,
  alter column ca_apps_open set default true;

update public.site_config
set registrations_open = true,
    volunteer_apps_open = true,
    ca_apps_open = true,
    updated_at = pg_catalog.now()
where id = true;

-- 6. Admin RPC updates for avatar_url, facebook_url, instagram_url
create or replace function public.admin_data(t uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare role_ pg_catalog.text;
begin
 role_ := public.admin_check(t, array['super_admin','finance_admin','segment_judge','checkin_desk','volunteer_ca_lead','cms_editor']);
 return pg_catalog.jsonb_build_object(
  'role', role_,
  'people', case when role_ in ('super_admin','finance_admin','segment_judge','checkin_desk') then
   (select coalesce(pg_catalog.jsonb_agg(
     pg_catalog.to_jsonb(p)
     || case when role_ in ('segment_judge','checkin_desk')
          then pg_catalog.jsonb_build_object('phone', null, 'address', '', 'guardian_phone', null, 'consent', false, 'facebook_url', '', 'instagram_url', '')
          else '{}'::pg_catalog.jsonb end
     || pg_catalog.jsonb_build_object(
       'email', case when role_ in ('super_admin','finance_admin') then u.email else null end,
       'volunteer', case when role_ in ('super_admin','finance_admin') then (select va.status from public.volunteer_applications va where va.user_id = p.id) else null end,
       'volunteer_department', case when role_ in ('super_admin','finance_admin') then (select va.assigned_department from public.volunteer_applications va where va.user_id = p.id) else null end,
       'volunteer_shift', case when role_ in ('super_admin','finance_admin') then (select va.assigned_shift from public.volunteer_applications va where va.user_id = p.id) else null end,
       'volunteer_kit_issued', case when role_ in ('super_admin','finance_admin') then (select va.kit_issued from public.volunteer_applications va where va.user_id = p.id) else null end,
       'ca_status', case when role_ in ('super_admin','finance_admin') then (select ca.status from public.ca_applications ca where ca.user_id = p.id) else null end,
       'ca_code', case when role_ in ('super_admin','finance_admin') then (select ca.ca_code from public.ca_applications ca where ca.user_id = p.id) else null end,
       'regs', (select coalesce(pg_catalog.jsonb_agg(
         (case when role_ = 'checkin_desk' then pg_catalog.to_jsonb(r)-'txn_id'-'payer_phone'-'promo_code'-'admin_note'-'payment_amount_bdt'-'score'-'tie_breaker_rank'
               when role_ = 'segment_judge' then pg_catalog.to_jsonb(r)-'txn_id'-'payer_phone'-'promo_code'-'admin_note'-'payment_amount_bdt'
               else pg_catalog.to_jsonb(r) end)
         || pg_catalog.jsonb_build_object(
           'event', e.name,
           'person', (select pg_catalog.jsonb_build_object('exam_code', pp.exam_code, 'full_name', pp.full_name) from public.profiles pp where pp.id = r.user_id),
           'team', (select case when role_ in ('segment_judge','checkin_desk') then '[]'::pg_catalog.jsonb else pg_catalog.jsonb_agg(m.email) end from public.members m where m.registration_id = r.id)
         ) order by e.name), '[]')
         from public.registrations r join public.events e on e.slug = r.event_slug
         where r.user_id = p.id or exists(select 1 from public.members m where m.registration_id = r.id and m.email = pg_catalog.lower(u.email)))
     ) order by p.full_name), '[]')
    from public.profiles p join auth.users u on u.id = p.id where p.deleted_at is null)
   else '[]'::pg_catalog.jsonb end,
  'events', case when role_ = 'checkin_desk' then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('slug', slug, 'name', name) order by name), '[]') from public.events)
            else (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(e) order by e.category, e.name), '[]') from public.events e) end,
  'volunteers', case when role_ in ('super_admin','volunteer_ca_lead') then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(a) || pg_catalog.jsonb_build_object('full_name', p.full_name, 'email', u.email, 'exam_code', p.exam_code) order by a.status, p.full_name), '[]') from public.volunteer_applications a join public.profiles p on p.id = a.user_id join auth.users u on u.id = a.user_id) else '[]'::pg_catalog.jsonb end,
  'cas', case when role_ in ('super_admin','volunteer_ca_lead') then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(a) || pg_catalog.jsonb_build_object('full_name', p.full_name, 'email', u.email, 'exam_code', p.exam_code, 'referrals_total', (select pg_catalog.count(*) from public.profiles rp where rp.referred_by_ca = a.ca_code), 'referrals_confirmed', (select pg_catalog.count(distinct rp.id) from public.profiles rp join public.registrations rr on rr.user_id = rp.id and rr.status = 'approved' where rp.referred_by_ca = a.ca_code)) order by a.status, p.full_name), '[]') from public.ca_applications a join public.profiles p on p.id = a.user_id join auth.users u on u.id = a.user_id) else '[]'::pg_catalog.jsonb end,
  'site_config', case when role_ in ('super_admin','cms_editor') then (select pg_catalog.to_jsonb(c) from public.site_config c where id = true) else '{}'::pg_catalog.jsonb end,
  'promos', case when role_ in ('super_admin','finance_admin') then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.created_at desc), '[]') from public.promo_codes x) else '[]'::pg_catalog.jsonb end,
  'accounts', case when role_ = 'super_admin' then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('username', username, 'role', role, 'active', active, 'created_at', created_at) order by username), '[]') from public.admin_accounts) else '[]'::pg_catalog.jsonb end
 );
end $$;

drop function if exists public.admin_update_profile(uuid, uuid, text, text, text, int, text, boolean);
drop function if exists public.admin_update_profile(uuid, uuid, text, text, text, int, text, boolean, text, text, text);
create or replace function public.admin_update_profile(
  t uuid,
  p_id uuid,
  p_name text,
  p_phone text,
  p_school text,
  p_class int,
  p_guardian text,
  p_consent boolean,
  p_avatar text default null,
  p_facebook text default null,
  p_instagram text default null,
  p_address text default null
) returns void language plpgsql security definer set search_path='' as $$
begin
  perform public.admin_check(t, array[]::pg_catalog.text[]);
  if pg_catalog.length(trim(p_name)) not between 2 and 100
     or pg_catalog.length(trim(p_phone)) > 20
     or pg_catalog.length(trim(p_school)) > 150
     or p_class not between 5 and 13 then
    raise exception 'Check participant details';
  end if;
  update public.profiles
  set full_name = trim(p_name),
      phone = trim(p_phone),
      school = trim(p_school),
      class = p_class,
      guardian_phone = nullif(trim(coalesce(p_guardian, '')), ''),
      consent = coalesce(p_consent, false),
      avatar_url = case when p_avatar is null then avatar_url else pg_catalog.left(trim(p_avatar), 250000) end,
      facebook_url = case when p_facebook is null then facebook_url else pg_catalog.left(trim(p_facebook), 300) end,
      instagram_url = case when p_instagram is null then instagram_url else pg_catalog.left(trim(p_instagram), 300) end,
      address = case when p_address is null then address else pg_catalog.left(trim(p_address), 300) end,
      institution_normalized = pg_catalog.regexp_replace(pg_catalog.lower(trim(p_school)), '\s+', ' ', 'g')
  where id = p_id;
  if not found then
    update public.walk_in_participants
    set full_name = trim(p_name),
        phone = pg_catalog.left(trim(p_phone), 30),
        school = trim(p_school),
        class = p_class,
        institution_normalized = pg_catalog.regexp_replace(pg_catalog.lower(trim(p_school)), '\s+', ' ', 'g')
    where id = p_id;
  end if;
  if not found then
    raise exception 'Participant not found';
  end if;
end $$;

create or replace function public.admin_checkin_lookup(t uuid, p_query text) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  role_ pg_catalog.text;
  q pg_catalog.text := trim(p_query);
begin
  role_ := public.admin_check(t, array['checkin_desk']);
  if pg_catalog.length(q) < 2 then
    return '[]';
  end if;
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
          from public.registrations r join public.events e on e.slug = r.event_slug where r.user_id = p.id
        ), '[]')
      )
      from public.profiles p join auth.users u on u.id = p.id
      where p.deleted_at is null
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
