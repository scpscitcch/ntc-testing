-- Copied from scpscitcch/ntc-testing@668ce84 supabase/cyber-pass-upgrade.sql for NTC v2 (12 Dec 2026).
-- Cyber Pass: one ৳250 purchase unlocks IT Olympiad, Marvel/DC, Anime and Gaming quizzes.
-- Run after schema.sql and admin.sql in the Supabase SQL Editor.

create table if not exists public.cyber_pass_settings (
  id smallint primary key default 1 check (id = 1),
  price integer not null default 250 check (price > 0),
  active boolean not null default true,
  payment_instructions text not null default 'Payment instructions will be published by the organisers.',
  updated_at timestamptz not null default now()
);
insert into public.cyber_pass_settings(id,price,active,payment_instructions)
values (1,250,true,'Payment instructions will be published by the organisers.')
on conflict (id) do nothing;

create table if not exists public.cyber_pass_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  txn_id text not null unique check (length(trim(txn_id)) between 4 and 80),
  amount integer not null default 250 check (amount > 0),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  admin_note text not null default '',
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists cyber_pass_orders_status_created_idx
  on public.cyber_pass_orders(status,created_at desc);
alter table public.cyber_pass_settings enable row level security;
alter table public.cyber_pass_orders enable row level security;

create or replace function public.get_public_cyber_pass_settings()
returns jsonb language sql stable security definer set search_path=''
as $$
  select jsonb_build_object('price',s.price,'active',s.active,'payment_instructions',s.payment_instructions)
  from public.cyber_pass_settings s where s.id=1
$$;
revoke all on function public.get_public_cyber_pass_settings() from public;
grant execute on function public.get_public_cyber_pass_settings() to anon,authenticated;

create or replace function public.request_cyber_pass(p_txn text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_user uuid := auth.uid(); v_settings public.cyber_pass_settings; v_order public.cyber_pass_orders;
begin
  if v_user is null then raise exception 'Log in before purchasing a Cyber Pass'; end if;
  if not exists(select 1 from public.profiles where id=v_user) then raise exception 'Complete your participant profile first'; end if;
  if length(trim(coalesce(p_txn,''))) < 4 or length(trim(p_txn)) > 80 then raise exception 'Enter a valid payment transaction ID'; end if;
  select * into v_settings from public.cyber_pass_settings where id=1;
  if not coalesce(v_settings.active,false) then raise exception 'Cyber Pass purchases are currently paused'; end if;
  select * into v_order from public.cyber_pass_orders where user_id=v_user;
  if v_order.status='approved' then raise exception 'Your Cyber Pass is already active'; end if;
  if exists(select 1 from public.cyber_pass_orders where txn_id=trim(p_txn) and user_id<>v_user) then raise exception 'This transaction ID has already been submitted'; end if;
  insert into public.cyber_pass_orders(user_id,txn_id,amount,status,admin_note,reviewed_by,reviewed_at)
  values(v_user,trim(p_txn),v_settings.price,'pending','',null,null)
  on conflict(user_id) do update set txn_id=excluded.txn_id,amount=excluded.amount,status='pending',admin_note='',reviewed_by=null,reviewed_at=null,updated_at=now()
  returning * into v_order;
  return jsonb_build_object('id',v_order.id,'status',v_order.status,'amount',v_order.amount);
exception when unique_violation then raise exception 'This transaction ID has already been submitted';
end $$;
revoke all on function public.request_cyber_pass(text) from public,anon;
grant execute on function public.request_cyber_pass(text) to authenticated;

create or replace function public.my_cyber_pass_status()
returns jsonb language sql stable security definer set search_path=''
as $$
  select case when o.id is null then null else jsonb_build_object(
    'id',o.id,'status',o.status,'txn_id',o.txn_id,'amount',o.amount,
    'created_at',o.created_at,'reviewed_at',o.reviewed_at,'admin_note',o.admin_note
  ) end
  from (select auth.uid() as uid) u
  left join public.cyber_pass_orders o on o.user_id=u.uid
$$;
revoke all on function public.my_cyber_pass_status() from public,anon;
grant execute on function public.my_cyber_pass_status() to authenticated;

create or replace function public.cyber_pass_has_access()
returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.cyber_pass_orders where user_id=auth.uid() and status='approved') $$;
revoke all on function public.cyber_pass_has_access() from public,anon;
grant execute on function public.cyber_pass_has_access() to authenticated;

