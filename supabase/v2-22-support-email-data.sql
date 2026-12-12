-- v2.17: the reply email quotes the person's question and shows the event dates.
-- Only adds fields to admin_support_recipient (admin-only). No table changes.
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
revoke all on function public.admin_support_recipient(uuid, uuid) from public;
grant execute on function public.admin_support_recipient(uuid, uuid) to anon, authenticated;
notify pgrst, 'reload schema';
