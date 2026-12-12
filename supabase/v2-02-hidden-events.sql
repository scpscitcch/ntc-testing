-- NTC 1.0 v2 · migration 02 — hide (not delete) events. Approved 10 Dec 2026: hide Valorant + Minecraft.
alter table public.events add column if not exists is_hidden boolean not null default false;
update public.events set is_hidden = true where slug in ('valorant','minecraft');

-- Online sign-ups cannot target a hidden event (admin-session inserts are allowed).
create or replace function public.v2_guard_hidden_event() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if coalesce(pg_catalog.current_setting('app.admin_id', true),'') <> '' then return new; end if;
  if exists (select 1 from public.events where slug = new.event_slug and is_hidden) then
    raise exception 'This event is not available';
  end if;
  return new;
end $$;
drop trigger if exists v2_guard_hidden_event on public.registrations;
create trigger v2_guard_hidden_event before insert on public.registrations
  for each row execute function public.v2_guard_hidden_event();

-- Admin switch: show or hide an event on the public site.
create or replace function public.admin_set_event_hidden(t uuid, p_slug text, p_hidden boolean) returns void
language plpgsql security definer set search_path='' as $$ begin
  perform public.admin_check(t, array['cms_editor']);
  update public.events set is_hidden = coalesce(p_hidden,false) where slug = p_slug;
  if not found then raise exception 'Event not found'; end if;
end $$;
revoke all on function public.admin_set_event_hidden(uuid,text,boolean) from public;
grant execute on function public.admin_set_event_hidden(uuid,text,boolean) to anon, authenticated;