create or replace function public.admin_cyber_pass_data(t uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_settings public.cyber_pass_settings; v_orders jsonb;
begin
  perform public.admin_check(t);
  if not exists(select 1 from public.admin_sessions where token=t and expires>now() and role in ('finance_admin','super_admin')) then raise exception 'Finance admin access required'; end if;
  select * into v_settings from public.cyber_pass_settings where id=1;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',o.id,'user_id',o.user_id,'full_name',p.full_name,'email',u.email,
    'txn_id',o.txn_id,'amount',o.amount,'status',o.status,'admin_note',o.admin_note,
    'created_at',o.created_at,'reviewed_at',o.reviewed_at
  ) order by o.created_at desc),'[]'::jsonb) into v_orders
  from public.cyber_pass_orders o join auth.users u on u.id=o.user_id
  left join public.profiles p on p.id=o.user_id;
  return jsonb_build_object('settings',jsonb_build_object('price',v_settings.price,'active',v_settings.active,'payment_instructions',v_settings.payment_instructions),'orders',v_orders);
end $$;
revoke all on function public.admin_cyber_pass_data(uuid) from public,anon,authenticated;
grant execute on function public.admin_cyber_pass_data(uuid) to anon,authenticated;

create or replace function public.admin_cyber_pass_settings_update(t uuid,p_price integer,p_active boolean,p_instructions text)
returns void language plpgsql security definer set search_path=''
as $$
begin
  perform public.admin_check(t);
  if not exists(select 1 from public.admin_sessions where token=t and expires>now() and role in ('finance_admin','super_admin')) then raise exception 'Finance admin access required'; end if;
  if p_price is null or p_price < 1 or p_price > 10000 then raise exception 'Price must be between ৳1 and ৳10,000'; end if;
  if length(coalesce(p_instructions,'')) > 2000 then raise exception 'Payment instructions are too long'; end if;
  update public.cyber_pass_settings set price=p_price,active=coalesce(p_active,false),payment_instructions=trim(coalesce(p_instructions,'')),updated_at=now() where id=1;
end $$;
revoke all on function public.admin_cyber_pass_settings_update(uuid,integer,boolean,text) from public,anon,authenticated;
grant execute on function public.admin_cyber_pass_settings_update(uuid,integer,boolean,text) to anon,authenticated;

create or replace function public.admin_cyber_pass_update(t uuid,p_order uuid,p_status text)
returns void language plpgsql security definer set search_path=''
as $$
declare v_admin text;
begin
  perform public.admin_check(t);
  if not exists(select 1 from public.admin_sessions where token=t and expires>now() and role in ('finance_admin','super_admin')) then raise exception 'Finance admin access required'; end if;
  if p_status not in ('approved','rejected') then raise exception 'Invalid Cyber Pass decision'; end if;
  select admin_id into v_admin from public.admin_sessions where token=t and expires>now();
  update public.cyber_pass_orders set status=p_status,reviewed_by=coalesce(v_admin,'admin'),reviewed_at=now(),updated_at=now()
  where id=p_order;
  if not found then raise exception 'Cyber Pass order not found'; end if;
end $$;
revoke all on function public.admin_cyber_pass_update(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.admin_cyber_pass_update(uuid,uuid,text) to anon,authenticated;

-- Prevent direct event-registration bypass for the four Cyber Pass quiz slugs.
create or replace function public.require_cyber_pass_for_quiz()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  if new.event_slug in ('it-olympiad','quiz-marvel-dc','quiz-anime','quiz-gaming')
     and not exists(select 1 from public.cyber_pass_orders where user_id=new.user_id and status='approved') then
    raise exception 'An approved Cyber Pass is required for this quiz';
  end if;
  return new;
end $$;
drop trigger if exists registrations_require_cyber_pass on public.registrations;
create trigger registrations_require_cyber_pass before insert or update of event_slug,user_id
on public.registrations for each row execute function public.require_cyber_pass_for_quiz();

-- Keep table access RPC-only. No direct client reads or writes are granted.
revoke all on public.cyber_pass_settings from anon,authenticated;
revoke all on public.cyber_pass_orders from anon,authenticated;
