-- 001-support-inbox.sql (T3: Support inbox, rate-limit guard, and reply tracking)
-- Idempotent migration; safe to re-run.

create or replace function public.v2_client_ip_hash()
returns text language plpgsql stable set search_path to '' as $$
declare h text := current_setting('request.headers', true); ip text;
begin
  if h is null or h = '' then return 'none'; end if;
  ip := pg_catalog.split_part(coalesce((h::json->>'x-forwarded-for'), (h::json->>'x-real-ip'), ''), ',', 1);
  return pg_catalog.left(pg_catalog.encode(extensions.digest(pg_catalog.btrim(ip) || ':ntc', 'sha256'), 'hex'), 24);
exception when others then return 'none';
end $$;
revoke all on function public.v2_client_ip_hash() from public, anon, authenticated;

alter table public.site_config
  add column if not exists event_end timestamptz;

alter table public.support_tickets
  add column if not exists ip_hash text,
  add column if not exists phone text not null default '',
  add column if not exists topic text not null default '';

alter table public.support_tickets drop constraint if exists support_tickets_status_check;
alter table public.support_tickets add constraint support_tickets_status_check
  check (status = any (array['open','in_progress','replied','resolved']));

create or replace function public.v2_support_ticket_guard()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  new.ip_hash := public.v2_client_ip_hash();
  if pg_catalog.length(coalesce(new.message,'')) > 5000 or pg_catalog.length(coalesce(new.subject,'')) > 200
     or pg_catalog.length(coalesce(new.name,'')) > 120 or pg_catalog.length(coalesce(new.email,'')) > 200
     or pg_catalog.length(coalesce(new.phone,'')) > 20 or pg_catalog.length(coalesce(new.topic,'')) > 60 then
    raise exception 'Your message is too long.';
  end if;
  if (select pg_catalog.count(*) from public.support_tickets where ip_hash = new.ip_hash and new.ip_hash <> 'none' and created_at > pg_catalog.now() - interval '1 hour') >= 5
     or (select pg_catalog.count(*) from public.support_tickets where pg_catalog.lower(email) = pg_catalog.lower(new.email) and created_at > pg_catalog.now() - interval '1 hour') >= 3
     or (select pg_catalog.count(*) from public.support_tickets where created_at > pg_catalog.now() - interval '1 hour') >= 200 then
    raise exception 'You have sent several messages already. Please wait a while before sending another.';
  end if;
  return new;
end $$;

drop trigger if exists v2_support_ticket_guard on public.support_tickets;
create trigger v2_support_ticket_guard before insert on public.support_tickets
  for each row execute function public.v2_support_ticket_guard();

create table if not exists public.support_replies(
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  channel text not null check (channel in ('email','sms','email_app','sms_app','whatsapp')),
  to_address text not null default '',
  subject text not null default '',
  body text not null check (length(body) between 1 and 5000),
  status text not null default 'sent' check (status in ('sent','failed','opened')),
  error text not null default '',
  admin_id text,
  created_at timestamptz not null default now()
);
alter table public.support_replies enable row level security;
revoke all on public.support_replies from public, anon, authenticated;
create index if not exists support_replies_ticket_idx on public.support_replies(ticket_id, created_at);

create or replace function public.admin_support_data(t uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform public.admin_check(t, array['cms_editor']);
  return (
    select coalesce(pg_catalog.jsonb_agg(
      pg_catalog.to_jsonb(s) || pg_catalog.jsonb_build_object('replies', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(r) order by r.created_at)
        from public.support_replies r where r.ticket_id = s.id), '[]'::pg_catalog.jsonb))
      order by s.created_at desc), '[]'::pg_catalog.jsonb)
    from public.support_tickets s);
end $$;

create or replace function public.admin_support_update(t uuid, p_id uuid, p_status text, p_note text)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform public.admin_check(t, array['cms_editor']);
  if p_status not in ('open','in_progress','replied','resolved') then raise exception 'Invalid ticket status'; end if;
  update public.support_tickets set status = p_status, admin_note = pg_catalog.left(coalesce(p_note,''), 2000), updated_at = pg_catalog.now() where id = p_id;
  if not found then raise exception 'Ticket not found'; end if;
end $$;

create or replace function public.admin_support_recipient(t uuid, p_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.support_tickets; c public.site_config;
begin
  perform public.admin_check(t, array['cms_editor']);
  select * into s from public.support_tickets where id = p_id;
  if s.id is null then raise exception 'Ticket not found'; end if;
  select * into c from public.site_config limit 1;
  return pg_catalog.jsonb_build_object(
    'id', s.id, 'name', s.name, 'email', s.email, 'phone', s.phone, 'topic', s.topic, 'subject', s.subject,
    'message', s.message, 'created_at', s.created_at,
    'event_start', c.event_start, 'event_end', c.event_end, 'registration_deadline', c.registration_deadline);
end $$;

create or replace function public.admin_support_reply_log(t uuid, p_id uuid, p_channel text, p_subject text, p_body text, p_status text, p_error text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.support_tickets; r public.support_replies; adm text;
begin
  perform public.admin_check(t, array['cms_editor']);
  adm := pg_catalog.current_setting('app.admin_id', true);
  select * into s from public.support_tickets where id = p_id for update;
  if s.id is null then raise exception 'Ticket not found'; end if;
  if pg_catalog.length(pg_catalog.btrim(coalesce(p_body,''))) = 0 then raise exception 'Write a reply first.'; end if;
  insert into public.support_replies(ticket_id, channel, to_address, subject, body, status, error, admin_id)
  values (s.id, p_channel,
    case when p_channel in ('email','email_app') then s.email else s.phone end,
    pg_catalog.left(coalesce(p_subject,''), 200), pg_catalog.left(p_body, 5000),
    coalesce(p_status,'sent'), pg_catalog.left(coalesce(p_error,''), 500), adm)
  returning * into r;
  if r.status in ('sent','opened') then
    update public.support_tickets set status = case when status = 'resolved' then status else 'replied' end, updated_at = pg_catalog.now() where id = s.id;
    if s.user_id is not null then
      insert into public.user_notifications(user_id, title, body, link)
      values (s.user_id, 'Reply from the NTC team', pg_catalog.left(p_body, 900), '#contact');
    end if;
  end if;
  return pg_catalog.to_jsonb(r);
end $$;

revoke all on function public.admin_support_recipient(uuid, uuid) from public;
revoke all on function public.admin_support_reply_log(uuid, uuid, text, text, text, text, text) from public;
grant execute on function public.admin_support_recipient(uuid, uuid) to anon, authenticated;
grant execute on function public.admin_support_reply_log(uuid, uuid, text, text, text, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
