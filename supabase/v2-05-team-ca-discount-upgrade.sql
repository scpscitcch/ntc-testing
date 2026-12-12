-- Copied from scpscitcch/ntc-testing@668ce84 supabase/ca-discount-upgrade.sql for NTC v2 (12 Dec 2026).
-- CA code discounts + 3-digit CA codes (idempotent; safe to run repeatedly).
-- Run in the Supabase SQL editor AFTER admin.sql / release-auth-upgrade.sql.
--
--  * New CA codes look like CA123 (CA + exactly 3 digits). Existing approved
--    codes are NOT changed, so old links and referrals keep working.
--  * Each Campus Ambassador has a discount (percent or fixed BDT) set from the
--    admin panel. Anyone who types that CA code in the "Promo / CA code" box when
--    registering for a paid segment gets that discount.
--  * An ambassador cannot use their own code.

-- 1. Discount columns ---------------------------------------------------------
alter table public.ca_applications add column if not exists discount_type text not null default 'percent';
alter table public.ca_applications add column if not exists discount_value numeric(10,2) not null default 0;
do $$ begin
  if not exists (select 1 from pg_constraint where conname='ca_applications_discount_chk') then
    alter table public.ca_applications add constraint ca_applications_discount_chk
      check (discount_type in ('percent','fixed') and discount_value >= 0
             and (discount_type <> 'percent' or discount_value <= 100));
  end if;
end $$;

-- 2. Approval now issues CA + 3 digits ---------------------------------------
create or replace function public.admin_update_ca(t uuid,p_id uuid,p_status text,p_note text)
returns void language plpgsql security definer set search_path='' as $$
declare code pg_catalog.text; tries pg_catalog.int4:=0;
begin
 perform public.admin_check(t,array['volunteer_ca_lead']);
 if p_status not in('pending','shortlisted','approved','rejected','revoked') then raise exception 'Invalid application status'; end if;
 if p_status='approved' then
  select ca_code into code from public.ca_applications where user_id=p_id;
  if code is null then
   loop
    code:='CA'||pg_catalog.lpad(pg_catalog.floor(pg_catalog.random()*1000)::pg_catalog.int4::pg_catalog.text,3,'0');
    exit when not exists(select 1 from public.ca_applications where ca_code=code);
    tries:=tries+1;
    if tries>200 then raise exception 'No free CA codes left (CA000-CA999 are all in use)'; end if;
   end loop;
  end if;
 end if;
 update public.ca_applications set status=p_status,admin_note=coalesce(p_note,''),ca_code=case when p_status='approved' then coalesce(ca_code,code) else ca_code end,updated_at=pg_catalog.now() where user_id=p_id;
 if not found then raise exception 'CA application not found'; end if;
end $$;

-- 3. Admin sets the discount for one ambassador --------------------------------
create or replace function public.admin_set_ca_discount(t uuid,p_id uuid,p_type text,p_value numeric)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform public.admin_check(t,array['volunteer_ca_lead']);
 if p_type not in('percent','fixed') then raise exception 'Discount type must be percent or fixed'; end if;
 if p_value is null or p_value<0 then raise exception 'Discount must be 0 or more'; end if;
 if p_type='percent' and p_value>100 then raise exception 'Percent discount cannot exceed 100'; end if;
 update public.ca_applications set discount_type=p_type,discount_value=pg_catalog.round(p_value,2),updated_at=pg_catalog.now() where user_id=p_id;
 if not found then raise exception 'CA application not found'; end if;
end $$;

