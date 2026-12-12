-- 004-archive-and-reg-switch.sql (T9: Registration archive/restore + T14: Super-admin registration switch)
-- Idempotent migration.

alter table public.registrations
  add column if not exists archived_at timestamptz;

drop policy if exists r_read on public.registrations;
create policy r_read on public.registrations for select
  using ((user_id = auth.uid() and archived_at is null) or public.is_admin());

create or replace function public.admin_archive_registration(t uuid, p_reg_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.admin_check(t, array['super_admin','finance_admin','volunteer_ca_lead','cms_editor','checkin_desk']);
  update public.registrations set archived_at = pg_catalog.now() where id = p_reg_id and archived_at is null;
  if not found then raise exception 'Active registration not found'; end if;
end $$;
revoke all on function public.admin_archive_registration(uuid, uuid) from public;
grant execute on function public.admin_archive_registration(uuid, uuid) to anon, authenticated;

create or replace function public.admin_restore_registration(t uuid, p_reg_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_super_admin_aal2(t);
  update public.registrations set archived_at = null where id = p_reg_id and archived_at is not null;
  if not found then raise exception 'Archived registration not found'; end if;
end $$;
revoke all on function public.admin_restore_registration(uuid, uuid) from public;
grant execute on function public.admin_restore_registration(uuid, uuid) to anon, authenticated;

create or replace function public.admin_archived_registrations(t uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.admin_check(t, array['super_admin','finance_admin']);
  return (
    select coalesce(pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', r.id, 'event_slug', r.event_slug, 'event', e.name, 'status', r.status,
        'archived_at', r.archived_at, 'payment_amount_bdt', r.payment_amount_bdt,
        'txn_id', r.txn_id, 'full_name', p.full_name, 'exam_code', p.exam_code
      ) order by r.archived_at desc
    ), '[]'::pg_catalog.jsonb)
    from public.registrations r
    join public.events e on e.slug = r.event_slug
    join public.profiles p on p.id = r.user_id
    where r.archived_at is not null
  );
end $$;
revoke all on function public.admin_archived_registrations(uuid) from public;
grant execute on function public.admin_archived_registrations(uuid) to anon, authenticated;

create or replace function public.admin_data(t uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare role_ pg_catalog.text;
begin
 role_:=public.admin_check(t,array['super_admin','finance_admin','segment_judge','checkin_desk','volunteer_ca_lead','cms_editor']);
 return pg_catalog.jsonb_build_object('role',role_,
 'people',case when role_ in('super_admin','finance_admin','segment_judge','checkin_desk') then
  (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(p)||case when role_ in('segment_judge','checkin_desk') then pg_catalog.jsonb_build_object('phone',null,'guardian_phone',null,'consent',false) else '{}'::pg_catalog.jsonb end||pg_catalog.jsonb_build_object('email',case when role_ in('super_admin','finance_admin') then u.email else null end,'volunteer',case when role_ in('super_admin','finance_admin') then (select va.status from public.volunteer_applications va where va.user_id=p.id) else null end,'volunteer_department',case when role_ in('super_admin','finance_admin') then (select va.assigned_department from public.volunteer_applications va where va.user_id=p.id) else null end,'volunteer_shift',case when role_ in('super_admin','finance_admin') then (select va.assigned_shift from public.volunteer_applications va where va.user_id=p.id) else null end,'volunteer_kit_issued',case when role_ in('super_admin','finance_admin') then (select va.kit_issued from public.volunteer_applications va where va.user_id=p.id) else null end,'ca_status',case when role_ in('super_admin','finance_admin') then (select ca.status from public.ca_applications ca where ca.user_id=p.id) else null end,'ca_code',case when role_ in('super_admin','finance_admin') then (select ca.ca_code from public.ca_applications ca where ca.user_id=p.id) else null end,
   'regs',(select coalesce(pg_catalog.jsonb_agg((case when role_='checkin_desk' then pg_catalog.to_jsonb(r)-'txn_id'-'payer_phone'-'promo_code'-'admin_note'-'payment_amount_bdt'-'score'-'tie_breaker_rank'-'leader_email'-'leader_phone'-'member_names' when role_='segment_judge' then pg_catalog.to_jsonb(r)-'txn_id'-'payer_phone'-'promo_code'-'admin_note'-'payment_amount_bdt'-'leader_email'-'leader_phone'-'member_names' else pg_catalog.to_jsonb(r) end)||pg_catalog.jsonb_build_object('event',e.name,'person',(select pg_catalog.jsonb_build_object('exam_code',pp.exam_code,'full_name',pp.full_name) from public.profiles pp where pp.id=r.user_id),'team',
    (select case when role_ in('segment_judge','checkin_desk') then '[]'::pg_catalog.jsonb else pg_catalog.jsonb_agg(m.email) end from public.members m where m.registration_id=r.id)) order by e.name),'[]') from public.registrations r join public.events e on e.slug=r.event_slug where r.archived_at is null and (r.user_id=p.id or exists(select 1 from public.members m where m.registration_id=r.id and m.email=pg_catalog.lower(u.email))))) order by p.full_name),'[]')
   from public.profiles p join auth.users u on u.id=p.id where p.deleted_at is null) else '[]'::pg_catalog.jsonb end,
 'events',case when role_='checkin_desk' then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('slug',slug,'name',name) order by name),'[]') from public.events) else (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(e) order by e.category,e.name),'[]') from public.events e) end,
 'volunteers',case when role_ in('super_admin','volunteer_ca_lead') then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(a)||pg_catalog.jsonb_build_object('full_name',p.full_name,'email',u.email,'exam_code',p.exam_code) order by a.status,p.full_name),'[]') from public.volunteer_applications a join public.profiles p on p.id=a.user_id join auth.users u on u.id=a.user_id) else '[]'::pg_catalog.jsonb end,
 'cas',case when role_ in('super_admin','volunteer_ca_lead') then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(a)||pg_catalog.jsonb_build_object('full_name',p.full_name,'email',u.email,'exam_code',p.exam_code,'referrals_total',(select pg_catalog.count(*) from public.profiles rp where rp.referred_by_ca=a.ca_code),'referrals_confirmed',(select pg_catalog.count(distinct rp.id) from public.profiles rp join public.registrations rr on rr.user_id=rp.id and rr.status='approved' and rr.archived_at is null where rp.referred_by_ca=a.ca_code)) order by a.status,p.full_name),'[]') from public.ca_applications a join public.profiles p on p.id=a.user_id join auth.users u on u.id=a.user_id) else '[]'::pg_catalog.jsonb end,
 'site_config',case when role_ in('super_admin','cms_editor') then (select pg_catalog.to_jsonb(c) from public.site_config c where id=true) else '{}'::pg_catalog.jsonb end,
 'promos',case when role_ in('super_admin','finance_admin') then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.created_at desc),'[]') from public.promo_codes x) else '[]'::pg_catalog.jsonb end,
 'accounts',case when role_='super_admin' then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('username',username,'role',role,'active',active,'created_at',created_at,'has_2fa_link',auth_user_id is not null) order by username),'[]') from public.admin_accounts) else '[]'::pg_catalog.jsonb end);
