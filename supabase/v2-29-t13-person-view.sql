-- v2-29 (Phase D, T13): Admin "View full record" RPC with server-side per-role redaction
-- Run after v2-28-t11-volunteer-rules.sql in the Supabase SQL Editor.
-- Idempotent (CREATE OR REPLACE).

create or replace function public.admin_person_view(t uuid, p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  role_ pg_catalog.text;
  p_rec public.profiles;
  v_email pg_catalog.text;
  v_today pg_catalog.date := (pg_catalog.now() at time zone 'Asia/Dhaka')::pg_catalog.date;
  v_see_contact pg_catalog.bool := false;
  v_see_guardian pg_catalog.bool := false;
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

  -- Non-super-admins cannot inspect deleted or archived people
  if role_ <> 'super_admin' and (p_rec.deleted_at is not null or p_rec.archived_at is not null) then
    raise exception 'Participant record is archived or deleted';
  end if;

  select pg_catalog.lower(u.email::pg_catalog.text) into v_email
  from auth.users u
  where u.id = p_rec.id;

  v_see_contact  := role_ in ('super_admin', 'finance_admin', 'volunteer_ca_lead');
  v_see_guardian := role_ = 'super_admin';
  v_see_finance  := role_ in ('super_admin', 'finance_admin');
  v_see_scores   := role_ in ('super_admin', 'segment_judge');
  v_see_pass     := role_ in ('super_admin', 'checkin_desk');
  v_see_vol      := role_ in ('super_admin', 'volunteer_ca_lead', 'checkin_desk');
  v_see_ca       := role_ in ('super_admin', 'volunteer_ca_lead');
  v_see_archived := role_ = 'super_admin';
  v_see_notes    := role_ = 'super_admin';

  -- Registrations (leader or member; archived rows shown ONLY to super_admin)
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
      'created_at', r.created_at,
      'archived_at', case when v_see_archived then r.archived_at else null end,
      'archive_reason', case when v_see_archived then r.archive_reason else null end,
      'participant_name', r.participant_name,
      'member_names', r.member_names,
      'entry_name', r.entry_name,
      'entry_path', r.entry_path,
      'txn_id', case when v_see_finance then r.txn_id else null end,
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
      'avatar_url', coalesce(p_rec.avatar_url, ''),
      'email', case when v_see_contact then v_email else null end,
      'phone', case when v_see_contact then p_rec.phone else null end,
      'guardian_phone', case when v_see_guardian then p_rec.guardian_phone else null end,
      'consent', case when v_see_guardian then p_rec.consent else null end,
      'address', case when v_see_guardian then p_rec.address else null end,
      'facebook_url', case when v_see_guardian then p_rec.facebook_url else null end,
      'instagram_url', case when v_see_guardian then p_rec.instagram_url else null end,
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
end $$;

revoke all on function public.admin_person_view(uuid, uuid) from public;
grant execute on function public.admin_person_view(uuid, uuid) to anon, authenticated;

notify pgrst, 'reload schema';