-- 4. register(): a CA code works like a promo code -----------------------------
create or replace function public.register(p_event text,p_team text,p_members text[],p_txn text,p_payer_phone text,p_promo text)
returns uuid language plpgsql security definer set search_path='' as $$
declare p public.profiles; e public.events; emails pg_catalog.text[]; rid pg_catalog.uuid; pc public.promo_codes; ca public.ca_applications; amount pg_catalog.numeric(10,2); disc pg_catalog.numeric(10,2):=0;
begin
 if auth.uid() is null then raise exception 'Sign in first'; end if;
 if exists(select 1 from public.profiles where id=auth.uid() and (banned_at is not null or deleted_at is not null)) then raise exception 'This account is suspended or deleted'; end if;
 if not exists(select 1 from public.site_config where id=true and registrations_open and (registration_deadline is null or registration_deadline>pg_catalog.now())) then raise exception 'Registration is closed'; end if;
 select * into p from public.profiles where id=auth.uid();
 if p.id is null then raise exception 'Complete your profile first'; end if;
 select * into e from public.events where slug=p_event;
 if e.slug is null or not e.is_open then raise exception 'This event is closed'; end if;
 if p.class<13 and (not p.consent or coalesce(p.guardian_phone,'')='') then raise exception 'Guardian phone and consent are required'; end if;
 if p.class=13 and e.category<>'robo' then raise exception 'University students may join robotics only'; end if;
 if p.class<13 and ((e.min_class is not null and p.class<e.min_class) or (e.max_class is not null and p.class>e.max_class)) then raise exception 'Your class is not eligible'; end if;
 select pg_catalog.array_agg(pg_catalog.lower(trim(x))) into emails from pg_catalog.unnest(array[(select email::pg_catalog.text from auth.users where id=auth.uid())]||coalesce(p_members,'{}')) x;
 if pg_catalog.cardinality(emails)<e.team_min or pg_catalog.cardinality(emails)>e.team_max then raise exception 'Wrong team size'; end if;
 if exists(select 1 from public.volunteers v join auth.users u on u.id=v.user_id where v.status<>'rejected' and pg_catalog.lower(u.email)=any(emails)) or exists(select 1 from public.volunteer_applications v join auth.users u on u.id=v.user_id where v.status='approved' and pg_catalog.lower(u.email)=any(emails)) then raise exception 'Volunteers cannot register'; end if;
 delete from public.members m using public.registrations r where m.registration_id=r.id and r.event_slug=p_event and r.status='rejected';
 delete from public.registrations where event_slug=p_event and user_id=auth.uid() and status='rejected';
 amount:=coalesce(e.fee,0);
 if nullif(trim(p_promo),'') is not null then
  select * into pc from public.promo_codes where code=pg_catalog.upper(trim(p_promo)) and active and (expires_at is null or expires_at>pg_catalog.now()) and (max_uses is null or uses<max_uses) for update;
  if pc.code is not null then
   disc:=case pc.discount_type when 'percent' then pg_catalog.round(amount*pc.discount_value/100,2) else least(amount,pc.discount_value) end;
   update public.promo_codes set uses=uses+1 where code=pc.code;
  else
   -- not a normal promo code: try an approved Campus Ambassador code (e.g. CA123)
   select * into ca from public.ca_applications where ca_code=pg_catalog.upper(trim(p_promo)) and status='approved';
   if ca.ca_code is null then raise exception 'Promo or CA code is invalid or expired'; end if;
   if ca.user_id=auth.uid() then raise exception 'You cannot use your own CA code'; end if;
   disc:=case ca.discount_type when 'percent' then pg_catalog.round(amount*ca.discount_value/100,2) else least(amount,ca.discount_value) end;
  end if;
 end if;
 if amount-disc>0 and coalesce(trim(p_txn),'')='' then raise exception 'Transaction ID is required'; end if;
 if amount-disc>0 and pg_catalog.length(trim(coalesce(p_payer_phone,'')))<5 then raise exception 'Enter the sender phone number'; end if;
 if nullif(trim(p_txn),'') is not null then perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(pg_catalog.lower(trim(p_txn)))); end if;
 if exists(select 1 from public.registrations where pg_catalog.lower(trim(txn_id))=pg_catalog.lower(trim(p_txn)) and nullif(trim(p_txn),'') is not null and status<>'rejected') then raise exception 'Transaction ID already submitted'; end if;
 insert into public.registrations(event_slug,user_id,team_name,txn_id,payer_phone,promo_code,payment_amount_bdt)
 values(p_event,auth.uid(),p_team,case when amount-disc>0 then nullif(trim(p_txn),'') end,nullif(trim(p_payer_phone),''),nullif(pg_catalog.upper(trim(p_promo)),''),amount-disc) returning id into rid;
 insert into public.members select rid,p_event,x from pg_catalog.unnest(emails) x;
 return rid;
exception when unique_violation then raise exception 'Already registered';
end $$;
revoke execute on function public.register(text,text,text[],text,text,text) from public,anon;
grant execute on function public.register(text,text,text[],text,text,text) to authenticated;

-- 5. Live notifications (top-bar pop-up uses Realtime; polling is the fallback) -
do $$ begin
  alter publication supabase_realtime add table public.user_notifications;
exception when duplicate_object then null; when undefined_object then null; end $$;
