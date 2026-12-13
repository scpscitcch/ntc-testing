-- v2-32-fix-plpgsql-errors.sql
-- Fixes the 4 error-level PL/pgSQL runtime bugs detected by plpgsql_check
-- across admin_cms_save, admin_create_walkin, admin_import_marks, and reset_ntc_data,
-- and adds claim_attempts (rate-limit records) to reset_ntc_data.
-- Base definitions are taken verbatim from current ntc-test state (pg_get_functiondef),
-- preserving exact signatures, SECURITY DEFINER, search_path, and grants.

create or replace function public.admin_cms_save(t uuid, p_kind text, p_id uuid, p_data jsonb)
 returns uuid
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare rid pg_catalog.uuid:=coalesce(p_id,pg_catalog.gen_random_uuid()); begin
 perform public.admin_check(t,array['cms_editor']);
 if p_kind='schedule' then
  if pg_catalog.length(trim(p_data->>'title')) not between 2 and 160 or coalesce(pg_catalog.length(trim(p_data->>'day')),0)>80 then raise exception 'Enter a schedule day and title'; end if;
  insert into public.schedule_slots(id,day,starts_at,ends_at,title,room,event_slug,status,sort_order,visible,updated_at) values(rid,trim(p_data->>'day'),pg_catalog.left(coalesce(p_data->>'starts_at',''),30),pg_catalog.left(coalesce(p_data->>'ends_at',''),30),trim(p_data->>'title'),pg_catalog.left(coalesce(p_data->>'room',''),100),nullif(p_data->>'event_slug',''),coalesce(p_data->>'status','upcoming'),coalesce((p_data->>'sort_order')::pg_catalog.int4,0),coalesce((p_data->>'visible')::pg_catalog.bool,true),pg_catalog.now()) on conflict(id) do update set day=excluded.day,starts_at=excluded.starts_at,ends_at=excluded.ends_at,title=excluded.title,room=excluded.room,event_slug=excluded.event_slug,status=excluded.status,sort_order=excluded.sort_order,visible=excluded.visible,updated_at=pg_catalog.now();
 elsif p_kind='sponsor' then
  insert into public.sponsors(id,name,tier,logo_url,website_url,sort_order,active,updated_at) values(rid,trim(p_data->>'name'),p_data->>'tier',pg_catalog.left(coalesce(p_data->>'logo_url',''),500),pg_catalog.left(coalesce(p_data->>'website_url',''),500),coalesce((p_data->>'sort_order')::pg_catalog.int4,0),coalesce((p_data->>'active')::pg_catalog.bool,true),pg_catalog.now()) on conflict(id) do update set name=excluded.name,tier=excluded.tier,logo_url=excluded.logo_url,website_url=excluded.website_url,sort_order=excluded.sort_order,active=excluded.active,updated_at=pg_catalog.now();
 elsif p_kind='faq' then
  insert into public.faqs(id,category,question,answer,sort_order,active,updated_at) values(rid,trim(p_data->>'category'),trim(p_data->>'question'),trim(p_data->>'answer'),coalesce((p_data->>'sort_order')::pg_catalog.int4,0),coalesce((p_data->>'active')::pg_catalog.bool,true),pg_catalog.now()) on conflict(id) do update set category=excluded.category,question=excluded.question,answer=excluded.answer,sort_order=excluded.sort_order,active=excluded.active,updated_at=pg_catalog.now();
 elsif p_kind='notice' then
  insert into public.notices(id,title,summary,file_url,publish_at,pinned,active,updated_at) values(rid,trim(p_data->>'title'),pg_catalog.left(coalesce(p_data->>'summary',''),1000),pg_catalog.left(coalesce(p_data->>'file_url',''),500),coalesce(nullif(p_data->>'publish_at','')::pg_catalog.timestamptz,pg_catalog.now()),coalesce((p_data->>'pinned')::pg_catalog.bool,false),coalesce((p_data->>'active')::pg_catalog.bool,true),pg_catalog.now()) on conflict(id) do update set title=excluded.title,summary=excluded.summary,file_url=excluded.file_url,publish_at=excluded.publish_at,pinned=excluded.pinned,active=excluded.active,updated_at=pg_catalog.now();
 elsif p_kind='site_content' then
  update public.site_content set organizers=coalesce(p_data->'organizers','[]'),contact_phone=pg_catalog.left(coalesce(p_data->>'contact_phone',''),60),contact_email=pg_catalog.left(coalesce(p_data->>'contact_email',''),200),social_links=coalesce(p_data->'social_links','[]'),venue_name=pg_catalog.left(coalesce(p_data->>'venue_name',''),150),venue_address=pg_catalog.left(coalesce(p_data->>'venue_address',''),500),venue_url=pg_catalog.left(coalesce(p_data->>'venue_url',''),500),updated_at=pg_catalog.now() where id=true;
 elsif p_kind='segment' then
  update public.events set description=pg_catalog.left(coalesce(p_data->>'description',''),4000),rulebook_url=pg_catalog.left(coalesce(p_data->>'rulebook_url',''),500),prize_breakdown=pg_catalog.left(coalesce(p_data->>'prize_breakdown',''),2000),room_number=pg_catalog.left(coalesce(p_data->>'room_number',''),100),schedule_slot_id=nullif(p_data->>'schedule_slot_id','')::pg_catalog.uuid where slug=p_data->>'slug';
  if not found then raise exception 'Segment not found'; end if;
 else raise exception 'Invalid CMS content type'; end if;
 return rid;
