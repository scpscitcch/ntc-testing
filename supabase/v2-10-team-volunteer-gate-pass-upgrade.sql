-- Copied from scpscitcch/ntc-testing@668ce84 supabase/volunteer-gate-pass-upgrade.sql for NTC v2 (12 Dec 2026).
-- Volunteer application v2 (SCPSC students only) + Volunteer Gate Pass
-- Run once in the Supabase SQL Editor (idempotent). Safe for existing rows:
-- old applications keep their data; removed fields become optional.

-- =====================================================================
-- 1. Schema changes
-- =====================================================================
alter table public.volunteer_applications
  add column if not exists contact_number text not null default '',
  add column if not exists school_id text,
  add column if not exists is_scpsc_student boolean not null default false,
  add column if not exists pass_id text;

update public.volunteer_applications
set contact_number = phone
where contact_number = '' and phone <> '';

-- Legacy fields are no longer collected by the form: make them optional.
alter table public.volunteer_applications
  alter column institution set default '',
  alter column institution drop not null,
  alter column class_grade set default '',
  alter column class_grade drop not null,
  alter column availability set default '',
  alter column availability drop not null,
  alter column preferred_department drop not null;

alter table public.volunteer_applications
  drop constraint if exists volunteer_applications_preferred_department_check;
alter table public.volunteer_applications
  add constraint volunteer_applications_preferred_department_check
  check (preferred_department is null or preferred_department = '' or preferred_department in ('Logistics','Media','Tech','Hospitality','Registration Desk'));

-- T-shirt sizes: new form uses XXL; keep 2XL/3XL so old rows stay valid.
alter table public.volunteer_applications
  drop constraint if exists volunteer_applications_tshirt_size_check;
alter table public.volunteer_applications
  add constraint volunteer_applications_tshirt_size_check
  check (tshirt_size in ('XS','S','M','L','XL','XXL','2XL','3XL'));

alter table public.volunteer_applications
  drop constraint if exists volunteer_applications_school_id_check;
alter table public.volunteer_applications
  add constraint volunteer_applications_school_id_check
  check (school_id is null or school_id ~ '^[0-9]{6}$');

create unique index if not exists volunteer_applications_pass_id_key
  on public.volunteer_applications(pass_id) where pass_id is not null;

-- Backfill a pass ID for volunteers approved before this migration.
do $$
declare
  r record;
  pid pg_catalog.text;
begin
  for r in select user_id from public.volunteer_applications where status = 'approved' and pass_id is null loop
    loop
      pid := 'VOL-' || pg_catalog.upper(pg_catalog.encode(extensions.gen_random_bytes(12), 'hex'));
      exit when not exists (select 1 from public.volunteer_applications where pass_id = pid);
    end loop;
    update public.volunteer_applications set pass_id = pid where user_id = r.user_id;
  end loop;
end $$;

-- =====================================================================
-- 2. Submission (server-side validation; SCPSC students only)
-- =====================================================================
create or replace function public.submit_volunteer_application(p_data jsonb) returns void language plpgsql security definer set search_path='' as $$
declare
  uid pg_catalog.uuid := auth.uid();
  contact pg_catalog.text := pg_catalog.regexp_replace(coalesce(p_data->>'contact_number', p_data->>'phone', ''), '[\s\-()]', '', 'g');
  sid pg_catalog.text := pg_catalog.btrim(coalesce(p_data->>'school_id', ''));
  motivation pg_catalog.text := pg_catalog.btrim(coalesce(p_data->>'motivation', ''));
  shirt pg_catalog.text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_data->>'tshirt_size', '')));
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if exists(select 1 from public.profiles where id=uid and (banned_at is not null or deleted_at is not null)) then raise exception 'This account is suspended or deleted'; end if;
  if not exists(select 1 from public.site_config where id=true and volunteer_apps_open) then raise exception 'Volunteer applications are closed'; end if;
  if coalesce((p_data->>'is_scpsc_student')::pg_catalog.bool, false) is not true then raise exception 'Only SCPSC students can apply as volunteers. Please tick "I''m a student of SCPSC".'; end if;
  if contact !~ '^(\+880|880|0)1[3-9][0-9]{8}$' then raise exception 'Enter a valid Bangladeshi contact number (e.g. 01XXXXXXXXX).'; end if;
  if sid !~ '^[0-9]{6}$' then raise exception 'School ID must be exactly 6 digits.'; end if;
  if pg_catalog.length(motivation) < 20 then raise exception 'Please write at least 20 characters about why you want to volunteer.'; end if;
  if shirt = '2XL' then shirt := 'XXL'; end if;
  if shirt not in ('XS','S','M','L','XL','XXL') then raise exception 'Please choose a T-shirt size.'; end if;

  insert into public.volunteer_applications(user_id,phone,contact_number,school_id,is_scpsc_student,past_experience,tshirt_size,motivation)
  values(uid,pg_catalog.left(contact,30),pg_catalog.left(contact,30),sid,true,pg_catalog.left(coalesce(p_data->>'past_experience',''),1500),shirt,pg_catalog.left(motivation,2000))
  on conflict(user_id) do update set phone=excluded.phone,contact_number=excluded.contact_number,school_id=excluded.school_id,is_scpsc_student=true,past_experience=excluded.past_experience,tshirt_size=excluded.tshirt_size,motivation=excluded.motivation,updated_at=pg_catalog.now()
  where public.volunteer_applications.status='pending';
  if not found then raise exception 'You already have a volunteer application, and only a pending application can be edited.'; end if;
