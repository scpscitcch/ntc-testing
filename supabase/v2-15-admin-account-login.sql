-- v2-15: Admin console sign-in with an NTC account (Supabase Auth) for users listed in public.admins.
-- Adds a new path only. The organizer username/password login (admin_login) is unchanged.
create or replace function public.admin_login_with_account()
returns uuid language plpgsql security definer set search_path to '' as $$
declare uid uuid := auth.uid(); em text; tok uuid;
begin
  if uid is null then raise exception 'Sign in with your NTC account first.'; end if;
  if not exists(select 1 from public.admins where user_id = uid) then raise exception 'This NTC account is not an admin.'; end if;
  select email into em from auth.users where id = uid;
  delete from public.admin_sessions where expires < pg_catalog.now();
  insert into public.admin_sessions(admin_id, role)
  values (pg_catalog.left('acct:' || coalesce(em, uid::text), 80), 'super_admin')
  returning token into tok;
  return tok;
end $$;
revoke all on function public.admin_login_with_account() from public, anon;
grant execute on function public.admin_login_with_account() to authenticated;