end $function$;

create or replace function public.admin_create_walkin(t uuid, p_data jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare wid pg_catalog.uuid:=pg_catalog.gen_random_uuid(); rid pg_catalog.uuid:=pg_catalog.gen_random_uuid(); code pg_catalog.text; role_ pg_catalog.text; fee_ pg_catalog.numeric; begin
 role_:=public.admin_check(t,array['checkin_desk','finance_admin']);
 if pg_catalog.length(trim(p_data->>'full_name')) not between 2 and 100 or pg_catalog.length(trim(p_data->>'event_slug'))<2 then raise exception 'Enter the walk-in name and segment'; end if;
 select fee into fee_ from public.events where slug=p_data->>'event_slug'; if not found then raise exception 'Choose a valid segment'; end if;
 if coalesce(fee_,0)>0 and role_ not in('finance_admin','super_admin') then raise exception 'Only Finance or Super Admin can register a paid walk-in'; end if;
 if coalesce(fee_,0)>0 and (pg_catalog.length(trim(coalesce(p_data->>'txn_id','')))<3 or coalesce((p_data->>'payment_amount_bdt')::pg_catalog.numeric,0)<fee_) then raise exception 'Enter the transaction ID and full fee collected'; end if;
 code:=public.new_exam_code();
 insert into public.walk_in_participants(id,exam_code,full_name,email,phone,school,class,student_id,institution_normalized) values(wid,code,trim(p_data->>'full_name'),pg_catalog.lower(coalesce(p_data->>'email','')),pg_catalog.left(coalesce(p_data->>'phone',''),30),pg_catalog.left(coalesce(p_data->>'school',''),150),nullif(p_data->>'class','')::pg_catalog.int4,pg_catalog.left(coalesce(p_data->>'student_id',''),100),pg_catalog.regexp_replace(pg_catalog.lower(trim(coalesce(p_data->>'school',''))),'\s+',' ','g'));
 insert into public.walk_in_registrations(id,walkin_id,event_slug,team_name,status,txn_id,payment_amount_bdt) values(rid,wid,p_data->>'event_slug',pg_catalog.left(coalesce(p_data->>'team_name',''),80),'approved',pg_catalog.left(coalesce(p_data->>'txn_id',''),60),coalesce((p_data->>'payment_amount_bdt')::pg_catalog.numeric,0));
 return pg_catalog.jsonb_build_object('id',wid,'registration_id',rid,'exam_code',code);
end $function$;

create or replace function public.admin_import_marks(t uuid, p_rows jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  row_ pg_catalog.jsonb; code pg_catalog.text; v_slug pg_catalog.text;
  score_ pg_catalog.numeric; rid pg_catalog.uuid; count_ pg_catalog.int4 := 0; role_ pg_catalog.text;
begin
  role_ := public.admin_check(t, array['segment_judge']);
  if pg_catalog.jsonb_typeof(p_rows) <> 'array' or pg_catalog.jsonb_array_length(p_rows) > 1000 then
    raise exception 'Upload at most 1000 marks';
  end if;
  for row_ in select value from pg_catalog.jsonb_array_elements(p_rows) loop
    code := trim(row_->>'exam_code');
    v_slug := trim(row_->>'event_slug');
    score_ := (row_->>'score')::pg_catalog.numeric;
    if score_ < 0 or pg_catalog.length(code) <> 6 then raise exception 'Invalid mark row'; end if;
    perform e.slug from public.events e where e.slug = v_slug and not e.scores_locked for share;
    if not found then raise exception 'Invalid or frozen mark row'; end if;
    select r.id into rid
    from public.registrations r
    join public.profiles p on p.id = r.user_id
    where p.exam_code = code
      and p.deleted_at is null
      and p.archived_at is null
      and r.archived_at is null
      and r.event_slug = v_slug
      and r.status <> 'rejected';
    if rid is not null then
      update public.registrations set score = score_ where id = rid;
    else
      select r.id into rid
      from public.walk_in_registrations r
      join public.walk_in_participants p on p.id = r.walkin_id
      where p.exam_code = code and p.deleted_at is null and r.event_slug = v_slug and r.status <> 'rejected';
      if rid is null then raise exception 'Participant or registration missing for %', code; end if;
      update public.walk_in_registrations set score = score_ where id = rid;
    end if;
    count_ := count_ + 1;
  end loop;
  return pg_catalog.jsonb_build_object('updated', count_);
end $function$;

create or replace function public.reset_ntc_data(p_confirm text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_counts pg_catalog.jsonb := '{}'::pg_catalog.jsonb;
  v_total pg_catalog.int8 := 0;
  v_n pg_catalog.int8 := 0;
  v_caller pg_catalog.text := coalesce(nullif(current_user, ''), 'sql_editor');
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
    'claim_attempts',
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
end $function$;

revoke all on function public.reset_ntc_data(text) from public, anon, authenticated;