end $$;
revoke all on function public.submit_volunteer_application(jsonb) from public, anon;
grant execute on function public.submit_volunteer_application(jsonb) to authenticated;

-- =====================================================================
-- 3. Admin decision: issuing the pass ID on approval (server-side,
--    unguessable: VOL- + 24 hex chars from gen_random_bytes)
-- =====================================================================
create or replace function public.admin_update_volunteer(t uuid,p_id uuid,p_status text,p_note text,p_department text,p_shift text,p_kit boolean)
returns void language plpgsql security definer set search_path='' as $$
declare
  pid pg_catalog.text;
begin
  perform public.admin_check(t,array['volunteer_ca_lead']);
  if p_status not in('pending','shortlisted','approved','rejected','revoked') then raise exception 'Invalid application status'; end if;
  if p_department not in('','Logistics','Media','Tech','Hospitality','Registration Desk') then raise exception 'Invalid department'; end if;
  if p_status='approved' then
    select pass_id into pid from public.volunteer_applications where user_id=p_id;
    if pid is null then
      loop
        pid := 'VOL-' || pg_catalog.upper(pg_catalog.encode(extensions.gen_random_bytes(12), 'hex'));
        exit when not exists(select 1 from public.volunteer_applications where pass_id=pid);
      end loop;
    end if;
  end if;
  update public.volunteer_applications
  set status=p_status,admin_note=coalesce(p_note,''),assigned_department=nullif(p_department,''),assigned_shift=nullif(p_shift,''),kit_issued=coalesce(p_kit,false),
      pass_id=case when p_status='approved' then coalesce(pass_id,pid) else pass_id end,
      updated_at=pg_catalog.now()
  where user_id=p_id;
  if not found then raise exception 'Volunteer application not found'; end if;
end $$;

-- =====================================================================
-- 4. Profile: the signed-in volunteer's own pass (approved only)
-- =====================================================================
create or replace function public.my_volunteer_pass()
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid pg_catalog.uuid := auth.uid();
  app record;
begin
  if uid is null then return pg_catalog.jsonb_build_object('found', false); end if;
  select a.*, p.full_name, p.exam_code, p.school as profile_school
  into app
  from public.volunteer_applications a
  join public.profiles p on p.id = a.user_id
  where a.user_id = uid;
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
    'contact_number', coalesce(nullif(app.contact_number,''), app.phone),
    'is_scpsc_student', app.is_scpsc_student,
    'assigned_department', app.assigned_department,
    'assigned_shift', app.assigned_shift,
    'kit_issued', app.kit_issued
  );
end $$;
revoke all on function public.my_volunteer_pass() from public, anon;
grant execute on function public.my_volunteer_pass() to authenticated;

-- =====================================================================
-- 5. Gate scan check for admins (volunteer_ca_lead / checkin_desk)
-- =====================================================================
create or replace function public.admin_lookup_volunteer_pass(t uuid, p_pass_id text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  code_ pg_catalog.text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_pass_id,'')));
  app record;
begin
  perform public.admin_check(t, array['super_admin','checkin_desk','volunteer_ca_lead']);
  if code_ like 'VOL-%' then code_ := pg_catalog.substr(code_, 5); end if;
  if pg_catalog.length(code_) < 6 then
    return pg_catalog.jsonb_build_object('found', false, 'reason', 'Enter or scan a valid Volunteer Pass ID.');
  end if;

  select a.pass_id, a.status, a.school_id, a.tshirt_size,
         coalesce(nullif(a.contact_number,''), a.phone) as contact_number,
         a.is_scpsc_student, a.assigned_department, a.assigned_shift, a.kit_issued,
         p.full_name, p.exam_code, p.school
  into app
  from public.volunteer_applications a
  join public.profiles p on p.id = a.user_id
  where a.pass_id = 'VOL-' || code_ or a.pass_id = code_;

  if not found then
    return pg_catalog.jsonb_build_object('found', false, 'reason', 'No volunteer pass matches ID ' || coalesce(p_pass_id,'') || '.');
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
revoke all on function public.admin_lookup_volunteer_pass(uuid, text) from public, anon;
grant execute on function public.admin_lookup_volunteer_pass(uuid, text) to authenticated;
