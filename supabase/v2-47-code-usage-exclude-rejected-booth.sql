-- Stage 3 query refinement: exclude booth receipts whose underlying orders are all rejected or archived.
create or replace function public.admin_code_usage(t uuid)
returns jsonb language plpgsql security definer set search_path='' as $function$
begin
 perform public.admin_check(t,array['super_admin','finance_admin']);
 return (
  with code_list as (
   select x.code,'club_partner'::text as kind,coalesce(nullif(x.created_by,''),'Not recorded') as owner
   from public.promo_codes x
   union all
   select a.ca_code,'campus_ambassador'::text,coalesce(nullif(p.full_name,''),a.ca_code)
   from public.ca_applications a join public.profiles p on p.id=a.user_id
   where nullif(a.ca_code,'') is not null
  ), usage_rows as (
   select r.promo_code as code,r.status,p.full_name,coalesce(u.email,p.booth_email) as email,
    'Event registration: '||coalesce(e.name,r.event_slug) as used_for,r.created_at as used_at,
    coalesce(nullif(r.team_name,''),'') as team_name
   from public.registrations r
   join public.profiles p on p.id=r.user_id
   left join auth.users u on u.id=p.id
   left join public.events e on e.slug=r.event_slug
   where r.promo_code is not null and r.status in ('approved','pending') and r.archived_at is null
    and r.source<>'booth' and p.archived_at is null and p.deleted_at is null
   union all
   select o.promo_code,o.status,p.full_name,coalesce(u.email,p.booth_email),'Cyber Pass order',o.created_at,''
   from public.cyber_pass_orders o
   join public.profiles p on p.id=o.user_id
   left join auth.users u on u.id=p.id
   where o.promo_code is not null and o.status in ('approved','pending') and o.archived_at is null
    and o.source<>'booth' and p.archived_at is null and p.deleted_at is null
   union all
   select b.promo_code,'approved',p.full_name,coalesce(u.email,p.booth_email),
    'Booth desk: '||coalesce((select string_agg(i->>'name', ', ' order by ord) from jsonb_array_elements(b.items) with ordinality as item(i,ord)),'registration'),b.collected_at,''
   from public.booth_receipts b
   join public.profiles p on p.id=b.user_id
   left join auth.users u on u.id=p.id
   where b.promo_code is not null and p.archived_at is null and p.deleted_at is null
    and (exists(select 1 from public.registrations r where r.receipt_no=b.receipt_no and r.status in ('approved','pending') and r.archived_at is null)
      or exists(select 1 from public.cyber_pass_orders o where o.receipt_no=b.receipt_no and o.status in ('approved','pending') and o.archived_at is null))
  )
  select coalesce(jsonb_agg(jsonb_build_object(
   'code',c.code,'kind',c.kind,'owner',c.owner,
   'approved_count',(select count(*) from usage_rows u where u.code=c.code and u.status='approved'),
   'pending_count',(select count(*) from usage_rows u where u.code=c.code and u.status='pending'),
   'uses',coalesce((select jsonb_agg(jsonb_build_object('status',u.status,'full_name',u.full_name,'email',u.email,'used_for',u.used_for,'used_at',u.used_at,'team_name',u.team_name) order by u.used_at desc) from usage_rows u where u.code=c.code),'[]'::jsonb)
  ) order by c.kind,c.code),'[]'::jsonb)
  from code_list c
 );
end $function$;
