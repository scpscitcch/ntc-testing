-- Stage 3: code usage is derived from source records, with booth carts deduplicated by receipt.
alter table public.promo_codes add column if not exists created_by text;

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
    'Booth desk receipt '||b.receipt_no,b.collected_at,''
   from public.booth_receipts b
   join public.profiles p on p.id=b.user_id
   left join auth.users u on u.id=p.id
   where b.promo_code is not null and p.archived_at is null and p.deleted_at is null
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

create or replace function public.admin_save_promo(t uuid,p_code text,p_type text,p_value numeric,p_expires timestamptz,p_max_uses int,p_active boolean,p_no_discount boolean) returns void language plpgsql security definer set search_path='' as $function$
begin
 perform public.admin_check(t,array['finance_admin']);
 if not coalesce(p_no_discount,false) and p_type='percent' and p_value>100 then raise exception 'Percent discount cannot exceed 100'; end if;
 insert into public.promo_codes(code,discount_type,discount_value,expires_at,max_uses,active,no_discount,created_by)
 values(pg_catalog.upper(trim(p_code)),case when coalesce(p_no_discount,false) then 'percent' else p_type end,case when coalesce(p_no_discount,false) then 0 else p_value end,p_expires,p_max_uses,coalesce(p_active,true),coalesce(p_no_discount,false),nullif(pg_catalog.current_setting('app.admin_id',true),''))
 on conflict(code) do update set discount_type=excluded.discount_type,discount_value=excluded.discount_value,expires_at=excluded.expires_at,max_uses=excluded.max_uses,active=excluded.active,no_discount=excluded.no_discount;
end $function$;