end $$;

create or replace function public.admin_set_registrations_open(t uuid, p_open boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.admin_check(t, array['super_admin']);
  update public.site_config set registrations_open = coalesce(p_open, false), updated_at = pg_catalog.now() where id = true;
end $$;
revoke all on function public.admin_set_registrations_open(uuid, boolean) from public;
grant execute on function public.admin_set_registrations_open(uuid, boolean) to anon, authenticated;

create or replace function public.admin_save_site_config(t uuid,p_config jsonb) returns void language plpgsql security definer set search_path='' as $$
declare role_ text; cur_open bool; next_open bool;
begin
 role_ := public.admin_check(t,array['cms_editor']);
 select registrations_open into cur_open from public.site_config where id=true;
 next_open := coalesce((p_config->>'registrations_open')::pg_catalog.bool, cur_open);
 if next_open is distinct from cur_open and role_ <> 'super_admin' then
   raise exception 'Only super_admin can change Master registrations open';
 end if;
 update public.site_config set maintenance_mode=coalesce((p_config->>'maintenance_mode')::pg_catalog.bool,false),maintenance_message=pg_catalog.left(coalesce(p_config->>'maintenance_message',''),500),
 registrations_open=next_open,volunteer_apps_open=coalesce((p_config->>'volunteer_apps_open')::pg_catalog.bool,false),ca_apps_open=coalesce((p_config->>'ca_apps_open')::pg_catalog.bool,false),results_public=coalesce((p_config->>'results_public')::pg_catalog.bool,false),
 announcement_enabled=coalesce((p_config->>'announcement_enabled')::pg_catalog.bool,false),announcement_text=pg_catalog.left(coalesce(p_config->>'announcement_text',''),500),announcement_url=pg_catalog.left(coalesce(p_config->>'announcement_url',''),500),teaser_video_url=pg_catalog.left(coalesce(p_config->>'teaser_video_url',''),500),
 event_start=nullif(p_config->>'event_start','')::pg_catalog.timestamptz,registration_deadline=nullif(p_config->>'registration_deadline','')::pg_catalog.timestamptz,
 bkash_number=pg_catalog.left(coalesce(p_config->>'bkash_number',''),40),nagad_number=pg_catalog.left(coalesce(p_config->>'nagad_number',''),40),rocket_number=pg_catalog.left(coalesce(p_config->>'rocket_number',''),40),payment_instructions=pg_catalog.left(coalesce(p_config->>'payment_instructions',''),1000),
 show_schedule=coalesce((p_config->>'show_schedule')::pg_catalog.bool,true),show_sponsors=coalesce((p_config->>'show_sponsors')::pg_catalog.bool,true),show_faqs=coalesce((p_config->>'show_faqs')::pg_catalog.bool,true),show_gallery=coalesce((p_config->>'show_gallery')::pg_catalog.bool,true),show_notices=coalesce((p_config->>'show_notices')::pg_catalog.bool,true),show_certificate_verification=coalesce((p_config->>'show_certificate_verification')::pg_catalog.bool,true),
 registration_opens=case when p_config ? 'registration_opens' then nullif(p_config->>'registration_opens','')::pg_catalog.timestamptz else registration_opens end,
 event_end=case when p_config ? 'event_end' then nullif(p_config->>'event_end','')::pg_catalog.timestamptz else event_end end,
 notify_open=case when p_config ? 'notify_open' then coalesce((p_config->>'notify_open')::pg_catalog.bool,true) else notify_open end,
 typing_exam_open=case when p_config ? 'typing_exam_open' then coalesce((p_config->>'typing_exam_open')::pg_catalog.bool,false) else typing_exam_open end,
 updated_at=pg_catalog.now() where id=true;
end $$;

notify pgrst, 'reload schema';
