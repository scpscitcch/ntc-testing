-- 003-admin-roles-2fa.sql (T8: auth_user_id on admin_accounts + reset-only AAL2 2FA verification)
-- Idempotent migration.

alter table public.admin_accounts
  add column if not exists auth_user_id uuid unique references auth.users(id) on delete set null;

create or replace function public.guard_admin_2fa_role()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.auth_user_id is not null and new.role <> 'super_admin' then
    raise exception 'Only super_admin accounts can link a 2FA Auth user';
  end if;
  return new;
end $$;

drop trigger if exists guard_admin_2fa_role on public.admin_accounts;
create trigger guard_admin_2fa_role before insert or update on public.admin_accounts
  for each row execute function public.guard_admin_2fa_role();

create or replace function public.assert_super_admin_aal2(t uuid)
returns text language plpgsql security definer set search_path='' as $$
declare
  adm text;
  uid uuid := auth.uid();
  claims jsonb := auth.jwt();
begin
  perform public.admin_check(t, array['super_admin']);
  adm := pg_catalog.current_setting('app.admin_id', true);
  if uid is null or coalesce(claims->>'aal', '') <> 'aal2' then
    raise exception 'Fresh 2FA verification (AAL2) is required for this action';
  end if;
  if not exists (
    select 1 from public.admin_accounts
    where username = adm and auth_user_id = uid and role = 'super_admin' and active
  ) then
    raise exception 'Your Auth account is not linked to this active super_admin account';
  end if;
  return adm;
end $$;
revoke all on function public.assert_super_admin_aal2(uuid) from public, anon, authenticated;

create or replace function public.admin_link_2fa_user(t uuid, p_username text, p_auth_user_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform public.admin_check(t, array['super_admin']);
  update public.admin_accounts
  set auth_user_id = p_auth_user_id
  where username = p_username and role = 'super_admin';
  if not found then raise exception 'Active super_admin account not found'; end if;
end $$;
revoke all on function public.admin_link_2fa_user(uuid, text, uuid) from public;
grant execute on function public.admin_link_2fa_user(uuid, text, uuid) to anon, authenticated;

create or replace function public.admin_2fa_status(t uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare adm text; uid uuid;
begin
  perform public.admin_check(t, array['super_admin']);
  adm := pg_catalog.current_setting('app.admin_id', true);
  select auth_user_id into uid from public.admin_accounts where username = adm;
  return pg_catalog.jsonb_build_object('username', adm, 'linked', uid is not null, 'auth_user_id', uid);
end $$;
revoke all on function public.admin_2fa_status(uuid) from public;
grant execute on function public.admin_2fa_status(uuid) to anon, authenticated;

notify pgrst, 'reload schema';
