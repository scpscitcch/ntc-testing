-- v2-25 (Phase C, T14): super_admin-only master registration switch + server guards
-- Run after v2-24-seed-admin-mapping.sql in the Supabase SQL Editor.
-- Idempotent (safe to re-run).

-- Ensure audit trigger is active on site_config so every switch change writes an audit row
-- (who: admin_id, old_data, new_data, created_at).
drop trigger if exists audit_admin_write on public.site_config;
create trigger audit_admin_write
  after insert or update or delete on public.site_config
  for each row execute function public.audit_admin_write();

-- 1. Super-admin-only RPC to flip site_config.registrations_open
create or replace function public.admin_set_registrations_open(t uuid, p_open boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old boolean;
  v_new boolean;
  v_aid text;
begin
  perform public.admin_check(t, array['super_admin']);
  v_aid := pg_catalog.current_setting('app.admin_id', true);

  select registrations_open into v_old
  from public.site_config
  where id = true
  for update;

  update public.site_config
  set registrations_open = coalesce(p_open, false),
      updated_at = pg_catalog.now()
  where id = true
  returning registrations_open into v_new;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'registrations_open', v_new,
    'previous', v_old,
    'changed_by', v_aid,
    'changed_at', pg_catalog.now()
  );
end $$;

revoke all on function public.admin_set_registrations_open(uuid, boolean) from public;
grant execute on function public.admin_set_registrations_open(uuid, boolean) to anon, authenticated;

-- 2. Cyber Pass purchases must also obey site_config.registrations_open (and active profile checks).
-- Existing approved/pending orders are never altered.
create or replace function public.request_cyber_pass(p_txn text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_settings public.cyber_pass_settings;
  v_order public.cyber_pass_orders;
begin
  if v_user is null then
    raise exception 'Log in before purchasing a Cyber Pass';
  end if;
  if exists(
    select 1 from public.profiles
    where id = v_user and (banned_at is not null or deleted_at is not null)
  ) then
    raise exception 'This account is suspended or deleted';
  end if;
  if not exists(select 1 from public.profiles where id = v_user) then
    raise exception 'Complete your participant profile first';
  end if;
  if not exists(
    select 1 from public.site_config
    where id = true
      and registrations_open
      and (registration_deadline is null or registration_deadline > pg_catalog.now())
  ) then
    raise exception 'Registrations are closed';
  end if;
  if pg_catalog.length(trim(coalesce(p_txn, ''))) < 4 or pg_catalog.length(trim(p_txn)) > 80 then
    raise exception 'Enter a valid payment transaction ID';
  end if;

  select * into v_settings from public.cyber_pass_settings where id = 1;
  if not coalesce(v_settings.active, false) then
    raise exception 'Cyber Pass purchases are currently paused';
  end if;

  select * into v_order from public.cyber_pass_orders where user_id = v_user;
  if v_order.status = 'approved' then
    raise exception 'Your Cyber Pass is already active';
  end if;
  if exists(select 1 from public.cyber_pass_orders where txn_id = trim(p_txn) and user_id <> v_user) then
    raise exception 'This transaction ID has already been submitted';
  end if;

  insert into public.cyber_pass_orders(user_id, txn_id, amount, status, admin_note, reviewed_by, reviewed_at)
  values (v_user, trim(p_txn), v_settings.price, 'pending', '', null, null)
  on conflict (user_id) do update
    set txn_id = excluded.txn_id,
        amount = excluded.amount,
        status = 'pending',
        admin_note = '',
        reviewed_by = null,
        reviewed_at = null,
        updated_at = pg_catalog.now()
  returning * into v_order;

  return pg_catalog.jsonb_build_object('id', v_order.id, 'status', v_order.status, 'amount', v_order.amount);
exception
  when unique_violation then
    raise exception 'This transaction ID has already been submitted';
end $$;

revoke all on function public.request_cyber_pass(text) from public, anon;
grant execute on function public.request_cyber_pass(text) to authenticated;

notify pgrst, 'reload schema';
