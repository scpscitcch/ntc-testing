-- v2-31 (Phase E, T15): Launch-ready database reset helper (SQL Editor / service_role ONLY)
-- Run in Supabase SQL Editor ONLY when wiping test data before launch.
-- NEVER runnable by anon or authenticated clients.

create or replace function public.reset_ntc_data(p_confirm text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_counts pg_catalog.jsonb := '{}'::pg_catalog.jsonb;
  v_total pg_catalog.bigint := 0;
  v_n pg_catalog.bigint := 0;
  v_caller pg_catalog.text := coalesce(nullif(pg_catalog.current_user, ''), 'sql_editor');
  v_tbl pg_catalog.text;
  -- Strictly FK-safe child-before-parent deletion order
  v_clear_tables pg_catalog.text[] := array[
    'support_replies',
    'support_tickets',
    'typing_attempts',
    'gate_pass_scans',
    'refund_queue',
    'payment_review_log',
    'certificates',
    'user_notifications',
    'members',
    'registrations',
    'walk_in_registrations',
    'walk_in_participants',
    'cyber_pass_orders',
    'volunteer_applications',
    'ca_applications',
    'volunteers',
    'notify_signups',
    'admin_login_attempts',
    'login_lookups',
    'admin_sessions',
    'profiles'
  ];
begin
  if p_confirm is distinct from 'RESET NTC 1.0' then
    raise exception 'Refusing reset: pass exact confirmation string ''RESET NTC 1.0''';
  end if;

  -- Safety check: set app.admin_id in case any audit/protect trigger inspects it
  perform pg_catalog.set_config('app.admin_id', 'db-reset:' || v_caller, true);

  foreach v_tbl in array v_clear_tables loop
    if pg_catalog.to_regclass('public.' || v_tbl) is not null then
      execute pg_catalog.format('delete from public.%I', v_tbl);
      get diagnostics v_n = row_count;
      v_counts := v_counts || pg_catalog.jsonb_build_object(v_tbl, v_n);
      v_total := v_total + v_n;
    else
      v_counts := v_counts || pg_catalog.jsonb_build_object(v_tbl, null);
    end if;
  end loop;

  -- Keep promo codes configured, but reset usage counters to 0
  if pg_catalog.to_regclass('public.promo_codes') is not null then
    update public.promo_codes set uses = 0 where uses <> 0;
    get diagnostics v_n = row_count;
    v_counts := v_counts || pg_catalog.jsonb_build_object('promo_codes_reset', v_n);
  end if;

  if pg_catalog.to_regclass('public.audit_logs') is not null then
    insert into public.audit_logs(admin_id, action, table_name, record_id, old_data, new_data)
    values (
      v_caller,
      'RESET',
      'all_participant_data',
      'RESET NTC 1.0',
      null,
      pg_catalog.jsonb_build_object(
        'cleared_total', v_total,
        'cleared_by_table', v_counts,
        'kept_tables', pg_catalog.to_jsonb(array[
          'events', 'schedule_slots', 'site_config', 'site_content',
          'sponsors', 'faqs', 'notices', 'cyber_pass_settings',
          'typing_passages', 'promo_codes (uses=0)', 'admin_accounts',
          'admin_secret', 'admins', 'audit_logs', 'auth.users'
        ]),
        'ran_at', pg_catalog.now()
      )
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'ran_by', v_caller,
    'ran_at', pg_catalog.now(),
    'cleared_total', v_total,
    'cleared_by_table', v_counts
  );
end $$;

revoke all on function public.reset_ntc_data(text) from public, anon, authenticated;

notify pgrst, 'reload schema';
