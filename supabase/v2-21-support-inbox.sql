-- NTC v2.16 (12 Dec 2026): support inbox with replies by email / SMS (Talha's request).
--  * Messages now carry a phone number and a topic (subject stays and is filled with the topic).
--  * New status "replied" (open -> replied -> resolved; in_progress kept).
--  * support_replies keeps every reply an admin sends: by email (Brevo), by SMS (SMSQ), or through
--    the admin's own email / SMS / WhatsApp app while the services are not connected yet.
--  * A reply to someone who has an NTC account also appears in their profile Alerts.
-- Nothing is removed. admin_support_data returns the same fields plus phone, topic and replies.

alter table public.support_tickets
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

-- Inbox data: every ticket with its replies (newest ticket first).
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

-- Who to send to (used by the support-send server function; admins only).
create or replace function public.admin_support_recipient(t uuid, p_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.support_tickets;
begin
  perform public.admin_check(t, array['cms_editor']);
  select * into s from public.support_tickets where id = p_id;
  if s.id is null then raise exception 'Ticket not found'; end if;
  return pg_catalog.jsonb_build_object('name', s.name, 'email', s.email, 'phone', s.phone, 'topic', s.topic, 'subject', s.subject);
end $$;

-- Save a reply (sent by the service, failed, or opened in the admin's own app).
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
