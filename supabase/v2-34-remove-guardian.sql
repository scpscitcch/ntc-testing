-- Remove guardian fields from active application RPC contracts.
-- Existing columns and stored data are intentionally retained.
-- Definitions are read from the live catalog so this migration follows the
-- current installed implementations instead of replaying an older migration.

do $remove_guardian$
declare
  r record;
  v_def text;
  v_old_sig regprocedure := to_regprocedure('public.admin_update_profile(uuid,uuid,text,text,text,integer,text,boolean,text,text,text,text)');
  v_new_sig regprocedure := to_regprocedure('public.admin_update_profile(uuid,uuid,text,text,text,integer,text,text,text,text)');
begin
  -- The public online registration RPCs keep their existing signatures and
  -- all class/event/payment/team validation. Only the guardian prerequisite is removed.
  for r in
    select p.oid, p.proname
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'register'
      and pg_catalog.pg_get_functiondef(p.oid) like '%guardian_phone%'
  loop
    v_def := pg_catalog.pg_get_functiondef(r.oid);
    v_def := pg_catalog.replace(v_def,
      'if p.class < 13 and (not p.consent or coalesce(p.guardian_phone, '''') = '''') then raise exception ''Guardian phone and consent are required''; end if; ',
      '');
    if v_def like '%guardian_phone%' or v_def like '%p.consent%' then
      raise exception 'Unexpected guardian logic in public.%; review the current function before applying', r.proname;
    end if;
    execute v_def;
  end loop;

  -- Booth lookup no longer emits guardian data.
  select pg_catalog.pg_get_functiondef(p.oid) into v_def
  from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='admin_booth_lookup_phone' and p.proargtypes='2950 25'::pg_catalog.oidvector;
  if v_def is not null then
    v_def := pg_catalog.replace(v_def, '''guardian_phone'', p_rec.guardian_phone, ''consent'', p_rec.consent, ', '');
    if v_def like '%guardian_phone%' or v_def like '%p_rec.consent%' then raise exception 'Unexpected guardian output in admin_booth_lookup_phone'; end if;
    execute v_def;
  end if;

  -- Booth registration no longer reads, validates, stores, or receipts guardian values.
  select pg_catalog.pg_get_functiondef(p.oid) into v_def
  from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='admin_booth_register' and p.proargtypes='2950 3802'::pg_catalog.oidvector;
  if v_def is not null then
    v_def := pg_catalog.replace(v_def, ' v_gphone pg_catalog.text := nullif(pg_catalog.btrim(coalesce(p_payload->>''guardian_phone'', '''')), '''');', '');
    v_def := pg_catalog.replace(v_def, ' v_under13 pg_catalog.bool := coalesce((p_payload->>''under_13'')::pg_catalog.bool, false);', '');
    v_def := pg_catalog.replace(v_def, ' v_consent pg_catalog.bool := coalesce((p_payload->>''guardian_consent'')::pg_catalog.bool, false);', '');
    v_def := pg_catalog.replace(v_def, ' if v_gphone is not null and (pg_catalog.length(public.normalize_phone(v_gphone)) < 7 or pg_catalog.length(v_gphone) > 20) then raise exception ''Enter a valid guardian phone number or leave it blank''; end if;', '');
    v_def := pg_catalog.replace(v_def, ' if (v_under13 or v_class in (5, 6, 7)) and not v_consent then raise exception ''Guardian consent must be confirmed at the desk for students under 13 or in Classes 5-7''; end if;', '');
    v_def := pg_catalog.replace(v_def, ', guardian_phone = coalesce(v_gphone, p_rec.guardian_phone), consent = (p_rec.consent or v_consent)', '');
    v_def := pg_catalog.replace(v_def, ', guardian_phone, consent', '');
    v_def := pg_catalog.replace(v_def, ', v_gphone, v_consent', '');
    v_def := pg_catalog.regexp_replace(v_def, ',[[:space:]]*guardian_consent_at_desk,[[:space:]]*guardian_consent_by,[[:space:]]*guardian_consent_at', '', 'g');
    v_def := pg_catalog.regexp_replace(v_def, ',[[:space:]]*v_consent,[[:space:]]*case when v_consent then v_aid end,[[:space:]]*case when v_consent then v_now end', '', 'g');
    v_def := pg_catalog.regexp_replace(v_def, ',[[:space:]]*guardian_consent_at_desk,[[:space:]]*under_13,[[:space:]]*consent_confirmed_by,[[:space:]]*consent_confirmed_at', '', 'g');
    v_def := pg_catalog.regexp_replace(v_def, ',[[:space:]]*v_consent,[[:space:]]*v_under13,[[:space:]]*case when v_consent then v_aid end,[[:space:]]*case when v_consent then v_now end', '', 'g');
    if v_def not like '%p_payload ?| array[''guardian_phone'',''guardian_consent'',''consent'',''under_13'']%' then
      v_def := pg_catalog.replace(v_def,
        'if p_payload is null or pg_catalog.jsonb_typeof(p_payload) <> ''object'' then raise exception ''Invalid registration payload''; end if; ',
        'if p_payload is null or pg_catalog.jsonb_typeof(p_payload) <> ''object'' then raise exception ''Invalid registration payload''; end if; if p_payload ?| array[''guardian_phone'',''guardian_consent'',''consent'',''under_13''] then raise exception ''Guardian fields are no longer accepted''; end if; ');
    end if;
    if v_def like '%v_gphone%' or v_def like '%v_under13%' or v_def like '%v_consent%' or v_def like '%p_payload->>''guardian_phone''%' or v_def like '%guardian_phone, consent%' or v_def like '%guardian_phone =%' or v_def like '%guardian_consent_at_desk%' or v_def like '%under_13 =%' or v_def like '%consent_confirmed_by%' then
      raise exception 'Unexpected guardian logic remains in admin_booth_register; review the current definition';
    end if;
    execute v_def;
  end if;

  -- Remove guardian keys from the admin data API while retaining the existing
  -- phone/email visibility rules for each role.
  select pg_catalog.pg_get_functiondef(p.oid) into v_def
  from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='admin_data' and p.proargtypes='2950'::pg_catalog.oidvector;
  if v_def is not null then
    v_def := pg_catalog.replace(v_def, 'pg_catalog.to_jsonb(p) || case', '(pg_catalog.to_jsonb(p) - ''guardian_phone'' - ''consent'') || case');
    v_def := pg_catalog.replace(v_def, '''phone'', null, ''guardian_phone'', null, ''consent'', false, ''booth_email'', null', '''phone'', null, ''booth_email'', null');
    v_def := pg_catalog.replace(v_def, 'pg_catalog.to_jsonb(r) - ''txn_id''', 'pg_catalog.to_jsonb(r) - ''guardian_consent_at_desk'' - ''guardian_consent_by'' - ''guardian_consent_at'' - ''txn_id''');
    v_def := pg_catalog.replace(v_def, 'else pg_catalog.to_jsonb(r) end', 'else (pg_catalog.to_jsonb(r) - ''guardian_consent_at_desk'' - ''guardian_consent_by'' - ''guardian_consent_at'') end');
    if v_def like '%''guardian_phone'', null%' or v_def like '%''consent'', false%' then raise exception 'Unexpected guardian output remains in admin_data'; end if;
    if v_def like '%pg_catalog.to_jsonb(r) end%' then raise exception 'Unexpected unfiltered registration output remains in admin_data'; end if;
    execute v_def;
  end if;

  -- Profile detail view keeps the prior super-admin scope for address/social
  -- fields, but no longer exposes guardian phone or consent.
  select pg_catalog.pg_get_functiondef(p.oid) into v_def
  from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='admin_person_view' and p.proargtypes='2950 2950'::pg_catalog.oidvector;
  if v_def is not null then
    v_def := pg_catalog.replace(v_def, 'v_see_guardian', 'v_see_profile_details');
    v_def := pg_catalog.replace(v_def, '''guardian_phone'', case when v_see_profile_details then p_rec.guardian_phone else null end, ', '');
    v_def := pg_catalog.replace(v_def, '''consent'', case when v_see_profile_details then p_rec.consent else null end, ', '');
    if v_def like '%guardian_phone%' or v_def like '%p_rec.consent%' then raise exception 'Unexpected guardian output remains in admin_person_view'; end if;
    execute v_def;
  end if;

  -- Walk-in records never carried consent; remove the legacy empty output keys.
  select pg_catalog.pg_get_functiondef(p.oid) into v_def
  from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='admin_walkin_data' and p.proargtypes='2950'::pg_catalog.oidvector;
  if v_def is not null then
    v_def := pg_catalog.replace(v_def, ',''consent'',false,''guardian_phone'','''',', ',');
    if v_def like '%guardian_phone%' or v_def like '%''consent''%' then raise exception 'Unexpected guardian output remains in admin_walkin_data'; end if;
    execute v_def;
  end if;

  -- Legacy imports may not populate these fields. Reject those keys explicitly
  -- and preserve all other import validation and class bounds.
  select pg_catalog.pg_get_functiondef(p.oid) into v_def
  from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='admin_import_participants' and p.proargtypes='2950 3802'::pg_catalog.oidvector;
  if v_def is not null then
    if v_def not like '%row_ ?| array[''guardian_phone'',''consent'',''guardian_consent'',''under_13'']%' then
      v_def := pg_catalog.replace(v_def, 'for row_ in select value from pg_catalog.jsonb_array_elements(p_rows) loop ', 'for row_ in select value from pg_catalog.jsonb_array_elements(p_rows) loop if row_ ?| array[''guardian_phone'',''consent'',''guardian_consent'',''under_13''] then raise exception ''Guardian fields are no longer accepted''; end if; ');
    end if;
    v_def := pg_catalog.replace(v_def, ',guardian_phone,consent,student_id', ',student_id');
    v_def := pg_catalog.replace(v_def, ',pg_catalog.left(nullif(row_->>''guardian_phone'',''''),20),coalesce((row_->>''consent'')::pg_catalog.bool,false),pg_catalog.left(coalesce(row_->>''student_id'',''''),100)', ',pg_catalog.left(coalesce(row_->>''student_id'',''''),100)');
    v_def := pg_catalog.replace(v_def, ',guardian_phone=excluded.guardian_phone,consent=excluded.consent', '');
    if v_def like '%row_->>''guardian_phone''%' or v_def like '%row_->>''consent''%' or v_def like '%guardian_phone=excluded.guardian_phone%' or v_def like '%consent=excluded.consent%' then raise exception 'Unexpected guardian import logic remains in admin_import_participants'; end if;
    execute v_def;
  end if;

  -- Claiming a booth profile still merges the profile and registration data,
  -- excluding guardian fields.
  select pg_catalog.pg_get_functiondef(p.oid) into v_def
  from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='claim_booth_profile' and p.proargtypes='25 25'::pg_catalog.oidvector;
  if v_def is not null then
    v_def := pg_catalog.replace(v_def, ', guardian_phone = coalesce(guardian_phone, v_booth.guardian_phone), consent = (consent or v_booth.consent)', '');
    if v_def like '%guardian_phone%' or v_def like '%v_booth.consent%' then raise exception 'Unexpected guardian merge remains in claim_booth_profile'; end if;
    execute v_def;
  end if;

  -- Replace the admin profile RPC signature without guardian arguments, then
  -- preserve the same validation, other editable fields, and execute grants.
  if v_old_sig is not null then
    v_def := pg_catalog.pg_get_functiondef(v_old_sig::oid);
    v_def := pg_catalog.replace(v_def, 'p_guardian text, p_consent boolean, ', '');
    v_def := pg_catalog.replace(v_def, ', guardian_phone = nullif(trim(coalesce(p_guardian, '''')), ''''), consent = coalesce(p_consent, false)', '');
    if v_def like '%guardian_phone%' or v_def like '%p_guardian%' or v_def like '%p_consent%' then raise exception 'Unexpected guardian update logic remains in admin_update_profile'; end if;
    drop function public.admin_update_profile(uuid,uuid,text,text,text,integer,text,boolean,text,text,text,text);
    execute v_def;
    grant execute on function public.admin_update_profile(uuid,uuid,text,text,text,integer,text,text,text,text) to anon, authenticated, service_role;
  elsif v_new_sig is null then
    raise exception 'admin_update_profile current function definition was not found';
  end if;
end;
$remove_guardian$;
