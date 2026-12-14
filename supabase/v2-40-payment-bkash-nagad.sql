-- v2-40: Task 5 payment update — set bKash & Nagad to 01711988862, clear Rocket,
-- and support sender number & promo code on Cyber Pass orders.
-- Idempotent. Run on ntc-test only.

-- 1. Set bKash and Nagad numbers to 01711988862 and clear Rocket in site_config
update public.site_config
set bkash_number = '01711988862',
    nagad_number = '01711988862',
    rocket_number = '',
    updated_at = pg_catalog.now()
where id = true;

-- 2. Keep Rocket cleared when saving site_config from Admin
create or replace function public.admin_save_site_config(t uuid, p_config jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
    rocket_number = '',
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
end $function$;

-- 3. Add sender phone & promo code columns to cyber_pass_orders
alter table public.cyber_pass_orders
  add column if not exists payer_phone text,
  add column if not exists promo_code text;

-- 4. Update request_cyber_pass() to accept transaction ID, sender number and optional promo/CA code
drop function if exists public.request_cyber_pass(text);

create or replace function public.request_cyber_pass(
  p_txn text default null,
  p_payer_phone text default null,
  p_promo text default null
)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_user uuid := auth.uid();
  v_settings public.cyber_pass_settings;
  v_order public.cyber_pass_orders;
  v_txn pg_catalog.text := nullif(pg_catalog.btrim(coalesce(p_txn, '')), '');
  v_payer pg_catalog.text := nullif(pg_catalog.btrim(coalesce(p_payer_phone, '')), '');
  v_promo pg_catalog.text := nullif(pg_catalog.upper(pg_catalog.btrim(coalesce(p_promo, ''))), '');
  pc public.promo_codes;
  ca public.ca_applications;
  v_base pg_catalog.numeric(10,2);
  v_disc pg_catalog.numeric(10,2) := 0;
  v_final pg_catalog.int4;
begin
  if v_user is null then
    raise exception 'Log in before purchasing a Cyber Pass';
  end if;
  if exists(select 1 from public.profiles where id = v_user and archived_at is not null) then
    raise exception 'This account is archived. Contact the organising team.';
  end if;
  if exists(select 1 from public.profiles where id = v_user and (banned_at is not null or deleted_at is not null)) then
    raise exception 'This account is suspended or deleted';
  end if;
  if not exists(select 1 from public.profiles where id = v_user) then
    raise exception 'Complete your participant profile first';
  end if;
  if exists(select 1 from public.volunteer_applications where user_id = v_user and status = 'approved')
     or exists(select 1 from public.volunteers where user_id = v_user and status = 'approved') then
    raise exception 'Approved volunteers cannot purchase a Cyber Pass';
  end if;
  if not exists(
    select 1 from public.site_config
    where id = true
      and registrations_open
      and (registration_deadline is null or registration_deadline > pg_catalog.now())
  ) then
    raise exception 'Registrations are closed';
  end if;

  select * into v_settings from public.cyber_pass_settings where id = 1;
  if not coalesce(v_settings.active, false) then
    raise exception 'Cyber Pass purchases are currently paused';
  end if;

  select * into v_order from public.cyber_pass_orders where user_id = v_user;
  if v_order.status = 'approved' and v_order.archived_at is null then
    raise exception 'Your Cyber Pass is already active';
  end if;

  v_base := coalesce(v_settings.price, 250);
  if v_promo is not null then
    select * into pc
    from public.promo_codes
    where code = v_promo
      and active
      and (expires_at is null or expires_at > pg_catalog.now())
      and (max_uses is null or uses < max_uses)
    for update;
    if pc.code is not null then
      v_disc := case pc.discount_type
        when 'percent' then pg_catalog.round(v_base * pc.discount_value / 100, 2)
        else least(v_base, pc.discount_value)
      end;
      update public.promo_codes set uses = uses + 1 where code = pc.code;
    else
      select * into ca
      from public.ca_applications
      where ca_code = v_promo and status = 'approved';
      if ca.ca_code is null then
        raise exception 'Promo or CA code is invalid or expired';
      end if;
      if ca.user_id = v_user then
        raise exception 'You cannot use your own CA code';
      end if;
      v_disc := case ca.discount_type
        when 'percent' then pg_catalog.round(v_base * ca.discount_value / 100, 2)
        else least(v_base, ca.discount_value)
      end;
    end if;
  end if;

  v_final := greatest(0, pg_catalog.round(v_base - v_disc)::pg_catalog.int4);

  if v_final > 0 then
    if v_txn is null or pg_catalog.length(v_txn) < 4 or pg_catalog.length(v_txn) > 80 then
      raise exception 'Enter a valid payment transaction ID';
    end if;
    if v_payer is null or pg_catalog.length(pg_catalog.regexp_replace(v_payer, '\D', '', 'g')) < 5 then
      raise exception 'Enter the sender phone number';
    end if;
  end if;

  if v_txn is not null then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(pg_catalog.lower(v_txn)));
    if exists(
      select 1 from public.cyber_pass_orders
      where pg_catalog.lower(txn_id) = pg_catalog.lower(v_txn)
        and user_id <> v_user
        and archived_at is null
    ) then
      raise exception 'This transaction ID has already been submitted';
    end if;
  end if;

  insert into public.cyber_pass_orders(
    user_id, txn_id, payer_phone, promo_code, amount, status,
    admin_note, reviewed_by, reviewed_at, archived_at, archived_by, archive_reason
  ) values (
    v_user,
    case when v_final > 0 then v_txn else null end,
    v_payer,
    v_promo,
    v_final,
    'pending',
    '', null, null, null, null, ''
  )
  on conflict (user_id) do update
    set txn_id = excluded.txn_id,
        payer_phone = excluded.payer_phone,
        promo_code = excluded.promo_code,
        amount = excluded.amount,
        status = 'pending',
        admin_note = '',
        reviewed_by = null,
        reviewed_at = null,
        archived_at = null,
        archived_by = null,
        archive_reason = '',
        updated_at = pg_catalog.now()
  returning * into v_order;

  return pg_catalog.jsonb_build_object(
    'id', v_order.id,
    'status', v_order.status,
    'amount', v_order.amount
  );
exception
  when unique_violation then
    raise exception 'This transaction ID has already been submitted';
end $function$;

revoke all on function public.request_cyber_pass(text, text, text) from public;
grant execute on function public.request_cyber_pass(text, text, text) to authenticated;

-- 5. Include payer_phone & promo_code in admin_cyber_pass_data()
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
    'payer_phone', o.payer_phone,
    'promo_code', o.promo_code,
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
