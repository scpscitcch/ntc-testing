-- 006-database-reset.sql (T15: Super-admin + AAL2 2FA database reset)
-- Clears people and activity; keeps events, schedule_slots, site_config, site_content, sponsors, faqs, notices, promo_codes, typing_passages, admin_accounts, audit_logs.
-- Idempotent migration.

create or replace function public.admin_reset_database(t uuid, p_confirm text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  adm text;
  deleted_counts jsonb;
  c_scans int := 0; c_passes int := 0; c_rq int := 0; c_prl int := 0;
  c_mem int := 0; c_reg int := 0; c_va int := 0; c_vol int := 0;
  c_ca int := 0; c_wr int := 0; c_wp int := 0; c_cert int := 0;
  c_notif int := 0; c_srep int := 0; c_sup int := 0; c_typ int := 0;
  c_prof int := 0;
begin
  adm := public.assert_super_admin_aal2(t);
  if pg_catalog.btrim(coalesce(p_confirm, '')) <> 'RESET NTC DATABASE' then
    raise exception 'Type RESET NTC DATABASE exactly to confirm';
  end if;

  if pg_catalog.to_regclass('public.pass_scans') is not null then delete from public.pass_scans; get diagnostics c_scans = row_count; end if;
  if pg_catalog.to_regclass('public.passes') is not null then delete from public.passes; get diagnostics c_passes = row_count; end if;
  if pg_catalog.to_regclass('public.refund_queue') is not null then delete from public.refund_queue; get diagnostics c_rq = row_count; end if;
  delete from public.payment_review_log; get diagnostics c_prl = row_count;
  delete from public.members; get diagnostics c_mem = row_count;
  delete from public.registrations; get diagnostics c_reg = row_count;
  delete from public.volunteer_applications; get diagnostics c_va = row_count;
  delete from public.volunteers; get diagnostics c_vol = row_count;
  delete from public.ca_applications; get diagnostics c_ca = row_count;
  delete from public.walk_in_registrations; get diagnostics c_wr = row_count;
  delete from public.walk_in_participants; get diagnostics c_wp = row_count;
  delete from public.certificates; get diagnostics c_cert = row_count;
  delete from public.user_notifications; get diagnostics c_notif = row_count;
  if pg_catalog.to_regclass('public.support_replies') is not null then delete from public.support_replies; get diagnostics c_srep = row_count; end if;
  delete from public.support_tickets; get diagnostics c_sup = row_count;
  delete from public.typing_attempts; get diagnostics c_typ = row_count;
  delete from public.profiles; get diagnostics c_prof = row_count;

  deleted_counts := pg_catalog.jsonb_build_object(
    'pass_scans', c_scans, 'passes', c_passes, 'refund_queue', c_rq, 'payment_review_log', c_prl,
    'members', c_mem, 'registrations', c_reg, 'volunteer_applications', c_va, 'volunteers', c_vol,
    'ca_applications', c_ca, 'walk_in_registrations', c_wr, 'walk_in_participants', c_wp,
    'certificates', c_cert, 'user_notifications', c_notif, 'support_replies', c_srep,
    'support_tickets', c_sup, 'typing_attempts', c_typ, 'profiles', c_prof
  );

  insert into public.audit_logs (admin_id, action, table_name, record_id, old_data, new_data)
  values (adm, 'DATABASE_RESET', 'system', null, deleted_counts, pg_catalog.jsonb_build_object('reset_at', pg_catalog.now()));

  return pg_catalog.jsonb_build_object('ok', true, 'deleted', deleted_counts);
end $$;

revoke all on function public.admin_reset_database(uuid, text) from public;
grant execute on function public.admin_reset_database(uuid, text) to anon, authenticated;

notify pgrst, 'reload schema';
